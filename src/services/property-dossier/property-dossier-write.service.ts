import 'server-only';

/**
 * @fileoverview **Η ΠΥΛΗ ΓΡΑΦΗΣ ΤΟΥ ΦΑΚΕΛΟΥ** — η μόνη διαδρομή προς το `property_dossiers`.
 * @related ADR-866 Φ1.1 · §2.8 (Γ1 · Γ2 · Δ4) · Ε-Φ1-1 · lib/workspace/grant-membership.ts (πρότυπο δέσμης)
 * @module services/property-dossier/property-dossier-write.service
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΔΥΟ ΜΟΡΦΕΣ, ΕΝΑΣ ΓΡΑΦΕΑΣ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * · {@link stagePropertyDossierBirth} — η γέννηση **μέσα σε δέσμη ή συναλλαγή του καλούντος**. Υπάρχει
 *   για την Ε-Φ1-1: ο φάκελος γεννιέται **στην ίδια δέσμη** με κάθε αγγελία ιδιώτη (Φ1.3), ώστε να μην
 *   υπάρξει ποτέ αγγελία που δείχνει σε φάκελο που δεν υπάρχει. **Όχι** δεύτερος γραφέας τότε.
 * · {@link createPropertyDossier} — η γέννηση **αυτοτελώς** («Νέος φάκελος», χωρίς αγγελία).
 * · {@link updatePropertyDossier} — κάθε **μεταβολή** μετά τη γέννηση (Φ1.2): μετονομασία/είδος · αρχειοθέτηση/επαναφορά.
 *   **Ίδιος** γραφέας, ίδιο ίχνος — όχι δεύτερη διαδρομή προς τη συλλογή.
 *
 * ⛔ **Η ΣΤΑΔΙΟΠΟΙΗΣΗ ΜΕΝΕΙ ΚΑΘΑΡΗ** (δόγμα του `grantWorkspaceMembershipInTx`): **καμία ανάγνωση**
 * (το Firestore θέλει όλες τις αναγνώσεις μιας συναλλαγής **πριν** από κάθε γραφή — μια κρυμμένη `get()`
 * θα έσπαγε τον καλούντα) και **καμία παρενέργεια** (το σώμα συναλλαγής **ξανατρέχει** σε σύγκρουση —
 * ένα ίχνος εδώ θα έφευγε μία φορά ανά προσπάθεια). Το ίχνος το γράφει ο καλών **μετά** το `commit()`.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΡΙΑ ΠΡΑΓΜΑΤΑ ΠΟΥ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ ΔΕΝ ΕΠΙΤΡΕΠΕΤΑΙ ΝΑ ΚΑΝΕΙ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * 1. **`addDoc` / αυτόματη ταυτότητα — ΠΟΤΕ** (N.6). Την ταυτότητα `pdos_*` την προ-γεννά ο πελάτης
 *    και την επικυρώνει το μητρώο (§2.8.7 Δ4).
 * 2. **`set()` στη γέννηση — ΠΟΤΕ.** Με ταυτότητα από τον πελάτη, ένα `set()` θα άφηνε οποιονδήποτε να
 *    **γράψει πάνω σε ξένο φάκελο** στέλνοντας την ταυτότητά του. Το `create()` **πετά** αν υπάρχει — η
 *    άρνηση είναι του Firestore, όχι ελέγχου που κάποιος πρέπει να θυμηθεί.
 * 3. **Κάτοχος από το σώμα του αιτήματος — ΠΟΤΕ.** Το `PropertyDossierDraft` δεν τον περιέχει· έρχεται
 *    **μόνο** ως `PropertyDossierBirth` από τον διακομιστή.
 */

import type { DocumentReference, Firestore as AdminFirestore, Transaction } from 'firebase-admin/firestore';

