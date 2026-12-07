/**
 * ADR-957 §3.26 — **the registry of the typefaces a video may paint with** (data, no logic).
 *
 * A text layer names a typeface by id (`TimelineTextLayer.fontId`). The loader registers the faces of that id from
 * THIS table and waits for them before a frame is painted (`video-font-loading`), so every export renders the same
 * glyphs on every machine. Without a `fontId` the video keeps the timeline's `fontFamily`, unchanged.
 *
 * 🔑 Only bytes we already ship and have declared: every `url` is a file of `.font-assets.json` (CHECK 3.69, licence
 *   read from the file itself). A new family is a new row HERE plus its declaration THERE, never a remote URL.
 * 🔑 The family name is OURS and unique (`Video Composer …`), never `Roboto` or `Roboto UI`: a global name would be
 *   picked up by any `ctx.font` that asks for it (see `src/app/ui-font.css`).
 * 🔑 Roboto 3.015 is variable (`fvar` axis `wght` 100–900, read from the bytes of all nine files), so the video
 *   declares the WHOLE range: 500/600/800 are real weights here, whereas «Roboto UI» declares only 400/700.
 * 🔑 Each subset's `unicodeRange` is the glyphs the file really has and is the SAME as in `src/app/ui-font.css`, in
 *   the SAME order (greek after math: the last declared face is tried first, CSS Fonts 4 §4.5). Guard:
 *   `scripts/__tests__/font-assets.test.js`, group Ρ (Ρ9 · Ρ9β).
 *
 * @module config/video-fonts
 */

/** Writing systems a typeface covers — what the editor may promise for a language. */
export type VideoFontScript = 'latin' | 'greek' | 'cyrillic';

export type VideoFontStyle = 'normal' | 'italic';

/** One file of a typeface. */
export interface VideoFontFace {
  /** Public URL of the file (served from `public/`). */
  readonly url: string;
  /** A static weight, or the `[min, max]` of a variable `wght` axis. */
  readonly weight: number | readonly [number, number];
  readonly style: VideoFontStyle;
  /** CSS `unicode-range`; absent ⇒ the file covers every character the family is used for. */
  readonly unicodeRange?: string;
}

export interface VideoFontDefinition {
  /** The typeface's own name, as people know it (a proper noun — never translated). */
  readonly displayName: string;
  /** CSS family name the faces are registered under — unique to the video. */
  readonly family: string;
  /** In declaration order (it matters when two faces claim the same character). */
  readonly faces: readonly VideoFontFace[];
  readonly scripts: readonly VideoFontScript[];
}

const ROBOTO_DIR = '/fonts/roboto/roboto-v3.015';
const ROBOTO_WEIGHT: readonly [number, number] = [100, 900];

