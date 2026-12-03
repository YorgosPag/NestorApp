/**
 * @fileoverview **ΤΟ ΣΥΝΟΡΟ ΤΟΥ ΔΙΑΚΟΜΙΣΤΗ** — ό,τι φτάνει από το δίκτυο είναι `unknown`.
 * @related ADR-777 §7 (Α14 · Α20) · types/owner-property.ts · CLAUDE.md N.2
 * @module lib/owner-property/owner-property-draft-schema
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΔΕΥΤΕΡΟ ΣΧΗΜΑ, ΕΝΩ ΥΠΑΡΧΕΙ ΤΟ `ownerPropertyFormSchema`
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Δεν είναι διπλότυπο — είναι **δύο σύνορα με διαφορετικό σχήμα εισόδου**, και η
 * διαφορά ζει ήδη γραμμένη στο `owner-property-form-values.ts`: η **φόρμα** είναι
 * **επίπεδη** (τρία ποσά δίπλα-δίπλα, ώστε ο άνθρωπος να μη χάνει ό,τι έγραψε), το
 * **έγγραφο** είναι **διακριτές ενώσεις** (ένα `percentage` πάνω σε πώληση είναι
 * αδύνατο). Το πρώτο σχήμα κρίνει *ό,τι πληκτρολογεί άνθρωπος*· αυτό κρίνει *ό,τι
 * φτάνει από το δίκτυο*.
 *
 * 🔑 **Και οι δύο τροφοδοτούν τον ΙΔΙΟ κριτή κανόνων**
 * ({@link ownerPropertyInvariantViolations}). Το σχήμα απαντά *«είναι αριθμός;»*· οι
 * κανόνες *«είναι έγκυρη αγγελία;»* — και ο δεύτερος γράφεται **μία** φορά, στην
 * οντότητα.
 *
 * ⚠️ **ΔΕΝ δέχεται `authorUserId`, `mandate`, `lifecycle`, `createdAt`.** Δεν είναι παράλειψη: αν
 * τα δεχόταν, ένας πελάτης θα μπορούσε να **χαρίσει** αγγελία σε άλλον ή να την
 * γεννήσει ήδη «δημοσιευμένη πριν από έναν χρόνο». Ό,τι δεν είναι στο σχήμα **δεν
 * μπορεί να σταλεί** — η άμυνα είναι ο τύπος, όχι έλεγχος που κάποιος πρέπει να
 * θυμηθεί.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΟ `id` **ΔΕΧΕΤΑΙ**, ΚΑΙ Ο ΛΟΓΟΣ ΕΙΝΑΙ ΤΑ ΑΡΧΕΙΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ο πειρασμός ήταν να το γεννά ο διακομιστής. Μετρήθηκε η συνέπεια: τα αρχεία του
 * κατόχου ζουν στο `owner_properties/{userId}/{ownerPropertyId}/…` — δηλαδή **η
 * διαδρομή αποθήκευσης χρειάζεται την ταυτότητα ΠΡΙΝ υπάρξει το έγγραφο**. Με
 * ταυτότητα διακομιστή, η ροή θα ήταν *«υπόβαλε → πάρε id → ανέβασε → ξανα-υπόβαλε»*:
 * **τρεις** κλήσεις, ένα παράθυρο όπου η αγγελία υπάρχει χωρίς τα αρχεία της, και ο
 * χρήστης να βλέπει ροδέλα **μετά** το «αποθηκεύτηκε».
 *
 * 🔑 **Δεν είναι χαλάρωση του N.6 — είναι η ΙΔΙΑ επιλογή με την Α9.** Το
 * `generatePropertyDemandId` το γράφει ρητά: οι ταυτότητες του **επιπέδου Β** *«ΔΕΝ
 * περιορίζονται στον διακομιστή»*, γιατί ένα λάθος αφορά **έναν** χρήστη. Ο πελάτης
 * καλεί την **ίδια** γεννήτρια (`enterpriseIdService.generateOwnerPropertyId()`).
 *
 * ⚠️ **Και ο διακομιστής ΔΕΝ την εμπιστεύεται**: {@link ownerPropertyIdFromRequest}
 * απαιτεί **σωστό πρόθεμα από το μητρώο** (όχι regex γραμμένο εδώ), και η δημιουργία
 * χρησιμοποιεί `.create()` — που **πετά** αν η ταυτότητα υπάρχει ήδη. Άρα ούτε
 * αυθαίρετο κλειδί μπαίνει, ούτε ξένη αγγελία γράφεται από πάνω.
 *
 * **Layering**: leaf — σχήμα zod, καμία εξάρτηση από Firestore ή React.
 */

import { z } from 'zod';

