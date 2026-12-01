import 'server-only';

/**
 * @fileoverview ADR-915 §28 — **το είδος** «σύνδεσμος ανάθεσης έκδοσης»: συλλογή · μυστικό · σχήμα · εντοπισμός · έκδοση.
 * @related server/invitations/* (ο κοινός πυρήνας) · issuance-invitation-send.ts · issuance-invitation-answer.ts
 * @module server/issuance-invitations/issuance-invitation-kind
 *
 * ⚠️ **Δικό του μυστικό, ΠΟΤΕ κοινό** με άλλο είδος (`invitation-token.ts`): η υπογραφή δεν ξέρει σε ποια πύλη ανήκει·
 *    με κοινό μυστικό, ένας σύνδεσμος έγκρισης θα διαβαζόταν ως πρόσκληση σε χώρο ή υπόθεση.
 * 🔑 **Μία ζωντανή ανά (ανάθεση, ακροατήριο)**: νέα αποστολή ανακαλεί την προηγούμενη ατομικά (supersede). Και πέρα από
 *    αυτό, ο μειωτής δέχεται μόνο το `invitationId` που θυμάται η ανάθεση — δύο φραγμοί για τον παλιό σύνδεσμο.
 * 🔑 **ADR-945 §8 Δ4β — δύο όψεις, ένα σχήμα δίσκου** (το δόγμα της ανάθεσης): ο σύνδεσμος γράφεται με κάτοχο **επίπεδο**
 *    (`companyId` ή `userId`) και παραλήπτη ως **ένωση** (`recipient`). `parseOwnedIssuanceInvitation` = κάθε βιβλίο·
 *    `parseIssuanceInvitation` = μόνο γραφείο (ιδιώτης ⇒ `null`), άρα οι διαδρομές μόνο-γραφείου μένουν δομικά τυφλές.
 *    Παλιά έγγραφα (`contactId`) διαβάζονται όπως ήταν· παλιό **και** νέο που διαφωνούν ⇒ `null`.
 */

import type { Firestore, Query } from 'firebase-admin/firestore';
import { z } from 'zod';

import { COLLECTIONS } from '@/config/firestore-collections';
import { DOCUMENT_KINDS, type DocumentKind } from '@/config/document-validity/document-validity';
import { ADVANCE_POLICY } from '@/lib/document-validity/issuance-advance';
import { ISSUANCE_AUDIENCES, type IssuanceAudience } from '@/lib/document-validity/issuance-request';
import { mintAccessCode, storedAccessCodeSchema } from '@/server/invitations/invitation-access-code';
import { mintInvitationLinkReissue, newPendingInvitationCore } from '@/server/invitations/invitation-lifecycle';
import type { InvitationLocator } from '@/server/invitations/invitation-redeem';
import { defaultInvitationExpiryMs, mintInvitationToken } from '@/server/invitations/invitation-token';
import { generateDocumentIssuanceInvitationId } from '@/services/enterprise-id.service';
import { unionOrLegacyContact } from '@/lib/document-validity/legacy-contact-union';
import { custodyOnly, custodyScopeFromData, type CustodyScope } from '@/lib/workspace/custody-scope';
import { directLedgerOf, type IssuanceLedger } from '@/services/document-registry/issuance-ledger';
import type {
  IssuanceInvitation,
  IssuanceInvitationBody,
  IssuanceInvitationRecipient,
  IssuanceLinkPurpose,
  OwnedIssuanceInvitation,
} from '@/types/issuance-invitation';
import { INVITATION_STATES, type InvitationDocumentCore } from '@/types/invitation-core';

/** Το μυστικό υπογραφής των συνδέσμων ανάθεσης — **μόνο** αυτού του είδους. */
export const ISSUANCE_INVITE_SECRET_ENV = 'ISSUANCE_INVITE_SECRET';

export function issuanceInvitationsCollection(db: Firestore) {
  return db.collection(COLLECTIONS.DOCUMENT_ISSUANCE_INVITATIONS);
}

const nonEmpty = z.string().min(1);

/**
 * §31 — πόσοι σύνδεσμοι μπορούν να επανεκδοθούν για **μία** πρόσκληση: δύο υπενθυμίσεις + περιθώριο για αποστολή που
 * ο πάροχος αρνήθηκε και ξαναδοκιμάστηκε. Φραγμένο, ώστε κανένα σφάλμα να μη γεννά απεριόριστους ζωντανούς συνδέσμους.
 */
