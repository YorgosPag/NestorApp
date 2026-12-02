/**
 * @jest-environment node
 *
 * @fileoverview ADR-945 §8.4 Φ2α — **ο σύνδεσμος του ιδιώτη** (βιβλίο `owned-direct`) πάνω στο fake Firestore, χωρίς mocks
 *   βάσης: ο ιδιώτης προτείνει τον δικό του επαγγελματία (`invitee`) → σύνδεσμος → `notify` → η αναφορά του αποστολέα
 *   γεννά πρόγραμμα. Μετά, οι τρεις δρόμοι που μέχρι τη Φ2α ήταν δεμένοι στο γραφείο:
 *   - **webhook** παράδοσης: γράφει στο βιβλίο του ιδιώτη και τον ειδοποιεί όταν το email επιστρέψει·
 *   - **σάρωση υπενθυμίσεων**: βλέπει την ανάθεση του ιδιώτη (η όψη γραφείου την έκανε «μη αναγνώσιμη»)·
 *   - **ειδοποίηση απάντησης**: στον **προσωπικό** χώρο του ιδιώτη, στην ενότητα «Έγγραφα» της καταχώρησής του.
 *   Μόνο το email, ο orchestrator και το ιστορικό είναι mocks. Όλα τα δεδομένα συνθετικά.
 */

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import type { IssuanceAction, IssuanceStage } from '@/lib/document-validity/issuance-assignment';
import type { QuoteTermsBody } from '@/lib/document-validity/issuance-request';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { recordIssuanceDelivery, writeIssuanceAction } from '@/services/document-registry/issuance-assignments.server';
import { assignmentLedgerOf, ledgerAssignmentIdOf, officeLedger, ownedDirectLedger } from '@/services/document-registry/issuance-ledger';
import { answerIssuanceLink, viewIssuanceLink } from '@/server/issuance-invitations/issuance-invitation-answer';
import { applyIssuanceDeliveryEvent } from '@/server/issuance-invitations/issuance-delivery-events';
import { sweepIssuanceInvitationReminders } from '@/server/issuance-invitations/issuance-invitation-reminder';
import { mintIssuanceInvitation, parseIssuanceInvitation } from '@/server/issuance-invitations/issuance-invitation-kind';
import type { EmailDeliveryEvent } from '@/types/email-delivery';

jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
}));
jest.mock('@/services/entity-audit.service', () => ({
  EntityAuditService: { recordChange: jest.fn(async () => 'eaud_1') },
  resolveUserDisplayName: jest.fn(async () => 'Ιδιώτης Συνθετικός'),
}));
jest.mock('@/lib/workspace/workspace-catalog', () => ({ readWorkspaceName: jest.fn(async () => 'Γραφείο Άλφα') }));
jest.mock('@/server/notifications/notification-orchestrator', () => ({ dispatchNotification: jest.fn(async () => ({ skipped: false })) }));
jest.mock('@/server/invitations/invitation-notice', () => ({ deliverInvitationEmail: jest.fn() }));
jest.mock('@/server/issuance-invitations/issuance-space-invite', () => ({ engageApprovedProfessional: jest.fn(async () => undefined) }));

/* eslint-disable @typescript-eslint/no-require-imports */
const { deliverInvitationEmail } = require('@/server/invitations/invitation-notice') as { deliverInvitationEmail: jest.Mock };
const { dispatchNotification } = require('@/server/notifications/notification-orchestrator') as { dispatchNotification: jest.Mock };
/* eslint-enable @typescript-eslint/no-require-imports */

interface Sent { readonly to: string; readonly kind: string }

