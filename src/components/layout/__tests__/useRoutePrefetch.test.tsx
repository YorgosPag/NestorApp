/**
 * ADR-801 §2.14 — **ΑΓΚΥΡΑ ΧΑΡΑΚΤΗΡΙΣΜΟΥ** του `useRoutePrefetch`.
 *
 * Ο κλάδος `'admin'` ρωτά πλέον την πόρτα `ROLE_MANAGEMENT_READ` μέσω του `decideBoundaryCeiling`, αντί για δική
 * του λίστα ρόλων (CHECK 3.68 Κ1). Ο όρος του συντονιστή: **μηδενική αλλαγή για κάθε `GLOBAL_ROLE`**.
 *
 * ⚠️ Ο πίνακας είναι **αναμενόμενες τιμές**, αντιγραμμένες από την **παλιά** αντιστοίχιση
 *    (`super_admin`/`company_admin` → `'admin'` · αλλιώς `'user'`), ΟΧΙ σύγκριση με τον κριτή: μια μετάλλαξη
 *    στον κριτή θα άλλαζε και τις δύο πλευρές μιας σύγκρισης μαζί (ADR-801 §2.12, μάθημα της Ι1).
 */

import { renderHook } from '@testing-library/react';

import { GLOBAL_ROLES, type GlobalRole } from '@/lib/auth/types';

const mockUseAuth = jest.fn();
const mockPreloadUserRoutes = jest.fn();

jest.mock('@/auth', () => ({ useAuth: () => mockUseAuth() }));
jest.mock('@/utils/preloadRoutes', () => ({
  preloadUserRoutes: (...args: unknown[]) => mockPreloadUserRoutes(...args),
}));

import { useRoutePrefetch } from '../useRoutePrefetch';

/** Η παλιά `mapGlobalRoleToPreloadRole`, για τους τέσσερις ρόλους — η συμπεριφορά που ΔΕΝ πρέπει να αλλάξει. */
const EXPECTED: Readonly<Record<GlobalRole, 'admin' | 'user'>> = {
  super_admin: 'admin',
  company_admin: 'admin',
  internal_user: 'user',
  external_user: 'user',
};

function preloadRoleFor(user: Record<string, unknown> | null): unknown {
  mockUseAuth.mockReturnValue({ user });
  renderHook(() => useRoutePrefetch());
  return mockPreloadUserRoutes.mock.calls[0]?.[0];
}

beforeEach(() => {
  mockUseAuth.mockReset();
  mockPreloadUserRoutes.mockReset();
});

describe('useRoutePrefetch — ρόλος προφόρτωσης ανά GLOBAL_ROLE (μηδενική αλλαγή)', () => {
  it('ο πίνακας καλύπτει ΚΑΘΕ GLOBAL_ROLE', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...GLOBAL_ROLES].sort());
  });

  describe.each([true, false, undefined])('mfaEnrolled = %s', (mfaEnrolled) => {
    it.each(GLOBAL_ROLES.map((role) => [role, EXPECTED[role]] as const))('%s → %s', (role, expected) => {
      expect(preloadRoleFor({ globalRole: role, mfaEnrolled, companyId: 'comp_x' })).toBe(expected);
      expect(mockPreloadUserRoutes).toHaveBeenCalledWith(expected, 'comp_x');
    });
  });
});

describe('useRoutePrefetch — όρια', () => {
  it('χωρίς globalRole → user', () => {
    expect(preloadRoleFor({ companyId: 'comp_x' })).toBe('user');
  });

  it('legacy «admin» (ζωντανό στα δεδομένα: users/dev-admin) → admin: συμβατότητα ως τη Φάση 2β', () => {
    expect(preloadRoleFor({ globalRole: 'admin' })).toBe('admin');
  });

  it.each(['agent', 'sales', 'viewer', 'guest'])('νεκρός κλάδος «%s» (εκτός GLOBAL_ROLES) → user', (legacy) => {
    expect(preloadRoleFor({ globalRole: legacy })).toBe('user');
  });

  it('χωρίς φορτωμένο χρήστη → καμία προφόρτωση', () => {
    preloadRoleFor(null);
    expect(mockPreloadUserRoutes).not.toHaveBeenCalled();
  });

  it('μία φορά ανά προσάρτηση, ακόμη κι αν ξαναποδοθεί', () => {
    mockUseAuth.mockReturnValue({ user: { globalRole: 'super_admin' } });
    const { rerender } = renderHook(() => useRoutePrefetch());
    mockUseAuth.mockReturnValue({ user: { globalRole: 'super_admin', companyId: 'comp_y' } });
    rerender();
    expect(mockPreloadUserRoutes).toHaveBeenCalledTimes(1);
  });
});
