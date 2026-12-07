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
import type { VideoFontId } from '@/config/video-fonts';
import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import type { MascotCharacterId } from './mascot/mascot-characters';
import type { MascotSpeechCue } from './mascot/mascot-pose';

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

/**
 * ADR-957 §3.21 — how one scene gives way to the next (Clipchamp · iMovie · CapCut vocabulary). A SEPARATE kind from
 * `LayerTransitionKind`: a layer moves inside its scene, a scene transition composites two whole scenes.
 */
export type SceneTransitionKind = 'cut' | 'crossfade' | 'dip-black' | 'dip-white' | 'wipe' | 'slide' | 'zoom';

/** A scene transition. Plain JSON ⇒ it travels into a stored recipe unchanged. */
export interface SceneTransition {
  readonly kind: SceneTransitionKind;
  /** Requested seconds; the engine limits it to the shorter neighbour (`effectiveTransitionSec`). */
  readonly durationSec: number;
  /** Absent ⇒ `easeInOutCubic`. */
  readonly easing?: TimelineEasing;
}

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
  /**
   * ADR-957 §3.30 (Φ3) — turn about the box centre, in DEGREES, positive = clockwise on screen (Lottie `r`, CSS
   * `rotate()`), in `(-180, 180]` (Figma's range); absent ⇒ 0. `box` stays the UNturned box — the turn is applied
   * on top of it (painter, hit test, safe zones), never baked into x/y/w/h.
   */
  readonly rotation?: number;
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
  /**
   * ADR-957 §3.26 — the typeface of THIS layer, by id of the ONE registry (`@/config/video-fonts`). Absent ⇒ the
   * timeline's `fontFamily` ⇒ exactly the frame painted before per-layer fonts existed (no schema bump).
   * The painter asks `resolveLayerFontFamily` — never this field directly.
   */
  readonly fontId?: VideoFontId;
}

/**
 * How a picture fills its box: `cover` = fill and crop · `contain` = whole, letterboxed · `adaptive` (ADR-957 §3.25)
 * = `cover` when the crop keeps enough of the picture, otherwise the whole picture over a blurred, shaded fill of
 * itself. `adaptive` is decided by the PAINTER from the decoded image's real size, never by the adapter.
 */
export type TimelineImageFit = 'cover' | 'contain' | 'adaptive';

export interface TimelineImageLayer extends TimelineLayerBase {
  readonly kind: 'image';
  /** Key into the asset map the caller pre-loads (`collectTimelineAssetIds`). */
  readonly assetId: string;
  readonly fit: TimelineImageFit;
  /**
   * ADR-957 §3.25 · ADR-880 — the point of the picture a crop keeps in view (the ONE `PhotoFocalPoint`).
   * Absent ⇒ the centre ⇒ exactly the frame painted before focal points existed.
   */
  readonly focalPoint?: PhotoFocalPoint;
  /** Corner radius as a fraction of the shorter box side (0 … 0.5). */
  readonly cornerRadius?: number;
}

export interface TimelineRectLayer extends TimelineLayerBase {
  readonly kind: 'rect';
  readonly fill: string;
  readonly cornerRadius?: number;
}

/** ADR-956 Δ16 · Δ42β — the two colours a mascot wears (any CSS colour; the shade of `primary` needs a hex). */
export interface MascotPalette {
  readonly primary: string;
  readonly secondary: string;
}

/**
 * ADR-957 §3.32 · ADR-956 Ε5 · Δ42 — a presenter drawn by code (a character of the closed vocabulary
 * `mascot/mascot-characters`, e.g. the flat owl of Nestor), fitted whole into `box` and animated by a pure function of
 * time (`mascot/mascot-pose`): breath, blink, gaze, greeting, and a mouth that follows `speech`. No assets to load.
 */
export interface TimelineMascotLayer extends TimelineLayerBase {
  readonly kind: 'mascot';
  readonly character: MascotCharacterId;
  readonly palette: MascotPalette;
  /** What the mascot says, in seconds of the SCENE; absent ⇒ silent (mouth at rest). */
  readonly speech?: readonly MascotSpeechCue[];
}

export type TimelineLayer = TimelineTextLayer | TimelineImageLayer | TimelineRectLayer | TimelineMascotLayer;

