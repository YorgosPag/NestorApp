'use client';

/**
 * @fileoverview **Η προεπισκόπηση ενός ακινήτου στον browser** — κρυφή μνήμη συνεδρίας, ένα αίτημα ανά ταυτότητα,
 *   προφόρτωση με την **πρόθεση** (πριν ανοίξει η κάρτα).
 * @related `lib/properties/property-preview-request.ts` · `app/api/property-preview/route.ts` ·
 *   `components/ui/floating/HoverPreview.tsx` (`onIntent`)
 * @module hooks/properties/usePropertyPreview
 *
 * 🏆 **Πρακτική Wikipedia Page Previews**: η απάντηση ζητιέται **όσο μετρά η αναμονή** του hover και κρατιέται για όλη
 *   τη συνεδρία — δεύτερο hover στο ίδιο ακίνητο (σε άλλη γραμμή) = **καμία** κλήση. Κρυφή μνήμη από το SSoT
 *   `createStaleCache` (ADR-300), όχι δεύτερος μηχανισμός.
 * 🚀 **Και η εικόνα, όχι μόνο τα δεδομένα**: μόλις έρθει η απάντηση, το εξώφυλλο αποκωδικοποιείται (`decode()`) με το
 *   ΙΔΙΟ `srcset`/`sizes` που θα ζητήσει η κάρτα — ο browser διαλέγει το ίδιο παράγωγο, άρα στο άνοιγμα είναι έτοιμο.
 * 🔴 **Τρεις καταστάσεις, ποτέ σιωπή** (πρότυπο `usePropertyPhotos`): η αποτυχία γράφεται στο log και η κάρτα τη λέει.
 * 🚀 **Μαζικά, όπως το DataLoader** (ADR-958 §3.4): όσα ακίνητα ζητιούνται μέσα στο ίδιο σύντομο παράθυρο (π.χ. οι
 *   κεφαλίδες ομάδων που πλησιάζουν την οθόνη) φεύγουν σε **ΕΝΑ** αίτημα (`createKeyBatcher`, ≤ 24 ταυτότητες) — αλλιώς
 *   20 ομάδες = 20 αιτήματα σε διαδρομή με όριο 60/λεπτό. Η κάρτα hover και η κεφαλίδα μοιράζονται την ίδια μνήμη.
 */

import { useEffect, useState } from 'react';

import { apiClient } from '@/lib/api/enterprise-api-client';
import { createKeyBatcher } from '@/lib/async/create-key-batcher';
import {
  PROPERTY_PREVIEW_MAX_IDS,
  propertyPreviewsPath,
  type PropertyPreview,
  type PropertyPreviewsResponse,
} from '@/lib/properties/property-preview-request';
import { createStaleCache } from '@/lib/stale-cache';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('usePropertyPreview');

/** Πόσο πλατιά αποδίδεται το εξώφυλλο της κάρτας — **ίδια** τιμή στην προφόρτωση και στο `<img>`. */
export const PROPERTY_PREVIEW_IMAGE_SIZES = '20rem';

export type PropertyPreviewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly preview: PropertyPreview }
  | { readonly kind: 'failed' };

const LOADING: PropertyPreviewState = { kind: 'loading' };
const FAILED: PropertyPreviewState = { kind: 'failed' };

const cache = createStaleCache<PropertyPreview>('property-preview');
/** Ένα αίτημα ανά ταυτότητα: πρόθεση + άνοιγμα + δεύτερη γραμμή του ίδιου ακινήτου μοιράζονται την ίδια υπόσχεση. */
const inflight = new Map<string, Promise<PropertyPreview>>();

/** Πόσο περιμένει μια παρτίδα για συντρόφους: ~ένα καρέ — αρκετό για τις κεφαλίδες της ίδιας κύλισης, αόρατο στο μάτι. */
const BATCH_WINDOW_MS = 16;

const batcher = createKeyBatcher<PropertyPreview>({
  fetchBatch: (propertyIds) =>
    apiClient.get<PropertyPreviewsResponse>(propertyPreviewsPath(propertyIds)).then((body) => body.previews),
  maxBatch: PROPERTY_PREVIEW_MAX_IDS,
  windowMs: BATCH_WINDOW_MS,
});

/** Αποκωδικοποίηση του εξωφύλλου πριν το ζητήσει η κάρτα. Αποτυχία εδώ δεν είναι σφάλμα — η κάρτα θα το ξαναζητήσει. */
function warmCover(preview: PropertyPreview): void {
  if (preview.cover.kind !== 'photo' || typeof Image === 'undefined') return;
  const image = new Image();
  image.sizes = PROPERTY_PREVIEW_IMAGE_SIZES;
  if (preview.cover.srcSet !== null) image.srcset = preview.cover.srcSet;
  image.src = preview.cover.src;
  image.decode().catch(() => undefined);
}

function loadPropertyPreview(propertyId: string): Promise<PropertyPreview> {
  const cached = cache.get(propertyId);
  if (cached !== null) return Promise.resolve(cached);
  const pending = inflight.get(propertyId);
  if (pending !== undefined) return pending;

  const request = batcher
    .load(propertyId)
    .then((preview) => {
      cache.set(preview, propertyId);
      return preview;
    })
    .catch((cause: unknown) => {
      logger.warn('Η προεπισκόπηση του ακινήτου δεν φορτώθηκε', {
        data: { propertyId },
        error: cause instanceof Error ? cause.message : String(cause),
      });
      throw cause;
    })
    .finally(() => {
      inflight.delete(propertyId);
    });
  inflight.set(propertyId, request);
  return request;
}

/** **Η πρόθεση** — ζήτα τώρα, ώστε η κάρτα να ανοίξει γεμάτη. Η αποτυχία έχει ήδη γραφτεί· η κάρτα θα την πει. */
export function prefetchPropertyPreview(propertyId: string): void {
  // Το εξώφυλλο της ΚΑΡΤΑΣ ζεσταίνεται μόνο με την πρόθεση hover — όχι σε κάθε φόρτωση: η κεφαλίδα ομάδας ζητά τα ίδια
  // δεδομένα αλλά μικρότερο παράγωγο, και δεν πρέπει να κατεβάζει και το μεγάλο για κάρτα που ίσως δεν ανοίξει.
  loadPropertyPreview(propertyId).then(warmCover, () => undefined);
}

/** Η κατάσταση της προεπισκόπησης — `ready` αμέσως αν η συνεδρία την έχει ήδη. */
export function usePropertyPreview(propertyId: string): PropertyPreviewState {
  const [state, setState] = useState<PropertyPreviewState>(() => {
    const cached = cache.get(propertyId);
    return cached === null ? LOADING : { kind: 'ready', preview: cached };
  });

  useEffect(() => {
    let current = true;
    const cached = cache.get(propertyId);
    if (cached !== null) {
      setState({ kind: 'ready', preview: cached });
      return undefined;
    }
    setState(LOADING);
    loadPropertyPreview(propertyId).then(
      (preview) => {
        if (current) setState({ kind: 'ready', preview });
      },
      () => {
        if (current) setState(FAILED);
      },
    );
    return () => {
      current = false;
    };
  }, [propertyId]);

  return state;
}