import { dossierCoverKindOf } from '@/components/property-dossier/property-dossier-cover';
import { ENTITY_TYPES, FILE_LIFECYCLE_STATES, FILE_STATUS } from '@/config/domain-constants';
import { COLLECTIONS } from '@/config/firestore-collections';
import { nowISO } from '@/lib/date-local';
import { normalizeFileRecord } from '@/lib/files/file-record-read';
import { isAlreadyExistsError } from '@/lib/firestore/firestore-already-exists';
import { propertyDossierFromDocument } from '@/lib/property-dossier/property-dossier-from-document';
import { createModuleLogger } from '@/lib/telemetry';
import { isOwnedByCustody } from '@/lib/workspace/custody-scope';
import { recordPropertyDossierWrite } from '@/services/property-dossier/property-dossier-audit';
import {
  applyListingTitle,
  applyPropertyDossierChange,
  newPropertyDossier,
  propertyDossierInvariantViolations,
  type PropertyDossier,
  type PropertyDossierBirth,
  type PropertyDossierChange,
  type PropertyDossierDraft,
  type PropertyDossierInvariant,
  type PropertyDossierLabelSource,
  type PropertyDossierOrigin,
} from '@/types/property-dossier';
import type { PropertyHandoverFileDeliverySummary, PropertyHandoverLifecycle } from '@/types/property-handover';
import type { PropertyHandoverProtocolSummary } from '@/types/property-handover-protocol';

const logger = createModuleLogger('property-dossier-write.service');

/**
 * Ό,τι μπορεί να δεχτεί τη γέννηση: `WriteBatch` **ή** `Transaction` του Admin SDK — και τα δύο έχουν
 * `create(ref, data)`. Δομικός τύπος, ώστε ο καλών να διαλέγει ατομικότητα **χωρίς** δεύτερη υπογραφή.
 */
export interface PropertyDossierBirthWriter {
  create(ref: DocumentReference, data: PropertyDossier): unknown;
}

/** Η έκβαση μιας γραφής — **κλειστό** σύνολο· η πόρτα απαντά κάθε μέλος ρητά. */
export type PropertyDossierWriteResult =
  /**
   * `replayed`: το αποτέλεσμα **υπήρχε ήδη** και **δεν** γράφτηκε τίποτα — ιδεμπότητο, όχι σφάλμα. Γέννηση: η **ίδια**
   * ξαναστάλθηκε από τον **ίδιο** κάτοχο. Μεταβολή (Φ1.2): ο φάκελος ήταν **ήδη** σε αυτή την κατάσταση (διπλό κλικ ·
   * δύο καρτέλες · «Αναίρεση» που πρόλαβε άλλη καρτέλα) ⇒ καμία εγγραφή, **κανένα** ίχνος.
   */
  | { readonly kind: 'saved'; readonly dossier: PropertyDossier; readonly replayed: boolean }
  | { readonly kind: 'invalid'; readonly violations: readonly PropertyDossierInvariant[] }
  /** «Δεν υπάρχει **για σένα**» — και για ξένη ταυτότητα: ποτέ επιβεβαίωση ύπαρξης ξένου φακέλου. */
  | { readonly kind: 'absent' }
  | { readonly kind: 'failed'; readonly message: string };

/** Το έγγραφο ενός φακέλου — **ένα** σημείο που ονομάζει τη συλλογή. */
function dossierRef(adminDb: AdminFirestore, dossierId: string): DocumentReference {
  return adminDb.collection(COLLECTIONS.PROPERTY_DOSSIERS).doc(dossierId);
}

/**
 * **Βάλε τη γέννηση σε δέσμη/συναλλαγή του καλούντος.** Καθαρό: μόνο `create`.
 *
 * ⚠️ Ο καλών κρίνει πρώτα τα invariants ({@link propertyDossierInvariantViolations}) και, **μετά** το
 * `commit()`, καλεί το `recordPropertyDossierWrite(dossier, { performedBy, before: null })`.
 */
export function stagePropertyDossierBirth(
  writer: PropertyDossierBirthWriter,
  adminDb: AdminFirestore,
  dossier: PropertyDossier,
): void {
  writer.create(dossierRef(adminDb, dossier.id), dossier);
}

