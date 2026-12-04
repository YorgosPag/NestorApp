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

/**
 * §3.20 (δ) — the two HOSTS of the one workspace: the `/admin/video-preview` page (exit = link, utilities slot) and the
 * company Reel surface (`FullscreenOverlay`, exit = close, one leading tab). Absence ⇒ `page`.
 */
export const SURFACE_CASES = ['page', 'reel'] as const;

export type SurfaceCaseId = (typeof SURFACE_CASES)[number];

export const SURFACE_QUERY_PARAM = 'surface';

export function surfaceCase(id: string | undefined): SurfaceCaseId {
  return SURFACE_CASES.find((c) => c === id) ?? SURFACE_CASES[0];
}

/** The id of the Reel host's leading tab in the harness (stands in for the Reel's language + mode). */
export const REEL_LEADING_TAB_ID = 'reel-options';

/**
 * §3.20 (δ) — a phone window (iPhone 12–15, the most common mobile viewport 2026): below `MOBILE_BREAKPOINT` the
 * properties panel is a bottom Sheet, opened by the control below.
 */
export const NARROW_VIEWPORT_CASES = [{ width: 390, height: 844 }] as const;

/** The button that opens the bottom Sheet (narrow placement only). */
export const OPEN_INSPECTOR_SHEET_SELECTOR = '[data-editor-control="open-inspector-sheet"]';

/** Set on the harness root once the assets are loaded and the workspace is mounted. */
export const READY_ATTRIBUTE = 'data-editor-layout-ready';

/** The boxes that must lie wholly inside the window (`data-editor-region` values + the canvas). */
export const MEASURED_REGIONS = ['top-bar', 'stage', 'transport', 'inspector'] as const;

/** The properties panel's region — mounted in EXACTLY ONE place (panel or sheet), never two. */
export const INSPECTOR_REGION = 'inspector' satisfies (typeof MEASURED_REGIONS)[number];

export function aspectCase(id: string | undefined): (typeof ASPECT_CASES)[number] {
  return ASPECT_CASES.find((c) => c.id === id) ?? ASPECT_CASES[0];
}
