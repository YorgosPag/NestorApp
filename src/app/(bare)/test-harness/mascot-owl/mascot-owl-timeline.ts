/**
 * ADR-957 §3.32 · ADR-956 Ε5 — the test reel of the mascot harness: ONE scene on the «drafting paper» (α2) with the
 * flat owl, saying the α2 line of the sketch artifact, so the engine can be compared side by side with the sketch.
 *
 * The line is a comparison FIXTURE copied verbatim from the sketch (α2), not product text: it is held constant so the
 * engine and the sketch say the same words. The aspect only picks the output profile; the timeline is otherwise the
 * same, so 9:16 · 16:9 · 1:1 show the same owl at the same instant.
 */

import {
  NESTOR_MASCOT_PALETTE,
  TIMELINE_SCHEMA_VERSION,
  type TimelineMascotLayer,
  type VideoOutputProfileId,
  type VideoTimeline,
} from '@/lib/media/video-composer';

export const MASCOT_HARNESS_ASPECTS = ['9:16', '16:9', '1:1'] as const;
export type MascotHarnessAspect = (typeof MASCOT_HARNESS_ASPECTS)[number];

/** The output profile of each aspect (`VIDEO_OUTPUT_PROFILES`): its pixel size is the canvas size. */
export const MASCOT_HARNESS_PROFILE: Readonly<Record<MascotHarnessAspect, VideoOutputProfileId>> = {
  '9:16': 'reel',
  '16:9': 'long',
  '1:1': 'square',
};

/** The α2 line of the sketch artifact, verbatim. */
export const MASCOT_HARNESS_LINE = 'Κάτοψη, τιμές και φωτογραφίες σε ένα βίντεο.';

export const MASCOT_HARNESS_SCENE_SEC = 8;

const OWL_LAYER: TimelineMascotLayer = {
  id: 'owl',
  kind: 'mascot',
  character: 'nestor-owl',
  box: { x: 0.02, y: 0.22, w: 0.47, h: 0.66 },
  palette: NESTOR_MASCOT_PALETTE,
  speech: [{ startSec: 1.2, endSec: 5, text: MASCOT_HARNESS_LINE }],
};

/**
 * ADR-956 Δ42β · 2α — the site worker BESIDE the owl, in the same palette and saying the same line: both are drawn in
 * the same rig units, so side by side shows the shared pose on both (pivots of neck · soles · shoulders, the wave
 * inside the `view`).
 */
const WORKER_LAYER: TimelineMascotLayer = {
  ...OWL_LAYER,
  id: 'site-worker',
  character: 'site-worker',
  box: { x: 0.51, y: 0.22, w: 0.47, h: 0.66 },
};

/** The harness reel for one aspect: paper background + the owl and the worker, one chapter, one scene. */
export function mascotHarnessTimeline(aspect: MascotHarnessAspect): VideoTimeline {
  return {
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    profile: MASCOT_HARNESS_PROFILE[aspect],
    fontFamily: 'sans-serif',
    chapters: [{
      id: 'mascot',
      title: 'mascot',
      scenes: [{
        id: 'owl-on-paper',
        durationSec: MASCOT_HARNESS_SCENE_SEC,
        background: { kind: 'drafting-paper', tint: NESTOR_MASCOT_PALETTE.primary },
        layers: [OWL_LAYER, WORKER_LAYER],
      }],
    }],
  };
}
