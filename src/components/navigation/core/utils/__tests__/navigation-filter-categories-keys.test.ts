/**
 * **ΑΓΚΥΡΑ: ΛΥΝΕΤΑΙ ΚΑΘΕ ΤΙΜΗ ΤΟΥ `VOCAB_NAVIGATION_FILTER_CATEGORIES`;** (ADR-777 §8.60.20.9 #5 · N.11)
 *
 * 🔴 Η βλάβη: το λεξιλόγιο κρατούσε 16 `unit_*` → `filters.units.*`, κλειδιά που **δεν υπάρχουν** σε κανένα
 * locale (τα ίδια ονόματα ζουν ως `filters.properties.*`). Κανείς δεν τα διάβαζε, αλλά παρουσιάζονταν ως
 * «SSoT» και παρέσυραν όποιον τα συμβουλευόταν. Η CHECK 3.8 είναι τυφλή εδώ: οι τιμές είναι συμβολοσειρές
 * σε αντικείμενο, όχι κλήσεις `t('…')`.
 *
 * Οι μόνοι αναγνώστες (badges «χωρίς παιδιά», `navigation-item-descriptors.ts`) λύνουν στο `navigation-entities`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getNavigationFilterCategories } from '@/config/vocabulary/labels/navigation';

const LANGUAGES = ['el', 'en'] as const;
const NAMESPACE = 'navigation-entities';

function readLocale(language: string): Record<string, unknown> {
  const path = join(process.cwd(), 'src', 'i18n', 'locales', language, `${NAMESPACE}.json`);
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

function lookup(tree: Record<string, unknown>, dottedKey: string): unknown {
  return dottedKey
    .split('.')
    .reduce<unknown>(
      (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
      tree,
    );
}

const ENTRIES = Object.entries(getNavigationFilterCategories());

describe('Το λεξιλόγιο κατηγοριών φίλτρων της πλοήγησης δείχνει μόνο σε κλειδιά που υπάρχουν', () => {
  it.each(LANGUAGES)('%s: κάθε τιμή λύνεται στο navigation-entities', (language) => {
    const locale = readLocale(language);
    const missing = ENTRIES.filter(([, key]) => typeof lookup(locale, key) !== 'string').map(
      ([name, key]) => `${name} → ${key}`,
    );
    expect(missing).toEqual([]);
  });

  it('ο παρονομαστής: το λεξιλόγιο δεν είναι άδειο και κάθε τιμή είναι κλειδί `filters.*`', () => {
    expect(ENTRIES.length).toBeGreaterThan(0);
    expect(ENTRIES.every(([, key]) => key.startsWith('filters.'))).toBe(true);
  });
});
