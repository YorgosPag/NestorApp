/**
 * ADR-801 §2.22 (commit 2, client) — **ΑΓΚΥΡΑ** του πελάτη του καταλόγου πλοήγησης.
 *
 *   Α  ο αναγνώστης του πελάτη βλέπει ΜΟΝΟ τον κατάλογο του θεατή: `tenant` του χώρου του — ή, για super admin χωρίς
 *      εταιρεία, `platform`. Παλιά έγγραφα χωρίς `scope` κρίνονται με τη ΣΥΜΒΑΤΟΤΗΤΑ Ε1(α) (`storedNavigationScope`).
 *   Β  ο πελάτης ΔΕΝ γράφει ποτέ απευθείας: οι γραφείς `addCompanyToNavigation`/`removeCompanyFromNavigation` δεν υπάρχουν.
 *   Γ  η αφαίρεση από το μενού περνά από το `DELETE /api/navigation/company` (`removeNavigationCompanyWithPolicy`).
 *
 * Το Firestore του πελάτη αντικαθίσταται από αποθήκη που εφαρμόζει τα `where(==)` όπως η βάση.
 */

type Doc = Record<string, unknown>;
type Where = { field: string; value: unknown };

const mockDocs = new Map<string, Doc>();
let mockViewerCompanyId: string | null = 'comp_alpha';

jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('@/services/realtime', () => ({ RealtimeService: { dispatch: jest.fn() } }));
jest.mock('@/services/firestore/auth-context', () => ({
  requireAuthContext: async () => ({ uid: 'u_test' }),
  resolveEffectiveCompanyId: () => mockViewerCompanyId,
}));
jest.mock('firebase/firestore', () => ({
  collection: () => ({ kind: 'collection' }),
  where: (field: string, _op: string, value: unknown): Where => ({ field, value }),
  query: (_collection: unknown, ...wheres: Where[]) => ({ wheres }),
  getDocs: async (q: { wheres: Where[] }) => {
    const docs = [...mockDocs.entries()]
      .filter(([, data]) => q.wheres.every((w) => data[w.field] === w.value))
      .map(([id, data]) => ({ id, data: () => data, ref: { id } }));
    return { empty: docs.length === 0, docs };
  },
  doc: jest.fn(),
  setDoc: jest.fn(),
  deleteDoc: jest.fn(),
}));

const mockDelete = jest.fn(async (_url: string) => ({}));
jest.mock('@/lib/api/enterprise-api-client', () => ({
  apiClient: { post: jest.fn(), delete: (url: string) => mockDelete(url) },
}));

import * as service from '../navigation-companies.service';
import * as gateway from '../navigation/navigation-mutation-gateway';

function seed(): void {
  mockDocs.clear();
  mockDocs.set('nav_platform', { contactId: 'cont_platform', scope: 'platform', companyId: null });
  mockDocs.set('nav_alpha', { contactId: 'cont_alpha', scope: 'tenant', companyId: 'comp_alpha' });
  mockDocs.set('nav_beta', { contactId: 'cont_beta', scope: 'tenant', companyId: 'comp_beta' });
  mockDocs.set('legacy_alpha', { contactId: 'cont_legacy_alpha', companyId: 'comp_alpha' });
  mockDocs.set('legacy_bare', { contactId: 'cont_legacy_bare' });
}

beforeEach(seed);

describe('Α — ο αναγνώστης του πελάτη βλέπει ΜΟΝΟ τον κατάλογο του θεατή', () => {
  it('μισθωτής: τα δικά του `tenant` + τα παλιά του χώρου του — όχι πλατφόρμα, όχι άλλος χώρος', async () => {
    mockViewerCompanyId = 'comp_alpha';
    const ids = (await service.navigationCompaniesService.getAllNavigationCompanies()).map((entry) => entry.contactId);
    expect(ids.sort()).toEqual(['cont_alpha', 'cont_legacy_alpha']);
  });

  it('super admin χωρίς εταιρεία: ο κατάλογος της πλατφόρμας (+ παλιό χωρίς χώρο, συμβατότητα Ε1α)', async () => {
    mockViewerCompanyId = null;
    const ids = await service.navigationCompaniesService.getNavigationCompanyIds();
    expect([...ids].sort()).toEqual(['cont_legacy_bare', 'cont_platform']);
  });

  it('η κρυφή μνήμη ανά θεατή δεν ξεγελά: μισθωτής Β μετά τον Α παίρνει τα ΔΙΚΑ του', async () => {
    mockViewerCompanyId = 'comp_beta';
    expect(await service.getNavigationCompanyIds()).toEqual(['cont_beta']);
  });
});

describe('Β — ο πελάτης δεν γράφει ποτέ απευθείας', () => {
  it('δεν υπάρχουν client γραφείς', () => {
    const surface = service as Record<string, unknown>;
    const instance = service.navigationCompaniesService as unknown as Record<string, unknown>;
    expect(surface.removeCompanyFromNavigation).toBeUndefined();
    expect(instance.addCompanyToNavigation).toBeUndefined();
    expect(instance.removeCompanyFromNavigation).toBeUndefined();
  });
});

describe('Γ — η αφαίρεση περνά από το API', () => {
  it('`removeNavigationCompanyWithPolicy` ⇒ DELETE /api/navigation/company?contactId=… (κωδικοποιημένο)', async () => {
    const remove = (gateway as Record<string, unknown>).removeNavigationCompanyWithPolicy as
      | ((contactId: string) => Promise<void>)
      | undefined;
    expect(remove).toBeDefined();
    await remove?.('cont a&b');
    expect(mockDelete).toHaveBeenCalledWith('/api/navigation/company?contactId=cont%20a%26b');
  });

  it('η αφαίρεση από το μενού (`executeCompanyDeletion`) καλεί το API — όχι τον πελάτη του Firestore', async () => {
    mockDelete.mockClear();
    const { executeCompanyDeletion } = await import('@/components/navigation/components/desktop-nav-handlers');
    const onCompanySelect = jest.fn();
    const warning = jest.fn();
    await executeCompanyDeletion({
      pendingDeletionCompany: { id: 'cont_alpha', companyName: 'Alpha' },
      onCompanySelect,
      loadCompanies: async () => undefined,
      warning,
      t: (key: string) => key,
    });
    expect(mockDelete).toHaveBeenCalledWith('/api/navigation/company?contactId=cont_alpha');
    expect(onCompanySelect).not.toHaveBeenCalledWith('cont_alpha');
  });
});

jest.mock('@/components/navigation/core/services/navigationApi', () => ({
  NavigationApiService: { clearCompaniesCache: jest.fn() },
}));
