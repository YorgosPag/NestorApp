'use client';

/**
 * Financial Intelligence Page — SPEC-242C
 * @lazy ADR-294 — Thin wrapper, content loaded via dynamic import
 */

import { SalesRoutes } from '@/components/sales/sales-routes';

const FinancialIntelligence = SalesRoutes.FinancialIntelligence;

export default function FinancialIntelligencePage() {
  return <FinancialIntelligence />;
}
