/**
 * ⚓ ADR-714 §2.9 — «η προηγούμενη έκδοση αρχειοθετείται ΜΟΝΟ μετά από επιτυχή σύνδεση».
 *
 * Πριν, η αρχειοθέτηση έτρεχε ακόμη κι όταν η σύνδεση είχε αποτύχει (το `link` επέστρεφε `void`)
 * ⇒ το επίπεδο έδειχνε ακόμη στο αρχείο που μόλις αποσύρθηκε. Εκτελεί την πραγματική
 * `switchLevelSceneFile`· mock μόνο τα σύνορα (δίκτυο, Firestore scope, γραφέας κάδου/CDE).
 *
 * Επαληθεύτηκε και ζωντανά (2026-11-29): `cad-files` → `PATCH /api/dxf-levels` → `POST …/cde`
 * με αυτή τη σειρά, και το παλιό αρχείο έγινε `SUPERSEDED` με `supersededByFileId` = νέο.
 *
 * @see ../level-scene-link.ts
 */

const getFileFloorScopeMock = jest.fn();
const supersedeMock = jest.fn();

jest.mock('../../../services/dxf-firestore.service', () => ({
  DxfFirestoreService: { getFileFloorScope: (...a: unknown[]) => getFileFloorScopeMock(...a) },
}));
jest.mock('@/services/file-record.service', () => ({
  FileRecordService: { supersedeFileRecord: (...a: unknown[]) => supersedeMock(...a) },
}));

import { switchLevelSceneFile } from '../level-scene-link';

const OLD = 'file_old';
const NEW = 'file_new';
const LEVEL = { floorId: 'flr_A', sceneFileId: OLD };

const fetchMock = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  getFileFloorScopeMock.mockResolvedValue({ entityType: 'floor', entityId: 'flr_A', storagePath: 'p' });
  supersedeMock.mockResolvedValue({ status: 'superseded' });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('switchLevelSceneFile', () => {
  it('linked ⇒ αρχειοθετεί την ΠΡΟΗΓΟΥΜΕΝΗ έκδοση με τη νέα ως αντικαταστάτη, ΜΕΤΑ τη σύνδεση', async () => {
    fetchMock.mockResolvedValue({ ok: true });
    const result = await switchLevelSceneFile(LEVEL, 'lvl_1', NEW, 'a.dxf');

    expect(result.outcome).toBe('linked');
    expect(supersedeMock).toHaveBeenCalledWith(OLD, NEW, 'company');
    expect(fetchMock.mock.invocationCallOrder[0]).toBeLessThan(supersedeMock.mock.invocationCallOrder[0]);
    expect(result.superseded).toEqual({ status: 'superseded' });
  });

  it('αποτυχία PATCH ⇒ failed και ΚΑΜΙΑ αρχειοθέτηση (το επίπεδο δείχνει ακόμη στο παλιό)', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, statusText: 'x' });
    const result = await switchLevelSceneFile(LEVEL, 'lvl_1', NEW, 'a.dxf');

    expect(result).toEqual({ outcome: 'failed', superseded: null });
    expect(supersedeMock).not.toHaveBeenCalled();
  });

  it('σφάλμα δικτύου ⇒ failed και ΚΑΜΙΑ αρχειοθέτηση', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(await switchLevelSceneFile(LEVEL, 'lvl_1', NEW, 'a.dxf')).toEqual({ outcome: 'failed', superseded: null });
    expect(supersedeMock).not.toHaveBeenCalled();
  });

  it('αρχείο άλλου ορόφου ⇒ cross-floor, ΚΑΝΕΝΑ PATCH, ΚΑΜΙΑ αρχειοθέτηση', async () => {
    getFileFloorScopeMock.mockResolvedValue({ entityType: 'floor', entityId: 'flr_B', storagePath: 'p' });
    expect(await switchLevelSceneFile(LEVEL, 'lvl_1', NEW, 'a.dxf')).toEqual({ outcome: 'cross-floor', superseded: null });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(supersedeMock).not.toHaveBeenCalled();
  });

  it('ήδη συνδεδεμένο ⇒ already-linked χωρίς δίκτυο και χωρίς αρχειοθέτηση (ιδεμποτία)', async () => {
    expect(await switchLevelSceneFile({ ...LEVEL, sceneFileId: NEW }, 'lvl_1', NEW, 'a.dxf'))
      .toEqual({ outcome: 'already-linked', superseded: null });
    expect(getFileFloorScopeMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(supersedeMock).not.toHaveBeenCalled();
  });

  it('πρώτη σύνδεση (χωρίς προηγούμενη έκδοση) ⇒ linked, τίποτα προς αρχειοθέτηση', async () => {
    fetchMock.mockResolvedValue({ ok: true });
    expect(await switchLevelSceneFile({ floorId: 'flr_A', sceneFileId: null }, 'lvl_1', NEW, 'a.dxf'))
      .toEqual({ outcome: 'linked', superseded: null });
    expect(supersedeMock).not.toHaveBeenCalled();
  });
});
