/**
 * ADR-941 Φ1 — `readVectorContent`: γραμμές με πινελιά → πολυγραμμές σε px της απόδοσης· γεμίσματα μετριούνται· κείμενα με
 * τρία σημεία· καμπύλες ισοπεδώνονται και καταλήγουν ΑΚΡΙΒΩΣ στο τέλος τους.
 */

import type { PdfPathOperators } from '@/services/pdf/pdf-path-walker';
import { flattenCubic, readVectorContent, type VectorSourcePage } from '../pdf-vector-content';

const OPS: PdfPathOperators = {
  save: 1, restore: 2, transform: 3, constructPath: 4, moveTo: 5, lineTo: 6, curveTo: 7, curveTo2: 8, curveTo3: 9,
  closePath: 10, rectangle: 11, stroke: 12, closeStroke: 13, fill: 14, eoFill: 15, fillStroke: 16, eoFillStroke: 17,
  closeFillStroke: 18, closeEOFillStroke: 19, endPath: 20, paintFormXObjectBegin: 21, paintFormXObjectEnd: 22,
  beginMarkedContent: 90, beginMarkedContentProps: 91, endMarkedContent: 92,
};

/** Σελίδα 200 pt ύψους· viewport κλίμακας `scale`: x·s, (200 − y)·s (όπως το pdf.js). */
function page(fnArray: number[], argsArray: (unknown[] | null)[], items: unknown[]): VectorSourcePage {
  return {
    getOperatorList: async () => ({ fnArray, argsArray }),
    getTextContent: async () => ({ items }),
    getViewport: ({ scale }) => ({ convertToViewportPoint: (x: number, y: number) => [x * scale, (200 - y) * scale] }),
  };
}

describe('readVectorContent', () => {
  it('πινελιά ⇒ πολυγραμμή σε px· γέμισμα ⇒ μετριέται, δεν εισάγεται', async () => {
    const content = await readVectorContent(page(
      [OPS.constructPath, OPS.stroke, OPS.constructPath, OPS.fill],
      [[[OPS.moveTo, OPS.lineTo], [10, 20, 30, 20], null], null, [[OPS.rectangle], [0, 0, 5, 5], null], null],
      [],
    ), OPS, 2);
    // ADR-955: κάθε πολυγραμμή κουβαλά τη στοίβα `/OC` της — κενή = εκτός επιπέδου (πάντα ορατή).
    expect(content.polylines).toEqual([{ points: [[20, 360], [60, 360]], closed: false, oc: [] }]);
    expect(content.skippedFills).toBe(1);
    // ADR-941 Δ21: το γέμισμα διαβάζεται και ως κλειστό πολύγωνο σε px — τεκμήριο (π.χ. γεμάτο βέλος), όχι οντότητα.
    expect(content.fills).toEqual([{ points: [[0, 400], [10, 400], [10, 390], [0, 390]], closed: true, oc: [] }]);
  });

  it('ορθογώνιο με πινελιά ⇒ κλειστή πολυγραμμή 4 κορυφών', async () => {
    const content = await readVectorContent(page([OPS.constructPath, OPS.stroke], [[[OPS.rectangle], [0, 0, 10, 20], null], null], []), OPS, 1);
    expect(content.polylines).toEqual([{ points: [[0, 200], [10, 200], [10, 180], [0, 180]], closed: true, oc: [] }]);
  });

  it('κείμενο: αρχή γραμμής βάσης + ένα em κατά μήκος + ένα em πάνω + τέλος από το πλάτος, σε px· κενά έξω', async () => {
    const content = await readVectorContent(page([], [], [
      { str: '4.12', transform: [10, 0, 0, 10, 50, 100], width: 18 },
      { str: 'A', transform: [10, 0, 0, 10, 0, 50] },
      { str: '   ', transform: [10, 0, 0, 10, 0, 0] },
      { type: 'beginMarkedContent' },
    ]), OPS, 2);
    // ADR-955: το μοναχικό `beginMarkedContent` ΔΕΝ έχει αντίστοιχο στο (κενό) operator list ⇒ οι ακολουθίες δεν
    // ταυτίζονται ⇒ `oc: null` = «άγνωστο επίπεδο» (ποτέ σιωπηλή ανάθεση).
    expect(content.texts).toEqual([
      { text: '4.12', origin: [100, 200], along: [120, 200], up: [100, 180], end: [136, 200], oc: null },
      { text: 'A', origin: [0, 300], along: [20, 300], up: [0, 280], end: [0, 300], oc: null }, // χωρίς πλάτος ⇒ τέλος = αρχή
    ]);
  });
});

describe('readVectorContent — επίπεδα κειμένων (ADR-955)', () => {
  const ocg = (id: string) => ({ type: 'OCG', id });
  const text = (str: string) => ({ str, transform: [10, 0, 0, 10, 0, 0], width: 10 });
  const begin = { type: 'beginMarkedContentProps', tag: 'OC' };
  const end = { type: 'endMarkedContent' };

  it('ίδια ακολουθία BDC/EMC ⇒ κάθε κείμενο παίρνει το /OC του ν-οστού ανοίγματος (εμφωλευμένα · εκτός επιπέδου = κενό)', async () => {
    const ops = [OPS.beginMarkedContentProps, OPS.beginMarkedContentProps, OPS.endMarkedContent, OPS.endMarkedContent];
    const args = [['OC', ocg('1R')], ['OC', ocg('2R')], null, null];
    const content = await readVectorContent(page(ops, args, [begin, text('Α'), begin, text('Β'), end, end, text('Γ')]), OPS, 1);
    expect(content.texts.map((t) => [t.text, t.oc])).toEqual([
      ['Α', [ocg('1R')]], ['Β', [ocg('1R'), ocg('2R')]], ['Γ', []],
    ]);
  });

  it('ακολουθίες που δεν ταυτίζονται ⇒ ΚΑΝΕΝΑ κείμενο δεν αποδίδεται σε επίπεδο (`null` = άγνωστο, ποτέ μαντεψιά)', async () => {
    const content = await readVectorContent(
      page([OPS.beginMarkedContentProps, OPS.endMarkedContent], [['OC', ocg('1R')], null], [begin, text('Α'), end, begin, text('Β'), end]),
      OPS, 1,
    );
    expect(content.texts.map((t) => t.oc)).toEqual([null, null]);
  });
});

describe('flattenCubic', () => {
  it('καταλήγει ακριβώς στο τέλος, με περισσότερα βήματα σε μεγαλύτερη καμπύλη', () => {
    const short = flattenCubic([0, 0], [1, 1], [2, 1], [3, 0]);
    const long = flattenCubic([0, 0], [100, 100], [200, 100], [300, 0]);
    expect(short[short.length - 1]).toEqual([3, 0]);
    expect(long[long.length - 1]).toEqual([300, 0]);
    expect(long.length).toBeGreaterThan(short.length);
  });
});
