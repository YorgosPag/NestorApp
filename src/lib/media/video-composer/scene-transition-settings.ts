/**
 * ADR-957 §3.21 Κ1β — the editor's scene transitions as SETTINGS over a source timeline, the way the audio panel works
 * (`withTimelineAudio`): the editor keeps overrides per scene id, and ONE pure function applies them ⇒ the SAME
 * timeline feeds the player, the preflight and the export.
 *
 * 🔑 The duration limit the UI offers is asked of `effectiveTransitionSec` — the engine's ONE answer — never recomputed.
 *
 * @module lib/media/video-composer/scene-transition-settings
 */

import { isFiniteNumber, isPlainRecord } from '@/lib/type-guards';
import { TIMELINE_EASING } from './layer-animation';
import { effectiveTransitionSec } from './scene-transition';
import type { SceneTransition, SceneTransitionKind, TimelineEasing, TimelineScene, VideoTimeline } from './timeline-types';

/** Every kind the editor offers, in menu order. */
export const SCENE_TRANSITION_KINDS: readonly SceneTransitionKind[] = [
  'cut', 'crossfade', 'dip-black', 'dip-white', 'wipe', 'slide', 'zoom',
];

/** Range of the requested duration (seconds) — the engine shortens it further to the shorter neighbour. */
export const SCENE_TRANSITION_DURATION = { minSec: 0.1, maxSec: 2, stepSec: 0.1, defaultSec: 0.5 } as const;

/** Overrides per scene id: the transition INTO that scene. */
export type SceneTransitionOverrides = Readonly<Record<string, SceneTransition>>;

export function isSceneTransitionKind(value: string): value is SceneTransitionKind {
  return (SCENE_TRANSITION_KINDS as readonly string[]).includes(value);
}

/** The transition into `scene` as the editor shows it: absent ⇒ a cut, with the default length ready for a change. */
export function sceneTransitionOf(scene: TimelineScene): SceneTransition {
  return scene.transitionIn ?? { kind: 'cut', durationSec: SCENE_TRANSITION_DURATION.defaultSec };
}

/** The longest transition the cut between `previous` and `scene` can really have — the engine's limit, asked. */
export function sceneTransitionMaxSec(previous: TimelineScene, scene: TimelineScene): number {
  const probe: TimelineScene = {
    ...scene,
    transitionIn: { kind: 'crossfade', durationSec: SCENE_TRANSITION_DURATION.maxSec },
  };
  return effectiveTransitionSec(previous, probe);
}

/** The timeline with the editor's transitions applied. No overrides ⇒ the same object. */
export function withSceneTransitions(timeline: VideoTimeline, overrides: SceneTransitionOverrides): VideoTimeline {
  if (Object.keys(overrides).length === 0) return timeline;
  return {
    ...timeline,
    chapters: timeline.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => {
        const transition = overrides[scene.id];
        return transition ? { ...scene, transitionIn: transition } : scene;
      }),
    })),
  };
}

// ── Tolerant reader (Κ5: the overrides travel inside the stored recipe) ──────────────────────────────────────────────

const isTimelineEasing = (value: unknown): value is TimelineEasing =>
  typeof value === 'string' && Object.hasOwn(TIMELINE_EASING, value);

/** A requested duration inside the editor's range; anything else ⇒ the default (never a throw). */
function readDurationSec(value: unknown): number {
  const { minSec, maxSec, defaultSec } = SCENE_TRANSITION_DURATION;
  return isFiniteNumber(value) && value >= minSec && value <= maxSec ? value : defaultSec;
}

/** One stored transition; an unknown kind ⇒ `null` (the scene keeps its source transition). */
function readSceneTransition(value: unknown): SceneTransition | null {
  if (!isPlainRecord(value) || typeof value.kind !== 'string' || !isSceneTransitionKind(value.kind)) return null;
  return {
    kind: value.kind,
    durationSec: readDurationSec(value.durationSec),
    ...(isTimelineEasing(value.easing) ? { easing: value.easing } : {}),
  };
}

/**
 * Stored overrides → valid ones, in the tolerance of `readLayerEdits`: unknown fields ignored, a bad value ⇒ its
 * default, an unreadable entry dropped, never a throw. Not an object ⇒ no overrides (the source timeline, untouched).
 */
export function readSceneTransitionOverrides(value: unknown): SceneTransitionOverrides {
  if (!isPlainRecord(value)) return {};
  const out: Record<string, SceneTransition> = {};
  for (const [sceneId, stored] of Object.entries(value)) {
    const transition = readSceneTransition(stored);
    if (transition) out[sceneId] = transition;
  }
  return out;
}

/** «Apply to all»: the same transition into every scene but the very first of the video (it has nothing to come from). */
export function transitionForAll(timeline: VideoTimeline, transition: SceneTransition): SceneTransitionOverrides {
  const ids = timeline.chapters.flatMap((chapter) => chapter.scenes.map((scene) => scene.id)).slice(1);
  return Object.fromEntries(ids.map((id) => [id, transition]));
}
