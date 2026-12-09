/**
 * @fileoverview **Το προφίλ εταιρείας που χρειάζεται κάθε δημοσίευση βιτρίνας** — κοινό fixture
 * (ADR-841 §7 Α23).
 *
 * 🔴 Από την Α23 το δημόσιο όνομα **λύνεται** από το προφίλ (`accounting_settings/{companyId}`) μέσα
 * στη συναλλαγή του γραφέα. Κάθε σουίτα που δημοσιεύει βιτρίνα σε `FakeFirestore` χρειάζεται λοιπόν
 * προφίλ — ένα σημείο που το στήνει, όχι πέντε αντίγραφα (N.18).
 *
 * ⚠️ Όχι αρχείο δοκιμών: δεν ταιριάζει στο `*.test.ts`, άρα κανένας εκτελεστής δεν το τρέχει (3.47).
 */

import { COLLECTIONS } from '@/config/firestore-collections';
import { REGISTRY_CHECKED_AT, registryRecord } from '@/lib/company/__fixtures__/registry-record-fixture';
import type { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import type { RegistryCompanyRecord } from '@/types/company-registry';
import type { ShowcaseLegalDeclaration } from '@/types/showcase-legal-identity';

/** «Η επωνυμία, με την προεπιλεγμένη έδρα» — η δήλωση που κάνει κάθε σουίτα που δεν κρίνει την ταυτότητα. */
export const LEGAL_NAME_CHOICE: ShowcaseLegalDeclaration = {
  publicName: { kind: 'legal-name' },
  seatDisclosure: null,
};

/** Ανώνυμη Εταιρεία ⇒ προεπιλογή `full` — ώστε το `seatDisclosure: null` να δημοσιεύεται. */
export const COMPANY_PROFILE = {
  entityType: 'ae',
  businessName: 'ΠΑΓΩΝΗΣ Α.Ε.',
  gemiNumber: '123456789000',
  address: 'Σαμοθράκης 16',
  city: 'Θεσσαλονίκη',
  postalCode: '54248',
} as const;

/** Το `FakeFirestore` πίσω από έναν `AdminFirestore` (οι σουίτες κρατούν μόνο τον δεύτερο). */
function fakeOf(db: unknown): FakeFirestore {
  return db as FakeFirestore;
}

export function givenCompanyProfile(db: unknown, companyId: string, overrides: Record<string, unknown> = {}): void {
  fakeOf(db).seed(COLLECTIONS.ACCOUNTING_SETTINGS, companyId, { ...COMPANY_PROFILE, ...overrides });
}

export const SELF_CONTACT_ID = 'cont_self_0001';

/**
 * ADR-964 — η **επαφή της εταιρείας** (`companies/{id}.selfContact`), από όπου διαβάζεται πλέον η ταυτότητα
 * (επωνυμία, ΓΕΜΗ, έδρα). Οι προεπιλογές ταιριάζουν με το {@link COMPANY_PROFILE} και με την απάντηση ΓΕΜΗ.
 */
export function givenCompanyContact(
  db: unknown,
  companyId: string,
  overrides: Record<string, unknown> = {},
  contactId: string = SELF_CONTACT_ID,
): void {
  const fake = fakeOf(db);
  fake.seed(COLLECTIONS.COMPANIES, companyId, {
    selfContact: { contactId, linkedAt: '2026-12-01T00:00:00.000Z', linkedBy: 'user_admin' },
  });
  fake.seed(COLLECTIONS.CONTACTS, contactId, {
    type: 'company',
    companyId,
    companyName: COMPANY_PROFILE.businessName,
    gemiNumber: COMPANY_PROFILE.gemiNumber,
    addresses: [{ street: 'Σαμοθράκης', number: '16', city: COMPANY_PROFILE.city, postalCode: COMPANY_PROFILE.postalCode, isPrimary: true }],
    ...overrides,
  });
}

/**
 * Αποθηκεύει την απάντηση **όπως τη γράφει** το `recordRegistryCheck`. Η προεπιλεγμένη απάντηση
 * (`lib/company/__fixtures__/registry-record-fixture`) ταιριάζει με το {@link COMPANY_PROFILE}.
 */
export function givenRegistryCheck(
  db: unknown,
  companyId: string,
  record: RegistryCompanyRecord = registryRecord(),
): void {
  fakeOf(db).seed(COLLECTIONS.COMPANY_REGISTRY_RECORDS, companyId, {
    companyId,
    checkedAt: REGISTRY_CHECKED_AT,
    record,
  });
}
