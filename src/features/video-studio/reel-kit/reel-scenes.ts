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
 * 🔑 **Το πρότυπο ζει στον kit** (`reel-templates.ts`): ρυθμός, χρώματα, γράμματα ανά ρόλο, κίνηση, μετάβαση. Κάθε
 *    κατασκευαστής τα ΔΙΑΒΑΖΕΙ από εκεί — καμία σταθερά στυλ εδώ. `classic` ⇒ ό,τι έβγαινε πριν, bit προς bit.
 * 🔑 **Μέτρηση με τη γραμματοσειρά του ρόλου** (`roleMeasure`): η ΙΔΙΑ οικογένεια που θα ζητήσει ο αποδότης
 *    (`resolveLayerFontFamily`, ADR-957 §3.26) — αλλιώς οι γραμμές σπάνε με άλλες μετρικές από αυτές που ζωγραφίζονται.
 * 🔑 **Σταθερά ids στρωμάτων σε κάθε πρότυπο** ⇒ οι επεμβάσεις του ανθρώπου επιζούν της αλλαγής προτύπου.
 * 🔑 **Η πρώτη σκηνή (εισαγωγή) δεν έχει ποτέ μετάβαση**: δεν υπάρχει σκηνή πριν από αυτή.
 */

import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import {
  resolveLayerFontFamily,
  type TimelineBackground,
  type TimelineBox,
  type TimelineLayer,
  type TimelineScene,
  type TimelineTextLayer,
  type VideoOutputProfileId,
} from '@/lib/media/video-composer';
import { fitsInFrame, readingDurationSec, type CaptionFrame, type ReelTextMeasure } from './reel-captions';
import {
  REEL_FONT_FAMILY,
  REEL_LINE_HEIGHT,
  reelTextRegion,
  fontSizeFor,
  regionSlice,
  reelPresenterAnchor,
} from './reel-frame';
import { REEL_TEMPLATES, type ReelTemplate, type ReelTextRole } from './reel-templates';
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
  /** Μέτρηση δεμένη στην οικογένεια του χρονολογίου· ανά ρόλο ⇒ {@link roleMeasure}. */
  readonly measure: ReelTextMeasure;
  /** `null` ⇒ κανένας παρουσιαστής ⇒ διάταξη ταυτόσημη με πριν τον Δ42α. */
  readonly presenter: PlacedPresenter | null;
  /** Το στυλ του βίντεο (`reel-templates.ts`). */
  readonly template: ReelTemplate;
}

/**
 * Ο kit του προφίλ. Με `presenter` η περιοχή κειμένου ΑΦΑΙΡΕΙ τη γωνία του (η διάταξη κρατά θέση)· αν η γωνία δεν
 * χωρά στο προφίλ, κανένας παρουσιαστής και διάταξη όπως χωρίς αυτόν. Απόν πρότυπο ⇒ `classic`.
 */
export function reelSceneKit(
  profile: VideoOutputProfileId,
  measure: ReelTextMeasure,
  presenter: ReelPresenter | null = null,
  template: ReelTemplate = REEL_TEMPLATES.classic,
): ReelSceneKit {
  const box = presenter !== null ? reelPresenterAnchor(profile) : null;
  const placed = presenter !== null && box !== null ? { presenter, box } : null;
  return { profile, region: reelTextRegion(profile, { presenter: placed !== null }), measure, presenter: placed, template };
}

/**
 * Η μέτρηση του ρόλου: με την οικογένεια που θα ζητήσει ο αποδότης για το στρώμα του (`resolveLayerFontFamily`).
 * Ρόλος χωρίς γραμματοσειρά ⇒ η μέτρηση του kit αυτούσια (η ίδια κλήση με πριν από τα πρότυπα).
 */
export function roleMeasure(kit: ReelSceneKit, role: ReelTextRole): ReelTextMeasure {
  const fontId = kit.template.type.fonts[role];
  if (fontId === null) return kit.measure;
  const family = resolveLayerFontFamily({ fontId }, { fontFamily: REEL_FONT_FAMILY });
  return (text, fontPx, fontWeight) => kit.measure(text, fontPx, fontWeight, family);
}

/** Το στρώμα του παρουσιαστή για σκηνή ΕΙΔΟΥΣ `kind` — ΤΕΛΕΥΤΑΙΟ, πάνω από όλα· κανένα αν το είδος εξαιρείται. */
function presenterLayers(kit: ReelSceneKit, kind: ReelSceneKind): TimelineLayer[] {
  if (kit.presenter === null || !REEL_PRESENTER_BY_SCENE_KIND[kind]) return [];
  return [presenterLayer(kit.presenter.presenter, kit.presenter.box)];
}

/** Η μετάβαση του προτύπου προς σκηνή που ΔΕΝ είναι η πρώτη· κόψιμο ⇒ κανένα πεδίο (όπως πριν). */
function entered(kit: ReelSceneKit, scene: TimelineScene): TimelineScene {
  const transition = kit.template.sceneTransition;
  return transition === null ? scene : { ...scene, transitionIn: transition };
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
  const scale = kit.template.type.scale[role];
  return {
    profile: kit.profile, box: slotBox(kit, slot), fontSize: fontSizeFor(kit.profile, scale.shortSide),
    fontWeight: scale.weight, lineHeight: REEL_LINE_HEIGHT,
  };
}

