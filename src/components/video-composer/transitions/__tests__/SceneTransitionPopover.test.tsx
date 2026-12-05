/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.21 Κ1β — the accessible scene lane and the transition popover on each cut:
 *  Σ1 — one button per scene; the scene on screen is the pressed one; pressing a scene seeks to its first frame.
 *  Σ2 — a ⧓ on every cut (scenes − 1), outside the scene buttons.
 *  Σ3 — the slider shows the REAL length (`effectiveTransitionSec`) and its maximum is the cut's limit.
 *  Σ4 — «apply to all» hands over the transition of THIS cut.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import type { SceneTransition, VideoTimeline } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { SceneLane } from '../SceneLane';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () =>
    jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation(),
}));

class NoopResizeObserver {
  observe(): void { /* jsdom has no layout */ }
  unobserve(): void { /* — */ }
  disconnect(): void { /* — */ }
}

beforeAll(() => {
  globalThis.ResizeObserver = NoopResizeObserver as unknown as typeof ResizeObserver;
});

const fade: SceneTransition = { kind: 'crossfade', durationSec: 1.5 };
/** a 2 s → b 0.8 s (crossfade 1.5 s asked ⇒ 0.8 s real) → c 3 s. Reel profile, 30 fps. */
const reel: VideoTimeline = timeline([chapter('x', [scene('a', 2), { ...scene('b', 0.8), transitionIn: fade }, scene('c', 3)])]);

function renderLane(frame = 0) {
  const handlers = { onSeekFrame: jest.fn(), onTransitionChange: jest.fn(), onApplyToAll: jest.fn() };
  render(<SceneLane timeline={reel} frame={frame} {...handlers} />);
  return handlers;
}

function sceneButtons(): HTMLElement[] {
  return screen.getAllByRole('button').filter((b) => b.getAttribute('aria-label') === 'media.lanes.item');
}

function cutButtons(): HTMLElement[] {
  return screen.getAllByRole('button').filter((b) => b.getAttribute('aria-label') === 'media.transitions.boundary');
}

describe('SceneLane + SceneTransitionPopover (ADR-957 §3.21 Κ1β)', () => {
  it('Σ1 — one button per scene, the scene on screen pressed, a press seeks to its first frame', () => {
    const { onSeekFrame } = renderLane(65); // 65 / 30 = 2.17 s ⇒ scene b
    const scenes = sceneButtons();
    expect(scenes).toHaveLength(3);
    expect(scenes.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    fireEvent.click(scenes[2]!);
    expect(onSeekFrame).toHaveBeenCalledWith(84); // 2.8 s × 30
  });

  it('Σ2 — a ⧓ on every cut, never inside a scene button', () => {
    renderLane();
    const cuts = cutButtons();
    expect(cuts).toHaveLength(2);
    expect(cuts.map((b) => b.dataset.kind)).toEqual(['crossfade', 'cut']);
    for (const cut of cuts) expect(cut.parentElement?.closest('button')).toBeNull();
  });

  it('Σ3 — the slider shows the real length and stops at the cut limit', () => {
    renderLane();
    fireEvent.click(cutButtons()[0]!);
    const thumb = screen.getByRole('slider');
    expect(Number(thumb.getAttribute('aria-valuenow'))).toBeCloseTo(0.8, 9);
    expect(Number(thumb.getAttribute('aria-valuemax'))).toBeCloseTo(0.8, 9);
  });

  it('Σ4 — «apply to all» hands over the transition of this cut', () => {
    const { onApplyToAll } = renderLane();
    fireEvent.click(cutButtons()[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'media.transitions.applyToAll' }));
    expect(onApplyToAll).toHaveBeenCalledWith(fade);
  });
});
