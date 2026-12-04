/**
 * ADR-957 §3.18 · ADR-956 Δ37 — caption cues → sidecar files: SubRip (`.srt`) and WebVTT (`.vtt`).
 *
 * Both formats, as the big editors export them (Premiere · Descript · Remotion: SRT; YouTube and every web player
 * take VTT), from the ONE cue list (`timelineCaptionCues`), so the two files can never disagree.
 *
 * Lines are re-broken for the reader of the FILE, not copied from the burned layout: at most
 * `VIDEO_CAPTION_RULES.maxCharsPerLine` characters per line, BALANCED (the shared `wrapTextToLines`, the same
 * `text-wrap: balance` idea that beats greedy wrapping) — the platform player draws its own font and width.
 *
 * Pure: strings in, string out. No library (N.5): both formats are a few lines of plain text.
 *
 * @module lib/media/video-composer/captions/caption-files
 */

import { VIDEO_CAPTION_RULES } from '@/config/media-constants';
import { wrapTextToLines } from '@/lib/text/text-wrap-lines';
import { captionCharCount } from './caption-chunks';
import type { CaptionCue } from './caption-cues';

export type CaptionFileFormat = 'srt' | 'vtt';

const MS_PER_SEC = 1000;
const SEC_PER_MIN = 60;
const MIN_PER_HOUR = 60;

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

/** `HH:MM:SS,mmm` (SRT) or `HH:MM:SS.mmm` (VTT), rounded to the millisecond. */
export function formatCaptionTimestamp(seconds: number, format: CaptionFileFormat): string {
  const totalMs = Math.max(0, Math.round(seconds * MS_PER_SEC));
  const ms = totalMs % MS_PER_SEC;
  const totalSec = Math.floor(totalMs / MS_PER_SEC);
  const sec = totalSec % SEC_PER_MIN;
  const min = Math.floor(totalSec / SEC_PER_MIN) % MIN_PER_HOUR;
  const hours = Math.floor(totalSec / (SEC_PER_MIN * MIN_PER_HOUR));
  const separator = format === 'srt' ? ',' : '.';
  return `${pad(hours, 2)}:${pad(min, 2)}:${pad(sec, 2)}${separator}${pad(ms, 3)}`;
}

/** The cue text as file lines: each author paragraph wrapped, balanced, to `maxCharsPerLine`. */
export function captionFileLines(text: string): readonly string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const trimmed = paragraph.trim();
    if (!trimmed) continue;
    const wrapped = wrapTextToLines({
      text: trimmed,
      availableWidth: VIDEO_CAPTION_RULES.maxCharsPerLine,
      rangeWidth: (start, end) => captionCharCount(trimmed.slice(start, end)),
    });
    for (const line of wrapped) lines.push(line.text);
  }
  return lines;
}

/** WebVTT reserves `&`, `<` and the arrow inside cue text. */
function escapeVtt(line: string): string {
  return line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function cueTiming(cue: CaptionCue, format: CaptionFileFormat): string {
  return `${formatCaptionTimestamp(cue.startSec, format)} --> ${formatCaptionTimestamp(cue.endSec, format)}`;
}

/** SubRip: numbered blocks, `,` before the milliseconds, a blank line after each block. */
export function serializeSrt(cues: readonly CaptionCue[]): string {
  return cues
    .map((cue, i) => [String(i + 1), cueTiming(cue, 'srt'), ...captionFileLines(cue.text)].join('\n'))
    .map((block) => `${block}\n`)
    .join('\n');
}

/** WebVTT: the `WEBVTT` signature, `.` before the milliseconds, escaped text. */
export function serializeVtt(cues: readonly CaptionCue[]): string {
  const blocks = cues.map((cue) => [cueTiming(cue, 'vtt'), ...captionFileLines(cue.text).map(escapeVtt)].join('\n'));
  return ['WEBVTT', ...blocks].map((block) => `${block}\n`).join('\n');
}

/** The file of one format — the single switch the UI and a future server job call. */
export function serializeCaptions(cues: readonly CaptionCue[], format: CaptionFileFormat): string {
  return format === 'srt' ? serializeSrt(cues) : serializeVtt(cues);
}

/** MIME type of each format (`text/vtt` is registered; SRT has none, `application/x-subrip` is the de-facto one). */
export const CAPTION_FILE_MIME: Readonly<Record<CaptionFileFormat, string>> = {
  srt: 'application/x-subrip',
  vtt: 'text/vtt',
};
