'use client';

/**
 * @fileoverview 📐 **Τα γεγονότα μέτρησης μιας σελίδας PDF** — μέγεθος + ενσωματωμένη κλίμακα, μία κλήση ανά αρχείο ανά
 * συνεδρία (ADR-340 §3.13).
 * @related services/filesystem/measurement-scale.client · listings/capture-spots/use-capture-facts (ίδιο σχήμα μνήμης)
 * @module components/shared/files/media/calibration/use-pdf-measure-facts
 *
 * 🔑 **Πρώτα το manifest** (ADR-922 §3.13): ο καλών περνά τα γεγονότα που ήρθαν με το έγγραφο (`subject.pageFacts`) και
 *   τότε **καμία** κλήση δικτύου. Το GET είναι εφεδρεία για αρχείο χωρίς τρέχον manifest (π.χ. θεατής γραφείου).
 * 🔑 Μνήμη σε επίπεδο module, κλειδί `διαμέρισμα:αρχείο`: τα bytes ενός id δεν αλλάζουν ποτέ (νέα έκδοση = νέο id).
 *   Η **αποτυχία δεν** απομνημονεύεται — ένα πεσμένο δίκτυο δεν γίνεται μόνιμο «δεν ξέρω».
 */

import { useAsyncData } from '@/hooks/useAsyncData';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import type { PdfMeasureFacts } from '@/lib/files/pdf-page-measure-facts';
import { fetchPdfMeasureFacts } from '@/services/filesystem/measurement-scale.client';

const remembered = new Map<string, PdfMeasureFacts | null>();

const keyOf = (fileId: string, custody: CustodyKind): string => `${custody}:${fileId}`;

interface KeyedFacts {
  readonly key: string;
  readonly value: PdfMeasureFacts | null;
}

async function loadFacts(fileId: string, custody: CustodyKind): Promise<PdfMeasureFacts | null> {
  const key = keyOf(fileId, custody);
  if (remembered.has(key)) return remembered.get(key) ?? null;
  const value = await fetchPdfMeasureFacts(fileId, custody);
  if (value === undefined) return null;
  remembered.set(key, value);
  return value;
}

/**
 * `null` ⇒ δεν ζητήθηκε, δεν έφτασε ακόμη, ή δεν είναι PDF — η βαθμονόμηση δύο σημείων δουλεύει πάντα.
 * @param manifest — τα γεγονότα από το manifest της εικόνας δημοσίευσης· όταν υπάρχουν, κερδίζουν και το GET δεν γίνεται.
 */
export function usePdfMeasureFacts(
  fileId: string | null,
  custody: CustodyKind,
  needed: boolean,
  manifest: PdfMeasureFacts | null = null,
): PdfMeasureFacts | null {
  const key = fileId === null ? null : keyOf(fileId, custody);
  const known = key !== null && remembered.has(key);
  const lookup = useAsyncData<KeyedFacts>({
    fetcher: async () => (fileId === null || key === null ? { key: '', value: null } : { key, value: await loadFacts(fileId, custody) }),
    deps: [key],
    enabled: needed && manifest === null && key !== null && !known,
  });
  if (manifest !== null) return manifest;
  if (key === null) return null;
  if (known) return remembered.get(key) ?? null;
  return lookup.data?.key === key ? lookup.data.value : null;
}
