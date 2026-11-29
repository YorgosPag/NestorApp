/**
 * @fileoverview 🖼️ **ADR-922 §3.13 — ο κλάδος PDF της εικόνας δημοσίευσης** (η σελίδα από mock του SSoT rasterizer,
 * το κόψιμο με το **πραγματικό** sharp).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | δεν κόβεται στο μελάνι (μένει όλο το A4) | «πλαίσιο = μελάνι» |
 * | χάνεται το ουδέτερο περιθώριο (η κάτοψη ακουμπά την άκρη) | «πλαίσιο = μελάνι» |
 * | λευκή σελίδα δημοσιεύεται ως «κάτοψη» | «λευκή σελίδα» |
 * | PDF με κωδικό λέγεται «δεν διαβάζεται» (ή αντίστροφα) | «αιτίες» |
 * | λείπει το native binding ⇒ καταγράφεται ως αποτυχία του αρχείου | «υποδομή» |
 * | ζητούνται όλες οι σελίδες / χάνεται το πλήθος τους | «σελίδα 1» |
 */

import sharp from 'sharp';

jest.mock('server-only', () => ({}));

const mockRasterize = jest.fn();
const mockCount = jest.fn();
jest.mock('@/services/pdf/pdf-rasterize.service', () => ({
  rasterizePdfPageImages: (...args: unknown[]) => mockRasterize(...args),
  countPdfPages: (...args: unknown[]) => mockCount(...args),
  // ⚠️ Η κλάση γεννιέται ΜΕΣΑ στο factory: τα `import` ανεβαίνουν πάνω από κάθε δήλωση `class` (TDZ).
  RasterizeUnavailableError: class RasterizeUnavailableError extends Error {},
}));
jest.mock('@/services/dxf-raster/dxf-publish-rasterizer', () => ({ DXF_PUBLISH_LONG_EDGE_PX: 3000 }));

import { rasterizePdfForPublication } from '../pdf-publish-rasterizer.server';
import { PublishRasterContentError } from '../publish-raster-error';
import { RasterizeUnavailableError as MockRasterizeUnavailableError } from '@/services/pdf/pdf-rasterize.service';

const PDF = Buffer.from('%PDF-1.7');

/** Λευκή σελίδα 1000 × 1400 με μαύρο ορθογώνιο 400 × 200 στο (300, 600) — «η κάτοψη». */
async function pageWithInk(): Promise<Buffer> {
  const ink = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#000000' } }).png().toBuffer();
  return sharp({ create: { width: 1000, height: 1400, channels: 3, background: '#ffffff' } })
    .composite([{ input: ink, left: 300, top: 600 }])
    .png()
    .toBuffer();
}

const blankPage = (): Promise<Buffer> =>
  sharp({ create: { width: 1000, height: 1400, channels: 3, background: '#ffffff' } }).png().toBuffer();

const named = (name: string): Error => Object.assign(new Error(name), { name });

beforeEach(() => {
  jest.clearAllMocks();
  mockCount.mockResolvedValue(3);
});

