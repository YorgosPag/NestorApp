/**
 * ADR-957 §3.18 — «διαβάζεται αυτό το κείμενο πάνω σε ό,τι βρίσκεται από κάτω του;» Ο έλεγχος αντίθεσης κειμένου του
 * ΕΝΑ προελέγχου (`videoPreflight`, kind `text-contrast`). Καθαρό: τα εικονοστοιχεία τα ζωγραφίζει ο καλών
 * (`useTextContrastProbe` → `sampleTimelineFrame`, ο ΕΝΑΣ ζωγράφος) και τα δίνει εδώ.
 *
 * 1. **ΠΟΙΟ**: κάθε στρώμα κειμένου που λέει κάτι (`textContrastTargets`).
 * 2. **ΠΟΤΕ**: ένα καρέ, στη μέση της ΗΡΕΜΙΑΣ του στρώματος (μετά την είσοδο, πριν την έξοδο — η ίδια έννοια με το
 *    `settledLayerCount`), αλλιώς στη μέση του παραθύρου του (`layerWindow`).
 * 3. **ΠΑΝΩ ΣΕ ΤΙ**: το χρονολόγιο ΧΩΡΙΣ το στρώμα και ό,τι είναι από πάνω του (ό,τι είναι κάτω — σκίαση,
 *    φωτογραφία — μένει)· ίδιες σκηνές και διάρκειες ⇒ ίδιο ρολόι (πρότυπο `withoutCaptions`).
 * 4. **ΠΟΥ**: το κουτί του στρώματος τη στιγμή εκείνη (`animatedBox` — το ΕΝΑ «πού είναι τώρα;»). Συντηρητικό:
 *    κουτί στρώματος, όχι σφιχτό κουτί μελανιού. Γυρισμένο στρώμα (ADR-957 §3.30): μετρά ΜΟΝΟ ό,τι πέφτει μέσα στο
 *    γυρισμένο ορθογώνιο (`outline`) — οι γωνίες του περιβάλλοντος κουτιού είναι φόντο που το κείμενο δεν αγγίζει.
 * 5. **ΠΟΣΟ**: ανά εικονοστοιχείο, το χρώμα του κειμένου (με το άλφα του) συντίθεται πάνω στο φόντο όπως στον
 *    browser, και κρίνεται το ΧΕΙΡΟΤΕΡΟ 5% των λόγων (`worstPercentile`) — ο μέσος όρος κρύβει την κηλίδα.
 * 6. **ΜΕ ΠΟΙΟ ΚΑΤΩΦΛΙ**: WCAG 1.4.3 — 3:1 για «μεγάλο» κείμενο, αλλιώς 4,5:1. «Μεγάλο» κρίνεται σε CSS px, με τη
 *    μικρή πλευρά του καρέ = `VIDEO_TEXT_REFERENCE_CSS_PX` (320, WCAG 1.4.10 — το χειρότερο κινητό).
 *
 * @module lib/media/video-composer/preflight/text-contrast
 */

import { VIDEO_TEXT_REFERENCE_CSS_PX } from '@/config/media-constants';
import type { Rgb } from '@/lib/color/hex-parse';
import {
  compositeOver,
  CSS_PX_PER_PT,
  luminanceContrast,
  relativeLuminance,
  WCAG_CONTRAST,
  WCAG_LARGE_TEXT,
  worstPercentile,
} from '@/lib/color/wcag-contrast';

import { degToRad } from '@/lib/geometry/angle';
import { pointInPolygon } from '@/lib/geometry/planar-polygon';
import { layerAppearanceAt, layerWindow } from '../layer-animation';
import { animatedBox } from '../render-timeline-frame';
import { pointsBounds, turnedBoxCorners, type FrameVector } from '../rotated-box';
import { frameTimeSec, locateTimelineTime, timelineGeometry, timelineSceneSpans } from '../timeline-timing';
import type { TimelineBox, TimelineScene, TimelineTextLayer, VideoTimeline } from '../timeline-types';

/** Μακριά πλευρά του δείγματος (reel ⇒ 360×640): αρκετά εικονοστοιχεία για μια λέξη, λίγα ms ανά στρώμα. */
export const TEXT_CONTRAST_SAMPLE_EDGE = 640;

/** Θόρυβος κινητής υποδιαστολής στη σύγκριση με τα κατώφλια μεγέθους (24 · 18,67 px). */
const SIZE_EPSILON_PX = 1e-9;

const UNIT_FRAME = { x: 0, y: 0, w: 1, h: 1 } as const;

/** Το χρώμα του κειμένου όπως ζωγραφίζεται: κανάλια 0..255 + άλφα 0..1. */
export interface TextInk extends Rgb {
  readonly alpha: number;
}

