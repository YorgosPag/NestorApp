/**
 * Scene entity-count SSoT (ADR-462 follow-up).
 *
 * ONE place answers "how many entities does this scene contain". Both DXF
 * primitives (line/arc/circle/…) and BIM entities (wall/column/beam/slab/stair/
 * foundation/…) live in the SAME `SceneModel.entities` array — the BIM
 * persistence hooks (`use*Persistence`) merge their Firestore docs back into it
 * via `setLevelScene({ ...scene, entities: [...nonX, ...nextX] })`. So a single
 * `scene.entities.length` already reflects DXF + BIM combined; there is no
 * separate BIM store to add. Centralising the read here removes the scattered
 * inline `.entities.length` count-tallies (level cards, scene manager, AI canvas
 * context, fullscreen badge, clip-command telemetry) and gives one obvious home
 * should the definition ever need to change (e.g. exclude a derived entity kind).
 *
 * SCOPE — this is the "how many entities does the user have" TALLY only. It is
 * NOT for emptiness predicates (`entities.length === 0` / `> 0`) or loop bounds —
 * those express a different intent and stay inline. Lives next to `scene-units.ts`
 * as a pure, layer-neutral util so hooks, UI components AND core commands can all
 * import it without a hooks→core layering smell.
 *
 * Pure (no React/store access) so it can be called from renderers, selectors,
 * memoised hooks and commands alike.
 *
 * @see utils/scene-units.ts — sibling pure SceneModel SSoT
 */

import type { SceneModel } from '../types/scene';
import { isDerivedTopoProduct } from '../systems/topography/contour-entity-ids';

/** Total entity count of a scene (DXF + BIM), or 0 for a missing/empty scene. */
export function countSceneEntities(scene: SceneModel | null | undefined): number {
  return scene?.entities?.length ?? 0;
}

/**
 * ADR-462 / ADR-650 §M10g — number of DRAWING elements (DXF + BIM) of a scene: every entity
 * EXCEPT the derived topo products (contours, elevation labels, surface footprint), which are
 * rebuilt from the survey on every load and never persisted. This is the count the level card
 * shows, and it equals what the save writes into `files/{id}.processedData.sceneStats.entityCount`
 * — so a loaded level and an unloaded one report the SAME number.
 */
export function countDrawingEntities(scene: SceneModel | null | undefined): number {
  return countDrawingEntitiesWhere(scene, () => true);
}

/**
 * The ONE drawing-element tally with an extra filter on top of «not a derived topo product» —
 * e.g. `countDrawingDxfEntities` (DXF-native only). One loop, so the derived-product exclusion
 * can never be forgotten by a sibling counter.
 */
export function countDrawingEntitiesWhere(
  scene: SceneModel | null | undefined,
  include: (entity: SceneModel['entities'][number]) => boolean,
): number {
  const entities = scene?.entities;
  if (!Array.isArray(entities)) return 0;
  const layersById = scene?.layersById;
  let count = 0;
  for (const entity of entities) {
    if (!isDerivedTopoProduct(entity, layersById) && include(entity)) count += 1;
  }
  return count;
}

/**
 * Number of layers in a scene, or 0 for a missing/empty scene.
 *
 * ONE place answers "how many layers does this scene contain", ending the
 * scattered inline `Object.keys(scene.layersById ?? {}).length` tally
 * (checksum, sceneStats persistence, security validator, importer, worker).
 * Pure + layer-neutral, sibling to `countSceneEntities`.
 */
export function countSceneLayers(scene: SceneModel | null | undefined): number {
  return Object.keys(scene?.layersById ?? {}).length;
}
