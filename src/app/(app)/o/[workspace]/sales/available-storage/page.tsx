'use client';

/**
 * @module /sales/available-storage
 * @enterprise ADR-199 — Sales Available Storage
 * @lazy ADR-294 Batch 3 — Thin wrapper, content loaded via dynamic import
 */

import { SalesRoutes } from '@/components/sales/sales-routes';

const SalesAvailableStorage = SalesRoutes.SalesAvailableStorage;

export default function AvailableStoragePage() {
  return <SalesAvailableStorage />;
}
