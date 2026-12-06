/**
 * ADR-957 §3.26 — a person's changes to the layers of a video, as ONE stored JSON document over the source timeline
 * (the way `withSceneTransitions` and `withTimelineAudio` work): the adapter keeps building the timeline from the
 * entity, and ONE pure function lays the person's changes on top ⇒ the SAME timeline feeds player, preflight, export.
 *
 * 🔑 Plain JSON with a schema version (`LAYER_EDITS_SCHEMA_VERSION`) and a tolerant reader (`readLayerEdits`): what a
 *   stored document holds that this build does not understand is dropped, never trusted.
 * 🔑 Changes are `(document, key, patch) → document` (`applyLayerEdit`) — the shape the ONE undo/redo history of the
 *   video editor records (the audio lane follows the same shape).
 * 🔑 Limits are applied when a change is MADE, so a stored document is always inside them.
 * 🔑 AUTO HEIGHT (Figma · CapCut): an edited text box is exactly as tall as its lines; `verticalAlign` says which
 *   edge stays put while it grows. The lines come from the painter's own layout (`layoutTextLines`) in the font the
 *   painter uses (`resolveLayerFontFamily`), so the box never cuts a line the painter would paint.
 * 🔑 No edits ⇒ the SAME timeline object; layers without an edit keep their identity ⇒ identical frames.
 *
 * Key = `sceneId/layerId` (`layerEditKey`): a layer id is unique only inside its scene.
 *
 * @module lib/media/video-composer/layer-edits
 */

import { isVideoFontId, type VideoFontId } from '@/config/video-fonts';
import { normalizeAngleDegSigned } from '@/lib/geometry/angle';
import { clamp } from '@/lib/geometry/scalar';
import { MAX_WRAPPED_LINES } from '@/lib/text/text-wrap-lines';
import type { TimelineTextMeasure } from './canvas-text-measure';
import { layoutTextLines, textLayerMetrics } from './paint-layers';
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

/** A box inside the limits: sides ≥ `minBoxSide` and ≤ the frame, at least `minBoxSide` of it inside the frame. */
export function clampEditedBox(box: TimelineBox): TimelineBox {
  const min = LAYER_EDIT_LIMITS.minBoxSide;
  const w = clamp(box.w, min, 1);
  const h = clamp(box.h, min, 1);
  return { x: clamp(box.x, min - w, 1 - min), y: clamp(box.y, min - h, 1 - min), w, h };
}

/**
 * ADR-957 §3.30 — a TURNED box keeps its CENTRE inside the frame. Not its bounding box: that depends on the frame's
 * aspect, which a change does not carry (`applyLayerEdit` · `readLayerEdits`). The centre is inside the box AND the
 * frame, so the layer can always be grabbed. Unturned boxes keep `clampEditedBox` alone (bit for bit).
 */
function clampTurnedBox(box: TimelineBox, rotation: number | undefined): TimelineBox {
  const clamped = clampEditedBox(box);
  if (rotation === undefined || rotation === 0) return clamped;
  const cx = clamp(clamped.x + clamped.w / 2, 0, 1);
  const cy = clamp(clamped.y + clamped.h / 2, 0, 1);
  return { ...clamped, x: cx - clamped.w / 2, y: cy - clamped.h / 2 };
}

function clampEdit(edit: LayerEdit): LayerEdit {
  const { fontSize, lineHeight } = LAYER_EDIT_LIMITS;
  const rotation = edit.rotation !== undefined ? normalizeAngleDegSigned(edit.rotation) : undefined;
  return {
    ...edit,
    ...(rotation !== undefined ? { rotation } : {}),
    ...(edit.box ? { box: clampTurnedBox(edit.box, rotation) } : {}),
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

function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function readBox(value: unknown): TimelineBox | undefined {
  if (!isRecord(value)) return undefined;
  const { x, y, w, h } = value;
  return finite(x) && finite(y) && finite(w) && finite(h) ? { x, y, w, h } : undefined;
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
    ...(finite(value.rotation) ? { rotation: value.rotation } : {}),
    ...(typeof value.text === 'string' ? { text: value.text } : {}),
    ...(isVideoFontId(value.fontId) ? { fontId: value.fontId } : {}),
    ...(finite(value.fontSize) ? { fontSize: value.fontSize } : {}),
    ...(fontWeight !== undefined ? { fontWeight } : {}),
    ...(typeof value.color === 'string' ? { color: value.color } : {}),
    ...(align !== undefined ? { align } : {}),
    ...(verticalAlign !== undefined ? { verticalAlign } : {}),
    ...(finite(value.lineHeight) ? { lineHeight: value.lineHeight } : {}),
  });
}

/** A stored document → a valid one. Unknown version or shape ⇒ no edits (the source timeline, untouched). */
export function readLayerEdits(value: unknown): LayerEditsDocument {
  if (!isRecord(value) || value.schemaVersion !== LAYER_EDITS_SCHEMA_VERSION || !isRecord(value.edits)) {
    return EMPTY_LAYER_EDITS;
  }
  const edits: Record<string, LayerEdit> = {};
  for (const [key, edit] of Object.entries(value.edits)) if (isRecord(edit)) edits[key] = readEdit(edit);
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
 */
function autoHeightBox(layer: TimelineTextLayer, ctx: ApplyContext): TimelineBox {
  const { fontPx, linePx } = textLayerMetrics(layer, ctx.frame.height);
  if (!(fontPx > 0) || !(linePx > 0)) return layer.box;
  const family = resolveLayerFontFamily(layer, ctx.timeline);
  const runWidth = (run: string): number => ctx.measure(run, fontPx, layer.fontWeight, family);
  const lines = layoutTextLines(runWidth, layer.text, layer.box.w * ctx.frame.width, MAX_WRAPPED_LINES).length;
  const h = (Math.max(1, lines) * linePx) / ctx.frame.height;
  const { box } = layer;
  if (layer.verticalAlign === 'middle') return { ...box, y: box.y + (box.h - h) / 2, h };
  if (layer.verticalAlign === 'bottom') return { ...box, y: box.y + box.h - h, h };
  return { ...box, h };
}

function editedLayer(layer: TimelineLayer, edit: LayerEdit, ctx: ApplyContext): TimelineLayer {
  const box = edit.box ?? layer.box;
  const turn = edit.rotation !== undefined ? { rotation: edit.rotation } : {};
  if (layer.kind !== 'text') return edit.box || edit.rotation !== undefined ? { ...layer, ...turn, box } : layer;
  const { box: _box, rotation: _rotation, ...textFields } = edit;
  const merged: TimelineTextLayer = { ...layer, ...textFields, ...turn, box };
  return { ...merged, box: autoHeightBox(merged, ctx) };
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