/** Η έκβαση του {@link stagePropertyDossierForListing} — κλειστό σύνολο. */
export type ListingDossierStaging =
  /** Ο φάκελος **δεν υπήρχε** ⇒ η γέννηση μπήκε στη συναλλαγή· ίχνος **μετά** το commit, από τον καλούντα. */
  | { readonly kind: 'born'; readonly dossier: PropertyDossier }
  /**
   * Ο φάκελος υπήρχε ήδη, **του ίδιου** κατόχου (π.χ. γεννήθηκε στο πρώτο ανέβασμα της φόρμας) ⇒ σύνδεση. Αν πήρε τον
   * τίτλο της αγγελίας (§2.11.8), `before` = η κατάσταση πριν — ο καλών γράφει ίχνος `updated` **μετά** το commit.
   */
  | { readonly kind: 'existing'; readonly dossier: PropertyDossier; readonly before: PropertyDossier | null }
  /** Υπάρχει και **δεν** είναι δικός του ⇒ ο καλών απαντά `absent` (ποτέ επιβεβαίωση ύπαρξης ξένου φακέλου). */
  | { readonly kind: 'foreign' };

/**
 * **Ο φάκελος μιας αγγελίας που γεννιέται** (ADR-866 Φ1.3 · Ε-Φ1-1 · §2.11) — γέννηση **ή** σύνδεση, **μέσα** στη
 * συναλλαγή της αγγελίας. Έτσι δεν υπάρχει στιγμή όπου η αγγελία δείχνει σε φάκελο που δεν υπάρχει.
 *
 * 🔑 **Γιατί «ή σύνδεση»** (απόφαση Φ1.3, πρότυπο Airbnb «In progress» / Gmail πρόχειρα): η φόρμα γεννά τον φάκελο στο
 * **πρώτο ανέβασμα**, ώστε τα αρχεία να έχουν **πάντα** κάτοχο — εγκαταλελειμμένη φόρμα ⇒ ο φάκελος και τα αρχεία του
 * μένουν στο «Οι φάκελοί μου», **κανένα** ορφανό. Χωρίς ανέβασμα, ο φάκελος γεννιέται **εδώ**.
 *
 * ⚠️ Συναλλαγή ⇒ **ανάγνωση πρώτα**, μετά εγγραφές (περιορισμός Firestore). **Καμία** παρενέργεια: το σώμα
 * ξανατρέχει. Ο καλών κάνει το `create` της αγγελίας **μετά** από αυτό, στην ίδια συναλλαγή.
 *
 * 🔑 **Δεύτερος καλών (ADR-916 Φ-Β)**: η αποδοχή της πρόσκλησης αγοραστή — ίδιο «γέννηση ή σύνδεση», με `origin`.
 * Ο φάκελος που **υπάρχει** κρατά την προέλευση που είχε: η ιστορία γράφεται μία φορά.
 */
export async function stagePropertyDossierForListing(
  tx: Transaction,
  adminDb: AdminFirestore,
  birth: PropertyDossierBirth,
  draft: PropertyDossierDraft,
  now: string,
  origin: PropertyDossierOrigin | null = null,
  listingTitle: string | null = null,
): Promise<ListingDossierStaging> {
  const snapshot = await tx.get(dossierRef(adminDb, birth.id));
  if (snapshot.exists) {
    const dossier = propertyDossierFromDocument(snapshot.data(), birth.id);
    const owned = dossier !== null && isOwnedByCustody(snapshot.data(), { userId: birth.userId });
    if (!owned) return { kind: 'foreign' };
    // 🔑 §2.11.8 — ο φάκελος που γέννησε η φόρμα ΠΡΙΝ γραφτεί τίτλος παίρνει τώρα τον τίτλο (όχι αν τον ονόμασε άνθρωπος).
    const after = listingTitle === null ? dossier : applyListingTitle(dossier, listingTitle, now);
    if (after === dossier) return { kind: 'existing', dossier, before: null };
    stageLabelWrite(tx, adminDb, after);
    return { kind: 'existing', dossier: after, before: dossier };
  }
  const labelSource: PropertyDossierLabelSource = listingTitle === null ? 'human' : 'listing';
  const dossier = newPropertyDossier(birth, draft, now, origin, labelSource);
  stagePropertyDossierBirth(tx, adminDb, dossier);
  return { kind: 'born', dossier };
}

