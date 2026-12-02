/**
 * @jest-environment node
 *
 * ADR-957 §3.7 — εκτίμηση μεγέθους εξόδου πριν την απόδοση.
 */

import { VIDEO_ENCODING } from '@/config/media-constants';
import { estimateEncodedBytes } from '../estimate-output-bytes';

describe('estimateEncodedBytes', () => {
  it('ρυθμός / 8 × διάρκεια × περιθώριο περιέκτη', () => {
    // 240 καρέ @ 30 fps = 8 s · 5 Mbit/s ⇒ 5 MB · ×1,05
    expect(estimateEncodedBytes({ frameCount: 240, fps: 30, bitrate: 5_000_000 }))
      .toBe(Math.ceil(625_000 * 8 * VIDEO_ENCODING.containerOverhead));
  });

  it('χωρίς ρητό ρυθμό ⇒ ο ρυθμός του κοινού κωδικοποιητή', () => {
    expect(estimateEncodedBytes({ frameCount: 30, fps: 30 }))
      .toBe(Math.ceil((VIDEO_ENCODING.defaultBitrate / 8) * VIDEO_ENCODING.containerOverhead));
  });

  it.each([
    [0, 30],
    [-5, 30],
    [240, 0],
    [240, -1],
    [Number.NaN, 30],
  ])('άκυρη είσοδο (καρέ %p · fps %p) ⇒ 0', (frameCount, fps) => {
    expect(estimateEncodedBytes({ frameCount, fps })).toBe(0);
  });

  it('🔑 μια απόδοση 1080p ~53′ ξεπερνά το ταβάνι του βίντεο έργου, μια 10′ όχι', () => {
    const fps = 30;
    expect(estimateEncodedBytes({ frameCount: 10 * 60 * fps, fps })).toBeLessThan(VIDEO_ENCODING.projectVideoMaxBytes);
    expect(estimateEncodedBytes({ frameCount: 60 * 60 * fps, fps })).toBeGreaterThan(VIDEO_ENCODING.projectVideoMaxBytes);
  });
});
