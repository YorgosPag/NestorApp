/**
 * @fileoverview **ΟΙ ΛΕΞΕΙΣ ΕΝΟΣ ΟΝΟΜΑΤΟΣ** — η ΜΙΑ σύγκριση ονομάτων με επίγνωση ελληνικών (ADR-915 §40.8 · ADR-963 §4.10)
 * @module lib/text/name-words
 *
 * «Γιώργος Πέας» ≡ «ΓΙΩΡΓΟΣ ΠΕΑΣ» ≡ «Giorgos Peas» ≡ «Πέας Γιώργος»: τόνοι, κεφαλαία, τελικό σίγμα, γραφή και σειρά
 * **δεν** είναι διαφορά. Ένα ψεύτικο «διαφέρει» μαθαίνει τον άνθρωπο να αγνοεί το σήμα.
 *
 * 🔑 **Σύνολα λέξεων**, όλα σε λατινική μεταγραφή (`transliterateGreekToLatin` — το ΕΝΑ SSoT).
 * 🔑 **Υποσύνολο = ταίριασμα**: «Γεώργιος Πέας» ⊂ «Γεώργιος Ιωάννης Πέας» (πατρώνυμο/μεσαίο όνομα δεν είναι αντίφαση).
 *
 * Καταναλωτές: η σύγκριση επαφής ↔ λογαριασμού (`lib/engagements/contact-account-name-match`) και η ανάγνωση του
 * δικαιούχου μιας βεβαίωσης τράπεζας (`lib/banking/attestation-holder`).
 *
 * **Layering**: καθαρή.
 */

import { transliterateGreekToLatin } from '@/utils/greek-text';

/** Λέξεις γραμμάτων/ψηφίων, σε λατινική μεταγραφή — ο διαχωρισμός (κενό, παύλα, τελεία) δεν μετρά. */
export function nameWordsOf(...parts: readonly (string | null)[]): ReadonlySet<string> {
  const text = parts.filter((p): p is string => typeof p === 'string').join(' ');
  return new Set(transliterateGreekToLatin(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w !== ''));
}

/** Κάθε λέξη του `small` υπάρχει στο `large`. */
export function isWordSubset(small: ReadonlySet<string>, large: ReadonlySet<string>): boolean {
  for (const word of small) if (!large.has(word)) return false;
  return true;
}

/** Το μικρότερο σύνολο είναι υποσύνολο του μεγαλύτερου — η σειρά των ορισμάτων δεν μετρά. */
export function nameWordSetsAgree(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  return isWordSubset(small, large);
}
