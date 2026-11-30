/**
 * =============================================================================
 * PATCH `calibration` · `uncalibrate` — η βαθμονόμηση του viewer ως ΜΙΑ πράξη (ADR-929 Φ5.2γ · §6.24 · ADR-340 §3.13 Β)
 * =============================================================================
 *
 * Ο route **δεν αποφασίζει τίποτα**: επικυρώνει το σύρμα και καλεί τον ΕΝΑ ενορχηστρωτή κλίμακας
 * (`applyPlacementScale`), που γράφει θέση + βαθμονόμηση + overlays + κλίμακα αρχείου + ακολουθία στην ίδια συναλλαγή.
 * Ως τη Φάση 2 ήταν δύο βήματα (θέση, μετά δήλωση): μια αποτυχία στο δεύτερο άφηνε μετρικό ισχυρισμό χωρίς κλίμακα.
 *
 * | αποτέλεσμα | απάντηση |
 * |---|---|
 * | γράφτηκε | `200 { background, remap, fileScale }` |
 * | άλλη θέση στον server · κλειδωμένο · ξένο | ίδια με πριν (`409 CALIBRATION_STALE` · `409` · `404`), από το κοινό σύνορο σφαλμάτων |
 * | η κλίμακα του αρχείου άλλαξε στο μεταξύ (αναίρεση) | `409 FILE_SCALE_CONFLICT` — η αναίρεση **δεν** σβήνει ξένη δήλωση |
 * | σημείο εκτός σχεδίου | `422 CALIBRATION_NOT_MEASURABLE` |
 * | άλλο υπόβαθρο κλειδωμένο / άλλης αναλογίας · πάρα πολλά overlays | `409 FILE_SCALE_BLOCKED` + λόγος |
 *
 * @module app/api/floorplan-backgrounds/_calibration-patch
 */

import 'server-only';

import { NextResponse } from 'next/server';
import { z } from 'zod';

import type { AuthContext } from '@/lib/auth';
import { FILE_SCALE_BLOCKED_CODE, FILE_SCALE_CONFLICT_CODE } from '@/config/versioning-config';
import { logAuditEvent } from '@/lib/auth/audit';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { isFiniteNumber } from '@/lib/type-guards';
import { pageScaleInputSchema } from '@/lib/files/measurement-scale';
import { applyPlacementScale, type ApplyPlacementScaleOutcome } from '@/server/files/drawing-scale.server';
import type { DrawingScaleOrigin } from '@/server/files/drawing-scale-origin';
import { FloorplanBackgroundService } from '@/services/floorplan-background/floorplan-background.service';
import { isCalibrationData } from '@/subapps/dxf-viewer/floorplan-background/geometry/calibration-record-guard';
import type { BackgroundTransform } from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import { backgroundNotFoundResponse } from './_background-error-response';

export type CalibrationPatchKind = 'calibration' | 'uncalibrate';

export function isBackgroundTransform(v: unknown): v is BackgroundTransform {
  if (!v || typeof v !== 'object') return false;
  const t = v as BackgroundTransform;
  return isFiniteNumber(t.translateX) && isFiniteNumber(t.translateY)
    && isFiniteNumber(t.scaleX) && isFiniteNumber(t.scaleY) && isFiniteNumber(t.rotation);
}

/** Η κλίμακα του αρχείου πριν τη βαθμονόμηση που αναιρείται — το σύρμα επικυρώνεται από το ΙΔΙΟ σχήμα με τον γραφέα. */
const restoreSchema = z.object({
  expectedRevision: z.number().int().min(0),
  restore: pageScaleInputSchema.nullable(),
}).strict();

/** Το σύρμα → η αφετηρία του ενορχηστρωτή, ή το μήνυμα άρνησης. */
export function parseCalibrationPatch(kind: CalibrationPatchKind, id: string, body: object): DrawingScaleOrigin | string {
  const { oldTransform, newTransform, calibration, fileScale } = body as Record<string, unknown>;
  if (!isBackgroundTransform(oldTransform)) return 'Invalid oldTransform';
  if (!isBackgroundTransform(newTransform)) return 'Invalid newTransform';
  if (kind === 'calibration') {
    return isCalibrationData(calibration) ? { backgroundId: id, oldTransform, newTransform, calibration } : 'Invalid calibration data';
  }
  const parsed = restoreSchema.safeParse(fileScale);
  if (!parsed.success) return 'Invalid fileScale';
  return { backgroundId: id, oldTransform, newTransform, calibration: null, restore: { expectedRevision: parsed.data.expectedRevision, page: parsed.data.restore } };
}

const AUDIT_REASON: Readonly<Record<CalibrationPatchKind, string>> = {
  calibration: 'Background calibration + overlay remap + file scale, one transaction (ADR-340 §3.13 Β)',
  uncalibrate: 'Background calibration undone + file scale restored, one transaction (ADR-929 §6.24 · ADR-340 §3.13 Β)',
};

function refusal(id: string, outcome: Exclude<ApplyPlacementScaleOutcome, { kind: 'written' }>): NextResponse {
  switch (outcome.kind) {
    case 'not-found': return backgroundNotFoundResponse(id);
    case 'conflict':
      return NextResponse.json({ error: 'File scale changed meanwhile', code: FILE_SCALE_CONFLICT_CODE, fileScale: outcome.measurementScale }, { status: 409 });
    case 'blocked': return NextResponse.json({ error: 'File scale cannot follow', code: FILE_SCALE_BLOCKED_CODE, reason: outcome.reason }, { status: 409 });
    case 'not-measurable': return NextResponse.json({ error: 'Calibration is not a measurement of the drawing', code: 'CALIBRATION_NOT_MEASURABLE' }, { status: 422 });
    case 'rejected': return NextResponse.json({ error: 'File scale rejected', code: 'FILE_SCALE_REJECTED', reason: outcome.reason }, { status: 422 });
  }
}

/** Η πράξη — τα σφάλματα της αφετηρίας (ξένο · κλειδωμένο · άλλη θέση) πετιούνται προς το κοινό σύνορο του route. */
export async function patchCalibration(ctx: AuthContext, kind: CalibrationPatchKind, origin: DrawingScaleOrigin): Promise<NextResponse> {
  const id = origin.backgroundId;
  const outcome = await applyPlacementScale(getAdminFirestore(), { companyId: ctx.companyId, uid: ctx.uid, origin });
  if (outcome.kind !== 'written') return refusal(id, outcome);
  await logAuditEvent(ctx, 'data_updated', id, 'api', {
    metadata: { path: `/api/floorplan-backgrounds/${id} (PATCH ${kind})`, reason: AUDIT_REASON[kind] },
  });
  const background = await FloorplanBackgroundService.getById(id, ctx.companyId);
  const { overlaysRemapped, overlaysSkipped } = outcome.followed;
  return NextResponse.json({ background, remap: { overlaysRemapped, overlaysSkipped }, fileScale: outcome.measurementScale });
}
