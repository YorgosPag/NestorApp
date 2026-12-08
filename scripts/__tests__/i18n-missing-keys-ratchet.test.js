/**
 * CHECK 3.8 — η κρίση του ratchet, κατά κάδο (ADR-777 §8.41).
 *
 * 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ. Μέχρι τις 2026-08-21 η CHECK 3.8 **δεν είχε
 * καμία άγκυρα** — ούτε μία. Ήταν πύλη που μπλοκάρει commits, με κριτήριο που
 * κανείς δεν εκτελούσε σε δοκιμή, και baseline γραμμένη από **άλλη μηχανή**
 * (ο γεννήτορας δεν εφάρμοζε `withCompatNamespaces` και είχε δικό του
 * `extractTCalls`): μετρημένη απόκλιση **114 έναντι 6** στο ίδιο δέντρο.
 */
const path = require('node:path');
const fs = require('node:fs');
const { judgeAgainstBaseline } = require('../lib/i18n-missing-keys-ratchet');

const bare = (n) => Array.from({ length: n }, (_, i) => ({ key: `b${i}`, line: i, bucket: 'bare' }));
const explicit = (n) => Array.from({ length: n }, (_, i) => ({ key: `ns:e${i}`, line: i, bucket: 'explicit' }));

describe('Κ — το ratchet κρίνει ΑΝΑ ΚΑΔΟ', () => {
  it('Κ1 — μέσα στα όρια και στους δύο κάδους ⇒ περνά', () => {
    const v = judgeAgainstBaseline([...bare(2), ...explicit(3)], { bare: 2, explicit: 3 });
    expect(v.blocked).toBe(false);
    expect(v.overflow).toEqual([]);
  });

  // 🔴 Η ΑΓΚΥΡΑ ΠΟΥ ΔΙΚΑΙΟΛΟΓΕΙ ΤΟΥΣ ΔΥΟ ΚΑΔΟΥΣ: το ΣΥΝΟΛΟ δεν κουνιέται.
  // Με έναν αριθμό αυτό θα περνούσε — και το ρητό θα ξαναγινόταν αόρατο.
  it('Κ2 — ΑΝΤΑΛΛΑΓΗ (−1 σκέτο, +1 ρητό, ίδιο σύνολο) ⇒ ΜΠΛΟΚΑΡΕΙ', () => {
    const v = judgeAgainstBaseline([...bare(4), ...explicit(1)], { bare: 5, explicit: 0 });
    expect(v.blocked).toBe(true);
    expect(v.overflow.map(k => k.key)).toEqual(['ns:e0']);
  });

  it('Κ3 — πρόοδος στον έναν κάδο ΔΕΝ πληρώνει παλινδρόμηση στον άλλο', () => {
    const v = judgeAgainstBaseline([...bare(0), ...explicit(4)], { bare: 5, explicit: 3 });
    expect(v.blocked).toBe(true);
  });

  // ⚠️ Το overflow ονομάζει ΤΟΝ ΠΡΑΓΜΑΤΙΚΟ ΠΑΡΑΒΑΤΗ. Το παλιό `slice(-newCount)`
  // έδειχνε «οποιοδήποτε τελευταίο», δηλαδή μπορούσε να στείλει τον αναγνώστη σε
  // κλειδί που δεν έφταιγε — και μια αναφορά που δείχνει λάθος γραμμή κοστίζει
  // ακριβώς όσο μια πύλη που δεν μιλά.
  it('Κ4 — το overflow ονομάζει τα κλειδιά ΤΟΥ κάδου που παλινδρόμησε', () => {
    const v = judgeAgainstBaseline([...bare(7), ...explicit(1)], { bare: 5, explicit: 1 });
    expect(v.overflow.map(k => k.key)).toEqual(['b5', 'b6']);
  });

  it('Κ5 — νέο αρχείο (καμία εγγραφή) ⇒ μηδενική ανοχή και στους δύο', () => {
    expect(judgeAgainstBaseline(explicit(1), 0).blocked).toBe(true);
    expect(judgeAgainstBaseline(bare(1), 0).blocked).toBe(true);
    expect(judgeAgainstBaseline([], 0).blocked).toBe(false);
  });

  // 🔴 ΤΟ ΠΑΛΙΟ ΣΧΗΜΑ ΔΕΝ ΔΙΝΕΙ ΣΙΩΠΗΛΗ ΑΔΕΙΑ ΣΤΑ ΡΗΤΑ. Μια μπαγιάτικη baseline
  // μετρήθηκε ΠΡΙΝ υπάρξει η έννοια «ρητό» — άρα δεν έχει γνώμη γι' αυτά, και
  // «καμία γνώμη» σημαίνει **μηδέν**, ποτέ «ό,τι θέλεις».
  it('Κ6 — παλιό σχήμα: ο αριθμός αφορά ΜΟΝΟ τα σκέτα', () => {
    expect(judgeAgainstBaseline(bare(5), 5).blocked).toBe(false);
    expect(judgeAgainstBaseline([...bare(5), ...explicit(1)], 5).blocked).toBe(true);
  });
});

