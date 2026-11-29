import { API_ROUTES } from '@/config/domain-constants';
import { apiClient } from '@/lib/api/enterprise-api-client';
import { createModuleLogger } from '@/lib/telemetry';
import { getErrorMessage } from '@/lib/error-utils';

const logger = createModuleLogger('FloorplanProcessingGateway');

interface FloorplanProcessInput {
  fileId: string;
  forceReprocess: boolean;
}

export interface FloorplanProcessResult {
  success: true;
  fileId: string;
  fileType: 'dxf' | 'pdf';
  processedAt: string;
  stats?: {
    entityCount: number;
    layerCount: number;
    parseTimeMs: number;
  };
  /** ADR-635 Φ3 — Revit-style import warnings (skipped/failed/clamped entities). */
  warnings?: string[];
}

export interface FloorplanProcessInProgressResult {
  success: true;
  status: 'in_progress';
  fileId: string;
}

export type FloorplanProcessOutcome = FloorplanProcessResult | FloorplanProcessInProgressResult;

export function isInProgress(r: FloorplanProcessOutcome): r is FloorplanProcessInProgressResult {
  return 'status' in r && r.status === 'in_progress';
}

export async function processFloorplanWithPolicy(
  input: FloorplanProcessInput,
): Promise<FloorplanProcessOutcome> {
  return apiClient.post<FloorplanProcessOutcome>(API_ROUTES.FLOORPLANS.PROCESS, input);
}

/**
 * **Ζήτα την επεξεργασία ΤΩΡΑ** — αμέσως μετά το ανέβασμα του πρωτοτύπου (ADR-922 §3.10 · ADR-202).
 *
 * Μοντέλο Autodesk APS: ανέβασμα πρωτοτύπου → η εφαρμογή **ζητά ρητά** τη μετατροπή → η κατάσταση ζει στην
 * εγγραφή (`processingStatus`). Ο hook μετά το finalize (`file-record-post-finalize-hooks`) τρέχει ΜΟΝΟ στον
 * server, άρα κάθε ανέβασμα από τον browser πρέπει να το ζητήσει μόνο του — αλλιώς η επεξεργασία περίμενε να
 * ανοίξει κάποιος την καρτέλα κατόψεων.
 *
 * Fire-and-forget: δεν μπλοκάρει το ανέβασμα. Ιδεμποτικό (κλείδωμα Firestore + `forceReprocess: false`)· το
 * `useFloorplanAutoProcess` της καρτέλας μένει δίχτυ ασφαλείας. Η μόνιμη άρνηση (422 `NOT_DXF_PAYLOAD`) απλώς
 * καταγράφεται.
 */
export function requestFloorplanProcessing(fileId: string): void {
  processFloorplanWithPolicy({ fileId, forceReprocess: false })
    .then((outcome) => logger.info(
      isInProgress(outcome) ? 'Floorplan processing already in progress' : 'Floorplan processing completed',
      { fileId },
    ))
    .catch((err: unknown) => logger.warn('Floorplan processing request failed', { fileId, error: getErrorMessage(err) }));
}