/** Η **μία** διατύπωση της εγγραφής ονόματος — μετονομασία από άνθρωπο και από αγγελία γράφουν τα ίδια πεδία. */
function stageLabelWrite(tx: Transaction, adminDb: AdminFirestore, after: PropertyDossier): void {
  tx.update(dossierRef(adminDb, after.id), { label: after.label, labelSource: after.labelSource, updatedAt: after.updatedAt });
}

/** Η έκβαση του {@link stageDossierLabelFromListing}: `null` ⇒ τίποτα να γραφτεί· αλλιώς το ζεύγος για το ίχνος. */
export type ListingLabelStaging = { readonly before: PropertyDossier; readonly after: PropertyDossier } | null;

/**
 * **Ο τίτλος της αγγελίας άλλαξε ⇒ ο φάκελος ακολουθεί** (ADR-866 §2.11.8) — **μέσα** στη συναλλαγή της αγγελίας, ώστε
 * να μην υπάρχει στιγμή όπου τα δύο λένε άλλο όνομα. Φάκελος που ονόμασε άνθρωπος **δεν** αγγίζεται.
 *
 * ⚠️ Συναλλαγή ⇒ ο καλών το τρέχει **πριν** από κάθε εγγραφή του (Firestore: αναγνώσεις πρώτα). Καμία παρενέργεια: το
 * σώμα ξανατρέχει· το ίχνος γράφεται από τον καλούντα **μετά** το commit. Ξένος/ανύπαρκτος ⇒ `null` (ποτέ σφάλμα).
 */
export async function stageDossierLabelFromListing(
  tx: Transaction,
  adminDb: AdminFirestore,
  target: PropertyDossierTarget,
  title: string,
  now: string,
): Promise<ListingLabelStaging> {
  const snapshot = await tx.get(dossierRef(adminDb, target.dossierId));
  if (!snapshot.exists || !isOwnedByCustody(snapshot.data(), { userId: target.userId })) return null;
  const before = propertyDossierFromDocument(snapshot.data(), target.dossierId);
  if (before === null) return null;
  const after = applyListingTitle(before, title, now);
  if (after === before) return null;
  stageLabelWrite(tx, adminDb, after);
  return { before, after };
}

/** Ποιος φάκελος προβάλλει **ποια** παράδοση, και σε ποιον κύκλο ζωής πρέπει να φτάσει. */
export interface PropertyDossierHandoverProjection {
  readonly dossierId: string;
  /** Ο κάτοχος που **δέχτηκε** — ο φάκελος πρέπει να είναι ακόμη δικός του. */
  readonly userId: string;
  readonly handoverId: string;
  readonly handoverLifecycle: PropertyHandoverLifecycle;
  /** Φ-Γ1 — η πρόοδος αντιγραφής· απούσα ⇒ η προβολή **δεν** την αγγίζει (μόνο ο κύκλος ζωής). */
  readonly fileDelivery?: PropertyHandoverFileDeliverySummary;
  /** Φ-Γ2 Σ4 — το τελευταίο Πρωτόκολλο· απόν ⇒ η προβολή **δεν** το αγγίζει. */
  readonly protocol?: PropertyHandoverProtocolSummary;
}

const sameProtocol = (a: PropertyHandoverProtocolSummary | null, b: PropertyHandoverProtocolSummary): boolean =>
  a !== null && a.revision === b.revision && a.issuedAt === b.issuedAt && a.fileId === b.fileId;

const sameFileDelivery = (a: PropertyHandoverFileDeliverySummary | null, b: PropertyHandoverFileDeliverySummary): boolean =>
  a !== null && a.state === b.state && a.delivered === b.delivered && a.total === b.total;

