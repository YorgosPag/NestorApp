/**
 * ADR-957 §3.18 — αντίθεση κειμένου στον ΕΝΑ προέλεγχο: ΠΟΙΟ στρώμα, ΠΟΤΕ, πάνω σε ΤΙ φόντο, με ΠΟΙΟ κατώφλι — και
 * η κρίση ανά εικονοστοιχείο (χειρότερο 5% των λόγων, όχι μέσος όρος).
 */

import { WCAG_CONTRAST } from '@/lib/color/wcag-contrast';
import { fontSizeFor } from '@/features/video-studio/reel-kit/reel-frame';
import { REEL_TYPE_SCALE, type ReelTextRole } from '@/features/video-studio/reel-kit/reel-templates';

import { videoPreflight } from '../preflight';
import {
  judgeTextContrast,
  textContrastLimit,
  textContrastTargets,
  videoTextSizeClass,
  type TextInk,
} from '../preflight/text-contrast';
import type { TimelineBox, TimelineRectLayer, TimelineTextLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

const W = 100;
const H = 100;
const BOX: TimelineBox = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
const WHITE: TextInk = { r: 255, g: 255, b: 255, alpha: 1 };
const BLACK: TextInk = { r: 0, g: 0, b: 0, alpha: 1 };

/** Γκρι φόντο `base`, με τιμή `spot` στα εικονοστοιχεία όπου `inSpot(x, y)`. */
function frame(base: number, spot = base, inSpot: (x: number, y: number) => boolean = () => false) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const v = inSpot(x, y) ? spot : base;
      rgba.set([v, v, v, 255], (y * W + x) * 4);
    }
  }
  return rgba;
}

const judge = (rgba: Uint8ClampedArray, ink: TextInk) => judgeTextContrast(rgba, { width: W, height: H }, BOX, ink);

describe('judgeTextContrast — η κρίση ανά εικονοστοιχείο', () => {
  it('λευκό σε σκούρο φόντο ⇒ περνά το 4,5:1', () => {
    expect(judge(frame(30), WHITE)).toBeGreaterThanOrEqual(WCAG_CONTRAST.normal);
  });

  it('🔴 λευκό πάνω σε ΦΩΤΕΙΝΗ ΚΗΛΙΔΑ (~10% του κουτιού) ⇒ αποτυγχάνει, ενώ ο μέσος όρος θα περνούσε', () => {
    const spot = frame(30, 250, (x, y) => x >= 10 && x < 90 && y >= 10 && y < 18);
    const ratio = judge(spot, WHITE);
    expect(ratio).toBeLessThan(WCAG_CONTRAST.large);
    // Ο μέσος όρος των λόγων είναι πάνω από το 4,5 — γι' αυτό ΔΕΝ κρίνουμε με μέσο.
    expect(judge(frame(30), WHITE) * 0.9 + ratio * 0.1).toBeGreaterThan(WCAG_CONTRAST.normal);
  });

  it('κηλίδα κάτω από το 5% του κουτιού ⇒ δεν κρίνει μόνη της', () => {
    const tiny = frame(30, 250, (x, y) => x >= 10 && x < 90 && y === 10);
    expect(judge(tiny, WHITE)).toBeGreaterThanOrEqual(WCAG_CONTRAST.normal);
  });

  it('σκούρο κείμενο: περνά σε φωτεινό φόντο, αποτυγχάνει σε σκούρο', () => {
    expect(judge(frame(250), BLACK)).toBeGreaterThanOrEqual(WCAG_CONTRAST.normal);
    expect(judge(frame(40), BLACK)).toBeLessThan(WCAG_CONTRAST.large);
  });

  it('άλφα 0,82 (το `secondaryText` του Reel) διαβάζεται ΧΕΙΡΟΤΕΡΑ από το αδιαφανές', () => {
    const mid = frame(110);
    expect(judge(mid, { ...WHITE, alpha: 0.82 })).toBeLessThan(judge(mid, WHITE));
  });

  it('μετρά ΜΟΝΟ μέσα στο κουτί του στρώματος', () => {
    const outside = frame(30, 250, (_x, y) => y < 10);
    expect(judge(outside, WHITE)).toBeGreaterThanOrEqual(WCAG_CONTRAST.normal);
  });
});

