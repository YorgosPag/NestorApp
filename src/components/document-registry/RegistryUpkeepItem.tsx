'use client';

/**
 * @fileoverview ADR-915 §35 · §36 — **ένα** (ακίνητο, είδος) της μόνιμης υποχρέωσης: η πρόταση με τον λόγο της, η
 *   απόφαση με το ίχνος της, και τα κουμπιά. ΕΝΑ συστατικό για το μητρώο **και** την καρτέλα του ακινήτου.
 * @related RegistryUpkeepPanel.tsx (το μητρώο) · PropertyUpkeepSection.tsx (η καρτέλα ακινήτου) ·
 *   RegistryUpkeepDecision.tsx (τα κουμπιά) · lib/document-validity/property-upkeep.ts (`followsProposal` ·
 *   `proposalChangedSince`)
 * @module components/document-registry/RegistryUpkeepItem
 *
 * 🔑 `names: null` = μέσα στην καρτέλα του ίδιου του ακινήτου: η γραμμή «Ακίνητο» θα επαναλάμβανε την κεφαλίδα.
 * 🔑 §44 — ο οδηγός του είδους («τι είναι · ποιος · ισχύς · βήματα · ενέργειες») ζει ΕΔΩ: ένα σημείο ⇒ μητρώο, καρτέλα
 *    ακινήτου και σελίδα εντολής τον δείχνουν όλα.
 * 🔑 «Η πρόταση άλλαξε από τότε» (§36): η απόφαση μένει — ο άνθρωπος κρίνει αν θα την αναιρέσει (§35.9).
 * 🔑 ADR-945 §8.4 Φ3α — η απευθείας ανάθεση του ιδιώτη ζει **εδώ** (μέσω context): μητρώο γραφείου ⇒ κανένας πάροχος ⇒ τίποτα.
 */

import React from 'react';

import { Badge } from '@/components/ui/badge';
import { isGuidedDocumentKind } from '@/config/document-validity/document-guides';
import { documentKindSpec } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatDate } from '@/lib/intl-formatting';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { followsProposal, proposalChangedSince, type UpkeepItem } from '@/lib/document-validity/property-upkeep';
import type { DocumentRegistryResponse } from '@/services/document-registry/document-registry.types';
import { upkeepItemKeyOf, type UpkeepDeclarationSubmit } from '@/hooks/document-registry/useUpkeepDeclaration';
import { RegistryPropertyValue } from '@/components/document-registry/RegistryPropertyValue';
import { RegistryUpkeepDecision } from '@/components/document-registry/RegistryUpkeepDecision';
import { RegistrySurfaces } from '@/components/document-registry/registry-surfaces';
import { OwnerDirectIssuanceSlot } from '@/components/document-registry/OwnerDirectIssuanceSlot';
import { DOCUMENT_GUIDE_KEYS } from '@/components/document-registry/document-guide-labels';
import {
  CONVEYANCE_NS,
  DOCUMENT_KIND_LABEL_KEYS,
  LEGALITY_NS,
  REGISTRY_KEYS,
  REGISTRY_NS,
} from '@/components/document-registry/document-registry-labels';
import {
  UPKEEP_DECISION_KEYS,
  UPKEEP_ERROR_KEYS,
  UPKEEP_EXEMPTION_KEYS,
  UPKEEP_KEYS,
  UPKEEP_PROPOSAL_KEYS,
} from '@/components/document-registry/upkeep-labels';

const NAMESPACES = [REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS];

/** Η απόφαση όπως πάρθηκε: τι, γιατί (εξαίρεση), πότε — και αν πήγε **αντίθετα** στην πρόταση της εφαρμογής. */
function DecisionValue({ item }: { readonly item: UpkeepItem }): React.ReactElement | null {
  const { t } = useTranslation(NAMESPACES);
  const { declaration } = item;
  if (declaration === null) return null;
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-foreground">
      <Badge variant={declaration.decision === 'required' ? 'default' : 'muted'}>{t(UPKEEP_DECISION_KEYS[declaration.decision])}</Badge>
      {declaration.exemptionReason === null ? null : <span>{t(UPKEEP_EXEMPTION_KEYS[declaration.exemptionReason])}</span>}
      <span className="text-muted-foreground">{t(UPKEEP_KEYS.decidedOn, { date: formatDate(declaration.declaredAt) })}</span>
      {followsProposal(declaration) === false ? <span className="text-muted-foreground">{t(UPKEEP_KEYS.overrode)}</span> : null}
    </p>
  );
}

