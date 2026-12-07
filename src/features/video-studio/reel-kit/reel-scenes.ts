/**
 * @fileoverview **Οι σκηνές των Reels οντοτήτων** — εισαγωγή · φωτογραφία · κάρτα κειμένου · κλείσιμο
 *   (ADR-956 Δ14 · Δ15 · Δ17 · Δ50 · Δ55 · ADR-957 Φ2 · ADR-961). Κοινές για εταιρεία και αγγελία.
 * @module features/video-studio/reel-kit/reel-scenes
 *
 * 🔑 Κάθε σκηνή είναι **δεδομένα** του χρονολογίου (`TimelineScene`) — καμία ζωγραφική εδώ· την κάνει η ΜΙΑ μηχανή.
 * 🔑 **Κείμενο μόνο στην περιοχή του προφίλ** (`reelTextRegion`): καμία πλατφόρμα δεν το κρύβει.
 * 🔑 **Διαδοχικές εμφανίσεις** μέσα στη σκηνή, σαν υπότιτλοι: η τελευταία μένει ως το τέλος της σκηνής.
 * 🔑 Όνομα / τηλέφωνο / ιστοσελίδα **ποτέ κομμένα**: παίρνουν το μεγαλύτερο μέγεθος στο οποίο χωρούν ολόκληρα.
 * 🔑 **Λογότυπο προαιρετικό** (Δ55): αγγελία ιδιώτη ⇒ κανένα λογότυπο· στο κλείσιμο τη θέση του παίρνει το QR προς
 *    τη δημόσια σελίδα. Με λογότυπο οι στρώσεις είναι **ταυτόσημες** με το βίντεο εταιρείας πριν το ADR-961 Φ2 (snapshot).
 */

import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import type {
  TimelineBackground,
  TimelineBox,
  TimelineLayer,
  TimelineScene,
  TimelineTextLayer,
  VideoOutputProfileId,
} from '@/lib/media/video-composer';
import { fitsInFrame, readingDurationSec, type CaptionFrame, type ReelTextMeasure } from './reel-captions';
import {
  REEL_LINE_HEIGHT,
  REEL_PALETTE,
  REEL_TIMING,
  REEL_TYPE_SCALE,
  reelTextRegion,
  fontSizeFor,
  regionSlice,
  type ReelTextRole,
  reelPresenterAnchor,
} from './reel-frame';
import { presenterLayer, REEL_PRESENTER_BY_SCENE_KIND, type ReelPresenter, type ReelSceneKind } from './reel-presenter';

/** Ο παρουσιαστής του βίντεο και η ΣΤΑΘΕΡΗ γωνία του (ADR-956 Δ42α). */
interface PlacedPresenter {
  readonly presenter: ReelPresenter;
  readonly box: TimelineBox;
}

/** Ό,τι χρειάζεται κάθε κατασκευαστής σκηνής. */
export interface ReelSceneKit {
  readonly profile: VideoOutputProfileId;
  readonly region: TimelineBox;
  readonly measure: ReelTextMeasure;
  /** `null` ⇒ κανένας παρουσιαστής ⇒ διάταξη ταυτόσημη με πριν τον Δ42α. */
  readonly presenter: PlacedPresenter | null;
}

/**
 * Ο kit του προφίλ. Με `presenter` η περιοχή κειμένου ΑΦΑΙΡΕΙ τη γωνία του (η διάταξη κρατά θέση)· αν η γωνία δεν
 * χωρά στο προφίλ, κανένας παρουσιαστής και διάταξη όπως χωρίς αυτόν.
 */
export function reelSceneKit(profile: VideoOutputProfileId, measure: ReelTextMeasure, presenter: ReelPresenter | null = null): ReelSceneKit {
  const box = presenter !== null ? reelPresenterAnchor(profile) : null;
  const placed = presenter !== null && box !== null ? { presenter, box } : null;
  return { profile, region: reelTextRegion(profile, { presenter: placed !== null }), measure, presenter: placed };
}

/** Το στρώμα του παρουσιαστή για σκηνή ΕΙΔΟΥΣ `kind` — ΤΕΛΕΥΤΑΙΟ, πάνω από όλα· κανένα αν το είδος εξαιρείται. */
function presenterLayers(kit: ReelSceneKit, kind: ReelSceneKind): TimelineLayer[] {
  if (kit.presenter === null || !REEL_PRESENTER_BY_SCENE_KIND[kind]) return [];
  return [presenterLayer(kit.presenter.presenter, kit.presenter.box)];
}

