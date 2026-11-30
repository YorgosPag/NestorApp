/**
 * 📏 **Η κλίμακα μέτρησης ενός αρχείου κάτοψης** — ο μόνος δρόμος του πελάτη (ADR-340 §3.13 · ADR-897 §3.12).
 *
 * Ο πελάτης **δεν** γράφει ποτέ το `measurementScale` στο Firestore (οι κανόνες το αρνούνται): στέλνει **εντολή** και ο
 * ΕΝΑΣ γραφέας του διακομιστή αποφασίζει. Η απάντηση ξανακρίνεται με το ίδιο σχήμα — η εμπιστοσύνη δεν δανείζεται.
 *
 * @module services/filesystem/measurement-scale.client
 * @see app/api/files/[fileId]/measurement-scale
 */

import { apiClient, apiErrorBodyOf } from '@/lib/api/enterprise-api-client';
import { FILE_CUSTODY_PARAM } from '@/lib/files/file-custody';
import {
  readFileMeasurementScale,
  type FileMeasurementScale,
  type MeasurementScaleCommand,
} from '@/lib/files/measurement-scale';
import { pdfMeasureFactsFromWire, type PdfMeasureFacts } from '@/lib/files/pdf-page-measure-facts';
import { createModuleLogger } from '@/lib/telemetry';
import type { CustodyKind } from '@/lib/workspace/custody-scope';

const logger = createModuleLogger('measurement-scale.client');

const urlOf = (fileId: string): string => `/api/files/${encodeURIComponent(fileId)}/measurement-scale`;

// ─── Τα γεγονότα της σελίδας PDF — ΕΦΕΔΡΕΙΑ (πρώτα το manifest, `MeasurementScaleSubject.pageFacts`) ─────────

/**
 * Το σχήμα και η ανάγνωσή του ζουν στο `lib/files/pdf-page-measure-facts` (ΕΝΑ, για manifest και σύρμα).
 * Ποτέ δεν πετά. `undefined` = «δεν μπόρεσα να ρωτήσω» (δίκτυο, δικαίωμα — **δεν** απομνημονεύεται)· `null` = «ρώτησα,
 * δεν είναι PDF / δεν διαβάζεται».
 */
export async function fetchPdfMeasureFacts(fileId: string, custody: CustodyKind): Promise<PdfMeasureFacts | null | undefined> {
  try {
    const body = await apiClient.get<{ readonly facts?: unknown }>(urlOf(fileId), { params: { [FILE_CUSTODY_PARAM]: custody } });
    return pdfMeasureFactsFromWire(body.facts);
  } catch (cause) {
    logger.warn('Τα γεγονότα μέτρησης δεν φορτώθηκαν', { fileId, custody, cause: String(cause) });
    return undefined;
  }
}

// ─── Η εντολή ────────────────────────────────────────────────────────────────

/** Τα σταθερά αναγνωριστικά της έκβασης — η οθόνη τα μεταφράζει (N.11). */
export type MeasurementScaleWriteResult =
  | { readonly kind: 'written'; readonly measurementScale: FileMeasurementScale | null }
  | { readonly kind: 'conflict'; readonly measurementScale: FileMeasurementScale | null }
  | { readonly kind: 'failed'; readonly reason: MeasurementScaleFailure };

/**
 * Γιατί δεν γράφτηκε. Τα τρία `background-*` / `too-many-overlays` είναι το `409 blocked` του ενορχηστρωτή (ADR-340
 * §3.13 Β): ένα υπόβαθρο ορόφου που δείχνει αυτό το αρχείο **δεν** μπορεί να ακολουθήσει, άρα δεν γράφτηκε τίποτα.
 */
export const BLOCKED_REASONS = ['background-locked', 'background-mismatch', 'too-many-overlays'] as const;
export type MeasurementScaleBlockedReason = (typeof BLOCKED_REASONS)[number];
export type MeasurementScaleFailure = 'rejected' | 'not-measurable' | 'network' | MeasurementScaleBlockedReason;

const isBlockedReason = (value: unknown): value is MeasurementScaleBlockedReason =>
  typeof value === 'string' && (BLOCKED_REASONS as readonly string[]).includes(value);

function resultOf(body: Record<string, unknown> | null): MeasurementScaleWriteResult {
  const kind = body?.kind;
  const scale = readFileMeasurementScale(body?.measurementScale);
  if (kind === 'written') return { kind: 'written', measurementScale: scale };
  if (kind === 'conflict') return { kind: 'conflict', measurementScale: scale };
  if (kind === 'rejected' || kind === 'not-measurable') return { kind: 'failed', reason: kind };
  if (kind === 'blocked' && isBlockedReason(body?.reason)) return { kind: 'failed', reason: body.reason };
  return { kind: 'failed', reason: 'network' };
}

/** Στέλνει **μία** εντολή. Ποτέ δεν πετά: η σύγκρουση (409) επιστρέφει την τρέχουσα τιμή, ώστε η οθόνη να συγχρονιστεί. */
export async function sendMeasurementScaleCommand(
  fileId: string,
  custody: CustodyKind,
  command: MeasurementScaleCommand,
): Promise<MeasurementScaleWriteResult> {
  try {
    const body = await apiClient.post<Record<string, unknown>>(urlOf(fileId), command, {
      params: { [FILE_CUSTODY_PARAM]: custody },
    });
    return resultOf(body);
  } catch (cause) {
    const refusal = apiErrorBodyOf(cause);
    if (refusal === null) logger.warn('Η κλίμακα δεν αποθηκεύτηκε', { fileId, custody, cause: String(cause) });
    return resultOf(refusal);
  }
}
