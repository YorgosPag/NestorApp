'use client';

/**
 * @module /sales/available-properties
 * @enterprise ADR-197 — Sales Available Properties
 * @lazy ADR-294 Batch 3 — Thin wrapper, content loaded via dynamic import
 */

import { SalesRoutes } from '@/components/sales/sales-routes';

const SalesAvailableProperties = SalesRoutes.SalesAvailableProperties;

export default function AvailablePropertiesPage() {
  return <SalesAvailableProperties />;
}
