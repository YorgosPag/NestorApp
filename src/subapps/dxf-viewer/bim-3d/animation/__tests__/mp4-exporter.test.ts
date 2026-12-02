/**
 * ADR-366 §C.1.c — MP4Exporter tests (input validation + codec detection).
 *
 * Note: full encoder loop testing requires real WebCodecs + GPU context,
 * which is out of scope for jest/jsdom. These tests cover the parts that
 * are pure / mockable: feature detection, codec selection, early-exit
 * validation, and the AbortSignal contract.
 *
 * ADR-957 Φ1: detection runs through the shared encoder (`@/lib/media/video-encoding`, Mediabunny).
 * Mediabunny memoises `canEncodeVideo` per config for the module's lifetime ⇒ every test loads a
 * FRESH module graph (`jest.resetModules`), otherwise the first test's answer leaks into the next.
 */

import type { InterpolatedFrame } from '../animation-types';

interface MockGlobal {
  VideoEncoder?: unknown;
  VideoFrame?: unknown;
}

function getGlobal(): MockGlobal {
  return globalThis as unknown as MockGlobal;
}

async function loadExporter(): Promise<typeof import('../MP4Exporter')> {
  return import('../MP4Exporter');
}

beforeEach(() => {
  jest.resetModules();
});

describe('detectSupportedCodec', () => {
  const original = getGlobal().VideoEncoder;

  afterEach(() => {
    getGlobal().VideoEncoder = original;
  });

  it('throws when WebCodecs API is absent', async () => {
    getGlobal().VideoEncoder = undefined;
    const { detectSupportedCodec } = await loadExporter();
    await expect(detectSupportedCodec()).rejects.toMatchObject({ code: 'webcodecs-unavailable' });
  });

  it("returns 'h264' when H.264 is supported", async () => {
    getGlobal().VideoEncoder = {
      isConfigSupported: jest.fn(async (cfg: { codec: string }) => ({
        supported: cfg.codec.startsWith('avc1'),
        config: cfg,
      })),
    };
    const { detectSupportedCodec } = await loadExporter();
    await expect(detectSupportedCodec()).resolves.toBe('h264');
  });

  it("falls back to 'vp9' when H.264 is rejected", async () => {
    getGlobal().VideoEncoder = {
      isConfigSupported: jest.fn(async (cfg: { codec: string }) => ({
        supported: cfg.codec.startsWith('vp09'),
        config: cfg,
      })),
    };
    const { detectSupportedCodec } = await loadExporter();
    await expect(detectSupportedCodec()).resolves.toBe('vp9');
  });

  it('throws when neither codec is supported', async () => {
    getGlobal().VideoEncoder = {
      isConfigSupported: jest.fn(async () => ({ supported: false })),
    };
    const { detectSupportedCodec } = await loadExporter();
    await expect(detectSupportedCodec()).rejects.toMatchObject({ code: 'no-encodable-codec' });
  });

  it('probes the geometry it is given (ADR-957 Μ3)', async () => {
    const isConfigSupported = jest.fn(async (cfg: { codec: string }) => ({ supported: true, config: cfg }));
    getGlobal().VideoEncoder = { isConfigSupported };
    const { detectSupportedCodec } = await loadExporter();
    await detectSupportedCodec({ width: 1080, height: 1920, fps: 30 });
    expect(isConfigSupported).toHaveBeenCalledWith(expect.objectContaining({ width: 1080, height: 1920 }));
  });
});

describe('exportAnimationMP4 — input validation', () => {
  const original = getGlobal().VideoEncoder;

  beforeEach(() => {
    getGlobal().VideoEncoder = function MockEncoder(): void { /* noop */ };
  });

  afterEach(() => {
    getGlobal().VideoEncoder = original;
  });

  it('throws when frames array is empty', async () => {
    const { exportAnimationMP4 } = await loadExporter();
    await expect(
      exportAnimationMP4({
        scene: {} as never,
        frames: [],
        fps: 30,
        width: 1920,
        height: 1080,
        codec: 'h264',
      }),
    ).rejects.toThrow(/frames array is empty/);
  });

  it('throws when WebCodecs is absent', async () => {
    getGlobal().VideoEncoder = undefined;
    const frame: InterpolatedFrame = {
      position: { x: 0, y: 0, z: 0 },
      target: { x: 1, y: 0, z: 0 },
      fov: 50,
      timeSec: 0,
    };
    const { exportAnimationMP4 } = await loadExporter();
    await expect(
      exportAnimationMP4({
        scene: {} as never,
        frames: [frame],
        fps: 30,
        width: 1920,
        height: 1080,
        codec: 'h264',
      }),
    ).rejects.toMatchObject({ code: 'webcodecs-unavailable' });
  });
});
