'use client';

/**
 * @fileoverview **«Επαλήθευση ιδιοκτησίας»** — η κάρτα του ιδιοκτήτη (ADR-900 §3.8).
 *
 * Σχήμα Zillow «Claim your home» → Owner Dashboard: ο **δηλωμένος** βλέπει ζώνες («τουλάχιστον 3»), ο
 * **επαληθευμένος** τον ακριβή αριθμό. Η κάρτα λέει **γιατί** να επαληθεύσει, ότι είναι **προαιρετικό**, **πώς**
 * (οδηγός ΠΚΑ με σύνδεσμο στην επίσημη είσοδο, §3.8.1),
 * και — όταν η μηχανή δεν αποδεικνύει — **τι** κρίνει ο άνθρωπος της ουράς, με κλειστούς λόγους.
 * ADR-900 §3.8.2: σε έλεγχο η κάρτα λέει **ποιο** ΠΚΑ στάλθηκε, το **ανοίγει**, και επιτρέπει **απόσυρση** της αίτησης
 * (`OwnershipSubmittedCertificate`)· μετά την απόσυρση ο οδηγός και το ανέβασμα ξαναεμφανίζονται.
 *
 * Semantic: `<section>` με επικεφαλίδα, κατάσταση σε `<p role="status">`, λόγοι σε `<ul>`, άρνηση σε
 * `<aside role="alert">` με διέξοδο (σχήμα `MandateRequestOutcomeNotice`).
 */

import React from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SectionFrame } from '@/components/ui/section-frame';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { CERTIFICATE_MAX_AGE_DAYS } from '@/lib/ownership/verification-verdict';
import { PRIVATE_PROFILE_ROUTE } from '@/lib/routes/accountRoutes';
import { Link } from '@/lib/workspace/navigation';
import {
  useOwnershipVerification,
  type OwnershipReleaseState,
  type OwnershipSubmitState,
} from '@/hooks/owner-property/useOwnershipVerification';
import type { OwnershipVerificationView } from '@/types/ownership-verification';
import {
  OWNERSHIP_KEYS,
  OWNERSHIP_NS,
  PKA_GUIDE_KEYS,
  PKA_GUIDE_STEP_KEYS,
  PKA_ISSUANCE_SERVICE,
  ownerFacingReasons,
  REASON_KEYS,
  REVOCATION_REASON_KEYS,
  REVOKE_ERROR_KEYS,
  STATUS_KEYS,
  SUBMIT_ERROR_KEYS,
} from './ownership-verification-labels';
import { OwnerIssuanceSurfaces } from './owner-issuance-surfaces';
import { OwnershipSubmittedCertificate } from './OwnershipSubmittedCertificate';

export interface OwnershipVerificationPanelProps {
  readonly ownerPropertyId: string;
  /** Ο φάκελος της αγγελίας — εκεί φυλάσσεται το ΠΚΑ. `null` ⇒ παλιά αγγελία χωρίς φάκελο. */
  readonly dossier: { readonly id: string; readonly userId: string; readonly label: string } | null;
}

function CertificatePicker({ label, disabled, onFile }: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onFile: (file: File) => void;
}): React.ReactElement {
  const inputId = React.useId();
  return (
    <>
      <label
        htmlFor={inputId}
        aria-disabled={disabled}
        className="inline-block cursor-pointer rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-foreground aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
      >
        {label}
      </label>
      <input
        id={inputId}
        type="file"
        accept="application/pdf"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
        className="sr-only"
      />
    </>
  );
}

/**
 * ADR-900 §3.8.1 — **«Τι είναι το ΠΚΑ και πώς το παίρνετε»**: τι είναι, γιατί θα το χρειαστεί έτσι κι αλλιώς, τα
 * βήματα με τη σειρά του πολίτη και το κουμπί προς την **επίσημη** είσοδο (`RegistryAuthorityLink`, το ΕΝΑ κουμπί
 * εξωτερικής υπηρεσίας). Το όριο ημερών έρχεται από τον κριτή (`CERTIFICATE_MAX_AGE_DAYS`) — ποτέ γραμμένο στο κείμενο.
 */
