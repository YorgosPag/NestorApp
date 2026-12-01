/**
 * @fileoverview **Τα layers μιας σκηνής DXF ως επίπεδα σχεδίου** — ο προσαρμογέας DXF του `drawing-layer-model`: λίστα από το
 *   `layersById` της σκηνής, η ορατότητα του εγγράφου, και η επιλογή του χρήστη ως **επικάλυψη** πάνω στο `layersById`.
 * @related ./drawing-layer-model · ./pdf-optional-content-layers (ο δίδυμος προσαρμογέας PDF) ·
 *   subapps/dxf-viewer/config/layer-visibility (`isLayerRenderable`, ο ΕΝΑΣ κανόνας «ζωγραφίζεται;») ·
 *   subapps/dxf-viewer/canvas-v2/dxf-canvas/dxf-entity-layer-skip (ο ΕΝΑΣ κριτής του renderer, `layerSource: 'scene'`)
 * @module lib/drawing-layers/dxf-scene-layers
 *
 * 🔑 **Καμία δεύτερη λογική ορατότητας.** Η επιλογή εφαρμόζεται γράφοντας `visible`/`frozen` σε ΑΝΤΙΓΡΑΦΟ του `layersById`·
 *   ό,τι κρύβεται το κρίνει μετά ο ίδιος κριτής που κρίνει και τον editor (`isEntityLayerSkipped`). Το έγγραφο δεν αλλάζει.
 * 🔑 **Το κλειδί είναι το `layerId` της οντότητας** — ακριβώς ό,τι ρωτά ο κριτής σε ξένη σκηνή: στο gallery το `LayerStore`
 *   είναι άδειο, άρα η εφεδρεία «κατά όνομα» δεν απαντά ποτέ (`resolveEntityLayerName` διαβάζει το store). Το ότι κάθε
 *   οντότητα ΕΧΕΙ `layerId` υπαρκτού layer το εγγυάται η φόρτωση, μία φορά (`fromDxfSceneData`, ADR-955) — όχι εδώ.
 * 🔑 **Παγωμένο = κρυφό στην κατάσταση εγγράφου** (AutoCAD `LAYFRZ`: δεν ζωγραφίζεται). Όταν ο χρήστης το ανάψει, η επικάλυψη
 *   το ξεπαγώνει **στην προβολή** — όπως το Visibility/Graphics Override του Revit, ποτέ στο αρχείο.
 */

import type { SceneLayer } from '@/subapps/dxf-viewer/types/entities';
import { isLayerRenderable } from '@/subapps/dxf-viewer/config/layer-visibility';

import type { DrawingLayerNode, HiddenLayerKeys } from './drawing-layer-model';

type LayersById = Readonly<Record<string, SceneLayer>>;

/** Μια οντότητα όπως έρχεται από οποιαδήποτε πηγή (αποθηκευμένη σκηνή · μετατρεπμένη) — το `layerId` ελέγχεται, δεν υποτίθεται. */
export interface DxfLayeredEntity {
  readonly layerId?: unknown;
}

/**
 * Το επίπεδο που κατέχει μια οντότητα της σκηνής — `null` όταν δεν δηλώνει layer ή όταν αυτό λείπει από τη σκηνή.
 * ΜΟΝΟ κατά `layerId` — ακριβώς ό,τι απαντά ο κριτής του renderer σε ξένη σκηνή (`isEntityLayerSkipped`, `'scene'`: η
 * εφεδρεία «κατά όνομα» διαβάζει το `LayerStore`, άδειο στο gallery). Μια εφεδρεία εδώ θα έκρυβε από τις έλξεις ό,τι ο
 * καμβάς συνεχίζει να ζωγραφίζει. Το `layerId` ελέγχεται σε χρόνο εκτέλεσης (η αποθηκευμένη σκηνή το τυπώνει `unknown`).
 */
export function dxfLayerKeyOf(entity: DxfLayeredEntity, layersById: LayersById): string | null {
  const { layerId } = entity;
  return typeof layerId === 'string' && layersById[layerId] ? layerId : null;
}

/** Πόσες οντότητες κατέχει κάθε layer. */
export function dxfLayerEntityCounts(
  entities: readonly DxfLayeredEntity[], layersById: LayersById,
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const entity of entities) {
    const key = dxfLayerKeyOf(entity, layersById);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Η λίστα των layers, ταξινομημένη κατά όνομα (φυσική σειρά: «Layer 2» πριν από «Layer 10», όπως ο Layer Manager). */
export function dxfLayerTree(layersById: LayersById, counts: ReadonlyMap<string, number> | null): readonly DrawingLayerNode[] {
  const collator = new Intl.Collator('el', { numeric: true, sensitivity: 'base' });
  return Object.entries(layersById)
    .map(([key, layer]): DrawingLayerNode => ({
      key, name: layer.name || key, children: [], contentCount: counts ? counts.get(key) ?? 0 : null,
      ...(layer.description?.trim() ? { description: layer.description.trim() } : {}),
    }))
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** Ό,τι το ίδιο το σχέδιο δεν ζωγραφίζει (σβηστό **ή** παγωμένο) — η «κατάσταση εγγράφου» της επαναφοράς. */
export function dxfDocumentHiddenKeys(layersById: LayersById): HiddenLayerKeys {
  return new Set(Object.entries(layersById).filter(([, layer]) => !isLayerRenderable(layer)).map(([key]) => key));
}

/**
 * Το `layersById` με την επιλογή του χρήστη ως επικάλυψη: κρυφό ⇒ `visible: false` · ορατό ⇒ `visible: true, frozen: false`.
 * Κανένα layer δεν αλλάζει ⇒ το ΙΔΙΟ αντικείμενο (σταθερή ταυτότητα για τα caches του καλούντος).
 */
export function withDxfHiddenLayers(layersById: LayersById, hidden: HiddenLayerKeys): LayersById {
  let changed = false;
  const next: Record<string, SceneLayer> = {};
  for (const [key, layer] of Object.entries(layersById)) {
    const wantVisible = !hidden.has(key);
    if (isLayerRenderable(layer) === wantVisible) {
      next[key] = layer;
      continue;
    }
    changed = true;
    next[key] = wantVisible ? { ...layer, visible: true, frozen: false } : { ...layer, visible: false };
  }
  return changed ? next : layersById;
}
