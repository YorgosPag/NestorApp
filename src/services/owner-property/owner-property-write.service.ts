/**
 * @fileoverview **Η ΠΥΛΗ ΓΡΑΦΗΣ ΤΗΣ ΠΡΟΣΦΟΡΑΣ** — η μόνη διαδρομή προς το `owner_properties`.
 * @related ADR-777 §7 (Α14 · Α20 · Α22) · §8.16 · CLAUDE.md N.6
 * @module services/owner-property/owner-property-write.service
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΔΙΑΚΟΜΙΣΤΗΣ, ΕΝΩ Η ΖΗΤΗΣΗ ΓΡΑΦΕΤΑΙ ΑΠΟ ΤΟΝ ΠΕΛΑΤΗ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η **Α9** γράφει με `setDoc` από τον πελάτη, και είναι σωστό: η ζήτηση **δεν έχει
 * δημόσια προβολή** — ό,τι φεύγει προς τρίτους είναι το **επίπεδο Γ**, που
 * παράγεται αλλού.
 *
 * Η **προσφορά έχει**. Και το `public_listings` δηλώνει `allow write: if false` για
 * **κάθε** πελάτη, με γραμμένο τον λόγο: *«ένα κακόβουλο έγγραφο θα το έβλεπαν
 * **ΟΛΟΙ**, και ο πελάτης δεν πρέπει ποτέ να αποφασίζει τι είναι δημόσιο για
 * λογαριασμό μας»*.
 *
 * 🔑 **Άρα η επιλογή δεν ήταν “πού είναι βολικό” αλλά “πού μπορεί να υπάρξει
 * εγγύηση”.** Αν ο πελάτης έγραφε το `owner_properties` και **μετά** καλούσε τον
 * διακομιστή για τη δημοσίευση, θα υπήρχε **παράθυρο** όπου το έγγραφο υπάρχει και η
 * προβολή όχι — και ο μόνος τρόπος να κλείσει θα ήταν να το θυμάται ο πελάτης. Με
 * **μία** πράξη διακομιστή, το *«κάθε καταχώρηση έχει συνεπή προβολή»* παύει να είναι
 * ελπίδα και γίνεται **ιδιότητα της διαδρομής γραφής**.
 *
 * ⚠️ Γι' αυτό ο κανόνας Firestore του `owner_properties` δίνει στον πελάτη
 * **ανάγνωση των δικών του** και **καμία** εγγραφή — ίδιο σχήμα με το `properties`.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΡΙΑ ΠΡΑΓΜΑΤΑ ΠΟΥ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ ΔΕΝ ΕΠΙΤΡΕΠΕΤΑΙ ΝΑ ΚΑΝΕΙ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * 1. **`addDoc` / αυτόματη ταυτότητα — ΠΟΤΕ** (N.6, και το μπλοκάρει το pre-commit).
 *    Η ταυτότητα έρχεται από το `enterpriseIdService.generateOwnerPropertyId()`.
 * 2. **Διαγραφή — ΠΟΤΕ.** Η απόσυρση είναι `lifecycle: 'withdrawn'`, και η **δημόσια
 *    προβολή** σβήνεται ως **συνέπεια** (`projectableFromOwnerProperty` → καμία
 *    διάθεση → `buildPublicListing` → `null` → `delete`). Το ιστορικό του κατόχου
 *    μένει δικό του.
 * 3. **Αλλαγή `authorUserId` — ΠΟΤΕ.** Δεν υπάρχει διαδρομή που να το δέχεται: το
 *    {@link OwnerPropertyDraft} **δεν το περιέχει**, οπότε η αποτυχία είναι στη
 *    μεταγλώττιση και όχι στο δίκτυο.
 */

