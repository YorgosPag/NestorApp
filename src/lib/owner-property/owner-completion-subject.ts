/**
 * @fileoverview **ΤΙ ΚΡΙΝΕΙ Ο ΔΕΙΚΤΗΣ ΠΛΗΡΟΤΗΤΑΣ ΤΟΥ ΙΔΙΩΤΗ — ΚΑΙ ΤΙ ΔΕΝ ΔΙΚΑΙΟΥΤΑΙ ΝΑ ΚΡΙΝΕΙ** (ADR-842 §7.7).
 * @related ADR-842 §5 (Α5) · §7.5 (Φ5) · §7.7 · ADR-841 §7 Α2.2 · Α17.4 · ADR-287 (η μηχανή)
 * @module lib/owner-property/owner-completion-subject
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΔΥΟ ΨΕΜΑΤΑ ΠΟΥ ΕΛΕΓΕ Ο ΔΕΙΚΤΗΣ, ΒΡΕΘΗΚΑΝ ΣΤΗΝ **ΟΘΟΝΗ** *(2026-11-28)*
 * ────────────────────────────────────────────────────────────────────────────
 *
 * 1. **«Λείπουν οι φωτογραφίες»** — σε αγγελία που τις είχε δημοσιευμένες. Η σελίδα
 *    έδινε στον δείκτη την **καθαρή προβολή** του browser (`projectListingShape`), που
 *    γράφει `gallery: []` · `floorplans: []` με σημασία *«το ράφι δεν ρωτήθηκε ακόμη»* —
 *    και ο δείκτης τη διάβαζε ως *«δεν έχει»*. Τα μέσα τα ξέρει **μόνο** η δημοσιευμένη
 *    αγγελία, γιατί μόνο ο γραφέας ρώτησε το ράφι.
 * 2. **«Λείπει η κατάσταση διατήρησης»** — σε άνθρωπο που **δεν έχει πού να τη γράψει**.
 *    Έντεκα πεδία της μηχανής δεν έχουν είσοδο στις οθόνες του ιδιώτη *(οι οικογένειες
 *    της Φ4 δεν έχουν χτιστεί)*, αλλά μετρούσαν στον παρονομαστή και προτείνονταν.
 *
 * ⇒ Αυτό το αρχείο απαντά, **μία φορά**, στα δύο ερωτήματα που η μηχανή δεν μπορεί να
 * απαντήσει μόνη της: *«από πού έρχονται τα μέσα;»* και *«τι μπορεί να απαντήσει αυτός ο
 * άνθρωπος;»*. Δεν βαθμολογεί τίποτα (Α5): παραδίδει το υποκείμενο στη μηχανή.
 */

import { FIELD_KEYS, type FieldKey } from '@/constants/field-completion-weights';
import { assessPropertyCompleteness } from '@/constants/property-completion';
import { listingCompletionArgs } from '@/lib/listings/listing-completion-slice';
import type { OfferFormTarget } from '@/lib/owner-property/owner-property-routes';
import type { PublicListingLookup } from '@/services/realtime/hooks/public-listings-source';
import type { PublicListing } from '@/types/public-listing';

/**
 * Η ενότητα της «Βελτίωσε την αγγελία σου» που απαντά πεδίο του δείκτη. Κυριολεκτικό και όχι `ImproveSectionId`: το
 * μητρώο ενοτήτων ζει στα components (κουβαλά React)· η συμφωνία των δύο **εκτελείται** από άγκυρα
 * (`owner-listing-completion.test.tsx`), δεν εισάγεται.
 *
 * ⚠️ **Κενό σήμερα (`never`), επίτηδες** (ADR-777 §8.94.11): το μόνο μέλος ήταν το ΠΕΑ, που έγινε ερώτηση της φόρμας.
 * Ο προορισμός «Βελτίωσε» μένει ο μηχανισμός για τις επόμενες οικογένειες της Φ4 (ADR-842) — μπαίνουν εδώ ως μέλη.
 */
export type OwnerCompletionImproveSection = never;

/** Ο προορισμός ενός πεδίου: σημείο της φόρμας αγγελίας, ενότητα της «Βελτίωσε», ή η σελίδα της περιήγησης 360°. */
export type OwnerCompletionEntry =
  | { readonly kind: 'form'; readonly target: OfferFormTarget }
  | { readonly kind: 'improve'; readonly section: OwnerCompletionImproveSection }
  | { readonly kind: 'tour' };

