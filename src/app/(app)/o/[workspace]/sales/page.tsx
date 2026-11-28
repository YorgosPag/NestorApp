'use client';

/**
 * @module /sales
 * @enterprise Sales Hub Dashboard
 * @lazy ADR-294 Batch 3 — Thin wrapper, content loaded via dynamic import
 */

import { SalesRoutes } from '@/components/sales/sales-routes';

const SalesHub = SalesRoutes.SalesHub;

export default function SalesPage() {
  return <SalesHub />;
}
