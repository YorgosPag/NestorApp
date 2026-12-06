/**
 * ADR-956 §6.2 · Ε5 (2026-12-06) — the pose of the flat owl at one instant: a PURE function of time.
 *
 * 🔑 Deterministic (ADR-957 Δ20α): no clock, no `Math.random`, no state between frames. The preview and the MP4
 * export ask the same instant and get the same pose, and any frame can be painted alone (seek, filmstrip, cover).
 * 🔑 The beak follows the TEXT the owl says (`speech`), word by word, with a rhythm from the length of each word.
 * It is NOT lip-sync: there is no voice yet (§6.2.1 / Δ27). When a voice exists, its timing replaces `wordSpans`.
 *
 * @module lib/media/video-composer/mascot/owl-pose
 */

import { fnv1a32 } from '@/lib/hash/fnv1a';

/** A line the owl says, in seconds of the SCENE (the same clock as `startSec`/`endSec` of a layer). */
export interface OwlSpeechCue {
  readonly startSec: number;
  readonly endSec: number;
  readonly text: string;
}

export interface OwlPose {
  /** Head lift in rig units (negative = up) and turn in degrees about the neck. */
  readonly headLift: number;
  readonly headTurnDeg: number;
  /** Eyelid: 1 = open … 0.1 = closed. */
  readonly eyeOpen: number;
  /** Pupil shift in rig units, inside the lens. */
  readonly gazeX: number;
  /** Vertical scale of the lower beak about its top edge. */
  readonly beakOpen: number;
  /** Vertical scale of the body about the feet. */
  readonly breath: number;
  readonly wingLeftDeg: number;
  readonly wingRightDeg: number;
}

/** The timing constants of the pose — one place, named. */
export const OWL_MOTION = {
  blinkEverySec: 3.6,
  blinkSec: 0.13,
  closedLid: 0.1,
  beakRest: 0.25,
  beakTalkMin: 0.35,
  beakTalkRange: 0.95,
  syllableSec: 0.16,
  wordBaseSec: 0.18,
  wordPerCharSec: 0.065,
  wordGapSec: 0.08,
  greetSec: 1.1,
  greetDeg: 22,
  breathPeriodSec: 3.2,
  breathDepth: 0.012,
  gazeUnits: 3,
} as const;

interface WordSpan {
  readonly startSec: number;
  readonly endSec: number;
  readonly syllables: number;
}

/** A stable per-layer phase, so two owls on screen do not blink together. */
export function owlPhaseOf(layerId: string): number {
  return (fnv1a32(layerId) % 1000) / 1000 * OWL_MOTION.blinkEverySec;
}

/** The words of a cue spread over its window, each as long as its natural reading time allows. */
export function wordSpans(cue: OwlSpeechCue): readonly WordSpan[] {
  const words = cue.text.split(/\s+/).filter((word) => word.length > 0);
  const natural = words.map((word) => OWL_MOTION.wordBaseSec + word.length * OWL_MOTION.wordPerCharSec);
  const total = natural.reduce((sum, d) => sum + d, 0) + OWL_MOTION.wordGapSec * Math.max(0, words.length - 1);
  const window = cue.endSec - cue.startSec;
  if (words.length === 0 || total <= 0 || window <= 0) return [];
  const k = window / total;
  const spans: WordSpan[] = [];
  let at = cue.startSec;
  natural.forEach((d) => {
    spans.push({ startSec: at, endSec: at + d * k, syllables: Math.max(1, Math.round(d / OWL_MOTION.syllableSec)) });
    at += (d + OWL_MOTION.wordGapSec) * k;
  });
  return spans;
}

/** `null` ⇒ silent at `sec`; otherwise how open the beak is inside the current word (0…1). */
function beakOpeningAt(sec: number, speech: readonly OwlSpeechCue[]): number | null {
  for (const cue of speech) {
    if (sec < cue.startSec || sec >= cue.endSec) continue;
    const word = wordSpans(cue).find((span) => sec >= span.startSec && sec < span.endSec);
    if (!word) return null;
    const u = (sec - word.startSec) / (word.endSec - word.startSec);
    return Math.abs(Math.sin(u * Math.PI * word.syllables));
  }
  return null;
}

function eyelidAt(sec: number, phase: number): number {
  const into = (sec + phase) % OWL_MOTION.blinkEverySec;
  if (into >= OWL_MOTION.blinkSec) return 1;
  const closing = Math.abs(Math.cos((into / OWL_MOTION.blinkSec) * Math.PI));
  return closing * (1 - OWL_MOTION.closedLid) + OWL_MOTION.closedLid;
}

/** The hello wave of the first `greetSec` of the layer: starts and ends at rest, so it never jumps. */
function greetingDeg(layerSec: number): number {
  if (layerSec < 0 || layerSec >= OWL_MOTION.greetSec) return 0;
  const u = layerSec / OWL_MOTION.greetSec;
  return Math.sin(u * Math.PI * 3) * Math.sin(u * Math.PI) * OWL_MOTION.greetDeg;
}

/**
 * The pose at `sceneSec`. `layerStartSec` = when the owl appears (the greeting starts there); `phase` from
 * `owlPhaseOf(layer.id)`.
 */
export function owlPoseAt(sceneSec: number, layerStartSec: number, speech: readonly OwlSpeechCue[], phase: number): OwlPose {
  const opening = beakOpeningAt(sceneSec, speech);
  const talking = opening !== null;
  const bob = Math.sin(sceneSec * 2.2 + phase) * (talking ? 3 : 1.4);
  const nod = talking ? Math.sin(sceneSec * 5.3) * 1.6 : 0;
  const sway = Math.sin(sceneSec * 1.6) * 2;
  return {
    headLift: bob * 0.6,
    headTurnDeg: nod + bob * 0.3,
    eyeOpen: eyelidAt(sceneSec, phase),
    gazeX: Math.sin(sceneSec * 0.7 + phase) * OWL_MOTION.gazeUnits,
    beakOpen: talking ? OWL_MOTION.beakTalkMin + OWL_MOTION.beakTalkRange * opening : OWL_MOTION.beakRest,
    breath: 1 + Math.sin((sceneSec / OWL_MOTION.breathPeriodSec) * 2 * Math.PI) * OWL_MOTION.breathDepth,
    wingLeftDeg: Math.sin(sceneSec * 1.6 + 1) * 2,
    wingRightDeg: -(sway + greetingDeg(sceneSec - layerStartSec)),
  };
}