const OWNER_UID = 'user_owner';
const PROPERTY_ID = 'ownp_me';
const PEA = 'energy-certificate' as const;
const INVITEE_ID = 'oprf_1';
const PRO_EMAIL = 'pro@example.test';
/** Σάββατο 17/10, 12:00 Αθήνα — η αποστολή του ιδιώτη. */
const SENT_AT = new Date('2026-10-17T09:00:00.000Z');
/** Τρίτη 20/10, 13:00 Αθήνα — 72 ώρες + 1 μετά: η πρώτη υπενθύμιση οφείλεται, μέσα σε ώρες γραφείου. */
const FIRST_DUE = new Date('2026-10-20T10:00:00.000Z');
const LATER = new Date('2026-10-18T09:00:00.000Z');
const LEDGER = ownedDirectLedger(OWNER_UID);
const ASSIGNMENT_ID = ledgerAssignmentIdOf(LEDGER, PROPERTY_ID, PEA);
const OWNER_DOCUMENTS = `/offers/${PROPERTY_ID}?section=documents`;

let fake: FakeFirestore;
let sent: Sent[];
let eventSeq = 0;
const db = (): AdminFirestore => fake as unknown as AdminFirestore;
const assignment = () => fake.getAllDocs(COLLECTIONS.DOCUMENT_ISSUANCE_ASSIGNMENTS)[ASSIGNMENT_ID] as {
  notice: { delivery: { recipient: string } | null; reminders: { sentAt: string[] } | null } | null;
  response: { basis: string; outcome: string } | null;
} | undefined;

/** Μία πράξη του ιδιώτη στο ΔΙΚΟ του βιβλίο, μέσα από τον ΕΝΑ γραφέα. */
async function ownerAct(action: IssuanceAction, expectedStage: IssuanceStage | null): Promise<void> {
  const written = await writeIssuanceAction(db(), {
    ledger: LEDGER,
    property: { id: PROPERTY_ID, scope: 'owner-property', name: 'Το σπίτι μου' },
    documentKind: PEA, latestIssuedOn: null, names: {}, nowIso: SENT_AT.toISOString(),
    writer: { kind: 'owner', uid: OWNER_UID, name: null, expectedStage },
    action,
  });
  if (!written.ok) throw new Error(`${action.kind}: ${written.refusal}`);
}

/** Πρόταση → σύνδεσμος → `notify` → η αναφορά του αποστολέα (με πρόγραμμα υπενθυμίσεων). */
async function sendOwnerLink(): Promise<{ readonly token: string; readonly invitationId: string }> {
  await ownerAct({
    kind: 'propose', professional: { kind: 'invitee', inviteeId: INVITEE_ID },
    credential: { qualification: 'energy-inspector-registered', registryNumber: null },
  }, null);
  const minted = await mintIssuanceInvitation({
    owner: { userId: OWNER_UID }, recipient: { kind: 'invitee', inviteeId: INVITEE_ID },
    propertyId: PROPERTY_ID, documentKind: PEA, assignmentId: ASSIGNMENT_ID, audience: 'professional',
    email: PRO_EMAIL, actorUid: OWNER_UID, nowValue: SENT_AT.toISOString(), requireAccessCode: false,
  });
  fake.seed(COLLECTIONS.DOCUMENT_ISSUANCE_INVITATIONS, minted.invitation.id, { ...minted.stored });
  await ownerAct({ kind: 'notify', channel: 'email', invitationId: minted.invitation.id, note: null, verification: 'link' }, 'proposed');
  const target = { ledger: LEDGER, propertyId: PROPERTY_ID, documentKind: PEA, invitationId: minted.invitation.id };
  expect(await recordIssuanceDelivery(db(), target, { recipient: 'accepted', coOwners: {} }, { expiresAt: minted.invitation.expiresAt })).toBe(true);
  return { token: minted.token, invitationId: minted.invitation.id };
}

function event(kind: EmailDeliveryEvent['kind'], ref: string, recipient = PRO_EMAIL): EmailDeliveryEvent {
  eventSeq += 1;
  return {
    provider: 'mailgun', providerEventId: `evt_${eventSeq}`, occurredAt: LATER.toISOString(), recipient, kind,
    evidence: kind === 'failed' ? 'mailbox-absent' : null, providerReason: null, smtpCode: null, enhancedCode: null,
    providerMessageId: null, purpose: 'document-issuance-invitation', ref,
  };
}

