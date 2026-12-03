import { notFound } from 'next/navigation';
import { isTestHarnessRouteEnabled } from '@/config/test-harness-access';
import { HandoverInviteHarness } from '@/components/handover-invite/testing/HandoverInviteHarness';

/**
 * `/test-harness/handover-invite` — κάθε κατάσταση της πρόσκλησης αγοραστή και της προέλευσης φακέλου (ADR-916 Φ-Β2).
 * Μόνο εκτός παραγωγής (`isTestHarnessRouteEnabled`) — ίδιο σχήμα με το `/test-harness/first-contact-proof`.
 *
 * Ζει στο `(bare)` ώστε το `notFound()` να δίνει 404 πριν ξεκινήσει ροή (ADR-781 §19.4). Το `PropertyDossierOrigin`
 * της γκαλερί θέλει `NotificationProvider` (`useFileDownload` → `useNotifications`): τον δίνει η ΡΙΖΑ
 * (`app/layout.tsx`, ADR-777 §8.94.12) — δεύτερος εδώ θα έδειχνε κάθε toast δύο φορές.
 */
export default function HandoverInviteHarnessPage() {
  if (!isTestHarnessRouteEnabled()) {
    notFound();
  }

  return <HandoverInviteHarness />;
}
