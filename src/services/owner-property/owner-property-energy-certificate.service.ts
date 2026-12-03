/**
 * @fileoverview **Ο γραφέας του ενεργειακού πιστοποιητικού του ιδιώτη** (ADR-777 §8.94) — το μπλοκ **και** η αξίωσή του.
 * @related `lib/energy-certificate/energy-certificate.ts` (σχήμα · διόρθωση · αναγνώστης) ·
 *   `lib/energy-certificate/energy-certificate-claim.ts` (η αξίωση νομιμότητας) · `owner-property-amendment.ts`
 *   (η κοινή συναλλαγή) · `app/api/owner-properties/_shared/listing-amendments.ts`
 * @module services/owner-property/owner-property-energy-certificate.service
 *
 * 🔑 **ΕΝΑΣ γραφέας, ΤΡΕΙΣ πόρτες** (ADR-777 §8.94.11): η γέννηση (`createOwnerProperty`), η αποθήκευση της φόρμας
 *   (`updateOwnerPropertyContent`) και η μερική διόρθωση (`PATCH … energy`) κρίνουν **όλες** με τον
 *   {@link judgeOwnerEnergy} — μπλοκ, αξίωση και δημοσιευσιμότητα δεν μπορούν να αποκλίνουν ανά πόρτα.
 * 🔑 **Μερική διόρθωση**: αλλάζουν **μόνο** τα κλειδιά που στάλθηκαν· ρητό `null` = «σβήσε την απάντηση».
 * 🔑 **Μπλοκ και αξίωση στην ΙΔΙΑ εγγραφή**: η ισχύς του ΠΕΑ ζει στο κανάλι νομιμότητας (ADR-838) — δύο εγγραφές θα
 * άφηναν παράθυρο όπου η αγγελία δείχνει νέα κλάση με την αξίωση της παλιάς.
 */

import 'server-only';

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import {
  applyEnergyCertificatePatch,
  energyAnswerPublishable,
  type EnergyCertificate,
  type EnergyCertificatePatch,
} from '@/lib/energy-certificate/energy-certificate';
import {
  energyIssuedOnContradicts,
  withEnergyPerformanceClaim,
  type EnergySourceFacts,
} from '@/lib/energy-certificate/energy-certificate-claim';
import type { ListingActor } from '@/lib/owner-property/listing-custody';
import { createModuleLogger } from '@/lib/telemetry';
import {
  ownerPeaFileScope,
  peaSourceFacts,
  projectionSourceAccepted,
} from '@/server/energy-certificate/energy-certificate-file-scope';
import {
  amendOwnerProperty,
  type OwnerPropertyAmendment,
} from '@/services/owner-property/owner-property-amendment';
import type { OwnerPropertyWriteResult } from '@/services/owner-property/owner-property-write-result';
import type { OwnerProperty } from '@/types/owner-property';
import { isOpenOffer } from '@/types/property-offers';

const logger = createModuleLogger('owner-property-energy-certificate.service');

/** Ό,τι διαβάζεται από τη βάση για να κριθεί ένα μπλοκ ΠΕΑ — **εκτός** κρίσης, ώστε εκείνη να μένει καθαρή. */
export interface OwnerEnergyEvidence {
  /** Τα γεγονότα του αρχείου-πηγής (`null` = το μπλοκ δεν δηλώνει πηγή). */
  readonly facts: EnergySourceFacts | null;
  /** Η παραπομπή της εκτίμησης ΜΕΑ στέκει; (ο ιδιώτης δεν έχει έργο ⇒ μόνο χωρίς παραπομπή) */
  readonly projectionAccepted: boolean;
}

/**
 * **Οι αναγνώσεις της κρίσης** (ADR-915 Φ3β-2): γεγονότα αρχείου από αμετάβλητα bytes — σε επανάληψη συναλλαγής η
 * ανάγνωση απλώς ξαναγίνεται. ADR-777 §8.102: ο ιδιώτης δεν έχει έργο με μελέτες ⇒ δοχείο ΜΕΑ `null`.
 */
export async function ownerEnergyEvidence(
  adminDb: AdminFirestore,
  uid: string,
  property: OwnerProperty,
  energy: EnergyCertificate,
): Promise<OwnerEnergyEvidence> {
  const [facts, projectionAccepted] = await Promise.all([
    peaSourceFacts(adminDb, ownerPeaFileScope(uid, property), energy),
    projectionSourceAccepted(adminDb, null, energy),
  ]);
  return { facts, projectionAccepted };
}

/**
 * **Ο ΕΝΑΣ γραφέας του ΠΕΑ του ιδιώτη** — καθαρή κρίση: άρνηση με όνομα, ή τα πεδία `energy` + `legality` **μαζί**.
 *
 * 🔑 Μπλοκ και αξίωση στην **ίδια** εγγραφή: η ισχύς του ΠΕΑ ζει στο κανάλι νομιμότητας (ADR-838) — δύο εγγραφές θα
 *   άφηναν παράθυρο όπου η αγγελία δείχνει νέα κλάση με την αξίωση της παλιάς.
 * 🔑 Η δημοσιευσιμότητα κρίνεται **κι εδώ** (όχι μόνο στο invariant του προσχεδίου): η μερική διόρθωση δεν περνά από
 *   εκείνο, και μια αγγελία στην αγορά δεν επιτρέπεται να γυρίσει σε «χωρίς κλάση».
 */
export function judgeOwnerEnergy(
  property: OwnerProperty,
  energy: EnergyCertificate,
  evidence: OwnerEnergyEvidence,
  at: string,
): OwnerPropertyAmendment {
  if (energyIssuedOnContradicts(energy, evidence.facts)) {
    return { kind: 'refuse', result: { kind: 'invalid-energy-certificate', violations: ['issued-on-contradicts-document'] } };
  }
  if (!evidence.projectionAccepted) {
    return { kind: 'refuse', result: { kind: 'invalid-energy-certificate', violations: ['projection-source-not-in-project'] } };
  }
  const offerKinds = property.offers.filter(isOpenOffer).map((offer) => offer.kind);
  if (!energyAnswerPublishable({ type: property.type, offerKinds }, energy)) {
    return { kind: 'refuse', result: { kind: 'invalid', violations: ['energy-class-missing'] } };
  }
  return {
    kind: 'amend',
    fields: { energy, legality: withEnergyPerformanceClaim(property.legality, energy, property.id, at, evidence.facts) },
  };
}

/** **Το ΠΕΑ** σε υπάρχουσα αγγελία ιδιώτη. Η διόρθωση έχει ήδη περάσει το `energyCertificatePatchSchema`. */
export function setOwnerPropertyEnergyCertificate(
  adminDb: AdminFirestore,
  ownerPropertyId: string,
  patch: EnergyCertificatePatch,
  actor: ListingActor,
): Promise<OwnerPropertyWriteResult> {
  return amendOwnerProperty(adminDb, {
    ownerPropertyId,
    actor,
    logger,
    failureMessage: 'Το ενεργειακό πιστοποιητικό δεν αποθηκεύτηκε',
    amend: async (existing, at) => {
      const energy = applyEnergyCertificatePatch(existing.energy, patch);
      return judgeOwnerEnergy(existing, energy, await ownerEnergyEvidence(adminDb, actor.uid, existing, energy), at);
    },
  });
}
