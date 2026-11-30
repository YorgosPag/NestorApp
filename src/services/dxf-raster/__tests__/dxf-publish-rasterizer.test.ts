/**
 * @fileoverview 🖼️ **ADR-922 — DXF → PNG σε ποιότητα αγγελίας** (πραγματικό resvg, κανένα mock).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | σταθερό πλαίσιο αντί αναλογιών σχεδίου | «αναλογίες» |
 * | χωρίς όριο αναλογίας (λωρίδα 1×40) | «όριο» |
 * | η μονοχρωμία ανοίγει κρυφά επίπεδα | «κρυφά επίπεδα» |
 * | το PNG δεν είναι PNG / λάθος διαστάσεις | «απόδοση» |
 * | το FROZEN layer βγαίνει στον κόσμο (μόνο OFF κρύβεται) | «παγωμένα» |
 * | το πλαίσιο = όρια viewer, όχι μελάνι | «πλαίσιο = μελάνι» |
 */

import { DXF_PUBLISH_LONG_EDGE_PX, publishCanvasOf, rasterizeDxfForPublication } from '../dxf-publish-rasterizer';

const bounds = (w: number, h: number) => ({ min: { x: 0, y: 0 }, max: { x: w, y: h } });

describe('publishCanvasOf — το πλαίσιο έχει τις αναλογίες του σχεδίου', () => {
  it('οριζόντιο 3:2 · κατακόρυφο 1:2 — η μακριά πλευρά είναι πάντα το ίδιο μήκος', () => {
    expect(publishCanvasOf(bounds(30, 20))).toEqual({ width: DXF_PUBLISH_LONG_EDGE_PX, height: 2000 });
    expect(publishCanvasOf(bounds(10, 20))).toEqual({ width: 1500, height: DXF_PUBLISH_LONG_EDGE_PX });
  });

  it('όριο αναλογίας 4:1 — μια λωρίδα δεν γίνεται εικόνα 3000×75', () => {
    expect(publishCanvasOf(bounds(400, 10))).toEqual({ width: DXF_PUBLISH_LONG_EDGE_PX, height: 750 });
    expect(publishCanvasOf(bounds(10, 400))).toEqual({ width: 750, height: DXF_PUBLISH_LONG_EDGE_PX });
  });

  it('χωρίς όρια / εκφυλισμένα όρια ⇒ 4:3', () => {
    expect(publishCanvasOf(undefined)).toEqual({ width: DXF_PUBLISH_LONG_EDGE_PX, height: 2250 });
    expect(publishCanvasOf(bounds(0, 10))).toEqual({ width: DXF_PUBLISH_LONG_EDGE_PX, height: 2250 });
  });
});

describe('rasterizeDxfForPublication — απόδοση', () => {
  const scene = {
    entities: [
      { type: 'line', layer: 'WALLS', start: { x: 0, y: 0 }, end: { x: 30, y: 20 } },
      { type: 'circle', layer: 'WALLS', center: { x: 15, y: 10 }, radius: 4 },
      { type: 'line', layer: 'PRIVATE', start: { x: 0, y: 20 }, end: { x: 30, y: 0 } },
    ],
    layers: { WALLS: { color: '#ffffff' }, PRIVATE: { color: '#ff0000', visible: false } },
    bounds: bounds(30, 20),
  };

  it('PNG με τις διαστάσεις του πλαισίου', () => {
    const raster = rasterizeDxfForPublication(scene);
    expect(raster.width).toBe(DXF_PUBLISH_LONG_EDGE_PX);
    expect(raster.height).toBe(2000);
    expect(Buffer.from(raster.png).subarray(1, 4).toString('ascii')).toBe('PNG');
  });

  it('🔒 τα κρυφά επίπεδα ΜΕΝΟΥΝ κρυφά — η μονοχρωμία αφαιρεί μόνο το χρώμα', () => {
    const raster = rasterizeDxfForPublication(scene);
    expect(raster.svgStats).toEqual({ renderedEntities: 2, skippedEntities: 1, skippedByType: { line: 1 } });
  });
});

describe('ADR-922 §3.6 — παγωμένα layers + πλαίσιο = μελάνι (μετρημένα στα σχέδια της δοκιμής 2026-11-29)', () => {
  it('🔒 παγωμένα: layer FROZEN αλλά ON ΔΕΝ βγαίνει στον κόσμο', () => {
    const raster = rasterizeDxfForPublication({
      entities: [
        { type: 'line', layer: 'WALLS', start: { x: 0, y: 0 }, end: { x: 30, y: 20 } },
        { type: 'line', layer: 'ISO', start: { x: 0, y: 20 }, end: { x: 30, y: 0 } },
      ],
      layers: { WALLS: {}, ISO: { frozen: true } },
      bounds: bounds(30, 20),
    });
    expect(raster.svgStats).toEqual({ renderedEntities: 1, skippedEntities: 1, skippedByType: { line: 1 } });
  });

  it('πλαίσιο = μελάνι: γραμμές μηδενικού μήκους στο (0,0) και κρυμμένα layers δεν το τραβούν', () => {
    const raster = rasterizeDxfForPublication({
      entities: [
        { type: 'line', layer: 'WALLS', start: { x: 17000, y: 4300 }, end: { x: 17030, y: 4320 } },
        { type: 'line', layer: '02', start: { x: 0, y: 0 }, end: { x: 0, y: 0 } },
        { type: 'polyline', layer: 'ISO', vertices: [{ x: 16900, y: 4300 }, { x: 16950, y: 4320 }] },
      ],
      layers: { WALLS: {}, '02': {}, ISO: { visible: false, frozen: true } },
      // Τα όρια του viewer — αυτά που έδιναν τη λευκή εικόνα.
      bounds: { min: { x: 0, y: 0 }, max: { x: 17030, y: 4320 } },
    });
    expect(raster.framing.bounds).toEqual({ min: { x: 17000, y: 4300 }, max: { x: 17030, y: 4320 } });
    expect(raster.width).toBe(DXF_PUBLISH_LONG_EDGE_PX);
    expect(raster.height).toBe(2000);
  });
});