import 'server-only';

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import {
  custodyOf,
  mayAdminister,
  type ListingActor,
} from '@/lib/owner-property/listing-custody';
import { nowISO } from '@/lib/date-local';
import { createModuleLogger } from '@/lib/telemetry';
import { ownerPropertyFromDocument } from '@/lib/owner-property/owner-property-from-document';
import { republishOwnerProperty } from '@/services/owner-property/owner-property-publication.service';
import { completeWrite, writeFailure } from '@/services/owner-property/owner-property-write-completion';
import { placeAreaRefusal, placeLinkRefusal } from '@/services/owner-property/owner-property-place-link';
import { createOwnerPropertyWithDossier } from '@/services/owner-property/owner-property-dossier-birth';
import { updateOwnerPropertyContent } from '@/services/owner-property/owner-property-content-update';
import { judgeOwnerEnergy, ownerEnergyEvidence } from '@/services/owner-property/owner-property-energy-certificate.service';
import type { OwnerPropertyEdit } from '@/lib/owner-property/owner-property-edit';
import { privateMarketingViolationsAdded } from '@/lib/mandate/private-marketing-standing';
import {
  newOwnerProperty,
  type OwnerProperty,
  type OwnerPropertyAuthorship,
  type OwnerPropertyDraft,
  type OwnerPropertyLifecycle,
} from '@/types/owner-property';
import { ownerPropertyInvariantViolations } from '@/types/owner-property-invariants';
import {
  mandatesOf,
  mandateInvariantViolations,
  mandateWriteVerdict,
  type BrokeredListingMandate,
} from '@/types/owner-property-mandate';
import type { OwnerPropertyWriteResult } from '@/services/owner-property/owner-property-write-result';
import type { MarketingAudience } from '@/constants/marketing-audiences';
import type { OwnerPropertyAuditContext } from '@/services/owner-property/owner-property-audit';

const logger = createModuleLogger('owner-property-write.service');

/**
 * Αποθηκεύει το έγγραφο **και** ξαναγράφει την προβολή του. Η **μία** διατύπωση.
 *
 * ⚠️ **Η σειρά είναι συμβόλαιο: πρώτα η αλήθεια, μετά το παράγωγο.** Αν η προβολή
 * γραφόταν πρώτη και το έγγραφο αποτύγχανε, ο κόσμος θα έβλεπε αγγελία που **δεν
 * υπάρχει** — και κανείς δεν θα μπορούσε να τη διορθώσει, γιατί δεν θα υπήρχε
 * υποκείμενο να ξαναδιαβαστεί. Το ανάποδο («υπάρχει, δεν φαίνεται») είναι **γνωστά
 * εκκρεμές** και το διορθώνει η επανασύνθεση.
 *
 * 🔴 **ADR-864 Φ1β — ΤΟ ΙΧΝΟΣ ΕΙΝΑΙ ΙΔΙΟΤΗΤΑ ΤΗΣ ΓΡΑΦΗΣ**: το `audit` είναι **υποχρεωτικό** στον
 * τύπο, άρα μια μελλοντική πράξη **δεν μεταγλωττίζεται** χωρίς ίχνος. Καταγράφεται **μετά**
 * την επιτυχή γραφή, **πριν** την επαναπροβολή (παράγωγο) — ποτέ για γραφή που απέτυχε.
 */
async function persist(
  adminDb: AdminFirestore,
  property: OwnerProperty,
  mode: 'create' | 'overwrite',
  audit: OwnerPropertyAuditContext,
): Promise<OwnerPropertyWriteResult> {
  const ref = adminDb.collection(COLLECTIONS.OWNER_PROPERTIES).doc(property.id);
  const { dossierId } = property;

  try {
    // 🔴 ADR-866 Φ1.3 — γέννηση **με φάκελο** ⇒ αγγελία + (γέννηση ή σύνδεση) φακέλου σε **μία** συναλλαγή.
    //    Ξένος φάκελος ⇒ `absent`, ίδια απάντηση με «δεν υπάρχει» (ποτέ επιβεβαίωση ύπαρξης).
    if (mode === 'create' && dossierId !== undefined) {
      const linked = await createOwnerPropertyWithDossier(adminDb, ref, { ...property, dossierId });
      if (linked === 'foreign') return { kind: 'absent' };
    } else if (mode === 'create') {
      // 🔴 **`create()` στη γέννηση, `set()` στην ενημέρωση — ΠΟΤΕ `add`** (N.6).
      //
      // Η ταυτότητα έρχεται από τον **πελάτη** (χρειάζεται πριν το ανέβασμα των
      // αρχείων· δες `owner-property-draft-schema.ts`), άρα ένα `set()` στη δημιουργία
      // θα σήμαινε ότι ο πελάτης μπορεί να **γράψει πάνω σε υπάρχον** έγγραφο απλώς
      // στέλνοντας την ταυτότητά του. Το `create()` **πετά** αν υπάρχει — και η
      // απόρριψη είναι του Firestore, όχι ελέγχου που κάποιος πρέπει να θυμηθεί.
      //
      // ⚠️ Στην **ενημέρωση** ισχύει το αντίθετο: `set` ολόκληρου, ποτέ `update`. Μια
      // μερική ενημέρωση που άφηνε παλιό πεδίο ζωντανό θα έδινε έγγραφο **μείγμα δύο
      // καταστάσεων** — ίδιο σκεπτικό με τον γραφέα της προβολής. Και ο πλήρης όρος
      // συντίθεται από **γνωστά** μέρη: προσχέδιο + τα αμετάβλητα του υπάρχοντος.
      await ref.create(property);
    } else {
      await ref.set(property);
    }
  } catch (error) {
    return failure('Η αγγελία δεν αποθηκεύτηκε', property.id, error);
  }

  return completeWrite(adminDb, property, audit);
}


