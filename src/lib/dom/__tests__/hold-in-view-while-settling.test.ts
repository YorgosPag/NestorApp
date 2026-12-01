/**
 * ADR-866 §2.15 Φ3 · ADR-842 §7.7.7 — κράτα στη θέση του όσο η σελίδα αλλάζει ύψος, άφησε την οθόνη στον άνθρωπο.
 */

import { holdInViewWhileSettling, MAX_HOLD_MS, SETTLE_WINDOW_MS } from '../hold-in-view-while-settling';

type ResizeCallback = () => void;

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  disconnected = false;
  constructor(private readonly callback: ResizeCallback) { FakeResizeObserver.instances.push(this); }
  observe(): void { /* the test fires `resize()` itself */ }
  disconnect(): void { this.disconnected = true; }
  resize(): void { if (!this.disconnected) this.callback(); }
}

const observer = (): FakeResizeObserver => FakeResizeObserver.instances[FakeResizeObserver.instances.length - 1]!;

describe('holdInViewWhileSettling', () => {
  const original = globalThis.ResizeObserver;
  beforeEach(() => {
    jest.useFakeTimers();
    FakeResizeObserver.instances = [];
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
  });
  afterEach(() => {
    jest.useRealTimers();
    globalThis.ResizeObserver = original;
  });

  it('brings into view now AND on every resize while the page settles', () => {
    const bring = jest.fn();
    holdInViewWhileSettling(document.body, bring);
    observer().resize();
    observer().resize();
    expect(bring).toHaveBeenCalledTimes(3);
  });

  it('lets go when the settle window ends without loading', () => {
    const bring = jest.fn();
    holdInViewWhileSettling(document.body, bring);
    jest.advanceTimersByTime(SETTLE_WINDOW_MS + 1);
    observer().resize();
    expect(bring).toHaveBeenCalledTimes(1);
  });

  it('keeps holding while the target says it is busy (a 3.7 s DXF read outlives the 3 s window)', () => {
    const bring = jest.fn();
    let busy = true;
    holdInViewWhileSettling(document.body, bring, { isBusy: () => busy });
    jest.advanceTimersByTime(SETTLE_WINDOW_MS + 1);
    observer().resize();
    expect(bring).toHaveBeenCalledTimes(2);
    busy = false;
    jest.advanceTimersByTime(SETTLE_WINDOW_MS + 1);
    observer().resize();
    expect(bring).toHaveBeenCalledTimes(2);
  });

  it('a busy signal that got stuck never holds the screen past the ceiling', () => {
    const bring = jest.fn();
    holdInViewWhileSettling(document.body, bring, { isBusy: () => true });
    jest.advanceTimersByTime(MAX_HOLD_MS + 2 * SETTLE_WINDOW_MS);
    expect(observer().disconnected).toBe(true);
  });

  it('stops at the human’s first move', () => {
    const bring = jest.fn();
    holdInViewWhileSettling(document.body, bring, { isBusy: () => true });
    window.dispatchEvent(new Event('wheel'));
    observer().resize();
    expect(bring).toHaveBeenCalledTimes(1);
  });
});
