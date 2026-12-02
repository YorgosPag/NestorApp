/**
 * @jest-environment node
 *
 * @fileoverview ADR-945 §8.4 Φ2β — **η απευθείας ανάθεση του ιδιώτη στον δικό του επαγγελματία** (`actOnOwnerDirectAssignment`)
 *   πάνω στο fake Firestore, χωρίς mocks βάσης. Μόνο το email, ο orchestrator και το ιστορικό είναι mocks — τα σύνορα με τον
 *   έξω κόσμο. Όλα τα δεδομένα συνθετικά.
 *
 * Τι φυλά:
 *   - **ο κριτής υποκειμένου**: ξένο ακίνητο ≡ ανύπαρκτο (`absent`) · αποσυρμένο ⇒ `retired` — και τίποτα δεν γράφεται·
 *   - **μία συναλλαγή, όλα ή τίποτα**: «οι επαγγελματίες μου» + ανάθεση + πρόσκληση μαζί, ή κανένα (CAS · ξένο έγγραφο)·
 *   - **ιδεμποτία**: ίδιο email (άλλα κεφαλαία) ⇒ ο ίδιος επαγγελματίας· ίδια στοιχεία ⇒ καμία γραμμή ιστορικού στοιχείων·
 *   - **το email ποτέ πριν από το commit**·
 *   - **ιστορικό σε ΔΥΟ καρτέλες** (ADR-195, πρακτική Odoo chatter · HubSpot timeline): ακίνητο **και** επαγγελματίας ·
 *     αντικατάσταση ⇒ ο προηγούμενος παίρνει «στάδιο → —» · βιβλίο γραφείου ⇒ καμία γραμμή επαγγελματία.
 */

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import type { OwnerDirectAssignmentBody } from '@/lib/document-validity/issuance-owner-direct-request';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { writeIssuanceAction } from '@/services/document-registry/issuance-assignments.server';
import { ledgerAssignmentIdOf, officeLedger, ownedDirectLedger } from '@/services/document-registry/issuance-ledger';
import { ownerProfessionalIdOf } from '@/server/owner-professionals/owner-professionals.server';
import { actOnOwnerDirectAssignment } from '@/server/issuance-invitations/issuance-owner-direct';
import { answerIssuanceLink } from '@/server/issuance-invitations/issuance-invitation-answer';
import type { IssuanceLinkAnswerBody } from '@/lib/document-validity/issuance-request';

jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
}));
jest.mock('@/services/entity-audit.service', () => ({
  EntityAuditService: {
    recordChange: jest.fn(async () => 'eaud_1'),
    // Η διαφορά πεδίων είναι καθαρή συνάρτηση — η πραγματική, ώστε το ιστορικό στοιχείων να κρίνεται αληθινά.
    diffFields: (before: Record<string, unknown>, after: Record<string, unknown>, tracked: Record<string, unknown>) =>
      jest.requireActual('@/lib/audit/audit-diff').diffTrackedFields(before, after, tracked),
  },
  resolveUserDisplayName: jest.fn(async () => 'Ιδιώτης Συνθετικός'),
}));
jest.mock('@/lib/workspace/workspace-catalog', () => ({ readWorkspaceName: jest.fn(async () => 'Γραφείο Άλφα') }));
jest.mock('@/server/notifications/notification-orchestrator', () => ({ dispatchNotification: jest.fn(async () => ({ skipped: false })) }));
jest.mock('@/server/invitations/invitation-notice', () => ({ deliverInvitationEmail: jest.fn() }));
jest.mock('@/server/issuance-invitations/issuance-space-invite', () => ({ engageApprovedProfessional: jest.fn(async () => undefined) }));
jest.mock('@/server/auth/account-email', () => ({ readVerifiedAccountEmail: jest.fn(async () => 'owner@example.test') }));

/* eslint-disable @typescript-eslint/no-require-imports */
const { deliverInvitationEmail } = require('@/server/invitations/invitation-notice') as { deliverInvitationEmail: jest.Mock };
const { EntityAuditService } = require('@/services/entity-audit.service') as { EntityAuditService: { recordChange: jest.Mock } };
const { readVerifiedAccountEmail } = require('@/server/auth/account-email') as { readVerifiedAccountEmail: jest.Mock };
/* eslint-enable @typescript-eslint/no-require-imports */