/** Τα πλαίσια του κειμένου, ως κλάσματα της περιοχής: ένα σημείο για σκηνές **και** σπάσιμο κειμένου. */
const SLOTS = {
  introLogo: [0, 0.34], introName: [0.36, 0.2], introHook: [0.58, 0.42],
  photoBody: [0, 0.74], photoCaption: [0.78, 0.22],
  card: [0, 1],
  closingLogo: [0, 0.4], closingName: [0.42, 0.2], closingPhone: [0.64, 0.16], closingWebsite: [0.82, 0.16],
} as const satisfies Record<string, readonly [number, number]>;

type Slot = keyof typeof SLOTS;

function slotBox(kit: ReelSceneKit, slot: Slot): TimelineBox {
  const [top, height] = SLOTS[slot];
  return regionSlice(kit.region, top, height);
}

export function captionFrame(kit: ReelSceneKit, slot: Slot, role: ReelTextRole): CaptionFrame {
  const scale = REEL_TYPE_SCALE[role];
  return {
    profile: kit.profile, box: slotBox(kit, slot), fontSize: fontSizeFor(kit.profile, scale.shortSide),
    fontWeight: scale.weight, lineHeight: REEL_LINE_HEIGHT,
  };
}

/** Τα πλαίσια στα οποία σπάει το κείμενο της παρουσίασης, ανά τρόπο εμφάνισης. */
export const presentationFrame = (kit: ReelSceneKit) => captionFrame(kit, 'photoBody', 'body');
export const hookFrame = (kit: ReelSceneKit) => captionFrame(kit, 'introHook', 'body');
export const cardFrame = (kit: ReelSceneKit) => captionFrame(kit, 'card', 'body');
export const photoCaptionFrame = (kit: ReelSceneKit) => captionFrame(kit, 'photoCaption', 'caption');

function textLayer(id: string, text: string, frame: CaptionFrame, color: string): TimelineTextLayer {
  const { textEnterSec, textExitSec } = REEL_TIMING;
  return {
    id, kind: 'text', text, box: frame.box, fontSize: frame.fontSize, fontWeight: frame.fontWeight, color,
    align: 'center', verticalAlign: 'middle', lineHeight: frame.lineHeight,
    enter: { kind: 'fade', durationSec: textEnterSec }, exit: { kind: 'fade', durationSec: textExitSec },
  };
}

interface TextEvents {
  readonly layers: readonly TimelineTextLayer[];
  /** Πότε τελειώνει η ανάγνωση της τελευταίας εμφάνισης (δευτ. από την αρχή της σκηνής). */
  readonly endSec: number;
}

/** Διαδοχικές εμφανίσεις από `startSec`· η τελευταία μένει ως το τέλος της σκηνής. */
function textEvents(prefix: string, chunks: readonly string[], frame: CaptionFrame, color: string, startSec: number): TextEvents {
  let at = startSec;
  const layers = chunks.map((chunk, i) => {
    const from = at;
    at += readingDurationSec(chunk);
    const last = i === chunks.length - 1;
    // ADR-957 §3.18: successive reading events = captions (sidecar SRT/VTT + reading-speed preflight).
    const layer: TimelineTextLayer = { ...textLayer(`${prefix}-${i}`, chunk, frame, color), role: 'caption', startSec: from };
    return last ? layer : { ...layer, endSec: at };
  });
  return { layers, endSec: layers.length > 0 ? at : 0 };
}

/** Ο μεγαλύτερος ρόλος στον οποίο το κείμενο χωρά ολόκληρο· κανένας ⇒ ο μικρότερος (η μηχανή το αναφέρει, Δ36). */
function wholeTextLayer(kit: ReelSceneKit, id: string, text: string, slot: Slot, roles: readonly ReelTextRole[]): TimelineTextLayer {
  const frames = roles.map((role) => captionFrame(kit, slot, role));
  const frame = frames.find((f) => fitsInFrame(text, f, kit.measure)) ?? frames[frames.length - 1];
  return { ...textLayer(id, text, frame, REEL_PALETTE.text), startSec: REEL_TIMING.textEnterSec };
}

