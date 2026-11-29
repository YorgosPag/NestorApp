# ADR-202: Floorplan Save Orchestrator

| Field | Value |
|-------|-------|
| **Status** | ✅ APPROVED |
| **Date** | 2026-03-12 |
| **Category** | Backend Systems / File Storage |
| **Author** | Claude Agent |

## Context

Η 4-step FileRecord save λογική επαναλαμβανόταν **σχεδόν ταυτόσημη** σε 3 floorplan services:

1. `FloorFloorplanService.saveFloorplan()` — ~40 γραμμές
2. `UnitFloorplanService.saveFloorplan()` — ~100 γραμμές (με thumbnail)
3. `BuildingFloorplanService.createFileRecord()` — ~100 γραμμές (με thumbnail)

Τα 4 steps:
1. `FileRecordService.createPendingFileRecord()` → fileId, storagePath
2. Upload binary to Firebase Storage (JSON / gzip / raw file)
3. `getDownloadURL()` → downloadUrl
4. `FileRecordService.finalizeFileRecord()` → status: ready

## Decision

Δημιουργήθηκε `FloorplanSaveOrchestrator` στο `src/services/floorplans/floorplan-save-orchestrator.ts`.

### Payload Types (Discriminated Union)

| Kind | Usage | Compression |
|------|-------|-------------|
| `json` | **Κανένας γραφέας** από 2026-11-29 (ο όροφος ανεβάζει πλέον το πρωτότυπο — ADR-922 §3.11). Μένει στην ένωση για τις παλιές εγγραφές | None |
| `gzip-json` | Σκηνή χωρίς πρωτότυπο (Property / Building / Floor) | pako gzip |
| `raw-file` | DXF/PDF original files (Property / Building / Floor) | gzip for DXF |

### What Moved to Orchestrator

- Steps 1-4 (create → upload → URL → finalize)
- Thumbnail generation (optional, non-blocking)
- Upload compression logic (gzip for DXF/JSON, raw for PDF)
- **`resolveFloorplanUpload({ originalFile?, scene? }) ⇒ { ext, contentType, payload } | null`** (2026-11-29, ADR-922 §3.11) —
  η ΜΙΑ απόφαση «τι ανεβαίνει». Το πρωτότυπο κερδίζει πάντα (`raw-file`, gzip μόνο για DXF· `ext` από το όνομα,
  default `dxf`· `contentType` = `file.type` ή `application/pdf`/`application/dxf`). Χωρίς πρωτότυπο ⇒ σκηνή
  `gzip-json` με `ext: 'json'`. Τίποτα ⇒ `null`. Ήταν αντίγραφο σε Property και Building· ο όροφος το χρειαζόταν τρίτο.
- **Step 5 — αίτηση επεξεργασίας** (2026-11-29, ADR-922 §3.11): πρωτότυπο που ο server επεξεργάζεται
  (`floorplanProcessKindOf` ⇒ DXF/PDF) ⇒ `requestFloorplanProcessing(fileId)` (fire-and-forget, gateway). Μοντέλο
  Autodesk APS: ανέβασμα ⇒ **ρητή** αίτηση μετατροπής. Ο post-finalize hook τρέχει **μόνο** στον server, άρα πριν
  κανένα ανέβασμα του orchestrator (browser) δεν τη ζητούσε. Ο ίδιος βοηθός χρησιμοποιείται και από το `useFloorplanUpload`.

### What Stays in Services

- Input validation (scene data present, file type checks)
- `RealtimeService.dispatch()` calls (service-specific events)
- Legacy fallback reads (Unit: `unit_floorplans`, Building: `building_floorplans`)
- `DxfFirestoreService` integration (Building: `saveToStorage()`)

## Files Created

- `src/services/floorplans/floorplan-save-orchestrator.ts` — Centralized save logic

## Files Modified

