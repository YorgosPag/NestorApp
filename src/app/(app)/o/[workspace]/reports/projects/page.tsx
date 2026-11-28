'use client';

/**
 * @module /reports/projects
 * @enterprise ADR-265 Phase 7 — Projects Report Dashboard
 * @lazy ADR-294 Batch 2 — Thin wrapper, content loaded via dynamic import
 */

import { ReportRoutes } from '@/components/reports/report-routes';

const ReportsProjects = ReportRoutes.ReportsProjects;

export default function ProjectsReportsPage() {
  return <ReportsProjects />;
}
