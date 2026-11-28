'use client';

/**
 * @fileoverview **Το «χαρτί» του λογοτύπου** — το ΕΝΑ κουτί όπου δείχνεται λογότυπο στις Ρυθμίσεις (ADR-ACC-018 §17 ·
 *   ADR-951 §4.4): η τρέχουσα προεπισκόπηση, η σύγκριση πριν τη σύνδεση της επαφής, οι μικρογραφίες του ιστορικού.
 * @module components/settings/company/brand/BrandLogoPaper
 *
 * 🔑 **Χαρτί, όχι επιφάνεια θέματος**: το PDF είναι πάντα λευκό — δείχνει ό,τι θα τυπωθεί. Αναλογία = το κουτί της
 *    κεφαλίδας του PDF, ώστε κάθε σύγκριση να γίνεται στις ίδιες συνθήκες.
 */

import { cn } from '@/lib/utils';

interface BrandLogoPaperProps {
  readonly src: string | null;
  readonly alt: string;
  /** `thumb`: μικρογραφία ιστορικού. */
  readonly size?: 'full' | 'thumb';
}

export function BrandLogoPaper({ src, alt, size = 'full' }: BrandLogoPaperProps) {
  return (
    <span
      className={cn(
        'flex aspect-[9/5] items-center justify-start rounded-md border border-border bg-white',
        size === 'full' ? 'w-full p-3' : 'w-24 shrink-0 p-1',
      )}
    >
      {src ? <img src={src} alt={alt} className="max-h-full max-w-full object-contain" /> : null}
    </span>
  );
}
