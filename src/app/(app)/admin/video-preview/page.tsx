'use client';

/**
 * `/admin/video-preview` — ο player του χρονολογίου βίντεο πάνω στο δοκιμαστικό reel (ADR-957).
 * Εργαλείο του παρόχου μέχρι το στούντιο βίντεο του ADR-956· πρόσβαση από το `admin/layout.tsx`.
 */

import { AdminRoutes } from '@/components/admin/admin-routes';

export default function VideoPreviewPage() {
  const VideoPreview = AdminRoutes.AdminVideoPreview;
  return <VideoPreview />;
}
