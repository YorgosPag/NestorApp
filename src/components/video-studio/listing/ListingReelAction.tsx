'use client';

/**
 * @fileoverview **Το κουμπί «Δημιουργία Reel» μιας αγγελίας** — η ΜΙΑ ενέργεια που βάζουν και οι δύο σελίδες
 *   αγγελίας (ιδιώτη `OwnerPropertyHeader` · γραφείου `MandateDetailContent`, κάτω από την κάρτα), ADR-961 Φ2 · ADR-956 Δ58(1).
 * @module components/video-studio/listing/ListingReelAction
 *
 * 🔑 **Ποιος το βλέπει = ΜΙΑ κρίση**: `mayPerform(property, actor, 'createReel')` (`listing-permissions`, CHECK 3.56) —
 *    όποιος διαχειρίζεται την αγγελία, κανένας δεύτερος κανόνας (Δ55).
 * 🔑 **Το ΙΔΙΟ preset `'video'`** της κοινής κεφαλίδας, μέσα από τον ΙΔΙΟ renderer ενεργειών (`EntityHeaderActions`).
 *    Οι δύο σελίδες δεν μοιράζονται κέλυφος σελίδας· αυτό είναι απόφαση σχεδίασης σελίδων αγγελίας, εκτός ADR-961 (§4).
 * 🔑 **Τεμπέλικο στούντιο** (CHECK 3.34): το παράθυρο προσαρτάται στο ΠΡΩΤΟ κλικ· η μηχανή δεν μπαίνει στο slice
 *    των σελίδων αγγελιών.
 * ⚠️ Η ετικέτα έρχεται από τον καλώντα, στο namespace της σελίδας του.
 */

import { useMemo, useState } from 'react';

import { useAuth } from '@/auth/hooks/useAuth';
import { createEntityAction } from '@/core/entity-headers';
import { EntityHeaderActions } from '@/core/entity-headers/EntityHeaderActions';
import { custodyOf } from '@/lib/owner-property/listing-custody';
import { mayPerform } from '@/lib/owner-property/listing-permissions';
import type { OwnerProperty } from '@/types/owner-property';
import { LazyListingReelDialog } from '../video-studio-surfaces';

interface ListingReelActionProps {
  readonly property: Pick<OwnerProperty, 'id' | 'authorUserId' | 'authorCompanyId'>;
  readonly label: string;
}

export function ListingReelAction({ property, label }: ListingReelActionProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const allowed = user !== null
    && mayPerform(property, { uid: user.uid, companyId: user.companyId ?? null }, 'createReel');
  const actions = useMemo(
    () => [createEntityAction('video', label, () => { setMounted(true); setOpen(true); })],
    [label],
  );
  if (!allowed) return null;
  return (
    <>
      <EntityHeaderActions actions={actions} />
      {mounted && (
        <LazyListingReelDialog open={open} onOpenChange={setOpen} listingId={property.id}
          custody={custodyOf(property).kind} />
      )}
    </>
  );
}