/** Η ειδοποίηση πήγε στον ΠΡΟΣΩΠΙΚΟ χώρο του ιδιώτη, στην ενότητα «Έγγραφα» — ποτέ σε χώρο γραφείου. */
function expectOwnerNotice(callIndex: number): void {
  expect(dispatchNotification.mock.calls[callIndex]?.[0]).toMatchObject({
    eventType: 'properties.documentIssuanceAnswered', recipientId: OWNER_UID, tenantId: OWNER_UID,
    workspace: { kind: 'personal', userId: OWNER_UID },
    actions: [{ url: OWNER_DOCUMENTS }],
    bodyParams: { name: 'Επιθεωρητής Συνθετικός' },
  });
}

beforeEach(() => {
  process.env.ISSUANCE_INVITE_SECRET = 'test-secret-issuance-0123456789abcdef';
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test';
  fake = new FakeFirestore();
  sent = [];
  dispatchNotification.mockClear();
  deliverInvitationEmail.mockReset().mockImplementation(async (d: Pick<Sent, 'kind'> & { inviteeEmail: string; compose: (l: string) => Promise<unknown> }) => {
    if ((await d.compose('el')) !== null) sent.push({ to: d.inviteeEmail, kind: d.kind });
    return 'accepted';
  });
  fake.seed(COLLECTIONS.OWNER_PROPERTIES, PROPERTY_ID, { authorUserId: OWNER_UID, authorCompanyId: null, title: 'Το σπίτι μου' });
  fake.seed(COLLECTIONS.OWNER_PROFESSIONALS, INVITEE_ID, {
    id: INVITEE_ID, ownerUid: OWNER_UID, name: 'Επιθεωρητής Συνθετικός', email: PRO_EMAIL, phone: null, claimedCompanyId: null,
    createdAt: SENT_AT.toISOString(), updatedAt: SENT_AT.toISOString(),
  });
});

describe('ADR-945 §8.4 Φ2α — το βιβλίο μιας αποθηκευμένης ανάθεσης (`assignmentLedgerOf`)', () => {
  it('γραφείο · ιδιώτης απευθείας · αίτημα — και ασυνεπές αίτημα/κύκλος ⇒ `null`, ποτέ μαντεμένη διεύθυνση', () => {
    const base = { id: 'disa_1', requestId: null, cycle: null } as const;
    expect(assignmentLedgerOf({ ...base, owner: { companyId: 'comp_alfa' } })).toEqual(officeLedger('comp_alfa'));
    expect(assignmentLedgerOf({ ...base, owner: { userId: OWNER_UID } })).toEqual(LEDGER);
    expect(assignmentLedgerOf({ ...base, owner: { userId: OWNER_UID }, requestId: 'disr_1', cycle: 2 }))
      .toEqual({ kind: 'owned', owner: { userId: OWNER_UID }, assignmentId: 'disa_1', requestId: 'disr_1', cycle: 2 });
    expect(assignmentLedgerOf({ ...base, owner: { userId: OWNER_UID }, requestId: 'disr_1' })).toBeNull();
    expect(assignmentLedgerOf({ ...base, owner: { userId: OWNER_UID }, cycle: 1 })).toBeNull();
  });
});

