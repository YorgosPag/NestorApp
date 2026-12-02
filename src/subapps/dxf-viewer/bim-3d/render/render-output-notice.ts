/**
 * ADR-957 §3.10 — **τι λέμε στον άνθρωπο** μετά την τελική απόδοση: ένα μήνυμα ανά αποτέλεσμα του writer.
 *
 * Ως 2026-12-02 το αποτέλεσμα κατέληγε σε `console.warn` — ο χρήστης που διάλεξε «στο έργο» δεν μάθαινε ποτέ ότι η
 * εικόνα κατέβηκε στον δίσκο αντί να μπει στο έργο. Καθαρή συνάρτηση: το i18n και η ειδοποίηση ανήκουν στον καλούντα.
 */

import { RENDER_STILL } from '@/config/media-constants';
import { formatFileSize } from '@/utils/file-validation';
import type { RenderOutputResult } from './render-output-writer';

export type RenderCompletionKey =
  | 'render.completion.savedDisk'
  | 'render.completion.savedProject'
  | 'render.completion.savedBoth'
  | 'render.completion.companyMissing'
  | 'render.completion.outputTooLarge'
  | 'render.completion.uploadError'
  | 'render.completion.exportFailed';

export interface RenderOutputNotice {
  readonly level: 'success' | 'error';
  /** Κλειδί του namespace `bim3d`. */
  readonly key: RenderCompletionKey;
  readonly params?: { readonly limit: string };
}

/** `null` = δεν ζητήθηκε τίποτα (καμία επιλογή αποθήκευσης) ⇒ σιωπή. */
export function renderOutputNotice(result: RenderOutputResult, locale: string): RenderOutputNotice | null {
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