/** Πού βρίσκεται το στρώμα — ίδια διεύθυνση με το εύρημα ζώνης ασφαλείας (το όνομα: `timelineLayerName`). */
export interface TextLayerAddress {
  readonly chapterIndex: number;
  readonly sceneIndex: number;
  readonly sceneId: string;
  readonly layerId: string;
}

/** Πού μετρά ο έλεγχος (κλάσματα): το κουτί και, για γυρισμένο στρώμα, το γυρισμένο σχήμα μέσα του. */
export interface TextContrastRegion extends TimelineBox {
  /** Γυρισμένο στρώμα ⇒ οι 4 γωνίες του· μετρούνται μόνο τα εικονοστοιχεία με κέντρο μέσα σε αυτές. */
  readonly outline?: readonly FrameVector[];
}

/** Τι πρέπει να μετρήσει ο καλών για ένα στρώμα. */
export interface TextContrastTarget extends TextLayerAddress {
  /** Η στιγμή του δείγματος, ευθυγραμμισμένη σε καρέ. */
  readonly atSec: number;
  readonly frame: number;
  /** Το χρονολόγιο χωρίς το στρώμα και ό,τι είναι από πάνω του — από αυτό ζωγραφίζεται το φόντο. */
  readonly background: VideoTimeline;
  /** Το κουτί του στρώματος εκείνη τη στιγμή, σε κλάσματα του καρέ (γυρισμένο ⇒ το περιβάλλον + `outline`). */
  readonly box: TextContrastRegion;
  /** Το CSS χρώμα του στρώματος (το κανονικοποιεί ο καλών, ο browser είναι ο αναλυτής). */
  readonly color: string;
  /** Αδιαφάνεια του στρώματος εκείνη τη στιγμή (1 σε ηρεμία). */
  readonly opacity: number;
  /** Το κατώφλι WCAG για το μέγεθος του στρώματος. */
  readonly limit: number;
}

/** Το αποτέλεσμα μιας μέτρησης — ό,τι κρίνει ο προέλεγχος. */
export interface TextContrastMeasurement extends TextLayerAddress {
  readonly atSec: number;
  /** Ο λόγος αντίθεσης στο χειρότερο 5% του κουτιού. */
  readonly ratio: number;
  readonly limit: number;
}

export type VideoTextSizeClass = 'large' | 'normal';

/**
 * «Μεγάλο» κατά WCAG 2.2: ≥ 18pt, ή ≥ 14pt με βάρος ≥ 700 — με τη μικρή πλευρά του καρέ ίση με
 * `VIDEO_TEXT_REFERENCE_CSS_PX` CSS px. `fontSize` = κλάσμα του ΥΨΟΥΣ του καρέ (όπως το `TimelineTextLayer`).
 */
export function videoTextSizeClass(
  fontSize: number,
  fontWeight: number,
  geometry: { readonly width: number; readonly height: number },
): VideoTextSizeClass {
  const cssPx = ((fontSize * geometry.height) / Math.min(geometry.width, geometry.height)) * VIDEO_TEXT_REFERENCE_CSS_PX;
  const atLeast = (pt: number) => cssPx + SIZE_EPSILON_PX >= pt * CSS_PX_PER_PT;
  const large = atLeast(WCAG_LARGE_TEXT.pt) || (fontWeight >= WCAG_LARGE_TEXT.boldWeight && atLeast(WCAG_LARGE_TEXT.boldPt));
  return large ? 'large' : 'normal';
}

/** Το κατώφλι αντίθεσης ενός στρώματος κειμένου σε αυτό το καρέ. */
export function textContrastLimit(
  layer: TimelineTextLayer,
  geometry: { readonly width: number; readonly height: number },
): number {
  return videoTextSizeClass(layer.fontSize, layer.fontWeight, geometry) === 'large' ? WCAG_CONTRAST.large : WCAG_CONTRAST.normal;
}

/** Τοπικός χρόνος σκηνής του δείγματος: μέση της ηρεμίας, αλλιώς μέση του παραθύρου· `null` αν δεν ανοίγει ποτέ. */
function sampleLocalSec(layer: TimelineTextLayer, sceneDurationSec: number): number | null {
  const { start, end } = layerWindow(layer, sceneDurationSec);
  if (end <= start) return null;
  const restStart = start + Math.max(0, layer.enter?.durationSec ?? 0);
  const restEnd = end - Math.max(0, layer.exit?.durationSec ?? 0);
  return restEnd >= restStart ? (restStart + restEnd) / 2 : (start + end) / 2;
}

