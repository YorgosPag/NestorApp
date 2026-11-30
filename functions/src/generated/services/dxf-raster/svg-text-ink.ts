// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/svg-text-ink.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:3bd67213cc6fd84b8aa1db4b30f087a2f9e825bab7cd1c005c6fdddb7312b645

/**
 * ADR-922 §5.1 — Κείμενο DXF στο raster του server: ΑΛΗΘΙΝΑ περιγράμματα γλύφων, ποτέ `<text>`.
 *
 * Ως τώρα ο σειριοποιητής έγραφε `<text font-family="Arial">` σε resvg χωρίς **καμία** φορτωμένη
 * γραμματοσειρά (`loadSystemFonts: false`) ⇒ **μηδέν** κείμενο σε μικρογραφία, PNG δημοσίευσης και
 * PDF που το ενσωματώνει· και αγνοούσε στοίχιση / περιστροφή / πλάτος / κλίση / MTEXT. Τώρα ο ΕΝΑΣ
 * πυρήνας του viewer (`sceneTextInkOf`) δίνει τις καμπύλες σε κόσμο και εδώ γίνονται `d="M…Q…C…Z"`.
 * Το resvg μένει **χωρίς γραμματοσειρές** ⇒ ντετερμινιστικό σε κάθε μηχάνημα, ίδιο με την οθόνη.
 *
 * ⚠️ Οι όψεις πρέπει να είναι φορτωμένες ΠΡΙΝ (`ensureCadFontsRegistered`, ο γεννήτορας raster το
 * κάνει)· αλλιώς ο πυρήνας απαντά τίμια `null` και το κείμενο μετριέται στα `skippedEntities`.
 *
 * Προβάλλεται στα Cloud Functions (ADR-874 · CHECK 3.93) — μόνο σχετικές εισαγωγές.
 *
 * @module services/dxf-raster/svg-text-ink
 */

import {
  isSceneTextShape, sceneTextInkOf, type SceneTextInk, type WorldPathCommand,
} from '../../subapps/dxf-viewer/text-engine/outline/scene-text-ink';

/** Ένα σημείο κόσμου → «x y» στο σύστημα του καμβά SVG (ο καλών ξέρει την κλίμακα και την αναστροφή). */
export type SvgPointFormatter = (p: { readonly x: number; readonly y: number }) => string;

/**
 * Το μελάνι ενός κειμένου της αποθηκευμένης σκηνής, ή `null` (όχι κείμενο / δεν αποδίδεται).
 * `id` από την οντότητα· σταθερή εφεδρεία κατά θέση ώστε ο πυρήνας να έχει πάντα ταυτότητα.
 */
export function sceneEntityTextInk(
  entity: { readonly type: string; readonly [key: string]: unknown },
  index: number,
): SceneTextInk | null {
  if (!isSceneTextShape(entity)) return null;
  const id = typeof entity.id === 'string' ? entity.id : `scene-text-${index}`;
  return sceneTextInkOf(entity, id);
}

/** Εντολές κόσμου → SVG path data. Οι καμπύλες περνούν ως έχουν (ο μετασχηματισμός είναι affine). */
export function svgPathDataOf(commands: readonly WorldPathCommand[], at: SvgPointFormatter): string {
  const parts: string[] = [];
  for (const c of commands) {
    switch (c.type) {
      case 'M': case 'L': parts.push(`${c.type}${at(c.p)}`); break;
      case 'Q': parts.push(`Q${at(c.c)} ${at(c.p)}`); break;
      case 'C': parts.push(`C${at(c.c1)} ${at(c.c2)} ${at(c.p)}`); break;
      case 'Z': parts.push('Z'); break;
    }
  }
  return parts.join('');
}

/** Κάθε σημείο του μελανιού (σημεία ελέγχου μαζί — το κυρτό τους περίβλημα περιέχει την καμπύλη). */
export function forEachInkPoint(
  ink: SceneTextInk,
  visit: (p: { readonly x: number; readonly y: number }) => void,
): void {
  for (const c of ink.commands) {
    if (c.type === 'Z') continue;
    if (c.type === 'Q') visit(c.c);
    if (c.type === 'C') { visit(c.c1); visit(c.c2); }
    visit(c.p);
  }
}
