/**
 * ADR-957 §3.3 + §3.4 — κωδικοί αποτυχίας απόδοσης: ένας κωδικός ανά αιτία, κάθε κωδικός μεταφράζεται.
 */

import * as fs from 'fs';
import * as path from 'path';
import { VIDEO_ENCODING } from '@/config/media-constants';
import { VideoEncodingError } from '@/lib/media/video-encoding';
import {
  RENDER_FAILURE_CODES,
  RenderPublishError,
  missingContextCode,
  renderFailureI18nKey,
  renderFailureI18nParams,
  toRenderFailureCode,
} from '../render-failure';

const LOCALES = path.resolve(__dirname, '../../../../../i18n/locales');
const errorsOf = (lang: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.join(LOCALES, lang, 'bim3d.json'), 'utf8')).animation.queue.error;

describe('missingContextCode — ΤΙ λείπει, με σειρά διόρθωσης', () => {
  it('χωρίς προβολή 3D ⇒ viewport-missing (πριν από όλα)', () => {
    expect(missingContextCode(false, false)).toBe('viewport-missing');
    expect(missingContextCode(false, true)).toBe('viewport-missing');
  });

  it('με προβολή, χωρίς εταιρεία ⇒ company-missing', () => {
    expect(missingContextCode(true, false)).toBe('company-missing');
  });

  it('με προβολή και εταιρεία ⇒ ό,τι λείπει είναι το έργο', () => {
    expect(missingContextCode(true, true)).toBe('project-missing');
  });
});

describe('renderFailureI18nKey', () => {
  it('ο παλιός ενιαίος κωδικός δεν υπάρχει πια ⇒ unknown', () => {
    expect(renderFailureI18nKey('context-missing')).toBe('animation.queue.error.unknown');
  });

  it('γνωστός κωδικός ⇒ το δικό του κλειδί', () => {
    expect(renderFailureI18nKey('project-missing')).toBe('animation.queue.error.project-missing');
  });
});

describe('toRenderFailureCode — ADR-957 §3.7', () => {
  it('αποτυχία δημοσίευσης κρατά τον ΔΙΚΟ της κωδικό, όχι unknown', () => {
    expect(toRenderFailureCode(new RenderPublishError('upload-failed', { cause: new Error('net') }))).toBe('upload-failed');
    expect(toRenderFailureCode(new RenderPublishError('output-too-large'))).toBe('output-too-large');
  });

  it('σφάλμα κωδικοποιητή κρατά τον κωδικό του · οτιδήποτε άλλο ⇒ unknown', () => {
    expect(toRenderFailureCode(new VideoEncodingError('encoder-stalled'))).toBe('encoder-stalled');
    expect(toRenderFailureCode(new Error('x'))).toBe('unknown');
  });

  it('το όριο του μηνύματος βγαίνει από τη σταθερά, όχι από το locale', () => {
    expect(VIDEO_ENCODING.projectVideoMaxBytes).toBe(2 * 1024 ** 3);
    expect(renderFailureI18nParams('el').limit).toBe('2 GB');
  });
});

describe.each(['el', 'en'])('locale %s', (lang) => {
  it('κάθε κωδικός έχει μη κενή μετάφραση', () => {
    const errors = errorsOf(lang);
    for (const code of RENDER_FAILURE_CODES) {
      expect(errors[code]).toEqual(expect.any(String));
      expect(errors[code].length).toBeGreaterThan(0);
    }
  });

  it('το μήνυμα «πολύ μεγάλη» παίρνει το όριο ως ICU `{limit}` — κανένας αριθμός γραμμένος στο locale', () => {
    expect(errorsOf(lang)['output-too-large']).toContain('{limit}');
    expect(errorsOf(lang)['output-too-large']).not.toMatch(/\d/);
  });
});
