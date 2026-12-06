/**
 * ADR-957 §3.9 Β6.1 — the PURE decisions of the browser-side video normalization (no mediabunny).
 * Ρ = refusal before a single byte is written · Η = audio decision · Π = progress.
 */

import {
  normalizationAudioPlan,
  normalizationProgress,
  normalizationRefusal,
  type NormalizationProbe,
} from '../normalize-video-plan';

const ready: NormalizationProbe = {
  canDecodeVideo: true,
  highDynamicRange: false,
  encodableVideoCodec: 'avc',
};

describe('normalizationRefusal — Ρ: named refusal before any byte', () => {
  it('Ρ1 decodable SDR source with an H.264 encoder ⇒ no refusal', () => {
    expect(normalizationRefusal(ready)).toBeNull();
  });

  it('Ρ2 the browser cannot decode the source ⇒ undecodable-source (even if it is also HDR)', () => {
    expect(normalizationRefusal({ ...ready, canDecodeVideo: false, highDynamicRange: true })).toBe('undecodable-source');
  });

  it('Ρ3 HDR source ⇒ hdr-source-unsupported (never a silently washed-out output)', () => {
    expect(normalizationRefusal({ ...ready, highDynamicRange: true })).toBe('hdr-source-unsupported');
  });

  it.each([['vp9'], [null]] as const)('Ρ4 encoder %s instead of H.264 ⇒ no-encodable-codec (VP9 does not save a listing)', (codec) => {
    expect(normalizationRefusal({ ...ready, encodableVideoCodec: codec })).toBe('no-encodable-codec');
  });
});

describe('normalizationAudioPlan — Η: the audio track is kept or its loss is NAMED', () => {
  it('Η1 no audio track ⇒ none', () => {
    expect(normalizationAudioPlan({ present: false, canDecode: false, canEncodeAac: false })).toBe('none');
  });

  it('Η2 decodable audio and an AAC encoder ⇒ keep', () => {
    expect(normalizationAudioPlan({ present: true, canDecode: true, canEncodeAac: true })).toBe('keep');
  });

  it.each([
    ['undecodable audio', { present: true, canDecode: false, canEncodeAac: true }],
    ['no AAC encoder (desktop Linux Chrome)', { present: true, canDecode: true, canEncodeAac: false }],
  ] as const)('Η3 %s ⇒ drop (the caller warns — ADR-957 §3.19 precedent)', (_label, audio) => {
    expect(normalizationAudioPlan(audio)).toBe('drop');
  });
});

describe('normalizationProgress — Π: from the sample clock, clamped', () => {
  it.each([
    [0, 10, 0],
    [5, 10, 0.5],
    [10, 10, 1],
    [12, 10, 1],
    [-1, 10, 0],
  ])('Π1 t=%s of %s s ⇒ %s', (timestamp, duration, expected) => {
    expect(normalizationProgress(timestamp, duration)).toBe(expected);
  });

  it.each([[0], [Number.NaN], [Number.POSITIVE_INFINITY], [-3]])('Π2 unusable duration %s ⇒ 0, never NaN', (duration) => {
    expect(normalizationProgress(3, duration)).toBe(0);
  });
});