describe('videoTextSizeClass — «μεγάλο» κατά WCAG, με τη μικρή πλευρά = 320 CSS px', () => {
  const REEL = { width: 1080, height: 1920 };
  const EXPECTED: Readonly<Record<ReelTextRole, 'large' | 'normal'>> = {
    name: 'large',
    body: 'normal',
    caption: 'normal',
    contact: 'normal',
  };

  it.each(Object.keys(REEL_TYPE_SCALE) as ReelTextRole[])('REEL_TYPE_SCALE.%s', (role) => {
    const { shortSide, weight } = REEL_TYPE_SCALE[role];
    expect(videoTextSizeClass(fontSizeFor('reel', shortSide), weight, REEL)).toBe(EXPECTED[role]);
  });

  it('ακριβώς στο κατώφλι 18pt (24px) ⇒ μεγάλο· λίγο κάτω ⇒ κανονικό', () => {
    const square = { width: 1000, height: 1000 };
    expect(videoTextSizeClass(24 / 320, 400, square)).toBe('large');
    expect(videoTextSizeClass(23.9 / 320, 400, square)).toBe('normal');
  });

  it('ακριβώς στο κατώφλι 14pt έντονο (18,67px) ⇒ μεγάλο μόνο με βάρος ≥ 700', () => {
    const square = { width: 1000, height: 1000 };
    const px14pt = (14 * 96) / 72;
    expect(videoTextSizeClass(px14pt / 320, 700, square)).toBe('large');
    expect(videoTextSizeClass(px14pt / 320, 600, square)).toBe('normal');
  });
});

function text(id: string, extra: Partial<TimelineTextLayer> = {}): TimelineTextLayer {
  return {
    id, kind: 'text', text: 'Θέα στη θάλασσα', box: BOX, fontSize: 0.03, fontWeight: 400, color: '#fff',
    align: 'center', verticalAlign: 'middle', ...extra,
  };
}

const rect = (id: string): TimelineRectLayer => ({ id, kind: 'rect', box: BOX, fill: 'rgba(0,0,0,0.42)' });

describe('textContrastTargets — ΠΟΙΟ, ΠΟΤΕ, πάνω σε ΤΙ', () => {
  it('ένα δείγμα ανά στρώμα κειμένου, στη μέση της ηρεμίας του (μετά την είσοδο, πριν την έξοδο)', () => {
    const layer = text('t', { startSec: 1, endSec: 5, enter: { kind: 'fade', durationSec: 1 }, exit: { kind: 'fade', durationSec: 1 } });
    const tl = timeline([chapter('a', [scene('s0', 2), scene('s1', 6, [layer])])]);
    const [target] = textContrastTargets(tl);
    // Ηρεμία 2″…4″ της σκηνής ⇒ 3″ ⇒ 2 + 3 = 5″ του βίντεο.
    expect(target).toEqual(expect.objectContaining({ chapterIndex: 0, sceneIndex: 1, sceneId: 's1', layerId: 't', atSec: 5 }));
    expect(target.frame).toBe(150);
  });

  it('φόντο = ό,τι είναι ΚΑΤΩ από το στρώμα· το ίδιο και ό,τι είναι από πάνω του φεύγουν', () => {
    const tl = timeline([chapter('a', [scene('s', 4, [rect('scrim'), text('t'), rect('over')])])]);
    const [target] = textContrastTargets(tl);
    expect(target.background.chapters[0].scenes[0].layers.map((l) => l.id)).toEqual(['scrim']);
    // Το χρονολόγιο-φόντο κρατά το ρολόι: ίδιες σκηνές, ίδιες διάρκειες.
    expect(target.background.chapters[0].scenes[0].durationSec).toBe(4);
  });

  it('κατώφλι από το μέγεθος: μεγάλος έντονος τίτλος ⇒ 3:1 · υπότιτλος ⇒ 4,5:1', () => {
    const tl = timeline([chapter('a', [scene('s', 4, [
      text('name', { fontSize: fontSizeFor('reel', REEL_TYPE_SCALE.name.shortSide), fontWeight: 800 }),
      text('cap', { fontSize: fontSizeFor('reel', REEL_TYPE_SCALE.caption.shortSide), fontWeight: 500, role: 'caption' }),
    ])])]);
    expect(textContrastTargets(tl).map((t) => t.limit)).toEqual([WCAG_CONTRAST.large, WCAG_CONTRAST.normal]);
    expect(textContrastLimit(tl.chapters[0].scenes[0].layers[0] as TimelineTextLayer, { width: 1080, height: 1920 }))
      .toBe(WCAG_CONTRAST.large);
  });

  it('κενό κείμενο, άλλα είδη στρωμάτων και παράθυρο που δεν ανοίγει ⇒ κανένας στόχος', () => {
    const tl = timeline([chapter('a', [scene('s', 4, [rect('r'), text('empty', { text: '  ' }), text('never', { startSec: 3, endSec: 2 })])])]);
    expect(textContrastTargets(tl)).toEqual([]);
  });
});

