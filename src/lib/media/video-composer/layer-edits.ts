/**
 * ADR-957 §3.26 — a person's changes to the layers of a video, as ONE stored JSON document over the source timeline
 * (the way `withSceneTransitions` and `withTimelineAudio` work): the adapter keeps building the timeline from the
 * entity, and ONE pure function lays the person's changes on top ⇒ the SAME timeline feeds player, preflight, export.
 *
 * 🔑 Plain JSON with a schema version (`LAYER_EDITS_SCHEMA_VERSION`) and a tolerant reader (`readLayerEdits`): what a
 *   stored document holds that this build does not understand is dropped, never trusted.
 * 🔑 Changes are `(document, key, patch) → document` (`applyLayerEdit`) — the shape the ONE undo/redo history of the
 *   video editor records (the audio lane follows the same shape).
 * 🔑 SIZE limits are applied when a change is MADE, so a stored document is always inside them. PLACEMENT is judged
 *   where the turn AND the frame are known — when the edits are applied (`clampPlacedBox`, ADR-957 §3.30 Δ5-Β): the
 *   document keeps the raw position, and a layer that arrives turned from its source is judged turned.
 * 🔑 AUTO HEIGHT (Figma · CapCut): a text box whose LINES an edit re-lays (text · font · size · weight · line height ·
 *   box size) is exactly as tall as its lines; `verticalAlign` says which edge stays put while it grows. The lines come
 *   from the painter's own layout (`layoutTextLines`) in the font the painter uses (`resolveLayerFontFamily`), so the
 *   box never cuts a line the painter would paint. A change of style, place or turn alone keeps the source's box
 *   (§3.26: Figma's `textAutoResize` leaves a fixed box only by an explicit change, never by a colour).
 * 🔑 No edits ⇒ the SAME timeline object; layers without an edit keep their identity ⇒ identical frames.
 *
 * Key = `sceneId/layerId` (`layerEditKey`): a layer id is unique only inside its scene.
 *
 * @module lib/media/video-composer/layer-edits
 */

import { isVideoFontId, type VideoFontId } from '@/config/video-fonts';
import { degToRad, normalizeAngleDegSigned } from '@/lib/geometry/angle';
import { clipPolygonByConvex2D } from '@/lib/geometry/planar-polygon-clip';
import { clamp } from '@/lib/geometry/scalar';
import { MAX_WRAPPED_LINES } from '@/lib/text/text-wrap-lines';
import { isFiniteNumber, isPlainRecord } from '@/lib/type-guards';
import type { TimelineTextMeasure } from './canvas-text-measure';
import { layoutTextLines, textLayerMetrics } from './paint-layers';
import { type FrameVector, pointsBounds, toFrameDelta, turnedBoxCorners } from './rotated-box';
import { timelineGeometry } from './timeline-timing';
import type {
  TimelineBox,
  TimelineLayer,
  TimelineTextAlign,
  TimelineTextLayer,
  TimelineVerticalAlign,
  VideoTimeline,
} from './timeline-types';
import { resolveLayerFontFamily } from './video-font-loading';

export const LAYER_EDITS_SCHEMA_VERSION = 1;

/** What a person may change on a layer. `box` and `rotation` apply to every kind; the rest only to text layers. */
export interface LayerEdit {
  readonly box?: TimelineBox;
  /** Degrees, clockwise on screen, `(-180, 180]` — `TimelineLayerBase.rotation` (ADR-957 §3.30). */
  readonly rotation?: number;
  readonly text?: string;
  readonly fontId?: VideoFontId;
  readonly fontSize?: number;
  readonly fontWeight?: TimelineTextLayer['fontWeight'];
  readonly color?: string;
  readonly align?: TimelineTextAlign;
  readonly verticalAlign?: TimelineVerticalAlign;
  readonly lineHeight?: number;
}

