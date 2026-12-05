/**
 * 🔴 **Η ΟΘΟΝΗ ΤΗΣ ΚΟΝΣΟΛΑΣ ΡΟΛΩΝ ΔΙΑΒΑΖΕΙ ΤΑ `capabilities` ΤΟΥ ΠΟΡΟΥ — ΔΕΝ ΚΡΙΝΕΙ ΡΟΛΟ** (ADR-801 §2.13.3 · ADR-244).
 * @related UsersTab · UserRowActions · ApproveUserDialog · RoleChangeDialog · AuditTab · ProjectMembersTab
 * @see ./role-console-page-access.test.tsx — η σελίδα (πρόσβαση = 403 του πόρου)
 *
 * Ο server (C-γ1) απαντά μαζί με τη λίστα **τι να δείξει η οθόνη**. Εδώ αποδεικνύεται ότι η οθόνη το ακούει.
 *
 * ΜΕΤΑΛΛΑΞΕΙΣ ΠΟΥ ΠΡΕΠΕΙ ΝΑ ΡΙΞΟΥΝ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ
 * 1. Το `UsersTab` δεν καλεί `onForbidden` στο 403 (μόνο toast) → **Χ1**.
 * 2. Η έγκριση κρεμιέται ξανά από το `canEdit` αντί για το `canApprove` → **Χ2**.
 * 3. Ο διάλογος έγκρισης δείχνει όλο τον κατάλογο (`GLOBAL_ROLES`) αντί για τα `grantableRoles` → **Χ3**.
 * 4. Τα κουμπιά πλατφόρμας αγνοούν το `canEditPlatform` → **Χ4**.
 * 5. Ο διάλογος αλλαγής ρόλου δείχνει όλο τον κατάλογο → **Χ5**.
 * 6. Το `AuditTab` αγνοεί το `capabilities.canExport` → **Ι1**.
 * 7. Το `ProjectMembersTab` αγνοεί το `capabilities.canWrite` → **Μ1**.
 */

import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';

const mockGet = jest.fn();
const mockNotify = { success: jest.fn(), warning: jest.fn(), error: jest.fn() };
const mockInvite = { canInvite: true, pending: false, verdict: { kind: 'granted' } };
const mockAuthUser = { uid: 'u_admin', companyId: 'comp_1', globalRole: 'external_user' };

jest.mock('@/lib/api/enterprise-api-client', () => ({
  apiClient: {
    get: (url: string) => mockGet(url),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/providers/NotificationProvider', () => ({
  useNotifications: () => mockNotify,
}));

jest.mock('@/lib/intl-formatting', () => ({
  formatRelativeTime: (iso: string) => `rel(${iso})`,
  formatDeadlineRelative: (iso: string) => `deadline(${iso})`,
  compareByLocale: (a: string, b: string) => a.localeCompare(b),
}));

jest.mock('@/auth/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockAuthUser, loading: false }),
}));

jest.mock('../useInviteCapability', () => ({
  useInviteCapability: () => mockInvite,
}));

type Kids = { children?: React.ReactNode };

jest.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, children }: Kids & { open?: boolean }) => (open ? <section>{children}</section> : null),
  DialogContent: ({ children }: Kids) => <section>{children}</section>,
  DialogHeader: ({ children }: Kids) => <header>{children}</header>,
  DialogTitle: ({ children }: Kids) => <h2>{children}</h2>,
  DialogDescription: ({ children }: Kids) => <p>{children}</p>,
  DialogFooter: ({ children }: Kids) => <footer>{children}</footer>,
}));