/** Subset → `unicode-range`, in the declaration order of `src/app/ui-font.css`. */
const ROBOTO_SUBSETS: readonly (readonly [string, string])[] = [
  ['cyrillic-ext', 'U+0460-0486, U+0488-048F, U+0492-04AF, U+04B2-0513'],
  ['cyrillic', 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116'],
  ['greek-ext', 'U+1F4D'],
  ['math', 'U+0303, U+0391-03A1, U+03A3-03A9, U+03B1-03C9, U+03D1, U+03D6, U+2017, U+203C, U+2070, U+2074-208E, U+2105, U+2126, U+212E, U+2202, U+2206, U+220F, U+2211, U+221A, U+221E, U+222B, U+2248, U+2260, U+2264-2265, U+25CA'],
  ['symbols', 'U+0002, U+215B-215E, U+25A0, U+25CA-25CB, U+25CF'],
  ['vietnamese', 'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303, U+0309, U+0323, U+1EA0-1EF9, U+20AB'],
  ['latin-ext', 'U+0100-0130, U+0132-0151, U+0154-017F, U+018F, U+0192, U+01A0-01A1, U+01AF-01B0, U+01F0, U+01FA-01FF, U+0218-021B, U+0237, U+0259, U+02C7, U+02C9, U+02DD, U+02F3, U+1E00-1E01, U+1E3E-1E3F, U+1E80-1E85, U+1E9E, U+1EF2-1EF9, U+2020, U+20A3-20A4, U+20A6-20AB, U+20B1, U+20B9-20BA, U+20BC-20BD, U+2113'],
  ['greek', 'U+0384-038A, U+038C, U+038E-03A1, U+03A3-03CE, U+03D1-03D2, U+03D6'],
  ['latin', 'U+0000, U+0002, U+000D, U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+02BC, U+02C6, U+02DA, U+02DC, U+2002, U+2009, U+200B, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2032-2033, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD'],
];

export const VIDEO_FONTS = {
  roboto: {
    displayName: 'Roboto',
    family: 'Video Composer Roboto',
    faces: ROBOTO_SUBSETS.map(([subset, unicodeRange]): VideoFontFace => ({
      url: `${ROBOTO_DIR}-${subset}.woff2`,
      weight: ROBOTO_WEIGHT,
      style: 'normal',
      unicodeRange,
    })),
    scripts: ['latin', 'greek', 'cyrillic'],
  },
  'liberation-sans': {
    displayName: 'Liberation Sans',
    family: 'Video Composer Liberation Sans',
    faces: [
      { url: '/fonts/LiberationSans-Regular.ttf', weight: 400, style: 'normal' },
      { url: '/fonts/LiberationSans-Bold.ttf', weight: 700, style: 'normal' },
      { url: '/fonts/LiberationSans-Italic.ttf', weight: 400, style: 'italic' },
      { url: '/fonts/LiberationSans-BoldItalic.ttf', weight: 700, style: 'italic' },
    ],
    scripts: ['latin', 'greek', 'cyrillic'],
  },
  /**
   * ADR-805 §11 — Noto Serif 2.015 (`name` ID 5 of every file), the six Google Fonts v33 subsets, unaltered. Variable
   * `wght` 100–900 (`fvar` of all six). Each `unicodeRange` is Google's range INTERSECTED with the file's own `cmap`
   * (ADR-805 §10.6): Google promises e.g. 387 codepoints for `latin`, the file has 227 of them. Order as Google
   * declares it (no `math` subset here, so no overlap with `greek`). Each `url` is a literal so that `Ρ9β` checks it
   * against `.font-assets.json`.
   */
  'noto-serif': {
    displayName: 'Noto Serif',
    family: 'Video Composer Noto Serif',
    faces: [
      { url: '/fonts/noto-serif/noto-serif-v2.015-cyrillic-ext.woff2', weight: [100, 900], style: 'normal', unicodeRange: 'U+0460-048F, U+0492-04AF, U+04B2-052F, U+1C80-1C88, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F' },
      { url: '/fonts/noto-serif/noto-serif-v2.015-cyrillic.woff2', weight: [100, 900], style: 'normal', unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
      { url: '/fonts/noto-serif/noto-serif-v2.015-greek-ext.woff2', weight: [100, 900], style: 'normal', unicodeRange: 'U+1F00-1F15, U+1F18-1F1D, U+1F20-1F45, U+1F48-1F4D, U+1F50-1F57, U+1F59, U+1F5B, U+1F5D, U+1F5F-1F7D, U+1F80-1FB4, U+1FB6-1FC4, U+1FC6-1FD3, U+1FD6-1FDB, U+1FDD-1FEF, U+1FF2-1FF4, U+1FF6-1FFE' },
      { url: '/fonts/noto-serif/noto-serif-v2.015-greek.woff2', weight: [100, 900], style: 'normal', unicodeRange: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03E1, U+03F0-03FF' },
      { url: '/fonts/noto-serif/noto-serif-v2.015-latin-ext.woff2', weight: [100, 900], style: 'normal', unicodeRange: 'U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7CA, U+A7D0-A7D1, U+A7D3, U+A7D5-A7D9, U+A7F2-A7FF' },
      { url: '/fonts/noto-serif/noto-serif-v2.015-latin.woff2', weight: [100, 900], style: 'normal', unicodeRange: 'U+0000, U+000D, U+0020-007E, U+00A0-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2002, U+2009, U+200B, U+2013-2014, U+2018-201A, U+201C-201E, U+2022, U+2026, U+2032-2033, U+2039-203A, U+2044, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD' },
    ],
    scripts: ['latin', 'greek', 'cyrillic'],
  },
} as const satisfies Readonly<Record<string, VideoFontDefinition>>;

export type VideoFontId = keyof typeof VIDEO_FONTS;

export function isVideoFontId(value: unknown): value is VideoFontId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(VIDEO_FONTS, value);
}
