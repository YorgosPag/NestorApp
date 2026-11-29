/**
 * ADR-714 · ADR-650 §M10g — αναβάθμιση μορφής στο άνοιγμα: ΜΙΑ εγγραφή, μόνο για blob στην παλιά μορφή,
 * μία φορά ανά (αρχείο, revision), με προέλευση `format-upgrade` (ο ίδιος executor με κάθε αποθήκευση).
 */

import {
  blobNeedsFormatUpgrade,
  requestFormatUpgrade,
  resetFormatUpgradeClaimsForTests,
  type FormatUpgradeHost,
} from '../level-scene-format-upgrade';
import { TOPO_MINOR_LAYER_NAME } from '../../topography/contour-config';
import type { SceneModel } from '../../../types/scene';
import type { SceneWriteOrigin } from '../../../hooks/scene/scene-write-origin';

type SceneEntity = SceneModel['entities'][number];

const LAYERS = {
  lyr_1: { id: 'lyr_1', name: 'WALLS', color: '#000000', visible: true, locked: false },
  lyr_minor: { id: 'lyr_minor', name: TOPO_MINOR_LAYER_NAME, color: '#B5651D', visible: true, locked: false },
};
const onLayer = (id: string, layerId = 'lyr_1'): SceneEntity =>
  ({ id, type: 'line', layerId, visible: true }) as unknown as SceneEntity;
const sceneOf = (...entities: SceneEntity[]): SceneModel =>
  ({ entities, layersById: LAYERS, units: 'mm' }) as unknown as SceneModel;

const legacyBlob = sceneOf(onLayer('l1'), onLayer('c1', 'lyr_minor'));
const cleanBlob = sceneOf(onLayer('l1'));

function hostWith(scene: SceneModel | null) {
  const writes: Array<{ levelId: string; origin: SceneWriteOrigin | undefined }> = [];
  const host: FormatUpgradeHost = {
    getLevelScene: () => scene,
    setLevelScene: (levelId, _scene, origin) => { writes.push({ levelId, origin }); },
  };
  return { host, writes };
}

beforeEach(() => resetFormatUpgradeClaimsForTests());

describe('blobNeedsFormatUpgrade', () => {
  it('true only when the stored blob carries baked derived topo products', () => {
    expect(blobNeedsFormatUpgrade(legacyBlob)).toBe(true);
    expect(blobNeedsFormatUpgrade(cleanBlob)).toBe(false);
  });
});

describe('requestFormatUpgrade', () => {
  it('legacy blob ⇒ ONE write on the loaded level, origin `format-upgrade`', () => {
    const { host, writes } = hostWith(cleanBlob);
    expect(requestFormatUpgrade(host, 'lvl_1', { id: 'file_a', version: 12, scene: legacyBlob })).toBe(true);
    expect(writes).toEqual([{ levelId: 'lvl_1', origin: 'format-upgrade' }]);
  });

  it('clean blob ⇒ no write (idempotent after the upgrade landed)', () => {
    const { host, writes } = hostWith(cleanBlob);
    expect(requestFormatUpgrade(host, 'lvl_1', { id: 'file_a', version: 13, scene: cleanBlob })).toBe(false);
    expect(writes).toHaveLength(0);
  });

  it('same (file, revision) twice ⇒ one write; a new revision may ask again', () => {
    const { host, writes } = hostWith(cleanBlob);
    requestFormatUpgrade(host, 'lvl_1', { id: 'file_a', version: 12, scene: legacyBlob });
    requestFormatUpgrade(host, 'lvl_1', { id: 'file_a', version: 12, scene: legacyBlob });
    expect(writes).toHaveLength(1);
    requestFormatUpgrade(host, 'lvl_1', { id: 'file_a', version: 14, scene: legacyBlob });
    expect(writes).toHaveLength(2);
  });

  it('no scene in memory ⇒ no write and the claim is NOT spent', () => {
    const empty = hostWith(null);
    expect(requestFormatUpgrade(empty.host, 'lvl_1', { id: 'file_a', version: 12, scene: legacyBlob })).toBe(false);
    const loaded = hostWith(cleanBlob);
    expect(requestFormatUpgrade(loaded.host, 'lvl_1', { id: 'file_a', version: 12, scene: legacyBlob })).toBe(true);
  });
});