function markLayer(kit: ReelSceneKit, slot: Slot, id: 'logo' | 'qr', assetId: string): TimelineLayer {
  return {
    id, kind: 'image', assetId, fit: 'contain', box: slotBox(kit, slot),
    enter: { kind: 'scale', durationSec: 0.6 },
  };
}

const SCRIM: TimelineLayer = { id: 'scrim', kind: 'rect', box: { x: 0, y: 0, w: 1, h: 1 }, fill: REEL_PALETTE.scrim };

/**
 * ADR-957 §3.25 — the ONE background of a reel photo: `adaptive` (the painter chooses cover or the whole picture over
 * its blurred fill, from the real image size, in every aspect), around the focal point when there is one. No point ⇒
 * no key ⇒ the centre.
 */
function photoBackground(assetId: string, focalPoint: PhotoFocalPoint | null | undefined): TimelineBackground {
  return { kind: 'image', assetId, fit: 'adaptive', ...(focalPoint ? { focalPoint } : {}) };
}

export interface IntroSceneInput {
  readonly coverAssetId: string;
  /** ADR-957 §3.25 · ADR-880 — το θέμα του εξωφύλλου· απόν/`null` ⇒ κέντρο (π.χ. εταιρεία, ως το Β3). */
  readonly coverFocalPoint?: PhotoFocalPoint | null;
  /** `null` ⇒ καμία στρώση λογοτύπου (αγγελία ιδιώτη, Δ55). */
  readonly logoAssetId: string | null;
  readonly companyName: string;
  /** Ο «γάντζος» (Δ14), ήδη σπασμένος στο {@link hookFrame}· κενό ⇒ μόνο λογότυπο + όνομα. */
  readonly hookChunks: readonly string[];
}

/** Εναρκτήριο πλάνο: εξώφυλλο · λογότυπο του χώρου (αν υπάρχει) · όνομα · προαιρετικά ο γάντζος. */
export function introScene(kit: ReelSceneKit, input: IntroSceneInput): TimelineScene {
  const hookStart = REEL_TIMING.textEnterSec * 2;
  const hook = textEvents('hook', input.hookChunks, hookFrame(kit), REEL_PALETTE.text, hookStart);
  return {
    id: 'intro',
    durationSec: Math.max(REEL_TIMING.introSec, hook.endSec),
    background: photoBackground(input.coverAssetId, input.coverFocalPoint),
    // ADR-956 Δ59 (Β) · ADR-957 §3.34 — the intro is a ROLE: a new cover keeps the title/price edits made in it.
    identity: 'slot',
    layers: [
      SCRIM,
      ...(input.logoAssetId !== null ? [markLayer(kit, 'introLogo', 'logo', input.logoAssetId)] : []),
      wholeTextLayer(kit, 'name', input.companyName, 'introName', ['name', 'body', 'caption']),
      ...hook.layers,
      ...presenterLayers(kit, 'intro'),
    ],
  };
}

export interface PhotoSceneInput {
  readonly id: string;
  readonly assetId: string;
  /** ADR-957 §3.25 · ADR-880 — το θέμα της φωτογραφίας· απόν/`null` ⇒ κέντρο. */
  readonly focalPoint?: PhotoFocalPoint | null;
  /** Κομμάτια της παρουσίασης για αυτή τη φωτογραφία (στο {@link presentationFrame}). */
  readonly bodyChunks: readonly string[];
  /** Η λεζάντα της φωτογραφίας **στη γλώσσα του βίντεο** (στο {@link photoCaptionFrame}) — κενό ⇒ καμία επικάλυψη. */
  readonly captionChunks: readonly string[];
}

/** Φωτογραφία της συλλογής, με όποιο κείμενο της αναλογεί· χωρίς κείμενο ⇒ καθαρή φωτογραφία, χωρίς σκίαση. */
export function photoScene(kit: ReelSceneKit, input: PhotoSceneInput): TimelineScene {
  const start = REEL_TIMING.textEnterSec;
  const body = textEvents('body', input.bodyChunks, presentationFrame(kit), REEL_PALETTE.text, start);
  const caption = textEvents('caption', input.captionChunks, photoCaptionFrame(kit), REEL_PALETTE.secondaryText, start);
  const hasText = body.layers.length + caption.layers.length > 0;
  return {
    id: input.id,
    durationSec: Math.max(REEL_TIMING.photoDwellSec, body.endSec, caption.endSec),
    background: photoBackground(input.assetId, input.focalPoint),
    layers: [...(hasText ? [SCRIM] : []), ...body.layers, ...caption.layers, ...presenterLayers(kit, 'photo')],
  };
}

