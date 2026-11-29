/**
 * ADR-650 M3 — resolve which scene entities are «smoothable» plan-view contours.
 *
 * The exact↔smooth toggle must restyle the contour polylines (major + minor) but
 * NOT their elevation-label texts. Contours are plain `lwpolyline` entities on the
 * canonical TOPO-CONTOUR-MAJOR / -MINOR layers, so we resolve those layer ids by
 * their (structural) names and return the lwpolyline entity ids sitting on them.
 *
 * Topo-domain logic lives here (not in the generic renderer or the command) so the
 * renderer stays layer-agnostic and the command stays a pure batch writer.
 */

import type { SceneModel } from '../../types/scene';
import type { SceneLayer } from '../../types/entities';
import { TOPO_MAJOR_LAYER_NAME, TOPO_MINOR_LAYER_NAME, TOPO_DERIVED_LAYERS } from './contour-config';

/**
 * ADR-650 M10d — the three canonical layer names a plan-view contour (line OR label) lives on.
 * The single membership test both the 2D `collectSmoothableContourIds` (lines only) and the 3D
 * overlay skip (`isTopoContourEntity`, lines + labels) derive from — so «what is a contour» has
 * one home, not two drifting name lists.
 */
const TOPO_CONTOUR_LAYER_NAMES: ReadonlySet<string> = new Set(
  TOPO_DERIVED_LAYERS.filter((spec) => spec.family === 'contour').map((spec) => spec.name),
);

/**
 * ADR-650 M10d — is this entity a plan-view topo contour (polyline OR elevation label)?
 *
 * Used to keep the contours OUT of the per-floor 3D DXF overlay: they must render exactly ONCE,
 * draped on the surface at their real (datum-shifted) elevation via `TerrainContourLayer`, not
 * re-stamped flat at every floor's elevation (which stacked identical contours per storey). The
 * 2D plan keeps them as ordinary CAD entities — this predicate only gates the 3D overlay.
 */
export function isTopoContourEntity(
  entity: { readonly layerId?: string },
  layersById: Record<string, SceneLayer> | undefined,
): boolean {
  return isOnNamedLayer(entity, layersById, TOPO_CONTOUR_LAYER_NAMES);
}

/** Η ΜΙΑ ερώτηση «βρίσκεται η οντότητα σε layer με ένα από αυτά τα ονόματα;» — κοινή για τα δύο κατηγορήματα. */
function isOnNamedLayer(
  entity: { readonly layerId?: string },
  layersById: Record<string, SceneLayer> | undefined,
  names: ReadonlySet<string>,
): boolean {
  if (!entity.layerId || !layersById) return false;
  const layer = layersById[entity.layerId];
  return !!layer && names.has(layer.name);
}

/**
 * ADR-650 §M10g — every layer whose entities are DERIVED topo products: the contour family above
 * plus the surface footprint (ADR-662 Φ2β). Read FROM `TOPO_DERIVED_LAYERS` — the SAME table
 * `rebuildTopoDerivedScene` creates its layers from — so «what the rebuild owns» and «what is not a
 * drawing element» cannot drift. Nothing on these layers belongs to the drawing.
 */
const TOPO_DERIVED_LAYER_NAMES: ReadonlySet<string> = new Set(TOPO_DERIVED_LAYERS.map((spec) => spec.name));

/**
 * ADR-650 §M10g — THE «is this a drawing element?» criterion, negated: true for an entity that is a
 * derived topo product (contour line, elevation label, surface footprint). Such entities are rebuilt
 * from the survey (the SSoT) on every load, so they are neither persisted into the drawing blob nor
 * counted as drawing elements. The user-owned baked products (grid, labels, north arrow —
 * `TOPO_BAKED_GROUPS`) live on other layers and stay drawing elements.
 */
export function isDerivedTopoProduct(
  entity: { readonly layerId?: string },
  layersById: Record<string, SceneLayer> | undefined,
): boolean {
  return isOnNamedLayer(entity, layersById, TOPO_DERIVED_LAYER_NAMES);
}

/**
 * The scene as it is PERSISTED: every derived topo product removed (they are rebuilt on load).
 * Returns the SAME reference when there is nothing to remove — zero allocation on the common path.
 */
export function withoutDerivedTopoProducts(scene: SceneModel): SceneModel {
  const { layersById } = scene;
  if (!scene.entities.some((e) => isDerivedTopoProduct(e, layersById))) return scene;
  return { ...scene, entities: scene.entities.filter((e) => !isDerivedTopoProduct(e, layersById)) };
}

/** Entity ids of the major+minor contour lwpolylines in a scene (labels excluded). */
export function collectSmoothableContourIds(scene: SceneModel): string[] {
  const contourLayerIds = new Set<string>();
  for (const layer of Object.values(scene.layersById)) {
    if (layer.name === TOPO_MAJOR_LAYER_NAME || layer.name === TOPO_MINOR_LAYER_NAME) {
      contourLayerIds.add(layer.id);
    }
  }
  if (contourLayerIds.size === 0) return [];

  const ids: string[] = [];
  for (const entity of scene.entities) {
    if (entity.type === 'lwpolyline' && entity.layerId && contourLayerIds.has(entity.layerId)) {
      ids.push(entity.id);
    }
  }
  return ids;
}
