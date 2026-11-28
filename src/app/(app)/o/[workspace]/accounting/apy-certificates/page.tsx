'use client';

import { AccountingRoutes } from '@/subapps/accounting/accounting-routes';

export default function APYCertificatesPage() {
  const AccountingAPYCertificates = AccountingRoutes.AccountingAPYCertificates;
  return <AccountingAPYCertificates />;
}
