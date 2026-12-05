# ADR-054: Enterprise Upload System Consolidation

| Metadata | Value |
|----------|-------|
| **Status** | APPROVED |
| **Date** | 2026-01-01 |
| **Last Updated** | 2026-03-24 |
| **Category** | Entity Systems |
| **Author** | Γιώργος Παγώνης + Claude Code (Anthropic AI) |

---

## Summary

- **Canonical**: 5 canonical components
- **Pipeline**: pending → upload → finalize

---

## Canonical Components

| Component | File | Purpose |
|-----------|------|---------|
| `EnterprisePhotoUpload` | `src/components/ui/EnterprisePhotoUpload.tsx` | Single photo upload with preview |
| `MultiplePhotosUpload` | `src/components/ui/MultiplePhotosUpload.tsx` | Multi-slot photo management |
| `MultiplePhotosFull` | `src/components/ui/MultiplePhotosFull.tsx` | Full-size multi-photo layout |
| `MultiplePhotosCompact` | `src/components/ui/MultiplePhotosCompact.tsx` | Compact multi-photo layout |
| `useEnterpriseFileUpload` | `src/hooks/useEnterpriseFileUpload.ts` | Upload hook with Firebase Storage |

## Data Flow — Contact Photos

```
individualMapper.ts (SSoT: multiplePhotoURLs → multiplePhotos)
    ↓
ContactDetails.tsx (enhancedFormData useMemo — uses mapper output directly)
    ↓
UnifiedContactTabbedSection → IndividualFormTabRenderer
    ↓
MultiplePhotosUpload → MultiplePhotosFull → EnterprisePhotoUpload
    ↓
useAutoUploadEffect → useEnterpriseFileUpload → Firebase Storage
    ↓
handleMultiplePhotosChange (functional updater) → setEditedData
```

### Single Source of Truth

- **`individualMapper.ts`** (lines 43-81): ΜΟΝΑΔΙΚΟ σημείο μετατροπής `multiplePhotoURLs[]` → `PhotoSlot[]`
- **`ContactDetails.tsx`**: Χρησιμοποιεί ΜΟΝΟ το output του mapper, χωρίς πρόσθετη μετατροπή

### Κάτω όριο μεγέθους — «άδειο» = 0 bytes (2026-11-20)

- `UPLOAD_LIMITS.MIN_FILE_SIZE` = **1** (`src/config/file-upload-config.ts`): η ζώνη αρνείται **μόνο** το κενό αρχείο.
  Πάνω από το κενό, το αν ένα αρχείο «λέει κάτι» το κρίνει ο αναγνώστης του από το **περιεχόμενο**, όχι πήχης bytes.
  Ίδιο με τους servers της εφαρμογής (`file.size === 0`) και το Uppy (`restrictions.minFileSize` = `null`)· κανένας
  μεγάλος (Drive, Dropbox, Uppy) δεν έχει πήχη 1 KB.
- `FileUploadZone` prop **`minSize`** (συμμετρικό με `maxSize`, προεπιλογή η σταθερά). `0` = ο καταναλωτής κρίνει μόνος του
  την κενότητα και τη λέει inline — έτσι το τοπογραφικό (`SurveyFilePicker`, άρνηση `empty` του `survey-file-read`).
- Άρνηση: `files:validation.fileEmpty` («… είναι κενό (0 bytes)»)· αντικατέστησε το `validation.fileTooSmall`.

### Αρνήσεις inline, όχι toast (2026-11-20)

- Οι αρνήσεις επικύρωσης της `FileUploadZone` (κενό · πολύ μεγάλο) δείχνονται από το **`FileUploadRefusals`**
  (`src/components/shared/files/FileUploadRefusals.tsx`) **κάτω από τη ζώνη**, με το κοινό `Alert` (`destructive` +
  εικονίδιο, `role="alert"`) — ένα στοιχείο ανά απορριφθέν αρχείο, με όνομα και πράξη («Μέγιστο μέγεθος: …»).
