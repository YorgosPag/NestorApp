/**
 * @fileoverview **Οι σκηνές του βίντεο εταιρείας** — εισαγωγή · φωτογραφία · κάρτα κειμένου · κλείσιμο
 *   (ADR-956 Δ14 · Δ15 · Δ17 · Δ50 · ADR-957 Φ2).
 * @module features/video-studio/company/company-video-scenes
 *
 * 🔑 Κάθε σκηνή είναι **δεδομένα** του χρονολογίου (`TimelineScene`) — καμία ζωγραφική εδώ· την κάνει η ΜΙΑ μηχανή.
 * 🔑 **Κείμενο μόνο στην περιοχή του προφίλ** (`companyVideoTextRegion`): καμία πλατφόρμα δεν το κρύβει.
 * 🔑 **Διαδοχικές εμφανίσεις** μέσα στη σκηνή, σαν υπότιτλοι: η τελευταία μένει ως το τέλος της σκηνής.
 * 🔑 Όνομα / τηλέφωνο / ιστοσελίδα **ποτέ κομμένα**: παίρνουν το μεγαλύτερο μέγεθος στο οποίο χωρούν ολόκληρα.
 */

import type {
  TimelineBox,
  TimelineLayer,
  TimelineScene,
  TimelineTextLayer,
  VideoOutputProfileId,
} from '@/lib/media/video-composer';
import { fitsInFrame, readingDurationSec, type CaptionFrame, type CompanyVideoTextMeasure } from './company-video-captions';
import {
  COMPANY_VIDEO_LINE_HEIGHT,
  COMPANY_VIDEO_PALETTE,
  COMPANY_VIDEO_TIMING,
  COMPANY_VIDEO_TYPE_SCALE,
  companyVideoTextRegion,
  fontSizeFor,
  regionSlice,
  type CompanyVideoTextRole,
} from './company-video-frame';

/** Ό,τι χρειάζεται κάθε κατασκευαστής σκηνής. */
export interface CompanySceneKit {
  readonly profile: VideoOutputProfileId;
  readonly region: TimelineBox;
  readonly measure: CompanyVideoTextMeasure;
}

export function companySceneKit(profile: VideoOutputProfileId, measure: CompanyVideoTextMeasure): CompanySceneKit {
  return { profile, region: companyVideoTextRegion(profile), measure };
}

/** Τα πλαίσια του κειμένου, ως κλάσματα της περιοχής: ένα σημείο για σκηνές **και** σπάσιμο κειμένου. */
const SLOTS = {
  introLogo: [0, 0.34], introName: [0.36, 0.2], introHook: [0.58, 0.42],
  photoBody: [0, 0.74], photoCaption: [0.78, 0.22],
  card: [0, 1],
  closingLogo: [0, 0.4], closingName: [0.42, 0.2], closingPhone: [0.64, 0.16], closingWebsite: [0.82, 0.16],
} as const satisfies Record<string, readonly [number, number]>;

type Slot = keyof typeof SLOTS;

function slotBox(kit: CompanySceneKit, slot: Slot): TimelineBox {
  const [top, height] = SLOTS[slot];
  return regionSlice(kit.region, top, height);
}

export function captionFrame(kit: CompanySceneKit, slot: Slot, role: CompanyVideoTextRole): CaptionFrame {
  const scale = COMPANY_VIDEO_TYPE_SCALE[role];
  return {
    profile: kit.profile, box: slotBox(kit, slot), fontSize: fontSizeFor(kit.profile, scale.shortSide),
    fontWeight: scale.weight, lineHeight: COMPANY_VIDEO_LINE_HEIGHT,
  };
}

/** Τα πλαίσια στα οποία σπάει το κείμενο της παρουσίασης, ανά τρόπο εμφάνισης. */
export const presentationFrame = (kit: CompanySceneKit) => captionFrame(kit, 'photoBody', 'body');
export const hookFrame = (kit: CompanySceneKit) => captionFrame(kit, 'introHook', 'body');
export const cardFrame = (kit: CompanySceneKit) => captionFrame(kit, 'card', 'body');
export const photoCaptionFrame = (kit: CompanySceneKit) => captionFrame(kit, 'photoCaption', 'caption');