export const ISSUANCE_LINK_REISSUE_CAP = 4;

const invitationSchema = z.object({
  id: nonEmpty,
  inviteeEmail: nonEmpty,
  invitedByUid: nonEmpty,
  nonceHash: nonEmpty,
  state: z.enum(INVITATION_STATES),
  createdAt: nonEmpty,
  expiresAt: nonEmpty,
  openedAt: nonEmpty.nullable(),
  resolvedAt: nonEmpty.nullable(),
  resolvedByUid: nonEmpty.nullable(),
  mailboxProvenAt: nonEmpty.nullable(),
  /** ADR-945 §8 Δ4β — ο κάτοχος του βιβλίου ως **επίπεδο** πεδίο: `companyId` (γραφείο) **ή** `userId` (ιδιώτης). */
  companyId: nonEmpty.optional(),
  userId: nonEmpty.optional(),
  propertyId: nonEmpty,
  documentKind: z.enum(DOCUMENT_KINDS),
  assignmentId: nonEmpty,
  audience: z.enum(ISSUANCE_AUDIENCES),
  /** ADR-945 §8 Δ4β — ο παραλήπτης ως ένωση (νέα έγγραφα)· τα παλιά έχουν μόνο το `contactId`. */
  recipient: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('contact'), contactId: nonEmpty }),
    z.object({ kind: z.literal('invitee'), inviteeId: nonEmpty }),
  ]).optional(),
  contactId: nonEmpty.optional(),
  /** §29 — ο κωδικός του δεύτερου καναλιού (μόνο HMAC + μετρητής)· `null` = ο σύνδεσμος αρκεί. */
  accessCode: storedAccessCodeSchema.nullable().default(null),
  /** §31 — σύνδεσμοι που επανεκδόθηκαν (υπενθυμίσεις)· τα έγγραφα του §28–§30 διαβάζονται ως «κανένας». */
  reissuedNonceHashes: z.array(nonEmpty).max(ISSUANCE_LINK_REISSUE_CAP).default([]),
  /** ADR-943 Φ5β — ο σκοπός· τα έγγραφα πριν από τη Φ5β διαβάζονται ως «απάντηση» (καμία μετάπτωση). */
  purpose: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('answer') }),
    z.object({ kind: z.literal('advance'), decidedAt: nonEmpty, codeHolderId: nonEmpty.nullable() }),
  ]).default({ kind: 'answer' }),
});

/** Ο σύνδεσμος οδηγεί **μόνο** στη σελίδα της προκαταβολής (ADR-943 Φ5β) — ποτέ στη φόρμα απάντησης. */
export function isAdvanceLink<T extends IssuanceInvitationBody>(invitation: T): invitation is T & { readonly purpose: Extract<IssuanceLinkPurpose, { kind: 'advance' }> } {
  return invitation.purpose.kind === 'advance';
}

/** Το σχήμα του δίσκου: ο κάτοχος **επίπεδος** (`custodyOnly`), ο παραλήπτης **μόνο** ως ένωση. */
export type StoredIssuanceInvitation = Omit<OwnedIssuanceInvitation, 'owner'> & CustodyScope;

/**
 * ADR-945 §8 Δ4β — **τι επιτρέπει κάθε βιβλίο** (ίδιο δόγμα με το `proposerMayName`): το γραφείο στέλνει **μόνο** σε
 * επαφή του· ο ιδιώτης **μόνο** στον δικό του επαγγελματία, **μόνο** για απάντηση — ο ίδιος αποφασίζει (Δ3), άρα κανένας
 * σύνδεσμος έγκρισης ή προκαταβολής. Ό,τι άλλο ⇒ `null`, ποτέ σύνδεσμος που κανείς δεν ξέρει να εξυπηρετήσει.
 */
function ledgerAdmits(owner: CustodyScope, recipient: IssuanceInvitationRecipient, body: Pick<IssuanceInvitationBody, 'audience' | 'purpose'>): boolean {
  if (owner.companyId !== undefined) return recipient.kind === 'contact';
  return recipient.kind === 'invitee' && body.audience === 'professional' && body.purpose.kind === 'answer';
}