/**
 * **Η προβολή του κύκλου ζωής της παράδοσης στον φάκελο του αγοραστή** (ADR-916 Φ-Β · Δ10), μέσα στη συναλλαγή του
 * γραφέα της παράδοσης. Ανάγνωση **εδώ**, γραφή **μόνο** στο `commit()` — ο καλών το καλεί μετά από κάθε δική του
 * ανάγνωση. Γράφει **μόνο** αν ο φάκελος είναι ακόμη του ίδιου κατόχου **και** προβάλλει την ίδια παράδοση (ένας
 * φάκελος που άλλαξε χέρια — Φ4 — δεν ακούει πια την παλιά πώληση).
 *
 * ⚠️ Το `updatedAt` **δεν** αλλάζει: σημαίνει «πότε τον άλλαξε ο άνθρωπος», και η προβολή δεν είναι πράξη του.
 */
export async function stagePropertyDossierHandoverProjection(
  tx: Transaction,
  adminDb: AdminFirestore,
  projection: PropertyDossierHandoverProjection,
): Promise<{ readonly changed: boolean; commit(): void }> {
  const ref = dossierRef(adminDb, projection.dossierId);
  const data = (await tx.get(ref)).data();
  const dossier = isOwnedByCustody(data, { userId: projection.userId })
    ? propertyDossierFromDocument(data, projection.dossierId)
    : null;
  const origin = dossier?.origin ?? null;
  const ours = origin !== null && origin.handoverId === projection.handoverId;
  const lifecycleChanged = ours && origin.handoverLifecycle !== projection.handoverLifecycle;
  const { fileDelivery } = projection;
  const deliveryChanged = ours && fileDelivery !== undefined && !sameFileDelivery(origin.fileDelivery, fileDelivery);
  const { protocol } = projection;
  const protocolChanged = ours && protocol !== undefined && !sameProtocol(origin.protocol, protocol);
  return {
    changed: lifecycleChanged || deliveryChanged || protocolChanged,
    commit: () => {
      if (!lifecycleChanged && !deliveryChanged && !protocolChanged) return;
      tx.update(ref, {
        ...(lifecycleChanged ? { 'origin.handoverLifecycle': projection.handoverLifecycle } : {}),
        ...(deliveryChanged ? { 'origin.fileDelivery': fileDelivery } : {}),
        ...(protocolChanged ? { 'origin.protocol': protocol } : {}),
      });
    },
  };
}

/**
 * **Η επανάληψη μιας γέννησης** — η ταυτότητα υπάρχει ήδη.
 *
 * 🔑 Η ταυτότητα **είναι** το κλειδί ιδεμποτίας (ADR-866 §2.8.7 Δ4): αν ο φάκελος ανήκει στον **ίδιο**
 * κάτοχο, πρόκειται για διπλό κλικ ή επανάληψη δικτύου ⇒ απαντάμε με τον **υπάρχοντα** (όπως ένα
 * `Idempotency-Key` του Stripe, χωρίς πίνακα κλειδιών). Αλλιώς ⇒ `absent`: η ύπαρξη ξένου φακέλου
 * **δεν** επιβεβαιώνεται ποτέ.
 */
async function replayedBirth(
  adminDb: AdminFirestore,
  birth: PropertyDossierBirth,
): Promise<PropertyDossierWriteResult> {
  let data: Readonly<Record<string, unknown>> | undefined;
  try {
    data = (await dossierRef(adminDb, birth.id).get()).data();
  } catch (error) {
    return failure(birth.id, error);
  }
  if (!isOwnedByCustody(data, { userId: birth.userId })) return { kind: 'absent' };
  const dossier = propertyDossierFromDocument(data, birth.id);
  return dossier === null ? { kind: 'absent' } : { kind: 'saved', dossier, replayed: true };
}

