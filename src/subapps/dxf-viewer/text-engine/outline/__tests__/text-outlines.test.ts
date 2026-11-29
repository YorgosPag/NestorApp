/**
 * ADR-922 §5.1 — ο ΕΝΑΣ πυρήνας «κείμενο → περιγράμματα» (`textOutlinesOf`), με την ΑΛΗΘΙΝΗ όψη.
 *
 * 🔑 **Γιατί πραγματικό Liberation και όχι stub**: ο server θα φορτώνει ΑΚΡΙΒΩΣ αυτά τα bytes
 * (`public/fonts/LiberationSans-Regular.ttf`, μέσω `registerFontBytes`). Ένα stub θα επαλήθευε
 * τα μαθηματικά της διάταξης, αλλά όχι ότι τα ελληνικά έχουν γλύφους, ότι τα περιγράμματα
 * είναι καμπύλες, ή ότι το `.notdef` μετριέται — δηλαδή ό,τι θα δει ο άνθρωπος στη μικρογραφία.
 *
 * Οι αξιώσεις στοίχισης είναι **σχέσεις** με τον ΙΔΙΟ μετρητή που χρησιμοποιεί η διάταξη
 * (`measureTextAdvanceWorld`), όχι καρφωμένοι αριθμοί: κλειδώνουν την αγκύρωση, όχι τον μετρητή.
 */

import * as fs from 'fs';
import * as path from 'path';
import type { DxfText } from '../../../canvas-v2/dxf-canvas/dxf-types';
import type { Point2D } from '../../../rendering/types/Types';
import { textOutlinesOf, textLocalToWorld, type TextOutlines } from '../text-outlines';
import { registerFontBytes } from '../../fonts/font-bytes';
import { fontCache } from '../../fonts/font-cache';
import { clearGlyphPathCache } from '../../fonts/glyph-path-cache';
import { __resetCapHeightCache } from '../../fonts/text-height-scale';
import { measureTextAdvanceWorld } from '../../fonts/text-advance';
import { advanceStyleOf } from '../../../bim/text/text-advance-style';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const H = 300; // το ύψος του «100.00» στο «2ος Όροφος»
const POS = { x: 1000, y: 2000 };

