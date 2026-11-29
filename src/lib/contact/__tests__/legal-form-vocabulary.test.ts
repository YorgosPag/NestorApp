/**
 * Άγκυρες της ρίζας **νομικής μορφής** (ADR-948 §8 · CHECK 3.73).
 *
 * Ομάδες: **Κ** ανεκτική ανάγνωση (`canonicalLegalForm`) · **Δ** κάθε απαρίθμηση δεμένη στη ρίζα (ετικέτες φόρμας,
 * επιλογές φόρμας, report-builder, locales el/en).
 */

import { canonicalLegalForm, isLegalForm, LEGAL_FORMS } from '@/lib/contact/legal-form-vocabulary';
import { legalFormFromHumanText } from '@/lib/contact/legal-form-label-bundle';
import { VOCAB_LEGAL_FORMS } from '@/config/vocabulary/options/company';
import { LEGAL_FORM_OPTIONS } from '@/config/company-gemi/options/legal-forms';
import elReportDomains from '@/i18n/locales/el/report-builder-domains.json';
import enReportDomains from '@/i18n/locales/en/report-builder-domains.json';
import elForms from '@/i18n/locales/el/forms.json';
import enForms from '@/i18n/locales/en/forms.json';

describe('Κ — ανεκτική ανάγνωση: κάθε εποχή ⇒ ένας κωδικός', () => {
  it.each([
    ['ae', 'ae'],
    ['AE', 'ae'],
    ['  Epe ', 'epe'],
    ['SOLE_PROPRIETORSHIP', 'sole_proprietorship'],
    ['ΑΕ', 'ae'],
    ['ΕΠΕ', 'epe'],
    ['ΟΕ', 'oe'],
    ['ΕΕ', 'ee'],
    ['ΙΚΕ', 'ike'],
    ['ΚΟΙΝΣΕΠ', 'other'],
    ['OTHER', 'other'],
  ])('Κ1 — %p ⇒ %p', (raw, code) => {
    expect(canonicalLegalForm(raw)).toBe(code);
  });

  it.each([[''], ['   '], ['ΑΒΓ'], ['llc'], [null], [undefined], [42]])('Κ2 — 🔴 %p ⇒ null, ποτέ μαντεψιά', (raw) => {
    expect(canonicalLegalForm(raw)).toBeNull();
  });

  it('Κ3 — κάθε κωδικός της ρίζας είναι σταθερό σημείο', () => {
    for (const code of LEGAL_FORMS) expect(canonicalLegalForm(code)).toBe(code);
  });

  // Κ4 — η ετικέτα ⇒ κωδικός (μοτίβο Odoo `_str_to_selection`, ADR-948 §8): σε ΚΑΘΕ ανθρώπινη γλώσσα, από τα ίδια
  // locale JSON με την UI. Ο κύκλος «κωδικός → ετικέτα → κωδικός» για ΚΑΘΕ μέλος πιάνει και τη σύγκρουση ετικετών.
  it.each([
    ['el', elForms],
    ['en', enForms],
  ])('Κ4 — 🔴 κάθε ετικέτα %s γυρίζει στον κωδικό της', (_lang, locale) => {
    const labels = (locale as { options: { legalForms: Record<string, string> } }).options.legalForms;
    for (const { value, label } of VOCAB_LEGAL_FORMS) {
      const text = labels[label.replace('options.legalForms.', '')];
      expect([text, legalFormFromHumanText(text)]).toEqual([text, value]);
    }
  });

  it.each([
    ['Συνεταιρισμός', 'syndicate'],
    ['ΣΥΝΕΤΑΙΡΙΣΜΟΣ', 'syndicate'],
    ['  συνεταιρισμος ', 'syndicate'],
    ['Cooperative', 'syndicate'],
    ['ατομικη   επιχειρηση', 'sole_proprietorship'],
    ['Α.Ε. (Ανώνυμη Εταιρεία)', 'ae'],
  ])('Κ5 — %p ⇒ %p (πεζά/κεφαλαία, τόνοι, τελικό σίγμα, κενά)', (raw, code) => {
    expect(legalFormFromHumanText(raw)).toBe(code);
  });

  it.each([['Συνεταιρ'], ['Ναυτική Εταιρεία'], ['options.legalForms.ae']])(
    'Κ6 — 🔴 %p ⇒ null: μόνο ΟΛΟΚΛΗΡΗ ετικέτα, ποτέ πρόθεμα ή ωμό κλειδί',
    (raw) => {
      expect(legalFormFromHumanText(raw)).toBeNull();
    },
  );

  it('Κ7 — το σύνορο κρατά ΟΛΗ την ανάγνωση του canonicalLegalForm (κωδικός, ψευδώνυμο, κενό, μη-κείμενο)', () => {
    for (const raw of ['ae', 'AE', 'ΑΕ', 'ΚΟΙΝΣΕΠ', '', '   ', null, undefined, 42]) {
      expect(legalFormFromHumanText(raw)).toBe(canonicalLegalForm(raw));
    }
  });

  it('Κ8 — 🔴 το canonicalLegalForm ΔΕΝ διαβάζει ετικέτες: μένει χωρίς locale JSON, γιατί το φορτώνει το κέλυφος (CHECK 3.34)', () => {
    expect([canonicalLegalForm('Συνεταιρισμός'), canonicalLegalForm('Cooperative')]).toEqual([null, null]);
  });
});