export interface LayerEditsDocument {
  readonly schemaVersion: typeof LAYER_EDITS_SCHEMA_VERSION;
  /** By `layerEditKey(sceneId, layerId)`. */
  readonly edits: Readonly<Record<string, LayerEdit>>;
}

export const EMPTY_LAYER_EDITS: LayerEditsDocument = { schemaVersion: LAYER_EDITS_SCHEMA_VERSION, edits: {} };

/** Limits of a change, in fractions of the frame (font size: of the frame HEIGHT, as `TimelineTextLayer.fontSize`). */
export const LAYER_EDIT_LIMITS = {
  /** Shortest side of a box, and how much of it must stay inside the frame (so it can still be grabbed). */
  minBoxSide: 0.02,
  fontSize: { min: 0.01, max: 0.25 },
  lineHeight: { min: 0.8, max: 3 },
} as const;

/** Every weight a text layer may have — the order of the weight menu. */
export const TEXT_LAYER_FONT_WEIGHTS: readonly TimelineTextLayer['fontWeight'][] = [400, 500, 600, 700, 800];
const TEXT_ALIGNS: readonly TimelineTextAlign[] = ['start', 'center', 'end'];
const VERTICAL_ALIGNS: readonly TimelineVerticalAlign[] = ['top', 'middle', 'bottom'];

export function layerEditKey(sceneId: string, layerId: string): string {
  return `${sceneId}/${layerId}`;
}

/** The layer of `key` in the timeline, or `null` (a stale key: the layer is gone) — the inverse of `layerEditKey`. */
export function layerByKey(timeline: VideoTimeline, key: string): TimelineLayer | null {
  for (const chapter of timeline.chapters) {
    for (const scene of chapter.scenes) {
      const layer = scene.layers.find((candidate) => layerEditKey(scene.id, candidate.id) === key);
      if (layer) return layer;
    }
  }
  return null;
}

/** A box inside the limits: sides ≥ `minBoxSide` and ≤ the frame, at least `minBoxSide` of it inside the frame. */
export function clampEditedBox(box: TimelineBox): TimelineBox {
  const min = LAYER_EDIT_LIMITS.minBoxSide;
  return clampUnturnedPosition({ ...box, w: clamp(box.w, min, 1), h: clamp(box.h, min, 1) });
}

/** Unturned placement: the position only, so at least `min(minBoxSide, side)` of each side stays inside the frame. */
function clampUnturnedPosition(box: TimelineBox): TimelineBox {
  const needW = Math.min(LAYER_EDIT_LIMITS.minBoxSide, box.w);
  const needH = Math.min(LAYER_EDIT_LIMITS.minBoxSide, box.h);
  return { ...box, x: clamp(box.x, needW - box.w, 1 - needW), y: clamp(box.y, needH - box.h, 1 - needH) };
}

/** The frame, in frame fractions — the convex cutter of `clampPlacedBox`. */
const FRAME_OUTLINE: readonly FrameVector[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];
const PLACEMENT_BISECTION_STEPS = 30;

/** How far the part of the turned box that shows inside the frame reaches along each axis (frame fractions). */
function visibleExtent(box: TimelineBox, radians: number, aspect: number): { readonly w: number; readonly h: number } {
  const shown = clipPolygonByConvex2D(turnedBoxCorners(box, radians, aspect), FRAME_OUTLINE);
  if (shown.length === 0) return { w: 0, h: 0 };
  const { w, h } = pointsBounds(shown);
  return { w, h };
}

/** `box` with its centre moved the fraction `t` of the way to the centre of the frame. */
function movedTowardCentre(box: TimelineBox, t: number): TimelineBox {
  return { ...box, x: box.x + t * (0.5 - (box.x + box.w / 2)), y: box.y + t * (0.5 - (box.y + box.h / 2)) };
}

