/**
 * ADR-714 — executor floor-scope tests.
 *
 * ΤΟ ΣΕΝΑΡΙΟ ΤΗΣ ΖΗΜΙΑΣ (2026-07-26), κωδικοποιημένο:
 * ο χρήστης φορτώνει το ΙΔΙΟ `Ισόγειο 1.dxf` σε δύο ορόφους, επεξεργάζεται τον Α,
 * αλλάζει σε Β μέσα στο παράθυρο του 2s debounce. Πριν το ADR-714 το save εκτελούνταν
 * με τον προορισμό του Β και έγραφε τη σκηνή του Α στο αρχείο του Β — δύο όροφοι,
 * ένα `.scene.json`. Εδώ αποδεικνύεται ότι πλέον γράφει στο αρχείο του Α.
 */

import { createSceneSaveTicket } from '../scene-save-ticket';
import { executeSceneSave } from '../execute-scene-save';
import type { SceneModel } from '../../../types/scene';
import {
  TOPO_MAJOR_LAYER_NAME, TOPO_LABEL_LAYER_NAME, TOPO_SURFACE_LAYER_NAME,
} from '../../../systems/topography/contour-config';

jest.mock('../../../services/dxf-firestore.service', () => ({
  DxfFirestoreService: {
    getFileFloorScope: jest.fn(),
    findFloorFloorplanFileRecord: jest.fn(),
    findExistingFileRecord: jest.fn(),
    deriveScenePath: (p: string) => `${p.replace(/(\.[a-zA-Z0-9]+)+$/, '')}.scene.json`,
    generateFileId: () => 'file_NEW',
    autoSaveV2: jest.fn(),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DxfFirestoreService } = require('../../../services/dxf-firestore.service');

type SceneEntity = SceneModel['entities'][number];
const entity = (id: string, type: string): SceneEntity =>
  ({ id, type, layerId: 'lyr_1', visible: true }) as unknown as SceneEntity;
const scene = (...entities: SceneEntity[]): SceneModel =>
  ({
    entities,
    layersById: {},
    bounds: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } },
    units: 'mm',
  }) as unknown as SceneModel;

const FLOOR_A = 'flr_4275c4c9'; // 1ος Όροφος
const FLOOR_B = 'flr_7a0a8be2'; // Ισόγειο
const FILE_A = 'file_90ee1df2';
const FILE_B = 'file_751f0286';
const PATH_A = `companies/c/entities/floor/${FLOOR_A}/…/${FILE_A}.dxf`;
const PATH_B = `companies/c/entities/floor/${FLOOR_B}/…/${FILE_B}.dxf`;

const deps = {
  getBaselineDxfCount: jest.fn(() => 0),
  markFileTargetOrphaned: jest.fn(),
};

const ticketFor = (overrides: Partial<Parameters<typeof createSceneSaveTicket>[0]> = {}) =>
  createSceneSaveTicket({
    levelId: 'lvl_A',
    floorId: FLOOR_A,
    companyId: 'comp_1',
    userUid: 'uid_1',
    fileId: FILE_A,
    fileName: 'Ισόγειο 1.dxf',
    canonicalScenePath: null,
    saveContext: null,
    scene: scene(entity('l1', 'line'), entity('c1', 'column')),
    ...overrides,
  });

beforeEach(() => {
  jest.clearAllMocks();
  deps.getBaselineDxfCount.mockReturnValue(0);
  DxfFirestoreService.autoSaveV2.mockResolvedValue(true);
});

describe('executeSceneSave — write identity', () => {
  it('ΤΟ ΣΕΝΑΡΙΟ: εναλλαγή ορόφου μέσα στο debounce ΔΕΝ ανακατευθύνει την εγγραφή', async () => {
    // Το ticket του ορόφου Α πάγωσε στο Τ₀.
    const ticket = ticketFor();

    // …και ΤΩΡΑ (Τ₀+2s) το «τρέχον» αρχείο είναι του ορόφου Β. Ο executor δεν το βλέπει
    // ποτέ — διαβάζει μόνο το ticket. Το mock απαντά για το FILE_A του ticket.
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      storagePath: PATH_A,
      entityType: 'floor',
      entityId: FLOOR_A,
    });

    const outcome = await executeSceneSave(ticket, deps);

    expect(outcome.status).toBe('saved');
    expect(DxfFirestoreService.autoSaveV2).toHaveBeenCalledTimes(1);
    const [fileId, , , ctx] = DxfFirestoreService.autoSaveV2.mock.calls[0];
    expect(fileId).toBe(FILE_A);
    expect(ctx.canonicalScenePath).toContain(FLOOR_A);
    expect(ctx.canonicalScenePath).not.toContain(FLOOR_B);
  });

  it('ΜΠΛΟΚΑΡΕΙ όταν ο προορισμός ανήκει σε άλλον όροφο', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      storagePath: PATH_B,
      entityType: 'floor',
      entityId: FLOOR_B, // ξένος όροφος
    });

    const outcome = await executeSceneSave(ticketFor({ fileId: FILE_B }), deps);

    expect(outcome).toEqual({ status: 'blocked', reason: 'cross-floor-target' });
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });

  it('ΜΠΛΟΚΑΡΕΙ ακόμη κι όταν το path ήταν ήδη cached (cache ≠ ιδιοκτησία)', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      storagePath: PATH_B,
      entityType: 'floor',
      entityId: FLOOR_B,
    });

    const outcome = await executeSceneSave(
      ticketFor({ fileId: FILE_B, canonicalScenePath: `${PATH_B}.scene.json` }),
      deps,
    );

    expect(outcome).toEqual({ status: 'blocked', reason: 'cross-floor-target' });
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });

  it('ΜΠΛΟΚΑΡΕΙ εγγραφή που μηδενίζει τη DXF γεωμετρία', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      storagePath: PATH_A,
      entityType: 'floor',
      entityId: FLOOR_A,
    });
    deps.getBaselineDxfCount.mockReturnValue(1169);

    const outcome = await executeSceneSave(
      ticketFor({ scene: scene(entity('c1', 'column')) }),
      deps,
    );

    expect(outcome).toEqual({ status: 'blocked', reason: 'dxf-wipe' });
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });

  it('ADR-714 §2.8 — ρητό άδειασμα του χρήστη ΠΕΡΝΑ τον isDxfWipe και γράφεται', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      storagePath: PATH_A,
      entityType: 'floor',
      entityId: FLOOR_A,
    });
    deps.getBaselineDxfCount.mockReturnValue(6);

    const outcome = await executeSceneSave(
      ticketFor({ scene: scene(), explicitEmptying: true }),
      deps,
    );

    expect(outcome).toMatchObject({ status: 'saved', fileId: FILE_A, dxfCount: 0 });
    expect(DxfFirestoreService.autoSaveV2).toHaveBeenCalledTimes(1);
  });

  it('latch + skip όταν το backing doc λείπει (ADR-469 belt #2)', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue(null);

    const outcome = await executeSceneSave(ticketFor(), deps);

    expect(outcome).toEqual({ status: 'skipped', reason: 'orphaned-target' });
    expect(deps.markFileTargetOrphaned).toHaveBeenCalledWith(FILE_A);
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });
});

