// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/rendering/contract/renderable-entity-type.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:f2109309aae134a1931b1f228ecff44a6448ccc5a2acba224a0a390f4831f0d1

/**
 * Canonical Renderable Entity Type SSoT (ADR-550 Φ0).
 *
 * ΕΝΑ canonical μητρώο των entity types που έχουν renderer/converter, αντί για
 * τα διάσπαρτα unions (`EntityType` σε `types/base-entity.ts`, `BimEntityType` σε
 * `bim/config/bim-to-atoe-mapping.ts`, 24+ Kind unions). Δεν αντικαθιστά κανένα —
 * είναι additive· το compile-time bridge παρακάτω εγγυάται ότι κάθε renderable
 * type είναι έγκυρο `EntityType` (αν αποκλίνουν, σπάει το tsc).
 *
 * Συνοδεύεται από:
 *  - `entity-render-surfaces.ts` — δηλωτικό «ποιος type έχει 2D / 3D».
 *  - `__tests__/entity-render-coverage.test.ts` — δένει το δηλωτικό με τα ζωντανά
 *     dispatchers (2D `EntityRendererComposite`, 3D `BIM_3D_CONVERTER_TYPES`).
 *
 * @see ADR-549 (census) — η χάρτα του render layer
 * @see ADR-550 (Unified Entity Render Contract) — roadmap
 */

import type { EntityType } from '../../types/base-entity';

/** DXF (CAD primitive) renderable types — αποδίδονται στον 2D καμβά (καμία per-type 3D mesh). */
export const DXF_RENDERABLE_TYPES = [
  'line',
  'polyline',
  'lwpolyline',
  'circle',
  'arc',
  'ellipse',
  'text',
  'mtext',
  'spline',
  'rectangle',
  'rect',
  'point',
  'dimension',
  'angle-measurement',
  'hatch',
  'xline',
  'ray',
  // ADR-635 Φάση B — leader callout (annotation path + tip arrowhead): DXF R13 LEADER,
  // lightweight non-BIM annotation rendered on the 2D canvas only (no per-type 3D mesh).
  'leader',
  // ADR-583 — annotation symbol (North arrow): lightweight non-BIM paper decoration,
  // rendered on the 2D canvas only (no per-type 3D mesh).
  'annotation-symbol',
  // ADR-583 Φ2 — graphic scale-bar: dedicated non-BIM annotation (sibling of
  // dimension/center-mark), 2D canvas only (no per-type 3D mesh).
  'scale-bar',
  // ADR-612 — opening info tag: dedicated non-BIM annotation (sibling of scale-bar),
  // 2D canvas only (no per-type 3D mesh).
  'opening-info-tag',
  // ADR-739 Φ.Γ — γενικός πίνακας N×M: annotation (αδελφός του opening-info-tag), 2D
  // καμβάς μόνο. Το 3D (HUD panel / billboard, §7 Β+Γ) είναι ρητά ΑΛΛΟ μονοπάτι — δεν
  // είναι per-type mesh, γι' αυτό εδώ `d3: false` (βλ. entity-render-contract).
  'table',
  // ADR-651 Φάση Ε — standalone raster image (rectangle + rotation), 2D canvas only
  // (no per-type 3D mesh).
  'image',
  // ADR-662 Φάση 2β (Δρόμος Γ) — topo surface: thin/derived non-BIM entity, το
  // footprint outline της TIN αποδίδεται στην 2D κάτοψη (το 3D mesh το κρατά ο
  // imperative TerrainSceneLayer, όχι per-type render).
  'topo-surface',
] as const;

/** BIM (parametric model) renderable types — 2D κάτοψη ± 3D solid. */
export const BIM_RENDERABLE_TYPES = [
  'wall',
  'opening',
  'slab',
  'slab-opening',
  'column',
  'beam',
  'foundation',
  'stair',
  'railing',
  'roof',
  'floor-finish',
  'wall-covering',
  'thermal-space',
  'space-separator',
  'furniture',
  // ADR-415 — 2D floorplan symbol (WC/κουζίνα/έπιπλα κάτοψης): pure-vector 2D κάτοψη,
  // κανένα standalone 3D solid (βλ. BIM_2D_ONLY_TYPES). Renderer: FloorplanSymbolRenderer.
  'floorplan-symbol',
  'mep-fixture',
  'electrical-panel',
  'mep-manifold',
  'mep-radiator',
  'mep-boiler',
  'mep-water-heater',
  'mep-segment',
  'mep-fitting',
  'mep-underfloor',
  // ADR-683 Φ3 — εισαγόμενο ψημένο πλέγμα. **Πλήρης πολίτης** (§10.1): 2Δ περίγραμμα στην κάτοψη
  // + 3Δ, όχι 3Δ-only διακοσμητικό. Renderer: ImportedMeshRenderer.
  'imported-mesh',
  // ADR-684 — παραμετρικό γεωμετρικό στερεό (κουτί/σφαίρα/…/torus/πυραμίδα). Πλήρης πολίτης:
  // 2Δ footprint στην κάτοψη + procedural 3Δ. Renderer: GenericSolidRenderer.
  'generic-solid',
] as const;

/** Όλοι οι renderable entity types (DXF + BIM). */
export const RENDERABLE_ENTITY_TYPES = [
  ...DXF_RENDERABLE_TYPES,
  ...BIM_RENDERABLE_TYPES,
] as const;

export type DxfRenderableType = (typeof DXF_RENDERABLE_TYPES)[number];
export type BimRenderableType = (typeof BIM_RENDERABLE_TYPES)[number];
export type RenderableEntityType = (typeof RENDERABLE_ENTITY_TYPES)[number];

/**
 * Compile-time bridge: κάθε `RenderableEntityType` ΠΡΕΠΕΙ να είναι έγκυρο
 * `EntityType`. Αν προστεθεί renderable type που λείπει από το master union (ή
 * γραφτεί λάθος), το tsc σπάει εδώ — η ασυμφωνία δεν φτάνει ποτέ στο runtime.
 */
const _RENDERABLE_TYPES_ARE_ENTITY_TYPES: readonly EntityType[] = RENDERABLE_ENTITY_TYPES;
void _RENDERABLE_TYPES_ARE_ENTITY_TYPES;
