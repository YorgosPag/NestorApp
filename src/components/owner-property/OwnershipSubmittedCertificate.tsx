'use client';

/**
 * @fileoverview **«Υποβλήθηκε: <αρχείο> · <ημερομηνία>»** — ποιο ΠΚΑ κρίνεται, με **Προβολή** και **Απόσυρση αίτησης**
 * (ADR-900 §3.8.2).
 * @related OwnershipVerificationPanel.tsx · hooks/owner-property/useOwnershipVerification (`openEvidence` · `withdrawRequest`)
 *
 * 🔑 Σχήμα Google Business Profile / Stripe: όσο εκκρεμεί ο έλεγχος, ο άνθρωπος **βλέπει τι έστειλε** και μπορεί να
 *    **ακυρώσει την υποβολή** — ποτέ σιωπηλή αντικατάσταση εν μέσω ελέγχου (ο διακομιστής αρνείται δεύτερη:
 *    `request-pending`). Η απόσυρση ζητά επιβεβαίωση από το κεντρικό `ConfirmDialog`.
 *
 * Semantic: `<section>` που ονομάζεται από τη γραμμή του αρχείου, ενέργειες στο `<footer>` της, αποτυχία σε `Alert`
 * (`role="alert"`).
 */

import React from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { OwnershipWithdrawState } from '@/hooks/owner-property/useOwnershipVerification';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatDate } from '@/lib/intl-formatting';
import type { OwnershipVerificationView } from '@/types/ownership-verification';
import { OWNERSHIP_KEYS, OWNERSHIP_NS, WITHDRAW_ERROR_KEYS } from './ownership-verification-labels';

export interface OwnershipSubmittedCertificateProps {
  readonly verification: OwnershipVerificationView;
  readonly withdraw: OwnershipWithdrawState;
  readonly onWithdraw: () => Promise<void>;
  readonly onView: () => Promise<boolean>;
}

/** Η γραμμή «ποιο αρχείο · πότε» — το όνομα όπως είναι **σήμερα** στον φάκελο. */
function SubmittedLine({ id, verification }: {
  readonly id: string;
  readonly verification: OwnershipVerificationView;
}): React.ReactElement {
  const { t } = useTranslation([OWNERSHIP_NS]);
  const date = formatDate(verification.createdAt);
  const name = verification.evidence.displayName;
  return (
    <p id={id} className="m-0 text-sm text-foreground">
      {name === null
        ? t(OWNERSHIP_KEYS.submittedCertificateUnnamed, { date })
        : t(OWNERSHIP_KEYS.submittedCertificate, { name, date })}
    </p>
  );
}

export function OwnershipSubmittedCertificate({
  verification,
  withdraw,
  onWithdraw,
  onView,
}: OwnershipSubmittedCertificateProps): React.ReactElement {
  const { t } = useTranslation([OWNERSHIP_NS]);
  const headingId = React.useId();
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [viewFailed, setViewFailed] = React.useState(false);
  const withdrawing = withdraw.state === 'withdrawing';
  const canWithdraw = verification.status === 'pending-review';

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 rounded-md border border-border p-3">
      <SubmittedLine id={headingId} verification={verification} />
      <footer className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void onView().then((opened) => setViewFailed(!opened))}>
          {t(OWNERSHIP_KEYS.viewCertificate)}
        </Button>
        {canWithdraw && (
          <Button type="button" variant="outline" size="sm" disabled={withdrawing} onClick={() => setConfirmOpen(true)}>
            {t(withdrawing ? OWNERSHIP_KEYS.withdrawing : OWNERSHIP_KEYS.withdraw)}
          </Button>
        )}
      </footer>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        variant="destructive"
        title={t(OWNERSHIP_KEYS.withdrawConfirmTitle)}
        description={t(OWNERSHIP_KEYS.withdrawConfirmBody)}
        confirmText={t(OWNERSHIP_KEYS.withdraw)}
        loading={withdrawing}
        onConfirm={async () => {
          setConfirmOpen(false);
          await onWithdraw();
        }}
      />
      {viewFailed && (
        <Alert variant="destructive" withIcon><AlertDescription>{t(OWNERSHIP_KEYS.viewFailed)}</AlertDescription></Alert>
      )}
      {withdraw.state === 'failed' && (
        <Alert variant="destructive" withIcon><AlertDescription>{t(WITHDRAW_ERROR_KEYS[withdraw.code])}</AlertDescription></Alert>
      )}
    </section>
  );
}
