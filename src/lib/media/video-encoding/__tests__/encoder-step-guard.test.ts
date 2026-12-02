/**
 * ADR-957 §3.2 — watchdog + immediate cancellation of an encoder step.
 *
 * The failure it guards against was measured, not imagined: a stalled `VideoEncoder` never errors
 * and `add()` never resolves — the export and the whole render queue hung until a page reload.
 */

import { guardEncoderStep } from '../encoder-step-guard';

const never = (): Promise<never> => new Promise<never>(() => {});

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('guardEncoderStep', () => {
  it('resolves with the step value and leaves no live timer', async () => {
    await expect(guardEncoderStep(Promise.resolve(42), { stallMs: 1000 })).resolves.toBe(42);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('turns a step that never settles into encoder-stalled after stallMs', async () => {
    const guarded = guardEncoderStep(never(), { stallMs: 1000 });
    const assertion = expect(guarded).rejects.toMatchObject({ name: 'VideoEncodingError', code: 'encoder-stalled' });
    jest.advanceTimersByTime(1000);
    await assertion;
  });

  it('rejects with AbortError the moment the signal aborts, mid-step', async () => {
    const controller = new AbortController();
    const guarded = guardEncoderStep(never(), { signal: controller.signal, stallMs: 60_000 });
    controller.abort();
    await expect(guarded).rejects.toMatchObject({ name: 'AbortError' });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rejects at once when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(guardEncoderStep(never(), { signal: controller.signal, stallMs: 1000 })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('passes a step failure through unchanged', async () => {
    const boom = new Error('boom');
    await expect(guardEncoderStep(Promise.reject(boom), { stallMs: 1000 })).rejects.toBe(boom);
  });
});
