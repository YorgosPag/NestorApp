/**
 * ADR-366 C.1.c · ADR-957 §3.3 — why a render job failed, as a CODE the UI translates.
 *
 * The queue stores the code in `errorMessage`; the panel and the toast resolve it through
 * `animation.queue.error.<code>` (bim3d namespace). A raw browser message never reaches the user —
 * it goes to the log. Values persisted before this change (raw text) resolve to `unknown`.
 */

import { VIDEO_ENCODING } from '@/config/media-constants';
import { isVideoEncodingError, VIDEO_ENCODING_ERROR_CODES } from '@/lib/media/video-encoding';
import { formatFileSize } from '@/utils/file-validation';

export const RENDER_FAILURE_CODES = [
  // ADR-957 §3.4 — ήταν ΕΝΑΣ κωδικός (`context-missing`) για τρεις αιτίες.
  'viewport-missing',
  'company-missing',
  'project-missing',
  'no-waypoints',
  'no-frames',
  ...VIDEO_ENCODING_ERROR_CODES,
  // ADR-957 §3.7 — η έξοδος δεν χωρά στο ταβάνι του βίντεο έργου (κρίνεται ΠΡΙΝ την απόδοση και ξανά μετά).
  'output-too-large',
  // ADR-957 §3.7 — η απόδοση έγινε, αλλά δεν έγινε αρχείο του έργου (δίκτυο · κανόνες · εγγραφή).
  'upload-failed',
  'unknown',
] as const;

export type RenderFailureCode = (typeof RENDER_FAILURE_CODES)[number];

export function isRenderFailureCode(value: string): value is RenderFailureCode {
  return (RENDER_FAILURE_CODES as ReadonlyArray<string>).includes(value);
}

export type MissingContextCode = Extract<RenderFailureCode, 'viewport-missing' | 'company-missing' | 'project-missing'>;

/**
 * Ποιο κομμάτι του πλαισίου λείπει, όταν **κάτι** λείπει (ADR-957 §3.4). Σειρά = σειρά διόρθωσης:
 * χωρίς προβολή 3D δεν έχει νόημα να ρωτήσεις για έργο· ό,τι απομένει είναι το έργο.
 */
export function missingContextCode(hasViewport: boolean, hasCompany: boolean): MissingContextCode {
  if (!hasViewport) return 'viewport-missing';
  if (!hasCompany) return 'company-missing';
  return 'project-missing';
}

export type RenderPublishFailureCode = Extract<RenderFailureCode, 'output-too-large' | 'upload-failed'>;

/** ADR-957 §3.7 — η απόδοση δεν έγινε αρχείο του έργου, με τον κωδικό της (όχι `unknown`). */
export class RenderPublishError extends Error {
  readonly code: RenderPublishFailureCode;

  constructor(code: RenderPublishFailureCode, options?: { cause?: unknown }) {
    super(code, options);
    this.name = 'RenderPublishError';
    this.code = code;
  }
}

/** Typed failures (encoder · publish) keep their code; anything else is `unknown`. */
export function toRenderFailureCode(err: unknown): RenderFailureCode {
  if (isVideoEncodingError(err)) return err.code;
  if (err instanceof RenderPublishError) return err.code;
  return 'unknown';
}

/** i18n key (bim3d namespace) for a stored failure value. */
export function renderFailureI18nKey(stored: string | null | undefined): `animation.queue.error.${RenderFailureCode}` {
  const code: RenderFailureCode = stored && isRenderFailureCode(stored) ? stored : 'unknown';
  return `animation.queue.error.${code}`;
}

/**
 * Οι παράμετροι ICU των μηνυμάτων αποτυχίας (ADR-957 §3.7) — **ένα** σημείο, ώστε το όριο να μη γραφτεί
 * ποτέ ως αριθμός μέσα σε locale. Όποιος μεταφράζει `renderFailureI18nKey` περνά και αυτές.
 */
export function renderFailureI18nParams(locale: string): { readonly limit: string } {
  return { limit: formatFileSize(VIDEO_ENCODING.projectVideoMaxBytes, locale) };
}
