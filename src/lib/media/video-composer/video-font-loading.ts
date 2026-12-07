/**
 * ADR-957 §3.26 — the typefaces of a timeline: which family a text layer paints with, and loading them BEFORE the
 * first frame (preview and export), because `renderTimelineFrame` is synchronous and a canvas never waits for a font:
 * a face still downloading paints the FALLBACK, silently, into the MP4.
 *
 * 🔑 One answer to «which family?» (`resolveLayerFontFamily`): the painter, the measurer and the loader ask it.
 * 🔑 The loader asks the browser for EXACTLY the characters of the video (`FontFaceSet.load(font, text)`): of a
 *   typeface split into subsets (`unicodeRange`) only the files that hold those characters are fetched — Remotion
 *   asks the caller to list subsets by hand; here the text decides.
 * 🔑 Never throws for a font: a face that does not load is REPORTED (`TimelineFontReport` → preflight
 *   `font-unavailable`, Δ36: a warning, the video is still produced); its failed files are retried on the next call.
 * 🔑 The faces reuse the URLs of `src/app/ui-font.css` (same files, served `revalidate` + ETag by
 *   `src/config/static-asset-policy.json`, ADR-860 §Ε2): a page that already
 *   holds a subset for «Roboto UI» is EXPECTED to serve it to the video family from the HTTP cache (same URL, same CORS
 *   mode). ⚠️ Not yet measured in a browser — to be confirmed in the network panel when the editor uses it (Φ2).
 * 🔑 No DOM (SSR, jest without fonts) ⇒ an empty report: there is no canvas to paint with either.
 *
 * @module lib/media/video-composer/video-font-loading
 */

import { isVideoFontId, VIDEO_FONTS, type VideoFontFace, type VideoFontId } from '@/config/video-fonts';
import { timelineCanvasFont } from './paint-layers';
import type { TimelineTextLayer, VideoTimeline } from './timeline-types';

/**
 * The CSS family list a text layer paints with: its registered typeface first, the timeline's family as fallback.
 * No `fontId` (or an id this build no longer knows, from an older stored recipe) ⇒ the timeline's family, unchanged.
 */
export function resolveLayerFontFamily(
  layer: Pick<TimelineTextLayer, 'fontId'>,
  timeline: Pick<VideoTimeline, 'fontFamily'>,
): string {
  if (!isVideoFontId(layer.fontId)) return timeline.fontFamily;
  return `"${VIDEO_FONTS[layer.fontId].family}", ${timeline.fontFamily}`;
}

/** One typeface at one weight, with every distinct character the video paints in it. */
export interface TimelineFontRequest {
  readonly fontId: VideoFontId;
  readonly fontWeight: TimelineTextLayer['fontWeight'];
  readonly text: string;
}

/** What the loader could not deliver — the input of the preflight check `font-unavailable`. */
export interface TimelineFontReport {
  readonly unavailable: readonly VideoFontId[];
}

const NOTHING_MISSING: TimelineFontReport = { unavailable: [] };

/** Every (typeface, weight) the timeline paints with a registered font, with its characters. */
export function collectTimelineFontRequests(timeline: VideoTimeline): readonly TimelineFontRequest[] {
  const byKey = new Map<string, { fontId: VideoFontId; fontWeight: TimelineTextLayer['fontWeight']; chars: Set<string> }>();
  for (const chapter of timeline.chapters) {
    for (const scene of chapter.scenes) {
      for (const layer of scene.layers) {
        if (layer.kind !== 'text' || !isVideoFontId(layer.fontId)) continue;
        const key = `${layer.fontId}|${layer.fontWeight}`;
        const entry = byKey.get(key) ?? { fontId: layer.fontId, fontWeight: layer.fontWeight, chars: new Set<string>() };
        for (const ch of layer.text) if (ch !== '\n') entry.chars.add(ch);
        byKey.set(key, entry);
      }
    }
  }
  return [...byKey.values()].map(({ fontId, fontWeight, chars }) => ({ fontId, fontWeight, text: [...chars].join('') }));
}

/** The font set of this realm (window or worker), or `undefined` where there is none. */
function realmFontSet(): FontFaceSet | undefined {
  const realm = globalThis as { document?: { fonts?: FontFaceSet }; fonts?: FontFaceSet; FontFace?: unknown };
  if (typeof realm.FontFace !== 'function') return undefined;
  return realm.document?.fonts ?? realm.fonts;
}

