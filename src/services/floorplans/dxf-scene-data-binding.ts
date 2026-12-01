/**
 * 🏢 SSoT — η ΑΝΤΙΣΤΡΟΦΗ προβολή: αποθηκευμένο/σερβιρισμένο `DxfSceneData` → `SceneModel` με ΜΙΑ ταυτότητα layer (ADR-955 Δ13).
 *
 * Χωριστά από το `dxf-scene-data-projection.ts` επίτηδες: εδώ μπαίνει η μετανάστευση layers του editor
 * (`dxf-scene-migration`, μαζί με τον κατάλογο τύπων γραμμής). Όσοι ζητούν μόνο `toDxfSceneData` (προεπισκόπηση DXF,
 * server route, processor) δεν την κουβαλούν (CHECK 3.34 G — μετρήθηκε ότι αλλιώς έμπαινε στις διαδρομές quotes).
 *
 * @module services/floorplans/dxf-scene-data-binding
 */

import type { SceneModel } from '@/subapps/dxf-viewer/types/scene';
import type { Entity, SceneLayer } from '@/subapps/dxf-viewer/types/entities';
import { EMPTY_BOUNDS } from '@/subapps/dxf-viewer/config/geometry-constants';
import {
  deriveLayersByIdFromEntities,
  migrateLayersById,
  migrateSceneLayerV1ToV2,
} from '@/subapps/dxf-viewer/services/dxf-scene-migration';
import { matchLayerEntry } from '@/lib/drawing-layers/layer-visibility-state';
import type { DxfSceneData } from '@/types/file-record';
import { DEFAULT_LAYER_NAME } from '@/services/floorplans/dxf-scene-data-projection';

/** Ένα layer όπως διαβάζεται από αποθηκευμένο JSON — άγνωστο σχήμα, ελέγχεται πεδίο-πεδίο από τη μετανάστευση. */
type RawSceneLayer = Partial<SceneLayer> & Record<string, unknown>;

/** Τα δύο σχήματα που φτάνουν στη φόρτωση: `SceneModel` του editor (`layersById`) ή `DxfSceneData` (`layers` κατά όνομα). */
interface PersistedSceneShape {
  readonly layersById?: Record<string, RawSceneLayer>;
  readonly layers?: Record<string, RawSceneLayer>;
  readonly bounds?: SceneModel['bounds'];
  readonly units?: SceneModel['units'];
}

/**
 * Τα layers **με κλειδί το δικό τους id** — η ταυτότητα στην οποία δείχνει το `entity.layerId`. Το `DxfSceneData` τα
 * κλειδώνει κατά όνομα, αλλά κάθε τιμή κουβαλά το πλήρες `SceneLayer` (με `id`)· όνομα ως κλειδί μόνο όταν id δεν υπάρχει
 * (παλιά αρχεία). Η μετανάστευση κρατά ΟΛΑ τα πεδία (frozen · linetype · lineweight), όχι μόνο χρώμα/ορατότητα.
 */
function layersByOwnId(shape: PersistedSceneShape, entities: readonly unknown[]): Record<string, SceneLayer> {
  if (shape.layersById && Object.keys(shape.layersById).length > 0) return migrateLayersById(shape.layersById);
  const result: Record<string, SceneLayer> = {};
  for (const [name, layer] of Object.entries(shape.layers ?? {})) {
    const key = typeof layer.id === 'string' && layer.id.length > 0 ? layer.id : name;
    result[key] = migrateSceneLayerV1ToV2(key, { ...layer, id: key, name: typeof layer.name === 'string' ? layer.name : name });
  }
  return Object.keys(result).length > 0 ? result : deriveLayersByIdFromEntities(entities);
}

/**
 * Κάθε οντότητα δείχνει σε **υπαρκτό** layer μέσω `layerId`. Ό,τι ήδη δείχνει μένει το ΙΔΙΟ αντικείμενο· τα υπόλοιπα
 * (παλιά αρχεία με μόνο `layer` όνομα · id που δεν υπάρχει) ταυτίζονται με τον ΕΝΑ κανόνα `matchLayerEntry` (id πρώτα,
 * όνομα μετά, χωρίς πεζά/κεφαλαία) και, αν τίποτα, πέφτουν στο «0» όπως στο AutoCAD.
 */
function bindEntityLayers(entities: readonly unknown[], layersById: Record<string, SceneLayer>): Entity[] {
  const candidates = Object.values(layersById);
  const byId = (id: string): SceneLayer | undefined => layersById[id];
  const fallback = matchLayerEntry({ layerId: '', layerName: DEFAULT_LAYER_NAME }, byId, candidates);
  return entities.map((entity) => {
    const e = entity as { readonly layerId?: unknown; readonly layer?: unknown };
    if (typeof e.layerId === 'string' && layersById[e.layerId]) return entity;
    const layer = matchLayerEntry({
      layerId: typeof e.layerId === 'string' ? e.layerId : '',
      layerName: typeof e.layer === 'string' ? e.layer : DEFAULT_LAYER_NAME,
    }, byId, candidates) ?? fallback;
    return layer ? { ...e, layerId: layer.id } : entity;
  }) as Entity[];
}

/**
 * **Η αντίστροφη του `toDxfSceneData`** (ADR-955): ό,τι αποθηκεύτηκε ή σερβιρίστηκε ⇒ `SceneModel` με **ένα**
 * κλειδί ταυτότητας, το id. Μετά από εδώ renderer, μετρητής, έλξεις και επιλογή ρωτούν ΜΟΝΟ `layerId` — καμία εφεδρεία
 * κατά όνομα στους καταναλωτές. 🔴 Πριν, το gallery ξαναχτίζε το `layersById` με κλειδί το ΟΝΟΜΑ ενώ οι οντότητες
 * έδειχναν `lyr_<uuid>` ⇒ κάθε layer «κενό» και καμία απόκρυψη δεν έπιανε.
 */
export function fromDxfSceneData(data: DxfSceneData): SceneModel {
  const shape = data as unknown as PersistedSceneShape;
  const layersById = layersByOwnId(shape, data.entities);
  return {
    entities: bindEntityLayers(data.entities, layersById),
    layersById,
    bounds: shape.bounds ?? { ...EMPTY_BOUNDS },
    units: shape.units ?? 'mm',
  };
}
