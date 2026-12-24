

document.addEventListener('change', e=>{
  const el = e.target;
  if(el.id){ state.formTemp[el.id] = el.value; }
  const path = el.getAttribute('data-field');
  if(path && el.tagName==='SELECT' && state.currentRecord){
    setPath(state.currentRecord, path, el.value);
    const section = getSection(state.viewSectionId);
    if(section) updateComputedDisplays(section);
    if(path==='ncType' && state.viewSectionId==='containers') { render(); return; }
    scheduleDraftSave(state.viewSectionId);
  }
  if(el.getAttribute('data-action')==='change-user-role'){
    if(!hasRoleAtLeast('Manager')) { showToast(LANG==='ar'?'تحديد الوظيفة متاح للمدير فأعلى':'Only Manager and above can assign roles'); return; }
    const id=el.getAttribute('data-id'); const u=getUsers().find(x=>x.id===id); if(!u || u.isAdmin || String(u.role||'').trim()) return;
    if(!ROLE_OPTIONS.some(r=>r.v===el.value && r.v!=='Main Admin' && (isAdmin() || r.v!=='Manager'))) return;
    saveUserRemote(Object.assign({},u,{role:el.value})).then(()=>showToast(t(STR.savedOk))).catch(()=>showToast(LANG==='ar'?'تعذر حفظ الدور':'Could not save role'));
    return;
  }
  const filterSection = el.getAttribute('data-section-filter');
  if(filterSection){
    setSectionFilter(filterSection, el.getAttribute('data-filter-key'), el.value);
    refreshSectionFilterPreview(filterSection);
    return;
  }
  const bf = el.getAttribute('data-builder-field');
  if(bf==='type'){ const idx = parseInt(el.getAttribute('data-index'),10); state.builderFields[idx].type = el.value; render(); }

  if(el.getAttribute('data-action')==='auth-upload-pic'){
    const file = el.files[0];
    if(!file) return;
    showToast(t(STR.addingPhotos));
    uploadProfilePicture(file).then(url => {
      state.regTempPic = url;
      render();
      showToast(t(STR.photosAdded));
    }).catch(() => showToast(t(STR.profilePhotoInvalid)));
    return;
  }
  if(el.getAttribute('data-action')==='add-image'){
    const path = el.getAttribute('data-field');
    const files = Array.from(el.files||[]);
    if(!files.length) return;
    
    const recordRef = state.currentRecord;
    const sectionIdRef = state.viewSectionId;
    let remaining = files.length;
    let successCount = 0;
    
    showToast(t(STR.addingPhotos));
    
    files.forEach((file, fileIdx) => {
      if(file.size > 50 * 1024 * 1024) {
        console.warn(`File ${fileIdx} too large: ${file.size} bytes`);
        remaining--;
        if(remaining === 0) { render(); showToast(t(STR.photosAdded)); }
        return;
      }
      
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const compressed = await compressImageDataUrl(reader.result, 1600, 0.82);
          if(!compressed) throw new Error('Compression failed');
          
          const tempId = uid();
          await saveImage(tempId, compressed);
          
          const arr = getPath(recordRef, path) || [];
          arr.push(tempId);
          setPath(recordRef, path, arr);
          successCount++;
          scheduleDraftSave(sectionIdRef);
          
          remaining--;
          if(remaining === 0) { 
            render(); 
            showToast(successCount === files.length ? t(STR.photosAdded) : `${successCount}/${files.length} ${t(STR.photosAdded)}`);
          }

          /* رفع في الخلفية لخدمة ImgBB عشان الصورة تظهر لكل الأفراد */
          (async () => {
            try {
              const url = await uploadToImgBB(compressed);
              if(!url) {
                console.warn(`Failed to upload image ${fileIdx} to ImgBB`);
                return;
              }
              const arr2 = getPath(recordRef, path) || [];
              const idx = arr2.indexOf(tempId);
              if(idx === -1) return;
              arr2[idx] = url;
              setPath(recordRef, path, arr2);
              scheduleDraftSave(sectionIdRef);
              const imgEl = document.querySelector(`img[data-imgid="${tempId}"]`);
              if(imgEl) { 
                imgEl.src = url; 
                imgEl.setAttribute('data-imgid', url); 
              }
              if(recordRef && recordRef.id) { 
                await saveRecordRemote(sectionIdRef, recordRef).catch(err => console.warn('Save after upload failed:', err)); 
              }
            } catch(uploadErr) {
              console.warn(`Upload error for image ${fileIdx}:`, uploadErr);
            }
          })();
        } catch(err) {
          console.error('add-image processing failed:', err);
          showToast(t(STR.imageSaveFailed));
          remaining--;
          if(remaining === 0) render();
        }
      };
      reader.onerror = (err) => {
        console.error('file read failed:', err);
        showToast(t(STR.imageSaveFailed));
        remaining--;
        if(remaining === 0) render();
      };
      reader.readAsDataURL(file);
    });
  }
  if(el.getAttribute('data-action')==='filter-from'){ state.dateFrom = el.value; render(); }
  if(el.getAttribute('data-action')==='filter-to'){ state.dateTo = el.value; render(); }
  if(el.getAttribute('data-action')==='monthly-month'){ state.monthly.month = parseInt(el.value,10); render(); }
  if(el.getAttribute('data-action')==='monthly-year'){ state.monthly.year = parseInt(el.value,10); render(); }
  if(el.getAttribute('data-action')==='list-month'){ state.listMonth[el.getAttribute('data-section')] = el.value; render(); }
  if(el.getAttribute('data-action')==='dashboard-trend-metric'){ state.dashboardTrendMetric = el.value; render(); }
  if(el.getAttribute('data-action')==='dashboard-trend-months'){ state.dashboardTrendMonths = parseInt(el.value,10); render(); }
});