interface AuditRow {
  readonly entityType: string;
  readonly entityId: string;
  readonly action: string;
  readonly userId?: string;
  readonly companyId?: string;
  readonly changes: readonly { readonly field: string; readonly oldValue: unknown; readonly newValue: unknown; readonly newValueLabel?: unknown }[];
}

const OWNER_UID = 'user_owner';
const PROPERTY_ID = 'ownp_me';
const PEA = 'energy-certificate' as const;
const PRO_EMAIL = 'pro@example.test';
const NOW = new Date('2026-10-17T09:00:00.000Z');
const ACTOR = { uid: OWNER_UID, companyId: null, name: 'Ιδιώτης Συνθετικός' };
const LEDGER = ownedDirectLedger(OWNER_UID);
const ASSIGNMENT_ID = ledgerAssignmentIdOf(LEDGER, PROPERTY_ID, PEA);
const PRO_ID = ownerProfessionalIdOf(OWNER_UID, PRO_EMAIL) as string;
const STAGE_FIELD = 'energyCertificateIssuanceStage';

let fake: FakeFirestore;
let sent: string[];
/** Ό,τι έβλεπε η βάση τη στιγμή που έφευγε το email — αποδεικνύει «μετά το commit». */
let stageWhenSent: unknown[];
const db = (): AdminFirestore => fake as unknown as AdminFirestore;
const assignment = () => fake.getAllDocs(COLLECTIONS.DOCUMENT_ISSUANCE_ASSIGNMENTS)[ASSIGNMENT_ID] as { notice?: unknown } | undefined;
const professionals = () => fake.getAllDocs(COLLECTIONS.OWNER_PROFESSIONALS);
const invitations = () => Object.values(fake.getAllDocs(COLLECTIONS.DOCUMENT_ISSUANCE_INVITATIONS));
const auditRows = (): AuditRow[] => EntityAuditService.recordChange.mock.calls.map((call) => call[0] as AuditRow);
const rowsOf = (entityType: string, entityId: string) => auditRows().filter((row) => row.entityType === entityType && row.entityId === entityId);
const stageOf = (row: AuditRow) => row.changes.find((change) => change.field === STAGE_FIELD);

function assignBody(overrides: Partial<Extract<OwnerDirectAssignmentBody, { action: 'assign' }>> = {}): OwnerDirectAssignmentBody {
  return {
    action: 'assign', propertyId: PROPERTY_ID, documentKind: PEA, expectedStage: null,
    professional: { name: 'Επιθεωρητής Συνθετικός', email: PRO_EMAIL, phone: null },
    qualification: 'energy-inspector-registered', registryNumber: null, note: null, requireAccessCode: true, sendReminders: false,
    ...overrides,
  };
}

const cancelBody = (expectedStage: 'sent' | 'quoted' | 'accepted'): OwnerDirectAssignmentBody => ({ action: 'cancel', propertyId: PROPERTY_ID, documentKind: PEA, expectedStage });

/** Τίποτα δεν γράφτηκε και τίποτα δεν έφυγε — η απόδειξη του «όλα ή τίποτα». */
function expectNothingWritten(): void {
  expect(assignment()).toBeUndefined();
  expect(professionals()).toEqual({});
  expect(invitations()).toEqual([]);
  expect(sent).toEqual([]);
  expect(EntityAuditService.recordChange).not.toHaveBeenCalled();
}

beforeEach(() => {
  process.env.ISSUANCE_INVITE_SECRET = 'test-secret-issuance-0123456789abcdef';
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test';
  fake = new FakeFirestore();
  sent = [];
  stageWhenSent = [];
  EntityAuditService.recordChange.mockClear();
  deliverInvitationEmail.mockReset().mockImplementation(async (d: { inviteeEmail: string; compose: (l: string) => Promise<unknown> }) => {
    // Το στάδιο είναι ΠΑΡΑΓΟΜΕΝΟ (`issuanceStageOf`): «στάλθηκε» ≡ υπάρχει ήδη η ειδοποίηση στη βάση.
    stageWhenSent.push(assignment()?.notice === undefined ? 'absent' : assignment()?.notice === null ? 'proposed' : 'sent');
    if ((await d.compose('el')) !== null) sent.push(d.inviteeEmail);
    return 'accepted';
  });
  fake.seed(COLLECTIONS.OWNER_PROPERTIES, PROPERTY_ID, { authorUserId: OWNER_UID, authorCompanyId: null, title: 'Το σπίτι μου' });
});