/**
 * **Πού απαντά ο ιδιώτης κάθε πεδίο** — προορισμός μόνο όπου υπάρχει οθόνη που το γράφει, αλλιώς `null`.
 *
 * | Πεδίο | Πού απαντιέται |
 * |---|---|
 * | `type` · `areaGross` · `bedrooms` | η φόρμα της αγγελίας (`/offers/new` και η επεξεργασία της) |
 * | `energyClass` | η ενότητα «Ενεργειακό πιστοποιητικό» της φόρμας (ADR-777 §8.94.11 — ερώτηση πριν τη δημοσίευση) |
 * | `photos` · `floorplan` | το ανέβασμα μέσων της αγγελίας |
 * | `location` | το πεδίο θέσης της φόρμας (§7.7.8) |
 * | `tour` | η σελίδα «Περιήγηση 360°» της αγγελίας (§7.7.8) |
 *
 * 🔑 **`Record<FieldKey, …>` και όχι λίστα**: νέο `FIELD_KEY` χωρίς απάντηση εδώ
 * είναι **σφάλμα μεταγλώττισης**, όχι σιωπηλή χρέωση του ιδιώτη.
 *
 * ⚠️ **ΟΤΑΝ ΧΤΙΣΤΕΙ ΟΙΚΟΓΕΝΕΙΑ ΤΗΣ Φ4, Η ΓΡΑΜΜΗ ΤΗΣ ΠΑΙΡΝΕΙ ΠΡΟΟΡΙΣΜΟ ΣΤΟ ΙΔΙΟ COMMIT** —
 * και τότε το ποσοστό κάθε αγγελίας ιδιώτη **πέφτει**, γιατί ο παρονομαστής μεγαλώνει.
 * Είναι η σωστή συμπεριφορά *(τώρα υπάρχει κάτι να συμπληρωθεί)*, όχι παλινδρόμηση.
 */
const OWNER_ENTRY_FOR: Readonly<Record<FieldKey, OwnerCompletionEntry | null>> = {
  type: { kind: 'form', target: 'type' },
  areaGross: { kind: 'form', target: 'areaSqm' },
  bedrooms: { kind: 'form', target: 'bedrooms' },
  energyClass: { kind: 'form', target: 'energy' },
  photos: { kind: 'form', target: 'media' },
  floorplan: { kind: 'form', target: 'media' },
  location: { kind: 'form', target: 'place' },
  tour: { kind: 'tour' },

  areaNet: null,
  bathrooms: null,
  orientations: null,
  condition: null,
  heatingType: null,
  coolingType: null,
  windowFrames: null,
  glazing: null,
  flooring: null,
  interiorFeatures: null,
  securityFeatures: null,
};

/**
 * **Πού απαντά ο ιδιώτης αυτό το πεδίο** — ή `null` όταν δεν έχει πού (ADR-842 §7.7.7).
 *
 * 🔑 **Η ίδια γραμμή αποφασίζει ΚΑΙ την εξαίρεση ΚΑΙ τον σύνδεσμο**: πεδίο χωρίς προορισμό δεν χρεώνεται
 * ({@link OWNER_UNANSWERABLE_COMPLETION_FIELDS})· πεδίο με προορισμό προτείνεται **ως δρόμος προς αυτόν**. Δύο
 * πίνακες εδώ θα μπορούσαν να πουν «έχει είσοδο» για πεδίο που κανένας σύνδεσμος δεν φτάνει.
 */
export function ownerCompletionEntryFor(fieldKey: FieldKey): OwnerCompletionEntry | null {
  return OWNER_ENTRY_FOR[fieldKey];
}

/** Τα πεδία της μηχανής που ο ιδιώτης **δεν έχει πού να απαντήσει** σήμερα. */
export const OWNER_UNANSWERABLE_COMPLETION_FIELDS: ReadonlySet<FieldKey> = new Set(
  FIELD_KEYS.filter((key) => OWNER_ENTRY_FOR[key] === null),
);

/**
 * Ό,τι ξέρει **μόνο ο γραφέας της δημοσίευσης** — άγνωστο όσο δεν υπάρχει δημοσιευμένη αγγελία να το πει.
 *
 * 🔑 Η περιήγηση είναι εδώ, η θέση **όχι** (ADR-842 §7.7.8): η προβολή του browser γράφει πάντα `tour: null`
 * *(«το ράφι δεν ρωτήθηκε»)*, ενώ το `position` της το υπολογίζει η ίδια από τη δήλωση του ιδιώτη — είναι αληθινό.
 */
const MEDIA_FIELDS: readonly FieldKey[] = ['photos', 'floorplan', 'tour'];

const OWNER_UNANSWERABLE_WITH_UNKNOWN_MEDIA: ReadonlySet<FieldKey> = new Set([
  ...OWNER_UNANSWERABLE_COMPLETION_FIELDS,
  ...MEDIA_FIELDS,
]);

