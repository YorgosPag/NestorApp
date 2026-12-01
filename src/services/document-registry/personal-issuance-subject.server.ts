import 'server-only';

/**
 * @fileoverview ADR-945 §7.5 · §8.4 Φ2β — **το υποκείμενο μιας ανάθεσης στο βιβλίο ιδιώτη**, κριμένο: ακίνητο που ο
 *   δρων διαχειρίζεται · προσωπικός κάτοχος · νεότερο έγγραφο του είδους. Ο ΕΝΑΣ κριτής για το αίτημα προσφορών
 *   (`issuance-request.service.ts`) **και** την απευθείας ανάθεση (`server/issuance-invitations/issuance-owner-direct.ts`).
 * @related upkeep-subject.server.ts (`readUpkeepSubject`, ο κριτής θεματοφυλακής) · issuance-latest-issued.server.ts
 * @module services/document-registry/personal-issuance-subject.server
 *
 * 🔑 Το **βιβλίο** έρχεται από τον κριτή, ποτέ από το αίτημα: ξένο ακίνητο ≡ ανύπαρκτο, αποσυρμένο ⇒ άρνηση, ακίνητο
 *    εταιρείας ⇒ `office-ledger` (εκεί ανατίθεται από το μητρώο, §27).
 */

import type { Firestore } from 'firebase-admin/firestore';

import type { DocumentKind } from '@/config/document-validity/document-validity';
import type { ListingActor } from '@/lib/owner-property/listing-custody';
import { subjectLatestIssuedOn, type IssuanceSubject } from './issuance-latest-issued.server';
import type { PersonalLedgerOwner } from './issuance-ledger';
import { readUpkeepSubject } from './upkeep-subject.server';

export interface PersonalIssuanceSubject {
  readonly subject: IssuanceSubject;
  readonly owner: PersonalLedgerOwner;
  readonly latestIssuedOn: string | null;
}

export type PersonalIssuanceSubjectRefusal = 'absent' | 'retired' | 'office-ledger' | 'unavailable' | 'not-assignable';

export type PersonalIssuanceSubjectReading =
  | ({ readonly ok: true } & PersonalIssuanceSubject)
  | { readonly ok: false; readonly refusal: PersonalIssuanceSubjectRefusal };

export async function resolvePersonalIssuanceSubject(
  db: Firestore,
  actor: ListingActor,
  propertyId: string,
  documentKind: DocumentKind,
  now: Date,
): Promise<PersonalIssuanceSubjectReading> {
  const subject = await readUpkeepSubject(db, actor, propertyId);
  if (subject.kind !== 'subject') return { ok: false, refusal: subject.kind };
  const { userId } = subject.owner;
  if (userId === undefined) return { ok: false, refusal: 'office-ledger' };
  const issuance = await subjectLatestIssuedOn(db, subject, documentKind, now);
  if (issuance.kind === 'unknown') return { ok: false, refusal: 'unavailable' };
  if (issuance.kind === 'not-assignable') return { ok: false, refusal: 'not-assignable' };
  return { ok: true, subject, owner: { userId }, latestIssuedOn: issuance.latestIssuedOn };
}
