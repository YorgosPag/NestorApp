/**
 * @fileoverview **Η ΕΙΚΟΝΑ ΔΗΜΟΣΙΕΥΣΗΣ ΕΝΟΣ DXF** — η κατάσταση του παραγώγου και ο ΕΝΑΣ κριτής «υπάρχει;» (ADR-922).
 * @module services/floorplans/dxf-publish-raster
 * @see services/floorplans/dxf-publish-raster.service — ο ΕΝΑΣ γραφέας (διακομιστής)
 * @see services/property-dossier/dossier-media-publication — ο καταναλωτής (ο επιλογέας της βιτρίνας)
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΤΟ ΠΡΟΤΥΠΟ: «DERIVATIVE MANIFEST» (Autodesk APS · Box Representations · Google Drive)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ένα DXF **δεν** μπαίνει σε `<img>` (ADR-841 Α17.7.1). Οι μεγάλοι δεν «δημοσιεύουν το DXF» — δημοσιεύουν
 * ένα **παράγωγο** του, φτιαγμένο από τον διακομιστή, με **καταγεγραμμένη κατάσταση** δίπλα στο πρωτότυπο:
 *
 * | κατάσταση | σημαίνει | τι βλέπει ο άνθρωπος |
 * |---|---|---|
 * | *(απόν)* | δεν ζητήθηκε ακόμη | «Ετοιμάζεται εικόνα…» — ο πελάτης το ζητά μόνος του |
 * | `ready` | το PNG κάθεται δίπλα στο DXF | κουτάκι «Δημοσίευση», όπως κάθε εικόνα |
 * | `failed` | τα bytes **δεν** δίνουν σχέδιο | ονομασμένη αιτία — ποτέ σιωπηλή απουσία |
 *
 * 🔴 **ΤΗΝ ΚΑΤΑΣΤΑΣΗ ΤΗ ΓΡΑΦΕΙ ΜΟΝΟ Ο ΔΙΑΚΟΜΙΣΤΗΣ** (`firestore.rules` → `measuredKeys()`): ένα `ready` γραμμένο από
 * πελάτη θα έστελνε τη βιτρίνα να διαβάσει PNG που δεν έφτιαξε ποτέ κανείς.
 *
 * 🔑 **Η διαδρομή του PNG ΔΕΝ αποθηκεύεται** — βγαίνει από το μητρώο συνοδευτικών (`fileCompanionPath`), όπως το
 * εξώφυλλο βίντεο (ADR-907 §10.8). Δείκτης στην εγγραφή θα ήταν δεύτερη αλήθεια για το ίδιο όνομα.
 *
 * **Layering**: leaf — κανένα `server-only`, καμία ανάγνωση. Το εισάγουν διακομιστής και πελάτης.
 */

import { fileCompanionPath } from '@/lib/files/file-companion-objects';

import { floorplanProcessKindOf } from './floorplan-processability';

/**
 * Γιατί **δεν** βγήκε εικόνα — μόνο αιτίες που ανήκουν στα **bytes**. ⚠️ Βλάβη δικτύου/αποθήκευσης **δεν** γράφεται
 * ποτέ ως `failed`: θα «καταδίκαζε» για πάντα ένα σωστό σχέδιο για μια παροδική στιγμή.
 */
export const DXF_PUBLISH_RASTER_FAILURES = ['unreadable', 'empty-drawing', 'render-failed'] as const;
export type DxfPublishRasterFailure = (typeof DXF_PUBLISH_RASTER_FAILURES)[number];

/**
 * **Η έκδοση της μεθόδου απόδοσης** (ADR-922 §3.6 — Autodesk APS: το manifest λέει *με ποια* μέθοδο βγήκε το παράγωγο).
 *
 * | έκδοση | πλαίσιο |
 * |---|---|
 * | 1 *(απούσα)* | τα όρια του viewer — μετρούσαν σημεία μηδενικού μήκους και κρυμμένα layers ⇒ λευκές εικόνες |
 * | 2 | **το μελάνι** (`publish-ink-bounds`) — και τα FROZEN layers μένουν κρυφά |
 *
 * 🔑 Μια έκβαση **παλιότερης** μεθόδου ξαναζητείται μόνη της (`needsDxfPublishRaster`) — κανένα ξανανέβασμα αρχείου.
 * Ως τότε η παλιά εικόνα **μένει** δημοσιεύσιμη: η αγγελία δεν αδειάζει ποτέ ενόσω βγαίνει η καλύτερη.
 * ⚠️ Κάθε αλλαγή που αλλάζει **τα pixels** ανεβάζει τον αριθμό· αλλιώς οι υπάρχουσες εικόνες μένουν με τη λάθος μορφή.
 */
export const DXF_PUBLISH_RASTER_METHOD = 2;