/** Ό,τι χρειάζεται η μηχανή για να κρίνει την αγγελία ενός ιδιώτη. */
export interface OwnerCompletionSubject {
  /** Η αγγελία προς βαθμολόγηση — χαρακτηριστικά της προβολής, μέσα της δημοσίευσης. */
  readonly listing: PublicListing;
  /** Τα πεδία που εξαιρούνται από παρονομαστή και προτάσεις. */
  readonly unanswerableFields: ReadonlySet<FieldKey>;
}

/**
 * **Το υποκείμενο του δείκτη**, από την προβολή του browser και την ανάγνωση της
 * δημοσιευμένης αγγελίας. Καθαρή συνάρτηση.
 *
 * | Ανάγνωση | Μέσα | Τι λέει ο δείκτης |
 * |---|---|---|
 * | `loading` | — | **τίποτα** (`null`): δεν ζωγραφίζουμε ποσοστό που θα αλλάξει σε ένα καρέ |
 * | `found` | της δημοσιευμένης αγγελίας | την αλήθεια του ραφιού — ό,τι βλέπει ο αγοραστής |
 * | `absent` · `error` | **άγνωστα** | τα μέσα **εξαιρούνται**: «δεν ξέρω» δεν γίνεται «λείπουν» |
 *
 * *(«Μέσα» εδώ = φωτογραφίες · κατόψεις · περιήγηση 360° — ό,τι γράφει μόνο ο γραφέας της δημοσίευσης.)*
 *
 * 🔑 **ΜΟΝΟ τα μέσα έρχονται από τη δημοσίευση.** Τα χαρακτηριστικά μένουν της προβολής:
 * είναι ό,τι **θα** δημοσιευτεί, και ο άνθρωπος που μόλις διόρθωσε τα υπνοδωμάτια
 * βλέπει τον δείκτη να κινείται **αμέσως**, όχι όταν τελειώσει ο γραφέας. Τα δύο πεδία
 * που αντικαθίστανται είναι ακριβώς εκείνα που η προβολή δηλώνει ότι **δεν γνωρίζει**.
 *
 * ⚠️ **Πριν τη δημοσίευση τα μέσα δεν κρίνονται καθόλου** — όχι επειδή δεν μετρούν, αλλά
 * επειδή ο browser δεν ξέρει τι κάθεται στο ράφι. Μια αποσυρμένη αγγελία με δέκα
 * φωτογραφίες δεν θα ακούσει ποτέ «λείπουν οι φωτογραφίες».
 */
export function ownerCompletionSubject(
  projected: PublicListing,
  published: PublicListingLookup,
): OwnerCompletionSubject | null {
  switch (published.state) {
    case 'loading':
      return null;
    case 'found':
      return {
        listing: {
          ...projected,
          gallery: published.listing.gallery,
          floorplans: published.listing.floorplans,
          tour: published.listing.tour,
        },
        unanswerableFields: OWNER_UNANSWERABLE_COMPLETION_FIELDS,
      };
    case 'absent':
    case 'error':
      return { listing: projected, unanswerableFields: OWNER_UNANSWERABLE_WITH_UNKNOWN_MEDIA };
  }
}

/**
 * **Η αξιολόγηση του δείκτη, με τις εισόδους της** — ΜΙΑ συναρμολόγηση (ADR-946 §3.4). Την καλούν ο δείκτης
 * (`OwnerListingCompletion`) και η λίστα ενοτήτων της σελίδας αγγελίας (σήμα «λείπει κρίσιμο»), ώστε τα δύο να μην
 * μπορούν να διαφωνήσουν για το τι λείπει.
 */
export function assessOwnerCompletion(subject: OwnerCompletionSubject) {
  const args = listingCompletionArgs(subject.listing);
  return { args, assessment: assessPropertyCompleteness({ ...args, unanswerableFields: subject.unanswerableFields }) };
}

/** Οι στόχοι φόρμας όπου λείπει κάτι **κρίσιμο**. `null` θέμα (διαβάζεται ακόμη) ⇒ κανένας: η σιωπή δεν είναι σήμα. */
export function ownerCriticalFormTargets(subject: OwnerCompletionSubject | null): ReadonlySet<OfferFormTarget> {
  if (subject === null) return new Set();
  const { assessment } = assessOwnerCompletion(subject);
  if (assessment.shouldHide) return new Set();
  const targets = new Set<OfferFormTarget>();
  for (const fieldKey of assessment.missingCritical) {
    const entry = OWNER_ENTRY_FOR[fieldKey];
    if (entry !== null && entry.kind === 'form') targets.add(entry.target);
  }
  return targets;
}
