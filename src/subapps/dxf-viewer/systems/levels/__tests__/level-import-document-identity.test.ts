/**
 * ⚓ ADR-714 §2.9 — «η εισαγωγή δεν γράφει ποτέ πάνω στο ανοιχτό σχέδιο».
 *
 * Περιστατικό 2026-11-29: εισαγωγή χωρίς δικό της FileRecord κληρονόμησε σιωπηλά το αρχείο του
 * ενεργού επιπέδου και το auto-save το υπεργράφηκε (57 οντότητες → 7). Κλειδώνει τις ΤΡΕΙΣ
 * καθαρές αποφάσεις πάνω στις οποίες στέκεται η εγγύηση, εκτελώντας τις πραγματικές συναρτήσεις:
 *
 *  - Κ1 `isSceneSourceMismatch` — CAS «πηγή σκηνής»: γράφουμε ΜΟΝΟ στο έγγραφο από το οποίο ήρθε η σκηνή.
 *  - Κ2 `openImportDocumentTarget` — εισαγωγή = ΝΕΟ έγγραφο· χωρίς κάτοχο ⇒ άρνηση (fail-closed).
 *  - Κ3 `pendingImportTargetDecision` — ο loader δεν ξαναστρέφει τον στόχο στο παλιό `sceneFileId`.
 *
 * Επαληθεύτηκε και ζωντανά (2026-11-29): md5/generation του `file_5eb60a3d` αμετάβλητα μετά από
 * εισαγωγή με ενεργό το επίπεδο που το έχει.
 *
 * @see ../level-file-less-target.ts
 * @see ../../../hooks/scene/scene-save-ticket.ts
 * @see docs/centralized-systems/reference/adrs/ADR-714-level-scene-write-identity.md §2.9
 */

import { isSceneSourceMismatch } from '../../../hooks/scene/scene-save-ticket';
import {
  openImportDocumentTarget,
  pendingImportTargetDecision,
  type ImportDocumentPort,
} from '../level-file-less-target';
import type { DrawingBearingLevel } from '../level-drawing-birth';
import type { DxfSaveContext } from '../../../services/dxf-firestore.types';

const OLD = 'file_old_57';
const NEW = 'file_new_import';

describe('Κ1 — isSceneSourceMismatch (CAS «πηγή σκηνής»)', () => {
  it('μπλοκάρει όταν ο προορισμός διαφέρει από το έγγραφο από το οποίο ήρθε η σκηνή', () => {
    expect(isSceneSourceMismatch({ fileId: OLD, sceneSourceFileId: NEW })).toBe(true);
  });

  it('περνά όταν προορισμός και πηγή είναι το ΙΔΙΟ έγγραφο', () => {
    expect(isSceneSourceMismatch({ fileId: NEW, sceneSourceFileId: NEW })).toBe(false);
  });

  it('δεν κρίνει όταν δεν δηλώθηκε πηγή (παλιοί δρόμοι) ή όταν δεν υπάρχει ακόμη fileId', () => {
    expect(isSceneSourceMismatch({ fileId: OLD, sceneSourceFileId: null })).toBe(false);
    expect(isSceneSourceMismatch({ fileId: OLD })).toBe(false);
    expect(isSceneSourceMismatch({ fileId: null, sceneSourceFileId: NEW })).toBe(false);
  });
});

/** Θύρα που καταγράφει τη ΣΕΙΡΑ των κλήσεων — το id κλειδώνει cache με όνομα + context. */
function recordingPort(): ImportDocumentPort & { calls: string[]; recordLevel: string | undefined } {
  const port = {
    calls: [] as string[],
    recordLevel: undefined as string | undefined,
    markFileTargetUnborn: (fileId: string, _ctx: DxfSaveContext) => { port.calls.push(`unborn:${fileId}`); },
    setSaveContext: (ctx: DxfSaveContext | null) => { port.calls.push(`ctx:${ctx?.canonicalScenePath ?? 'null'}`); },
    setCurrentFileName: (name: string | null) => { port.calls.push(`name:${name}`); },
    setFileRecordId: (id: string | null, forLevelId?: string) => {
      port.calls.push(`id:${id}`);
      port.recordLevel = forLevelId;
    },
  };
  return port;
}

const FLOOR_LEVEL = {
  id: 'lvl_1',
  name: '1ος Όροφος',
  floorId: 'flr_1',
  buildingId: 'bldg_1',
  sceneFileId: OLD,
} as unknown as DrawingBearingLevel;

describe('Κ2 — openImportDocumentTarget (εισαγωγή = ΝΕΟ έγγραφο)', () => {
  it('ανοίγει στόχο γέννησης με τη ΝΕΑ ταυτότητα — ποτέ το sceneFileId του επιπέδου', () => {
    const port = recordingPort();
    const opened = openImportDocumentTarget(port, FLOOR_LEVEL, 'comp_1', { fileId: NEW, fileName: 'regression.dxf' });

    expect(opened).toBe(NEW);
    expect(port.calls.some((c) => c.includes(OLD))).toBe(false);
    expect(port.calls[0]).toBe(`unborn:${NEW}`);
    expect(port.calls[port.calls.length - 1]).toBe(`id:${NEW}`);
    // Το νέο blob ζει στο ΔΙΚΟ του path, όχι στο path του παλιού αρχείου.
    const ctxCall = port.calls.find((c) => c.startsWith('ctx:'));
    expect(ctxCall).toContain(`${NEW}.scene.json`);
    // Δηλώνεται ως εκκρεμής στόχος ΤΟΥ επιπέδου (ώστε ο loader να μην τον σκεπάσει).
    expect(port.recordLevel).toBe(FLOOR_LEVEL.id);
  });

  it('χωρίς κάτοχο (άγνωστη εταιρεία) ⇒ null και ΚΑΜΙΑ αλλαγή στόχου (fail-closed)', () => {
    const port = recordingPort();
    expect(openImportDocumentTarget(port, FLOOR_LEVEL, null, { fileId: NEW, fileName: 'x.dxf' })).toBeNull();
    expect(port.calls).toEqual([]);
  });
});

describe('Κ3 — pendingImportTargetDecision (ο loader δεν γυρίζει στο παλιό αρχείο)', () => {
  const portWith = (fileRecordId: string | null, pending: string | null) => ({
    fileRecordId,
    getPendingLevelFileTarget: (_levelId: string) => pending,
  });

  it('χωρίς εκκρεμή εισαγωγή ⇒ null (κανονικός δρόμος)', () => {
    expect(pendingImportTargetDecision(portWith(OLD, null), 'lvl_1', OLD)).toBeNull();
  });

  it('εκκρεμής εισαγωγή που ήδη συνδέθηκε (pending === sceneFileId) ⇒ null', () => {
    expect(pendingImportTargetDecision(portWith(NEW, NEW), 'lvl_1', NEW)).toBeNull();
  });

  it('εκκρεμής εισαγωγή, στόχος ακόμη ανοιχτός ⇒ keep — ΔΕΝ ξαναστρέφεται στο παλιό sceneFileId', () => {
    expect(pendingImportTargetDecision(portWith(NEW, NEW), 'lvl_1', OLD)).toBe('keep');
  });

  it('εκκρεμής εισαγωγή, στόχος άλλαξε στο μεταξύ ⇒ reset — ποτέ επαναφορά στο παλιό αρχείο', () => {
    expect(pendingImportTargetDecision(portWith(OLD, NEW), 'lvl_1', OLD)).toBe('reset');
  });
});
