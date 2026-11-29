'use client';

/**
 * @fileoverview **Κείμενο μίας γραμμής που κόβεται — και λέει όλο του το περιεχόμενο όταν κόβεται.**
 * @related ADR-866 §2.12 · hooks/media/useIsTruncated (ο ΕΝΑΣ μετρητής) · components/ui/tooltip
 * @module components/shared/TruncatedText
 *
 * 🏆 Google Drive / Figma: το πλήρες όνομα εμφανίζεται στο hover **μόνο** όταν το όνομα δεν χωρά. Tooltip σε όνομα που
 *    φαίνεται ήδη ολόκληρο είναι θόρυβος που επαναλαμβάνει την οθόνη.
 * 🔑 **Μετρημένο, όχι μαντεμένο**: το «κόβεται;» το απαντά το `useIsTruncated` πάνω στο στοιχείο (ίδιο όνομα χωρά στα
 *    1280px και κόβεται στα 390px). Κανένα όριο χαρακτήρων.
 * ⛔ **Όχι `title=`** (CHECK 3.23): ο εγγενής tooltip αργεί, δεν ακολουθεί το θέμα και δεν εμφανίζεται σε αφή.
 * ♿ Η αποκοπή είναι **μόνο οπτική**: το πλήρες κείμενο είναι στο DOM, άρα ο αναγνώστης οθόνης το διαβάζει ολόκληρο.
 */

import React, { useState } from 'react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIsTruncated } from '@/hooks/media/useIsTruncated';
import { cn } from '@/lib/utils';

interface TruncatedTextProps {
  readonly text: string;
  /** Κλάσεις διάταξης του κειμένου (π.χ. `flex-1`). Το `truncate` και το `min-w-0` μπαίνουν πάντα. */
  readonly className?: string;
}

export function TruncatedText({ text, className }: TruncatedTextProps): React.ReactElement {
  const { ref, truncated } = useIsTruncated<HTMLSpanElement>();
  const [open, setOpen] = useState(false);

  return (
    <Tooltip open={truncated && open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <span ref={ref} className={cn('min-w-0 truncate', className)}>
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-md break-words">{text}</TooltipContent>
    </Tooltip>
  );
}