// ─── Π: «υπάρχει το κλειδί;» — ΕΝΑ κριτήριο ────────────────────────────────────
//
// 🔴 ΗΤΑΝ ΔΥΟ, ΚΑΙ ΔΙΕΦΕΡΑΝ ΣΤΟ ΚΡΙΤΗΡΙΟ, ΟΧΙ ΣΤΗ ΜΟΡΦΗ. Η πύλη ήταν plural-aware,
// ο γεννήτορας της baseline όχι ⇒ κλειδί ορισμένο μόνο ως `foo_other` μετριόταν
// **υπαρκτό** από τη μία και **λείπον** από την άλλη. Μετρημένη επίπτωση: η baseline
// έπεσε **25/8 → 24/7** μόλις ενοποιήθηκαν. Το βρήκε ο **N.18 (jscpd)**, όχι σκέψη:
// οι δύο υλοποιήσεις έμοιαζαν αρκετά ώστε ένας άνθρωπος να τις προσπεράσει.

describe('Π — «υπάρχει;» = ό,τι ΛΥΝΕΙ ο runtime (i18next-icu), σε ΜΙΑ θέση', () => {
  const { keyExists } = require('../lib/i18n-missing-keys-ratchet');

  // 🔴 ADR-867 (2026-09-22): αυτό το μπλοκ λεγόταν «plural-aware» και ΚΛΕΙΔΩΝΕ ότι το `items_other` ικανοποιεί
  // το `t('items')` — το μοντέλο του ΣΚΕΤΟΥ i18next. Ο runtime μας είναι i18next-icu: επίθημα ⇒ ΩΜΟ ΚΛΕΙΔΙ στην
  // οθόνη (μετρημένο στην `i18n-runtime-dialect.test.js` με την πραγματική μηχανή). Ο «μάρτυρας» Π5 ήταν το ίδιο
  // το σφάλμα: το `missingBanner.title` υπήρχε ΜΟΝΟ ως `title_one/_other` και έδειχνε ωμό κλειδί στο DXF.

  it('Π1 — κλειδί ορισμένο ΜΟΝΟ με επίθημα ΔΕΝ υπάρχει (ο runtime δεν το λύνει)', () => {
    // ⛔ MUTATION: ξαναβάλε την αποδοχή επιθημάτων στο keyExists ⇒ κόκκινο.
    expect(keyExists({ items_other: 'x' }, 'items')).toBe(false);
    expect(keyExists({ items_one: 'x' }, 'items')).toBe(false);
  });

  it('Π2 — ο παρονομαστής: το ίδιο το κλειδί υπάρχει· το ανύπαρκτο μένει ανύπαρκτο', () => {
    expect(keyExists({ items: '{count, plural, one {# x} other {# x}}' }, 'items')).toBe(true);
    expect(keyExists({}, 'items')).toBe(false);
  });

  it('Π3 — εμφωλευμένη διαδρομή: μόνο το ακριβές φύλλο', () => {
    expect(keyExists({ a: { b: { c: 'x' } } }, 'a.b.c')).toBe(true);
    expect(keyExists({ a: { b: { c_other: 'x' } } }, 'a.b.c')).toBe(false);
    expect(keyExists({ a: { b: 'leaf' } }, 'a.b.c')).toBe(false);
  });

  it('Π5 — ο (πρώην) μάρτυρας: `textFonts.missingBanner.title` είναι ΕΝΑ κλειδί ICU, σε el ΚΑΙ en', () => {
    for (const lang of ['el', 'en']) {
      const locale = JSON.parse(fs.readFileSync(
        path.join(__dirname, '..', '..', 'src', 'i18n', 'locales', lang, 'textFonts.json'), 'utf8'));
      expect(locale.missingBanner.title).toEqual(expect.stringContaining('{count, plural,'));
      expect(locale.missingBanner.title_other).toBeUndefined();
      expect(keyExists(locale, 'missingBanner.title')).toBe(true);
    }
  });

  it('Π4 — το αρχείο που θεράπευσε η ενοποίηση ΔΕΝ είναι στη baseline', () => {
    const b = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', '..', '.i18n-missing-keys-baseline.json'), 'utf8'));
    expect(b.files['src/subapps/dxf-viewer/ui/text-toolbar/MissingFontBanner.tsx']).toBeUndefined();
    expect(b._meta.totalViolations).toBe(24);
  });
});