// =============================================================================
// 3. ΔΗΜΙΟΥΡΓΙΑ
// =============================================================================

/**
 * **Νέα αγγελία ιδιοκτήτη.**
 *
 * 🔴 **Η εγκυρότητα κρίνεται ΕΔΩ, από την ΙΔΙΑ συνάρτηση που κρίνει η φόρμα**
 * ({@link ownerPropertyInvariantViolations}). Δεν είναι διπλός έλεγχος: είναι **ο
 * ίδιος** έλεγχος σε δύο σημεία, που είναι το ακριβώς αντίθετο από δύο ελέγχους. Η
 * φόρμα τον τρέχει για να **δείξει**· η πύλη γιατί **δεν εμπιστεύεται καμία φόρμα** —
 * και οι κανόνες Firestore δεν μπορούν να εκφράσουν «πώληση χωρίς τιμή».
 *
 * 🔑 **Καμία ουρά έγκρισης** (απόφαση Giorgio 2026-08-11): ό,τι περνά τα invariants
 * γεννιέται `lifecycle: 'listed'` και **δημοσιεύεται στην ίδια πράξη**. Το φράγμα
 * ποιότητας είναι **μηχανικό** — τιμή ανά διάθεση (Α22) + τα πεδία του §25.6 — και
 * όχι ανθρώπινο.
 */
export async function createOwnerProperty(
  adminDb: AdminFirestore,
  authorship: OwnerPropertyAuthorship,
  draft: OwnerPropertyDraft,
): Promise<OwnerPropertyWriteResult> {
  const violations = ownerPropertyInvariantViolations(draft);
  if (violations.length > 0) return { kind: 'invalid', violations };

  // 🔴 ADR-866 Ε-Φ1-2 — **αγγελία γραφείου ΔΕΝ έχει φάκελο**: τα αρχεία της ανήκουν στο γραφείο («listings belong to
  //    the broker»). Καμία πόρτα δεν το στέλνει· αν το στείλει κάποτε, είναι σφάλμα **δικό μας** (500), όχι του ανθρώπου.
  if (authorship.dossierId !== null && authorship.mandates.length > 0) {
    return failure('Φάκελος σε αγγελία γραφείου', authorship.id, new Error('dossier-on-brokered-listing'));
  }

  // ⚠️ **Κάθε εντολή κρίνεται χωριστά** (ADR-832): η αγγελία μπορεί να γεννηθεί με
  //    περισσότερες από μία, και μια παράβαση σε **οποιαδήποτε** ακυρώνει τη γραφή.
  //    Οι κωδικοί συγχωνεύονται χωρίς διπλότυπα — ο άνθρωπος δεν χρειάζεται να δει
  //    δύο φορές «η λήξη λείπει» επειδή έλειπε σε δύο εντολές.
  const now = nowISO();
  const born = newOwnerProperty(draft, authorship);
  const mandateViolations = [
    ...new Set([
      ...authorship.mandates.flatMap((mandate) => mandateInvariantViolations(mandate, now)),
      // ADR-864 Α7 — ζώνη ασφαλείας: η γέννηση είναι σήμερα `public`, αλλά ο κριτής ρωτιέται **εδώ**
      // ώστε μια μελλοντική γέννηση σε κλειστό κοινό να μη γίνει ο γραφέας που ξέχασε.
      ...privateMarketingViolationsAdded(null, born, now),
    ]),
  ];
  if (mandateViolations.length > 0) {
    return { kind: 'invalid-mandate', violations: mandateViolations };
  }

  // 🔴 **ΤΕΛΕΥΤΑΙΟΣ, ΚΑΙ Η ΣΕΙΡΑ ΕΙΝΑΙ ΣΥΜΒΟΛΑΙΟ**: οι δύο από πάνω είναι **καθαρές
  //    συναρτήσεις**, αυτός **διαβάζει βάση**. Το φθηνό πριν το ακριβό — και ο
  //    άνθρωπος που έστειλε αγγελία με τρία λάθη μαθαίνει πρώτα αυτά που βλέπει.
  const refusal = (await placeLinkRefusal(adminDb, draft)) ?? (await placeAreaRefusal(draft));
  if (refusal !== null) return refusal;

  // ADR-777 §8.94.11 — το ΠΕΑ της γέννησης περνά από τον ΙΔΙΟ γραφέα με κάθε μεταγενέστερη αλλαγή: μπλοκ + αξίωση μαζί.
  const energy = judgeOwnerEnergy(
    born,
    born.energy,
    await ownerEnergyEvidence(adminDb, authorship.authorUserId, born, born.energy),
    born.createdAt,
  );
  if (energy.kind === 'refuse') return energy.result;

  // Ο δρων της γέννησης **είναι** ο συντάκτης — ιδιώτης ή υπάλληλος γραφείου.
  const author = { uid: authorship.authorUserId, companyId: authorship.authorCompanyId };
  return persist(adminDb, { ...born, ...energy.fields }, 'create', { actor: author, before: null });
}

