/**
 * ADR-957 §3.19 — the player plays THE mix in step with the picture, only after a user gesture, and leaves no
 * node or context behind.
 */

import { renderHook } from '@testing-library/react';

import { mixOffsetSec, mixOutOfSync, RESYNC_FRAMES, useMixPlayback, type MixPlaybackInput } from '../useMixPlayback';

class FakeSource {
  buffer: AudioBuffer | null = null;
  readonly start = jest.fn();
  readonly stop = jest.fn();
  readonly connect = jest.fn();
  readonly disconnect = jest.fn();
}

class FakeContext {
  static instances: FakeContext[] = [];
  currentTime = 0;
  readonly destination = {};
  readonly sources: FakeSource[] = [];
  readonly resume = jest.fn(() => Promise.resolve());
  readonly close = jest.fn(() => Promise.resolve());
  constructor() { FakeContext.instances.push(this); }
  createBufferSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
}

const BUFFER = {} as AudioBuffer;
const FPS = 30;

function setActivation(hasBeenActive: boolean): void {
  Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive }, configurable: true });
}

function render(initial: MixPlaybackInput) {
  return renderHook((props: MixPlaybackInput) => useMixPlayback(props), { initialProps: initial });
}

const at = (frame: number, rate: 1 | null, buffer: AudioBuffer | null = BUFFER): MixPlaybackInput =>
  ({ buffer, playback: { frame, rate }, fps: FPS });

beforeEach(() => {
  FakeContext.instances = [];
  (globalThis as { AudioContext?: unknown }).AudioContext = FakeContext;
  setActivation(true);
});

describe('pure sync rules', () => {
  it('starts the sound where the picture is', () => {
    expect(mixOffsetSec(90, FPS)).toBe(3);
    expect(mixOffsetSec(-1, FPS)).toBe(0);
  });

  it('tolerates a few frames of drift, restarts beyond', () => {
    expect(mixOutOfSync(60 + RESYNC_FRAMES, 0, 2, FPS)).toBe(false);
    expect(mixOutOfSync(60 + RESYNC_FRAMES + 1, 0, 2, FPS)).toBe(true);
  });
});

describe('useMixPlayback', () => {
  it('no buffer ⇒ no AudioContext at all', () => {
    render(at(0, 1, null));
    expect(FakeContext.instances).toHaveLength(0);
  });

  it('autoplay before any gesture stays silent (no context)', () => {
    setActivation(false);
    render(at(0, 1));
    expect(FakeContext.instances).toHaveLength(0);
  });

  it('plays from the picture position, and stops on pause', () => {
    const { rerender } = render(at(90, 1));
    const [ctx] = FakeContext.instances;
    expect(ctx.sources[0].start).toHaveBeenCalledWith(0, 3);
    rerender(at(91, null));
    expect(ctx.sources[0].stop).toHaveBeenCalled();
    expect(ctx.sources[0].disconnect).toHaveBeenCalled();
  });

  it('keeps one source while in step, restarts on a seek', () => {
    const { rerender } = render(at(0, 1));
    const [ctx] = FakeContext.instances;
    ctx.currentTime = 1;
    rerender(at(30, 1));
    expect(ctx.sources).toHaveLength(1);
    rerender(at(300, 1));
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[1].start).toHaveBeenCalledWith(0, 10);
  });

  it('a new mix replaces the old one; unmount stops and closes', () => {
    const { rerender, unmount } = render(at(0, 1));
    const [ctx] = FakeContext.instances;
    rerender(at(0, 1, {} as AudioBuffer));
    expect(ctx.sources[0].stop).toHaveBeenCalled();
    expect(ctx.sources).toHaveLength(2);
    unmount();
    expect(ctx.sources[1].stop).toHaveBeenCalled();
    expect(ctx.close).toHaveBeenCalled();
  });
});