/**
 * ADR-957 §3.30 Δ5-Β — where a box may stand, judged on what SHOWS: the box turned by `radians` (clockwise, in the
 * square space of a frame of `aspect` = width / height), cut by the frame, must reach at least `minBoxSide` along
 * EACH axis, so it can still be seen and grabbed.
 *
 * Unturned, the axes ARE independent: only the position is clamped, per axis by `min(minBoxSide, side)` — for a box
 * whose sides are ≥ `minBoxSide` (every box of the document) that is `clampEditedBox`, bit for bit; an auto height
 * shorter than `minBoxSide` (a small font) keeps its height.
 *
 * Turned, the axes are not independent, so the box moves the LEAST it can along ONE line — its centre toward the
 * frame centre — found by bisection. Required per axis = `min(minBoxSide, what it shows when centred)` («as much as it
 * can show centred»): a box `minBoxSide` tall, turned 90° in a 16:9 frame, reaches only `minBoxSide / 1.78` across in
 * ANY place. So the centred position always meets the requirement, and a box that already meets it stays put.
 */
export function clampPlacedBox(box: TimelineBox, radians: number, aspect: number): TimelineBox {
  if (radians === 0) return clampUnturnedPosition(box);
  const min = LAYER_EDIT_LIMITS.minBoxSide;
  const centred = visibleExtent(movedTowardCentre(box, 1), radians, aspect);
  const need = { w: Math.min(min, centred.w), h: Math.min(min, centred.h) };
  const shows = (candidate: TimelineBox): boolean => {
    const extent = visibleExtent(candidate, radians, aspect);
    return extent.w >= need.w && extent.h >= need.h;
  };
  if (shows(box)) return box;
  let low = 0;
  let high = 1;
  for (let step = 0; step < PLACEMENT_BISECTION_STEPS; step += 1) {
    const mid = (low + high) / 2;
    if (shows(movedTowardCentre(box, mid))) high = mid;
    else low = mid;
  }
  return movedTowardCentre(box, high);
}

/** The document keeps SIZE limits only; placement waits for the turn and the frame (`clampPlacedBox`). */
function clampEdit(edit: LayerEdit): LayerEdit {
  const { fontSize, lineHeight, minBoxSide } = LAYER_EDIT_LIMITS;
  const rotation = edit.rotation !== undefined ? normalizeAngleDegSigned(edit.rotation) : undefined;
  const box = edit.box && { ...edit.box, w: clamp(edit.box.w, minBoxSide, 1), h: clamp(edit.box.h, minBoxSide, 1) };
  return {
    ...edit,
    ...(rotation !== undefined ? { rotation } : {}),
    ...(box ? { box } : {}),
    ...(edit.fontSize !== undefined ? { fontSize: clamp(edit.fontSize, fontSize.min, fontSize.max) } : {}),
    ...(edit.lineHeight !== undefined ? { lineHeight: clamp(edit.lineHeight, lineHeight.min, lineHeight.max) } : {}),
  };
}

const sameBox = (a: TimelineBox | undefined, b: TimelineBox | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

/** Field by field (every field of `LayerEdit` is a primitive except `box`). */
function sameEdit(a: LayerEdit, b: LayerEdit): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof LayerEdit)[]);
  return [...keys].every((field) => (field === 'box' ? sameBox(a.box, b.box) : a[field] === b[field]));
}

/**
 * The document with `patch` merged into the edit of `key`, inside the limits. Nothing changes ⇒ the SAME document,
 * so the history records no empty step (`layerEditsStep`).
 */
export function applyLayerEdit(doc: LayerEditsDocument, key: string, patch: LayerEdit): LayerEditsDocument {
  const current = doc.edits[key];
  const merged = clampEdit({ ...current, ...patch });
  if (current && sameEdit(current, merged)) return doc;
  return { schemaVersion: LAYER_EDITS_SCHEMA_VERSION, edits: { ...doc.edits, [key]: merged } };
}

