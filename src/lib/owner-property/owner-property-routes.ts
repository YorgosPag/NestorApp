/**
 * @fileoverview **Οι διευθύνσεις της προσφοράς** — γραμμένες μία φορά.
 * @related ADR-777 §7 (Α12 · Α14) · §8.12 (CHECK 3.52) · lib/demand/demand-routes.ts
 * @module lib/owner-property/owner-property-routes
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ `/offers` ΚΑΙ ΟΧΙ `/properties` — **μετρημένο, όχι γούστο**
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το `/properties` **είναι πιασμένο**: το `app/(app)/properties` το σερβίρει ήδη. Τα
 * route groups **δεν εμφανίζονται στη διεύθυνση**, οπότε ένα `(me)/properties` θα
 * ήταν **σύγκρουση διαδρομής** — δύο σελίδες που διεκδικούν το ίδιο URL, δηλαδή
 * ακριβώς η κλάση σφάλματος που το **CHECK 3.49** φρουρεί για τα ADR.
 *
 * 🔑 **Και το `/offers` δεν είναι δεύτερη επιλογή — είναι η σωστή.** Η διαδρομή
 * ονομάζει **την πράξη**, όπως και η αδελφή της: `/demands` = «**ζητώ**», `/offers` =
 * «**προσφέρω**». Ο τύπος ονομάζει την **οντότητα** ({@link OwnerProperty}), γιατί
 * απαντά άλλο ερώτημα: *«τι είναι αυτό το έγγραφο;»*, όχι *«τι ήρθε να κάνει εδώ ο
 * άνθρωπος;»*.
 *
 * ⚠️ **ΔΕΝ συγκρούεται με το `PropertyOffer`** (η **διάθεση**, στοιχείο πίνακα μέσα
 * στο ακίνητο): εκείνο είναι όνομα **τύπου**, αυτό όνομα **διαδρομής**. Δεν
 * μοιράζονται χώρο ονομάτων — και το πρόθεμα ταυτότητας τα ξεχωρίζει ούτως ή άλλως
 * (`ownp_*` vs `offr_*`).
 *
 * ⚠️ **Ξεχωριστό αρχείο από το `listing-routes.ts`, με τον ίδιο λόγο που είναι
 * ξεχωριστό και το `demand-routes.ts`**: εκείνο κρατά τις **δημόσιες** διευθύνσεις —
 * τις βλέπει ο ανώνυμος, τις διαβάζει η μηχανή αναζήτησης, μοιράζονται σε σύνδεσμο.
 * Αυτές απαιτούν **ταυτότητα** και δεν επιτρέπεται να ευρετηριαστούν ποτέ
 * (`(me)/layout.tsx` → `robots: noindex`). Δύο σύνολα με **αντίθετο** συμβόλαιο
 * δημοσιότητας σε ένα αρχείο σημαίνει ότι η επόμενη προσθήκη διαλέγει ακροατήριο
 * **σιωπηλά**.
 *
 * **Layering**: leaf — μόνο σταθερές και σύνθεση συμβολοσειρών.
 */

/**
 * **Τα ακίνητά μου** — ο κατάλογος του ανθρώπου.
 *
 * 🔑 **Πληθυντικός, και είναι απόφαση μοντέλου**: τίποτα δεν περιορίζει έναν άνθρωπο
 * σε **ένα** ακίνητο — ο κληρονόμος με τρία διαμερίσματα και μια αποθήκη είναι ο
 * κανόνας, όχι η εξαίρεση. Ενικός εδώ θα προδίκαζε **μία** ανά χρήστη, και θα το
 * ανακάλυπτε κανείς όταν ήταν αργά. Ίδιο σκεπτικό με το `MY_DEMANDS_ROUTE`.
 */
import { networkThreadFragment } from '@/lib/network-messaging/thread-anchor';
import { typedHref } from '@/lib/workspace/route-worlds';

