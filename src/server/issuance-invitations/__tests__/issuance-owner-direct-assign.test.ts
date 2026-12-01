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

/* eslint-disable @typescript-eslint/no-require-imports */
const { deliverInvitationEmail } = require('@/server/invitations/invitation-notice') as { deliverInvitationEmail: jest.Mock };
const { EntityAuditService } = require('@/services/entity-audit.service') as { EntityAuditService: { recordChange: jest.Mock } };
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

const cancelBody = (expectedStage: 'sent'): OwnerDirectAssignmentBody => ({ action: 'cancel', propertyId: PROPERTY_ID, documentKind: PEA, expectedStage });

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
