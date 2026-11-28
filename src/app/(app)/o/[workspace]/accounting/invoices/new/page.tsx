'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function NewInvoicePage() {
  const AccountingNewInvoice = AccountingRoutes.AccountingNewInvoice;
  return <AccountingNewInvoice />;
}