// Ο Radix ζει σε portal που το jsdom δεν προσομοιώνει: κάθε επιλογή γίνεται κουμπί που καλεί το `onValueChange`.
jest.mock('@/components/ui/select', () => {
  const { createContext, useContext } = jest.requireActual<typeof import('react')>('react');
  const OnChange = createContext<((value: string) => void) | undefined>(undefined);
  return {
    Select: ({ children, onValueChange }: Kids & { onValueChange?: (value: string) => void }) => (
      <OnChange.Provider value={onValueChange}>
        <fieldset>{children}</fieldset>
      </OnChange.Provider>
    ),
    SelectTrigger: ({ children }: Kids) => <span>{children}</span>,
    SelectValue: () => null,
    SelectContent: ({ children }: Kids) => <ul>{children}</ul>,
    SelectItem: function MockSelectItem({ value, children }: Kids & { value: string }) {
      const onValueChange = useContext(OnChange);
      return (
        <li data-option-value={value}>
          <button type="button" onClick={() => onValueChange?.(value)}>{children}</button>
        </li>
      );
    },
  };
});

jest.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: Kids) => <span>{children}</span>,
  Tooltip: ({ children }: Kids) => <span>{children}</span>,
  TooltipTrigger: ({ children }: Kids) => <span>{children}</span>,
  TooltipContent: ({ children }: Kids) => <span>{children}</span>,
}));

import { ApiClientError } from '@/lib/api/api-client-types';
import { GLOBAL_ROLES, type GlobalRole } from '@/lib/auth/types';
import { UsersTab } from '../components/UsersTab';
import { AuditTab } from '../components/AuditTab';
import { ProjectMembersTab } from '../components/ProjectMembersTab';
import type { CompanyUser } from '../types';

function userWith(overrides: Partial<CompanyUser> = {}): CompanyUser {
  return {
    uid: 'u_target',
    email: 'staff@example.com',
    displayName: 'Staff',
    photoURL: null,
    globalRole: 'external_user',
    status: 'active',
    mfaEnrolled: false,
    lastSignIn: null,
    projectCount: 0,
    permissionSetIds: [],
    projectMemberships: [],
    companyId: 'comp_1',
    disabled: false,
    accessPause: null,
    ...overrides,
  };
}

const PENDING = userWith({ uid: 'u_pending', email: 'pending@example.com', companyId: null, status: 'pending' });
const MEMBER = userWith({ uid: 'u_member', email: 'member@example.com', globalRole: 'internal_user' });
const COMPANY_ADMIN_GRANTS: readonly GlobalRole[] = ['internal_user', 'external_user'];

function answerUsers(canEditPlatform: boolean, grantableRoles: readonly GlobalRole[]) {
  mockGet.mockResolvedValue({
    users: [PENDING, MEMBER],
    total: 2,
    invitations: [],
    capabilities: { canEditPlatform, grantableRoles },
  });
}

