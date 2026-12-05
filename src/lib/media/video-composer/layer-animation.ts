/**
 * ADR-957 Φ2 · Μ4 — how a layer looks at a given instant of its scene: visible or not, opacity, offset, scale.
 *
 * Pure: a function of the layer, the scene duration and the local time only. The curves come from the ONE
 * easing module (`@/lib/motion/easing`) — no second curve implementation here.
 *
 * @module lib/media/video-composer/layer-animation
 */

import { clamp01 } from '@/lib/geometry/scalar';
import { easeInCubic, easeInOutCubic, easeLinear, easeOutCubic } from '@/lib/motion/easing';
import type { LayerTransition, TimelineEasing, TimelineLayer } from './timeline-types';

/** The ONE map from a recipe's easing name to its curve — layers and scene transitions (ADR-957 §3.21) both use it. */
export const TIMELINE_EASING: Readonly<Record<TimelineEasing, (t: number) => number>> = {
  linear: easeLinear,
  easeInCubic,
  easeOutCubic,
  easeInOutCubic,
};

/** Travel of a slide transition, as a fraction of the frame. */
const SLIDE_DISTANCE = 0.06;
/** Starting scale of a `scale` transition. */
const SCALE_FROM = 0.85;

export interface LayerAppearance {
  readonly opacity: number;
  /** Offset in fractions of the frame width / height. */
  readonly dx: number;
  readonly dy: number;
  /** Scale around the centre of the layer box. */
  readonly scale: number;
}

const AT_REST: LayerAppearance = { opacity: 1, dx: 0, dy: 0, scale: 1 };

/** Appearance of a transition at progress `p` (0 = hidden, 1 = at rest). */
function transitionAppearance(transition: LayerTransition, p: number): LayerAppearance {
  const hidden = 1 - p;
  switch (transition.kind) {
    case 'fade':
      return { ...AT_REST, opacity: p };
    case 'slide-up':
      return { ...AT_REST, opacity: p, dy: hidden * SLIDE_DISTANCE };
    case 'slide-left':
      return { ...AT_REST, opacity: p, dx: hidden * SLIDE_DISTANCE };
    case 'scale':
      return { ...AT_REST, opacity: p, scale: SCALE_FROM + (1 - SCALE_FROM) * p };
  }
}

function progress(transition: LayerTransition, elapsed: number, fallback: TimelineEasing): number {
  if (!(transition.durationSec > 0)) return 1;
  return TIMELINE_EASING[transition.easing ?? fallback](clamp01(elapsed / transition.durationSec));
}

/** Visible span of the layer inside its scene, in scene-local seconds. */
export function layerWindow(layer: TimelineLayer, sceneDurationSec: number): { start: number; end: number } {
  const start = Math.max(0, layer.startSec ?? 0);
  const end = Math.min(sceneDurationSec, layer.endSec ?? sceneDurationSec);
  return { start, end };
}

/**
 * The layer at `localSec`, or `null` when it is not on screen. Entry and exit overlapping (a window shorter
 * than both transitions) ⇒ the smaller progress wins, so the layer never «jumps» to fully visible.
 */
export function layerAppearanceAt(
  layer: TimelineLayer,
  localSec: number,
  sceneDurationSec: number,
): LayerAppearance | null {
  const { start, end } = layerWindow(layer, sceneDurationSec);
  if (localSec < start || localSec > end || end <= start) return null;
  const enterP = layer.enter ? progress(layer.enter, localSec - start, 'easeOutCubic') : 1;
  const exitP = layer.exit ? progress(layer.exit, end - localSec, 'easeInCubic') : 1;
  if (layer.enter && enterP < 1 && enterP <= exitP) return transitionAppearance(layer.enter, enterP);
  if (layer.exit && exitP < 1) return transitionAppearance(layer.exit, exitP);
  return AT_REST;
}