// =============================================================================
// 4. ΕΠΕΞΕΡΓΑΣΙΑ ΚΑΙ ΚΥΚΛΟΣ ΖΩΗΣ
// =============================================================================

/**
 * Διαβάζει την καταχώρηση **και αποδεικνύει ότι ο αιτών έχει δικαίωμα στον ΧΩΡΟ της**.
 *
 * 🔴 **«Δεν υπάρχει» και «δεν είναι δική σου» απαντώνται ΤΟ ΙΔΙΟ, επίτηδες.** Μια
 * ξεχωριστή άρνηση θα **επιβεβαίωνε** ότι η ταυτότητα υπάρχει — δηλαδή θα διέρρεε το
 * επίπεδο Β μέσω του κωδικού λάθους. Ίδιο συμβόλαιο με τη διαδρομή `demand/competition`
 * και με το `MyDemandLookup.absent` στον πελάτη.
 *
 * 🔴 **ADR-777 §8.39 — ΤΟ ΚΡΙΤΗΡΙΟ ΗΤΑΝ `authorUserId === uid`, ΚΑΙ ΗΤΑΝ ΜΙΣΟ.** Μια
 * αγγελία με `authorCompanyId` ανήκει στο **γραφείο** («*listings belong to the broker,
 * not the agent*»), οπότε ο έλεγχος κατά **χρήστη** κλείδωνε το γραφείο έξω από τη
 * **δική του** εγγραφή: κανείς δεν μπορούσε να αποσύρει την αγγελία συναδέλφου που
 * έφυγε. Πλέον η ερώτηση είναι **μία** και ζει στο {@link mayAdminister}: *«έχεις
 * δικαίωμα στον χώρο όπου ζει;»*. Ο **ιδιωτικός** χώρος δεν διευρύνεται ποτέ.
 */
async function loadAdministrable(
  adminDb: AdminFirestore,
  ownerPropertyId: string,
  actor: ListingActor,
): Promise<OwnerProperty | null> {
  const snapshot = await adminDb
    .collection(COLLECTIONS.OWNER_PROPERTIES)
    .doc(ownerPropertyId)
    .get();

  // 🔴 **ΤΟ ΣΥΝΟΡΟ** (ADR-842 §7.6.12) — ίδια έκβαση, κανονικοποιημένο είδος, και η
  //    ταυτότητα δεμένη εδώ αντί να λείπει.
  const property = ownerPropertyFromDocument(snapshot.data(), ownerPropertyId);
  if (property === null || !mayAdminister(custodyOf(property), actor)) return null;
  return property;
}

