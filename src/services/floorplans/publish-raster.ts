/**
 * @fileoverview **Η ΕΙΚΟΝΑ ΔΗΜΟΣΙΕΥΣΗΣ ΕΝΟΣ ΣΧΕΔΙΟΥ (DXF · PDF)** — η κατάσταση του παραγώγου και ο ΕΝΑΣ κριτής «υπάρχει;»
 * (ADR-922 · §3.13 ο κλάδος PDF).
 * @module services/floorplans/publish-raster
 * @see services/floorplans/publish-raster.service — ο ΕΝΑΣ γραφέας (διακομιστής)
 * @see services/property-dossier/dossier-media-publication — ο καταναλωτής (ο επιλογέας της βιτρίνας)
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΤΟ ΠΡΟΤΥΠΟ: «DERIVATIVE MANIFEST» (Autodesk APS · Box Representations · Google Drive)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ούτε ένα DXF ούτε ένα PDF μπαίνει σε `<img>` (ADR-841 Α17.7.1). Οι μεγάλοι δεν «δημοσιεύουν το αρχείο» — δημοσιεύουν
 * ένα **παράγωγο** του, φτιαγμένο από τον διακομιστή, με **καταγεγραμμένη κατάσταση** δίπλα στο πρωτότυπο:
 *
 * | κατάσταση | σημαίνει | τι βλέπει ο άνθρωπος |
 * |---|---|---|
 * | *(απόν)* | δεν ζητήθηκε ακόμη | «Ετοιμάζεται εικόνα…» — ο πελάτης το ζητά μόνος του |
 * | `ready` | το PNG κάθεται δίπλα στο πρωτότυπο | κουτάκι «Δημοσίευση», όπως κάθε εικόνα |
 * | `failed` | τα bytes **δεν** δίνουν σχέδιο | ονομασμένη αιτία — ποτέ σιωπηλή απουσία |
 *
 * 🔑 **ΕΝΑ manifest, ΕΙΔΗ στον κατάλογο** (`floorplanProcessKindOf`): το είδος δεν αποθηκεύεται — βγαίνει από την κατάληξη,
 * όπως σε κάθε άλλο σημείο του αγωγού κάτοψης. Κάθε είδος έχει **τη δική του** έκδοση μεθόδου (APS: manifest ανά μορφή) ⇒
 * βελτίωση της απόδοσης PDF **δεν** ξαναποδίδει ούτε ένα DXF.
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
import type { EmbeddedPdfScale, PdfPageSizePt } from '@/lib/files/pdf-page-measure-facts';
import { readSourceFrame, type SourceFrame } from '@/lib/listings/capture-spot-frame';

import { floorplanProcessKindOf, type FloorplanProcessKind } from './floorplan-processability';

/** Τα είδη αρχείου που αποκτούν εικόνα δημοσίευσης — σήμερα **όλος** ο κατάλογος του αγωγού κάτοψης. */
export type PublishRasterKind = FloorplanProcessKind;

/**
 * Γιατί **δεν** βγήκε εικόνα — μόνο αιτίες που ανήκουν στα **bytes**. ⚠️ Βλάβη δικτύου/αποθήκευσης **δεν** γράφεται
 * ποτέ ως `failed`: θα «καταδίκαζε» για πάντα ένα σωστό σχέδιο για μια παροδική στιγμή.
 * `protected` (ADR-922 §3.13): PDF με κωδικό — ο κάτοχος μαθαίνει **τι** να κάνει, όχι «δεν διαβάζεται».
 */
export const PUBLISH_RASTER_FAILURES = ['unreadable', 'protected', 'empty-drawing', 'render-failed'] as const;
export type PublishRasterFailure = (typeof PUBLISH_RASTER_FAILURES)[number];