import { isAdminAreaId } from '@/lib/geo/admin-area-index-file';
import { placeRefSchema } from '@/lib/geo/place-ref-schema';
import { normalizeUnitNumber, UNIT_NUMBER_MAX_LENGTH } from '@/lib/geo/unit-number';
import { FloorKindSchema } from '@/app/api/floors/floors.schemas';
import { OWNER_DECLARABLE_MATERIAL_KINDS } from '@/lib/listings/listing-material';
import { photoFocalPointSchema } from '@/lib/listings/photo-focal-point';
import { declaredCaptureSpotsSchema } from '@/lib/listings/photo-capture-spot';
import { declaredCaptionsSchema } from '@/lib/listings/photo-caption';
import { declaredFloorplanNorthSchema } from '@/lib/listings/floorplan-north';

import { propertyTypeSchema } from '@/lib/property/property-type-schema';
import { GEOCODING_ACCURACIES, type GeocodingAccuracy } from '@/lib/geocoding/geocoding-types';
import { ENTERPRISE_ID_PREFIXES } from '@/services/enterprise-id-prefixes';
import { enterpriseIdFromRequest } from '@/services/enterprise-id-parse';
import { OFFER_LIFECYCLES, type OfferLifecycle } from '@/types/property-offers';
import { stayPetPolicySchema } from '@/lib/offers/stay-pet-policy';
import { PUBLISHED_MEDIA_LIMIT } from '@/services/upload/utils/storage-path-public-shelf';
import { propertyDossierIdFrom } from '@/lib/property-dossier/property-dossier-request-schema';
import type { OwnerPropertyDraft } from '@/types/owner-property';
import {
  UNDECLARED_ENERGY_CERTIFICATE,
  storedEnergyCertificateSchema,
} from '@/lib/energy-certificate/energy-certificate';
import {
  OWNER_PROPERTY_DRAFT_FIELDS,
  isOwnerPropertyDraftField,
  pickDraftFields,
  type OwnerPropertyEdit,
} from '@/lib/owner-property/owner-property-edit';

/** Αριθμός ή ρητή απουσία. **Ποτέ `0` για το κενό** — δες `owner-property-form-values.ts`. */
const nullableNumber = z.number().finite().nullable();

const lifecycle = z.enum(
  OFFER_LIFECYCLES as unknown as [OfferLifecycle, ...OfferLifecycle[]],
);

/**
 * Η διάθεση, ως **διακριτή ένωση στο `kind`** — ίδιο σχήμα με τον τύπο.
 *
 * 🔑 **`discriminatedUnion` και όχι `union`**: το πρώτο διαλέγει κλάδο **από το
 * `kind`** και αναφέρει σφάλμα **του σωστού κλάδου**· το δεύτερο δοκιμάζει όλους και
 * αναφέρει τρία άσχετα σφάλματα για ένα πεδίο. Η διαφορά φαίνεται μόνο όταν κάτι
 * σπάσει — δηλαδή ακριβώς όταν μετράει.
 *
 * ⚠️ **Η ταυτότητα (`offr_*`) έρχεται από τον πελάτη, και ο λόγος είναι η Α20 σημείο
 * 4**: σε **επεξεργασία** η υπάρχουσα διάθεση οφείλει να **κρατήσει** την ταυτότητά
 * της, αλλιώς «το κλείσιμο μιας διάθεσης αποσύρει τις άλλες» χάνει το υποκείμενό του.
 * Ο πελάτης τη γεννά μέσω του **ίδιου** `enterprise-id.service` (N.6) — δεν είναι
 * ελεύθερο κείμενο, είναι SSoT που τυχαίνει να τρέχει στον περιηγητή, όπως ακριβώς
 * και το `dmnd_*` της Α9.
 */
const offer = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('sell'),
    lifecycle,
    askingPrice: nullableNumber,
    finalPrice: nullableNumber.optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('leaseOut'),
    lifecycle,
    rentPrice: nullableNumber,
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('exchange'),
    lifecycle,
    percentage: nullableNumber,
  }),
  /**
   * 🔴 **ΕΛΕΙΠΕ — ΚΑΙ ΚΑΘΕ ΑΓΓΕΛΙΑ ΒΡΑΧΥΧΡΟΝΙΑΣ ΑΠΑΝΤΙΟΤΑΝ `400 MALFORMED_BODY`**
   * (μετρημένο 2026-09-15). Το `OFFER_KINDS` απέκτησε `leaseShort` (ADR-835) και η φόρμα
   * το στέλνει (`owner-property-form-values.ts`), αλλά αυτό το σύνορο έμεινε στα τρία.
   *
   * ⚠️ **Ο μεταγλωττιστής ΔΕΝ μπορούσε να το πιάσει**, παρά τη ρητή ανάθεση στον τύπο
   * της οντότητας: μια ένωση με **λιγότερους** κλάδους είναι **υποσύνολο**, άρα
   * ανατίθεται χωρίς σφάλμα. Ο φρουρός «σχήμα ⇄ οντότητα» πιάνει πεδίο που **λείπει**
   * από κλάδο, όχι κλάδο που **λείπει** από ένωση — αυτό το φυλάει μόνο άγκυρα.
   */
  z.object({
    id: z.string().min(1),
    kind: z.literal('leaseShort'),
    lifecycle,
    nightlyRate: nullableNumber,
    minNights: nullableNumber,
    maxGuests: nullableNumber,
    // ADR-777 §8.60.21 — **προαιρετικό**: πελάτης πριν τις 2026-09-18 δεν το στέλνει, και
    // απόν = «δεν δηλώθηκε». Ο ΕΝΑΣ αναλυτής (`stay-pet-policy.ts`), όχι δεύτερο σχήμα.
    pets: stayPetPolicySchema.nullable().optional(),
  }),
]);

