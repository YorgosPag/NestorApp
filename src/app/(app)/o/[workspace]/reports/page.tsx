'use client';

/**
 * @module /reports
 * @enterprise ADR-265 Phase 4 — Executive Summary Dashboard
 * @lazy ADR-294 — Thin wrapper, content loaded via dynamic import
 */

import { ReportRoutes } from '@/components/reports/report-routes';

const ReportsExecutive = ReportRoutes.ReportsExecutive;

export default function ReportsPage() {
  return <ReportsExecutive />;
}
