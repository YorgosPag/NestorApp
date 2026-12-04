/**
 * CHECK 3.119 — the contract between the video-editor layout harness and its spec (ADR-957 §3.20).
 * One file, so the page and the spec cannot disagree on a name.
 *
 * @module app/(bare)/test-harness/video-editor-layout/video-editor-layout-cases
 */

import type { VideoOutputProfileId } from '@/lib/media/video-composer';

/** The two frame shapes the editor must hold without scrolling: a 9:16 reel and a 16:9 long video. */
export const ASPECT_CASES = [
  { id: '9x16', profile: 'reel' },
  { id: '16x9', profile: 'long' },
] as const satisfies readonly { readonly id: string; readonly profile: VideoOutputProfileId }[];

export type AspectCaseId = (typeof ASPECT_CASES)[number]['id'];

export const ASPECT_QUERY_PARAM = 'aspect';

/**
 * The laptop and desktop windows the editor is used in (StatCounter desktop top 3, 2026): 1366×768 is the hardest —
 * 768px tall must still hold top bar + stage + transport.
 */
export const VIEWPORT_CASES = [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

/** Set on the harness root once the assets are loaded and the workspace is mounted. */
export const READY_ATTRIBUTE = 'data-editor-layout-ready';

/** The boxes that must lie wholly inside the window (`data-editor-region` values + the canvas). */
export const MEASURED_REGIONS = ['top-bar', 'stage', 'transport', 'inspector'] as const;

export function aspectCase(id: string | undefined): (typeof ASPECT_CASES)[number] {
  return ASPECT_CASES.find((c) => c.id === id) ?? ASPECT_CASES[0];
}
