/**
 * ADR-915 §40.8 · ADR-963 §4.10 — η ΜΙΑ σύγκριση ονομάτων (σύνολα λέξεων σε λατινική μεταγραφή, υποσύνολο = ταίριασμα).
 */

import { isWordSubset, nameWordSetsAgree, nameWordsOf } from '../name-words';

describe('nameWordsOf', () => {
  it('τόνοι · κεφαλαία · τελικό σίγμα · γραφή δεν μετρούν', () => {
    expect(nameWordsOf('Γιώργος Πέας')).toEqual(nameWordsOf('ΓΙΩΡΓΟΣ ΠΕΑΣ'));
    expect(nameWordsOf('Γεώργιος Παγώνης')).toEqual(nameWordsOf('Georgios Pagonis'));
  });

  it('ενώνει μέρη, αγνοεί null και διαχωριστές', () => {
    expect([...nameWordsOf('Γιώργος', null, 'Πέας-Ιωάννου.')]).toEqual([...nameWordsOf('Γιώργος Πέας Ιωάννου')]);
    expect(nameWordsOf(null).size).toBe(0);
  });
});

describe('isWordSubset / nameWordSetsAgree', () => {
  const short = nameWordsOf('Γεώργιος Πέας');
  const long = nameWordsOf('Γεώργιος Ιωάννης Πέας');

  it('υποσύνολο ⇒ συμφωνία, ανεξάρτητα από τη σειρά ορισμάτων', () => {
    expect(isWordSubset(short, long)).toBe(true);
    expect(isWordSubset(long, short)).toBe(false);
    expect(nameWordSetsAgree(short, long)).toBe(true);
    expect(nameWordSetsAgree(long, short)).toBe(true);
  });

  it('άλλος άνθρωπος ⇒ καμία συμφωνία', () => {
    expect(nameWordSetsAgree(nameWordsOf('Αλέξανδρος Μαυρίδης'), nameWordsOf('ΓΕΩΡΓΙΟΣ ΠΕΑΣ'))).toBe(false);
  });
});
