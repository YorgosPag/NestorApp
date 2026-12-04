/**
 * ADR-957 §3.18 · ADR-956 Δ13/Δ28/Δ14 — text → caption EVENTS that FIT their box and can be READ.
 *
 * Moved here from the company adapter (`features/video-studio/company/company-video-captions.ts`, ADR-956) so that
 * every adapter, the sidecar files (SRT/VTT) and the preflight answer «fits? readable?» with ONE rule set.
 *
 * - Measures with the SAME wrapping the painter uses (`wrappedLineCount` / `wrapTextToLines`, `@/lib/text`) and the
 *   caller's width measure (`createCanvasTextMeasure` — same font string as the painter). The painter DROPS lines
 *   that do not fit (`paintTextLayer`): what is not measured here would silently vanish from the video.
 * - Never a cut sentence when the whole sentence fits: whole sentences first, as many as fit together; only a
 *   sentence that does not fit alone is split — at the wrapping's line boundaries, never inside a word.
 * - Every event ≤ `maxEventSec` of reading (`VIDEO_CAPTION_RULES`, Netflix) ⇒ ≤ 17 × 7 = 119 characters.
 *
 * Pure apart from the injected measure.
 *
 * @module lib/media/video-composer/captions/caption-chunks
 */

import { VIDEO_CAPTION_RULES, VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';
import { splitSentences } from '@/lib/text/sentence-segments';
import { wrappedLineCount, wrapTextToLines } from '@/lib/text/text-wrap-lines';
import type { TimelineTextMeasure } from '../canvas-text-measure';
import type { TimelineBox, TimelineTextLayer, VideoOutputProfileId } from '../timeline-types';

/** Where the text will be painted — everything needed to answer «does it fit?». */
export interface CaptionFrame {
  readonly profile: VideoOutputProfileId;
  readonly box: TimelineBox;
  /** Fraction of the frame height (the timeline's unit). */
  readonly fontSize: number;
  readonly fontWeight: TimelineTextLayer['fontWeight'];
  /** Multiple of the font size — the SAME value the layer will carry (`TimelineTextLayer.lineHeight`). */
  readonly lineHeight: number;
}

/** Most characters one event may hold and still be read inside `maxEventSec`. */
export const MAX_CAPTION_EVENT_CHARS = Math.floor(
  VIDEO_CAPTION_RULES.readingCharsPerSec * VIDEO_CAPTION_RULES.maxEventSec,
);

interface FitContext {
  readonly widthPx: number;
  readonly maxLines: number;
  readonly rangeWidth: (text: string) => (start: number, end: number) => number;
}

function fitContextOf(frame: CaptionFrame, measure: TimelineTextMeasure): FitContext {
  const { width, height } = VIDEO_OUTPUT_PROFILES[frame.profile];
  const fontPx = frame.fontSize * height;
  const linePx = fontPx * frame.lineHeight;
  return {
    widthPx: frame.box.w * width,
    maxLines: Math.max(1, Math.floor((frame.box.h * height) / linePx)),
    rangeWidth: (text) => (start, end) => measure(text.slice(start, end), fontPx, frame.fontWeight),
  };
}

function fits(text: string, fit: FitContext): boolean {
  if (text.length > MAX_CAPTION_EVENT_CHARS) return false;
  const lines = wrappedLineCount({ text, availableWidth: fit.widthPx, rangeWidth: fit.rangeWidth(text) });
  return lines <= fit.maxLines;
}

/** Does the text fit WHOLE in one event of the frame? (name, phone, website — never cut) */
export function fitsInFrame(text: string, frame: CaptionFrame, measure: TimelineTextMeasure): boolean {
  return fits(text, fitContextOf(frame, measure));
}

/** A sentence that does not fit alone: pieces made of whole wrapped lines. */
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

/** The sentences, packed into events that fit the frame. */
export function packSentences(
  sentences: readonly string[],
  frame: CaptionFrame,
  measure: TimelineTextMeasure,
): string[] {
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

/** Whole text → events (sentences by `locale`, BCP 47). Empty text ⇒ none. */
export function captionChunks(
  text: string,
  locale: string,
  frame: CaptionFrame,
  measure: TimelineTextMeasure,
): string[] {
  const trimmed = text.trim();
  return trimmed ? packSentences(splitSentences(trimmed, locale), frame, measure) : [];
}

/**
 * Characters as Netflix counts them: spaces and punctuation included, a hard line break counts as one space.
 * Counted in code points of the NFC form, so a Greek «ά» typed as two code points is still ONE character.
 */
export function captionCharCount(text: string): number {
  return [...text.normalize('NFC').replace(/\r?\n/g, ' ')].length;
}

/** Reading time of one event: characters / `readingCharsPerSec`, inside [`minEventSec`, `maxEventSec`]. */
export function readingDurationSec(text: string): number {
  const { readingCharsPerSec, minEventSec, maxEventSec } = VIDEO_CAPTION_RULES;
  return Math.min(maxEventSec, Math.max(minEventSec, captionCharCount(text) / readingCharsPerSec));
}
