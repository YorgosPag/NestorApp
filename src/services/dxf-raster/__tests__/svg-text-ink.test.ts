/**
 * ADR-922 §5.1 — Κείμενο DXF στο raster του server, με τις ΑΛΗΘΙΝΕΣ ενσωματωμένες όψεις.
 *
 * 🔑 Καμία κοροϊδία: οι όψεις φορτώνονται από τα ΙΔΙΑ `.ttf` που διαβάζει η παραγωγή
 * (`ensureCadFontsRegistered(nextCadFontBytesOf)` → `public/fonts/`). Ένα stub θα επαλήθευε το stub,
 * όχι τη μικρογραφία που βλέπει ο χρήστης.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ensureCadFontsRegistered, fontFilesUnder, sceneNeedsCadFonts } from '../cad-fonts/cad-font-files';
import { nextCadFontBytesOf } from '../cad-fonts/next-cad-font-files';
import { serializeDxfSceneToSvg } from '../svg-from-dxf-scene';
import { publishFramingOf } from '../publish-ink-bounds';
import { forEachInkPoint, sceneEntityTextInk } from '../svg-text-ink';

const text = (value: string, x: number, y: number, height = 10) => ({
  type: 'text', layer: '0', id: `t-${value}`, position: { x, y }, text: value, height,
});

function inkExtent(entity: Parameters<typeof sceneEntityTextInk>[0]) {
  const ink = sceneEntityTextInk(entity, 0);
  if (!ink) throw new Error('no ink');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  forEachInkPoint(ink, (p) => {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  });
  return { minX, maxX, minY, maxY, ink };
}

beforeAll(async () => {
  await ensureCadFontsRegistered(nextCadFontBytesOf);
}, 30_000);

describe('ensureCadFontsRegistered — οι όψεις του καταλόγου, μία φορά', () => {
  // ⚠️ Ο κατάλογος και η κρυφή μνήμη ζουν ΜΕΣΑ στο subapp (CHECK 3.62): εδώ κρίνεται μόνο ό,τι βλέπει ο server.
  it('φορτώνει τις όψεις: sans (romans.shx → Liberation Sans) ΚΑΙ μονοδιάστημο (txt.shx → Liberation Mono)', async () => {
    await expect(ensureCadFontsRegistered(nextCadFontBytesOf)).resolves.toBeGreaterThan(0);
    const width = (fontFamily: string) => {
      const e = inkExtent({ ...text('iiii', 0, 0), fontFamily });
      return e.maxX - e.minX;
    };
    // Το μονοδιάστημο δίνει στο «i» πλάτος 600/1000 έναντι 222/1000 — δύο ΔΙΑΦΟΡΕΤΙΚΕΣ όψεις, όχι μία εφεδρική.
    expect(width('txt.shx')).toBeGreaterThan(width('romans.shx') * 1.5);
  });

  it('ιδεμποτέντ: παράλληλες κλήσεις μοιράζονται την ΙΔΙΑ υπόσχεση', () => {
    expect(ensureCadFontsRegistered(nextCadFontBytesOf)).toBe(ensureCadFontsRegistered(nextCadFontBytesOf));
  });

  it('ο αναγνώστης δέχεται ΜΟΝΟ αρχείο ακριβώς κάτω από το /fonts/ — ποτέ διαδρομή έξω από τη ρίζα', async () => {
    const read = fontFilesUnder(join(process.cwd(), 'public'));
    await expect(read('/fonts/../package.json')).rejects.toThrow('not a font url');
    await expect(read('/fonts/sub/x.ttf')).rejects.toThrow('not a font url');
    await expect(read('/fonts/Missing-Face.ttf')).rejects.toThrow('font file missing');
  });

  it('Cloud Functions: κάθε όψη του καταλόγου υπάρχει στο functions/public/ ΚΑΙ είναι byte-identical', () => {
    // Η CHECK 3.93 κρίνει «αντίγραφο == πηγή»· εδώ κρίνεται «ο κατάλογος ΔΕΝ ζητά όψη που δεν προβλήθηκε».
    // ⚠️ Ο κατάλογος διαβάζεται ως ΚΕΙΜΕΝΟ: ζει μέσα στο subapp και δεν είναι δηλωμένος δημόσιος (CHECK 3.62).
    const manifest = readFileSync(
      join(process.cwd(), 'src/subapps/dxf-viewer/text-engine/fonts/cad-substitute-font-manifest.ts'), 'utf8');
    const urls = [...manifest.matchAll(/url: '(\/fonts\/[^']+)'/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThanOrEqual(5);
    for (const url of urls) {
      const rel = url.split('/').filter(Boolean);
      const app = readFileSync(join(process.cwd(), 'public', ...rel));
      const functions = readFileSync(join(process.cwd(), 'functions', 'public', ...rel));
      expect({ url, identical: functions.equals(app) }).toEqual({ url, identical: true });
    }
  });

  it('φορτώνει μόνο όταν η σκηνή έχει κείμενο', () => {
    expect(sceneNeedsCadFonts([{ type: 'line' }, { type: 'arc' }])).toBe(false);
    expect(sceneNeedsCadFonts([{ type: 'line' }, { type: 'mtext' }])).toBe(true);
  });
});

describe('σειριοποιητής — κείμενο = αληθινά περιγράμματα, ποτέ <text>', () => {
  it('γράφει <path> γεμισμένο με το μελάνι του layer, χωρίς <text>', () => {
    const { svg, renderedEntities, skippedEntities, missingGlyphs } = serializeDxfSceneToSvg({
      entities: [text('100.00', 0, 0), { type: 'line', layer: '0', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }],
      layers: { 0: { color: '#ff0000' } },
      bounds: { min: { x: 0, y: -20 }, max: { x: 100, y: 20 } },
    });
    expect(svg).not.toContain('<text');
    // Οι διαδρομές TrueType κλείνουν με L πίσω στην αρχή (το γέμισμα του SVG κλείνει κάθε subpath έτσι κι αλλιώς).
    expect(svg).toMatch(/<path d="M[^"]+" fill="#ff0000" stroke="none"\/>/);
    expect(renderedEntities).toBe(2);
    expect(skippedEntities).toBe(0);
    expect(missingGlyphs).toBe(0);
  });

  it('ελληνικά: κάθε γράμμα έχει γλύφο στις Liberation (κανένα .notdef)', () => {
    const { missingGlyphs, renderedEntities } = serializeDxfSceneToSvg({
      entities: [text('ΑΦΡΟΔΙΤΗΣ ΚΑΙ ΟΛΥΜΠΟΥ', 0, 0)],
      bounds: { min: { x: 0, y: -20 }, max: { x: 200, y: 20 } },
    });
    expect(renderedEntities).toBe(1);
    expect(missingGlyphs).toBe(0);
  });

  it('χαρακτήρας χωρίς γλύφο: ΜΕΤΡΙΕΤΑΙ (το «Missing SHX» του AutoCAD), δεν χάνεται σιωπηλά', () => {
    const { missingGlyphs } = serializeDxfSceneToSvg({
      entities: [text('A中', 0, 0)],
      bounds: { min: { x: 0, y: -20 }, max: { x: 100, y: 20 } },
    });
    expect(missingGlyphs).toBe(1);
  });
});

describe('γεωμετρία — ίδια με τον καμβά', () => {
  it('το μελάνι ξεκινά στη θέση (αριστερή στοίχιση) και έχει ύψος κεφαλαίου ≈ ύψος κειμένου', () => {
    const { minX, maxX, minY, maxY } = inkExtent(text('H', 50, 20, 10));
    expect(minX).toBeGreaterThanOrEqual(50);
    expect(minX).toBeLessThan(52);
    expect(maxX).toBeGreaterThan(55);
    // ADR-635 Φ C.22 — το ύψος κειμένου του AutoCAD είναι ύψος ΚΕΦΑΛΑΙΟΥ: το «H» πιάνει ~10 μονάδες.
    expect(maxY - minY).toBeGreaterThan(9.5);
    expect(maxY - minY).toBeLessThan(10.5);
  });

  it('περιστροφή 90°: το κείμενο τρέχει προς τα πάνω (affine στα σημεία ελέγχου)', () => {
    const upright = inkExtent(text('HHHH', 0, 0, 10));
    const rotated = inkExtent({ ...text('HHHH', 0, 0, 10), rotation: 90 });
    const widthUpright = upright.maxX - upright.minX;
    expect(rotated.maxY - rotated.minY).toBeCloseTo(widthUpright, 1);
    expect(rotated.maxX - rotated.minX).toBeLessThan(widthUpright);
  });

  it('κενό κείμενο ⇒ καμία εντολή (κανένα μελάνι), όχι αποτυχία', () => {
    const ink = sceneEntityTextInk(text('', 0, 0), 0);
    expect(ink).not.toBeNull();
    expect(ink?.commands).toHaveLength(0);
  });
});

describe('πλαίσιο δημοσίευσης — το κείμενο είναι μελάνι', () => {
  it('ένα κείμενο μακριά από τη γραμμή μεγαλώνει το πλαίσιο ως τα γράμματά του', () => {
    const line = { type: 'line', layer: 'A', start: { x: 0, y: 0 }, end: { x: 10, y: 10 } };
    const framing = publishFramingOf([line, { ...text('X', 20, 0, 5), layer: 'A' }], undefined);
    expect(framing.inkedEntities).toBe(2);
    expect(framing.bounds?.max.x).toBeGreaterThan(20);
    expect(framing.bounds?.min.x).toBe(0);
  });

  it('κείμενο σε FROZEN layer: ούτε βάφεται ούτε πλαισιώνει (ο ΕΝΑΣ κριτής)', () => {
    const line = { type: 'line', layer: 'A', start: { x: 0, y: 0 }, end: { x: 10, y: 10 } };
    const framing = publishFramingOf([line, { ...text('X', 500, 0), layer: 'F' }], { A: {}, F: { frozen: true } });
    expect(framing.inkedEntities).toBe(1);
    expect(framing.bounds?.max.x).toBe(10);
  });
});
