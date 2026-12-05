/**
 * ADR-957 §3.19 — how the «Ήχος» panel prints a live reading (LUFS, dBTP, fade seconds).
 *
 * ONE fixed decimal (a meter that jumps from «-14,0» to «-14» reads as a different kind of number), in the person's
 * locale — the same `formatNumberIn` + `i18n.language` the preflight uses, so panel and preflight agree on «-24,6».
 *
 * @module components/video-composer/audio-readout-format
 */

import { formatNumberIn } from '@/lib/intl-formatting';

const READOUT_FORMAT = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const satisfies Intl.NumberFormatOptions;

export const formatAudioReadout = (language: string, value: number): string =>
  formatNumberIn(language, value, READOUT_FORMAT);
