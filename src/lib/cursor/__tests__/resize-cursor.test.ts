/**
 * ADR-957 §3.30 · ADR-549 Φ8 — ο κέρσορας αλλαγής μεγέθους που γυρίζει με το αντικείμενο (`@/lib/cursor/resize-cursor`).
 * (β)–(ζ) ο εγγενής άξονας ανά γωνία, με κανονικοποίηση σε αρνητικές γωνίες · (η) η εφεδρεία ΠΑΝΤΑ στο τέλος ·
 * η cache ανά (άξονας 1°, dpr).
 */

import { COMPASS_HANDLE_DEG, nativeResizeCursorAt, resizeCursorAt } from '../resize-cursor';

const PNG = 'data:image/png;base64,ABC';
const origCreate = document.createElement.bind(document);
const origDpr = window.devicePixelRatio;
let created = 0;

const setDpr = (v: number) =>
  Object.defineProperty(window, 'devicePixelRatio', { value: v, configurable: true, writable: true });

const ctx = {
  scale: jest.fn(), translate: jest.fn(), rotate: jest.fn(), beginPath: jest.fn(), moveTo: jest.fn(),
  lineTo: jest.fn(), closePath: jest.fn(), stroke: jest.fn(), fill: jest.fn(),
  lineJoin: '', strokeStyle: '', lineWidth: 0, fillStyle: '',
};

beforeEach(() => {
  created = 0;
  jest.clearAllMocks();
  jest.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag !== 'canvas') return origCreate(tag);
    created += 1;
    return { width: 0, height: 0, getContext: () => ctx, toDataURL: () => PNG } as unknown as HTMLCanvasElement;
  });
  setDpr(1);
});

afterEach(() => {
  jest.restoreAllMocks();
  setDpr(origDpr);
});

describe('nativeResizeCursorAt — ο πλησιέστερος εγγενής, κανονικοποιημένος', () => {
  it.each([
    [0, 'ns-resize'], // (α) βάση: «πάνω» = κατακόρυφο
    [45, 'nesw-resize'], // (β)
    [90, 'ew-resize'], // (γ)
    [-45, 'nwse-resize'], // (δ) αρνητική γωνία ⇒ ΟΧΙ δείκτης −1
    [180, 'ns-resize'], // (ε) 180 ≡ 0
    [22.4, 'ns-resize'], // (ζ) κάτω από τη μέση του οκταμορίου
    [22.6, 'nesw-resize'], // (ζ) πάνω από τη μέση
    [-405, 'nwse-resize'], // πολλές στροφές, αρνητικά
    [720 + 90, 'ew-resize'],
  ])('%p° ⇒ %p', (deg, expected) => {
    expect(nativeResizeCursorAt(deg)).toBe(expected);
  });

  it('οι 8 λαβές σε 0° δίνουν τον γνωστό πίνακα (n/s · e/w · ne/sw · nw/se)', () => {
    const at = (h: keyof typeof COMPASS_HANDLE_DEG) => nativeResizeCursorAt(COMPASS_HANDLE_DEG[h]);
    expect([at('n'), at('s'), at('e'), at('w'), at('ne'), at('sw'), at('nw'), at('se')]).toEqual([
      'ns-resize', 'ns-resize', 'ew-resize', 'ew-resize', 'nesw-resize', 'nesw-resize', 'nwse-resize', 'nwse-resize',
    ]);
  });
});

describe('resizeCursorAt — PNG συνεχούς γωνίας + εφεδρεία', () => {
  it('(η) η εφεδρεία είναι ΠΑΝΤΑ στο τέλος της τιμής, ο πλησιέστερος εγγενής', () => {
    expect(resizeCursorAt(30)).toBe(`url("${PNG}") 12 12, nesw-resize`);
    expect(resizeCursorAt(-30)).toMatch(/, nwse-resize$/);
  });

  it('γυρίζει το μελάνι στον ΣΥΝΕΧΗ άξονα (όχι στο οκταμόριο)', () => {
    resizeCursorAt(31);
    expect(ctx.rotate).toHaveBeenCalledWith((31 * Math.PI) / 180);
  });

  it('cache: ίδιος άξονας (και +180°) ⇒ ΜΙΑ ρασταροποίηση· άλλο dpr ⇒ νέα', () => {
    const first = resizeCursorAt(77);
    expect(resizeCursorAt(77.2)).toBe(first); // κβάντιση 1°
    expect(resizeCursorAt(257)).toBe(first); // διπλό βέλος: περίοδος 180°
    expect(created).toBe(1);
    setDpr(2);
    resizeCursorAt(77);
    expect(created).toBe(2);
  });

  it('χωρίς 2D context: σκέτη η εφεδρεία, και ΔΕΝ αποθηκεύεται', () => {
    jest.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag !== 'canvas') return origCreate(tag);
      created += 1;
      return { getContext: () => null } as unknown as HTMLCanvasElement;
    });
    expect(resizeCursorAt(113)).toBe('nwse-resize');
    expect(resizeCursorAt(113)).toBe('nwse-resize');
    expect(created).toBe(2);
  });
});
