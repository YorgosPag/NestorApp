'use client';

/**
 * `/admin/ownership-verifications` — η ουρά ελέγχου επαληθεύσεων κατοχής (ADR-900 §3.8).
 * Εργαλείο του παρόχου, πάνω από όλους τους χώρους (`workspace-scope.ts` → `admin`). Μόνο super_admin.
 */

import { AdminRoutes } from '@/components/admin/admin-routes';

export default function OwnershipVerificationsPage() {
  const OwnershipVerifications = AdminRoutes.AdminOwnershipVerifications;
  return <OwnershipVerifications />;
}
