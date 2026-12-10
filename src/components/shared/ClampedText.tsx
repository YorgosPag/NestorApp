'use client';

/**
 * @fileoverview **Κείμενο πολλών γραμμών που κόβεται — και ανοίγει ολόκληρο με «Περισσότερα», μόνο όταν πράγματι κόβεται.**
 * @related ADR-963 §4.8 (σημειώσεις λογαριασμού, η πρώτη χρήση) · hooks/media/useIsTruncated (ο ΕΝΑΣ μετρητής, άξονας
 *   `block`) · components/shared/TruncatedText (το μονόγραμμο αδέρφι, με tooltip)
 * @module components/shared/ClampedText
 *
 * 🏆 Gmail / LinkedIn / Google Play «…περισσότερα»: το κουμπί εμφανίζεται **μόνο** όταν το κείμενο δεν χωρά. Κουμπί κάτω από
 *    κείμενο που φαίνεται ήδη ολόκληρο είναι θόρυβος.
 * 🔑 **Μετρημένο, όχι μαντεμένο**: το «κόβεται;» το απαντά το `useIsTruncated('block')` πάνω στο στοιχείο — κανένα όριο
 *    χαρακτήρων (οι ίδιες σημειώσεις χωρούν στα 1280px και κόβονται στα 390px).
 * 🔑 **Γιατί όχι tooltip (όπως το `TruncatedText`)**: σημειώσεις έως 1000 χαρακτήρες δεν διαβάζονται σε tooltip, και ο
 *    tooltip δεν ανοίγει σε αφή. Η επέκταση επί τόπου δουλεύει σε ποντίκι, αφή και πληκτρολόγιο.
 * ♿ Η αποκοπή είναι **μόνο οπτική** (το πλήρες κείμενο είναι στο DOM)· το κουμπί δηλώνει `aria-expanded` + `aria-controls`.
 * 🔑 Οι αλλαγές γραμμής του χρήστη κρατιούνται (`whitespace-pre-line`) — ό,τι γράφτηκε σε γραμμές, διαβάζεται σε γραμμές.
 */

import React, { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { useIsTruncated } from '@/hooks/media/useIsTruncated';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { cn } from '@/lib/utils';

/** Στατικές κλάσεις (ο compiler του Tailwind δεν βλέπει δυναμικά ονόματα κλάσεων). */
const CLAMP_CLASS = {
  2: 'line-clamp-2',
  3: 'line-clamp-3',
} as const;

export type ClampLines = keyof typeof CLAMP_CLASS;

interface ClampedTextProps {
  readonly text: string;
  /** Πόσες γραμμές φαίνονται κλειστό. Προεπιλογή 2. */
  readonly lines?: ClampLines;
  /** Κλάσεις τυπογραφίας/χρώματος του κειμένου (π.χ. `text-sm` + χρώμα θέματος). */
  readonly className?: string;
}

export function ClampedText({ text, lines = 2, className }: ClampedTextProps): React.ReactElement {
  const { t } = useTranslation('common');
  const { ref, truncated } = useIsTruncated<HTMLParagraphElement>('block');
  const [expanded, setExpanded] = useState(false);
  const textId = useId();

  return (
    <div className="flex flex-col items-start gap-1">
      <p
        ref={ref}
        id={textId}
        className={cn('whitespace-pre-line break-words', !expanded && CLAMP_CLASS[lines], className)}
      >
        {text}
      </p>
      {(truncated || expanded) && (
        <Button
          type="button"
          variant="link"
          size="xs"
          className="h-auto px-0 py-0"
          aria-expanded={expanded}
          aria-controls={textId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t('buttons.showLess') : t('buttons.showMore')}
        </Button>
      )}
    </div>
  );
}