/** Faces registered per font set, by typeface, in the registry's declaration order. */
const registered = new WeakMap<FontFaceSet, Map<VideoFontId, FontFace[]>>();

function faceDescriptors(face: VideoFontFace): FontFaceDescriptors {
  const weight = typeof face.weight === 'number' ? String(face.weight) : `${face.weight[0]} ${face.weight[1]}`;
  return face.unicodeRange ? { weight, style: face.style, unicodeRange: face.unicodeRange } : { weight, style: face.style };
}

/**
 * Idempotent per (set, typeface): a face already registered stays; a face whose download FAILED (`status: 'error'`)
 * is replaced, so a passing network failure is retried by the next call instead of being reported forever. A loaded
 * face is never taken out — that would turn a partial failure into a fallback on text that was fine.
 */
function registerVideoFont(fontSet: FontFaceSet, fontId: VideoFontId): void {
  const bySet = registered.get(fontSet) ?? new Map<VideoFontId, FontFace[]>();
  registered.set(fontSet, bySet);
  const { family, faces } = VIDEO_FONTS[fontId];
  const current = bySet.get(fontId) ?? [];
  const next = faces.map((def, i) => {
    const existing = current[i];
    if (existing && existing.status !== 'error') return existing;
    if (existing) fontSet.delete(existing);
    const face = new FontFace(family, `url(${def.url})`, faceDescriptors(def));
    fontSet.add(face);
    return face;
  });
  bySet.set(fontId, next);
}

/** Size of the probe font string — `FontFaceSet.load` matches faces by family/weight/style, never by size. */
const PROBE_PX = 16;

async function loadRequest(fontSet: FontFaceSet, request: TimelineFontRequest): Promise<boolean> {
  const font = timelineCanvasFont(request.fontWeight, PROBE_PX, `"${VIDEO_FONTS[request.fontId].family}"`);
  try {
    const faces = await fontSet.load(font, request.text || ' ');
    return faces.length > 0 && faces.every((face) => face.status === 'loaded');
  } catch {
    return false;
  }
}

/**
 * The ONE loading path (timeline or single typeface): registers, loads, reports. Rejects only with `signal.reason`.
 */
async function loadFontRequests(
  requests: readonly TimelineFontRequest[],
  signal: AbortSignal | undefined,
): Promise<TimelineFontReport> {
  const fontSet = realmFontSet();
  if (!fontSet || requests.length === 0) return NOTHING_MISSING;
  signal?.throwIfAborted();
  for (const request of requests) registerVideoFont(fontSet, request.fontId);
  const results = await Promise.all(requests.map((request) => loadRequest(fontSet, request)));
  signal?.throwIfAborted();
  const unavailable = [...new Set(requests.filter((_, i) => !results[i]).map((request) => request.fontId))];
  return unavailable.length === 0 ? NOTHING_MISSING : { unavailable };
}

/**
 * Registers and loads every typeface the timeline paints with, for exactly its characters. Resolves when they are
 * ready (or known to have failed); rejects only with `signal.reason` on cancellation.
 */
export function loadTimelineFonts(timeline: VideoTimeline, signal?: AbortSignal): Promise<TimelineFontReport> {
  return loadFontRequests(collectTimelineFontRequests(timeline), signal);
}

/**
 * ADR-957 — ONE typeface at the given weights, BEFORE any timeline exists: a builder measures text to lay out the
 * scenes, and the measurement is only true once the face is in the font set (`loadTimelineFonts` needs the timeline
 * the measurement is about to produce). `text` = the characters to fetch subsets for; empty ⇒ the default subset.
 * Same contract as `loadTimelineFonts`: never throws for a font (the report says what failed), rejects only on abort.
 */
export function loadVideoFont(
  fontId: VideoFontId,
  weights: readonly TimelineTextLayer['fontWeight'][],
  text = '',
  signal?: AbortSignal,
): Promise<TimelineFontReport> {
  const distinctText = [...new Set(text.replace(/\n/g, ''))].join('');
  const requests = [...new Set(weights)].map((fontWeight) => ({ fontId, fontWeight, text: distinctText }));
  return loadFontRequests(requests, signal);
}

