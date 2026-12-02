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
 */
export const VIDEO_ENCODING = {
  codecPreference: ['avc', 'vp9'],
  keyFrameIntervalSec: 1,
  defaultBitrate: 5_000_000,
  hardwareAcceleration: 'prefer-software',
  stallTimeoutMs: 15_000,
  cancelTimeoutMs: 3_000,
} as const;