describe('ADR-945 Φ2β — ο κριτής υποκειμένου', () => {
  it('ξένο ακίνητο ≡ ανύπαρκτο ⇒ `absent`, τίποτα δεν γράφεται', async () => {
    fake.seed(COLLECTIONS.OWNER_PROPERTIES, PROPERTY_ID, { authorUserId: 'user_other', authorCompanyId: null, title: 'Ξένο' });
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW)).toEqual({ ok: false, refusal: 'absent' });
    expectNothingWritten();
  });

  it('αποσυρμένο ακίνητο ⇒ `retired`, τίποτα δεν γράφεται', async () => {
    fake.seed(COLLECTIONS.OWNER_PROPERTIES, PROPERTY_ID, { authorUserId: OWNER_UID, authorCompanyId: null, title: 'Το σπίτι μου', status: 'deleted' });
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW)).toEqual({ ok: false, refusal: 'retired' });
    expectNothingWritten();
  });
});

describe('ADR-945 Φ2β — μία συναλλαγή, όλα ή τίποτα', () => {
  it('ανάθεση: επαγγελματίας + ανάθεση `sent` + πρόσκληση· email ΜΕΤΑ το commit· ο κωδικός §29 μία φορά', async () => {
    const result = await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW);
    expect(result).toMatchObject({ ok: true, outcome: 'changed', stage: 'sent', delivery: { recipient: 'accepted' } });
    expect(result.ok && typeof result.accessCode === 'string' && result.accessCode.length > 0).toBe(true);
    expect(Object.keys(professionals())).toEqual([PRO_ID]);
    expect(professionals()[PRO_ID]).toMatchObject({ ownerUid: OWNER_UID, name: 'Επιθεωρητής Συνθετικός', email: PRO_EMAIL });
    expect(invitations()).toHaveLength(1);
    expect(sent).toEqual([PRO_EMAIL]);
    expect(stageWhenSent).toEqual(['sent']);
  });

  it('CAS: ληγμένο `expectedStage` ⇒ `stale` — ούτε επαγγελματίας, ούτε ανάθεση, ούτε πρόσκληση, ούτε email, ούτε ιστορικό', async () => {
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, assignBody({ expectedStage: 'sent' }), NOW)).toEqual({ ok: false, refusal: 'stale' });
    expectNothingWritten();
  });

  it('ξένο έγγραφο στη διεύθυνση του επαγγελματία ⇒ `unavailable`, ποτέ υπερκάλυψη, τίποτα δεν γράφεται', async () => {
    const foreign = { id: PRO_ID, ownerUid: 'user_other', name: 'Ξένος', email: PRO_EMAIL, phone: null, claimedCompanyId: null, createdAt: 'x', updatedAt: 'x' };
    fake.seed(COLLECTIONS.OWNER_PROFESSIONALS, PRO_ID, foreign);
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW)).toEqual({ ok: false, refusal: 'unavailable' });
    expect(professionals()[PRO_ID]).toEqual(foreign);
    expect(assignment()).toBeUndefined();
    expect(invitations()).toEqual([]);
    expect(sent).toEqual([]);
    expect(EntityAuditService.recordChange).not.toHaveBeenCalled();
  });
});

