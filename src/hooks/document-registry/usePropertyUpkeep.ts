'use client';

/**
 * @fileoverview ADR-915 §36 — **η ενότητα «Μόνιμες υποχρεώσεις» ενός ακινήτου**, για την καρτέλα του: φόρτωση μετά την
 *   ταυτότητα, και ανανέωση **στο παρασκήνιο** μετά από απόφαση.
 * @related useDocumentRegistry.ts (το ιδίωμα stale-while-revalidate) · useUpkeepDeclaration.ts (η αποστολή — ΙΔΙΑ) ·
 *   services/document-registry/document-registry.client.ts (`fetchPropertyUpkeep`)
 * @module hooks/document-registry/usePropertyUpkeep
 *
 * 🔑 **Κανένας υπολογισμός**: πρόταση, απόφαση **και** «μπορώ να αποφασίσω;» (§37) έρχονται έτοιμα από τον διακομιστή.
 * 🔑 **Ανανέωση χωρίς «φορτώνει»**: μετά την απόφαση τα στοιχεία μένουν ορατά μέχρι να έρθουν τα νέα (το `reload` του
 *    `useIdentityGatedResource` θα έσβηνε την ενότητα). Η νεότερη απάντηση είναι **δεμένη** στη φόρτωση πάνω στην οποία
 *    ήρθε: αλλαγή ακινήτου ⇒ ποτέ τα στοιχεία του προηγούμενου.
 */

import { useCallback, useState } from 'react';

import { useIdentityGatedResource } from '@/hooks/useIdentityGatedResource';
import type { OwnerDirectIssuanceReading } from '@/lib/document-validity/issuance-owner-direct-request';
import type { UpkeepItem } from '@/lib/document-validity/property-upkeep';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { fetchPropertyUpkeep, type PropertyUpkeepLoad, type PropertyUpkeepReady } from '@/services/document-registry/document-registry.client';

/** Λύθηκε η ταυτότητα και δεν υπάρχει κανείς ⇒ καμία ενότητα (η καρτέλα ούτως ή άλλως δεν φαίνεται). */
const NOBODY: PropertyUpkeepLoad = { kind: 'unavailable' };

export type PropertyUpkeepView =
  | { readonly state: 'loading' }
  | { readonly state: 'unavailable' }
  | { readonly state: 'failed' }
  | {
    readonly state: 'ready';
    readonly items: readonly UpkeepItem[];
    readonly canDecide: boolean;
    readonly assignment: CustodyKind;
    /** ADR-945 §8.4 Φ3α — οι απευθείας αναθέσεις του ιδιώτη· ανανεώνονται μαζί με τα στοιχεία. */
    readonly directIssuance: OwnerDirectIssuanceReading;
  };

export interface PropertyUpkeepApi {
  readonly view: PropertyUpkeepView;
  /** Ξαναδιάβασμα στο παρασκήνιο — το δίνει η σελίδα στο `useUpkeepDeclaration`. */
  readonly revalidate: () => Promise<void>;
}

/** Η νεότερη ανάγνωση, **δεμένη** στη φόρτωση πάνω στην οποία ήρθε (αλλαγή ακινήτου ⇒ ποτέ τα παλιά). */
interface Fresher {
  readonly base: PropertyUpkeepLoad;
  readonly next: Pick<PropertyUpkeepReady, 'items' | 'directIssuance'>;
}

function viewOf(loaded: PropertyUpkeepLoad | null, fresher: Fresher | null): PropertyUpkeepView {
  if (loaded === null) return { state: 'loading' };
  if (loaded.kind !== 'ready') return { state: loaded.kind };
  const { items, directIssuance } = fresher !== null && fresher.base === loaded ? fresher.next : loaded;
  return { state: 'ready', items, canDecide: loaded.canDecide, assignment: loaded.assignment, directIssuance };
}

export function usePropertyUpkeep(propertyId: string): PropertyUpkeepApi {
  const fetcher = useCallback(() => fetchPropertyUpkeep(propertyId), [propertyId]);
  const { value: loaded } = useIdentityGatedResource<PropertyUpkeepLoad>(fetcher, NOBODY);
  const [fresher, setFresher] = useState<Fresher | null>(null);

  const revalidate = useCallback(async (): Promise<void> => {
    if (loaded === null || loaded.kind !== 'ready') return;
    const next = await fetcher();
    // Αποτυχημένη ανανέωση ⇒ κρατά τα προηγούμενα (ποτέ κενή ενότητα από βλάβη δικτύου).
    if (next.kind === 'ready') setFresher({ base: loaded, next: { items: next.items, directIssuance: next.directIssuance } });
  }, [fetcher, loaded]);

  return { view: viewOf(loaded, fresher), revalidate };
}