| File | Lines Removed | Change |
|------|---------------|--------|
| `FloorFloorplanService.ts` | ~30 | Steps 1-4 → `FloorplanSaveOrchestrator.save()` |
| `UnitFloorplanService.ts` | ~80 | Steps 1-5 → `FloorplanSaveOrchestrator.save()` |
| `BuildingFloorplanService.ts` | ~90 | `createFileRecord()` → `FloorplanSaveOrchestrator.save()` |

## Consequences

- **Positive**: ~200 lines of duplicated code → single implementation
- **Positive**: Bug fixes in save logic apply to all 3 services automatically
- **Positive**: New entity types can reuse the orchestrator
- **Neutral**: Services still handle their own validation and event dispatch
- **Risk**: Low — external APIs unchanged, only internal implementation refactored

## Changelog

| Date | Change |
|------|--------|
| 2026-03-12 | Initial implementation — centralized 4-step pattern |
| 2026-11-29 | **ADR-922 §3.11**: `resolveFloorplanUpload` (η ΜΙΑ απόφαση ext/contentType/payload — αντικατέστησε τα αντίγραφα Property/Building, τη χρησιμοποιεί και ο όροφος) · **Step 5** `requestFloorplanProcessing` μετά το finalize για πρωτότυπο DXF/PDF (μοντέλο APS) — ο ίδιος βοηθός στο `useFloorplanUpload` · ο όροφος ανεβάζει πλέον το **πρωτότυπο** + `userDrawingUnits` ⇒ το `json` payload δεν έχει γραφέα · το σχόλιο του κώδικα έλεγε «ADR-201» (= company-id-resolver) ⇒ διορθώθηκε σε ADR-202. |
| 2026-11-29 | **Μία ταυτότητα αρχείου κάτοψης**: `resolveFloorplanFileIdentity` (`features/floorplan-import/utils/floorplan-upload-config.ts`) — κάτοχος, ετικέτα, σκοπός, `linkedTo` — τη χρησιμοποιούν ο οδηγός (`buildFloorplanUploadConfig`) **και** το `FloorFloorplanService.saveIdentity`, που ήταν τρίτος ιδιοκτήτης με «Όροφος N» στον κώδικα (N.11), `descriptors: ['floor-N']` και **κανένα** `linkedTo` (37 αρχεία ορόφου χωρίς δεσμό κτιρίου). Η ετικέτα = `storedFloorLabel` (ADR-914 §8.18) — ο καλών (`useFloorplanImport`) τη δίνει από το `Floor` του DXF Viewer, που απέκτησε `longName` (το `/api/floors` το επέστρεφε ήδη). Το `FloorplanSaveInput` απέκτησε `linkedTo`. Η εξαίρεση του `FloorFloorplanService` στο `no-hand-floor-labels.test.ts` αφαιρέθηκε (ratchet ↓). Backfill: βλ. ADR-293 (2026-11-29). |

---

## Related Documents (Upload Architecture)

| Document | Relationship | Context |
|----------|-------------|---------|
| **[ADR-292](./ADR-292-floorplan-upload-consolidation-map.md)** | **Hub** | Full upload architecture map — all 6 paths, service diagram, consolidation roadmap |
| **[ADR-191](./ADR-191-enterprise-document-management.md)** | Upstream | FileRecord model — this orchestrator calls createPendingFileRecord/finalizeFileRecord |
| **[ADR-060](./ADR-060-building-floorplan-enterprise-storage.md)** | Consumer | Building floorplan service — one of 3 services refactored to use this orchestrator |
| **[ADR-196](./ADR-196-unit-floorplan-enterprise-filerecord.md)** | Consumer | Unit floorplan migration — adopted this orchestrator pattern |
| **[ADR-240](./ADR-240-floorplan-pipeline-unification.md)** | Downstream | Pipeline unification — extends this orchestrator with DxfSaveContext propagation |
| **[ADR-293](./ADR-293-file-naming-storage-path-ssot-audit.md)** | Audit | Naming/path SSoT audit — confirmed as compliant consumer of `buildStoragePath()` + `buildFileDisplayName()` |