const rowOf = (email: string) => within(screen.getByText(email).closest('tr') as HTMLElement);
/** Η λίστα φτάνει ασύγχρονα: περιμένει τη γραμμή πριν τη ρωτήσει. */
async function findRow(email: string) {
  await screen.findByText(email);
  return rowOf(email);
}
// ⚠️ Μόνο οι επιλογές του ΔΙΑΛΟΓΟΥ: το φίλτρο ρόλων της καρτέλας (`<nav>`) δείχνει επίτηδες όλο τον κατάλογο.
const offeredRoles = () =>
  Array.from(document.querySelectorAll('[data-option-value]'))
    .filter((node) => node.closest('nav') === null)
    .map((node) => node.getAttribute('data-option-value'))
    .filter((value): value is GlobalRole => (GLOBAL_ROLES as readonly string[]).includes(value ?? ''));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Χ — η καρτέλα χρηστών', () => {
  it('Χ1: 403 ⇒ `onForbidden`, χωρίς toast σφάλματος', async () => {
    mockGet.mockRejectedValue(new ApiClientError('forbidden', 403));
    const onForbidden = jest.fn();
    render(<UsersTab onForbidden={onForbidden} />);
    await waitFor(() => expect(onForbidden).toHaveBeenCalledTimes(1));
    expect(mockNotify.error).not.toHaveBeenCalled();
  });

  it('Χ2: η έγκριση φαίνεται με `users:users:manage` ΧΩΡΙΣ `canEditPlatform` (company_admin)', async () => {
    answerUsers(false, COMPANY_ADMIN_GRANTS);
    render(<UsersTab onForbidden={jest.fn()} />);
    expect(await (await findRow('pending@example.com')).findByRole('button', { name: 'roleManagement.actions.approve' }))
      .toBeInTheDocument();
  });

  it('Χ3: ο διάλογος έγκρισης προσφέρει ΜΟΝΟ τα `grantableRoles`', async () => {
    answerUsers(false, COMPANY_ADMIN_GRANTS);
    render(<UsersTab onForbidden={jest.fn()} />);
    await userEvent.click(
      await (await findRow('pending@example.com')).findByRole('button', { name: 'roleManagement.actions.approve' }),
    );
    expect(offeredRoles()).toEqual(COMPANY_ADMIN_GRANTS);
  });

  it('Χ4: χωρίς `canEditPlatform` καμία πράξη πλατφόρμας· με αυτό, εμφανίζονται', async () => {
    answerUsers(false, COMPANY_ADMIN_GRANTS);
    const { unmount } = render(<UsersTab onForbidden={jest.fn()} />);
    await (await findRow('member@example.com')).findByRole('button', { name: 'roleManagement.actions.details' });
    expect(rowOf('member@example.com').queryByRole('button', { name: 'roleManagement.actions.changeRole' }))
      .not.toBeInTheDocument();
    unmount();

    answerUsers(true, GLOBAL_ROLES);
    render(<UsersTab onForbidden={jest.fn()} />);
    expect(await (await findRow('member@example.com')).findByRole('button', { name: 'roleManagement.actions.changeRole' }))
      .toBeInTheDocument();
  });

  it('Χ5: ο διάλογος αλλαγής ρόλου προσφέρει τα `grantableRoles` + τον τωρινό ρόλο, με τη σειρά του καταλόγου', async () => {
    answerUsers(true, ['external_user']);
    render(<UsersTab onForbidden={jest.fn()} />);
    await userEvent.click(
      await (await findRow('member@example.com')).findByRole('button', { name: 'roleManagement.actions.changeRole' }),
    );
    expect(offeredRoles()).toEqual(['internal_user', 'external_user']);
  });
});

describe('Ι — η καρτέλα ιστορικού', () => {
  it.each([true, false])('Ι1: εξαγωγή ⇔ `capabilities.canExport` (%s)', async (canExport) => {
    mockGet.mockResolvedValue({ entries: [], total: 0, nextCursor: null, capabilities: { canExport } });
    render(<AuditTab />);
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    // ⚠️ Η απουσία ισχύει ΚΑΙ πριν την απάντηση (κλειστό εξ ορισμού): πρώτα να φτάσει και να εφαρμοστεί η απάντηση,
    //    αλλιώς το «false» περνά πάντα (μετάλλαξη G6, 2026-12-06).
    await act(async () => {
      await mockGet.mock.results[0]?.value;
    });
    expect(screen.queryAllByRole('button', { name: 'roleManagement.auditTab.export' })).toHaveLength(canExport ? 1 : 0);
  });
});

describe('Μ — η καρτέλα μελών έργου', () => {
  it.each([true, false])('Μ1: «Προσθήκη μέλους» ⇔ `capabilities.canWrite` (%s)', async (canWrite) => {
    mockGet.mockImplementation((url: string) =>
      url.includes('projectId=')
        ? Promise.resolve({ members: [], total: 0, capabilities: { canWrite } })
        : Promise.resolve({ projects: [{ id: 'p_1', name: 'Έργο Α', status: 'active' }] }));
    render(<ProjectMembersTab />);
    await userEvent.click(await screen.findByRole('button', { name: 'Έργο Α' }));
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith(expect.stringContaining('projectId=p_1')));
    if (canWrite) {
      expect(await screen.findByRole('button', { name: 'roleManagement.projectMembers.addMember' })).toBeInTheDocument();
    } else {
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'roleManagement.projectMembers.addMember' })).not.toBeInTheDocument());
    }
  });
});
