/**
 * @fileoverview **Η αποθήκευση προφίλ αφήνει ίχνος ΜΕΣΑ στη συναλλαγή** — audited wrapper
 *   (ADR-440 · ADR-841 §7 Α23 Φ3.2 Γ2 → Γ3 · ADR-964: η επωνυμία ζει στην επαφή).
 * @related subapps/accounting/services/audited-repository-wrapper.ts
 *
 * 🔴 Ως τη Γ3 ο wrapper διάβαζε το «πριν» χωριστά και έγραφε το ίχνος **μετά** και **έξω** από τη γραφή.
 * Εδώ: ο wrapper **συνθέτει** τα ίχνη από το «πριν/μετά» που του δίνει η συναλλαγή (`auditOf`) —
 * καμία δεύτερη ανάγνωση, καμία ξεχωριστή εγγραφή, κανένα ίχνος για τιμή που η μάσκα δεν έγραψε.
 *
 * ⚠️ Το repository είναι Proxy: κάθε μέθοδος είναι `jest.fn` — ο wrapper κάνει `bind` σε **όλες**,
 * και ένας χειρόγραφος πίνακας μεθόδων θα έσπαγε σε κάθε νέα μέθοδο του interface.
 */

import type { CompanySetupSaveOptions, IAccountingRepository } from '../../types/interfaces';
import type { AccountingAuditEntry } from '../../types/accounting-audit';
import type { CompanyProfile, CompanySetupInput } from '../../types/company';
import { createAuditedRepository } from '../audited-repository-wrapper';

type FakeRepository = IAccountingRepository & Record<string, jest.Mock>;

interface Transaction {
  readonly before: Partial<CompanyProfile> | null;
  /** Ό,τι έγραψε η συναλλαγή μετά τη μάσκα — αν λείπει, το `data` όπως ήρθε. */
  readonly after?: Partial<CompanyProfile>;
}

function fakeRepository(transaction: Transaction): { repo: FakeRepository; traced: AccountingAuditEntry[] } {
  const methods = new Map<string, jest.Mock>();
  const repo = new Proxy({} as FakeRepository, {
    get: (_target, key: string | symbol) => {
      // ⚠️ `then` ΔΕΝ είναι μέθοδος: αλλιώς το `await repo` το βλέπει thenable και δεν επιλύεται ποτέ.
      if (typeof key !== 'string' || key === 'then') return undefined;
      if (!methods.has(key)) methods.set(key, jest.fn(async () => undefined));
      return methods.get(key);
    },
  });
  const traced: AccountingAuditEntry[] = [];
  repo.saveCompanySetup.mockImplementation(async (data: CompanySetupInput, options?: CompanySetupSaveOptions) => {
    const before = transaction.before as CompanyProfile | null;
    const after = (transaction.after ?? data) as CompanyProfile;
    traced.push(...(options?.auditOf?.(before, after) ?? []));
    return { before, after };
  });
  return { repo, traced };
}

const profile = (profession: string, extra: Record<string, unknown> = {}) =>
  ({ entityType: 'sole_proprietor', profession, ...extra }) as unknown as CompanyProfile;
const input = (profession: string) => profile(profession) as unknown as CompanySetupInput;

async function save(transaction: Transaction, next: CompanySetupInput, options?: CompanySetupSaveOptions) {
  const faked = fakeRepository(transaction);
  const result = await createAuditedRepository(faked.repo, 'user_admin', 'comp_1').saveCompanySetup(next, options);
  return { ...faked, result };
}

const SHAREHOLDER = { shareholderId: 's1', fullName: 'Γ', dividendSharePercent: 100 };

describe('saveCompanySetup — ίχνος μέσα στη συναλλαγή (ADR-841 Α23 Γ3 · ADR-964)', () => {
  it('🔴 Ο1 — ADR-964: το προφίλ ΔΕΝ μετονομάζει ποτέ ⇒ ΚΑΝΕΝΑ `COMPANY_LEGAL_NAME_CHANGED`, ακόμη κι αν το έγγραφο κουβαλά παλιά επωνυμία', async () => {
    const before = profile('Α', { businessName: 'Παλιά Επωνυμία' });
    const after = profile('Β', { businessName: 'Νέα Επωνυμία' });
    const { traced } = await save({ before, after }, input('Β'));
    expect(traced.map((entry) => entry.eventType)).not.toContain('COMPANY_LEGAL_NAME_CHANGED');
    expect(traced).toHaveLength(0);
  });

  it('🔑 Ο2 — αλλαγή πεδίου ρόλου χωρίς ιδιοκτησία ⇒ ΚΑΝΕΝΑ ίχνος', async () => {
    const { traced } = await save({ before: profile('Α') }, input('Β'));
    expect(traced).toHaveLength(0);
  });

  it('🔑 Ο3 — πρώτη ρύθμιση ΑΕ με μετόχους (χωρίς προφίλ) ⇒ `COMPANY_PROFILE_UPDATED` από `null`', async () => {
    const first = profile('Α', { entityType: 'ae', shareholders: [SHAREHOLDER] });
    const { traced } = await save({ before: null }, first as unknown as CompanySetupInput);
    expect(traced).toEqual([expect.objectContaining({
      eventType: 'COMPANY_PROFILE_UPDATED', entityType: 'company_profile', entityId: 'comp_1', userId: 'user_admin',
      metadata: expect.objectContaining({ previousEntityType: null, addedCount: 1 }),
    })]);
  });

  it('🔴 Ο4 — ΚΑΜΙΑ δεύτερη ανάγνωση, ΚΑΜΙΑ ξεχωριστή εγγραφή ίχνους · η μάσκα φτάνει στο repository', async () => {
    const { repo } = await save({ before: profile('Α') }, input('Β'), { fields: ['profession'] });

    expect(repo.getCompanySetup).not.toHaveBeenCalled();
    expect(repo.createAuditEntry).not.toHaveBeenCalled();
    expect(repo.saveCompanySetup).toHaveBeenCalledWith(input('Β'), expect.objectContaining({ fields: ['profession'] }));
  });

  it('🔴 Ο5 — μπαγιάτικη οθόνη: η φόρμα λέει «χωρίς μετόχους», η συναλλαγή ΔΕΝ το έγραψε ⇒ ΚΑΝΕΝΑ ψευδές ίχνος', async () => {
    const disk = profile('Α', { entityType: 'ae', shareholders: [SHAREHOLDER] });
    const stale = profile('Α', { entityType: 'ae', shareholders: [] }) as unknown as CompanySetupInput;
    const { traced } = await save({ before: disk, after: disk }, stale);
    expect(traced).toHaveLength(0);
  });

  it('🔑 Ο6 — αλλαγή μετόχων ⇒ `COMPANY_PROFILE_UPDATED` · το `auditOf` του καλούντα ΣΥΝΘΕΤΕΤΑΙ, δεν αντικαθίσταται', async () => {
    const caller = { auditId: 'alog_caller' } as AccountingAuditEntry;
    const before = profile('Α', { entityType: 'ae', shareholders: [] });
    const after = profile('Α', { entityType: 'ae', shareholders: [SHAREHOLDER] });

    const { traced, result } = await save({ before, after }, input('Α'), { auditOf: () => [caller] });

    expect(traced.map((entry) => entry.eventType ?? entry.auditId)).toEqual(['alog_caller', 'COMPANY_PROFILE_UPDATED']);
    expect(result).toEqual({ before, after });
  });
});
