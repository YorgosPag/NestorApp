'use client';

/**
 * @fileoverview **Το κουμπί των σημείων λήψης** — ανοίγει τον επεξεργαστή της λίστας, με τον μετρητή του (ADR-897 Φ3 · §3.9).
 * @related CaptureSpotWorkspaceProvider.tsx (ο χώρος εργασίας) · CaptureSpotStatusChip.tsx (η ετικέτα κάθε γραμμής) ·
 *   focal-point/PhotoFocalPointControl.tsx (το ίδιο σχήμα, για την εστίαση)
 * @module components/listings/capture-spots/CaptureSpotControl
 *
 * 🔑 **Δύο φιλοξενούμενοι, ένας χώρος εργασίας** (N.0.2): γραφείο (`ListingMediaOrderPanel`) και φάκελος ιδιώτη. Ο
 *   φιλοξενούμενος δίνει τα δεδομένα στον `CaptureSpotWorkspaceProvider`· το κουμπί και οι ετικέτες είναι αναγνώστες του.
 * ♿ Απενεργοποιημένο **με λόγο** (όχι σιωπηλά): χωρίς κάτοψη ή χωρίς φωτογραφίες, η εξήγηση είναι ορατή δίπλα.
 */

import React from 'react';
import { MapPinned } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';

import { useCaptureSpotWorkspace } from './CaptureSpotWorkspaceProvider';

const K = 'property-market:photoCaptureSpots';

export function CaptureSpotControl(): React.ReactElement | null {
  const { t } = useTranslation(['property-market']);
  const workspace = useCaptureSpotWorkspace();
  if (workspace === null) return null;
  // ⚠️ Κάθε κλειδί γραμμένο **ρητά** (ποτέ `t(μεταβλητή)`): ο αναλυτής του route slice (CHECK 3.34) πρέπει να το δει.
  const reason = workspace.blocked === 'needsFloorplan'
    ? t(`${K}.needsFloorplan`)
    : workspace.blocked === 'needsPhotos' ? t(`${K}.needsPhotos`) : null;

  return (
    <section className="flex flex-wrap items-center gap-2">
      {/* ♿ Χωρίς `aria-label`: το ορατό κείμενο ΕΙΝΑΙ το όνομα (WCAG 2.5.3 — label in name). */}
      <Button type="button" variant="outline" size="sm" disabled={workspace.disabled || reason !== null}
        onClick={() => workspace.open(null)}>
        <MapPinned aria-hidden="true" />
        {t(`${K}.trigger`)}
        <span className="text-xs text-muted-foreground">
          {t(`${K}.progress`, { placed: workspace.placed, total: workspace.total })}
        </span>
      </Button>
      {reason !== null && <span className="text-xs text-muted-foreground">{reason}</span>}
    </section>
  );
}
