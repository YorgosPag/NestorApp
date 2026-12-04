'use client';

/**
 * ADR-957 §3.18 — the caption track of the editor: show/hide in the PREVIEW, and the sidecar files (SRT · VTT).
 *
 * - **Hide = preview only** (Premiere's track eye, CapCut's caption toggle): the player is fed `withoutCaptions`,
 *   the MP4 and the cover keep rendering the full timeline. Same durations ⇒ same frame count ⇒ the player keeps its
 *   frame and its playing state (`useTimelinePlayback` only clamps on a new timing).
 * - **Files** from the ONE cue list (`timelineCaptionCues`), handed to the browser by THE generated-file download
 *   (`triggerExportDownload`, the same door as the cover and the MP4).
 *
 * @module hooks/media/useCaptionTrack
 */

import { useCallback, useMemo, useState } from 'react';

import { triggerExportDownload } from '@/lib/exports/trigger-export-download';
import {
  CAPTION_FILE_MIME,
  serializeCaptions,
  timelineCaptionCues,
  withoutCaptions,
  type CaptionCue,
  type CaptionFileFormat,
  type VideoTimeline,
} from '@/lib/media/video-composer';

export interface CaptionTrack {
  readonly cues: readonly CaptionCue[];
  readonly visible: boolean;
  readonly setVisible: (visible: boolean) => void;
  /** What the preview player paints: the timeline, or the timeline without its captions. Stable identity. */
  readonly displayTimeline: VideoTimeline;
  /** `<video name>.srt` / `.vtt`, next to the MP4 it belongs to. */
  readonly download: (format: CaptionFileFormat) => void;
}

/** `reel.mp4` → `reel.srt` (a name without extension just gains one). */
export function captionFileName(videoFileName: string, format: CaptionFileFormat): string {
  return `${videoFileName.replace(/\.[^./\\]+$/, '')}.${format}`;
}

export function useCaptionTrack(timeline: VideoTimeline, videoFileName: string): CaptionTrack {
  const [visible, setVisible] = useState(true);
  const cues = useMemo(() => timelineCaptionCues(timeline), [timeline]);
  const hidden = useMemo(() => withoutCaptions(timeline), [timeline]);
  const download = useCallback(
    (format: CaptionFileFormat) => {
      const blob = new Blob([serializeCaptions(cues, format)], { type: `${CAPTION_FILE_MIME[format]};charset=utf-8` });
      triggerExportDownload({ blob, filename: captionFileName(videoFileName, format) });
    },
    [cues, videoFileName],
  );
  return { cues, visible, setVisible, displayTimeline: visible ? timeline : hidden, download };
}
