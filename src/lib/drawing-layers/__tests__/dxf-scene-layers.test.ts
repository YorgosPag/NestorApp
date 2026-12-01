/**
 * ADR-955 — ο προσαρμογέας DXF του μοντέλου επιπέδων: λίστα, μετρητής, κατάσταση εγγράφου, επικάλυψη επιλογής.
 */

import { migrateSceneLayerV1ToV2 } from '@/subapps/dxf-viewer/services/dxf-scene-migration';
import type { SceneLayer } from '@/subapps/dxf-viewer/types/entities';

import {
  dxfDocumentHiddenKeys, dxfLayerEntityCounts, dxfLayerKeyOf, dxfLayerTree, withDxfHiddenLayers,
} from '../dxf-scene-layers';

const layer = (id: string, name: string, flags: Partial<SceneLayer> = {}): SceneLayer =>
  migrateSceneLayerV1ToV2(id, { id, name, ...flags });

const LAYERS: Record<string, SceneLayer> = {
  lyr_10: layer('lyr_10', 'Layer 10'),
  lyr_2: layer('lyr_2', 'Layer 2'),
  lyr_off: layer('lyr_off', 'OFF', { visible: false }),
  lyr_frz: layer('lyr_frz', 'FROZEN', { frozen: true }),
};

describe('dxf-scene-layers', () => {
  it('το κλειδί μιας οντότητας είναι ΜΟΝΟ το `layerId` υπαρκτού layer — ποτέ το όνομα', () => {
    expect(dxfLayerKeyOf({ layerId: 'lyr_2' }, LAYERS)).toBe('lyr_2');
    expect(dxfLayerKeyOf({ layerId: 'Layer 2' }, LAYERS)).toBeNull();
    expect(dxfLayerKeyOf({ layerId: 'lyr_gone' }, LAYERS)).toBeNull();
    expect(dxfLayerKeyOf({ layerId: 42 }, LAYERS)).toBeNull();
    expect(dxfLayerKeyOf({}, LAYERS)).toBeNull();
  });

  it('μετρά οντότητες ανά layer· όσες δεν ανήκουν πουθενά δεν μετρώνται', () => {
    const counts = dxfLayerEntityCounts(
      [{ layerId: 'lyr_2' }, { layerId: 'lyr_2' }, { layerId: 'lyr_10' }, { layerId: 'lyr_gone' }, {}], LAYERS,
    );
    expect([...counts.entries()].sort()).toEqual([['lyr_10', 1], ['lyr_2', 2]]);
  });

  it('λίστα σε φυσική σειρά («Layer 2» πριν από «Layer 10»), με μετρητή ή `null` όσο δεν μετρήθηκε', () => {
    const counts = new Map([['lyr_2', 3]]);
    const tree = dxfLayerTree(LAYERS, counts);
    expect(tree.map((n) => n.name)).toEqual(['FROZEN', 'Layer 2', 'Layer 10', 'OFF']);
    expect(tree.find((n) => n.key === 'lyr_2')?.contentCount).toBe(3);
    expect(tree.find((n) => n.key === 'lyr_10')?.contentCount).toBe(0);
    expect(dxfLayerTree(LAYERS, null).every((n) => n.contentCount === null && n.children.length === 0)).toBe(true);
  });

  it('layer χωρίς όνομα ⇒ δείχνεται με το κλειδί του', () => {
    expect(dxfLayerTree({ lyr_x: layer('lyr_x', '') }, null)[0].name).toBe('lyr_x');
  });

  it('κατάσταση εγγράφου: κρυφό = σβηστό Ή παγωμένο', () => {
    expect([...dxfDocumentHiddenKeys(LAYERS)].sort()).toEqual(['lyr_frz', 'lyr_off']);
  });

  it('επικάλυψη: καμία αλλαγή ⇒ το ΙΔΙΟ αντικείμενο', () => {
    expect(withDxfHiddenLayers(LAYERS, new Set(['lyr_off', 'lyr_frz']))).toBe(LAYERS);
  });

  it('επικάλυψη: κρύβει, ανάβει, ξεπαγώνει στην ΠΡΟΒΟΛΗ — τα αμετάβλητα layers μένουν ίδια, το έγγραφο ανέγγιχτο', () => {
    const next = withDxfHiddenLayers(LAYERS, new Set(['lyr_2']));
    expect(next.lyr_2.visible).toBe(false);
    expect(next.lyr_off).toMatchObject({ visible: true, frozen: false });
    expect(next.lyr_frz).toMatchObject({ visible: true, frozen: false });
    expect(next.lyr_10).toBe(LAYERS.lyr_10);
    expect(LAYERS.lyr_2.visible).toBe(true);
    expect(LAYERS.lyr_frz.frozen).toBe(true);
  });
});