describe('ADR-945 Φ2β — ιδεμποτία του «οι επαγγελματίες μου»', () => {
  /** Γραμμές **στοιχείων** του επαγγελματία — όχι γραμμές ανάθεσης (αυτές λένε «για ποιο ακίνητο»). */
  const detailRows = () => rowsOf('owner_professional', PRO_ID).filter((row) => !row.changes.some((change) => change.field === 'issuanceProperty'));

  it('ίδιο email με άλλα κεφαλαία, σε δεύτερο είδος ⇒ ο ΙΔΙΟΣ επαγγελματίας· ίδια στοιχεία ⇒ καμία δεύτερη γραμμή στοιχείων', async () => {
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW)).toMatchObject({ ok: true, stage: 'sent' });
    expect(detailRows()).toHaveLength(1);
    EntityAuditService.recordChange.mockClear();
    const again = assignBody({
      documentKind: 'electrical-installation', qualification: 'electrical-installer',
      professional: { name: 'Επιθεωρητής Συνθετικός', email: '  PRO@Example.TEST ', phone: null },
    });
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, again, NOW)).toMatchObject({ ok: true, stage: 'sent' });
    expect(Object.keys(professionals())).toEqual([PRO_ID]);
    expect(detailRows()).toEqual([]);
  });

  it('νέο τηλέφωνο ⇒ ΜΙΑ γραμμή `updated` με το τηλέφωνο, η γέννηση και το email μένουν', async () => {
    await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW);
    const createdAt = (professionals()[PRO_ID] as { createdAt: string }).createdAt;
    EntityAuditService.recordChange.mockClear();
    const again = assignBody({ documentKind: 'electrical-installation', qualification: 'electrical-installer', professional: { name: 'Επιθεωρητής Συνθετικός', email: PRO_EMAIL, phone: '2100000000' } });
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, again, NOW)).toMatchObject({ ok: true });
    expect(detailRows()).toEqual([expect.objectContaining({ action: 'updated', changes: [expect.objectContaining({ field: 'phone', newValue: '2100000000' })] })]);
    expect(professionals()[PRO_ID]).toMatchObject({ createdAt, email: PRO_EMAIL, phone: '2100000000' });
  });
});