/**
 * **Ο δεσμός προς το επίπεδο Α** — το σχήμα του {@link PlaceRef}, τίποτα παραπάνω.
 *
 * 🔑 **ΣΧΗΜΑ ΕΔΩ, ΥΠΑΡΞΗ ΑΛΛΟΥ — και ο διαχωρισμός είναι σκόπιμος.** Αυτό απαντά
 * *«είναι ζεύγος ταυτοτήτων;»*· το *«δείχνει σε τόπο που **υπάρχει**;»* το απαντά
 * ο {@link verifyPlaceRef} στην πόρτα, γιατί χρειάζεται **ανάγνωση βάσης** και ένα
 * σχήμα zod είναι —και οφείλει να μείνει— καθαρή συνάρτηση («leaf», δες την
 * επικεφαλίδα). Ίδιος διαχωρισμός με το `storagePath` παρακάτω: το σχήμα δεν κρίνει
 * ιδιοκτησία, την κρίνει ο κανόνας του Storage.
 *
 * ⚠️ **`min(1)` και όχι σκέτο `string()`**, σε αντίθεση με το αδελφό σχήμα της
 * φόρμας: κενή συμβολοσειρά εδώ θα ήταν **δείκτης προς το πουθενά** που περνά για
 * δεσμό — και θα ταξίδευε αυτούσιος στη δημόσια προβολή.
 */
// 🔴 **ΜΙΑ ΚΡΙΣΗ ΓΙΑ ΕΝΑΝ ΤΥΠΟ** — το σχήμα μετακόμισε στο `lib/geo/place-ref-schema`
//    όταν η βιτρίνα του γραφείου (ADR-827 §9.10) απέκτησε **το ίδιο** `PlaceRef`.
//    Αφημένο ιδιωτικό εδώ, θα είχε γραφτεί δεύτερη φορά (N.18).
const placeRef = placeRefSchema;

/** Η θέση — η ίδια διακριτή ένωση με τον τύπο (Α5 §3). */
const place = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('declared'),
    point: z.object({ lat: z.number().finite(), lng: z.number().finite() }),
    label: z.string(),
    accuracy: z
      .enum(GEOCODING_ACCURACIES as unknown as [GeocodingAccuracy, ...GeocodingAccuracy[]])
      .nullable(),
    /**
     * 🔴 **ΕΛΕΙΠΕ, ΚΑΙ Η ΑΠΟΥΣΙΑ ΤΟΥ ΕΣΒΗΝΕ ΚΑΘΕ ΑΓΓΕΛΙΑ ΜΕ ΔΙΕΥΘΥΝΣΗ** — μετρημένο
     * 2026-08-27, και η σχέση ήταν **ανάποδη από την υπόσχεση της φόρμας**: όσο
     * **πληρέστερη** η αγγελία, τόσο **σιγουρότερα** εξαφανιζόταν.
     *
     * Η αλυσίδα: ο πελάτης έστελνε τον δεσμό · το σχήμα δεν τον είχε · το `as` της
     * {@link ownerPropertyDraftFromRequest} έσβηνε τη διαφωνία με την οντότητα · η
     * προβολή διάβαζε `property.place.link` → **`undefined`** · και το Firestore
     * **πετά** σε `undefined` (`Cannot use "undefined" as a Firestore value`) — άρα
     * `publish: 'failed'`, **σιωπηλά**, σε **καθεμία** από τις τρεις πόρτες γραφής.
     *
     * ⚠️ **Απαιτείται ρητά (nullable), δεν είναι `optional`** — ίδιο συμβόλαιο με το
     * αδελφό του `accuracy` δέκα γραμμές πάνω, και ο ίδιος λόγος: *«δεν έδειξα
     * κτίριο»* είναι **απάντηση** και γράφεται `null`. Ένα `optional` θα έκανε την
     * **απουσία** έγκυρη, δηλαδή θα ξαναγεννούσε ακριβώς το `undefined` που αυτή η
     * γραμμή υπάρχει για να αποκλείσει.
     */
    link: placeRef.nullable(),
    /**
     * 🗺️ **Η δηλωμένη περιοχή** (ADR-890 §21). Εδώ μόνο το **σχήμα** («ταυτότητα ευρετηρίου;»)· το «είναι συνεπής με
     * τη θέση;» το απαντά ο `declareAdminArea` στην πόρτα, γιατί χρειάζεται ευρετήριο και όρια — ίδιος διαχωρισμός
     * με το `link` / `verifyPlaceRef`.
     *
     * ⚠️ **`default(null)`, όχι `optional`**: η έξοδος είναι **πάντα** `string | null`, ποτέ `undefined` (που ρίχνει το
     * Firestore — το μάθημα του `link`). Η απουσία στο σώμα είναι η απάντηση πελάτη που δεν ρωτά περιοχή («καμία
     * δήλωση»), όχι σφάλμα — άρα δεν απορρίπτεται.
     */
    areaId: z.string().refine(isAdminAreaId).nullable().default(null),
  }),
  z.object({ kind: z.literal('declined') }),
]);

