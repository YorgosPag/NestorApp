'use client';

/**
 * @fileoverview **Το ιστορικό εκδόσεων του λογοτύπου στις Ρυθμίσεις** — φόρτωση · επαναφορά (ADR-951 §4.4).
 * @module components/settings/company/brand/useBrandLogoVersions
 *
 * 🔑 Ξαναδιαβάζει όταν ο server επιβεβαιώσει ανέβασμα ή αφαίρεση (`revision` της ενότητας λογοτύπου) — ποτέ πάνω
 *    στην αισιόδοξη όψη· η λίστα δεν συντίθεται στον browser.
 * 🔑 Η επαναφορά απαντά με την όψη του `GET`· το νέο τρέχον λογότυπο δίνεται στην ενότητα (`onRestored`) ώστε η
 *    προεπισκόπηση να αλλάξει χωρίς δεύτερη ανάγνωση. Μία πράξη τη φορά.
 */

import { useCallback, useEffect, useState } from 'react';

import { API_ROUTES } from '@/config/domain-constants';
import { apiClient } from '@/lib/api/enterprise-api-client';
import { ApiClientError } from '@/lib/api/api-client-types';
import type { CompanyBrandLogo, CompanyBrandLogoVersionsResponse } from '@/types/company-brand';

export type BrandLogoVersionsProblem = 'load-failed' | 'restore-failed' | 'unavailable-bytes';

interface BrandLogoVersionsState {
  readonly view: CompanyBrandLogoVersionsResponse | null;
  /** Το `fileId` που επαναφέρεται τώρα. */
  readonly restoring: string | null;
  readonly problem: BrandLogoVersionsProblem | null;
}

const INITIAL: BrandLogoVersionsState = { view: null, restoring: null, problem: null };

function restoreProblemOf(error: unknown): BrandLogoVersionsProblem {
  return error instanceof ApiClientError && error.statusCode === 409 ? 'unavailable-bytes' : 'restore-failed';
}

/** Το τρέχον λογότυπο όπως το λέει η όψη μετά την επαναφορά. */
function currentOf(view: CompanyBrandLogoVersionsResponse): CompanyBrandLogo | null {
  return view.versions.find((version) => version.brandLogo.fileId === view.currentFileId)?.brandLogo ?? null;
}

export function useBrandLogoVersions(revision: number, onRestored: (brandLogo: CompanyBrandLogo | null) => void) {
  const [state, setState] = useState<BrandLogoVersionsState>(INITIAL);

  useEffect(() => {
    let alive = true;
    apiClient
      .get<CompanyBrandLogoVersionsResponse>(API_ROUTES.COMPANY_BRAND_LOGO_VERSIONS)
      .then((view) => { if (alive) setState((s) => ({ ...s, view, problem: null })); })
      .catch(() => { if (alive) setState((s) => ({ ...s, problem: 'load-failed' })); });
    return () => { alive = false; };
  }, [revision]);

  const restore = useCallback(async (fileId: string) => {
    if (state.restoring !== null) return;
    setState((s) => ({ ...s, restoring: fileId, problem: null }));
    try {
      const view = await apiClient.post<CompanyBrandLogoVersionsResponse>(API_ROUTES.COMPANY_BRAND_LOGO_VERSIONS, { fileId });
      setState({ view, restoring: null, problem: null });
      onRestored(currentOf(view));
    } catch (error) {
      setState((s) => ({ ...s, restoring: null, problem: restoreProblemOf(error) }));
    }
  }, [state.restoring, onRestored]);

  return { state, restore };
}
