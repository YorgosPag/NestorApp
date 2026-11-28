'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function ReportsPage() {
  const AccountingReports = AccountingRoutes.AccountingReports;
  return <AccountingReports />;
}
