'use client';

/**
 * @fileoverview **Η ΕΠΑΛΗΘΕΥΣΗ ΚΑΤΟΧΗΣ ΑΠΟ ΤΗΝ ΟΘΟΝΗ ΤΟΥ ΙΔΙΟΚΤΗΤΗ** — κατάσταση + «ανέβασε το ΠΚΑ σου».
 * @related ADR-900 §3.8 · app/api/owner-properties/[ownerPropertyId]/ownership-verification ·
 *   hooks/owner-property/useOwnerPropertyDossierFiles (ο ίδιος αγωγός ανεβάσματος)
 * @module hooks/owner-property/useOwnershipVerification
 *
 * 🔑 **Ένα κουμπί, δύο βήματα, μία πράξη για τον άνθρωπο** (σχήμα Zillow «Claim»): το ΠΚΑ ανεβαίνει στον
 * **φάκελο** του ακινήτου, στη θέση «Κτηματογράφηση» (`study-admin-cadastre` — το ΠΚΑ **είναι** πιστοποιητικό
 * κτηματογράφησης, όχι νέο είδος εγγράφου), από τον **κανονικό** αγωγό (`uploadEntityFile`), και αμέσως
 * υποβάλλεται για επαλήθευση. Το έγγραφο μένει στον φάκελο όπου ζει κάθε τίτλος.
 *
 * ⚠️ **Δύο ιδεμποτίες, μία για κάθε βήμα** (ADR-900 §3.8.3):
 * - το **ανέβασμα** ⇒ ταυτότητα από το περιεχόμενο (`uploadEntityFileOnce`): ίδιο ΠΚΑ ⇒ **ένα** αρχείο στον φάκελο,
 *   όσες προσπάθειες κι αν αποτύχουν (το περιστατικό των 5 αντιγράφων, 2026-11-30)·
 * - η **υποβολή** ⇒ `apiClient` (Idempotency-Key, CHECK 3.92): επανάληψη σε δίκτυο κινητού **δεν** γεννά δεύτερη επαλήθευση.
 * Το `Idempotency-Key` **μόνο** δεν αρκούσε: προστάτευε το POST, όχι το ανέβασμα που προηγείται.
 */

import { useCallback, useEffect, useState } from 'react';

import { API_ROUTES, ENTITY_TYPES } from '@/config/domain-constants';
import { apiClient } from '@/lib/api/enterprise-api-client';
import { apiErrorBodyOf } from '@/lib/api/api-client-types';
import { openBlobInNewTab } from '@/lib/exports/trigger-export-download';
import { createModuleLogger } from '@/lib/telemetry';
import { downloadFileByIdWithPolicy, validateCustodyUploadAuth } from '@/services/filesystem/file-mutation-gateway';
import { uploadEntityFileOnce } from '@/services/filesystem/content-addressed-upload';
import { useMyPropertyDossier } from '@/services/realtime/hooks/useMyPropertyDossiers';
import type { OwnershipEligibility, OwnershipVerificationView } from '@/types/ownership-verification';
import {
  revokeErrorCodeOf,
  submitErrorCodeOf,
  withdrawErrorCodeOf,
  type RevokeErrorCode,
  type SubmitErrorCode,
  type WithdrawErrorCode,
} from '@/components/owner-property/ownership-verification-labels';

const logger = createModuleLogger('useOwnershipVerification');

/** Η θέση του φακέλου όπου ζει το ΠΚΑ — η **ίδια** ταυτότητα με τον κατάλογο (`entries-studies.ts`). */
const CADASTRE_SLOT = { domain: 'admin', category: 'documents', purpose: 'study-cadastre' } as const;

export type OwnershipVerificationState =
  | { readonly state: 'loading' }
  | { readonly state: 'unavailable' }
  | { readonly state: 'ready'; readonly verification: OwnershipVerificationView | null };

/** Η απάντηση του `GET` — η κατάσταση **και** η επιλεξιμότητα, από τον ΙΔΙΟ κριτή της υποβολής (§3.8.3). */
interface VerificationStatusBody {
  readonly verification: OwnershipVerificationView | null;
  readonly eligibility: OwnershipEligibility;
}

export type OwnershipSubmitState =
  | { readonly state: 'idle' }
  | { readonly state: 'submitting' }
  /** Κλειστός κωδικός άρνησης του διακομιστή (π.χ. `identity-incomplete`) ή `UNAVAILABLE`. */
  | { readonly state: 'failed'; readonly code: SubmitErrorCode };

/** Η αποδέσμευση (ADR-900 §8 #2 Β3, σχήμα Zillow «unclaim»). */
export type OwnershipReleaseState =
  | { readonly state: 'idle' }
  | { readonly state: 'releasing' }
  | { readonly state: 'failed'; readonly code: RevokeErrorCode };

