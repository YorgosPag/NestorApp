'use client';

/**
 * ADR-957 §3.21 Κ1β — the editor's scene transitions: overrides per scene id over the source timeline, applied by THE
 * pure function (`withSceneTransitions`). The resulting timeline goes on to the audio settings and from there to the
 * player, the preflight and the export — one timeline, like the audio panel (§3.19).
 *
 * @module components/video-composer/transitions/use-scene-transitions
 */

import { useCallback, useMemo, useState } from 'react';

import {
  transitionForAll,
  withSceneTransitions,
  type SceneTransition,
  type SceneTransitionOverrides,
  type VideoTimeline,
} from '@/lib/media/video-composer';

export interface SceneTransitionsControl {
  /** The source with the editor's transitions. */
  readonly timeline: VideoTimeline;
  readonly setTransition: (sceneId: string, transition: SceneTransition) => void;
  readonly applyToAll: (transition: SceneTransition) => void;
}

const NO_OVERRIDES: SceneTransitionOverrides = {};

export function useSceneTransitions(source: VideoTimeline): SceneTransitionsControl {
  const [overrides, setOverrides] = useState<SceneTransitionOverrides>(NO_OVERRIDES);
  const timeline = useMemo(() => withSceneTransitions(source, overrides), [source, overrides]);
  const setTransition = useCallback((sceneId: string, transition: SceneTransition) => {
    setOverrides((prev) => ({ ...prev, [sceneId]: transition }));
  }, []);
  const applyToAll = useCallback((transition: SceneTransition) => {
    setOverrides(transitionForAll(source, transition));
  }, [source]);
  return { timeline, setTransition, applyToAll };
}
