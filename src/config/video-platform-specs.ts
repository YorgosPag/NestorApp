/**
 * ADR-957 §3.12 · ADR-956 Δ5/Δ36 — what each publishing platform ACCEPTS and what its UI COVERS.
 *
 * A profile (`VIDEO_OUTPUT_PROFILES`) is a frame; a platform is a destination. One 9:16 video goes to several
 * destinations, so these limits are checked per chosen destination (`@/lib/media/video-composer`), never baked
 * into a profile.
 *
 * EVERY number below was read from the platform's OWN page or OWN downloadable template on `verifiedOn`.
 * Third-party guides disagree with each other and were NOT used. `evidence` says how each value was obtained:
 * - `official-text`     — stated in words on the platform's page;
 * - `official-template` — measured from the platform's own template (its labelled pixel dimensions).
 *
 * Safe zones are WARNINGS (preflight Δ36 + preview overlay), never crops: platform UIs change, and a warning
 * that is slightly off costs nothing while a crop costs the content.
 *
 * Geometry is in fractions of the frame (0…1), like the timeline (`TimelineBox`).
 */

/** Codec ids as the platforms name them (a superset of what our encoder produces). */
export type PlatformVideoCodec = 'avc' | 'hevc' | 'vp8' | 'vp9' | 'av1';

export type PlatformEvidence = 'official-text' | 'official-template';

/** A rectangle in fractions of the frame: (0,0) top-left. */
export interface PlatformBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface PlatformSafeZone {
  /** Bands along each edge that the platform UI may cover (fractions of height / width). */
  readonly margins: { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number };
  /** Extra covered areas inside the margins (e.g. TikTok's action-button column). */
  readonly extraCovered: readonly PlatformBox[];
  /** Frame aspect the zone was defined for; other aspects are not checked against it. */
  readonly aspect: { readonly w: number; readonly h: number };
  readonly evidence: PlatformEvidence;
  readonly source: string;
}

/** Audio codec ids as the platforms name them. */
export type PlatformAudioCodec = 'aac';

/** ADR-957 §3.19 — what the platform's OWN page requires of the audio track. Absent ⇒ no stated requirement. */
export interface PlatformAudioSpec {
  readonly acceptedCodecs: readonly PlatformAudioCodec[];
  readonly maxSampleRate?: number;
  /** Exact required sample rate (Hz), when the page names one value instead of a ceiling. */
  readonly sampleRate?: number;
  readonly maxChannels?: number;
  readonly minChannels?: number;
  /** Lowest audio bitrate the platform asks for (bits/s). */
  readonly minBitrate?: number;
}

export interface VideoPlatformSpec {
  readonly minDurationSec?: number;
  readonly maxDurationSec?: number;
  readonly maxBytes?: number;
  /** Highest video bitrate the platform accepts (bits/s). */
  readonly maxBitrate?: number;
  readonly fpsRange?: { readonly min: number; readonly max: number };
  /** Absent ⇒ the platform names no codec restriction. */
  readonly acceptedCodecs?: readonly PlatformVideoCodec[];
  readonly audio?: PlatformAudioSpec;
  readonly safeZone: PlatformSafeZone;
  readonly sources: readonly string[];
  readonly verifiedOn: string;
}

const NINE_SIXTEEN = { w: 9, h: 16 } as const;

/**
 * Meta Ads Guide (Instagram Reels · Facebook Reels/Stories, ONE rule for every 9:16 placement):
 * «leave at least 14% of the top, 35% of the bottom and 6% of each side» free of text, logos and key elements.
 */
const META_SAFE_ZONE: PlatformSafeZone = {
  margins: { top: 0.14, bottom: 0.35, left: 0.06, right: 0.06 },
  extraCovered: [],
  aspect: NINE_SIXTEEN,
  evidence: 'official-text',
  source: 'https://www.facebook.com/business/ads-guide/update/video/instagram-reels',
};

