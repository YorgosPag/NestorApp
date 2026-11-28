/**
 * @jest-environment node
 *
 * **«Λογαριασμός → επαφή»: υπάρχουσα καρτέλα ή καινούρια;** (ADR-944 §9.9 · ADR-884 §9.1)
 *
 * Το `59f1fe8f` πρόσθεσε τον κανόνα «το email είναι ο λογαριασμός, το ΑΦΜ είναι ο άνθρωπος» χωρίς καμία άγκυρα — και ο
 * μόνος καταναλωτής με test (`mandate-decision`) κοκκίνισε ολόκληρος, επειδή ο νέος αναγνώστης ρωτούσε τον πραγματικό
 * Admin. Εδώ κρίνεται η **απόφαση** — οι δύο αναγνώστες (email · ΑΦΜ) αντικαθίστανται: καλούν μόνοι τους
 * `getAdminFirestore()` και τα δικά τους ερωτήματα έχουν δικές τους σουίτες.
 *
 * Μετρημένο περιστατικό που φυλάει: τρεις επαφές με το ίδιο ΑΦΜ στην παραγωγή, από δεύτερο λογαριασμό του ίδιου ανθρώπου.
 */

jest.mock('server-only', () => ({}));

let byEmail: { contactId: string; name: string } | null = null;
let emailThrows = false;
jest.mock('@/services/ai-pipeline/shared/contact-lookup-search', () => ({
  findContactByEmail: jest.fn(async () => {
    if (emailThrows) throw new Error('LOOKUP_DOWN');
    return byEmail;
  }),
}));

let vatHolders: readonly Record<string, unknown>[] = [];
const findContactVatHoldersMock = jest.fn(async () => vatHolders);
jest.mock('@/server/lib/contact-vat-holders.server', () => ({
  findContactVatHolders: (...args: unknown[]) => findContactVatHoldersMock(...(args as [])),
}));

/* eslint-disable import/first -- τα mocks πρέπει να δηλωθούν πριν φορτωθούν οι μονάδες */
import { processPerformer } from '@/lib/audit/audit-performer';
import { resolveAccountContact, type AccountContactIdentity } from '../account-contact-resolver';
/* eslint-enable import/first */

const COMPANY = 'comp_grafeio';
const VAT = '040817944';
const IDENTITY: AccountContactIdentity = {
  givenName: 'Νίκος', familyName: 'Παπαδόπουλος', email: 'nikos.second@example.com', vatNumber: VAT,
};

const holder = (over: Record<string, unknown> = {}) =>
  ({ id: 'cont_existing', name: 'Νίκος Παπαδόπουλος', type: 'individual', archived: false, data: {}, ...over });

const resolve = (identity: AccountContactIdentity = IDENTITY) =>
  resolveAccountContact({ identity, companyId: COMPANY, performer: processPerformer() });

beforeEach(() => {
  byEmail = null;
  emailThrows = false;
  vatHolders = [];
  findContactVatHoldersMock.mockClear();
});

describe('resolveAccountContact — email πρώτα, μετά ΑΦΜ (ADR-944 §9.9)', () => {
  it('🔑 ο ΠΑΡΟΝΟΜΑΣΤΗΣ: κανείς με αυτό το email ή ΑΦΜ ⇒ ΝΕΑ καρτέλα, με το ΑΦΜ αντιγραμμένο', async () => {
    const result = await resolve();
    if ('kind' in result) throw new Error('expected a contact, got unavailable');
    expect(result.contactId.startsWith('cont_')).toBe(true);
    expect(result.doc).toMatchObject({ type: 'individual', companyId: COMPANY, vatNumber: VAT });
    expect(findContactVatHoldersMock).toHaveBeenCalledWith(COMPANY, VAT);
  });

  it('ίδιο email ⇒ η υπάρχουσα καρτέλα, χωρίς καν ερώτηση ΑΦΜ', async () => {
    byEmail = { contactId: 'cont_by_email', name: 'Ν. Παπαδόπουλος' };
    await expect(resolve()).resolves.toEqual({ contactId: 'cont_by_email', doc: null, displayName: 'Ν. Παπαδόπουλος' });
    expect(findContactVatHoldersMock).not.toHaveBeenCalled();
  });

  it('🔴 ΑΛΛΟ email, ΙΔΙΟ ΑΦΜ φυσικού προσώπου ⇒ ο ΙΔΙΟΣ άνθρωπος: σύνδεση, ΚΑΜΙΑ δεύτερη καρτέλα', async () => {
    vatHolders = [holder()];
    await expect(resolve()).resolves.toEqual({ contactId: 'cont_existing', doc: null, displayName: 'Νίκος Παπαδόπουλος' });
  });

  it('🔴 ζωντανή ΚΑΙ αρχειοθετημένη με το ίδιο ΑΦΜ ⇒ η ζωντανή, ανεξάρτητα από τη σειρά', async () => {
    vatHolders = [holder({ id: 'cont_archived', archived: true }), holder({ id: 'cont_live' })];
    await expect(resolve()).resolves.toMatchObject({ contactId: 'cont_live', doc: null });
  });

  it('🔴 ΜΟΝΟ αρχειοθετημένη ⇒ `unavailable`: ούτε σύνδεση σε αρχείο ούτε δεύτερη καρτέλα', async () => {
    vatHolders = [holder({ archived: true })];
    await expect(resolve()).resolves.toEqual({ kind: 'unavailable' });
  });

  it('εταιρεία με το ίδιο ΑΦΜ ΔΕΝ είναι ο άνθρωπος ⇒ νέα καρτέλα φυσικού προσώπου', async () => {
    vatHolders = [holder({ id: 'cont_company', type: 'company' })];
    const result = await resolve();
    if ('kind' in result) throw new Error('expected a contact, got unavailable');
    expect(result.doc).not.toBeNull();
    expect(result.contactId).not.toBe('cont_company');
  });

  it('χωρίς ΑΦΜ ⇒ καμία ερώτηση ΑΦΜ, νέα καρτέλα', async () => {
    const result = await resolve({ ...IDENTITY, vatNumber: null });
    expect('kind' in result).toBe(false);
    expect(findContactVatHoldersMock).not.toHaveBeenCalled();
  });

  it('🔴 αποτυχία ανάγνωσης ⇒ `unavailable` — άγνωστο, ΠΟΤΕ «δεν υπάρχει» (που θα γεννούσε διπλότυπο)', async () => {
    emailThrows = true;
    await expect(resolve()).resolves.toEqual({ kind: 'unavailable' });
  });
});
