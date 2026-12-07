/**
 * ADR-957 §3.26 — per-layer typefaces: the ONE family answer, what the loader asks the browser for, and that a layer
 * WITHOUT `fontId` paints exactly as before.
 */

import { VIDEO_FONTS } from '@/config/video-fonts';
import { videoPreflight } from '../preflight';
import { renderTimelineFrame } from '../render-timeline-frame';
import type { TimelineCanvasContext, TimelineTextLayer } from '../timeline-types';
import {
  collectTimelineFontRequests,
  loadTimelineFonts,
  loadVideoFont,
  resolveLayerFontFamily,
} from '../video-font-loading';
import { chapter, scene, timeline } from './timeline-fixtures';

const text = (over: Partial<TimelineTextLayer> = {}): TimelineTextLayer => ({
  id: 't', kind: 'text', text: 'Αβγ ab', fontSize: 0.01, fontWeight: 700, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0, y: 0, w: 1, h: 1 }, ...over,
});

const ROBOTO = `"${VIDEO_FONTS.roboto.family}"`;

describe('resolveLayerFontFamily', () => {
  const tl = { fontFamily: 'system-ui, sans-serif' };

  it('no fontId ⇒ the timeline family, unchanged', () => {
    expect(resolveLayerFontFamily(text(), tl)).toBe('system-ui, sans-serif');
  });

  it('fontId ⇒ the registered family, quoted, with the timeline family as fallback', () => {
    expect(resolveLayerFontFamily(text({ fontId: 'roboto' }), tl)).toBe(`${ROBOTO}, system-ui, sans-serif`);
  });

  it('an id this build does not know (older stored recipe) ⇒ the timeline family, never a broken font string', () => {
    const stale = { fontId: 'gone' } as unknown as Pick<TimelineTextLayer, 'fontId'>;
    expect(resolveLayerFontFamily(stale, tl)).toBe('system-ui, sans-serif');
  });
});

describe('collectTimelineFontRequests', () => {
  it('one request per (typeface, weight), with the distinct characters, ignoring layers without fontId', () => {
    const tl = timeline([chapter('c', [
      scene('a', 1, [text({ id: '1', fontId: 'roboto', text: 'aa\nb' }), text({ id: '2', text: 'zzz' })]),
      scene('b', 1, [text({ id: '3', fontId: 'roboto', text: 'bc' }), text({ id: '4', fontId: 'roboto', fontWeight: 400, text: 'x' })]),
    ])]);
    expect(collectTimelineFontRequests(tl)).toEqual([
      { fontId: 'roboto', fontWeight: 700, text: 'abc' },
      { fontId: 'roboto', fontWeight: 400, text: 'x' },
    ]);
  });
});

/** A fake `FontFace` + `FontFaceSet` in the realm: records what is registered and what is asked. */
function installFakeFonts(failUrls: Set<string> = new Set()) {
  const added: FakeFace[] = [];
  const loads: { font: string; text: string }[] = [];
  class FakeFace {
    status: FontFaceLoadStatus = 'unloaded';
    constructor(readonly family: string, readonly source: string, readonly descriptors: FontFaceDescriptors) {}
  }
  const fontSet = {
    add: (face: FakeFace) => { added.push(face); },
    delete: (face: FakeFace) => { added.splice(added.indexOf(face), 1); return true; },
    load: async (font: string, sample: string) => {
      loads.push({ font, text: sample });
      const faces = added.filter((face) => font.includes(`"${face.family}"`));
      for (const face of faces) face.status = failUrls.has(face.source) ? 'error' : 'loaded';
      if (faces.some((face) => face.status === 'error')) throw new Error('NetworkError');
      return faces;
    },
  };
  const realm = globalThis as unknown as Record<string, unknown>;
  realm.FontFace = FakeFace;
  realm.fonts = fontSet;
  return {
    added, loads, fontSet: fontSet as unknown as FontFaceSet,
    uninstall: () => { delete realm.FontFace; delete realm.fonts; },
  };
}

describe('loadTimelineFonts', () => {
  const tl = timeline([chapter('c', [scene('s', 1, [text({ fontId: 'roboto' })])])]);
  let fake: ReturnType<typeof installFakeFonts>;
  // A NEW fake set per test: registrations are keyed by the set (WeakMap), so nothing leaks between tests.
  afterEach(() => fake.uninstall());

  it('registers every face of the typeface once, with its weight range and unicode range, and asks for the text', async () => {
    fake = installFakeFonts();
    expect(await loadTimelineFonts(tl)).toEqual({ unavailable: [] });
    await loadTimelineFonts(tl);
    expect(fake.added).toHaveLength(VIDEO_FONTS.roboto.faces.length);
    expect(fake.added[0].descriptors).toMatchObject({ weight: '100 900', style: 'normal' });
    expect(fake.added.every((face) => typeof face.descriptors.unicodeRange === 'string')).toBe(true);
    expect(fake.loads[0]).toEqual({ font: `700 16px ${ROBOTO}`, text: 'Αβγ ab' });
  });

  it('a face that fails is REPORTED, not thrown — and replaced on the next call, while loaded faces stay', async () => {
    const failing = `url(${VIDEO_FONTS.roboto.faces[0].url})`;
    fake = installFakeFonts(new Set([failing]));
    expect(await loadTimelineFonts(tl)).toEqual({ unavailable: ['roboto'] });
    const keptLoaded = fake.added.find((face) => face.source !== failing);
    await loadTimelineFonts(tl);
    expect(fake.added).toHaveLength(VIDEO_FONTS.roboto.faces.length);
    expect(fake.added).toContain(keptLoaded);
  });

  it('no font set in the realm (SSR) ⇒ nothing missing, nothing thrown', async () => {
    fake = installFakeFonts();
    fake.uninstall();
    expect(await loadTimelineFonts(tl)).toEqual({ unavailable: [] });
  });

  it('cancellation rejects with the signal reason', async () => {
    fake = installFakeFonts();
    const controller = new AbortController();
    controller.abort(new Error('stop'));
    await expect(loadTimelineFonts(tl, controller.signal)).rejects.toThrow('stop');
  });
});

