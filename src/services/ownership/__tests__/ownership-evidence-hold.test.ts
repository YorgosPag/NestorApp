/**
 * @jest-environment node
 *
 * ADR-900 §3.8.2 — πιστοποιητικό σε έλεγχο: **ορατό, αποσύρσιμο, δεσμευμένο**, πάνω στο fake Firestore (που αρνείται
 * ανάγνωση μετά από εγγραφή μέσα σε συναλλαγή — άρα κάθε άγκυρα εδώ ελέγχει και τη σειρά «αναγνώσεις πρώτα»).
 *
 * Δ1 υποβολή ⇒ το ΠΚΑ δεσμεύεται (βάση + bytes) · η προβολή λέει ποιο αρχείο · Δ2 δεύτερη υποβολή σε εκκρεμότητα ⇒
 * `request-pending`, μία αίτηση · Δ3 απόσυρση ⇒ `withdrawn` + λύση δέσμευσης + νέα υποβολή επιτρέπεται · Δ4 οι πόρτες
 * της απόσυρσης · Δ5 κούρσα με την ουρά · Δ6 απόρριψη λύνει, έγκριση κρατά · Δ7 ανάκληση λύνει · Δ8 `superseded` λύνει
 * το ΔΙΚΟ της ΠΚΑ, όχι το νέο · Δ9 ο κάδος αρνείται `in-use-as-proof` όσο κρατά, ποτέ για σιωπηλή διατήρηση ·
 * Δ10 καμία ειδοποίηση για απόσυρση. Τα πρόσωπα και οι ΑΦΜ είναι συνθετικά.
 */
