'use client';

/**
 * @fileoverview ADR-945 §8.4 Φ3α — **η θέση της απευθείας ανάθεσης** μέσα στην κάρτα της μόνιμης υποχρέωσης: κρίνει
 *   φθηνά **αν** υπάρχει κάτι να δειχτεί, και μόνο τότε φορτώνει την κάρτα (`RegistrySurfaces.OwnerDirectIssuanceCard`).
 * @related RegistryUpkeepItem.tsx (ο γονέας) · OwnerDirectIssuanceCard.tsx (η κάρτα, τεμπέλικα) ·
 *   owner-direct-issuance-context.ts · registry-surfaces.tsx
 * @module components/document-registry/OwnerDirectIssuanceSlot
 *
 * 🔑 Η κρίση «υπάρχει κάτι;» είναι **ίδια** με της κάρτας (`hasOwnerDirectContent`): χωρίς αυτήν, κάθε κάρτα υποχρέωσης
 *    θα αναβόσβηνε «Φόρτωση…» για να καταλήξει στο τίποτα.
 * 🔑 Εκτός πτυσσόμενου οδηγού: ο οδηγός **κλείνει** μετά την «Επιβεβαίωση» — ακριβώς τη στιγμή που χρειάζεται η ανάθεση.
 */

import React from 'react';

import type { DocumentKind } from '@/config/document-validity/document-validity';
import type { UpkeepDecision } from '@/lib/document-validity/property-upkeep';
import {
  useOwnerDirectIssuanceActions,
  type OwnerDirectIssuanceActions,
} from '@/components/document-registry/owner-direct-issuance-context';
import { RegistrySurfaces } from '@/components/document-registry/registry-surfaces';

/**
 * Έχει η κάρτα κάτι να πει; — ανάγνωση που απέτυχε (το λέει) · ανοιχτή ανάθεση · ή υποχρέωση που επιβεβαιώθηκε και ο
 * άνθρωπος μπορεί να αναθέσει (§35 Μ3).
 */
export function hasOwnerDirectContent(actions: OwnerDirectIssuanceActions, documentKind: DocumentKind, decision: UpkeepDecision | null): boolean {
  if (actions.reading.kind === 'unknown') return true;
  if (actions.reading.items.some((item) => item.documentKind === documentKind)) return true;
  return actions.canAct && decision === 'required';
}

export interface OwnerDirectIssuanceSlotProps {
  readonly propertyId: string;
  readonly documentKind: DocumentKind;
  readonly decision: UpkeepDecision | null;
}

export function OwnerDirectIssuanceSlot({ propertyId, documentKind, decision }: OwnerDirectIssuanceSlotProps): React.ReactElement | null {
  const actions = useOwnerDirectIssuanceActions();
  if (actions === null || !hasOwnerDirectContent(actions, documentKind, decision)) return null;
  return <RegistrySurfaces.OwnerDirectIssuanceCard propertyId={propertyId} documentKind={documentKind} decision={decision} />;
}
