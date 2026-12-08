/**
 * ADR-963 §6 — η απόφαση της μεταφοράς, πάνω στο σενάριο της παραγωγής (§2.2) και στις αποφάσεις §9.
 * Τα IBAN είναι συνθετικά με έγκυρο mod-97 (ίδιες τράπεζες/κατάληξη με την παραγωγή, όχι τα πραγματικά).
 */

import type { IdentityRecord, RoleDocument } from '../bank-account-projection';
import {
  isAutoDerivedBranchPair, isEmptyPlan, planBankAccountUnification, type MigrationIdentity, type UnificationInput,
} from '../bank-account-unification-migration';

const PIRAEUS = 'GR9501722310000000004966983';
const PIRAEUS_TEST = 'GR7901722310000000000678901';
const NBG = 'GR1601101250000000012300695';
const EUROBANK = 'GR4602600010000000000345678';
const OWNER = 'cont_self';
const COMPANY = 'comp_x';
const NOW = '2026-12-08T10:00:00.000Z';

function identity(id: string, iban: string, overrides: Partial<IdentityRecord> = {}, raw: Record<string, unknown> = {}): MigrationIdentity {
  const record: IdentityRecord = {
    id, bankName: 'Πειραιώς', bankCode: 'PIRBGRAA', iban, holderName: 'ΠΑΓΩΝΗΣ ΑΝΩΝΥΜΗ ΕΤΑΙΡΙΑ', accountType: 'business',
    currency: 'EUR', isActive: true, isPrimary: true, notes: null, ibanChecksumWarning: false,
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: null, ...overrides,
  };
  return { record, raw: { companyId: COMPANY, ibanNormalized: iban, ...raw }, createdAtMs: Date.parse(record.createdAt) };
}

function legacy(id: string, iban: string, data: Record<string, unknown> = {}): RoleDocument {
  return {
    id,
    data: {
      iban, bankName: 'Πειραιώς', bankCode: 'PIRBGRAA', holderName: 'ΠΑΓΩΝΗΣ Ενεργειακή Κατασκευαστική Α.Ε.', type: 'business',
      currency: 'EUR', isActive: false, showOnInvoices: false, isDefaultForInvoices: false, label: '', companyId: COMPANY,
      createdBy: 'uid', createdAt: '2026-10-01T00:00:00.000Z', ...data,
    },
  };
}

function production(): UnificationInput {
  return {
    companyId: COMPANY, ownerContactId: OWNER, now: NOW, frozenInvoices: [],
    identities: [identity('bacc_99ae', PIRAEUS, {}, { accountNumber: '2231-0000000004966983', branch: '2231' })],
    roles: [
      legacy('bacc_7cb6', PIRAEUS, { isActive: true, showOnInvoices: true, isDefaultForInvoices: true, label: 'Κύριος λογαριασμός' }),
      legacy('bacc_nbg', NBG, { bankName: 'Εθνική', bankCode: 'ETHNGRAA' }),
      legacy('bacc_t1', PIRAEUS_TEST, { bankCode: 'PIABORAA' }),
      legacy('bacc_t2', PIRAEUS_TEST),
      legacy('bacc_eur', EUROBANK, { bankName: 'Eurobank', bankCode: 'ERBKGRAA' }),
    ],
  };
}

describe('planBankAccountUnification — σενάριο παραγωγής', () => {
  const plan = planBankAccountUnification(production());

  it('καμία σύγκρουση', () => {
    expect(plan.conflicts).toEqual([]);
  });

  it('ο ενεργός Πειραιώς συγχωνεύεται στην ταυτότητα της επαφής· το παλιό σημαδεύεται', () => {
    expect(plan.supersedes.get('bacc_7cb6')).toBe('bacc_99ae');
    const role = plan.roleSets.find((r) => r.accountId === 'bacc_99ae');
    expect(role).toMatchObject({ showOnInvoices: true, isDefaultForInvoices: true, label: 'Κύριος λογαριασμός', ownerContactId: OWNER });
  });

  it('§9.2: νικά ο δικαιούχος του Λογιστικού· ο αυτόματος αριθμός/υποκατάστημα σβήνουν', () => {
    expect(plan.identityPatches.get('bacc_99ae')).toMatchObject({
      holderName: 'ΠΑΓΩΝΗΣ Ενεργειακή Κατασκευαστική Α.Ε.', accountNumber: null, branch: null,
    });
  });

  it('§9.1: οι 4 ανενεργοί δημιουργούνται με το ΙΔΙΟ id, ανενεργοί, όχι κύριοι — και οι δύο …678901', () => {
    const created = plan.identityCreates.map((c) => c.record);
    expect(created.map((r) => r.id).sort()).toEqual(['bacc_eur', 'bacc_nbg', 'bacc_t1', 'bacc_t2']);
    expect(created.every((r) => !r.isActive && !r.isPrimary)).toBe(true);
  });

  it('ΜΙΑ προεπιλογή τιμολογίων· κανένας ανενεργός δεν τυπώνεται', () => {
    expect(plan.roleSets.filter((r) => r.isDefaultForInvoices).map((r) => r.accountId)).toEqual(['bacc_99ae']);
    expect(plan.roleSets.filter((r) => r.accountId !== 'bacc_99ae').every((r) => !r.showOnInvoices)).toBe(true);
  });

  it('η αναφορά δεν περιέχει ποτέ ολόκληρο IBAN', () => {
    const text = JSON.stringify(plan.report);
    for (const iban of [PIRAEUS, PIRAEUS_TEST, NBG, EUROBANK]) expect(text).not.toContain(iban);
  });
});

