/**
 * @fileoverview Άγκυρα της **προέλευσης ονόματος** του φακέλου (ADR-866 §2.11.8) — σχήμα Google Docs: το όνομα
 * ακολουθεί τον τίτλο της αγγελίας **μέχρι** να το ονομάσει άνθρωπος· από εκεί και πέρα κερδίζει ο άνθρωπος.
 */

import {
  applyListingTitle,
  applyPropertyDossierChange,
  isPropertyDossierLabelSource,
  newPropertyDossier,
  type PropertyDossier,
  type PropertyDossierLabelSource,
} from '@/types/property-dossier';

const BORN = '2026-11-30T10:00:00.000Z';
const LATER = '2026-11-30T11:00:00.000Z';

function dossier(label: string, labelSource: PropertyDossierLabelSource): PropertyDossier {
  return newPropertyDossier({ id: 'pdos_a', userId: 'user_a' }, { label, type: null }, BORN, null, labelSource);
}

describe('isPropertyDossierLabelSource — κλειστό σύνολο', () => {
  it.each(['placeholder', 'listing', 'human'])('δέχεται «%s»', (value) => {
    expect(isPropertyDossierLabelSource(value)).toBe(true);
  });

  it.each([undefined, null, '', 'Human', 'auto', 3])('αρνείται %p', (value) => {
    expect(isPropertyDossierLabelSource(value)).toBe(false);
  });
});

describe('newPropertyDossier — προεπιλογή `human`', () => {
  it('🔴 χωρίς δηλωμένη προέλευση ⇒ `human` (ποτέ αυτόματη αντικατάσταση ονόματος που έδωσε άνθρωπος)', () => {
    const born = newPropertyDossier({ id: 'pdos_a', userId: 'user_a' }, { label: 'Σπίτι', type: null }, BORN);
    expect(born.labelSource).toBe('human');
  });
});

describe('applyListingTitle — ο τίτλος της αγγελίας φτάνει στον φάκελο', () => {
  it('🔴 ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ: placeholder ⇒ παίρνει τον τίτλο και γίνεται `listing`', () => {
    const next = applyListingTitle(dossier('Ακίνητο χωρίς όνομα', 'placeholder'), '  Διαμέρισμα Καλαμαριάς ', LATER);
    expect(next.label).toBe('Διαμέρισμα Καλαμαριάς');
    expect(next.labelSource).toBe('listing');
    expect(next.updatedAt).toBe(LATER);
  });

  it('`listing` ⇒ ακολουθεί κάθε αλλαγή τίτλου', () => {
    const next = applyListingTitle(dossier('Παλιός τίτλος', 'listing'), 'Νέος τίτλος', LATER);
    expect(next.label).toBe('Νέος τίτλος');
    expect(next.labelSource).toBe('listing');
  });

  it('🔴 `human` ⇒ ΠΟΤΕ αλλαγή — ίδια αναφορά, καμία εγγραφή', () => {
    const current = dossier('Το σπίτι της γιαγιάς', 'human');
    expect(applyListingTitle(current, 'Διαμέρισμα Καλαμαριάς', LATER)).toBe(current);
  });

  it('κενός τίτλος ⇒ καμία αλλαγή (ένα placeholder δεν γίνεται κενό όνομα)', () => {
    const current = dossier('Ακίνητο χωρίς όνομα', 'placeholder');
    expect(applyListingTitle(current, '   ', LATER)).toBe(current);
  });

  it('🔑 ιδεμπότητο: ίδιος τίτλος σε `listing` ⇒ ίδια αναφορά', () => {
    const current = dossier('Διαμέρισμα', 'listing');
    expect(applyListingTitle(current, 'Διαμέρισμα', LATER)).toBe(current);
  });

  it('placeholder που συμπίπτει με τον τίτλο ⇒ γίνεται `listing` (η προέλευση αλλάζει, το όνομα όχι)', () => {
    const next = applyListingTitle(dossier('Διαμέρισμα', 'placeholder'), 'Διαμέρισμα', LATER);
    expect(next.label).toBe('Διαμέρισμα');
    expect(next.labelSource).toBe('listing');
  });
});

describe('applyPropertyDossierChange — η μετονομασία από άνθρωπο «παγώνει» το όνομα', () => {
  it('🔴 νέο όνομα ⇒ `human`, και μετά ο τίτλος της αγγελίας ΔΕΝ το αγγίζει', () => {
    const renamed = applyPropertyDossierChange(
      dossier('Διαμέρισμα', 'listing'),
      { kind: 'details', draft: { label: 'Το δικό μου όνομα', type: null } },
      LATER,
    );
    expect(renamed.labelSource).toBe('human');
    expect(applyListingTitle(renamed, 'Άλλος τίτλος', LATER)).toBe(renamed);
  });

  it('αλλαγή ΜΟΝΟ είδους ⇒ η προέλευση μένει ίδια (δεν ονόμασε κανείς τίποτα)', () => {
    const next = applyPropertyDossierChange(
      dossier('Διαμέρισμα', 'listing'),
      { kind: 'details', draft: { label: 'Διαμέρισμα', type: 'apartment' } },
      LATER,
    );
    expect(next.labelSource).toBe('listing');
  });
});