- Μένουν ορατές μέχρι την **επόμενη** προσπάθεια (κάθε επιλογή αντικαθιστά τις προηγούμενες)· τα έγκυρα αρχεία της ίδιας
  επιλογής προχωρούν. Το πεδίο τις δείχνει με `aria-describedby` + `aria-invalid`.
- Έξω από το κλικάρισιμο `<section>`: κλικ στο μήνυμα δεν ξανανοίγει τον επιλογέα.
- Πρότυπο GOV.UK Design System (file upload: «The selected file is empty» / «must be smaller than …») και Carbon
  (file uploader: σφάλμα ανά αρχείο που λέει πώς διορθώνεται). Toast μένει μόνο για συμπίεση, προειδοποίηση μεγάλου
  αρχείου και αποτυχία ανεβάσματος.
- ⚠️ Η ζώνη **δεν** ελέγχει τύπο αρχείου (μόνο το `accept` του επιλογέα, που το σύρσιμο παρακάμπτει) — ανοιχτό.

---

## Changelog

### 2026-12-05 — Επιλογή αρχείου από κλειστή θέση (`onPickWhileDisabled`) · `useStartEditWithFile` (ADR-956 Φ1/Φ2)

- **`EnterprisePhotoUpload.onPickWhileDisabled?: (file) => void`** — ενεργό ΜΟΝΟ όταν `disabled` **και** η θέση είναι άδεια: κλικ/ρίψη ⇒ ο ΙΔΙΟΣ έλεγχος (`upload.validateAndPreview`, άκυρο ⇒ καμία κλήση) ⇒ το αρχείο στον καλούντα· **κανένα** `onFileChange`, **κανένα** ανέβασμα. Η θέση δεν δείχνεται «απαγορευμένη» (`cursor-not-allowed opacity-50`) σε αυτή την κατάσταση. Compact και full μοιράζονται **έναν** ορισμό χειριστών κουτιού (`openImagePicker` · `takeDroppedFile` · `slotDisabledClass`). Χωρίς την ιδιότητα ⇒ ακριβώς η προηγούμενη συμπεριφορά. Με προεπισκόπηση ⇒ το κλικ ανοίγει την προβολή όπως πριν.
- **`src/hooks/upload/useStartEditWithFile.ts`** (εξάγεται από `@/hooks/upload`) — κρατά το αρχείο που διαλέχτηκε στην προβολή και καλεί `onStartEdit` ΜΙΑ φορά ανά κύκλο· η θέση της επεξεργασίας το παίρνει με `take()` ΜΙΑ φορά (μετά `null`) και τρέχει η **κανονική** ροή (`photoFile` ⇒ `useAutoUploadEffect` ⇒ `FileRecord`). Χρήση: συλλογή φωτογραφιών εταιρείας.
- Άγκυρες: `src/components/ui/__tests__/enterprise-photo-upload-pick-while-disabled.test.tsx` · `src/hooks/upload/__tests__/useStartEditWithFile.test.tsx`.

### 2026-12-04 — Αποδιπλασίαση αυτόματου ανεβάσματος ανά `File`, όχι ανά instance (ADR-956 (α))

