// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/dxf-thumbnail-recipe.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:aed73571cd73d3f0f214fbe1e7f6ffa07b484e990c222cc1632adacd876b0e57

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
 * ⚠️ Φορητό: προβάλλεται αυτούσιο στα Functions (ADR-874) ⇒ **μόνο** σχετικές εισαγωγές προβεβλημένων modules.
 *
 * @module services/dxf-raster/dxf-thumbnail-recipe
 */

import { publishFramingOf, type PublishFraming } from './publish-ink-bounds';
import type { DxfSceneInput } from './svg-from-dxf-scene';

/**
 * Η τρέχουσα μέθοδος της μικρογραφίας. Απούσα στην εγγραφή = 1 (πλαίσιο «όλων των οντοτήτων», FROZEN ορατά).
 * 2 = μελάνι + FROZEN κρυφά, αλλά ο αναγνώστης δεν έβλεπε το σημερινό `layersById` (άχρωμη, χωρίς απόκρυψη — μόνο σε
 * ζωντανή επαλήθευση dev, 2026-11-29)· **3** = + `layersById` στο σύνορο (`processedSceneFromJson`).
 * Ανέβασέ τη σε **κάθε** αλλαγή που αλλάζει τα pixels — αλλιώς οι παλιές μικρογραφίες δεν ξαναβγαίνουν ποτέ.
 */
export const DXF_THUMBNAIL_METHOD = 3;

/** Τα πεδία της εγγραφής αρχείου που κρίνουν αν η μικρογραφία είναι τρέχουσα. */
export interface ThumbnailStampLike {
  readonly thumbnailUrl?: unknown;
  readonly thumbnailStoragePath?: unknown;
  readonly thumbnailMethod?: unknown;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Χρειάζεται ο server να (ξανα)αποδώσει τη μικρογραφία; `false` ⇒ άφησέ την.
 *
 * - Καμία μικρογραφία ⇒ **όχι** τρέχουσα (απόδωσέ τη).
 * - Μικρογραφία **του server** (έχει `thumbnailStoragePath` — το γράφουν ΜΟΝΟ το Cloud Function και το self-heal) ⇒
 *   τρέχουσα μόνο αν `thumbnailMethod >= DXF_THUMBNAIL_METHOD` (απούσα = 1).
 * - Μικρογραφία **του browser** (`floorplan-save-orchestrator`: 300×200, **με κείμενα**, χωρίς `thumbnailStoragePath`)
 *   ⇒ τρέχουσα. Ο server ξαναποδίδει **μόνο ό,τι έφτιαξε ο ίδιος**: η δική του δεν έχει ακόμη κείμενα (ADR-922 §5.1),
 *   και η αντικατάσταση θα άνοιγε κούρσα με το `finalizeFileRecord` του πελάτη.
 */
export function isThumbnailCurrent(record: ThumbnailStampLike): boolean {
  if (!isNonEmptyString(record.thumbnailUrl)) return false;
  if (!isNonEmptyString(record.thumbnailStoragePath)) return true;
  const method = typeof record.thumbnailMethod === 'number' ? record.thumbnailMethod : 1;
  return method >= DXF_THUMBNAIL_METHOD;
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
