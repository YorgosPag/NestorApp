/**
 * level-file-less-target — τι στόχο αποθήκευσης παίρνει ένα επίπεδο ΧΩΡΙΣ `sceneFileId` (ADR-913).
 *
 * Η απόφαση ζει εδώ και όχι μέσα στο effect του `useLevelSceneLoader`, ώστε να εκτελείται
 * σε test χωρίς React/Firestore: ο loader δίνει μια «θύρα» προς τον auto-save manager και
 * παίρνει πίσω ΜΙΑ απάντηση — `'keep'` (ο στόχος είναι σωστός/άνοιξε) ή `'reset'` (κλείσ' τον).
 *
 * ## Οι κανόνες, με τη σειρά
 *
 *  1. **Εισαγωγή που περιμένει το link της** → ο στόχος της ΔΕΝ σκεπάζεται ποτέ από στόχο
 *     γέννησης. Αν είναι ακόμη ανοιχτός μένει· αν όχι, ο στόχος κλείνει (όπως πριν το ADR-913).
 *  2. **Χωρίς κάτοχο** (επίπεδο ακινήτου, ή άγνωστη εταιρεία) → κλειστός, όπως πριν.
 *  3. **Στόχος που έχει κριθεί ορφανός/αποσυρμένος** αυτή τη συνεδρία → κλειστός (ADR-469).
 *  4. **Ήδη ανοιχτός ο ίδιος στόχος** → τίποτα (καμία επανεγγραφή state ανά `levels` snapshot).
 *  5. Αλλιώς ανοίγει ο στόχος γέννησης ΤΟΥ ΙΔΙΟΥ του επιπέδου — ποτέ κληρονομημένος από το
 *     προηγούμενο επίπεδο, άρα ο κανόνας του ADR-399 ισχύει ακέραιος.
 *
 * @module subapps/dxf-viewer/systems/levels/level-file-less-target
 * @see docs/centralized-systems/reference/adrs/ADR-913-level-drawing-birth.md
 */

import type { DxfSaveContext } from '../../services/dxf-firestore.types';
import { resolveLevelDrawingBirthTarget, type DrawingBearingLevel } from './level-drawing-birth';

/** Ό,τι χρειάζεται η απόφαση από τον auto-save manager (δομικό υποσύνολό του). */
export interface FileTargetPort {
  readonly fileRecordId: string | null;
  readonly saveContext: DxfSaveContext | null;
  getPendingLevelFileTarget(levelId: string): string | null;
  isFileTargetOrphaned(fileId: string | null | undefined): boolean;
  markFileTargetUnborn(fileId: string, birthContext: DxfSaveContext): void;
  setSaveContext(ctx: DxfSaveContext | null): void;
  setCurrentFileName(fileName: string | null): void;
  setFileRecordId(id: string | null): void;
}

/** `'keep'` = ο στόχος είναι ο σωστός· `'reset'` = ο καλών πρέπει να τον κλείσει. */
export type FileLessTargetDecision = 'keep' | 'reset';

export function openFileLessLevelTarget(
  port: FileTargetPort,
  level: DrawingBearingLevel | null | undefined,
  companyId: string | null | undefined,
): FileLessTargetDecision {
  if (!level) return 'reset';

  const pendingImport = port.getPendingLevelFileTarget(level.id);
  if (pendingImport) return port.fileRecordId === pendingImport ? 'keep' : 'reset';

  const birth = resolveLevelDrawingBirthTarget(level, companyId);
  if (!birth || port.isFileTargetOrphaned(birth.fileId)) return 'reset';

  const alreadyOpen =
    port.fileRecordId === birth.fileId
    && port.saveContext?.canonicalScenePath === birth.saveContext.canonicalScenePath;
  if (alreadyOpen) return 'keep';

  // Σειρά: πρώτα το context γέννησης (ταξιδεύει με το ticket), μετά όνομα, τελευταίο το id —
  // το `setFileRecordId` κλειδώνει cache με το όνομα και το context που βρίσκει ήδη στη θέση τους.
  port.markFileTargetUnborn(birth.fileId, birth.saveContext);
  port.setSaveContext(birth.saveContext);
  port.setCurrentFileName(birth.fileName);
  port.setFileRecordId(birth.fileId);
  return 'keep';
}

