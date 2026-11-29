/**
 * @fileoverview **Η ΣΕΙΡΑ ΠΟΥ ΔΕΝ ΠΗΔΑΕΙ ΚΑΤΩ ΑΠΟ ΤΟ ΔΑΧΤΥΛΟ** — σταθερή σειρά οθόνης στη διάρκεια μιας επεξεργασίας
 *   (ADR-897 §3.10).
 * @related declared-order.ts (`withDeclaredFirst` — η ΡΗΤΗ πράξη σειράς) · owner-property/form/OwnerPropertyDossierPanel
 * @module lib/ordering/sticky-order
 *
 * 🔑 Μετρημένο 2026-11-30: το ξετικάρισμα «Δημοσίευση» έστελνε το σχέδιο στο τέλος της λίστας (τα δημοσιευμένα
 *   πρώτα) — η γραμμή έφευγε κάτω από τον κέρσορα. Πρακτική Gmail/Google Drive: μια πράξη **πάνω** σε γραμμή δεν τη
 *   μετακινεί· η σειρά ξαναϋπολογίζεται μόνο σε **ρητή** πράξη σειράς ή σε νέα φόρτωση.
 * 🔑 **Πότε υιοθετείται η νέα σειρά**: μόνο όταν άλλαξε η **σχετική** σειρά ανάμεσα σε όσα υπάρχουν και στις δύο
 *   εκδοχές (π.χ. «Να μπει πρώτη»). Αλλαγή **συμμετοχής** (τικ · ξετικ) δεν αλλάζει σχετική σειρά ⇒ κρατιέται η παλιά.
 *   Ό,τι νέο εμφανίζεται μπαίνει στο τέλος· ό,τι χάθηκε φεύγει.
 */

/**
 * Η σειρά που δείχνεται: η `previous` όσο η σχετική σειρά των κοινών στοιχείων του `target` δεν άλλαξε, αλλιώς το
 * `target`. Καθαρή συνάρτηση — ίδια είσοδος, ίδια έξοδος.
 *
 * @param previous η σειρά που δείχνεται τώρα (`null` ⇒ πρώτη απόδοση)
 * @param target   η σειρά που θα έδινε ο κανόνας («δηλωμένα πρώτα»)
 * @param anchored ποια στοιχεία κρίνουν τη «σχετική σειρά» — αυτά που η ρητή πράξη μπορεί να αναδιατάξει
 */
export function stickyOrder(
  previous: readonly string[] | null,
  target: readonly string[],
  anchored: ReadonlySet<string>,
): readonly string[] {
  if (previous === null) return target;
  const present = new Set(target);
  const kept = previous.filter((id) => present.has(id));
  const isAnchor = (id: string) => anchored.has(id) && kept.includes(id);
  const before = kept.filter(isAnchor);
  const after = target.filter(isAnchor);
  if (before.some((id, index) => after[index] !== id)) return target;
  const seen = new Set(kept);
  return [...kept, ...target.filter((id) => !seen.has(id))];
}
