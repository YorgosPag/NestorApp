'use client';

/**
 * @fileoverview Accounting Subapp — useCompanySetup Hook
 * @description Client-side hook για φόρτωση/αποθήκευση ρυθμίσεων επιχείρησης (M-001)
 * @author Claude Code (Anthropic AI) + Γιώργος Παγώνης
 * @created 2026-02-09
 * @version 1.0.0
 * @see ADR-ACC-000 §2 Company Data
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles
 */

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { API_ROUTES } from '@/config/domain-constants';
import { changedProfileFields } from '@/subapps/accounting/services/setup/company-profile-field-mask';
import type { CompanyProfile, CompanySetupInput } from '@/subapps/accounting/types';
import type { CompanyIdentityView, CompanySetupView } from '@/subapps/accounting/types/company';

/**
 * ADR-841 §7 Α23 Φ3.2 Γ3 — ό,τι **άλλαξε ο άνθρωπος** από το προφίλ που φόρτωσε η οθόνη (μάσκα
 * πεδίων, Google AIP-134 · Figma). Ο διακομιστής γράφει **μόνο** αυτά πάνω στο αποθηκευμένο.
 *
 * 🔴 Γιατί: μια οθόνη ανοιχτή πριν από την «Υιοθέτηση επωνυμίας ΓΕΜΗ» ξανάγραφε σιωπηλά την παλιά
 * επωνυμία με το πρώτο «Αποθήκευση». Χωρίς φορτωμένη βάση (πρώτη ρύθμιση) ⇒ χωρίς μάσκα (πλήρης).
 */
function saveBodyOf(base: CompanyProfile | null, data: CompanySetupInput) {
  return base === null ? data : { ...data, fields: changedProfileFields(base, data) };
}

// ============================================================================
// TYPES
// ============================================================================

interface UseCompanySetupReturn {
  /** Φορτωμένο προφίλ (null αν δεν υπάρχει ακόμα) */
  profile: CompanyProfile | null;
  /** ADR-964 — η ταυτότητα της επιχείρησης (από την επαφή), και πριν από την πρώτη ρύθμιση· `null` πριν φορτώσει. */
  identity: CompanyIdentityView | null;
  /** Κατάσταση φόρτωσης */
  loading: boolean;
  /** Κατάσταση αποθήκευσης */
  saving: boolean;
  /** Μήνυμα σφάλματος */
  error: string | null;
  /** Ανάκτηση setup από API */
  fetchSetup: () => Promise<void>;
  /** Αποθήκευση setup μέσω API — επιστρέφει true αν πέτυχε */
  saveSetup: (data: CompanySetupInput) => Promise<boolean>;
}

// ============================================================================
// HOOK
// ============================================================================

export function useCompanySetup(): UseCompanySetupReturn {
  const { user } = useAuth();

  const [view, setView] = useState<CompanySetupView | null>(null);
  const profile = view?.profile ?? null;
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getAuthHeaders = useCallback(async (): Promise<HeadersInit> => {
    if (!user) return {};
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  }, [user]);

  const fetchSetup = useCallback(async (): Promise<void> => {
    if (!user) return;

    try {
      setLoading(true);
      setError(null);

      const headers = await getAuthHeaders();
      const response = await fetch(API_ROUTES.ACCOUNTING.SETUP.BASE, { headers });

      if (!response.ok) {
        const errorData: { error?: string } = await response.json();
        throw new Error(errorData.error ?? `HTTP ${response.status}`);
      }

      const result: { success: boolean; data: CompanySetupView } = await response.json();
      setView(result.data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'accounting.errors.setupLoadFailed';
      setError(message);
      setView(null);
    } finally {
      setLoading(false);
    }
  }, [user, getAuthHeaders]);

  const saveSetup = useCallback(
    async (data: CompanySetupInput): Promise<boolean> => {
      if (!user) return false;

      try {
        setSaving(true);
        setError(null);

        const headers = await getAuthHeaders();
        const response = await fetch(API_ROUTES.ACCOUNTING.SETUP.BASE, {
          method: 'PUT',
          headers,
          body: JSON.stringify(saveBodyOf(profile, data)),
        });

        if (!response.ok) {
          const errorData: { error?: string } = await response.json();
          throw new Error(errorData.error ?? `HTTP ${response.status}`);
        }

        // Refetch ⇒ server timestamps AND the new base of the field mask (Γ3)
        await fetchSetup();
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'accounting.errors.setupSaveFailed';
        setError(message);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [user, getAuthHeaders, fetchSetup, profile],
  );

  // Auto-fetch on mount when user is available
  useEffect(() => {
    if (user) {
      fetchSetup();
    }
  }, [user, fetchSetup]);

  return {
    profile,
    identity: view?.identity ?? null,
    loading,
    saving,
    error,
    fetchSetup,
    saveSetup,
  };
}