/**
 * **Αλλαγή περιεχομένου** σε υπάρχουσα αγγελία.
 *
 * ⚠️ Δέχεται {@link OwnerPropertyDraft}, δηλαδή **μόνο** ό,τι συντάσσει ο άνθρωπος. Ο
 * κάτοχος, η ταυτότητα, ο κύκλος ζωής και ο χρόνος γέννησης **δεν είναι στον τύπο**,
 * άρα δεν μπορούν να σταλούν κατά λάθος — η ίδια άμυνα με τον κανόνα Firestore, αλλά
 * στη μεταγλώττιση.
 *
 * ⚠️ **`set` ολόκληρου, ποτέ `update`** — ίδιο σκεπτικό με τον γραφέα της προβολής:
 * μια μερική ενημέρωση που άφηνε παλιό πεδίο ζωντανό θα έδινε έγγραφο **μείγμα δύο
 * καταστάσεων**, και κανείς δεν θα μπορούσε να πει ποιων. Εδώ ο πλήρης όρος
 * συντίθεται από **γνωστά** μέρη: το προσχέδιο + τα αμετάβλητα του υπάρχοντος.
 *
 * 🔴 **ADR-953 — ΓΡΑΦΕΤΑΙ ΜΟΝΟ Ο,ΤΙ ΑΛΛΑΞΕ Ο ΑΝΘΡΩΠΟΣ, ΣΕ ΣΥΝΑΛΛΑΓΗ.** Η ανάγνωση εδώ κρίνει **μόνο** την
 * εξουσιοδότηση (ώστε να μη γίνει δουλειά για ξένο αιτούντα)· η συγχώνευση, τα invariants του συγχωνευμένου και η
 * εγγραφή ζουν στο {@link updateOwnerPropertyContent}, πάνω σε **φρέσκια** ανάγνωση.
 *
 * @param edit — το `_edit` της φόρμας· `null` = καρτέλα από πριν το ADR-953 (γράφονται όλα τα πεδία της).
 */
export async function updateOwnerProperty(
  adminDb: AdminFirestore,
  ownerPropertyId: string,
  draft: OwnerPropertyDraft,
  actor: ListingActor,
  edit: OwnerPropertyEdit | null = null,
): Promise<OwnerPropertyWriteResult> {
  const violations = ownerPropertyInvariantViolations(draft);
  if (violations.length > 0) return { kind: 'invalid', violations };

  const existing = await loadAdministrable(adminDb, ownerPropertyId, actor);
  if (existing === null) return { kind: 'absent' };

  // ⚠️ **ΜΕΤΑ την εξουσιοδότηση, ποτέ πριν.** Δεν κάνουμε δουλειά —ούτε ανάγνωση—
  //    για αιτούντα που δεν έχει δικαίωμα στον χώρο της αγγελίας.
  // 🔑 Η θέση επαληθεύεται **μόνο όταν γράφεται**: θέση που ο άνθρωπος δεν άλλαξε δεν ταξιδεύει στο έγγραφο
  //    (μένει του διακομιστή, που την έκρινε όταν γράφτηκε).
  if (edit === null || edit.changed.includes('place')) {
    const refusal = (await placeLinkRefusal(adminDb, draft)) ?? (await placeAreaRefusal(draft));
    if (refusal !== null) return refusal;
  }

  // ADR-777 §8.94.11 — τα γεγονότα του αρχείου ΠΕΑ διαβάζονται ΕΚΤΟΣ συναλλαγής, μόνο όταν η φόρμα άλλαξε το ΠΕΑ.
  const energyEvidence = edit === null || edit.changed.includes('energy')
    ? await ownerEnergyEvidence(adminDb, actor.uid, existing, draft.energy)
    : null;
  return updateOwnerPropertyContent(adminDb, { ownerPropertyId, draft, edit, actor, energyEvidence });
}

/**
 * **Απόσυρση / επαναφορά.**
 *
 * 🔑 **Η ίδια διαδρομή για τις δύο κατευθύνσεις**, γιατί είναι η **ίδια πράξη**:
 * αλλαγή κύκλου ζωής + επανασύνθεση προβολής. Δύο συναρτήσεις («απόσυρε» / «επανάφερε»)
 * θα ήταν δύο σώματα με ένα γράμμα διαφορά — και η δεύτερη θα ξεχνούσε την
 * επανασύνθεση την ημέρα που θα άλλαζε κάτι.
 *
 * ⚠️ **Τα invariants ΔΕΝ ξανακρίνονται εδώ, επίτηδες.** Η απόσυρση οφείλει να
 * λειτουργεί **ακόμη κι αν** η αγγελία έχει γίνει άκυρη στο μεταξύ (π.χ. μελλοντικός
 * κανόνας που δεν ίσχυε όταν γράφτηκε): μια πύλη που εμποδίζει τον άνθρωπο να
 * **αποσύρει** το ακίνητό του επειδή δεν του αρέσει η μορφή του, τον κλειδώνει έξω
 * από την **έξοδο**.
 */
export async function setOwnerPropertyLifecycle(
  adminDb: AdminFirestore,
  ownerPropertyId: string,
  lifecycle: OwnerPropertyLifecycle,
  actor: ListingActor,
): Promise<OwnerPropertyWriteResult> {
  const existing = await loadAdministrable(adminDb, ownerPropertyId, actor);
  if (existing === null) return { kind: 'absent' };

  const next = { ...existing, lifecycle, updatedAt: nowISO() };
  return persist(adminDb, next, 'overwrite', { actor, before: existing });
}

