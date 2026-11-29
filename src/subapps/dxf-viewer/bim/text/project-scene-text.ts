/**
 * ADR-557 Φ-attachment — scene TEXT/MTEXT → flat `DxfText` projection SSoT.
 *
 * THE single helper that turns a raw scene text entity (whose height / content /
 * style live in a `textNode`, ADR-344) into the flat `DxfText` the grip-box math
 * (`resolveTextBox` / `applyTextGripDrag`) consumes. Reuses the SAME converter SSoT
 * (`resolveTextHeight` + `extractFlatText` + `extractFirstRunStyle`) the render/
 * hit-test pipeline uses, so the box a transform operates on matches the box the
 * grips were emitted from.
 *
 * WHY a shared module: BOTH the live ghost preview (`apply-entity-preview.ts`) AND the
 * commit (`grip-parametric-text-commits.ts`) must project the raw entity identically —
 * else preview ≠ commit. The preview previously fed the RAW entity straight to
 * `applyTextGripDrag`; its flat `height`/`text` are absent for in-app text, so
 * `resolveBoxHeight` fell back to the 2.5 DIMTXT default → a ~1.5×2.5 box instead of the
 * real one → the ghost jumped / vanished and a corner drag read as a whole-entity move
 * (Giorgio 2026-07-06). Routing both through this SSoT keeps them byte-identical.
 *
 * Zero React / DOM / canvas / THREE deps.
 *
 * 🔑 **ΤΟ ΕΝΑ ΣΗΜΕΙΟ ΟΠΟΥ Η ΚΛΙΜΑΚΑ ΣΧΕΔΙΟΥ ΑΓΓΙΖΕΙ ΤΟ ΚΕΙΜΕΝΟ.** Το ύψος βγαίνει από τον
 * `resolveTextHeightLive`, δηλαδή περνά από το λεξιλόγιο μεγέθους (`utils/entity-size.ts`)
 * με τη **ζωντανή** Κλίμακα σχεδίου. Επειδή ΟΛΟΙ οι γεωμετρικοί καταναλωτές —render,
 * ghost, λαβές, όρια, snap, εκτύπωση, 3D— περνούν από εδώ, δεν υπάρχει διαδρομή στην οποία
 * το κείμενο να μεγαλώνει αλλά το κουτί του να μένει πίσω. Ένα δεύτερο σημείο μετάφρασης
 * θα ήταν ακριβώς αυτή η διαδρομή.
 *
 * ⚠️ Άρα ΔΕΝ είναι πια «zero Firestore»: διαβάζει τον getter του `drawingScale` store
 * (καμία συνδρομή, ADR-040) — ίδια απόφαση και ίδιο σχήμα με το `rendering/hitTesting/
 * bounds-annotation.ts`, που καλεί `scaleBarModelHalfThicknessLive` από «καθαρό» μονοπάτι
 * ορίων. Η κλίμακα είναι κατάσταση της ΟΨΗΣ· ένα μέγεθος annotative δεν λύνεται χωρίς αυτήν.
 *
 * @see hooks/grips/grip-parametric-text-commits.ts — the commit consumer
 * @see rendering/ghost/apply-entity-preview.ts — the live-ghost consumer
 * @see hooks/canvas/dxf-text-style-extractor.ts — `resolveTextHeightLive`
 * @see bim/text/project-scene-text-core.ts — ο καθαρός πυρήνας (ADR-922 §5.1)
 */

import type { DxfText } from '../../canvas-v2/dxf-canvas/dxf-types';
import { resolveTextHeightLive } from '../../hooks/canvas/dxf-text-style-extractor';
import { projectSceneTextToDxfAt, type TextSceneShape } from './project-scene-text-core';

// ADR-922 §5.1 — ο καθαρός πυρήνας (σχήμα + προβολή με ρητό, ήδη λυμένο ύψος) ζει στο
// `project-scene-text-core.ts`· το σχήμα επανεξάγεται εδώ για τους υπάρχοντες καλούντες.
export type { TextSceneShape } from './project-scene-text-core';

/**
 * Scene TEXT/MTEXT → the flat `DxfText`, με τη **ζωντανή** Κλίμακα σχεδίου (ο δρόμος του καμβά).
 * Το ύψος **αφού** απαντηθεί το «σε τι μετριέται;»: `model` (ή απόν) ⇒ ίδια τιμή με πριν·
 * `paper` ⇒ mm χαρτιού × Κλίμακα σχεδίου, ο ΙΔΙΟΣ υπολογισμός που ήδη διπλώνει διαστάσεις,
 * πίνακες και scale-bar (`paperHeightToModel`).
 */
export function projectSceneTextToDxf(e: TextSceneShape, id: string): DxfText {
  return projectSceneTextToDxfAt(e, id, resolveTextHeightLive(e));
}

/**
 * Guarded scene-entity → `DxfText` projection — the SINGLE narrowing point every bounds/
 * culling consumer routes through. A scene TEXT/MTEXT entity carries `position` only
 * optionally, so a broad `Entity` (even narrowed to `text`/`mtext`) is NOT structurally a
 * `TextSceneShape`; each consumer would otherwise repeat the same `as`-cast + position
 * guard. Returns null when there's no position to project from (non-text / malformed) so
 * callers degrade to their empty-bounds path instead of producing NaN boxes.
 */
export function projectSceneEntityText(entity: unknown, id: string): DxfText | null {
  const shape = entity as TextSceneShape;
  if (!shape?.position) return null;
  return projectSceneTextToDxf(shape, id);
}
