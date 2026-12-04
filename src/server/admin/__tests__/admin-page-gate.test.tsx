/**
 * ADR-957 §3.20 — the ONE admin page gate shared by `(app)/admin` and `(studio)`. Guards the behaviour it was
 * extracted with: verify ONCE, hand the context to the children, and on failure render `AIInboxUnauthorized`
 * with the reason — never the children.
 */

import type { ReactElement } from 'react';

import { AdminPageGate } from '../admin-page-gate';
import { requireAdminForPage } from '../admin-guards-page-auth';
import type { AdminContext } from '../admin-guards-types';

jest.mock('../admin-guards-page-auth', () => ({ requireAdminForPage: jest.fn() }));
jest.mock('@/components/admin/ai-inbox/AIInboxUnauthorized', () => ({
  __esModule: true,
  default: function AIInboxUnauthorized() {
    return null;
  },
}));

const requireAdmin = requireAdminForPage as jest.MockedFunction<typeof requireAdminForPage>;

describe('AdminPageGate', () => {
  beforeEach(() => requireAdmin.mockReset());

  it('verifies once with the given operation and renders the children with the context', async () => {
    const context = { role: 'super_admin' } as AdminContext;
    requireAdmin.mockResolvedValue(context);
    const children = jest.fn(() => 'console');

    const element = (await AdminPageGate({ operationId: 'ADMIN_SECTION_ACCESS', children })) as ReactElement<{
      children: unknown;
    }>;

    expect(requireAdmin).toHaveBeenCalledTimes(1);
    expect(requireAdmin).toHaveBeenCalledWith('ADMIN_SECTION_ACCESS');
    expect(children).toHaveBeenCalledWith(context);
    expect(element.props.children).toBe('console');
  });

  it('renders AIInboxUnauthorized with the reason and never the children when verification fails', async () => {
    requireAdmin.mockRejectedValue(new Error('Admin role required'));
    const children = jest.fn(() => 'console');

    const element = (await AdminPageGate({ operationId: 'ADMIN_SECTION_ACCESS', children })) as ReactElement<{
      error: string;
    }>;

    expect(children).not.toHaveBeenCalled();
    expect((element.type as { name: string }).name).toBe('AIInboxUnauthorized');
    expect(element.props.error).toBe('Admin role required');
  });

  it('reports «Unknown error» for a non-Error rejection', async () => {
    requireAdmin.mockRejectedValue('nope');
    const element = (await AdminPageGate({ operationId: 'X', children: () => null })) as ReactElement<{ error: string }>;
    expect(element.props.error).toBe('Unknown error');
  });
});
