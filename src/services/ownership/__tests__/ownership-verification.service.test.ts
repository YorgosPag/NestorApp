/**
 * @jest-environment node
 *
 * ADR-900 §3.8 — άγκυρα του ΕΝΟΣ γραφέα επαλήθευσης κατοχής, πάνω στο fake Firestore.
 *
 * Υ1 ευτυχής δρόμος ⇒ verified + κλειδαριές · Υ2 ο ίδιος ΚΑΕΚ σε ΔΕΥΤΕΡΟ λογαριασμό ⇒ ουρά, όχι δεύτερος κάτοχος ·
 * Υ3 ξένη αγγελία ⇒ not-your-property · Υ4 ελλιπής ταυτότητα ⇒ identity-incomplete · Υ5 εκδότης μη
 * επιβεβαιωμένος ⇒ ουρά (το σημερινό μητρώο) · Υ6 ο αναγνώστης βλέπει ΜΟΝΟ τον κάτοχο της απόδειξης ·
 * Υ7 ο ΑΦΜ δεν γράφεται ποτέ καθαρός.
 * Τα πρόσωπα και οι ΑΦΜ είναι συνθετικά.
 */
import {
  asAdmin, deps, KAEK, linkedWorld, NOW, OWNER_B_LINE, OWNER_LINE, seedAccount, submit, TAX_A, TRUSTED_SEAL, units, world,
} from './ownership-world.fixture';
import { decideOwnershipReview } from '../ownership-verification-review.service';
import { isVerifiedOwner } from '../verified-ownership.reader';
import { readOwnershipEligibility, submitOwnershipVerification } from '../ownership-verification.service';
import { createHash } from 'crypto';

jest.mock('server-only', () => ({}));
jest.mock('@/server/notifications/notification-orchestrator', () => ({
  dispatchNotification: jest.fn(async () => ({ success: true })),
}));
jest.mock('@/services/entity-audit.service', () => ({ EntityAuditService: { recordChange: jest.fn(async () => 'audit') } }));
// ADR-900 §3.8.2 — η υποβολή κλειδώνει τα bytes του ΠΚΑ· κανένα πραγματικό GCS στις άγκυρες.
jest.mock('@/server/files/file-record-bucket', () => jest.requireActual('./ownership-bytes-bucket.fixture').fakeFileRecordBucketModule);
jest.mock('@/config/trust/pdf-seal-trust', () => ({
  ...jest.requireActual('@/config/trust/pdf-seal-trust'),
  // Το μητρώο είναι κενό μέχρι το πρώτο πραγματικό ΠΚΑ· εδώ προσομοιώνεται η μέρα που θα γεμίσει.
  isExpectedSigner: (_kind: string, id: string | null) => id === 'VATEL-KTIMATOLOGIO-TEST',
}));

describe('Υ1 — ευτυχής δρόμος', () => {
  it('σφραγίδα επιβεβαιωμένη + ίδιος ΑΦΜ + ίδιο όνομα ⇒ verified, και οι δύο κλειδαριές γράφονται', async () => {
    const fake = world();
    const outcome = await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    expect(outcome).toMatchObject({ kind: 'judged', view: { status: 'verified', reasons: [], kaek: KAEK } });
    expect(Object.keys(fake.getAllDocs('ownership_kaek_claims'))).toHaveLength(1);
    expect(Object.keys(fake.getAllDocs('tax_identity_claims'))).toHaveLength(1);
  });
});

describe('Υ2 — ένας ΚΑΕΚ = ένας επαληθευμένος λογαριασμός', () => {
  it('🔴 ο ίδιος ΚΑΕΚ από δεύτερο λογαριασμό ⇒ pending-review [kaek-claimed-elsewhere], ΟΧΙ δεύτερος κάτοχος', async () => {
    const fake = world();
    await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    const second = await submit(fake, 'user-2', 'ownp_b', deps(TRUSTED_SEAL, OWNER_B_LINE));
    expect(second).toMatchObject({ kind: 'judged', view: { status: 'pending-review', reasons: ['kaek-claimed-elsewhere'] } });
    expect(Object.values(fake.getAllDocs('ownership_kaek_claims'))[0]).toMatchObject({ uid: 'user-1' });
  });
});