/**
 * 🛡️ ADR-714 §2.9 — η απόφαση για επίπεδο με **εισαγωγή που περιμένει τη σύνδεσή της** πάνω από
 * άλλο αρχείο (ή χωρίς αρχείο). `null` = καμία τέτοια εισαγωγή: ο loader ακολουθεί τον κανονικό
 * δρόμο. Αλλιώς ο στόχος της εισαγωγής **δεν** σκεπάζεται ποτέ από το παλιό `sceneFileId`:
 * `'keep'` όσο είναι ακόμη ανοιχτός, `'reset'` αν τον αντικατέστησε κάτι άλλο στο μεταξύ —
 * ποτέ επαναφορά στο παλιό αρχείο, που θα έγραφε τη νέα σκηνή πάνω στην έκδοση που αντικαθιστά.
 */
export function pendingImportTargetDecision(
  port: Pick<FileTargetPort, 'fileRecordId' | 'getPendingLevelFileTarget'>,
  levelId: string,
  sceneFileId: string | null,
): FileLessTargetDecision | null {
  const pendingImport = port.getPendingLevelFileTarget(levelId);
  if (!pendingImport || pendingImport === sceneFileId) return null;
  return port.fileRecordId === pendingImport ? 'keep' : 'reset';
}

/** Ό,τι χρειάζεται το άνοιγμα εγγράφου εισαγωγής από τον auto-save manager. */
export interface ImportDocumentPort {
  markFileTargetUnborn(fileId: string, birthContext: DxfSaveContext): void;
  setSaveContext(ctx: DxfSaveContext | null): void;
  setCurrentFileName(fileName: string | null): void;
  setFileRecordId(id: string | null, forLevelId?: string): void;
}

/**
 * 🛡️ ADR-714 §2.9 — **εισαγωγή = ΝΕΟ έγγραφο** (ISO 19650: νέα αναθεώρηση, η παλιά αρχειοθετείται).
 *
 * Εισαγωγή που δεν φέρει δικό της FileRecord κληρονομούσε σιωπηλά το αρχείο του επιπέδου και
 * το auto-save το υπεργράφε (περιστατικό 2026-11-29: 57 οντότητες → 7). Εδώ ανοίγει στόχος
 * γέννησης με **νέα** ταυτότητα (`fileId`, κομμένο από τον καλούντα μέσω enterprise-id): η πρώτη
 * αποθήκευση γεννά νέο FileRecord, το `onSceneSaved` συνδέει το επίπεδο και **μόνο τότε**
 * αρχειοθετείται η προηγούμενη έκδοση (`level-scene-link.ts`). Το παλιό blob δεν αγγίζεται.
 *
 * Δηλώνεται και ως εκκρεμής στόχος του επιπέδου (`forLevelId`), ώστε ο loader να μην τον
 * σκεπάσει με το παλιό `sceneFileId` ({@link pendingImportTargetDecision}).
 *
 * @returns Το `fileId` του νέου εγγράφου, ή `null` όταν δεν ορίζεται κάτοχος — τότε ο καλών
 *   **αρνείται** την εισαγωγή (fail-closed), δεν πέφτει πίσω στο αρχείο του επιπέδου.
 */
export function openImportDocumentTarget(
  port: ImportDocumentPort,
  level: DrawingBearingLevel,
  companyId: string | null | undefined,
  identity: { readonly fileId: string; readonly fileName: string },
): string | null {
  const birth = resolveLevelDrawingBirthTarget(level, companyId, identity);
  if (!birth) return null;
  // Ίδια σειρά με τον στόχο γέννησης: context → όνομα → id (το id κλειδώνει cache με αυτά).
  port.markFileTargetUnborn(birth.fileId, birth.saveContext);
  port.setSaveContext(birth.saveContext);
  port.setCurrentFileName(birth.fileName);
  port.setFileRecordId(birth.fileId, level.id);
  return birth.fileId;
}