/**
 * **Αλλαγή κοινού** (ADR-864 §5.1 · §5.2) — διεύρυνση **ή** στένεμα, με επαναπροβολή.
 *
 * 🔑 **Το ίδιο σχήμα με την απόσυρση, και για τον ίδιο λόγο**: είναι πράξη πάνω στο *«ποιος
 * βλέπει»*, όχι περιεχόμενο — άρα **δεν** ξανακρίνει τα invariants (ο άνθρωπος πρέπει να
 * μπορεί να στενέψει το κοινό μιας αγγελίας **ακόμη κι αν** έγινε άκυρη στο μεταξύ).
 *
 * 🔴 **Α2 — Η ΑΠΟΣΥΡΣΗ ΑΠΟ ΤΟΝ ΚΟΣΜΟ ΣΥΜΒΑΙΝΕΙ ΣΤΟ ΙΔΙΟ ΠΕΡΑΣΜΑ**: το `persist` καλεί την
 * επαναπροβολή, η πύλη λέει `false` για κοινό ≠ `public`, και ο **υπάρχων** γραφέας κάνει
 * `delete()` + απόσυρση ραφιού. Καμία δεύτερη διαδρομή εξαφάνισης.
 *
 * ⚠️ **Ελεύθερο στένεμα, με ίχνος** (Ε-3) — το γράφει το `persist` (Φ1β, Ε-9 Α), στο βιβλίο της
 * **θεματοφυλακής**: ιδιώτης ⇒ προσωπικό, γραφείο ⇒ εταιρικό.
 */
export async function setOwnerPropertyAudience(
  adminDb: AdminFirestore,
  ownerPropertyId: string,
  marketingAudience: MarketingAudience,
  actor: ListingActor,
): Promise<OwnerPropertyWriteResult> {
  const existing = await loadAdministrable(adminDb, ownerPropertyId, actor);
  if (existing === null) return { kind: 'absent' };

  const now = nowISO();
  const next = { ...existing, marketingAudience, updatedAt: now };

  // 🔴 ADR-864 Α7 — **ο διακομιστής κρίνει, όχι η διεπαφή**: στένεμα σε καταχώρηση με δεσμευτική
  //    εντολή χωρίς συναίνεση ⇒ ονομασμένη άρνηση. Η διεύρυνση σε `public` δεν προσθέτει ποτέ
  //    παραβίαση, άρα η **έξοδος** μένει ανοιχτή. Η συναίνεση που **εκτελεί** το στένεμα ζει στο
  //    `private-marketing-consent.service` (Ε-11).
  const violations = privateMarketingViolationsAdded(existing, next, now);
  if (violations.length > 0) return { kind: 'invalid-mandate', violations };

  return persist(adminDb, next, 'overwrite', { actor, before: existing });
}

// =============================================================================
// 5. Η ΕΝΤΟΛΗ — γράφεται από ΑΛΛΟΝ άνθρωπο (§8.33)
// =============================================================================

