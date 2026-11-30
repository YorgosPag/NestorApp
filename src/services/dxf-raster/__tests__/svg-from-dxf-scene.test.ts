/**
 * Unit tests for the SSoT DXF → SVG serializer.
 *
 * These tests pin the exact SVG output for representative geometry so any
 * future edit that breaks the contract (e.g. drops Y-flip, forgets layer
 * colour resolution, loses closed-polyline → <polygon>) is caught before it
 * ships. The Cloud Function runs this exact file via the ADR-874 projection
 * (`functions/src/generated/`), so these pins cover both runtimes.
 */

import { serializeDxfSceneToSvg } from '../svg-from-dxf-scene';

describe('serializeDxfSceneToSvg', () => {
  it('📍 ADR-897 §3.7 — worldFrame is the exact inverse of what was painted (padding + letterbox, y up)', () => {
    const { svg, worldFrame } = serializeDxfSceneToSvg({
      entities: [{ type: 'line', layer: '0', start: { x: 0, y: 0 }, end: { x: 10, y: 5 } }],
      bounds: { min: { x: 0, y: 0 }, max: { x: 10, y: 5 } },
    }, { width: 300, height: 300, paddingRatio: 0.1 });
    expect(worldFrame).not.toBeNull();
    if (worldFrame === null) return;
    const match = /<line x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"/.exec(svg);
    expect(match).not.toBeNull();
    const [x1, y1, x2, y2] = (match ?? []).slice(1).map(Number);
    const toWorld = (px: number, py: number) => ({
      x: worldFrame.minX + (px / 300) * (worldFrame.maxX - worldFrame.minX),
      y: worldFrame.maxY - (py / 300) * (worldFrame.maxY - worldFrame.minY),
    });
    const start = toWorld(x1, y1);
    const end = toWorld(x2, y2);
    expect(start.x).toBeCloseTo(0, 2);
    expect(start.y).toBeCloseTo(0, 2);
    expect(end.x).toBeCloseTo(10, 2);
    expect(end.y).toBeCloseTo(5, 2);
  });

  it('worldFrame is null when nothing was framed', () => {
    expect(serializeDxfSceneToSvg({ entities: [] }).worldFrame).toBeNull();
  });

  it('produces an empty SVG when there are no entities', () => {
    const { svg, renderedEntities, skippedEntities } = serializeDxfSceneToSvg({ entities: [] });
    expect(renderedEntities).toBe(0);
    expect(skippedEntities).toBe(0);
    expect(svg).toContain('<svg');
    expect(svg).toContain('<rect');
    expect(svg).not.toContain('<line');
  });

  it('renders a single line with Y-flipped coordinates and bounds-derived scale', () => {
    const { svg, renderedEntities } = serializeDxfSceneToSvg({
      entities: [
        { type: 'line', layer: '0', start: { x: 0, y: 0 }, end: { x: 10, y: 10 } },
      ],
      bounds: { min: { x: 0, y: 0 }, max: { x: 10, y: 10 } },
    }, { width: 200, height: 200, paddingRatio: 0 });
    expect(renderedEntities).toBe(1);
    expect(svg).toMatch(/<line[^>]*x1="0"[^>]*y1="200"[^>]*x2="200"[^>]*y2="0"/);
  });

  it('emits <polygon> for closed polylines and <polyline> for open ones', () => {
    const { svg, renderedEntities } = serializeDxfSceneToSvg({
      entities: [
        { type: 'polyline', layer: '0', vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], closed: true },
        { type: 'polyline', layer: '0', vertices: [{ x: 0, y: 0 }, { x: 1, y: 1 }], closed: false },
      ],
      bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
    });
    expect(renderedEntities).toBe(2);
    expect(svg).toContain('<polygon');
    // ADR-922 §3.14 — an OPEN two-point path is written as the SVG segment `<line>` (identical pixels).
    expect(svg).toMatch(/<line [^>]*x1="240" y1="760" x2="960" y2="40"/);
    expect(svg).not.toMatch(/<polygon points="240,760 960,40"/);
  });

  it('resolves layer colour from scene.layers (falls back to defaultStroke)', () => {
    const { svg } = serializeDxfSceneToSvg({
      entities: [
        { type: 'line', layer: 'A', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
        { type: 'line', layer: 'B', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
      ],
      layers: { A: { color: '#ff0000', visible: true } },
      bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
    });
    expect(svg).toMatch(/<line[^>]*stroke="#ff0000"/);
    expect(svg).toMatch(/<line[^>]*stroke="#64748b"/);
  });

  it('ADR-922 §3.10 — white / near-white layer ink prints black on the light paper (lib/color/paper-ink)', () => {
    const { svg } = serializeDxfSceneToSvg({
      entities: [
        { type: 'line', layer: 'W', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
        { type: 'line', layer: 'N', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
      ],
      layers: { W: { color: '#ffffff', visible: true }, N: { color: '#f0f0f0', visible: true } },
      bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
    });
    expect(svg).not.toMatch(/stroke="#ffffff"/);
    expect(svg).not.toMatch(/stroke="#f0f0f0"/);
    expect(svg.match(/<line[^>]*stroke="#000000"/g)).toHaveLength(2);
  });

  it('skips entities on invisible layers', () => {
    const { renderedEntities, skippedEntities } = serializeDxfSceneToSvg({
      entities: [
        { type: 'line', layer: 'hidden', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
      ],
      layers: { hidden: { visible: false } },
      bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
    });
    expect(renderedEntities).toBe(0);
    expect(skippedEntities).toBe(1);
  });

  // ADR-922 §3.10 — ΕΝΑΣ κριτής (`isLayerRenderable`): ON **και** όχι FROZEN. Μετάλλαξη «μόνο `visible === false`» ⇒ κόκκινο.
  it('skips entities on FROZEN layers even when they are ON', () => {
    const { svg, renderedEntities, skippedEntities } = serializeDxfSceneToSvg({
      entities: [
        { type: 'line', layer: 'ISO', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
        { type: 'line', layer: 'WALLS', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
      ],
      layers: { ISO: { color: '#00ff00', visible: true, frozen: true }, WALLS: { color: '#ff0000' } },
      bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
    });
    expect(renderedEntities).toBe(1);
    expect(skippedEntities).toBe(1);
    expect(svg).not.toContain('#00ff00');
  });

  // ADR-922 §5.1 — το κείμενο ΔΕΝ γράφεται ποτέ ως `<text>` (το resvg δεν έχει γραμματοσειρές): χωρίς φορτωμένες
  // όψεις ο πυρήνας απαντά τίμια «δεν γίνεται» ⇒ παραλείπεται και ΜΕΤΡΙΕΤΑΙ. Με όψεις: `svg-text-ink.test.ts`.
  it('text without registered faces: skipped and counted, never a font-less <text>', () => {
    const { svg, renderedEntities, skippedEntities } = serializeDxfSceneToSvg({
      entities: [
        { type: 'text', layer: '0', position: { x: 0, y: 0 }, text: 'A & B <C>', height: 1 },
      ],
      bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } },
    });
    expect(svg).not.toContain('<text');
    expect(svg).not.toContain('A & B');
    expect(renderedEntities).toBe(0);
    expect(skippedEntities).toBe(1);
  });

  it('computes bounds when the scene omits them', () => {
    const { svg, renderedEntities } = serializeDxfSceneToSvg({
      entities: [
        { type: 'line', layer: '0', start: { x: -5, y: -5 }, end: { x: 5, y: 5 } },
      ],
    });
    expect(renderedEntities).toBe(1);
    expect(svg).toContain('<line');
  });
});
