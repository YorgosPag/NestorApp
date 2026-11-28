'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';
import { ModuleBreadcrumb } from '@/components/shared/ModuleBreadcrumb';
import '@/lib/design-system';

export default function AccountingPage() {
  const AccountingDashboard = AccountingRoutes.AccountingDashboard;
  return (
    <>
      <ModuleBreadcrumb className="px-6 pt-4" />
      <AccountingDashboard />
    </>
  );
}