describe('ADR-945 §8.4 Φ3α — η απόφαση του ιδιώτη για την προσφορά (`decide`) και το email της', () => {
  const QUOTE_TERMS = {
    basis: 'firm', amountMinor: 10_000, vatRatePercent: 24, vatIncluded: false, validUntil: '2026-12-31',
    scope: ['issuance', 'registration'], note: 'Μετά από αυτοψία.', deliveryBusinessDays: 5, advance: null,
  } as const;
  const decideBody = (outcome: 'approved' | 'rejected', quoteRevision = 1): OwnerDirectAssignmentBody => ({
    action: 'decide', propertyId: PROPERTY_ID, documentKind: PEA, outcome, quoteRevision, note: 'Ευχαριστώ.',
  });
  /** `decidedAtSend` = η απόφαση ήταν ΗΔΗ στη βάση όταν έφευγε το email — «ποτέ πριν από το commit». */
  interface Delivered { readonly kind: string; readonly inviteeEmail: string; readonly subject: string; readonly html: string; readonly decidedAtSend: boolean }
  let delivered: Delivered[];

  /** Ανάθεση με σύνδεσμο → προσφορά του επαγγελματία **με τον σύνδεσμο** (ο ΙΔΙΟΣ γραφέας) ⇒ `quoted`. */
  async function toQuoted(): Promise<void> {
    await actOnOwnerDirectAssignment(db(), ACTOR, assignBody({ requireAccessCode: false }), NOW);
    const invitationId = Object.keys(fake.getAllDocs(COLLECTIONS.DOCUMENT_ISSUANCE_INVITATIONS))[0] as string;
    const quoted = await writeIssuanceAction(db(), {
      ledger: LEDGER, property: { id: PROPERTY_ID, scope: 'owner-property', name: 'Το σπίτι μου' },
      documentKind: PEA, latestIssuedOn: null, names: {}, nowIso: NOW.toISOString(),
      writer: { kind: 'link', invitationId, name: null, verifiedBy: 'link' },
      action: { kind: 'quote', terms: QUOTE_TERMS },
    });
    expect(quoted).toMatchObject({ ok: true, stage: 'quoted' });
    delivered = [];
    deliverInvitationEmail.mockImplementation(async (d: { kind: string; inviteeEmail: string; compose: (l: string) => Promise<{ subject: string; html: string } | null> }) => {
      const email = await d.compose('el');
      const decidedAtSend = (assignment() as { decision?: unknown } | undefined)?.decision != null;
      if (email !== null) delivered.push({ kind: d.kind, inviteeEmail: d.inviteeEmail, subject: email.subject, html: email.html, decidedAtSend });
      return 'accepted';
    });
  }

  it('αποδοχή από `quoted` ⇒ `accepted` + ΕΝΑ email απόφασης στη διεύθυνση της πρόσκλησης, με το όνομα του ιδιώτη και το σύνολο', async () => {
    await toQuoted();
    const result = await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved'), NOW);
    expect(result).toMatchObject({ ok: true, outcome: 'changed', stage: 'accepted', delivery: { recipient: 'accepted' }, accessCode: null });
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toMatchObject({ kind: 'document-issuance-decision', inviteeEmail: PRO_EMAIL, decidedAtSend: true });
    expect(delivered[0]?.subject).toContain('Ιδιώτης Συνθετικός αποδέχτηκε την προσφορά σας');
    // Ο ΙΔΙΟΣ formatter με την οθόνη (`formatMinorIn`) — το Intl βάζει κενό που δεν σπάει (U+00A0) πριν από το σύμβολο.
    expect(delivered[0]?.html).toMatch(/124\s€/);
    expect(delivered[0]?.html).toContain('Ευχαριστώ.');
    // 🔒 Κανένα κουμπί / σύνδεσμος: ο σύνδεσμος του επαγγελματία έχει καταναλωθεί.
    expect(delivered[0]?.html).not.toContain('/document-request');
  });

  it('απόρριψη ⇒ `ownerRejected` + email «δεν αποδέχτηκε»', async () => {
    await toQuoted();
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('rejected'), NOW)).toMatchObject({ ok: true, stage: 'ownerRejected' });
    expect(delivered.map((message) => message.subject)).toEqual([expect.stringContaining('δεν αποδέχτηκε την προσφορά σας')]);
  });

  it('🔴 ιδεμποτία: δεύτερη ίδια απόφαση ⇒ άρνηση του σταδίου, ΚΑΝΕΝΑ δεύτερο email', async () => {
    await toQuoted();
    await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved'), NOW);
    const again = await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved'), NOW);
    expect(again.ok && again.outcome === 'changed').toBe(false);
    expect(delivered).toHaveLength(1);
  });

  it('απόφαση εκτός `quoted` (μόνο `sent`, χωρίς τιμή) ⇒ άρνηση, ΚΑΝΕΝΑ email', async () => {
    await actOnOwnerDirectAssignment(db(), ACTOR, assignBody({ requireAccessCode: false }), NOW);
    deliverInvitationEmail.mockClear();
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved'), NOW)).toMatchObject({ ok: false });
    expect(deliverInvitationEmail).not.toHaveBeenCalled();
  });

  it('αναθεώρηση που ο ιδιώτης ΔΕΝ είδε ⇒ `terms-refused`, ΚΑΝΕΝΑ email', async () => {
    await toQuoted();
    expect(await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved', 2), NOW)).toEqual({ ok: false, refusal: 'terms-refused' });
    expect(delivered).toEqual([]);
  });

  it('🔒 προσφορά ΜΕ προκαταβολή σε σύνδεσμο ιδιώτη ⇒ άρνηση στη συναλλαγή, η ανάθεση μένει `sent` (κανένας πάροχος πληρωμής)', async () => {
    let text = '';
    deliverInvitationEmail.mockImplementation(async (d: { compose: (l: string) => Promise<{ text: string } | null> }) => {
      text = (await d.compose('el'))?.text ?? text;
      return 'accepted';
    });
    await actOnOwnerDirectAssignment(db(), ACTOR, assignBody({ requireAccessCode: false }), NOW);
    // Το token όπως θα το έβρισκε ο επαγγελματίας στο email — από το κείμενο που έφυγε, ποτέ από τη βάση.
    const token = decodeURIComponent(/#t=([^\s]+)/.exec(text)?.[1] ?? '');
    const answer: IssuanceLinkAnswerBody = {
      answer: 'quote', note: null, accessCode: null,
      terms: { ...QUOTE_TERMS, scope: [...QUOTE_TERMS.scope], advance: { amountMinor: 3_000, policy: 'flexible', inspectionValueMinor: 1_000 } },
    };
    expect(await answerIssuanceLink(db(), token, answer, NOW)).toMatchObject({ kind: 'refused', reason: 'answer-mismatch' });
    expect(fake.getAllDocs(COLLECTIONS.DOCUMENT_ISSUANCE_ASSIGNMENTS)[ASSIGNMENT_ID]).not.toHaveProperty('quote.terms');
  });

  // ── Φ3α (έλεγχος browser 2026-12-02): η επαφή αποκαλύπτεται με την πρόσληψη, και η ακύρωση ΔΕΝ είναι σιωπηλή ──

  it('αποδοχή ⇒ το email δίνει την ΕΠΙΒΕΒΑΙΩΜΕΝΗ διεύθυνση του ιδιώτη', async () => {
    await toQuoted();
    readVerifiedAccountEmail.mockClear();
    await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved'), NOW);
    expect(readVerifiedAccountEmail).toHaveBeenCalledWith(OWNER_UID);
    expect(delivered[0]?.html).toContain('owner@example.test');
  });

  it('απόρριψη ⇒ καμία διεύθυνση — ούτε καν διαβάζεται', async () => {
    await toQuoted();
    readVerifiedAccountEmail.mockClear();
    await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('rejected'), NOW);
    expect(readVerifiedAccountEmail).not.toHaveBeenCalled();
    expect(delivered[0]?.html).not.toContain('owner@example.test');
  });

  it('αποδοχή χωρίς επιβεβαιωμένη διεύθυνση ⇒ καμία διεύθυνση, και το email λέει την αλήθεια («θα επικοινωνήσει μαζί σας»)', async () => {
    await toQuoted();
    readVerifiedAccountEmail.mockResolvedValueOnce(null);
    await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved'), NOW);
    expect(delivered[0]?.html).not.toContain('owner@example.test');
    expect(delivered[0]?.html).toContain('θα επικοινωνήσει μαζί σας');
  });

  it('ακύρωση ΜΕΤΑ την αποδοχή ⇒ ΕΝΑ email «ακύρωσε την ανάθεση» μετά το commit, με τη διεύθυνση του ιδιώτη', async () => {
    await toQuoted();
    await actOnOwnerDirectAssignment(db(), ACTOR, decideBody('approved'), NOW);
    delivered = [];
    const result = await actOnOwnerDirectAssignment(db(), ACTOR, cancelBody('accepted'), NOW);
    expect(result).toMatchObject({ ok: true, outcome: 'changed', stage: 'cancelled', delivery: { recipient: 'accepted' } });
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toMatchObject({ kind: 'document-issuance-decision', inviteeEmail: PRO_EMAIL });
    expect(delivered[0]?.subject).toContain('Ιδιώτης Συνθετικός ακύρωσε την ανάθεση');
    expect(delivered[0]?.html).toContain('owner@example.test');
  });

  it('ακύρωση ΠΡΙΝ την αποδοχή (`quoted`) ⇒ email ακύρωσης ΧΩΡΙΣ διεύθυνση· επανάληψη ⇒ ΚΑΝΕΝΑ δεύτερο', async () => {
    await toQuoted();
    readVerifiedAccountEmail.mockClear();
    await actOnOwnerDirectAssignment(db(), ACTOR, cancelBody('quoted'), NOW);
    expect(readVerifiedAccountEmail).not.toHaveBeenCalled();
    expect(delivered.map((message) => message.subject)).toEqual([expect.stringContaining('ακύρωσε την ανάθεση')]);
    expect(delivered[0]?.html).not.toContain('owner@example.test');
    await actOnOwnerDirectAssignment(db(), ACTOR, cancelBody('quoted'), NOW);
    expect(delivered).toHaveLength(1);
  });
});

