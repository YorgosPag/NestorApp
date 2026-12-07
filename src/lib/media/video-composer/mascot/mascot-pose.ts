/**
 * ADR-956 §6.2 · Ε5 · Δ42(β) (2026-12-06) — the pose of a mascot at one instant: a PURE function of time, the SAME for
 * every character (it moves the shared skeleton of `mascot-rig.ts`, never a character's shapes).
 *
 * 🔑 Deterministic (ADR-957 Δ20α): no clock, no `Math.random`, no state between frames. The preview and the MP4
 * export ask the same instant and get the same pose, and any frame can be painted alone (seek, filmstrip, cover).
 * 🔑 The mouth follows the TEXT the mascot says (`speech`), word by word, with a rhythm from the length of each word.
 * It is NOT lip-sync: there is no voice yet (§6.2.1 / Δ27). When a voice exists, its timing replaces `wordSpans`.
 *
 * @module lib/media/video-composer/mascot/mascot-pose
 */

import { fnv1a32 } from '@/lib/hash/fnv1a';

/** A line the mascot says, in seconds of the SCENE (the same clock as `startSec`/`endSec` of a layer). */
export interface MascotSpeechCue {
  readonly startSec: number;
  readonly endSec: number;
  readonly text: string;
}

export interface MascotPose {
  /** Head lift in rig units (negative = up) and turn in degrees about the neck. */
  readonly headLift: number;
  readonly headTurnDeg: number;
  /** Eyelid: 1 = open … 0.1 = closed. */
  readonly eyeOpen: number;
  /** Pupil shift inside the eye, in units of an eye of `MASCOT_EYE_REFERENCE_RADIUS` (the painter scales it per eye). */
  readonly gazeX: number;
  /** Vertical scale of the lower mouth about its top edge. */
  readonly mouthOpen: number;
  /** Vertical scale of the body about where it stands. */
  readonly breath: number;
  readonly limbLeftDeg: number;
  readonly limbRightDeg: number;
}

/** The timing constants of the pose — one place, named. */
export const MASCOT_MOTION = {
  blinkEverySec: 3.6,
  blinkSec: 0.13,
  closedLid: 0.1,
  mouthRest: 0.25,
  mouthTalkMin: 0.35,
  mouthTalkRange: 0.95,
  syllableSec: 0.16,
  wordBaseSec: 0.18,
  wordPerCharSec: 0.065,
  wordGapSec: 0.08,
  greetSec: 1.1,
  greetDeg: 22,
  breathPeriodSec: 3.2,
  breathDepth: 0.012,
  /** Gaze amplitude, for the reference eye (`mascot-rig` · `MASCOT_EYE_REFERENCE_RADIUS`). */
  gazeUnits: 3,
} as const;

interface WordSpan {
  readonly startSec: number;
  readonly endSec: number;
  readonly syllables: number;
}

/** A stable per-layer phase, so two mascots on screen do not blink together. */
export function mascotPhaseOf(layerId: string): number {
  return (fnv1a32(layerId) % 1000) / 1000 * MASCOT_MOTION.blinkEverySec;
}

/** The words of a cue spread over its window, each as long as its natural reading time allows. */
export function wordSpans(cue: MascotSpeechCue): readonly WordSpan[] {
  const words = cue.text.split(/\s+/).filter((word) => word.length > 0);
  const natural = words.map((word) => MASCOT_MOTION.wordBaseSec + word.length * MASCOT_MOTION.wordPerCharSec);
  const total = natural.reduce((sum, d) => sum + d, 0) + MASCOT_MOTION.wordGapSec * Math.max(0, words.length - 1);
  const window = cue.endSec - cue.startSec;
  if (words.length === 0 || total <= 0 || window <= 0) return [];
  const k = window / total;
  const spans: WordSpan[] = [];
  let at = cue.startSec;
  natural.forEach((d) => {
    spans.push({ startSec: at, endSec: at + d * k, syllables: Math.max(1, Math.round(d / MASCOT_MOTION.syllableSec)) });
    at += (d + MASCOT_MOTION.wordGapSec) * k;
  });
  return spans;
}

/** `null` ⇒ silent at `sec`; otherwise how open the mouth is inside the current word (0…1). */
function mouthOpeningAt(sec: number, speech: readonly MascotSpeechCue[]): number | null {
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
  const into = (sec + phase) % MASCOT_MOTION.blinkEverySec;
  if (into >= MASCOT_MOTION.blinkSec) return 1;
  const closing = Math.abs(Math.cos((into / MASCOT_MOTION.blinkSec) * Math.PI));
  return closing * (1 - MASCOT_MOTION.closedLid) + MASCOT_MOTION.closedLid;
}

/** The hello wave of the first `greetSec` of the layer: starts and ends at rest, so it never jumps. */
function greetingDeg(layerSec: number): number {
  if (layerSec < 0 || layerSec >= MASCOT_MOTION.greetSec) return 0;
  const u = layerSec / MASCOT_MOTION.greetSec;
  return Math.sin(u * Math.PI * 3) * Math.sin(u * Math.PI) * MASCOT_MOTION.greetDeg;
}

/**
 * The pose at `sceneSec`. `layerStartSec` = when the mascot appears (the greeting starts there); `phase` from
 * `mascotPhaseOf(layer.id)`.
 */
export function mascotPoseAt(sceneSec: number, layerStartSec: number, speech: readonly MascotSpeechCue[], phase: number): MascotPose {
  const opening = mouthOpeningAt(sceneSec, speech);
  const talking = opening !== null;
  const bob = Math.sin(sceneSec * 2.2 + phase) * (talking ? 3 : 1.4);
  const nod = talking ? Math.sin(sceneSec * 5.3) * 1.6 : 0;
  const sway = Math.sin(sceneSec * 1.6) * 2;
  return {
    headLift: bob * 0.6,
    headTurnDeg: nod + bob * 0.3,
    eyeOpen: eyelidAt(sceneSec, phase),
    gazeX: Math.sin(sceneSec * 0.7 + phase) * MASCOT_MOTION.gazeUnits,
    mouthOpen: talking ? MASCOT_MOTION.mouthTalkMin + MASCOT_MOTION.mouthTalkRange * opening : MASCOT_MOTION.mouthRest,
    breath: 1 + Math.sin((sceneSec / MASCOT_MOTION.breathPeriodSec) * 2 * Math.PI) * MASCOT_MOTION.breathDepth,
    limbLeftDeg: Math.sin(sceneSec * 1.6 + 1) * 2,
    limbRightDeg: -(sway + greetingDeg(sceneSec - layerStartSec)),
  };
}
