/**
 * @fileoverview **Τα επίπεδα ενός σχεδίου, όποια κι αν είναι η πηγή του** — ΕΝΑ μοντέλο για τα OCG ενός PDF και τα layers
 *   ενός DXF στο gallery: δέντρο, ορατότητα, και οι πράξεις του πίνακα (μάτι · isolate · όλα · κανένα · επαναφορά).
 * @related ./pdf-optional-content-layers (προσαρμογέας PDF) · subapps/dxf-viewer/config/layer-visibility (`isLayerOn`: το ΙΔΙΟ
 *   δόγμα — ό,τι δεν δηλώθηκε σβηστό είναι ορατό)
 * @module lib/drawing-layers/drawing-layer-model
 *
 * 🔑 **Η ορατότητα είναι ΣΥΝΟΛΟ ΚΡΥΦΩΝ κλειδιών**, όχι χάρτης «κλειδί → boolean». Ένα κλειδί που δεν είναι μέσα είναι ορατό
 *   (ADR-721: η απουσία δήλωσης = αναμμένο). Έτσι ένα επίπεδο που εμφανίζεται αργότερα στο αρχείο ξεκινά ορατό, χωρίς κώδικα.
 * 🔑 **Μόνο τα φύλλα είναι διακόπτες.** Ένας κόμβος-ομάδα (ετικέτα του `/Order`) δεν έχει δική του κατάσταση: είναι «αναμμένος»
 *   όταν όλα τα φύλλα του είναι, «σβηστός» όταν κανένα, αλλιώς «μικτός» — και το κλικ του παρασύρει όλα τα παιδιά (Bluebeam).
 * Καθαρό: μηδέν React, μηδέν pdf.js — ελέγχεται με απλά αντικείμενα.
 */

import { normalizeSearchText } from '@/lib/search/search';

export interface DrawingLayerNode {
  /** Σταθερό κλειδί μέσα στο σχέδιο (OCG: το ref του pdf.js, π.χ. `19R` · DXF: το id του layer). Ομάδες: `group:<διαδρομή>`. */
  readonly key: string;
  /** Το όνομα όπως το έγραψε ο συντάκτης του αρχείου — ποτέ μετάφραση. */
  readonly name: string;
  /** Κενό ⇒ φύλλο (πραγματικό επίπεδο, διακόπτης). */
  readonly children: readonly DrawingLayerNode[];
  /** Πόσα στοιχεία σχεδίου ανήκουν στο επίπεδο· `null` = δεν μετρήθηκε ακόμη (π.χ. πριν διαβαστεί η γεωμετρία). */
  readonly contentCount: number | null;
  /**
   * Η περιγραφή του συντάκτη (DXF: AutoCAD «Description», ADR-955 Δ16) — δεύτερη, αχνή γραμμή κάτω από το όνομα.
   * Το όνομα μένει η ταυτότητα· η περιγραφή μόνο εξηγεί. Απούσα ⇒ καμία γραμμή.
   */
  readonly description?: string;
}

/** Τα κρυφά φύλλα. Ό,τι δεν είναι μέσα είναι ορατό. */
export type HiddenLayerKeys = ReadonlySet<string>;

export type LayerNodeState = 'on' | 'off' | 'mixed';

export const isGroupNode = (node: DrawingLayerNode): boolean => node.children.length > 0;

/** Τα φύλλα κάτω από τους `nodes` (ο ίδιος ο κόμβος όταν είναι φύλλο), με τη σειρά του δέντρου. */
export function leafKeysOf(nodes: readonly DrawingLayerNode[]): string[] {
  return nodes.flatMap((node) => (isGroupNode(node) ? leafKeysOf(node.children) : [node.key]));
}

export function layerNodeState(node: DrawingLayerNode, hidden: HiddenLayerKeys): LayerNodeState {
  const leaves = leafKeysOf([node]);
  const off = leaves.filter((key) => hidden.has(key)).length;
  if (off === 0) return 'on';
  return off === leaves.length ? 'off' : 'mixed';
}

/** Το μάτι ενός κόμβου: αναμμένος ⇒ σβήνουν όλα του τα φύλλα· σβηστός ή μικτός ⇒ ανάβουν όλα (Bluebeam · Acrobat). */
export function toggleLayerNode(node: DrawingLayerNode, hidden: HiddenLayerKeys): HiddenLayerKeys {
  const leaves = leafKeysOf([node]);
  const next = new Set(hidden);
  if (layerNodeState(node, hidden) === 'on') leaves.forEach((key) => next.add(key));
  else leaves.forEach((key) => next.delete(key));
  return next;
}

/** Isolate: ορατά ΜΟΝΟ τα φύλλα του `node` (AutoCAD LAYISO · Bluebeam «Isolate»). */
export function isolateLayerNode(roots: readonly DrawingLayerNode[], node: DrawingLayerNode): HiddenLayerKeys {
  const keep = new Set(leafKeysOf([node]));
  return new Set(leafKeysOf(roots).filter((key) => !keep.has(key)));
}

export const showAllLayers = (): HiddenLayerKeys => new Set<string>();

export const hideAllLayers = (roots: readonly DrawingLayerNode[]): HiddenLayerKeys => new Set(leafKeysOf(roots));

export function sameHiddenLayers(a: HiddenLayerKeys, b: HiddenLayerKeys): boolean {
  return a.size === b.size && [...a].every((key) => b.has(key));
}

/**
 * Το δέντρο φιλτραρισμένο με αναζήτηση στο όνομα (και στην περιγραφή) — με τον ΕΝΑ κανονικοποιητή αναζήτησης του έργου (`normalizeSearchText`:
 * πεζά, χωρίς τόνους, `ς → σ`), ώστε το «ΑΠΟΤ_ΚΤΙΡΙΟ» να βρίσκεται και ως «κτιριο». Μια ομάδα μένει όταν ταιριάζει η ίδια
 * (τότε με όλα τα παιδιά της) ή κάποιο παιδί της.
 */
export function filterLayerTree(roots: readonly DrawingLayerNode[], query: string): readonly DrawingLayerNode[] {
  const needle = normalizeSearchText(query);
  if (needle.length === 0) return roots;
  const keep = (node: DrawingLayerNode): DrawingLayerNode | null => {
    // ADR-955 Δ16 — και η περιγραφή: «ισοϋψείς» βρίσκει το `ISO_ON_OFF` όταν ο συντάκτης το περιέγραψε.
    if (normalizeSearchText(node.name).includes(needle)) return node;
    if (node.description && normalizeSearchText(node.description).includes(needle)) return node;
    const children = node.children.flatMap((child) => keep(child) ?? []);
    return children.length > 0 ? { ...node, children } : null;
  };
  return roots.flatMap((node) => keep(node) ?? []);
}

/**
 * Σταθερή υπογραφή του συνόλου — ίδιο σύνολο ⇒ ίδιο κείμενο, όποια κι αν είναι η σειρά εισαγωγής. Για εξαρτήσεις effects και
 * κλειδιά cache: ένα νέο `Set` με το ίδιο περιεχόμενο δεν πρέπει να ξαναζωγραφίζει τίποτα.
 */
export function hiddenLayersSignature(hidden: HiddenLayerKeys): string {
  return [...hidden].sort().join('\u0000');
}

/** Κανένα κρυφό επίπεδο — η προεπιλογή όταν δεν υπάρχει επιλογή χρήστη (ΕΝΑ αντικείμενο, σταθερή ταυτότητα). */
export const NO_HIDDEN_LAYERS: HiddenLayerKeys = new Set<string>();
