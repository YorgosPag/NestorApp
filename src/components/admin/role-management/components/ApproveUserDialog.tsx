'use client';

/**
 * ADR-660: Approve User Dialog
 *
 * Εγκρίνει έναν αυτο-εγγεγραμμένο (pending / unassigned) χρήστη: του αναθέτει
 * ρόλο + companyId μέσω του υπάρχοντος SSoT endpoint `set-user-claims` (θέτει
 * claims + δημιουργεί member doc + user doc active + audit). ΔΕΝ φτιάχνει νέο
 * μηχανισμό — απλώς οδηγεί το ήδη υπάρχον provisioning.
 */

import { useState, useCallback } from 'react';
import { apiClient } from '@/lib/api/enterprise-api-client';
import { API_ROUTES } from '@/config/domain-constants';
import { useNotifications } from '@/providers/NotificationProvider';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useAuth } from '@/auth/contexts/AuthContext';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { DialogConfirmFooter } from './DialogConfirmFooter';
import { Alert } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';

import type { CompanyUser } from '../types';
import type { GlobalRole } from '@/lib/auth/types';
import { PREDEFINED_ROLES } from '@/lib/auth/roles';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { cn } from '@/lib/utils';

// =============================================================================
// TYPES
// =============================================================================

interface ApproveUserDialogProps {
  user: CompanyUser;
  /**
   * ADR-801 §2.13.3 — οι ρόλοι που ο εγκρίνων ΜΠΟΡΕΙ να δώσει: `capabilities.grantableRoles` του `GET users`, δηλαδή
   * η ετυμηγορία του `decideRoleGrant` (ο ίδιος κριτής με την πόρτα `set-user-claims`). Ποτέ ολόκληρος ο κατάλογος.
   */
  grantableRoles: readonly GlobalRole[];
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

// Ασφαλές default: ελάχιστα προνόμια. Ο admin μπορεί να επιλέξει υψηλότερο ρόλο.
const DEFAULT_APPROVAL_ROLE: GlobalRole = 'external_user';

/** Το default μόνο αν επιτρέπεται· αλλιώς ο ΧΑΜΗΛΟΤΕΡΟΣ επιτρεπτός (ο κατάλογος είναι σε φθίνουσα σειρά). */
function initialApprovalRole(grantable: readonly GlobalRole[]): GlobalRole | null {
  if (grantable.includes(DEFAULT_APPROVAL_ROLE)) return DEFAULT_APPROVAL_ROLE;
  return grantable.at(-1) ?? null;
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ApproveUserDialog({ user, grantableRoles, open, onClose, onSuccess }: ApproveUserDialogProps) {
  const { user: admin } = useAuth();
  const { success, error: notifyError } = useNotifications();
  const { t } = useTranslation('admin');
  const colors = useSemanticColors();

  const [role, setRole] = useState<GlobalRole | null>(() => initialApprovalRole(grantableRoles));
  const [isSubmitting, setIsSubmitting] = useState(false);

  const companyId = admin?.companyId ?? null;
  const canSubmit = Boolean(companyId) && Boolean(user.email) && role !== null && !isSubmitting;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit || !companyId || !role) return;

    setIsSubmitting(true);
    try {
      await apiClient.post(API_ROUTES.ADMIN.SET_USER_CLAIMS, {
        uid: user.uid,
        email: user.email,
        companyId,
        globalRole: role,
      });
      success(t('roleManagement.approve.success'));
      onSuccess();
    } catch (err) {
      const message = err instanceof Error ? err.message : t('roleManagement.approve.error');
      notifyError(message);
    } finally {
      setIsSubmitting(false);
    }
  }, [canSubmit, companyId, user.uid, user.email, role, success, notifyError, t, onSuccess]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('roleManagement.approve.title')}</DialogTitle>
          <DialogDescription>{t('roleManagement.approve.description')}</DialogDescription>
        </DialogHeader>

        <section className="space-y-4">
          <article className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
            <figure className="flex flex-col">
              <span className="font-medium text-sm">{user.displayName ?? user.email}</span>
              <span className={cn('text-xs', colors.text.muted)}>{user.email}</span>
            </figure>
          </article>

          <fieldset className="space-y-2">
            <Label htmlFor="approve-role-select">{t('roleManagement.approve.assignRole')}</Label>
            <Select value={role ?? undefined} onValueChange={(value) => setRole(value as GlobalRole)}>
              <SelectTrigger id="approve-role-select" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {grantableRoles.map((globalRole) => {
                  const roleDef = PREDEFINED_ROLES[globalRole];
                  return (
                    <SelectItem key={globalRole} value={globalRole}>
                      <span className="flex flex-col">
                        <span>{t(`common:globalRoles.${globalRole}`)}</span>
                        {roleDef && (
                          <span className={cn('text-xs', colors.text.muted)}>
                            L{roleDef.level} — {t(`common:globalRoleDescriptions.${globalRole}`)}
                          </span>
                        )}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </fieldset>

          <Alert>
            <p className="text-sm">{t('roleManagement.approve.note')}</p>
          </Alert>
        </section>

        <DialogConfirmFooter
          onCancel={onClose}
          onConfirm={handleSubmit}
          confirmKey="roleManagement.approve.confirm"
          isSubmitting={isSubmitting}
          canSubmit={canSubmit}
        />
      </DialogContent>
    </Dialog>
  );
}
