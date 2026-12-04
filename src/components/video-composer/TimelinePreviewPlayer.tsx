'use client';

/**
 * ADR-957 · Δ20α — the PREVIEW PLAYER of a timeline: what you see is what you download.
 *
 * 🔑 **One painter**: every frame is painted by `renderTimelineFrame` — the SAME function the MP4 export calls. There
 *   is no second «preview renderer» that could drift from the export (CapCut / Canva preview a separate DOM layer and
 *   the export can differ; here it cannot).
 * 🔑 **Physical resolution**: the canvas has the profile's real pixel size (1080×1920 for a reel) and CSS scales it
 *   down; its `width`/`height` attributes give it its intrinsic aspect ratio, so no inline size is needed.
 * 🔑 **The playhead is a frame, not a time**: the clock (`useTimelinePlayback`) counts frames, the scrubber snaps to
 *   one frame (`stepSec = 1 / fps`), and the readout shows the frame number — an editor can land on the exact frame
 *   that will be the cover or the cut.
 * 🔑 **Keyboard** (`timeline-player-shortcuts`): the region takes focus; keys a focused child already handled (the
 *   slider's arrows, a button's Space) are left alone (`defaultPrevented` / own activation).
 *
 * 🔑 **§3.17**: filmstrip under the scrubber (`TimelineFilmstrip`) · playback resolution (`usePlaybackResolution`:
 *   full when paused, measured Automatic or Full/½/¼ while playing) · ↑/↓ scene cuts · `autoPlay` that yields to
 *   `prefers-reduced-motion`.
 *
 * 🔑 **§3.20**: this is the COMPACT player (stacked, `PlayerStage fit="compact"`). Engine, stage and transport live in
 *   `use-timeline-player-engine` · `PlayerStage` · `PlayerTransport`, shared unchanged with the editor workspace
 *   (`editor/VideoEditorWorkspace`), which lays them out in its own grid.
 *
 * The caller loads the assets (`loadTimelineAssets`) and checks them (`missingTimelineAssets`) before mounting.
 *
 * @module components/video-composer/TimelinePreviewPlayer
 */

import type { ReactNode } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';

import { PlayerStage } from './PlayerStage';
import { PlayerTransport } from './PlayerTransport';
import { useTimelinePlayerEngine } from './use-timeline-player-engine';

export interface TimelinePreviewPlayerProps {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Start over at the end. Absent ⇒ `false` (an editor reviews the end frame; social feeds loop). */
  readonly loop?: boolean;
  /**
   * ADR-957 §3.17 — start playing on mount (a Reel, like a social feed). Honoured ONLY when the person has not asked
   * for reduced motion (`prefersReducedMotion`, WCAG 2.2.2 / 2.3.3) and the player is not `suspended`; otherwise the
   * player stays still on its first frame, with the play button visible. Absent ⇒ `false` (an editing surface).
   */
  readonly autoPlay?: boolean;
  /**
   * Ο player μένει σε παύση όσο είναι `true` — π.χ. όσο εξάγεται MP4 (ADR-957 §3.15), ώστε ο βρόχος rAF να μη
   * μοιράζεται το CPU με τον κωδικοποιητή. Αναπαραγωγή (κουμπί · Space · J/L) **αγνοείται** στο μεταξύ (§3.17: πριν
   * ξεκινούσε και σταματούσε ένα καρέ μετά)· το βήμα καρέ και το seek επιτρέπονται — δεν τρέχουν βρόχο.
   */
  readonly suspended?: boolean;
  /**
   * ADR-957 §3.16 — UI drawn OVER the canvas, in its exact box (e.g. safe-zone guides). It is never painted into
   * the frame: the only painter stays `renderTimelineFrame`, so the MP4 can never carry it.
   */
  readonly renderOverlay?: (frame: number) => ReactNode;
  /**
   * ADR-957 §3.16 — tools that need the playhead (cover picker, safe-zone list), rendered right AFTER the player
   * region — not inside it, so the player's keyboard (Space, ←/→, J/K/L) never takes their keys.
   */
  readonly renderTools?: (session: TimelinePlayerSession) => ReactNode;
}

/** What a tool beside the player may read and do: the frame on screen, and go to a frame. */
export interface TimelinePlayerSession {
  readonly frame: number;
  readonly fps: number;
  readonly seekFrame: (frame: number) => void;
}

export function TimelinePreviewPlayer({
  timeline,
  assets,
  loop = false,
  autoPlay = false,
  suspended = false,
  renderOverlay,
  renderTools,
}: TimelinePreviewPlayerProps) {
  const { t } = useTranslation('files-media');
  const { canvasRef, timing, playback, resolution, onKeyDown } = useTimelinePlayerEngine({
    timeline,
    assets,
    loop,
    autoPlay,
    suspended,
  });

  return (
    <>
      <section
        aria-label={t('media.timelinePlayer.region')}
        aria-roledescription={t('media.timelinePlayer.roleDescription')}
        aria-busy={suspended}
        // Η περιοχή παίρνει εστίαση ώστε τα πλήκτρα να δουλεύουν χωρίς να έχει εστιαστεί κάποιο κουμπί πρώτα.
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="flex flex-col gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PlayerStage canvasRef={canvasRef} timeline={timeline} overlay={renderOverlay?.(playback.frame)} fit="compact" />
        <PlayerTransport
          timeline={timeline}
          assets={assets}
          timing={timing}
          playback={playback}
          suspended={suspended}
          resolution={resolution}
        />
      </section>
      {renderTools?.({ frame: playback.frame, fps: timing.fps, seekFrame: playback.seekFrame })}
    </>
  );
}