Ζωντανά, σε δοκιμή στους εξομοιωτές: στη συλλογή φωτογραφιών εταιρείας η **2η** φωτογραφία έδειχνε μόνο προεπισκόπηση `blob:` και
**δεν ανέβαινε ποτέ**, χωρίς σφάλμα και χωρίς κανένα αίτημα δικτύου. Ρίζα: το guard του `useAutoUploadEffect` έκοβε όταν
`upload.success === true`, δηλαδή με κατάσταση του **instance** (`useFileUploadState.completeUpload`), που κανείς δεν μηδενίζει
όταν το `photoFile` γίνεται `null`. Όποια θέση ξαναχρησιμοποιείται για πολλά αρχεία δεχόταν ένα μόνο ανέβασμα: η συλλογή, και κατά
ανάγνωση και το `PhotosTabBase` (μία θέση χωρίς `key`). Το guard αυτό υπήρχε από την ενοποίηση (`d599906c67`).
Διόρθωση της **κλάσης**: το `upload.success` βγήκε από το guard. Το «ίδιο αρχείο ξανά» το κόβουν ήδη τα `uploadedFiles` /
`inFlightFiles` (module-scope `WeakSet`, ανά `File`) και το `failedFileRef`, ενώ το `startUpload` μηδενίζει το `success` σε κάθε
νέο ανέβασμα. Οι θέσεις του ενός αρχείου (λογότυπο, εκπρόσωπος) δεν αλλάζουν, γιατί το ίδιο `File` δεν ξανανεβαίνει. Ζώνη
ασφαλείας: το `UploadTile` της συλλογής παίρνει `key` ανά θέση (πρότυπο `MultiplePhotosFull`).
Άγκυρα: `src/hooks/upload/__tests__/useAutoUploadEffect.test.tsx`, ομάδα «ίδιο instance, μετά από επιτυχία» (δύο διαφορετικά
`File` ⇒ 2 κλήσεις · ίδιο `File` ⇒ 1). Αποτέλεσμα 5/5. Μετάλλαξη με επαναφορά του guard ⇒ 1 κόκκινο, και επανήλθε.

### 2026-11-20 — «Άδειο» = 0 bytes, όχι «κάτω από 1 KB» (ADR-920 §13.10)

Ζωντανά, ένα έγκυρο τοπογραφικό 728 bytes (117 σημεία) δεν έφτανε ποτέ στον αναγνώστη: ο πήχης 1024 του `FileUploadZone`
το απέρριπτε ως «πολύ μικρό» με toast που χάνεται — ίδιο σφάλμα για κάθε μικρό `.txt`/`.csv`/`.svg` στα έγγραφα.
`MIN_FILE_SIZE` 1024 → 1 · νέο prop `minSize` · `SurveyFilePicker` `minSize={0}` · κλειδί `validation.fileEmpty` (el + en).
Στο ίδιο βήμα: οι αρνήσεις (κενό · πολύ μεγάλο) έγιναν **inline** (`FileUploadRefusals`, `aria-describedby`) αντί για toast.
Άγκυρα: `src/components/shared/files/__tests__/upload-zone-min-size.test.tsx` (τρέχει η αληθινή ζώνη, Ζ1–Ζ4) ⇒ πράσινη· μεταλλάξεις
3/3 κόκκινες (όριο 1024 · χωρίς `minSize={0}` · πίσω σε toast).

### 2026-09-17 — Το έντυπο βεβαίωσης παγώνει σε ρίζα `server-only` (ADR-864 §19)

Το ανέβασμα μένει ο **ένας** αγωγός (`uploadEntityFile`). Όταν ένα ανεβασμένο αρχείο γίνεται **αποδεικτικό** βεβαίωσης,
ο διακομιστής το **αντιγράφει** σε `mandate-evidence/{ownerPropertyId}/{mevd_*}` (sha256 μέσω `lib/storage/sha256-pass-through.ts`,
όριο `UPLOAD_LIMITS.MAX_FILE_SIZE`, GCS temporary hold **μετά** την εγγραφή). Αιτία: το πρωτότυπο ζει στο `companies/{agency}/…`
όπου μέλος της εταιρείας έχει `delete`, και το `FileRecord.hold` δεν επιβάλλεται από κανέναν κανόνα (ανοιχτό, ADR-864 §19.8).
Το `sha256PassThrough` αντικατέστησε και τα δύο αντίγραφα «`createHash` + `Transform`» του backup.

### 2026-09-16 — Ο πυρήνας του ανεβάσματος οντότητας έγινε συνάρτηση (ADR-864 §18)

**Αφορμή**: το υπογεγραμμένο έντυπο κλειστής διάθεσης (ADR-864 §18.4 Δ1) χρειάστηκε **τον ίδιο** αγωγό με τον διαχειριστή αρχείων **και** την ταυτότητα του αρχείου (`fileId`), που το `useFileUpload` δεν επέστρεφε.

