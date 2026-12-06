/**
 * ADR-957 §3.32 — the mascot harness reel: every aspect is the same owl on the drafting paper, saying the α2 line of
 * the sketch, and the ONE frame painter paints it at the profile size of each aspect.
 */
import {
  NESTOR_MASCOT_PALETTE,
  renderTimelineFrame,
  timelineGeometry,
  type TimelineCanvasContext,
} from '@/lib/media/video-composer';

import {
  MASCOT_HARNESS_ASPECTS,
  MASCOT_HARNESS_LINE,
  MASCOT_HARNESS_PROFILE,
  mascotHarnessTimeline,
} from './mascot-owl-timeline';

/** Records only the fill colours: enough to tell that the owl (not a rectangle, not nothing) was painted. */
function fillColourRecorder(fills: string[]): TimelineCanvasContext {
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1 };
  return new Proxy(state, {
    get: (obj, key: string) => (key in obj ? obj[key] : () => undefined),
    set: (obj, key: string, value: unknown) => {
      obj[key] = value;
      if (key === 'fillStyle') fills.push(String(value));
      return true;
    },
  }) as unknown as TimelineCanvasContext;
}

describe('mascotHarnessTimeline', () => {
  it.each(MASCOT_HARNESS_ASPECTS)('%s ⇒ its profile, the paper and the owl saying the sketch line', (aspect) => {
    const reel = mascotHarnessTimeline(aspect);
    expect(reel.profile).toBe(MASCOT_HARNESS_PROFILE[aspect]);
    const [scene] = reel.chapters[0].scenes;
    expect(scene.background).toEqual({ kind: 'drafting-paper', tint: NESTOR_MASCOT_PALETTE.primary });
    const owl = scene.layers.find((l) => l.kind === 'mascot');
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
  });
});
