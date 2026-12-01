'use client';

/**
 * @fileoverview 💡 **Η ΚΑΡΤΑ ΠΡΟΤΑΣΗΣ** — ό,τι λένε τα μεταδεδομένα, με την τιμή του, και «Χρήση» (ADR-897 Φ5.2 · §3.14).
 * @related CaptureSpotInspector.tsx (πυξίδα) · CaptureSpotFootprintInspector.tsx («από ψηλά») · capture-spot-hints.ts
 * @module components/listings/capture-spots/CaptureSpotSuggestionCard
 *
 * 🔑 **Ένα ιδίωμα για κάθε πρόταση**: η τιμή φαίνεται **πριν** εφαρμοστεί, και εφαρμόζεται μόνο με ρητό πάτημα — ποτέ
 *   σιωπηλά, ούτε στη νέα τοποθέτηση. Εξήχθη όταν ήρθε η **δεύτερη** πρόταση (το «από ψηλά»), αντί για δίδυμο (N.0.2).
 */

import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';

interface CaptureSpotSuggestionCardProps {
  /** Οι γραμμές της πρότασης — ήδη μεταφρασμένες. */
  readonly children: ReactNode;
  readonly onUse: () => void;
}

export function CaptureSpotSuggestionCard({ children, onUse }: CaptureSpotSuggestionCardProps) {
  const { t } = useTranslation(['property-market']);
  return (
    <section className="flex flex-col gap-2 rounded-md border border-border p-2 text-xs" aria-live="polite">
      {children}
      <Button type="button" size="sm" variant="secondary" className="self-start" onClick={onUse}>
        {t('property-market:photoCaptureSpots.north.use')}
      </Button>
    </section>
  );
}
