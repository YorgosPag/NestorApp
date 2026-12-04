'use client';

/**
 * @fileoverview **Το «χαρτί» του λογοτύπου** — το ΕΝΑ κουτί όπου δείχνεται λογότυπο στις Ρυθμίσεις (ADR-ACC-018 §17 ·
 *   ADR-951 §4.4): η τρέχουσα προεπισκόπηση, η σύγκριση πριν τη σύνδεση της επαφής, οι μικρογραφίες του ιστορικού.
 * @module components/settings/company/brand/BrandLogoPaper
 *
 * 🔑 **Χαρτί, όχι επιφάνεια θέματος**: το PDF είναι πάντα λευκό — δείχνει ό,τι θα τυπωθεί.
 * 🔑 **Σχήμα = ό,τι τυπώνεται** (ADR-ACC-018 §17.3): η γεωμετρία έρχεται από το ΕΝΑ `brand-logo-print-box`, το ίδιο που
 *    ρωτά το PDF. Το `viewBox` είναι σε mm: το πλήρες πλάτος του χαρτιού = 45 mm, άρα ένα τετράγωνο λογότυπο πιάνει
 *    25/45 του πλάτους και **δεν** αφήνει λευκό κενό δεξιά — όπως και στην κεφαλίδα του PDF, όπου ο εκδότης ξεκινά
 *    αμέσως μετά. Πριν μετρηθεί η εικόνα, χωρίς εικόνα ή σε σφάλμα ⇒ ολόκληρο το κουτί 45×25, ποτέ κατάρρευση στο 0.
 */

import { useEffect, useState } from 'react';

import { BRAND_LOGO_PRINT_BOX, fitBrandLogoToPrintBox, type BrandLogoImageSize } from '@/lib/company/brand-logo-print-box';
import { cn } from '@/lib/utils';

type BrandLogoPaperSize = 'full' | 'thumb';

interface BrandLogoPaperProps {
  readonly src: string | null;
  readonly alt: string;
  /** `thumb`: μικρογραφία ιστορικού. */
  readonly size?: BrandLogoPaperSize;
}

/** Περιθώριο του χαρτιού γύρω από το λογότυπο, στις μονάδες του `viewBox` (mm) — ≈ `p-3` / `p-1` των παλιών κουτιών. */
const PAPER_MARGIN_MM: Readonly<Record<BrandLogoPaperSize, number>> = { full: 1.5, thumb: 2 };

/** Οι εγγενείς διαστάσεις της εικόνας — μόνο αυτές που μετρήθηκαν **για αυτό το `src`** (ποτέ του προηγούμενου). */
function useNaturalImageSize(src: string | null): BrandLogoImageSize | null {
  const [measured, setMeasured] = useState<{ readonly src: string; readonly size: BrandLogoImageSize } | null>(null);

  useEffect(() => {
    if (src === null) return undefined;
    const image = new Image();
    let alive = true;
    image.onload = () => {
      if (alive) setMeasured({ src, size: { width: image.naturalWidth, height: image.naturalHeight } });
    };
    image.src = src;
    return () => {
      alive = false;
      image.onload = null;
    };
  }, [src]);

  return measured !== null && measured.src === src ? measured.size : null;
}

export function BrandLogoPaper({ src, alt, size = 'full' }: BrandLogoPaperProps) {
  const natural = useNaturalImageSize(src);
  const box = { x: 0, y: 0, ...BRAND_LOGO_PRINT_BOX };
  const drawn = natural === null ? box : fitBrandLogoToPrintBox(natural, box);
  const margin = PAPER_MARGIN_MM[size];
  const paperWidth = drawn.width + 2 * margin;
  const fullPaperWidth = box.width + 2 * margin;

  return (
    <span className={cn('block', size === 'full' ? 'w-full' : 'w-24 shrink-0')}>
      <svg
        viewBox={`${-margin} ${-margin} ${paperWidth} ${drawn.height + 2 * margin}`}
        width={`${(paperWidth / fullPaperWidth) * 100}%`}
        className="block h-auto rounded-md border border-border bg-white"
        role={src ? 'img' : undefined}
        aria-label={src ? alt : undefined}
        aria-hidden={src ? undefined : true}
      >
        {src ? (
          <image
            href={src}
            x={drawn.x}
            y={drawn.y}
            width={drawn.width}
            height={drawn.height}
            preserveAspectRatio="xMinYMin meet"
          />
        ) : null}
      </svg>
    </span>
  );
}