export const MY_OFFERS_ROUTE = '/offers' as const;

/**
 * **Καταχώρηση ακινήτου** — αποκλειστικά desktop (**Α8**).
 *
 * 🔑 **Ξεχωριστή διαδρομή, ΟΧΙ κατάσταση μέσα στον κατάλογο** — και ο λόγος είναι
 * **μετρημένος**: το route-level code splitting του App Router είναι **αυτόματο**
 * (*«Next.js automatically creates a separate JavaScript bundle for each route … only
 * the JavaScript required for that page is downloaded»*). Άρα το βάρος της φόρμας
 * **δεν ταξιδεύει καν** προς όποιον δεν την άνοιξε.
 *
 * Ένα πάνελ δημιουργίας μέσα στο {@link MY_OFFERS_ROUTE} θα ερχόταν στο **ίδιο**
 * bundle με τον κατάλογο — δηλαδή θα φορτωνόταν σε **κάθε κινητό** που ανοίγει τη
 * λίστα του, και το «μόνο desktop» θα ήταν δήλωση προθέσεων.
 */
export const NEW_OFFER_ROUTE = '/offers/new' as const;

/** Η βάση της **μίας** καταχώρησης. Δυναμικό τμήμα: η ταυτότητα (`ownp_*`). */
export const OFFER_DETAIL_ROUTE_BASE = '/offers';

/**
 * Η σελίδα **μιας** καταχώρησης — θέαση, επεξεργασία, απόσυρση.
 *
 * ⚠️ `encodeURIComponent` παρότι οι enterprise ταυτότητες είναι ασφαλείς χαρακτήρες:
 * η ταυτότητα έρχεται από **δεδομένα**, και μια διεύθυνση που σπάει σε ένα `#` θα
 * αστοχούσε **σιωπηλά** σε ένα μόνο έγγραφο — το χειρότερο είδος σφάλματος, γιατί
 * μοιάζει με «δεν υπάρχει».
 */
export function offerDetailHref(ownerPropertyId: string) {
  return typedHref(`${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}`);
}

/**
 * **Η αγγελία του ιδιοκτήτη, ανοιχτή στο νήμα με ένα γραφείο** (ADR-867 Β7 · §8 #9) — ο προορισμός της
 * ειδοποίησης «νέο μήνυμα» για τον ιδιοκτήτη. Ένα νήμα **ανά γραφείο** ⇒ η άγκυρα κρατά το id του νήματος.
 */
export function offerThreadHref(ownerPropertyId: string, threadId: string) {
  return typedHref(
    `${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}${networkThreadFragment(threadId)}`,
  );
}

/**
 * ADR-946 — **οι ενότητες της σελίδας ακινήτου ιδιοκτήτη**, με τη σειρά τους. Ζουν εδώ, στις διευθύνσεις, ώστε το μητρώο
 * ενοτήτων (`components/owner-property/owner-property-sections.ts`) και όποιος στέλνει βαθύ σύνδεσμο (ειδοποιήσεις,
 * ADR-945 §8.4) να λένε το ΙΔΙΟ όνομα — ποτέ ένα δεύτερο αντίγραφο του `'documents'`.
 */
export const OWNER_PROPERTY_SECTION_IDS = ['overview', 'mandate', 'documents', 'history'] as const;
export type OwnerPropertySectionId = (typeof OWNER_PROPERTY_SECTION_IDS)[number];

/**
 * ADR-945 §8.4 Φ2α — η σελίδα της καταχώρησης, ανοιχτή **σε συγκεκριμένη ενότητα** (η παράμετρος `section` του
 * `SectionListDetail`, ADR-946) — ίδιο σχήμα με το `offerImproveSectionHref`. Προορισμός ειδοποιήσεων προς τον ιδιοκτήτη.
 */
export function offerSectionHref(ownerPropertyId: string, sectionId: OwnerPropertySectionId) {
  return typedHref(
    `${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}?section=${encodeURIComponent(sectionId)}`,
  );
}

