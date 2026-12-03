/** ADR-957 §3.13 — PSNR / SSIM on luma (x264 / FFmpeg definitions). */

import { lumaPlane, meanSquaredError, psnr, ssim, ssimDb } from '../image-quality-metrics';

function plane(width: number, height: number, at: (x: number, y: number) => number): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = at(x, y);
  return out;
}

const W = 32;
const H = 24;
const texture = plane(W, H, (x, y) => (x * 37 + y * 91) % 256);

describe('image quality metrics (ADR-957 §3.13)', () => {
  it('BT.709 luma: white 255, black 0, pure green weighs most', () => {
    const rgba = [255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 0, 255, 255, 0, 0, 255];
    const y = lumaPlane(rgba, 4, 1);
    expect(y[0]).toBeCloseTo(255, 4);
    expect(y[1]).toBe(0);
    expect(y[2]).toBeCloseTo(0.7152 * 255, 4);
    expect(y[2]).toBeGreaterThan(y[3]);
  });

  it('identical planes: MSE 0, PSNR ∞, SSIM 1', () => {
    expect(meanSquaredError(texture, texture)).toBe(0);
    expect(psnr(texture, texture)).toBe(Infinity);
    expect(ssim(texture, texture, W, H)).toBeCloseTo(1, 10);
    expect(ssimDb(1)).toBe(Infinity);
  });

  it('PSNR of a uniform error of 1 level = 20·log10(255) ≈ 48.13 dB', () => {
    const shifted = texture.map((v) => v + 1);
    expect(psnr(texture, shifted)).toBeCloseTo(20 * Math.log10(255), 6);
  });

  it('more noise ⇒ lower PSNR and lower SSIM (monotone)', () => {
    const noise = (amp: number) => texture.map((v, i) => v + (((i * 7919) % 13) - 6) * amp);
    expect(psnr(texture, noise(1))).toBeGreaterThan(psnr(texture, noise(3)));
    expect(ssim(texture, noise(1), W, H)).toBeGreaterThan(ssim(texture, noise(3), W, H));
  });

  it('SSIM sees structure, not just error: a flat image vs a texture of the same mean scores near 0', () => {
    const mean = texture.reduce((s, v) => s + v, 0) / texture.length;
    const flat = texture.map(() => mean);
    expect(ssim(texture, flat, W, H)).toBeLessThan(0.1);
  });

  it('SSIM dB is the x264 scale: 0.99 ⇒ 20 dB', () => {
    expect(ssimDb(0.99)).toBeCloseTo(20, 6);
  });

  it('refuses planes of different size and images under 8×8', () => {
    expect(() => psnr(texture, texture.subarray(1))).toThrow(RangeError);
    expect(() => ssim(new Float32Array(16), new Float32Array(16), 4, 4)).toThrow(RangeError);
  });
});
