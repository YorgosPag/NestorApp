'use client';

/**
 * @module /spaces
 * @enterprise Spaces Hub Dashboard
 * @lazy ADR-294 Batch 3 — Thin wrapper, content loaded via dynamic import
 */

import { SpaceRoutes } from '@/components/spaces/space-routes';

const SpacesHub = SpaceRoutes.SpacesHub;

export default function SpacesPage() {
  return <SpacesHub />;
}
