// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/dxf-thumbnail-recipe.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:0192a4c90e0b5c52e5f2ba53d46e2ed78e86782fd70262710c9af064f30a4dca

/**
 * =============================================================================
 * Η ΣΥΝΤΑΓΗ ΤΗΣ ΜΙΚΡΟΓΡΑΦΙΑΣ DXF (1200×800) — ADR-922 §3.10
 * =============================================================================
 *
 * Η μικρογραφία απαντά «τι αρχείο είναι αυτό;» (κάρτες, PDF, showcase). Ρωτούσε τα όρια του **viewer**
 * (`scene.bounds`) και ζωγράφιζε τα FROZEN layers ⇒ ίδιο ελάττωμα με την εικόνα δημοσίευσης πριν το §3.6 (λευκό
 * τοπογραφικό από γραμμές μηδενικού μήκους στο (0,0) · κενό 32 m από κρυμμένες ισοϋψείς).
 *
 * Εδώ ζει η **συνταγή** των δύο παραγωγών του server (Cloud Function · Next self-heal). Ο τρίτος, ο browser
 * (`thumbnail-generator`), παίρνει τον ίδιο κριτή **ορατότητας** αλλά κρατά το πλαίσιό του: ζωγραφίζει και **κείμενα**,
 * που εδώ δεν είναι ακόμη μελάνι (§5.5) — πλαίσιο μόνο από γραμμές θα έκοβε τις ετικέτες του.
 *
 * Η συνταγή:
 * - πλαίσιο = **το μελάνι** (`publishFramingOf`, ο ίδιος κριτής με τη δημοσίευση)·
 * - ορατότητα = `isLayerRenderable` (μέσα στον σειριοποιητή)·
 * - **μένουν** τα χρώματα των layers και το 1200×800 — αυτά είναι η ταυτότητα της μικρογραφίας, όχι ελάττωμα.
 *
 * 🔑 **Έκδοση συνταγής** (Bazel action key · Cloudinary named transformation): το παράγωγο σφραγίζεται με
 * {@link DXF_THUMBNAIL_METHOD}· νεότερη συνταγή ⇒ μπαγιάτικη μικρογραφία ⇒ ξαναποδίδεται. Τη σφραγίδα τη γράφει
 * **μόνο ο server** (`firestore.rules#measuredKeys`).
 *
 * 🔑 **Έκδοση περιεχομένου** (§3.12 · Google Drive: η μικρογραφία ακυρώνεται σε κάθε αλλαγή περιεχομένου · Autodesk APS:
 * κάθε παράγωγο ανήκει σε έκδοση): το παράγωγο σφραγίζεται και με το `revision` της σκηνής που απέδωσε
 * (`thumbnailSourceRevision`)· τρέχουσα = **ακριβώς** αυτή η έκδοση ή νεότερη, ποτέ «πρόσφατη ημερομηνία».
 *
 * 🔑 **Αποτύπωμα όψης** (§3.15 · Revit: η όψη τυπώνεται με ΤΙΣ ΔΙΚΕΣ ΤΗΣ ρυθμίσεις · ArchiCAD Pen Set): ρυθμίσεις
 * επιπέδου + πένες εταιρείας **δεν** έχουν `revision` στο `files/{id}` ⇒ σφραγίζονται ως αποτύπωμα
 * (`thumbnailViewDigest`, `plan-view.ts`)· {@link isThumbnailCurrentFor} κρίνει και τις τρεις εισόδους μαζί.
 *
 * ⚠️ Φορητό: προβάλλεται αυτούσιο στα Functions (ADR-874) ⇒ **μόνο** σχετικές εισαγωγές προβεβλημένων modules.
 *
 * @module services/dxf-raster/dxf-thumbnail-recipe
 */

import { FILE_COMPANION_KINDS, fileCompanionPath, type FileCompanionHome } from '../../lib/files/file-companion-objects';
import { DEFAULT_PLAN_VIEW_DIGEST } from './plan-view';
import { publishFramingOf, type PublishFraming } from './publish-ink-bounds';
import type { DxfSceneInput } from './svg-from-dxf-scene';

