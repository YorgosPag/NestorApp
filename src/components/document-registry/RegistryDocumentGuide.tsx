'use client';

/**
 * @fileoverview ADR-915 §47 — **ο οδηγός ενός είδους του μητρώου** («Τι είναι η ΥΔΕ και πώς την παίρνετε»): το ΙΔΙΟ
 *   κουτί με το ΠΚΑ (`DocumentGuideFrame`), με στοιχεία και ενέργειες **παράγωγα του καταλόγου**.
 * @related config/document-validity/document-guides.ts · document-guide-labels.ts · RegistryUpkeepItem.tsx (ο καταναλωτής)
 * @module components/document-registry/RegistryDocumentGuide
 *
 * 🏆 **Πέρα από τον «οδηγό με βήματα»**: (1) **πρώτα** «έχετε ήδη σε ισχύ;» — ο δημόσιος έλεγχος του ΔΕΔΔΗΕ γλιτώνει
 *    την αμοιβή ηλεκτρολόγου όπου η ΥΔΕ υπάρχει ήδη· (2) η ισχύς **ανά κατηγορία**, από το ισχύον καθεστώς — όχι ένα
 *    γενικό «10 χρόνια» που είναι λάθος για κατάστημα ή καφέ· (3) **πότε χρειάζεται νέα πριν τη λήξη**· (4) «Βρες»
 *    φιλτραρισμένο στο **προσόν** που υπογράφει (άδεια ηλεκτρολόγου εγκαταστάτη), όχι στο επάγγελμα· (5) §47.1 —
 *    **πριν** το «Βρες», ο **γνωστός** σας επαγγελματίας (`RegistryKnownProfessionalStep`): ο ΙΔΙΟΣ κανόνας με το
 *    «Επόμενο βήμα» της γραμμής, η ΙΔΙΑ φόρμα ανάθεσης μέσω συνδέσμου βάθους — καμία δεύτερη.
 * 🔑 Εκδότης: `qualificationText` — η ΙΔΙΑ λέξη με τη στήλη «Εκδίδει» του μητρώου. Εξωτερικό κουμπί: **μόνο** το
 *    `ExternalServiceButton` / `RegistryAuthorityLink` (§43).
 */

import React from 'react';

import {
  currentValidityByClassification,
  documentGuideActions,
  type DocumentGuideAction,
  type GuidedDocumentKind,
} from '@/config/document-validity/document-guides';
import { documentKindSpec } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatList } from '@/lib/intl-formatting';
import type { UpkeepDecision } from '@/lib/document-validity/property-upkeep';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { DocumentGuideFrame, type DocumentGuideFact } from '@/components/document-registry/DocumentGuideFrame';
import { ExternalServiceButton, RegistryAuthorityLink } from '@/components/document-registry/RegistryAuthorityLink';
import { FindProfessionalStep } from '@/components/document-registry/RegistryFindProfessionalStep';
import { KnownProfessionalStep } from '@/components/document-registry/RegistryKnownProfessionalStep';
import {
  CLASSIFICATION_LABEL_KEYS,
  ISSUER_KEYS,
  PROPERTY_MARKET_NS,
  qualificationText,
  REGISTRY_NS,
} from '@/components/document-registry/document-registry-labels';
import { DOCUMENT_GUIDE_KEYS, DOCUMENT_GUIDE_TEXT_KEYS } from '@/components/document-registry/document-guide-labels';

const NAMESPACES = [REGISTRY_NS, PROPERTY_MARKET_NS];
const MONTHS_PER_YEAR = 12;

type Translate = ReturnType<typeof useTranslation>['t'];

/** Τα προσόντα που υπογράφουν (any-of) ως φράση — `null` όταν εκδίδει αρχή. ΜΙΑ φράση για «Εκδίδει» **και** §47.1. */
function qualificationPhrase(t: Translate, kind: GuidedDocumentKind): string | null {
  const { issuer } = documentKindSpec(kind);
  if (issuer.kind !== 'professional') return null;
  return formatList(issuer.qualifications.map((q) => qualificationText(t, q)), 'disjunction');
}

/** «Εκδίδει» — τα προσόντα του καταλόγου (any-of). */
function issuerFact(t: Translate, kind: GuidedDocumentKind): DocumentGuideFact | null {
  const qualification = qualificationPhrase(t, kind);
  return qualification === null ? null : { term: t(ISSUER_KEYS.heading), value: qualification };
}

