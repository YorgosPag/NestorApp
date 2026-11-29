/**
 * ADR-650 Milestone 1 — Topography / contour configuration (data only, no logic).
 *
 * Layer NAMES here follow the established `config/layer-config.ts` precedent
 * (`DXF_DEFAULT_LAYER = '0'`): DXF layer names are structural identifiers, not
 * user-facing UI copy, so they live as config constants — NOT `t()` keys (N.11).
 * The layer names mirror the AutoCAD/Civil 3D convention for contour layers.
 *
 * Units: canonical mm (ADR-462). Survey elevations are stored in mm; labels are
 * formatted in metres for the surveyor (÷1000), the field convention.
 */

import type { LineweightMm } from '../../types/scene-types';

// ADR-920 Β1 — the generation parameters live in `@/lib/terrain/contour-config` (shared with the
// public plot listing). Re-exported so every existing importer is unchanged; only the DXF
// presentation (layers, colours, lineweights) is declared below.
export type { ContourConfig } from '@/lib/terrain/contour-config';
export { DEFAULT_CONTOUR_CONFIG } from '@/lib/terrain/contour-config';

/**
 * ADR-650 M3 — display style of the SAME contours (non-destructive; the raw
 * `ContourLine` geometry and the contour entities' `vertices` are identical in
 * both). `exact` = straight chords through the surveyed crossings (the legal /
 * Κτηματολόγιο default). `smooth` = a fitted Catmull-Rom curve DISPLAYED through
 * those same vertices (Civil 3D «Contour Smoothing»). Export always reads the
 * exact vertices, so smoothing never reaches a legal deliverable.
 */
export type ContourDisplayStyle = 'exact' | 'smooth';

/** Default contour display style — EXACT (smoothing is an opt-in presentation choice). */
export const DEFAULT_CONTOUR_DISPLAY_STYLE: ContourDisplayStyle = 'exact';

/** DXF layer name for MINOR (intermediate) contours — structural id, not UI copy. */
export const TOPO_MINOR_LAYER_NAME = 'TOPO-CONTOUR-MINOR' as const;
/** DXF layer name for MAJOR (index) contours. */
export const TOPO_MAJOR_LAYER_NAME = 'TOPO-CONTOUR-MAJOR' as const;
/** DXF layer name for elevation labels. */
export const TOPO_LABEL_LAYER_NAME = 'TOPO-CONTOUR-LABEL' as const;
/**
 * ADR-662 Φ2β — DXF layer name for the topo surface footprint (structural id, not UI copy).
 * Lives HERE with the contour layer names (moved from `topo-surface-entity.ts`, which re-exports
 * it) so the «derived topo product» membership test (`contour-entity-ids.ts`) reads every derived
 * layer name from this one data module without pulling in the surface stores.
 */
export const TOPO_SURFACE_LAYER_NAME = 'TOPO-SURFACE' as const;

/** Default contour layer colours (AutoCAD topo convention: brown family). */
export const TOPO_MINOR_COLOR = '#B5651D' as const; // light brown
export const TOPO_MAJOR_COLOR = '#8B4513' as const; // saddle brown (heavier)
export const TOPO_LABEL_COLOR = '#8B4513' as const;

/**
 * ADR-656 M9 — index/intermediate lineweights (mm). The universal cartographic
 * rule (Civil 3D / USGS / ΤΕΕ): MAJOR (index) contours are drawn ~2.5–3× heavier
 * than the MINOR (intermediate) ones so the reader can count elevation quickly.
 * ISO catalog values (`LineweightMm`). Applied ByLayer — the contour entities
 * stay lineweight-free and inherit these via the `resolveEntityStyle` cascade.
 */
export const TOPO_MAJOR_LINEWEIGHT_MM: LineweightMm = 0.5; // index — heavy
export const TOPO_MINOR_LINEWEIGHT_MM: LineweightMm = 0.18; // intermediate — hairline (~2.8×)

/** Default text height (mm) for elevation labels. */
export const TOPO_LABEL_HEIGHT_MM = 300 as const;

/** ADR-662 Φ2β — default topo surface footprint colour: dark olive «terrain border», distinct from the brown contour family. */
export const TOPO_SURFACE_COLOR = '#556B2F' as const;

/**
 * ADR-650 §M10g — which derived-product family a layer belongs to. `contour` = plan-view contour
 * lines + their elevation labels (skipped in the 3D overlay); `surface` = the topo surface
 * footprint (ADR-662 Φ2β).
 */
export type TopoDerivedLayerFamily = 'contour' | 'surface';

/** One row of the derived-topo layer standard (Revit «Object Styles» / AutoCAD layer standard). */
export interface TopoDerivedLayerSpec {
  readonly name: string;
  readonly color: string;
  /** ISO lineweight; omitted ⇒ the layer stays at the scene default (labels, surface). */
  readonly lineweight?: LineweightMm;
  readonly family: TopoDerivedLayerFamily;
}

/**
 * ADR-650 §M10g — THE declaration of every layer that carries DERIVED topo products: one row per
 * layer, name + colour + lineweight + family together. Every list of «topo-derived layers» — the
 * rebuild's layers (`regenerate-topo.ts`), the «is this a drawing element?» test and the 3D contour
 * skip (`contour-entity-ids.ts`) — is DERIVED from this table, never hand-written again.
 * Order is significant: it is the order in which missing layers are created.
 */
export const TOPO_DERIVED_LAYERS: readonly TopoDerivedLayerSpec[] = [
  { name: TOPO_MAJOR_LAYER_NAME, color: TOPO_MAJOR_COLOR, lineweight: TOPO_MAJOR_LINEWEIGHT_MM, family: 'contour' },
  { name: TOPO_MINOR_LAYER_NAME, color: TOPO_MINOR_COLOR, lineweight: TOPO_MINOR_LINEWEIGHT_MM, family: 'contour' },
  { name: TOPO_LABEL_LAYER_NAME, color: TOPO_LABEL_COLOR, family: 'contour' },
  { name: TOPO_SURFACE_LAYER_NAME, color: TOPO_SURFACE_COLOR, family: 'surface' },
];