function textLayer(id: string, text: string, frame: CaptionFrame, color: string): TimelineTextLayer {
  const { textEnterSec, textExitSec } = COMPANY_VIDEO_TIMING;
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
function wholeTextLayer(kit: CompanySceneKit, id: string, text: string, slot: Slot, roles: readonly CompanyVideoTextRole[]): TimelineTextLayer {
  const frames = roles.map((role) => captionFrame(kit, slot, role));
  const frame = frames.find((f) => fitsInFrame(text, f, kit.measure)) ?? frames[frames.length - 1];
  return { ...textLayer(id, text, frame, COMPANY_VIDEO_PALETTE.text), startSec: COMPANY_VIDEO_TIMING.textEnterSec };
}

function logoLayer(kit: CompanySceneKit, slot: Slot, logoAssetId: string): TimelineLayer {
  return {
    id: 'logo', kind: 'image', assetId: logoAssetId, fit: 'contain', box: slotBox(kit, slot),
    enter: { kind: 'scale', durationSec: 0.6 },
  };
}

const SCRIM: TimelineLayer = { id: 'scrim', kind: 'rect', box: { x: 0, y: 0, w: 1, h: 1 }, fill: COMPANY_VIDEO_PALETTE.scrim };

export interface IntroSceneInput {
  readonly coverAssetId: string;
  readonly logoAssetId: string;
  readonly companyName: string;
  /** Ο «γάντζος» (Δ14), ήδη σπασμένος στο {@link hookFrame}· κενό ⇒ μόνο λογότυπο + όνομα. */
  readonly hookChunks: readonly string[];
}

/** Εναρκτήριο πλάνο: εξώφυλλο · λογότυπο του χώρου · όνομα · προαιρετικά ο γάντζος. */
export function introScene(kit: CompanySceneKit, input: IntroSceneInput): TimelineScene {
  const hookStart = COMPANY_VIDEO_TIMING.textEnterSec * 2;
  const hook = textEvents('hook', input.hookChunks, hookFrame(kit), COMPANY_VIDEO_PALETTE.text, hookStart);
  return {
    id: 'intro',
    durationSec: Math.max(COMPANY_VIDEO_TIMING.introSec, hook.endSec),
    background: { kind: 'image', assetId: input.coverAssetId, fit: 'cover' },
    layers: [
      SCRIM,
      logoLayer(kit, 'introLogo', input.logoAssetId),
      wholeTextLayer(kit, 'name', input.companyName, 'introName', ['name', 'body', 'caption']),
      ...hook.layers,
    ],
  };
}

export interface PhotoSceneInput {
  readonly id: string;
  readonly assetId: string;
  /** Κομμάτια της παρουσίασης για αυτή τη φωτογραφία (στο {@link presentationFrame}). */
  readonly bodyChunks: readonly string[];
  /** Η λεζάντα της φωτογραφίας **στη γλώσσα του βίντεο** (στο {@link photoCaptionFrame}) — κενό ⇒ καμία επικάλυψη. */
  readonly captionChunks: readonly string[];
}

/** Φωτογραφία της συλλογής, με όποιο κείμενο της αναλογεί· χωρίς κείμενο ⇒ καθαρή φωτογραφία, χωρίς σκίαση. */
export function photoScene(kit: CompanySceneKit, input: PhotoSceneInput): TimelineScene {
  const start = COMPANY_VIDEO_TIMING.textEnterSec;
  const body = textEvents('body', input.bodyChunks, presentationFrame(kit), COMPANY_VIDEO_PALETTE.text, start);
  const caption = textEvents('caption', input.captionChunks, photoCaptionFrame(kit), COMPANY_VIDEO_PALETTE.secondaryText, start);
  const hasText = body.layers.length + caption.layers.length > 0;
  return {
    id: input.id,
    durationSec: Math.max(COMPANY_VIDEO_TIMING.photoDwellSec, body.endSec, caption.endSec),
    background: { kind: 'image', assetId: input.assetId, fit: 'cover' },
    layers: [...(hasText ? [SCRIM] : []), ...body.layers, ...caption.layers],
  };
}

/** Κάρτα κειμένου σε ουδέτερο φόντο — ένα κομμάτι της παρουσίασης (σπασμένο στο {@link cardFrame}). */
export function textCardScene(kit: CompanySceneKit, id: string, chunk: string): TimelineScene {
  const body = textEvents('card', [chunk], cardFrame(kit), COMPANY_VIDEO_PALETTE.text, COMPANY_VIDEO_TIMING.textEnterSec);
  return {
    id,
    durationSec: body.endSec + COMPANY_VIDEO_TIMING.textExitSec,
    background: { kind: 'color', color: COMPANY_VIDEO_PALETTE.card },
    layers: body.layers,
  };
}

export interface ClosingSceneInput {
  readonly logoAssetId: string;
  readonly companyName: string;
  readonly phone: string | null;
  readonly website: string | null;
}

/** Κάρτα κλεισίματος (Δ15): λογότυπο · όνομα · τηλέφωνο · ιστοσελίδα. Το QR έρχεται σε επόμενο βήμα. */
export function closingScene(kit: CompanySceneKit, input: ClosingSceneInput): TimelineScene {
  const contact: readonly CompanyVideoTextRole[] = ['contact', 'caption'];
  const layers: TimelineLayer[] = [
    logoLayer(kit, 'closingLogo', input.logoAssetId),
    wholeTextLayer(kit, 'name', input.companyName, 'closingName', ['name', 'body', 'caption']),
  ];
  if (input.phone) layers.push(wholeTextLayer(kit, 'phone', input.phone, 'closingPhone', contact));
  if (input.website) layers.push(wholeTextLayer(kit, 'website', input.website, 'closingWebsite', contact));
  return {
    id: 'closing',
    durationSec: COMPANY_VIDEO_TIMING.closingSec,
    background: { kind: 'color', color: COMPANY_VIDEO_PALETTE.card },
    layers,
  };
}