/** Αστοχία βάσης — μία διατύπωση· ο άνθρωπος δεν έχει τι να διορθώσει (`500`). */
function failure(dossierId: string, error: unknown): PropertyDossierWriteResult {
  const message = error instanceof Error ? error.message : String(error);
  logger.error('Ο φάκελος δεν αποθηκεύτηκε', { data: { dossierId }, error: message });
  return { kind: 'failed', message };
}

/**
 * **Νέος φάκελος, αυτοτελώς.**
 *
 * Η σειρά είναι συμβόλαιο: **invariants** (καθαρή συνάρτηση, η ίδια με της φόρμας) → **γραφή** →
 * **ίχνος** μόνο μετά από επιτυχία (ποτέ για γραφή που απέτυχε).
 */
export async function createPropertyDossier(
  adminDb: AdminFirestore,
  birth: PropertyDossierBirth,
  draft: PropertyDossierDraft,
  /** §2.11.8 — `human` (διάλογος «Νέος φάκελος») ή ό,τι δήλωσε η φόρμα αγγελίας (`placeholder` · `listing`). */
  labelSource: PropertyDossierLabelSource = 'human',
): Promise<PropertyDossierWriteResult> {
  const violations = propertyDossierInvariantViolations(draft);
  if (violations.length > 0) return { kind: 'invalid', violations };

  const dossier = newPropertyDossier(birth, draft, nowISO(), null, labelSource);
  try {
    const batch = adminDb.batch();
    stagePropertyDossierBirth(batch, adminDb, dossier);
    await batch.commit();
  } catch (error) {
    return isAlreadyExistsError(error) ? replayedBirth(adminDb, birth) : failure(dossier.id, error);
  }

  await recordPropertyDossierWrite(dossier, { performedBy: birth.userId, before: null });
  return { kind: 'saved', dossier, replayed: false };
}

/** Ποιος ζητά μεταβολή σε **ποιον** φάκελο — ο κάτοχος έρχεται **πάντα** από τον διακομιστή. */
export interface PropertyDossierTarget {
  readonly dossierId: string;
  readonly userId: string;
}

/** Η έκβαση **μέσα** στη συναλλαγή: είτε τελική απάντηση, είτε το ζεύγος πριν/μετά για το ίχνος. */
type ChangeOutcome =
  | { readonly kind: 'settled'; readonly result: PropertyDossierWriteResult }
  | { readonly kind: 'written'; readonly before: PropertyDossier; readonly after: PropertyDossier };

/** Τα invariants κρίνονται **μόνο** για ό,τι συντάσσει ο άνθρωπος — ποτέ για αρχειοθέτηση (βλ. `PropertyDossierChange`). */
function changeViolations(change: PropertyDossierChange): readonly PropertyDossierInvariant[] {
  return change.kind === 'details' ? propertyDossierInvariantViolations(change.draft) : [];
}

/**
 * **Το σώμα της συναλλαγής** — ανάγνωση, κρίση κατοχής, επόμενη κατάσταση, γραφή.
 *
 * ⚠️ **Καμία παρενέργεια εδώ**: το σώμα **ξανατρέχει** σε σύγκρουση· το ίχνος γράφεται από τον καλούντα **μετά**.
 */
/**
 * 🖼️ **Μπορεί αυτό το αρχείο να γίνει εξώφυλλο ΑΥΤΟΥ του φακέλου;** (ADR-866 §2.13.2) — μέσα στη συναλλαγή.
 *
 * Του **ίδιου** κατόχου, του **ίδιου** φακέλου, έτοιμο, εκτός κάδου, και **απεικονίσιμο** κατά τον ΕΝΑ κριτή
 * (`dossierCoverKindOf`, ο ίδιος με το μενού της οθόνης και την αυτόματη σειρά). Ο πελάτης στέλνει **μόνο** μια
 * ταυτότητα· ό,τι άλλο το διαβάζει ο διακομιστής — αλλιώς ένα ξένο `file_…` θα γινόταν δείκτης μέσα σε δικό μου φάκελο.
 */