function PkaGuide(): React.ReactElement {
  const { t } = useTranslation([OWNERSHIP_NS]);
  const headingId = React.useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 rounded-md border border-border p-3">
      <h4 id={headingId} className="m-0 text-sm font-medium text-foreground">{t(PKA_GUIDE_KEYS.heading)}</h4>
      <p className="m-0 text-sm text-muted-foreground">{t(PKA_GUIDE_KEYS.whatIs)}</p>
      <p className="m-0 text-sm text-muted-foreground">{t(PKA_GUIDE_KEYS.stepsHeading)}</p>
      {/* `flex` = το κενό το λέει ο γονέας (`gap-1`), όχι ο κανόνας πρόζας του κελύφους (shell-surface.css §4β). */}
      <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
        {PKA_GUIDE_STEP_KEYS.map((key) => <li key={key}>{t(key, { days: CERTIFICATE_MAX_AGE_DAYS })}</li>)}
      </ol>
      <OwnerIssuanceSurfaces.RegistryAuthorityLink service={PKA_ISSUANCE_SERVICE} />
    </section>
  );
}

function VerificationStatus({ verification }: { readonly verification: OwnershipVerificationView }): React.ReactElement {
  const { t } = useTranslation([OWNERSHIP_NS]);
  return (
    <>
      <p role="status" className="m-0 text-sm font-medium text-foreground">{t(STATUS_KEYS[verification.status].title)}</p>
      <p className="m-0 text-sm text-muted-foreground">
        {t(STATUS_KEYS[verification.status].detail, { kaek: verification.kaek ?? '' })}
      </p>
      {verification.status === 'revoked' && verification.revocationReason !== null && (
        <p className="m-0 text-sm text-muted-foreground">
          {t(OWNERSHIP_KEYS.revocationReasonLabel, { reason: t(REVOCATION_REASON_KEYS[verification.revocationReason]) })}
        </p>
      )}
      {verification.status === 'pending-review' && verification.reasons.length > 0 && (
        <>
          <p className="m-0 text-sm text-muted-foreground">{t(OWNERSHIP_KEYS.reasonsHeading)}</p>
          {/* `flex` = το κενό το λέει ο γονέας (`gap-1`), όχι ο κανόνας πρόζας του κελύφους (shell-surface.css §4β). */}
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
            {ownerFacingReasons(verification.reasons).map((reason) => <li key={reason}>{t(REASON_KEYS[reason])}</li>)}
          </ul>
        </>
      )}
    </>
  );
}

/**
 * **Πρώτα ο λογαριασμός, μετά το έγγραφο** (ADR-900 §3.8.3, σχήμα Zillow «claim»): με ελλιπή ταυτότητα το ΠΚΑ **δεν**
 * ζητείται — θα απορριπτόταν, και κάθε προσπάθεια άφηνε αντίγραφο στον φάκελο. Ίδιο κείμενο και διέξοδος με την άρνηση.
 */
function IdentityRequired(): React.ReactElement {
  const { t } = useTranslation([OWNERSHIP_NS]);
  return (
    <p className="m-0 flex flex-col items-start gap-2 text-sm text-foreground">
      <span>{t(SUBMIT_ERROR_KEYS['identity-incomplete'])}</span>
      <Link href={PRIVATE_PROFILE_ROUTE} className="font-medium text-foreground underline underline-offset-4">
        {t(OWNERSHIP_KEYS.remedyProfile)}
      </Link>
    </p>
  );
}

function SubmitFailure({ submit }: { readonly submit: OwnershipSubmitState }): React.ReactElement | null {
  const { t } = useTranslation([OWNERSHIP_NS]);
  if (submit.state !== 'failed') return null;
  return (
    // `role="alert"` στο δοχείο (το δίνει το `Alert`): η διέξοδος ανακοινώνεται ΜΑΖΙ με τον λόγο.
    <Alert variant="destructive" withIcon>
      <AlertDescription className="flex flex-col items-start gap-2">
        <p className="m-0">{t(SUBMIT_ERROR_KEYS[submit.code])}</p>
        {submit.code === 'identity-incomplete' && (
          <Link href={PRIVATE_PROFILE_ROUTE} className="font-medium text-foreground underline underline-offset-4">
            {t(OWNERSHIP_KEYS.remedyProfile)}
          </Link>
        )}
      </AlertDescription>
    </Alert>
  );
}