describe('rasterizePdfForPublication', () => {
  it('σελίδα 1 — ζητείται ΜΟΝΟ η 1η, με ταβάνι μακριάς πλευράς και στις δύο διαστάσεις, και λέγεται το πλήθος', async () => {
    mockRasterize.mockResolvedValue([{ png: await pageWithInk() }]);
    const out = await rasterizePdfForPublication(PDF);
    expect(mockRasterize).toHaveBeenCalledWith(PDF, expect.objectContaining({ maxPages: 1, maxWidthPx: 3000, maxHeightPx: 3000 }));
    expect(out.sourcePages).toBe(3);
  });

  it('πλαίσιο = μελάνι — τα λευκά περιθώρια του A4 φεύγουν, μένει ουδέτερο περιθώριο γύρω από το σχέδιο', async () => {
    mockRasterize.mockResolvedValue([{ png: await pageWithInk() }]);
    const out = await rasterizePdfForPublication(PDF);
    // 400 × 200 μελάνι + 3% της μακριάς πλευράς (12px) γύρω-γύρω.
    expect(out.width).toBe(424);
    expect(out.height).toBe(224);
    const meta = await sharp(out.png).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', 424, 224]);
    // ⚠️ Ωμά pixels, ΟΧΙ `.stats()`: στο sharp 0.35 το `stats()` μετρά ΟΛΗ την εικόνα και αγνοεί το `extract` πριν από αυτό
    //    (μετρημένο 2026-11-29: γωνία λευκή 255, `stats` έδινε min 0 από το μελάνι).
    const corner = await sharp(out.png).extract({ left: 0, top: 0, width: 5, height: 5 }).raw().toBuffer();
    expect([...corner].every((value) => value === 255)).toBe(true);
  });

  it('📍 ADR-897 §3.7 — παράθυρο πηγής = μελάνι + περιθώριο, σε κλάσματα της σελίδας (y προς τα κάτω)', async () => {
    mockRasterize.mockResolvedValue([{ png: await pageWithInk() }]);
    const { sourceFrame } = await rasterizePdfForPublication(PDF);
    // μελάνι (300, 600) 400 × 200 σε σελίδα 1000 × 1400, περιθώριο 12px.
    expect(sourceFrame.space).toBe('pdf-page');
    expect(sourceFrame.minX).toBeCloseTo(288 / 1000, 9);
    expect(sourceFrame.maxX).toBeCloseTo(712 / 1000, 9);
    expect(sourceFrame.minY).toBeCloseTo(588 / 1400, 9);
    expect(sourceFrame.maxY).toBeCloseTo(812 / 1400, 9);
  });

  it('ταβάνι — μελάνι ως την άκρη μιας σελίδας 3000px ⇒ ΜΑΖΙ με το περιθώριο η μακριά πλευρά μένει ≤ 3000', async () => {
    // Μετρημένο ζωντανά 2026-11-29: ένας αγωγός `extend`+`resize` έδινε 3129 / 3109 px (το sharp κάνει resize πρώτα).
    const ink = await sharp({ create: { width: 3000, height: 1200, channels: 3, background: '#000000' } }).png().toBuffer();
    mockRasterize.mockResolvedValue([{ png: ink }]);
    const out = await rasterizePdfForPublication(PDF);
    expect(Math.max(out.width, out.height)).toBe(3000);
    const meta = await sharp(out.png).metadata();
    expect([meta.width, meta.height]).toEqual([out.width, out.height]);
  });

  it('λευκή σελίδα ⇒ `empty-drawing`, ποτέ λευκό PNG ως «κάτοψη»', async () => {
    mockRasterize.mockResolvedValue([{ png: await blankPage() }]);
    await expect(rasterizePdfForPublication(PDF)).rejects.toEqual(expect.objectContaining({ failure: 'empty-drawing' }));
  });

  it.each([
    ['PasswordException', 'protected'],
    ['InvalidPDFException', 'unreadable'],
    ['FormatError', 'unreadable'],
    ['TypeError', 'render-failed'],
  ])('αιτίες — %s ⇒ `%s`', async (errorName, failure) => {
    mockRasterize.mockRejectedValue(named(errorName));
    const error = await rasterizePdfForPublication(PDF).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(PublishRasterContentError);
    expect(error).toEqual(expect.objectContaining({ failure }));
  });

  it('υποδομή — λείπει το native binding ⇒ πετά ΑΥΤΟΥΣΙΟ (δεν γίνεται ετυμηγορία για το αρχείο)', async () => {
    mockRasterize.mockRejectedValue(new MockRasterizeUnavailableError('no binding'));
    const error = await rasterizePdfForPublication(PDF).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(MockRasterizeUnavailableError);
    expect(error).not.toBeInstanceOf(PublishRasterContentError);
  });
});