/**
 * Ένα ανεβασμένο αρχείο.
 *
 * ⚠️ **Το `storagePath` δεν επικυρώνεται εδώ ως προς την ΙΔΙΟΚΤΗΣΙΑ**, και δηλώνεται
 * ρητά αντί να υπονοηθεί: το κάνει ο **κανόνας του Storage**
 * (`owner_properties/{userId}/…` → `isOwner(userId)`), που είναι ο μόνος που μπορεί.
 * Ένα μονοπάτι ξένου χρήστη γραμμένο εδώ θα ήταν **δείκτης χωρίς πρόσβαση**: το
 * κατέβασμα θα αποτύγχανε για τον ίδιο τον κάτοχο της αγγελίας.
 */
const media = z.object({
  storagePath: z.string().min(1),
  fileName: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  uploadedAt: z.string(),
  /**
   * 🔴 **Η ΕΠΙΛΟΓΗ ΔΗΜΟΣΙΕΥΣΗΣ (ADR-841 §7 Α2.7) — ΚΑΙ ΤΟ ΚΕΝΟ ΤΗΣ ΗΤΑΝ ΑΟΡΑΤΟ.**
   *
   * Το `zod` **κόβει σιωπηλά** ό,τι δεν δηλώνεται. Χωρίς αυτή τη γραμμή, ο άνθρωπος
   * τσέκαρε «Δημοσίευση», η οθόνη έγραφε «Δημοσιεύονται 1 από 24», και το πεδίο
   * **δεν έφτανε ποτέ στη Firestore** — η αγγελία έμενε χωρίς εικόνες και **τίποτα
   * δεν το έλεγε**. Μετρημένο περπατώντας τη Φ3 (2026-09-01).
   *
   * ⚠️ **Και ο μεταγλωττιστής ΔΕΝ μπορούσε να το πιάσει**, παρότι αυτό το αρχείο
   * δηλώνει ρητό τύπο επιστροφής ακριβώς γι' αυτό: το πεδίο είναι **προαιρετικό**
   * στην οντότητα, οπότε ένα αντικείμενο **χωρίς** αυτό ικανοποιεί τον τύπο. Ο
   * φρουρός της «απόκλισης σχήματος ⇄ οντότητας» πιάνει τα **υποχρεωτικά**· τα
   * προαιρετικά τα φυλάει **μόνο** άγκυρα που περνά τιμή από το σύνορο.
   */
  published: z.boolean().optional(),
  /**
   * 🔴 **«ΤΙ ΕΙΝΑΙ ΑΥΤΟ;» (ADR-841 §7 Α17) — ΚΑΙ ΜΠΑΙΝΕΙ ΕΔΩ ΓΙΑ ΤΟΝ ΛΟΓΟ ΠΟΥ ΤΟ
   * ΑΚΡΙΒΩΣ ΑΠΟ ΠΑΝΩ ΠΕΔΙΟ ΤΕΚΜΗΡΙΩΝΕΙ.** Το `zod` **κόβει σιωπηλά** ό,τι δεν
   * δηλώνεται: χωρίς αυτή τη γραμμή ο άνθρωπος θα τσέκαρε «Είναι κάτοψη», η οθόνη
   * θα το έδειχνε τσεκαρισμένο, και η δήλωση **δεν θα έφτανε ποτέ στη Firestore** —
   * η κάτοψη θα ξαναγινόταν *«Φωτογραφία N από M»*, δηλαδή **ακριβώς το Ο-20**, με
   * τη διόρθωσή του γραμμένη και ανενεργή.
   *
   * ⚠️ **Ούτε εδώ ο μεταγλωττιστής θα το έπιανε**, για τον ίδιο λόγο: το πεδίο είναι
   * **προαιρετικό** στην οντότητα, άρα αντικείμενο **χωρίς** αυτό ικανοποιεί τον
   * τύπο. Το φυλάει **μόνο** άγκυρα που περνά τιμή από το σύνορο.
   */
  kind: z.enum(OWNER_DECLARABLE_MATERIAL_KINDS).optional(),
  /**
   * 🎯 **«ΠΟΥ ΕΙΝΑΙ ΤΟ ΘΕΜΑ;» (ADR-880) — ρητό για τον ΙΔΙΟ λόγο με τα δύο από πάνω**: το `zod` κόβει
   * σιωπηλά ό,τι δεν δηλώνεται, και η διόρθωση του ανθρώπου θα χανόταν στο σύνορο.
   */
  focalPoint: photoFocalPointSchema.optional(),
});

