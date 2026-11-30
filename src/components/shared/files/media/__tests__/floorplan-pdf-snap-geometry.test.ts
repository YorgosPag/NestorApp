/**
 * ADR-340 · ADR-941 (2026-12-01) — η γεωμετρία έλξεων PDF ζει στον **ΙΔΙΟ κόσμο με την επικάλυψη μέτρησης**.
 *
 * 🔴 Το περιστατικό: τα διανύσματα έμεναν σε pixel εικόνας (Y κάτω) ενώ η επικάλυψη δουλεύει στον κόσμο του
 *   `rectBoundsToScene` (Y πάνω) ⇒ γεωμετρία καθρεφτισμένη κάθετα, κανένα σημάδι πάνω στις γραμμές — και κανένα test
 *   δεν το είδε, γιατί κανένα δεν έβαζε τις δύο πλευρές στο ίδιο κάδρο. Αυτό το κάνει: σημείο του PDF → γεωμετρία έλξεων →
 *   `worldToScreen` της επικάλυψης ⇒ πρέπει να πέσει στο pixel όπου το ζωγράφισε το pdf.js.
 */

import { computeFitTransform, rectBoundsToScene, screenToWorld, worldToScreen } from '@/lib/dxf-scene/scene-fit-transform';
import { readPdfSnapGeometry, type PdfSnapGeometryOps, type PdfSnapGeometryPage } from '../floorplan-pdf-snap-geometry';

const OPS: PdfSnapGeometryOps = {
  save: 1, restore: 2, transform: 3, constructPath: 4, moveTo: 5, lineTo: 6, curveTo: 7, curveTo2: 8, curveTo3: 9,
  closePath: 10, rectangle: 11, stroke: 12, closeStroke: 13, fill: 14, eoFill: 15, fillStroke: 16, eoFillStroke: 17,
  closeFillStroke: 18, closeEOFillStroke: 19, endPath: 20, paintFormXObjectBegin: 21, paintFormXObjectEnd: 22,
  beginMarkedContent: 90, beginMarkedContentProps: 91, endMarkedContent: 92,
  beginGroup: 23, endGroup: 24, paintImageXObject: 25, paintInlineImageXObject: 26, paintImageMaskXObject: 27,
};

const PAGE_W_PT = 300;
const PAGE_H_PT = 200;
const SCALE = 2; // px κόσμου ανά pt (≡ PDF_WORLD_SCALE)

/** Σελίδα 300 × 200 pt· viewport όπως το pdf.js: x·s, (200 − y)·s — αρχή πάνω-αριστερά, Y κάτω. */
function page(fnArray: number[], argsArray: (unknown[] | null)[], items: unknown[] = []): PdfSnapGeometryPage {
  return {
    getOperatorList: async () => ({ fnArray, argsArray }),
    getTextContent: async () => ({ items }),
    getViewport: ({ scale }) => ({
      width: PAGE_W_PT * scale,
      height: PAGE_H_PT * scale,
      convertToViewportPoint: (x: number, y: number) => [x * scale, (PAGE_H_PT - y) * scale],
    }),
  };
}

/** Γραμμή του PDF (10,20)→(30,150) σε pt σελίδας (Y πάνω, κάτω-αριστερά) — μη συμμετρική, ώστε η αναστροφή να φαίνεται. */
const STROKE = page([OPS.constructPath, OPS.stroke], [[[OPS.moveTo, OPS.lineTo], [10, 20, 30, 150], null], null]);

/** Όπου το ζωγραφίζει το pdf.js: pixel εικόνας. */
const imagePx = (x: number, y: number) => ({ x: x * SCALE, y: (PAGE_H_PT - y) * SCALE });

describe('readPdfSnapGeometry — ίδιος κόσμος με την επικάλυψη μέτρησης', () => {
  // Η επικάλυψη: κόσμος = rectBoundsToScene(worldSize), προσαρμογή 1:1 σε καμβά ίδιου μεγέθους (scale 1, offsets 0).
  const bounds = rectBoundsToScene(PAGE_W_PT * SCALE, PAGE_H_PT * SCALE);
  const fit = computeFitTransform(PAGE_W_PT * SCALE, PAGE_H_PT * SCALE, bounds);

  it('κάθε κορυφή, προβαλλόμενη από την επικάλυψη, πέφτει στο pixel όπου τη ζωγράφισε το pdf.js', async () => {
    const geometry = await readPdfSnapGeometry(STROKE, { OPS }, SCALE);
    if (geometry.medium !== 'vector') throw new Error('expected vector page');
    const [entity] = geometry.entities;
    if (!('vertices' in entity) || !Array.isArray(entity.vertices)) throw new Error('expected polyline');
    const onScreen = entity.vertices.map((v: { x: number; y: number }) => worldToScreen(v.x, v.y, bounds, fit));
    expect(onScreen[0].x).toBeCloseTo(imagePx(10, 20).x, 9);
    expect(onScreen[0].y).toBeCloseTo(imagePx(10, 20).y, 9);
    expect(onScreen[1].x).toBeCloseTo(imagePx(30, 150).x, 9);
    expect(onScreen[1].y).toBeCloseTo(imagePx(30, 150).y, 9);
  });

  it('ο κέρσορας πάνω στο ζωγραφισμένο pixel δίνει σημείο κόσμου ΠΑΝΩ στην κορυφή (όχι στο είδωλό της)', async () => {
    const geometry = await readPdfSnapGeometry(STROKE, { OPS }, SCALE);
    if (geometry.medium !== 'vector') throw new Error('expected vector page');
    const [entity] = geometry.entities;
    if (!('vertices' in entity) || !Array.isArray(entity.vertices)) throw new Error('expected polyline');
    const px = imagePx(30, 150);
    const cursorWorld = screenToWorld(px.x, px.y, bounds, fit);
    expect(entity.vertices[1].x).toBeCloseTo(cursorWorld.x, 9);
    expect(entity.vertices[1].y).toBeCloseTo(cursorWorld.y, 9);
  });

  it('τα κείμενα περνούν στον ίδιο κόσμο (όλα τα σημεία τους)', async () => {
    const geometry = await readPdfSnapGeometry(
      page([], [], [{ str: '4.12', transform: [10, 0, 0, 10, 50, 100], width: 18 }]), { OPS }, SCALE,
    );
    if (geometry.medium !== 'vector') throw new Error('expected vector page');
    const [text] = geometry.texts;
    const origin = worldToScreen(text.origin[0], text.origin[1], bounds, fit);
    const up = worldToScreen(text.up[0], text.up[1], bounds, fit);
    expect([origin.x, origin.y]).toEqual([imagePx(50, 100).x, imagePx(50, 100).y]);
    expect([up.x, up.y]).toEqual([imagePx(50, 110).x, imagePx(50, 110).y]);
  });

  it('σάρωση (εικόνα που καλύπτει τη σελίδα) ⇒ `raster`, καμία γεωμετρία από διανύσματα', async () => {
    const scanned = page(
      [OPS.transform, OPS.paintImageXObject],
      [[PAGE_W_PT, 0, 0, PAGE_H_PT, 0, 0], ['img_1', 3000, 2000]],
    );
    // ADR-955: και η σάρωση μετρά σημάδια ανά επίπεδο (εδώ κανένα OCG ⇒ κενός χάρτης).
    await expect(readPdfSnapGeometry(scanned, { OPS }, SCALE)).resolves.toEqual({ medium: 'raster', layerMarks: new Map() });
  });
});