describe('executeSceneSave — target resolution χωρίς fileId', () => {
  it('ψάχνει ΑΝΑ ΟΡΟΦΟ, όχι ανά όνομα αρχείου', async () => {
    DxfFirestoreService.findFloorFloorplanFileRecord.mockResolvedValue({
      id: FILE_A,
      storagePath: PATH_A,
    });

    const outcome = await executeSceneSave(ticketFor({ fileId: null }), deps);

    expect(DxfFirestoreService.findFloorFloorplanFileRecord).toHaveBeenCalledWith('comp_1', FLOOR_A);
    // Το name-based lookup — που επέστρεφε αυθαίρετα ένα από τα δύο ομώνυμα — δεν καλείται.
    expect(DxfFirestoreService.findExistingFileRecord).not.toHaveBeenCalled();
    expect(outcome.status).toBe('saved');
  });

  it('πέφτει σε name-based lookup ΜΟΝΟ όταν δεν υπάρχει όροφος (legacy σκηνή)', async () => {
    DxfFirestoreService.findExistingFileRecord.mockResolvedValue({
      id: 'file_LEGACY',
      storagePath: 'companies/c/entities/project/proj_1/…/file_LEGACY.dxf',
    });

    const outcome = await executeSceneSave(ticketFor({ fileId: null, floorId: null }), deps);

    expect(DxfFirestoreService.findFloorFloorplanFileRecord).not.toHaveBeenCalled();
    expect(DxfFirestoreService.findExistingFileRecord).toHaveBeenCalledWith('comp_1', 'Ισόγειο 1.dxf');
    expect(outcome.status).toBe('saved');
  });

  it('γεννά νέο enterprise id όταν ο όροφος δεν έχει ακόμη αρχείο (γνήσιο πρώτο save)', async () => {
    DxfFirestoreService.findFloorFloorplanFileRecord.mockResolvedValue(null);

    const outcome = await executeSceneSave(
      ticketFor({ fileId: null, canonicalScenePath: `${PATH_A}.scene.json` }),
      deps,
    );

    expect(outcome.status).toBe('saved');
    expect(DxfFirestoreService.autoSaveV2.mock.calls[0][0]).toBe('file_NEW');
  });
});

