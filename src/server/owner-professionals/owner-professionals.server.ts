import 'server-only';

/**
 * @fileoverview ADR-945 §8 Δ4β — **«οι επαγγελματίες μου»** του ιδιώτη (`owner_professionals`): σχήμα και ανάγνωση ανά id.
 * @related services/enterprise-id.service.ts (`generateDeterministicOwnerProfessionalId`) ·
 *   server/issuance-invitations/issuance-link-context.ts (ο αναγνώστης) · firestore.rules (deny-all, μόνο ο server)
 * @module server/owner-professionals/owner-professionals.server
 *
 * 🔑 **Ξένο ≡ ανύπαρκτο**: ο αναγνώστης δέχεται μόνο εγγραφή του **ίδιου** κατόχου (`ownerUid`). Η ταυτότητα είναι
 *    ντετερμινιστική ανά (κάτοχος, email), άρα ένα id δεν «περιπλανιέται» σε άλλον ιδιώτη· ο έλεγχος μένει ως δεύτερος φραγμός.
 * 🔑 **Ο ΕΝΑΣ γραφέας** (Φ2β): `stageOwnerProfessionalUpsert`, μέσα στη συναλλαγή της απευθείας ανάθεσης
 *    (`server/issuance-invitations/issuance-owner-direct.ts`, ο μόνος καλών). Ξανά το ίδιο email ⇒ το ίδιο έγγραφο· το όνομα και το
 *    τηλέφωνο ενημερώνονται, η ταυτότητα · η γέννηση · η διεκδίκηση (Φ4) **ποτέ**.
 * 🔑 **Ιστορικό (ADR-195) — και στις δύο πλευρές, όπως Odoo chatter / HubSpot timeline**: ο επαγγελματίας είναι οντότητα
 *    `owner_professional` με **δική του** καρτέλα, στο προσωπικό βιβλίο του κατόχου. Τα στοιχεία του τα γράφει εδώ το
 *    `recordOwnerProfessionalWrite` (μετά το commit, μόνο ό,τι άλλαξε)· τα στάδια των αναθέσεών του τα γράφει ο γραφέας της
 *    ανάθεσης (`issuance-assignment-audit.server.ts`), που γράφει την ίδια πράξη και στην καρτέλα του ακινήτου.
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';

import { OWNER_PROFESSIONAL_TRACKED_FIELDS } from '@/config/audit-tracked-fields';
import { COLLECTIONS } from '@/config/firestore-collections';
import { emailKeyOf } from '@/lib/contacts/contact-email-keys';
import { recordTrackedEntityWrite } from '@/services/entity-audit-tracked-write';
import { generateDeterministicOwnerProfessionalId } from '@/services/enterprise-id.service';

const nonEmpty = z.string().min(1);

/**
 * Ο επαγγελματίας όπως τον δήλωσε ο ιδιώτης. Το `lastCredential` (το προσόν της τελευταίας ανάθεσης) το ορίζει ο γραφέας
 * της Φ2β· ο αναγνώστης εδώ **δεν** το χρειάζεται και δεν το ερμηνεύει.
 */
const ownerProfessionalSchema = z.object({
  id: nonEmpty,
  ownerUid: nonEmpty,
  name: nonEmpty,
  email: nonEmpty,
  phone: nonEmpty.nullable(),
  /** Φ4 — ο λογαριασμός γραφείου που διεκδίκησε αυτόν τον επαγγελματία· `null` = κανένας ακόμη. */
  claimedCompanyId: nonEmpty.nullable(),
  createdAt: nonEmpty,
  updatedAt: nonEmpty,
});

export type OwnerProfessional = z.infer<typeof ownerProfessionalSchema>;

export function ownerProfessionalsCollection(db: Firestore) {
  return db.collection(COLLECTIONS.OWNER_PROFESSIONALS);
}

/** Ωμό έγγραφο → ο επαγγελματίας **αυτού** του κατόχου, fail-closed (χαλασμένο · ξένο ⇒ `null`). */
export function parseOwnerProfessional(raw: unknown, expected: { readonly id: string; readonly ownerUid: string }): OwnerProfessional | null {
  const parsed = ownerProfessionalSchema.safeParse(raw);
  if (!parsed.success) return null;
  return parsed.data.id === expected.id && parsed.data.ownerUid === expected.ownerUid ? parsed.data : null;
}

export async function readOwnerProfessional(db: Firestore, ownerUid: string, id: string): Promise<OwnerProfessional | null> {
  const snapshot = await ownerProfessionalsCollection(db).doc(id).get();
  return snapshot.exists ? parseOwnerProfessional(snapshot.data(), { id, ownerUid }) : null;
}

