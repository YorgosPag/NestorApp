/**
 * @fileoverview **Ο παρουσιαστής του Reel** — ένα στρώμα μασκότ σε ΣΤΑΘΕΡΗ γωνία, που η διάταξη ΚΡΑΤΑ ελεύθερη
 *   (ADR-956 Δ42α · ADR-957 §3.32).
 * @module features/video-studio/reel-kit/reel-presenter
 *
 * 🔑 **Η διάταξη κρατά θέση, ο παρουσιαστής δεν ψάχνει κενό** (πρακτική του broadcast «bug» και του watermark του
 *    YouTube): η γωνία είναι ΜΙΑ ανά προφίλ (`reelPresenterAnchor`, στο `reel-frame`), ίδια σε κάθε σκηνή — κανένα
 *    πήδημα — και με ενεργό παρουσιαστή η περιοχή κειμένου την αφαιρεί (ΕΝΑΣ ορισμός: `coveredAreasFor`).
 * 🔑 **Εξαίρεση ανά ΕΙΔΟΣ σκηνής, όχι ανά id** ({@link REEL_PRESENTER_BY_SCENE_KIND}): το κλείσιμο και η κάρτα σχεδίου
 *    είναι «πλήρη γραφικά» — εκεί το bug φεύγει. Τη ρωτούν οι κατασκευαστές σκηνών, που ξέρουν το είδος τους.
 * 🔑 **Κανένας παραγωγικός καλών σήμερα** (Giorgio, Ε1 = γ): ο μόνος χαρακτήρας είναι η κουκουβάγια και το Δ42(α) την
 *    κρατά έξω από τα reels πελατών. Οι προσαρμογείς δέχονται `presenter` προαιρετικά· απόν ⇒ βίντεο ταυτόσημο.
 * 🔑 Είσοδος στην 1η και έξοδος στην τελευταία σκηνή ΚΑΘΕ συνεχόμενης σειράς (το «τεντωμένο κλιπ» του Premiere) · ΧΩΡΙΣ `speech`
 *    (Ε5: σιωπηλός ως τη φωνή, Δ27) · ιδεμποτία: δεύτερο πέρασμα = ίδιο χρονολόγιο.
 * 🔑 **Δίχτυ ασφαλείας, όλα ή τίποτα**: αν παρ' όλα αυτά κάποιο στρώμα πρώτου πλάνου (κείμενο ή εικόνα, όχι φόντο)
 *    τέμνει τον παρουσιαστή σε ΜΙΑ σκηνή, το βίντεο δεν τον παίρνει πουθενά — ποτέ επικάλυψη.
 * ⚠️ **Κρίση πράκτορα, όχι μέτρηση**: είσοδος `scale` 0,6″ (όπως το λογότυπο) · έξοδος `fade` 0,4″.
 */

import { degToRad } from '@/lib/geometry/angle';
import {
  boxesOverlap,
  isBackdropLayer,
  pointsBounds,
  timelineGeometry,
  turnedBoxCorners,
  type FrameSize,
  type LayerTransition,
  type MascotPalette,
  type TimelineBox,
  type TimelineLayer,
  type TimelineMascotLayer,
  type TimelineScene,
  type VideoTimeline,
} from '@/lib/media/video-composer';

/** Ποιος παρουσιάζει και με ποια χρώματα. */
export interface ReelPresenter {
  readonly character: TimelineMascotLayer['character'];
  readonly palette: MascotPalette;
}

/** Τα είδη σκηνής του Reel (`reel-scenes`). */
export type ReelSceneKind = 'intro' | 'photo' | 'textCard' | 'figureCard' | 'closing';

/**
 * ADR-956 Δ42α (Α2) — **ποια είδη σκηνής φέρουν παρουσιαστή**. Κλείσιμο και κάρτα σχεδίου = «πλήρη γραφικά»: η κάτοψη
 * διαβάζεται μόνο μεγάλη (ADR-961 Φ2) και το κλείσιμο έχει το δικό του σήμα (Δ42γ).
 */
export const REEL_PRESENTER_BY_SCENE_KIND = {
  intro: true,
  photo: true,
  textCard: true,
  figureCard: false,
  closing: false,
} as const satisfies Record<ReelSceneKind, boolean>;

/** Η ταυτότητα του στρώματος μέσα σε κάθε σκηνή (επιλογή στον editor, ιδεμποτία). */
export const REEL_PRESENTER_LAYER_ID = 'presenter';

