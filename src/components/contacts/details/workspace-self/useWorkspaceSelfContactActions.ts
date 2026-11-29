'use client';

/**
 * @fileoverview **Οι ενέργειες «επαφή ↔ χώρος» από τη σελίδα της επαφής** (ADR-951 §4.8, Β2).
 * @module components/contacts/details/workspace-self/useWorkspaceSelfContactActions
 *
 * Δύο ενέργειες, **η ΙΔΙΑ πόρτα** με τις Ρυθμίσεις (`PUT /api/companies/self-contact` → ο ΕΝΑΣ γραφέας
 * `linkSelfContact`, που ξανακρίνει τα πάντα μέσα σε συναλλαγή):
 * - **«Αυτή η επαφή είναι ο χώρος μου»** ⇒ `keep-workspace-logo`: ο δεσμός, χωρίς να αλλάξει το λογότυπο. Αν η επαφή
 *   έχει εικόνα και ο χώρος δεν έχει λογότυπο, η δεύτερη ενέργεια εμφανίζεται αμέσως μετά — δύο ρητά βήματα, ποτέ
 *   σιωπηλή αντικατάσταση. Η αντικατάσταση **υπάρχοντος** λογοτύπου γίνεται από τις Ρυθμίσεις, με προεπισκόπηση.
 * - **«Χρήση της εικόνας της επαφής ως λογότυπο του χώρου»** ⇒ `use-contact-image` πάνω στην ήδη συνδεδεμένη επαφή.
 *
 * 🔑 Μετά την επιτυχία ξαναδιαβάζεται η ταυτότητα του χώρου (`refresh`) — ο browser δεν συνθέτει κατάσταση μόνος του.
 */

import { useCallback, useState } from 'react';

import { API_ROUTES } from '@/config/domain-constants';
import { useWorkspaceIdentityRefresh } from '@/contexts/WorkspaceIdentityContext';
import { ApiClientError } from '@/lib/api/api-client-types';
import { apiClient } from '@/lib/api/enterprise-api-client';
import {
  SELF_CONTACT_REFUSAL_KEY,
  plainRefusalOf,
} from '@/components/settings/company/self-contact/self-contact-refusals';
import type { SelfContactLogoChoice, SelfContactResponse } from '@/types/company-self-contact';

export type WorkspaceSelfAction = 'mark' | 'use-image';

/** Το κλειδί του μηνύματος: άρνηση του server (namespace `org-structure`) ή γενική αποτυχία (`contacts-core`). */
export type WorkspaceSelfProblem = { readonly key: string };

const CHOICE: Readonly<Record<WorkspaceSelfAction, SelfContactLogoChoice>> = {
  mark: 'keep-workspace-logo',
  'use-image': 'use-contact-image',
};

function problemOf(error: unknown): WorkspaceSelfProblem {
  const refusal = error instanceof ApiClientError ? plainRefusalOf(error.errorBody) : null;
  return { key: refusal === null ? 'contacts-core:header.workspaceSelf.saveFailed' : `org-structure:${SELF_CONTACT_REFUSAL_KEY[refusal]}` };
}

export function useWorkspaceSelfContactActions(contactId: string) {
  const refresh = useWorkspaceIdentityRefresh();
  const [pending, setPending] = useState<WorkspaceSelfAction | null>(null);
  const [problem, setProblem] = useState<WorkspaceSelfProblem | null>(null);

  const run = useCallback(async (action: WorkspaceSelfAction) => {
    if (pending !== null || contactId === '') return;
    setPending(action);
    setProblem(null);
    try {
      await apiClient.put<SelfContactResponse>(API_ROUTES.COMPANY_SELF_CONTACT, { contactId, logoChoice: CHOICE[action] });
      refresh();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setPending(null);
    }
  }, [pending, contactId, refresh]);

  return { pending, problem, run };
}
