/**
 * @jest-environment node
 *
 * **Η αποθήκευση της απάντησης του ΓΕΜΗ για μια επαφή** (ADR-948 §8 Βήμα 4) — πάνω στο ψεύτικο Firestore, με τον
 * αληθινό φύλακα ιδιοκτησίας και τον αληθινό αναγνώστη ερωτήματος.
 *
 * 🔴 ADR-742 §7terdecies — το `recordContactRegistryCheck` ρωτά `isPayloadOwnedByCompany` μέσα στη συναλλαγή. Η σουίτα
 * του `verifyContactRegistry` δουλεύει με ψεύτικα deps και **δεν φτάνει ποτέ** στον φύλακα· χωρίς αυτήν, ο φύλακας
 * γυρισμένος σε σκέτο `===` θα έγραφε έλεγχο ΓΕΜΗ σε επαφή με κενό `companyId` και καμία σουίτα δεν θα κοκκίνιζε.
 */

jest.mock('server-only', () => ({}));

/* eslint-disable import/first -- τα mocks πρέπει να δηλωθούν πριν φορτωθούν οι μονάδες */
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { registryRecord } from '@/lib/company/__fixtures__/registry-record-fixture';
import { describeOwnershipCallSites, withOwner } from '@/lib/auth/__tests__/_harness/ownership-callsite-contract';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { recordContactRegistryCheck } from '../contact-registry-check-record.service';
/* eslint-enable import/first */

const CONTACT_ID = 'cont_registry_probe';
const GEMI = '123456789000';

/** Επαφή-εταιρεία που ρωτά ΑΚΟΜΗ με τον ίδιο Αρ. ΓΕΜΗ — ώστε μόνο ο φύλακας ιδιοκτησίας να κρίνει. */
const CONTACT_BASE = { type: 'company', companyName: 'ΠΑΓΩΝΗΣ ΑΕ', gemiNumber: GEMI, vatNumber: '123456783' };

let fake: FakeFirestore;
beforeEach(() => { fake = new FakeFirestore(); });

const record = (companyId: string) =>
  recordContactRegistryCheck(
    fake as unknown as Firestore,
    {
      contactRef: fake.collection(COLLECTIONS.CONTACTS).doc(CONTACT_ID) as unknown as DocumentReference,
      companyId,
      contactId: CONTACT_ID,
      query: { kind: 'gemi-number', registrationNumber: GEMI },
      checkedAt: '2026-11-29T10:00:00.000Z',
      checkedBy: 'uid_checker',
    },
    registryRecord({ legalForm: { id: '1', label: 'ΑΕ' } }),
  );

describe('recordContactRegistryCheck', () => {
  it('γράφει τον έλεγχο μόνο όταν η επαφή ρωτά ακόμη το ίδιο', async () => {
    fake.seed(COLLECTIONS.CONTACTS, CONTACT_ID, { ...CONTACT_BASE, companyId: 'comp_a', gemiNumber: '999999999000' });
    await expect(record('comp_a')).resolves.toBeNull();
    expect(fake.writes).toBe(0);
  });
});

describeOwnershipCallSites('recordContactRegistryCheck — ιδιοκτησία επαφής (ADR-742 · ADR-948)', [
  {
    file: 'services/contact-registry/contact-registry-check-record.service.ts',
    name: 'recordContactRegistryCheck',
    arrange: (owner) => {
      // Ο `seed` δεν μετρά ως γραφή· η ζημιά εδώ είναι **γραφή** ελέγχου ΓΕΜΗ σε ξένη επαφή.
      fake.seed(COLLECTIONS.CONTACTS, CONTACT_ID, withOwner(CONTACT_BASE, owner));
      return { effects: () => fake.writeLog() };
    },
    act: (callerCompanyId) => record(callerCompanyId),
    // Πολιτική «σιωπηλή»: ξένη/άκυρη επαφή ⇒ `null`, τίποτα δεν γράφτηκε.
    refused: (result) => result === null,
  },
]);
