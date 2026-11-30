/**
 * @fileoverview **Τα OCG ενός PDF ως επίπεδα σχεδίου** — ο προσαρμογέας PDF του `drawing-layer-model`: δέντρο από το `/Order`,
 *   η ορατότητα του εγγράφου, η εφαρμογή της επιλογής του χρήστη, και η ερώτηση «φαίνεται αυτό το κομμάτι;».
 * @related ./drawing-layer-model · services/pdf/pdf-path-walker (`PdfOptionalContentTag`, η στοίβα `/OC` κάθε διαδρομής)
 * @module lib/drawing-layers/pdf-optional-content-layers
 *
 * 🔑 **Η λογική ορατότητας είναι του pdf.js, όχι δική μας.** Το `isVisible` του `OptionalContentConfig` αποτιμά και τα OCMD
 *   (AnyOn/AllOn/AnyOff/AllOff, εκφράσεις) — η ίδια συνάρτηση που ρωτά ο καμβάς του pdf.js όταν ζωγραφίζει. Άρα «τι φαίνεται»
 *   και «πού έλκομαι» απαντώνται από ΕΝΑΝ κριτή.
 * 🔑 **Ένα config ανά έγγραφο.** Το `getOptionalContentConfig()` φτιάχνει ΝΕΟ αντικείμενο σε κάθε κλήση και το `render()`
 *   χωρίς config φτιάχνει δικό του με την προεπιλογή — η σελίδα κρατά ένα και το δίνει σε κάθε απόδοση (μετρημένο στο 4.5.136).
 * ⚠️ Το pdf.js 4.5 **δεν** εκθέτει το `/Locked` ούτε επιβάλλει τα radio-button groups στο `setVisibility`: δεν τα
 *   υποσχόμαστε (ADR — «τι δεν κάνουμε»).
 */

import type { PdfOptionalContentTag } from '@/services/pdf/pdf-path-walker';

import type { DrawingLayerNode, HiddenLayerKeys } from './drawing-layer-model';

/** Μία εγγραφή του `getOrder()` του pdf.js: ref OCG, ή ομάδα `{ name, order }` (`name: null` = OCG εκτός `/Order`). */
type PdfOrderEntry = string | { readonly name: string | null; readonly order: readonly PdfOrderEntry[] };

/** Ό,τι χρειάζεται από το `OptionalContentConfig` του pdf.js (το ικανοποιεί δομικά· ένα test το φτιάχνει σε λίγες γραμμές). */
export interface PdfOptionalContentSource {
  getOrder(): readonly PdfOrderEntry[] | null;
  getGroups(): Readonly<Record<string, { readonly name: string | null; readonly visible: boolean }>> | null;
  isVisible(tag: PdfOptionalContentTag): boolean;
  setVisibility(id: string, visible: boolean): void;
  getHash(): string;
}

type Groups = NonNullable<ReturnType<PdfOptionalContentSource['getGroups']>>;

function orderNodes(entries: readonly PdfOrderEntry[], groups: Groups, path: string): DrawingLayerNode[] {
  return entries.flatMap((entry, index): DrawingLayerNode[] => {
    if (typeof entry === 'string') {
      return groups[entry] ? [{ key: entry, name: groups[entry].name ?? entry, children: [], contentCount: null }] : [];
    }
    const children = orderNodes(entry.order, groups, `${path}/${index}`);
    // `name: null` = τα OCG που ο συντάκτης ΔΕΝ έβαλε στο `/Order`: τα δείχνουμε στη ρίζα (πρακτική του pdf.js viewer),
    // ώστε κανένα επίπεδο να μη μένει ανεξέλεγκτο.
    if (entry.name === null) return children;
    return children.length > 0 ? [{ key: `group:${path}/${index}`, name: entry.name, children, contentCount: null }] : [];
  });
}

/** Το δέντρο επιπέδων του εγγράφου — κενό όταν το PDF δεν έχει OCG. */
export function pdfLayerTree(source: PdfOptionalContentSource): readonly DrawingLayerNode[] {
  const groups = source.getGroups();
  if (!groups) return [];
  const order = source.getOrder() ?? Object.keys(groups);
  return orderNodes(order, groups, '');
}

/**
 * Τα επίπεδα που το ΙΔΙΟ το έγγραφο ανοίγει κρυφά (`/D /OFF`) — η «κατάσταση εγγράφου» της επαναφοράς. ⚠️ Μόνο πριν από
 * οποιοδήποτε `setVisibility`: το `visible` του pdf.js είναι η **τρέχουσα** ορατότητα.
 */
export function pdfDocumentHiddenKeys(source: PdfOptionalContentSource): HiddenLayerKeys {
  const groups = source.getGroups() ?? {};
  return new Set(Object.entries(groups).filter(([, group]) => !group.visible).map(([id]) => id));
}

/** Εφαρμόζει την επιλογή στο config· επιστρέφει αν άλλαξε κάτι (ίδιο hash ⇒ καμία νέα απόδοση). */
export function applyPdfHiddenLayers(source: PdfOptionalContentSource, hidden: HiddenLayerKeys): boolean {
  const before = source.getHash();
  for (const id of Object.keys(source.getGroups() ?? {})) source.setVisibility(id, !hidden.has(id));
  return source.getHash() !== before;
}

/**
 * Φαίνεται ένα κομμάτι με αυτή τη στοίβα `/OC`; Ορατό ⇔ ΚΑΘΕ στοιχείο ορατό (όπως ο καμβάς του pdf.js). Απόν ή κενό ⇒ πάντα
 * ορατό. `null` (άγνωστο επίπεδο κειμένου) ⇒ ορατό: δεν κρύβουμε ό,τι δεν ξέρουμε να αποδώσουμε.
 */
export function isPdfContentVisible(
  source: Pick<PdfOptionalContentSource, 'isVisible'>, oc: readonly PdfOptionalContentTag[] | null | undefined,
): boolean {
  return !oc || oc.every((tag) => source.isVisible(tag));
}

/** Το επίπεδο που «κατέχει» ένα κομμάτι: το εσωτερικότερο OCG. OCMD (πολλά επίπεδα) ⇒ κανένα· `null`/κενό ⇒ κανένα. */
export function pdfOwnerLayerKey(oc: readonly PdfOptionalContentTag[] | null | undefined): string | null {
  const inner = oc?.[oc.length - 1];
  return inner?.type === 'OCG' && typeof inner.id === 'string' ? inner.id : null;
}

/** Πόσα σημάδια κατέχει κάθε επίπεδο (`paintedMarkChains` → εσωτερικότερο OCG). Σημάδια χωρίς OCG ή υπό OCMD δεν μετρούν. */
export function pdfLayerMarkCounts(chains: readonly (readonly PdfOptionalContentTag[])[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const chain of chains) {
    const key = pdfOwnerLayerKey(chain);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Το δέντρο με τον αριθμό στοιχείων ανά φύλλο (ομάδες: το άθροισμα των παιδιών). */
export function withContentCounts(
  roots: readonly DrawingLayerNode[], counts: ReadonlyMap<string, number>,
): readonly DrawingLayerNode[] {
  return roots.map((node) => {
    if (node.children.length === 0) return { ...node, contentCount: counts.get(node.key) ?? 0 };
    const children = withContentCounts(node.children, counts);
    return { ...node, children, contentCount: children.reduce((sum, child) => sum + (child.contentCount ?? 0), 0) };
  });
}
