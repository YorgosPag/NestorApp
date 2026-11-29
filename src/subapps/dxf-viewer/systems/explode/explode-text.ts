/**
 * ADR-733 — TEXT/MTEXT EXPLODE σε γεωμετρία (SSoT, pure): μετατρέπει ένα κείμενο στα
 * ΠΡΑΓΜΑΤΙΚΑ περιγράμματα των glyphs του (opentype outlines → κλειστά LWPOLYLINE contours),
 * σε world units — vector-first, ΟΧΙ το WMFOUT/WMFIN screen hack του AutoCAD TXTEXP.
 *
 * Σημασιολογία δύο σταδίων (ADR-733 §2.1):
 *   - Κάθε ΓΡΑΜΜΑ γίνεται ΜΙΑ επιλέξιμη μονάδα: glyph με ≥2 contours (π.χ. «Ο», «Β») →
 *     GroupEntity με μέλη τα contour polylines του· glyph με 1 contour → σκέτο polyline.
 *   - EXPLODE στο group ενός γράμματος = UNGROUP (ADR-575) → ωμά contours. Ήδη δουλεύει.
 *
 * Parity contract (ADR-635 Φ C.20/C.21): η διάταξη, τα περιγράμματα και το affine
 * local(y-down) → world(y-up) έρχονται από τον ΕΝΑ πυρήνα `text-engine/outline/text-outlines`
 * (ADR-922 §5.1), που περπατά ΤΟ ΙΔΙΟ `layoutTextBlock` με τον renderer — ό,τι βλέπει η οθόνη,
 * αυτό γίνεται γεωμετρία. Ο ίδιος πυρήνας τρέφει και τον rasterizer του server (μικρογραφία/
 * PNG δημοσίευσης), οπότε explode, οθόνη και server δεν μπορούν να διαφωνήσουν.
 *
 * Όρια Φ1 (ADR-733 §2.4): span που δεν λύνει σε φορτωμένη opentype γραμματοσειρά
 * (`resolveEntityFont` → null: italic, μη-bundled faces) ⇒ ΟΛΟ το entity επιστρέφει `null`
 * (no-op) — τίμιο «δεν γίνεται» αντί για λάθος γεωμετρία από το CSS fillText tier.
 *
 * FULL SSoT reuse — zero re-implemented geometry:
 *   - ΔΙΑΤΑΞΗ + ΠΕΡΙΓΡΑΜΜΑΤΑ + AFFINE → text-engine/outline/text-outlines (ADR-922 §5.1: ο ΕΝΑΣ
 *     πυρήνας «κείμενο → περιγράμματα», κοινός με τον server — εδώ μένει μόνο το flatten)
 *   - `flattenOtCommands`                     → utils/geometry/ot-path-flatten (ADR-608 πυρήνες)
 *   - `inheritEntityStyle` / `generateEntityId` / `createGroupEntity` → υπάρχοντα SSoTs
 *
 * @see systems/explode/explode-entity.ts (ο δρομολογητής EXPLODE — delegation εδώ)
 * @see docs/centralized-systems/reference/adrs/ADR-733-text-explode-to-geometry.md
 */

import type { Path as OtPath } from 'opentype.js';
import type { Point2D } from '../../rendering/types/Types';
import type { Entity, TextEntity, MTextEntity, LWPolylineEntity } from '../../types/entities';
import type { DxfText } from '../../canvas-v2/dxf-canvas/dxf-types';
// ADR-922 §5.1 — ο ΕΝΑΣ πυρήνας «κείμενο → περιγράμματα» (διάταξη, γλύφοι, διακοσμήσεις, affine).
import {
  textOutlinesOf, textLocalToWorld, decorationCorners, type TextOutlineFrame,
} from '../../text-engine/outline/text-outlines';
import { flattenOtCommands } from '../../utils/geometry/ot-path-flatten';
import { inheritEntityStyle } from '../entity-creation/inherit-entity-style';
import { generateEntityId } from '../entity-creation/utils';
import { createGroupEntity } from '../group/group-entity';
// Η οντότητα ΣΚΗΝΗΣ συνήθως ΔΕΝ κουβαλά το flat `textStyle` — ο renderer το παράγει από το
// textNode (πρώτο run + attachment) μέσω αυτού του SSoT. Χωρίς το ίδιο βήμα εδώ, ένα MTEXT
// με αγκύρωση MC/BR ή oblique θα γινόταν explode σαν TL/όρθιο (parity gap).
import { extractFirstRunStyle } from '../../hooks/canvas/dxf-text-style-extractor';

/**
 * Χορδική ανοχή flatten = ύψος span ÷ αυτό (ADR-733 §2.3): κλιμακώνεται με το μέγεθος του
 * κειμένου, ώστε οι καμπύλες να μένουν ομαλές σε κάθε λογικό zoom χωρίς εκρηκτικό αριθμό κορυφών.
 */