/** The document without the edit of `key` («reset this layer»). */
export function removeLayerEdit(doc: LayerEditsDocument, key: string): LayerEditsDocument {
  if (!(key in doc.edits)) return doc;
  const { [key]: _removed, ...edits } = doc.edits;
  return { schemaVersion: LAYER_EDITS_SCHEMA_VERSION, edits };
}

// ── Tolerant reader ──────────────────────────────────────────────────────────

type Fields = Readonly<Record<string, unknown>>;

function readBox(value: unknown): TimelineBox | undefined {
  if (!isPlainRecord(value)) return undefined;
  const { x, y, w, h } = value;
  return isFiniteNumber(x) && isFiniteNumber(y) && isFiniteNumber(w) && isFiniteNumber(h) ? { x, y, w, h } : undefined;
}

function oneOf<T>(allowed: readonly T[], value: unknown): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

/** One stored edit, field by field: a field of the wrong type is dropped, never coerced. */
function readEdit(value: Fields): LayerEdit {
  const box = readBox(value.box);
  const fontWeight = oneOf(TEXT_LAYER_FONT_WEIGHTS, value.fontWeight);
  const align = oneOf(TEXT_ALIGNS, value.align);
  const verticalAlign = oneOf(VERTICAL_ALIGNS, value.verticalAlign);
  return clampEdit({
    ...(box ? { box } : {}),
    ...(isFiniteNumber(value.rotation) ? { rotation: value.rotation } : {}),
    ...(typeof value.text === 'string' ? { text: value.text } : {}),
    ...(isVideoFontId(value.fontId) ? { fontId: value.fontId } : {}),
    ...(isFiniteNumber(value.fontSize) ? { fontSize: value.fontSize } : {}),
    ...(fontWeight !== undefined ? { fontWeight } : {}),
    ...(typeof value.color === 'string' ? { color: value.color } : {}),
    ...(align !== undefined ? { align } : {}),
    ...(verticalAlign !== undefined ? { verticalAlign } : {}),
    ...(isFiniteNumber(value.lineHeight) ? { lineHeight: value.lineHeight } : {}),
  });
}

/** A stored document → a valid one. Unknown version or shape ⇒ no edits (the source timeline, untouched). */
export function readLayerEdits(value: unknown): LayerEditsDocument {
  if (!isPlainRecord(value) || value.schemaVersion !== LAYER_EDITS_SCHEMA_VERSION || !isPlainRecord(value.edits)) {
    return EMPTY_LAYER_EDITS;
  }
  const edits: Record<string, LayerEdit> = {};
  for (const [key, edit] of Object.entries(value.edits)) if (isPlainRecord(edit)) edits[key] = readEdit(edit);
  return { schemaVersion: LAYER_EDITS_SCHEMA_VERSION, edits };
}

// ── Applying ─────────────────────────────────────────────────────────────────

interface ApplyContext {
  readonly timeline: VideoTimeline;
  readonly frame: { readonly width: number; readonly height: number };
  readonly measure: TimelineTextMeasure;
}

/**
 * AUTO HEIGHT: the box as tall as the lines the painter will lay out in it, anchored by `verticalAlign`
 * (top edge · centre · bottom edge stays put). Painted with `fittingLineCount`, the box holds exactly these lines.
 * K7 (ADR-957 §3.30 Δ5-Β): a TURNED box keeps that edge put along its OWN axes (Figma: the height grows from the
 * node's local top-left) — the centre's motion is turned with `toFrameDelta`, as `anchoredBox` does for a resize.
 */
