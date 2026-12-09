/**
 * @jest-environment node
 *
 * @fileoverview **ΑΠΟΘΗΚΕΥΣΗ ΠΡΟΦΙΛ ΣΤΟΝ ΔΙΣΚΟ** — ADR-439 (ανά οργανισμό) · ADR-841 §7 Α23 Φ3.2 Γ3 · ADR-964.
 * @related subapps/accounting/services/repository/accounting-repo-company-setup.ts
 *
 * Ρωτά **τον δίσκο** (FakeFirestore με αληθινή επανάληψη συναλλαγής), όχι μόνο τι επέστρεψε η κλήση:
 *   • Τ — ανά οργανισμό `accounting_settings/{companyId}`, ποτέ το παλιό καθολικό έγγραφο
 *   • Ι — ADR-964: η ταυτότητα ΔΙΑΒΑΖΕΤΑΙ από την επαφή· τα παλιά της πεδία στο έγγραφο ΕΠΙΖΟΥΝ της γραφής
 *   • Μ — η μπαγιάτικη οθόνη δεν ξαναγράφει επάγγελμα/μετόχους · σφραγίδες διακομιστή
 *   • Σ — ίχνος στην ΙΔΙΑ συναλλαγή · ανταγωνιστής ⇒ επανάληψη · αποτυχία ⇒ τίποτα · καμία αλλαγή ⇒ καμία γραφή
 *
 * ⚠️ Ο πλαστός ζει **μέσα** στο mock module (`jest.requireMock`): η εργοστασιακή συνάρτηση του mock
 * δεν μπορεί να κλείσει πάνω σε μεταβλητή του test.
 */

