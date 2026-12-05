/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.21 — the lane stack: ONE playhead across every lane, on the SAME time column as the lanes' grid
 * (`timeline-lane-layout`) and placed by the SAME mapping as every box (`laneSpan`).
 */

import React from 'react';
import { render } from '@testing-library/react';

import { TimelineLanes } from '../TimelineLanes';
import { LANE_ROW_CLASS, LANE_TIME_TRACK_CLASS } from '../timeline-lane-layout';

function playhead(container: HTMLElement): HTMLElement | null {
  return container.querySelector('[data-lane-playhead]');
}

describe('TimelineLanes', () => {
  it('Σ1 — the playhead sits where the time is, as a fraction of the time column', () => {
    const { container, rerender } = render(<TimelineLanes label="Χρονολόγιο" playheadSec={2.5} durationSec={10}>x</TimelineLanes>);
    expect(playhead(container)?.style.left).toBe('25%');
    rerender(<TimelineLanes label="Χρονολόγιο" playheadSec={10} durationSec={10}>x</TimelineLanes>);
    expect(playhead(container)?.style.left).toBe('100%');
  });

  it('Σ2 — decorative, inside the time track (never over the label column)', () => {
    const { container } = render(<TimelineLanes label="Χρονολόγιο" playheadSec={1} durationSec={10}>x</TimelineLanes>);
    const track = playhead(container)?.parentElement as HTMLElement;
    expect(track.getAttribute('aria-hidden')).toBe('true');
    expect(track.className).toBe(LANE_TIME_TRACK_CLASS);
  });

  it('Σ3 — no playhead without a time or with an unknown duration', () => {
    expect(playhead(render(<TimelineLanes label="Χ">x</TimelineLanes>).container)).toBeNull();
    expect(playhead(render(<TimelineLanes label="Χ" playheadSec={1} durationSec={0}>x</TimelineLanes>).container)).toBeNull();
  });

  it('Σ4 — the track and the lane grid are built from the SAME label column + gap', () => {
    expect(LANE_ROW_CLASS).toContain('grid-cols-[7rem_1fr]');
    expect(LANE_ROW_CLASS).toContain('gap-2');
    expect(LANE_TIME_TRACK_CLASS).toContain('left-[calc(7rem+0.5rem)]');
  });
});
