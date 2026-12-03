'use client';

/**
 * @fileoverview **Ο ιδιώτης ως κάτοχος της ενότητας «Αντικειμενική αξία»** (ADR-898 Φ3β-3) — η αγγελία ιδιώτη →
 * `ObjectiveValueImproveSubject`. Η πόρτα γραφής: `PATCH /api/owner-properties/[id]` (συναλλαγή στον server).
 * @related `lib/objective-value/objective-value-improve-subject.ts` · `services/property/property-mutation-gateway.ts`
 *   (ο αδελφός του γραφείου)
 * @module components/owner-property/improve/owner-improve-subject
 */

import { useMemo } from 'react';

import type { CommonChargesPatch } from '@/lib/common-charges/common-charges';
import type {
  CommonChargesImproveSubject,
  CommonChargesWriteOutcome,
} from '@/lib/common-charges/common-charges-improve-subject';
import type { ObjectiveValueDeclarationsPatch } from '@/lib/objective-value/objective-value-declarations';
import {
  objectiveValueRejectionOf,
  type ObjectiveValueImproveSubject,
  type ObjectiveValueWriteOutcome,
} from '@/lib/objective-value/objective-value-improve-subject';
import type { TerrainImproveSubject } from '@/lib/terrain/publication/terrain-improve-subject';
import { ownerPropertyTerrainTarget } from '@/lib/terrain/publication/terrain-publish-target';
import {
  setOwnerListingCommonCharges,
  setOwnerListingObjectiveValue,
  type OwnerListingResult,
} from '@/services/owner-property/owner-property.service';
import type { OwnerProperty } from '@/types/owner-property';

import type { ImproveSubjects } from './improve-sections';

function outcomeOf(result: OwnerListingResult): ObjectiveValueWriteOutcome {
  switch (result.kind) {
    case 'saved':
      return { kind: 'saved' };
    case 'invalid':
      return { kind: 'rejected', reasons: result.violations.map(objectiveValueRejectionOf) };
    case 'failed':
      return { kind: 'failed' };
  }
}

export function useOwnerImproveSubject(property: OwnerProperty): ObjectiveValueImproveSubject {
  const { id, objectiveValueDeclarations } = property;
  return useMemo(
    () => ({
      id,
      declarations: objectiveValueDeclarations,
      // Κάθε στιγμιότυπο του listener είναι νέο αντικείμενο ⇒ νέα αναθεώρηση (ίδιο συμβόλαιο με τη Φ3β-2).
      revision: property,
      write: (patch: ObjectiveValueDeclarationsPatch) => setOwnerListingObjectiveValue(id, patch).then(outcomeOf),
    }),
    [id, objectiveValueDeclarations, property],
  );
}

/**
 * Τα μπλοκ-δηλώσεις (κοινόχρηστα §8.93 · ΠΕΑ §8.94) δεν έχουν ονομασμένη άρνηση: ό,τι δεν αποθηκεύτηκε **απέτυχε**,
 * και η επανάληψη έχει νόημα — ακόμη και ένα «άκυρο» από τον server σημαίνει ότι η φόρμα άφησε να περάσει κάτι που
 * δεν έπρεπε.
 */
function commonChargesOutcomeOf(result: OwnerListingResult): CommonChargesWriteOutcome {
  return result.kind === 'saved' ? { kind: 'saved' } : { kind: 'failed' };
}

/** Ο ιδιώτης ως κάτοχος της ενότητας «Κοινόχρηστα». Η πόρτα γραφής: `PATCH /api/owner-properties/[id]`. */
function useOwnerCommonChargesSubject(property: OwnerProperty): CommonChargesImproveSubject {
  const { id, commonCharges } = property;
  return useMemo(
    () => ({
      charges: commonCharges,
      revision: property,
      write: (patch: CommonChargesPatch) => setOwnerListingCommonCharges(id, patch).then(commonChargesOutcomeOf),
    }),
    [id, commonCharges, property],
  );
}

/**
 * Ο ιδιώτης ως κάτοχος της ενότητας «Τοπογραφικό» (ADR-920 Β4.9). Η πόρτα: `POST /api/owner-properties/[id]/terrain`
 * — μόνο με προσωπική θεματοφυλακή και φάκελο (`ownerPropertyTerrainTarget`, οι ίδιες ερωτήσεις με την πόρτα). Η δημόσια
 * αγγελία του ιδιώτη έχει την ταυτότητα της καταχώρησης (ίδια με τον σύνδεσμο `listingDetailHref(property.id)`).
 */
export function useOwnerTerrainSubject(property: OwnerProperty): TerrainImproveSubject {
  const { id, type, dossierId, authorUserId, authorCompanyId } = property;
  return useMemo(
    () => ({
      target: ownerPropertyTerrainTarget({ id, type, dossierId, authorUserId, authorCompanyId }),
      listingId: id,
    }),
    [id, type, dossierId, authorUserId, authorCompanyId],
  );
}

/** **Η δέσμη των κατόχων** — ένας ανά ενότητα του καταχωρητή, φτιαγμένη μία φορά στη σελίδα. */
export function useOwnerImproveSubjects(property: OwnerProperty): ImproveSubjects {
  const objectiveValue = useOwnerImproveSubject(property);
  const commonCharges = useOwnerCommonChargesSubject(property);
  const terrain = useOwnerTerrainSubject(property);
  return useMemo(
    () => ({ objectiveValue, commonCharges, terrain }),
    [objectiveValue, commonCharges, terrain],
  );
}