/** Ωμό έγγραφο → σύνδεσμος **με το βιβλίο του** (γραφείο ή ιδιώτης), fail-closed: ό,τι δεν καταλαβαίνουμε **δεν** απαντά. */
export function parseOwnedIssuanceInvitation(raw: unknown, expectedId: string): OwnedIssuanceInvitation | null {
  const parsed = invitationSchema.safeParse(raw);
  if (!parsed.success || parsed.data.id !== expectedId) return null;
  const { companyId, userId, recipient: storedRecipient, contactId, ...body } = parsed.data;
  // Ο ΙΔΙΟΣ κριτής «ακριβώς ένα βιβλίο» με την ανάθεση — κανένα δεύτερο refine εδώ.
  const owner = custodyScopeFromData({ companyId, userId });
  const recipient = unionOrLegacyContact(storedRecipient, contactId);
  if (owner === null || recipient === null || !ledgerAdmits(owner, recipient, body)) return null;
  return { ...body, owner, recipient };
}

/** Η όψη γραφείου από τα συστατικά της — ο ΕΝΑΣ τόπος του σχήματος `companyId` · `contactId`. */
function officeViewOf(body: IssuanceInvitationBody, companyId: string, contactId: string): IssuanceInvitation {
  return { ...body, companyId, contactId };
}

/** Σύνδεσμος με βιβλίο → η όψη **γραφείου**, ή `null` για σύνδεσμο ιδιώτη. */
export function officeIssuanceInvitationOf(owned: OwnedIssuanceInvitation | null): IssuanceInvitation | null {
  if (owned === null || owned.owner.companyId === undefined || owned.recipient.kind !== 'contact') return null;
  const { owner, recipient, ...body } = owned;
  return officeViewOf(body, owner.companyId, recipient.contactId);
}

/** Ωμό έγγραφο → σύνδεσμος **γραφείου** — σύνδεσμος ιδιώτη ≡ κανένας (βλ. `IssuanceInvitation`). */
export function parseIssuanceInvitation(raw: unknown, expectedId: string): IssuanceInvitation | null {
  return officeIssuanceInvitationOf(parseOwnedIssuanceInvitation(raw, expectedId));
}

/**
 * ADR-945 §8 Δ4β — **σε ποιο βιβλίο απαντά** ο σύνδεσμος: γραφείο ⇒ η απευθείας ανάθεση του §27· ιδιώτης ⇒ η απευθείας
 * ανάθεσή του (`owned-direct`). Αντικαθιστά το `officeLedger(invitation.companyId)` της μηχανής συνδέσμου.
 */
export function invitationLedgerOf(invitation: Pick<OwnedIssuanceInvitation, 'owner'>): IssuanceLedger {
  return directLedgerOf(invitation.owner);
}

/** **Πού ζει** ένας σύνδεσμος — top-level, το id αρκεί (κανένας locator στο token). */
export const ISSUANCE_INVITATION_LOCATOR: InvitationLocator<InvitationDocumentCore> = {
  secretEnv: ISSUANCE_INVITE_SECRET_ENV,
  locatorCount: 0,
  async locate(db, invitationId) {
    return {
      ref: issuanceInvitationsCollection(db).doc(invitationId),
      // Και οι δύο όψεις: ο σύνδεσμος του ιδιώτη ανοίγει από την ΙΔΙΑ κλειδαριά (ADR-945 §8 Δ4β).
      belongs: (stored) => parseOwnedIssuanceInvitation(stored, invitationId) !== null,
    };
  },
};

/** «Οι ζωντανές της ίδιας ανάθεσης, προς το ίδιο ακροατήριο» — μόνο ισότητες ⇒ κανένας σύνθετος δείκτης. */
export function liveIssuanceInvitationsQuery(db: Firestore, assignmentId: string, audience: IssuanceAudience): Query {
  return issuanceInvitationsCollection(db)
    .where('assignmentId', '==', assignmentId)
    .where('audience', '==', audience)
    .where('state', '==', 'pending');
}

