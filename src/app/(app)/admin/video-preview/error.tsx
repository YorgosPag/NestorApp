/**
 * 🏢 ENTERPRISE: Video Preview Error Boundary (ADR-957)
 * @route /admin/video-preview
 */
'use client';

import { RouteErrorFallback } from '@/components/ui/ErrorBoundary/ErrorBoundary';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function VideoPreviewError({ error, reset }: ErrorProps) {
  return <RouteErrorFallback error={error} reset={reset} componentName="Video Preview" />;
}