describe('Υ3 / Υ4 — αρνήσεις πριν από κάθε ανάγνωση αρχείου', () => {
  it('ξένη αγγελία ⇒ not-your-property', async () => {
    expect(await submit(world(), 'user-2', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE))).toEqual({
      kind: 'refused',
      reason: 'not-your-property',
    });
  });

  it('λογαριασμός χωρίς ΑΦΜ ⇒ identity-incomplete', async () => {
    const fake = world();
    seedAccount(fake, 'user-1', 'Κωνσταντίνος', 'Παπαδόπουλος', '');
    expect(await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE))).toEqual({
      kind: 'refused',
      reason: 'identity-incomplete',
    });
  });
});

describe('Υ5 — εκδότης μη επιβεβαιωμένος (το σημερινό, κενό μητρώο)', () => {
  it('γνήσια σφραγίδα, άγνωστος φορέας ⇒ ουρά, καμία κλειδαριά', async () => {
    const fake = world();
    const outcome = await submit(fake, 'user-1', 'ownp_a', deps({ ...TRUSTED_SEAL, chainTrusted: false }, OWNER_LINE));
    expect(outcome).toMatchObject({ view: { status: 'pending-review', reasons: ['issuer-unconfirmed'] } });
    expect(fake.getAllDocs('ownership_kaek_claims')).toEqual({});
  });
});

describe('Υ6 — ο ΕΝΑΣ αναγνώστης', () => {
  it('επαληθευμένος μόνο για τον κάτοχο της απόδειξης, ΟΧΙ για άλλον uid στην ίδια αγγελία', async () => {
    const fake = world();
    await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    expect(await isVerifiedOwner(asAdmin(fake), 'ownp_a', 'user-1')).toBe(true);
    expect(await isVerifiedOwner(asAdmin(fake), 'ownp_a', 'user-2')).toBe(false);
  });
});

describe('Υ7 — ελαχιστοποίηση', () => {
  it('🔒 ο ΑΦΜ δεν εμφανίζεται καθαρός σε ΚΑΝΕΝΑ γραμμένο έγγραφο', async () => {
    const fake = world();
    await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    const written = JSON.stringify([
      fake.getAllDocs('ownership_verifications'),
      fake.getAllDocs('ownership_kaek_claims'),
      fake.getAllDocs('tax_identity_claims'),
    ]);
    expect(written).not.toContain(TAX_A);
    expect(written).toContain('"last3":"709"');
  });
});

// ── Υ8 — η ΔΗΜΟΣΙΑ ΜΟΝΑΔΑ (ADR-900 §8 #2, 2β.4 · απόφαση Ε1) ─────────────────────────────────────────────
describe('Υ8 — η δημόσια μονάδα γεννιέται ΜΟΝΟ από επαληθευμένο ΚΑΕΚ, μέσα στη συναλλαγή του κριτή', () => {
  it('verified + δεσμός κτιρίου ⇒ ΜΙΑ `punit_*` με κτίριο + στάθμη (declared) + Κτηματολόγιο', async () => {
    const fake = linkedWorld();
    await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    const [[id, unit]] = Object.entries(units(fake));
    expect(id).toMatch(/^punit_/);
    expect(unit).toMatchObject({
      landId: 'land_1',
      buildingId: 'pbld_1',
      level: { value: { number: 3, kind: 'standard' }, source: 'declared', attestedAt: NOW },
      existence: { source: 'cadastre', firstAttestedAt: NOW, lastAttestedAt: NOW },
      status: 'approved',
    });
  });

  it('🔒 ΚΑΝΕΝΑ στοιχείο κατόχου, ΚΑΕΚ ή πόρτας — ούτε στο σώμα, ούτε στο id (Ε2 · §14.4 κανόνας 4)', async () => {
    const fake = linkedWorld();
    await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    const written = JSON.stringify(Object.entries(units(fake)));
    for (const secret of ['050681726003', 'user-1', 'ownp_a', 'ovr_', 'Β2', TAX_A, 'Παπαδόπουλος']) {
      expect(written).not.toContain(secret);
    }
    expect(Object.keys(Object.values(units(fake))[0] as object).sort()).toEqual(
      ['buildingId', 'createdAt', 'existence', 'id', 'landId', 'level', 'status', 'updatedAt'],
    );
  });

  it('καμία ψευδο-μονάδα: χωρίς κτίριο ⇒ τίποτα · χωρίς επαλήθευση (ουρά) ⇒ τίποτα', async () => {
    const landOnly = linkedWorld(null);
    await submit(landOnly, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    expect(units(landOnly)).toEqual({});

    const pending = linkedWorld();
    await submit(pending, 'user-1', 'ownp_a', deps({ ...TRUSTED_SEAL, chainTrusted: false }, OWNER_LINE));
    expect(units(pending)).toEqual({});
  });

  it('🔑 κύκλος UPRN: νέος κάτοχος (ουρά → έγκριση ⇒ superseded) = ΙΔΙΑ μονάδα· η ισόβαθμη δήλωση ΔΕΝ αλλάζει τη στάθμη', async () => {
    const fake = linkedWorld();
    await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE));
    const second = await submit(fake, 'user-2', 'ownp_b', deps(TRUSTED_SEAL, OWNER_B_LINE));
    const pendingId = second.kind === 'judged' ? second.view.id : '';
    const LATER = '2026-10-05T09:00:00.000Z';
    await decideOwnershipReview(asAdmin(fake), {
      verificationId: pendingId, reviewerUid: 'admin-1', decision: 'approve', note: null, nowIso: LATER,
    });

    const all = Object.values(units(fake));
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      level: { value: { number: 3 }, source: 'declared', attestedAt: NOW },
      existence: { firstAttestedAt: NOW, lastAttestedAt: LATER },
      status: 'approved',
    });
  });
});