export interface IssuanceInvitationDraft {
  /** ADR-945 §8 Δ4β — το βιβλίο της ανάθεσης (`ledgerOwnerOf`) και ο παραλήπτης. */
  readonly owner: CustodyScope;
  readonly recipient: IssuanceInvitationRecipient;
  readonly propertyId: string;
  readonly documentKind: DocumentKind;
  readonly assignmentId: string;
  readonly audience: IssuanceAudience;
  readonly email: string;
  readonly actorUid: string;
  readonly nowValue: string;
  /** §29 — ζητά ο σύνδεσμος και κωδικό που λέει το γραφείο; (σύνδεσμος προκαταβολής: γίνεται ο ίδιος κάτοχος του κωδικού) */
  readonly requireAccessCode: boolean;
  /** ADR-943 Φ5β — απάντηση (προεπιλογή) ή σελίδα προκαταβολής. */
  readonly purpose?: IssuanceLinkPurpose;
}

const DAY_MS = 86_400_000;

/** Η λήξη της υπογραφής ανά σκοπό: 7 ημέρες για απάντηση (§28) · 120 για τη σελίδα προκαταβολής (Ζ-1, Stripe). */
function linkExpiryMsOf(purpose: IssuanceLinkPurpose, nowValue: string): number {
  return purpose.kind === 'advance'
    ? Date.parse(nowValue) + ADVANCE_POLICY.linkLifetimeDays * DAY_MS
    : defaultInvitationExpiryMs(nowValue);
}

/** Σύνδεσμος προκαταβολής με **δικό** του κωδικό ⇒ κάτοχος του κωδικού είναι ο ίδιος (οι επόμενοι τον κληρονομούν). */
function mintedPurposeOf(purpose: IssuanceLinkPurpose, id: string, ownsCode: boolean): IssuanceLinkPurpose {
  return purpose.kind === 'advance' && ownsCode ? { ...purpose, codeHolderId: id } : purpose;
}

/**
 * **Νέος σύνδεσμος** — ό,τι γράφεται (`stored`, το σχήμα του δίσκου), η όψη του καλούντα (`invitation`) και το ωμό token
 * (ωμό **μόνο** στο email). Πετά αν λείπει το μυστικό.
 */
export interface MintedIssuanceInvitation<V extends IssuanceInvitationBody = OwnedIssuanceInvitation> {
  readonly stored: StoredIssuanceInvitation;
  readonly invitation: V;
  readonly token: string;
  /** Ο ωμός κωδικός — **μόνο** για την απάντηση προς τον αποστολέα, μία φορά· ποτέ σε log, email ή βάση. */
  readonly accessCode: string | null;
}

/** Ο ιδιώτης δεν μπορεί να στείλει ό,τι το βιβλίο του δεν επιτρέπει — σφάλμα κλήσης, ποτέ «λείπει το μυστικό». */
export class InadmissibleIssuanceInvitationError extends Error {
  constructor() {
    super('Ο σύνδεσμος ανάθεσης δεν επιτρέπεται σε αυτό το βιβλίο (ADR-945 §8 Δ4β)');
    this.name = 'InadmissibleIssuanceInvitationError';
  }
}

export async function mintIssuanceInvitation(draft: IssuanceInvitationDraft): Promise<MintedIssuanceInvitation> {
  const purpose = draft.purpose ?? { kind: 'answer' };
  // Ο γραφέας ρωτά τον ΙΔΙΟ κριτή με τον αναγνώστη — **πριν** από κάθε token: σύνδεσμος που δεν θα διαβαζόταν δεν γεννιέται.
  if (!ledgerAdmits(draft.owner, draft.recipient, { audience: draft.audience, purpose })) throw new InadmissibleIssuanceInvitationError();
  const id = generateDocumentIssuanceInvitationId();
  const expiresAtMs = linkExpiryMsOf(purpose, draft.nowValue);
  const { token, nonceHash } = await mintInvitationToken(ISSUANCE_INVITE_SECRET_ENV, { id, expiresAtMs, locator: [] });
  // Το ίδιο μυστικό με τον σύνδεσμο: λείπει ⇒ πετά **πριν** από κάθε εγγραφή (ο καλών λέει `secret-missing`).
  const code = draft.requireAccessCode ? mintAccessCode(ISSUANCE_INVITE_SECRET_ENV, id) : null;
  const body: IssuanceInvitationBody = {
    ...newPendingInvitationCore({ id, email: draft.email, actorUid: draft.actorUid, nonceHash, createdAt: draft.nowValue, expiresAtMs }),
    propertyId: draft.propertyId,
    documentKind: draft.documentKind,
    assignmentId: draft.assignmentId,
    audience: draft.audience,
    accessCode: code?.stored ?? null,
    purpose: mintedPurposeOf(purpose, id, code !== null),
  };
  const stored: StoredIssuanceInvitation = { ...body, ...custodyOnly(draft.owner), recipient: draft.recipient };
  return { stored, invitation: { ...body, owner: custodyOnly(draft.owner), recipient: draft.recipient }, token, accessCode: code?.code ?? null };
}

