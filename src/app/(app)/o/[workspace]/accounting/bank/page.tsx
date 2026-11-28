'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function BankPage() {
  const AccountingBank = AccountingRoutes.AccountingBank;
  return <AccountingBank />;
}
