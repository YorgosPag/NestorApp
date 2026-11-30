/**
 * ADR-955 — ο ΕΝΑΣ αναγνώστης εντολών ξέρει τα επίπεδα (OCG) του PDF: κάθε ζωγραφισμένη διαδρομή κουβαλά τη στοίβα `/OC`
 * της (εξωτερικό → εσωτερικό), και κάθε σημάδι της σελίδας (πινελιά · γέμισμα · κείμενο · εικόνα · σκίαση) μετριέται στο
 * επίπεδό του — η απάντηση στο «κενό;».
 */

import {
  markedContentEvents, paintedMarkChains, walkPaintedPaths, type PdfMarkOperators,
} from '../pdf-path-walker';

const OPS: PdfMarkOperators = {
  save: 1, restore: 2, transform: 3, constructPath: 4, moveTo: 5, lineTo: 6, curveTo: 7, curveTo2: 8, curveTo3: 9,
  closePath: 10, rectangle: 11, stroke: 12, closeStroke: 13, fill: 14, eoFill: 15, fillStroke: 16, eoFillStroke: 17,
  closeFillStroke: 18, closeEOFillStroke: 19, endPath: 20, paintFormXObjectBegin: 21, paintFormXObjectEnd: 22,
  beginMarkedContent: 90, beginMarkedContentProps: 91, endMarkedContent: 92,
  showText: 23, showSpacedText: 24, nextLineShowText: 25, nextLineSetSpacingShowText: 26, shadingFill: 27,
  paintImageXObject: 28, paintInlineImageXObject: 29, paintInlineImageXObjectGroup: 30, paintImageXObjectRepeat: 31,
  paintImageMaskXObject: 32, paintImageMaskXObjectGroup: 33, paintImageMaskXObjectRepeat: 34, paintSolidColorImageMask: 35,
};

type Op = readonly [number, (readonly unknown[] | null)?];
const program = (...ops: Op[]) => ({ fnArray: ops.map(([fn]) => fn), argsArray: ops.map(([, args]) => args ?? null) });
const line: Op = [OPS.constructPath, [[OPS.moveTo, OPS.lineTo], [0, 0, 5, 0], null]];
const ocg = (id: string) => ({ type: 'OCG', id });
const beginOc = (props: unknown): Op => [OPS.beginMarkedContentProps, ['OC', props]];
const END: Op = [OPS.endMarkedContent];

describe('walkPaintedPaths — στοίβα /OC', () => {
  it('εκτός επιπέδου ⇒ κενή στοίβα (πάντα ορατό)', () => {
    const { fnArray, argsArray } = program(line, [OPS.stroke]);
    expect(walkPaintedPaths(OPS, fnArray, argsArray)[0].oc).toEqual([]);
  });

  it('εμφωλευμένα OCG ⇒ εξωτερικό → εσωτερικό· το EMC κλείνει το σωστό', () => {
    const { fnArray, argsArray } = program(
      beginOc(ocg('1R')), beginOc(ocg('2R')), line, [OPS.stroke], END, line, [OPS.stroke], END, line, [OPS.stroke],
    );
    const painted = walkPaintedPaths(OPS, fnArray, argsArray);
    expect(painted.map((path) => path.oc)).toEqual([[ocg('1R'), ocg('2R')], [ocg('1R')], []]);
  });

  it('OCMD (πολλά επίπεδα) περνά αυτούσιο — την αποτίμηση την κάνει το pdf.js', () => {
    const ocmd = { type: 'OCMD', ids: ['1R', '2R'], policy: 'AnyOn' };
    const { fnArray, argsArray } = program(beginOc(ocmd), line, [OPS.stroke], END);
    expect(walkPaintedPaths(OPS, fnArray, argsArray)[0].oc).toEqual([ocmd]);
  });

  it('BMC / BDC που δεν είναι OC ανοίγουν επίπεδο στοίβας χωρίς να αλλάζουν την αλυσίδα', () => {
    const { fnArray, argsArray } = program(
      beginOc(ocg('1R')), [OPS.beginMarkedContent, ['Artifact']], [OPS.beginMarkedContentProps, ['Span', { MCID: 3 }]],
      line, [OPS.stroke], END, END, line, [OPS.stroke], END,
    );
    expect(walkPaintedPaths(OPS, fnArray, argsArray).map((path) => path.oc)).toEqual([[ocg('1R')], [ocg('1R')]]);
  });

  it('EMC χωρίς ανοιχτό επίπεδο (κακοσχηματισμένο) αγνοείται, όπως στο pdf.js', () => {
    const { fnArray, argsArray } = program(END, beginOc(ocg('1R')), line, [OPS.stroke], END);
    expect(walkPaintedPaths(OPS, fnArray, argsArray)[0].oc).toEqual([ocg('1R')]);
  });
});

describe('markedContentEvents', () => {
  it('η ακολουθία ανοιγμάτων/κλεισιμάτων, με το /OC μόνο όπου υπάρχει', () => {
    const { fnArray, argsArray } = program(beginOc(ocg('1R')), [OPS.beginMarkedContent, ['X']], END, END, line);
    expect(markedContentEvents(OPS, fnArray, argsArray)).toEqual([
      { kind: 'begin', tag: ocg('1R') }, { kind: 'begin', tag: null }, { kind: 'end' }, { kind: 'end' },
    ]);
  });
});

describe('paintedMarkChains — ό,τι αφήνει ίχνος', () => {
  it('πινελιά, γέμισμα, κείμενο, εικόνα, σκίαση μετρούν· clip (endPath) όχι', () => {
    const { fnArray, argsArray } = program(
      beginOc(ocg('1R')),
      line, [OPS.stroke], line, [OPS.fill], [OPS.showText], [OPS.paintImageXObject], [OPS.shadingFill],
      line, [OPS.endPath],
      END,
    );
    const chains = paintedMarkChains(OPS, fnArray, argsArray);
    expect(chains).toHaveLength(5);
    expect(chains.every((chain) => chain.length === 1 && chain[0].id === '1R')).toBe(true);
  });

  it('ζωγραφική χωρίς διαδρομή δεν είναι σημάδι', () => {
    const { fnArray, argsArray } = program([OPS.stroke]);
    expect(paintedMarkChains(OPS, fnArray, argsArray)).toEqual([]);
  });

  it('επίπεδο μόνο με γέμισμα/εικόνα ΔΕΝ είναι κενό (το μετράει), ενώ οι έλξεις βλέπουν μόνο πινελιές', () => {
    const { fnArray, argsArray } = program(beginOc(ocg('9R')), line, [OPS.fill], [OPS.paintImageXObject], END);
    expect(paintedMarkChains(OPS, fnArray, argsArray)).toHaveLength(2);
    expect(walkPaintedPaths(OPS, fnArray, argsArray).filter((path) => path.stroke)).toHaveLength(0);
  });
});
