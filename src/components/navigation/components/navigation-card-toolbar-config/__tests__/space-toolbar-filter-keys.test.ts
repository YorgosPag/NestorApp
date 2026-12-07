/**
 * **ΑΓΚΥΡΑ: ΛΥΝΕΤΑΙ ΚΑΘΕ ΚΛΕΙΔΙ ΦΙΛΤΡΟΥ ΤΟΥ TOOLBAR ΠΛΟΗΓΗΣΗΣ;** (ADR-777 §8.60.20.9 #5 · ADR-280 · N.11)
 *
 * 🔴 Η βλάβη: το toolbar των ακινήτων (`level="properties"`) ζητούσε `filters.units.*`, που **δεν υπάρχουν**
 * σε κανένα locale. Τα ίδια 16 ονόματα ζουν ως `filters.properties.*` στο `navigation-entities`. Η αλυσίδα
 * επίλυσης (`navigation` → remap `filters` → `navigation-entities` → cross-ns) αποτύγχανε σε κάθε κρίκο ⇒
 * **ωμό κλειδί στην οθόνη**.
 *
 * ⚠️ Η CHECK 3.8 ήταν τυφλή εδώ: το `t` φτάνει ως **όρισμα** του factory (`ToolbarConfigFactoryArgs`), όχι
 * ως `useTranslation`, άρα ο στατικός σαρωτής δεν βλέπει τις κλήσεις. Αυτό το αρχείο είναι το δίχτυ της.
 *
 * Ο μάρτυρας `t` επιστρέφει το ίδιο το κλειδί· το test ρωτά μετά τα **πραγματικά** JSON (el + en).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getToolbarConfig } from '../../NavigationCardToolbar.config';
import type { NavigationLevel } from '../types';

/**
 * Τα επίπεδα της καρτέλας χώρων κτιρίου (`BuildingSpacesTabs`) + οι όροφοι. Οι όροφοι ζητούσαν κι αυτοί
 * `filters.floors.units*` ενώ το locale έχει `filters.floors.properties*` (ίδια μετονομασία units→properties).
 */
const SPACE_LEVELS: readonly NavigationLevel[] = ['floors', 'properties', 'storage', 'parking'];
const LANGUAGES = ['el', 'en'] as const;

/**
 * Το `filters.*` του ns `navigation` ανακατευθύνεται εδώ (`namespace-compat.ts`, ADR-280). Η αλυσίδα του
 * `useTranslation('navigation')`: primary `navigation` (δεν έχει `filters`) → remap → `navigation-entities` →
 * cross-ns μόνο στα `['navigation', 'navigation-entities']`. Το i18n init δεν έχει `fallbackNS`.
 */
const FILTERS_NAMESPACE = 'navigation-entities';

const witness = (key: string): string => key;

function readLocale(language: string, namespace: string): Record<string, unknown> {
  const path = join(process.cwd(), 'src', 'i18n', 'locales', language, `${namespace}.json`);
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

/** Όλα τα κλειδιά που ζητά ο factory για τα φίλτρα: ετικέτα ομάδας + ετικέτες επιλογών. */
function filterKeysOf(level: NavigationLevel): string[] {
  const { filterCategories } = getToolbarConfig(level, witness, witness);
  return filterCategories.flatMap((category) => [
    category.label,
    ...category.options.map((option) => option.label),
  ]);
}

describe('Τ1′ — κάθε κλειδί φίλτρου των ορόφων και των επιπέδων χώρων λύνεται στο navigation-entities', () => {
  it.each(SPACE_LEVELS.flatMap((level) => LANGUAGES.map((language) => [level, language] as const)))(
    '%s · %s: κανένα ωμό κλειδί',
    (level, language) => {
      const locale = readLocale(language, FILTERS_NAMESPACE);
      const missing = filterKeysOf(level).filter((key) => typeof lookup(locale, key) !== 'string');
      expect(missing).toEqual([]);
    },
  );

  it('ο παρονομαστής: τα επίπεδα ζητούν πράγματι κλειδιά `filters.*` (αλλιώς το test δεν κρίνει τίποτα)', () => {
    for (const level of SPACE_LEVELS) {
      const keys = filterKeysOf(level);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.every((key) => key.startsWith('filters.'))).toBe(true);
    }
  });
});
