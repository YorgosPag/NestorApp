/**
 * ADR-956 §6.2 · Ε5 — the pose of the flat owl is a pure function of time: the same instant ⇒ the same pose (Δ20α),
 * the beak moves only while the owl speaks, words fill their cue window, the greeting never jumps, the lid blinks.
 */
import { OWL_MOTION, owlPhaseOf, owlPoseAt, wordSpans, type OwlSpeechCue } from '../mascot/owl-pose';

const CUE: OwlSpeechCue = { startSec: 2, endSec: 5, text: 'Κάτοψη, τιμές και φωτογραφίες' };

describe('owlPoseAt — deterministic', () => {
  it('the same instant gives the same pose, whatever was asked before', () => {
    const first = owlPoseAt(3.37, 0, [CUE], 1.2);
    owlPoseAt(9.1, 0, [CUE], 1.2);
    expect(owlPoseAt(3.37, 0, [CUE], 1.2)).toEqual(first);
  });

  it('the phase comes from the layer id: stable for one id, different for another', () => {
    expect(owlPhaseOf('owl')).toBe(owlPhaseOf('owl'));
    expect(owlPhaseOf('owl')).not.toBe(owlPhaseOf('owl-2'));
    expect(owlPhaseOf('owl')).toBeGreaterThanOrEqual(0);
    expect(owlPhaseOf('owl')).toBeLessThan(OWL_MOTION.blinkEverySec);
  });
});

describe('owlPoseAt — beak follows the speech', () => {
  const beakAt = (sec: number, speech: readonly OwlSpeechCue[] = [CUE]) => owlPoseAt(sec, 0, speech, 0).beakOpen;

  it('silent (no speech, before and after the cue) ⇒ the beak rests', () => {
    expect(beakAt(3, [])).toBe(OWL_MOTION.beakRest);
    expect(beakAt(1.9)).toBe(OWL_MOTION.beakRest);
    expect(beakAt(5)).toBe(OWL_MOTION.beakRest);
  });

  it('inside a word the beak opens beyond rest', () => {
    const samples = Array.from({ length: 60 }, (_, i) => beakAt(CUE.startSec + (i + 0.5) * 0.05));
    expect(Math.max(...samples)).toBeGreaterThan(OWL_MOTION.beakTalkMin + 0.5);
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

describe('owlPoseAt — body', () => {
  it('the greeting starts and ends at rest: no jump at its end', () => {
    const eps = 1e-4;
    const before = owlPoseAt(OWL_MOTION.greetSec - eps, 0, [], 0).wingRightDeg;
    const after = owlPoseAt(OWL_MOTION.greetSec + eps, 0, [], 0).wingRightDeg;
    expect(Math.abs(before - after)).toBeLessThan(0.01);
  });

  it('the greeting is counted from the layer start, not the scene start', () => {
    const idleSway = owlPoseAt(4.3, 4, [], 0).wingRightDeg - owlPoseAt(4.3, 0, [], 0).wingRightDeg;
    expect(Math.abs(idleSway)).toBeGreaterThan(1);
  });

  it('the lid closes inside a blink and is open otherwise', () => {
    expect(owlPoseAt(OWL_MOTION.blinkSec / 2, 0, [], 0).eyeOpen).toBeCloseTo(OWL_MOTION.closedLid, 6);
    expect(owlPoseAt(1, 0, [], 0).eyeOpen).toBe(1);
  });

  it('breathing stays within its depth', () => {
    for (let s = 0; s < 4; s += 0.1) {
      expect(Math.abs(owlPoseAt(s, 0, [], 0).breath - 1)).toBeLessThanOrEqual(OWL_MOTION.breathDepth + 1e-12);
    }
  });
});
