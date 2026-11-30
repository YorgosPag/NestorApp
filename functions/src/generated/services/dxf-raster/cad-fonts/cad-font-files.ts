// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/cad-fonts/cad-font-files.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:ea8bcca7b9dc116daf83877a534e464d61832244f347838b012757477393536b

/**
 * ADR-922 §5.1 — Οι όψεις CAD στον server: τα ΙΔΙΑ αρχεία, στο ΙΔΙΟ `fontCache`, με τα ΙΔΙΑ ονόματα.
 *
 * Ο καμβάς γεμίζει το `fontCache` από το `public/fonts/` (`cad-font-preload`)· ο rasterizer της
 * μικρογραφίας / του PNG δημοσίευσης το γεμίζει εδώ από τα **ίδια δυαδικά `.ttf`**, διαβασμένα από τον
 * δίσκο του server. Ο κατάλογος και η εγγραφή ζουν στο `cad-font-registration.ts` του viewer· εδώ ζει
 * μόνο το «πού βρίσκω τα bytes». Άρα ο `resolveEntityFont` λύνει στην ίδια όψη με την οθόνη και τα
 * περιγράμματα του `textOutlinesOf` είναι τα ίδια — όχι «παρόμοια» (το μάθημα του Autodesk Vault).
 *
 * 🔑 **Δυαδικά αρχεία, ποτέ base64 μέσα στον κώδικα** (πρακτική Google/Figma/APS: τα assets ταξιδεύουν ως
 * assets). Η ρίζα είναι **θύρα** του runtime — κανένα μάντεμα `cwd`/`__dirname` εδώ:
 *   • Next: `<cwd>/public` (το Dockerfile αντιγράφει το `public/` δίπλα στο `server.js`).
 *   • Cloud Functions: `functions/public`, αντίγραφο byte-identical από την προβολή (ADR-874 · CHECK 3.93 `assets`).
 *
 * 🔑 **Αποτυχία = αποτυχία, ποτέ σιωπηλή υποβάθμιση**: αν μία όψη δεν φορτωθεί, η υπόσχεση απορρίπτεται
 * και ο καλών αποτυγχάνει την απόδοση (ο Cloud Tasks / το self-heal ξαναδοκιμάζουν). Μια μικρογραφία
 * χωρίς κείμενα με τη σφραγίδα της νέας μεθόδου θα ήταν **ψέμα που δεν ξαναπαράγεται ποτέ**.
 * Η απόρριψη δεν απομνημονεύεται: η επόμενη κλήση ξαναδοκιμάζει.
 *
 * Τρέχει σε Next **και** σε Cloud Functions (προβάλλεται αυτούσιο) ⇒ μόνο node builtins και σχετικές
 * εισαγωγές προβαλλόμενων modules.
 *
 * @module services/dxf-raster/cad-fonts/cad-font-files
 */

import { readFile } from 'node:fs/promises';
import * as path from 'node:path';

import { registerCadSubstituteFonts } from '../../../subapps/dxf-viewer/text-engine/fonts/cad-font-registration';

/** «Δώσε μου τα bytes της όψης με αυτό το `url` του καταλόγου» — η θύρα του runtime. */
export type CadFontBytesOf = (url: string) => Promise<ArrayBuffer>;

/** Το μόνο σχήμα `url` που δέχεται ο αναγνώστης: ένα αρχείο ακριβώς κάτω από το `/fonts/`. */
const FONT_URL_RE = /^\/fonts\/[A-Za-z0-9][A-Za-z0-9._-]*\.(ttf|otf)$/;

/**
 * Αναγνώστης όψεων κάτω από μια ρίζα (`<root>/fonts/…`). Το `url` είναι το ΙΔΙΟ όνομα που ζητά ο
 * browser (`/fonts/LiberationSans-Regular.ttf`) — ένα όνομα για browser, server και CHECK 3.67.
 * Κάθε άλλο σχήμα (`..`, υποφάκελοι, απόλυτη διαδρομή) απορρίπτεται πριν αγγίξει τον δίσκο.
 */
export function fontFilesUnder(root: string): CadFontBytesOf {
  return async (url) => {
    if (!FONT_URL_RE.test(url)) throw new Error(`ADR-922 §5.1: not a font url of the catalogue: ${url}`);
    const file = path.join(root, ...url.split('/').filter(Boolean));
    let bytes: Buffer;
    try {
      bytes = await readFile(file);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`ADR-922 §5.1: font file missing for ${url} at ${file}: ${reason}`);
    }
    // Ένα ΔΙΚΟ του `ArrayBuffer` (το `Buffer` μπορεί να μοιράζεται pool — ποτέ το `buffer` του απευθείας).
    const out = new ArrayBuffer(bytes.length);
    new Uint8Array(out).set(bytes);
    return out;
  };
}

let pending: Promise<number> | null = null;

/**
 * Ιδεμποτέντ: φορτώνει κάθε όψη του καταλόγου **μία** φορά ανά διεργασία· παράλληλες κλήσεις
 * μοιράζονται την ίδια υπόσχεση. Επιστρέφει πόσες όψεις είναι διαθέσιμες.
 */
export function ensureCadFontsRegistered(bytesOf: CadFontBytesOf): Promise<number> {
  if (!pending) {
    pending = registerCadSubstituteFonts(bytesOf).catch((error: unknown) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

/** Χρειάζεται η σκηνή όψεις; — μόνο αν έχει κείμενο (καμία φόρτωση 2 MB για σχέδιο χωρίς γράμματα). */
export function sceneNeedsCadFonts(entities: ReadonlyArray<{ readonly type: string }>): boolean {
  return entities.some((e) => e.type === 'text' || e.type === 'mtext');
}
