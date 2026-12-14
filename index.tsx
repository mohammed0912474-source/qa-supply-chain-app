import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useMemo, useEffect, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useThemeContext } from "@/lib/theme-provider";
import {
  availableMonths,
  completedMonthlyRecords,
  filterSectionRecords,
  formatMonth,
  SAMPLE_RECORDS,
  allContainersReleased,
  SECTION_DESCRIPTIONS,
  SECTION_LABELS,
  sectionMetrics,
  type FollowUpMessage,
  type OperationType,
  type RecordStatus,
  type Section,
  type SectionFilters,
  type SupplyRecord,
} from "@/lib/operations";

type AppView = "home" | "records" | "profile" | "chat";

type Profile = {
  name: string;
  phone: string;
  email: string;
  avatarUrl: string;
};

const RECORDS_KEY = "qa-supply-chain.records.v1";
const PROFILE_KEY = "qa-supply-chain.profile.v1";
const FOLLOWUPS_KEY = "qa-supply-chain.followups.v1";
const THEME_KEY = "qa-supply-chain.theme.v1";
const DEFAULT_PROFILE: Profile = {
  name: "مسؤول الجودة",
  phone: "",
  email: "",
  avatarUrl: "",
};

const SECTION_ICONS: Record<Section, keyof typeof MaterialIcons.glyphMap> = {
  shipments: "local-shipping",
  trucks: "fact-check",
  reback: "replay",
  containers: "inventory-2",
};

const SEARCH_HINTS: Record<Section, string> = {
  shipments: "ابحث برقم البوليصة",
  trucks: "ابحث برقم العربة أو المنتج",
  reback: "ابحث باسم المنتج",
  containers: "ابحث برقم الحاوية",
};

function number(value: number) {
  return new Intl.NumberFormat("ar-SD", { maximumFractionDigits: 0 }).format(value);
}

function percentage(value: number) {
  return `${value.toFixed(1)}%`;
}

