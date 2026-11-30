/**
 * ADR-922 §3.15 B0 — a piece's own pen on the server paper device: a translucent BIM body tint lands as
 * `fill="#hex" fill-opacity="α"` (SVG 1.1), never as the solid opaque black `applyPlotColor` gave an `rgba()`;
 * a piece WITHOUT a pen is byte-identical to the §3.14 output (the layer ink, no opacity attribute).
 */
import type { InkPiece } from '../scene-entity-ink';
import { paperPenOf } from '../server-paper-pen';
import { svgElementOf, type SvgPen } from '../svg-ink-elements';

const fmt = (n: number): number => (Number.isFinite(n) ? Number(n.toFixed(3)) : 0);
const pen: SvgPen = {
  tx: (x) => x,
  ty: (y) => -y,
  fmt,
  scale: 1,
  strokeWidth: 0.5,
  background: '#ffffff',
  ...paperPenOf(1, 'mm', 50, 0.5),
};
const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
const LAYER_INK = '#333333';

describe('svgElementOf — fill-polygon paint', () => {
  it('no pen ⇒ the layer ink, opaque, no opacity attribute (§3.14 byte-identical)', () => {
    const piece: InkPiece = { kind: 'fill-polygon', points: square };
    expect(svgElementOf(piece, LAYER_INK, pen)).toBe('<polygon points="0,0 10,0 10,-10 0,-10" fill="#333333" stroke="none"/>');
  });

  it('translucent tint pen ⇒ its colour + fill-opacity, never opaque black', () => {
    const piece: InkPiece = { kind: 'fill-polygon', points: square, pen: { color: 'rgba(200, 80, 40, 0.2)', role: 'tint' } };
    const el = svgElementOf(piece, LAYER_INK, pen) ?? '';
    expect(el).toContain('fill="#c85028" fill-opacity="0.2"');
    expect(el).not.toContain('fill="#000000"');
  });

  it('opaque hex pen ⇒ colour only, no opacity attribute', () => {
    const piece: InkPiece = { kind: 'fill-polygon', points: square, pen: { color: '#c85028', role: 'fill' } };
    expect(svgElementOf(piece, LAYER_INK, pen)).toBe('<polygon points="0,0 10,0 10,-10 0,-10" fill="#c85028" stroke="none"/>');
  });
});

describe('svgElementOf — stroke paint', () => {
  it('translucent ink pen ⇒ full colour, opaque (lines never plot transparent)', () => {
    const piece: InkPiece = {
      kind: 'stroke',
      prim: { kind: 'path', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], closed: false },
      pen: { color: 'rgba(139, 94, 52, 0.55)' },
    };
    const el = svgElementOf(piece, LAYER_INK, pen) ?? '';
    expect(el).toContain('stroke="#8b5e34"');
    expect(el).not.toContain('stroke-opacity');
  });
});
