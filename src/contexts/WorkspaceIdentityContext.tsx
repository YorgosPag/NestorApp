'use client';

/**
 * @fileoverview **Η ταυτότητα του χώρου στον browser** — ποια επαφή είναι ο χώρος και ποιο λογότυπο δείχνει
 *   (ADR-951 §4.8, Β2).
 * @module contexts/WorkspaceIdentityContext
 *
 * 🔑 **Μία πηγή για κάθε οθόνη επαφών** (λίστα · πλέγμα · κεφαλίδα · φόρμα): ένα αίτημα `GET /api/companies/identity`
 *    ανά ενεργό χώρο, όχι ένα ανά κάρτα.
 * 🔑 **Lazy** (μοτίβο `WorkspaceProvider`): το αίτημα φεύγει μόνο όταν το ζητήσει οθόνη (`useWorkspaceIdentity`) —
 *    σελίδες χωρίς επαφές δεν πληρώνουν τίποτα.
 * 🔑 **Ξαναφόρτωση μετά από κάθε αλλαγή**: οι πράξεις λογοτύπου/δεσμού καλούν `refresh()` (μέσω
 *    `useWorkspaceIdentityRefresh`) ⇒ η επαφή αλλάζει εικόνα χωρίς ανανέωση σελίδας. Ο browser δεν συνθέτει ποτέ
 *    μόνος του την ταυτότητα — την ξαναδιαβάζει από τον server.
 * 🔑 Αλλαγή χώρου ⇒ η παλιά ταυτότητα πετιέται αμέσως (ποτέ λογότυπο του Α πάνω σε επαφή του Β) και η απάντηση
 *    που φτάνει αργά για τον προηγούμενο χώρο αγνοείται.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { API_ROUTES } from '@/config/domain-constants';
import { useCompanyId } from '@/hooks/useCompanyId';
import { apiClient } from '@/lib/api/enterprise-api-client';
import { readyWorkspaceIdentity } from '@/lib/contacts/contact-identity-image';
import { createModuleLogger } from '@/lib/telemetry';
import type { WorkspaceIdentityResponse, WorkspaceIdentityView } from '@/types/company-self-contact';

const logger = createModuleLogger('WorkspaceIdentityContext');

interface WorkspaceIdentityContextValue {
  /** `'loading'` ώσπου να έρθει η ΠΡΩΤΗ απάντηση του χώρου· `null` χωρίς χώρο ή μετά από βλάβη. */
  readonly view: WorkspaceIdentityView;
  readonly activate: () => void;
  readonly refresh: () => void;
}

const WorkspaceIdentityContext = createContext<WorkspaceIdentityContextValue | null>(null);

interface Loaded {
  readonly companyId: string;
  readonly identity: WorkspaceIdentityResponse;
}

/**
 * Τι βλέπει η οθόνη. Ταυτότητα ΑΛΛΟΥ χώρου δεν φτάνει ποτέ εδώ. Μια ανανέωση (`refresh`) κρατά την τρέχουσα απάντηση
 * ώσπου να έρθει η νέα — `'loading'` μόνο πριν από την ΠΡΩΤΗ απάντηση του χώρου (καμία αναλαμπή σε κάθε αλλαγή).
 */
function viewOf(companyId: string | undefined, loaded: Loaded | null, failedFor: string | null): WorkspaceIdentityView {
  if (!companyId) return null;
  if (loaded !== null && loaded.companyId === companyId) return loaded.identity;
  return failedFor === companyId ? null : 'loading';
}

export function WorkspaceIdentityProvider({ children }: { readonly children: React.ReactNode }) {
  const companyId = useCompanyId()?.companyId;
  const [activated, setActivated] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  /** Ο χώρος του οποίου η φόρτωση απέτυχε — μόνο εκείνος βγαίνει από το `'loading'` σε `null`. */
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!activated || !companyId) return;
    // Αλλαγή χώρου ⇒ το cleanup σβήνει το `alive` ⇒ η αργή απάντηση του προηγούμενου αγνοείται.
    let alive = true;
    apiClient
      .get<WorkspaceIdentityResponse>(API_ROUTES.COMPANY_IDENTITY)
      .then((identity) => { if (alive) setLoaded({ companyId, identity }); })
      .catch((error: unknown) => {
        logger.warn('Workspace identity load failed', { error: error instanceof Error ? error.message : String(error) });
        if (alive) setFailedFor(companyId);
      });
    return () => { alive = false; };
  }, [activated, companyId, generation]);

  const activate = useCallback(() => setActivated(true), []);
  const refresh = useCallback(() => setGeneration((g) => g + 1), []);

  const view = viewOf(companyId, loaded, failedFor);
  const value = useMemo(() => ({ view, activate, refresh }), [view, activate, refresh]);

  return <WorkspaceIdentityContext.Provider value={value}>{children}</WorkspaceIdentityContext.Provider>;
}

/**
 * Η ταυτότητα του ενεργού χώρου **μαζί με το «φορτώνει»** — για όποιον δείχνει εικόνα ή κρατά χώρο στη διάταξη.
 * Ενεργοποιεί τη φόρτωση. Εκτός provider ⇒ `null` (η επαφή δείχνεται όπως είναι).
 */
export function useWorkspaceIdentityView(): WorkspaceIdentityView {
  const context = useContext(WorkspaceIdentityContext);
  const activate = context?.activate;
  useEffect(() => { activate?.(); }, [activate]);
  return context?.view ?? null;
}

/** Η ταυτότητα του ενεργού χώρου, μόνο όταν ήρθε (`null` όσο φορτώνει, χωρίς χώρο, ή μετά από βλάβη). */
export function useWorkspaceIdentity(): WorkspaceIdentityResponse | null {
  return readyWorkspaceIdentity(useWorkspaceIdentityView());
}

/** Για τις πράξεις που αλλάζουν λογότυπο ή δεσμό. Εκτός provider ⇒ καμία ενέργεια. */
export function useWorkspaceIdentityRefresh(): () => void {
  const refresh = useContext(WorkspaceIdentityContext)?.refresh;
  return useCallback(() => refresh?.(), [refresh]);
}