/** Τα πλαίσια στα οποία σπάει το κείμενο της παρουσίασης, ανά τρόπο εμφάνισης (μέτρηση: `roleMeasure(kit, ρόλος)`). */
export const presentationFrame = (kit: ReelSceneKit) => captionFrame(kit, 'photoBody', 'body');
export const hookFrame = (kit: ReelSceneKit) => captionFrame(kit, 'introHook', 'body');
export const cardFrame = (kit: ReelSceneKit) => captionFrame(kit, 'card', 'body');
export const photoCaptionFrame = (kit: ReelSceneKit) => captionFrame(kit, 'photoCaption', 'caption');

function textLayer(kit: ReelSceneKit, id: string, text: string, frame: CaptionFrame, role: ReelTextRole, color: string): TimelineTextLayer {
  const { textEnterSec, textExitSec } = kit.template.pacing;
  const fontId = kit.template.type.fonts[role];
  return {
    id, kind: 'text', text, box: frame.box, fontSize: frame.fontSize, fontWeight: frame.fontWeight, color,
    align: 'center', verticalAlign: 'middle', lineHeight: frame.lineHeight,
    enter: { kind: kit.template.motion.text, durationSec: textEnterSec }, exit: { kind: 'fade', durationSec: textExitSec },
    ...(fontId !== null ? { fontId } : {}),
  };
}

interface TextEvents {
  readonly layers: readonly TimelineTextLayer[];
  /** Πότε τελειώνει η ανάγνωση της τελευταίας εμφάνισης (δευτ. από την αρχή της σκηνής). */
  readonly endSec: number;
}

interface TextEventsInput {
  readonly prefix: string;
  readonly chunks: readonly string[];
  readonly frame: CaptionFrame;
  readonly role: ReelTextRole;
  readonly color: string;
  readonly startSec: number;
}

/** Διαδοχικές εμφανίσεις από `startSec`· η τελευταία μένει ως το τέλος της σκηνής. */
function textEvents(kit: ReelSceneKit, input: TextEventsInput): TextEvents {
  const { prefix, chunks, frame, role, color } = input;
  let at = input.startSec;
  const layers = chunks.map((chunk, i) => {
    const from = at;
    at += readingDurationSec(chunk);
    const last = i === chunks.length - 1;
    // ADR-957 §3.18: successive reading events = captions (sidecar SRT/VTT + reading-speed preflight).
    const layer: TimelineTextLayer = { ...textLayer(kit, `${prefix}-${i}`, chunk, frame, role, color), role: 'caption', startSec: from };
    return last ? layer : { ...layer, endSec: at };
  });
  return { layers, endSec: layers.length > 0 ? at : 0 };
}

interface WholeTextInput {
  readonly id: string;
  readonly text: string;
  readonly slot: Slot;
  readonly roles: readonly ReelTextRole[];
  readonly color: string;
}

/** Ο μεγαλύτερος ρόλος στον οποίο το κείμενο χωρά ολόκληρο· κανένας ⇒ ο μικρότερος (η μηχανή το αναφέρει, Δ36). */
function wholeTextLayer(kit: ReelSceneKit, { id, text, slot, roles, color }: WholeTextInput): TimelineTextLayer {
  const fits = roles.find((role) => fitsInFrame(text, captionFrame(kit, slot, role), roleMeasure(kit, role)));
  const role = fits ?? roles[roles.length - 1];
  return { ...textLayer(kit, id, text, captionFrame(kit, slot, role), role, color), startSec: kit.template.pacing.textEnterSec };
}

function markLayer(kit: ReelSceneKit, slot: Slot, id: 'logo' | 'qr', assetId: string): TimelineLayer {
  const { mark, markSec } = kit.template.motion;
  return {
    id, kind: 'image', assetId, fit: 'contain', box: slotBox(kit, slot),
    enter: { kind: mark, durationSec: markSec },
  };
}

function scrimLayer(kit: ReelSceneKit): TimelineLayer {
  return { id: 'scrim', kind: 'rect', box: { x: 0, y: 0, w: 1, h: 1 }, fill: kit.template.palette.scrim };
}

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