/**
 * **Η έκδοση της μεθόδου απόδοσης ΑΝΑ ΕΙΔΟΣ** (ADR-922 §3.6 · §3.13 — Autodesk APS: το manifest λέει *με ποια* μέθοδο βγήκε).
 *
 * | είδος | έκδοση | πλαίσιο |
 * |---|---|---|
 * | dxf | 1 *(απούσα)* | τα όρια του viewer — μετρούσαν σημεία μηδενικού μήκους και κρυμμένα layers ⇒ λευκές εικόνες |
 * | dxf | 2 | **το μελάνι** (`publish-ink-bounds`) — και τα FROZEN layers μένουν κρυφά |
 * | dxf | 3 | **+ κείμενα**: αληθινά περιγράμματα γλύφων με τις όψεις του καμβά (ADR-922 §5.1) — μέχρι τότε κανένα κείμενο |
 * | dxf | 4 | **ό,τι ο καμβάς, από τον ΙΔΙΟ πυρήνα** (ADR-922 §3.14): ισοϋψείς `lwpolyline` · διαστάσεις με τον αριθμό τους · περίγραμμα εδάφους · έλλειψη/spline/ορθογώνιο |
 * | dxf | 5 | ίδια pixels **+ τεκμήριο υψομέτρων** στο manifest: `surveySpotHeights` (ADR-866 §2.15 Φ3 — «Δημιούργησε ανάγλυφο από αυτό») |
 * | dxf | 6 | ίδια pixels · `surveySpotHeights` **μόνο στα layers υψομέτρων και μόνο αν περνά τον κριτή της πόρτας** (ADR-920 §14.15) — το 5 μετρούσε κάθε αριθμητικό TEXT (ΚΑΕΚ ⇒ φουσκωμένο πλήθος, αρνημένη πόρτα) |
 * | dxf | 7 | ίδια pixels · `surveySpotHeights` με **σωστή ανάγνωση ετικέτας**: πρόθεμα + ΕΝΑ αριθμητικό σώμα (`spot-label`, ADR-920 §14.15) — το 6 ένωνε όλα τα ψηφία (`Ηκρ.=95.78` ⇒ 9.578) |
 * | pdf | 1 | σελίδα 1, χρώμα ως έχει, **κομμένη στο μελάνι** (λευκά περιθώρια έξω) — ⚠️ το περιθώριο έβγαινε ΠΑΝΩ από το ταβάνι (3129px) |
 * | pdf | 2 | ίδια, με μακριά πλευρά **≤ 3000px μαζί με το περιθώριο** |
 * | pdf | 3 | ίδια pixels **+ γεγονότα μέτρησης** στο manifest: `pageSizePt` · `embeddedScales` (ADR-340 §3.13) |
 *
 * 🔑 Μια έκβαση **παλιότερης** μεθόδου ξαναζητείται μόνη της (`needsPublishRaster`) — κανένα ξανανέβασμα αρχείου.
 * Ως τότε η παλιά εικόνα **μένει** δημοσιεύσιμη: η αγγελία δεν αδειάζει ποτέ ενόσω βγαίνει η καλύτερη.
 * ⚠️ Κάθε αλλαγή που αλλάζει **τα pixels** ενός είδους ανεβάζει **τον αριθμό εκείνου του είδους** — και μόνο.
 * ⚠️ Το ίδιο και όταν η μέθοδος **μαθαίνει νέο γεγονός** για το manifest (pdf 3): χωρίς ανέβασμα, οι υπάρχουσες εγγραφές
 *   δεν το αποκτούν ΠΟΤΕ. Ίδια pixels ⇒ ίδιο `contentHash` ⇒ ίδια ταυτότητα ⇒ **καμία** επαναπροβολή αγγελίας.
 *   (Γιατί όχι «λείπει το πεδίο ⇒ ξαναπόδωσε», όπως το `sourceFrame`: το pdf-lib μπορεί νόμιμα να μη διαβάζει ένα PDF που
 *   αποδίδεται — τότε το πεδίο θα έλειπε για πάντα και η απόδοση θα ξαναζητούνταν σε κάθε κλήση.)
 */
export const PUBLISH_RASTER_METHOD: Readonly<Record<PublishRasterKind, number>> = { dxf: 7, pdf: 3 };

