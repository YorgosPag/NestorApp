/**
 * ADR-961 Ρ5 · ADR-956 Δ19 — η γλώσσα του Reel: ποτέ γλώσσα χωρίς παρουσίαση.
 */

import { pickReelLanguage } from '../useCompanyReel';

describe('pickReelLanguage', () => {
  it('κρατά την επιλογή του χρήστη όταν υπάρχει παρουσίαση σε αυτή', () => {
    expect(pickReelLanguage(['el', 'en'], 'en', 'el')).toBe('en');
  });

  it('αγνοεί επιλογή χωρίς παρουσίαση και πέφτει στη γλώσσα της οθόνης', () => {
    expect(pickReelLanguage(['el'], 'en', 'el')).toBe('el');
  });

  it('χωρίς επιλογή: η γλώσσα της οθόνης αν υπάρχει παρουσίαση σε αυτή', () => {
    expect(pickReelLanguage(['el', 'en'], null, 'en')).toBe('en');
  });

  it('η οθόνη σε γλώσσα χωρίς παρουσίαση ⇒ η πρώτη διαθέσιμη', () => {
    expect(pickReelLanguage(['en'], null, 'el')).toBe('en');
  });

  it('καμία διαθέσιμη γλώσσα ⇒ null (ποτέ μαντεψιά)', () => {
    expect(pickReelLanguage([], 'el', 'el')).toBeNull();
  });
});
