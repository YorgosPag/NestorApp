/**
 * ADR-957 §3.10 — **τι λέμε στον άνθρωπο** μετά την τελική απόδοση: ένα μήνυμα ανά αποτέλεσμα του writer.
 *
 * Ως 2026-12-02 το αποτέλεσμα κατέληγε σε `console.warn` — ο χρήστης που διάλεξε «στο έργο» δεν μάθαινε ποτέ ότι η
 * εικόνα κατέβηκε στον δίσκο αντί να μπει στο έργο. Καθαρή συνάρτηση: το i18n και η ειδοποίηση ανήκουν στον καλούντα.
 */

import { RENDER_STILL } from '@/config/media-constants';
import { formatFileSize } from '@/utils/file-validation';
import type { RenderOutputResult } from './render-output-writer';
import type { FinalRenderFailure } from './final-render-session';

export type RenderCompletionKey =
  | 'render.completion.savedDisk'
  | 'render.completion.savedProject'
  | 'render.completion.savedBoth'
  | 'render.completion.companyMissing'
  | 'render.completion.outputTooLarge'
  | 'render.completion.uploadError'
  | 'render.completion.exportFailed'
  | 'render.completion.renderFailed'
  | 'render.completion.gpuContextLost'
  | 'render.completion.resolutionUnsupported';

/**
 * ADR-366 §B.4 — το αποτέλεσμα ΟΛΗΣ της τελικής απόδοσης: ό,τι λέει ο writer, ή ότι ο path tracer
 * δεν μπόρεσε καν να αποδώσει (τότε δεν υπάρχει εικόνα και ο writer δεν τρέχει ποτέ).
 */
export type FinalRenderOutcome =
  | RenderOutputResult
  | { readonly kind: 'render-failed'; readonly reason: FinalRenderFailure };

/**
 * Η αιτία που ο άνθρωπος **μπορεί να διορθώσει** παίρνει δικό της μήνυμα (μικρότερη ανάλυση· λιγότερο φορτωμένη GPU).
 * Οι υπόλοιπες είναι εσωτερικές: λέγονται γενικά, και η αιτία μένει στο log της συνεδρίας.
 */
const RENDER_FAILURE_KEY: Record<FinalRenderFailure, RenderCompletionKey> = {
  'gpu-context-lost': 'render.completion.gpuContextLost',
  'resolution-unsupported': 'render.completion.resolutionUnsupported',
  'camera-unsupported': 'render.completion.renderFailed',
  'scene-load-failed': 'render.completion.renderFailed',
  'render-error': 'render.completion.renderFailed',
};

export interface RenderOutputNotice {
  readonly level: 'success' | 'error';
  /** Κλειδί του namespace `bim3d`. */
  readonly key: RenderCompletionKey;
  readonly params?: { readonly limit: string };
}

/** `null` = δεν ζητήθηκε τίποτα (καμία επιλογή αποθήκευσης) ⇒ σιωπή. */
export function renderOutputNotice(result: FinalRenderOutcome, locale: string): RenderOutputNotice | null {
  if (result.kind === 'render-failed') return { level: 'error', key: RENDER_FAILURE_KEY[result.reason] };
  if (result.kind === 'export-failed') return { level: 'error', key: 'render.completion.exportFailed' };

  switch (result.project) {
    case 'saved':
      return { level: 'success', key: result.savedDisk ? 'render.completion.savedBoth' : 'render.completion.savedProject' };
    case 'not-requested':
      return result.savedDisk ? { level: 'success', key: 'render.completion.savedDisk' } : null;
    case 'company-missing':
      return { level: 'error', key: 'render.completion.companyMissing' };
    case 'output-too-large':
      return {
        level: 'error',
        key: 'render.completion.outputTooLarge',
        params: { limit: formatFileSize(RENDER_STILL.projectStillMaxBytes, locale) },
      };
    case 'upload-failed':
      return { level: 'error', key: 'render.completion.uploadError' };
  }
}
