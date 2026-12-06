'use client';

/**
 * ADR-957 §3.31 — what the editor KNOWS about its video, apart from what the person edits: safe zones · the cover ·
 * captions · the codec the browser can encode · text contrast · fonts · and the ONE preflight that reads them all.
 * Moved as is out of `useVideoEditorState` (`VideoEditorWorkspace`): same hooks, same inputs, same order.
 *
 * 🔑 What is only PICTURE (cover · text contrast · captions) reads `picture` = the timeline WITHOUT the sound (§3.19): a
 *   level/fade change does not re-run 0.4–0.9 s of frame analysis. Zones · codec · fonts · preflight read the FULL one.
 *
 * @module components/video-composer/editor/use-editor-picture-checks
 */

import { useCaptionTrack } from '@/hooks/media/useCaptionTrack';
import { useEncodableVideoCodec } from '@/hooks/media/useEncodableVideoCodec';
import { useSafeZones } from '@/hooks/media/useSafeZones';
import { useTextContrastProbe } from '@/hooks/media/useTextContrastProbe';
import { useVideoPreflight } from '@/hooks/media/useVideoPreflight';
import { usePosterFrame } from '@/hooks/media/usePosterFrame';
import type { audioReportOf } from '@/hooks/media/useTimelineAudioMix';
import { useTimelineFonts } from '@/hooks/media/useTimelineFonts';
import type { StaleRecipeEdit, TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';

export interface EditorPictureChecksInput {
  /** The full timeline (with the sound): what is exported. */
  readonly timeline: VideoTimeline;
  /** The same timeline WITHOUT the sound (§3.19). */
  readonly picture: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Name of the captions file (the video's own). */
  readonly fileName: string;
  readonly audioReport: ReturnType<typeof audioReportOf>;
  /** The stored recipe's cover, read on mount only (`seedEditorRecipe`). */
  readonly initialPosterFrame: number | null;
  readonly stale: readonly StaleRecipeEdit[];
}

export function useEditorPictureChecks(input: EditorPictureChecksInput) {
  const { timeline, picture, assets } = input;
  const zones = useSafeZones(timeline);
  const poster = usePosterFrame(picture, assets, input.initialPosterFrame);
  const captions = useCaptionTrack(picture, input.fileName);
  const codec = useEncodableVideoCodec(timeline);
  const contrast = useTextContrastProbe(picture, assets);
  const fonts = useTimelineFonts(timeline);
  const preflight = useVideoPreflight(timeline, zones.platforms, input.audioReport, codec, contrast, fonts.report, input.stale);
  return { zones, poster, captions, fonts, preflight };
}