jest.mock('@/lib/firebaseAdmin', () => {
  const { FakeFirestore: Fake } = jest.requireActual('@/test-utils/fake-firestore/fake-firestore');
  const fake = new Fake();
  return {
    fake,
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

import { COLLECTIONS, SYSTEM_DOCS } from '@/config/firestore-collections';
import type { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { accountingAuditEntryOf } from '@/subapps/accounting/services/accounting-audit-service';
import { FirestoreAccountingRepository } from '@/subapps/accounting/services/repository/firestore-accounting-repository';
import type { AccountingAuditEntry } from '@/subapps/accounting/types/accounting-audit';
import type { TenantContext } from '@/subapps/accounting/types/common';
import type { CompanySetupInput } from '@/subapps/accounting/types/company';

const { fake } = jest.requireMock('@/lib/firebaseAdmin') as { fake: FakeFirestore };

const COMPANY_ID = 'comp_9c7c1a50-f370-466d-bdf7-aa7b2b2d7757';
const tenant: TenantContext = { companyId: COMPANY_ID, userId: 'user_test' };
const CREATED_AT = '2020-01-01T00:00:00.000Z';
const SHAREHOLDERS = [
  { shareholderId: 's1', fullName: 'Α. Παγώνης', dividendSharePercent: 60 },
  { shareholderId: 's2', fullName: 'Β. Παγώνης', dividendSharePercent: 40 },
];

/** Ο αποθηκευμένος ρόλος — ADR-964: καμία ταυτότητα (ζει στην επαφή). */
const AE = {
  entityType: 'ae', profession: 'Κατασκευές', bookCategory: 'double_entry', vatRegime: 'normal',
  fiscalYearEnd: 12, currency: 'EUR', invoiceSeries: [], shareholders: SHAREHOLDERS, shareCapital: 25000,
} as const;

/** Παλιό αντίγραφο ταυτότητας εγγράφου πριν από το ADR-964 — κανείς δεν το γράφει, κανείς δεν το σβήνει. */
const LEGACY_IDENTITY = {
  businessName: 'ΠΑΓΩΝΗΣ Α.Ε.', vatNumber: '123456789', gemiNumber: '001234567000', phone: '2310000000',
} as const;

const input = (overrides: Record<string, unknown> = {}) => ({ ...AE, ...overrides }) as unknown as CompanySetupInput;
const repo = () => new FirestoreAccountingRepository(tenant);

function seedProfile(overrides: Record<string, unknown> = {}): void {
  fake.seed(COLLECTIONS.ACCOUNTING_SETTINGS, COMPANY_ID, {
    ...AE, companyId: COMPANY_ID, createdAt: CREATED_AT, updatedAt: '2026-09-01T00:00:00.000Z', ...overrides,
  });
}

function seedLinkedContact(contact: Record<string, unknown> = {}): void {
  fake.seed(COLLECTIONS.COMPANIES, COMPANY_ID, {
    selfContact: { contactId: 'cont_self', linkedAt: '2026-12-01T00:00:00.000Z', linkedBy: 'user_test' },
  });
  fake.seed(COLLECTIONS.CONTACTS, 'cont_self', {
    type: 'company', companyId: COMPANY_ID, companyName: 'ΕΠΑΦΗ Α.Ε.', vatNumber: '999999999', ...contact,
  });
}

async function disk(): Promise<Record<string, unknown> | undefined> {
  return (await fake.collection(COLLECTIONS.ACCOUNTING_SETTINGS).doc(COMPANY_ID).get()).data();
}

const auditLog = () => fake.all<Record<string, unknown>>(COLLECTIONS.ACCOUNTING_AUDIT_LOG);

/** Νέο αναγνωριστικό σε ΚΑΘΕ κλήση — όπως ο αληθινός wrapper, ώστε διπλή γραφή να μετριέται. */
function freshEntry(): AccountingAuditEntry {
  return accountingAuditEntryOf({
    eventType: 'COMPANY_PROFILE_UPDATED', entityType: 'company_profile', entityId: COMPANY_ID,
    userId: 'user_test', details: 'δοκιμή',
  });
}

beforeEach(() => {
  fake.reset();
  fake.interfere = null;
});

describe('Τ — ανά οργανισμό (ADR-439)', () => {
  it('🔑 Τ1 — διαβάζει `accounting_settings/{companyId}`, ΟΧΙ το καθολικό έγγραφο', async () => {
    fake.seed(COLLECTIONS.ACCOUNTING_SETTINGS, SYSTEM_DOCS.ACCT_COMPANY_PROFILE, { profession: 'ΚΑΘΟΛΙΚΟ' });
    expect(await repo().getCompanySetup()).toBeNull();

    seedProfile();
    expect((await repo().getCompanySetup())?.profession).toBe('Κατασκευές');
  });

  it('🔑 Τ2 — παλιό έγγραφο χωρίς `entityType` ⇒ ατομική, και στην ανάγνωση ΚΑΙ στο «πριν» της αποθήκευσης', async () => {
    fake.seed(COLLECTIONS.ACCOUNTING_SETTINGS, COMPANY_ID, { profession: 'Sole Prop', companyId: COMPANY_ID });
    expect((await repo().getCompanySetup())?.entityType).toBe('sole_proprietor');

    const { before } = await repo().saveCompanySetup(input({ profession: 'Άλλο' }), { fields: ['profession'] });
    expect(before?.entityType).toBe('sole_proprietor');
  });

  it('🔑 Τ3 — πρώτη αποθήκευση: σφραγίζει `companyId`, `createdAt` = `updatedAt`, «πριν» = null', async () => {
    const { before, after } = await repo().saveCompanySetup(input());

    const stored = await disk();
    expect(before).toBeNull();
    expect(stored).toMatchObject({ companyId: COMPANY_ID, profession: 'Κατασκευές' });
    expect(stored?.createdAt).toBe(stored?.updatedAt);
    expect(after).toEqual(stored);
  });
});

describe('Ι — ταυτότητα από την επαφή (ADR-964)', () => {
  it('🔴 Ι1 — συνδεδεμένη επαφή ⇒ η ταυτότητα είναι της ΕΠΑΦΗΣ, όχι το παλιό αντίγραφο του εγγράφου', async () => {
    seedProfile(LEGACY_IDENTITY);
    seedLinkedContact();

    expect(await repo().getCompanySetup()).toMatchObject({
      businessName: 'ΕΠΑΦΗ Α.Ε.', vatNumber: '999999999', identitySource: 'contact', selfContactId: 'cont_self',
      profession: 'Κατασκευές',
    });
  });

  it('🔑 Ι2 — χωρίς σύνδεση ⇒ το παλιό αντίγραφο, με σήμανση `legacy`', async () => {
    seedProfile(LEGACY_IDENTITY);

    expect(await repo().getCompanySetup()).toMatchObject({
      businessName: 'ΠΑΓΩΝΗΣ Α.Ε.', identitySource: 'legacy', selfContactId: null,
    });
  });

  it('🔴 Ι3 — επαφή ΑΛΛΟΥ χώρου ⇒ ποτέ ξένη ταυτότητα: `legacy`', async () => {
    seedProfile(LEGACY_IDENTITY);
    seedLinkedContact({ companyId: 'comp_other' });

    expect(await repo().getCompanySetup()).toMatchObject({ businessName: 'ΠΑΓΩΝΗΣ Α.Ε.', identitySource: 'legacy' });
  });

  it('🔴 Ι4 — αποθήκευση με μάσκα ⇒ τα παλιά πεδία ταυτότητας ΕΠΙΖΟΥΝ αυτούσια, η ταυτότητα της επαφής ΔΕΝ γράφεται', async () => {
    seedProfile(LEGACY_IDENTITY);
    seedLinkedContact();

    await repo().saveCompanySetup(input({ currency: 'USD' }), { fields: ['currency'] });

    const stored = await disk();
    expect(stored).toMatchObject({ ...LEGACY_IDENTITY, currency: 'USD' });
    expect(stored).not.toHaveProperty('identitySource');
    expect(stored).not.toHaveProperty('selfContactId');
  });
});

describe('Μ — η μπαγιάτικη οθόνη (μάσκα πεδίων)', () => {
  it('🔴 Μ1 — το επάγγελμα άλλαξε στο μεταξύ · η παλιά οθόνη αλλάζει νόμισμα ⇒ το επάγγελμα ΜΕΝΕΙ στον δίσκο', async () => {
    seedProfile({ profession: 'Μηχανικός' });

    await repo().saveCompanySetup(input({ currency: 'USD' }), { fields: ['currency'] });

    expect(await disk()).toMatchObject({ profession: 'Μηχανικός', currency: 'USD' });
  });

  it('🔴 Μ2 — μέτοχοι που άλλαξαν αλλού ΕΠΙΖΟΥΝ · `createdAt` διατηρείται · `updatedAt` νέο', async () => {
    seedProfile({ shareholders: [...SHAREHOLDERS, { shareholderId: 's3', fullName: 'Γ', dividendSharePercent: 0 }] });

    await repo().saveCompanySetup(input({ fiscalYearEnd: 6 }), { fields: ['fiscalYearEnd'] });

    const stored = await disk();
    expect(stored?.shareholders).toHaveLength(3);
    expect(stored).toMatchObject({ fiscalYearEnd: 6, createdAt: CREATED_AT });
    expect(stored?.updatedAt).not.toBe('2026-09-01T00:00:00.000Z');
  });

  it('🔑 Μ3 — χωρίς μάσκα (παλιός πελάτης) ⇒ πλήρης αντικατάσταση του ρόλου, σαν πριν', async () => {
    seedProfile({ profession: 'ΠΑΛΙΟ' });

    await repo().saveCompanySetup(input({ profession: 'ΝΕΟ' }));

    expect((await disk())?.profession).toBe('ΝΕΟ');
  });
});

describe('Σ — μία συναλλαγή: αλλαγή και ίχνος μαζί', () => {
  it('🔴 Σ1 — τα ίχνη του `auditOf` γράφονται στην ίδια δέσμευση, από το «πριν/μετά» της συναλλαγής', async () => {
    seedProfile({ profession: 'Α' });
    const auditOf = jest.fn(() => [freshEntry()]);

    const result = await repo().saveCompanySetup(input({ profession: 'Β' }), { fields: ['profession'], auditOf });

    expect(auditOf).toHaveBeenCalledWith(
      expect.objectContaining({ profession: 'Α' }),
      expect.objectContaining({ profession: 'Β', companyId: COMPANY_ID }),
    );
    expect(auditLog()).toEqual([expect.objectContaining({ eventType: 'COMPANY_PROFILE_UPDATED', companyId: COMPANY_ID })]);
    expect(result.after.profession).toBe('Β');
  });

  it('🔴 Σ2 — ανταγωνιστής αλλάζει το επάγγελμα ανάμεσα σε ανάγνωση και δέσμευση ⇒ το σώμα ΞΑΝΑΤΡΕΧΕΙ, ΕΝΑ ίχνος', async () => {
    seedProfile({ profession: 'Α', currency: 'EUR' });
    fake.interfere = () => seedProfile({ profession: 'ΑΛΛΟΥ', currency: 'EUR' });
    const auditOf = jest.fn(() => [freshEntry()]);

    const result = await repo().saveCompanySetup(input({ profession: 'Α', currency: 'USD' }), { fields: ['currency'], auditOf });

    expect(await disk()).toMatchObject({ profession: 'ΑΛΛΟΥ', currency: 'USD' });
    expect(auditOf).toHaveBeenCalledTimes(2);
    expect(result.before?.profession).toBe('ΑΛΛΟΥ');
    expect(auditLog()).toHaveLength(1);
  });

  it('🔴 Σ3 — αποτυχία στη σύνθεση ίχνους ⇒ ΤΙΠΟΤΑ δεν γράφεται (ούτε προφίλ, ούτε ίχνος)', async () => {
    seedProfile({ profession: 'Α' });
    const auditOf = () => {
      throw new Error('AUDIT_FAILED');
    };

    await expect(
      repo().saveCompanySetup(input({ profession: 'Β' }), { fields: ['profession'], auditOf }),
    ).rejects.toThrow('AUDIT_FAILED');
    expect((await disk())?.profession).toBe('Α');
    expect(fake.writes).toBe(0);
  });

  it('🔑 Σ4 — τίποτα δεν άλλαξε ⇒ ΚΑΜΙΑ γραφή (ούτε `updatedAt`, ούτε ίχνος) · «μετά» = «πριν»', async () => {
    seedProfile();
    const auditOf = jest.fn(() => [freshEntry()]);

    const result = await repo().saveCompanySetup(input(), { fields: [], auditOf });

    expect(fake.writes).toBe(0);
    expect(auditOf).not.toHaveBeenCalled();
    expect(result.after).toBe(result.before);
  });

  it('🔑 Σ5 — ίδιο περιεχόμενο αλλά έγγραφο ΧΩΡΙΣ `companyId` ⇒ γράφεται (σφραγίζεται για τους κανόνες)', async () => {
    seedProfile({ companyId: undefined });

    await repo().saveCompanySetup(input());

    expect((await disk())?.companyId).toBe(COMPANY_ID);
  });
});
