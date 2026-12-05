/**
 * ADR-957 §3.25 — `drawFittedImage`: the focal point moves the cover crop through the ONE ADR-880 geometry, no focal
 * point = the centre exactly as before, and `adaptive` chooses cover or «whole picture over its blurred fill» from the
 * decoded image's real size, sized from the BOX (never from `ctx.canvas`).
 */
import { VIDEO_ADAPTIVE_FIT } from '@/config/media-constants';
import { coverKeptFraction, drawFittedImage, type PixelBox } from '../paint-layers';
import type { TimelineCanvasContext, TimelineImage } from '../timeline-types';

jest.mock('../frame-canvas', () => {
  const actual = jest.requireActual('../frame-canvas');
  return { ...actual, backdropScratchCanvas: jest.fn() };
});
const frameCanvas = jest.requireMock('../frame-canvas') as { backdropScratchCanvas: jest.Mock };

/** Recording 2D context: every method call logged as `prefix.name(args)`; property writes kept on the target. */
function recordingContext(prefix: string, log: string[]): TimelineCanvasContext {
  const target: Record<string, unknown> = { fillStyle: '', globalAlpha: 1 };
  return new Proxy(target, {
    get: (obj, key: string) => (key in obj
      ? obj[key]
      : (...args: unknown[]) => { log.push(`${prefix}.${key}(${args.map(String).join(',')})`); }),
  }) as unknown as TimelineCanvasContext;
}

function tagged(name: string): CanvasImageSource {
  return { toString: () => name } as unknown as CanvasImageSource;
}

const landscape43: TimelineImage = { source: tagged('IMG'), width: 400, height: 300 };
const portrait34: TimelineImage = { source: tagged('IMG'), width: 300, height: 400 };
const box169: PixelBox = { x: 0, y: 0, w: 160, h: 90 };

function paint(image: TimelineImage, box: PixelBox, fit: 'cover' | 'contain' | 'adaptive', focal?: { x: number; y: number }) {
  const log: string[] = [];
  drawFittedImage(recordingContext('f', log), image, box, fit, focal);
  return log;
}

beforeEach(() => {
  frameCanvas.backdropScratchCanvas.mockReset();
});

describe('drawFittedImage — focal point (ADR-957 §3.25 · ADR-880)', () => {
  it('cover without a focal point = the centre, exactly the frame painted before focal points', () => {
    // scale 0.4 ⇒ 160 × 120, the 30 px overflow split evenly.
    expect(paint(landscape43, box169, 'cover')).toEqual(['f.drawImage(IMG,0,-15,160,120)']);
  });

  it('an explicit centre ≡ no focal point', () => {
    expect(paint(landscape43, box169, 'cover', { x: 0.5, y: 0.5 })).toEqual(paint(landscape43, box169, 'cover'));
  });

  it('the focal point moves the crop, clamped at the picture edges', () => {
    expect(paint(landscape43, box169, 'cover', { x: 0.5, y: 0 })).toEqual(['f.drawImage(IMG,0,0,160,120)']);
    expect(paint(landscape43, box169, 'cover', { x: 0.5, y: 1 })).toEqual(['f.drawImage(IMG,0,-30,160,120)']);
    // y = 0.6 ⇒ 0.6·120 = 72 brought to 45 ⇒ offset −27.
    const [call] = paint(landscape43, box169, 'cover', { x: 0.5, y: 0.6 });
    expect(Number(call.split(',')[2])).toBeCloseTo(-27);
  });

  it('contain ignores the focal point and letterboxes', () => {
    expect(paint(portrait34, box169, 'contain', { x: 0, y: 0 })).toEqual(['f.drawImage(IMG,46.25,0,67.5,90)']);
  });
});

describe("drawFittedImage — fit: 'adaptive' (ADR-957 §3.25)", () => {
  it('kept fraction: 4:3 in 16:9 keeps 75% · 3:4 in 16:9 keeps 42%', () => {
    expect(coverKeptFraction(landscape43, box169)).toBeCloseTo(0.75);
    expect(coverKeptFraction(portrait34, box169)).toBeCloseTo(0.421875);
  });

  it('landscape 4:3 in 16:9 ⇒ cover (with the focal point), no blurred fill', () => {
    expect(paint(landscape43, box169, 'adaptive', { x: 0.5, y: 1 })).toEqual(['f.drawImage(IMG,0,-30,160,120)']);
    expect(frameCanvas.backdropScratchCanvas).not.toHaveBeenCalled();
  });

  it('portrait 3:4 in 16:9 ⇒ blurred, shaded fill of itself + the whole picture on top', () => {
    const smallLog: string[] = [];
    const small = { canvas: { width: 48, height: 27, toString: () => 'SMALL' }, ctx: recordingContext('s', smallLog) };
    frameCanvas.backdropScratchCanvas.mockReturnValue(small);

    const log = paint(portrait34, box169, 'adaptive');

    expect(frameCanvas.backdropScratchCanvas).toHaveBeenCalledWith(48, 27);
    expect(smallLog).toEqual(['s.drawImage(IMG,0,-18.5,48,64)']);
    expect(log).toEqual([
      'f.save()',
      'f.drawImage(SMALL,0,0,160,90)',
      'f.fillRect(0,0,160,90)',
      'f.restore()',
      'f.drawImage(IMG,46.25,0,67.5,90)',
    ]);
  });

  it('the fill is sized from the BOX, never from ctx.canvas (inside a transition ctx is the scene scratch)', () => {
    const small = { canvas: { width: 27, height: 48 }, ctx: recordingContext('s', []) };
    frameCanvas.backdropScratchCanvas.mockReturnValue(small);
    const landscape32: TimelineImage = { source: tagged('IMG'), width: 1500, height: 1000 };

    const log = paint(landscape32, { x: 10, y: 20, w: 1080, h: 1920 }, 'adaptive');

    const long = VIDEO_ADAPTIVE_FIT.blurLongSidePx;
    expect(frameCanvas.backdropScratchCanvas).toHaveBeenCalledWith(Math.round((1080 * long) / 1920), long);
    expect(log).toContain('f.fillRect(10,20,1080,1920)');
  });
});
