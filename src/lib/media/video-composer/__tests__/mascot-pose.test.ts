/**
 * ADR-956 §6.2 · Ε5 · Δ42 — the pose of a mascot (shared by every character) is a pure function of time: the same
 * instant ⇒ the same pose (Δ20α), the mouth moves only while the mascot speaks, words fill their cue window, the
 * greeting never jumps, the lid blinks.
 */
import { MASCOT_MOTION, mascotPhaseOf, mascotPoseAt, wordSpans, type MascotSpeechCue } from '../mascot/mascot-pose';

const CUE: MascotSpeechCue = { startSec: 2, endSec: 5, text: 'Κάτοψη, τιμές και φωτογραφίες' };

describe('mascotPoseAt — deterministic', () => {
  it('the same instant gives the same pose, whatever was asked before', () => {
    const first = mascotPoseAt(3.37, 0, [CUE], 1.2);
    mascotPoseAt(9.1, 0, [CUE], 1.2);
    expect(mascotPoseAt(3.37, 0, [CUE], 1.2)).toEqual(first);
  });

  it('the phase comes from the layer id: stable for one id, different for another', () => {
    expect(mascotPhaseOf('owl')).toBe(mascotPhaseOf('owl'));
    expect(mascotPhaseOf('owl')).not.toBe(mascotPhaseOf('owl-2'));
    expect(mascotPhaseOf('owl')).toBeGreaterThanOrEqual(0);
    expect(mascotPhaseOf('owl')).toBeLessThan(MASCOT_MOTION.blinkEverySec);
  });
});

describe('mascotPoseAt — mouth follows the speech', () => {
  const mouthAt = (sec: number, speech: readonly MascotSpeechCue[] = [CUE]) => mascotPoseAt(sec, 0, speech, 0).mouthOpen;

  it('silent (no speech, before and after the cue) ⇒ the mouth rests', () => {
    expect(mouthAt(3, [])).toBe(MASCOT_MOTION.mouthRest);
    expect(mouthAt(1.9)).toBe(MASCOT_MOTION.mouthRest);
    expect(mouthAt(5)).toBe(MASCOT_MOTION.mouthRest);
  });

  it('inside a word the mouth opens beyond rest', () => {
    const samples = Array.from({ length: 60 }, (_, i) => mouthAt(CUE.startSec + (i + 0.5) * 0.05));
    expect(Math.max(...samples)).toBeGreaterThan(MASCOT_MOTION.mouthTalkMin + 0.5);
  });
});

describe('wordSpans', () => {
  it('spreads the words over the WHOLE cue window, in order', () => {
    const spans = wordSpans(CUE);
    expect(spans).toHaveLength(4);
    expect(spans[0].startSec).toBe(CUE.startSec);
    expect(spans[spans.length - 1].endSec).toBeCloseTo(CUE.endSec, 9);
    spans.slice(1).forEach((span, i) => expect(span.startSec).toBeGreaterThan(spans[i].endSec));
  });

  it('an empty text or an empty window ⇒ no words', () => {
    expect(wordSpans({ ...CUE, text: '   ' })).toEqual([]);
    expect(wordSpans({ ...CUE, endSec: CUE.startSec })).toEqual([]);
  });
});

describe('mascotPoseAt — body', () => {
  it('the greeting starts and ends at rest: no jump at its end', () => {
    const eps = 1e-4;
    const before = mascotPoseAt(MASCOT_MOTION.greetSec - eps, 0, [], 0).limbRightDeg;
    const after = mascotPoseAt(MASCOT_MOTION.greetSec + eps, 0, [], 0).limbRightDeg;
    expect(Math.abs(before - after)).toBeLessThan(0.01);
  });

  it('the greeting is counted from the layer start, not the scene start', () => {
    const idleSway = mascotPoseAt(4.3, 4, [], 0).limbRightDeg - mascotPoseAt(4.3, 0, [], 0).limbRightDeg;
    expect(Math.abs(idleSway)).toBeGreaterThan(1);
  });

  it('the lid closes inside a blink and is open otherwise', () => {
    expect(mascotPoseAt(MASCOT_MOTION.blinkSec / 2, 0, [], 0).eyeOpen).toBeCloseTo(MASCOT_MOTION.closedLid, 6);
    expect(mascotPoseAt(1, 0, [], 0).eyeOpen).toBe(1);
  });

  it('breathing stays within its depth', () => {
    for (let s = 0; s < 4; s += 0.1) {
      expect(Math.abs(mascotPoseAt(s, 0, [], 0).breath - 1)).toBeLessThanOrEqual(MASCOT_MOTION.breathDepth + 1e-12);
    }
  });
});
