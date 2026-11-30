// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/text-engine/outline/scene-text-ink.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:4e560442c46368c21cf440dc1aecb9f11ce1af1c932b8a812af3fe21e78775c1

/**
 * ADR-922 §5.1 — Ένα κείμενο της ΑΠΟΘΗΚΕΥΜΕΝΗΣ σκηνής → οι ΑΛΗΘΙΝΕΣ καμπύλες των γραμμάτων του,
 * σε συντεταγμένες κόσμου (y πάνω). Η μία απάντηση του server στο «τι μελάνι αφήνει αυτό το κείμενο;».
 *
 * Τρία βήματα, όλα SSoT του καμβά — κανένα δεύτερο:
 *   1. `projectSceneTextToDxfAt` — η ΙΔΙΑ προβολή σκηνή → `DxfText` (κείμενο από `textNode`, στυλ
 *      από το πρώτο run, στοίχιση/πλάτος/MTEXT)· ύψος από `resolveTextHeightIn` στο πλαίσιο της σκηνής·
 *   2. `textOutlinesOf` — ο ΕΝΑΣ πυρήνας περιγραμμάτων (ίδιος με explode/καμβά)·
 *   3. `textLocalToWorld` — το affine του κειμένου, **ακριβές** σε σημεία ελέγχου Bézier ⇒ καμία
 *      ισοπέδωση, καμία απώλεια.
 * Δύο καταναλωτές, μία μέτρηση: ο σειριοποιητής SVG (ζωγραφική) και το `publish-ink-bounds` (όρια).
 *
 * Φορητό: μόνο φύλλα (προβάλλεται στα Cloud Functions, ADR-874 · CHECK 3.93).
 *
 * @module text-engine/outline/scene-text-ink
 * @see text-engine/outline/text-outlines.ts — ο πυρήνας
 */

import type { PathCommand } from 'opentype.js';
import type { Point2D } from '../../rendering/types/point2d';
import { projectSceneTextToDxfAt, type TextSceneShape } from '../../bim/text/project-scene-text-core';
import { resolveTextHeightIn } from '../../hooks/canvas/dxf-text-style-core';
import type { SizeContext } from '../../utils/entity-size';
import { DEFAULT_DRAWING_SCALE } from '../../config/drawing-scale-defaults';
import { decorationCorners, textLocalToWorld, textOutlinesOf, type TextOutlineFrame } from './text-outlines';
import type { DxfTextShape } from '../../canvas-v2/dxf-canvas/dxf-text-shape';

/** Μία εντολή διαδρομής σε κόσμο — το λεξιλόγιο του SVG `d` (M/L/Q/C/Z), χωρίς μορφοποίηση. */
export type WorldPathCommand =
  | { readonly type: 'M' | 'L'; readonly p: Point2D }
  | { readonly type: 'Q'; readonly c: Point2D; readonly p: Point2D }
  | { readonly type: 'C'; readonly c1: Point2D; readonly c2: Point2D; readonly p: Point2D }
  | { readonly type: 'Z' };

/** Το μελάνι ενός κειμένου: εντολές σε κόσμο + πόσοι χαρακτήρες δεν είχαν γλύφο (`.notdef`). */
export interface SceneTextInk {
  readonly commands: readonly WorldPathCommand[];
  readonly missingGlyphs: number;
}

/**
 * Το πλαίσιο μεγέθους μιας ΑΠΟΘΗΚΕΥΜΕΝΗΣ σκηνής: δεν κρατά ούτε μονάδες ούτε κλίμακα σχεδίου, άρα ισχύουν οι
 * **ίδιες** προεπιλογές με τον καμβά (`resolveTextHeightLive`: `'mm'` + `DEFAULT_DRAWING_SCALE`). Για βάση
 * `model` (σήμερα ΚΑΘΕ κείμενο) η κλίμακα δεν συμμετέχει — μετρά μόνο για βάση `paper` (ADR-entity-size).
 */
export const PERSISTED_SCENE_TEXT_SIZE_CONTEXT: SizeContext = { drawingScale: DEFAULT_DRAWING_SCALE, sceneUnits: 'mm' };

/** Το ελάχιστο σχήμα που χρειάζεται: θέση αριθμητική, κείμενο ή AST. */
export function isSceneTextShape<T extends { readonly type: string }>(e: T): e is T & TextSceneShape {
  if (e.type !== 'text' && e.type !== 'mtext') return false;
  const p: unknown = 'position' in e ? e.position : undefined;
  if (typeof p !== 'object' || p === null) return false;
  return 'x' in p && typeof p.x === 'number' && 'y' in p && typeof p.y === 'number';
}

function pushGlyph(out: WorldPathCommand[], frame: TextOutlineFrame, commands: readonly PathCommand[]): void {
  const w = (x: number, y: number): Point2D => textLocalToWorld(frame, { x, y });
  for (const c of commands) {
    switch (c.type) {
      case 'M': case 'L': out.push({ type: c.type, p: w(c.x, c.y) }); break;
      case 'Q': out.push({ type: 'Q', c: w(c.x1, c.y1), p: w(c.x, c.y) }); break;
      case 'C': out.push({ type: 'C', c1: w(c.x1, c.y1), c2: w(c.x2, c.y2), p: w(c.x, c.y) }); break;
      case 'Z': out.push({ type: 'Z' }); break;
    }
  }
}

/**
 * Το μελάνι ενός κειμένου της σκηνής, ή `null` όταν δεν γίνεται (ύψος μη θετικό, όψη μη φορτωμένη —
 * ο καλών φορτώνει πρώτα τις όψεις). Κενό κείμενο ⇒ κενές εντολές (κανένα μελάνι), όχι `null`.
 */
export function sceneTextInkOf(
  entity: TextSceneShape, id: string, ctx: SizeContext = PERSISTED_SCENE_TEXT_SIZE_CONTEXT,
): SceneTextInk | null {
  return textShapeInkOf(projectSceneTextToDxfAt(entity, id, resolveTextHeightIn(entity, ctx)));
}

/**
 * ADR-922 §3.14 — ένα ήδη προβεβλημένο `DxfTextShape` → μελάνι σε κόσμο. Το δεύτερο μισό του
 * `sceneTextInkOf`, ώστε και τα κείμενα που ΔΕΝ είναι οντότητες κειμένου (ο αριθμός μιας διάστασης)
 * να περνούν από τον ΙΔΙΟ πυρήνα περιγραμμάτων. `null` όταν δεν γίνεται (όψη μη φορτωμένη).
 */
export function textShapeInkOf(text: DxfTextShape): SceneTextInk | null {
  const outlines = textOutlinesOf(text);
  if (!outlines) return null;
  const out: WorldPathCommand[] = [];
  for (const piece of outlines.pieces) {
    if (piece.kind === 'glyph') {
      pushGlyph(out, outlines.frame, piece.path.commands);
      continue;
    }
    const [a, ...rest] = decorationCorners(piece).map((p) => textLocalToWorld(outlines.frame, p));
    out.push({ type: 'M', p: a });
    for (const p of rest) out.push({ type: 'L', p });
    out.push({ type: 'Z' });
  }
  return { commands: out, missingGlyphs: outlines.missingGlyphs };
}
