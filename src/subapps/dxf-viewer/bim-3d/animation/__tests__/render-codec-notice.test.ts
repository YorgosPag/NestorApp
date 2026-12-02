/**
 * ADR-957 §3.9 (Μ10) — η ΜΙΑ απάντηση στο «θέλει αυτός ο codec σημείωση συμβατότητας;».
 */

import { codecCompatibilityNotice } from '../render-codec-notice';

describe('codecCompatibilityNotice', () => {
  it('VP9 carries the limited-compatibility notice', () => {
    expect(codecCompatibilityNotice('vp9')).toBe('vp9-limited');
  });

  it('H.264 carries NO notice', () => {
    expect(codecCompatibilityNotice('h264')).toBeNull();
  });

  it('an unknown codec (legacy job) carries NO notice — never a guess', () => {
    expect(codecCompatibilityNotice(null)).toBeNull();
  });
});
