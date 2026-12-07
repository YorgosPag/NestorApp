/**
 * ADR-956 Δ42β · 2α — the site worker in the mascot harness: beside the owl, in its own half of the frame, painted by
 * the ONE frame painter. The worker's own colours are read from its rig (data), never retyped here.
 */
import { renderTimelineFrame, timelineGeometry } from '@/lib/media/video-composer';
import { SITE_WORKER_RIG } from '@/lib/media/video-composer/mascot/characters/site-worker';

import { fillColourRecorder } from './mascot-harness-fixtures';
import { MASCOT_HARNESS_ASPECTS, mascotHarnessTimeline } from './mascot-owl-timeline';

/** The fixed colour of the worker's face (the largest `under` shape), from the rig. */
function workerSkin(): string {
  const face = SITE_WORKER_RIG.head.under.find((s) => s.geometry.kind === 'ellipse' && s.geometry.rx > 50);
  if (face?.fill === undefined || typeof face.fill !== 'object') throw new Error('worker face not found');
  return face.fill.fixed;
}

describe('mascotHarnessTimeline — the worker beside the owl', () => {
  it.each(MASCOT_HARNESS_ASPECTS)('%s ⇒ two mascots, side by side, never overlapping', (aspect) => {
    const mascots = mascotHarnessTimeline(aspect).chapters[0].scenes[0].layers.filter((l) => l.kind === 'mascot');
    expect(mascots.map((l) => l.kind === 'mascot' && l.character)).toEqual(['nestor-owl', 'site-worker']);
    const [owl, worker] = mascots;
    expect(owl.box.x + owl.box.w).toBeLessThanOrEqual(worker.box.x);
    expect(worker.box.x + worker.box.w).toBeLessThanOrEqual(1);
  });

  it.each(MASCOT_HARNESS_ASPECTS)('%s ⇒ the frame painter paints the worker (its skin is in the frame)', (aspect) => {
    const reel = mascotHarnessTimeline(aspect);
    const fills: string[] = [];
    renderTimelineFrame(fillColourRecorder(fills), reel, 2, timelineGeometry(reel), new Map());
    expect(fills).toContain(workerSkin());
  });
});