/**
 * **Αποδέσμευση** (σχήμα Zillow «unclaim», ADR-900 §8 #2 Β3) — μόνο για ενεργή απόδειξη, με επιβεβαίωση από το
 * κεντρικό `ConfirmDialog`. Η δημόσια μονάδα **μένει** (το σπίτι υπάρχει)· φεύγει μόνο ο δεσμός με τον λογαριασμό.
 */
function ReleaseOwnership({ release, onRelease }: {
  readonly release: OwnershipReleaseState;
  readonly onRelease: () => Promise<void>;
}): React.ReactElement {
  const { t } = useTranslation([OWNERSHIP_NS]);
  const [open, setOpen] = React.useState(false);
  const releasing = release.state === 'releasing';
  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={releasing} onClick={() => setOpen(true)} className="self-start">
        {t(releasing ? OWNERSHIP_KEYS.releasing : OWNERSHIP_KEYS.release)}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        variant="destructive"
        title={t(OWNERSHIP_KEYS.releaseConfirmTitle)}
        description={t(OWNERSHIP_KEYS.releaseConfirmBody)}
        confirmText={t(OWNERSHIP_KEYS.release)}
        loading={releasing}
        onConfirm={async () => {
          setOpen(false);
          await onRelease();
        }}
      />
      {release.state === 'failed' && (
        <Alert variant="destructive" withIcon><AlertDescription>{t(REVOKE_ERROR_KEYS[release.code])}</AlertDescription></Alert>
      )}
    </>
  );
}

export function OwnershipVerificationPanel({ ownerPropertyId, dossier }: OwnershipVerificationPanelProps): React.ReactElement {
  const { t } = useTranslation([OWNERSHIP_NS]);
  const api = useOwnershipVerification(ownerPropertyId, dossier);
  const { status, submit, submitCertificate, release, releaseOwnership } = api;
  const verification = status.state === 'ready' ? status.verification : null;
  const attemptOpen = dossier !== null && status.state === 'ready' && verification?.status !== 'verified'
    && verification?.status !== 'pending-review';
  const identityMissing = attemptOpen && api.eligibility.identity === 'incomplete';
  const canSubmit = attemptOpen && !identityMissing;
  // Χωρίς προσπάθεια ή μετά από απόσυρση: ο άνθρωπος ξεκινά από την αρχή — εισαγωγή + οδηγός ΠΚΑ.
  const showGuide = status.state === 'ready' && (verification === null || verification.status === 'withdrawn');

  return (
    <SectionFrame title={t(OWNERSHIP_KEYS.heading)} headingLevel="h3" titleSize="sm" gap={2}>
      {status.state === 'loading' && <p className="m-0 text-sm text-muted-foreground">{t(OWNERSHIP_KEYS.loading)}</p>}
      {status.state === 'unavailable' && <p className="m-0 text-sm text-muted-foreground">{t(OWNERSHIP_KEYS.unavailable)}</p>}
      {verification !== null && <VerificationStatus verification={verification} />}
      {verification?.status === 'pending-review' && (
        <OwnershipSubmittedCertificate
          verification={verification}
          withdraw={api.withdraw}
          onWithdraw={api.withdrawRequest}
          onView={api.openEvidence}
        />
      )}
      {showGuide && (
        <>
          <p className="m-0 text-sm text-foreground">{t(OWNERSHIP_KEYS.intro)}</p>
          <p className="m-0 text-sm text-muted-foreground">{t(OWNERSHIP_KEYS.optional)}</p>
          <PkaGuide />
        </>
      )}
      {dossier === null && <p className="m-0 text-sm text-muted-foreground">{t(OWNERSHIP_KEYS.noDossier)}</p>}
      {identityMissing && submit.state !== 'failed' && <IdentityRequired />}
      {canSubmit && (
        <CertificatePicker
          label={t(submit.state === 'submitting' ? OWNERSHIP_KEYS.submitting : verification === null ? OWNERSHIP_KEYS.upload : OWNERSHIP_KEYS.uploadAgain)}
          disabled={submit.state === 'submitting'}
          onFile={(file) => void submitCertificate(file)}
        />
      )}
      <SubmitFailure submit={submit} />
      {(verification?.status === 'verified' || release.state !== 'idle') && (
        <ReleaseOwnership release={release} onRelease={releaseOwnership} />
      )}
      <p className="m-0 text-xs text-muted-foreground">{t(OWNERSHIP_KEYS.privacy)}</p>
    </SectionFrame>
  );
}
