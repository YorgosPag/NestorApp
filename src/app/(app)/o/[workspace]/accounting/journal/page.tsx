'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function JournalPage() {
  const AccountingJournal = AccountingRoutes.AccountingJournal;
  return <AccountingJournal />;
}
