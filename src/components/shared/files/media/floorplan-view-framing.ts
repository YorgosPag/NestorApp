/**
 * =============================================================================
 * ADR-955 Δ14 — ΤΟ ΚΑΔΡΟ ΤΟΥ ΘΕΑΤΗ = ΤΟ ΜΕΛΑΝΙ, ΟΧΙ ΚΑΘΕ ΣΥΝΤΕΤΑΓΜΕΝΗ ΤΟΥ ΑΡΧΕΙΟΥ
 * =============================================================================
 *
 * Το gallery έκανε «προσαρμογή στην οθόνη» στο `computeSceneBounds`: κάθε οντότητα, ζωγραφίζεται ή όχι. Μετρημένο στον
 * φάκελο ιδιοκτήτη (2026-12-01): το τοπογραφικό έχει **12 γραμμές μηδενικού μήκους στο (0,0)** ⇒ πλαίσιο 0…17.178 και το
 * σχέδιο ένα σημάδι στη δεξιά άκρη· η κάτοψη έχει 11 ισοϋψείς σε layer **OFF + FROZEN** ⇒ κενό ~32 m. Η εικόνα δημοσίευσης
 * το είχε ήδη λύσει (ADR-922 §3.6) — εδώ ρωτάμε τον **ΙΔΙΟ** κριτή (`publishFramingOf`), όχι δεύτερη απάντηση.
 *
 * Μία διαφορά, ρητή: ο server πλαισιώνει μόνο ό,τι **ο ίδιος** βάφει· ο θεατής ζωγραφίζει τα πάντα με τη μηχανή του editor
 * (hatch · block · κείμενο με όψη που ίσως δεν φορτώθηκε ακόμη). Για όσα ο κριτής μελανιού δεν απαντά, το κουτί έρχεται
 * από το **Zoom Extents του editor** (`getEntityBounds`) — ό,τι ζωγραφίζεται δεν κόβεται. Οι άπειρες γραμμές κατασκευής
 * (XLINE/RAY) μένουν εκτός, όπως στο AutoCAD (ο editor δεν τους δίνει κουτί).
 *
 * 🔑 Η κατάσταση layers είναι του **ΕΓΓΡΑΦΟΥ** (`scene.layers`), ποτέ η «Απόκρυψη» του ανθρώπου: το κρύψιμο ενός layer δεν
 * μετακινεί την προβολή (Autodesk Viewer · Figma). Ένα πλαίσιο ανά σκηνή (WeakMap) — καμβάς · επικαλύψεις · κλικ · μέτρηση
 * διαβάζουν την ΙΔΙΑ τιμή, άρα μένουν ευθυγραμμισμένα.
 *
 * @module components/shared/files/media/floorplan-view-framing
 */

import type { DxfSceneData } from '@/types/file-record';
import type { SceneBounds } from '@/lib/dxf-scene/scene-fit-transform';
import { computeSceneBounds } from '@/lib/dxf-scene/scene-bounds';
import { publishFramingOf, type InkEntityLike } from '@/services/dxf-raster/publish-ink-bounds';
import { getEntityBounds, type BoundsEntity } from '@/subapps/dxf-viewer/systems/zoom/utils/bounds-entity';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('floorplan-view-framing');

/** Το κουτί του Zoom Extents του editor — η εφεδρεία για ό,τι ο κριτής μελανιού δεν απαντά. */
function editorBoxOf(entity: InkEntityLike): SceneBounds | null {
  return getEntityBounds(entity as unknown as BoundsEntity);
}

const boundsByScene = new WeakMap<DxfSceneData, SceneBounds>();

/**
 * **Το κάδρο της προβολής** μιας σκηνής του gallery. Τίποτα δεν αφήνει μελάνι ⇒ τα γεωμετρικά όρια (η σημερινή
 * συμπεριφορά), ώστε ο καμβάς να έχει πάντα μετασχηματισμό. Ίδια σκηνή ⇒ ίδιο αντικείμενο.
 */
export function floorplanViewBoundsOf(scene: DxfSceneData): SceneBounds {
  const cached = boundsByScene.get(scene);
  if (cached) return cached;
  const framing = publishFramingOf(scene.entities, scene.layers, { fallbackBoxOf: editorBoxOf });
  // ADR-922 §3.6 — ποτέ σιωπηλά: ό,τι έμεινε έξω από το κάδρο ως απομονωμένο, μετριέται.
  if (framing.excludedOutliers > 0) {
    logger.info('Floorplan view framing left isolated strays outside the frame', {
      excludedOutliers: framing.excludedOutliers, inkedEntities: framing.inkedEntities,
    });
  }
  const bounds = framing.bounds ?? computeSceneBounds(scene.entities);
  boundsByScene.set(scene, bounds);
  return bounds;
}
