# QA Supply Chain — Technical Audit

## Completed in this release

- Truck Excel export now follows the requested 17-column order from the first three truck workbook images.
- `Products Loaded` is exported as one product per line with product, quantity, unit, production date, and expiry date; the column is fixed to a practical width and cells use wrapping.
- Each shipment container now has its own `Container Date` field.
- Every signed-in user can edit records. Delete remains restricted by the existing role permission.
- Records preserve the original creator and also record the last editor and last edit identity.
- Private follow-ups remain stored after submission/approval and are displayed in the private chat area and profile area.
- Private chat subscription is reconnected after login and prevents duplicate listeners.
- JavaScript syntax checks passed for all application files and the Firebase/PWA files.

## Security findings

The current application uses an in-app username/password layer rather than Firebase Authentication. Therefore Firestore cannot cryptographically identify the signed-in user. The included rules deliberately keep compatibility with the existing app and limit document size and paths, but they cannot provide real per-user authorization. Do not publish rules that require `request.auth` until Firebase Auth (anonymous or account-based) is enabled in the application.

The correct next security phase is Firebase Auth plus server-side role checks or callable Cloud Functions. Client-side role checks alone must be treated as UI controls, not as a security boundary.

## Deployment

Upload the files from the accompanying ZIP while preserving the `fonts/` folder. After publishing, hard-refresh once if an older Service Worker is still active; the Service Worker uses network-first loading for the application shell and removes old caches on activation.