async function coverFileIsEligible(
  tx: Transaction,
  adminDb: AdminFirestore,
  dossier: PropertyDossier,
  fileId: string,
): Promise<boolean> {
  const fileRef = adminDb.collection(COLLECTIONS.FILES_PERSONAL).doc(fileId);
  const data = (await tx.get(fileRef)).data();
  if (!isOwnedByCustody(data, { userId: dossier.userId })) return false;
  const file = normalizeFileRecord(data, fileId);
  if (file === null || file.entityType !== ENTITY_TYPES.PROPERTY_DOSSIER) return false;
  if (file.status !== FILE_STATUS.READY || file.isDeleted || file.lifecycleState !== FILE_LIFECYCLE_STATES.ACTIVE) return false;
  return dossierCoverKindOf(dossier, file) !== null;
}

async function stageChange(
  tx: Transaction,
  ref: DocumentReference,
  target: PropertyDossierTarget,
  change: PropertyDossierChange,
  adminDb: AdminFirestore,
): Promise<ChangeOutcome> {
  const data = (await tx.get(ref)).data();
  // 🔴 «Δεν υπάρχει» και «δεν είναι δικός σου» ⇒ ΙΔΙΑ απάντηση: ποτέ επιβεβαίωση ύπαρξης ξένου φακέλου.
  const before = isOwnedByCustody(data, { userId: target.userId })
    ? propertyDossierFromDocument(data, target.dossierId)
    : null;
  if (before === null) return { kind: 'settled', result: { kind: 'absent' } };

  const after = applyPropertyDossierChange(before, change, nowISO());
  if (after === before) return { kind: 'settled', result: { kind: 'saved', dossier: before, replayed: true } };
  // 🔴 Μη επιλέξιμο αρχείο ⇒ ΙΔΙΑ απάντηση με «δεν υπάρχει»: ποτέ επιβεβαίωση ύπαρξης ξένου αρχείου (ADR-742).
  if (change.kind === 'cover' && change.coverFileId !== null && !(await coverFileIsEligible(tx, adminDb, before, change.coverFileId))) {
    return { kind: 'settled', result: { kind: 'absent' } };
  }

  tx.update(ref, {
    label: after.label,
    labelSource: after.labelSource,
    type: after.type,
    lifecycle: after.lifecycle,
    coverFileId: after.coverFileId,
    updatedAt: after.updatedAt,
  });
  return { kind: 'written', before, after };
}

/**
 * **Μεταβολή φακέλου** — μετονομασία/είδος ή αρχειοθέτηση/επαναφορά (ADR-866 Φ1.2 · §2.9.1 Α2).
 *
 * 🔑 **Συναλλαγή, όχι ανάγνωση-μετά-γραφή** (το σκαλί πάνω από το `setOwnerPropertyLifecycle`): δύο καρτέλες που
 * μετονομάζουν και αρχειοθετούν ταυτόχρονα **δεν** χάνουν η μία την αλλαγή της άλλης (N.7.2 #2) — η δεύτερη
 * ξαναδιαβάζει. Ίχνος **μόνο** για ό,τι γράφτηκε, **μετά** το commit — `status_changed` όταν άλλαξε μόνο ο κύκλος
 * ζωής, αλλιώς `updated` (`entity-audit-tracked-write.ts`).
 */
export async function updatePropertyDossier(
  adminDb: AdminFirestore,
  target: PropertyDossierTarget,
  change: PropertyDossierChange,
): Promise<PropertyDossierWriteResult> {
  const violations = changeViolations(change);
  if (violations.length > 0) return { kind: 'invalid', violations };

  let outcome: ChangeOutcome;
  try {
    const ref = dossierRef(adminDb, target.dossierId);
    outcome = await adminDb.runTransaction((tx) => stageChange(tx, ref, target, change, adminDb));
  } catch (error) {
    return failure(target.dossierId, error);
  }
  if (outcome.kind === 'settled') return outcome.result;

  await recordPropertyDossierWrite(outcome.after, { performedBy: target.userId, before: outcome.before });
  return { kind: 'saved', dossier: outcome.after, replayed: false };
}
