/**
 * =============================================================================
 * Η ΚΛΙΜΑΚΑ ΜΕΤΡΗΣΗΣ ΕΝΟΣ ΑΡΧΕΙΟΥ ΚΑΤΟΨΗΣ (PDF · εικόνα) — ADR-340 §3.13 · ADR-897 §3.12
 * =============================================================================
 *
 * `GET  /api/files/{fileId}/measurement-scale` — τα **γεγονότα μέτρησης** της σελίδας 1 ενός PDF: φυσικό μέγεθος (για
 *   τις τυποποιημένες κλίμακες 1:50 · 1:100) και κλίμακες **δηλωμένες μέσα στο αρχείο** (ISO 32000 `/VP`→`/Measure`).
 *   Μη-PDF ⇒ `{ facts: null }`. Δεν αποθηκεύει τίποτα — η αλήθεια είναι τα bytes (ίδιο ιδίωμα με το `focal-point`).
 *   ⚠️ **ΕΦΕΔΡΕΙΑ**: ο πελάτης διαβάζει πρώτα τα ίδια γεγονότα από το manifest `publishRaster` (ADR-922 §3.13, μέθοδος
 *   PDF 3). Εδώ έρχεται μόνο όταν το manifest λείπει ή είναι παλιότερο — π.χ. ο θεατής γραφείου, που δεν ζητά εικόνα δημοσίευσης.
 * `POST /api/files/{fileId}/measurement-scale` — `{ op: 'set' | 'confirm' | 'clear', page, expectedRevision, scale? }`:
 *   ο ενορχηστρωτής κλίμακας σχεδίου (`applyDrawingScale`): CAS στο `revision` **και**, στην ΙΔΙΑ συναλλαγή, τα
 *   βαθμονομημένα υπόβαθρα ορόφου του αρχείου ακολουθούν μαζί με τα overlays τους (ADR-340 §3.13 Β). Κλειδωμένο
 *   υπόβαθρο · άλλη αναλογία · υπερβολικά πολλά overlays ⇒ `409 blocked` με τον λόγο, και **καμία** εγγραφή.
 *
 * 🔒 **Η ΙΔΙΑ ΑΛΥΣΙΔΑ ΚΑΤΟΧΗΣ ΜΕ ΤΗ ΛΗΨΗ** (`loadOwnedFileRecord` / `loadOwnedFileBytes`): εταιρεία **ή** προσωπικός
 *   φάκελος → κάτοχος → ορατότητα δοχείου / ρίζα Storage, με αυτή τη σειρά. Κάθε άρνηση είναι το ΙΔΙΟ 404.
 * 🔒 Γραφή = `dxf:files:upload` (όποιος προσθέτει αρχεία, δηλώνει και την κλίμακά τους)· ανάγνωση = `dxf:files:view`.
 * 🔁 Ιδεμπότητα: από το σύνορο (`withAuth` / `withPersonalOrOrgAuth`, CHECK 3.92) **και** από το CAS του γραφέα.
 * ⚡ GET = `heavy` (αναλύει PDF χρήστη, ίδια βαθμίδα με το `focal-point`)· POST = `STANDARD` (μία μικρή εγγραφή).
 *
 * @module app/api/files/[fileId]/measurement-scale
 */

import { NextRequest, NextResponse } from 'next/server';

import { getErrorMessage } from '@/lib/error-utils';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { measurementScaleCommandSchema } from '@/lib/files/measurement-scale';
import { withHeavyRateLimit, withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import type { PermissionId } from '@/lib/auth';
import { applyDrawingScale, type ApplyDrawingScaleOutcome } from '@/server/files/drawing-scale.server';
import type { PdfMeasureFacts } from '@/lib/files/pdf-page-measure-facts';
import { readPdfMeasureFacts } from '@/services/floorplans/pdf-measure-facts.server';

import { authorityUnavailableResponse, fileNotFoundResponse, type FileSegment } from '../../_shared/container-route-responses';
import { fileCallerUid, withFileCustodyAuth, type FileCustodyCaller } from '../../_shared/file-custody-route';
import { loadOwnedFileRecord } from '../../_shared/owned-file-bytes';
import { OWNED_FILE_VIEW_ACTION, ownedFileInsightHandler } from '../../_shared/owned-file-insight-route';

// Μεγάλο PDF κατόψεων κατεβαίνει ολόκληρο — ίδιο περιθώριο με τη λήψη.
export const maxDuration = 30;

const SCALE_WRITE_ACTION: PermissionId = 'dxf:files:upload';

const PDF_MAGIC = '%PDF-';

/** `null` = «δεν είναι PDF» — ο επεξεργαστής απλώς δεν προσφέρει τυποποιημένες/ενσωματωμένες κλίμακες. */
async function measureFactsOf(bytes: Buffer): Promise<PdfMeasureFacts | null> {
  if (bytes.subarray(0, 1024).toString('latin1').indexOf(PDF_MAGIC) < 0) return null;
  return readPdfMeasureFacts(new Uint8Array(bytes));
}

const handleGet = ownedFileInsightHandler({
  action: 'measurement-facts',
  compute: measureFactsOf,
  toBody: (facts) => ({ facts }),
});

const STATUS: Readonly<Record<Exclude<ApplyDrawingScaleOutcome['kind'], 'not-found'>, number>> = {
  written: 200,
  conflict: 409,
  blocked: 409,
  'not-measurable': 422,
  rejected: 422,
};

/** Η έκβαση ως σύρμα — το `kind` ταξιδεύει ως σταθερό αναγνωριστικό, η οθόνη το μεταφράζει (N.11). */
function toResponse(outcome: ApplyDrawingScaleOutcome): NextResponse {
  if (outcome.kind === 'not-found') return fileNotFoundResponse();
  const status = STATUS[outcome.kind];
  return NextResponse.json({ success: status === 200, ...outcome }, { status });
}

async function handlePost(request: NextRequest, caller: FileCustodyCaller, segment?: FileSegment): Promise<NextResponse> {
  const fileId = segment ? (await segment.params).fileId : undefined;
  if (!fileId) return NextResponse.json({ error: 'Missing fileId' }, { status: 400 });
  const parsed = measurementScaleCommandSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: 'invalid-command' }, { status: 400 });

  try {
    const owned = await loadOwnedFileRecord({ fileId, caller, action: 'measurement-scale', capability: SCALE_WRITE_ACTION });
    if (owned.outcome === 'unavailable') return authorityUnavailableResponse();
    if (owned.outcome === 'refused') return fileNotFoundResponse();
    const outcome = await applyDrawingScale(getAdminFirestore(), {
      custody: caller.custody,
      fileId,
      uid: fileCallerUid(caller),
      command: parsed.data,
    });
    return toResponse(outcome);
  } catch (error) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

export const GET = withHeavyRateLimit(
  withFileCustodyAuth<FileSegment>(handleGet, { permissions: OWNED_FILE_VIEW_ACTION }),
);

export const POST = withStandardRateLimit(
  withFileCustodyAuth<FileSegment>(handlePost, { permissions: SCALE_WRITE_ACTION }),
);
