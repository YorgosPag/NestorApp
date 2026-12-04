/**
 * `fitBrandLogoToPrintBox` — η ΜΙΑ γεωμετρία του τυπωμένου λογοτύπου (ADR-ACC-018 §17.3): ό,τι ζωγραφίζει το PDF
 * και ό,τι δείχνει η προεπισκόπηση των Ρυθμίσεων.
 */

import { BRAND_LOGO_PRINT_BOX, fitBrandLogoToPrintBox } from '../brand-logo-print-box';

const BOX = { x: 15, y: 20, ...BRAND_LOGO_PRINT_BOX };

describe('fitBrandLogoToPrintBox', () => {
  it('το κουτί της κεφαλίδας είναι 45×25 mm', () => {
    expect(BRAND_LOGO_PRINT_BOX).toEqual({ width: 45, height: 25 });
  });

  it('τετράγωνο ⇒ 25×25, κολλημένο πάνω-αριστερά', () => {
    expect(fitBrandLogoToPrintBox({ width: 1024, height: 1024 }, BOX)).toEqual({ x: 15, y: 20, width: 25, height: 25 });
  });

  it('οριζόντιο 900×100 ⇒ 45×5', () => {
    const drawn = fitBrandLogoToPrintBox({ width: 900, height: 100 }, BOX);
    expect(drawn.width).toBeCloseTo(45);
    expect(drawn.height).toBeCloseTo(5);
    expect([drawn.x, drawn.y]).toEqual([15, 20]);
  });

  it('κάθετο 100×400 ⇒ 6,25×25', () => {
    const drawn = fitBrandLogoToPrintBox({ width: 100, height: 400 }, BOX);
    expect(drawn.width).toBeCloseTo(6.25);
    expect(drawn.height).toBeCloseTo(25);
  });

  it('ακραία αναλογία ⇒ μένει μέσα στο κουτί, πεπερασμένο', () => {
    const drawn = fitBrandLogoToPrintBox({ width: 100_000, height: 1 }, BOX);
    expect(drawn.width).toBeCloseTo(45);
    expect(drawn.height).toBeGreaterThan(0);
    expect(drawn.height).toBeLessThanOrEqual(25);
    expect(Number.isFinite(drawn.height)).toBe(true);
  });

  it.each([
    ['μηδέν πλάτος', { width: 0, height: 100 }],
    ['μηδέν ύψος', { width: 100, height: 0 }],
    ['αρνητικό', { width: -10, height: 100 }],
    ['NaN', { width: Number.NaN, height: 100 }],
  ])('%s ⇒ ολόκληρο το κουτί (ποτέ NaN)', (_label, image) => {
    expect(fitBrandLogoToPrintBox(image, BOX)).toEqual(BOX);
  });
});