describe('ιδεμποτία', () => {
  it('μετά την εφαρμογή ⇒ άδειο σχέδιο', () => {
    const plan = planBankAccountUnification(production());
    const after: UnificationInput = {
      ...production(),
      identities: [
        identity('bacc_99ae', PIRAEUS, { holderName: 'ΠΑΓΩΝΗΣ Ενεργειακή Κατασκευαστική Α.Ε.' }),
        ...plan.identityCreates.map((c) => ({ record: c.record, raw: { companyId: COMPANY, ibanNormalized: c.record.iban }, createdAtMs: 0 })),
      ],
      roles: [
        legacy('bacc_7cb6', PIRAEUS, { supersededBy: 'bacc_99ae' }),
        ...plan.roleSets.map((role) => ({ id: role.accountId, data: { ...role } })),
      ],
    };
    expect(isEmptyPlan(planBankAccountUnification(after))).toBe(true);
  });
});

describe('συγκρούσεις (καμία μαντεψιά)', () => {
  it('ενεργό παλιό ⇔ ανενεργή ταυτότητα με ίδιο IBAN', () => {
    const input = { ...production(), identities: [identity('bacc_99ae', PIRAEUS, { isActive: false, isPrimary: false })] };
    expect(planBankAccountUnification(input).conflicts).toHaveLength(1);
  });

  it('δύο ενεργά παλιά με ίδιο IBAN χωρίς ταυτότητα', () => {
    const input: UnificationInput = {
      ...production(), identities: [],
      roles: [legacy('bacc_a', PIRAEUS_TEST, { isActive: true }), legacy('bacc_b', PIRAEUS_TEST, { isActive: true })],
    };
    expect(planBankAccountUnification(input).conflicts.length).toBeGreaterThan(0);
  });

  it('ADR-742: ταυτότητα ΑΛΛΟΥ χώρου ⇒ σύγκρουση, ποτέ σιωπηλή αλλαγή χώρου', () => {
    const input = { ...production(), identities: [identity('bacc_99ae', PIRAEUS, {}, { companyId: 'comp_other' })] };
    const plan = planBankAccountUnification(input);
    expect(plan.conflicts).toContainEqual(expect.stringContaining('άλλο χώρο'));
    expect(plan.identityPatches.get('bacc_99ae')?.companyId).toBeUndefined();
  });

  it('ADR-742: ταυτότητα ΧΩΡΙΣ χώρο ⇒ συμπληρώνεται ο χώρος της μεταφοράς, χωρίς σύγκρουση', () => {
    const input = { ...production(), identities: [identity('bacc_99ae', PIRAEUS, {}, { companyId: undefined })] };
    const plan = planBankAccountUnification(input);
    expect(plan.conflicts).toEqual([]);
    expect(plan.identityPatches.get('bacc_99ae')).toEqual(expect.objectContaining({ companyId: COMPANY }));
  });

  it('παγωμένο τιμολόγιο: συμπληρώνεται μόνο το `accountId`, τα τυπωμένα πεδία μένουν', () => {
    const printed = { iban: PIRAEUS, bankName: 'Πειραιώς', holderName: 'Α.Ε.' };
    const plan = planBankAccountUnification({ ...production(), frozenInvoices: [{ id: 'inv_1', accounts: [printed] }] });
    expect(plan.invoicePatches.get('inv_1')).toEqual({ accounts: [{ ...printed, accountId: 'bacc_99ae' }], paymentAccountIds: ['bacc_99ae'] });
  });
});

describe('isAutoDerivedBranchPair', () => {
  it('αναγνωρίζει μόνο την ακριβή παραγωγή του παλιού κόφτη', () => {
    expect(isAutoDerivedBranchPair(PIRAEUS, '2231-0000000004966983', '2231')).toBe(true);
    expect(isAutoDerivedBranchPair(PIRAEUS, '4966983', '2231')).toBe(false);
  });
});