describe('Β — ΜΙΑ μηχανή μετράει, όχι δύο', () => {
  const REPO = path.join(__dirname, '..', '..');
  const { collectMissingKeys } = require('../lib/i18n-missing-keys-ratchet');
  const L = require('../lib/i18n-namespace-extract');

  const keyExists = (obj, dotted) => {
    let cur = obj;
    for (const part of String(dotted).split('.')) {
      if (!cur || typeof cur !== 'object' || !(part in cur)) return false;
      cur = cur[part];
    }
    return true;
  };
  const deps = (localeMap) => ({
    bundles: new Map(),
    compat: new Map([['parent', ['child']]]),
    loadLocale: (ns) => localeMap[ns] || null,
    extractNamespaces: L.extractNamespaces,
    extractTCalls: L.extractTCalls,
    extractExplicitTCalls: L.extractExplicitTCalls,
    withCompatNamespaces: L.withCompatNamespaces,
    keyExists,
  });

  // 🔴 Η ΑΓΚΥΡΑ ΠΟΥ ΕΓΡΑΨΕ Η ΜΕΤΑΛΛΑΞΗ Μ6. Η πρώτη εκδοχή έκρινε το **κείμενο** του
  // γεννήτορα («αναφέρει `withCompatNamespaces`;») και έμεινε ΠΡΑΣΙΝΗ όταν η
  // μετάλλαξη έσβησε τη **χρήση** κρατώντας την εισαγωγή. Πλέον κρίνεται η
  // συμπεριφορά: κλειδί που ζει ΜΟΝΟ στο compat namespace ΔΕΝ είναι παραβίαση.
  it('Β1 — το compat namespace λύνει, αλλιώς η baseline φουσκώνει σιωπηλά', () => {
    const src = "useTranslation('parent'); t('lives.in.child');";
    const out = collectMissingKeys(src, deps({ parent: {}, child: { lives: { in: { child: 'ok' } } } }));
    expect(out.missingKeys).toEqual([]);
  });

  // ⚠️ Ο ΠΑΡΟΝΟΜΑΣΤΗΣ: χωρίς αυτό, το Β1 θα ήταν πράσινο ακόμα κι αν ο σαρωτής
  // δεν έβλεπε ΚΑΜΙΑ κλήση — «μηδέν παραβιάσεις» επειδή μηδέν μετρήθηκαν.
  it('Β2 — και το ίδιο κλειδί ΧΩΡΙΣ το compat locale ΕΙΝΑΙ παραβίαση', () => {
    const src = "useTranslation('parent'); t('lives.in.child');";
    const out = collectMissingKeys(src, deps({ parent: {}, child: {} }));
    expect(out.missingKeys.map(k => k.key)).toEqual(['lives.in.child']);
    expect(out.missingKeys[0].bucket).toBe('bare');
  });

  it('Β3 — το ρητό κρίνεται ΜΟΝΟ στο namespace που ονομάζει, ποτέ στο compat', () => {
    const src = "useTranslation('parent'); t('parent:only.in.child');";
    const out = collectMissingKeys(src, deps({ parent: {}, child: { only: { in: { child: 'x' } } } }));
    expect(out.missingKeys.map(k => k.key)).toEqual(['parent:only.in.child']);
    expect(out.missingKeys[0].bucket).toBe('explicit');
  });

  it('Β4 — αρχείο χωρίς δηλωμένο namespace δεν κρίνεται καθόλου', () => {
    expect(collectMissingKeys("t('x.y');", deps({}))).toBeNull();
  });

  it('Β5 — η baseline είναι σε σχήμα δύο κάδων', () => {
    const b = JSON.parse(fs.readFileSync(path.join(REPO, '.i18n-missing-keys-baseline.json'), 'utf8'));
    const entries = Object.values(b.files);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(typeof e.bare).toBe('number');
      expect(typeof e.explicit).toBe('number');
    }
  });

  // 🔑 ΔΟΜΙΚΗ ΑΓΚΥΡΑ: αν κάποιος ξαναγράψει τοπικό αντίγραφο μέτρησης, η μηχανή
  // ξαναγίνεται δύο — και η baseline ξαναγίνεται «άλλη μηχανή» (ADR-749).
  it('Β6 — και οι ΔΥΟ καταναλωτές καλούν την ίδια collectMissingKeys', () => {
    for (const f of ['check-i18n-missing-keys.js', 'generate-i18n-keys-baseline.js']) {
      const src = fs.readFileSync(path.join(REPO, 'scripts', f), 'utf8');
      // η πύλη χτίζει τα deps ανά ΕΙΣΟΔΟ (ADR-924: `--index` ⇒ τα locale του commit) — ίδια μηχανή, άλλο όνομα
      // το `file` περνά ΠΑΝΤΑ: χωρίς αυτό τα namespaces τα δίνει μόνο το regex (ομάδα Γ)
      expect(src).toMatch(/collectMissingKeys\(content, (?:DEPS|deps), file\)/);
      expect(src).not.toMatch(/function\s+extractTCalls\s*\(/);
    }
  });
});


