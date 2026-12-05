/**
 * 🔴 **Η ΣΕΛΙΔΑ ΤΗΣ ΚΟΝΣΟΛΑΣ ΡΟΛΩΝ ΔΕΝ ΚΡΙΝΕΙ ΡΟΛΟ — ΠΡΟΣΒΑΣΗ = Η ΑΠΑΝΤΗΣΗ ΤΗΣ ΠΟΡΤΑΣ** (ADR-801 §2.13.3 · ADR-244).
 * @related RoleManagementPageContent
 * @see ./role-console-capabilities-surface.test.tsx — οι καρτέλες (`capabilities`)
 *
 * Οι τρεις πόροι ανάγνωσης δηλώνουν `ROLE_MANAGEMENT_READ`· η καρτέλα χρηστών φορτώνει πρώτη και αναφέρει το 403.
 * Οι καρτέλες εδώ είναι αντικαταστάτες: κρίνεται μόνο η σελίδα.
 *
 * ΜΕΤΑΛΛΑΞΕΙΣ ΠΟΥ ΠΡΕΠΕΙ ΝΑ ΡΙΞΟΥΝ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ
 * 1. Η σελίδα αγνοεί το `onForbidden` (μένει η κονσόλα μετά το 403) → **Σ1**.
 * 2. Η σελίδα ξαναζητά ρόλο (`globalRole === 'super_admin' || …`) → **Σ2**.
 */

import React, { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockTabBehaviour = { forbid: false };

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// Ένας άνθρωπος χωρίς ρόλο κονσόλας στα claims: αν η σελίδα κρίνει ρόλο, το Σ2 κοκκινίζει.
jest.mock('@/auth/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u_1', companyId: 'comp_1', globalRole: 'external_user' }, loading: false }),
}));

jest.mock('../useInviteCapability', () => ({
  useInviteCapability: () => ({ canInvite: false, pending: false, verdict: { kind: 'denied' } }),
}));

jest.mock('@/components/ui/navigation/TabsComponents', () => ({
  TabsContainer: ({ tabs }: { tabs: ReadonlyArray<{ id: string; content: React.ReactNode }> }) => (
    <section>{tabs.map((tab) => <article key={tab.id}>{tab.content}</article>)}</section>
  ),
}));

jest.mock('../components/UsersTab', () => ({
  UsersTab: function MockUsersTab({ onForbidden }: { onForbidden: () => void }) {
    useEffect(() => {
      if (mockTabBehaviour.forbid) onForbidden();
    }, [onForbidden]);
    return <p>users-tab</p>;
  },
}));
jest.mock('../components/RolesTab', () => ({ RolesTab: () => null }));
jest.mock('../components/AuditTab', () => ({ AuditTab: () => null }));
jest.mock('../components/ProjectMembersTab', () => ({ ProjectMembersTab: () => null }));
jest.mock('../components/InviteUserDialog', () => ({ InviteUserDialog: () => null }));

import { RoleManagementPageContent } from '../../pages/RoleManagementPageContent';

describe('Σ — η σελίδα: πρόσβαση = απάντηση της πόρτας, όχι ρόλος', () => {
  it('Σ1: 403 του πόρου ⇒ Access Denied', async () => {
    mockTabBehaviour.forbid = true;
    render(<RoleManagementPageContent />);
    expect(await screen.findByText('roleManagement.accessDenied')).toBeInTheDocument();
    expect(screen.queryByText('users-tab')).not.toBeInTheDocument();
  });

  it('Σ2: ο ρόλος των claims ΔΕΝ κρίνει — χωρίς 403 η κονσόλα ανοίγει ακόμη και σε «external_user»', () => {
    mockTabBehaviour.forbid = false;
    render(<RoleManagementPageContent />);
    expect(screen.getByText('users-tab')).toBeInTheDocument();
    expect(screen.queryByText('roleManagement.accessDenied')).not.toBeInTheDocument();
  });
});
