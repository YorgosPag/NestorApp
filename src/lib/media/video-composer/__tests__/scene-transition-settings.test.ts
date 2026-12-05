/**
 * ADR-957 §3.21 Κ1β — the editor's transitions as settings over a source timeline: applied by ONE pure function,
 * «apply to all» skips the very first scene, and the UI's duration limit IS the engine's (`effectiveTransitionSec`).
 */
import { effectiveTransitionSec } from '../scene-transition';
import {
  isSceneTransitionKind,
  SCENE_TRANSITION_DURATION,
  SCENE_TRANSITION_KINDS,
  sceneTransitionMaxSec,
  sceneTransitionOf,
  transitionForAll,
  withSceneTransitions,
} from '../scene-transition-settings';
import type { SceneTransition } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const source = timeline([chapter('x', [scene('a', 2), scene('b', 3)]), chapter('y', [scene('c', 0.6)])]);
const fade: SceneTransition = { kind: 'crossfade', durationSec: 1 };

function transitionsOf(t: typeof source) {
  return t.chapters.flatMap((c) => c.scenes.map((s) => [s.id, s.transitionIn?.kind ?? null]));
}

describe('scene transition settings (ADR-957 §3.21 Κ1β)', () => {
  it('no overrides ⇒ the SAME timeline object (no needless re-render downstream)', () => {
    expect(withSceneTransitions(source, {})).toBe(source);
  });

  it('applies an override to its scene only, across chapters, without touching the source', () => {
    const edited = withSceneTransitions(source, { c: fade });
    expect(transitionsOf(edited)).toEqual([['a', null], ['b', null], ['c', 'crossfade']]);
    expect(transitionsOf(source)).toEqual([['a', null], ['b', null], ['c', null]]);
  });

  it('«apply to all» sets every scene but the very first of the video', () => {
    expect(Object.keys(transitionForAll(source, fade))).toEqual(['b', 'c']);
  });

  it('the slider limit is the engine limit: the shorter neighbour, capped by the menu maximum', () => {
    const [a, b] = source.chapters[0]!.scenes;
    const c = source.chapters[1]!.scenes[0]!;
    expect(sceneTransitionMaxSec(a!, b!)).toBe(SCENE_TRANSITION_DURATION.maxSec);
    expect(sceneTransitionMaxSec(b!, c)).toBe(0.6);
    const asked = { ...c, transitionIn: { kind: 'crossfade' as const, durationSec: 5 } };
    expect(sceneTransitionMaxSec(b!, c)).toBe(effectiveTransitionSec(b!, asked));
  });

  it('a scene without a transition reads as a cut with the default length ready', () => {
    expect(sceneTransitionOf(source.chapters[0]!.scenes[1]!)).toEqual({ kind: 'cut', durationSec: SCENE_TRANSITION_DURATION.defaultSec });
  });

  it('the menu offers every kind exactly once, and the guard knows them', () => {
    expect(new Set(SCENE_TRANSITION_KINDS).size).toBe(SCENE_TRANSITION_KINDS.length);
    expect(SCENE_TRANSITION_KINDS.every(isSceneTransitionKind)).toBe(true);
    expect(isSceneTransitionKind('morph')).toBe(false);
  });
});