/**
 * Η τρέχουσα μέθοδος της μικρογραφίας. Απούσα στην εγγραφή = 1 (πλαίσιο «όλων των οντοτήτων», FROZEN ορατά).
 * 2 = μελάνι + FROZEN κρυφά, αλλά ο αναγνώστης δεν έβλεπε το σημερινό `layersById` (άχρωμη, χωρίς απόκρυψη — μόνο σε
 * ζωντανή επαλήθευση dev, 2026-11-29)· 3 = + `layersById` στο σύνορο (`processedSceneFromJson`)· **4** = μελάνι χαρτιού
 * (`lib/color/paper-ink`: ACI 7 / λευκό ⇒ μαύρο — η μικρογραφία λευκών layers ήταν σχεδόν άδεια)· **5** = κείμενα ως
 * αληθινά περιγράμματα γλύφων με τις όψεις του καμβά (ADR-922 §5.1 — ως τότε `<text>` χωρίς γραμματοσειρά ⇒ κανένα κείμενο)·
 * **6** = ο server ζωγραφίζει ό,τι ο καμβάς από τον ΙΔΙΟ πυρήνα (ADR-922 §3.14): `lwpolyline` (ισοϋψείς, με bulge/εξομάλυνση),
 * διαστάσεις με τον αριθμό τους, περίγραμμα εδάφους, έλλειψη/spline/ορθογώνιο — ως τότε παραλείπονταν σιωπηλά.
 * Ανέβασέ τη σε **κάθε** αλλαγή που αλλάζει τα pixels — αλλιώς οι παλιές μικρογραφίες δεν ξαναβγαίνουν ποτέ.
 */
export const DXF_THUMBNAIL_METHOD = 6;

/**
 * Πόσα δευτερόλεπτα ησυχίας μετά από αποθήκευση σκηνής πριν ξαναποδοθεί η μικρογραφία (ADR-922 §3.12). Το auto-save
 * γράφει ~2s μετά από κάθε παύση ⇒ μια συνεδρία σχεδίασης γεννά δεκάδες `revision`· η εργασία κάθε revision
 * **παραλείπεται** αν στο μεταξύ ήρθε νεότερο ⇒ μία απόδοση ανά ριπή, πάντα της τελευταίας.
 * 🔒 Είναι και η εγγύηση κατά της οπισθοδρόμησης: μια απόδοση ελέγχει το revision **ακριβώς πριν** ανεβάσει το PNG· νεότερη
 * εργασία τρέχει το νωρίτερο τόσα δευτερόλεπτα μετά τη νεότερη αποθήκευση — πολύ μετά το ανέβασμα (≪ 1s).
 */
export const DXF_THUMBNAIL_SETTLE_SECONDS = 20;