/**
 * **Αλλαγή της εντολής** σε υπάρχουσα αγγελία, και επανασύνθεση της προβολής.
 *
 * 🔴 **ΔΕΝ ΠΕΡΝΑ ΑΠΟ ΤΟ {@link loadOwned}, ΚΑΙ ΕΙΝΑΙ ΣΧΕΔΙΑΣΗ, ΟΧΙ ΠΑΡΑΛΕΙΨΗ.** Κάθε
 * άλλη γραφή σε αυτό το αρχείο ρωτά *«είναι δική σου;»* — εδώ ο άνθρωπος που ενεργεί
 * είναι ο **ΙΔΙΟΚΤΗΤΗΣ ΤΟΥ ΑΚΙΝΗΤΟΥ**, που **δεν είναι ο συγγραφέας** και συνήθως
 * **δεν έχει καν λογαριασμό**. Ένας έλεγχος `authorUserId === uid` εδώ θα ήταν
 * φρουρός που **κανείς από το ακροατήριο δεν μπορεί να ικανοποιήσει** — το ίδιο σχήμα
 * που το `api/owner-properties/route.ts` περιγράφει για τα permissions.
 *
 * ⚠️ **Η εξουσιοδότηση ζει ΠΡΙΝ από εδώ**, στον υπογεγραμμένο σύνδεσμο: ο καλών
 * οφείλει να έχει ήδη αποδείξει ότι ο σύνδεσμος ονομάζει **αυτό** το ακίνητο και
 * **αυτόν** τον πελάτη. Γι' αυτό αυτή η συνάρτηση **δεν εξάγεται σε πελάτη** και ο
 * μοναδικός καλών της είναι το `services/mandate/mandate-consent.service.ts`.
 *
 * ⚠️ **Τα invariants του ακινήτου ΔΕΝ ξανακρίνονται**, ίδιο σκεπτικό με την απόσυρση:
 * ο ιδιοκτήτης πρέπει να μπορεί να πει «όχι» **ακόμη κι αν** η αγγελία έχει γίνει
 * άκυρη στο μεταξύ. Μια πύλη που τον εμποδίζει να **ανακαλέσει** τον κλειδώνει έξω
 * από την έξοδο — και εδώ η έξοδος είναι δικαίωμα πάνω στην **περιουσία του**.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΑ INVARIANTS ΤΗΣ **ΕΝΤΟΛΗΣ** ΟΜΩΣ ΚΡΙΝΟΝΤΑΙ — ΟΤΑΝ ΑΛΛΑΖΕΙ Η **ΣΥΜΦΩΝΙΑ**
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Μέχρι τις 2026-08-29 αυτή η πόρτα **δεν έκρινε τίποτα**: ήταν ο δηλωμένος
 * «μοναδικός γραφέας του `mandate`» και έγραφε **ό,τι του δώσουν**. Η κρίση ζούσε
 * μόνο στο {@link createOwnerProperty} — δηλαδή **μόνο στη γέννηση αγγελίας**.
 *
 * ⚠️ **Και η Φάση Β του ADR-827 θα περνούσε από ΕΔΩ** (μετάβαση `self → brokered` σε
 * **υπάρχουσα** αγγελία), δηλαδή θα γεννούσε εντολή από πόρτα που **δεν κρίνει**. Το
 * νέο `mandate-term-exceeds-statute` θα ήταν, κατά γράμμα, **αδρανής φρουρός**
 * (ADR-749 §5): κανόνας γραμμένος στη μία από τις δύο διαδρομές.
 *
 * 🔑 **ΚΡΙΝΕΤΑΙ Ο,ΤΙ ΑΛΛΑΖΕΙ, ΟΧΙ Ο,ΤΙ ΓΡΑΦΕΤΑΙ — και η διαφορά είναι λειτουργική.**
 * Ο σαρωτής λήξης (`mandate-expiry.service.ts`) ξαναγράφει την **ίδια** εντολή για να
 * ανανεώσει τη δημόσια προβολή μιας **ληγμένης** αγγελίας. Αν κρίναμε κάθε γραφή, ο
 * σαρωτής θα κοκκίνιζε στο `mandate-expiry-past` και οι ληγμένες αγγελίες θα **έμεναν
 * δημοσιευμένες** — χειρότερο από το πρόβλημα που λύνουμε. Ομοίως η συγκατάθεση
 * αλλάζει `confirmation`/`decidedAt`, **όχι** τους όρους.
 *
 * ⇒ Η **συμφωνία** είναι *(είδος, έναρξη, λήξη, πράξεις)*. Αλλάζει αυτό ⇒ υπάρχει
 * **νέα σύμβαση** ⇒ κρίνεται. Δεν αλλάζει ⇒ το έγγραφο απλώς αγγίχθηκε.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΣΥΝΑΛΛΑΓΗ, ΚΑΙ ΗΤΑΝ «ΔΙΑΒΑΣΕ ΜΕΤΑ ΓΡΑΨΕ» ΩΣ ΤΙΣ 2026-08-30 (ADR-832)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Όσο η αγγελία κρατούσε **μία** εντολή, η μη ατομικότητα ήταν ανεκτή: η τελευταία
 * γραφή νικούσε, και το αποτέλεσμα ήταν πάντα **μία έγκυρη** εντολή. Από τη στιγμή
 * που ο κριτής ρωτά *«συγκρούεσαι με τις υπάρχουσες;»*, το κενό ανάμεσα στην ανάγνωση
 * και τη γραφή γίνεται **παράθυρο για δύο αποκλειστικές**: δύο αιτήματα που διαβάζουν
 * ταυτόχρονα βλέπουν και τα δύο «καθαρό» και γράφουν και τα δύο.
 *
 * 🔑 **Και δεν χρειάστηκε δεύτερη συλλογή για να κλείσει.** Επειδή οι εντολές ζουν
 * **μέσα** στο έγγραφο της αγγελίας, μία ανάγνωση **κατά ταυτότητα** μέσα στη
 * συναλλαγή βλέπει **όλες** τις καταλήψεις — που είναι ακριβώς ο περιορισμός του
 * Firestore (οι συναλλαγές δεν δέχονται φιλτραρισμένα ερωτήματα). Το πρότυπο
 * «βοηθητική συλλογή-φρουρός» θα ήταν **δεύτερο βιβλίο που πρέπει να συμφωνεί με το
 * πρώτο** (ADR-749) — εδώ **η κατάσταση που αποφασίζει είναι η κατάσταση που απαντά**.
 */