/** Η απόσυρση εκκρεμούς αίτησης (ADR-900 §3.8.2, σχήμα Google Business Profile «ακύρωση υποβολής»). */
export type OwnershipWithdrawState =
  | { readonly state: 'idle' }
  | { readonly state: 'withdrawing' }
  | { readonly state: 'failed'; readonly code: WithdrawErrorCode };

export interface OwnershipVerificationApi {
  readonly status: OwnershipVerificationState;
  /** Επιτρέπεται υποβολή; — η απάντηση του ΙΔΙΟΥ κριτή που κρίνει το POST, πριν ζητηθεί αρχείο (§3.8.3). */
  readonly eligibility: OwnershipEligibility;
  readonly submit: OwnershipSubmitState;
  readonly submitCertificate: (file: File) => Promise<void>;
  readonly release: OwnershipReleaseState;
  readonly releaseOwnership: () => Promise<void>;
  readonly withdraw: OwnershipWithdrawState;
  readonly withdrawRequest: () => Promise<void>;
  /** Ανοίγει το ΠΚΑ της τρέχουσας προσπάθειας σε νέα καρτέλα — `false` όταν δεν άνοιξε (βλάβη ή μπλοκαρισμένη καρτέλα). */
  readonly openEvidence: () => Promise<boolean>;
}

const urlOf = API_ROUTES.OWNER_PROPERTIES.OWNERSHIP_VERIFICATION;
const withdrawUrlOf = API_ROUTES.OWNER_PROPERTIES.OWNERSHIP_VERIFICATION_WITHDRAW;

/** Ο κωδικός άρνησης από το σώμα του σφάλματος — `undefined` για βλάβη δικτύου/διακομιστή χωρίς σώμα. */
function wireCodeOf(error: unknown): unknown {
  return apiErrorBodyOf(error)?.error;
}

const codeOf = (error: unknown): SubmitErrorCode => submitErrorCodeOf(wireCodeOf(error));

export function useOwnershipVerification(
  ownerPropertyId: string,
  dossier: { readonly id: string; readonly userId: string; readonly label: string } | null,
): OwnershipVerificationApi {
  const [status, setStatus] = useState<OwnershipVerificationState>({ state: 'loading' });
  const [submit, setSubmit] = useState<OwnershipSubmitState>({ state: 'idle' });
  const [release, setRelease] = useState<OwnershipReleaseState>({ state: 'idle' });
  // Άγνωστη ως να απαντήσει ο διακομιστής ⇒ «επιτρέπεται»: ο επιλογέας δεν κρύβεται για μια στιγμή φόρτωσης (κρίνει το POST).
  const [eligibility, setEligibility] = useState<OwnershipEligibility>({ identity: 'complete' });

  useEffect(() => {
    let alive = true;
    apiClient
      .get<VerificationStatusBody>(urlOf(ownerPropertyId))
      .then((body) => {
        if (!alive) return;
        setStatus({ state: 'ready', verification: body.verification });
        setEligibility(body.eligibility ?? { identity: 'complete' });
      })
      .catch(() => alive && setStatus({ state: 'unavailable' }));
    return () => {
      alive = false;
    };
  }, [ownerPropertyId]);

  const dossierLabel = useLiveDossierLabel(dossier);

  const submitCertificate = useCallback(
    async (file: File): Promise<void> => {
      if (dossier === null) return;
      setSubmit({ state: 'submitting' });
      try {
        await validateCustodyUploadAuth({ userId: dossier.userId });
        // 🔑 Ίδια bytes ⇒ ίδιο αρχείο: η επανάληψη μετά από άρνηση ΔΕΝ γεννά αντίγραφο (§3.8.3).
        const { fileId, sha256 } = await uploadEntityFileOnce(
          {
            custody: { userId: dossier.userId },
            entityType: ENTITY_TYPES.PROPERTY_DOSSIER,
            entityId: dossier.id,
            entityLabel: dossierLabel,
            ...CADASTRE_SLOT,
            createdBy: dossier.userId,
          },
          file,
        );
        const body = await apiClient.post<{ verification: OwnershipVerificationView }>(urlOf(ownerPropertyId), { fileId, sha256 });
        setStatus({ state: 'ready', verification: body.verification });
        setSubmit({ state: 'idle' });
      } catch (error) {
        logger.warn('Η επαλήθευση κατοχής δεν υποβλήθηκε', { ownerPropertyId, error: String(error) });
        const code = codeOf(error);
        // Ο διακομιστής ξανάκρινε την ταυτότητα και την είπε ελλιπή ⇒ η οθόνη το μαθαίνει, ο επιλογέας κλείνει.
        if (code === 'identity-incomplete') setEligibility({ identity: 'incomplete' });
        setSubmit({ state: 'failed', code });
      }
    },
    [dossier, dossierLabel, ownerPropertyId],
  );

  const releaseOwnership = useCallback(async (): Promise<void> => {
    if (status.state !== 'ready' || status.verification?.status !== 'verified') return;
    const before = status;
    const verification = status.verification;
    // Optimistic (σχήμα Gmail): η κάρτα λέει αμέσως «αποδεσμεύτηκε»· επαναφορά αν ο διακομιστής αρνηθεί.
    setStatus({ state: 'ready', verification: { ...verification, status: 'revoked', revocationReason: 'owner-request' } });
    setRelease({ state: 'releasing' });
    try {
      const body = await apiClient.delete<{ verification: OwnershipVerificationView | null }>(urlOf(ownerPropertyId));
      setStatus({ state: 'ready', verification: body.verification });
      setRelease({ state: 'idle' });
    } catch (error) {
      logger.warn('Η αποδέσμευση κατοχής δεν ολοκληρώθηκε', { ownerPropertyId, error: String(error) });
      setStatus(before);
      setRelease({ state: 'failed', code: revokeErrorCodeOf(wireCodeOf(error)) });
    }
  }, [ownerPropertyId, status]);

  const { withdraw, withdrawRequest } = useWithdrawRequest(ownerPropertyId, status, setStatus);

  const openEvidence = useCallback(async (): Promise<boolean> => {
    if (status.state !== 'ready' || status.verification === null) return false;
    try {
      // Το ΠΚΑ ζει στο ΠΡΟΣΩΠΙΚΟ διαμέρισμα· τα bytes από τον ΕΝΑ proxy λήψης, με τον κριτή θεματοφυλακής του.
      const blob = await downloadFileByIdWithPolicy(status.verification.evidence.fileId, 'personal');
      return openBlobInNewTab(blob) !== null;
    } catch (error) {
      logger.warn('Το ΠΚΑ δεν άνοιξε', { ownerPropertyId, error: String(error) });
      return false;
    }
  }, [ownerPropertyId, status]);

  return { status, eligibility, submit, submitCertificate, release, releaseOwnership, withdraw, withdrawRequest, openEvidence };
}