describe('ADR-945 Φ2β — ιστορικό σε ΔΥΟ καρτέλες (ADR-195)', () => {
  it('ανάθεση: ο επαγγελματίας γεννιέται στην καρτέλα του και παίρνει τα στάδια, με το ακίνητο· το ακίνητο τα παίρνει κι αυτό', async () => {
    await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW);
    const pro = rowsOf('owner_professional', PRO_ID);
    expect(pro[0]).toMatchObject({ action: 'created', userId: OWNER_UID });
    expect(pro[0]?.changes.map((change) => change.field)).toEqual(expect.arrayContaining(['name', 'email']));
    const proStages = pro.slice(1).map(stageOf);
    expect(proStages).toEqual([
      expect.objectContaining({ oldValue: null, newValue: 'proposed' }),
      expect.objectContaining({ oldValue: 'proposed', newValue: 'sent' }),
    ]);
    for (const row of pro.slice(1)) {
      expect(row).toMatchObject({ userId: OWNER_UID });
      expect(row.companyId).toBeUndefined();
      expect(row.changes).toContainEqual(expect.objectContaining({ field: 'issuanceProperty', oldValue: null, newValue: PROPERTY_ID }));
    }
    const property = rowsOf('owner_property', PROPERTY_ID).map(stageOf).filter(Boolean);
    expect(property).toEqual(proStages);
  });

  it('ακύρωση: «στάλθηκε → ακυρώθηκε» και στις δύο καρτέλες', async () => {
    await actOnOwnerDirectAssignment(db(), ACTOR, assignBody(), NOW);
    EntityAuditService.recordChange.mockClear();
    await actOnOwnerDirectAssignment(db(), ACTOR, cancelBody('sent'), NOW);
    const expected = expect.objectContaining({ oldValue: 'sent', newValue: 'cancelled' });
    expect(rowsOf('owner_professional', PRO_ID).map(stageOf)).toEqual([expected]);
    expect(rowsOf('owner_property', PROPERTY_ID).map(stageOf)).toEqual([expected]);
  });

  it('αντικατάσταση επαγγελματία: ο προηγούμενος παίρνει «στάδιο → —», ο νέος «— → στάδιο»', async () => {
    const write = (inviteeId: string, expectedStage: 'proposed' | null) => writeIssuanceAction(db(), {
      ledger: LEDGER, property: { id: PROPERTY_ID, scope: 'owner-property', name: 'Το σπίτι μου' },
      documentKind: PEA, latestIssuedOn: null, names: {}, nowIso: NOW.toISOString(),
      writer: { kind: 'owner', uid: OWNER_UID, name: null, expectedStage },
      action: { kind: 'propose', professional: { kind: 'invitee', inviteeId }, credential: { qualification: 'energy-inspector-registered', registryNumber: null } },
    });
    expect(await write('oprf_a', null)).toMatchObject({ ok: true, stage: 'proposed' });
    EntityAuditService.recordChange.mockClear();
    expect(await write('oprf_b', 'proposed')).toMatchObject({ ok: true, stage: 'proposed' });
    expect(rowsOf('owner_professional', 'oprf_a').map(stageOf)).toEqual([expect.objectContaining({ oldValue: 'proposed', newValue: null })]);
    expect(rowsOf('owner_professional', 'oprf_b').map(stageOf)).toEqual([expect.objectContaining({ oldValue: null, newValue: 'proposed' })]);
  });

  it('βιβλίο γραφείου ⇒ ΚΑΜΙΑ γραμμή επαγγελματία ιδιώτη, μόνο του ακινήτου', async () => {
    const written = await writeIssuanceAction(db(), {
      ledger: officeLedger('comp_alfa'), property: { id: 'prop_1', scope: 'property', name: 'Διαμέρισμα Α1' },
      documentKind: PEA, latestIssuedOn: null, names: {}, nowIso: NOW.toISOString(),
      writer: { kind: 'office', uid: 'user_1', name: null, expectedStage: null },
      action: { kind: 'propose', professional: { kind: 'contact', contactId: 'cont_pro' }, credential: { qualification: 'energy-inspector-registered', registryNumber: null } },
    });
    expect(written).toMatchObject({ ok: true, stage: 'proposed' });
    expect(auditRows().filter((row) => row.entityType === 'owner_professional')).toEqual([]);
    expect(auditRows().filter((row) => row.entityType === 'property')).toHaveLength(1);
  });
});
