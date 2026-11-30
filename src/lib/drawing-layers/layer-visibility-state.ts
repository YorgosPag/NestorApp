/**
 * @fileoverview **Ο κοινός πυρήνας μιας «κατάστασης επιπέδων» — μόνο ορατότητα** (ADR-358 §5.9 · ADR-340). Ποιο επίπεδο είναι
 *   αυτό που γράφτηκε κάποτε (id + όνομα), και πώς ξαναβρίσκεται σήμερα — ΕΝΑΣ κανόνας για τον editor (Layer States, `.las`,
 *   πρότυπα) και για το gallery (ονομασμένες όψεις, τελευταία ορατότητα).
 * @related subapps/dxf-viewer/types/layer-state (`LayerStateEntry` — ΔΟΜΙΚΗ ΕΠΕΚΤΑΣΗ αυτού: + frozen · locked · χρώμα …) ·
 *   subapps/dxf-viewer/stores/LayerStore (`applyLayerSnapshotEntries` — ταυτίζει μέσω `matchLayerEntry`) ·
 *   ./drawing-layer-model (`HiddenLayerKeys`, το δόγμα «ό,τι δεν είναι κρυφό είναι ορατό»)
 * @module lib/drawing-layers/layer-visibility-state
 *
 * 🔑 **Ταύτιση: id πρώτα, όνομα μετά** (χωρίς πεζά/κεφαλαία — AutoCAD: τα ονόματα layers δεν κάνουν διάκριση). Το id είναι η
 *   σταθερή ταυτότητα μέσα στο ΙΔΙΟ αρχείο· το όνομα επιβιώνει όταν το αρχείο αντικατασταθεί με νέα έκδοση (νέα ids OCG ·
 *   ξαναεισαγμένο DXF) ή όταν η κατάσταση έρθει από άλλο έργο (`.las`).
 * 🔑 **Ό,τι δεν ταυτίστηκε ΔΗΛΩΝΕΤΑΙ** (`unmatched`), δεν μαντεύεται — όπως ο editor αναφέρει «N layers δεν βρέθηκαν».
 * 🔑 **Το gallery γράφει ΜΟΝΟ τα κρυφά**: ό,τι λείπει από την κατάσταση είναι ορατό (ADR-721), άρα ένα επίπεδο που εμφανίστηκε
 *   μετά την αποθήκευση ξεκινά ορατό — και το έγγραφο μένει μικρό σε σχέδια με εκατοντάδες layers.
 * Καθαρό: μηδέν React, μηδέν store, μηδέν Firestore.
 */

import type { DrawingLayerNode, HiddenLayerKeys } from './drawing-layer-model';
import { leafKeysOf } from './drawing-layer-model';

/** Η ταυτότητα ενός επιπέδου τη στιγμή που γράφτηκε. */
export interface LayerRef {
  /** Σταθερό id μέσα στο αρχείο (DXF: το id του layer · PDF: το ref του OCG). Πρώτο κλειδί ταύτισης. */
  readonly layerId: string;
  /** Το όνομα τη στιγμή της εγγραφής — δεύτερο κλειδί ταύτισης (χωρίς πεζά/κεφαλαία). */
  readonly layerName: string;
}

/** Μία εγγραφή κατάστασης επιπέδων, μόνο ορατότητα — ο κοινός παρονομαστής editor ↔ gallery. */
export interface LayerVisibilityEntry extends LayerRef {
  readonly visible: boolean;
}

/** Ένα επίπεδο του τρέχοντος σχεδίου, όπως το βλέπει η ταύτιση. */
export interface LayerCandidate {
  readonly id: string;
  readonly name: string;
}

/**
 * Το επίπεδο του τρέχοντος σχεδίου που αντιστοιχεί στην εγγραφή — id πρώτα, όνομα μετά — ή `null`. Ο ΕΝΑΣ κανόνας ταύτισης
 * (πριν ζούσε μέσα στο `LayerStore.matchLayerForSnapshotEntry`).
 */
export function matchLayerEntry<C extends LayerCandidate>(
  ref: LayerRef, byId: (id: string) => C | undefined, candidates: Iterable<C>,
): C | null {
  const exact = byId(ref.layerId);
  if (exact) return exact;
  const needle = ref.layerName.toLowerCase();
  for (const candidate of candidates) {
    if (candidate.name.toLowerCase() === needle) return candidate;
  }
  return null;
}

/** Τα φύλλα του δέντρου ως υποψήφιοι ταύτισης. */
function leafCandidates(roots: readonly DrawingLayerNode[]): Map<string, LayerCandidate> {
  const leaves = new Map<string, LayerCandidate>();
  const visit = (nodes: readonly DrawingLayerNode[]) => nodes.forEach((node) => {
    if (node.children.length > 0) visit(node.children);
    else leaves.set(node.key, { id: node.key, name: node.name });
  });
  visit(roots);
  return leaves;
}

/** Τα κρυφά φύλλα ως ταυτότητες για αποθήκευση (με τη σειρά του δέντρου). */
export function hiddenLayerRefs(roots: readonly DrawingLayerNode[], hidden: HiddenLayerKeys): readonly LayerRef[] {
  const leaves = leafCandidates(roots);
  return leafKeysOf(roots)
    .filter((key) => hidden.has(key))
    .map((key) => ({ layerId: key, layerName: leaves.get(key)?.name ?? key }));
}

/** Μια αποθηκευμένη κατάσταση πάνω στο τρέχον σχέδιο: τα κρυφά φύλλα που ταυτίστηκαν + όσα δεν υπάρχουν πια (ονόματα). */
export interface ResolvedHiddenLayers {
  readonly hidden: HiddenLayerKeys;
  readonly unmatched: readonly string[];
}

export function resolveHiddenLayerRefs(roots: readonly DrawingLayerNode[], refs: readonly LayerRef[]): ResolvedHiddenLayers {
  const leaves = leafCandidates(roots);
  const hidden = new Set<string>();
  const unmatched: string[] = [];
  for (const ref of refs) {
    const match = matchLayerEntry(ref, (id) => leaves.get(id), leaves.values());
    if (match) hidden.add(match.id);
    else unmatched.push(ref.layerName);
  }
  return { hidden, unmatched };
}
