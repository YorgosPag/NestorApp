/**
 * ADR-957 §3.19 — the «Ήχος» panel prints its readings in the person's locale, with ONE fixed decimal.
 * (Before: `toFixed(1)` ⇒ «-14.0» in Greek, while the preflight said «-24,6».)
 */

import { formatAudioReadout } from '../audio-readout-format';

describe('formatAudioReadout', () => {
  it('uses the decimal separator of the language (el comma · en point)', () => {
    expect(formatAudioReadout('el', -14.04)).toBe('-14,0');
    expect(formatAudioReadout('en', -14.04)).toBe('-14.0');
    expect(formatAudioReadout('el', 0.5)).toBe('0,5');
  });

  it('keeps ONE fixed decimal — a whole number never drops to «-14»', () => {
    expect(formatAudioReadout('el', -14)).toBe('-14,0');
    expect(formatAudioReadout('el', -24.56)).toBe('-24,6');
  });
});
