'use client';

/**
 * ADR-244: Role Management Admin Console — Main Page
 *
 * 4-tab shell for user management, roles & permissions, audit log, and project members.
 *
 * ADR-801 §2.13.3 — **η σελίδα δεν κρίνει ρόλο.** Πρόσβαση = ο πόρος απάντησε (το 403 του `GET users` ⇒
 * Access Denied)· τα κουμπιά = τα `capabilities` που φέρνει κάθε πόρος, υπολογισμένα με τη δήλωση της πόρτας.
 *
 * @performance ADR-294 Batch 5 — lazy-loaded via LazyRoutes
 */

import { useCallback, useState } from 'react';

import { useAuth } from '@/auth/contexts/AuthContext';
import { useTranslation } from '@/i18n/hooks/useTranslation';

import { TabsContainer } from '@/components/ui/navigation/TabsComponents';
import type { TabDefinition } from '@/components/ui/navigation/TabsComponents';
import { Alert } from '@/components/ui/alert';
import { Users, Shield, FileText, FolderOpen } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { InviteUserDialog } from '../role-management/components/InviteUserDialog';
import { INVITE_KEYS } from '../role-management/invite-labels';
import { useInviteCapability } from '../role-management/useInviteCapability';
import { UsersTab } from '../role-management/components/UsersTab';
import { RolesTab } from '../role-management/components/RolesTab';
import { AuditTab } from '../role-management/components/AuditTab';
import { ProjectMembersTab } from '../role-management/components/ProjectMembersTab';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { cn } from '@/lib/utils';

// =============================================================================
// PAGE COMPONENT
// =============================================================================

export function RoleManagementPageContent() {
  const { user, loading } = useAuth();
  const { t } = useTranslation('admin');
  const colors = useSemanticColors();

  // ---------------------------------------------------------------------------
  // ADR-853 Φ6 — η πρόσκληση ζει **εδώ**, όχι μέσα στην καρτέλα
  // ---------------------------------------------------------------------------
  // Το `TabsContainer` είναι **@deprecated alias** (CHECK 3.24 κάνει ratchet νέες
  // εισαγωγές) και **δεν έχει υποδοχή ενεργειών** — άρα το κουμπί ανήκει στο `<header>`.
  //
  // 🔴 Ρωτάμε **τον κριτή**, με την ίδια ικανότητα που φυλά την πόρτα
  //    `POST /api/workspace-invitations` (CHECK 3.68) — ο `company_admin` την έχει (ADR-853 Α3).
  const invite = useInviteCapability();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitedNonce, setInvitedNonce] = useState(0);

  // ---------------------------------------------------------------------------
  // ADR-801 §2.13.3 — πρόσβαση: την κρίνει η πόρτα `ROLE_MANAGEMENT_READ`, όχι η σελίδα
  // ---------------------------------------------------------------------------
  // Οι τρεις πόροι ανάγνωσης δηλώνουν την ΙΔΙΑ σταθερά, και η καρτέλα χρηστών είναι η προεπιλεγμένη (φορτώνει
  // πρώτη)· το 403 της ⇒ η σελίδα αρνείται. Χωρίς χρήστη (αποσύνδεση) δεν υπάρχει αίτημα να απαντήσει.
  const [forbidden, setForbidden] = useState(false);
  const handleForbidden = useCallback(() => setForbidden(true), []);
  const hasAccess = user !== null && !forbidden;

  // ---------------------------------------------------------------------------
  // Loading state
  // ---------------------------------------------------------------------------
  if (loading) {
    return (
      <main className="p-6 flex items-center justify-center min-h-[60vh]">
        <p className={cn("animate-pulse", colors.text.muted)}>
          {t('roleManagement.loading', 'Loading access permissions...')}
        </p>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  // Access denied
  // ---------------------------------------------------------------------------
  if (!hasAccess) {
    return (
      <main className="p-6">
        <Alert variant="destructive">
          <h2 className="font-semibold text-lg">
            {t('roleManagement.accessDenied', 'Access Denied')}
          </h2>
          <p className="mt-1 text-sm">
            {t(
              'roleManagement.accessDeniedDescription',
              'You do not have permission to access the Role Management console. Only Super Admins and Company Admins may view this page.'
            )}
          </p>
        </Alert>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  // Main layout
  // ---------------------------------------------------------------------------
  return (
    <main className="p-6">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <hgroup>
          <h1 className="text-2xl font-bold tracking-tight">
            {t('roleManagement.title', 'Role Management')}
          </h1>
          <p className={cn("mt-1", colors.text.muted)}>
            {t('roleManagement.subtitle', 'Manage users, roles, and permissions for your organization.')}
          </p>
        </hgroup>

        {/* ⚠️ Όσο **εκκρεμεί** η ταυτότητα δεν δείχνουμε τίποτα: το `AuthContext.loading`
            ξεκινά `true` σε **κάθε** συνεδρία, άρα χωρίς τον φρουρό κάθε πρώτη απόδοση θα
            έκρυβε το κουμπί με άρνηση **που δεν κρίθηκε ποτέ** και μετά θα αναβόσβηνε. */}
        {invite.canInvite && !invite.pending && (
          <Button onClick={() => setInviteOpen(true)}>{t(INVITE_KEYS.button)}</Button>
        )}
      </header>

      {inviteOpen && (
        <InviteUserDialog
          open
          onClose={() => setInviteOpen(false)}
          // Η καρτέλα είναι ο **ιδιοκτήτης** της λίστας· εδώ στέλνεται μόνο το σήμα.
          onIssued={() => setInvitedNonce((previous) => previous + 1)}
        />
      )}

      <TabsContainer
        tabs={[
          { id: 'users', label: t('roleManagement.tabs.users', 'Users'), icon: Users, content: <UsersTab refreshNonce={invitedNonce} onForbidden={handleForbidden} /> },
          { id: 'roles', label: t('roleManagement.tabs.roles', 'Roles & Permissions'), icon: Shield, content: <RolesTab /> },
          { id: 'audit', label: t('roleManagement.tabs.audit', 'Audit Log'), icon: FileText, content: <AuditTab /> },
          { id: 'projects', label: t('roleManagement.tabs.projects', 'Project Members'), icon: FolderOpen, content: <ProjectMembersTab /> },
        ] satisfies TabDefinition[]}
        defaultTab="users"
      />
    </main>
  );
}

export default RoleManagementPageContent;