const CHORD_TOLERANCE_DIVISOR = 200;

/** Fallback ύψους — AutoCAD Standard DIMTXT default (mirror `TextRenderer.extractTextHeight`). */
const DEFAULT_TEXT_HEIGHT = 2.5;

/** Ύψος κειμένου με τις προτεραιότητες του renderer: height → fontSize → DIMTXT default. */
function textHeightOf(entity: TextEntity | MTextEntity): number {
  if (typeof entity.height === 'number' && entity.height > 0) return entity.height;
  if (typeof entity.fontSize === 'number' && entity.fontSize > 0) return entity.fontSize;
  return DEFAULT_TEXT_HEIGHT;
}

/**
 * Ίδιο cast με τον renderer (`entity as DxfText`), με εγγυημένα θετικό `height` και με το
 * flat `textStyle` ΠΑΡΑΓΟΜΕΝΟ από το textNode όταν λείπει (`extractFirstRunStyle` — το ίδιο
 * βήμα που κάνει ο scene→DxfText converter πριν φτάσει η οντότητα στον renderer).
 */
function toDxfText(entity: TextEntity | MTextEntity): DxfText {
  const flat = entity as unknown as DxfText;
  const textStyle = flat.textStyle ?? extractFirstRunStyle(entity);
  return { ...flat, height: textHeightOf(entity), ...(textStyle ? { textStyle } : {}) };
}

/** Σταθερό συμβόλαιο παραγώγων: κληρονομημένο στυλ + φρέσκο id + νέα γεωμετρία. */
interface DerivedContext {
  readonly frame: TextOutlineFrame;
  readonly styleBase: Record<string, unknown>;
  readonly layerId: string | undefined;
}

/** Κλειστό/ανοιχτό contour → LWPOLYLINE σε world coords· `null` σε μη-πεπερασμένη γεωμετρία. */
function makeContourPolyline(
  ctx: DerivedContext, points: readonly Point2D[], closed: boolean,
): LWPolylineEntity | null {
  const vertices = points.map((p) => textLocalToWorld(ctx.frame, p));
  for (const v of vertices) {
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) return null;
  }
  return {
    ...ctx.styleBase,
    id: generateEntityId(),
    type: 'lwpolyline',
    layerId: ctx.layerId,
    vertices,
    closed,
    selected: false,
  } as LWPolylineEntity;
}

/**
 * ΕΝΑ glyph → οι μονάδες του σταδίου 1: ≥2 contours → GroupEntity (το γράμμα ως ενιαία
 * επιλέξιμη μονάδα)· 1 contour → σκέτο polyline· κανένα μελάνι (κενό) → τίποτα.
 */
function glyphToEntities(ctx: DerivedContext, path: OtPath, tolerance: number): Entity[] {
  const contours = flattenOtCommands(path.commands, tolerance)
    .map((sub) => makeContourPolyline(ctx, sub.points, sub.closed))
    .filter((e): e is LWPolylineEntity => e !== null);
  if (contours.length >= 2) return [createGroupEntity(contours) as Entity];
  return contours;
}

/**
 * EXPLODE ενός TEXT/MTEXT στα glyph περιγράμματά του (στάδιο 1 — βλ. κεφαλίδα), ή `null`
 * όταν δεν γίνεται (γραμματοσειρά χωρίς outlines, κενό κείμενο) ώστε ο δρομολογητής να
 * κάνει no-op — το ίδιο συμβόλαιο με κάθε άλλη μη-explodable οντότητα.
 *
 * ADR-922 §5.1 — η διάταξη και τα περιγράμματα έρχονται από τον κοινό πυρήνα· εδώ μένει μόνο
 * ό,τι είναι δικό του explode: flatten, ομαδοποίηση ανά γράμμα, κληρονομιά στυλ, ids. Η σειρά
 * εκπομπής είναι η σειρά του πυρήνα (span-προς-span: γράμματα, μετά διακοσμήσεις) — ίδια με πριν.
 */
export function explodeTextEntity(entity: TextEntity | MTextEntity): Entity[] | null {
  const outlines = textOutlinesOf(toDxfText(entity));
  if (!outlines) return null;
  const ctx: DerivedContext = {
    frame: outlines.frame,
    styleBase: inheritEntityStyle(entity as Entity) as Record<string, unknown>,
    layerId: entity.layerId,
  };

  const out: Entity[] = [];
  for (const piece of outlines.pieces) {
    if (piece.kind === 'glyph') {
      out.push(...glyphToEntities(ctx, piece.path, piece.heightWorld / CHORD_TOLERANCE_DIVISOR));
      continue;
    }
    const rect = makeContourPolyline(ctx, decorationCorners(piece), true);
    if (rect) out.push(rect);
  }
  return out.length > 0 ? out : null;
}
