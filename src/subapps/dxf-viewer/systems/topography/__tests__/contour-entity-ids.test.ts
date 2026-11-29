/**
 * ADR-650 M10d — `isTopoContourEntity` predicate: keeps topo contours (lines + elevation labels)
 * OUT of the per-floor 3D DXF overlay so they render once, draped, via `TerrainContourLayer`.
 */

import {
  isTopoContourEntity, isDerivedTopoProduct, withoutDerivedTopoProducts,
} from '../contour-entity-ids';
import {
  TOPO_MAJOR_LAYER_NAME, TOPO_MINOR_LAYER_NAME, TOPO_LABEL_LAYER_NAME, TOPO_SURFACE_LAYER_NAME,
  TOPO_DERIVED_LAYERS,
} from '../contour-config';
import type { SceneLayer } from '../../../types/entities';
import type { SceneModel } from '../../../types/scene';

const layer = (id: string, name: string): SceneLayer => ({
  id, name, color: '#000000', visible: true, locked: false,
});

const layersById: Record<string, SceneLayer> = {
  major: layer('major', TOPO_MAJOR_LAYER_NAME),
  minor: layer('minor', TOPO_MINOR_LAYER_NAME),
  label: layer('label', TOPO_LABEL_LAYER_NAME),
  surface: layer('surface', TOPO_SURFACE_LAYER_NAME),
  other: layer('other', 'WALLS'),
};

describe('isTopoContourEntity', () => {
  it.each([['major'], ['minor'], ['label']])('is true for the %s contour layer', (layerId) => {
    expect(isTopoContourEntity({ layerId }, layersById)).toBe(true);
  });

  it('is false for a non-contour layer', () => {
    expect(isTopoContourEntity({ layerId: 'other' }, layersById)).toBe(false);
  });

  it('is false for the surface footprint — derived, but NOT a contour (3D overlay keeps it)', () => {
    expect(isTopoContourEntity({ layerId: 'surface' }, layersById)).toBe(false);
  });

  it('is false when the entity has no layer or the map is missing', () => {
    expect(isTopoContourEntity({}, layersById)).toBe(false);
    expect(isTopoContourEntity({ layerId: 'major' }, undefined)).toBe(false);
    expect(isTopoContourEntity({ layerId: 'ghost' }, layersById)).toBe(false);
  });
});

describe('TOPO_DERIVED_LAYERS — the ONE declaration of derived topo layers (ADR-650 §M10g)', () => {
  it('declares each layer name exactly once', () => {
    const names = TOPO_DERIVED_LAYERS.map((spec) => spec.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('is exactly the three contour layers + the surface footprint, in creation order', () => {
    expect(TOPO_DERIVED_LAYERS.map((spec) => [spec.name, spec.family])).toEqual([
      [TOPO_MAJOR_LAYER_NAME, 'contour'],
      [TOPO_MINOR_LAYER_NAME, 'contour'],
      [TOPO_LABEL_LAYER_NAME, 'contour'],
      [TOPO_SURFACE_LAYER_NAME, 'surface'],
    ]);
  });

  it('every contour-family row is what isTopoContourEntity recognises — no second list', () => {
    const byName = new Map(Object.values(layersById).map((l) => [l.name, l.id]));
    for (const spec of TOPO_DERIVED_LAYERS) {
      const layerId = byName.get(spec.name);
      expect(isTopoContourEntity({ layerId }, layersById)).toBe(spec.family === 'contour');
      expect(isDerivedTopoProduct({ layerId }, layersById)).toBe(true);
    }
  });
});

describe('isDerivedTopoProduct', () => {
  it.each([['major'], ['minor'], ['label'], ['surface']])('is true on the %s layer', (layerId) => {
    expect(isDerivedTopoProduct({ layerId }, layersById)).toBe(true);
  });

  it('is false for a drawing layer, a missing layer id, an unknown layer or a missing map', () => {
    expect(isDerivedTopoProduct({ layerId: 'other' }, layersById)).toBe(false);
    expect(isDerivedTopoProduct({}, layersById)).toBe(false);
    expect(isDerivedTopoProduct({ layerId: 'ghost' }, layersById)).toBe(false);
    expect(isDerivedTopoProduct({ layerId: 'surface' }, undefined)).toBe(false);
  });

  it('decides by layer NAME, never by id — a renamed id with the canonical name is still derived', () => {
    const map = { lyr_x: layer('lyr_x', TOPO_SURFACE_LAYER_NAME) };
    expect(isDerivedTopoProduct({ layerId: 'lyr_x' }, map)).toBe(true);
  });
});

describe('withoutDerivedTopoProducts — the scene as PERSISTED', () => {
  type SceneEntity = SceneModel['entities'][number];
  const entity = (id: string, layerId: string): SceneEntity =>
    ({ id, type: 'line', layerId }) as unknown as SceneEntity;
  const sceneOf = (...entities: SceneEntity[]): SceneModel =>
    ({ entities, layersById, units: 'mm' }) as unknown as SceneModel;

  it('removes every derived product and keeps every drawing entity, in order', () => {
    const scene = sceneOf(
      entity('s', 'surface'), entity('w1', 'other'), entity('mj', 'major'),
      entity('mn', 'minor'), entity('w2', 'other'), entity('lb', 'label'),
    );
    const persisted = withoutDerivedTopoProducts(scene);
    expect(persisted.entities.map((e) => e.id)).toEqual(['w1', 'w2']);
  });

  it('keeps the layers (the rebuild finds them by name) and does not mutate the input', () => {
    const scene = sceneOf(entity('mj', 'major'), entity('w1', 'other'));
    const persisted = withoutDerivedTopoProducts(scene);
    expect(persisted.layersById).toBe(scene.layersById);
    expect(scene.entities).toHaveLength(2);
  });

  it('returns the SAME reference when there is nothing to remove (zero allocation)', () => {
    const scene = sceneOf(entity('w1', 'other'));
    expect(withoutDerivedTopoProducts(scene)).toBe(scene);
  });

  it('a scene of only derived products persists as EMPTY (the wipe guard decides, not this)', () => {
    const scene = sceneOf(entity('mj', 'major'), entity('s', 'surface'));
    expect(withoutDerivedTopoProducts(scene).entities).toEqual([]);
  });
});
