/**
 * ADR-957 §3.13 — objective picture-quality metrics: PSNR and SSIM on LUMA, the two numbers every encoder
 * comparison reports (x264 `--psnr --ssim`, FFmpeg `psnr`/`ssim` filters).
 *
 * - Luma = BT.709 Y′ from gamma-encoded RGB (the matrix of HD video). Both sides of a comparison go through the
 *   SAME conversion, so a colour-matrix difference of the decoder cancels out of the comparison.
 * - SSIM follows x264/FFmpeg exactly: 4×4 block sums, overlapping 8×8 windows on a 4-pixel stride, the
 *   constants of Wang et al. 2004 (K1 = 0.01, K2 = 0.03, L = 255). The numbers are comparable with FFmpeg's.
 * - PSNR from the mean squared error; identical images ⇒ `Infinity`.
 *
 * Pure functions, no DOM: unit-tested in jest, run in the browser harness.
 *
 * @module lib/media/image-quality-metrics
 */

const LUMA_R = 0.2126;
const LUMA_G = 0.7152;
const LUMA_B = 0.0722;
const PEAK = 255;
const SSIM_C1 = (0.01 * PEAK) ** 2 * 64;
const SSIM_C2 = (0.03 * PEAK) ** 2 * 64 * 63;

/** BT.709 luma plane of an RGBA buffer (alpha ignored). */
export function lumaPlane(rgba: ArrayLike<number>, width: number, height: number): Float32Array {
  const luma = new Float32Array(width * height);
  for (let p = 0, i = 0; p < luma.length; p++, i += 4) {
    luma[p] = LUMA_R * rgba[i] + LUMA_G * rgba[i + 1] + LUMA_B * rgba[i + 2];
  }
  return luma;
}

function assertSameSize(a: ArrayLike<number>, b: ArrayLike<number>): void {
  if (a.length !== b.length) throw new RangeError('image-quality-metrics: planes differ in size');
}

export function meanSquaredError(a: ArrayLike<number>, b: ArrayLike<number>): number {
  assertSameSize(a, b);
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return sum / a.length;
}

/** PSNR in dB of two 8-bit planes. */
export function psnr(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const mse = meanSquaredError(a, b);
  return mse === 0 ? Infinity : 10 * Math.log10((PEAK * PEAK) / mse);
}

interface BlockSums {
  readonly cols: number;
  readonly rows: number;
  /** Per 4×4 block: Σa, Σb, Σ(a²+b²), Σab — interleaved. */
  readonly sums: Float64Array;
}

function blockSums(a: ArrayLike<number>, b: ArrayLike<number>, width: number, height: number): BlockSums {
  const cols = Math.floor(width / 4);
  const rows = Math.floor(height / 4);
  const sums = new Float64Array(cols * rows * 4);
  for (let y = 0; y < rows * 4; y++) {
    const rowBase = Math.floor(y / 4) * cols;
    for (let x = 0; x < cols * 4; x++) {
      const va = a[y * width + x];
      const vb = b[y * width + x];
      const k = (rowBase + Math.floor(x / 4)) * 4;
      sums[k] += va;
      sums[k + 1] += vb;
      sums[k + 2] += va * va + vb * vb;
      sums[k + 3] += va * vb;
    }
  }
  return { cols, rows, sums };
}

function windowSsim(s1: number, s2: number, ss: number, s12: number): number {
  const vars = ss * 64 - s1 * s1 - s2 * s2;
  const covar = s12 * 64 - s1 * s2;
  return ((2 * s1 * s2 + SSIM_C1) * (2 * covar + SSIM_C2)) / ((s1 * s1 + s2 * s2 + SSIM_C1) * (vars + SSIM_C2));
}

/** Mean SSIM (0 … 1) of two 8-bit planes of `width × height`. Needs at least 8×8 pixels. */
export function ssim(a: ArrayLike<number>, b: ArrayLike<number>, width: number, height: number): number {
  assertSameSize(a, b);
  const { cols, rows, sums } = blockSums(a, b, width, height);
  if (cols < 2 || rows < 2) throw new RangeError('image-quality-metrics: SSIM needs at least 8×8 pixels');
  // A window = 2×2 blocks. Allocation-free: ~130 000 windows per 1080×1920 frame.
  const windowSum = (k: number, c: number): number =>
    sums[k * 4 + c] + sums[(k + 1) * 4 + c] + sums[(k + cols) * 4 + c] + sums[(k + cols + 1) * 4 + c];
  let total = 0;
  for (let by = 0; by < rows - 1; by++) {
    for (let bx = 0; bx < cols - 1; bx++) {
      const k = by * cols + bx;
      total += windowSsim(windowSum(k, 0), windowSum(k, 1), windowSum(k, 2), windowSum(k, 3));
    }
  }
  return total / ((cols - 1) * (rows - 1));
}

/**
 * ADR-957 §3.16 — **sharpness** of one luma plane: the variance of its 4-neighbour Laplacian (Pech-Pacheco et al.
 * 2000, the usual no-reference focus measure). Edges and texture raise it; blur, fades and flat plates lower it.
 * Only interior pixels are used (the border has no full neighbourhood). Comparable between planes of the SAME size.
 */
export function laplacianVariance(luma: ArrayLike<number>, width: number, height: number): number {
  if (luma.length !== width * height) throw new RangeError('image-quality-metrics: plane does not match its size');
  if (width < 3 || height < 3) throw new RangeError('image-quality-metrics: sharpness needs at least 3×3 pixels');
  let sum = 0;
  let sumSq = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const lap = luma[p - 1] + luma[p + 1] + luma[p - width] + luma[p + width] - 4 * luma[p];
      sum += lap;
      sumSq += lap * lap;
    }
  }
  const n = (width - 2) * (height - 2);
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/** SSIM as decibels, `-10·log10(1 − SSIM)` — the x264 scale, where small SSIM gaps near 1 become readable. */
export function ssimDb(value: number): number {
  return value >= 1 ? Infinity : -10 * Math.log10(1 - value);
}
