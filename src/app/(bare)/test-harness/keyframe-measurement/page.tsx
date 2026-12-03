import { notFound } from 'next/navigation';

import { isTestHarnessRouteEnabled } from '@/config/test-harness-access';

import KeyframeMeasurementHarness from './KeyframeMeasurementHarness';

/**
 * ADR-957 §3.13 — key-frame interval measurement (0.5″ / 1″ / 2″ + scene-cut key frames).
 * Same exposure guard as every harness: the SSoT `isTestHarnessRouteEnabled()`. **404 in production.**
 */
export default function KeyframeMeasurementHarnessPage() {
  if (!isTestHarnessRouteEnabled()) notFound();
  return <KeyframeMeasurementHarness />;
}