/**
 * ADR-913 — εγγραφή ΓΕΝΝΗΣΗΣ: επίπεδο χωρίς αρχείο γράφει στον ντετερμινιστικό στόχο του.
 * Το FileRecord νόμιμα δεν υπάρχει ακόμη — αυτό ΔΕΝ είναι «ορφανό» (ADR-469).
 */
describe('executeSceneSave — εγγραφή γέννησης (ADR-913)', () => {
  const BIRTH_FILE = 'file_birth';
  const BIRTH_PATH = `companies/c/entities/floor/${FLOOR_A}/domains/construction/categories/floorplans/files/${BIRTH_FILE}.scene.json`;
  const birthTicket = (overrides: Partial<Parameters<typeof createSceneSaveTicket>[0]> = {}) =>
    ticketFor({ fileId: BIRTH_FILE, canonicalScenePath: BIRTH_PATH, birth: true, ...overrides });

  it('ΓΕΝΝΑ το αρχείο όταν το έγγραφο δεν υπάρχει — δεν το κρίνει ορφανό', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue(null);

    const outcome = await executeSceneSave(birthTicket(), deps);

    expect(outcome.status).toBe('saved');
    expect(deps.markFileTargetOrphaned).not.toHaveBeenCalled();
    const [fileId, , , ctx] = DxfFirestoreService.autoSaveV2.mock.calls[0];
    expect(fileId).toBe(BIRTH_FILE);
    expect(ctx.canonicalScenePath).toBe(BIRTH_PATH);
    // Ποτέ αναζήτηση: ο στόχος γέννησης ΑΝΗΚΕΙ στο επίπεδο, δεν «βρίσκεται» στον όροφο
    // (το πιο πρόσφατο αρχείο του ορόφου μπορεί να είναι PDF της διαχείρισης κτηρίου).
    expect(DxfFirestoreService.findFloorFloorplanFileRecord).not.toHaveBeenCalled();
  });

  it('ΧΩΡΙΣ τη σημαία γέννησης το ίδιο ακριβώς ticket μένει ορφανό (ADR-469 ανέπαφο)', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue(null);

    const outcome = await executeSceneSave(birthTicket({ birth: false }), deps);

    expect(outcome).toEqual({ status: 'skipped', reason: 'orphaned-target' });
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });

  it('γέννηση χωρίς path δεν έχει πού να γράψει ⇒ ορφανό, όχι ADR-293 throw', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue(null);

    const outcome = await executeSceneSave(birthTicket({ canonicalScenePath: null }), deps);

    expect(outcome).toEqual({ status: 'skipped', reason: 'orphaned-target' });
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });

  it('ΜΠΛΟΚΑΡΕΙ + latch όταν το αρχείο γέννησης είναι στον κάδο/αρχείο — ποτέ ανάσταση', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      entityType: 'floor',
      entityId: FLOOR_A,
      retired: true,
    });

    const outcome = await executeSceneSave(birthTicket(), deps);

    expect(outcome).toEqual({ status: 'blocked', reason: 'retired-target' });
    expect(deps.markFileTargetOrphaned).toHaveBeenCalledWith(BIRTH_FILE);
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });

  it('δεύτερη συνεδρία: το αρχείο γεννήθηκε ήδη ⇒ γράφει στο ΙΔΙΟ, με τους κανονικούς ελέγχους', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({ entityType: 'floor', entityId: FLOOR_A });

    const outcome = await executeSceneSave(birthTicket(), deps);

    expect(outcome.status).toBe('saved');
    expect(DxfFirestoreService.autoSaveV2.mock.calls[0][0]).toBe(BIRTH_FILE);
  });

  it('ΝΕΑ ΣΥΝΕΔΡΙΑ χωρίς σημαία γέννησης ούτε cached path: γεννημένο αρχείο ⇒ ΟΧΙ ορφανό (2026-11-15)', async () => {
    // Το `getFileFloorScope` δίνει πλέον το `processedDataPath` ως πηγή σκηνής (`fileRecordSceneSource`) —
    // πριν έλειπε το `storagePath` ⇒ 'orphaned' ⇒ latch ⇒ κάθε αλλαγή χανόταν σιωπηλά στο reload.
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      storagePath: BIRTH_PATH,
      entityType: 'floor',
      entityId: FLOOR_A,
    });

    const outcome = await executeSceneSave(
      ticketFor({ fileId: BIRTH_FILE, canonicalScenePath: null, birth: false }),
      deps,
    );

    expect(outcome.status).toBe('saved');
    expect(deps.markFileTargetOrphaned).not.toHaveBeenCalled();
    const [fileId, , , ctx] = DxfFirestoreService.autoSaveV2.mock.calls[0];
    expect(fileId).toBe(BIRTH_FILE);
    // Γράφει ΕΚΕΙ που διαβάζει η φόρτωση — όχι σε `.scene.scene.json` ούτε σε νέο αρχείο.
    expect(ctx.canonicalScenePath).toBe(BIRTH_PATH);
  });

  it('ο cross-floor φρουρός ισχύει ΚΑΙ στη γέννηση', async () => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({ entityType: 'floor', entityId: FLOOR_B });

    const outcome = await executeSceneSave(birthTicket(), deps);

    expect(outcome).toEqual({ status: 'blocked', reason: 'cross-floor-target' });
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });
});

