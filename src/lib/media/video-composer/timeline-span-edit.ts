/**
 * ADR-957 §3.19 — the ONE vocabulary of «a person dragged a box on a timeline lane».
 *
 * 🔑 Neutral on purpose: the lane shell (`components/video-composer/lanes`) PROPOSES the change and a domain module
 *   (music clips, scenes, …) DECIDES what it becomes. Both sides name the same type here instead of two structurally
 *   equal copies that can drift apart (`LaneItemChange` and `MusicClipEdit` are aliases of these).
 * 🔑 Pure types: no React, no Web Audio — importable from lib and components alike.
 *
 * @module lib/media/video-composer/timeline-span-edit
 */

/** What an edit moves: the whole box, or one of its edges. */
export type TimelineSpanEdge = 'move' | 'start' | 'end';

/** A proposed span on the video clock (seconds) — the consumer decides whether to accept it. */
export interface TimelineSpanEdit {
  readonly startSec: number;
  readonly endSec: number;
  readonly edge: TimelineSpanEdge;
}
