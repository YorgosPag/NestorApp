/**
 * @jest-environment node
 *
 * @fileoverview **Η ΑΠΟΘΗΚΕΥΣΗ ΤΟΥ ΠΡΟΦΙΛ ΓΡΑΦΕΙ ΜΟΝΟ ΤΟΝ ΡΟΛΟ** — ADR-964 · ADR-841 §7 Α23 · ADR-439.
 * @related app/api/accounting/setup/route.ts
 *
 * 🔴 ADR-964: επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, έδρα, επικοινωνία και ΚΑΔ ζουν **μόνο** στην επαφή της εταιρείας.
 * Εδώ φυλάγεται: (α) πεδίο ταυτότητας στο σώμα ή στη μάσκα ⇒ 400 `IDENTITY_LIVES_ON_CONTACT`, τίποτα δεν
 * γράφεται· (β) η μετονομασία **δεν** ξεκινά ποτέ από εδώ (την κατέχει η αποθήκευση της επαφής)· (γ) Γ3 — η
 * μάσκα πεδίων φτάνει στη συναλλαγή, άγνωστο πεδίο ⇒ 400, και η μόνη συνέπεια (νομική μορφή ⇒ βιτρίνα)
 * κρίνεται από το «πριν/μετά» **της συναλλαγής**, ποτέ από τη φόρμα ή από δεύτερη ανάγνωση.
 *
 * 🔑 Μέσα από τον **πραγματικό** `defineRoute` (φάκελοι σφαλμάτων, `after`) — ψεύτικα μόνο το
 * repository, ο γραφέας ελέγχου και η διάδοση.
 */

jest.mock('next/server', () => {
  const base = jest
    .requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock();
  // 🔑 Το `after` καταγράφεται και εκτελείται ρητά από τη δοκιμή: το ερώτημα είναι «ζητήθηκε;».
  return {
    ...base,
    after: (task: () => unknown) => {
      afterTasks.push(task);
    },
  };
});

var afterTasks: Array<() => unknown> = [];

jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withAssetRateLimit: <T>(h: T) => h,
  withHighRateLimit: <T>(h: T) => h,
  withStandardRateLimit: <T>(h: T) => h,
  withSensitiveRateLimit: <T>(h: T) => h,
  withHeavyRateLimit: <T>(h: T) => h,
  withWebhookRateLimit: <T>(h: T) => h,
  withTelegramRateLimit: <T>(h: T) => h,
}));

jest.mock('@/lib/auth', () => ({
  withAuth:
    (callback: (...args: unknown[]) => Promise<unknown>) =>
    async (request: unknown, segmentData?: unknown) =>
      callback(request, { uid: 'user_1', companyId: 'comp_alfa', globalRole: 'company_admin' }, {}, segmentData),
}));