/**
 * ADR-650 §M10g — τα παράγωγα τοπογραφίας (ισοϋψείς · ετικέτες · footprint) ξαναχτίζονται από την
 * αποτύπωση σε κάθε φόρτωση: ΠΟΤΕ στο blob. Και ο φρουρός σβησίματος μετρά την ΙΔΙΑ προβολή — μια
 * σκηνή που έμεινε μόνο με ισοϋψείς ΜΗΔΕΝΙΖΕΙ το σχέδιο, δεν το «κρατά».
 */
describe('executeSceneSave — παράγωγα τοπογραφίας (ADR-650 §M10g)', () => {
  const TOPO_LAYERS = {
    lyr_1: { id: 'lyr_1', name: 'WALLS', color: '#000000', visible: true, locked: false },
    lyr_major: { id: 'lyr_major', name: TOPO_MAJOR_LAYER_NAME, color: '#8B4513', visible: true, locked: false },
    lyr_label: { id: 'lyr_label', name: TOPO_LABEL_LAYER_NAME, color: '#8B4513', visible: true, locked: false },
    lyr_surface: { id: 'lyr_surface', name: TOPO_SURFACE_LAYER_NAME, color: '#556B2F', visible: true, locked: false },
  };
  const onLayer = (id: string, type: string, layerId: string): SceneEntity =>
    ({ id, type, layerId, visible: true }) as unknown as SceneEntity;
  const topoScene = (...entities: SceneEntity[]): SceneModel =>
    ({ ...scene(...entities), layersById: TOPO_LAYERS }) as SceneModel;
  const DERIVED = [
    onLayer('c-major', 'lwpolyline', 'lyr_major'),
    onLayer('c-label', 'text', 'lyr_label'),
    onLayer('topo-surface-existing', 'topo-surface', 'lyr_surface'),
  ];

  beforeEach(() => {
    DxfFirestoreService.getFileFloorScope.mockResolvedValue({
      storagePath: PATH_A,
      entityType: 'floor',
      entityId: FLOOR_A,
    });
  });

  it('γράφει ΜΟΝΟ το σχέδιο — τα παράγωγα αφαιρούνται, η σκηνή μνήμης μένει ανέπαφη', async () => {
    const live = topoScene(onLayer('l1', 'line', 'lyr_1'), ...DERIVED, onLayer('l2', 'line', 'lyr_1'));

    const outcome = await executeSceneSave(ticketFor({ scene: live }), deps);

    expect(outcome).toMatchObject({ status: 'saved', fileId: FILE_A, dxfCount: 2 });
    const persisted: SceneModel = DxfFirestoreService.autoSaveV2.mock.calls[0][2];
    expect(persisted.entities.map((e) => e.id)).toEqual(['l1', 'l2']);
    // Τα layers μένουν: η φόρτωση ξαναχτίζει τα παράγωγα πάνω τους, βρίσκοντάς τα με το όνομα.
    expect(Object.keys(persisted.layersById)).toEqual(Object.keys(TOPO_LAYERS));
    expect(live.entities).toHaveLength(5);
  });

  it('ΜΠΛΟΚΑΡΕΙ σκηνή που έμεινε ΜΟΝΟ με παράγωγα — οι ισοϋψείς δεν κρύβουν το σβήσιμο', async () => {
    deps.getBaselineDxfCount.mockReturnValue(49);

    const outcome = await executeSceneSave(ticketFor({ scene: topoScene(...DERIVED) }), deps);

    expect(outcome).toEqual({ status: 'blocked', reason: 'dxf-wipe' });
    expect(DxfFirestoreService.autoSaveV2).not.toHaveBeenCalled();
  });

  it('ρητό άδειασμα με τις ισοϋψείς στην οθόνη ⇒ γράφεται ΚΕΝΟ σχέδιο (όχι οι ισοϋψείς)', async () => {
    deps.getBaselineDxfCount.mockReturnValue(49);

    const outcome = await executeSceneSave(
      ticketFor({ scene: topoScene(...DERIVED), explicitEmptying: true }),
      deps,
    );

    expect(outcome).toMatchObject({ status: 'saved', dxfCount: 0 });
    expect(DxfFirestoreService.autoSaveV2.mock.calls[0][2].entities).toEqual([]);
  });

  it('χωρίς παράγωγα στη σκηνή γράφεται η ΙΔΙΑ αναφορά — καμία περιττή αντιγραφή', async () => {
    const live = topoScene(onLayer('l1', 'line', 'lyr_1'));

    await executeSceneSave(ticketFor({ scene: live }), deps);

    expect(DxfFirestoreService.autoSaveV2.mock.calls[0][2]).toBe(live);
  });
});