describe('loadVideoFont — one typeface before any timeline exists', () => {
  let fake: ReturnType<typeof installFakeFonts>;
  afterEach(() => fake.uninstall());

  it('one load per DISTINCT weight, with the distinct characters (no newline), through the same registration', async () => {
    fake = installFakeFonts();
    expect(await loadVideoFont('roboto', [700, 400, 700], 'aa\nβb')).toEqual({ unavailable: [] });
    expect(fake.loads).toEqual([
      { font: `700 16px ${ROBOTO}`, text: 'aβb' },
      { font: `400 16px ${ROBOTO}`, text: 'aβb' },
    ]);
    expect(fake.added).toHaveLength(VIDEO_FONTS.roboto.faces.length);
  });

  it('shares the registration with loadTimelineFonts: the timeline afterwards adds no face', async () => {
    fake = installFakeFonts();
    await loadVideoFont('roboto', [700]);
    await loadTimelineFonts(timeline([chapter('c', [scene('s', 1, [text({ fontId: 'roboto' })])])]));
    expect(fake.added).toHaveLength(VIDEO_FONTS.roboto.faces.length);
  });

  it('no text ⇒ asks for the default sample, never an empty string', async () => {
    fake = installFakeFonts();
    await loadVideoFont('roboto', [500]);
    expect(fake.loads).toEqual([{ font: `500 16px ${ROBOTO}`, text: ' ' }]);
  });

  it('failure is REPORTED, not thrown; no weights or no font set ⇒ nothing missing', async () => {
    fake = installFakeFonts(new Set([`url(${VIDEO_FONTS.roboto.faces[0].url})`]));
    expect(await loadVideoFont('roboto', [700], 'Α')).toEqual({ unavailable: ['roboto'] });
    expect(await loadVideoFont('roboto', [])).toEqual({ unavailable: [] });
    fake.uninstall();
    expect(await loadVideoFont('roboto', [700], 'Α')).toEqual({ unavailable: [] });
  });

  it('cancellation rejects with the signal reason', async () => {
    fake = installFakeFonts();
    const controller = new AbortController();
    controller.abort(new Error('stop'));
    await expect(loadVideoFont('roboto', [700], 'a', controller.signal)).rejects.toThrow('stop');
  });
});

describe('videoPreflight · font-unavailable (ADR-957 §3.26)', () => {
  const tl = timeline([chapter('c', [scene('s', 1, [text({ fontId: 'roboto' })])])]);

  it('one warning per typeface the loader could not deliver; no report ⇒ not judged', () => {
    const issues = videoPreflight({ timeline: tl, platforms: [], fonts: { unavailable: ['roboto'] } });
    expect(issues.filter((issue) => issue.kind === 'font-unavailable')).toEqual([{ kind: 'font-unavailable', fontId: 'roboto' }]);
    expect(videoPreflight({ timeline: tl, platforms: [] }).some((issue) => issue.kind === 'font-unavailable')).toBe(false);
  });
});

/** A context that logs every font string the painter sets. */
function fontLoggingContext(): { ctx: TimelineCanvasContext; fonts: string[] } {
  const fonts: string[] = [];
  const target: Record<string, unknown> = {
    fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1,
    measureText: (s: string) => ({ width: s.length * 10 }),
  };
  const ctx = new Proxy(target, {
    get: (obj, key: string) => (key in obj ? obj[key] : () => undefined),
    set: (obj, key: string, value: unknown) => {
      if (key === 'font') fonts.push(String(value));
      obj[key] = value;
      return true;
    },
  }) as unknown as TimelineCanvasContext;
  return { ctx, fonts };
}

describe('renderTimelineFrame · per-layer family (ADR-957 §3.26)', () => {
  const SIZE = { width: 1000, height: 2000 };

  it('without fontId ⇒ EXACTLY the font string painted before per-layer fonts existed', () => {
    const { ctx, fonts } = fontLoggingContext();
    renderTimelineFrame(ctx, timeline([chapter('c', [scene('s', 1, [text()])])]), 0.5, SIZE, new Map());
    expect(fonts).toEqual(['700 20px sans-serif']);
  });

  it('with fontId ⇒ the registered family first, the timeline family as fallback', () => {
    const { ctx, fonts } = fontLoggingContext();
    renderTimelineFrame(ctx, timeline([chapter('c', [scene('s', 1, [text({ fontId: 'roboto' })])])]), 0.5, SIZE, new Map());
    expect(fonts).toEqual([`700 20px ${ROBOTO}, sans-serif`]);
  });
});
