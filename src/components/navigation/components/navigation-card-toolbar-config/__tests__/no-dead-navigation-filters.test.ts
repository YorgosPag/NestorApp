/**
 * **ΑΓΚΥΡΑ Ε3-Α: ΥΠΟΣΧΕΤΑΙ ΤΟ TOOLBAR ΠΛΟΗΓΗΣΗΣ ΦΙΛΤΡΑ ΠΟΥ ΔΕΝ ΦΙΛΤΡΑΡΟΥΝ;** (ADR-777 §8.60.20.9 #5 (ε))
 *
 * 🔴 Η κλάση: «UI που υπόσχεται φιλτράρισμα και δεν το κάνει». Το `filterData` (`useDesktopNavData.ts`)
 * έκρινε `filterMatch = _activeFilters.length === 0 || true`, δηλαδή **πάντα αληθές**. Στα επίπεδα χώρων
 * (`BuildingSpacesTabs`) το state των φίλτρων γραφόταν και δεν διαβαζόταν ποτέ. Ο χρήστης έβλεπε κουμπί φίλτρων
 * με επιλογές, μετρητή ενεργών και «καθαρισμό», και η λίστα έμενε ίδια.
 *
 * ✅ Η απόφαση: κανένα επίπεδο δεν δηλώνει κατηγορίες φίλτρων (`filterCategories: []`). Το κουμπί κρύβεται μόνο
 * του (`CompactToolbarActions.tsx`: απαιτεί `filterCategories.length > 0`).
 *
 * ⚠️ Οι **όροφοι** εξαιρούνται **σκόπιμα**. Το επίπεδο δεν αποδίδεται πουθενά (κανένα
 * `<NavigationCardToolbar level="floors">`) και το αν θα υπάρχει καν είναι **ερώτημα προϊόντος** προς τον Giorgio.
 * Το Ε3-Α δεν τα αγγίζει. Το Τ-Ε3.3 φυλά ότι δεν σαρώθηκαν κατά λάθος μαζί με τα υπόλοιπα.
 *
 * ⚠️ Αν κάποτε υλοποιηθεί **πραγματικό** φιλτράρισμα σε ένα επίπεδο, το test **πρέπει** να αλλάξει μαζί του: το
 * επίπεδο βγαίνει από το `NO_FILTER_LEVELS` και αποκτά δικό του test που αποδεικνύει ότι η λίστα **αλλάζει**.
 */

import { getToolbarConfig } from '../../NavigationCardToolbar.config';
import type { NavigationLevel } from '../types';

/**
 * Όλα τα επίπεδα του `NavigationLevel` εκτός από τους ορόφους (βλ. docblock).
 *
 * ⚠️ Δεν γράφεται ως χειρόγραφη λίστα: το `satisfies Record<…, true>` αναγκάζει **κάθε** επίπεδο του τύπου (εκτός
 * ορόφων) να υπάρχει εδώ. Νέο επίπεδο στο `NavigationLevel` ⇒ σπάει ο τύπος, άρα κανένα επίπεδο δεν ξεφεύγει
 * σιωπηλά από το Τ-Ε3.1. (Το `TOOLBAR_CONFIG_FACTORIES` του `NavigationCardToolbar.config.ts` δεν εξάγεται.)
 */
const NO_FILTER_LEVEL_SET = {
  companies: true,
  projects: true,
  buildings: true,
  properties: true,
  storage: true,
  parking: true,
} as const satisfies Record<Exclude<NavigationLevel, 'floors'>, true>;

const NO_FILTER_LEVELS = Object.keys(NO_FILTER_LEVEL_SET) as Array<keyof typeof NO_FILTER_LEVEL_SET>;

const witness = (key: string): string => key;

describe('Τ-Ε3 — κανένα επίπεδο του toolbar πλοήγησης δεν υπόσχεται φίλτρα', () => {
  it.each(NO_FILTER_LEVELS)('Τ-Ε3.1 · %s: filterCategories === []', (level) => {
    expect(getToolbarConfig(level, witness, witness).filterCategories).toEqual([]);
  });

  it('Τ-Ε3.2 · ο παρονομαστής: κάθε επίπεδο της λίστας παράγει config (αλλιώς το Τ-Ε3.1 δεν κρίνει τίποτα)', () => {
    for (const level of NO_FILTER_LEVELS) {
      const config = getToolbarConfig(level, witness, witness);
      expect(Array.isArray(config.filterCategories)).toBe(true);
    }
    expect(NO_FILTER_LEVELS).toHaveLength(6);
  });

  it('Τ-Ε3.3 · οι όροφοι ΔΕΝ αγγίχτηκαν (ερώτημα προϊόντος): κρατούν τις 2 κατηγορίες τους', () => {
    const ids = getToolbarConfig('floors', witness, witness).filterCategories.map((category) => category.id);
    expect(ids).toEqual(['type', 'units']);
  });
});