/** Η καταγεγραμμένη κατάσταση του παραγώγου — πεδίο `publishRaster` της εγγραφής αρχείου. */
export type PublishRaster =
  | {
      readonly status: 'ready';
      /** Διαστάσεις του PNG σε εικονοστοιχεία — η αναλογία **του σχεδίου**, όχι σταθερό πλαίσιο. */
      readonly width: number;
      readonly height: number;
      readonly renderedAt: string;
      /** {@link PUBLISH_RASTER_METHOD} του είδους τη στιγμή της απόδοσης· απούσα = 1. */
      readonly method?: number;
      /** Ορατές οντότητες που έμειναν έξω από το πλαίσιο ως απομονωμένες (ADR-922 §3.6, μόνο DXF) — λέγεται στον κάτοχο. */
      readonly excludedOutliers?: number;
      /**
       * Πόσες σελίδες έχει το πρωτότυπο (ADR-922 §3.13, μόνο PDF). Δημοσιεύεται η **1η** (πρακτική Rightmove)· όταν είναι
       * περισσότερες, η οθόνη το **λέει** — τίποτα δεν μένει έξω σιωπηλά.
       */
      readonly sourcePages?: number;
      /**
       * sha256 (πεζό δεκαεξαδικό) των bytes του PNG — **η ταυτότητα του παραγώγου** (ADR-922 §3.8, content-addressed
       * όπως το Bazel). Απούσα σε εγγραφές πριν από το §3.8 ⇒ η ταυτότητα πέφτει σε μέθοδο + στιγμή.
       */
      readonly contentHash?: string;
      /**
       * 📍 ADR-897 §3.7 — **ποιο ορθογώνιο της πηγής δείχνει ολόκληρο το PNG** (DXF: μονάδες σχεδίου · PDF: κλάσματα
       * σελίδας). Με αυτό τα σημεία λήψης επιβιώνουν μια νέα απόδοση με άλλο κόψιμο. Απόν σε εγγραφές πριν από το §3.7
       * ⇒ {@link needsPublishRaster}: ξαναποδίδεται **χωρίς** νέα μέθοδο (ίδια pixels ⇒ ίδιο `contentHash` ⇒ ίδια ταυτότητα).
       */
      readonly sourceFrame?: SourceFrame;
      /**
       * 📐 ADR-340 §3.13 (μόνο PDF, μέθοδος ≥ 3) — το φυσικό μέγεθος της σελίδας 1 σε pt, μετά την περιστροφή. Απόν ⇒ ο
       * πελάτης ρωτά την εφεδρεία (`GET …/measurement-scale`). Ανάγνωση: `pdfMeasureFactsOfPublishRaster`.
       */
      readonly pageSizePt?: PdfPageSizePt;
      /** Κλίμακες δηλωμένες μέσα στη σελίδα (ISO 32000 `/VP`→`/Measure`), η μεγαλύτερη περιοχή πρώτη· απόν ⇒ καμία. */
      readonly embeddedScales?: readonly EmbeddedPdfScale[];
      /**
       * 🖼️ ADR-922 §3.15 (μόνο DXF) — το αποτύπωμα της όψης (ρυθμίσεις επιπέδου + πένες εταιρείας) με την οποία βγήκε η
       * εικόνα. **Μόνο ιχνηλασιμότητα** (Revit «issued sheet»): η δημοσιευμένη εικόνα ΔΕΝ ξαναβγαίνει μόνη της όταν
       * αλλάζει η όψη — {@link needsPublishRaster} δεν το κοιτά ποτέ· αλλάζει μόνο με νέα έκδοση / νέα δημοσίευση.
       */
      readonly viewDigest?: string;
      /**
       * 🏔️ ADR-866 §2.15 Φ3 (μόνο DXF, μέθοδος ≥ 5) — πόσα υψόμετρα θα δημοσίευε από το **ίδιο** αρχείο η θέση «Ανάγλυφο»
       * (`countSurveySpotHeights`: ίδιος αναγνώστης, πρόταση layers υψομέτρων, κριτής της πόρτας — ADR-920 §14.15, `dxf 7`).
       * `> 0` ⇒ η γραμμή του φακέλου προσφέρει «Δημιούργησε ανάγλυφο από αυτό». Ανάγνωση
       * **μόνο** μέσω {@link publishRasterSurveySpotHeightsOf}.
       */
      readonly surveySpotHeights?: number;
    }
  | {
      readonly status: 'failed';
      readonly failure: PublishRasterFailure;
      readonly failedAt: string;
      /** {@link PUBLISH_RASTER_METHOD} της απόπειρας· απούσα = 1. Νεότερη μέθοδος ⇒ νέα απόπειρα. */
      readonly method?: number;
      /**
       * 🏔️ Και στην αποτυχία: DXF **μόνο με σημεία** δεν αφήνει μελάνι (`empty-drawing`), αλλά τα υψόμετρά του υπάρχουν.
       */
      readonly surveySpotHeights?: number;
    };

