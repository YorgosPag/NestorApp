/**
 * @fileoverview **Η λίστα κατηγοριών διαβάζει τον φάκελο του `defineRoute`** — ADR-ACC-021 · ADR-603.
 * @related subapps/accounting/hooks/useCustomCategories.ts · app/api/accounting/categories/route.ts
 *
 *   Κ1  🔴 `ok(categories)` ⇒ `{ success, data: [...] }` ⇒ ο hook δείχνει ΤΙΣ κατηγορίες (όχι «Δεν υπάρχουν»).
 *          Η παλινδρόμηση: από το `6e52db0252` ως 2026-12-10 διαβαζόταν `categories` ⇒ πάντα κενή λίστα.
 *   Κ2  🔴 `created({ id, code })` ⇒ η δημιουργία επιστρέφει `{ id, code }`, όχι `undefined`.
 *   Κ3  🔑 Αποτυχία διακομιστή ⇒ ΣΦΑΛΜΑ στην οθόνη, όχι σιωπηλή κενή λίστα.
 */

import { act, renderHook, waitFor } from '@testing-library/react';

import type { CustomCategoryDocument } from '@/subapps/accounting/types';

import { useCustomCategories } from '../useCustomCategories';

// ⚠️ ΣΤΑΘΕΡΗ αναφορά χρήστη: ο hook εξαρτά callbacks από το `user` — νέο αντικείμενο ανά render = βρόχος.
const mockUser = { getIdToken: async () => 'token' };
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mockUser }) }));
const mockT = (key: string) => key;
jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t: mockT }) }));

const CATEGORY = {
  categoryId: 'custcat_1', code: 'custom_1', type: 'expense', label: 'Κόστος οικοπέδου & έργου (απόθεμα)',
  description: '', mydataCode: 'category2_1', e3Code: '102_001', defaultVatRate: 24, vatDeductible: true,
  vatDeductiblePercent: 100, isActive: true, sortOrder: 100, icon: 'Tag',
} as unknown as CustomCategoryDocument;

function respond(body: unknown, status = 200): Response {
  return { status, ok: status < 400, json: async () => body } as unknown as Response;
}

let fetchMock: jest.Mock;

beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('useCustomCategories — φάκελος `defineRoute`', () => {
  it('Κ1: η λίστα έρχεται από το `data` του φακέλου', async () => {
    fetchMock.mockResolvedValue(respond({ success: true, data: [CATEGORY] }));
    const { result } = renderHook(() => useCustomCategories({ includeInactive: true }));
    await waitFor(() => expect(result.current.categories).toEqual([CATEGORY]));
    expect(result.current.error).toBeNull();
  });

  it('Κ2: η δημιουργία επιστρέφει `{ id, code }` από το `data`', async () => {
    fetchMock.mockResolvedValue(respond({ success: true, data: [] }));
    const { result } = renderHook(() => useCustomCategories());
    await waitFor(() => expect(result.current.loading).toBe(false));

    fetchMock.mockResolvedValueOnce(respond({ success: true, data: { id: 'custcat_2', code: 'custom_2' } }, 201));
    let created: { id: string; code: string } | undefined;
    await act(async () => {
      created = await result.current.createCategory({} as never);
    });
    expect(created).toEqual({ id: 'custcat_2', code: 'custom_2' });
  });

  it('Κ3: αποτυχία διακομιστή ⇒ σφάλμα, ποτέ «Δεν υπάρχουν» σιωπηλά', async () => {
    fetchMock.mockResolvedValue(respond({ success: false, error: 'boom' }, 500));
    const { result } = renderHook(() => useCustomCategories());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.categories).toEqual([]);
  });
});
