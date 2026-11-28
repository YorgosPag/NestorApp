'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function DocumentsPage() {
  const AccountingDocuments = AccountingRoutes.AccountingDocuments;
  return <AccountingDocuments />;
}