**Λύση** (N.0.2 — εξαγωγή, όχι αντίγραφο):
1. **`services/filesystem/upload-entity-file.ts`** — `uploadEntityFile(spec, file) → { fileId, displayName }`: βήματα Α (`createPendingFileRecordWithPolicy`) · Β (`uploadBytes` + μη μπλοκάρουσα μικρογραφία) · Γ (`finalizeFileRecordWithPolicy`). Ο έλεγχος ταυτότητας (`validateUploadAuth`) μένει στον καλούντα.
2. **`useFileUpload`** καλεί τη συνάρτηση (302 → 265 γρ.)· σημεία εισόδου, ταξινόμηση AI, ειδοποιήσεις και ίχνος μένουν στον hook.
3. **`ENTITY_TYPES.OWNER_PROPERTY`** (`owner_property`) — έγγραφα γραφείου δεμένα σε αγγελία ιδιώτη, στο `companies/{c}/entities/owner_property/{id}/…`. Κανένας νέος κανόνας αποθήκευσης (το κανονικό μπλοκ δεν απαριθμεί τύπους).

### 2026-03-24 — Deprecated Legacy Upload Methods Removed from PDFProcessor

**Πρόβλημα**: `PDFProcessor` περιείχε ~200 γραμμές deprecated code (`uploadFloorPlan()`, `cleanupExistingFiles()`, `uploadToStorage()`, `updateFirestoreFloor()`) που χρησιμοποιούσαν legacy `floor-plans/` paths χωρίς companyId isolation.

**Λύση**:
1. **PDFProcessor.ts**: Αφαίρεση 4 deprecated methods (~200 LOC). Διατήρηση `getStoragePath()` (interface contract) + `getCanonicalStoragePath()` + `uploadFloorplanCanonical()` (enterprise flow)
2. **UnifiedUploadService.ts**: `uploadPDF()` + `handlePDFUpload()` πετάνε σαφές error → redirect σε `pdfProcessor.uploadFloorplanCanonical()`
3. **test-upload/page.tsx**: Αντικατάσταση `LEGACY_STORAGE_PATHS.CONTACTS_PHOTOS` → `buildStoragePath()` canonical

**Αρχεία**:
- `src/services/upload/processors/PDFProcessor.ts` — removed deprecated methods
- `src/services/upload/UnifiedUploadService.ts` — deprecated uploadPDF() throws clear error
- `src/app/test-upload/page.tsx` — canonical path via buildStoragePath()

**DxfFirestoreService**: Legacy fallback (`dxf-scenes/{fileId}/scene.json`) ΔΙΑΤΗΡΗΘΗΚΕ — χρησιμοποιείται ακόμα από BuildingFloorplanService, CADProcessor, Migration004 που δεν παρέχουν canonicalScenePath.

### 2026-03-24 — Zero Hardcoded Paths: LEGACY_STORAGE_PATHS as SSoT for ALL Legacy References

**Πρόβλημα**: 12+ αρχεία χρησιμοποιούσαν hardcoded string literals (`'contacts/photos'`, `'floor-plans'`, `'dxf-scenes'`, `'companies/logos'`, `'attendance'`) αντί για centralized constants. Αυτό δημιουργούσε:
- Ασυνέπεια: αλλαγή path σε 1 σημείο δεν propagated
- Αδυναμία global refactoring
- Παραβίαση Single Source of Truth

**Λύση**: Αντικατάσταση ΟΛΩΝ hardcoded path strings με `LEGACY_STORAGE_PATHS.*` constants:

