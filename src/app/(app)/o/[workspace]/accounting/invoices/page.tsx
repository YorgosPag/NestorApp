'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function InvoicesPage() {
  const AccountingInvoices = AccountingRoutes.AccountingInvoices;
  return <AccountingInvoices />;
}