function autoHeightBox(layer: TimelineTextLayer, ctx: ApplyContext, radians: number): TimelineBox {
  const { fontPx, linePx } = textLayerMetrics(layer, ctx.frame.height);
  if (!(fontPx > 0) || !(linePx > 0)) return layer.box;
  const family = resolveLayerFontFamily(layer, ctx.timeline);
  const runWidth = (run: string): number => ctx.measure(run, fontPx, layer.fontWeight, family);
  const lines = layoutTextLines(runWidth, layer.text, layer.box.w * ctx.frame.width, MAX_WRAPPED_LINES).length;
  const h = (Math.max(1, lines) * linePx) / ctx.frame.height;
  const { box } = layer;
  // The same expressions as before K7, so an unturned box keeps its bits.
  const y =
    layer.verticalAlign === 'middle'
      ? box.y + (box.h - h) / 2
      : layer.verticalAlign === 'bottom'
        ? box.y + box.h - h
        : box.y;
  if (radians === 0) return { ...box, y, h };
  const shift = y + h / 2 - (box.y + box.h / 2);
  const turned = toFrameDelta({ x: 0, y: shift }, radians, ctx.frame.width / ctx.frame.height);
  return { ...box, x: box.x + turned.x, y: y + turned.y - shift, h };
}

/** The fields of a text edit that change WHERE its lines break, and so how tall they are (ADR-957 §3.26). */
const LINE_LAYOUT_FIELDS = ['text', 'fontId', 'fontSize', 'fontWeight', 'lineHeight'] as const satisfies readonly (keyof LayerEdit)[];

/**
 * AUTO HEIGHT runs only when the edit re-lays the lines AGAINST THE SOURCE (§3.26): a layout field of another value,
 * or a box of another size — a side handle re-wraps, and a text box's height is never typed: the lines decide it.
 * The same value the source already has is not a change (the rule of `applyVisibleLayerEdit`).
 */
function relaysLines(source: TimelineTextLayer, edited: TimelineTextLayer): boolean {
  return (
    !sameFieldValues(source, edited, LINE_LAYOUT_FIELDS) ||
    source.box.w !== edited.box.w ||
    source.box.h !== edited.box.h
  );
}

/**
 * ONE rule for every angle and kind (ADR-957 §3.30 Δ5-Β): the box → (text) auto height / K7 → placement LAST, and
 * placement runs only when that APPLIED geometry (box + turn) differs from the source's. A change of style alone that
 * leaves the box as it was never moves a layer (Figma · Canva: content never repositions a node); when the geometry
 * changes, `clampPlacedBox` moves it only if it would show less than it must, and then the least it can.
 */
function editedLayer(layer: TimelineLayer, edit: LayerEdit, ctx: ApplyContext): TimelineLayer {
  const sourceDeg = normalizeAngleDegSigned(layer.rotation ?? 0);
  const turnDeg = edit.rotation ?? sourceDeg;
  const turn = edit.rotation !== undefined ? { rotation: edit.rotation } : {};
  const radians = degToRad(turnDeg);
  const box = edit.box ?? layer.box;
  const place = (shaped: TimelineBox): TimelineBox =>
    sameBox(shaped, layer.box) && turnDeg === sourceDeg
      ? shaped
      : clampPlacedBox(shaped, radians, ctx.frame.width / ctx.frame.height);
  if (layer.kind !== 'text') {
    return edit.box === undefined && edit.rotation === undefined ? layer : { ...layer, ...turn, box: place(box) };
  }
  const { box: _box, rotation: _rotation, ...textFields } = edit;
  const merged: TimelineTextLayer = { ...layer, ...textFields, ...turn, box };
  const shaped = relaysLines(layer, merged) ? autoHeightBox(merged, ctx, radians) : box;
  return { ...merged, box: place(shaped) };
}

/**
 * The timeline with the person's edits applied. No edits ⇒ the same object. `measure` measures in the painter's font
 * string (`createCanvasTextMeasure`), for the auto height of edited text boxes.
 */
export function withLayerEdits(
  timeline: VideoTimeline,
  doc: LayerEditsDocument,
  measure: TimelineTextMeasure,
): VideoTimeline {
  if (Object.keys(doc.edits).length === 0) return timeline;
  const ctx: ApplyContext = { timeline, frame: timelineGeometry(timeline), measure };
  return {
    ...timeline,
    chapters: timeline.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => ({
        ...scene,
        layers: scene.layers.map((layer) => {
          const edit = doc.edits[layerEditKey(scene.id, layer.id)];
          return edit ? editedLayer(layer, edit, ctx) : layer;
        }),
      })),
    })),
  };
}