describe('videoPreflight — το εύρημα `text-contrast`', () => {
  const tl = timeline([chapter('a', [scene('s', 4, [text('t', { role: 'caption', text: 'α'.repeat(40), startSec: 0, endSec: 1 })])])]);
  const measurement = { chapterIndex: 0, sceneIndex: 0, sceneId: 's', layerId: 't', atSec: 0.5, limit: WCAG_CONTRAST.normal };

  it('κάτω από το κατώφλι ⇒ εύρημα, ΜΕΤΑ τους υπότιτλους, με τη διεύθυνση του στρώματος', () => {
    const issues = videoPreflight({ timeline: tl, platforms: [], contrast: [{ ...measurement, ratio: 2.1 }] });
    expect(issues.map((i) => i.kind)).toEqual(['caption-too-fast', 'text-contrast']);
    expect(issues[1]).toEqual({ kind: 'text-contrast', ...measurement, ratio: 2.1 });
  });

  it('στο κατώφλι ή πάνω ⇒ τίποτα · μετρήσεις που λείπουν ⇒ «δεν κρίθηκε ακόμη»', () => {
    expect(videoPreflight({ timeline: tl, platforms: [], contrast: [{ ...measurement, ratio: 4.5 }] }).map((i) => i.kind))
      .toEqual(['caption-too-fast']);
    expect(videoPreflight({ timeline: tl, platforms: [] }).map((i) => i.kind)).toEqual(['caption-too-fast']);
  });
});

describe('γυρισμένο στρώμα (ADR-957 §3.30 Κ4)', () => {
  // Ρόμβος μέσα στο BOX: κρίνονται ΜΟΝΟ τα εικονοστοιχεία με κέντρο μέσα του.
  const DIAMOND = [{ x: 0.5, y: 0.1 }, { x: 0.9, y: 0.5 }, { x: 0.5, y: 0.9 }, { x: 0.1, y: 0.5 }];
  const inDiamond = (x: number, y: number) => Math.abs((x + 0.5) / W - 0.5) + Math.abs((y + 0.5) / H - 0.5) <= 0.4;

  it('🔴 φωτεινές γωνίες του περιβάλλοντος κουτιού ΕΞΩ από το γυρισμένο σχήμα δεν κρίνονται', () => {
    const rgba = frame(250, 20, inDiamond);
    expect(judge(rgba, WHITE)).toBeLessThan(WCAG_CONTRAST.normal);
    const turned = judgeTextContrast(rgba, { width: W, height: H }, { ...BOX, outline: DIAMOND }, WHITE);
    expect(turned).toBeGreaterThanOrEqual(WCAG_CONTRAST.normal);
  });

  it('ο στόχος γυρισμένου στρώματος φέρει το περιβάλλον κουτί + τις 4 γωνίες· αγύριστο ⇒ καμία outline', () => {
    const base: TimelineTextLayer = {
      id: 't', kind: 'text', text: 'Γεια', fontSize: 0.05, fontWeight: 400, color: '#fff', align: 'start',
      verticalAlign: 'top', box: { x: 0.3, y: 0.4, w: 0.4, h: 0.2 },
    };
    const [plain] = textContrastTargets(timeline([chapter('c', [scene('s', 2, [base])])]));
    expect(plain.box).toEqual(base.box);
    expect(plain.box.outline).toBeUndefined();
    const [turned] = textContrastTargets(timeline([chapter('c', [scene('s', 2, [{ ...base, rotation: 30 }])])]));
    expect(turned.box.outline).toHaveLength(4);
    expect(turned.box.w).toBeGreaterThan(base.box.w);
  });
});