describe('ADR-945 §8.4 Φ2α — ο σύνδεσμος του ιδιώτη', () => {
  it('🔒 η όψη γραφείου μένει τυφλή στον σύνδεσμο του ιδιώτη', async () => {
    const { invitationId } = await sendOwnerLink();
    const stored = fake.getAllDocs(COLLECTIONS.DOCUMENT_ISSUANCE_INVITATIONS)[invitationId];
    expect(parseIssuanceInvitation(stored, invitationId)).toBeNull();
    expect(assignment()?.notice?.delivery?.recipient).toBe('accepted');
  });

  it('webhook: η παράδοση γράφεται στο ΒΙΒΛΙΟ ΤΟΥ ΙΔΙΩΤΗ· η επιστροφή ⇒ ειδοποίηση στον προσωπικό του χώρο, μία φορά', async () => {
    const { invitationId } = await sendOwnerLink();
    expect(await applyIssuanceDeliveryEvent(db(), event('delivered', invitationId))).toBe('recorded');
    expect(assignment()?.notice?.delivery?.recipient).toBe('delivered');
    expect(await applyIssuanceDeliveryEvent(db(), event('failed', invitationId))).toBe('recorded');
    expect(assignment()?.notice?.delivery?.recipient).toBe('bounced');
    expect(dispatchNotification).toHaveBeenCalledTimes(1);
    expectOwnerNotice(0);
    expect(dispatchNotification.mock.calls[0]?.[0]).toMatchObject({ eventId: `document-issuance:${ASSIGNMENT_ID}:${invitationId}:${OWNER_UID}:bounced` });
  });

  it('webhook: άλλη διεύθυνση από αυτή του συνδέσμου ⇒ `ignored`, τίποτα δεν γράφεται', async () => {
    const { invitationId } = await sendOwnerLink();
    expect(await applyIssuanceDeliveryEvent(db(), event('failed', invitationId, 'intruder@example.test'))).toBe('ignored');
    expect(assignment()?.notice?.delivery?.recipient).toBe('accepted');
    expect(dispatchNotification).not.toHaveBeenCalled();
  });

  it('σάρωση: η ανάθεση του ιδιώτη ΒΡΙΣΚΕΤΑΙ και η υπενθύμιση φεύγει στον επαγγελματία του', async () => {
    await sendOwnerLink();
    expect(await sweepIssuanceInvitationReminders(db(), FIRST_DUE)).toMatchObject({ considered: 1, reminded: 1, failed: 0, retired: 0 });
    expect(sent).toEqual([{ to: PRO_EMAIL, kind: 'document-issuance-reminder' }]);
    expect(assignment()?.notice?.reminders?.sentAt).toHaveLength(1);
  });

  it('απάντηση: «Δεν αναλαμβάνω» ⇒ γράφεται στο βιβλίο του ιδιώτη και τον ειδοποιεί στον προσωπικό του χώρο', async () => {
    const { token } = await sendOwnerLink();
    expect(await answerIssuanceLink(db(), token, { answer: 'decline', note: 'Εκτός περιοχής.', accessCode: null }, LATER))
      .toEqual({ kind: 'answered', answer: 'decline', space: { kind: 'none' } });
    expect(assignment()).toMatchObject({ response: { basis: 'professional-link', outcome: 'declined' } });
    expect(dispatchNotification).toHaveBeenCalledTimes(1);
    expectOwnerNotice(0);
  });

  it('ξανάνοιγμα μετά την απάντηση ⇒ «χρησιμοποιήθηκε» (`already-used`), ΠΟΤΕ 503 — ο ιδιώτης δεν παίρνει προκαταβολή', async () => {
    const { token } = await sendOwnerLink();
    // Προσφορά ⇒ ο σύνδεσμος εξαργυρώνεται (`accepted`) — ο ΜΟΝΟΣ που φτάνει στον αναγνώστη του πληρωτή (η άρνηση όχι).
    const terms: QuoteTermsBody = {
      basis: 'firm', amountMinor: 15_000, vatRatePercent: 24, vatIncluded: false, validUntil: '2026-12-31', scope: ['issuance'],
      deliveryBusinessDays: 10, advance: null,
    };
    expect(await answerIssuanceLink(db(), token, { answer: 'quote', note: null, accessCode: null, terms }, LATER))
      .toMatchObject({ kind: 'answered', answer: 'quote' });
    expect(await viewIssuanceLink(db(), token, LATER)).toEqual({ kind: 'refused', reason: 'already-used' });
  });
});