/** Κάρτα κειμένου σε ουδέτερο φόντο — ένα κομμάτι της παρουσίασης (σπασμένο στο {@link cardFrame}). */
export function textCardScene(kit: ReelSceneKit, id: string, chunk: string): TimelineScene {
  const body = textEvents('card', [chunk], cardFrame(kit), REEL_PALETTE.text, REEL_TIMING.textEnterSec);
  return {
    id,
    durationSec: body.endSec + REEL_TIMING.textExitSec,
    background: { kind: 'color', color: REEL_PALETTE.card },
    layers: [...body.layers, ...presenterLayers(kit, 'textCard')],
  };
}

/** Το κουτί του σχεδίου στην κάρτα: σχεδόν όλο το καρέ — η κάτοψη διαβάζεται μόνο μεγάλη. */
const FIGURE_BOX: TimelineBox = { x: 0.06, y: 0.12, w: 0.88, h: 0.76 };

/**
 * Σχέδιο (κάτοψη) **ολόκληρο** σε λευκό χαρτί — `contain`, ποτέ κομμένο από `cover` (ADR-961 Φ2).
 * Χωρίς παρουσιαστή: «πλήρες γραφικό» (`REEL_PRESENTER_BY_SCENE_KIND.figureCard`).
 */
export function figureCardScene(kit: ReelSceneKit, id: string, assetId: string): TimelineScene {
  return {
    id,
    durationSec: REEL_TIMING.photoDwellSec + REEL_TIMING.closingSec / 2,
    background: { kind: 'color', color: REEL_PALETTE.paper },
    layers: [{
      id: 'figure', kind: 'image', assetId, fit: 'contain', box: FIGURE_BOX,
      enter: { kind: 'fade', durationSec: REEL_TIMING.textEnterSec },
    }, ...presenterLayers(kit, 'figureCard')],
  };
}

export interface ClosingSceneInput {
  /** `null` ⇒ κανένα λογότυπο (αγγελία ιδιώτη, Δ55). */
  readonly logoAssetId: string | null;
  readonly companyName: string;
  readonly phone: string | null;
  readonly website: string | null;
  /** QR προς τη δημόσια σελίδα (Δ55) — μόνο **χωρίς** λογότυπο, στη θέση του. */
  readonly qr?: { readonly assetId: string; readonly label: string } | null;
}

/** Το σήμα της κάρτας: λογότυπο, αλλιώς QR με τη φράση του (στη θέση του τηλεφώνου), αλλιώς τίποτα. */
function closingMark(kit: ReelSceneKit, input: ClosingSceneInput): TimelineLayer[] {
  if (input.logoAssetId !== null) return [markLayer(kit, 'closingLogo', 'logo', input.logoAssetId)];
  if (!input.qr) return [];
  return [markLayer(kit, 'closingLogo', 'qr', input.qr.assetId)];
}

/** Κάρτα κλεισίματος (Δ15 · Δ55): λογότυπο ή QR · όνομα · τηλέφωνο ή φράση του QR · ιστοσελίδα. */
export function closingScene(kit: ReelSceneKit, input: ClosingSceneInput): TimelineScene {
  const contact: readonly ReelTextRole[] = ['contact', 'caption'];
  const layers: TimelineLayer[] = [
    ...closingMark(kit, input),
    wholeTextLayer(kit, 'name', input.companyName, 'closingName', ['name', 'body', 'caption']),
  ];
  const qrLabel = input.logoAssetId === null && input.qr ? input.qr.label : null;
  if (qrLabel) layers.push(wholeTextLayer(kit, 'qr-label', qrLabel, 'closingPhone', contact));
  if (input.phone) layers.push(wholeTextLayer(kit, 'phone', input.phone, 'closingPhone', contact));
  if (input.website) layers.push(wholeTextLayer(kit, 'website', input.website, 'closingWebsite', contact));
  return {
    id: 'closing',
    durationSec: REEL_TIMING.closingSec,
    background: { kind: 'color', color: REEL_PALETTE.card },
    layers: [...layers, ...presenterLayers(kit, 'closing')],
  };
}
