'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function AssetsPage() {
  const AccountingAssets = AccountingRoutes.AccountingAssets;
  return <AccountingAssets />;
}