document.addEventListener('click', e=>{
  const el = e.target.closest('[data-action]');
  if(!el) return;
  const action = el.getAttribute('data-action');

  /* ---- Chat actions ---- */
  if(action==='send-chat'){
    const input = document.getElementById('chatInput');
    const text = (input.value||'').trim();
    if(!text) return;
    const user = getCurrentUser();
    qaCol('chatMessages/items').doc(uid()).set({
      userId: user.id,
      firebaseUid: user.firebaseUid || firebaseAuthUser?.uid || null,
      userName: user.name,
      userRole: roleOf(user),
      text: text,
      time: new Date().toISOString()
    }).then(() => {
      input.value = '';
    }).catch(err => {
      console.warn('Send chat error', err);
      showToast(LANG==='ar'?'فشل الإرسال':'Failed to send');
    });
    return;
  }

  /* ---- Auth actions ---- */
  if(action==='auth-goto'){
    const screen = el.getAttribute('data-screen');
    if(screen==='welcome') state.formTemp = {};
    state.auth = {screen}; render(); return;
  }
  if(action==='auth-goto-admin'){ state.auth = {screen:'firebaseAdminLogin'}; render(); return; }
  if(action==='auth-pick-user'){ const picked=getUsers().find(u=>u.id===el.getAttribute('data-id')); if(picked && picked.isAdmin){ Store.set('qa_currentUserId',picked.id); sessionStorage.setItem('qa_unlocked','1'); state.auth=null; state.view='home'; render(); } else { state.auth = {screen:'lock', targetUserId: el.getAttribute('data-id')}; render(); } return; }
  if(action==='auth-find-account'){
    const name = (document.getElementById('findAccountName').value||'').trim();
    if(!name){ showToast(t(STR.requiredMissing)); return; }
    const found = getUsers().find(u=> (u.name||'').trim().toLowerCase() === name.toLowerCase());
    if(!found){ showToast(t(STR.accountNotFound)); return; }
    state.auth = {screen:'lock', targetUserId: found.id};
    render();
    return;
  }
  if(action==='auth-switch'){ state.auth = {screen:'welcome'}; render(); return; }
  if(action==='auth-save-profile'){
    const user = getCurrentUser();
    if(!user){ showToast(LANG==='ar'?'لا يوجد مستخدم مسجّل الدخول':'No signed-in user'); return; }
    const nameEl = document.getElementById('profileName');
    const phoneEl = document.getElementById('profilePhone');
    const emailEl = document.getElementById('profileEmail');
    const roleEl = document.getElementById('profileRole');
    if(!nameEl){ showToast(LANG==='ar'?'تعذّر قراءة حقول الملف الشخصي':'Could not read the profile fields'); return; }
    const name = (nameEl.value||'').trim();
    const phone = ((phoneEl&&phoneEl.value)||'').trim();
    const email = ((emailEl&&emailEl.value)||'').trim();
    const selectedRole = ((roleEl&&roleEl.value)||'').trim();
    const role = String(user.role||'').trim() || selectedRole;
    if(!name || !role || !phone || !email){ showToast(LANG==='ar'?'أكمل الاسم والمسمى الوظيفي والهاتف والبريد الإلكتروني':'Complete name, job title, phone and email'); return; }
    if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ showToast(LANG==='ar'?'صيغة البريد الإلكتروني غير صحيحة':'Invalid email format'); return; }
    if(phone && !/^[+]?[\d\s()-]{6,20}$/.test(phone)){ showToast(LANG==='ar'?'صيغة رقم الهاتف غير صحيحة':'Invalid phone number'); return; }
    // Main Admin is stored in qa_app/meta, not users/items. Save it through the correct path.
    if(user.isAdmin){
      const adminProfile={name,phone,email,profileCompleted:true,profilePic:user.profilePic||''};
      const adminWrite = user.id==='__admin__' ? saveMetaRemote({adminProfile}) : Promise.all([saveMetaRemote({adminProfile}), saveUserRemote(Object.assign({},user,{name,phone,email,profileCompleted:true,role:'Main Admin'}))]);
      adminWrite.then(()=>{
        document.querySelectorAll('.modal-overlay').forEach(m=>m.remove()); render(); showToast(t(STR.savedOk));
      }).catch(err=>{ console.warn('Main Admin profile save failed',err); showToast(LANG==='ar'?'تعذر حفظ ملف المسؤول الرئيسي':'Could not save Main Admin profile'); });
      return;
    }
    if(String(user.role||'').trim() && selectedRole && selectedRole!==String(user.role).trim()){
      showToast(LANG==='ar'?'لا يمكن تغيير المسمى الوظيفي بعد اعتماده':'The job title is locked after assignment'); return;
    }
    if(!ROLE_OPTIONS.some(r=>r.v===role && r.v!=='Main Admin')){
      showToast(LANG==='ar'?'اختر مسمى وظيفياً صحيحاً':'Choose a valid job title'); return;
    }
    // Keep the previous values so a failed write does not leave the UI lying.
    const prev = {name:user.name, phone:user.phone, email:user.email, role:user.role, profileCompleted:user.profileCompleted};
    user.name = name; user.phone = phone; user.email = email; user.role = role; user.profileCompleted = true;
    saveUserRemote(user).then(()=>{
      document.querySelectorAll('.modal-overlay').forEach(m=>m.remove());
      render();
      showToast(t(STR.savedOk));
    }).catch(()=>{
      user.name = prev.name; user.phone = prev.phone; user.email = prev.email; user.role = prev.role; user.profileCompleted = prev.profileCompleted;
      showToast(LANG==='ar'?'تعذر حفظ الملف الشخصي':'Could not save profile');
    });
    return;
  }
  if(action==='auth-update-profile-pic'){
    const file = el.files[0];
    if(!file) return;
    showToast(t(STR.addingPhotos));
    uploadProfilePicture(file).then(url => {
      const user = getCurrentUser();
      if(user){
        user.profilePic = url;
        const adminProfile={name:user.name,phone:user.phone||'',email:user.email||'',profileCompleted:!!user.profileCompleted,profilePic:url}; const persist = user.isAdmin ? (user.id==='__admin__' ? saveMetaRemote({adminProfile}) : Promise.all([saveMetaRemote({adminProfile}), saveUserRemote(Object.assign({},user,{profilePic:url}))])) : saveUserRemote(user);
        return persist.then(()=>{
          // Rebuild the account modal so the new picture is actually visible;
          // re-rendering alone left the open modal showing the old image.
          const wasOpen = !!document.querySelector('.modal-overlay');
          document.querySelectorAll('.modal-overlay').forEach(m=>m.remove());
          render();
          if(wasOpen) showAccountModal();
          showToast(t(STR.photosAdded));
        });
      }
    }).catch(() => showToast(t(STR.profilePhotoInvalid)));
    return;
  }
  if(action==='auth-request-reset'){
    const targetId = state.auth.targetUserId;
    const u = getUsers().find(x=>x.id===targetId);
    if(!u) return;
    const email=String(u.email||'').trim();
    if(email && firebaseAuth){
      firebaseAuth.sendPasswordResetEmail(email)
        .then(()=>showToast(LANG==='ar'?'تم إرسال رابط إعادة تعيين كلمة المرور إلى البريد الإلكتروني':'A password reset link was sent to the email'))
        .catch(err=>{
          console.warn('Firebase password reset failed; creating internal request',err);
          qaCol('passwordResetRequests/items').doc(uid()).set({userId:u.id,name:u.name,email,time:new Date().toISOString()})
            .then(()=>showToast(t(STR.resetRequestSent))).catch(resetErr=>console.warn('reset request error',resetErr));
        });
    }else{
      qaCol('passwordResetRequests/items').doc(uid()).set({userId:u.id,name:u.name,email,time:new Date().toISOString()})
        .then(()=>showToast(t(STR.resetRequestSent))).catch(err=>console.warn('reset request error',err));
    }
    return;
  }

  if(action==='auth-submit-accesscode'){
    showToast(LANG==='ar'?'إنشاء الحسابات متاح للإدارة فقط':'Account creation is restricted to management');
    state.auth = {screen:'welcome'};
    render();
    return;
  }

  if(action==='auth-register-biometric'){
    (async ()=>{
      const nameField = document.getElementById('regName');
      const label = (nameField && nameField.value.trim()) || 'user';
      const available = await biometricAvailable();
      if(!available){ showToast(t(STR.biometricNotAvailable)); return; }
      const credId = await registerBiometric(label);
      if(credId){ state.regTempBiometric = credId; render(); } else { showToast(t(STR.biometricNotAvailable)); }
    })();
    return;
  }

  if(action==='auth-submit-register'){
    (async ()=>{
      showToast(LANG==='ar'?'إنشاء الحسابات متاح للإدارة فقط':'Account creation is restricted to management');
      state.auth = {screen:'welcome'};
      render();
      return;
      /* Legacy registration code retained below for rollback compatibility. */
      const name = (document.getElementById('regName').value||'').trim();
      const role = document.getElementById('regRole').value;
      const phone = (document.getElementById('regPhone').value||'').trim();
      const email = (document.getElementById('regEmail').value||'').trim();
      const pass = document.getElementById('regPass').value;
      const pass2 = document.getElementById('regPass2').value;
      if(!name || !phone || !email){ showToast(LANG==='ar'?'أكمل الاسم والهاتف والبريد الإلكتروني':'Complete name, phone and email'); return; }
      if(pass.length<4){ showToast(t(STR.passwordTooShort)); return; }
      if(pass!==pass2){ showToast(t(STR.passwordMismatch)); return; }
      let firebaseUid = null;
      try{
        const credential = await firebaseAuth.createUserWithEmailAndPassword(email, pass);
        firebaseUid = credential.user && credential.user.uid || null;
      }catch(authErr){
        if(authErr && authErr.code==='auth/email-already-in-use'){
          showToast(LANG==='ar'?'هذا البريد مسجل في Firebase. استخدم دخول Firebase أو بريدًا آخر.':'This email already exists in Firebase. Use Firebase sign-in or another email.');
          return;
        }
        console.warn('Firebase registration failed; keeping legacy registration available', authErr);
      }
      const passwordHash = await sha256Hex(pass);
      const user = { 
        id:uid(), name, role, phone, email, passwordHash, 
        firebaseUid, authMigrated:!!firebaseUid, authMigratedAt:firebaseUid?new Date().toISOString():null,
        biometricCredId: state.regTempBiometric||null, 
        profilePic: state.regTempPic || null,
        createdAt:new Date().toISOString(), profileCompleted:!!(name&&role&&phone&&email) 
      };
      await saveUserRemote(user);
      Store.set('qa_currentUserId', user.id);
    subscribePrivateChat();
      markUserKnownOnThisDevice(user.id);
      pushAccessLog({name, role, time:new Date().toISOString(), type:'register'});
      sessionStorage.setItem('qa_unlocked','1');
      state.regTempBiometric = null; state.regTempPic = null; state.auth = null; state.view='home'; state.formTemp = {};
      showToast(t(STR.savedOk)); render();
    })();
    return;
  }

  if(action==='auth-submit-adminsetup'){
    (async ()=>{
      const p1 = document.getElementById('adminPass').value;
      const p2 = document.getElementById('adminPass2').value;
      if(p1.length<6){ showToast(t(STR.passwordTooShort)); return; }
      if(p1!==p2){ showToast(t(STR.passwordMismatch)); return; }
      const hash = await sha256Hex(p1);
      await saveMetaRemote({adminPasswordHash: hash});
      Store.set('qa_currentUserId', '__admin__');
    subscribePrivateChat();
      pushAccessLog({name:t(STR.roleAdmin), role:t(STR.roleAdmin), time:new Date().toISOString(), type:'admin-setup'});
      sessionStorage.setItem('qa_unlocked','1');
      state.auth = null; state.view='home'; state.formTemp = {};
      showToast(t(STR.savedOk)); render();
    })();
    return;
  }

  if(action==='auth-submit-adminlogin'){
    (async ()=>{
      const p = document.getElementById('adminLoginPass').value;
      const hash = await sha256Hex(p);
      if(hash !== META_CACHE.adminPasswordHash){ showToast(t(STR.wrongPassword)); return; }
      Store.set('qa_currentUserId', '__admin__');
    subscribePrivateChat();
      pushAccessLog({name:t(STR.roleAdmin), role:t(STR.roleAdmin), time:new Date().toISOString(), type:'admin-login'});
      sessionStorage.setItem('qa_unlocked','1');
      state.auth = null; state.view='home'; state.formTemp = {};
      render();
    })();
    return;
  }

  if(action==='auth-submit-firebase-admin'){
    (async ()=>{
      const email=(document.getElementById('firebaseAdminEmail')?.value||'').trim();
      const password=document.getElementById('firebaseAdminPassword')?.value||'';
      state.formTemp.firebaseAdminEmail=email;
      if(!email || !password){ showToast(LANG==='ar'?'أدخل البريد وكلمة المرور':'Enter email and password'); return; }
      try{
        const credential=await firebaseAuth.signInWithEmailAndPassword(email,password);
        const authUser=credential.user;
        await saveMetaRemote({adminProfile:Object.assign({},META_CACHE.adminProfile,{name:'Masry',email:authUser.email||email,profileCompleted:true,firebaseUid:authUser.uid})});
        Store.set('qa_currentUserId','__admin__');
        sessionStorage.setItem('qa_unlocked','1');
        subscribePrivateChat();
        pushAccessLog({name:'Masry',role:'Main Admin',firebaseUid:authUser.uid,time:new Date().toISOString(),type:'firebase-admin-login'});
        state.auth=null; state.view='home'; state.formTemp={}; render();
      }catch(err){
        console.warn('Firebase admin sign-in failed',err);
        const msg=err && err.code==='auth/invalid-credential' ? (LANG==='ar'?'البريد أو كلمة المرور غير صحيحة':'Incorrect email or password') : (LANG==='ar'?'تعذر تسجيل الدخول عبر Firebase':'Firebase sign-in failed');
        showToast(msg);
      }
    })();
    return;
  }

  if(action==='auth-submit-firebase-user'){
    (async ()=>{
      const email=(document.getElementById('firebaseUserEmail')?.value||'').trim();
      const password=document.getElementById('firebaseUserPassword')?.value||'';
      state.formTemp.firebaseUserEmail=email;
      if(!email || !password){ showToast(LANG==='ar'?'أدخل البريد وكلمة المرور':'Enter email and password'); return; }
      try{
        const credential=await firebaseAuth.signInWithEmailAndPassword(email,password);
        const authUser=credential.user;
        const oldUser=getUsers().find(u=>String(u.email||'').trim().toLowerCase()===String(authUser.email||email).trim().toLowerCase());
        if(!oldUser){
          await firebaseAuth.signOut();
          showToast(LANG==='ar'?'لا يوجد حساب داخلي بهذا البريد. يجب أن يضيفه Main Admin أولًا.':'No legacy account matches this email. Main Admin must add it first.');
          return;
        }
        const migrated=Object.assign({},oldUser,{firebaseUid:authUser.uid,authMigrated:true,authMigratedAt:new Date().toISOString()});
        await saveUserRemote(migrated);
        Store.set('qa_currentUserId',oldUser.id);
        markUserKnownOnThisDevice(oldUser.id);
        subscribePrivateChat();
        pushAccessLog({name:oldUser.name,role:oldUser.role||'Inspector',firebaseUid:authUser.uid,time:new Date().toISOString(),type:'firebase-user-migration'});
        sessionStorage.setItem('qa_unlocked','1');
        state.auth=null; state.view='home'; state.formTemp={}; render();
      }catch(err){
        console.warn('Firebase user sign-in failed',err);
        const msg=err && err.code==='auth/invalid-credential' ? (LANG==='ar'?'البريد أو كلمة المرور غير صحيحة':'Incorrect email or password') : (LANG==='ar'?'تعذر تسجيل الدخول عبر Firebase':'Firebase sign-in failed');
        showToast(msg);
      }
    })();
    return;
  }

  if(action==='auth-unlock-password'){
    (async ()=>{
      const targetId = state.auth.targetUserId;
      const p = document.getElementById('lockPass').value;
      const hash = await sha256Hex(p);
      let ok=false, name='', role='';
      if(targetId==='__admin__'){ ok = hash===META_CACHE.adminPasswordHash; name=t(STR.roleAdmin); role=t(STR.roleAdmin); }
      else { const u = getUsers().find(x=>x.id===targetId); if(u){ ok = hash===u.passwordHash; name=u.name; role=u.role; } }
      if(!ok){ showToast(t(STR.wrongPassword)); return; }
      Store.set('qa_currentUserId', targetId);
    subscribePrivateChat();
      markUserKnownOnThisDevice(targetId);
      pushAccessLog({name, role, time:new Date().toISOString(), type:'login'});
      sessionStorage.setItem('qa_unlocked','1');
      state.auth = null; state.view='home'; state.formTemp = {};
      render();
    })();
    return;
  }

  if(action==='auth-unlock-biometric'){
    (async ()=>{
      const targetId = state.auth.targetUserId;
      let credId=null, name='', role='';
      if(targetId==='__admin__'){ credId = META_CACHE.adminBiometricCredId; name=t(STR.roleAdmin); role=t(STR.roleAdmin); }
      else { const u = getUsers().find(x=>x.id===targetId); if(u){ credId=u.biometricCredId; name=u.name; role=u.role; } }
      if(!credId){ showToast(t(STR.biometricNotAvailable)); return; }
      const ok = await verifyBiometric(credId);
      if(!ok){ showToast(t(STR.biometricNotAvailable)); return; }
      Store.set('qa_currentUserId', targetId);
    subscribePrivateChat();
      markUserKnownOnThisDevice(targetId);
      pushAccessLog({name, role, time:new Date().toISOString(), type:'login-biometric'});
      sessionStorage.setItem('qa_unlocked','1');
      state.auth = null; state.view='home'; state.formTemp = {};
      render();
    })();
    return;
  }

  if(action==='auth-logout'){
    document.querySelectorAll('.modal-overlay').forEach(m=>m.remove());
    Store.set('qa_currentUserId', null);
    subscribePrivateChat();
    sessionStorage.removeItem('qa_unlocked');
    if(typeof firebaseAuth!=='undefined' && firebaseAuth.currentUser) firebaseAuth.signOut().catch(()=>{});
    state.auth = {screen:'welcome'};
    state.formTemp = {};
    render();
    return;
  }

  if(action==='toggle-user-admin'){
    showToast(LANG==='ar'?'يوجد Main Admin واحد فقط وهو Masry':'There is only one Main Admin: Masry');
    return;
  }
  if(action==='send-followup-record'){
    if(!hasRoleAtLeast('Engineer')) return;
    const sectionId=el.getAttribute('data-section'), id=el.getAttribute('data-id'); const rec=getRecords(sectionId).find(r=>r.id===id); if(!rec || !rec.userId) return;
    const target=getUsers().find(u=>u.id===rec.userId); if(!target) return;
    const text=window.prompt(LANG==='ar'?'اكتب متابعة مرتبطة بهذا السجل':'Write a follow-up for this record',''); if(!text || !text.trim()) return;
    const me=getCurrentUser(); qaCol('privateMessages/items').doc(uid()).set({targetUserId:target.id,targetFirebaseUid:target.firebaseUid||null,targetName:target.name,fromUserId:me.id,fromName:me.name,fromRole:roleOf(me),firebaseUid:firebaseAuthUser?.uid||me.firebaseUid||null,recordId:id,sectionId,text:text.trim(),time:new Date().toISOString(),seen:false,status:'open'}).then(()=>showToast(LANG==='ar'?'تم إرسال المتابعة المرتبطة بالسجل':'Record follow-up sent')).catch(()=>showToast(LANG==='ar'?'تعذر إرسال المتابعة':'Could not send follow-up'));
    return;
  }
  if(action==='send-followup'){
    if(!hasRoleAtLeast('Engineer')) return;
    const targetId=el.getAttribute('data-id'), target=getUsers().find(u=>u.id===targetId); if(!target) return;
    const text=window.prompt(LANG==='ar'?'اكتب ملاحظة المتابعة للمستخدم':'Write the follow-up note for this user',''); if(!text || !text.trim()) return;
    const me=getCurrentUser(); qaCol('privateMessages/items').doc(uid()).set({targetUserId:target.id,targetFirebaseUid:target.firebaseUid||null,targetName:target.name,fromUserId:me.id,fromName:me.name,fromRole:roleOf(me),firebaseUid:firebaseAuthUser?.uid||me.firebaseUid||null,text:text.trim(),time:new Date().toISOString(),seen:false,status:'open'}).then(()=>showToast(LANG==='ar'?'تم إرسال المتابعة الخاصة':'Private follow-up sent')).catch(()=>showToast(LANG==='ar'?'تعذر إرسال المتابعة':'Could not send follow-up'));
    return;
  }
  if(action==='create-employee-profile'){
    if(!hasRoleAtLeast('Manager')){ showToast(LANG==='ar'?'إضافة الموظفين متاحة للمدير فأعلى':'Employee provisioning is available to Manager and above'); return; }
    const code=(document.getElementById('newEmployeeCode')?.value||'').trim();
    const name=(document.getElementById('newEmployeeName')?.value||'').trim();
    const email=(document.getElementById('newEmployeeEmail')?.value||'').trim().toLowerCase();
    const phone=(document.getElementById('newEmployeePhone')?.value||'').trim();
    const role=(document.getElementById('newEmployeeRole')?.value||'').trim();
    if(!code || !name || !email || !role){ showToast(LANG==='ar'?'أكمل الكود والاسم والبريد والوظيفة':'Complete code, name, email, and role'); return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ showToast(LANG==='ar'?'البريد الإلكتروني غير صحيح':'Invalid email'); return; }
    if(!ROLE_OPTIONS.some(r=>r.v===role && r.v!=='Main Admin')) return;
    if(getUsers().some(u=>String(u.employeeCode||u.id).toLowerCase()===code.toLowerCase() || String(u.email||'').toLowerCase()===email)){
      showToast(LANG==='ar'?'الكود أو البريد مستخدم من قبل':'Employee code or email already exists'); return;
    }
    const me=getCurrentUser();
    const employee={id:uid(),employeeCode:code,name,email,phone,role,profileCompleted:false,accountStatus:'pendingAuth',authMigrated:false,createdAt:new Date().toISOString(),createdById:me.id,createdByName:me.name};
    saveUserRemote(employee).then(()=>{ pushAccessLog({type:'employee-profile-created',name,role,employeeCode:code}); render(); showToast(LANG==='ar'?'تم حفظ ملف الموظف بانتظار تفعيل Firebase':'Employee profile saved and is waiting for Firebase activation'); }).catch(err=>{ console.warn('employee profile create failed',err); showToast(LANG==='ar'?'تعذر حفظ ملف الموظف':'Could not save employee profile'); });
    return;
  }
  if(action==='change-user-role'){
    if(!hasRoleAtLeast('Manager')) { showToast(LANG==='ar'?'تحديد الوظيفة متاح للمدير فأعلى':'Only Manager and above can assign roles'); return; }
    const id=el.getAttribute('data-id'); const u=getUsers().find(x=>x.id===id); if(!u || u.isAdmin || String(u.role||'').trim()) return;
    const role=el.value; if(!ROLE_OPTIONS.some(r=>r.v===role && r.v!=='Main Admin')) return;
    if(role==='Manager' && !isAdmin()){ showToast(LANG==='ar'?'ترقية المستخدم إلى مدير متاحة لـ Main Admin فقط':'Only Main Admin can assign Manager'); return; }
    saveUserRemote(Object.assign({},u,{role})).then(()=>showToast(t(STR.savedOk))).catch(()=>showToast(LANG==='ar'?'تعذر حفظ الدور':'Could not save role'));
    return;
  }
  if(action==='open-reset-modal'){
    if(!canOpenSettings()){ showToast(LANG==='ar'?'ليس لديك صلاحية إعادة الضبط':'No reset permission'); return; }
    showResetPasswordModal(el.getAttribute('data-userid'), el.getAttribute('data-reqid'), el.getAttribute('data-name'));
    return;
  }
  if(action==='confirm-reset-password'){
    if(!canOpenSettings()) return;
    (async ()=>{
      const userId = el.getAttribute('data-userid');
      const reqId = el.getAttribute('data-reqid');
      const newPass = (document.getElementById('newPassForUser').value||'').trim();
      if(newPass.length<4){ showToast(t(STR.passwordTooShort)); return; }
      const u = getUsers().find(x=>x.id===userId);
      if(!u) return;
      const passwordHash = await sha256Hex(newPass);
      await saveUserRemote(Object.assign({}, u, {passwordHash}));
      qaCol('passwordResetRequests/items').doc(reqId).delete().catch(()=>{});
      document.querySelectorAll('.modal-overlay').forEach(m=>m.remove());
      alert(t(STR.resetDonePrefix) + '\n\n' + newPass);
    })();
    return;
  }
  if(action==='revoke-user'){
    if(!hasRoleAtLeast('Manager')){ showToast(LANG==='ar'?'الحذف متاح للمدير فقط':'Only Manager can remove users'); return; }
    if(!confirm(t(STR.revokeConfirm))) return;
    const id = el.getAttribute('data-id');
    deleteUserRemote(id);
    return;
  }
  if(action==='save-master-code'){
    if(!hasRoleAtLeast('Manager')) return;
    const val = (document.getElementById('masterCodeInput').value||'').trim();
    if(!val) return;
    saveMetaRemote({masterCode: val});
    delete state.formTemp.masterCodeInput;
    showToast(t(STR.savedOk));
    return;
  }

  /* ---- General app actions ---- */
  if(action==='nav'){
    const view = el.getAttribute('data-view'); const section = el.getAttribute('data-section');
    if(view==='dashboard' && !canOpenDashboard()){ showToast(LANG==='ar'?'لوحة التحليلات متاحة من Supervisor فأعلى':'Dashboard is available to Supervisor and above'); return; }
    if(view==='monthly' && !canOpenMonthly()){ showToast(LANG==='ar'?'التقرير الشهري متاح من Engineer فأعلى':'Monthly reports are available to Engineer and above'); return; }
    if(view==='builder' && !canOpenSettings()){ showToast(LANG==='ar'?'الإعدادات متاحة لـ Supervisor فأعلى':'Settings are available to Supervisor and above'); return; }
    state.view = view; state.viewSectionId = section || null; state.search=''; state.dateFrom=''; state.dateTo='';
    if(view==='list' && section) state.listMonth[section] = currentMonthKey();
    render();
    if(view==='files') refreshFilesCache();
  }
  else if(action==='list-month-step'){
    const sid = el.getAttribute('data-section'); const cur = getListMonth(sid);
    if(cur!=='all'){ state.listMonth[sid] = shiftMonthKey(cur, parseInt(el.getAttribute('data-step'),10)||0); render(); }
  }
  else if(action==='toggle-lang'){ LANG = LANG==='ar'?'en':'ar'; localStorage.setItem('qa_lang', LANG); render(); }
  else if(action==='open-account-modal'){ showAccountModal(); }
  else if(action==='close-modal'){ document.querySelectorAll('.modal-overlay').forEach(m=>m.remove()); }

  else if(action==='dashboard-period'){ state.dashboardPeriod = el.getAttribute('data-value'); render(); }

  else if(action==='new-record'){
    const sectionId = el.getAttribute('data-section'); const section = getSection(sectionId);
    const savedDraft = getFormDraft(sectionId);
    state.currentRecord = savedDraft ? savedDraft.record : newRecord(section);
    state.validationErrors[sectionId] = [];
    state.draftRestored = !!savedDraft;
    if(!state.currentRecord.date) state.currentRecord.date = todayISO();
    state.view='form'; state.viewSectionId = sectionId; render();
    if(savedDraft) showToast(t(STR.draftRestored));
  }
  else if(action==='view-record'){
    const sectionId = el.getAttribute('data-section'); const id = el.getAttribute('data-id');
    const rec = getRecords(sectionId).find(r=>r.id===id);
    if(!rec){ showToast(t(STR.noRecords)); return; }
    state.detailSectionId = sectionId; state.detailRecord = JSON.parse(JSON.stringify(rec)); state.view='detail'; render();
  }
  else if(action==='back-to-list'){
    state.view='list'; state.viewSectionId=el.getAttribute('data-section'); state.detailRecord=null; render();
  }
  else if(action==='edit-record'){
    if(!canEditRecords()){ showToast(LANG==='ar'?'ليس لديك صلاحية التعديل':'You do not have edit permission'); return; }
    const sectionId = el.getAttribute('data-section'); const id = el.getAttribute('data-id');
    const rec = getRecords(sectionId).find(r=>r.id===id);
    if(!rec){ showToast(t(STR.noRecords)); return; }
    state.currentRecord = JSON.parse(JSON.stringify(rec));
    state.validationErrors[sectionId] = [];
    state.view='form'; state.viewSectionId = sectionId; render();
  }
  else if(action==='submit-record'){
    if(!isSupervisor()){ showToast(LANG==='ar'?'اعتماد السجل متاح لـ Supervisor فقط':'Only a Supervisor can submit records'); return; }
    const sectionId=el.getAttribute('data-section'), id=el.getAttribute('data-id');
    const rec=getRecords(sectionId).find(r=>r.id===id); if(!rec) return;
    rec.approvedBy=getCurrentUser().id; rec.approvedByName=getCurrentUser().name; rec.approvedAt=new Date().toISOString(); rec.workStatus='completed';
    saveRecordRemote(sectionId,rec).then(()=>{ showToast(LANG==='ar'?'تم اعتماد السجل وإرساله':'Record submitted and approved'); render(); }).catch(()=>showToast(LANG==='ar'?'تعذر حفظ الاعتماد':'Could not save approval'));
  }
  else if(action==='toggle-work-status'){
    // Manual status control — the only thing that sets an operation's status.
    const sectionId = el.getAttribute('data-section');
    const id = el.getAttribute('data-id');
    const next = el.getAttribute('data-next')==='completed' ? 'completed' : 'working';
    const rec = getRecords(sectionId).find(r=>r.id===id);
    if(!rec){ showToast(t(STR.noRecords)); return; }
    const previous = workStatusOf(rec);
    if(previous===next) return;
    // Optimistic update so the row recolours instantly, rolled back on failure.
    rec.workStatus = next;
    rec._updated = new Date().toISOString();
    if(state.detailRecord && state.detailRecord.id===id) state.detailRecord.workStatus = next;
    render();
    saveRecordRemote(sectionId, rec).then(()=>{
      showToast(next==='completed'
        ? (LANG==='ar'?'تم وضع العملية كمنتهية':'Operation marked completed')
        : (LANG==='ar'?'أُعيدت العملية إلى قيد العمل':'Operation moved back to in progress'));
    }).catch(()=>{
      rec.workStatus = previous;
      if(state.detailRecord && state.detailRecord.id===id) state.detailRecord.workStatus = previous;
      render();
      showToast(LANG==='ar'?'تعذر حفظ حالة العملية':'Could not save the operation status');
    });
  }
  else if(action==='delete-record'){
    if(!canManageRecords()){ showToast(LANG==='ar'?'ليس لديك صلاحية الحذف':'You do not have delete permission'); return; }
    const sectionId = el.getAttribute('data-section'); const id = el.getAttribute('data-id');
    if(!confirm(t(STR.confirmDelete))) return;
    deleteRecordRemote(sectionId, id);
    showToast(t(STR.deletedOk));
  }
  else if(action==='save-record'){
    const sectionId = el.getAttribute('data-section'); const section = getSection(sectionId);
    const rec = state.currentRecord;
    /* Store dates in one canonical format so filters, sorting and analytics always match. */
    if(rec && rec.date){ const iso = normalizeDateStr(rec.date); if(iso) rec.date = iso; }
    const missing = section.fields.filter(f=> (f.required || (sectionId==='containers' && f.key==='ncReason' && rec.ncType==='other')) && (rec[f.key]===undefined || rec[f.key]===null || String(rec[f.key]).trim()===''));
    state.validationErrors[sectionId] = missing.map(f=>f.key);
    if(missing.length){ render(); showToast(t(STR.requiredMissing)); return; }
    
    updateAggregates(sectionId, rec);
    
    (async ()=>{
      try{
        await saveRecordRemote(sectionId, rec);
        clearFormDraft(sectionId);
        state.draftRestored = false;
        showToast(t(STR.savedOk));
        state.view='list'; render();
      }catch(err){
        console.error('save-record error:', err);
        showToast('Failed to save record. Check your internet connection.');
      }
    })();
  }

  else if(action==='add-group-item'){
    const key = el.getAttribute('data-group');
    const section = getSection(state.viewSectionId);
    const field = section.fields.find(f=>f.key===key);
    const item = {}; field.fields.forEach(sf=> item[sf.key] = sf.type==='image' ? [] : '');
    if(state.viewSectionId==='containers' && key==='containerDetails') item.released = false;
    if(!state.currentRecord[key]) state.currentRecord[key]=[];
    state.currentRecord[key].push(item); saveCurrentDraft(state.viewSectionId); render();
  }
  else if(action==='remove-group-item'){
    const key = el.getAttribute('data-group'); const idx = parseInt(el.getAttribute('data-index'),10);
    state.currentRecord[key].splice(idx,1); saveCurrentDraft(state.viewSectionId); render();
  }
  else if(action==='toggle-container-release'){
    if(state.viewSectionId!=='containers' || !state.currentRecord) return;
    const key = el.getAttribute('data-group'); const idx = parseInt(el.getAttribute('data-index'),10);
    const rows = asArray(state.currentRecord[key]); const item = rows[idx];
    if(!item) return;
    item.released = el.getAttribute('data-next')==='released';
    updateAggregates('containers', state.currentRecord);
    saveCurrentDraft(state.viewSectionId);
    render();
    showToast(item.released ? (LANG==='ar'?'تم إصدار الحاوية':'Container released') : (LANG==='ar'?'تم إلغاء إصدار الحاوية':'Container release undone'));
  }
  else if(action==='add-multidate'){
    const key = el.getAttribute('data-group');
    if(!state.currentRecord[key]) state.currentRecord[key]=[];
    state.currentRecord[key].push({prod:'',exp:''}); saveCurrentDraft(state.viewSectionId); render();
  }
  else if(action==='remove-multidate'){
    const key = el.getAttribute('data-group'); const idx = parseInt(el.getAttribute('data-index'),10);
    state.currentRecord[key].splice(idx,1); saveCurrentDraft(state.viewSectionId); render();
  }
  else if(action==='remove-image'){
    const path = el.getAttribute('data-field'); const idx = parseInt(el.getAttribute('data-index'),10);
    const arr = getPath(state.currentRecord, path) || [];
    const imgId = arr[idx];
    deleteImageFromDB(imgId);
    arr.splice(idx,1);
    setPath(state.currentRecord, path, arr);
    saveCurrentDraft(state.viewSectionId);
    render();
  }

  else if(action==='discard-draft'){
    const sectionId = el.getAttribute('data-section');
    const section = getSection(sectionId);
    clearFormDraft(sectionId);
    state.currentRecord = newRecord(section);
    if(!state.currentRecord.date) state.currentRecord.date = todayISO();
    state.draftRestored = false;
    render();
    showToast(t(STR.draftDiscarded));
  }

  else if(action==='clear-section-filters'){ clearSectionFilters(el.getAttribute('data-section')); render(); }
  else if(action==='export-filtered-csv'){ const sectionId=el.getAttribute('data-section'); exportSectionCSV(sectionId, r=>recordMatchesSectionFilters(sectionId,r)); }
  else if(action==='export-filtered-xlsx'){ const sectionId=el.getAttribute('data-section'); exportSectionXLSX(sectionId, r=>recordMatchesSectionFilters(sectionId,r)); }
  else if(action==='export-csv'){ exportSectionCSV(el.getAttribute('data-section')); }
  else if(action==='export-xlsx'){ exportSectionXLSX(el.getAttribute('data-section')); }
  else if(action==='export-csv-month'){
    const {month,year}=state.monthly; const prefix = `${year}-${String(month).padStart(2,'0')}`;
    const sectionId=el.getAttribute('data-section'); exportSectionCSV(sectionId, r=> recordMonthKey(r)===prefix, `${sectionId}_Monthly_${prefix}.csv`);
  }
  else if(action==='export-xlsx-month'){
    const {month,year}=state.monthly; const prefix = `${year}-${String(month).padStart(2,'0')}`;
    const sectionId=el.getAttribute('data-section'); exportSectionXLSX(sectionId, r=> recordMonthKey(r)===prefix, `${sectionId}_Monthly_${prefix}.xlsx`);
  }
  else if(action==='export-combined-month'){ exportCombinedMonth(); }
  else if(action==='export-combined-month-pdf'){ exportCombinedMonthPDF(); }
  else if(action==='share-record-pdf'){ shareRecordAsPDF(el.getAttribute('data-section'), el.getAttribute('data-id')); }
  else if(action==='share-filtered-pdf'){ shareFilteredPDF(el.getAttribute('data-section')); }
  else if(action==='share-daily-pdf'){ shareDailyPDF(el.getAttribute('data-section'), todayISO()); }
  else if(action==='export-pdf-month'){ const {month,year}=state.monthly; shareMonthlyPDF(el.getAttribute('data-section'), year, month); }
  else if(action==='download-stored-file'){
    const f = FILES_CACHE.find(x=>x.id===el.getAttribute('data-id'));
    if(f) downloadDataUrlFile(f.filename, f.dataUrl);
  }
  else if(action==='view-stored-file'){
    const f = FILES_CACHE.find(x=>x.id===el.getAttribute('data-id'));
    if(f) viewDataUrlFile(f.dataUrl);
  }
  else if(action==='share-stored-file'){
    const f = FILES_CACHE.find(x=>x.id===el.getAttribute('data-id'));
    if(f) shareStoredFileMeta(f);
  }
  else if(action==='delete-stored-file'){
    const id = el.getAttribute('data-id');
    deleteExportedFile(id).then(()=>{ FILES_CACHE = FILES_CACHE.filter(x=>x.id!==id); render(); });
  }

  else if(action==='add-builder-field'){ state.builderFields.push({labelAr:'',labelEn:'',type:'text',optionsCsv:''}); render(); }
  else if(action==='toggle-builtin-editor'){
    const sid = el.getAttribute('data-section');
    state.builtinFieldTarget = (state.builtinFieldTarget===sid) ? null : sid;
    state.builderFields = [];
    render();
  }
  else if(action==='save-builtin-fields'){
    const sid = el.getAttribute('data-section');
    if(!state.builderFields.length){ showToast(t(STR.requiredMissing)); return; }
    state.builderFields.forEach((bf,i)=>{
      const key = 'ext'+Date.now().toString(36)+i+'_'+(bf.labelEn||bf.labelAr||'field').toLowerCase().replace(/[^a-z0-9]+/g,'').slice(0,16);
      const field = {key: key, type: bf.type, label:{ar: bf.labelAr||bf.labelEn, en: bf.labelEn||bf.labelAr}};
      if(bf.type==='select'){
        field.options = (bf.optionsCsv||'').split(',').map(s=>s.trim()).filter(Boolean).map(v=>({value:v, label:{ar:v, en:v}}));
      }
      addFieldToBuiltinSection(sid, field);
    });
    state.builderFields = [];
    state.builtinFieldTarget = null;
    showToast(t(STR.savedOk));
    render();
  }
  else if(action==='remove-builtin-field'){
    const sid = el.getAttribute('data-section'); const fieldKey = el.getAttribute('data-fieldkey');
    if(!confirm(t(STR.deleteSectionConfirm))) return;
    removeFieldFromBuiltinSection(sid, fieldKey);
  }
  else if(action==='remove-builder-field'){ const idx=parseInt(el.getAttribute('data-index'),10); state.builderFields.splice(idx,1); render(); }
  else if(action==='delete-section'){
    if(!confirm(t(STR.deleteSectionConfirm))) return;
    const sid = el.getAttribute('data-section');
    deleteCustomSectionRemote(sid);
  }
  else if(action==='save-custom-section'){
    const nameAr = document.getElementById('newSecNameAr').value.trim();
    const nameEn = document.getElementById('newSecNameEn').value.trim();
    const icon = document.getElementById('newSecIcon').value.trim() || '📋';
    if(!nameAr && !nameEn){ showToast(t(STR.requiredMissing)); return; }
    const fields = [{key:'date', type:'date', label:{ar:'التاريخ', en:'Date'}, required:true}];
    state.builderFields.forEach((bf,i)=>{
      const key = 'f'+i+'_'+(bf.labelEn||bf.labelAr||'field').toLowerCase().replace(/[^a-z0-9]+/g,'').slice(0,16);
      const field = {key: key||('f'+i), type: bf.type, label:{ar: bf.labelAr||bf.labelEn, en: bf.labelEn||bf.labelAr}};
      if(bf.type==='select'){
        field.options = (bf.optionsCsv||'').split(',').map(s=>s.trim()).filter(Boolean).map(v=>({value:v, label:{ar:v, en:v}}));
      }
      fields.push(field);
    });
    const newSection = { id:'custom_'+uid(), builtin:false, icon, name:{ar:nameAr||nameEn, en:nameEn||nameAr}, listFields: fields.slice(0,4).map(f=>f.key), fields };
    saveCustomSection(newSection);
    state.builderFields = [];
    delete state.formTemp.newSecNameAr; delete state.formTemp.newSecNameEn; delete state.formTemp.newSecIcon;
    showToast(t(STR.savedOk));
    render();
  }
});

/* ===================== Init ===================== */
window.addEventListener('online', ()=>{ render(); retryPendingImageUploads(); });
window.addEventListener('offline', render);
window.addEventListener('beforeunload', ()=>{ if(state.view==='form') saveCurrentDraft(state.viewSectionId); });
window.addEventListener('load', ()=>{
  app.innerHTML = renderLoadingScreen();
  subscribeAllCoreData();
  setTimeout(()=>{ _metaReady = true; _usersReady = true; tryBootApp(); }, 6000);
});
