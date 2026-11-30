// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/svg-from-dxf-scene.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:36991cc37af29c0a63c2aca5e8121d6265756493769ce4e28863ef1b5de49486

/**
 * =============================================================================
 * SSoT: DXF scene → SVG serializer (server-side)
 * =============================================================================
 *
 * Pure, deterministic transformation of a parsed DXF scene into a single SVG
 * string. ADR-922 §3.14 — it is no longer a hand-kept «mirror» of a browser renderer: WHAT each
 * entity draws is the canvas's OWN world-space plan (`scene-entity-ink` → the 2D canvas kernels),
 * so a DXF that renders correctly in the DXF Viewer produces the same picture here by construction.
 * This file owns only the framing (scale · padding · y-flip), the layer judge and the paper ink.
 *
 * Axis conventions:
 *   - DXF:    Y+ up, angles in degrees, counter-clockwise from East
 *   - SVG:    Y+ down (`svg-ink-elements` writes each world piece under the y-flip)
 *
 * Every entity is transformed once at serialize time:
 *   svgX = (x - bounds.min.x) * scale + offsetX
 *   svgY = (bounds.max.y - y) * scale + offsetY
 *
 * This file ships inside Cloud Functions and must not import anything that
 * pulls Admin SDK / DOM / Next: **relative imports of projected modules only**.
 *
 * **Projected, not mirrored** (ADR-874 · ADR-922 §3.10): `npm run generate:functions-projection`
 * copies it verbatim to `functions/src/generated/services/dxf-raster/`. The hand-kept
 * mirror `functions/src/shared/svg-from-dxf-scene.ts` was deleted — CHECK 3.93 now
 * proves the Function runs exactly this file.
 *
 * @module services/dxf-raster/svg-from-dxf-scene
 * @enterprise ADR-033 (Floorplan Processing), ADR-312 (Property Showcase Phase 3)
 */

import { isLayerRenderable } from '../../subapps/dxf-viewer/config/layer-visibility';
import { inkOnPaper } from '../../lib/color/paper-ink';
import { lodToleranceForScale } from '../../subapps/dxf-viewer/rendering/entities/shared/geometry-smooth-display';
import { sceneEntityInkOf, sceneInkBoundsOf, sceneInkEnvironmentOf, unionOfInkBoxes } from './scene-entity-ink';
import { svgElementOf, type SvgPen } from './svg-ink-elements';
import { paperPenOf } from './server-paper-pen';

export interface DxfSceneEntityLike {
  type: string;
  layer?: string;
  [key: string]: unknown;
}

/** A scene layer: colour + **both** AutoCAD hiding switches (OFF · FROZEN), judged by `isLayerRenderable`. */
export interface DxfSceneLayerLike {
  color?: string;
  visible?: boolean;
  frozen?: boolean;
}

export interface DxfSceneBoundsLike {
  min: { x: number; y: number };
  max: { x: number; y: number };
}

export interface DxfSceneInput {
  entities: ReadonlyArray<DxfSceneEntityLike>;
  layers?: Record<string, DxfSceneLayerLike>;
  bounds?: DxfSceneBoundsLike;
}

/**
 * The ONE answer to «which layer of a persisted scene owns this entity?» (ADR-922 §3.6).
 *
 * A persisted DXF scene binds entities to layers by **name** (`entity.layer`, `layers` keyed by name, `'0'` = the
 * DXF default). This is NOT the viewer's id-first `resolveEntityLayerName` — that reads the browser `LayerStore`,
 * which is empty on the server. The serializer (what gets **painted**) and the publish framing (what gets
 * **measured**) ask the same question here, so they cannot disagree about a hidden layer.
 */
export function sceneLayerOf<L>(
  layers: Readonly<Record<string, L>> | undefined,
  entity: { readonly layer?: string },
): L | undefined {
  return layers?.[entity.layer || '0'];
}

export interface SvgRenderOptions {
  width?: number;
  height?: number;
  background?: string;
  defaultStroke?: string;
  strokeWidth?: number;
  paddingRatio?: number;
}

/**
 * The world rectangle (drawing units, **y up**) that the WHOLE canvas shows — padding included (ADR-897 §3.7).
 *
 * It is the inverse of the one `tx`/`ty` this serializer paints with, so a normalised canvas point `(u, v)` (v down)
 * maps to world `(minX + u·(maxX − minX), maxY − v·(maxY − minY))`. Consumers that pin facts to the picture (capture
 * spots) store this frame, and re-project when a later render frames the drawing differently.
 */