// ── Υ9 — ΕΝΑ ΠΚΑ = ΕΝΑ ΑΡΧΕΙΟ (ADR-900 §3.8.3) ───────────────────────────────────────────────────────────────
describe('Υ9 — ο διακομιστής ΔΕΝ εμπιστεύεται το αποτύπωμα του πελάτη', () => {
  const PKA_SHA256 = createHash('sha256').update(Buffer.from('%PDF-synthetic')).digest('hex');
  const submitWith = (fake: ReturnType<typeof world>, sha256: string | null) =>
    submitOwnershipVerification(asAdmin(fake), { uid: 'user-1', ownerPropertyId: 'ownp_a', fileId: 'file_ownp_a', sha256 }, deps(TRUSTED_SEAL, OWNER_LINE));

  it('🔴 αποτύπωμα ΑΛΛΩΝ bytes ⇒ evidence-mismatch, και ΚΑΜΙΑ κρίση / κλειδαριά γράφεται', async () => {
    const fake = world();
    expect(await submitWith(fake, 'f'.repeat(64))).toEqual({ kind: 'refused', reason: 'evidence-mismatch' });
    expect(fake.getAllDocs('ownership_verifications')).toEqual({});
    expect(fake.getAllDocs('ownership_kaek_claims')).toEqual({});
  });

  it('αποτύπωμα των ΙΔΙΩΝ bytes ⇒ κανονική κρίση', async () => {
    expect(await submitWith(world(), PKA_SHA256)).toMatchObject({ kind: 'judged', view: { status: 'verified' } });
  });

  it('παλιός πελάτης χωρίς αποτύπωμα ⇒ κανονική κρίση (ο έλεγχος είναι πρόσθετος, όχι σπάσιμο)', async () => {
    expect(await submitWith(world(), null)).toMatchObject({ kind: 'judged', view: { status: 'verified' } });
  });
});

describe('Υ10 — επιλεξιμότητα: ο ΙΔΙΟΣ αναγνώστης ταυτότητας με την υποβολή', () => {
  it('πλήρες προφίλ ⇒ complete', async () => {
    expect(await readOwnershipEligibility(asAdmin(world()), 'user-1')).toEqual({ identity: 'complete' });
  });

  it('🔴 χωρίς ΑΦΜ ⇒ incomplete — η οθόνη δεν ζητά ΠΚΑ που η υποβολή θα απέρριπτε', async () => {
    const fake = world();
    seedAccount(fake, 'user-1', 'Κωνσταντίνος', 'Παπαδόπουλος', '');
    expect(await readOwnershipEligibility(asAdmin(fake), 'user-1')).toEqual({ identity: 'incomplete' });
    expect(await submit(fake, 'user-1', 'ownp_a', deps(TRUSTED_SEAL, OWNER_LINE))).toMatchObject({ reason: 'identity-incomplete' });
  });
});
