/**
 * ADR-957 §3.13 — the test reel of the key-frame measurement: real photographs + animated text, 1080×1920 30 fps
 * (`reel` profile ⇒ 8 Mbps from `outputBitrate`). Scene lengths are deliberately OFF the one-second grid
 * (2.7″, 3.1″ …) — real reels cut wherever the edit wants, and that is exactly where a fixed grid wastes bits.
 */

import {
  TIMELINE_SCHEMA_VERSION,
  type TimelineAssets,
  type TimelineImage,
  type TimelineLayer,
  type TimelineScene,
  type VideoTimeline,
} from '@/lib/media/video-composer';

const PHOTOS = {
  heroDay: '/images/landing/hero-day.jpg',
  prosDay: '/images/landing/pros-day.jpg',
  cycladesDay: '/images/landing/stay-cyclades-day.jpg',
  heroDusk: '/images/landing/hero-dusk.jpg',
  prosDusk: '/images/landing/pros-dusk.jpg',
  cycladesDusk: '/images/landing/stay-cyclades-dusk.jpg',
} as const;

type PhotoId = keyof typeof PHOTOS;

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

function photoScene(id: string, photo: PhotoId, durationSec: number, layers: readonly TimelineLayer[]): TimelineScene {
  return { id, durationSec, background: { kind: 'image', assetId: photo, fit: 'cover' }, layers };
}

function insetPhoto(id: string, photo: PhotoId): TimelineLayer {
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

export const MEASUREMENT_TIMELINE: VideoTimeline = {
  schemaVersion: TIMELINE_SCHEMA_VERSION,
  profile: 'reel',
  fontFamily: 'system-ui, sans-serif',
  chapters: [
    {
      id: 'exterior',
      title: 'Exterior',
      scenes: [
        photoScene('s1', 'heroDay', 2.7, [band('b1'), caption('t1', 'Μονοκατοικία 180 m²', 0.72, 'slide-up')]),
        photoScene('s2', 'prosDay', 3.1, [band('b2'), caption('t2', 'Θέα στη θάλασσα', 0.72, 'fade')]),
        photoScene('s3', 'cycladesDay', 2.4, [caption('t3', 'Κυκλάδες · 2024', 0.72, 'scale')]),
      ],
    },
    {
      id: 'details',
      title: 'Details',
      scenes: [
        {
          id: 's4',
          durationSec: 2.2,
          background: { kind: 'color', color: '#0f172a' },
          layers: [insetPhoto('p4', 'heroDusk'), caption('t4', '4 υπνοδωμάτια · 3 μπάνια', 0.68, 'slide-up')],
        },
        photoScene('s5', 'prosDusk', 3.3, [band('b5'), caption('t5', 'Ενεργειακή κλάση Α+', 0.72, 'slide-up')]),
        photoScene('s6', 'cycladesDusk', 2.9, [caption('t6', 'Επικοινωνήστε μαζί μας', 0.72, 'fade')]),
      ],
    },
  ],
};

async function loadPhoto(url: string): Promise<TimelineImage> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`keyframe-measurement: ${url} → HTTP ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob());
  return { source: bitmap, width: bitmap.width, height: bitmap.height };
}

/** Every photo of the test reel, decoded once — rendering is synchronous (ADR-957 Μ4). */
export async function loadMeasurementAssets(): Promise<TimelineAssets> {
  const entries = await Promise.all(
    (Object.keys(PHOTOS) as PhotoId[]).map(async (id) => [id, await loadPhoto(PHOTOS[id])] as const),
  );
  return new Map(entries);
}