/**
 * Γ — «ΠΟΙΑ NAMESPACES ΔΗΛΩΝΕΙ;» το ρωτά ο ΙΔΙΟΣ αναγνώστης AST με τη CHECK 3.34 (ADR-777 §8.41 · ADR-744 §27).
 *
 * 🔴 Το περιστατικό (2026-12-08): `useTranslation([...COMMON_NAMESPACES, 'parking'])` ⇒ ο εξαγωγέας regex
 * κρατούσε ΜΟΝΟ το `'parking'` ⇒ 17 ψευδώς «λείποντα» κλειδιά του `common-sales` μπλόκαραν commit· και το
 * `useTranslation([...NS])` έδινε ΜΗΔΕΝ namespaces ⇒ το αρχείο δεν κρινόταν καθόλου. Εκτελείται η ΠΡΑΓΜΑΤΙΚΗ
 * καλωδίωση (`makeDeps` + είσοδος δίσκου + on-demand γράφος) σε μικρό αποθετήριο — όχι fixture deps.
 */
describe('Γ — τα δηλωμένα namespaces τα δίνει ο αναγνώστης AST, όχι το regex', () => {
  const os = require('node:os');
  const extract = require('../lib/i18n-namespace-extract');
  const { collectMissingKeys, makeDeps } = require('../lib/i18n-missing-keys-ratchet');
  const { openGateInput } = require('../lib/gate-input');

  const FILES = {
    'tsconfig.base.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
    'src/i18n/namespace-bundles.ts': "export const COMMON_NAMESPACES = ['common', 'common-sales'] as const;\n",
    'src/i18n/locales/el/common.json': '{}',
    'src/i18n/locales/el/common-sales.json': JSON.stringify({ salesParking: { pageTitle: 'Θέσεις' } }),
    'src/i18n/locales/el/parking.json': JSON.stringify({ types: { standard: 'Κανονική' } }),
    'src/ns/decl.ts': "export const PARKING_NS = ['parking'] as const;\n",
    'src/a/spread-bundle.tsx': "import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';\n"
      + "const { t } = useTranslation([...COMMON_NAMESPACES, 'parking']);\n"
      + "t('salesParking.pageTitle'); t('types.standard'); t('nowhere.key');\n",
    'src/a/spread-local.tsx': "const NS = ['parking'] as const;\nconst { t } = useTranslation([...NS]);\n"
      + "t('types.standard'); t('gone.key');\n",
    'src/a/imported.tsx': "import { PARKING_NS } from '@/ns/decl';\nconst { t } = useTranslation(PARKING_NS);\n"
      + "t('types.standard'); t('also.gone');\n",
    'src/a/opaque.tsx': "export function C({ ns }) { const { t } = useTranslation(ns); return t('a.b'); }\n",
  };

  let root;
  let deps;
  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-38-'));
    for (const [rel, text] of Object.entries(FILES)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    }
    deps = makeDeps(root, extract, openGateInput({ root }));
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  const missing = (rel) => {
    const out = collectMissingKeys(fs.readFileSync(path.join(root, rel), 'utf8'), deps, rel);
    return out === null ? null : out.missingKeys.map(k => k.key);
  };

  // το περιστατικό — και ο παρονομαστής στο ίδιο αρχείο: το `nowhere.key` ΠΡΕΠΕΙ να λείπει
  it('Γ1 — `[...BUNDLE, ns]`: τα κλειδιά του bundle ΛΥΝΟΝΤΑΙ, το ανύπαρκτο όχι', () => {
    expect(missing('src/a/spread-bundle.tsx')).toEqual(['nowhere.key']);
  });

  it('Γ2 — `[...ΤΟΠΙΚΗ_ΣΤΑΘΕΡΑ]`: το αρχείο ΚΡΙΝΕΤΑΙ (πριν: μηδέν namespaces ⇒ καμία κρίση)', () => {
    expect(missing('src/a/spread-local.tsx')).toEqual(['gone.key']);
  });

  it('Γ3 — εισαγόμενη σταθερά (μέσω alias `@/`): το αρχείο ΚΡΙΝΕΤΑΙ', () => {
    expect(missing('src/a/imported.tsx')).toEqual(['also.gone']);
  });

  // ⚠️ ό,τι δεν αποτιμάται στατικά ΔΕΝ μαντεύεται — ίδια συμπεριφορά με πριν
  it('Γ4 — αδιαφανές όρισμα (prop) ⇒ δεν κρίνεται', () => {
    expect(missing('src/a/opaque.tsx')).toBeNull();
  });

  it('Γ5 — χωρίς `file` (fixtures) μένει ο εξαγωγέας regex — η παλιά, στενή απάντηση', () => {
    const text = fs.readFileSync(path.join(root, 'src/a/spread-local.tsx'), 'utf8');
    expect(collectMissingKeys(text, deps)).toBeNull();
  });
});
