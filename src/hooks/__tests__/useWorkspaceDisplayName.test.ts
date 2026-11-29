/**
 * ADR-951 §4.8 — το όνομα ενός χώρου (`companies.name`), ποτέ το ωμό `comp_…`: πρώτα ο κατάλογος χώρων, μετά η
 * ταυτότητα του ενεργού χώρου (super admin σε χώρο εκτός καταλόγου — μετρημένο ζωντανά).
 */

import { renderHook } from '@testing-library/react';

var workspaces: Array<{ companyId?: string; displayName: string }> = [];
jest.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({ availableWorkspaces: workspaces }),
}));

var identity: { companyId: string; displayName: string | null } | null = null;
jest.mock('@/contexts/WorkspaceIdentityContext', () => ({
  useWorkspaceIdentity: () => identity,
}));

import { useWorkspaceDisplayName } from '../useWorkspaceDisplayName';

beforeEach(() => {
  workspaces = [
    { companyId: 'comp_a', displayName: 'ΑΛΦΑ ΤΕΧΝΙΚΗ' },
    { companyId: 'comp_b', displayName: '   ' },
  ];
  identity = null;
});

const nameOf = (companyId: string | undefined) => renderHook(() => useWorkspaceDisplayName(companyId)).result.current;

describe('useWorkspaceDisplayName', () => {
  it('Ο1 χώρος του καταλόγου ⇒ το όνομά του', () => {
    expect(nameOf('comp_a')).toBe('ΑΛΦΑ ΤΕΧΝΙΚΗ');
  });

  it('Ο2 🔴 χώρος εκτός καταλόγου και όχι ο ενεργός ⇒ undefined, ΠΟΤΕ το ωμό id', () => {
    identity = { companyId: 'comp_other', displayName: 'ΑΛΛΟΣ' };
    expect(nameOf('comp_x')).toBeUndefined();
  });

  it('Ο3 κενό όνομα ⇒ undefined (η οθόνη αποφασίζει τι δείχνει)', () => {
    expect(nameOf('comp_b')).toBeUndefined();
  });

  it('Ο4 χωρίς id ⇒ undefined', () => {
    expect(nameOf(undefined)).toBeUndefined();
  });

  it('Ο5 🔴 (ζωντανό 29/11) super admin: ο ενεργός χώρος ΕΚΤΟΣ καταλόγου ⇒ το όνομα από την ταυτότητα', () => {
    identity = { companyId: 'comp_x', displayName: 'Δοκιμαστικό Γραφείο' };
    expect(nameOf('comp_x')).toBe('Δοκιμαστικό Γραφείο');
  });

  it('Ο6 ο κατάλογος προηγείται της ταυτότητας', () => {
    identity = { companyId: 'comp_a', displayName: 'ΑΛΛΟ ΟΝΟΜΑ' };
    expect(nameOf('comp_a')).toBe('ΑΛΦΑ ΤΕΧΝΙΚΗ');
  });
});
