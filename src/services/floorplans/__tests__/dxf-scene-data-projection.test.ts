/**
 * ADR-955 Δ13 — η αντίστροφη προβολή `fromDxfSceneData`: κάθε σκηνή που φτάνει στο gallery βγαίνει με ΕΝΑ κλειδί
 * ταυτότητας επιπέδου, το id. Το περιστατικό: layers κατά ΟΝΟΜΑ + οντότητες με `lyr_<uuid>` ⇒ όλα «κενό».
 */

import { toDxfSceneData } from '../dxf-scene-data-projection';
import { fromDxfSceneData } from '../dxf-scene-data-binding';
import { migrateSceneLayerV1ToV2 } from '@/subapps/dxf-viewer/services/dxf-scene-migration';
import type { SceneModel } from '@/subapps/dxf-viewer/types/scene';
import type { DxfSceneData } from '@/types/file-record';
import { dxfLayerEntityCounts } from '@/lib/drawing-layers/dxf-scene-layers';

const line = (id: string, extra: Record<string, unknown>) => ({
  id, type: 'line', start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, ...extra,
});

function editorScene(): SceneModel {
  return {
    entities: [line('e1', { layerId: 'lyr_walls' }), line('e2', { layerId: 'lyr_zero' })],
    layersById: {
      lyr_walls: migrateSceneLayerV1ToV2('lyr_walls', { id: 'lyr_walls', name: 'WALLS', frozen: true, linetype: 'DASHED' }),
      lyr_zero: migrateSceneLayerV1ToV2('lyr_zero', { id: 'lyr_zero', name: '0' }),
    },
    bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
    units: 'mm',
  } as unknown as SceneModel;
}

/** Παλιό `processed.json`: layers κατά όνομα χωρίς id, οντότητες μόνο με `layer` όνομα. */
const legacy = (entities: Record<string, unknown>[], layers: Record<string, Record<string, unknown>>): DxfSceneData =>
  ({ entities, layers } as unknown as DxfSceneData);

describe('fromDxfSceneData', () => {
  it('πήγαινε-έλα με το toDxfSceneData: κλειδί = το id του layer, ΟΛΑ τα πεδία επιβιώνουν', () => {
    const model = fromDxfSceneData(toDxfSceneData(editorScene()));
    expect(Object.keys(model.layersById).sort()).toEqual(['lyr_walls', 'lyr_zero']);
    expect(model.layersById.lyr_walls).toMatchObject({ id: 'lyr_walls', name: 'WALLS', frozen: true, linetype: 'DASHED' });
    expect(model.entities.map((e) => e.layerId)).toEqual(['lyr_walls', 'lyr_zero']);
  });

  it('το περιστατικό: ο μετρητής βρίσκει το περιεχόμενο κάθε layer (πριν: 0 παντού)', () => {
    const model = fromDxfSceneData(toDxfSceneData(editorScene()));
    const counts = dxfLayerEntityCounts(model.entities, model.layersById);
    expect(counts.get('lyr_walls')).toBe(1);
    expect(counts.get('lyr_zero')).toBe(1);
  });

  it('οντότητα που ήδη δείχνει σε υπαρκτό layer μένει το ΙΔΙΟ αντικείμενο', () => {
    const data = toDxfSceneData(editorScene());
    expect(fromDxfSceneData(data).entities[0]).toBe(data.entities[0]);
  });

  it('παλιό αρχείο με μόνο ονόματα: ταύτιση κατά όνομα χωρίς πεζά/κεφαλαία', () => {
    const model = fromDxfSceneData(legacy(
      [line('e1', { layer: 'walls' })],
      { WALLS: { name: 'WALLS', color: '#ff0000', visible: false } },
    ));
    expect(model.layersById.WALLS).toMatchObject({ id: 'WALLS', name: 'WALLS', visible: false });
    expect(model.entities[0].layerId).toBe('WALLS');
  });

  it('μπαγιάτικο id και άγνωστο όνομα ⇒ το implicit layer «0» (AutoCAD)', () => {
    const model = fromDxfSceneData(legacy(
      [line('e1', { layerId: 'lyr_gone', layer: 'NOPE' })],
      { '0': { id: 'lyr_zero', name: '0' }, A: { id: 'lyr_a', name: 'A' } },
    ));
    expect(model.entities[0].layerId).toBe('lyr_zero');
  });

  it('χωρίς ταύτιση ΚΑΙ χωρίς «0»: η οντότητα δεν παίρνει μαντεμένο layer', () => {
    const data = legacy([line('e1', { layer: 'NOPE' })], { A: { id: 'lyr_a', name: 'A' } });
    const model = fromDxfSceneData(data);
    expect(model.entities[0]).toBe(data.entities[0]);
    expect(model.entities[0].layerId).toBeUndefined();
  });

  it('σκηνή του editor (`layersById`) ⇒ μεταναστεύεται και κρατά τα κλειδιά της', () => {
    const data = { ...editorScene() } as unknown as DxfSceneData;
    const model = fromDxfSceneData(data);
    expect(Object.keys(model.layersById).sort()).toEqual(['lyr_walls', 'lyr_zero']);
    expect(model.entities.map((e) => e.layerId)).toEqual(['lyr_walls', 'lyr_zero']);
  });

  it('χωρίς πίνακα layers ⇒ layers από τις ίδιες τις οντότητες', () => {
    const model = fromDxfSceneData(legacy([line('e1', { layer: 'X' })], {}));
    expect(Object.keys(model.layersById)).toEqual(['X']);
    expect(model.entities[0].layerId).toBe('X');
  });

  it('απόντα bounds/units ⇒ κενό πλαίσιο και mm', () => {
    const model = fromDxfSceneData(legacy([line('e1', { layer: '0' })], { '0': { name: '0' } }));
    expect(model.bounds).toEqual({ min: { x: 0, y: 0 }, max: { x: 0, y: 0 } });
    expect(model.units).toBe('mm');
  });
});