/** Τα πεδία του προσχεδίου, **πριν** τον κανόνα στάθμης — το `_edit.base` τα χρειάζεται μερικά (`partial()`). */
const ownerPropertyDraftObject = z.object({
  title: z.string(),
  /**
   * 🔴 **ΗΤΑΝ `z.string()`, ΚΑΙ ΤΟ `as` ΤΟ ΕΚΡΥΒΕ** — δεύτερο δείγμα της ίδιας
   * κλάσης με το `place.link`, βρεμένο στην ίδια μέτρηση (2026-08-27). Κάθε
   * συμβολοσειρά περνούσε για είδος ακινήτου, γραφόταν στο `owner_properties`, και
   * **ξαναβαφτιζόταν με δεύτερο `as`** στη δημόσια προβολή
   * (`public-listing-projection.ts` → `(property.type ?? 'apartment') as PropertyType`).
   *
   * ✅ **ΤΟ ΔΕΥΤΕΡΟ `as` ΕΦΥΓΕ 2026-09-06** (ADR-842 §7.6.12 / §8 #11): η προβολή
   * **κανονικοποιεί**, και η πύλη δημοσίευσης αρνείται να δημοσιεύσει ακίνητο χωρίς
   * λυμένο είδος — ποτέ ξανά «διαμέρισμα» για ό,τι δεν αναγνωρίστηκε. Αυτό εδώ το
   * σύνορο **μένει ακέραιο**: είναι η **πύλη γραφής**, και η γραφή οφείλει να είναι
   * αυστηρότερη από την ανάγνωση.
   *
   * 🔑 **Το κλειστό σύνολο είναι το ΚΑΝΟΝΙΚΟ** — και από τις 2026-09-06 αυτό είναι
   * **ταυτόσημο** με τον {@link PropertyType}: η φάση *contract* του §8 #11 έβγαλε τις
   * παρωχημένες και τις ελληνικές legacy τιμές από την ένωση, αφού μετρήθηκε ότι
   * **κανένα** ζωντανό έγγραφο δεν τις χρησιμοποιεί (23/23 κανονικά).
   * ⚠️ **Το `z.enum(PROPERTY_TYPES)` μένει** (πλέον ως κοινό `propertyTypeSchema`, ADR-866 §2.8),
   * **και ΔΕΝ είναι πλεονασμός**: ο τύπος φυλάει
   * τη **μεταγλώττιση**, αυτό φυλάει το **δίκτυο** — και το δίκτυο δεν μεταγλωττίζεται.
   *
   * ✅ **Παρονομαστής, μετρημένος**: η φόρμα προσφέρει **ακριβώς** αυτό το σύνολο
   * (`OwnerPropertyFields.tsx` → `options={PROPERTY_TYPES}`), άρα η αυστηροποίηση
   * **δεν κλείνει καμία πόρτα που είναι ανοιχτή σήμερα**.
   */
  type: propertyTypeSchema,
  areaSqm: nullableNumber,
  floor: nullableNumber,
  /**
   * 🏢 **Το είδος της στάθμης** (ADR-900 §8 #2, 2β.2) — πυλωτή/ημιώροφος/υπερυψωμένο έχουν αριθμό, αλλά ο
   * αριθμός μόνος λέει «Ισόγειο». Το λεξιλόγιο του `FloorDocument` (ADR-903), ποτέ δεύτερο.
   * ⚠️ `default(null)`: προσχέδιο σωσμένο πριν την 2β.2 (μνήμη φόρμας) δεν το έχει — απουσία ⇒ «συνάγεται από
   * τον αριθμό», **όχι** 400. Είδος **χωρίς** αριθμό ⇒ άκυρο (`floorUnitRule`).
   */
  floorKind: FloorKindSchema.nullable().default(null),
  /**
   * 🚪 **Αριθμός μονάδας** (RESO `UnitNumber`) — κανονικοποιείται **στο σύνορο** από τον έναν κανονικοποιητή.
   * Μένει στη δήλωση του κατόχου· η δημόσια προβολή **δεν** τον διαβάζει (Ε2).
   */
  unitNumber: z.string().max(UNIT_NUMBER_MAX_LENGTH * 2).nullable().default(null).transform(normalizeUnitNumber),
  bedrooms: nullableNumber,
  offers: z.array(offer),
  place,
  media: z.array(media),
  /**
   * **Η δήλωση δημοσίευσης αρχείων του φακέλου** (ADR-866 Φ1.3, §2.7.4) — ταυτότητες `FileRecord`, με σειρά.
   *
   * ⚠️ **Εδώ ΔΕΝ ελέγχεται ότι ανήκουν στον φάκελο, επίτηδες**: ο αναγνώστης της δημοσίευσης φέρνει **μόνο** αρχεία
   * του **ίδιου** φακέλου και του **ίδιου** κατόχου, άρα ξένη ταυτότητα **αγνοείται** δομικά — ένας έλεγχος εδώ θα
   * ήταν ανάγνωση βάσης για κάτι που η ανάγνωση της δημοσίευσης ήδη εγγυάται. Όριο = όσα **χωρούν** στο ράφι:
   * δήλωση που δεν μπορεί να δημοσιευτεί ολόκληρη θα έλεγε ψέματα στον άνθρωπο.
   */
  publishedFileIds: z
    .array(z.string().trim().min(1))
    .max(PUBLISHED_MEDIA_LIMIT)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
  /**
   * 🎯 **Τα σημεία εστίασης των δηλωμένων αρχείων του φακέλου** (ADR-880) — `FileRecord.id` → σημείο.
   * ⚠️ Το πλήθος φράσσεται από το **ίδιο** όριο με τη δήλωση: σημεία για περισσότερα αρχεία απ' όσα
   * χωρούν στο ράφι δεν έχουν τι να κόψουν.
   */
  publishedFileFocalPoints: z
    .record(z.string().trim().min(1), photoFocalPointSchema)
    .refine((points) => Object.keys(points).length <= PUBLISHED_MEDIA_LIMIT)
    .optional(),
  /**
   * 📍 **Τα σημεία λήψης των δηλωμένων φωτογραφιών του φακέλου** (ADR-897) — ίδιο όριο, ίδιο σκεπτικό. Το «είναι η
   * κάτοψη δηλωμένη;» κρίνεται στην **προβολή**, ώστε σημείο σε κάτοψη που αποσύρθηκε να επιβιώνει.
   */
  publishedFileCaptureSpots: declaredCaptureSpotsSchema(PUBLISHED_MEDIA_LIMIT).optional(),
  /** 🧭 **Ο βορράς ανά δηλωμένη κάτοψη του φακέλου** (ADR-897 Φ5.2) — ίδιο όριο, ίδια επιβίωση με τα σημεία λήψης. */
  publishedFileFloorplanNorth: declaredFloorplanNorthSchema(PUBLISHED_MEDIA_LIMIT).optional(),
  /** 🏷️ **Οι λεζάντες των δηλωμένων φωτογραφιών του φακέλου** — ίδιο όριο, ίδιο σκεπτικό με τα σημεία εστίασης. */
  publishedFileCaptions: declaredCaptionsSchema(PUBLISHED_MEDIA_LIMIT).optional(),
  /**
   * ⚡ **Το ΠΕΑ** (ADR-777 §8.94.11) — περασμένο από τον ΕΝΑΝ αναγνώστη. ⚠️ **Απόν = «δεν δηλώθηκε»**, για την καρτέλα
   * που άνοιξε πριν υπάρξει το πεδίο: με `_edit` δεν είναι στο `changed`, άρα η συγχώνευση κρατά το αποθηκευμένο·
   * χωρίς `_edit`, όπου δεν τίθεται ερώτηση δεν χάνεται τίποτα, κι όπου τίθεται η πύλη αρνείται (`energy-class-missing`).
   */
  energy: storedEnergyCertificateSchema.default(UNDECLARED_ENERGY_CERTIFICATE),
});

