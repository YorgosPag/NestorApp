'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function ReconciliationPage() {
  const AccountingReconciliation = AccountingRoutes.AccountingReconciliation;
  return <AccountingReconciliation />;
}
