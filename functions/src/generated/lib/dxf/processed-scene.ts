// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/dxf/processed-scene.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:2cb5691f071ac72a3494c0622201b59525124d52b3d0f70bbe6ce1b844e67cee

/**
 * =============================================================================
 * SSoT: επεξεργασμένο DXF JSON → σκηνή απόδοσης (ADR-922 §3.10)
 * =============================================================================
 *
 * Ο ΕΝΑΣ αναγνώστης του `.dxf.processed.json` / `.scene.json` για όποιον ζωγραφίζει μικρογραφία. Υπήρχε δύο φορές ως
 * `extractScene` (Cloud Function `dxf-thumbnail-onfinalize` + Next `dxf-thumbnail-selfheal`), ίδιο σώμα σε δύο αντίγραφα.
 *
 * Δέχεται **δύο γενιές** του αποθηκευμένου σχήματος:
 * - **παλιό**: `layers` με κλειδί το **όνομα** και `entity.layer` = όνομα·
 * - **σημερινό** (ADR-358, σταθερή ταυτότητα layer): `layersById` με κλειδί το **id** και `entity.layerId`, χωρίς
 *   `entity.layer`. 🔴 Μετρημένο ζωντανά 2026-11-29 (`file_227cec18…`): ο αναγνώστης διάβαζε μόνο το `layers` ⇒ **κανένα**
 *   layer δεν βρισκόταν ⇒ χάνονταν τα χρώματα **και** δεν κρυβόταν **κανένα** OFF/FROZEN layer.
 * Η μετάφραση γίνεται **εδώ, στο σύνορο**, μία φορά: ο σειριοποιητής μένει στο ένα σχήμα (όνομα), όπως και ο parser
 * της δημοσίευσης (`parseDxfScene`).
 *
 * Επίπεδο (`{ entities, … }`) ή φωλιασμένο (`{ scene: { … } }`). Κρατά οντότητες με `type` συμβολοσειρά· κενή σκηνή ⇒
 * `null` (ο καλών αποφασίζει τι λέει).
 *
 * ⚠️ Φορητό: προβάλλεται αυτούσιο στα Functions (ADR-874, `.functions-projection.json`) ⇒ **μόνο** σχετικές
 * εισαγωγές προβεβλημένων modules.
 *
 * @module lib/dxf/processed-scene
 */

import type {
  DxfSceneBoundsLike,
  DxfSceneEntityLike,
  DxfSceneInput,
  DxfSceneLayerLike,
} from '../../services/dxf-raster/svg-from-dxf-scene';

type RawRecord = Record<string, unknown>;

function isRecord(value: unknown): value is RawRecord {
  return value !== null && typeof value === 'object';
}

function isSceneEntity(value: unknown): value is DxfSceneEntityLike {
  return isRecord(value) && typeof value.type === 'string';
}

/** Ό,τι χρειάζεται ο σειριοποιητής από ένα layer — χρώμα + οι δύο διακόπτες απόκρυψης. */
function layerLikeOf(raw: RawRecord): DxfSceneLayerLike {
  return {
    color: typeof raw.color === 'string' ? raw.color : undefined,
    visible: typeof raw.visible === 'boolean' ? raw.visible : undefined,
    frozen: typeof raw.frozen === 'boolean' ? raw.frozen : undefined,
  };
}

/** Σημερινό σχήμα: `layersById` (κλειδί id) ⇒ layers με κλειδί το **όνομα** + χάρτης id → όνομα. */
function layersFromById(byId: RawRecord): { layers: Record<string, DxfSceneLayerLike>; nameOfId: Map<string, string> } {
  const layers: Record<string, DxfSceneLayerLike> = {};
  const nameOfId = new Map<string, string>();
  for (const [id, raw] of Object.entries(byId)) {
    if (!isRecord(raw) || typeof raw.name !== 'string') continue;
    layers[raw.name] = layerLikeOf(raw);
    nameOfId.set(id, raw.name);
  }
  return { layers, nameOfId };
}

/**
 * Η οντότητα με `layer` = το όνομα του layer που δείχνει το `layerId` — **id-first** (ADR-358: το `layerId` είναι ο
 * κανονικός δεσμός, το `layer` το παλιό πεδίο ονόματος). Όταν το id δεν λύνεται, η οντότητα μένει όπως ήρθε.
 */
function withLayerName(entity: DxfSceneEntityLike, nameOfId: ReadonlyMap<string, string>): DxfSceneEntityLike {
  const name = typeof entity.layerId === 'string' ? nameOfId.get(entity.layerId) : undefined;
  return name === undefined ? entity : { ...entity, layer: name };
}

/** Η σκηνή του επεξεργασμένου JSON, ή `null` όταν δεν έχει καμία οντότητα. */
export function processedSceneFromJson(raw: unknown): DxfSceneInput | null {
  if (!isRecord(raw)) return null;
  const source = isRecord(raw.scene) ? raw.scene : raw;
  const entitiesRaw = raw.entities ?? source.entities;
  if (!Array.isArray(entitiesRaw)) return null;
  const entities = entitiesRaw.filter(isSceneEntity);
  if (entities.length === 0) return null;
  const bounds = (raw.bounds ?? source.bounds) as DxfSceneBoundsLike | undefined;

  const byName = raw.layers ?? source.layers;
  if (isRecord(byName)) {
    return { entities, layers: byName as Record<string, DxfSceneLayerLike>, bounds };
  }
  const byId = raw.layersById ?? source.layersById;
  if (!isRecord(byId)) return { entities, layers: undefined, bounds };
  const { layers, nameOfId } = layersFromById(byId);
  return { entities: entities.map((e) => withLayerName(e, nameOfId)), layers, bounds };
}