export interface SvgWorldFrame {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export interface SvgRenderResult {
  svg: string;
  width: number;
  height: number;
  /** Entities NOT painted: hidden layer · a type the server does not draw · malformed — the sum of {@link skippedByType}. */
  skippedEntities: number;
  /**
   * ADR-922 §3.14 — the same count PER TYPE (`{ hatch: 3, … }`): a thumbnail missing ink must say WHAT it
   * left out, never just «some». Types are declared in `server-raster-coverage` (painted vs excluded, with reason).
   */
  skippedByType: Readonly<Record<string, number>>;
  renderedEntities: number;
  /**
   * ADR-922 §5.1 — characters drawn as `.notdef` because their face has no glyph — the «Missing SHX» of AutoCAD,
   * counted, never silently lost.
   */
  missingGlyphs: number;
  /** `null` when nothing was framed (empty scene / degenerate bounds). */
  worldFrame: SvgWorldFrame | null;
}

const DEFAULTS: Required<SvgRenderOptions> = {
  width: 1200,
  height: 800,
  background: '#f8f9fa',
  defaultStroke: '#64748b',
  strokeWidth: 1,
  paddingRatio: 0.05,
};

/**
 * The fallback frame when the caller gives no `bounds` — the union of what is INKED (the same judge
 * that paints, ADR-922 §3.14), never a second per-type walk. Callers that frame on purpose
 * (`thumbnailSceneOf` · the publish rasterizer) always pass `bounds`.
 */
function computeBounds(entities: ReadonlyArray<DxfSceneEntityLike>): DxfSceneBoundsLike {
  const env = sceneInkEnvironmentOf(entities);
  const boxes: { min: { x: number; y: number }; max: { x: number; y: number } }[] = [];
  for (const [index, e] of entities.entries()) {
    const ink = sceneEntityInkOf(e, index, env);
    const box = ink ? sceneInkBoundsOf(ink) : null;
    if (box) boxes.push(box);
  }
  return unionOfInkBoxes(boxes) ?? { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } };
}

/**
 * Serialize a parsed DXF scene into a self-contained SVG 1.1 document.
 *
 * The caller decides the raster output size (default 1200×800). Aspect is
 * preserved via a uniform `scale = min(fitW/drawingW, fitH/drawingH)` with
 * `paddingRatio` margin on every side.
 *
 * WHAT each entity draws is the ONE ink judge `sceneEntityInkOf` (ADR-922 §3.14) — the canvas's own
 * world-space plans: line types (bulged / smoothed / wide polylines, ellipses, splines, the topo-surface
 * outline) · texts as REAL glyph outlines (§5.1, faces registered first) · dimensions with their measured
 * label. `svg-ink-elements` only writes each world piece in SVG. The coverage of types (painted vs
 * excluded, with reason) is `server-raster-coverage`; whatever is not painted is counted PER TYPE in
 * `skippedByType`. Downstream rasterization consumes the SVG as-is.
 */
