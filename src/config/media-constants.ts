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
 * - `keyFrameIntervalSec`: the LONGEST gap between two key frames (seek granularity of every exported video).
 *   Scene cuts add key frames on top (`key-frame-plan.ts`). 2″ = MEASURED (ADR-957 §3.13, 2026-12-03): same
 *   quality as 1″ (46.10 vs 46.06 dB PSNR) at −17% size; 0.5″ cost +36% for +0.26 dB. Meta Reels: closed GOP 2–5″.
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
  keyFrameIntervalSec: 2,
  defaultBitrate: 5_000_000,
  hardwareAcceleration: 'prefer-software',
  stallTimeoutMs: 15_000,
  cancelTimeoutMs: 3_000,
  containerOverhead: 1.05,
  projectVideoMaxBytes: 2048 * 1024 * 1024,
} as const;

/**
 * ADR-957 Μ9.2 · ADR-956 Δ5/Δ19/Δ39 — output profiles of the video composer (`src/lib/media/video-composer/`).
 *
 * The profile is the ONE place that says the frame geometry of a timeline: Reel/Short 9:16 1080×1920 (Δ5 · Δ39α),
 * long YouTube 16:9 1920×1080 (Δ39β), square 1:1 (Δ19). `fps` = the frame rate of the composed video.
 * The bitrate is NOT a profile field: it is DERIVED from the geometry by `VIDEO_BITRATE_LADDER` (ADR-957 §3.12),
 * so a profile that changes size or fps can never keep a stale rate. Platform limits (duration, size, codec,
 * safe zones) live in `@/config/video-platform-specs` — a profile is a frame, a platform is a destination.
 */
export const VIDEO_OUTPUT_PROFILES = {
  reel: { width: 1080, height: 1920, fps: 30 },
  short: { width: 1080, height: 1920, fps: 30 },
  long: { width: 1920, height: 1080, fps: 30 },
  square: { width: 1080, height: 1080, fps: 30 },
} as const;

/**
 * ADR-957 §3.18 · ADR-956 Δ13/Δ28/Δ36 — the ONE rule set for captions: how they are packed into events
 * (`captions/caption-chunks`), how long each event stays, how sidecar files (SRT/VTT) break lines, and what the
 * preflight reports.
 *
 * Read from Netflix's OWN Timed Text Style Guides (verified 2026-12-04):
 * - Greek guide (backlothelp.netflix.com/hc/en-us/articles/235511047): 17 characters/second (adult programs),
 *   42 characters per line;
 * - General Requirements (…/articles/215758617): at most 2 lines · 5/6 s minimum and 7 s maximum per event;
 * - FAQ (…/articles/115001352212): spaces and punctuation COUNT towards the reading speed.
 */
export const VIDEO_CAPTION_RULES = {
  readingCharsPerSec: 17,
  minEventSec: 5 / 6,
  maxEventSec: 7,
  maxCharsPerLine: 42,
  maxLines: 2,
} as const;

/**
 * ADR-957 §3.18 — the CSS width a video frame's SHORT side is judged at, when the preflight decides whether a text
 * layer is «large» in the sense of WCAG 2.2 §1.4.3 (18pt, or 14pt bold ⇒ 3:1; otherwise 4,5:1 — `WCAG_LARGE_TEXT`).
 *
 * A video frame has no CSS pixels; the WCAG thresholds are defined in them. 320 = the reflow width of WCAG §1.4.10,
 * i.e. the narrowest common phone — the CONSERVATIVE choice: the video shown smallest, its text smallest.
 * ⚠️ Raising it (e.g. 360) makes more text count as «large» ⇒ judged at 3:1 instead of 4,5:1 ⇒ LESS strict. Do not
 * relax it blind.
 */
export const VIDEO_TEXT_REFERENCE_CSS_PX = 320;

/**
 * ADR-957 §3.12 — the composed-video bitrate, read from YouTube's OFFICIAL SDR upload table
 * (support.google.com/youtube/answer/1722171, verified live 2026-12-03), VBR.
 *
 * - Rows are keyed by the SHORT side of the frame (a 1080×1920 reel is a «1080p» video, like 1920×1080).
 *   The first row whose `shortSide` ≥ the frame's short side wins; larger frames take the last row.
 * - `standardFps` = 24/25/30 · `highFps` = 48/50/60 (`highFpsFrom` is the first «high» rate).
 * - 2160p is a RANGE on the page (35–45 / 53–68 Mbps): the upper bound is kept — quality first.
 * - Only rows read on the page are listed; no row is interpolated.
 */
