/**
 * ADR-957 §3.7 — **πόσο θα ζυγίζει το βίντεο, ΠΡΙΝ το αποδώσουμε;**
 *
 * Ο κωδικοποιητής δουλεύει με σταθερό ρυθμό bit (`VIDEO_ENCODING.defaultBitrate`), άρα το μέγεθος
 * είναι γνωστό από τη διάρκεια: `ρυθμός / 8 × δευτερόλεπτα × περιθώριο περιέκτη`. Ο καλών το
 * ρωτά **πριν** ξεκινήσουν λεπτά απόδοσης, ώστε μια έξοδος που δεν χωρά να κόβεται αμέσως και
 * όχι μετά την κωδικοποίηση. Εκτίμηση, όχι υπόσχεση: το πραγματικό μέγεθος ελέγχεται ξανά.
 */

import { VIDEO_ENCODING } from '@/config/media-constants';

export interface EncodedBytesEstimateInput {
  readonly frameCount: number;
  readonly fps: number;
  /** bits/s — απών ⇒ ο ρυθμός του κοινού κωδικοποιητή. */
  readonly bitrate?: number;
}

/** Εκτιμώμενα bytes της εξόδου· `0` για άκυρη είσοδο (μηδέν καρέ ή μη θετικό fps). */
export function estimateEncodedBytes(input: EncodedBytesEstimateInput): number {
  const { frameCount, fps } = input;
  if (!(frameCount > 0) || !(fps > 0)) return 0;
  const bitrate = input.bitrate ?? VIDEO_ENCODING.defaultBitrate;
  const seconds = frameCount / fps;
  return Math.ceil((bitrate / 8) * seconds * VIDEO_ENCODING.containerOverhead);
}
