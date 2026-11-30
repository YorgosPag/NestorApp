// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/text-engine/fonts/cad-substitute-font-manifest.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:174f7569f2171ae8da000dd08b93fdfdf07e0a59ef926b61bb77a3c82582c9b4

/**
 * ADR-922 §5.1 · ADR-803 — ΠΟΙΕΣ όψεις ζωγραφίζουν το CAD κείμενο: ο ΕΝΑΣ κατάλογος, σε φύλλο.
 *
 * Τον διαβάζουν **τρεις**, και γι' αυτό δεν ζει πια μέσα στον preloader του browser:
 *   - `cad-font-preload.ts` — ο καμβάς κατεβάζει το `url` από το `public/` (ADR-530)·
 *   - ο rasterizer του server (μικρογραφία · PNG δημοσίευσης, Next **και** Cloud Functions) —
 *     φορτώνει τα **ίδια** bytes από τα ενσωματωμένα αντίγραφα (`src/services/dxf-raster/cad-fonts/`)·
 *   - η πύλη **CHECK 3.67** (ADR-803) — «φορτώνεται κάθε υπόσχεση του πίνακα;», κειμενικά.
 * Ένας κατάλογος ⇒ ο server δεν μπορεί να ζωγραφίζει με άλλη όψη από την οθόνη (το μάθημα του
 * Autodesk Vault Job Processor: server με άλλες γραμματοσειρές ⇒ λάθος προεπισκοπήσεις).
 *
 * `cacheName` = η ΛΟΓΙΚΗ οικογένεια (ταιριάζει με τους στόχους του `FONT_SUBSTITUTION_TABLE`)·
 * `url` = το ΦΥΣΙΚΟ αρχείο κάτω από το `public/fonts/`.
 *
 * 🔑 **ΔΥΟ ΑΞΟΝΕΣ, ΚΑΙ Ο ΔΕΥΤΕΡΟΣ ΔΕΝ ΦΑΙΝΕΤΑΙ ΣΤΟΝ ΠΙΝΑΚΑ.** Ο `FONT_SUBSTITUTION_TABLE`
 * ονομάζει **οικογένειες** (`romand.shx → «Liberation Sans Bold»`)· ο `resolveEntityFont`
 * όμως συνθέτει και **όψεις από στυλ** (`faceNameFor`: `«<οικογένεια> Italic»` /
 * `«… Bold Italic»`) όταν η οντότητα DXF ζητά πλάγιο ή έντονο. Οι όψεις στυλ **δεν** είναι
 * υποσχέσεις του πίνακα — άρα η CHECK 3.67 δεν τις βλέπει — αλλά η απουσία τους παράγει
 * **ακριβώς την ίδια σιωπηλή υποβάθμιση**. Γι' αυτό είναι εδώ.
 *
 * ⚠️ **ΚΟΣΤΟΣ, ΜΕΤΡΗΜΕΝΟ**: 1.969.488 bytes έναντι 515.100 πριν (3,8×). Είναι αποδεκτό γιατί
 * η φόρτωση του browser είναι **μη μπλοκάρουσα**, γίνεται **μία φορά ανά συνεδρία**, και το
 * `public/` σερβίρεται με μακρά κρυφή μνήμη. Το `LiberationSans-Regular` είναι μάλιστα
 * **104 KB ΜΙΚΡΟΤΕΡΟ** από το Roboto που αντικατέστησε.
 *
 * 🔶 **ΔΗΛΩΜΕΝΟ ΕΠΟΜΕΝΟ ΒΗΜΑ, ΟΧΙ ΠΑΡΑΛΕΙΨΗ**: η φόρτωση θα μπορούσε να οδηγείται από το
 * **σχέδιο** και να κατεβάζει μόνο τις όψεις που χρειάζονται. **ΔΕΝ έγινε επίτηδες**: το
 * ADR-786 §4 αποδεικνύει ότι μια μέτρηση με όνομα γραμματοσειράς **πριν** αυτή υπάρξει στο
 * `document.fonts` **κλειδώνει** τη λάθος απάντηση για όλη τη συνεδρία (`BAND_CACHE`).
 *
 * Καμία εισαγωγή — προβάλλεται αυτούσιο στα Cloud Functions (ADR-874, CHECK 3.93).
 *
 * @module text-engine/fonts/cad-substitute-font-manifest
 * @see font-substitution-table.ts — οι υποσχέσεις (η αυθεντία του «τι»)
 * @see cad-font-preload.ts — ο καταναλωτής του browser
 */

export interface CadSubstituteFont {
  /** Logical substitute family (matches FONT_SUBSTITUTION_TABLE targets). */
  readonly cacheName: string;
  /** Physical font file served from public/fonts/. */
  readonly url: string;
}

/** Οι όψεις που ζωγραφίζει ο κύριος καμβάς — και, με τα ίδια bytes, ο rasterizer του server. */
export const CAD_SUBSTITUTE_FONTS: readonly CadSubstituteFont[] = [
  // Ο catch-all στόχος του πίνακα ('*' → «Liberation Sans»): ό,τι δεν αναγνωρίζεται καταλήγει
  // εδώ, οπότε είναι η όψη με τη μεγαλύτερη κάλυψη. Metric-compatible με Arial (6/6).
  { cacheName: 'Liberation Sans', url: '/fonts/LiberationSans-Regular.ttf' },
  // romans.shx/simplex.shx + bold ⇒ «Liberation Sans Bold»· ΚΑΙ ο ρητός στόχος του romand.shx.
  { cacheName: 'Liberation Sans Bold', url: '/fonts/LiberationSans-Bold.ttf' },
  // Άξονας στυλ (δες παραπάνω) — δεν τις υπόσχεται ο πίνακας, τις ζητά ο resolver.
  { cacheName: 'Liberation Sans Italic', url: '/fonts/LiberationSans-Italic.ttf' },
  { cacheName: 'Liberation Sans Bold Italic', url: '/fonts/LiberationSans-BoldItalic.ttf' },
  // txt.shx (μονοδιάστημο) ⇒ «Liberation Mono». Metric-compatible με Courier New (600/1000).
  { cacheName: 'Liberation Mono', url: '/fonts/LiberationMono-Regular.ttf' },
];
