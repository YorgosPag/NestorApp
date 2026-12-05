/**
 * ADR-957 §3.21 (Κ1) — transitions BETWEEN scenes: which scenes are on screen at `t`, and how each one looks.
 *
 * Model = handles, centred on the cut (Final Cut Pro / Premiere default): a scene is synthetic (background +
 * timed layers), so it can be painted before its start and after its end — it has unlimited «handles». A
 * transition of `d` seconds therefore runs over [cut − d/2, cut + d/2] and the video keeps its length: captions,
 * music, chapters and the cut key frames do not move. (Rejected: the overlap model that shortens the video —
 * that is the fallback editors use only when a clip has NO spare media. ADR-957 §3.21.)
 *
 * Inside the transition each layer is evaluated at its scene time CLAMPED to [0, duration] («freeze» of the scene
 * edge): a logo without exit fades WITH its scene instead of popping off at mid-transition.
 *
 * Pure functions of the timeline — the renderer, the safe-zone check and the cover candidates ask the SAME
 * `frameCompositionAt`, so what is checked is what is painted.
 *
 * @module lib/media/video-composer/scene-transition
 */

import { clamp01 } from '@/lib/geometry/scalar';
import { TIMELINE_EASING } from './layer-animation';
import { locateTimelineTime, timelineSceneSpans, type TimelinePosition, type TimelineSceneSpan } from './timeline-timing';
import type { SceneTransitionKind, TimelineBox, TimelineEasing, TimelineScene, VideoTimeline } from './timeline-types';

/** Curve of a scene transition when the recipe names none. */
export const DEFAULT_SCENE_TRANSITION_EASING: TimelineEasing = 'easeInOutCubic';
/** Extra scale of the `zoom` transition (outgoing grows to it, incoming settles from it). */
const ZOOM_EXTRA_SCALE = 0.25;
const DIP_COLOR: Readonly<Record<'dip-black' | 'dip-white', string>> = { 'dip-black': '#000000', 'dip-white': '#ffffff' };

/** How a whole scene is composited onto the frame. Offsets in frame fractions; scale about the frame centre. */
export interface SceneLook {
  readonly opacity: number;
  readonly dx: number;
  readonly dy: number;
  readonly scale: number;
  /** Visible part of the scene, in frame fractions; `null` = all of it. */
  readonly clip: TimelineBox | null;
}

/** A plain colour over the whole frame (dip to black / white). */
export interface FrameVeil {
  readonly color: string;
  readonly opacity: number;
}

export interface SceneOnScreen {
  /** `localSec` is already the HELD time (clamped to the scene) — evaluate layers at it as is. */
  readonly position: TimelinePosition;
  readonly look: SceneLook;
}

/** Everything painted at one instant, bottom first. */
export interface FrameComposition {
  readonly scenes: readonly SceneOnScreen[];
  readonly veil: FrameVeil | null;
}

export const SCENE_AT_REST: SceneLook = { opacity: 1, dx: 0, dy: 0, scale: 1, clip: null };

/** No clip, offset or scale — the scene sits on the frame as is (the painter then adds no transform at all). */
export function isSceneGeometryAtRest(look: SceneLook): boolean {
  return look.clip === null && look.dx === 0 && look.dy === 0 && look.scale === 1;
}

/** Scene time at which layers are evaluated: the scene edge is held while the scene is outside its own span. */
export function heldLocalSec(localSec: number, sceneDurationSec: number): number {
  return Math.min(sceneDurationSec, Math.max(0, localSec));
}

/**
 * Seconds the transition into `scene` really lasts: 0 for none / `cut`, else the requested length limited to
 * the shorter of the two scenes — each scene gives at most half of itself to each edge, so two transitions never
 * meet inside one scene. The ONE answer for renderer, checks and the UI's duration limit.
 */
export function effectiveTransitionSec(previous: TimelineScene, scene: TimelineScene): number {
  const transition = scene.transitionIn;
  if (!transition || transition.kind === 'cut') return 0;
  const requested = Number.isFinite(transition.durationSec) ? transition.durationSec : 0;
  return Math.max(0, Math.min(requested, previous.durationSec, scene.durationSec));
}

