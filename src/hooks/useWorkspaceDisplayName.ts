'use client';

/**
 * @fileoverview **Το όνομα ενός χώρου** στον browser (ADR-951 §4.8).
 * @module hooks/useWorkspaceDisplayName
 *
 * 🔑 **Η πηγή είναι το `companies/{id}.name`**, από δύο δρόμους του server που το διαβάζουν με τον ίδιο κανόνα:
 *    1. ο **κατάλογος χώρων** του χρήστη (`availableWorkspaces` ← `buildOrgWorkspaces`, ADR-853) — κάθε χώρος μέλους·
 *    2. η **ταυτότητα του ενεργού χώρου** (`useWorkspaceIdentity` ← `readWorkspaceIdentity`) — για τον χώρο που ΔΕΝ
 *       είναι στον κατάλογο (super admin σε ξένο χώρο). Μετρημένο ζωντανά 2026-11-29: ο χώρος δοκιμής λείπει από το
 *       `/api/workspaces` του super admin ⇒ χωρίς τον δρόμο 2 το όνομα ήταν `undefined` και η οθόνη έδειχνε `comp_…`.
 * ⛔ Αντικατέστησε το `useCompanyDisplayName` → `getCompanyById`, που ρωτούσε τη συλλογή **`contacts`** με id χώρου
 *    (απομεινάρι του μοντέλου «χώρος = επαφή»). Δεν έβρισκε ποτέ τίποτα· και επειδή το `__name__ ==` κρίνεται σαν
 *    ανάγνωση **ενός** εγγράφου που δεν υπάρχει, οι κανόνες απαντούσαν `permission-denied` (μετρημένο στον emulator).
 *
 * Χώρος χωρίς όνομα, ή ούτε στον κατάλογο ούτε ο ενεργός ⇒ `undefined`: τι δείχνεται τότε το αποφασίζει η οθόνη.
 */

import { useMemo } from 'react';

import { useWorkspace } from '@/contexts/WorkspaceContext';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';

const nonEmpty = (value: string | null | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

export function useWorkspaceDisplayName(companyId: string | undefined): string | undefined {
  const { availableWorkspaces } = useWorkspace();
  const identity = useWorkspaceIdentity();
  return useMemo(() => {
    if (!companyId) return undefined;
    const listed = nonEmpty(availableWorkspaces.find((workspace) => workspace.companyId === companyId)?.displayName);
    if (listed) return listed;
    return identity?.companyId === companyId ? nonEmpty(identity.displayName) : undefined;
  }, [availableWorkspaces, identity, companyId]);
}
