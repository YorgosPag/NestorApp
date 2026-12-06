import { notFound } from 'next/navigation';

import { isTestHarnessRouteEnabled } from '@/config/test-harness-access';

import MascotOwlHarness from './MascotOwlHarness';

/**
 * ADR-957 §3.32 · ADR-956 Ε5 — the mascot harness: the engine's flat owl for a side-by-side check with the sketch.
 * Same exposure guard as every harness: the SSoT `isTestHarnessRouteEnabled()`. **404 in production.**
 */
export default function MascotOwlHarnessPage() {
  if (!isTestHarnessRouteEnabled()) notFound();
  return <MascotOwlHarness />;
}