| Αρχείο | Πριν | Μετά |
|--------|------|------|
| `useEnterpriseFileUpload.ts` | `'contacts/photos'` | `LEGACY_STORAGE_PATHS.CONTACTS_PHOTOS` |
| `communications/page.tsx` | `'contacts/photos'` (x2) | `LEGACY_STORAGE_PATHS.CONTACTS_PHOTOS` |
| `UnifiedInbox.tsx` | `'contacts/photos'` (x2) | `LEGACY_STORAGE_PATHS.CONTACTS_PHOTOS` |
| `photo-upload.service.ts` | `'contacts/photos'`, `'companies/logos'` | `LEGACY_STORAGE_PATHS.*` |
| `api/upload/photo/route.ts` | `'contacts/photos'` | `LEGACY_STORAGE_PATHS.CONTACTS_PHOTOS` |
| `defaultUploadHandler.ts` | 6 hardcoded paths | `LEGACY_STORAGE_PATHS.*` |
| `PDFProcessor.ts` | `'floor-plans/'` (x3) | `LEGACY_STORAGE_PATHS.FLOOR_PLANS` |
| `dxf-firestore.service.ts` | `'dxf-scenes'` | `LEGACY_STORAGE_PATHS.DXF_SCENES` |
| `attendance-server-service.ts` | `'attendance/'` | `LEGACY_STORAGE_PATHS.ATTENDANCE` |
| `pdf-utils.ts` | `'floor-plans/'` (x3) | `LEGACY_STORAGE_PATHS.FLOOR_PLANS` |

**Νέο constant**: `COMPANIES_LOGOS: 'companies/logos'` προστέθηκε στο `LEGACY_STORAGE_PATHS`

**Αποτέλεσμα**: Μηδενικά hardcoded storage paths στο codebase. Κάθε legacy path reference δείχνει στο `domain-constants.ts` ως SSoT.

---

### 2026-03-24 — Storage Path SSoT Enforcement (Legacy Path Elimination)

**Πρόβλημα**: Πολλαπλά modules χρησιμοποιούσαν hardcoded storage paths εκτός canonical SSoT:
- `PDFProcessor`: `floor-plans/{buildingId}/{floorId}/` (χωρίς companyId isolation)
- `DxfFirestoreService`: `dxf-scenes/{fileId}/scene.json` (heuristic dual-path)
- `attendance-server-service`: `attendance/{projectId}/{date}/` (custom pattern)
- `/api/upload/photo`: User-provided `folderPath` (arbitrary paths)

**Λύση**: Enforcement του `buildStoragePath()` ως μοναδικό SSoT:
1. **domain-constants.ts**: Κεντρικοποίηση ΟΛΩΝ legacy paths στο `LEGACY_STORAGE_PATHS`
2. **PDFProcessor**: `getCanonicalStoragePath()` method + deprecation σε legacy methods
3. **DxfFirestoreService**: `storagePath` field στο DxfFileMetadata + deprecation warnings
4. **attendance-server-service**: Canonical paths μέσω `buildStoragePath()` (backward compatible)
5. **photo route**: Support canonical params (entityType/entityId) + legacy fallback
6. **pdf-utils.ts**: Entire module marked deprecated
7. **upload/index.ts**: Removed legacy `uploadFloorPDF` re-export

**Αρχεία**:
- `src/config/domain-constants.ts` — LEGACY_STORAGE_PATHS expanded
- `src/services/upload/processors/PDFProcessor.ts` — canonical method + deprecations
- `src/subapps/dxf-viewer/services/dxf-firestore.service.ts` — storagePath persistence
- `src/services/attendance/attendance-server-service.ts` — canonical with fallback
- `src/app/api/upload/photo/route.ts` — canonical params support
- `src/services/upload/index.ts` — removed legacy re-export
- `src/lib/pdf-utils.ts` — deprecation header

### 2026-02-13 — Critical Bug Fixes (VERIFIED WORKING)

> **ΣΗΜΕΙΩΣΗ**: Το photo upload pipeline λειτουργεί σωστά. ΜΗΝ ΤΡΟΠΟΠΟΙΕΙΤΕ τα παρακάτω αρχεία χωρίς σοβαρό λόγο.

