/**
 * @fileoverview **Κείμενο → εμφανίσεις που ΧΩΡΑΝΕ** — σπάσιμο σε προτάσεις, πακετάρισμα ανά πλαίσιο, χρόνος ανάγνωσης
 *   (ADR-956 Δ13/Δ28 · Δ14).
 * @module features/video-studio/company/company-video-captions
 *
 * 🔑 **Μετρά με την ΙΔΙΑ αναδίπλωση που ζωγραφίζει η μηχανή** (`wrappedLineCount` / `wrapTextToLines`, `@/lib/text`),
 *    με τη μέτρηση πλάτους του καλούντα (καμβάς του browser — ίδια γραμματοσειρά με την απόδοση). Η μηχανή **δεν
 *    ζωγραφίζει** γραμμές που δεν χωρούν (`paintTextLayer`): ό,τι δεν μετρήθηκε εδώ θα χανόταν σιωπηλά από το βίντεο.
 * 🔑 **Ποτέ κομμένη πρόταση όταν χωρά ολόκληρη**: πρώτα ολόκληρες προτάσεις, όσες χωρούν μαζί· μόνο πρόταση που δεν
 *    χωρά μόνη της σπάει — στα όρια γραμμών της αναδίπλωσης, ποτέ μέσα σε λέξη.
 * 🔑 Κάθε εμφάνιση ≤ 7″ ανάγνωσης (Netflix) ⇒ ≤ 17 × 7 = 119 χαρακτήρες.
 */

import { splitSentences } from '@/lib/text/sentence-segments';
import { wrappedLineCount, wrapTextToLines } from '@/lib/text/text-wrap-lines';
import { VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';
import type { TimelineBox, TimelineTextLayer, VideoOutputProfileId } from '@/lib/media/video-composer';
import { COMPANY_VIDEO_LINE_HEIGHT, COMPANY_VIDEO_TIMING } from './company-video-frame';

/**
 * Πλάτος κειμένου σε pixel, με τη γραμματοσειρά του βίντεο στο δοσμένο μέγεθος/βάρος. Ο καλών το φτιάχνει από
 * καμβά (`ctx.font = …; ctx.measureText(text).width`) — το ίδιο που κάνει ο αποδότης.
 */
export type CompanyVideoTextMeasure = (
  text: string,
  fontPx: number,
  fontWeight: TimelineTextLayer['fontWeight'],
) => number;

/** Πού θα ζωγραφιστεί το κείμενο — ό,τι χρειάζεται για να κριθεί «χωρά;». */
export interface CaptionFrame {
  readonly profile: VideoOutputProfileId;
  readonly box: TimelineBox;
  /** Κλάσμα του ύψους του καρέ (μονάδα του χρονολογίου). */
  readonly fontSize: number;
  readonly fontWeight: TimelineTextLayer['fontWeight'];
}

const MAX_EVENT_CHARS = Math.floor(COMPANY_VIDEO_TIMING.readingCharsPerSec * COMPANY_VIDEO_TIMING.maxEventSec);

interface FitContext {
  readonly widthPx: number;
  readonly maxLines: number;
  readonly rangeWidth: (text: string) => (start: number, end: number) => number;
}

function fitContextOf(frame: CaptionFrame, measure: CompanyVideoTextMeasure): FitContext {
  const { width, height } = VIDEO_OUTPUT_PROFILES[frame.profile];
  const fontPx = frame.fontSize * height;
  const linePx = fontPx * COMPANY_VIDEO_LINE_HEIGHT;
  return {
    widthPx: frame.box.w * width,
    maxLines: Math.max(1, Math.floor((frame.box.h * height) / linePx)),
    rangeWidth: (text) => (start, end) => measure(text.slice(start, end), fontPx, frame.fontWeight),
  };
}

function fits(text: string, fit: FitContext): boolean {
  if (text.length > MAX_EVENT_CHARS) return false;
  const lines = wrappedLineCount({ text, availableWidth: fit.widthPx, rangeWidth: fit.rangeWidth(text) });
  return lines <= fit.maxLines;
}

/** Χωρά το κείμενο **ολόκληρο** σε μία εμφάνιση του πλαισίου; (όνομα, τηλέφωνο, ιστοσελίδα — ποτέ κομμένα) */
export function fitsInFrame(text: string, frame: CaptionFrame, measure: CompanyVideoTextMeasure): boolean {
  return fits(text, fitContextOf(frame, measure));
}

/** Πρόταση που δεν χωρά μόνη της: κομμάτια από ολόκληρες γραμμές της αναδίπλωσης. */
function splitOversized(sentence: string, fit: FitContext): string[] {
  const lines = wrapTextToLines({
    text: sentence, availableWidth: fit.widthPx, rangeWidth: fit.rangeWidth(sentence), balance: false,
  });
  const pieces: string[] = [];
  let current = '';
  for (const { text } of lines) {
    const candidate = current ? `${current} ${text}` : text;
    if (current && !fits(candidate, fit)) {
      pieces.push(current);
      current = text;
    } else {
      current = candidate;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

/** Οι προτάσεις, πακεταρισμένες σε εμφανίσεις που χωρούν στο πλαίσιο. */
export function packSentences(sentences: readonly string[], frame: CaptionFrame, measure: CompanyVideoTextMeasure): string[] {
  const fit = fitContextOf(frame, measure);
  const out: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (fits(candidate, fit)) {
      current = candidate;
      continue;
    }
    if (current) out.push(current);
    current = '';
    if (fits(sentence, fit)) current = sentence;
    else out.push(...splitOversized(sentence, fit));
  }
  if (current) out.push(current);
  return out;
}

/** Ολόκληρο κείμενο → εμφανίσεις (προτάσεις κατά `locale`). Κενό κείμενο ⇒ καμία. */
export function captionChunks(
  text: string,
  locale: string,
  frame: CaptionFrame,
  measure: CompanyVideoTextMeasure,
): string[] {
  const trimmed = text.trim();
  return trimmed ? packSentences(splitSentences(trimmed, locale), frame, measure) : [];
}

/** Χρόνος ανάγνωσης μιας εμφάνισης: χαρακτήρες / 17, μέσα στο [5/6″, 7″]. */
export function readingDurationSec(text: string): number {
  const { readingCharsPerSec, minEventSec, maxEventSec } = COMPANY_VIDEO_TIMING;
  return Math.min(maxEventSec, Math.max(minEventSec, text.length / readingCharsPerSec));
}