/** Το προσχέδιο, όπως φτάνει από το δίκτυο. */
export const ownerPropertyDraftSchema = ownerPropertyDraftObject.superRefine(floorUnitRule);

/**
 * 🏢 Η στάθμη είναι **αριθμός + είδος** (IFC: κάθε storey έχει elevation· η ζήτηση ταιριάζει σε **εύρος
 * αριθμών**). Είδος χωρίς αριθμό δεν μπορεί να ταιριάξει πουθενά ⇒ άκυρο στο σύνορο, όχι σιωπηλό ισόγειο.
 */
function floorUnitRule(
  draft: { readonly floor: number | null; readonly floorKind: unknown },
  ctx: z.RefinementCtx,
): void {
  if (draft.floorKind !== null && draft.floor === null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['floorKind'], message: 'floor-kind-without-number' });
  }
}

/**
 * Ό,τι δέχεται ο διακομιστής → {@link OwnerPropertyDraft}.
 *
 * ⚠️ **Ρητή δήλωση τύπου επιστροφής, ώστε μια απόκλιση σχήματος ⇄ οντότητας να είναι
 * σφάλμα μεταγλώττισης** και όχι κάτι που ανακαλύπτεται στην παραγωγή. Χωρίς αυτήν, ο
 * τύπος θα ήταν «ό,τι τυχαίνει να λέει το zod», και το σχήμα θα μπορούσε να αποκλίνει
 * σιωπηλά — το ίδιο σχήμα με τις δύο λίστες namespace του CHECK 3.34.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 Η ΥΠΟΣΧΕΣΗ ΑΠΟ ΠΑΝΩ ΗΤΑΝ ΓΡΑΜΜΕΝΗ ΣΩΣΤΑ ΚΑΙ ΔΕΝ ΙΣΧΥΕ — ΕΝΑ `as` ΤΗΝ ΑΚΥΡΩΝΕ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Μέχρι τις 2026-08-27 η γραμμή ήταν `parsed.data as OwnerPropertyDraft`. Ο τύπος
 * επιστροφής **δήλωνε** την οντότητα, αλλά ο ισχυρισμός τον **ικανοποιούσε με το
 * ζόρι** — δηλαδή ο μεταγλωττιστής δεν ρωτήθηκε ποτέ. Η **ίδια η περιγραφή της
 * εγγύησης ήταν η απόκλιση**: το σχήμα του CHECK 3.34 / 3.37 / 3.57, και του
 * `UserRoleContext` που έγραφε *«no hardcoded admin emails!»* δέκα γραμμές πάνω από
 * μια λίστα email.
 *
 * 📏 **Και δεν έκρυβε μία απόκλιση — έκρυβε ΔΥΟ**, ζωντανές τη μέρα που μετρήθηκε:
 * το `place.link` (**έλειπε**, ⇒ `undefined` ⇒ το Firestore πετά ⇒ **καμία** αγγελία
 * με διεύθυνση δεν έφτανε ποτέ στη δημόσια προβολή) και το `type` (**`z.string()`**
 * απέναντι σε `PropertyType`). Ένα `as` κρύβει **όσες** αποκλίσεις γεννηθούν, όχι
 * όσες ήξερε αυτός που το έγραψε.
 *
 * 🔑 **Η θεραπεία είναι ΣΚΕΤΗ ΑΝΑΘΕΣΗ, όχι δεύτερος έλεγχος.** `const draft:
 * OwnerPropertyDraft = parsed.data` ζητά από τον μεταγλωττιστή **ακριβώς** αυτό που
 * υπόσχεται η παράγραφος από πάνω — και μια **τρίτη** μελλοντική απόκλιση δεν θα
 * χρειαστεί να τη θυμηθεί κανείς: **δεν θα μεταγλωττίζεται**.
 *
 * ⚠️ **ΜΗΝ ΤΟ ΞΑΝΑΒΑΛΕΙΣ ΓΙΑ ΝΑ «ΠΕΡΑΣΕΙ» ΚΟΚΚΙΝΟ tsc.** Το κόκκινο **είναι** το
 * εύρημα: λέει ότι το σχήμα και η οντότητα διαφωνούν. Διόρθωσε το σχήμα.
 */
