'use client';

/**
 * `/admin/video-preview` — ο επεξεργαστής βίντεο του παρόχου πάνω στο δοκιμαστικό reel (ADR-957 §3.20).
 * Ζει στην ομάδα `(studio)`: πλήρες παράθυρο, χωρίς κέλυφος εφαρμογής· πρόσβαση από το `(studio)/layout.tsx`
 * (`AdminPageGate`). Η διεύθυνση είναι η ίδια με πριν — ο σύνδεσμος της `AdminSidebar` δεν αλλάζει.
 */

import { VideoPreviewPageContent } from '@/components/admin/pages/VideoPreviewPageContent';

export default function VideoPreviewPage() {
  return <VideoPreviewPageContent />;
}
