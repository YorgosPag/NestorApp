/**
 * 🏢 ENTERPRISE: DXF Text Style Extractor — ο ΖΩΝΤΑΝΟΣ αναγνώστης ύψους + επανεξαγωγές.
 *
 * ADR-922 §5.1 — τα καθαρά βήματα (στυλ πρώτου run, κατακόρυφη αγκύρωση, ύψος ως πρόθεση,
 * ύψος σε δοσμένο πλαίσιο κλίμακας) ζουν στο `dxf-text-style-core.ts`, ώστε να τρέχουν και
 * στον server χωρίς το zustand store. Εδώ μένει **μόνο** ό,τι διαβάζει τη ζωντανή Κλίμακα
 * σχεδίου, και επανεξάγονται τα καθαρά για τους υπάρχοντες καλούντες (κανένας δεν άλλαξε).
 *
 * ADR-344 Phase 6.E — textNode-aware style/height resolution.
 */

import type { SceneUnits } from '../../utils/scene-units';
// Το ζωντανό `drawingScale` SSoT (ADR-375 Φ B.2). Ανάγνωση getter τη στιγμή της κλήσης —
// **καμία συνδρομή** (ADR-040), ακριβώς όπως `tableMmToWorldLive` / `scaleBarModelHalfThicknessLive`.
import { useDrawingScaleStore } from '../../state/drawing-scale-store';
import { resolveTextHeightIn, type TextStyledEntity } from './dxf-text-style-core';

export {
  resolveVerticalAnchor,
  extractFirstRunStyle,
  resolveTextHeight,
  resolveTextSize,
  resolveTextHeightIn,
} from './dxf-text-style-core';
export type { TextStyledEntity } from './dxf-text-style-core';

/**
 * Το ίδιο, με τη **ζωντανή** Κλίμακα σχεδίου (ADR-375) — ο δρόμος που χρησιμοποιεί κάθε
 * γεωμετρικός καταναλωτής (render, hit-test, όρια, snap, εκτύπωση, 3D, εξαγωγή).
 *
 * Ανάγνωση getter τη στιγμή της κλήσης, **καμία συνδρομή** (ADR-040 κανόνας #2): η κλίμακα
 * αλλάζει ~μία φορά ανά χειρονομία χρήστη, όχι ανά καρέ, και το bitmap cache ήδη ακυρώνεται
 * σε αλλαγή της (`dxf-bitmap-cache-key.ts` → `drawingScale` στο κλειδί).
 *
 * `sceneUnits` προεπιλογή `'mm'` — η κανονική μονάδα της σκηνής (ADR-462) και η **ίδια**
 * προεπιλογή που έχουν ήδη τα `tableMmToWorldLive` / `scaleBarModelHalfThicknessLive`.
 * Δεύτερη σύμβαση εδώ θα σήμαινε ότι πίνακας και κείμενο διαφωνούν σε σκηνή σε μέτρα.
 */
export function resolveTextHeightLive(
  entity: TextStyledEntity,
  sceneUnits: SceneUnits = 'mm',
): number {
  return resolveTextHeightIn(entity, {
    drawingScale: useDrawingScaleStore.getState().drawingScale,
    sceneUnits,
  });
}