/** ADR-835 §20 — το **ημερολόγιο κρατήσεων** μιας καταχώρησης βραχυχρόνιας μίσθωσης. */
export function offerStayCalendarHref(ownerPropertyId: string) {
  return typedHref(`${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}/calendar`);
}

/**
 * ADR-884 Κ3α — η **περιήγηση 360°** της αγγελίας (φωτογράφοι + εισερχόμενα λήψεων). Χωριστή σελίδα, ίδιο δόγμα με το
 * ημερολόγιο: το slice της καρτέλας (η μεγαλύτερη του `(me)`) δεν κουβαλά το λεξιλόγιο της περιήγησης.
 */
export function offerTourHref(ownerPropertyId: string) {
  return typedHref(`${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}/tour`);
}

/**
 * ADR-898 Φ3β-2 · ADR-842 Φ4 — η οθόνη **«Βελτίωσε την αγγελία σου»**: ερωτήσεις **μετά** τη δημοσίευση (Airbnb
 * «publish first, then improve»), ποτέ στη `/offers/new` (ADR-842 Α2). Χωριστή σελίδα, ίδιο δόγμα με το ημερολόγιο.
 */
export function offerImproveHref(ownerPropertyId: string) {
  return typedHref(`${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}/improve`);
}

/** Η «Βελτίωσε», ανοιχτή **σε συγκεκριμένη ενότητα** — η παράμετρος `section` του `SectionListDetail` (ADR-946). */
export function offerImproveSectionHref(ownerPropertyId: string, sectionId: string) {
  return typedHref(
    `${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}/improve?section=${encodeURIComponent(sectionId)}`,
  );
}

/**
 * ADR-842 §7.7.7 — **τα σημεία της φόρμας αγγελίας που δέχονται βαθύ σύνδεσμο**. Κλειστό σύνολο: μια πρόταση του
 * δείκτη πληρότητας οδηγεί **στο πεδίο της**, όχι «κάπου στη φόρμα». `media` = το ανέβασμα φωτογραφιών και κατόψεων·
 * `place` = το πεδίο θέσης (§7.7.8).
 */
// 'title' — ADR-946 §3.5: το κλικ στον τίτλο της επικεφαλίδας ανοίγει εδώ (μετονομασία, πρότυπο Airbnb).
// 'offers' — ADR-956 Δ61: η ενότητα «Διάθεση & τιμή» (είδη διάθεσης + τιμές)· ο «τι λείπει» του Reel δείχνει εδώ για την τιμή.
export const OFFER_FORM_TARGETS = ['title', 'type', 'areaSqm', 'bedrooms', 'media', 'place', 'energy', 'offers'] as const;
export type OfferFormTarget = (typeof OFFER_FORM_TARGETS)[number];

/** Η παράμετρος της σελίδας αγγελίας που ζητά *«άνοιξε τη φόρμα σε αυτό το σημείο»*. Πρόθεση, όχι κατάσταση: καταναλώνεται. */
export const OFFER_EDIT_PARAM = 'edit';

/** Ωμή τιμή διεύθυνσης → σημείο της φόρμας· άγνωστη ή απούσα ⇒ `null` (παλιός σύνδεσμος δεν ανοίγει τίποτα). */
export function parseOfferFormTarget(raw: string | null): OfferFormTarget | null {
  return OFFER_FORM_TARGETS.find((target) => target === raw) ?? null;
}

/** Η σελίδα της αγγελίας με τη φόρμα επεξεργασίας **ανοιχτή στο σημείο** `target`. */
export function offerEditHref(ownerPropertyId: string, target: OfferFormTarget) {
  return typedHref(
    `${OFFER_DETAIL_ROUTE_BASE}/${encodeURIComponent(ownerPropertyId)}?edit=${encodeURIComponent(target)}`,
  );
}
