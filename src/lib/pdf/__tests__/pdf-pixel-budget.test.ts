/**
 * Ο προϋπολογισμός pixel σελίδας PDF (ADR-340 · ADR-929 §6.16 βήμα 4): όριο βάσης + περιοχή λεπτομέρειας.
 */
import { detailRegionOf, scaleWithinPixels, type DetailRegionRequest } from '../pdf-pixel-budget';

describe('scaleWithinPixels', () => {
  it('κρατά την κλίμακα όταν χωρά', () => {
    expect(scaleWithinPixels(2, 100, 100, 1_000_000)).toBe(2);
  });

  it('το τοπογραφικό των 31,6 MP σε ×2 πέφτει ακριβώς στο όριο', () => {
    const scale = scaleWithinPixels(2, 4564, 1729, 8_000_000);
    expect(scale).toBeLessThan(2);
    expect(4564 * 1729 * scale * scale).toBeCloseTo(8_000_000, -2);
  });

  it('εκφυλισμένη σελίδα ⇒ η κλίμακα όπως δόθηκε', () => {
    expect(scaleWithinPixels(2, 0, 100, 1000)).toBe(2);
  });
});

/** Σελίδα 1000×500 px κόσμου σε καμβά 1000×500, fit ×1: κάθε px κόσμου = 1 px οθόνης. */
function request(overrides: Partial<DetailRegionRequest> = {}): DetailRegionRequest {
  return {
    canvasWidth: 1000, canvasHeight: 500, fit: { scale: 1, offsetX: 0, offsetY: 0 },
    world: { width: 1000, height: 500 }, baseResolution: 1, margin: 0, maxPixels: 10_000_000, ...overrides,
  };
}

describe('detailRegionOf', () => {
  it('η βάση αρκεί ⇒ καμία λεπτομέρεια', () => {
    expect(detailRegionOf(request({ fit: { scale: 1.1, offsetX: 0, offsetY: 0 } }))).toBeNull();
  });

  it('ζουμ ×4 στο κέντρο ⇒ μόνο το ορατό τέταρτο, στην ανάλυση της οθόνης', () => {
    // κόσμος (375,187.5) εμφανίζεται στο (0,0): offset = −375×4, −187.5×4
    const region = detailRegionOf(request({ fit: { scale: 4, offsetX: -1500, offsetY: -750 } }));
    expect(region).toEqual({ rect: { x: 375, y: 187.5, width: 250, height: 125 }, resolution: 4 });
  });

  it('το περιθώριο μένει μέσα στη σελίδα', () => {
    const region = detailRegionOf(request({ fit: { scale: 4, offsetX: 0, offsetY: 0 }, margin: 0.25 }));
    expect(region?.rect).toEqual({ x: 0, y: 0, width: 312.5, height: 156.25 });
  });

  it('πάνω από το όριο: πρώτα χωρίς περιθώριο, και ποτέ καμβάς πάνω από maxPixels', () => {
    const fit = { scale: 8, offsetX: -4000, offsetY: -2000 };
    const withoutMargin = detailRegionOf(request({ fit, margin: 0.25, maxPixels: 600_000 }));
    expect(withoutMargin?.rect.width).toBe(125);
    expect(withoutMargin?.resolution).toBe(8);
    const reduced = detailRegionOf(request({ fit, margin: 0, maxPixels: 100_000 }));
    expect(reduced).not.toBeNull();
    const { rect, resolution } = reduced!;
    expect(rect.width * rect.height * resolution * resolution).toBeLessThanOrEqual(100_000 + 1e-6);
    expect(resolution).toBeLessThan(8);
  });

  it('σελίδα εκτός οθόνης ⇒ null', () => {
    expect(detailRegionOf(request({ fit: { scale: 4, offsetX: 5000, offsetY: 0 } }))).toBeNull();
  });

  it('εκφυλισμένος καμβάς ⇒ null', () => {
    expect(detailRegionOf(request({ canvasWidth: 0, fit: { scale: 4, offsetX: 0, offsetY: 0 } }))).toBeNull();
  });
});