function dateLabel(date: string) {
  return new Intl.DateTimeFormat("ar-SD", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00`));
}

function SectionIcon({ section, color, size = 20 }: { section: Section; color: string; size?: number }) {
  return <MaterialIcons name={SECTION_ICONS[section]} size={size} color={color} />;
}

function MetricCard({
  label,
  value,
  unit,
  icon,
  accent,
}: {
  label: string;
  value: string;
  unit?: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  accent: string;
}) {
  const colors = useColors();
  return (
    <View style={[styles.metricCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.metricIcon, { backgroundColor: `${accent}18` }]}>
        <MaterialIcons name={icon} size={20} color={accent} />
      </View>
      <Text style={[styles.metricLabel, { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.metricValue, { color: colors.foreground }]}>
        {value} {unit ? <Text style={[styles.metricUnit, { color: colors.muted }]}>{unit}</Text> : null}
      </Text>
    </View>
  );
}

function StatusPill({ status, approved }: { status: RecordStatus; approved: boolean }) {
  const colors = useColors();
  const completed = status === "completed";
  return (
    <View
      style={[
        styles.statusPill,
        { backgroundColor: completed ? `${colors.success}18` : `${colors.warning}18` },
      ]}
    >
      <View style={[styles.statusDot, { backgroundColor: completed ? colors.success : colors.warning }]} />
      <Text style={[styles.statusText, { color: completed ? colors.success : colors.warning }]}>
        {completed ? (approved ? "منتهية ومعتمدة" : "منتهية بانتظار الاعتماد") : "قيد العمل"}
      </Text>
    </View>
  );
}

function RecordCard({ record, onPress }: { record: SupplyRecord; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`عرض سجل ${record.reference}`}
      style={({ pressed }) => [
        styles.recordCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.recordTopLine}>
        <View style={styles.recordTitleBlock}>
          <Text style={[styles.recordReference, { color: colors.foreground }]}>{record.reference}</Text>
          <Text style={[styles.recordDate, { color: colors.muted }]}>{dateLabel(record.date)}</Text>
        </View>
        <StatusPill status={record.status} approved={record.approved} />
      </View>
      <View style={[styles.recordDivider, { backgroundColor: colors.border }]} />
      <View style={styles.recordDetails}>
        <View style={styles.recordDetailItem}>
          <Text style={[styles.detailLabel, { color: colors.muted }]}>المنتج</Text>
          <Text style={[styles.detailValue, { color: colors.foreground }]} numberOfLines={1}>
            {record.product}
          </Text>
        </View>
        <View style={styles.recordDetailItem}>
          <Text style={[styles.detailLabel, { color: colors.muted }]}>الكمية</Text>
          <Text style={[styles.detailValue, { color: colors.foreground }]}>{number(record.quantity)}</Text>
        </View>
        <View style={styles.recordDetailItem}>
          <Text style={[styles.detailLabel, { color: colors.muted }]}>المعالجة</Text>
          <Text style={[styles.detailValue, { color: colors.success }]}>{percentage(record.quantity ? (record.processedQuantity / record.quantity) * 100 : 0)}</Text>
        </View>
      </View>
      <View style={styles.recordFooter}>
        <View style={styles.recordFooterMeta}>
          <Text style={[styles.recordContext, { color: colors.muted }]}>
            {record.location ?? record.vehicleNo ?? record.containerNo ?? "سجل جودة"}
          </Text>
          {record.section === "shipments" ? <Text style={[styles.releaseText, { color: record.released ? colors.success : colors.warning }]}>{record.released ? "Released" : "غير Released"}</Text> : null}
          {record.followUpActive ? <MaterialIcons name="mark-chat-unread" size={16} color={colors.warning} /> : null}
        </View>
        <MaterialIcons name="chevron-left" size={20} color={colors.muted} />
      </View>
    </Pressable>
  );
}

function SectionCard({
  section,
  records,
  onOpen,
}: {
  section: Section;
  records: SupplyRecord[];
  onOpen: () => void;
}) {
  const colors = useColors();
  const metrics = sectionMetrics(records, section);
  const latestMonth = availableMonths(records)[0] ?? "2026-10";
  const monthRecords = completedMonthlyRecords(records, latestMonth).filter((record) => record.section === section);
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`فتح قسم ${SECTION_LABELS[section]}`}
      style={({ pressed }) => [
        styles.sectionCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.sectionCardHeader}>
        <View style={[styles.sectionIcon, { backgroundColor: `${colors.primary}14` }]}>
          <SectionIcon section={section} color={colors.primary} />
        </View>
        <View style={styles.sectionTitleArea}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{SECTION_LABELS[section]}</Text>
          <Text style={[styles.sectionDescription, { color: colors.muted }]}>{SECTION_DESCRIPTIONS[section]}</Text>
        </View>
        <MaterialIcons name="arrow-back-ios" size={16} color={colors.muted} />
      </View>
      <View style={[styles.sectionStats, { borderTopColor: colors.border }]}>
        <View>
          <Text style={[styles.sectionStatValue, { color: colors.foreground }]}>{number(monthRecords.length)}</Text>
          <Text style={[styles.sectionStatLabel, { color: colors.muted }]}>عمليات الشهر</Text>
        </View>
        <View>
          <Text style={[styles.sectionStatValue, { color: colors.foreground }]}>{number(metrics.quantity)}</Text>
          <Text style={[styles.sectionStatLabel, { color: colors.muted }]}>كمية منتهية</Text>
        </View>
        <View>
          <Text style={[styles.sectionStatValue, { color: colors.success }]}>{percentage(metrics.processingRate)}</Text>
          <Text style={[styles.sectionStatLabel, { color: colors.muted }]}>نسبة المعالجة</Text>
        </View>
      </View>
    </Pressable>
  );
}

function FilterBar({
  section,
  filters,
  months,
  onChange,
}: {
  section: Section;
  filters: SectionFilters;
  months: string[];
  onChange: (next: SectionFilters) => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.filterPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.searchRow}>
        <MaterialIcons name="search" size={21} color={colors.muted} />
        <TextInput
          value={filters.query}
          onChangeText={(query) => onChange({ ...filters, query })}
          placeholder={SEARCH_HINTS[section]}
          placeholderTextColor={colors.muted}
          style={[styles.searchInput, { color: colors.foreground }]}
          returnKeyType="search"
          accessibilityLabel={SEARCH_HINTS[section]}
          maxLength={120}
        />
        {filters.query ? (
          <Pressable onPress={() => onChange({ ...filters, query: "" })} accessibilityLabel="مسح البحث">
            <MaterialIcons name="close" size={19} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.monthRow}>
        <Text style={[styles.filterLabel, { color: colors.muted }]}>الملف الشهري</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthChips}>
          <Pressable
            onPress={() => onChange({ ...filters, month: "" })}
            style={[styles.monthChip, { borderColor: !filters.month ? colors.primary : colors.border, backgroundColor: !filters.month ? `${colors.primary}12` : "transparent" }]}
            accessibilityRole="button"
            accessibilityLabel="كل الأشهر"
          >
            <Text style={[styles.monthChipText, { color: !filters.month ? colors.primary : colors.muted }]}>الكل</Text>
          </Pressable>
          {months.map((month) => (
            <Pressable
              key={month}
              onPress={() => onChange({ ...filters, month })}
              style={[styles.monthChip, { borderColor: filters.month === month ? colors.primary : colors.border, backgroundColor: filters.month === month ? `${colors.primary}12` : "transparent" }]}
              accessibilityRole="button"
              accessibilityLabel={`اختيار ${formatMonth(month)}`}
            >
              <Text style={[styles.monthChipText, { color: filters.month === month ? colors.primary : colors.muted }]}>{formatMonth(month)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function DetailModal({
  record, onClose, onRelease, onApprove, onFollowUp,
}: {
  record: SupplyRecord | null;
  onClose: () => void;
  onRelease: (recordId: string) => void;
  onApprove: (recordId: string) => void;
  onFollowUp: (recordId: string, message: string) => void;
}) {
  const colors = useColors();
  const [followUpText, setFollowUpText] = useState("");
  if (!record) return null;
  const releaseReady = record.section !== "shipments" || allContainersReleased(record);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={[styles.detailModal, { backgroundColor: colors.background }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>تفاصيل العملية</Text>
            <Pressable onPress={onClose} accessibilityLabel="إغلاق التفاصيل" style={styles.closeButton}>
              <MaterialIcons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <View style={[styles.detailHero, { backgroundColor: `${colors.primary}10` }]}>
            <SectionIcon section={record.section} color={colors.primary} size={28} />
            <View style={styles.detailHeroText}>
              <Text style={[styles.detailHeroReference, { color: colors.foreground }]}>{record.reference}</Text>
              <Text style={[styles.detailHeroSub, { color: colors.muted }]}>{SECTION_LABELS[record.section]} · {dateLabel(record.date)}</Text>
            </View>
            <StatusPill status={record.status} approved={record.approved} />
          </View>
          <ScrollView contentContainerStyle={styles.detailGrid}>
            <DetailItem label="المنتج" value={record.product} />
            <DetailItem label="الكمية الكاملة" value={number(record.quantity)} />
            <DetailItem label="الكمية المعالجة" value={number(record.processedQuantity)} valueColor={colors.success} />
            <DetailItem label="كمية NC" value={number(record.ncQuantity)} valueColor={colors.warning} />
            <DetailItem label="الفاقد" value={number(record.lossQuantity)} valueColor={colors.error} />
            <DetailItem label="عدد الحاويات" value={number(record.containerCount)} />
            {record.operationType ? <DetailItem label="نوع العملية" value={record.operationType === "off_loading" ? "Off Loading" : record.operationType === "cross_loading" ? "Cross Loading" : "Loading"} /> : null}
            {record.section === "shipments" ? <DetailItem label="حالة البوليصة" value={releaseReady ? "Released" : "Ready for dispatch"} valueColor={releaseReady ? colors.success : colors.warning} /> : null}
            {record.vehicleNo ? <DetailItem label="رقم العربة" value={record.vehicleNo} /> : null}
            {record.containerNo ? <DetailItem label="رقم الحاوية" value={record.containerNo} /> : null}
            {record.location ? <DetailItem label="Location" value={record.location} /> : null}
            <DetailItem label="نسبة المعالجة" value={percentage(record.quantity ? (record.processedQuantity / record.quantity) * 100 : 0)} valueColor={colors.success} />
            <DetailItem label="نسبة الفاقد" value={percentage(record.quantity ? (record.lossQuantity / record.quantity) * 100 : 0)} valueColor={colors.error} />
          </ScrollView>
          <View style={styles.detailActions}>
            {record.section === "shipments" ? <Pressable onPress={() => onRelease(record.id)} style={[styles.secondaryButton, { borderColor: record.released ? colors.success : colors.primary }]}><Text style={[styles.secondaryButtonText, { color: record.released ? colors.success : colors.primary }]}>{record.released ? "Released" : "Release"}</Text></Pressable> : null}
            {!record.approved ? <Pressable onPress={() => onApprove(record.id)} style={[styles.secondaryButton, { borderColor: colors.success }]}><Text style={[styles.secondaryButtonText, { color: colors.success }]}>اعتماد / Submit</Text></Pressable> : null}
          </View>
          <View style={styles.followUpBox}>
            <Text style={[styles.formLabel, { color: colors.foreground }]}>Follow-up في الدردشة الشخصية</Text>
            <TextInput value={followUpText} onChangeText={setFollowUpText} placeholder="اكتب ملاحظة للمستخدم" placeholderTextColor={colors.muted} style={[styles.formInput, { color: colors.foreground, backgroundColor: colors.surface, borderColor: colors.border }]} multiline />
            <Pressable onPress={() => { if (followUpText.trim()) { onFollowUp(record.id, followUpText.trim()); setFollowUpText(""); } }} style={[styles.secondaryButton, { borderColor: colors.warning }]}><Text style={[styles.secondaryButtonText, { color: colors.warning }]}>إرسال Follow-up</Text></Pressable>
          </View>
          <Pressable onPress={onClose} style={[styles.primaryButton, { backgroundColor: colors.primary }]} accessibilityRole="button">
            <Text style={styles.primaryButtonText}>إغلاق</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function DetailItem({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  const colors = useColors();
  return (
    <View style={[styles.detailItem, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.detailItemLabel, { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.detailItemValue, { color: valueColor ?? colors.foreground }]}>{value}</Text>
    </View>
  );
}

function AddRecordModal({
  visible,
  onClose,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  onSave: (record: SupplyRecord) => void;
}) {
  const colors = useColors();
  const [section, setSection] = useState<Section>("shipments");
  const [reference, setReference] = useState("");
  const [product, setProduct] = useState("");
  const [quantity, setQuantity] = useState("");
  const [status, setStatus] = useState<RecordStatus>("completed");
  const [date, setDate] = useState("");
  const [operationType, setOperationType] = useState<OperationType>("loading");

  useEffect(() => {
    if (!visible) {
      setReference("");
      setProduct("");
      setQuantity("");
      setStatus("completed");
      setDate("");
      setOperationType("loading");
      setSection("shipments");
    }
  }, [visible]);

  const save = () => {
    const parsedQuantity = Number(quantity);
    if (!reference.trim() || !product.trim() || !parsedQuantity || parsedQuantity < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      Alert.alert("بيانات ناقصة", "أدخل المرجع والمنتج والكمية والتاريخ يدوياً بصيغة YYYY-MM-DD.");
      return;
    }
    onSave({
      id: `${section}-${Date.now()}`,
      section,
      reference: reference.trim(),
      date,
      month: date.slice(0, 7),
      product: product.trim(),
      quantity: parsedQuantity,
      processedQuantity: status === "completed" ? parsedQuantity : 0,
      ncQuantity: 0,
      lossQuantity: 0,
      containerCount: section === "shipments" ? 1 : 0,
      status,
      approved: false,
      released: section !== "shipments",
      operationType,
      createdBy: "المستخدم الحالي",
    });
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={[styles.addModal, { backgroundColor: colors.background }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>إضافة سجل جديد</Text>
            <Pressable onPress={onClose} accessibilityLabel="إغلاق الإضافة" style={styles.closeButton}>
              <MaterialIcons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <Text style={[styles.formLabel, { color: colors.foreground }]}>القسم</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.formSectionRow}>
              {(Object.keys(SECTION_LABELS) as Section[]).map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setSection(item)}
                  style={[styles.formSectionChip, { borderColor: section === item ? colors.primary : colors.border, backgroundColor: section === item ? `${colors.primary}12` : colors.surface }]}
                >
                  <SectionIcon section={item} color={section === item ? colors.primary : colors.muted} size={17} />
                  <Text style={[styles.formSectionText, { color: section === item ? colors.primary : colors.muted }]}>{SECTION_LABELS[item]}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Field label="رقم المرجع" value={reference} onChangeText={setReference} placeholder="مثال: BL-26019" />
            <Field label="المنتج" value={product} onChangeText={setProduct} placeholder="اسم المنتج" />
            <Field label="التاريخ (يدوي)" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
            <Field label="الكمية" value={quantity} onChangeText={setQuantity} placeholder="0" keyboardType="numeric" />
            <Text style={[styles.formLabel, { color: colors.foreground }]}>نوع العملية</Text>
            <View style={styles.statusChoiceRow}>
              {(["loading", "off_loading", "cross_loading"] as OperationType[]).map((item) => <Pressable key={item} onPress={() => setOperationType(item)} style={[styles.statusChoice, { borderColor: operationType === item ? colors.primary : colors.border, backgroundColor: operationType === item ? `${colors.primary}12` : colors.surface }]}><Text style={[styles.statusChoiceText, { color: operationType === item ? colors.primary : colors.muted }]}>{item === "off_loading" ? "Off Loading" : item === "cross_loading" ? "Cross Loading" : "Loading"}</Text></Pressable>)}
            </View>
            <Text style={[styles.formLabel, { color: colors.foreground }]}>حالة العملية</Text>
            <View style={styles.statusChoiceRow}>
              {(["completed", "in_progress"] as RecordStatus[]).map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setStatus(item)}
                  style={[styles.statusChoice, { borderColor: status === item ? (item === "completed" ? colors.success : colors.warning) : colors.border, backgroundColor: status === item ? `${item === "completed" ? colors.success : colors.warning}12` : colors.surface }]}
                >
                  <Text style={[styles.statusChoiceText, { color: status === item ? (item === "completed" ? colors.success : colors.warning) : colors.muted }]}>{item === "completed" ? "منتهية" : "قيد العمل"}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.formHint, { color: colors.muted }]}>السجلات قيد العمل لا تدخل في التحليلات أو بطاقات العرض.</Text>
          </ScrollView>
          <Pressable onPress={save} style={[styles.primaryButton, { backgroundColor: colors.primary }]} accessibilityRole="button">
            <Text style={styles.primaryButtonText}>حفظ السجل</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: "default" | "numeric" | "email-address" | "phone-pad";
}) {
  const colors = useColors();
  return (
    <View style={styles.fieldBlock}>
      <Text style={[styles.formLabel, { color: colors.foreground }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboardType}
        style={[styles.formInput, { color: colors.foreground, backgroundColor: colors.surface, borderColor: colors.border }]}
        accessibilityLabel={label}
        maxLength={160}
      />
    </View>
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const { colorScheme, setColorScheme } = useThemeContext();
  const [activeView, setActiveView] = useState<AppView>("home");
  const [records, setRecords] = useState<SupplyRecord[]>(SAMPLE_RECORDS);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [selectedSection, setSelectedSection] = useState<Section>("shipments");
  const [filters, setFilters] = useState<SectionFilters>({ section: "shipments", query: "", month: "" });
  const [selectedRecord, setSelectedRecord] = useState<SupplyRecord | null>(null);
  const [addVisible, setAddVisible] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [followUps, setFollowUps] = useState<FollowUpMessage[]>([]);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(RECORDS_KEY), AsyncStorage.getItem(PROFILE_KEY), AsyncStorage.getItem(FOLLOWUPS_KEY)]).then(([savedRecords, savedProfile, savedFollowUps]) => {
      if (savedRecords) {
        try {
          setRecords((JSON.parse(savedRecords) as SupplyRecord[]).map((item) => ({ ...item, approved: item.approved ?? true, released: item.released ?? item.status === "completed" })));
        } catch {
          setRecords(SAMPLE_RECORDS);
        }
      }
      if (savedFollowUps) {
        try { setFollowUps(JSON.parse(savedFollowUps) as FollowUpMessage[]); } catch { setFollowUps([]); }
      }
      if (savedProfile) {
        try {
          setProfile({ ...DEFAULT_PROFILE, ...(JSON.parse(savedProfile) as Partial<Profile>) });
        } catch {
          setProfile(DEFAULT_PROFILE);
        }
      }
    });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY).then((savedTheme) => {
      if (savedTheme === "light" || savedTheme === "dark") setColorScheme(savedTheme);
    });
  }, [setColorScheme]);

  const months = useMemo(() => availableMonths(records), [records]);
  const currentMonth = months[0] ?? "2026-10";
  const completedCurrentMonth = useMemo(() => completedMonthlyRecords(records, currentMonth), [records, currentMonth]);
  const homeShipments = sectionMetrics(completedCurrentMonth, "shipments");
  const homeContainers = sectionMetrics(completedCurrentMonth, "containers");
  const filteredRecords = useMemo(() => filterSectionRecords(records, filters), [records, filters]);

  const openSection = (section: Section) => {
    setSelectedSection(section);
    setFilters({ section, query: "", month: "" });
    setActiveView("records");
  };

  const saveRecord = (record: SupplyRecord) => {
    const next = [record, ...records];
    setRecords(next);
    void AsyncStorage.setItem(RECORDS_KEY, JSON.stringify(next));
  };

  const updateRecord = (recordId: string, update: Partial<SupplyRecord>) => {
    setRecords((current) => { const next = current.map((item) => item.id === recordId ? { ...item, ...update } : item); void AsyncStorage.setItem(RECORDS_KEY, JSON.stringify(next)); return next; });
  };

  const sendFollowUp = (recordId: string, message: string) => {
    const nextMessage: FollowUpMessage = { id: `followup-${Date.now()}`, recordId, recipient: profile.name || "المستخدم الحالي", message, createdAt: new Date().toISOString(), createdBy: profile.name || "المستخدم الحالي", read: false };
    const next = [nextMessage, ...followUps];
    setFollowUps(next);
    void AsyncStorage.setItem(FOLLOWUPS_KEY, JSON.stringify(next));
    updateRecord(recordId, { followUpActive: true });
  };

  const toggleTheme = () => {
    const nextTheme = colorScheme === "light" ? "dark" : "light";
    setColorScheme(nextTheme);
    void AsyncStorage.setItem(THEME_KEY, nextTheme);
  };

  const saveProfile = async () => {
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2500);
  };

  const pickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("صلاحية الصورة", "اسمح للتطبيق بالوصول إلى الصور لاختيار صورة الملف الشخصي.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      setProfile((current) => ({ ...current, avatarUrl: result.assets[0].uri }));
    }
  };

  return (
    <ScreenContainer edges={["top", "left", "right"]} containerClassName="bg-background">
      <View style={styles.appShell} accessibilityRole="summary" nativeID="main-content" role="main" aria-label="المحتوى الرئيسي لمنظومة الجودة وسلسلة الإمداد">
          <View style={[styles.topBar, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={styles.brandBlock}>
            <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
              <MaterialIcons name="verified-user" size={21} color="#FFFFFF" />
            </View>
            <View>
              <Text style={[styles.brandTitle, { color: colors.foreground }]}>QA Supply Chain</Text>
              <Text style={[styles.brandSubtitle, { color: colors.muted }]}>منظومة الجودة وسلسلة الإمداد</Text>
            </View>
          </View>
          <View style={styles.topBarActions}>
            <Pressable
              onPress={toggleTheme}
              accessibilityRole="button"
              accessibilityLabel="تبديل المظهر"
              style={[styles.themeButton, { backgroundColor: `${colors.primary}12`, borderColor: colors.border }]}
            >
              <MaterialIcons name={colorScheme === "light" ? "dark-mode" : "light-mode"} size={18} color={colors.primary} />
            </Pressable>
            <Pressable onPress={() => setActiveView("profile")} accessibilityRole="button" accessibilityLabel="فتح الملف الشخصي">
            {profile.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: `${colors.primary}16` }]}>
                <Text style={[styles.avatarLetter, { color: colors.primary }]}>{profile.name.slice(0, 1)}</Text>
              </View>
            )}
            </Pressable>
          </View>
        </View>

        <View style={[styles.viewNav, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="tablist">
          {(["home", "records", "chat", "profile"] as AppView[]).map((view) => (
            <Pressable
              key={view}
              onPress={() => setActiveView(view)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeView === view }}
              style={[styles.viewNavItem, activeView === view && { backgroundColor: colors.background, shadowColor: colors.foreground }]}
            >
              <MaterialIcons name={view === "home" ? "dashboard" : view === "records" ? "view-list" : view === "chat" ? "chat" : "person"} size={17} color={activeView === view ? colors.primary : colors.muted} />
              <Text style={[styles.viewNavText, { color: activeView === view ? colors.primary : colors.muted }]}>{view === "home" ? "الرئيسية" : view === "records" ? "السجلات" : view === "chat" ? "الدردشة" : "الملف الشخصي"}</Text>
            </Pressable>
          ))}
        </View>

        {activeView === "home" ? (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.greetingBlock}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>لوحة المتابعة · {formatMonth(currentMonth)}</Text>
              <Text style={[styles.pageTitle, { color: colors.foreground }]}>مرحباً، {profile.name}</Text>
              <Text style={[styles.pageIntro, { color: colors.muted }]}>تابع العمليات المنتهية واتخذ القرار على أساس بيانات موثقة من أرض الواقع.</Text>
            </View>

            <View style={styles.highlightCard}>
              <View style={styles.highlightCopy}>
                <Text style={styles.highlightEyebrow}>ملخص الجودة الشهري</Text>
                <Text style={styles.highlightTitle}>كل عملية مكتملة تصنع صورة أوضح لسلسلة الإمداد.</Text>
                <Text style={styles.highlightText}>{number(completedCurrentMonth.length)} عمليات منتهية في الملف الحالي، ولا تدخل العمليات قيد العمل في أي رقم تحليلي.</Text>
              </View>
              <View style={styles.highlightIcon}><MaterialIcons name="insights" size={34} color="#D9F1F0" /></View>
            </View>

            <View style={styles.sectionHeadingRow}>
              <View>
                <Text style={[styles.sectionHeading, { color: colors.foreground }]}>مؤشرات الشهر</Text>
                <Text style={[styles.sectionSubheading, { color: colors.muted }]}>أرقام من السجلات المنتهية فقط</Text>
              </View>
              <Pressable onPress={() => setActiveView("records")} accessibilityRole="button">
                <Text style={[styles.linkText, { color: colors.primary }]}>عرض الكل</Text>
              </Pressable>
            </View>
            <View style={styles.metricsGrid}>
              <MetricCard label="العمليات المنتهية" value={number(completedCurrentMonth.length)} icon="task-alt" accent={colors.primary} />
              <MetricCard label="عدد الحاويات" value={number(homeShipments.containers)} icon="inventory-2" accent="#8B5CF6" />
              <MetricCard label="الكميات في البوالص" value={number(homeShipments.quantity)} unit="وحدة" icon="scale" accent="#0F766E" />
              <MetricCard label="نسبة المعالجة" value={percentage(homeShipments.processingRate)} icon="trending-up" accent={colors.success} />
            </View>

            <View style={styles.sectionHeadingRow}>
              <View>
                <Text style={[styles.sectionHeading, { color: colors.foreground }]}>مساحات العمل</Text>
                <Text style={[styles.sectionSubheading, { color: colors.muted }]}>كل قسم له سجل وفلترة وتحليل خاص</Text>
              </View>
            </View>
            {(Object.keys(SECTION_LABELS) as Section[]).map((section) => (
              <SectionCard key={section} section={section} records={records} onOpen={() => openSection(section)} />
            ))}

            <View style={[styles.qualityNote, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <MaterialIcons name="security" size={22} color={colors.primary} />
              <View style={styles.qualityNoteCopy}>
                <Text style={[styles.qualityNoteTitle, { color: colors.foreground }]}>قاعدة الدقة مفعّلة</Text>
                <Text style={[styles.qualityNoteText, { color: colors.muted }]}>تُحتسب NC والفقد والمعالجة آلياً من الكميات المسجلة، بينما تبقى قيد العمل خارج التحليل حتى الإنهاء.</Text>
              </View>
            </View>
          </ScrollView>
        ) : activeView === "records" ? (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.greetingBlock}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>مركز السجلات</Text>
              <Text style={[styles.pageTitle, { color: colors.foreground }]}>ملفات العمليات</Text>
              <Text style={[styles.pageIntro, { color: colors.muted }]}>اختر القسم ثم استخدم الفلترة المصممة لطريقة عمله. السجل الأحدث يظهر أولاً.</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sectionTabs}>
              {(Object.keys(SECTION_LABELS) as Section[]).map((section) => (
                <Pressable
                  key={section}
                  onPress={() => {
                    setSelectedSection(section);
                    setFilters({ section, query: "", month: "" });
                  }}
                  style={[styles.sectionTab, { backgroundColor: selectedSection === section ? colors.primary : colors.surface, borderColor: selectedSection === section ? colors.primary : colors.border }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: selectedSection === section }}
                >
                  <SectionIcon section={section} color={selectedSection === section ? "#FFFFFF" : colors.muted} size={17} />
                  <Text style={[styles.sectionTabText, { color: selectedSection === section ? "#FFFFFF" : colors.muted }]}>{SECTION_LABELS[section]}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.recordsToolbar}>
              <View>
                <Text style={[styles.sectionHeading, { color: colors.foreground }]}>{SECTION_LABELS[selectedSection]}</Text>
                <Text style={[styles.sectionSubheading, { color: colors.muted }]}>ملف شهري · {formatMonth(filters.month || currentMonth)}</Text>
              </View>
              <Pressable onPress={() => setAddVisible(true)} style={[styles.addButton, { backgroundColor: colors.primary }]} accessibilityRole="button">
                <MaterialIcons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.addButtonText}>إضافة</Text>
              </Pressable>
            </View>
            <FilterBar section={selectedSection} filters={filters} months={months} onChange={setFilters} />
            <View style={styles.resultHeader}>
              <Text style={[styles.resultCount, { color: colors.foreground }]}>{number(filteredRecords.length)} سجل</Text>
              <Text style={[styles.resultHint, { color: colors.muted }]}>يتم الحساب من المنتهية فقط</Text>
            </View>
            {filteredRecords.length > 0 ? filteredRecords.map((record) => <RecordCard key={record.id} record={record} onPress={() => setSelectedRecord(record)} />) : (
              <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <MaterialIcons name="search-off" size={32} color={colors.muted} />
                <Text style={[styles.emptyTitle, { color: colors.foreground }]}>لا توجد سجلات مطابقة</Text>
                <Text style={[styles.emptyText, { color: colors.muted }]}>جرّب تغيير الشهر أو كلمة البحث.</Text>
              </View>
            )}
            <View style={styles.sectionHeadingRow}>
              <View>
                <Text style={[styles.sectionHeading, { color: colors.foreground }]}>تحليل القسم</Text>
                <Text style={[styles.sectionSubheading, { color: colors.muted }]}>مؤشرات موثقة للعمليات المنتهية</Text>
              </View>
            </View>
            <View style={styles.metricsGrid}>
              {(() => {
                const metrics = sectionMetrics(records, selectedSection);
                return (
                  <>
                    <MetricCard label="العمليات" value={number(metrics.operations)} icon="task-alt" accent={colors.primary} />
                    <MetricCard label="الكمية" value={number(metrics.quantity)} icon="scale" accent="#0F766E" />
                    <MetricCard label="إجمالي NC" value={number(metrics.nc)} icon="report-problem" accent={colors.warning} />
                    <MetricCard label="الفاقد" value={percentage(metrics.lossRate)} icon="warning" accent={colors.error} />
                  </>
                );
              })()}
            </View>
          </ScrollView>
        ) : activeView === "chat" ? (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.greetingBlock}><Text style={[styles.eyebrow, { color: colors.primary }]}>المتابعة الداخلية</Text><Text style={[styles.pageTitle, { color: colors.foreground }]}>الدردشة الشخصية</Text><Text style={[styles.pageIntro, { color: colors.muted }]}>تصل Follow-up هنا وتبقى محفوظة حتى بعد اعتماد السجل.</Text></View>
            {followUps.length ? followUps.map((item) => <View key={item.id} style={[styles.chatMessage, { backgroundColor: colors.surface, borderColor: colors.border }]}><Text style={[styles.chatMeta, { color: colors.muted }]}>{item.createdBy} · {dateLabel(item.createdAt.slice(0, 10))}</Text><Text style={[styles.chatText, { color: colors.foreground }]}>{item.message}</Text><Text style={[styles.chatMeta, { color: item.read ? colors.muted : colors.warning }]}>{item.read ? "تمت القراءة" : "غير مقروءة"} · السجل {item.recordId}</Text></View>) : <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.border }]}><MaterialIcons name="chat-bubble-outline" size={32} color={colors.muted} /><Text style={[styles.emptyTitle, { color: colors.foreground }]}>لا توجد Follow-up</Text><Text style={[styles.emptyText, { color: colors.muted }]}>ستظهر ملاحظات المتابعة الخاصة بك هنا.</Text></View>}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.greetingBlock}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>الحساب والإعدادات</Text>
              <Text style={[styles.pageTitle, { color: colors.foreground }]}>الملف الشخصي</Text>
              <Text style={[styles.pageTitle, { color: colors.foreground }]}>الملف الشخصي</Text>
              <Text style={[styles.pageIntro, { color: colors.muted }]}>بيانات المستخدم التي تظهر داخل المنظومة وتحفظ محلياً بشكل دائم.</Text>
            </View>
            <View style={[styles.profileCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Pressable onPress={pickAvatar} accessibilityRole="button" accessibilityLabel="اختيار صورة شخصية">
                {profile.avatarUrl ? <Image source={{ uri: profile.avatarUrl }} style={styles.profileImage} /> : <View style={[styles.profileImage, styles.profileImageFallback, { backgroundColor: `${colors.primary}16` }]}><MaterialIcons name="person" size={44} color={colors.primary} /></View>}
                <View style={[styles.cameraBadge, { backgroundColor: colors.primary }]}><MaterialIcons name="photo-camera" size={14} color="#FFFFFF" /></View>
              </Pressable>
              <View style={styles.profileIntro}>
                <Text style={[styles.profileNamePreview, { color: colors.foreground }]}>{profile.name || "اسم المستخدم"}</Text>
                <Text style={[styles.profileRole, { color: colors.muted }]}>عضو فريق الجودة</Text>
              </View>
            </View>
            <Field label="اسم المستخدم" value={profile.name} onChangeText={(name) => setProfile((current) => ({ ...current, name }))} placeholder="اكتب الاسم المستخدم داخل التطبيق" />
            <Field label="رقم الهاتف" value={profile.phone} onChangeText={(phone) => setProfile((current) => ({ ...current, phone }))} placeholder="+249 ..." keyboardType="phone-pad" />
            <Field label="البريد الإلكتروني" value={profile.email} onChangeText={(email) => setProfile((current) => ({ ...current, email }))} placeholder="name@company.com" keyboardType="email-address" />
            <Text style={[styles.formHint, { color: colors.muted }]}>اضغط على الصورة لاختيار صورة من الهاتف. يتم حفظ المسار مع بيانات الحساب حتى بعد إغلاق التطبيق.</Text>
            <Pressable onPress={saveProfile} style={[styles.primaryButton, { backgroundColor: colors.primary }]} accessibilityRole="button">
              <MaterialIcons name={profileSaved ? "check" : "save"} size={19} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>{profileSaved ? "تم الحفظ بنجاح" : "حفظ بيانات الملف الشخصي"}</Text>
            </Pressable>
          </ScrollView>
        )}

        <DetailModal record={selectedRecord} onClose={() => setSelectedRecord(null)} onRelease={(id) => updateRecord(id, { released: true })} onApprove={(id) => updateRecord(id, { approved: true })} onFollowUp={sendFollowUp} />
        <AddRecordModal visible={addVisible} onClose={() => setAddVisible(false)} onSave={saveRecord} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  appShell: { flex: 1 },
  topBar: { minHeight: 76, paddingHorizontal: 18, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandBlock: { flexDirection: "row", alignItems: "center", gap: 11 },
  brandMark: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  brandTitle: { fontSize: 15, fontWeight: "900", letterSpacing: 0.1 },
  brandSubtitle: { fontSize: 11, marginTop: 2 },
  topBarActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  themeButton: { width: 36, height: 36, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  avatarLetter: { fontSize: 18, fontWeight: "800" },
  viewNav: { marginHorizontal: 14, marginTop: 12, padding: 4, borderRadius: 15, borderWidth: 1, flexDirection: "row", gap: 3, shadowColor: "#102C46", shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  viewNavItem: { flex: 1, minHeight: 40, borderRadius: 11, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  viewNavText: { fontSize: 11, fontWeight: "800" },
  scrollContent: { paddingHorizontal: 16, paddingTop: 21, paddingBottom: 34, gap: 15 },
  greetingBlock: { gap: 5 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
  pageTitle: { fontSize: 28, fontWeight: "900", letterSpacing: -0.5 },
  pageIntro: { fontSize: 13, lineHeight: 21, maxWidth: 520 },
  highlightCard: { borderRadius: 18, padding: 18, backgroundColor: "#102C46", flexDirection: "row", overflow: "hidden", minHeight: 138, shadowColor: "#102C46", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  highlightCopy: { flex: 1, gap: 7 },
  highlightEyebrow: { color: "#A9E0DB", fontSize: 11, fontWeight: "800" },
  highlightTitle: { color: "#FFFFFF", fontSize: 19, lineHeight: 26, fontWeight: "800" },
  highlightText: { color: "#D4F0ED", fontSize: 12, lineHeight: 19 },
  highlightIcon: { width: 52, height: 52, borderRadius: 17, backgroundColor: "#FFFFFF18", alignItems: "center", justifyContent: "center", marginLeft: 10 },
  sectionHeadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 3 },
  sectionHeading: { fontSize: 17, fontWeight: "800" },
  sectionSubheading: { fontSize: 11, marginTop: 3 },
  linkText: { fontSize: 12, fontWeight: "800" },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  metricCard: { borderRadius: 14, borderWidth: 1, padding: 12, minHeight: 112, flexGrow: 1, flexBasis: "45%", gap: 6, shadowColor: "#102C46", shadowOpacity: 0.04, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  metricIcon: { width: 33, height: 33, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  metricLabel: { fontSize: 11, lineHeight: 16 },
  metricValue: { fontSize: 21, fontWeight: "900", marginTop: "auto" },
  metricUnit: { fontSize: 10, fontWeight: "600" },
  sectionCard: { borderRadius: 15, borderWidth: 1, padding: 14, gap: 13, shadowColor: "#102C46", shadowOpacity: 0.04, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  sectionCardHeader: { flexDirection: "row", alignItems: "center", gap: 11 },
  sectionIcon: { width: 39, height: 39, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sectionTitleArea: { flex: 1, gap: 3 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  sectionDescription: { fontSize: 11 },
  sectionStats: { flexDirection: "row", borderTopWidth: 1, paddingTop: 12, justifyContent: "space-between" },
  sectionStatValue: { fontSize: 15, fontWeight: "800" },
  sectionStatLabel: { fontSize: 10, marginTop: 3 },
  qualityNote: { borderWidth: 1, borderRadius: 16, padding: 14, flexDirection: "row", gap: 11, alignItems: "flex-start" },
  qualityNoteCopy: { flex: 1, gap: 4 },
  qualityNoteTitle: { fontSize: 13, fontWeight: "800" },
  qualityNoteText: { fontSize: 11, lineHeight: 18 },
  sectionTabs: { gap: 8, paddingVertical: 2 },
  sectionTab: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, minHeight: 38, flexDirection: "row", alignItems: "center", gap: 6 },
  sectionTabText: { fontSize: 11, fontWeight: "800" },
  recordsToolbar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  addButton: { minHeight: 38, borderRadius: 11, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 },
  addButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  filterPanel: { borderWidth: 1, borderRadius: 14, padding: 11, gap: 11 },
  searchRow: { minHeight: 44, borderWidth: 1, borderColor: "#00000012", borderRadius: 11, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", gap: 8 },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 0, textAlign: "right" },
  monthRow: { gap: 8 },
  filterLabel: { fontSize: 11, fontWeight: "700" },
  monthChips: { gap: 7 },
  monthChip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, minHeight: 30, justifyContent: "center" },
  monthChipText: { fontSize: 10, fontWeight: "700" },
  resultHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  resultCount: { fontSize: 14, fontWeight: "800" },
  resultHint: { fontSize: 10 },
  recordCard: { borderRadius: 14, borderWidth: 1, padding: 13, gap: 11, shadowColor: "#102C46", shadowOpacity: 0.035, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  recordTopLine: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  recordTitleBlock: { gap: 4 },
  recordReference: { fontSize: 15, fontWeight: "800" },
  recordDate: { fontSize: 10 },
  statusPill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 5 },
  statusDot: { width: 6, height: 6, borderRadius: 4 },
  statusText: { fontSize: 10, fontWeight: "800" },
  recordDivider: { height: StyleSheet.hairlineWidth },
  recordDetails: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  recordDetailItem: { flex: 1, gap: 4 },
  detailLabel: { fontSize: 10 },
  detailValue: { fontSize: 12, fontWeight: "700" },
  recordFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  recordFooterMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  releaseText: { fontSize: 10, fontWeight: "800" },
  recordContext: { fontSize: 10 },
  emptyState: { minHeight: 175, borderWidth: 1, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 9 },
  emptyTitle: { fontSize: 14, fontWeight: "800" },
  emptyText: { fontSize: 11 },
  profileCard: { borderWidth: 1, borderRadius: 18, padding: 18, alignItems: "center", gap: 12 },
  profileImage: { width: 90, height: 90, borderRadius: 45 },
  profileImageFallback: { alignItems: "center", justifyContent: "center" },
  cameraBadge: { width: 27, height: 27, borderRadius: 14, position: "absolute", right: -2, bottom: 1, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFFFFF" },
  profileIntro: { alignItems: "center", gap: 3 },
  profileNamePreview: { fontSize: 17, fontWeight: "800" },
  profileRole: { fontSize: 11 },
  fieldBlock: { gap: 7 },
  formLabel: { fontSize: 12, fontWeight: "700" },
  formInput: { minHeight: 45, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, fontSize: 13, textAlign: "right" },
  formHint: { fontSize: 11, lineHeight: 18 },
  primaryButton: { minHeight: 46, borderRadius: 11, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7, marginTop: 8 },
  primaryButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  secondaryButton: { minHeight: 42, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  secondaryButtonText: { fontSize: 12, fontWeight: "800" },
  detailActions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  followUpBox: { gap: 8 },
  chatMessage: { borderWidth: 1, borderRadius: 14, padding: 13, gap: 7 },
  chatMeta: { fontSize: 10 },
  chatText: { fontSize: 13, lineHeight: 20 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.995 }] },
  modalBackdrop: { flex: 1, backgroundColor: "#10182788", justifyContent: "flex-end" },
  detailModal: { maxHeight: "88%", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 16 },
  addModal: { maxHeight: "92%", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 12 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalTitle: { fontSize: 18, fontWeight: "900" },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  detailHero: { borderRadius: 16, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  detailHeroText: { flex: 1, gap: 3 },
  detailHeroReference: { fontSize: 16, fontWeight: "800" },
  detailHeroSub: { fontSize: 11 },
  detailGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9, paddingBottom: 4 },
  detailItem: { borderWidth: 1, borderRadius: 12, padding: 11, flexBasis: "47%", flexGrow: 1, gap: 5 },
  detailItemLabel: { fontSize: 10 },
  detailItemValue: { fontSize: 14, fontWeight: "800" },
  formContent: { gap: 13, paddingBottom: 8 },
  formSectionRow: { gap: 8 },
  formSectionChip: { minHeight: 38, borderRadius: 11, borderWidth: 1, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 5 },
  formSectionText: { fontSize: 10, fontWeight: "700" },
  statusChoiceRow: { flexDirection: "row", gap: 9 },
  statusChoice: { flex: 1, minHeight: 42, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  statusChoiceText: { fontSize: 12, fontWeight: "800" },
});
