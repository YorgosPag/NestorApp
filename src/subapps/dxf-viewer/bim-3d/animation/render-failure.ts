/**
 * ADR-366 C.1.c · ADR-957 §3.3 — why a render job failed, as a CODE the UI translates.
 *
 * The queue stores the code in `errorMessage`; the panel and the toast resolve it through
 * `animation.queue.error.<code>` (bim3d namespace). A raw browser message never reaches the user —
 * it goes to the log. Values persisted before this change (raw text) resolve to `unknown`.
 */

import { isVideoEncodingError, VIDEO_ENCODING_ERROR_CODES } from '@/lib/media/video-encoding';

export const RENDER_FAILURE_CODES = [
  // ADR-957 §3.4 — ήταν ΕΝΑΣ κωδικός (`context-missing`) για τρεις αιτίες.
  'viewport-missing',
  'company-missing',
  'project-missing',
  'no-waypoints',
  'no-frames',
  ...VIDEO_ENCODING_ERROR_CODES,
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

/** Typed encoder failures keep their code; anything else is `unknown`. */
export function toRenderFailureCode(err: unknown): RenderFailureCode {
  return isVideoEncodingError(err) ? err.code : 'unknown';
}

/** i18n key (bim3d namespace) for a stored failure value. */
export function renderFailureI18nKey(stored: string | null | undefined): `animation.queue.error.${RenderFailureCode}` {
  const code: RenderFailureCode = stored && isRenderFailureCode(stored) ? stored : 'unknown';
  return `animation.queue.error.${code}`;
}
