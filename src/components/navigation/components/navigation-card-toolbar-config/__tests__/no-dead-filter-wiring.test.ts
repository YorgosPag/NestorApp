/**
 * **ΑΓΚΥΡΑ Ε3-Α: ΜΕΝΕΙ ΚΑΛΩΔΙΩΣΗ ΦΙΛΤΡΩΝ ΠΟΥ ΔΕΝ ΤΗΝ ΔΙΑΒΑΖΕΙ ΚΑΝΕΙΣ;** (ADR-777 §8.60.20.9 #5 (ε))
 *
 * Μετά το Ε3-Α κανένα επίπεδο δεν έχει κατηγορίες φίλτρων (`no-dead-navigation-filters.test.ts`). Τότε τα 6
 * `useState<string[]>` φίλτρων (3 στο `DesktopMultiColumn`, 3 στο `BuildingSpacesTabs`), τα props
 * `activeFilters`/`onFiltersChange` του `NavigationCardToolbar` και το 3ο όρισμα του `filterData`
 * (`_activeFilters`, κρινόταν `|| true`) είναι **νεκρό API**: 0 καλούντες ⇒ σβήνουν (απόφαση 57, 2026-12-08).
 *
 * ⚠️ Γιατί έλεγχος **κειμένου** και όχι τύπων: τα props είναι **προαιρετικά**, άρα αν μείνουν αδιάβαστα κανένας
 * μεταγλωττιστής δεν παραπονιέται. Το knip (CHECK 3.22) βλέπει exports, όχι μέλη interface. Αυτό το κενό καλύπτει
 * το αρχείο.
 * ⚠️ Το `CompactToolbar` είναι **κοινό** (επαφές, επικοινωνίες κ.λπ.): τα δικά του `activeFilters` **μένουν** και
 * **δεν** ελέγχονται εδώ.
 * ⚠️ Μην αφήσεις τα ονόματα σε **σχόλια** αυτών των αρχείων: ο έλεγχος δεν ξεχωρίζει σχόλιο από κώδικα.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const COMPONENTS_DIR = join(process.cwd(), 'src', 'components', 'navigation', 'components');

function source(fileName: string): string {
  return readFileSync(join(COMPONENTS_DIR, fileName), 'utf8');
}

const TOOLBAR_FILTER_PROPS = /\b(activeFilters|onFiltersChange)\b/g;
const FILTER_STATE = /\[\s*\w+Filters\s*,\s*set\w+Filters\s*\]\s*=\s*useState/g;

function matches(text: string, pattern: RegExp): string[] {
  return text.match(pattern) ?? [];
}

describe('Τ-Ε3-Γ — καμία νεκρή καλωδίωση φίλτρων στην πλοήγηση', () => {
  it('Γ1 · ο παρονομαστής: τα αρχεία-στόχοι υπάρχουν και χρησιμοποιούν το toolbar', () => {
    expect(source('DesktopMultiColumn.tsx')).toContain('<NavigationCardToolbar');
    expect(source('BuildingSpacesTabs.tsx')).toContain('<NavigationCardToolbar');
    expect(source('NavigationCardToolbar.tsx')).toContain('<CompactToolbar');
    expect(source('useDesktopNavData.ts')).toContain('export function filterData');
  });

  it.each(['NavigationCardToolbar.tsx', 'DesktopMultiColumn.tsx', 'BuildingSpacesTabs.tsx'])(
    'Γ2 · %s: κανένα activeFilters / onFiltersChange',
    (fileName) => {
      expect(matches(source(fileName), TOOLBAR_FILTER_PROPS)).toEqual([]);
    },
  );

  it.each(['DesktopMultiColumn.tsx', 'BuildingSpacesTabs.tsx'])(
    'Γ3 · %s: κανένα useState φίλτρων',
    (fileName) => {
      expect(matches(source(fileName), FILTER_STATE)).toEqual([]);
    },
  );

  it('Γ4 · filterData: μόνο αναζήτηση — κανένα _activeFilters, κανένα «|| true»', () => {
    const text = source('useDesktopNavData.ts');
    expect(text).not.toMatch(/_activeFilters/);
    expect(text).not.toMatch(/\|\|\s*true/);
  });
});
