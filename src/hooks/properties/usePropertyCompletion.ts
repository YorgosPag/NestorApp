/**
 * =============================================================================
 * 🏢 ENTERPRISE: Property Completion Hook (Composition Layer)
 * =============================================================================
 *
 * Συνθέτει την pure assessment function (`assessPropertyCompleteness`) με το
 * real-time media count hook (`usePropertyMediaCounts`) + dismissal state
 * persisted σε localStorage (per-user, per-device — αρκετό για V1).
 *
 * **Dismissal storage**: localStorage key
 *   `property-completion-meter:dismissed:v1:${userId}`
 * Lightweight — avoid Firestore round-trips για απλό UI toggle. Upgrade path
 * σε `EnterpriseUserPreferencesService.customSettings` αν ζητηθεί cross-device
 * sync σε μελλοντικό batch.
 *
 * **SSR safety**: όλα τα `localStorage` reads/writes guarded από `typeof
 * window !== 'undefined'`.
 *
 * @module hooks/properties/usePropertyCompletion
 * @enterprise ADR-287 Batch 28 — Completion Meter
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  assessPropertyCompleteness,
  type CompletionAssessment,
  type CompletionFormSlice,
} from '@/constants/property-completion';
import type { FieldKey } from '@/constants/field-completion-weights';
import { usePropertyMediaCounts } from './usePropertyMediaCounts';

// =============================================================================
// CONSTANTS
// =============================================================================

const DISMISSAL_STORAGE_PREFIX = 'property-completion-meter:dismissed:v1';

/**
 * **Τι ΔΕΝ μπορεί να απαντήσει η εταιρική καρτέλα** (ADR-842 §7.7.8) — βγαίνει από παρονομαστή και προτάσεις.
 *
 * 🔴 **Χωρίς αυτή τη δήλωση, το ποσοστό ΚΑΘΕ εταιρικού ακινήτου θα έπεφτε αναδρομικά** τη μέρα που η μηχανή έμαθε
 * τη θέση και την περιήγηση 360°: η καρτέλα δέχεται μόνο τη φόρμα και το id του ακινήτου, και **δεν έχει πηγή** για
 * κανένα από τα δύο *(η θέση ενός εταιρικού ακινήτου κληρονομείται από κτίριο/έργο και υπολογίζεται στον server, στη
 * δημοσίευση· η περιήγηση ζει σε δική της συλλογή)*. Βάρος σε πεδίο που η οθόνη δεν μπορεί ούτε να δει ούτε να
 * συμπληρώσει είναι μετρητής που δεν φτάνει ποτέ στο 100%.
 *
 * ⚠️ **Όταν η καρτέλα αποκτήσει πηγή** *(π.χ. ανάγνωση της δημοσιευμένης αγγελίας)*, η γραμμή φεύγει από εδώ **στο
 * ίδιο commit** — και τότε τα ποσοστά αλλάζουν επειδή υπάρχει πλέον κάτι να κριθεί.
 */
const COMPANY_UNANSWERABLE_COMPLETION_FIELDS: ReadonlySet<FieldKey> = new Set<FieldKey>(['location', 'tour']);

// =============================================================================
// TYPES
// =============================================================================

export interface UsePropertyCompletionParams {
  /** Property ID (or `null` for inline-creation mode). */
  readonly propertyId: string | null | undefined;
  /** Current form-data slice (unsaved edits preferred over server state). */
  readonly formData: CompletionFormSlice;
  /** Level count for multi-level units (ADR-236). Defaults to 1. */
  readonly levelCount?: number;
}

export interface UsePropertyCompletionReturn {
  /** Full assessment output. */
  readonly assessment: CompletionAssessment;
  /** Loading state from media count subscriptions. */
  readonly isLoading: boolean;
  /** Error message from media subscriptions (null otherwise). */
  readonly error: string | null;
  /** `true` αν ο user έχει dismiss-άρει τον meter από localStorage. */
  readonly isDismissed: boolean;
  /** Toggle dismissal state + persist σε localStorage. */
  readonly setDismissed: (value: boolean) => void;
}

// =============================================================================
// LOCALSTORAGE HELPERS (SSR-safe)
// =============================================================================

function readDismissedFromStorage(userId: string | null): boolean {
  if (typeof window === 'undefined' || !userId) return false;
  try {
    const raw = window.localStorage.getItem(`${DISMISSAL_STORAGE_PREFIX}:${userId}`);
    return raw === '1';
  } catch {
    return false;
  }
}

function writeDismissedToStorage(userId: string | null, value: boolean): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const key = `${DISMISSAL_STORAGE_PREFIX}:${userId}`;
    if (value) {
      window.localStorage.setItem(key, '1');
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // localStorage unavailable — silently skip (private browsing, quota)
  }
}

// =============================================================================
// HOOK
// =============================================================================

export function usePropertyCompletion(
  params: UsePropertyCompletionParams,
): UsePropertyCompletionReturn {
  const { propertyId, formData, levelCount = 1 } = params;
  const { user } = useAuth();
  const userId = user?.uid ?? null;

  const { photos, floorplan, isLoading, error } = usePropertyMediaCounts({ propertyId });

  // Dismissal state synced with localStorage on mount + userId change
  const [isDismissed, setIsDismissed] = useState<boolean>(false);
  useEffect(() => {
    setIsDismissed(readDismissedFromStorage(userId));
  }, [userId]);

  const setDismissed = useCallback(
    (value: boolean) => {
      setIsDismissed(value);
      writeDismissedToStorage(userId, value);
    },
    [userId],
  );

  const assessment = useMemo(
    () =>
      assessPropertyCompleteness({
        formData,
        mediaCounts: { photos, floorplan },
        levelCount,
        unanswerableFields: COMPANY_UNANSWERABLE_COMPLETION_FIELDS,
      }),
    [formData, photos, floorplan, levelCount],
  );

  return {
    assessment,
    isLoading,
    error,
    isDismissed,
    setDismissed,
  };
}