/** Looks of the two scenes and the veil at eased progress `p` (0 = only outgoing, 1 = only incoming). */
export function sceneTransitionLooks(
  kind: Exclude<SceneTransitionKind, 'cut'>,
  p: number,
): { readonly outgoing: SceneLook; readonly incoming: SceneLook; readonly veil: FrameVeil | null } {
  const rest = SCENE_AT_REST;
  switch (kind) {
    case 'crossfade':
      return { outgoing: rest, incoming: { ...rest, opacity: p }, veil: null };
    case 'dip-black':
    case 'dip-white': {
      const firstHalf = p < 0.5;
      const veil = { color: DIP_COLOR[kind], opacity: firstHalf ? p * 2 : 2 - p * 2 };
      return { outgoing: rest, incoming: { ...rest, opacity: firstHalf ? 0 : 1 }, veil };
    }
    case 'wipe':
      return { outgoing: rest, incoming: { ...rest, clip: { x: 0, y: 0, w: p, h: 1 } }, veil: null };
    case 'slide':
      return { outgoing: { ...rest, dx: -p }, incoming: { ...rest, dx: 1 - p }, veil: null };
    case 'zoom':
      return {
        outgoing: { ...rest, scale: 1 + ZOOM_EXTRA_SCALE * p },
        incoming: { ...rest, opacity: p, scale: 1 + ZOOM_EXTRA_SCALE * (1 - p) },
        veil: null,
      };
  }
}

function positionOf(span: TimelineSceneSpan, timeSec: number): TimelinePosition {
  const { chapterIndex, sceneIndex, scene, startSec } = span;
  return { chapterIndex, sceneIndex, scene, sceneStartSec: startSec, localSec: heldLocalSec(timeSec - startSec, scene.durationSec) };
}

/** The transition running at `timeSec`, if any: the two spans and the eased progress. */
function transitionAt(
  spans: readonly TimelineSceneSpan[],
  timeSec: number,
): { readonly from: TimelineSceneSpan; readonly to: TimelineSceneSpan; readonly p: number } | null {
  for (let k = 1; k < spans.length; k++) {
    // A transition never starts before its outgoing scene does (d ≤ that scene) ⇒ nothing further can match.
    if (spans[k - 1].startSec > timeSec) break;
    const to = spans[k];
    const d = effectiveTransitionSec(spans[k - 1].scene, to.scene);
    const begin = to.startSec - d / 2;
    if (d > 0 && timeSec >= begin && timeSec < begin + d) {
      const easing = TIMELINE_EASING[to.scene.transitionIn?.easing ?? DEFAULT_SCENE_TRANSITION_EASING];
      return { from: spans[k - 1], to, p: easing(clamp01((timeSec - begin) / d)) };
    }
  }
  return null;
}

/** What is on screen at `timeSec`: one scene at rest, or two scenes of a transition (+ veil). `null` = no scene. */
export function frameCompositionAt(timeline: VideoTimeline, timeSec: number): FrameComposition | null {
  const t = Math.max(0, timeSec);
  const running = transitionAt(timelineSceneSpans(timeline), t);
  if (running) {
    const kind = running.to.scene.transitionIn?.kind;
    if (kind && kind !== 'cut') {
      const looks = sceneTransitionLooks(kind, running.p);
      const scenes = [
        { position: positionOf(running.from, t), look: looks.outgoing },
        { position: positionOf(running.to, t), look: looks.incoming },
      ];
      return { scenes, veil: looks.veil };
    }
  }
  const position = locateTimelineTime(timeline, timeSec);
  return position ? { scenes: [{ position, look: SCENE_AT_REST }], veil: null } : null;
}

/** Is `timeSec` inside a scene transition (two scenes on screen)? */
export function isInSceneTransition(timeline: VideoTimeline, timeSec: number): boolean {
  return (frameCompositionAt(timeline, timeSec)?.scenes.length ?? 0) > 1;
}

/**
 * A box of the scene (frame fractions) as it lands on the frame under `look`, clipped to the look's clip.
 * `null` when nothing of it is visible. The math the renderer applies with `translate`/`scale`/`clip`.
 */
export function sceneBoxOnFrame(box: TimelineBox, look: SceneLook): TimelineBox | null {
  const w = box.w * look.scale;
  const h = box.h * look.scale;
  const x = 0.5 + (box.x - 0.5) * look.scale + look.dx;
  const y = 0.5 + (box.y - 0.5) * look.scale + look.dy;
  if (!look.clip) return { x, y, w, h };
  const left = Math.max(x, look.clip.x);
  const top = Math.max(y, look.clip.y);
  const right = Math.min(x + w, look.clip.x + look.clip.w);
  const bottom = Math.min(y + h, look.clip.y + look.clip.h);
  return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : null;
}
