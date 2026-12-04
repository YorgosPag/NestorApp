/**
 * ADR-957 Φ2 · ADR-956 Δ35 — the declarative timeline: the ONE source of truth of a composed video.
 *
 * Preview (Δ20α), MP4 export, every aspect ratio (Δ19) and every language come from this description.
 * It is plain, serialisable data (it is stored as the «recipe» of a video — ADR-956 Δ53) and carries no
 * functions, DOM objects or clocks: frame `t` is a function of the timeline and `t` alone (ADR-957 Μ4).
 *
 * Chapters exist from the first version (ADR-957 Μ9.1): a reel is a timeline with ONE chapter, so stored
 * videos never need a schema migration when long 16:9 videos arrive.
 *
 * Geometry is expressed in FRACTIONS of the frame (0…1), never pixels: the same timeline renders on every
 * profile (ADR-957 Μ9.2) and in a smaller preview canvas.
 *
 * User-facing text arrives here ALREADY resolved by the adapter that built the timeline (entity data or
 * `t(…)`); the composer never translates.
 *
 * @module lib/media/video-composer/timeline-types
 */

import type { VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';

/** Version of the stored shape. Bump ⇒ write a reader for the previous one (tolerant reader). */
export const TIMELINE_SCHEMA_VERSION = 1;

export type VideoOutputProfileId = keyof typeof VIDEO_OUTPUT_PROFILES;

/** A rectangle in fractions of the frame: (0,0) top-left, (1,1) bottom-right. */
export interface TimelineBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Easing curves a timeline may name — each maps to ONE function in `@/lib/motion/easing`. */
export type TimelineEasing = 'linear' | 'easeInCubic' | 'easeOutCubic' | 'easeInOutCubic';

export type LayerTransitionKind = 'fade' | 'slide-up' | 'slide-left' | 'scale';

/** Entry or exit motion of a layer. */
export interface LayerTransition {
  readonly kind: LayerTransitionKind;
  readonly durationSec: number;
  /** Absent ⇒ `easeOutCubic` on entry, `easeInCubic` on exit. */
  readonly easing?: TimelineEasing;
}

interface TimelineLayerBase {
  /** Stable id inside its scene (preview selection, diffing). */
  readonly id: string;
  readonly box: TimelineBox;
  /** Seconds from the start of the scene; absent ⇒ 0. */
  readonly startSec?: number;
  /** Seconds from the start of the scene; absent ⇒ end of the scene. */
  readonly endSec?: number;
  readonly enter?: LayerTransition;
  readonly exit?: LayerTransition;
}

export type TimelineTextAlign = 'start' | 'center' | 'end';
export type TimelineVerticalAlign = 'top' | 'middle' | 'bottom';

export interface TimelineTextLayer extends TimelineLayerBase {
  readonly kind: 'text';
  /** Final text, already in the language of the video. `\n` = hard line break. */
  readonly text: string;
  /** Font size as a fraction of the frame HEIGHT (so 9:16 and 16:9 keep proportion). */
  readonly fontSize: number;
  readonly fontWeight: 400 | 500 | 600 | 700 | 800;
  /** Any CSS colour (brand colours come from `company-branding-resolver`, ADR-956 Δ16). */
  readonly color: string;
  readonly align: TimelineTextAlign;
  readonly verticalAlign: TimelineVerticalAlign;
  /** Line height as a multiple of the font size; absent ⇒ 1.25. */
  readonly lineHeight?: number;
  /**
   * ADR-957 §3.18 — `'caption'`: the text is part of the message read (later spoken) over the video, not a title.
   * Caption layers become the cues of the sidecar files (SRT/VTT) with EXACTLY their on-screen window, and the
   * preflight checks their reading speed. Absent ⇒ a title (name, phone, website): on screen, never in the files.
   */
  readonly role?: 'caption';
}

export type TimelineImageFit = 'cover' | 'contain';

export interface TimelineImageLayer extends TimelineLayerBase {
  readonly kind: 'image';
  /** Key into the asset map the caller pre-loads (`collectTimelineAssetIds`). */
  readonly assetId: string;
  readonly fit: TimelineImageFit;
  /** Corner radius as a fraction of the shorter box side (0 … 0.5). */
  readonly cornerRadius?: number;
}

export interface TimelineRectLayer extends TimelineLayerBase {
  readonly kind: 'rect';
  readonly fill: string;
  readonly cornerRadius?: number;
}

export type TimelineLayer = TimelineTextLayer | TimelineImageLayer | TimelineRectLayer;

export type TimelineBackground =
  | { readonly kind: 'color'; readonly color: string }
  | { readonly kind: 'image'; readonly assetId: string; readonly fit: TimelineImageFit };

export interface TimelineScene {
  readonly id: string;
  readonly durationSec: number;
  readonly background: TimelineBackground;
  /** Painted in array order: later = on top. */
  readonly layers: readonly TimelineLayer[];
}

export interface TimelineChapter {
  readonly id: string;
  /** Becomes a YouTube chapter title (ADR-957 Μ9.5). */
  readonly title: string;
  readonly scenes: readonly TimelineScene[];
}

/**
 * ADR-957 §3.19 — the music bed: ONE track under the whole video, looped if shorter, faded in/out, ducked under
 * the voice (Audacity Auto Duck · Premiere/CapCut «ducking»). Defaults live in `AUDIO_MIX`.
 */
export interface TimelineMusicBed {
  /** Key into the audio asset map (a `music-assets` registry id, resolved to a URL by the caller). */
  readonly assetId: string;
  /** Bed level before ducking, dB (≤ 0). Absent ⇒ `AUDIO_MIX.musicGainDb`. */
  readonly gainDb?: number;
  /** Absent ⇒ `AUDIO_MIX.musicFadeInSec` / `musicFadeOutSec`. */
  readonly fadeInSec?: number;
  readonly fadeOutSec?: number;
  /** Repeat the track when it is shorter than the video. Absent ⇒ true. */
  readonly loop?: boolean;
}

/**
 * ADR-957 §3.19 — a voice clip (narration · voice-over, ADR-956 Δ24/Δ27) on the VIDEO clock. A voice clip DUCKS
 * the music. The voice itself (TTS / clone, Δ27/Ε15) is out of scope: only its place in the mix is defined here.
 */
export interface TimelineVoiceClip {
  readonly id: string;
  readonly assetId: string;
  /** Seconds on the VIDEO clock where the clip starts. */
  readonly startSec: number;
  /** Seconds into the source to start from. Absent ⇒ 0. */
  readonly offsetSec?: number;
  /** Absent ⇒ until the end of the source (or the video). */
  readonly durationSec?: number;
  /** dB. Absent ⇒ 0. */
  readonly gainDb?: number;
}

/**
 * ADR-957 §3.19 — the audio of the video, two buses (music · voice). Plain data like the rest of the timeline: the
 * mix is a function of this description and the decoded buffers alone (Μ4).
 */
/** How far the music dips under the voice (`AUDIO_MIX.duckLevelsDb`); `off` ⇒ it never dips. */
export type TimelineDuckingLevel = 'off' | 'gentle' | 'normal' | 'strong';

export interface TimelineAudio {
  readonly music?: TimelineMusicBed;
  readonly voice?: readonly TimelineVoiceClip[];
  /** Absent ⇒ `AUDIO_MIX.duckDb` (= `normal`). Optional ⇒ stored timelines stay valid (no schema bump). */
  readonly ducking?: TimelineDuckingLevel;
}

export interface VideoTimeline {
  readonly schemaVersion: typeof TIMELINE_SCHEMA_VERSION;
  readonly profile: VideoOutputProfileId;
  /** CSS font family used by every text layer. */
  readonly fontFamily: string;
  readonly chapters: readonly TimelineChapter[];
  /** ADR-957 §3.19 — absent ⇒ a silent video. Optional ⇒ stored v1 timelines stay valid (no schema bump). */
  readonly audio?: TimelineAudio;
}

/** A pre-loaded, decoded image the renderer may draw synchronously. */
export interface TimelineImage {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
}

/** Assets by `assetId`. Rendering is synchronous and deterministic ⇒ everything is loaded beforehand. */
export type TimelineAssets = ReadonlyMap<string, TimelineImage>;

/** ADR-957 §3.19 — decoded audio by `assetId`. The mix is offline and deterministic ⇒ everything is decoded beforehand. */
export type TimelineAudioAssets = ReadonlyMap<string, AudioBuffer>;

/** 2D context the renderer paints on: on-screen preview or off-screen export. */
export type TimelineCanvasContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
