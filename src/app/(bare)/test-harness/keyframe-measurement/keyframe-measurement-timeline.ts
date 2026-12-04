/**
 * ADR-957 §3.13 — the test reel of the key-frame measurement: the REFERENCE REEL (`referenceReelTimeline`, the one
 * sample timeline the preview player also plays) with the measurement's fixed captions — `reel` profile ⇒ 1080×1920
 * 30 fps, 8 Mbps from `outputBitrate`.
 *
 * The captions are a measurement FIXTURE, not product text: they are held constant so every run encodes the same
 * pixels and the numbers stay comparable across runs.
 */

import {
  loadTimelineAssets,
  REFERENCE_REEL_SOURCES,
  referenceReelTimeline,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';

export const MEASUREMENT_TIMELINE: VideoTimeline = referenceReelTimeline({
  chapterExterior: 'Exterior',
  chapterDetails: 'Details',
  caption1: 'Μονοκατοικία 180 m²',
  caption2: 'Θέα στη θάλασσα',
  caption3: 'Κυκλάδες · 2024',
  caption4: '4 υπνοδωμάτια · 3 μπάνια',
  caption5: 'Ενεργειακή κλάση Α+',
  caption6: 'Επικοινωνήστε μαζί μας',
});

/** Every photo of the test reel, decoded once — rendering is synchronous (ADR-957 Μ4). */
export function loadMeasurementAssets(): Promise<TimelineAssets> {
  return loadTimelineAssets(REFERENCE_REEL_SOURCES);
}