/** Ό,τι δηλώνει ο ιδιώτης για τον επαγγελματία του — ήδη επικυρωμένο από το σύρμα του route. */
export interface OwnerProfessionalInput {
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
}

/** Η ταυτότητα (κάτοχος, κανονικοποιημένο email) — `null` για κενό email (ποτέ κλειδί που «ταιριάζει» με όλα). */
export function ownerProfessionalIdOf(ownerUid: string, email: string): string | null {
  const key = emailKeyOf(email);
  return key === null ? null : generateDeterministicOwnerProfessionalId(`${ownerUid}:${key}`);
}

export type OwnerProfessionalUpsert =
  /** `previous` = η κατάσταση **πριν** (`null` στη γέννηση) — ό,τι χρειάζεται το ίχνος μετά το commit. */
  | { readonly ok: true; readonly professional: OwnerProfessional; readonly previous: OwnerProfessional | null; commit(): void }
  /** `no-email` = κενό email · `unreadable` = υπάρχει έγγραφο στη διεύθυνση που δεν διαβάζεται ως δικό του — ποτέ υπερκάλυψη. */
  | { readonly ok: false; readonly refusal: 'no-email' | 'unreadable' };

/** Ο επαγγελματίας μετά το upsert — ταυτότητα · γέννηση · διεκδίκηση μένουν· `null` = καμία αλλαγή να γραφτεί. */
function upsertedOf(previous: OwnerProfessional | null, id: string, ownerUid: string, input: OwnerProfessionalInput, nowIso: string): OwnerProfessional | null {
  if (previous !== null && previous.name === input.name && previous.phone === input.phone) return null;
  return {
    id,
    ownerUid,
    name: input.name,
    email: previous?.email ?? input.email.trim(),
    phone: input.phone,
    claimedCompanyId: previous?.claimedCompanyId ?? null,
    createdAt: previous?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
}

/**
 * **Ο επαγγελματίας του ιδιώτη, έτοιμος να γραφτεί** μέσα σε συναλλαγή του καλούντα: η ανάγνωση γίνεται τώρα, η εγγραφή
 * στο `commit()` (μετά από κάθε άλλη ανάγνωση). Ίδια στοιχεία ξανά ⇒ καμία εγγραφή (ιδεμπότητο).
 */
export async function stageOwnerProfessionalUpsert(tx: Transaction, db: Firestore, ownerUid: string, input: OwnerProfessionalInput, nowIso: string): Promise<OwnerProfessionalUpsert> {
  const id = ownerProfessionalIdOf(ownerUid, input.email);
  if (id === null) return { ok: false, refusal: 'no-email' };
  const ref = ownerProfessionalsCollection(db).doc(id);
  const snapshot = await tx.get(ref);
  const previous = snapshot.exists ? parseOwnerProfessional(snapshot.data(), { id, ownerUid }) : null;
  if (snapshot.exists && previous === null) return { ok: false, refusal: 'unreadable' };
  const next = upsertedOf(previous, id, ownerUid, input, nowIso);
  if (next === null) {
    // «Καμία αλλαγή» προϋποθέτει υπάρχοντα — ο τύπος δεν το ξέρει, ο κλάδος το λέει ρητά.
    return previous === null ? { ok: false, refusal: 'unreadable' } : { ok: true, professional: previous, previous, commit: () => undefined };
  }
  return { ok: true, professional: next, previous, commit: () => { tx.set(ref, next); } };
}

/**
 * **Το ίχνος** μιας επιτυχημένης γραφής του επαγγελματία, στο προσωπικό βιβλίο του **κατόχου** (`ownerUid`), ποτέ του δρώντα.
 * Ίδιο σχήμα με αγγελία και φάκελο (`recordTrackedEntityWrite`): γέννηση ⇒ οι αρχικές τιμές · ίδια στοιχεία ⇒ καμία γραμμή.
 * ⚠️ Καλείται **μόνο μετά** το commit της συναλλαγής — ποτέ μέσα στο σώμα της, που ξανατρέχει σε σύγκρουση.
 */
export async function recordOwnerProfessionalWrite(after: OwnerProfessional, { performedBy, before }: { readonly performedBy: string; readonly before: OwnerProfessional | null }): Promise<void> {
  await recordTrackedEntityWrite({
    entityType: 'owner_professional',
    entityId: after.id,
    entityName: after.name,
    trackedFields: OWNER_PROFESSIONAL_TRACKED_FIELDS,
    before,
    after,
    performedBy,
    ledger: { userId: after.ownerUid },
  });
}