export function ownerPropertyDraftFromRequest(value: unknown):
  | { readonly ok: true; readonly draft: OwnerPropertyDraft }
  | { readonly ok: false; readonly malformed: readonly string[] } {
  const parsed = ownerPropertyDraftSchema.safeParse(value);

  if (!parsed.success) {
    return {
      ok: false,
      malformed: [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))],
    };
  }

  // 🔴 Καμία μετατροπή. Δες την επικεφαλίδα: το `as` που ήταν εδώ έκρυβε **δύο**
  //    ζωντανές αποκλίσεις, και η μία έσβηνε κάθε αγγελία με δηλωμένη διεύθυνση.
  const draft: OwnerPropertyDraft = parsed.data;
  return { ok: true, draft };
}

const draftField = z.string().refine(isOwnerPropertyDraftField);

/**
 * Το μέλος `_edit` (ADR-953 §3.2). ⚠️ Το `base` επικυρώνεται με το **ίδιο** σχήμα του προσχεδίου (μερικό): η
 * βάση συγκρίνεται με αποθηκευμένες τιμές, άρα οφείλει να περάσει την **ίδια** κανονικοποίηση με αυτές.
 */
const ownerPropertyEditSchema = z.object({
  baseContentAt: z.string().min(1).nullable(),
  changed: z.array(draftField).max(OWNER_PROPERTY_DRAFT_FIELDS.length),
  base: ownerPropertyDraftObject.partial(),
  keepMine: z.array(draftField).max(OWNER_PROPERTY_DRAFT_FIELDS.length).default([]),
});

