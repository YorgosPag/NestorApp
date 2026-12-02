// Centralized media constants (avatars, placeholders, etc.)

export const DEFAULT_AVATAR_PLACEHOLDER_URL = 'https://placehold.co/40x40.png';

export const getAvatarPlaceholderUrl = (initials: string) => {
  const safeInitials = encodeURIComponent(initials);
  return `${DEFAULT_AVATAR_PLACEHOLDER_URL}?text=${safeInitials}`;
};

/**
 * ADR-957 Μ3 — video encoding SSoT, read by the shared encoder (`src/lib/media/video-encoding/`).
 *
 * - `codecPreference`: Μ10 — H.264 first, VP9 fallback inside the same `.mp4`. Mediabunny codec ids.
 * - `keyFrameIntervalSec`: one key frame per second (seek granularity of every exported video).
 * - `defaultBitrate`: the single rate the 3D export (ADR-366 C.1.c) has always used. The per-profile
 *   rates of Μ9 (Reel · Short · Long 16:9) are NOT decided yet and land with Φ2.
 * - `hardwareAcceleration`: the MEASURED working pair with CPU-readback frames (ADR-957 §3.1) — a GPU-backed
 *   frame froze the encoder with no error on a weak GPU (AMD HD 5450) and killed WebGL.
 * - `stallTimeoutMs`: watchdog — no encoder step (start · add · finalize) may wait longer. A stalled
 *   `VideoEncoder` never errors (state stays `configured`), only a deadline catches it. The first `add`
 *   includes encoder initialisation on a slow machine, hence the generous value.
 * - `cancelTimeoutMs`: releasing a stalled encoder must not block the caller either.
 * - `containerOverhead`: MP4 boxes + key-frame spikes above the nominal rate — the margin of
 *   `estimateEncodedBytes` (ADR-957 §3.7). An estimate, never a promise: the real size is checked again.
 * - `projectVideoMaxBytes`: the ceiling of a project video (ADR-957 §3.7) — **equal** to the
 *   `isProjectVideoUpload()` leg of `storage.rules` (anchor `project-video-storage-ceiling.test.ts`).
 *   A safety ceiling, not a product limit (Autodesk Docs / Google Drive: 5 TB per file — the real
 *   control there is the organisation quota): a browser render holds the whole MP4 as one Blob,
 *   so what it can hold is the bound; longer renders belong to the server queue (Δ38).
 */
export const VIDEO_ENCODING = {
  codecPreference: ['avc', 'vp9'],
  keyFrameIntervalSec: 1,
  defaultBitrate: 5_000_000,
  hardwareAcceleration: 'prefer-software',
  stallTimeoutMs: 15_000,
  cancelTimeoutMs: 3_000,
  containerOverhead: 1.05,
  projectVideoMaxBytes: 2048 * 1024 * 1024,
} as const;

/**
 * ADR-366 C.1 · ADR-957 §3.10 — the still (image) render of the 3D path tracer, saved as a project file.
 *
 * - `projectStillMaxBytes`: the ceiling of a project render image — **equal** to the
 *   `isProjectRenderStillUpload()` leg of `storage.rules` (anchor `project-render-still-storage-ceiling.test.ts`).
 *   Derived from the largest image the dialog can ask for, not chosen: 16384 × 16384 RGBA = 1 GiB raw, and a PNG
 *   of noisy photoreal content can exceed its raw size (filter byte per row + deflate blocks). The general 50 MB
 *   ceiling cut an 8K PNG — the render was lost to "upload failed". A safety ceiling, not a product limit.
 */
export const RENDER_STILL = {
  projectStillMaxBytes: 2048 * 1024 * 1024,
} as const;
