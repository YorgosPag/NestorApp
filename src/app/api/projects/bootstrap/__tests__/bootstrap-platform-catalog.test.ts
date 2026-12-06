/**
 * @jest-environment node
 */
/**
 * ADR-801 §2.22 Ε1(β) — **ΑΓΚΥΡΑ** του καθολικού αναγνώστη (`fetchCompaniesAdmin`): ο κατάλογος της ΠΛΑΤΦΟΡΜΑΣ είναι
 * ΜΟΝΟ οι καρφίτσες με `scope: 'platform'`. Καρφίτσα χώρου ή παλιό έγγραφο χωρίς διακριτή **δεν** μπαίνει (fail-closed).
 *
 * Πραγματικός `fetchCompanies` πάνω στο ενιαίο ψεύτικο Firestore· ο super admin χωρίς ονομασμένη εταιρεία είναι ο
 * μόνος που φτάνει σε αυτή τη ροή (ADR-801 §2.21).
 */

import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { COLLECTIONS } from '@/config/firestore-collections';
import type { AuthContext } from '@/lib/auth/types';
import { fetchCompanies } from '../bootstrap-queries';

const fake = new FakeFirestore();
const db = fake as unknown as FirebaseFirestore.Firestore;
const NAV = COLLECTIONS.NAVIGATION;

const SUPER: AuthContext = {
  uid: 'u_root', email: 'root@example.invalid', companyId: 'comp_root', globalRole: 'super_admin',
  mfaEnrolled: true, isAuthenticated: true,
};

function seedCompanyContact(id: string): void {
  fake.seed(COLLECTIONS.CONTACTS, id, { type: 'company', companyName: id });
}

beforeEach(() => {
  fake.reset();
  for (const id of ['cont_platform', 'cont_tenant', 'cont_legacy_tenant', 'cont_legacy_bare']) seedCompanyContact(id);
  fake.seed(NAV, 'nav_platform', { contactId: 'cont_platform', scope: 'platform', companyId: null });
  fake.seed(NAV, 'nav_tenant', { contactId: 'cont_tenant', scope: 'tenant', companyId: 'comp_alpha' });
  fake.seed(NAV, 'nav_legacy_tenant', { contactId: 'cont_legacy_tenant', companyId: 'comp_alpha' });
  fake.seed(NAV, 'nav_legacy_bare', { contactId: 'cont_legacy_bare' });
});

describe('fetchCompaniesAdmin — μόνο ο κατάλογος της πλατφόρμας (Ε1β, fail-closed)', () => {
  it('φορτώνει ΜΟΝΟ την καρφίτσα `platform` — όχι του χώρου, όχι τα παλιά χωρίς διακριτή', async () => {
    const result = await fetchCompanies(db, SUPER);
    expect(result).toEqual(expect.objectContaining({ ok: true }));
    const ids = result.ok ? result.companyIds : [];
    expect(ids).toEqual(['cont_platform']);
  });
});
