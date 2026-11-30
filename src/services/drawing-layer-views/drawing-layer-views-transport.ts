/**
 * @fileoverview **Η μεταφορά των όψεων επιπέδων** — το ΜΟΝΟ σημείο που μιλά στο Firestore για αυτές (ADR-340).
 * @related lib/drawing-layers/drawing-layer-views-model (σχήμα · parser) · firestore.rules `drawing_layer_views` ·
 *   lib/geo/recent-place-searches-account-transport (το ΙΔΙΟ μοτίβο, ADR-882 Φάση 2)
 * @module services/drawing-layer-views/drawing-layer-views-transport
 *
 * 🔑 **Γράφει με `merge`, ΠΟΤΕ ολόκληρο το έγγραφο**: κάθε πράξη αγγίζει μόνο το φύλλο της (`current` · `views.<id>`) ⇒ δύο
 *   συσκευές δεν σβήνουν η μία τη δουλειά της άλλης, και η πρώτη γραφή δημιουργεί το έγγραφο χωρίς αγώνα create/update.
 *   Κάθε γραφή κουβαλά `userId` + `fileId` + `schemaVersion`, ώστε οι κανόνες να κρίνουν το ίδιο σχήμα πάντα.
 * 🔑 **Ταυτότητα δομική**: το id είναι `dlview_{uid}_{fileId}` και ο κανόνας απαιτεί το ίδιο — κανένα ερώτημα, κανένας δείκτης.
 */

import { deleteField } from 'firebase/firestore';

import { firestoreQueryService } from '@/services/firestore/firestore-query.service';
import { generateDrawingLayerViewsId } from '@/services/enterprise-id.service';
import {
  DRAWING_LAYER_VIEWS_SCHEMA_VERSION, type DrawingLayerView,
} from '@/lib/drawing-layers/drawing-layer-views-model';
import type { LayerRef } from '@/lib/drawing-layers/layer-visibility-state';

export interface DrawingLayerViewsTarget {
  readonly uid: string;
  readonly fileId: string;
}

function write(target: DrawingLayerViewsTarget, leaves: Record<string, unknown>): Promise<void> {
  return firestoreQueryService.update(
    'DRAWING_LAYER_VIEWS',
    generateDrawingLayerViewsId(target.uid, target.fileId),
    { userId: target.uid, fileId: target.fileId, schemaVersion: DRAWING_LAYER_VIEWS_SCHEMA_VERSION, ...leaves },
    { merge: true },
  );
}

/** Η τελευταία ορατότητα — `null` ⇒ το πεδίο σβήνεται: επαναφορά στην κατάσταση του εγγράφου. */
export function writeCurrentLayers(target: DrawingLayerViewsTarget, hidden: readonly LayerRef[] | null): Promise<void> {
  return write(target, { current: hidden === null ? deleteField() : { hidden: [...hidden], updatedAt: Date.now() } });
}

/** Δημιουργία ή αντικατάσταση μιας ονομασμένης όψης (μόνο το φύλλο της). */
export function writeLayerView(target: DrawingLayerViewsTarget, view: DrawingLayerView): Promise<void> {
  const { id, ...body } = view;
  return write(target, { views: { [id]: { ...body, hidden: [...body.hidden] } } });
}

export function deleteLayerView(target: DrawingLayerViewsTarget, viewId: string): Promise<void> {
  return write(target, { views: { [viewId]: deleteField() } });
}

/** Ζωντανή ανάγνωση του ΕΝΟΣ εγγράφου — οι αλλαγές άλλης συσκευής φτάνουν χωρίς ανανέωση. */
export function subscribeLayerViews(
  target: DrawingLayerViewsTarget, onData: (raw: unknown) => void, onError: (error: Error) => void,
): () => void {
  return firestoreQueryService.subscribeDoc<Record<string, unknown>>(
    'DRAWING_LAYER_VIEWS', generateDrawingLayerViewsId(target.uid, target.fileId), onData, onError,
  );
}