**Bug 1: Duplicate photo σε 2 consecutive slots** (commit `8d894bfc`)
- **Αιτία**: `ContactDetails.tsx` `enhancedFormData` useMemo συνένωνε `getMultiplePhotoURLs(contact)` πάνω στα ήδη mapped `formData.multiplePhotos` από τον `individualMapper.ts`, διπλασιάζοντας τις εγγραφές
- **Λύση**: Αφαίρεση του redundant κώδικα μετατροπής — ο `individualMapper.ts` είναι η μοναδική πηγή αλήθειας
- **Αρχεία**: `src/components/contacts/details/ContactDetails.tsx`

**Bug 2: addCacheBuster URL corruption** (commit `1dc71775`)
- **Αιτία**: `addCacheBuster` χρησιμοποιούσε `?` separator ακόμα κι όταν το URL είχε ήδη query params, δημιουργώντας invalid double-`?` URLs
- **Λύση**: Χρήση `&` separator όταν το URL περιέχει ήδη `?`
- **Αρχεία**: `src/hooks/useCacheBusting.ts`

**Bug 3: Stale closure σε async upload callbacks** (commit `533f7e95`)
- **Αιτία**: Τα handlers στο `MultiplePhotosFull` έκλειναν πάνω σε stale `formData` state
- **Λύση**: `useRef` pattern + functional updater `setEditedData(prev => ({...prev, multiplePhotos}))` στο `ContactDetails.tsx`
- **Αρχεία**: `MultiplePhotosFull.tsx`, `MultiplePhotosCompact.tsx`, `ContactDetails.tsx`

### Αρχεία που ΔΕΝ πρέπει να αλλάξουν (σταθεροποιημένα 2026-02-13)

| Αρχείο | Λόγος |
|--------|-------|
| `src/utils/contactForm/fieldMappers/individualMapper.ts` | SSoT για multiplePhotoURLs → PhotoSlot[] |
| `src/components/contacts/details/ContactDetails.tsx` | Σωστό data flow χωρίς duplicate μετατροπή |
| `src/hooks/useCacheBusting.ts` | Σωστό URL handling με & separator |
| `src/components/ui/MultiplePhotosFull.tsx` | useRef pattern για async uploads |
| `src/components/ui/MultiplePhotosCompact.tsx` | useRef pattern για async uploads |
| `src/components/ui/EnterprisePhotoUpload.tsx` | Stable upload component |
| `src/hooks/upload/useAutoUploadEffect.ts` | Stable auto-upload trigger |

### 2026-03-24 — Dead Code Cleanup: pdf-utils.ts DELETED

- **Αφαίρεση**: `src/lib/pdf-utils.ts` (414 γραμμές) — ολόκληρο deprecated module
- **Λόγος**: Zero active imports. Όλη η λειτουργικότητα έχει μεταφερθεί στο `PDFProcessor.ts` + `UnifiedUploadService`
- **Επίδραση**: Κανένα — κανένα αρχείο δεν εισήγαγε functions από αυτό το module
- **Αρχιτεκτονική**: Εξάλειψη τελευταίου legacy PDF upload module — πλέον μόνο canonical pipeline

---

## Related Documents (Upload Architecture)

| Document | Relationship | Context |
|----------|-------------|---------|
| **[ADR-292](./ADR-292-floorplan-upload-consolidation-map.md)** | **Hub** | Full upload architecture map — all 6 paths, service diagram, consolidation roadmap |
| **[ADR-018](./ADR-018-unified-upload-service.md)** | Upstream | Foundation — Gateway + Strategy pattern this ADR builds upon |
| **[ADR-190](./ADR-190-photo-upload-ssot-consolidation.md)** | Extends | Photo upload deduplication — applies SSoT principle to photo/logo handlers |
| **[ADR-191](./ADR-191-enterprise-document-management.md)** | Downstream | FileRecord lifecycle model — documents stored via paths defined here |
| **[ADR-060](./ADR-060-building-floorplan-enterprise-storage.md)** | Sibling | Building floorplan storage migration — parallel consolidation effort |
| **[ADR-293](./ADR-293-file-naming-storage-path-ssot-audit.md)** | Audit | Naming/path SSoT audit — adoption metrics (33 call sites) and remaining violations for patterns defined here |