export async function setOwnerPropertyMandate(
  adminDb: AdminFirestore,
  ownerPropertyId: string,
  mandate: BrokeredListingMandate,
): Promise<OwnerPropertyWriteResult> {
  const ref = adminDb.collection(COLLECTIONS.OWNER_PROPERTIES).doc(ownerPropertyId);
  const now = nowISO();

  let outcome: OwnerPropertyWriteResult | { readonly kind: 'proceed'; readonly property: OwnerProperty };
  try {
    outcome = await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const existing = ownerPropertyFromDocument(snapshot.data(), ownerPropertyId);
      if (existing === null) return { kind: 'absent' } as const;

      // 🔑 **Ο ΚΡΙΤΗΣ ΔΕΝ ΖΕΙ ΕΔΩ** (ADR-827 §9.21): ζει στο `mandateWriteVerdict`,
      //    γιατί η **συναλλαγή της αποδοχής** του Σ3 δεν μπορεί να καλέσει αυτή τη
      //    συνάρτηση. Δεύτερος γραφέας θα ήταν ADR-749· εξαγωγή του κριτή είναι η
      //    σωστή πράξη — δύο καλούντες, **μία** κρίση.
      const verdict = mandateWriteVerdict(mandate, mandatesOf(existing), now);

      // ⚠️ **ΑΝΤΙΚΑΤΑΣΤΑΣΗ ΑΝΑ ΓΡΑΦΕΙΟ, ΟΧΙ ΠΡΟΣΘΗΚΗ.** Νέοι όροι προς γραφείο που
      //    ήδη κρατά εντολή είναι **η ίδια σύμβαση αναθεωρημένη** — μια `push` θα
      //    άφηνε την παλιά ζωντανή δίπλα στη νέα, δηλαδή θα γεννούσε τη σύγκρουση
      //    που αυτός ο κώδικας υπάρχει για να αποτρέψει.
      const property: OwnerProperty = {
        ...existing,
        mandates: [
          ...mandatesOf(existing).filter((m) => m.agencyCompanyId !== mandate.agencyCompanyId),
          mandate,
        ],
        updatedAt: now,
      };

      // 🔴 ADR-864 Α7α — εντολή (νέα, εγκεκριμένη ή με νέους όρους) πάνω σε **ήδη κλειστή**
      //    καταχώρηση χωρίς συναίνεση ⇒ ίδια άρνηση με το στένεμα. Κρίνεται στο **φρέσκο** έγγραφο.
      const violations = [
        ...verdict.violations,
        ...privateMarketingViolationsAdded(existing, property, now),
      ];
      if (violations.length > 0) {
        return { kind: 'invalid-mandate', violations, conflicts: verdict.conflicts } as const;
      }
      tx.set(ref, property);
      return { kind: 'proceed', property } as const;
    });
  } catch (error) {
    return failure('Η εντολή δεν αποθηκεύτηκε', ownerPropertyId, error);
  }

  if (outcome.kind !== 'proceed') return outcome;

  // ⚠️ **Η αναδημοσίευση ΕΞΩ από τη συναλλαγή**, και είναι απαίτηση: γράφει σε **άλλη**
  //    συλλογή (δημόσια προβολή) και θα διεύρυνε το σύνολο εγγράφων που η συναλλαγή
  //    κλειδώνει, χωρίς να κερδίζει ατομικότητα που κάποιος χρειάζεται — η προβολή
  //    είναι **παράγωγο** και ξαναχτίζεται.
  const republished = await republishOwnerProperty(adminDb, outcome.property);
  return { kind: 'saved', property: republished.property, publish: republished.publish };
}

// =============================================================================
// 6. ΑΣΤΟΧΙΑ — μία διατύπωση
// =============================================================================

function failure(what: string, ownerPropertyId: string, error: unknown) {
  return writeFailure(logger, what, ownerPropertyId, error);
}
