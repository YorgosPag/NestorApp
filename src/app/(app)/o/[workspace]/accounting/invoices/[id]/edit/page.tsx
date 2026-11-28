'use client';

import { use } from 'react';
import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

interface EditInvoicePageProps {
  params: Promise<{ id: string }>;
}

export default function EditInvoicePage({ params }: EditInvoicePageProps) {
  const { id } = use(params);
  const AccountingEditInvoice = AccountingRoutes.AccountingEditInvoice;
  return <AccountingEditInvoice invoiceId={id} />;
}
