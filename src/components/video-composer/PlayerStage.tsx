'use client';

/**
 * ADR-957 §3.20 — the STAGE of the timeline player: the canvas at the profile's real pixel size, scaled by CSS, with
 * the caller's overlay in its exact box.
 *
 * Two fits, one canvas:
 *   - `compact` — the original stacked player (`max-h-[70vh]`, its height follows the canvas), used by the Reel
 *     dialog until §3.20 (δ). Unchanged from §3.14.
 *   - `fill` — the editor workspace: the stage owns a grid cell and the frame is CONTAINED in it (letterboxed) at any
 *     window size, so the workspace never scrolls (CHECK 3.119).
 *
 * The `relative inline-block` wrapper takes exactly the canvas box, so an absolutely positioned overlay lines up with
 * the frame at any scale — no measured size. In `fill` the wrapper is capped by the cell and the canvas keeps its
 * intrinsic aspect ratio (`width`/`height` attributes) through `max-h-full max-w-full`.
 *
 * @module components/video-composer/PlayerStage
 */

import type { ReactNode, RefObject } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { timelineGeometry, type VideoTimeline } from '@/lib/media/video-composer';

export type PlayerStageFit = 'compact' | 'fill';

export interface PlayerStageProps {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly timeline: VideoTimeline;
  readonly overlay: ReactNode;
  readonly fit: PlayerStageFit;
}

const FIGURE_CLASS: Readonly<Record<PlayerStageFit, string>> = {
  compact: 'm-0 flex justify-center rounded-md bg-muted p-2',
  fill: 'm-0 h-full min-h-0 w-full min-w-0 bg-muted p-4',
};

/**
 * `fill` only: the SIZE CONTAINER the canvas is fitted against. A percentage `max-height` on the canvas would resolve
 * against its auto-height wrapper (⇒ none) and the frame would overflow the cell; container units (`cqh`/`cqw`)
 * resolve against THIS box whatever the wrapper does. It sits inside the figure's padding, so 100cq = the free area.
 * (The stacking context `container-type` creates — the reason `shell-surface.css` §2 avoids it — is harmless here:
 * the overlay lives inside it by design.)
 */
const FIT_BOX_CLASS = 'flex h-full w-full items-center justify-center [container-type:size]';

const CANVAS_CLASS: Readonly<Record<PlayerStageFit, string>> = {
  compact: 'block h-auto max-h-[70vh] w-auto max-w-full rounded-sm shadow-sm',
  fill: 'block h-auto max-h-[100cqh] w-auto max-w-[100cqw] rounded-sm shadow-sm',
};

export function PlayerStage({ canvasRef, timeline, overlay, fit }: PlayerStageProps) {
  const { t } = useTranslation('files-media');
  const geometry = timelineGeometry(timeline);
  const frame = (
    <span className="relative inline-block max-w-full">
      <canvas
        ref={canvasRef}
        width={geometry.width}
        height={geometry.height}
        role="img"
        aria-label={t('media.timelinePlayer.canvas')}
        className={CANVAS_CLASS[fit]}
      />
      {overlay}
    </span>
  );
  return (
    <figure className={FIGURE_CLASS[fit]} data-player-stage={fit}>
      {fit === 'fill' ? <span className={FIT_BOX_CLASS}>{frame}</span> : frame}
    </figure>
  );
}