/** Τα πεδία της εγγραφής αρχείου που κρίνουν αν η μικρογραφία είναι τρέχουσα και από πού αποδίδεται. */
export interface ThumbnailStampLike {
  readonly thumbnailUrl?: unknown;
  readonly thumbnailStoragePath?: unknown;
  readonly thumbnailMethod?: unknown;
  /** Το `revision` της σκηνής από την οποία βγήκε η μικρογραφία (ADR-922 §3.12) — μόνο ο server το γράφει. */
  readonly thumbnailSourceRevision?: unknown;
  /** Το αποτύπωμα της όψης (ρυθμίσεις επιπέδου + πένες) με την οποία αποδόθηκε (ADR-922 §3.15) — μόνο ο server. */
  readonly thumbnailViewDigest?: unknown;
  /** Η έκδοση της σκηνής — `newVersion = existing + 1`, γράφεται ΜΟΝΟ από το `POST /api/cad-files`. */
  readonly revision?: unknown;
  readonly storagePath?: unknown;
  readonly processedData?: unknown;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function positiveIntegerOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/** Η έκδοση της σκηνής της εγγραφής· `null` ⇒ καμία αποθήκευση σκηνής ποτέ (το περιεχόμενο είναι της εισαγωγής). */
export function sceneRevisionOf(record: ThumbnailStampLike): number | null {
  return positiveIntegerOrNull(record.revision);
}

/** Από ποια έκδοση σκηνής βγήκε η μικρογραφία· `null` ⇒ χωρίς σφραγίδα (της εισαγωγής: browser ή server πριν το §3.12). */
export function thumbnailSourceRevisionOf(record: ThumbnailStampLike): number | null {
  return positiveIntegerOrNull(record.thumbnailSourceRevision);
}

/**
 * Χρειάζεται ο server να (ξανα)αποδώσει τη μικρογραφία; `false` ⇒ άφησέ την.
 *
 * Δύο ερωτήσεις, και οι δύο πρέπει να απαντούν «ναι» (πρότυπο Autodesk APS: κάθε παράγωγο δένεται σε **έκδοση**):
 * 1. **Συνταγή** — μικρογραφία του server (έχει `thumbnailStoragePath`) ⇒ `thumbnailMethod >= DXF_THUMBNAIL_METHOD`
 *    (απούσα = 1). Η μικρογραφία του browser (`floorplan-save-orchestrator`, με κείμενα) δεν έχει συνταγή του server.
 * 2. **Περιεχόμενο** (§3.12) — καμία αποθήκευση σκηνής (`revision` απόν) ⇒ η εικόνα της εισαγωγής ισχύει. Αλλιώς
 *    τρέχουσα **μόνο** με σφραγίδα `thumbnailSourceRevision >= revision`. Χωρίς σφραγίδα ⇒ βγήκε από την εισαγωγή, ενώ
 *    το σχέδιο αποθηκεύτηκε από τότε ⇒ μπαγιάτικη, όποιος κι αν την έφτιαξε. Ποτέ σύγκριση χρόνων.
 */
export function isThumbnailCurrent(record: ThumbnailStampLike): boolean {
  if (!isNonEmptyString(record.thumbnailUrl)) return false;
  if (isNonEmptyString(record.thumbnailStoragePath)) {
    const method = typeof record.thumbnailMethod === 'number' ? record.thumbnailMethod : 1;
    if (method < DXF_THUMBNAIL_METHOD) return false;
  }
  const revision = sceneRevisionOf(record);
  if (revision === null) return true;
  const source = thumbnailSourceRevisionOf(record);
  return source !== null && source >= revision;
}

/**
 * Με ποια όψη αποδόθηκε η μικρογραφία του server. Απούσα σφραγίδα ⇒ **ουδέτερη** όψη: κάθε απόδοση πριν το §3.15
 * αγνοούσε επίπεδο και πένες, δηλαδή ζωγράφιζε ακριβώς την όψη των προεπιλογών — δήλωση αλήθειας, όχι μαντεψιά.
 */
export function thumbnailViewDigestOf(record: ThumbnailStampLike): string {
  return isNonEmptyString(record.thumbnailViewDigest) ? record.thumbnailViewDigest : DEFAULT_PLAN_VIEW_DIGEST;
}

/**
 * **Τρέχουσα για ΑΥΤΗ την όψη;** (ADR-922 §3.15 — πρότυπο Bazel action key: το κλειδί είναι **όλες** οι είσοδοι).
 * {@link isThumbnailCurrent} (συνταγή + περιεχόμενο) **και**, για μικρογραφία του server, ίδιο αποτύπωμα όψης.
 * Η μικρογραφία του browser (χωρίς `thumbnailStoragePath`) βγήκε με τις ζωντανές ρυθμίσεις του viewer — δεν έχει
 * όψη του server να συγκριθεί, όπως δεν έχει και συνταγή.
 *
 * Το record-only {@link isThumbnailCurrent} μένει για όποιον κρίνει **μόνο** αλλαγή περιεχομένου (trigger `revision`).
 */
export function isThumbnailCurrentFor(record: ThumbnailStampLike, viewDigest: string): boolean {
  if (!isThumbnailCurrent(record)) return false;
  if (!isServerThumbnail(record)) return true;
  return thumbnailViewDigestOf(record) === viewDigest;
}

/** Μικρογραφία του server (έχει δικό του αντικείμενο στον κάδο) — μόνο αυτή έχει συνταγή και όψη του server. */
export function isServerThumbnail(record: ThumbnailStampLike): boolean {
  return isNonEmptyString(record.thumbnailStoragePath);
}

/**
 * 🔒 **Επιτρέπεται να σφραγίσει αυτή η απόδοση;** — ο φρουρός μέσα στο transaction πριν γραφτεί η σφραγίδα (CAS).
 * Μια απόδοση της έκδοσης `rendered` **δεν** πατά ποτέ σφραγίδα νεότερης έκδοσης· ίδια έκδοση επιτρέπεται (ιδεμπότητα,
 * νέα συνταγή). Απόδοση χωρίς έκδοση (εισαγωγή) δεν πατά ποτέ σφραγισμένη.
 */
export function mayStampThumbnail(record: ThumbnailStampLike, rendered: number | null): boolean {
  const existing = thumbnailSourceRevisionOf(record);
  if (existing === null) return true;
  return rendered !== null && rendered >= existing;
}

/** Ένα αντικείμενο στον κάδο, με τον κάδο **του είδους του** (μητρώο συνοδευτικών, ADR-899 §2.2). */
export interface ThumbnailObjectRef {
  readonly path: string;
  readonly home: FileCompanionHome;
}

/** Τι διαβάζει και πού γράφει μια απόδοση μικρογραφίας — η ΜΙΑ απάντηση για Cloud Function και self-heal. */
export interface ThumbnailRenderPlan {
  /** Η σκηνή που δείχνει **σήμερα** η εγγραφή: `.scene.json` του auto-save, αλλιώς το `.processed.json` της εισαγωγής. */
  readonly source: ThumbnailObjectRef;
  /** Η μικρογραφία: δίπλα στο πρωτότυπο· εγγραφή χωρίς πρωτότυπο (γέννηση από τον viewer) ⇒ δίπλα στη σκηνή. */
  readonly target: ThumbnailObjectRef;
  /** Η έκδοση της σκηνής που αποδίδεται — αυτή σφραγίζεται. */
  readonly sourceRevision: number | null;
}

function processedDataPathOf(record: ThumbnailStampLike): string | null {
  const processed = record.processedData;
  if (typeof processed !== 'object' || processed === null) return null;
  const path = (processed as { readonly processedDataPath?: unknown }).processedDataPath;
  return isNonEmptyString(path) ? path : null;
}

const CAD_SCENE_SUFFIX = FILE_COMPANION_KINDS.cadScene.suffix;

/**
 * Εγγραφή → σχέδιο απόδοσης. `null` ⇒ δεν υπάρχει σκηνή να αποδοθεί (ούτε πρωτότυπο ούτε σκηνή).
 *
 * 🔴 Γιατί υπάρχει (ADR-922 §3.12): ο Cloud Function διάβαζε **πάντα** το `.processed.json` — το σχέδιο της
 * **εισαγωγής** — ενώ το auto-save γράφει το `.scene.json` (και ξαναδείχνει εκεί το `processedDataPath`). Το self-heal
 * διάβαζε το σωστό αρχείο αλλά από τον κάδο της εγγραφής, ενώ το `.scene.json` ζει στον κάδο του **είδους** του
 * (`cadScene.home`). Δύο αδελφά, δύο διαφορετικά λάθη ⇒ μία συνάρτηση.
 */
export function thumbnailRenderPlanOf(record: ThumbnailStampLike): ThumbnailRenderPlan | null {
  const original = isNonEmptyString(record.storagePath) ? record.storagePath : null;
  const pointed = processedDataPathOf(record);
  const scene = pointed !== null && pointed.endsWith(CAD_SCENE_SUFFIX) ? pointed : null;
  const sourceRevision = sceneRevisionOf(record);

  const source: ThumbnailObjectRef | null = scene !== null
    ? { path: scene, home: FILE_COMPANION_KINDS.cadScene.home }
    : original !== null
      ? { path: pointed ?? fileCompanionPath(original, 'dxfProcessedScene'), home: FILE_COMPANION_KINDS.dxfProcessedScene.home }
      : null;
  if (source === null) return null;

  // Χωρίς πρωτότυπο, το όνομα χτίζεται σαν να ήταν `{στέλεχος σκηνής}.dxf` ⇒ ίδιο σχήμα `{fileId}.dxf.thumbnail.png`,
  // που ο φρουρός του purge (`isCompanionPathOf`, πρόθεμα `fileId.`) ήδη αναγνωρίζει.
  const target: ThumbnailObjectRef = original !== null
    ? { path: fileCompanionPath(original, 'dxfRasterThumbnail'), home: FILE_COMPANION_KINDS.dxfRasterThumbnail.home }
    : { path: fileCompanionPath(`${source.path.slice(0, -CAD_SCENE_SUFFIX.length)}.dxf`, 'dxfRasterThumbnail'), home: FILE_COMPANION_KINDS.cadScene.home };

  return { source, target, sourceRevision };
}

/** Η σκηνή έτοιμη για τον rasterizer + πώς πλαισιώθηκε (τα αδέσποτα που έμειναν έξω καταγράφονται). */
export interface ThumbnailScene {
  readonly scene: DxfSceneInput;
  readonly framing: PublishFraming;
}

/**
 * Σκηνή → σκηνή μικρογραφίας. Καθαρή συνάρτηση. Όταν τίποτα δεν βάφεται, μένουν τα όρια της σκηνής (ο σειριοποιητής
 * βγάζει τότε άδειο καμβά — η μικρογραφία δεν αρνείται, απλώς δείχνει ότι το αρχείο είναι κενό).
 */
export function thumbnailSceneOf(scene: DxfSceneInput): ThumbnailScene {
  const framing = publishFramingOf(scene.entities, scene.layers);
  return { scene: { ...scene, bounds: framing.bounds ?? scene.bounds }, framing };
}
