'use client';

/**
 * @module /spaces/common
 * @enterprise Common Spaces Dashboard
 * @lazy ADR-294 Batch 3 — Thin wrapper, content loaded via dynamic import
 */

import { SpaceRoutes } from '@/components/spaces/space-routes';

const SpacesCommon = SpaceRoutes.SpacesCommon;

export default function CommonSpacesPage() {
  return <SpacesCommon />;
}
