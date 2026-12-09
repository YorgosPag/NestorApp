/**
 * @fileoverview **Η οθόνη προφίλ στέλνει ΜΟΝΟ ό,τι άλλαξε ο άνθρωπος** — ADR-841 §7 Α23 Φ3.2 Γ3 · ADR-964.
 * @related subapps/accounting/hooks/useCompanySetup.ts
 *
 *   Κ1  🔴 Άλλαξε μόνο το επάγγελμα ⇒ `fields: ["profession"]` (η φόρμα ταξιδεύει ολόκληρη για επικύρωση)
 *   Κ2  🔑 Χωρίς φορτωμένο προφίλ (πρώτη ρύθμιση) ⇒ ΚΑΜΙΑ μάσκα (πλήρης αποθήκευση)
 *   Κ3  🔴 Μετά την αποθήκευση ξαναφορτώνει ⇒ νέα βάση: ίδια φόρμα ξανά ⇒ `fields: []`
 *   Κ4  🔑 ADR-964: η ταυτότητα (της επαφής) φτάνει στην οθόνη ΚΑΙ πριν από την πρώτη ρύθμιση
 *   Κ5  🔴 ADR-964: η ταυτότητα του συντεθειμένου προφίλ ΔΕΝ μπαίνει ποτέ στη μάσκα
 */

import { act, renderHook, waitFor } from '@testing-library/react';

import { API_ROUTES } from '@/config/domain-constants';
import type { CompanyProfile, CompanySetupInput } from '@/subapps/accounting/types';
import type { CompanyIdentityView, CompanySetupView } from '@/subapps/accounting/types/company';

import { useCompanySetup } from '../useCompanySetup';

// ⚠️ ΣΤΑΘΕΡΗ αναφορά χρήστη: ο hook εξαρτά callbacks από το `user` — νέο αντικείμενο ανά render = βρόχος.
const mockUser = { getIdToken: async () => 'token' };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser }) }));

const IDENTITY = {
  businessName: 'ΠΑΓΩΝΗΣ ΑΝΩΝΥΜΗ ΕΤΑΙΡΕΙΑ', vatNumber: '123456789', taxOffice: '', gemiNumber: null,
  address: '', city: '', postalCode: '', phone: '2310000000', mobile: null, email: null, website: null,
  mainKad: null, secondaryKads: [], identitySource: 'contact', selfContactId: 'cont_self',
} as unknown as CompanyIdentityView;

/** Ο ρόλος — ό,τι γράφει η Ρύθμιση (ADR-964). */
const ROLE = { entityType: 'sole_proprietor', profession: 'Κατασκευές', currency: 'EUR' } as const;

/** Το προφίλ όπως το επιστρέφει ο διακομιστής: ρόλος ⨝ ταυτότητα της επαφής. */
const STORED = {
  ...ROLE, ...IDENTITY, createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z',
} as unknown as CompanyProfile;

/** Η φόρμα της οθόνης στέλνει μόνο τον ρόλο (`setupInputOf`). */
function formOf(overrides: Record<string, unknown> = {}): CompanySetupInput {
  return { ...ROLE, ...overrides } as unknown as CompanySetupInput;
}

function respond(body: unknown): Response {
  return { status: 200, ok: true, json: async () => body } as unknown as Response;
}

const fetchMock = jest.fn();
let loaded: CompanySetupView = { profile: STORED, identity: IDENTITY };

beforeEach(() => {
  loaded = { profile: STORED, identity: IDENTITY };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
    respond({ success: true, data: init?.method === 'PUT' ? null : loaded }),
  );
  global.fetch = fetchMock as unknown as typeof fetch;
});

function sentBodies(): Record<string, unknown>[] {
  return fetchMock.mock.calls
    .filter(([url, init]) => url === API_ROUTES.ACCOUNTING.SETUP.BASE && init?.method === 'PUT')
    .map(([, init]) => JSON.parse(String(init.body)) as Record<string, unknown>);
}

async function mounted() {
  const hook = renderHook(() => useCompanySetup());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  return hook;
}

describe('useCompanySetup — μάσκα πεδίων (ADR-841 Α23 Γ3 · ADR-964)', () => {
  it('🔴 Κ1 — άλλαξε μόνο το επάγγελμα ⇒ `fields: ["profession"]`, η φόρμα ολόκληρη για επικύρωση', async () => {
    const { result } = await mounted();
    await waitFor(() => expect(result.current.profile).toEqual(STORED));

    await act(async () => {
      await result.current.saveSetup(formOf({ profession: 'Μηχανικός' }));
    });

    expect(sentBodies()).toEqual([
      expect.objectContaining({ currency: 'EUR', profession: 'Μηχανικός', fields: ['profession'] }),
    ]);
  });

  it('🔑 Κ2 — χωρίς φορτωμένο προφίλ (πρώτη ρύθμιση) ⇒ ΚΑΜΙΑ μάσκα', async () => {
    loaded = { profile: null, identity: IDENTITY };
    const { result } = await mounted();

    await act(async () => {
      await result.current.saveSetup(formOf());
    });

    expect(sentBodies()[0]).not.toHaveProperty('fields');
  });

  it('🔴 Κ3 — μετά την αποθήκευση ξαναφορτώνει ⇒ ΝΕΑ βάση: ίδια φόρμα ξανά ⇒ `fields: []`', async () => {
    const { result } = await mounted();
    await waitFor(() => expect(result.current.profile).toEqual(STORED));
    const edited = formOf({ profession: 'Μηχανικός' });
    loaded = { profile: { ...STORED, profession: 'Μηχανικός' } as CompanyProfile, identity: IDENTITY };

    await act(async () => {
      await result.current.saveSetup(edited);
    });
    await waitFor(() => expect(result.current.profile?.profession).toBe('Μηχανικός'));
    await act(async () => {
      await result.current.saveSetup(edited);
    });

    expect(sentBodies().map((body) => body.fields)).toEqual([['profession'], []]);
  });

  it('🔑 Κ4 — ADR-964: χωρίς ρόλο, η ταυτότητα της επαφής φτάνει ΗΔΗ στην οθόνη', async () => {
    loaded = { profile: null, identity: IDENTITY };
    const { result } = await mounted();

    await waitFor(() => expect(result.current.identity).toEqual(IDENTITY));
    expect(result.current.profile).toBeNull();
  });

  it('🔴 Κ5 — ADR-964: η ταυτότητα του συντεθειμένου προφίλ ΔΕΝ μπαίνει ποτέ στη μάσκα', async () => {
    const { result } = await mounted();
    await waitFor(() => expect(result.current.profile).toEqual(STORED));

    await act(async () => {
      await result.current.saveSetup(formOf());
    });

    expect(sentBodies()[0].fields).toEqual([]);
  });
});