jest.mock('@/lib/telemetry/Logger', () => ({
  createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

jest.mock('@/lib/firebaseAdmin', () => ({ getAdminFirestore: () => ({}) }));

var repo = { getCompanySetup: jest.fn(), saveCompanySetup: jest.fn() };
jest.mock('@/subapps/accounting/services/create-accounting-services', () => ({
  createAccountingServices: () => ({ repository: repo }),
}));
jest.mock('@/subapps/accounting/services/audited-repository-wrapper', () => ({
  createAuditedRepository: () => ({ saveCompanySetup: (...args: unknown[]) => repo.saveCompanySetup(...args) }),
}));

// ADR-ACC-010 §2.1.1 Φ9: η ρύθμιση εξασφαλίζει την τρέχουσα χρήση — ψεύτικος ο γραφέας, πραγματικό το παράθυρο.
const ensureFiscalYearMock = jest.fn();
jest.mock('@/subapps/accounting/services/fiscal-period-service', () => ({
  ensureFiscalYear: (...args: unknown[]) => ensureFiscalYearMock(...args),
}));
jest.mock('@/subapps/accounting/utils/accounting-day', () => ({
  ...jest.requireActual<typeof import('@/subapps/accounting/utils/accounting-day')>('@/subapps/accounting/utils/accounting-day'),
  accountingToday: () => '2026-11-07',
}));

const propagateMock = jest.fn();
const reconcileMock = jest.fn();
jest.mock('@/services/company/company-rename.service', () => ({
  propagateCompanyRename: (...args: unknown[]) => propagateMock(...args),
  reconcileShowcaseLegalIdentity: (...args: unknown[]) => reconcileMock(...args),
}));

import { PUT } from '../route';

/** Ο ρόλος — ADR-964: η φόρμα της Ρύθμισης στέλνει ΜΟΝΟ αυτόν (η ταυτότητα ζει στην επαφή). */
const VALID = {
  entityType: 'oe',
  profession: 'Κατασκευές',
  partners: [],
};

async function put(body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const handler = PUT as unknown as (r: unknown) => Promise<{ status: number; json: () => Promise<Record<string, unknown>> }>;
  const response = await handler({ json: async () => body, method: 'PUT', url: 'http://localhost/api/accounting/setup' });
  return { status: response.status, body: await response.json() };
}

async function runAfterTasks(): Promise<void> {
  for (const task of afterTasks.splice(0)) await task();
}

/**
 * Η συναλλαγή: «πριν» = ό,τι δίνει η δοκιμή · «μετά» = ό,τι έγραψε (προεπιλογή: η φόρμα όπως ήρθε).
 * Ίδιο «πριν» και «μετά» ⇒ **το ίδιο αντικείμενο**, όπως όταν η συναλλαγή δεν έγραψε τίποτα.
 */
function givenTransaction(before: Record<string, unknown> | null, after?: Record<string, unknown>): void {
  repo.saveCompanySetup.mockImplementation(async (data: Record<string, unknown>) => ({ before, after: after ?? data }));
}

beforeEach(() => {
  jest.clearAllMocks();
  afterTasks = [];
  // Το «πριν» = ό,τι γράφει το `VALID` (με τις προεπιλογές του διακομιστή) — ώστε «καμία αλλαγή» να είναι πραγματικά καμία.
  givenTransaction({
    ...VALID, bookCategory: 'simplified', vatRegime: 'normal', vatExemptionCategory: null, fiscalYearEnd: 12,
    currency: 'EUR', businessStart: null, invoiceSeries: [],
  });
  reconcileMock.mockResolvedValue({ kind: 'refreshed', publicNameChanged: false });
});

describe('Ι — η ταυτότητα ζει ΜΟΝΟ στην επαφή της εταιρείας (ADR-964)', () => {
  it.each([
    ['επωνυμία', { businessName: 'ΠΑΓΩΝΗΣ Ο.Ε.' }],
    ['αριθμός ΓΕΜΗ', { gemiNumber: '001234567000' }],
    ['ΚΑΔ', { mainKad: { code: '41.20', description: 'Κατασκευή κτιρίων' } }],
    ['τηλέφωνο (ακόμη και `null`)', { phone: null }],
  ])('🔴 Ι1 — %s στο σώμα ⇒ 400 `IDENTITY_LIVES_ON_CONTACT`, και ΤΙΠΟΤΑ δεν γράφεται', async (_label, identity) => {
    const answer = await put({ ...VALID, ...identity });

    expect(answer.status).toBe(400);
    expect(answer.body.error).toBe('IDENTITY_LIVES_ON_CONTACT');
    expect(repo.saveCompanySetup).not.toHaveBeenCalled();
  });

  it('🔴 Ι2 — πεδίο ταυτότητας στη ΜΑΣΚΑ ⇒ 400 `IDENTITY_LIVES_ON_CONTACT` (όχι «άγνωστο πεδίο»)', async () => {
    const answer = await put({ ...VALID, fields: ['profession', 'businessName'] });

    expect(answer.status).toBe(400);
    expect(answer.body.error).toBe('IDENTITY_LIVES_ON_CONTACT');
    expect(repo.saveCompanySetup).not.toHaveBeenCalled();
  });

  it('🔴 Ι3 — μόνο ρόλος ⇒ γράφεται, και το σώμα που φτάνει στη συναλλαγή ΔΕΝ έχει κανένα πεδίο ταυτότητας', async () => {
    const answer = await put(VALID);

    expect(answer.status).toBe(200);
    const written = repo.saveCompanySetup.mock.calls[0][0] as Record<string, unknown>;
    for (const field of ['businessName', 'vatNumber', 'taxOffice', 'gemiNumber', 'address', 'phone', 'mainKad', 'secondaryKads']) {
      expect(written).not.toHaveProperty(field);
    }
  });

  it('🔑 Ι4 — κενό επάγγελμα ⇒ 400 `profession is required` (το μόνο υποχρεωτικό του ρόλου)', async () => {
    const answer = await put({ ...VALID, profession: '   ' });

    expect(answer.status).toBe(400);
    expect(answer.body.error).toBe('profession is required');
  });
});

describe('Ε — έναρξη εργασιών: η ρίζα της μειωμένης προκαταβολής (ADR-ACC-023 §1 · ADR-ACC-024 §6.1 α)', () => {
  it.each([
    ['ανύπαρκτη ημέρα', { date: '2025-02-30', origin: 'new' }],
    ['άγνωστη προέλευση', { date: '2025-02-01', origin: 'merger' }],
  ])('🔴 Ε1 — %s ⇒ 400, και ΤΙΠΟΤΑ δεν γράφεται', async (_label, businessStart) => {
    const answer = await put({ ...VALID, businessStart });

    expect(answer.status).toBe(400);
    expect(repo.saveCompanySetup).not.toHaveBeenCalled();
  });

  it('🔑 Ε2 — έγκυρη έναρξη ⇒ γράφεται όπως δηλώθηκε', async () => {
    await put({ ...VALID, businessStart: { date: '2024-03-01', origin: 'continuation' } });

    expect(repo.saveCompanySetup).toHaveBeenCalledWith(
      expect.objectContaining({ businessStart: { date: '2024-03-01', origin: 'continuation' } }),
      expect.anything(),
    );
  });

  it('🔑 Ε3 — απούσα έναρξη ⇒ `null` (⇒ πλήρης προκαταβολή), ποτέ `undefined`', async () => {
    await put({ ...VALID });

    expect(repo.saveCompanySetup).toHaveBeenCalledWith(
      expect.objectContaining({ businessStart: null }),
      expect.anything(),
    );
  });
});

describe('Π — καθεστώς ΦΠΑ: ΠΟΙΑ απαλλαγή (ADR-ACC-003 §22.4)', () => {
  it.each([
    ['άγνωστο καθεστώς', { vatRegime: 'common' }],
    ['κωδικός εκτός §8.3', { vatRegime: 'exempt', vatExemptionCategory: 32 }],
    ['αιτία σε κανονικό καθεστώς (αντίφαση)', { vatRegime: 'normal', vatExemptionCategory: 15 }],
  ])('🔴 Π1 — %s ⇒ 400, και ΤΙΠΟΤΑ δεν γράφεται', async (_label, vat) => {
    const answer = await put({ ...VALID, ...vat });

    expect(answer.status).toBe(400);
    expect(repo.saveCompanySetup).not.toHaveBeenCalled();
  });

  it('🔑 Π2 — απαλλασσόμενη με κωδ. 15 ⇒ γράφεται όπως δηλώθηκε', async () => {
    await put({ ...VALID, vatRegime: 'exempt', vatExemptionCategory: 15 });

    expect(repo.saveCompanySetup).toHaveBeenCalledWith(
      expect.objectContaining({ vatRegime: 'exempt', vatExemptionCategory: 15 }),
      expect.anything(),
    );
  });

  it('🔑 Π3 — απουσία ⇒ κανονικό + `null`, ποτέ `undefined` (Firestore)', async () => {
    await put({ ...VALID });

    expect(repo.saveCompanySetup).toHaveBeenCalledWith(
      expect.objectContaining({ vatRegime: 'normal', vatExemptionCategory: null }),
      expect.anything(),
    );
  });
});

describe('Φ — μάσκα πεδίων (ADR-841 Α23 Γ3 · AIP-134 / AIP-161)', () => {
  it('🔴 Φ1 — άγνωστο πεδίο στη μάσκα ⇒ 400 με τα απορριφθέντα, και ΤΙΠΟΤΑ δεν γράφεται', async () => {
    const answer = await put({ ...VALID, fields: ['profession', 'companyId'] });

    expect(answer.status).toBe(400);
    expect(answer.body.error).toBe('fields contains unknown profile fields');
    expect(repo.saveCompanySetup).not.toHaveBeenCalled();
  });

  it('🔴 Φ2 — η μάσκα ΦΤΑΝΕΙ στη συναλλαγή · χωρίς μάσκα ⇒ `undefined` (πλήρης αντικατάσταση)', async () => {
    await put({ ...VALID, fields: ['profession', 'fiscalYearEnd'] });
    await put(VALID);

    expect(repo.saveCompanySetup.mock.calls[0][1]).toEqual({ fields: ['profession', 'fiscalYearEnd'] });
    expect(repo.saveCompanySetup.mock.calls[1][1]).toEqual({ fields: undefined });
  });

  it('🔑 Φ3 — η μάσκα ΔΕΝ μπαίνει στο έγγραφο (το σώμα χτίζεται ρητά)', async () => {
    await put({ ...VALID, fields: ['profession'] });

    expect(repo.saveCompanySetup.mock.calls[0][0]).not.toHaveProperty('fields');
  });
});

describe('Β — συνέπειες: μόνο η νομική μορφή, μόνο όταν η ΣΥΝΑΛΛΑΓΗ την έγραψε', () => {
  it('🔴 Β1 — άλλαξε νομική μορφή ⇒ ανανέωση της νομικής ταυτότητας της βιτρίνας, ΜΕΤΑ την απάντηση', async () => {
    const answer = await put({ ...VALID, entityType: 'sole_proprietor' });

    expect(answer.status).toBe(200);
    // ⚠️ `after`, όχι `await`: ο άνθρωπος δεν περιμένει τη βιτρίνα για να δει «Αποθηκεύτηκε».
    expect(reconcileMock).not.toHaveBeenCalled();
    await runAfterTasks();
    expect(reconcileMock).toHaveBeenCalledWith(expect.anything(), 'comp_alfa');
  });

  it('🔑 Β2 — ίδια μορφή, άλλαξε άλλο πεδίο ρόλου ⇒ ΚΑΜΙΑ συνέπεια', async () => {
    await put({ ...VALID, profession: 'Μηχανικός' });

    expect(afterTasks).toHaveLength(0);
  });

  it('🔴 Β3 — ADR-964: το PUT ΔΕΝ μετονομάζει ποτέ — η διάδοση επωνυμίας ανήκει στην αποθήκευση της ΕΠΑΦΗΣ', async () => {
    givenTransaction(null);

    await put(VALID);
    await runAfterTasks();

    expect(propagateMock).not.toHaveBeenCalled();
  });

  it('🔴 Β4 — αποτυχία ανανέωσης ΔΕΝ ρίχνει την αποθήκευση: η αλήθεια γράφτηκε', async () => {
    reconcileMock.mockRejectedValue(new Error('firestore down'));

    const answer = await put({ ...VALID, entityType: 'sole_proprietor' });

    expect(answer.status).toBe(200);
    await expect(runAfterTasks()).resolves.toBeUndefined();
  });

  it('🔴 Β5 — ΜΠΑΓΙΑΤΙΚΗ ΦΟΡΜΑ: λέει «ατομική», η συναλλαγή κράτησε «ΟΕ» ⇒ ΚΑΜΙΑ συνέπεια (κρίνει η συναλλαγή, όχι η φόρμα)', async () => {
    const disk = { ...VALID, profession: 'Κατασκευές' };
    givenTransaction(disk, { ...disk, profession: 'Μηχανικός' });

    await put({ ...VALID, entityType: 'sole_proprietor', profession: 'Μηχανικός', fields: ['profession'] });
    await runAfterTasks();

    expect(reconcileMock).not.toHaveBeenCalled();
  });

  it('🔴 Β6 — ΚΑΜΙΑ δεύτερη ανάγνωση του προφίλ: οι συνέπειες έρχονται από το «πριν/μετά» της συναλλαγής', async () => {
    await put(VALID);

    expect(repo.getCompanySetup).not.toHaveBeenCalled();
  });
});

describe('Χ — η ρύθμιση εξασφαλίζει την τρέχουσα χρήση (ADR-ACC-010 §2.1.1 Φ9)', () => {
  it('🔑 Χ1 — αποθήκευση ⇒ ιδεμπότητη εξασφάλιση της χρήσης 2026, origin setup', async () => {
    ensureFiscalYearMock.mockResolvedValue('created');
    const answer = await put(VALID);

    expect(answer.status).toBe(200);
    expect(ensureFiscalYearMock).toHaveBeenCalledWith(repo, 2026, 'setup');
  });

  it('🔑 Χ2 — έναρξη εργασιών ΜΕΤΑ το επόμενο έτος ⇒ καμία χρήση ανοίγει', async () => {
    givenTransaction(null, { ...VALID, businessStart: { date: '2030-01-01', origin: 'new' } });
    await put(VALID);

    expect(ensureFiscalYearMock).not.toHaveBeenCalled();
  });

  it('🔴 Χ3 — αποτυχία εξασφάλισης ΔΕΝ ρίχνει την αποθηκευμένη ρύθμιση (καλύπτει το δίχτυ του συνόρου)', async () => {
    ensureFiscalYearMock.mockRejectedValue(new Error('firestore down'));
    const answer = await put(VALID);

    expect(answer.status).toBe(200);
    expect(repo.saveCompanySetup).toHaveBeenCalled();
  });
});