export const VIDEO_PLATFORM_SPECS = {
  /**
   * YouTube Shorts — up to 3 minutes. Safe zone = Google Ads «Safe zones for vertical video ads on YouTube»
   * (labelled 1080×1920 reference): top 288 · bottom 672 · left 48 · right 192 px. YouTube publishes no
   * separate organic-Shorts zone; Google's own reference is the only first-party one.
   */
  'youtube-shorts': {
    maxDurationSec: 180,
    safeZone: {
      margins: { top: 288 / 1920, bottom: 672 / 1920, left: 48 / 1080, right: 192 / 1080 },
      extraCovered: [],
      aspect: NINE_SIXTEEN,
      evidence: 'official-template',
      source: 'https://support.google.com/google-ads/answer/9128498',
    },
    sources: [
      'https://support.google.com/youtube/answer/15424877',
      'https://support.google.com/google-ads/answer/9128498',
    ],
    verifiedOn: '2026-12-03',
  },
  /** Instagram Reels — Graph API «Reel Specifications»: 3 s–15 min · 300 MB · VBR ≤ 25 Mbps · 23–60 fps · H.264/HEVC. */
  'instagram-reels': {
    minDurationSec: 3,
    maxDurationSec: 900,
    maxBytes: 300_000_000,
    maxBitrate: 25_000_000,
    fpsRange: { min: 23, max: 60 },
    acceptedCodecs: ['avc', 'hevc'],
    /** Same page, verbatim: «Audio codec: AAC, 48khz sample rate maximum, 1 or 2 channels (mono or stereo)» · bitrate 128 kbps (read 2026-12-04). */
    audio: { acceptedCodecs: ['aac'], maxSampleRate: 48_000, minChannels: 1, maxChannels: 2, minBitrate: 128_000 },
    safeZone: META_SAFE_ZONE,
    sources: [
      'https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media',
      META_SAFE_ZONE.source,
    ],
    verifiedOn: '2026-12-03',
  },
  /** Facebook Reels (Page) — Reels Publishing API: 3–90 s · 24–60 fps · H.264/H.265 (VP9, AV1 also supported). */
  'facebook-reels': {
    minDurationSec: 3,
    maxDurationSec: 90,
    fpsRange: { min: 24, max: 60 },
    acceptedCodecs: ['avc', 'hevc', 'vp9', 'av1'],
    /** Same page, verbatim: «Audio bitrate – 128kbs+, Channels – Stereo, Codec – AAC Low Complexity, Sample rate – 48kHz» (read 2026-12-04). */
    audio: { acceptedCodecs: ['aac'], sampleRate: 48_000, minChannels: 2, maxChannels: 2, minBitrate: 128_000 },
    safeZone: META_SAFE_ZONE,
    sources: ['https://developers.facebook.com/docs/video-api/guides/reels-publishing', META_SAFE_ZONE.source],
    verifiedOn: '2026-12-03',
  },
  /**
   * TikTok — Content Posting API: 3 min for every creator (some accounts 5/10 min) · 4 GB · 23–60 fps ·
   * H.264/H.265/VP8/VP9. Safe zone MEASURED from TikTok's own In-Feed template (`Feed.png`, labelled 720×1280):
   * top 160 · bottom 440 · sides 80 px, PLUS the action-button column 120 px wide, from 560 px down, inside the
   * right margin — the safe area is NOT a rectangle. TikTok: the zone also depends on caption length.
   */
  tiktok: {
    maxDurationSec: 180,
    maxBytes: 4_000_000_000,
    fpsRange: { min: 23, max: 60 },
    acceptedCodecs: ['avc', 'hevc', 'vp8', 'vp9'],
    safeZone: {
      margins: { top: 160 / 1280, bottom: 440 / 1280, left: 80 / 720, right: 80 / 720 },
      extraCovered: [{ x: 520 / 720, y: 560 / 1280, w: 120 / 720, h: 720 / 1280 }],
      aspect: NINE_SIXTEEN,
      evidence: 'official-template',
      source: 'https://ads.tiktok.com/help/article/video-ads-specifications',
    },
    sources: [
      'https://developers.tiktok.com/doc/content-posting-api-media-transfer-guide',
      'https://ads.tiktok.com/help/article/video-ads-specifications',
    ],
    verifiedOn: '2026-12-03',
  },
} as const satisfies Record<string, VideoPlatformSpec>;

export type VideoPlatformId = keyof typeof VIDEO_PLATFORM_SPECS;

export const VIDEO_PLATFORM_IDS = Object.keys(VIDEO_PLATFORM_SPECS) as readonly VideoPlatformId[];
