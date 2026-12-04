/**
 * ADR-957 §3.18 — captions: packing into readable events · cues · sidecar files (SRT/VTT).
 * Consumers import from `@/lib/media/video-composer`, never from this folder directly.
 */

export {
  captionCharCount,
  captionChunks,
  fitsInFrame,
  MAX_CAPTION_EVENT_CHARS,
  packSentences,
  readingDurationSec,
  type CaptionFrame,
} from './caption-chunks';
export { isCaptionLayer, timelineCaptionCues, withoutCaptions, type CaptionCue } from './caption-cues';
export {
  CAPTION_FILE_MIME,
  captionFileLines,
  formatCaptionTimestamp,
  serializeCaptions,
  serializeSrt,
  serializeVtt,
  type CaptionFileFormat,
} from './caption-files';
