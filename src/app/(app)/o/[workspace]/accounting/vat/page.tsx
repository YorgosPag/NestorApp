'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function VATPage() {
  const AccountingVAT = AccountingRoutes.AccountingVAT;
  return <AccountingVAT />;
}