import { asAdmin, deps, OWNER_B_LINE, OWNER_LINE, submit, TRUSTED_SEAL, world } from './ownership-world.fixture';
import { heldBytes } from './ownership-bytes-bucket.fixture';
import type { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { fileTrashBlockOf, visibleProofKindOf } from '@/lib/files/file-hold';
import { judgeFileTrash, writePersonalFileTrashState, type FileTrashActor } from '@/services/file-record/file-trash.service';
import { ownershipDecisionWording } from '../ownership-decision-notifier.service';
import { decideOwnershipReview } from '../ownership-verification-review.service';
import { revokeOwnershipVerification, withdrawOwnershipVerification } from '../ownership-verification-revoke.service';
import type { OwnershipVerification } from '@/types/ownership-verification';

jest.mock('server-only', () => ({}));
jest.mock('@/server/notifications/notification-orchestrator', () => ({
  dispatchNotification: jest.fn(async () => ({ success: true })),
}));
jest.mock('@/services/entity-audit.service', () => ({ EntityAuditService: { recordChange: jest.fn(async () => 'audit') } }));
jest.mock('@/server/files/file-record-bucket', () => jest.requireActual('./ownership-bytes-bucket.fixture').fakeFileRecordBucketModule);
jest.mock('@/config/trust/pdf-seal-trust', () => ({
  ...jest.requireActual('@/config/trust/pdf-seal-trust'),
  isExpectedSigner: (_kind: string, id: string | null) => id === 'VATEL-KTIMATOLOGIO-TEST',
}));

const LATER = '2026-10-05T09:00:00.000Z';
/** Γνήσια σφραγίδα, άγνωστος φορέας ⇒ `pending-review` [issuer-unconfirmed]. */
const UNCONFIRMED_SEAL = { ...TRUSTED_SEAL, chainTrusted: false };

const fileOf = (fake: FakeFirestore, ownerPropertyId: string) =>
  fake.getAllDocs('files_personal')[`file_${ownerPropertyId}`] as { preservedFor?: string[] };
const verifications = (fake: FakeFirestore) => Object.values(fake.getAllDocs('ownership_verifications')) as OwnershipVerification[];
const onlyId = (outcome: Awaited<ReturnType<typeof submit>>) => (outcome.kind === 'judged' ? outcome.view.id : '');

async function pendingWorld(): Promise<{ fake: FakeFirestore; id: string }> {
  const fake = world();
  const outcome = await submit(fake, 'user-1', 'ownp_a', deps(UNCONFIRMED_SEAL, OWNER_LINE));
  return { fake, id: onlyId(outcome) };
}

const withdraw = (fake: FakeFirestore, verificationId: string, uid = 'user-1') =>
  withdrawOwnershipVerification(asAdmin(fake), { verificationId, uid, nowIso: LATER });

const decide = (fake: FakeFirestore, verificationId: string, decision: 'approve' | 'reject') =>
  decideOwnershipReview(asAdmin(fake), { verificationId, reviewerUid: 'admin-1', decision, note: null, nowIso: LATER });

beforeEach(() => heldBytes.clear());

describe('Δ1 — η υποβολή δεσμεύει το ΠΚΑ και λέει ποιο είναι', () => {
  it('🔒 `ovr_*` στο `preservedFor` + bytes κλειδωμένα · η προβολή φέρει fileId + όνομα από τον φάκελο', async () => {
    const fake = world();
    fake.seed('files_personal', 'file_ownp_a', { ...fileOf(fake, 'ownp_a'), displayName: 'ΠΚΑ Νικομηδείας.pdf' });
    const outcome = await submit(fake, 'user-1', 'ownp_a', deps(UNCONFIRMED_SEAL, OWNER_LINE));
    expect(outcome).toMatchObject({
      kind: 'judged',
      view: { status: 'pending-review', evidence: { fileId: 'file_ownp_a', displayName: 'ΠΚΑ Νικομηδείας.pdf' } },
    });
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([onlyId(outcome)]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(true);
  });

  it('αρχείο χωρίς όνομα ⇒ `displayName: null` (η κάρτα λέει μόνο την ημερομηνία)', async () => {
    const outcome = await submit(world(), 'user-1', 'ownp_a', deps(UNCONFIRMED_SEAL, OWNER_LINE));
    expect(outcome).toMatchObject({ view: { evidence: { fileId: 'file_ownp_a', displayName: null } } });
  });
});

describe('Δ2 — ΜΙΑ ενεργή αίτηση, στον διακομιστή', () => {
  it('🔴 δεύτερη υποβολή όσο εκκρεμεί ⇒ `request-pending`, καμία δεύτερη εγγραφή, η δέσμευση της πρώτης μένει', async () => {
    const { fake, id } = await pendingWorld();
    const second = await submit(fake, 'user-1', 'ownp_a', deps(UNCONFIRMED_SEAL, OWNER_LINE));
    expect(second).toEqual({ kind: 'refused', reason: 'request-pending' });
    expect(verifications(fake)).toHaveLength(1);
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([id]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(true);
  });
});

describe('Δ3 — απόσυρση → νέα υποβολή', () => {
  it('`withdrawn` + λύση δέσμευσης (βάση ΚΑΙ bytes) · νέα υποβολή επιτρέπεται και ξαναδεσμεύει', async () => {
    const { fake, id } = await pendingWorld();
    expect(await withdraw(fake, id)).toEqual({ kind: 'withdrawn' });
    expect(verifications(fake)[0]).toMatchObject({ status: 'withdrawn', decidedAt: LATER, decidedBy: 'user-1' });
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(false);

    const again = await submit(fake, 'user-1', 'ownp_a', deps(UNCONFIRMED_SEAL, OWNER_LINE));
    expect(again).toMatchObject({ kind: 'judged', view: { status: 'pending-review' } });
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([onlyId(again)]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(true);
  });
});

describe('Δ4 — οι πόρτες της απόσυρσης', () => {
  it('🔒 ξένη αίτηση ⇒ `not-found` (δεν μαρτυρά ύπαρξη) · τίποτα δεν αλλάζει', async () => {
    const { fake, id } = await pendingWorld();
    expect(await withdraw(fake, id, 'user-2')).toEqual({ kind: 'refused', reason: 'not-found' });
    expect(verifications(fake)[0]).toMatchObject({ status: 'pending-review' });
  });

  it('επαληθευμένη ⇒ `not-withdrawable` (αυτή αποδεσμεύεται, δεν αποσύρεται) · ανύπαρκτη ⇒ `not-found`', async () => {
    const fake = world();
    const verified = await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    expect(await withdraw(fake, onlyId(verified))).toEqual({ kind: 'refused', reason: 'not-withdrawable' });
    expect(await withdraw(fake, 'ovr_missing')).toEqual({ kind: 'refused', reason: 'not-found' });
  });
});

describe('Δ5 — κούρσα απόσυρσης και ουράς', () => {
  it('🔴 αποσυρμένη ⇒ η ουρά αρνείται `not-pending` · κριμένη ⇒ η απόσυρση αρνείται `not-withdrawable`', async () => {
    const first = await pendingWorld();
    await withdraw(first.fake, first.id);
    expect(await decide(first.fake, first.id, 'approve')).toEqual({ kind: 'refused', reason: 'not-pending' });

    const second = await pendingWorld();
    await decide(second.fake, second.id, 'reject');
    expect(await withdraw(second.fake, second.id)).toEqual({ kind: 'refused', reason: 'not-withdrawable' });
  });
});

describe('Δ6 / Δ7 — η κρίση του ανθρώπου και η ανάκληση', () => {
  it('απόρριψη ⇒ λύση · έγκριση ⇒ η δέσμευση ΜΕΝΕΙ (ιδεμπότητα, μία εγγραφή)', async () => {
    const rejected = await pendingWorld();
    await decide(rejected.fake, rejected.id, 'reject');
    expect(fileOf(rejected.fake, 'ownp_a').preservedFor).toEqual([]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(false);

    const approved = await pendingWorld();
    await decide(approved.fake, approved.id, 'approve');
    expect(fileOf(approved.fake, 'ownp_a').preservedFor).toEqual([approved.id]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(true);
  });

  it('έγκριση παλιάς εκκρεμούς ΧΩΡΙΣ δέσμευση (πριν από το §3.8.2) ⇒ τη δεσμεύει', async () => {
    const { fake, id } = await pendingWorld();
    fake.seed('files_personal', 'file_ownp_a', { ...fileOf(fake, 'ownp_a'), preservedFor: [] });
    await decide(fake, id, 'approve');
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([id]);
  });

  it('ανάκληση (και αποδέσμευση από τον ίδιο) ⇒ λύση', async () => {
    const fake = world();
    const verified = await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    await revokeOwnershipVerification(asAdmin(fake), {
      verificationId: onlyId(verified), actor: { kind: 'owner', uid: 'user-1' }, reason: 'owner-request', note: null, nowIso: LATER,
    });
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(false);
  });
});

describe('Δ8 — αλλαγή χεριών', () => {
  it('🔴 η `superseded` αφήνει το ΔΙΚΟ της ΠΚΑ· το ΠΚΑ του νέου κατόχου μένει δεσμευμένο', async () => {
    const fake = world();
    const firstOwner = await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    const claim = await submit(fake, 'user-2', 'ownp_b', deps(TRUSTED_SEAL, OWNER_B_LINE));
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([onlyId(firstOwner)]);

    await decide(fake, onlyId(claim), 'approve');
    expect(verifications(fake).find((record) => record.uid === 'user-1')).toMatchObject({ status: 'superseded' });
    expect(fileOf(fake, 'ownp_a').preservedFor).toEqual([]);
    expect(fileOf(fake, 'ownp_b').preservedFor).toEqual([onlyId(claim)]);
    expect(heldBytes.get('x/ownp_a.pdf')).toBe(false);
    expect(heldBytes.get('x/ownp_b.pdf')).toBe(true);
  });
});

describe('Δ9 — ο κάδος: ρητή άρνηση με λόγο όσο το ΠΚΑ αποδεικνύει', () => {
  it('ο ΕΝΑΣ κριτής: `ovr_*` ⇒ `in-use-as-proof` · σιωπηλή (`phdl_*`) ⇒ τίποτα · record προηγείται', () => {
    expect(visibleProofKindOf({ preservedFor: ['phdl_1', 'ovr_1'] })).toBe('ownership-verification');
    expect(fileTrashBlockOf({ preservedFor: ['ovr_1'], userId: 'user-1' })).toBe('in-use-as-proof');
    expect(fileTrashBlockOf({ preservedFor: ['phdl_1'], userId: 'user-1' })).toBeNull();
    expect(fileTrashBlockOf({ preservedFor: 'ovr_1', userId: 'user-1' })).toBeNull();
    expect(fileTrashBlockOf({ hold: 'record', preservedFor: ['ovr_1'], companyId: 'c' })).toBe('record');
  });

  it('🔴 ο ΠΡΟΣΩΠΙΚΟΣ κάδος αρνείται `in-use-as-proof` πριν από κάθε εγγραφή · μετά την απόσυρση ο κριτής σωπαίνει', async () => {
    const { fake, id } = await pendingWorld();
    const data = fileOf(fake, 'ownp_a') as Record<string, unknown>;
    const ref = fake.collection('files_personal').doc('file_ownp_a') as unknown as Parameters<typeof writePersonalFileTrashState>[0]['ref'];
    expect(await writePersonalFileTrashState({ fileId: 'file_ownp_a', ref, data, action: 'trash', uid: 'user-1' }))
      .toEqual({ kind: 'refused', why: 'in-use-as-proof', proofKind: 'ownership-verification' });

    await withdraw(fake, id);
    expect(visibleProofKindOf(fileOf(fake, 'ownp_a'))).toBeNull();
  });

  it('ο εταιρικός κριτής λέει τον ΙΔΙΟ λόγο (ένα λεξιλόγιο, ένας κριτής)', () => {
    const actor = { uid: 'user-1', capability: {} } as unknown as FileTrashActor;
    expect(judgeFileTrash('trash', { createdBy: 'user-1', preservedFor: ['ovr_1'], status: 'ready' }, actor)).toBe('in-use-as-proof');
    expect(judgeFileTrash('restore', { createdBy: 'user-1', preservedFor: ['ovr_1'] }, actor)).toBeNull();
  });
});

describe('Δ10 — η απόσυρση είναι πράξη του ίδιου', () => {
  it('καμία ειδοποίηση: η διατύπωση είναι `null` όπως στο `pending-review`', () => {
    expect(ownershipDecisionWording({ status: 'withdrawn', revocationReason: null })).toBeNull();
    expect(ownershipDecisionWording({ status: 'pending-review', revocationReason: null })).toBeNull();
  });
});