describe('Α — αμφίσημη ετικέτα ⇒ καμία αναγνώριση, ποτέ μαντεψιά', () => {
  it('Α1 — 🔴 δύο κωδικοί με την ίδια ετικέτα ⇒ null και για τους δύο· οι υπόλοιποι αναγνωρίζονται', () => {
    jest.isolateModules(() => {
      jest.doMock('@/i18n/locales/el/forms.json', () => {
        const actual = jest.requireActual<typeof elForms>('@/i18n/locales/el/forms.json');
        const legalForms = { ...actual.options.legalForms, jointVenture: actual.options.legalForms.syndicate };
        return { ...actual, options: { ...actual.options, legalForms } };
      });
      const isolated = jest.requireActual<typeof import('@/lib/contact/legal-form-label-bundle')>(
        '@/lib/contact/legal-form-label-bundle',
      );
      expect([isolated.legalFormFromHumanText('Συνεταιρισμός'), isolated.legalFormFromHumanText('Cooperative')]).toEqual([
        null,
        'syndicate',
      ]);
    });
    jest.dontMock('@/i18n/locales/el/forms.json');
  });
});

describe('Δ — κάθε απαρίθμηση δεμένη στη ρίζα', () => {
  const sorted = (values: readonly string[]) => [...values].sort();

  it('Δ1 — οι ετικέτες της φόρμας (`VOCAB_LEGAL_FORMS`) = η ρίζα', () => {
    expect(sorted(VOCAB_LEGAL_FORMS.map((form) => form.value))).toEqual(sorted(LEGAL_FORMS));
  });

  it('Δ2 — 🔴 το select της φόρμας γράφει κωδικούς της ρίζας (όχι `AE`)', () => {
    expect(LEGAL_FORM_OPTIONS.every((option) => isLegalForm(option.value))).toBe(true);
    expect(sorted(LEGAL_FORM_OPTIONS.map((option) => option.value))).toEqual(sorted(LEGAL_FORMS));
  });

  it.each([
    ['el', elReportDomains],
    ['en', enReportDomains],
  ])('Δ3 — report-builder %s: ετικέτα για ΚΑΘΕ κωδικό, κανένα κλειδί εκτός ρίζας', (_lang, locale) => {
    const labels = (locale as { domains: { companies: { enums: { legalForm: Record<string, string> } } } })
      .domains.companies.enums.legalForm;
    expect(sorted(Object.keys(labels))).toEqual(sorted(LEGAL_FORMS));
  });
});
