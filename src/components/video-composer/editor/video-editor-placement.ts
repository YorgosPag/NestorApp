/**
 * ADR-957 §3.20 (δ) — WHERE the video editor's properties panel lives, decided in ONE place.
 *
 *   wide  (≥ `MOBILE_BREAKPOINT`, = Tailwind `md`) → a resizable PANEL beside the stage (Premiere / DaVinci)
 *   narrow (< `MOBILE_BREAKPOINT`)                 → a bottom SHEET over the stage (CapCut / Instagram mobile editors)
 *
 * 🔑 **Exactly one placement at a time** — never a CSS-hidden panel AND a Sheet: two mounted copies would mean two
 *   tab bars, two focus targets for Alt+2 and two export panels reading one job. The breakpoint SSoT is `useIsMobile`
 *   (`MOBILE_BREAKPOINT`), the same one the rest of the app splits on — no second media query here.
 * 🔑 Pure, so «never two placements» is tested without a DOM.
 *
 * @module components/video-composer/editor/video-editor-placement
 */

export type InspectorPlacement = 'panel' | 'sheet';

/** The one answer the workspace renders from. */
export function inspectorPlacement(narrow: boolean): InspectorPlacement {
  return narrow ? 'sheet' : 'panel';
}

/** What each mounting point asks: «is the inspector mine?» — true for exactly one of them, always. */
export function inspectorMountedIn(placement: InspectorPlacement, where: InspectorPlacement): boolean {
  return placement === where;
}
