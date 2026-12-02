/**
 * ADR-957 §3.3 + §3.4 — κωδικοί αποτυχίας απόδοσης: ένας κωδικός ανά αιτία, κάθε κωδικός μεταφράζεται.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  RENDER_FAILURE_CODES,
  missingContextCode,
  renderFailureI18nKey,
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

describe.each(['el', 'en'])('locale %s', (lang) => {
  it('κάθε κωδικός έχει μη κενή μετάφραση', () => {
    const errors = errorsOf(lang);
    for (const code of RENDER_FAILURE_CODES) {
      expect(errors[code]).toEqual(expect.any(String));
      expect(errors[code].length).toBeGreaterThan(0);
    }
  });
});