/** «Ισχύς» — ανά κατηγορία, με τη σημείωση ότι η κατηγορία είναι γραμμένη πάνω στο έγγραφο. */
function validityFact(t: Translate, kind: GuidedDocumentKind): DocumentGuideFact | null {
  const validity = currentValidityByClassification(kind);
  if (validity === null) return null;
  return {
    term: t(DOCUMENT_GUIDE_KEYS.validityHeading),
    value: (
      <span className="flex flex-col gap-0.5">
        <span className="flex flex-col">
          {validity.map(({ classification, months }) => (
            <span key={classification}>
              {t(DOCUMENT_GUIDE_KEYS.validityClass, {
                classification: t(CLASSIFICATION_LABEL_KEYS[classification]),
                years: t(DOCUMENT_GUIDE_KEYS.validityYears, { count: months / MONTHS_PER_YEAR }),
              })}
            </span>
          ))}
        </span>
        <span className="text-xs text-muted-foreground">{t(DOCUMENT_GUIDE_KEYS.validityNote)}</span>
      </span>
    ),
  };
}

function guideFacts(t: Translate, kind: GuidedDocumentKind): readonly DocumentGuideFact[] {
  const cost: DocumentGuideFact = { term: t(DOCUMENT_GUIDE_KEYS.costHeading), value: t(DOCUMENT_GUIDE_TEXT_KEYS[kind].cost) };
  return [issuerFact(t, kind), validityFact(t, kind), cost].filter((fact): fact is DocumentGuideFact => fact !== null);
}

/** Ό,τι χρειάζεται η ενέργεια «γνωστός επαγγελματίας» (§47.1) — το ακίνητο, ο δρόμος του server, η απόφαση. */
export interface DocumentGuideSubject {
  readonly propertyId: string;
  /** `assignment` του server (`company` | `personal`)· `null` = επιφάνεια χωρίς ακίνητο ⇒ καμία ανάθεση. */
  readonly assignment: CustodyKind | null;
  readonly decision: UpkeepDecision | null;
}

interface GuideActionProps {
  readonly action: DocumentGuideAction;
  readonly kind: GuidedDocumentKind;
  readonly subject: DocumentGuideSubject;
  readonly confirmLabel: string;
}

function GuideAction({ action, kind, subject, confirmLabel }: GuideActionProps) {
  const { t } = useTranslation(NAMESPACES);
  switch (action.kind) {
    case 'check-existing':
      return (
        <li className="flex flex-col gap-1">
          <ExternalServiceButton href={action.url} label={t(DOCUMENT_GUIDE_TEXT_KEYS[kind].checkExisting)} />
          <p className="m-0 text-xs text-muted-foreground">{t(DOCUMENT_GUIDE_KEYS.checkExistingHint)}</p>
        </li>
      );
    // §47.1 — πρώτα ο γνωστός (ίδιος κανόνας με το «Επόμενο βήμα»)· ο δρόμος από τον server.
    case 'assign-professional':
      return (
        <KnownProfessionalStep
          kind={action.documentKind}
          {...subject}
          qualification={qualificationPhrase(t, kind) ?? ''}
          confirmLabel={confirmLabel}
        />
      );
    // Ο δήμος του ακινήτου δεν φτάνει στην κάρτα της υποχρέωσης ⇒ ο κατάλογος το λέει, δεν μαντεύει.
    case 'find-professional': return <FindProfessionalStep kind={action.documentKind} areaId={null} />;
    case 'self-service': return <li><RegistryAuthorityLink service={action.service} /></li>;
  }
}

export interface RegistryDocumentGuideProps {
  readonly kind: GuidedDocumentKind;
  /** Η ετικέτα του κουμπιού «Επιβεβαίωση» της κάρτας — το τελευταίο βήμα την ονομάζει, δεν την ξαναγράφει. */
  readonly confirmLabel: string;
  readonly subject: DocumentGuideSubject;
}

export function RegistryDocumentGuide({ kind, confirmLabel, subject }: RegistryDocumentGuideProps): React.ReactElement {
  const { t } = useTranslation(NAMESPACES);
  const text = DOCUMENT_GUIDE_TEXT_KEYS[kind];
  const steps = text.steps.map((key) => ({ key, text: t(key, { confirm: confirmLabel }) }));
  return (
    <DocumentGuideFrame
      heading={t(text.heading)}
      whatIs={t(text.whatIs)}
      stepsHeading={t(DOCUMENT_GUIDE_KEYS.stepsHeading)}
      steps={steps}
      facts={guideFacts(t, kind)}
      framed={false}
    >
      <p className="m-0 text-sm text-muted-foreground">{t(text.renewWhen)}</p>
      <ul aria-label={t(DOCUMENT_GUIDE_KEYS.actionsHeading)} className="m-0 flex list-none flex-col gap-3 p-0">
        {documentGuideActions(kind).map((action) => (
          <GuideAction key={action.kind} action={action} kind={kind} subject={subject} confirmLabel={confirmLabel} />
        ))}
      </ul>
    </DocumentGuideFrame>
  );
}
