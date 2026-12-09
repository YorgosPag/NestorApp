/**
 * @jest-environment node
 *
 * @fileoverview 🔴 **ΔΙΑΤΗΡΗΣΗ ΤΟΥ ΑΝΤΙΓΡΑΦΟΥ ΓΕΜΗ, ΣΤΟΝ ΔΙΣΚΟ** — ADR-841 §7 Α23.12 (GDPR άρθ. 5(1)(ε) · 5(2) · 17).
 * @related services/company-registry/company-registry-retention.service.ts
 *
 * Ρωτά **τον δίσκο** (FakeFirestore με αληθινή επανάληψη συναλλαγής) — ώστε το «στην ίδια συναλλαγή» να
 * είναι μετρημένο, όχι δηλωμένο:
 *   • Δ — ADR-964: ο αριθμός ζει στην ΕΠΑΦΗ· αλλαγή/σβήσιμο ⇒ διαγραφή + ΕΝΑ ίχνος · ίδιος αριθμός ⇒ τίποτα ·
 *     race · ιδεμποτία (κρίση από την ΤΡΕΧΟΥΣΑ κατάσταση)
 *   • Α — αίτημα διαγραφής: ίχνος · ιδεμποτές
 *   • Ν — «δεν υπάρχει» σβήνει ΜΟΝΟ το αντίγραφο του αριθμού που ρωτήθηκε
 *
 * ⚠️ Ο πλαστός ζει **μέσα** στο mock module (`jest.requireMock`), πρότυπο `firestore-accounting-repository.company-setup.test.ts`.
 */