/** Ό,τι χρειάζεται η κρίση από ένα `FileRecord` — τίποτα παραπάνω. */
export interface PublishRasterCandidate {
  readonly ext?: string;
  readonly storagePath?: string;
  readonly publishRaster?: PublishRaster;
}

/** Το είδος της πηγής — από τον **ίδιο** κατάλογο ειδών με τον αγωγό κάτοψης· `null` = δεν αποκτά εικόνα δημοσίευσης. */
export function publishRasterKindOf(file: Pick<PublishRasterCandidate, 'ext'>): PublishRasterKind | null {
  return floorplanProcessKindOf(file.ext);
}

/** Αποκτά αυτό το αρχείο εικόνα δημοσίευσης; */
export function isPublishRasterSource(file: Pick<PublishRasterCandidate, 'ext'>): boolean {
  return publishRasterKindOf(file) !== null;
}

/** Βγήκε η έκβαση με την **τρέχουσα** μέθοδο **του είδους της**; */
function isCurrentMethod(kind: PublishRasterKind, state: PublishRaster): boolean {
  return (state.method ?? 1) >= PUBLISH_RASTER_METHOD[kind];
}

/** Η έτοιμη κατάσταση — μόνο για πηγή του καταλόγου· αλλιώς `null`. */
function readyStateOf(file: PublishRasterCandidate): Extract<PublishRaster, { status: 'ready' }> | null {
  if (!isPublishRasterSource(file) || file.publishRaster?.status !== 'ready') return null;
  return file.publishRaster;
}

/**
 * **Η διαδρομή του PNG δημοσίευσης — ΜΟΝΟ όταν είναι έτοιμο**, αλλιώς `null`.
 * Ο ένας κριτής για τη φόρμα **και** τον γραφέα της βιτρίνας ⇒ ό,τι υπόσχεται η οθόνη είναι ό,τι φεύγει.
 * 🔑 Η κατάληξη (`.publish.png`) συντίθεται με **όλη** τη διαδρομή ⇒ `….dxf.publish.png` / `….pdf.publish.png`, ποτέ σύγκρουση.
 */
export function publishRasterPathOf(file: PublishRasterCandidate): string | null {
  if (readyStateOf(file) === null) return null;
  const storagePath = file.storagePath?.trim() ?? '';
  return storagePath === '' ? null : fileCompanionPath(storagePath, 'dxfPublishRaster');
}

/**
 * Πρόθεμα της ταυτότητας ανά είδος. ⚠️ Το `dxf-publish-raster:` είναι **αμετάβλητο** (ADR-922 §3.8): είναι είσοδος
 * ψησίματος σε δημοσιευμένα ράφια· άλλο string για ίδια pixels θα ξαναέψηνε κάθε κάτοψη DXF χωρίς λόγο.
 */
const REVISION_PREFIX: Readonly<Record<PublishRasterKind, string>> = {
  dxf: 'dxf-publish-raster',
  pdf: 'pdf-publish-raster',
};

/**
 * **Η ταυτότητα του PNG δημοσίευσης — ΜΟΝΟ όταν είναι έτοιμο**, αλλιώς `null` (ADR-922 §3.8).
 *
 * 🔑 Η διαδρομή του PNG είναι **σταθερή** (συνοδευτικό), άρα δεν λέει ότι άλλαξαν τα bytes. Αυτή η ταυτότητα το λέει:
 * το περιεχόμενο (`contentHash`) όπου υπάρχει — ίδια pixels ⇒ ίδια ταυτότητα ⇒ καμία άσκοπη επαναπροβολή — αλλιώς
 * μέθοδος + στιγμή απόδοσης. Ταξιδεύει ως **είσοδος ψησίματος** (`PublicShelfSource.bakeInputs`), ποτέ ως πηγή.
 */
