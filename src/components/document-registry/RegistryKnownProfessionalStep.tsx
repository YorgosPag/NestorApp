'use client';

/**
 * @fileoverview ADR-915 §47.1 — **«Έχετε ήδη επαγγελματία;»** στον οδηγό της μόνιμης υποχρέωσης: η ενέργεια
 *   `assign-professional` του ΕΝΟΣ κανόνα (`documentObtainSteps`), **πριν** το «Βρες επαγγελματία».
 * @related RegistryDocumentGuide.tsx (ο γονέας) · RegistryIssuanceStep.tsx + RegistryIssuanceProposeForm.tsx (η ΜΙΑ φόρμα
 *   ανάθεσης) · lib/document-validity/document-registry-view.ts (`documentExpiryHref` · `registryRowOfDocParam`)
 * @module components/document-registry/RegistryKnownProfessionalStep
 *
 * 🏆 **Καμία δεύτερη φόρμα** (Linear · Vanta · Procore): η ανάθεση («Γνωστοί επαγγελματίες» · «Άλλη επαφή» · προσόν
 *    που επιτρέπει ο νόμος) ζει ΜΟΝΟ στο πλαϊνό πάνελ του μητρώου. Εδώ ένας **σύνδεσμος βάθους** στο κλειδί υποκειμένου
 *    (`?doc=<ακίνητο:είδος>`), που το πάνελ ήδη λύνει στην τρέχουσα γραμμή — ίδιος δρόμος με τις ειδοποιήσεις.
 * 🔑 **Ο δρόμος τον λέει ο server** (`assignment`, πρότυπο Google Drive `capabilities`): `company` ⇒ το μητρώο του
 *    γραφείου· `personal` ⇒ ADR-945 §8.4 Φ3α: «Ανάθεση στον δικό μου επαγγελματία» στην **κάρτα** της υποχρέωσης
 *    (`OwnerDirectIssuanceSlot`) — εδώ μία φράση που την ονομάζει, όχι δεύτερο κουμπί.
 * 🔑 Πριν την «Επιβεβαίωση» δεν υπάρχει γραμμή να ανατεθεί (§35 Μ3) ⇒ λέμε **πώς** θα γίνει, όχι κουμπί που ανοίγει κενό.
 * ⚠️ Εσωτερικός σύνδεσμος ⇒ **μόνο** από το σύνορο πλοήγησης (CHECK 3.61). Κυριολεκτικά κλειδιά (CHECK 3.34).
 */

import React from 'react';

import { Button } from '@/components/ui/button';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { documentExpiryHref } from '@/lib/document-validity/document-registry-view';
import { issuanceKeyOf } from '@/lib/document-validity/issuance-assignment';
import type { UpkeepDecision } from '@/lib/document-validity/property-upkeep';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { Link } from '@/lib/workspace/navigation';
import { PROPERTY_MARKET_NS, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import { KNOWN_PROFESSIONAL_KEYS } from '@/components/document-registry/document-guide-labels';
import { OWNER_DIRECT_KEYS } from '@/components/document-registry/owner-direct-labels';

/**
 * Η μορφή του «γνωστού επαγγελματία» — κλειστό σύνολο, `null` = καμία (δεν χρειάζεται · άγνωστος δρόμος).
 * ADR-945 §8.4 Φ3α — ιδιώτης: `direct` (η κάρτα έχει ήδη το κουμπί) · `direct-after-confirm` (πρώτα η «Επιβεβαίωση»).
 */
export type KnownProfessionalStep = 'assign-link' | 'after-confirm' | 'direct' | 'direct-after-confirm';

/**
 * Ποια μορφή — καθαρή κρίση. `assignment: null` = επιφάνεια χωρίς ακίνητο (συρτάρι δημιουργίας) · `not-required` =
 * αποφασίστηκε ότι δεν χρειάζεται ⇒ τίποτα να ανατεθεί.
 */
export function knownProfessionalStepOf(assignment: CustodyKind | null, decision: UpkeepDecision | null): KnownProfessionalStep | null {
  if (assignment === null || decision === 'not-required') return null;
  // Ίδιος κανόνας και για τους δύο δρόμους: ανάθεση **μόνο** μετά την «Επιβεβαίωση» (§35 Μ3).
  if (assignment === 'personal') return decision === 'required' ? 'direct' : 'direct-after-confirm';
  return decision === 'required' ? 'assign-link' : 'after-confirm';
}

export interface KnownProfessionalStepProps {
  readonly kind: DocumentKind;
  readonly propertyId: string;
  readonly assignment: CustodyKind | null;
  readonly decision: UpkeepDecision | null;
  /** Τα προσόντα που υπογράφουν (any-of), ήδη ως φράση — η ΙΔΙΑ λέξη με το «Εκδίδει». */
  readonly qualification: string;
  /** Η ετικέτα του κουμπιού «Επιβεβαίωση» της κάρτας — ονομάζεται, δεν ξαναγράφεται. */
  readonly confirmLabel: string;
}

export function KnownProfessionalStep(props: KnownProfessionalStepProps): React.ReactElement | null {
  const { kind, propertyId, assignment, decision, qualification, confirmLabel } = props;
  const { t } = useTranslation([REGISTRY_NS, PROPERTY_MARKET_NS]);
  const step = knownProfessionalStepOf(assignment, decision);
  if (step === null) return null;
  if (step === 'direct' || step === 'direct-after-confirm') {
    // ADR-945 §8.4 Φ3α — το κουμπί ζει στην κάρτα (`OwnerDirectIssuanceSlot`), **έξω** από αυτόν τον πτυσσόμενο οδηγό.
    // ⚠️ Τριαδικός ΜΕΣΑ στο `t(…)`: ο στατικός επιλυτής των κλειδιών λύνει μόνο αυτή τη μορφή.
    return (
      <li>
        <p className="m-0 text-sm text-foreground">
          {t(step === 'direct' ? KNOWN_PROFESSIONAL_KEYS.direct : KNOWN_PROFESSIONAL_KEYS.directAfterConfirm, { qualification, confirm: confirmLabel, assign: t(OWNER_DIRECT_KEYS.assign) })}
        </p>
      </li>
    );
  }
  if (step === 'after-confirm') {
    return (
      <li>
        <p className="m-0 text-sm text-foreground">{t(KNOWN_PROFESSIONAL_KEYS.afterConfirm, { qualification, confirm: confirmLabel })}</p>
      </li>
    );
  }
  return (
    <li className="flex flex-col gap-1">
      <Button asChild variant="outline" size="sm" className="w-fit">
        <Link href={documentExpiryHref(undefined, { doc: issuanceKeyOf(propertyId, kind) })}>{t(KNOWN_PROFESSIONAL_KEYS.assign)}</Link>
      </Button>
      <p className="m-0 text-xs text-muted-foreground">{t(KNOWN_PROFESSIONAL_KEYS.assignHint, { qualification })}</p>
    </li>
  );
}