jest.mock('@/lib/firebaseAdmin', () => {
  const { FakeFirestore: Fake } = jest.requireActual('@/test-utils/fake-firestore/fake-firestore');
  const fake = new Fake();
  return {
    fake,
    getAdminFirestore: () => fake,
    safeFirestoreOperation: async <T,>(op: (db: unknown) => Promise<T>, fallback?: T): Promise<T> => {
      try {
        return await op(fake);
      } catch (error) {
        if (fallback !== undefined) return fallback;
        throw error;
      }
    },
  };
});

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { REGISTRY_CHECKED_AT, registryRecord } from '@/lib/company/__fixtures__/registry-record-fixture';
import type { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import {
  COMPANY_PROFILE,
  givenCompanyContact,
  givenCompanyProfile,
  givenRegistryCheck,
} from '@/services/mandate/__tests__/showcase-legal-fixture';

import {
  eraseRegistryCopyOnRequest,
  forgetAbsentRegistryNumber,
  reconcileRegistryCopyWithIdentity,
} from '../company-registry-retention.service';

const { fake } = jest.requireMock('@/lib/firebaseAdmin') as { fake: FakeFirestore };
const adminDb = fake as unknown as AdminFirestore;

const COMPANY_ID = 'comp_retention_a';
const ACTOR = 'user_admin';
const OLD_NUMBER = COMPANY_PROFILE.gemiNumber;
const NEW_NUMBER = '999999999000';

/** ADR-964: ο αριθμός ΓΕΜΗ αλλάζει **στην επαφή της εταιρείας** — η Ρύθμιση δεν τον γράφει πια. */
function contactNumber(gemiNumber: string | null): void {
  givenCompanyContact(fake, COMPANY_ID, { gemiNumber });
}

const reconcile = () => reconcileRegistryCopyWithIdentity(adminDb, COMPANY_ID, ACTOR);

const copies = () => fake.all<{ record: { registrationNumber: string } }>(COLLECTIONS.COMPANY_REGISTRY_RECORDS);
const erasures = () =>
  fake
    .all<Record<string, unknown>>(COLLECTIONS.ACCOUNTING_AUDIT_LOG)
    .filter((entry) => entry.eventType === 'COMPANY_REGISTRY_COPY_ERASED');

beforeEach(() => {
  fake.reset();
  fake.interfere = null;
  givenCompanyProfile(fake, COMPANY_ID, { companyId: COMPANY_ID });
  givenCompanyContact(fake, COMPANY_ID);
  givenRegistryCheck(fake, COMPANY_ID);
});

describe('Δ — το αντίγραφο ακολουθεί τον ΤΡΕΧΟΝΤΑ αριθμό της επαφής (ADR-964)', () => {
  it('🔴 Δ1 — ο αριθμός της επαφής ΑΛΛΑΞΕ ⇒ το αντίγραφο του παλιού σβήνεται, με ΕΝΑ ίχνος στην ίδια δέσμευση', async () => {
    contactNumber(NEW_NUMBER);

    await expect(reconcile()).resolves.toBe('erased');

    expect(copies()).toHaveLength(0);
    expect(erasures()).toEqual([
      expect.objectContaining({
        entityType: 'company_profile',
        entityId: COMPANY_ID,
        companyId: COMPANY_ID,
        userId: ACTOR,
        metadata: { reason: 'profile-number-changed', registrationNumber: OLD_NUMBER, registryCheckedAt: REGISTRY_CHECKED_AT },
      }),
    ]);
  });

  it('🔴 Δ2 — ο αριθμός ΣΒΗΣΤΗΚΕ από την επαφή ⇒ το αντίγραφο σβήνεται', async () => {
    contactNumber(null);

    await expect(reconcile()).resolves.toBe('erased');

    expect(copies()).toHaveLength(0);
    expect(erasures()).toHaveLength(1);
  });

  it('🔑 Δ3 — ΘΕΤΙΚΟΣ ΜΑΡΤΥΡΑΣ: ίδιος αριθμός ⇒ το αντίγραφο ΜΕΝΕΙ, ΚΑΜΙΑ γραφή', async () => {
    await expect(reconcile()).resolves.toBe('already-absent');

    expect(copies()).toHaveLength(1);
    expect(erasures()).toHaveLength(0);
    expect(fake.writes).toBe(0);
  });

  it('🔴 Δ4 — RACE: επαλήθευση του ΝΕΟΥ αριθμού γράφει ανάμεσα σε ανάγνωση και δέσμευση ⇒ ξανατρέχει, το ΝΕΟ αντίγραφο ΕΠΙΖΕΙ', async () => {
    contactNumber(NEW_NUMBER);
    fake.interfere = () => givenRegistryCheck(fake, COMPANY_ID, registryRecord({ registrationNumber: NEW_NUMBER }));

    await expect(reconcile()).resolves.toBe('already-absent');

    expect(copies().map((copy) => copy.record.registrationNumber)).toEqual([NEW_NUMBER]);
    expect(erasures()).toHaveLength(0);
  });

  it('🔑 Δ5 — ΙΔΕΜΠΟΤΙΑ: δεύτερη κλήση (π.χ. επανάληψη ειδοποίησης) ⇒ `already-absent`, κανένα δεύτερο ίχνος', async () => {
    contactNumber(NEW_NUMBER);

    await reconcile();
    const writesAfterFirst = fake.writes;
    await expect(reconcile()).resolves.toBe('already-absent');

    expect(fake.writes).toBe(writesAfterFirst);
    expect(erasures()).toHaveLength(1);
  });

  it('🔴 Δ6 — χαλασμένο αντίγραφο (δεν αφορά κανέναν αριθμό) ⇒ σβήνεται, ίχνος χωρίς αριθμό', async () => {
    fake.seed(COLLECTIONS.COMPANY_REGISTRY_RECORDS, COMPANY_ID, { companyId: COMPANY_ID, checkedAt: 'x', record: {} });

    await expect(reconcile()).resolves.toBe('erased');

    expect(copies()).toHaveLength(0);
    expect(erasures()).toEqual([
      expect.objectContaining({ metadata: expect.objectContaining({ registrationNumber: null, registryCheckedAt: null }) }),
    ]);
  });

  it('🔑 Δ7 — η επαφή είναι η αλήθεια: παλιός αριθμός στο αντίγραφο της Ρύθμισης ΔΕΝ «σώζει» το αντίγραφο ΓΕΜΗ', async () => {
    givenCompanyProfile(fake, COMPANY_ID, { companyId: COMPANY_ID, gemiNumber: OLD_NUMBER });
    contactNumber(NEW_NUMBER);

    await expect(reconcile()).resolves.toBe('erased');
  });
});

describe('Α — αίτημα διαγραφής του κατόχου (άρθ. 17 · 21)', () => {
  it('🔴 Α1 — σβήνει με ίχνος · δεύτερο αίτημα ⇒ `already-absent`, ΚΑΝΕΝΑ δεύτερο ίχνος (ιδεμποτές)', async () => {
    await expect(eraseRegistryCopyOnRequest(adminDb, COMPANY_ID, ACTOR)).resolves.toBe('erased');
    await expect(eraseRegistryCopyOnRequest(adminDb, COMPANY_ID, ACTOR)).resolves.toBe('already-absent');

    expect(copies()).toHaveLength(0);
    expect(erasures()).toEqual([
      expect.objectContaining({ userId: ACTOR, metadata: expect.objectContaining({ reason: 'erasure-request' }) }),
    ]);
  });

  it('🔑 Α2 — ΘΕΤΙΚΟΣ ΜΑΡΤΥΡΑΣ: τίποτα αποθηκευμένο ⇒ `already-absent` και ΚΑΜΙΑ γραφή', async () => {
    fake.reset();
    await expect(eraseRegistryCopyOnRequest(adminDb, COMPANY_ID, ACTOR)).resolves.toBe('already-absent');
    expect(fake.writes).toBe(0);
  });
});

describe('Ν — «δεν υπάρχει» σβήνει ΜΟΝΟ τον αριθμό που ρωτήθηκε', () => {
  it('🔴 Ν1 — αργή απάντηση για τον ΠΑΛΙΟ αριθμό ενώ κρατάμε αντίγραφο του ΝΕΟΥ ⇒ το νέο ΕΠΙΖΕΙ', async () => {
    givenRegistryCheck(fake, COMPANY_ID, registryRecord({ registrationNumber: NEW_NUMBER }));

    await forgetAbsentRegistryNumber(adminDb, COMPANY_ID, OLD_NUMBER, ACTOR);

    expect(copies()).toHaveLength(1);
    expect(erasures()).toHaveLength(0);
  });

  it('🔑 Ν2 — ΘΕΤΙΚΟΣ ΜΑΡΤΥΡΑΣ: «δεν υπάρχει» για τον αριθμό του αντιγράφου ⇒ σβήνεται, αιτία `not-in-registry`', async () => {
    await forgetAbsentRegistryNumber(adminDb, COMPANY_ID, OLD_NUMBER, ACTOR);

    expect(copies()).toHaveLength(0);
    expect(erasures()).toEqual([expect.objectContaining({ metadata: expect.objectContaining({ reason: 'not-in-registry' }) })]);
  });
});
