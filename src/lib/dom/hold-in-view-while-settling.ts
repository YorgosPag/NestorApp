/**
 * @fileoverview **Κράτα ένα στοιχείο στη θέση του όσο η σελίδα ακόμη αλλάζει ύψος** — και άφησε την οθόνη στον άνθρωπο
 *   μόλις την πιάσει (ADR-842 §7.7.7 · ADR-866 §2.15 Φ3).
 * @related components/owner-property/form/offer-form-target-focus (βαθύς σύνδεσμος στο πεδίο) ·
 *   components/owner-property/form/OwnerListingMediaSlots (η θέση «Ανάγλυφο» μετά το «Δημιούργησε ανάγλυφο από αυτό»)
 * @module lib/dom/hold-in-view-while-settling
 *
 * 🔴 **Γιατί δεν αρκεί μία κύλιση** — μετρημένο δύο φορές, με την ίδια αιτία:
 *   • `?edit=media` (ADR-842 §7.7.7): κύλιση με ύψος σελίδας 2037px, σταμάτησε στο τέλος της· 190ms αργότερα φόρτωσε η
 *     λίστα αρχείων (2555px) και το πεδίο έμεινε στο 80% της οθόνης.
 *   • «Δημιούργησε ανάγλυφο από αυτό» (ADR-866 §2.15 Φ3, 2026-12-01): τη στιγμή του κλικ η σελίδα κυλούσε ως **324px** και η
 *     θέση ήταν στα **1188px** ⇒ η κύλιση σταμάτησε στο τέλος της σελίδας· η θέση ψήλωσε στα 3513px **μετά**, με την ανάγνωση.
 *     Κανείς άλλος δεν ξανάγραφε την κύλιση (μετρήθηκε τυλίγοντας `scrollIntoView` · `scrollTo` · `scrollTop` · `focus`).
 *   Χρονόμετρο («ξανακύλισε σε 300ms») θα ήταν μαντεψιά για το πότε τελειώνει η φόρτωση — ο `ResizeObserver` **ρωτά τη διάταξη**.
 *
 * 🔑 **«Ακόμη φορτώνει;» το λέει η σελίδα, όχι ένα χρονόμετρο**: το προαιρετικό `isBusy` ρωτά τη διάταξη (π.χ. ένα
 *    `aria-busy="true"` μέσα στον στόχο — ήδη το σήμα της ανάγνωσης αρχείου και της προεπισκόπησης). Όσο απαντά «ναι», το
 *    παράθυρο δεν λήγει. Μετρημένο: η ανάγνωση ενός DXF 1,9 MB κράτησε ~3,7 s, πέρα από το παράθυρο των 3 s.
 * ⚠️ Σταματά στην **πρώτη** κίνηση του ανθρώπου, όταν λήξει το παράθυρο χωρίς φόρτωση, ή στο ταβάνι {@link MAX_HOLD_MS}
 *    (σήμα «απασχολημένο» που κόλλησε δεν κρατά την οθόνη για πάντα): κύλιση που του παίρνει την οθόνη ενώ διαβάζει ή
 *    γράφει είναι χειρότερη από στοιχείο λίγο εκτός θέσης.
 */

/** Πόσο το πολύ κρατάμε το στοιχείο στη θέση του όσο η σελίδα ακόμη γεμίζει. Μετά, η οθόνη ανήκει στον άνθρωπο. */
export const SETTLE_WINDOW_MS = 3000;

/** Το απόλυτο ταβάνι, ακόμη κι αν ο στόχος δηλώνει ότι φορτώνει ακόμη. */
export const MAX_HOLD_MS = 20_000;

export interface HoldInViewOptions {
  /** «Φορτώνει ακόμη;» — όσο `true`, το παράθυρο {@link SETTLE_WINDOW_MS} ανανεώνεται (ως το {@link MAX_HOLD_MS}). */
  readonly isBusy?: () => boolean;
}

/** Ό,τι σημαίνει «ο άνθρωπος πήρε την οθόνη στα χέρια του» — από εκεί και πέρα δεν την ξανακουνάμε. */
const USER_TOOK_OVER = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Τρέχει το `bringIntoView` τώρα **και** σε κάθε αλλαγή μεγέθους του `observed`, ώσπου ο άνθρωπος να κινηθεί ή να
 * περάσει το παράθυρο. Επιστρέφει το «σταμάτα» (για το cleanup του effect).
 *
 * `observed` = στοιχείο **με κουτί** του οποίου η αλλαγή ύψους μετακινεί τον στόχο ή μακραίνει τη σελίδα (η φόρμα, ή
 * ο ίδιος ο στόχος που μεγαλώνει) — όχι `display: contents`, που δεν αλλάζει ποτέ μέγεθος.
 */
export function holdInViewWhileSettling(
  observed: Element,
  bringIntoView: () => void,
  { isBusy }: HoldInViewOptions = {},
): () => void {
  bringIntoView();
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  const observer = new ResizeObserver(() => bringIntoView());
  const startedAt = Date.now();
  let timer = 0;
  const stop = (): void => {
    observer.disconnect();
    window.clearTimeout(timer);
    for (const type of USER_TOOK_OVER) window.removeEventListener(type, stop, true);
  };
  const windowEnded = (): void => {
    const stillLoading = isBusy?.() === true && Date.now() - startedAt < MAX_HOLD_MS;
    if (stillLoading) timer = window.setTimeout(windowEnded, SETTLE_WINDOW_MS);
    else stop();
  };
  timer = window.setTimeout(windowEnded, SETTLE_WINDOW_MS);
  for (const type of USER_TOOK_OVER) window.addEventListener(type, stop, { capture: true, passive: true });
  observer.observe(observed);
  return stop;
}
