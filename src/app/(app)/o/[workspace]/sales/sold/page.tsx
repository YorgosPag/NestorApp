'use client';

/**
 * @module /sales/sold
 * @enterprise Sold Properties Dashboard
 * @lazy ADR-294 Batch 3 — Thin wrapper, content loaded via dynamic import
 */

import { SalesRoutes } from '@/components/sales/sales-routes';

const SalesSold = SalesRoutes.SalesSold;

export default function SoldPropertiesPage() {
  return <SalesSold />;
}