/** Το πρόχειρο **γραφείου** — ό,τι ίσχυε πάντα (`companyId` · `contactId`). */
export type OfficeIssuanceInvitationDraft = Omit<IssuanceInvitationDraft, 'owner' | 'recipient'> & {
  readonly companyId: string;
  readonly contactId: string;
};

/** Νέος σύνδεσμος **γραφείου**, με την όψη γραφείου — η ίδια έκδοση, κανένα δεύτερο σχήμα. */
export async function mintOfficeIssuanceInvitation(draft: OfficeIssuanceInvitationDraft): Promise<MintedIssuanceInvitation<IssuanceInvitation>> {
  const { companyId, contactId, ...rest } = draft;
  const minted = await mintIssuanceInvitation({ ...rest, owner: { companyId }, recipient: { kind: 'contact', contactId } });
  const { owner: _owner, recipient: _recipient, ...body } = minted.invitation;
  return { ...minted, invitation: officeViewOf(body, companyId, contactId) };
}

/** Κλειδωμένος σύνδεσμος (§29, 5 λάθη κωδικού) — η όψη το λέει χωρίς να ζητήσει κωδικό, και καμία υπενθύμιση δεν τον ξανανοίγει. */
export function isIssuanceLinkLocked(invitation: Pick<IssuanceInvitationBody, 'accessCode'>): boolean {
  return invitation.accessCode !== null && invitation.accessCode.lockedAt !== null;
}

/** Γιατί **δεν** επανεκδίδεται σύνδεσμος — η πρόσκληση δεν ζει πια, ή εξαντλήθηκε το όριο. */
export type IssuanceReissueRefusal = 'not-pending' | 'locked' | 'expired' | 'cap-reached' | 'missing';

export type IssuanceReissue =
  | { readonly ok: true; readonly invitation: OwnedIssuanceInvitation; readonly token: string }
  | { readonly ok: false; readonly refusal: IssuanceReissueRefusal };

/**
 * **Νέος σύνδεσμος για την ΙΔΙΑ πρόσκληση** (§31) — ίδιο `invitationId`, **ίδια** λήξη, άρα **ίδιος** κωδικός πρόσβασης
 * (HMAC δεμένο στο id) και **ίδιος** μετρητής αποτυχιών. Σε συναλλαγή: γράφεται **πριν** φύγει το email, αλλιώς ο σύνδεσμος
 * της υπενθύμισης δεν θα δούλευε. Πετά μόνο αν λείπει το μυστικό (ο καλών δεν στέλνει τίποτα).
 */
export async function reissueIssuanceInvitationLink(db: Firestore, invitationId: string, nowIso: string): Promise<IssuanceReissue> {
  const ref = issuanceInvitationsCollection(db).doc(invitationId);
  return db.runTransaction(async (tx): Promise<IssuanceReissue> => {
    // ADR-945 §8 Δ4β — και οι δύο όψεις: η υπενθύμιση του ιδιώτη επανεκδίδει με τον ΙΔΙΟ κανόνα.
    const invitation = parseOwnedIssuanceInvitation((await tx.get(ref)).data(), invitationId);
    if (invitation === null) return { ok: false, refusal: 'missing' };
    if (invitation.state !== 'pending') return { ok: false, refusal: 'not-pending' };
    if (isIssuanceLinkLocked(invitation)) return { ok: false, refusal: 'locked' };
    // Λήξη · όριο · νέο nonce — ο ΚΟΙΝΟΣ πυρήνας (ADR-916 Φ-Β: δεύτερος καταναλωτής ⇒ εξαγωγή, όχι δίδυμο).
    const reissue = await mintInvitationLinkReissue(invitation, {
      secretEnv: ISSUANCE_INVITE_SECRET_ENV, locator: [], cap: ISSUANCE_LINK_REISSUE_CAP, nowValue: nowIso,
    });
    if (!reissue.ok) return reissue;
    tx.update(ref, { reissuedNonceHashes: reissue.reissuedNonceHashes });
    return { ok: true, invitation, token: reissue.token };
  });
}