/**
 * ADR-915 §47 — **«Τι είναι και πώς την παίρνετε»** ως αποκάλυψη (`<details>`): ανοιχτή όσο η υποχρέωση **περιμένει
 * απόφαση** (εκεί ο άνθρωπος χρειάζεται να μάθει τι είναι για να αποφασίσει), κλειστή όταν έχει αποφασιστεί — το μητρώο
 * με πολλές γραμμές δεν γίνεται τοίχος κειμένου. Ελεγχόμενη κατάσταση: ο άνθρωπος την ανοιγοκλείνει ελεύθερα.
 */
function UpkeepGuide({ item, assignment }: { readonly item: UpkeepItem; readonly assignment: CustodyKind | null }): React.ReactElement | null {
  const { t } = useTranslation(NAMESPACES);
  const [open, setOpen] = React.useState(item.declaration === null);
  const kind = item.documentKind;
  if (!isGuidedDocumentKind(kind)) return null;
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="rounded-md border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">{t(DOCUMENT_GUIDE_KEYS.disclosure)}</summary>
      <div className="mt-2">
        <RegistrySurfaces.RegistryDocumentGuide
          kind={kind}
          confirmLabel={t(UPKEEP_KEYS.confirm)}
          subject={{ propertyId: item.propertyId, assignment, decision: item.declaration?.decision ?? null }}
        />
      </div>
    </details>
  );
}

export interface RegistryUpkeepItemProps {
  readonly item: UpkeepItem;
  /** Τα ονόματα των ακινήτων (μητρώο) — `null` μέσα στην καρτέλα του ίδιου του ακινήτου. */
  readonly names: Pick<DocumentRegistryResponse, 'properties'> | null;
  /** `null` = καμία πράξη εδώ (συρτάρι δημιουργίας, §37): μόνο η πρόταση με τον λόγο της. */
  readonly declaration: UpkeepDeclarationSubmit | null;
  readonly canDecide: boolean;
  /** §47.1 — ο δρόμος ανάθεσης του κατόχου (`company` | `personal`)· `null` = χωρίς ακίνητο (συρτάρι δημιουργίας). */
  readonly assignment: CustodyKind | null;
}

export function RegistryUpkeepItem({ item, names, declaration, canDecide, assignment }: RegistryUpkeepItemProps): React.ReactElement {
  const { t } = useTranslation(NAMESPACES);
  const key = upkeepItemKeyOf(item.propertyId, item.documentKind);
  const statute = documentKindSpec(item.documentKind).standingObligation?.statute ?? null;
  const error = declaration?.error?.key === key ? declaration.error.reason : null;
  return (
    <article className="flex flex-col gap-2">
      <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
        {names === null ? null : (
          <>
            <dt className="text-sm text-muted-foreground">{t(REGISTRY_KEYS.property)}</dt>
            <RegistryPropertyValue propertyId={item.propertyId} names={names} />
          </>
        )}
        <dt className="text-sm text-muted-foreground">{t(REGISTRY_KEYS.document)}</dt>
        <dd className="m-0 text-sm text-foreground">{t(DOCUMENT_KIND_LABEL_KEYS[item.documentKind])}</dd>
      </dl>
      <p className="m-0 text-sm text-muted-foreground">{t(UPKEEP_PROPOSAL_KEYS[item.proposal.reason])}</p>
      <DecisionValue item={item} />
      {proposalChangedSince(item) ? <p className="m-0 text-sm text-muted-foreground">{t(UPKEEP_KEYS.proposalChanged)}</p> : null}
      {/* ADR-945 §8.4 Φ3α — η απευθείας ανάθεση του ιδιώτη, **έξω** από τον οδηγό (που κλείνει μετά την απόφαση). */}
      <OwnerDirectIssuanceSlot propertyId={item.propertyId} documentKind={item.documentKind} decision={item.declaration?.decision ?? null} />
      <UpkeepGuide item={item} assignment={assignment} />
      {statute === null ? null : <p className="m-0 text-xs text-muted-foreground">{t(UPKEEP_KEYS.statute, { statute })}</p>}
      {canDecide && declaration !== null ? (
        <RegistryUpkeepDecision item={item} busy={declaration.busyKey === key} onSubmit={declaration.submit} />
      ) : null}
      {error === null ? null : <p role="alert" className="m-0 text-sm text-destructive">{t(UPKEEP_ERROR_KEYS[error])}</p>}
    </article>
  );
}