function readFontBytes(file: string): ArrayBuffer {
  const buf = fs.readFileSync(path.join(REPO_ROOT, 'public', 'fonts', file));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

const mkText = (text: string, extra: Partial<DxfText> = {}): DxfText =>
  ({ id: 't', type: 'text', visible: true, position: POS, text, height: H, ...extra } as DxfText);

/** Τα σημεία (άκρα + σημεία ελέγχου) ενός γλύφου στον κόσμο. */
function glyphWorldPoints(o: TextOutlines, glyphIndex: number): Point2D[] {
  const glyphs = o.pieces.filter((p) => p.kind === 'glyph');
  const piece = glyphs[glyphIndex];
  if (!piece || piece.kind !== 'glyph') throw new Error(`no glyph #${glyphIndex}`);
  const pts: Point2D[] = [];
  for (const c of piece.path.commands) {
    if (c.type === 'Z') continue;
    pts.push(textLocalToWorld(o.frame, { x: c.x, y: c.y }));
    if (c.type === 'Q' || c.type === 'C') pts.push(textLocalToWorld(o.frame, { x: c.x1, y: c.y1 }));
    if (c.type === 'C') pts.push(textLocalToWorld(o.frame, { x: c.x2, y: c.y2 }));
  }
  return pts;
}

function outlinesOf(text: DxfText): TextOutlines {
  const o = textOutlinesOf(text);
  if (!o) throw new Error('expected outlines, got null');
  return o;
}

const glyphCount = (o: TextOutlines): number => o.pieces.filter((p) => p.kind === 'glyph').length;
const minX = (pts: readonly Point2D[]): number => Math.min(...pts.map((p) => p.x));

beforeAll(() => {
  registerFontBytes('Liberation Sans', readFontBytes('LiberationSans-Regular.ttf'));
});

afterAll(() => {
  fontCache.clear();
  clearGlyphPathCache();
  __resetCapHeightCache();
});

describe('ADR-922 §5.1 — textOutlinesOf: γλύφοι από την αληθινή όψη', () => {
  it('ελληνικά: ένας γλύφος ανά γράμμα, κανένας δεν λείπει', () => {
    const o = outlinesOf(mkText('Όροφος'));
    expect(glyphCount(o)).toBe(6);
    expect(o.missingGlyphs).toBe(0);
    for (const p of o.pieces) {
      if (p.kind === 'glyph') expect(p.path.commands.length).toBeGreaterThan(0);
    }
  });

  it('τα περιγράμματα είναι ΚΑΜΠΥΛΕΣ (όχι ήδη σπασμένες γραμμές) — ο server τις κρατά ακέραιες', () => {
    const o = outlinesOf(mkText('Ο'));
    const piece = o.pieces[0];
    expect(piece.kind).toBe('glyph');
    if (piece.kind !== 'glyph') return;
    expect(piece.path.commands.some((c) => c.type === 'Q' || c.type === 'C')).toBe(true);
  });

  it('χαρακτήρας χωρίς γλύφο ΜΕΤΡΙΕΤΑΙ (το «Missing SHX» μας), δεν χάνεται σιωπηλά', () => {
    expect(outlinesOf(mkText('漢A')).missingGlyphs).toBe(1);
  });

  it('τα κενά δεν μετριούνται ως γλύφοι που λείπουν', () => {
    expect(outlinesOf(mkText('A B')).missingGlyphs).toBe(0);
  });

  it('κενό κείμενο ⇒ κανένα μελάνι, όχι null', () => {
    const o = outlinesOf(mkText(''));
    expect(o.pieces).toHaveLength(0);
  });
});

describe('ADR-922 §5.1 — όρια: τίμιο «δεν γίνεται»', () => {
  it('καμία φορτωμένη όψη ⇒ null, όχι λάθος γεωμετρία', () => {
    // ⚠️ Άδειο cache και ΚΑΝΕΝΑ ζητημένο στυλ: η διάταξη μετρά πριν φτάσει ο πυρήνας στο `null`,
    // και ένα ζητημένο `italic` χωρίς όψη θα ήταν τυφλή μέτρηση (CHECK 3.64). Χωρίς στυλ η
    // ονομαστική βαθμίδα απαντά ακριβώς ό,τι ρωτήθηκε — και εδώ κρίνεται μόνο το `null`.
    fontCache.clear();
    clearGlyphPathCache();
    try {
      expect(textOutlinesOf(mkText('A'))).toBeNull();
    } finally {
      registerFontBytes('Liberation Sans', readFontBytes('LiberationSans-Regular.ttf'));
    }
  });

  it('μη θετικό ύψος ⇒ null', () => {
    expect(textOutlinesOf(mkText('A', { height: 0 }))).toBeNull();
    expect(textOutlinesOf(mkText('A', { height: Number.NaN }))).toBeNull();
  });
});

describe('ADR-922 §5.1 — στοίχιση: ο ΙΔΙΟΣ κανόνας με τον καμβά', () => {
  const startX = (textAlign: 'left' | 'center' | 'right'): number =>
    minX(glyphWorldPoints(outlinesOf(mkText('100.00', { textStyle: { textAlign } })), 0));
  it('κέντρο: μετατόπιση ΑΚΡΙΒΩΣ μισού πλάτους· δεξιά: ολόκληρου', () => {
    // ⚠️ Μέσα στο `it`, ΟΧΙ στο σώμα του `describe`: εκείνο τρέχει πριν το `beforeAll` φορτώσει
    // την όψη, οπότε ο μετρητής θα απαντούσε με τη μονοδιάστημη βαθμίδα (μετρήθηκε: 1080 αντί 1333,7).
    const advance = measureTextAdvanceWorld('100.00', H, advanceStyleOf(mkText('100.00')));
    expect(advance).toBeGreaterThan(0);
    expect(startX('left') - startX('center')).toBeCloseTo(advance / 2, 6);
    expect(startX('left') - startX('right')).toBeCloseTo(advance, 6);
  });
});

describe('ADR-922 §5.1 — περιστροφή και πολλές γραμμές', () => {
  it('90°: κάθε σημείο = R(90°)·(σημείο χωρίς περιστροφή − θέση) + θέση', () => {
    const flat = glyphWorldPoints(outlinesOf(mkText('A')), 0);
    const turned = glyphWorldPoints(outlinesOf(mkText('A', { rotation: 90 })), 0);
    expect(turned).toHaveLength(flat.length);
    flat.forEach((p, i) => {
      expect(turned[i].x).toBeCloseTo(POS.x - (p.y - POS.y), 6);
      expect(turned[i].y).toBeCloseTo(POS.y + (p.x - POS.x), 6);
    });
  });

  it('η δεύτερη γραμμή κάθεται ΚΑΤΩ από την πρώτη, στο ίδιο x, κατά περισσότερο από ένα ύψος', () => {
    const o = outlinesOf(mkText('A\nA'));
    expect(glyphCount(o)).toBe(2);
    const [first, second] = [glyphWorldPoints(o, 0), glyphWorldPoints(o, 1)];
    expect(second[0].x).toBeCloseTo(first[0].x, 6);
    expect(first[0].y - second[0].y).toBeGreaterThan(H);
  });
});