export function publishRasterRevisionOf(file: PublishRasterCandidate): string | null {
  const kind = publishRasterKindOf(file);
  const state = readyStateOf(file);
  if (kind === null || state === null || publishRasterPathOf(file) === null) return null;
  const prefix = REVISION_PREFIX[kind];
  return state.contentHash !== undefined
    ? `${prefix}:sha256:${state.contentHash}`
    : `${prefix}:m${state.method ?? 1}@${state.renderedAt}`;
}

/** Τι λέει η οθόνη για ένα σχέδιο που **δεν** μπορεί ακόμη να δημοσιευτεί. */
export type PublishRasterProgress =
  | { readonly state: 'preparing' }
  | { readonly state: 'failed'; readonly failure: PublishRasterFailure };

/** `null` για ό,τι δεν είναι πηγή του καταλόγου ή είναι ήδη έτοιμο. */
export function publishRasterProgressOf(file: PublishRasterCandidate): PublishRasterProgress | null {
  const kind = publishRasterKindOf(file);
  if (kind === null) return null;
  const state = file.publishRaster;
  if (state?.status === 'ready') return null;
  // Αποτυχία **παλιότερης** μεθόδου ξαναδοκιμάζεται τώρα — «απέτυχε» θα ήταν ετυμηγορία που ίσως δεν ισχύει πια.
  return state?.status === 'failed' && isCurrentMethod(kind, state)
    ? { state: 'failed', failure: state.failure }
    : { state: 'preparing' };
}

/**
 * Πρέπει να **ζητηθεί** το παράγωγο; — όταν δεν ζητήθηκε ποτέ **ή** η έκβαση βγήκε με παλιότερη μέθοδο του είδους της.
 * Ο ΕΝΑΣ κριτής για τη φόρμα, το δίχτυ ασφαλείας της δημοσίευσης **και** τον ίδιο τον γραφέα (idempotency).
 */
export function needsPublishRaster(file: PublishRasterCandidate): boolean {
  const kind = publishRasterKindOf(file);
  if (kind === null) return false;
  const state = file.publishRaster;
  if (state === undefined || !isCurrentMethod(kind, state)) return true;
  // 📍 ADR-897 §3.7 — έτοιμη εικόνα χωρίς παράθυρο πηγής ⇒ ξαναποδίδεται ώστε να το αποκτήσει (ίδια μέθοδος, ίδια pixels).
  return state.status === 'ready' && readSourceFrame(state.sourceFrame) === null;
}

/** **Το παράθυρο της πηγής μιας ΕΤΟΙΜΗΣ εικόνας** (ADR-897 §3.7) — `null` όταν δεν είναι έτοιμη ή δεν το κατέγραψε. */
export function publishRasterFrameOf(file: PublishRasterCandidate): SourceFrame | null {
  return readSourceFrame(readyStateOf(file)?.sourceFrame);
}

/** Πόσες ορατές οντότητες έμειναν έξω από την εικόνα ως απομονωμένες — `0` όταν καμία ή όταν δεν είναι έτοιμη. */
export function publishRasterExcludedOf(file: PublishRasterCandidate): number {
  return readyStateOf(file)?.excludedOutliers ?? 0;
}

/** Πόσες σελίδες έχει το πρωτότυπο μιας **έτοιμης** εικόνας (ADR-922 §3.13) — `1` για DXF, μονοσέλιδο ή μη έτοιμο. */
export function publishRasterSourcePagesOf(file: PublishRasterCandidate): number {
  return readyStateOf(file)?.sourcePages ?? 1;
}

/**
 * 🏔️ **Πόσα υψόμετρα έχει αυτό το σχέδιο;** (ADR-866 §2.15 Φ3) — `null` = **δεν ξέρουμε ακόμη** (μη DXF · δεν ζητήθηκε ·
 * παλιότερη μέθοδος, που `needsPublishRaster` ξαναζητά μόνη της). Ποτέ `0` για το «δεν ξέρω»: η γραμμή θα έκρυβε για
 * πάντα μια ενέργεια που ίσως ισχύει, ή θα υποσχόταν μία που δεν ισχύει.
 */
export function publishRasterSurveySpotHeightsOf(file: PublishRasterCandidate): number | null {
  const state = file.publishRaster;
  if (publishRasterKindOf(file) !== 'dxf' || state === undefined || !isCurrentMethod('dxf', state)) return null;
  return state.surveySpotHeights ?? 0;
}
