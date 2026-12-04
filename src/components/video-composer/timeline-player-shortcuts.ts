/**
 * ADR-957 · preview player — keyboard → command, as a pure function (testable without a DOM).
 *
 * The map is the one every editor's hands already know:
 * - **Space** — play / pause (YouTube, Premiere, Resolve).
 * - **J / K / L** — shuttle reverse / stop / forward; J or L again doubles the speed (Resolve manual §JKL, Premiere).
 * - **← / →** — one frame; **Shift + ← / →** — one second (Premiere, Resolve).
 * - **Home / End** — first / last frame (W3C APG slider, every NLE).
 *
 * Keys with Ctrl / Meta / Alt are never taken: they belong to the browser and the operating system (WCAG 2.1.4).
 *
 * @module components/video-composer/timeline-player-shortcuts
 */

export type TimelinePlayerCommand =
  | { readonly kind: 'toggle' }
  | { readonly kind: 'stop' }
  | { readonly kind: 'shuttle'; readonly direction: 1 | -1 }
  | { readonly kind: 'step'; readonly frames: number }
  | { readonly kind: 'seek'; readonly to: 'start' | 'end' };

/** The part of a `KeyboardEvent` the map reads. */
export interface ShortcutKey {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/** The command for `event`, or `null` when the key is not a player shortcut. `fps` sizes the one-second jump. */
export function timelinePlayerCommand(event: ShortcutKey, fps: number): TimelinePlayerCommand | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const second = Math.max(1, Math.round(fps));
  switch (event.key) {
    case ' ':
      return { kind: 'toggle' };
    case 'k':
    case 'K':
      return { kind: 'stop' };
    case 'j':
    case 'J':
      return { kind: 'shuttle', direction: -1 };
    case 'l':
    case 'L':
      return { kind: 'shuttle', direction: 1 };
    case 'ArrowLeft':
      return { kind: 'step', frames: event.shiftKey ? -second : -1 };
    case 'ArrowRight':
      return { kind: 'step', frames: event.shiftKey ? second : 1 };
    case 'Home':
      return { kind: 'seek', to: 'start' };
    case 'End':
      return { kind: 'seek', to: 'end' };
    default:
      return null;
  }
}