// ── A step only when something CHANGES on screen ─────────────────────────────

/** The source and what lays the edits on it — the editor's ONE way to see an edit (`withLayerEdits`). */
export interface LayerEditView {
  /** The timeline BEFORE the layer edits. */
  readonly timeline: VideoTimeline;
  readonly measure: TimelineTextMeasure;
}

/**
 * The layer of `key` as `withLayerEdits` shows it under the edit of that key ALONE (`null`: no such layer) — the ONE
 * road from an edit to what it looks like: the history judges a change by it (`applyVisibleLayerEdit`) and a gesture's
 * preview is painted by it (`withLayerDraft`), so the picture and the step never disagree.
 */
export function appliedLayer(view: LayerEditView, key: string, edit: LayerEdit | undefined): TimelineLayer | null {
  const doc: LayerEditsDocument = { schemaVersion: LAYER_EDITS_SCHEMA_VERSION, edits: edit ? { [key]: edit } : {} };
  return layerByKey(withLayerEdits(view.timeline, doc, view.measure), key);
}

/** Field by field with `===` — the ONE «same values» of this module (`sameAppliedLayer` · `relaysLines`). */
function sameFieldValues(a: object, b: object, fields: readonly string[]): boolean {
  const valuesA = new Map<string, unknown>(Object.entries(a));
  const valuesB = new Map<string, unknown>(Object.entries(b));
  return fields.every((field) => valuesA.get(field) === valuesB.get(field));
}

/** What a person SEES of a layer is the same: field by field, the box by value, a turn of `undefined` ≡ 0. */
function sameAppliedLayer(a: TimelineLayer, b: TimelineLayer): boolean {
  if (a === b) return true;
  if ((a.rotation ?? 0) !== (b.rotation ?? 0) || !sameBox(a.box, b.box)) return false;
  const rest = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => f !== 'box' && f !== 'rotation');
  return sameFieldValues(a, b, rest);
}

/**
 * `applyLayerEdit`, but a change that leaves the APPLIED layer as it is ⇒ the SAME document (ADR-957 §3.30): a turn
 * the magnet brings back to 0, a box already held at the edge dragged further out (the document keeps the raw
 * position, Δ5-Β), a move that snaps back where it started. The document and the history stay in step: no undo step
 * and no «Reset» for a change nobody can see. A key with no layer in the view ⇒ `applyLayerEdit` as is.
 */
export function applyVisibleLayerEdit(
  doc: LayerEditsDocument,
  key: string,
  patch: LayerEdit,
  view: LayerEditView,
): LayerEditsDocument {
  const next = applyLayerEdit(doc, key, patch);
  if (next === doc) return doc;
  const before = appliedLayer(view, key, doc.edits[key]);
  const after = appliedLayer(view, key, next.edits[key]);
  return before && after && sameAppliedLayer(before, after) ? doc : next;
}

/**
 * PREVIEW ONLY (never export): the timeline with the text of `key` blanked, while that text is typed in place on the
 * frame — the textarea shows it, and the canvas must not paint it a second time under it (Figma · Canva). Not a text
 * layer, or no such layer ⇒ the same timeline.
 */
export function withLayerTextHidden(timeline: VideoTimeline, key: string | null): VideoTimeline {
  if (key === null) return timeline;
  let found = false;
  const chapters = timeline.chapters.map((chapter) => ({
    ...chapter,
    scenes: chapter.scenes.map((scene) => ({
      ...scene,
      layers: scene.layers.map((layer) => {
        if (layer.kind !== 'text' || layerEditKey(scene.id, layer.id) !== key) return layer;
        found = true;
        return { ...layer, text: '' };
      }),
    })),
  }));
  return found ? { ...timeline, chapters } : timeline;
}