export const VIDEO_BITRATE_LADDER = {
  highFpsFrom: 48,
  rows: [
    { shortSide: 1080, standardFps: 8_000_000, highFps: 12_000_000 },
    { shortSide: 2160, standardFps: 45_000_000, highFps: 68_000_000 },
  ],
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

/**
 * ADR-957 §3.19 — the ONE audio output format of the composed video, read by the composer
 * (`src/lib/media/video-composer/audio/`) and probed by the shared encoder (`canEncodeAudioTrack`).
 *
 * AAC-LC 48 kHz stereo 128 kbps satisfies BOTH Meta targets at once: Instagram Graph API (AAC · ≤ 48 kHz ·
 * 1–2 channels) and Facebook Page Reels (AAC-LC · 48 kHz · stereo · ≥ 128 kbps) — `VIDEO_PLATFORM_SPECS[id].audio`.
 * Only AAC is encoded: a platform that wants AAC rejects anything else, and our own `inspectMp4` refuses non-`mp4a`.
 */
export const AUDIO_ENCODING = {
  codec: 'aac',
  sampleRate: 48_000,
  numberOfChannels: 2,
  bitrate: 128_000,
} as const;

/**
 * ADR-957 §3.19 — mix and loudness of the composed video.
 *
 * - Ducking = Audacity «Auto Duck» defaults (the only editor that publishes them, manual.audacityteam.org/man/
 *   auto_duck.html): −12 dB, outer fade down 0.5 s before the voice, outer fade up 0.5 s after, voice gaps under
 *   1 s stay ducked. SCHEDULED from the voice clips' windows, never detected from the signal (Μ4).
 * - Loudness target −14 LUFS / −1 dBTP (ITU BS.1770): the normalisation level of the big streaming players; NO social
 *   platform publishes an official value ⇒ the preflight only WARNS (Δ36).
 * - `loudnessToleranceLu`: |measured − target| above this ⇒ preflight warning.
 */
export const AUDIO_MIX = {
  musicGainDb: 0,
  musicFadeInSec: 0.5,
  musicFadeOutSec: 1.5,
  duckDb: -12,
  /** The panel's ducking levels (ADR-957 §3.19): gentle / normal (= Audacity Auto Duck default) / strong. */
  duckLevelsDb: { gentle: -6, normal: -12, strong: -18 },
  duckFadeDownSec: 0.5,
  duckFadeUpSec: 0.5,
  duckMaxPauseSec: 1,
  targetLufs: -14,
  truePeakCeilingDbtp: -1,
  loudnessToleranceLu: 1,
  /**
   * True-peak limiter (ADR-957 §3.19), used ONLY when gain alone cannot reach `targetLufs` under the ceiling — the
   * FFmpeg `loudnorm` linear → dynamic fallback. Attack (= look-ahead) 5 ms and release 100 ms are Spotify's
   * published limiter times; the ceiling is TRUE peak (Spotify's is sample peak). `maxReductionDb` caps how hard
   * it may work, so piano never pumps: past it the mix stays quieter and the preflight says why (`limitedBy`).
   */
  limiter: { lookaheadSec: 0.005, releaseSec: 0.1, maxReductionDb: 6 },
  /** At most this far under the target after limiting ⇒ one corrective pass (deterministic, never a loop). */
  limiterCorrectionLu: 0.1,
} as const;

/**
 * ADR-957 §3.25 — `fit: 'adaptive'` of the composed video: when is a crop acceptable, and how the blurred fill is
 * made. ⚠️ AGENT JUDGEMENT, NOT A MEASUREMENT: no published source fixes these numbers (CapCut, Clipchamp and
 * Instagram show the blurred fill but publish no threshold). Change them HERE only.
 *
 * - `minCoverKeptFraction`: the share of the picture `cover` keeps along the axis it cuts. At or above it ⇒ cover.
 *   0.7 lets a 4:3 photo fill 16:9 and 1:1 (keeps 75%), and sends a 3:4 portrait in 16:9 (42%) or a 3:2 landscape
 *   in 9:16 (37.5%) to the blurred fill.
 * - `blurLongSidePx`: the long side of the small canvas the fill is shrunk to; enlarging it back with smoothing IS
 *   the blur (no `ctx.filter`: not supported by every canvas the export runs on). Smaller = softer.
 * - `shade`: painted over the fill so the whole picture on top reads as the subject.
 */
export const VIDEO_ADAPTIVE_FIT = {
  minCoverKeptFraction: 0.7,
  blurLongSidePx: 48,
  shade: 'rgba(0, 0, 0, 0.35)',
} as const;