/**
 * **Το `_edit` του αιτήματος** — τρεις ρητές καταστάσεις, ποτέ μαντεψιά.
 *
 * - απόν ⇒ `{ ok: true, edit: null }` — καρτέλα από πριν το ADR-953 (γράφονται όλα τα πεδία της)·
 * - έγκυρο ⇒ το `OwnerPropertyEdit`·
 * - άκυρο ⇒ `{ ok: false }` — **ποτέ** σιωπηλή πτώση σε «χωρίς `_edit`»: θα έγραφε και τα 15 πεδία μιας παλιάς
 *   φόρμας, δηλαδή ακριβώς τη χαμένη ενημέρωση που το `_edit` υπάρχει για να αποτρέψει.
 */
export function ownerPropertyEditFromRequest(
  value: unknown,
): { readonly ok: true; readonly edit: OwnerPropertyEdit | null } | { readonly ok: false; readonly malformed: readonly string[] } {
  if (value === undefined) return { ok: true, edit: null };
  const parsed = ownerPropertyEditSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, malformed: [...new Set(parsed.error.issues.map((issue) => ['_edit', ...issue.path].join('.')))] };
  }
  const { baseContentAt } = parsed.data;
  const changed = parsed.data.changed.filter(isOwnerPropertyDraftField);
  const base: Partial<OwnerPropertyDraft> = parsed.data.base;
  // ⚠️ Η βάση κρατά **μόνο** ό,τι δηλώθηκε αλλαγμένο — τιμή-βάση για πεδίο εκτός `changed` δεν έχει τι να κρίνει.
  return {
    ok: true,
    edit: {
      baseContentAt,
      changed,
      base: pickDraftFields(base, changed),
      keepMine: parsed.data.keepMine.filter(isOwnerPropertyDraftField),
    },
  };
}

/**
 * Η ταυτότητα που έστειλε ο πελάτης — **επαληθευμένη από το μητρώο προθεμάτων**.
 *
 * 🔑 **Ρωτά το `enterprise-id.service`, ΔΕΝ γράφει regex.** Ένα `/^ownp_/` εδώ θα
 * ήταν **δεύτερη αυθεντία** για το τι είναι έγκυρη ταυτότητα, και θα απέκλινε την
 * ημέρα που θα άλλαζε η μορφή (μήκος, checksum, τμήματα). Το `enterpriseIdType`
 * απαντά από το **ίδιο** μητρώο που παρήγαγε την ταυτότητα.
 *
 * ⚠️ **Ελέγχει και τον ΤΥΠΟ, όχι μόνο την εγκυρότητα**: ένα έγκυρο `dmnd_*` δεν είναι
 * αγγελία. Χωρίς αυτό, ο πελάτης θα μπορούσε να δώσει στην αγγελία του ταυτότητα
 * ζήτησης — και τα δύο έγγραφα θα δείχνανε στο ίδιο `public_listings/{id}`.
 */
export function ownerPropertyIdFromRequest(value: unknown): string | null {
  // ⚠️ Πραγματικό uuid v4 στο δεύτερο μισό (γνωστό πρόθεμα **δεν αρκεί**) **και** ότι είναι
  // αγγελία και όχι ζήτηση — ο ΕΝΑΣ κριτής του μητρώου (ADR-866 §2.8, N.0.2).
  return enterpriseIdFromRequest(value, ENTERPRISE_ID_PREFIXES.OWNER_PROPERTY);
}

/**
 * **Ο φάκελος που δηλώνει η γέννηση αγγελίας** (ADR-866 Φ1.3) — τρεις ρητές καταστάσεις, ποτέ μαντεψιά.
 *
 * - απόν / `null` ⇒ `{ ok: true, dossierId: null }` — πελάτης χωρίς φάκελο (παλιά φόρμα)·
 * - έγκυρο `pdos_*` από το **μητρώο** ⇒ η ταυτότητα (Δ4: ο πελάτης την προ-γεννά, ο διακομιστής **δεν** την εμπιστεύεται)·
 * - οτιδήποτε άλλο ⇒ `{ ok: false }` — **ποτέ** σιωπηλή πτώση σε «χωρίς φάκελο»: τα αρχεία που ανέβηκαν θα χάνονταν από την αγγελία.
 */
export function ownerPropertyDossierIdFromRequest(
  value: unknown,
): { readonly ok: true; readonly dossierId: string | null } | { readonly ok: false } {
  if (value === undefined || value === null) return { ok: true, dossierId: null };
  const dossierId = propertyDossierIdFrom(value);
  return dossierId === null ? { ok: false } : { ok: true, dossierId };
}
