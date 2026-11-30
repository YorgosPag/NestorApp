/**
 * ADR-922 §5.1 — Η ρίζα των όψεων CAD στα Cloud Functions: `functions/public/`.
 *
 * Τα `.ttf` εκεί είναι **byte-identical** αντίγραφα του `public/fonts/` της εφαρμογής, παραγόμενα από την
 * προβολή (`.functions-projection.json` → `assets`, ADR-874 · CHECK 3.93) — ποτέ με το χέρι. Ανεβαίνουν
 * με το `firebase deploy` (το `firebase.json` αγνοεί μόνο `node_modules` και `.git`).
 *
 * Η ρίζα λύνεται από **αυτό το αρχείο**, όχι από το `cwd` της διεργασίας (που η πλατφόρμα δεν εγγυάται):
 * ο tsc χτίζει `src/` → `lib/` χωρίς bundling, άρα `lib/shared/` → `../../public` = `functions/public`.
 * Αν η ρίζα είναι λάθος, η πρώτη απόδοση με κείμενο ΑΠΟΤΥΓΧΑΝΕΙ ρητά με τη διαδρομή (ποτέ σιωπηλά).
 */

import * as path from 'node:path';

import { fontFilesUnder, type CadFontBytesOf } from '../generated/services/dxf-raster/cad-fonts/cad-font-files';

export const FUNCTIONS_CAD_FONT_ROOT = path.resolve(__dirname, '..', '..', 'public');

export const functionsCadFontBytesOf: CadFontBytesOf = fontFilesUnder(FUNCTIONS_CAD_FONT_ROOT);
