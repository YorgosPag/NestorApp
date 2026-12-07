/**
 * ADR-957 §3.32 — the mascot harness reel: every aspect is the same owl on the drafting paper, saying the α2 line of
 * the sketch, and the ONE frame painter paints it at the profile size of each aspect.
 */
import { NESTOR_MASCOT_PALETTE, renderTimelineFrame, timelineGeometry } from '@/lib/media/video-composer';
import { NESTOR_OWL_RIG } from '@/lib/media/video-composer/mascot/characters/nestor-owl';
import { SITE_WORKER_RIG } from '@/lib/media/video-composer/mascot/characters/site-worker';

import { fillColourRecorder, ownFixedFills } from './mascot-harness-fixtures';
import {
  MASCOT_HARNESS_ASPECTS,
  MASCOT_HARNESS_LINE,
  MASCOT_HARNESS_PROFILE,
  mascotHarnessTimeline,
} from './mascot-owl-timeline';

describe('mascotHarnessTimeline', () => {
  it.each(MASCOT_HARNESS_ASPECTS)('%s ⇒ its profile, the paper and the owl saying the sketch line', (aspect) => {
    const reel = mascotHarnessTimeline(aspect);
    expect(reel.profile).toBe(MASCOT_HARNESS_PROFILE[aspect]);
    const [scene] = reel.chapters[0].scenes;
    expect(scene.background).toEqual({ kind: 'drafting-paper', tint: NESTOR_MASCOT_PALETTE.primary });
    // The worker says the same line in the same scene ⇒ ask for the OWL by its character, not for the first mascot.
    const owl = scene.layers.find((l) => l.kind === 'mascot' && l.character === 'nestor-owl');
    expect(owl?.kind === 'mascot' && owl.speech?.[0].text).toBe(MASCOT_HARNESS_LINE);
  });

  it('the line is the α2 line of the sketch, verbatim', () => {
    expect(MASCOT_HARNESS_LINE).toBe('Κάτοψη, τιμές και φωτογραφίες σε ένα βίντεο.');
  });

  it.each(MASCOT_HARNESS_ASPECTS)('%s ⇒ the frame painter paints the owl in its palette', (aspect) => {
    const reel = mascotHarnessTimeline(aspect);
    const fills: string[] = [];
    renderTimelineFrame(fillColourRecorder(fills), reel, 2, timelineGeometry(reel), new Map());
    expect(fills).toContain(NESTOR_MASCOT_PALETTE.primary);
    expect(fills).toContain(NESTOR_MASCOT_PALETTE.secondary);
    // The worker wears the same palette in the same scene ⇒ only colours the OWL alone has prove the owl was painted.
    const owlOnly = ownFixedFills(NESTOR_OWL_RIG, SITE_WORKER_RIG);
    expect(owlOnly.length).toBeGreaterThan(0);
    for (const colour of owlOnly) expect(fills).toContain(colour);
  });
});
