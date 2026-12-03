import { notFound } from 'next/navigation';
import { isTestHarnessRouteEnabled } from '@/config/test-harness-access';
import { PropertyHandoverOfficeHarness } from '@/components/property-handover-office/testing/PropertyHandoverOfficeHarness';

/**
 * `/test-harness/property-handover-tab` — κάθε λόγος της κρίσης της καρτέλας «Παράδοση» του γραφείου (ADR-916 §5.15 Φ-Δ).
 * Μόνο εκτός παραγωγής (`isTestHarnessRouteEnabled`) — ίδιο σχήμα με το `/test-harness/handover-protocol-verify`.
 *
 * Ζει στο `(bare)` ώστε το `notFound()` να δίνει 404 πριν ξεκινήσει ροή (ADR-781 §19.4). Το `HandoverEntryCard`
 * θέλει `NotificationProvider` (`useFileDownload` → `useNotifications`): τον δίνει η ΡΙΖΑ (`app/layout.tsx`,
 * ADR-777 §8.94.12) — δεύτερος εδώ θα έδειχνε κάθε toast δύο φορές.
 */
export default function PropertyHandoverTabHarnessPage() {
  if (!isTestHarnessRouteEnabled()) {
    notFound();
  }

  return <PropertyHandoverOfficeHarness />;
}