/** Το χρονολόγιο με τη σκηνή `[c][s]` να κρατά μόνο τα στρώματα ΚΑΤΩ από το `layerIndex`. */
function backgroundOf(timeline: VideoTimeline, c: number, s: number, layerIndex: number): VideoTimeline {
  const strip = (scene: TimelineScene): TimelineScene => ({ ...scene, layers: scene.layers.slice(0, layerIndex) });
  return {
    ...timeline,
    chapters: timeline.chapters.map((chapter, ci) =>
      ci !== c ? chapter : { ...chapter, scenes: chapter.scenes.map((scene, si) => (si === s ? strip(scene) : scene)) }),
  };
}

interface SceneAt {
  readonly timeline: VideoTimeline;
  readonly chapterIndex: number;
  readonly sceneIndex: number;
  readonly scene: TimelineScene;
  readonly sceneStartSec: number;
}

function layerTarget(at: SceneAt, layer: TimelineTextLayer, layerIndex: number): TextContrastTarget | null {
  if (layer.text.trim().length === 0) return null;
  const localSec = sampleLocalSec(layer, at.scene.durationSec);
  if (localSec === null) return null;
  const geometry = timelineGeometry(at.timeline);
  const frame = Math.round((at.sceneStartSec + localSec) * geometry.fps);
  const atSec = frameTimeSec(at.timeline, frame);
  // Η στρογγύλευση σε καρέ δεν πρέπει να βγάλει το δείγμα από τη σκηνή ή το παράθυρο του στρώματος.
  const position = locateTimelineTime(at.timeline, atSec);
  if (!position || position.chapterIndex !== at.chapterIndex || position.sceneIndex !== at.sceneIndex) return null;
  const look = layerAppearanceAt(layer, position.localSec, at.scene.durationSec);
  if (!look || look.opacity <= 0) return null;
  return {
    chapterIndex: at.chapterIndex, sceneIndex: at.sceneIndex, sceneId: at.scene.id, layerId: layer.id,
    atSec, frame,
    background: backgroundOf(at.timeline, at.chapterIndex, at.sceneIndex, layerIndex),
    box: contrastRegion(animatedBox(layer, look, UNIT_FRAME), layer, geometry),
    color: layer.color,
    opacity: look.opacity,
    limit: textContrastLimit(layer, geometry),
  };
}

/** Το κουτί της στιγμής· γυρισμένο ⇒ το περιβάλλον κουτί των γωνιών του, με τις γωνίες ως `outline`. */
function contrastRegion(
  box: TimelineBox,
  layer: TimelineTextLayer,
  frame: { readonly width: number; readonly height: number },
): TextContrastRegion {
  if (!layer.rotation) return box;
  const outline = turnedBoxCorners(box, degToRad(layer.rotation), frame.width / frame.height);
  return { ...pointsBounds(outline), outline };
}

/** Ένας στόχος ανά στρώμα κειμένου που φαίνεται, με σειρά βίντεο (σκηνή) και ζωγραφικής (στρώμα). */
export function textContrastTargets(timeline: VideoTimeline): readonly TextContrastTarget[] {
  const targets: TextContrastTarget[] = [];
  for (const { chapterIndex, sceneIndex, scene, startSec } of timelineSceneSpans(timeline)) {
    const at: SceneAt = { timeline, chapterIndex, sceneIndex, scene, sceneStartSec: startSec };
    scene.layers.forEach((layer, layerIndex) => {
      const target = layer.kind === 'text' ? layerTarget(at, layer, layerIndex) : null;
      if (target) targets.push(target);
    });
  }
  return targets;
}

/**
 * Ο λόγος αντίθεσης του `ink` πάνω στο φόντο `rgba` (`size`), μέσα στο `box` (κλάσματα), στο χειρότερο 5% των
 * εικονοστοιχείων. Κουτί εκτός καρέ ⇒ `+∞` (δεν υπάρχει τίποτα να κριθεί).
 */
export function judgeTextContrast(
  rgba: Uint8ClampedArray,
  size: { readonly width: number; readonly height: number },
  box: TextContrastRegion,
  ink: TextInk,
): number {
  const { outline } = box;
  const { width, height } = size;
  const x0 = Math.max(0, Math.floor(box.x * width));
  const x1 = Math.min(width, Math.ceil((box.x + box.w) * width));
  const y0 = Math.max(0, Math.floor(box.y * height));
  const y1 = Math.min(height, Math.ceil((box.y + box.h) * height));
  const ratios: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      if (outline && !pointInPolygon({ x: (x + 0.5) / width, y: (y + 0.5) / height }, outline)) continue;
      const i = (y * width + x) * 4;
      const background: Rgb = { r: rgba[i], g: rgba[i + 1], b: rgba[i + 2] };
      const text = compositeOver(ink, background, ink.alpha);
      ratios.push(luminanceContrast(relativeLuminance(text), relativeLuminance(background)));
    }
  }
  return worstPercentile(ratios);
}