const PRESENTER_ENTER: LayerTransition = { kind: 'scale', durationSec: 0.6 };
const PRESENTER_EXIT: LayerTransition = { kind: 'fade', durationSec: 0.4 };

/** Το στρώμα του παρουσιαστή στη γωνία `box` — χωρίς είσοδο/έξοδο (τις βάζει το {@link finishReelPresenter}). */
export function presenterLayer(presenter: ReelPresenter, box: TimelineBox): TimelineMascotLayer {
  return { id: REEL_PRESENTER_LAYER_ID, kind: 'mascot', character: presenter.character, palette: presenter.palette, box };
}

const isPresenter = (layer: TimelineLayer): boolean => layer.id === REEL_PRESENTER_LAYER_ID;

/**
 * Τα κουτιά των στρωμάτων πρώτου πλάνου (κείμενο · εικόνα· ΟΧΙ φόντο, κατά το ΕΝΑ `isBackdropLayer`), όπως φαίνονται —
 * γυρισμένο ⇒ το ορθογώνιο γύρω από το περίγραμμά του.
 */
export function foregroundBoxes(scene: TimelineScene, frame: FrameSize): readonly TimelineBox[] {
  const aspect = frame.width / frame.height;
  return scene.layers
    .filter((layer) => (layer.kind === 'text' || layer.kind === 'image') && !isBackdropLayer(layer, frame))
    .map((layer) => (layer.rotation ? pointsBounds(turnedBoxCorners(layer.box, degToRad(layer.rotation), aspect)) : layer.box));
}

function collides(scene: TimelineScene, frame: FrameSize): boolean {
  const presenter = scene.layers.find(isPresenter);
  return presenter !== undefined && foregroundBoxes(scene, frame).some((box) => boxesOverlap(box, presenter.box));
}

function mapScenes(timeline: VideoTimeline, map: (scene: TimelineScene, index: number) => TimelineScene): VideoTimeline {
  let index = 0;
  const chapters = timeline.chapters.map((chapter) => ({ ...chapter, scenes: chapter.scenes.map((s) => map(s, index++)) }));
  return { ...timeline, chapters };
}

/** Είσοδος μόνο στην `first`, έξοδος μόνο στην `last` σκηνή — ό,τι υπήρχε πριν ξαναγράφεται (ιδεμποτία). */
function withTransitions(layer: TimelineMascotLayer, first: boolean, last: boolean): TimelineMascotLayer {
  const { enter: _enter, exit: _exit, ...rest } = layer;
  return { ...rest, ...(first ? { enter: PRESENTER_ENTER } : {}), ...(last ? { exit: PRESENTER_EXIT } : {}) };
}

/**
 * **Το τελικό πέρασμα** πάνω στο χρονολόγιο που έχτισαν οι σκηνές: είσοδος/έξοδος στα άκρα ΚΑΘΕ συνεχόμενης σειράς
 * σκηνών-οικοδεσποτών, ή — αν κάποια σκηνή έχει στρώμα πάνω στον παρουσιαστή — κανένας παρουσιαστής πουθενά. Χωρίς
 * παρουσιαστή ⇒ η ΙΔΙΑ αναφορά, ανέγγιχτη.
 *
 * 🔑 **Ανά σειρά, όχι ανά βίντεο** (review c0): στην αγγελία φωτογραφίες → κάτοψη (πλήρες γραφικό, χωρίς παρουσιαστή)
 *    → κάρτες. Είσοδος/έξοδος μόνο στα άκρα του βίντεο θα τον έκοβε απότομα πριν από την κάτοψη και θα τον ξανάβαζε
 *    απότομα μετά. Όπως το broadcast bug, σβήνει πριν από το πλήρες γραφικό και ξαναμπαίνει μετά.
 */
export function finishReelPresenter(timeline: VideoTimeline): VideoTimeline {
  const scenes = timeline.chapters.flatMap((chapter) => chapter.scenes);
  const hosts = scenes.map((scene) => scene.layers.some(isPresenter));
  if (!hosts.includes(true)) return timeline;
  const frame = timelineGeometry(timeline);
  if (scenes.some((scene) => collides(scene, frame))) {
    return mapScenes(timeline, (scene) => ({ ...scene, layers: scene.layers.filter((layer) => !isPresenter(layer)) }));
  }
  return mapScenes(timeline, (scene, i) => ({
    ...scene,
    layers: scene.layers.map((layer) => (isPresenter(layer) && layer.kind === 'mascot'
      ? withTransitions(layer, hosts[i - 1] !== true, hosts[i + 1] !== true)
      : layer)),
  }));
}
