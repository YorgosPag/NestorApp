/**
 * ADR-922 §5.1 — bytes γραμματοσειράς → `opentype.Font` → `fontCache`, σε ΚΑΘΑΡΟ φύλλο.
 *
 * Η **μία** διαδρομή ανάλυσης και εγγραφής όψης. Ζούσε μέσα στο `font-loader.ts`, που εισάγει
 * firebase client (Storage/Firestore για τις γραμματοσειρές της εταιρείας) και το CSS μητρώο
 * του εγγράφου — και τα δύο χωρίς νόημα στον server. Ο browser περνά από εδώ μέσω του
 * `loadFontFromBuffer` (και **μετά** δηλώνει την όψη στο `document.fonts`, ADR-786 §4)· ο
 * server (μικρογραφία/PNG δημοσίευσης) καλεί το ίδιο με τα ίδια bytes των Liberation. Ίδια
 * bytes ⇒ ίδιο `Font` ⇒ ίδια περιγράμματα: η ταύτιση οθόνης ↔ server δεν είναι σύμπτωση.
 *
 * @module text-engine/fonts/font-bytes
 * @see font-loader.ts — ο καταναλωτής του browser
 */

import * as opentype from 'opentype.js';
import type { Font } from 'opentype.js';
import { fontCache } from './font-cache';

/** Ανάλυση bytes σε `Font`, χωρίς εγγραφή (το ΕΝΑ σημείο που καλεί `opentype.parse`). */
export function parseFontBytes(buffer: ArrayBuffer): Font {
  return opentype.parse(buffer);
}

/**
 * Ανάλυση + εγγραφή στο `fontCache` με το λογικό όνομα της όψης (π.χ. «Liberation Sans Bold»),
 * ώστε ο `resolveEntityFont` να τη βρίσκει. Το buffer κρατιέται ως κλειδί (WeakMap) για να μην
 * αναλυθεί ξανά το ίδιο binary.
 */
export function registerFontBytes(cacheName: string, buffer: ArrayBuffer): Font {
  const font = parseFontBytes(buffer);
  fontCache.set(cacheName, font, buffer);
  return font;
}
