'use client';

/**
 * ADR-957 §3.17 — the WHOLE preview studio of one timeline, as one component: player + MP4 export (§3.15) + safe
 * zones + cover (§3.16) + filmstrip and playback resolution (§3.17). Every surface that previews a video (the admin
 * reference reel, the company Reel of ADR-956) mounts THIS — never a second assembly of the same parts.
 *
 * 🔑 The export job lives here, beside the player, so «is it exporting?» has ONE source: the player is `suspended`
 *   while the encoder runs, the panel shows the progress — no second, synchronised state.
 * 🔑 The caller loads the assets (`useTimelineAssets` / `loadTimelineAssets`) and checks them before mounting.
 *
 * @module components/video-composer/TimelineStudioPreview
 */

import { usePosterFrame } from '@/hooks/media/usePosterFrame';
import { useSafeZones } from '@/hooks/media/useSafeZones';
import { useTimelineExport } from '@/hooks/media/useTimelineExport';
import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';

import { PosterFramePicker } from './PosterFramePicker';
import { SafeZoneOverlay } from './SafeZoneOverlay';
import { SafeZonePanel } from './SafeZonePanel';
import { TimelineExportPanel } from './TimelineExportPanel';
import { TimelinePreviewPlayer } from './TimelinePreviewPlayer';

export interface TimelineStudioPreviewProps {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Name of the downloaded MP4 (a file name, not UI text: stable ASCII, the same in every language). */
  readonly fileName: string;
  /** Name of the downloaded cover (WebP — `VIDEO_POSTER_MIME`, the uploaded-video cover format). */
  readonly coverFileName: string;
  /**
   * Start playing on mount — only if the person has NOT asked for reduced motion (`prefersReducedMotion`) and
   * nothing is exporting. Absent ⇒ `false`: an editing surface starts still.
   */
  readonly autoPlay?: boolean;
}

export function TimelineStudioPreview({ timeline, assets, fileName, coverFileName, autoPlay }: TimelineStudioPreviewProps) {
  const exportJob = useTimelineExport({ timeline, assets, fileName });
  const zones = useSafeZones(timeline);
  const poster = usePosterFrame(timeline, assets);
  return (
    <>
      <TimelinePreviewPlayer
        timeline={timeline}
        assets={assets}
        autoPlay={autoPlay}
        suspended={exportJob.exporting}
        renderOverlay={(frame) =>
          zones.enabled && zones.platform !== null ? (
            <SafeZoneOverlay timeline={timeline} platform={zones.platform} frame={frame} />
          ) : null
        }
        renderTools={({ frame, fps, seekFrame }) => (
          <>
            <SafeZonePanel timeline={timeline} zones={zones} fps={fps} onSeekFrame={seekFrame} />
            <PosterFramePicker
              poster={poster}
              currentFrame={frame}
              fps={fps}
              onSeekFrame={seekFrame}
              fileName={coverFileName}
            />
          </>
        )}
      />
      <TimelineExportPanel job={exportJob} />
    </>
  );
}
