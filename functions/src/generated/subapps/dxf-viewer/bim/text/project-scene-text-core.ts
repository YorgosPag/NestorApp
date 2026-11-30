// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/bim/text/project-scene-text-core.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:98637481bc3efc63c0ce4f19bf1880e4e632226da2b6b896d229b95c479d2a17

/**
 * ADR-557 Φ-attachment · ADR-922 §5.1 — scene TEXT/MTEXT → flat `DxfText`, ΚΑΘΑΡΟΣ πυρήνας.
 *
 * Η **μία** προβολή σκηνής → `DxfText` που τρώει ο renderer (`convertTextEntity`), οι λαβές, το
 * ghost, η εκτύπωση και το 3D. Εδώ ζει χωρίς store: το πλαίσιο κλίμακας το δίνει ο καλών, ώστε
 * ο server (μικρογραφία/PNG δημοσίευσης) να προβάλλει το κείμενο **ακριβώς** όπως ο καμβάς —
 * κείμενο από το `textNode` (όχι από τον μπαγιάτικο flat καθρέφτη), ύψος από το run, στυλ από
 * το πρώτο run. Ο ζωντανός δρόμος (`projectSceneTextToDxf`) ζει στο `project-scene-text.ts`.
 *
 * Zero React / DOM / canvas / THREE / store deps.
 *
 * @module bim/text/project-scene-text-core
 * @see bim/text/project-scene-text.ts — ο ζωντανός δρόμος του καμβά + επανεξαγωγές
 */

import type { Point2D } from '../../rendering/types/point2d';
import type { DxfTextShape } from '../../canvas-v2/dxf-canvas/dxf-text-shape';
import type { DxfTextNode } from '../../text-engine/types/text-ast.types';
import { extractFirstRunStyle } from '../../hooks/canvas/dxf-text-style-core';
import type { ScaleIndependentSize } from '../../utils/entity-size';
import { resolveEntityText } from '../../utils/text-node-utils';

/** Narrow scene shape needed to project a TEXT/MTEXT entity to a flat `DxfText`. */
export interface TextSceneShape {
  type: string;
  position: Point2D;
  text?: string;
  textNode?: DxfTextNode;
  height?: number;
  fontSize?: number;
  rotation?: number;
  width?: number;       // MTEXT frame
  widthFactor?: number; // simple-TEXT X-scale
  fontFamily?: string;  // ADR-526 Φ5a — flat-font fallback (imported / Τέκτονας text w/o run font)
  /** Η βάση μέτρησης του ύψους — απόν ⇒ `model` ⇒ ό,τι ίσχυε πάντα (βλ. `BaseEntity.annotationSize`). */
  annotationSize?: ScaleIndependentSize;
}

/**
 * Scene TEXT/MTEXT → the flat `DxfText` the grip adapter consumes. MTEXT carries its
 * real `width`; simple TEXT carries `widthFactor` (the discriminator the adapter reads).
 *
 * ADR-922 §5.1 — το ύψος χαρακτήρα (`height`, μονάδες κόσμου) δίνεται **ρητά**, ήδη λυμένο:
 * ο καμβάς περνά `resolveTextHeightLive(e)` (ζωντανή Κλίμακα σχεδίου — `projectSceneTextToDxf`),
 * ο server `resolveTextHeightIn(e, ctx)` με το πλαίσιο της αποθηκευμένης σκηνής. Όλα τα άλλα
 * πεδία βγαίνουν από τα ΙΔΙΑ βήματα — η μικρογραφία δεν διαφωνεί με την οθόνη.
 */
