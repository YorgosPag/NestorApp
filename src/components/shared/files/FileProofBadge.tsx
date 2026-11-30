'use client';

/**
 * @fileoverview **«Σε χρήση · επαλήθευση ιδιοκτησίας»** — το σήμα ενός αρχείου που είναι η απόδειξη ενεργής διαδικασίας
 * του ίδιου του κατόχου, με εξήγηση και διέξοδο (ADR-900 §3.8.2).
 * @related lib/files/file-hold.ts (`visibleProofKindOf` — ο ΕΝΑΣ κριτής, ίδιος με την πόρτα κάδου) · FileRecordBadge.tsx
 * @module components/shared/files/FileProofBadge
 *
 * 🔑 Ίδιο σχήμα με το `FileRecordBadge` (Purview: η αιτία **πάνω στο αρχείο**, όχι κουμπί που λείπει χωρίς εξήγηση).
 *    Η εξήγηση σε tooltip του SSoT (ποτέ `title=`, CHECK 3.23)· η κατάσταση με **λέξη**, το εικονίδιο συνοδεύει (CHECK 3.41).
 * 🔑 Ένα κείμενο **ανά είδος** απόδειξης (`VisibleProofKind`) — νέο είδος δεν μεταγλωττίζεται χωρίς διατύπωση.
 */

import React from 'react';
import { ShieldCheck } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { getStatusSurfaceClass } from '@/lib/design-system';
import { visibleProofKindOf, type FileHoldSubject, type VisibleProofKind } from '@/lib/files/file-hold';

const PROOF_KEYS: Readonly<Record<VisibleProofKind, { readonly label: string; readonly explain: string }>> = {
  'ownership-verification': {
    label: 'list.proofInUse.ownershipVerification',
    explain: 'list.proofInUse.ownershipVerificationExplain',
  },
};

export function FileProofBadge({ file }: { readonly file: FileHoldSubject }): React.ReactElement | null {
  const { t } = useTranslation('files');
  const iconSizes = useIconSizes();
  const kind = visibleProofKindOf(file);
  if (kind === null) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          data-proof-in-use={kind}
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium leading-none ${getStatusSurfaceClass('info')}`}
        >
          <ShieldCheck className={iconSizes.xs} aria-hidden="true" />
          {t(PROOF_KEYS[kind].label)}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t(PROOF_KEYS[kind].explain)}</TooltipContent>
    </Tooltip>
  );
}