/**
 * **Το όνομα του φακέλου, ζωντανά** (ADR-866 §2.11.8 Α6) — το `entityLabel` του ΠΚΑ είναι το όνομα του **φακέλου**
 * όπου ζει, όχι ο τίτλος της αγγελίας: ο φάκελος μπορεί να έχει μετονομαστεί από τον άνθρωπο. Μέχρι να απαντήσει η
 * ανάγνωση, η ετικέτα που έδωσε ο καλών (που ο γραφέας του φακέλου κρατά ίδια με τον τίτλο όσο δεν τον ονόμασε άνθρωπος).
 */
function useLiveDossierLabel(
  dossier: { readonly id: string; readonly userId: string; readonly label: string } | null,
): string | undefined {
  const live = useMyPropertyDossier(dossier?.id ?? '', dossier?.userId ?? null);
  return live.state === 'found' ? live.item.label : dossier?.label;
}

/**
 * **Απόσυρση** (ADR-900 §3.8.2): optimistic (σχήμα Gmail) — η κάρτα λέει αμέσως «αποσύρθηκε» και ξανανοίγει το
 * ανέβασμα· επαναφορά αν ο διακομιστής αρνηθεί (π.χ. ο διαχειριστής πρόλαβε να αποφασίσει ⇒ `not-withdrawable`).
 */
function useWithdrawRequest(
  ownerPropertyId: string,
  status: OwnershipVerificationState,
  setStatus: (next: OwnershipVerificationState) => void,
): { readonly withdraw: OwnershipWithdrawState; readonly withdrawRequest: () => Promise<void> } {
  const [withdraw, setWithdraw] = useState<OwnershipWithdrawState>({ state: 'idle' });
  const withdrawRequest = useCallback(async (): Promise<void> => {
    if (status.state !== 'ready' || status.verification?.status !== 'pending-review') return;
    const before = status;
    setStatus({ state: 'ready', verification: { ...status.verification, status: 'withdrawn' } });
    setWithdraw({ state: 'withdrawing' });
    try {
      const body = await apiClient.post<{ verification: OwnershipVerificationView | null }>(withdrawUrlOf(ownerPropertyId), {});
      setStatus({ state: 'ready', verification: body.verification });
      setWithdraw({ state: 'idle' });
    } catch (error) {
      logger.warn('Η απόσυρση της αίτησης δεν ολοκληρώθηκε', { ownerPropertyId, error: String(error) });
      setStatus(before);
      setWithdraw({ state: 'failed', code: withdrawErrorCodeOf(wireCodeOf(error)) });
    }
  }, [ownerPropertyId, status, setStatus]);
  return { withdraw, withdrawRequest };
}