export type TimelineBackground =
  | { readonly kind: 'color'; readonly color: string }
  /**
   * ADR-957 §3.32 · ADR-956 Ε5 (α2) — white drawing paper with a faint engineer's grid in `tint` and a tinted floor
   * band under the mascot's plinth. Painted, no asset.
   */
  | { readonly kind: 'drafting-paper'; readonly tint: string }
  | {
    readonly kind: 'image';
    readonly assetId: string;
    readonly fit: TimelineImageFit;
    /** ADR-957 §3.25 — as `TimelineImageLayer.focalPoint`. */
    readonly focalPoint?: PhotoFocalPoint;
  };

/**
 * ADR-957 §3.34 — WHAT a scene is, for the edits bound to it (Κ5):
 * - `content` — the scene IS its picture: a gallery photo. Reorder the photos ⇒ its edits follow the photo.
 * - `slot` — the scene is a ROLE of the template (the intro): its picture is replaceable content in it, as a Canva frame
 *   or a CapCut replaceable clip. A new cover ⇒ the edits stay with the role, never with the old picture.
 */
export type SceneIdentity = 'content' | 'slot';

export interface TimelineScene {
  readonly id: string;
  readonly durationSec: number;
  readonly background: TimelineBackground;
  /** ADR-957 §3.34 — absent ⇒ `content` (the scene is its picture). */
  readonly identity?: SceneIdentity;
  /** Painted in array order: later = on top. */
  readonly layers: readonly TimelineLayer[];
  /**
   * ADR-957 §3.21 — how the picture changes INTO this scene from the previous one. Absent (or `cut`) ⇒ a hard cut.
   * Ignored on the first scene of the video. Centred on the cut, so it never changes the video's length.
   */
  readonly transitionIn?: SceneTransition;
}

export interface TimelineChapter {
  readonly id: string;
  /** Becomes a YouTube chapter title (ADR-957 Μ9.5). */
  readonly title: string;
  readonly scenes: readonly TimelineScene[];
}

/**
 * ADR-957 §3.19 — a piece of a source placed on the VIDEO clock: the ONE shape of every audio clip (music · voice).
 * Plain JSON (numbers and strings only) ⇒ it travels into a stored recipe unchanged.
 */
export interface TimelineAudioClip {
  readonly id: string;
  /** Key into the audio asset map (a `music-assets` registry id for music, resolved to a URL by the caller). */
  readonly assetId: string;
  /** Seconds on the VIDEO clock where the clip starts. */
  readonly startSec: number;
  /** Seconds into the source to start from (trimmed head). Absent ⇒ 0. */
  readonly offsetSec?: number;
  /** Absent ⇒ as long as it can run: to the end of the video, and for a non-looping clip also of its source. */
  readonly durationSec?: number;
  /** Clip level, dB (≤ 0). Absent ⇒ the bus default (voice 0 · music `AUDIO_MIX.musicGainDb`). */
  readonly gainDb?: number;
}

/**
 * ADR-957 §3.19 — a music clip on the ONE music lane (Clipchamp · iMovie background music): placed, trimmed, faded,
 * looped if its source is shorter, and ducked under the voice (Audacity Auto Duck · Premiere/CapCut «ducking»).
 * Clips of the lane do not overlap — the lane's owner keeps each inside its neighbours; a gap is silence.
 * Defaults live in `AUDIO_MIX`.
 */
export interface TimelineMusicClip extends TimelineAudioClip {
  /** Absent ⇒ `AUDIO_MIX.musicFadeInSec` / `musicFadeOutSec`. */
  readonly fadeInSec?: number;
  readonly fadeOutSec?: number;
  /** Repeat the source when it is shorter than the clip. Absent ⇒ true. */
  readonly loop?: boolean;
}

/**
 * ADR-957 §3.19 — a voice clip (narration · voice-over, ADR-956 Δ24/Δ27). A voice clip DUCKS the music. The voice
 * itself (TTS / clone, Δ27/Ε15) is out of scope: only its place in the mix is defined here.
 */
export type TimelineVoiceClip = TimelineAudioClip;

/**
 * ADR-957 §3.19 — the audio of the video, two buses (music · voice). Plain data like the rest of the timeline: the
 * mix is a function of this description and the decoded buffers alone (Μ4).
 */
/** How far the music dips under the voice (`AUDIO_MIX.duckLevelsDb`); `off` ⇒ it never dips. */
export type TimelineDuckingLevel = 'off' | 'gentle' | 'normal' | 'strong';

export interface TimelineAudio {
  /** The music lane, in time order. Absent or empty ⇒ no music. */
  readonly musicClips?: readonly TimelineMusicClip[];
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
