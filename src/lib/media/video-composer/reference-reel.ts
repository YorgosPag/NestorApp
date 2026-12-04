/**
 * ADR-957 §3.13 — the REFERENCE REEL: real photographs + animated text, 1080×1920 30 fps (`reel` profile).
 *
 * One sample timeline for every tool that needs «a realistic video» before entity adapters exist: the key-frame
 * measurement harness (`/test-harness/keyframe-measurement`) and the preview player page (`/admin/video-preview`).
 * Defined once, so what was measured is what is previewed.
 *
 * Scene lengths are deliberately OFF the one-second grid (2.7″, 3.1″ …) — real reels cut wherever the edit wants,
 * and that is exactly where a fixed key-frame grid wastes bits and a preview clock shows off-by-one errors.
 *
 * Text arrives from the caller (`ReferenceReelTexts`), already in the language of the video — the composer never
 * translates (see `timeline-types`).
 *
 * @module lib/media/video-composer/reference-reel
 */

import type { TimelineAssetSources } from './load-timeline-assets';
import {
  TIMELINE_SCHEMA_VERSION,
  type TimelineLayer,
  type TimelineScene,
  type VideoTimeline,
} from './timeline-types';

/** Asset id → same-origin URL of every photo of the reel (the public landing images). */
export const REFERENCE_REEL_SOURCES = {
  heroDay: '/images/landing/hero-day.jpg',
  prosDay: '/images/landing/pros-day.jpg',
  cycladesDay: '/images/landing/stay-cyclades-day.jpg',
  heroDusk: '/images/landing/hero-dusk.jpg',
  prosDusk: '/images/landing/pros-dusk.jpg',
  cycladesDusk: '/images/landing/stay-cyclades-dusk.jpg',
} as const satisfies TimelineAssetSources;

type ReferencePhoto = keyof typeof REFERENCE_REEL_SOURCES;

/** Every caption and chapter title of the reel, in the order they appear. */
export interface ReferenceReelTexts {
  readonly chapterExterior: string;
  readonly chapterDetails: string;
  readonly caption1: string;
  readonly caption2: string;
  readonly caption3: string;
  readonly caption4: string;
  readonly caption5: string;
  readonly caption6: string;
}

function caption(id: string, text: string, y: number, kind: 'slide-up' | 'fade' | 'scale'): TimelineLayer {
  return {
    id,
    kind: 'text',
    text,
    box: { x: 0.08, y, w: 0.84, h: 0.12 },
    fontSize: 0.045,
    fontWeight: 700,
    color: '#ffffff',
    align: 'start',
    verticalAlign: 'middle',
    startSec: 0.3,
    enter: { kind, durationSec: 0.6 },
    exit: { kind: 'fade', durationSec: 0.4 },
  };
}

function band(id: string): TimelineLayer {
  return {
    id,
    kind: 'rect',
    box: { x: 0, y: 0.68, w: 1, h: 0.2 },
    fill: 'rgba(0, 0, 0, 0.45)',
    enter: { kind: 'slide-left', durationSec: 0.5 },
  };
}

function photoScene(
  id: string,
  photo: ReferencePhoto,
  durationSec: number,
  layers: readonly TimelineLayer[],
): TimelineScene {
  return { id, durationSec, background: { kind: 'image', assetId: photo, fit: 'cover' }, layers };
}

function insetPhoto(id: string, photo: ReferencePhoto): TimelineLayer {
  return {
    id,
    kind: 'image',
    assetId: photo,
    fit: 'cover',
    cornerRadius: 0.06,
    box: { x: 0.1, y: 0.18, w: 0.8, h: 0.42 },
    enter: { kind: 'scale', durationSec: 1.2 },
  };
}

/** The reel with the given texts. Same texts ⇒ the same timeline, value for value (measurements stay comparable). */
export function referenceReelTimeline(texts: ReferenceReelTexts): VideoTimeline {
  return {
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    profile: 'reel',
    fontFamily: 'system-ui, sans-serif',
    chapters: [
      {
        id: 'exterior',
        title: texts.chapterExterior,
        scenes: [
          photoScene('s1', 'heroDay', 2.7, [band('b1'), caption('t1', texts.caption1, 0.72, 'slide-up')]),
          photoScene('s2', 'prosDay', 3.1, [band('b2'), caption('t2', texts.caption2, 0.72, 'fade')]),
          photoScene('s3', 'cycladesDay', 2.4, [caption('t3', texts.caption3, 0.72, 'scale')]),
        ],
      },
      {
        id: 'details',
        title: texts.chapterDetails,
        scenes: [
          {
            id: 's4',
            durationSec: 2.2,
            background: { kind: 'color', color: '#0f172a' },
            layers: [insetPhoto('p4', 'heroDusk'), caption('t4', texts.caption4, 0.68, 'slide-up')],
          },
          photoScene('s5', 'prosDusk', 3.3, [band('b5'), caption('t5', texts.caption5, 0.72, 'slide-up')]),
          photoScene('s6', 'cycladesDusk', 2.9, [caption('t6', texts.caption6, 0.72, 'fade')]),
        ],
      },
    ],
  };
}
