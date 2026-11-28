'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function SetupPage() {
  const AccountingSetup = AccountingRoutes.AccountingSetup;
  return <AccountingSetup />;
}