export function serializeDxfSceneToSvg(
  scene: DxfSceneInput,
  options: SvgRenderOptions = {}
): SvgRenderResult {
  const opts = { ...DEFAULTS, ...options };
  if (!scene.entities || scene.entities.length === 0) {
    return emptySvg(opts);
  }
  const bounds = scene.bounds ?? computeBounds(scene.entities);
  const drawingWidth = bounds.max.x - bounds.min.x;
  const drawingHeight = bounds.max.y - bounds.min.y;
  if (drawingWidth <= 0 || drawingHeight <= 0) {
    return emptySvg(opts);
  }

  const paddedWidth = opts.width * (1 - 2 * opts.paddingRatio);
  const paddedHeight = opts.height * (1 - 2 * opts.paddingRatio);
  const scale = Math.min(paddedWidth / drawingWidth, paddedHeight / drawingHeight);
  const offsetX = (opts.width - drawingWidth * scale) / 2;
  const offsetY = (opts.height - drawingHeight * scale) / 2;

  const tx = (x: number) => (x - bounds.min.x) * scale + offsetX;
  const ty = (y: number) => (bounds.max.y - y) * scale + offsetY;
  const fmt = (n: number) => Number.isFinite(n) ? Number(n.toFixed(3)) : 0;

  const body: string[] = [];
  const defaults = `stroke="${opts.defaultStroke}" stroke-width="${opts.strokeWidth}" fill="none"`;
  let rendered = 0;
  let skipped = 0;
  let missingGlyphs = 0;
  const skippedByType: Record<string, number> = {};
  const skip = (type: string) => { skipped += 1; skippedByType[type] = (skippedByType[type] ?? 0) + 1; };
  // ADR-922 §3.14 — ONE ink judge (painting AND framing ask it). Smoothed contours decimate with the
  // canvas's own LOD rule at THIS raster's scale (px per world unit), exactly as on screen at that zoom.
  const env = sceneInkEnvironmentOf(scene.entities, lodToleranceForScale(scale));
  // ADR-922 §3.15 B0 — pieces that carry their own pen (BIM plan plots) are inked by the paper device.
  const paper = paperPenOf(scale, env.sceneUnits, env.drawingScale, opts.strokeWidth);
  const pen: SvgPen = { tx, ty, fmt, scale, strokeWidth: opts.strokeWidth, background: opts.background, ...paper };

  for (const [index, entity] of scene.entities.entries()) {
    const layer = sceneLayerOf(scene.layers, entity);
    // ADR-922 §3.10 — ONE judge (ON **and** not FROZEN): a frozen layer the designer hid never reaches a raster.
    if (!isLayerRenderable(layer)) { skip(entity.type); continue; }
    // ADR-922 §3.10 · ADR-909 — η επιφάνεια εδώ είναι ΧΑΡΤΙ (`background` ανοιχτό σε κάθε καλούντα): ACI 7 / λευκό
    // μελάνι τυπώνεται μαύρο (AutoCAD plot · Revit print), ο ΙΔΙΟΣ κανόνας με την πολιτική εκτύπωσης. Ήταν αυτούσιο
    // `#ffffff` πάνω σε `#f8f9fa` ⇒ μικρογραφία σχεδόν άδεια (1ος Όροφος, 2026-11-29).
    const stroke = layer?.color ? inkOnPaper(layer.color) : opts.defaultStroke;
    const ink = sceneEntityInkOf(entity, index, env);
    // Not painted (type the server does not draw · malformed · text without a loaded face) — COUNTED per type.
    if (!ink) { skip(entity.type); continue; }
    missingGlyphs += ink.missingGlyphs;
    for (const piece of ink.pieces) {
      const el = svgElementOf(piece, stroke, pen);
      if (el) body.push(el);
    }
    rendered += 1;
  }

  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${opts.height}" viewBox="0 0 ${opts.width} ${opts.height}" ${defaults}>`,
    `<rect width="100%" height="100%" fill="${opts.background}"/>`,
    `<g stroke-linecap="round" stroke-linejoin="round">${body.join('')}</g>`,
    `</svg>`,
  ].join('');

  const worldFrame = canvasWorldFrame(bounds, scale, offsetX, offsetY, opts);
  return {
    svg, width: opts.width, height: opts.height,
    skippedEntities: skipped, skippedByType, renderedEntities: rendered, missingGlyphs, worldFrame,
  };
}

/** The inverse of `tx`/`ty` over the whole canvas — the ONE place that answers «what part of the drawing is this picture?». */
function canvasWorldFrame(
  bounds: DxfSceneBoundsLike,
  scale: number,
  offsetX: number,
  offsetY: number,
  opts: Required<SvgRenderOptions>,
): SvgWorldFrame {
  const minX = bounds.min.x - offsetX / scale;
  const maxY = bounds.max.y + offsetY / scale;
  return { minX, minY: maxY - opts.height / scale, maxX: minX + opts.width / scale, maxY };
}

function emptySvg(opts: Required<SvgRenderOptions>): SvgRenderResult {
  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${opts.height}" viewBox="0 0 ${opts.width} ${opts.height}">`,
    `<rect width="100%" height="100%" fill="${opts.background}"/>`,
    `</svg>`,
  ].join('');
  return {
    svg, width: opts.width, height: opts.height, skippedEntities: 0, skippedByType: {}, renderedEntities: 0, missingGlyphs: 0, worldFrame: null,
  };
}
