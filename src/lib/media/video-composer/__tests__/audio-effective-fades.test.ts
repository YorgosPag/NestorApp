/**
 * ADR-957 §3.19 Σ3 step 3 — `effectiveFadesSec`: the fades a music clip is HEARD with. The lane's fade handles and the
 * mixer's envelope ask the same function, so the handle shows exactly the ramp the mix plays.
 */

import { AUDIO_MIX } from '@/config/media-constants';
import { effectiveFadesSec, planAudioMix } from '../audio/audio-mix-plan';

describe('effectiveFadesSec', () => {
  it("keeps the clip's own fades when they fit", () => {
    expect(effectiveFadesSec({ fadeInSec: 1, fadeOutSec: 2 }, 10)).toEqual({ fadeInSec: 1, fadeOutSec: 2 });
  });

  it('never lets a fade cross the middle of the clip', () => {
    expect(effectiveFadesSec({ fadeInSec: 3, fadeOutSec: 3 }, 4)).toEqual({ fadeInSec: 2, fadeOutSec: 2 });
  });

  it('absent ⇒ the AUDIO_MIX defaults', () => {
    expect(effectiveFadesSec({}, 1000)).toEqual({
      fadeInSec: AUDIO_MIX.musicFadeInSec,
      fadeOutSec: AUDIO_MIX.musicFadeOutSec,
    });
  });

  it('zero stays zero (no ramp)', () => {
    expect(effectiveFadesSec({ fadeInSec: 0, fadeOutSec: 0 }, 10)).toEqual({ fadeInSec: 0, fadeOutSec: 0 });
  });

  it('is what the mixer plays: the envelope ramps over exactly these fades', () => {
    const plan = planAudioMix({
      audio: { musicClips: [{ id: 'm1', assetId: 'a', startSec: 2, fadeInSec: 3, fadeOutSec: 1 }] },
      durationSec: 6,
      sourceDurationSec: () => 100,
    });
    const [source] = plan.sources;
    const fades = effectiveFadesSec({ fadeInSec: 3, fadeOutSec: 1 }, source.durationSec);
    // Clip 2 → 6 s (4 s): fade-in capped at 2 s, fade-out 1 s.
    expect(fades).toEqual({ fadeInSec: 2, fadeOutSec: 1 });
    expect(source.envelope.map((point) => point.timeSec)).toEqual([2, 4, 5, 6]);
  });
});
