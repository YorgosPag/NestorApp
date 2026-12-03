/**
 * ADR-957 §3.10 — κάθε αποτέλεσμα της τελικής απόδοσης λέει στον άνθρωπο ΤΙ έγινε (ήταν `console.warn`).
 *
 * Μεταλλάξεις που πρέπει να πιάσει: αποτυχία που ανακοινώνεται ως επιτυχία · «αποθηκεύτηκε στο έργο» ενώ κατέβηκε
 * μόνο στον δίσκο · κλειδί που δεν υπάρχει στα locales (el ΚΑΙ en) · όριο γραμμένο ως αριθμός αντί για παράμετρο.
 */

import el from '@/i18n/locales/el/bim3d.json';
import en from '@/i18n/locales/en/bim3d.json';
import type { ProjectSaveState, RenderOutputResult } from '../render-output-writer';
import { renderOutputNotice } from '../render-output-notice';

const written = (project: ProjectSaveState, savedDisk: boolean): RenderOutputResult => ({ kind: 'written', savedDisk, project });

describe('renderOutputNotice', () => {
  it.each([
    [written('saved', false), 'success', 'render.completion.savedProject'],
    [written('saved', true), 'success', 'render.completion.savedBoth'],
    [written('not-requested', true), 'success', 'render.completion.savedDisk'],
    [written('company-missing', true), 'error', 'render.completion.companyMissing'],
    [written('output-too-large', true), 'error', 'render.completion.outputTooLarge'],
    [written('upload-failed', true), 'error', 'render.completion.uploadError'],
    [{ kind: 'export-failed' } as const, 'error', 'render.completion.exportFailed'],
    // ADR-366 §B.4 — ο path tracer δεν απέδωσε (ήταν σιωπηλό ⇒ πρόοδος κολλημένη στο 0/N).
    [{ kind: 'render-failed' } as const, 'error', 'render.completion.renderFailed'],
  ])('%j ⇒ %s · %s', (result, level, key) => {
    expect(renderOutputNotice(result, 'el')).toMatchObject({ level, key });
  });

  it('τίποτα δεν ζητήθηκε ⇒ σιωπή', () => {
    expect(renderOutputNotice(written('not-requested', false), 'el')).toBeNull();
  });

  it('🔑 το όριο φτάνει ως ΠΑΡΑΜΕΤΡΟΣ, και το μήνυμα την ζητά και στις δύο γλώσσες', () => {
    expect(renderOutputNotice(written('output-too-large', true), 'el')?.params?.limit).toMatch(/\d/);
    expect(el.render.completion.outputTooLarge).toContain('{limit}');
    expect(en.render.completion.outputTooLarge).toContain('{limit}');
  });

  it('🔑 κάθε κλειδί που μπορεί να βγει υπάρχει στα locales el ΚΑΙ en', () => {
    const keys = ['savedProject', 'savedBoth', 'savedDisk', 'companyMissing', 'outputTooLarge', 'uploadError', 'exportFailed', 'renderFailed'] as const;
    for (const key of keys) {
      expect(el.render.completion[key]).toEqual(expect.any(String));
      expect(en.render.completion[key]).toEqual(expect.any(String));
    }
  });
});
