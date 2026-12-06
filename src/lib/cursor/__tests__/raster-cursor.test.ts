/**
 * ADR-549 Φ8 · ADR-957 §3.30 — ο ΕΝΑΣ ρασταροποιητής δεικτών υλικού (`@/lib/cursor/raster-cursor`).
 *
 * Οι τρεις παγίδες της κεφαλίδας του, η καθεμία με δικό της test:
 *   - όριο 32 pixel συσκευής σε ΚΑΘΕ dpr (αλλιώς ο Chrome/Windows απορρίπτει σιωπηλά τον δείκτη),
 *   - `image-set(… Nx)` πάνω από dpr 1, σκέτο `url()` στο ή κάτω από 1,
 *   - σημείο ενέργειας στο κέντρο της ΕΜΦΑΝΙΖΟΜΕΝΗΣ εικόνας — και σε dpr < 1 (σελίδα στο 80%).
 * Συν: η εφεδρεία υπάρχει ΠΑΝΤΑ στην τιμή, και το μελάνι παίρνει τα σωστά μεγέθη.
 */

import { getDevicePixelRatio, toDevicePixels } from '../device-pixels';
import { MAX_CURSOR_DEVICE_PX, rasterizeCursorValue, type RasterCursorSpec } from '../raster-cursor';

const PNG = 'data:image/png;base64,ABC';
const SPEC: RasterCursorSpec = { requestedCssPx: 32, minCssPx: 8, fallback: 'crosshair' };

let canvas: { width: number; height: number; getContext: jest.Mock; toDataURL: jest.Mock };
const ctx = {} as CanvasRenderingContext2D;
const origCreate = document.createElement.bind(document);
const origDpr = window.devicePixelRatio;

const setDpr = (v: number) =>
  Object.defineProperty(window, 'devicePixelRatio', { value: v, configurable: true, writable: true });

beforeEach(() => {
  canvas = { width: 0, height: 0, getContext: jest.fn(() => ctx), toDataURL: jest.fn(() => PNG) };
  jest.spyOn(document, 'createElement').mockImplementation((tag: string) =>
    tag === 'canvas' ? (canvas as unknown as HTMLCanvasElement) : origCreate(tag),
  );
  setDpr(1);
});

afterEach(() => {
  jest.restoreAllMocks();
  setDpr(origDpr);
});

describe('rasterizeCursorValue — ανά dpr (μέγεθος ράστερ · δήλωση · σημείο ενέργειας)', () => {
  it.each([
    // dpr, πλάτος ράστερ, αναμενόμενη τιμή
    [0.8, 26, `url("${PNG}") 13 13, crosshair`], // εμφανίζεται 1:1 στα 26 ⇒ κέντρο 13 (όχι 16 = cssSize/2)
    [1, 32, `url("${PNG}") 16 16, crosshair`],
    [1.5, 32, `image-set(url("${PNG}") 1.5x) 11 11, crosshair`], // cssSize 21,33 ⇒ 32 συσκευής
    [2, 32, `image-set(url("${PNG}") 2x) 8 8, crosshair`], // cssSize 16 ⇒ 32 συσκευής
  ])('dpr %p ⇒ ράστερ %p px, τιμή %p', (dpr, width, expected) => {
    setDpr(dpr);
    expect(rasterizeCursorValue(SPEC, () => undefined)).toBe(expected);
    expect(canvas.width).toBe(width);
    expect(canvas.height).toBe(width);
  });

  it('το φυσικό μέγεθος μένει ≤ 32 σε κάθε dpr, ακόμη και με τεράστιο αίτημα', () => {
    for (const dpr of [0.5, 0.8, 1, 1.25, 1.5, 2, 3, 4]) {
      setDpr(dpr);
      rasterizeCursorValue({ ...SPEC, requestedCssPx: 999 }, () => undefined);
      expect(canvas.width).toBeLessThanOrEqual(MAX_CURSOR_DEVICE_PX);
    }
  });

  it('το κάτω όριο CSS είναι παράμετρος του καλούντα και υπερισχύει της συρρίκνωσης', () => {
    setDpr(4); // όριο συσκευής ⇒ 8 CSS· το κάτω όριο 10 νικά, το ράστερ φράζεται στα 32
    const ink = jest.fn();
    const value = rasterizeCursorValue({ ...SPEC, minCssPx: 10 }, ink);
    expect(ink).toHaveBeenCalledWith(ctx, 10, 32, 4);
    expect(value).toBe(`image-set(url("${PNG}") 4x) 5 5, crosshair`);
  });

  it('το μελάνι παίρνει (ctx, cssSize, devicePx, dpr) και ζωγραφίζει πριν από το toDataURL', () => {
    setDpr(2);
    const order: string[] = [];
    canvas.toDataURL.mockImplementation(() => {
      order.push('png');
      return PNG;
    });
    rasterizeCursorValue(SPEC, (...args) => {
      order.push('ink');
      expect(args).toEqual([ctx, 16, 32, 2]);
    });
    expect(order).toEqual(['ink', 'png']);
  });
});

describe('rasterizeCursorValue — η εφεδρεία', () => {
  it('υπάρχει ΠΑΝΤΑ στο τέλος της τιμής', () => {
    for (const dpr of [0.8, 1, 1.5, 2]) {
      setDpr(dpr);
      expect(rasterizeCursorValue({ ...SPEC, fallback: 'nwse-resize' }, () => undefined)).toMatch(/, nwse-resize$/);
    }
  });

  it('χωρίς 2D context επιστρέφεται σκέτη, και το μελάνι δεν καλείται', () => {
    canvas.getContext.mockReturnValue(null);
    const ink = jest.fn();
    expect(rasterizeCursorValue(SPEC, ink)).toBe('crosshair');
    expect(ink).not.toHaveBeenCalled();
  });
});

describe('device-pixels', () => {
  it('getDevicePixelRatio: ο τρέχων λόγος, 1 όταν λείπει ή είναι 0', () => {
    setDpr(1.25);
    expect(getDevicePixelRatio()).toBe(1.25);
    setDpr(0);
    expect(getDevicePixelRatio()).toBe(1);
  });

  it('toDevicePixels: στρογγυλεμένο γινόμενο, με τον τρέχοντα λόγο ως προεπιλογή', () => {
    expect(toDevicePixels(32, 0.8)).toBe(26);
    setDpr(1.5);
    expect(toDevicePixels(21)).toBe(32);
  });
});