export function projectSceneTextToDxfAt(e: TextSceneShape, id: string, height: number): DxfTextShape {
  // ⚠️ ADR-344 Φ-3D fix (Giorgio 2026-07-28: «γράφω στο πεδίο, ο καμβάς κρατάει το αρχικό
  // κείμενο»). Εδώ έγραφε `e.text ?? extractFlatText(e.textNode)` — δηλαδή **ο καθρέφτης
  // νικούσε το canonical**. Το `textNode` είναι η αλήθεια (ADR-344): κάθε text command
  // (`ReplaceTextNodeCommand` κ.λπ.) γράφει ΕΚΕΙ. Το flat `.text` συγχρονιζόταν **μία φορά**,
  // στην εισαγωγή (`dxf-text-converters`: `plainText = extractFlatText(textNode)`) — και μετά
  // ποτέ. Αποτέλεσμα: κάθε εισαγμένο TEXT/MTEXT αποδιδόταν με το ΠΡΟ-ΕΠΕΞΕΡΓΑΣΙΑΣ κείμενο,
  // σε 2D **και** 3D, ενώ το AST ήταν σωστό — η επεξεργασία «δεν έπιανε» χωρίς κανένα σφάλμα.
  // Πλέον διαβάζει το SSoT `resolveEntityText` (textNode πρώτο, flat ως fallback για legacy
  // οντότητες χωρίς AST) — το ΙΔΙΟ που ήδη χρησιμοποιούσαν hit-test/bounds/click.
  const text = resolveEntityText(e);
  // ADR-557 Φ-attachment — carry the derived style (textAlign/textBaseline) so the box
  // SSoT (`resolveTextBox`, via `applyTextGripDrag`) is attachment-aware — i.e. the
  // transform matches the box the user grabbed (TL..BR), not a hard TL.
  const textStyle = extractFirstRunStyle(e);
  // ADR-526 Φ5a — flat `fontFamily` fallback (mirror `convertTextEntity`): when the run
  // style carries no font (imported / Τέκτονας text), fold the flat entity font into the
  // style so BOTH the live ghost AND the drag-sync ribbon render with the SAME font the
  // committed canvas shows — else the font dropped to the renderer default DURING a resize
  // drag (Giorgio 2026-07-07 «το Arial χάνεται όταν αλλάζει η διάσταση»).
  const finalStyle = e.fontFamily && !textStyle?.fontFamily
    ? { ...(textStyle ?? {}), fontFamily: e.fontFamily }
    : textStyle;
  return {
    id,
    type: 'text',
    visible: true,
    position: e.position,
    text,
    height,
    rotation: e.rotation,
    ...(finalStyle ? { textStyle: finalStyle } : {}),
    // 🐛 ADR-635 Φ C.20 — ΗΤΑΝ `e.type === 'mtext' ? {width} : {widthFactor}`. Το εισαγόμενο
    // MTEXT όμως **ισοπεδώνεται σε `type:'text'`** στον converter (`buildTextSceneEntity`), οπότε
    // έπεφτε πάντα στον κλάδο `widthFactor` και το πλάτος στήλης του (group 41) **χανόταν εδώ**
    // ακόμη κι όταν το είχαμε διαβάσει — δεύτερη, ανεξάρτητη διαρροή από αυτήν του εισαγωγέα.
    // Ο διαχωρισμός δεν χάνεται: το MTEXT δεν έχει ΠΟΤΕ `widthFactor` και το απλό TEXT δεν έχει
    // ΠΟΤΕ `width`, άρα «όποιο υπάρχει» δίνει το ίδιο αποτέλεσμα χωρίς να ρωτά τον τύπο.
    ...(e.width !== undefined && e.width > 0 ? { width: e.width } : {}),
    ...(e.widthFactor !== undefined ? { widthFactor: e.widthFactor } : {}),
    // ADR-557 — carry the node line-spacing so the grip/ghost box (`resolveLineSpacingRatio`)
    // reads the SAME factor the renderer does. Previously absent here → grip-drag box math for
    // a custom-line-spacing MTEXT silently assumed factor 1 (drift vs `convertTextEntity`).
    ...(e.textNode?.lineSpacing ? { lineSpacing: e.textNode.lineSpacing } : {}),
    // ADR-635 Φ C.20 — το AST περνά ΜΕ ΑΝΑΦΟΡΑ (κανένα clone, κανένα κόστος αντιγραφής): είναι
    // η μόνη πηγή του «ποιο run έχει ποιο χρώμα». Το flat `textStyle` παραμένει ως γρήγορη οδός.
    ...(e.textNode ? { textNode: e.textNode } : {}),
  };
}