/** Εναρκτήριο πλάνο: εξώφυλλο · λογότυπο του χώρου (αν υπάρχει) · όνομα · προαιρετικά ο γάντζος. ΠΑΝΤΑ πρώτη ⇒ χωρίς μετάβαση. */
export function introScene(kit: ReelSceneKit, input: IntroSceneInput): TimelineScene {
  const { pacing, palette } = kit.template;
  const hook = textEvents(kit, {
    prefix: 'hook', chunks: input.hookChunks, frame: hookFrame(kit), role: 'body', color: palette.text,
    startSec: pacing.textEnterSec * 2,
  });
  return {
    id: 'intro',
    durationSec: Math.max(pacing.introSec, hook.endSec),
    background: photoBackground(input.coverAssetId, input.coverFocalPoint),
    // ADR-956 Δ59 (Β) · ADR-957 §3.34 — the intro is a ROLE: a new cover keeps the title/price edits made in it.
    identity: 'slot',
    layers: [
      scrimLayer(kit),
      ...(input.logoAssetId !== null ? [markLayer(kit, 'introLogo', 'logo', input.logoAssetId)] : []),
      wholeTextLayer(kit, { id: 'name', text: input.companyName, slot: 'introName', roles: ['name', 'body', 'caption'], color: palette.text }),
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
  const { pacing, palette } = kit.template;
  const start = pacing.textEnterSec;
  const body = textEvents(kit, {
    prefix: 'body', chunks: input.bodyChunks, frame: presentationFrame(kit), role: 'body', color: palette.text, startSec: start,
  });
  const caption = textEvents(kit, {
    prefix: 'caption', chunks: input.captionChunks, frame: photoCaptionFrame(kit), role: 'caption',
    color: palette.secondaryText, startSec: start,
  });
  const hasText = body.layers.length + caption.layers.length > 0;
  return entered(kit, {
    id: input.id,
    durationSec: Math.max(pacing.photoDwellSec, body.endSec, caption.endSec),
    background: photoBackground(input.assetId, input.focalPoint),
    layers: [...(hasText ? [scrimLayer(kit)] : []), ...body.layers, ...caption.layers, ...presenterLayers(kit, 'photo')],
  });
}

/** Κάρτα κειμένου σε ουδέτερο φόντο — ένα κομμάτι της παρουσίασης (σπασμένο στο {@link cardFrame}). */
export function textCardScene(kit: ReelSceneKit, id: string, chunk: string): TimelineScene {
  const { pacing, palette } = kit.template;
  const body = textEvents(kit, {
    prefix: 'card', chunks: [chunk], frame: cardFrame(kit), role: 'body', color: palette.cardText, startSec: pacing.textEnterSec,
  });
  return entered(kit, {
    id,
    durationSec: body.endSec + pacing.textExitSec,
    background: { kind: 'color', color: palette.card },
    layers: [...body.layers, ...presenterLayers(kit, 'textCard')],
  });
}

/** Το κουτί του σχεδίου στην κάρτα: σχεδόν όλο το καρέ — η κάτοψη διαβάζεται μόνο μεγάλη. */
const FIGURE_BOX: TimelineBox = { x: 0.06, y: 0.12, w: 0.88, h: 0.76 };

/**
 * Σχέδιο (κάτοψη) **ολόκληρο** σε λευκό χαρτί — `contain`, ποτέ κομμένο από `cover` (ADR-961 Φ2).
 * Χωρίς παρουσιαστή: «πλήρες γραφικό» (`REEL_PRESENTER_BY_SCENE_KIND.figureCard`).
 */
export function figureCardScene(kit: ReelSceneKit, id: string, assetId: string): TimelineScene {
  const { pacing, palette } = kit.template;
  return entered(kit, {
    id,
    durationSec: pacing.photoDwellSec + pacing.closingSec / 2,
    background: { kind: 'color', color: palette.paper },
    layers: [{
      id: 'figure', kind: 'image', assetId, fit: 'contain', box: FIGURE_BOX,
      enter: { kind: 'fade', durationSec: pacing.textEnterSec },
    }, ...presenterLayers(kit, 'figureCard')],
  });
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

/** Τα κείμενα της κάρτας κλεισίματος: όνομα · φράση του QR ή τηλέφωνο · ιστοσελίδα — με το χρώμα της κάρτας. */
function closingTexts(kit: ReelSceneKit, input: ClosingSceneInput): TimelineTextLayer[] {
  const color = kit.template.palette.cardText;
  const contact: readonly ReelTextRole[] = ['contact', 'caption'];
  const layers = [wholeTextLayer(kit, { id: 'name', text: input.companyName, slot: 'closingName', roles: ['name', 'body', 'caption'], color })];
  const qrLabel = input.logoAssetId === null && input.qr ? input.qr.label : null;
  if (qrLabel) layers.push(wholeTextLayer(kit, { id: 'qr-label', text: qrLabel, slot: 'closingPhone', roles: contact, color }));
  if (input.phone) layers.push(wholeTextLayer(kit, { id: 'phone', text: input.phone, slot: 'closingPhone', roles: contact, color }));
  if (input.website) layers.push(wholeTextLayer(kit, { id: 'website', text: input.website, slot: 'closingWebsite', roles: contact, color }));
  return layers;
}

/** Κάρτα κλεισίματος (Δ15 · Δ55): λογότυπο ή QR · όνομα · τηλέφωνο ή φράση του QR · ιστοσελίδα. */
export function closingScene(kit: ReelSceneKit, input: ClosingSceneInput): TimelineScene {
  return entered(kit, {
    id: 'closing',
    durationSec: kit.template.pacing.closingSec,
    background: { kind: 'color', color: kit.template.palette.card },
    layers: [...closingMark(kit, input), ...closingTexts(kit, input), ...presenterLayers(kit, 'closing')],
  });
}