/** Η καταγεγραμμένη κατάσταση του παραγώγου — πεδίο `publishRaster` της εγγραφής αρχείου. */
export type DxfPublishRaster =
  | {
      readonly status: 'ready';
      /** Διαστάσεις του PNG σε εικονοστοιχεία — η αναλογία **του σχεδίου**, όχι σταθερό πλαίσιο. */
      readonly width: number;
      readonly height: number;
      readonly renderedAt: string;
      /** {@link DXF_PUBLISH_RASTER_METHOD} της απόδοσης· απούσα = 1. */
      readonly method?: number;
      /** Ορατές οντότητες που έμειναν έξω από το πλαίσιο ως απομονωμένες (ADR-922 §3.6) — λέγεται στον κάτοχο. */
      readonly excludedOutliers?: number;
      /**
       * sha256 (πεζό δεκαεξαδικό) των bytes του PNG — **η ταυτότητα του παραγώγου** (ADR-922 §3.8, content-addressed
       * όπως το Bazel). Απούσα σε εγγραφές πριν από το §3.8 ⇒ η ταυτότητα πέφτει σε μέθοδο + στιγμή.
       */
      readonly contentHash?: string;
    }
  | {
      readonly status: 'failed';
      readonly failure: DxfPublishRasterFailure;
      readonly failedAt: string;
      /** {@link DXF_PUBLISH_RASTER_METHOD} της απόπειρας· απούσα = 1. Νεότερη μέθοδος ⇒ νέα απόπειρα. */
      readonly method?: number;
    };

/** Βγήκε η έκβαση με την **τρέχουσα** μέθοδο; */
function isCurrentMethod(state: DxfPublishRaster): boolean {
  return (state.method ?? 1) >= DXF_PUBLISH_RASTER_METHOD;
}

/** Ό,τι χρειάζεται η κρίση από ένα `FileRecord` — τίποτα παραπάνω. */
export interface DxfPublishRasterCandidate {
  readonly ext?: string;
  readonly storagePath?: string;
  readonly publishRaster?: DxfPublishRaster;
}

/** Είναι DXF; — από τον **ίδιο** κατάλογο ειδών με τον αγωγό κάτοψης (`floorplanProcessKindOf`). */
export function isDxfFile(file: Pick<DxfPublishRasterCandidate, 'ext'>): boolean {
  return floorplanProcessKindOf(file.ext) === 'dxf';
}

/**
 * **Η διαδρομή του PNG δημοσίευσης — ΜΟΝΟ όταν είναι έτοιμο**, αλλιώς `null`.
 * Ο ένας κριτής για τη φόρμα **και** τον γραφέα της βιτρίνας ⇒ ό,τι υπόσχεται η οθόνη είναι ό,τι φεύγει.
 */
export function dxfPublishRasterPathOf(file: DxfPublishRasterCandidate): string | null {
  if (!isDxfFile(file) || file.publishRaster?.status !== 'ready') return null;
  const storagePath = file.storagePath?.trim() ?? '';
  return storagePath === '' ? null : fileCompanionPath(storagePath, 'dxfPublishRaster');
}

/**
 * **Η ταυτότητα του PNG δημοσίευσης — ΜΟΝΟ όταν είναι έτοιμο**, αλλιώς `null` (ADR-922 §3.8).
 *
 * 🔑 Η διαδρομή του PNG είναι **σταθερή** (συνοδευτικό), άρα δεν λέει ότι άλλαξαν τα bytes. Αυτή η ταυτότητα το λέει:
 * το περιεχόμενο (`contentHash`) όπου υπάρχει — ίδια pixels ⇒ ίδια ταυτότητα ⇒ καμία άσκοπη επαναπροβολή — αλλιώς
 * μέθοδος + στιγμή απόδοσης. Ταξιδεύει ως **είσοδος ψησίματος** (`PublicShelfSource.bakeInputs`), ποτέ ως πηγή.
 */
export function dxfPublishRasterRevisionOf(file: DxfPublishRasterCandidate): string | null {
  if (dxfPublishRasterPathOf(file) === null || file.publishRaster?.status !== 'ready') return null;
  const state = file.publishRaster;
  return state.contentHash !== undefined
    ? `dxf-publish-raster:sha256:${state.contentHash}`
    : `dxf-publish-raster:m${state.method ?? 1}@${state.renderedAt}`;
}

/** Τι λέει η οθόνη για ένα DXF που **δεν** μπορεί ακόμη να δημοσιευτεί. */
export type DxfPublishRasterProgress = 'preparing' | 'failed';

/** `null` για ό,τι δεν είναι DXF ή είναι ήδη έτοιμο. */
export function dxfPublishRasterProgressOf(file: DxfPublishRasterCandidate): DxfPublishRasterProgress | null {
  if (!isDxfFile(file)) return null;
  const state = file.publishRaster;
  if (state?.status === 'ready') return null;
  // Αποτυχία **παλιότερης** μεθόδου ξαναδοκιμάζεται τώρα — «απέτυχε» θα ήταν ετυμηγορία που ίσως δεν ισχύει πια.
  return state?.status === 'failed' && isCurrentMethod(state) ? 'failed' : 'preparing';
}

/**
 * Πρέπει να **ζητηθεί** το παράγωγο; — όταν δεν ζητήθηκε ποτέ **ή** η έκβαση βγήκε με παλιότερη μέθοδο.
 * Ο ΕΝΑΣ κριτής για τη φόρμα, το δίχτυ ασφαλείας της δημοσίευσης **και** τον ίδιο τον γραφέα (idempotency).
 */
export function needsDxfPublishRaster(file: DxfPublishRasterCandidate): boolean {
  if (!isDxfFile(file)) return false;
  return file.publishRaster === undefined || !isCurrentMethod(file.publishRaster);
}

/** Πόσες ορατές οντότητες έμειναν έξω από την εικόνα ως απομονωμένες — `0` όταν καμία ή όταν δεν είναι έτοιμη. */
export function dxfPublishRasterExcludedOf(file: DxfPublishRasterCandidate): number {
  if (!isDxfFile(file) || file.publishRaster?.status !== 'ready') return 0;
  return file.publishRaster.excludedOutliers ?? 0;
}
