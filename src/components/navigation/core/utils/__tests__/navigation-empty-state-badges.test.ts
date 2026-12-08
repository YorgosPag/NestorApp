/**
 * **ΑΓΚΥΡΑ Ε3-Α: ΤΟ ΛΕΞΙΛΟΓΙΟ ΤΗΣ ΠΛΟΗΓΗΣΗΣ ΚΡΑΤΑ ΑΚΡΙΒΩΣ ΤΑ BADGES ΠΟΥ ΖΗΤΟΥΝ ΟΙ ΚΑΡΤΕΣ — ΟΥΤΕ ΕΝΑ ΠΑΡΑΠΑΝΩ;**
 * (ADR-777 §8.60.20.9 #5 (ε) · N.11)
 *
 * 🔴 Πριν: το `VOCAB_NAVIGATION_FILTER_CATEGORIES` είχε 38 εγγραφές. Αναγνώστες είχαν μόνο οι 3 ετικέτες των
 * badges «χωρίς παιδιά» (`navigation-item-descriptors.ts`). Οι άλλες 35 ήταν ετικέτες φίλτρων που ο toolbar
 * έγραφε κατευθείαν στο `t()`, χωρίς να περνά από το λεξιλόγιο. Και το `VOCAB_NAVIGATION_SORT_OPTIONS` είχε
 * **0 αναγνώστες**. Ένα «SSoT» που κανείς δεν ρωτά παρασύρει όποιον το συμβουλεύεται.
 *
 * ✅ Μετά: `VOCAB_NAVIGATION_EMPTY_STATE_BADGES` + `getNavigationEmptyStateBadges()`, με ακριβώς 3 εγγραφές.
 *
 * Η αλήθεια του συνόλου **δεν** γράφεται εδώ με το χέρι. Παράγεται από τους **descriptors**, δηλαδή από ό,τι
 * ζωγραφίζει πραγματικά η κάρτα όταν είναι άδεια. Έτσι πιάνεται και η **αντικατάσταση** κλειδιού, όχι μόνο ο
 * αριθμός.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getToolbarConfig } from '@/components/navigation/components/NavigationCardToolbar.config';
import * as navigationVocabulary from '@/config/vocabulary/labels/navigation';
import {
  describeNavigationBuilding,
  describeNavigationCompany,
  describeNavigationProject,
  type NavigationTranslate,
} from '../navigation-item-descriptors';

const BADGE_NAMESPACE = 'navigation-entities';
const LANGUAGES = ['el', 'en'] as const;

/**
 * Οι ετικέτες φίλτρων των ορόφων ΜΕΝΟΥΝ: το επίπεδο είναι ερώτημα προϊόντος, εκτός Ε3-Α.
 * Παράγονται από τον **ζωντανό** factory (όπως τα badges από τους descriptors), όχι από χειρόγραφη λίστα.
 */
function floorFilterKeys(): string[] {
  const keyWitness = (key: string): string => key;
  return getToolbarConfig('floors', keyWitness, keyWitness).filterCategories.flatMap((category) => [
    category.label,
    ...category.options.map((option) => option.label),
  ]);
}

function witnessTranslate(): NavigationTranslate {
  return ((key: string, options?: Record<string, unknown>) =>
    options ? `${key}|${JSON.stringify(options)}` : key) as unknown as NavigationTranslate;
}

function readLocale(language: string): Record<string, unknown> {
  const path = join(process.cwd(), 'src', 'i18n', 'locales', language, `${BADGE_NAMESPACE}.json`);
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

/** Όλα τα φύλλα ενός υποδέντρου, ως πλήρη κλειδιά με τελείες. */
function leafKeys(node: unknown, prefix: string): string[] {
  if (!node || typeof node !== 'object') return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([part, child]) =>
    leafKeys(child, `${prefix}.${part}`),
  );
}

/** Τα κλειδιά badge που ζητούν ΠΡΑΓΜΑΤΙΚΑ οι κάρτες όταν είναι άδειες, χωρίς το πρόθεμα namespace. */
function badgeKeysFromDescriptors(): string[] {
  const t = witnessTranslate();
  const texts = [
    describeNavigationCompany({
      company: { companyName: 'Εταιρεία' },
      hasProjects: false,
      isNavigationCompany: false,
      projectsLoading: false,
      t,
    }).badgeText,
    describeNavigationProject({ project: { name: 'Έργο' }, buildingCount: 0, t }).badgeText,
    describeNavigationBuilding({ building: { name: 'Κτίριο' }, propertyCount: 0, t }).badgeText,
  ];
  return texts.map((text) => String(text).replace(`${BADGE_NAMESPACE}:`, '')).sort();
}

function exportNamed(name: string): unknown {
  return Object.entries(navigationVocabulary).find(([exported]) => exported === name)?.[1];
}

describe('Τ-Ε3-Β — λεξιλόγιο empty-state badges της πλοήγησης', () => {
  it('Β1 · ο παρονομαστής: οι descriptors ζητούν 3 διαφορετικά κλειδιά badge, όλα `filters.*`', () => {
    const keys = badgeKeysFromDescriptors();
    expect(new Set(keys).size).toBe(3);
    expect(keys.every((key) => key.startsWith('filters.'))).toBe(true);
  });

  it('Β2 · το λεξιλόγιο έχει ΑΚΡΙΒΩΣ τα κλειδιά των descriptors (ίδιο σύνολο, όχι μόνο ίδιο πλήθος)', () => {
    const getter = exportNamed('getNavigationEmptyStateBadges');
    expect(typeof getter).toBe('function');
    if (typeof getter !== 'function') return;
    const result: unknown = getter();
    expect(result && typeof result === 'object').toBe(true);
    const badges = Object.fromEntries(Object.entries(result ?? {}).map(([name, key]) => [name, String(key)]));
    expect(Object.keys(badges).sort()).toEqual([
      'building_without_units',
      'company_without_projects',
      'project_without_buildings',
    ]);
    expect(Object.values(badges).sort()).toEqual(badgeKeysFromDescriptors());
  });

  it('Β3 · τα νεκρά ονόματα ΔΕΝ εξάγονται πια (φίλτρα + ταξινόμηση, 0 αναγνώστες)', () => {
    const exported = Object.keys(navigationVocabulary);
    expect(
      [
        'VOCAB_NAVIGATION_FILTER_CATEGORIES',
        'getNavigationFilterCategories',
        'VOCAB_NAVIGATION_SORT_OPTIONS',
        'getNavigationSortOptions',
      ].filter((name) => exported.includes(name)),
    ).toEqual([]);
  });

  it.each(LANGUAGES)('Β4 · %s: κάθε κλειδί badge λύνεται σε κείμενο στο navigation-entities', (language) => {
    const locale = readLocale(language);
    const missing = badgeKeysFromDescriptors().filter((key) => typeof lookup(locale, key) !== 'string');
    expect(missing).toEqual([]);
  });

  it.each(LANGUAGES)(
    'Β5 · %s: το `filters` του navigation-entities κρατά ΜΟΝΟ τα badges + τα φίλτρα των ορόφων',
    (language) => {
      const locale = readLocale(language);
      const leaves = leafKeys(locale.filters, 'filters').sort();
      const floorKeys = floorFilterKeys();
      expect(floorKeys.length).toBeGreaterThan(0);
      expect(leaves).toEqual([...badgeKeysFromDescriptors(), ...floorKeys].sort());
    },
  );
});
