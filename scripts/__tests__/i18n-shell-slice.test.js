/**
 * CHECK 3.34 — i18n key-level shell slice: Jest suite (ADR-744).
 *
 * Four of these groups are load-bearing rather than decorative — they are the
 * ones that go red against the *obvious wrong implementation*:
 *
 *   Group 2 (dynamic boundary) — following `import()` edges is what ADR-700
 *     does, and doing it here measured 7.492 files / 2,93 MB instead of 393 /
 *     35 KB. If anyone "fixes" the walk to follow dynamic imports, Group 2 fails.
 *
 *   Group 4 (the ladder) — every rung was added because a real call site in this
 *     repo needed it. A regex-based rewrite cannot tell `t(a ? 'x' : 'y')` from
 *     `t(a)`, and the difference is 400 bytes versus a 40 KB namespace.
 *
 *   Group 6 (fingerprint locality) — the pre-commit layer re-fingerprints ONE
 *     staged file with no graph and no siblings, and must land on the exact
 *     number the generator wrote. If anyone folds a resolved key set into the
 *     fingerprint, the gate becomes permanently and invisibly red on any file
 *     whose keys come from elsewhere. Group 6 is the only thing watching.
 *
 *   Group 8 (line endings) — core.autocrlf=true with no .gitattributes means a
 *     raw byte comparison is red on every Windows checkout regardless of
 *     freshness. Inherited verbatim from ADR-727's trap #2.
 *
 * Fixtures are built programmatically: the inputs are a few lines of TS or JSON
 * whose *content* is the point of each assertion, and an on-disk fixture would
 * hide that content from the reader.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LIB = path.resolve(__dirname, '..', 'lib', 'i18n-shell-slice');
const { computeShellClosure } = require(path.join(LIB, 'shell-closure'));
const { auditLedger, describeFailures, LEDGER_LIMIT_BYTES } = require(path.join(LIB, 'ledger'));
const {
  CENSUS,
  auditShellCensus,
  announceCensusSlack,
  describeCensusFailures,
  parseShellDeclaration,
  parseSeal,
} = require(path.join(LIB, 'shell-census'));
const CONFIG = require(path.join(LIB, 'config')).loadConfig(path.resolve(__dirname, '..', '..'));
const {
  splitKey,
  staticPrefixOf,
  leftmostStringLiteral,
  resolveAccessChain,
  collectLocalConstants,
  collectStringConstants,
  expandTemplate,
  harvestPropertyValues,
  loadKeyConstants,
  hasDefaultValue,
  parseSource,
  extractSurface,
  classifyTranslateCalls,
} = require(path.join(LIB, 'key-extract'));
const {
  pruneNamespace,
  aggregateMissing,
  stableStringify,
  sha256,
  fingerprintShellFile,
  buildSlices,
} = require(path.join(LIB, 'slice-build'));
const { DEFAULTS, loadConfig, policyFor, parsePolicyEntry, assertKnownFields } = require(path.join(LIB, 'config'));
const { patternToRegExp, serializeWants, hydrateWants } = require(path.join(LIB, 'plan'));
const { bootstrap } = require(path.join(LIB, 'cli'));
const {
  normalize,
  checkArtifactIntegrity,
  parseArgs,
} = require(path.resolve(__dirname, '..', 'check-i18n-shell-slice.js'));
const MG = require(path.resolve(__dirname, '..', 'lib', 'module-graph'));
const { stripComments, extractTCalls } = require(path.resolve(__dirname, '..', 'lib', 'i18n-namespace-extract'));

// ─── helpers ─────────────────────────────────────────────────────────────────

let tmpRoot;

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shell-slice-'));
});

afterEach(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function write(relPath, content) {
  const abs = path.join(tmpRoot, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return MG.toPosix(abs);
}

/** Builds a real module graph over the temp tree — no mocking of the ADR-700 layer. */
function graphOf(files) {
  return MG.buildGraph({
    projectRoot: MG.toPosix(tmpRoot),
    aliases: [],
    files,
    readFile: file => fs.readFileSync(file, 'utf8'),
    onParseError: () => {},
  });
}

function classify(source) {
  return classifyTranslateCalls(source, { file: '/x/a.tsx', keyConstants: new Map() });
}

const keysOf = result => result.keys.map(k => (k.ns ? `${k.ns}:${k.key}` : k.key)).sort();

// ─── Group 1: barrel-aware closure ───────────────────────────────────────────

describe('Group 1 — the closure credits the declaring file, not the barrel', () => {
  it('a named import through a barrel pulls only the declaring module', () => {
    const root = write('src/app/layout.tsx', `import { Button } from './ui';\nexport default function L() { return null; }\n`);
    write('src/app/ui/index.ts', `export { Button } from './button';\nexport { Table } from './table';\n`);
    write('src/app/ui/button.tsx', `export const Button = () => null;\n`);
    write('src/app/ui/table.tsx', `export const Table = () => null;\n`);

    const files = ['src/app/layout.tsx', 'src/app/ui/index.ts', 'src/app/ui/button.tsx', 'src/app/ui/table.tsx']
      .map(f => MG.toPosix(path.join(tmpRoot, f)));
    const closure = computeShellClosure(graphOf(files), [root]);

    expect(closure.files).toContain('src/app/ui/button.tsx');
    expect(closure.files).not.toContain('src/app/ui/table.tsx');
  });

  it('a side-effect import brings the whole module in', () => {
    const root = write('src/app/layout.tsx', `import './polyfill';\nexport default function L() { return null; }\n`);
    const poly = write('src/app/polyfill.ts', `export const x = 1;\n`);
    const closure = computeShellClosure(graphOf([root, poly]), [root]);
    expect(closure.files).toContain('src/app/polyfill.ts');
  });

  it('an unresolvable named import still brings the target module in (fail-safe)', () => {
    const root = write('src/app/layout.tsx', `import Thing from './thing';\nexport default function L() { return Thing; }\n`);
    const thing = write('src/app/thing.ts', `const Thing = 1;\nexport { Thing as default };\n`);
    const closure = computeShellClosure(graphOf([root, thing]), [root]);
    expect(closure.files).toContain('src/app/thing.ts');
  });
});

// ─── Group 2: the boundaries that make a shell a shell ───────────────────────

describe('Group 2 — dynamic and route boundaries (LOAD-BEARING)', () => {
  it('a dynamic import is CUT, not followed', () => {
    const root = write('src/app/layout.tsx', `const Heavy = () => import('./heavy');\nexport default function L() { return Heavy; }\n`);
    const heavy = write('src/app/heavy.tsx', `export const Heavy = () => null;\n`);
    const closure = computeShellClosure(graphOf([root, heavy]), [root]);

    expect(closure.files).not.toContain('src/app/heavy.tsx');
    expect(closure.dynamicBoundaries).toContain('src/app/heavy.tsx');
  });

  // ADR-280 §11.8 Β4.0 — μέχρι 2026-10-30 ο parser έγραφε το σύγχρονο require ως `dynamic` και ο walker το ΕΚΟΒΕ:
  // το `LevelsSystem` (8 οθόνες) έλειπε από τις κλειστότητες. Μετάλλαξη: `require` ⇒ όριο ⇒ κόκκινο.
  it('a synchronous require is FOLLOWED — same chunk, not a boundary', () => {
    const root = write('src/app/layout.tsx', `const lazyCtx = () => require('./ctx');\nexport default function L() { return lazyCtx; }\n`);
    const ctx = write('src/app/ctx.tsx', `export const Ctx = 1;\n`);
    const closure = computeShellClosure(graphOf([root, ctx]), [root]);

    expect(closure.files).toContain('src/app/ctx.tsx');
    expect(closure.dynamicBoundaries).not.toContain('src/app/ctx.tsx');
  });

  it('a page reached by a static import is CUT — it owns its own loading state', () => {
    const root = write('src/app/layout.tsx', `import { P } from './dash/page';\nexport default function L() { return P; }\n`);
    const page = write('src/app/dash/page.tsx', `export const P = () => null;\n`);
    const closure = computeShellClosure(graphOf([root, page]), [root]);

    expect(closure.files).not.toContain('src/app/dash/page.tsx');
    expect(closure.routeBoundaries).toContain('src/app/dash/page.tsx');
  });

  it('a root that IS a page stays in the closure', () => {
    const root = write('src/app/page.tsx', `import { W } from './widget';\nexport default function P() { return W; }\n`);
    const widget = write('src/app/widget.tsx', `export const W = () => null;\n`);
    const closure = computeShellClosure(graphOf([root, widget]), [root]);

    expect(closure.files).toEqual(expect.arrayContaining(['src/app/page.tsx', 'src/app/widget.tsx']));
  });
});

// ─── Group 3: namespace extraction and comment blindness ─────────────────────

describe('Group 3 — a comment is documentation, not a call site', () => {
  it('stripComments blanks comments while preserving length and lines', () => {
    const source = "const a = 1; // t('x')\n/* useTranslation('files') */\nconst b = 2;\n";
    const stripped = stripComments(source);
    expect(stripped).toHaveLength(source.length);
    expect(stripped.split('\n')).toHaveLength(source.split('\n').length);
    expect(stripped).not.toContain('files');
    expect(stripped).toContain('const b = 2;');
  });

  it('does not eat a // inside a string literal', () => {
    const source = `const url = 'https://x.dev'; const k = 'keep';\n`;
    expect(stripComments(source)).toContain("'keep'");
  });

  it('does not eat an escaped // inside a regex literal', () => {
    // A swallowed useTranslation() means a namespace the shell needs never
    // reaches the slice — a raw key on screen. Asymmetric damage, cheap guard.
    const source = `p.replace(/\\/\\//g, ''); useTranslation('files');\n`;
    expect(stripComments(source)).toContain("useTranslation('files')");
  });

  it('extractTCalls keeps its documented behaviour after the move to the shared lib', () => {
    expect(extractTCalls(`t('a.b'), t("c"), t('ns:skipped'), t(x)`).map(m => m.key)).toEqual(['a.b', 'c']);
  });
});

// ─── Group 4: the classification ladder (LOAD-BEARING) ───────────────────────

describe('Group 4 — every rung of the dynamic-key ladder', () => {
  it('explicit ns:key literals are taken (the shared regex drops them)', () => {
    expect(keysOf(classify(`t('files:upload.ok')`))).toEqual(['files:upload.ok']);
  });

  it('a backtick literal with no substitution is a key', () => {
    expect(keysOf(classify('t(`a.b`)'))).toEqual(['a.b']);
  });

  it('both branches of a ternary are taken', () => {
    expect(keysOf(classify(`t(flag ? 'yes.k' : 'no.k')`))).toEqual(['no.k', 'yes.k']);
  });

  it('a template with a static head becomes a PREFIX, not a key', () => {
    const result = classify('t(`emailShare.${templateKey}`)');
    expect(result.prefixes.map(p => p.prefix)).toEqual(['emailShare']);
    expect(result.unresolved).toHaveLength(0);
  });

  it('a template with no static head is unresolved — never guessed', () => {
    expect(classify('t(`${x}.suffix`)').unresolved).toHaveLength(1);
  });

  it("string concatenation yields the leftmost literal's prefix", () => {
    expect(classify(`t('errors.' + code)`).prefixes.map(p => p.prefix)).toEqual(['errors']);
  });

  it('?? and || are alternatives — BOTH sides are classified', () => {
    expect(keysOf(classify(`t('primary.k' || 'other.k')`))).toEqual(['other.k', 'primary.k']);
  });

  it('a half-resolvable alternative keeps the branch it can name AND still reports unresolved', () => {
    // Dropping 'fall.back' because its sibling is opaque would be the wrong
    // direction: a key we keep costs bytes, a key we drop is a raw key.
    const result = classify(`t(a ?? 'fall.back')`);
    expect(keysOf(result)).toEqual(['fall.back']);
    expect(result.unresolved).toHaveLength(1);
  });

  it('a local const map resolves through a computed index (all values)', () => {
    const source = `const M: Record<string,string> = { a: 'p.one', b: 'p.two' };\nt(M[x]);\n`;
    expect(keysOf(classify(source))).toEqual(['p.one', 'p.two']);
  });

  it('a property read off a loop binding resolves from the file literals', () => {
    const source = `const NAV = [{ labelKey: 'account.nav.profile' }, { labelKey: 'account.nav.security' }];\n`
      + `NAV.map(item => t(item.labelKey));\n`;
    expect(keysOf(classify(source))).toEqual(['account.nav.profile', 'account.nav.security']);
  });

  it('a property whose literals live in ANOTHER shell module resolves via the shell-wide harvest', () => {
    const local = `export function Tabs({ tabs }) { return tabs.map(tab => t(tab.labelKey)); }\n`;
    const foreign = harvestPropertyValues(parseSource('/x/cfg.ts', `const TABS = [{ labelKey: 'module.orders' }];\n`));
    const withHarvest = classifyTranslateCalls(local, { file: '/x/tabs.tsx', keyConstants: new Map(), propertyValues: foreign });
    expect(keysOf(withHarvest)).toEqual(['module.orders']);
    // …and stays unresolved without it, which is what forces the two-phase walk.
    expect(classify(local).unresolved).toHaveLength(1);
  });

  it('a defaultValue makes the call incapable of flashing — resolved, contributes nothing', () => {
    const result = classify(`t(anything, { defaultValue: fallback })`);
    expect(result.unresolved).toHaveLength(0);
    expect(result.keys).toHaveLength(0);
    expect(result.defaulted).toBe(1);
  });

  it('an opaque variable with no default is UNRESOLVED — the refusal is the guarantee', () => {
    const result = classify(`t(step.titleKey)`);
    expect(result.unresolved).toHaveLength(1);
    expect(result.unresolved[0].line).toBe(1);
  });

  it('a dynamic { ns } option is unresolved even when the key is a literal', () => {
    expect(classify(`t('a.b', { ns: someNs })`).unresolved).toHaveLength(1);
  });

  it('a static { ns } option overrides the file namespaces', () => {
    expect(keysOf(classify(`t('a.b', { ns: 'files' })`))).toEqual(['files:a.b']);
  });

  it('i18n.t(...) counts as a translate call', () => {
    expect(keysOf(classify(`i18n.t('x:y.z')`))).toEqual(['x:y.z']);
  });
});

// ─── Group 5: key-constant SSoTs ─────────────────────────────────────────────

describe('Group 5 — registered key-constant trees', () => {
  it('resolves a leaf, and a whole subtree when the access stops short', () => {
    write('src/config/keys.ts', `export const K = {\n  files: { a: 'files:one', b: 'files:two' },\n} as const;\n`);
    const constants = loadKeyConstants(tmpRoot, [{ file: 'src/config/keys.ts', exportName: 'K' }]);
    const leaf = classifyTranslateCalls(`t(K.files.a)`, { file: '/x/a.ts', keyConstants: constants });
    const subtree = classifyTranslateCalls(`t(K.files)`, { file: '/x/a.ts', keyConstants: constants });
    expect(keysOf(leaf)).toEqual(['files:one']);
    expect(keysOf(subtree)).toEqual(['files:one', 'files:two']);
  });

  it('a missing constant file is not fatal — it simply resolves nothing', () => {
    expect(loadKeyConstants(tmpRoot, [{ file: 'nope.ts', exportName: 'K' }]).size).toBe(0);
  });
});

// ─── Group 6: fingerprint locality (LOAD-BEARING) ────────────────────────────

describe('Group 6 — the fingerprint must be computable from ONE file', () => {
  const surfaceOf = source => ({
    importSpecs: ['named ./x'],
    namespaces: ['common'],
    ...extractSurface(source, { file: '/x/a.tsx' }),
  });

  it('is stable across runs for identical input', () => {
    const source = `const N = [{ labelKey: 'a.b' }];\nt('c.d');\n`;
    expect(fingerprintShellFile(surfaceOf(source))).toBe(fingerprintShellFile(surfaceOf(source)));
  });

  it('changes when a t() call changes', () => {
    expect(fingerprintShellFile(surfaceOf(`t('a.b');`)))
      .not.toBe(fingerprintShellFile(surfaceOf(`t('a.c');`)));
  });

  it('changes when an import edge changes — the only way a module can join the shell', () => {
    const base = surfaceOf(`t('a.b');`);
    expect(fingerprintShellFile(base))
      .not.toBe(fingerprintShellFile({ ...base, importSpecs: ['named ./y'] }));
  });

  it('does NOT depend on anything resolved from other modules', () => {
    // The surface of a generic renderer is identical whether or not the shell
    // happens to contain a module that supplies its labelKey literals.
    const generic = `export function Tabs({ tabs }) { return tabs.map(tab => t(tab.labelKey)); }\n`;
    const surface = surfaceOf(generic);
    expect(Object.keys(surface)).toEqual(expect.arrayContaining(['callTexts', 'harvest']));
    expect(surface).not.toHaveProperty('keys');
    expect(surface).not.toHaveProperty('unresolved');
  });
});

// ─── Group 6β: the fingerprint covers the file's LOCALLY RESOLVED output (§29) ─

/**
 * 🔴 ADR-744 §29 — ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ ΤΗΣ ΚΛΑΣΗΣ, ΑΝΑΠΑΡΑΓΜΕΝΟ ΜΕΣΑ ΑΠΟ ΤΗΝ ΠΡΑΓΜΑΤΙΚΗ ΠΥΛΗ.
 *
 * Το `05fa9f35` πέρασε πράσινο το Layer 1 με νέα κλειδιά σε διαδρομή. Το §28 έκλεισε
 * τη μία πόρτα (άλυτος specifier). Εδώ η άλλη, μετρημένη σε 104/2.505 αρχεία
 * κλειστότητας: αλλαγή **τιμής σταθεράς** μετακινεί τα κλειδιά, όχι το αποτύπωμα.
 *
 * ⚠️ Το «πριν» είναι ο ΠΑΡΟΝΟΜΑΣΤΗΣ (Ζ0): με το παλιό σχήμα αποτυπώματος οι δύο εκδοχές
 * ΣΥΜΠΙΠΤΟΥΝ. Χωρίς αυτό, το Ζ1 θα μπορούσε να είναι κόκκινο για άσχετο λόγο.
 * ⚠️ Μετάλλαξη ΜΟΝΟ σε προσωρινό fixture — ποτέ επί τόπου σε tracked αρχείο.
 */
describe('Group 6β — §29: a constant VALUE that moves keys moves the fingerprint', () => {
  const { analyseFile } = require(path.join(LIB, 'plan'));
  const ROUTE_MODULE = 'src/routes/EnergyPanel.tsx';
  const CONTEXT = { excludeConsumers: [], bundles: new Map() };

  const panel = (prefix, padding = '') =>
    `import { useTranslation } from 'react-i18next';\n${padding}` +
    `const KEYS = '${prefix}';\n` +
    `export function EnergyPanel() {\n  const { t } = useTranslation('listing');\n  return t(\`\${KEYS}.addSource\`);\n}\n`;

  /**
   * Ο ΓΕΝΝΗΤΟΡΑΣ και η ΣΚΑΝΔΑΛΗ του G: ίδιος δρόμος (`analyseFile` → `fingerprintShellFile`).
   * ADR-744 §32.11 — ως τότε το Ζ1/Ζ2 περνούσαν από τον αποσυρμένο C (πίνακας `routeFiles`)· ο G
   * συγκρίνει το ΙΔΙΟ αποτύπωμα γονέα ↔ commit, και το Ξ8 το τρέχει από άκρη σε άκρη μέσα από την πύλη.
   */
  function recordAsGenerator(content) {
    const abs = write(ROUTE_MODULE, content);
    return fingerprintShellFile(analyseFile(MG.toPosix(tmpRoot), ROUTE_MODULE, graphOf([abs]), CONTEXT));
  }

  const legacyFingerprint = ({ resolution, ...rest }) => fingerprintShellFile(rest);
  const surfaceOf = content => ({ importSpecs: [], namespaces: ['listing'], ...extractSurface(content, { file: '/x/p.tsx' }) });

  it('Ζ0 ΠΑΡΟΝΟΜΑΣΤΗΣ: με το ΠΑΛΙΟ σχήμα (χωρίς `resolution`) οι δύο εκδοχές ΣΥΜΠΙΠΤΟΥΝ — η τρύπα, μετρημένη', () => {
    const before = surfaceOf(panel('energy.form'));
    const after = surfaceOf(panel('energy.cost'));
    expect(after.resolution.keys).not.toEqual(before.resolution.keys);   // τα κλειδιά ΜΕΤΑΚΙΝΗΘΗΚΑΝ
    expect(legacyFingerprint(after)).toBe(legacyFingerprint(before));    // …και το παλιό αποτύπωμα σιωπούσε
  });

  it('Ζ1 🔴 το αποτύπωμα του γεννήτορα (= σκανδάλη του G) ΚΙΝΕΙΤΑΙ όταν η τιμή της σταθεράς μετακινεί κλειδιά', () => {
    const recorded = recordAsGenerator(panel('energy.form'));
    expect(recordAsGenerator(panel('energy.cost'))).not.toBe(recorded);
  });

  it('Ζ2 ΚΑΜΙΑ ψευδής συναγερμός: γραμμές, σχόλια και άσχετη σταθερά ΔΕΝ μετακινούν τίποτα', () => {
    const recorded = recordAsGenerator(panel('energy.form'));
    const noise = `\n\n// σχόλιο που μετατοπίζει γραμμές\nconst COLOUR = 'red';\n`;
    expect(recordAsGenerator(panel('energy.form', noise))).toBe(recorded);
  });

  it('Ζ3 η ΔΕΥΤΕΡΗ πόρτα: εξαγόμενος πίνακας με τιμές template — ο ΙΔΙΟΚΤΗΤΗΣ του αλλάζει αποτύπωμα', () => {
    const table = root => `const K = '${root}';\nexport const ENERGY_KEYS = { title: \`\${K}.title\`, body: \`\${K}.body\` };\n`;
    const before = surfaceOf(table('listing:energy'));
    const after = surfaceOf(table('listing:cost'));
    expect(legacyFingerprint(after)).toBe(legacyFingerprint(before));    // παρονομαστής: ήταν τυφλό
    expect(fingerprintShellFile(after)).not.toBe(fingerprintShellFile(before));
  });

  it('Ζ4 ΤΟΠΙΚΟΤΗΤΑ: το `resolution` ΔΕΝ ρωτά μητρώο σταθερών ή άλλο module', () => {
    // Ένα κλειδί που λύνεται ΜΟΝΟ μέσω του μητρώου μένει έξω — αλλιώς η πύλη (ένα αρχείο,
    // χωρίς γράφο) δεν θα έφτανε ποτέ στον αριθμό του γεννήτορα.
    expect(surfaceOf(`t(NOTIFICATION_KEYS.files.uploaded);\n`).resolution.keys).toEqual([]);
  });

  it('Ζ5 ΑΝΕΞΑΡΤΗΤΟ ΑΠΟ EOL: CRLF (git archive/checkout-index με autocrlf) ≡ LF (δίσκος)', () => {
    // Ο παρονομαστής είναι η ΜΑΚΡΙΑ κλήση: η τομή των 200 χαρακτήρων γινόταν πριν τη
    // σύμπτυξη κενών, άρα κάθε `\r` τη μετακινούσε (μετρημένο σε 5 πραγματικά αρχεία).
    const long = `export function P({ t }) {\n  return t('a.long.key', {\n${
      Array.from({ length: 12 }, (_, i) => `    option${i}: value${i},\n`).join('')}  });\n}\n`;
    const crlf = long.replace(/\n/g, '\r\n');
    expect(crlf.length).toBeGreaterThan(long.length);
    expect(fingerprintShellFile(surfaceOf(crlf))).toBe(fingerprintShellFile(surfaceOf(long)));
  });
});

// ─── Group 6γ: the GLOBAL inputs of the generator (§30) ──────────────────────

/**
 * 🔴 ADR-744 §30 — Η ΚΛΑΣΗ «ΚΑΘΟΛΙΚΗ ΕΙΣΟΔΟΣ ΑΛΛΑΖΕΙ ΤΑ `wants`, ΤΟ LAYER 1 ΣΙΩΠΑ».
 *
 * Κάθε πόρτα τρέχει μέσα από την ΠΡΑΓΜΑΤΙΚΗ `runLayerOne`, πάνω σε δέντρο-fixture όπου ΟΛΟΙ οι
 * άλλοι έλεγχοι (A, B) είναι πράσινοι — ώστε το κόκκινο να μπορεί να το προκαλέσει ΜΟΝΟ ο E.
 * Το toolchain του fixture είναι ΑΝΤΙΓΡΑΦΟ των πραγματικών modules (μετάλλαξη εκεί, ποτέ επί τόπου).
 * Η0 = ο παρονομαστής: αντίγραφο του ελεγκτή ΧΩΡΙΣ τον E (στη μνήμη) ⇒ η ίδια αλλαγή περνά πράσινη.
 */
describe('Group 6γ — §30: config · σταθερές · aliases · bundles · toolchain κοκκινίζουν το Layer 1', () => {
  const REPO_ROOT = path.resolve(__dirname, '..', '..');
  const GI = require(path.join(LIB, 'global-inputs'));
  const CHECKER = path.resolve(__dirname, '..', 'check-i18n-shell-slice.js');
  const { runLayerOne } = require(CHECKER);
  const POLICY_FILE = 'src/components/Tour.tsx';

  const baseConfig = () => ({
    lazyRouteRegistries: [],
    excludeConsumers: ['src/i18n/'],
    dynamicKeyPolicy: { [POLICY_FILE]: { prefixes: ['common:tour'], reason: 'μετρημένο' } },
  });
  const writeJson = (rel, value, indent = 2) => write(rel, `${JSON.stringify(value, null, indent)}\n`);
  const keysFile = value => `export const NOTIFICATION_KEYS = {\n  files: { uploaded: '${value}' },\n} as const;\n`;

  /** Ένα πλήρες δέντρο: config · σταθερές · tsconfig · bundles · ΑΝΤΙΓΡΑΦΟ toolchain · manifest. */
  function buildTree() {
    writeJson('.i18n-shell-slice.json', baseConfig());
    write('src/config/notification-keys.ts', keysFile('notifications:files.uploaded'));
    writeJson('tsconfig.base.json', { compilerOptions: { strict: true, paths: { '@/*': ['./src/*'] } } });
    write('src/i18n/namespace-bundles.ts', "export const COMMON_NAMESPACES = ['common'] as const;\n");
    for (const rel of GI.toolchainClosure(GI.CODE_ROOT).files) {
      write(rel, fs.readFileSync(path.join(GI.CODE_ROOT, rel), 'utf8'));
    }
    const config = loadConfig(tmpRoot);
    const manifest = {
      languages: [], artifacts: {}, wants: {}, stats: {},
      globalInputs: GI.computeGlobalInputs(tmpRoot, config, tmpRoot),   // ο δρόμος του γεννήτορα
    };
    writeJson(`${config.outputDir}/shell-slice.manifest.json`, manifest);
    return manifest;
  }

  /** Η ΠΥΛΗ: η πραγματική `runLayerOne` (ή αντίγραφό της). `null` = πράσινο, αλλιώς το μήνυμα. */
  function gate(run = runLayerOne) {
    const errors = [];
    const exit = jest.spyOn(process, 'exit').mockImplementation(code => { throw new Error(`exit:${code}`); });
    const error = jest.spyOn(console, 'error').mockImplementation(text => errors.push(String(text)));
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      run(loadConfig(tmpRoot), [], tmpRoot);
      return null;
    } catch (thrown) {
      if (!String(thrown.message).startsWith('exit:')) throw thrown;
      return errors.join('\n');
    } finally {
      exit.mockRestore(); error.mockRestore(); log.mockRestore();
    }
  }

  /**
   * ΑΝΤΙΓΡΑΦΟ του ελεγκτή σε απομονωμένο μητρώο modules, με τον E ΣΙΩΠΗΛΟ — η εποχή πριν το §30.
   * Τίποτα στον δίσκο δεν αγγίζεται· το ίδιο το `runLayerOne` φορτώνεται ξανά, αυτούσιο.
   */
  function checkerWithoutE() {
    const target = path.join(LIB, 'global-inputs');
    let run;
    jest.isolateModules(() => {
      jest.doMock(target, () => ({ ...jest.requireActual(target), checkGlobalInputs: () => null }));
      run = require(CHECKER).runLayerOne;
    });
    jest.dontMock(target);
    return run;
  }

  const editConfig = change => { const next = baseConfig(); change(next); writeJson('.i18n-shell-slice.json', next); };

  it('Η0 ΠΑΡΟΝΟΜΑΣΤΗΣ + ΜΕΤΑΛΛΑΞΗ: χωρίς τον E (αντίγραφο), αλλαγή policy περνά ΠΡΑΣΙΝΗ· με τον E κόκκινη', () => {
    buildTree();
    expect(gate()).toBeNull();                                          // καθαρό δέντρο: όλοι πράσινοι
    editConfig(c => { c.dynamicKeyPolicy[POLICY_FILE].prefixes = ['common:tourV2']; });
    expect(gate(checkerWithoutE())).toBeNull();                         // η τρύπα, αναπαραγμένη
    expect(gate()).toContain('config:dynamicKeyPolicy');                // η θεραπεία
  });

  it('Η1 🔴 config: `excludeConsumers` αλλάζει ⇒ κόκκινο, ονομάζει το πεδίο', () => {
    buildTree();
    editConfig(c => { c.excludeConsumers = ['src/i18n/', 'src/legacy/']; });
    expect(gate()).toContain('config:excludeConsumers');
  });

  it('Η2 🔴 keyConstants: η ΤΙΜΗ μιας σταθεράς μετακινεί κλειδί ⇒ κόκκινο', () => {
    buildTree();
    write('src/config/notification-keys.ts', keysFile('notifications:files.stored'));
    expect(gate()).toContain('keyConstants:NOTIFICATION_KEYS');
  });

  it('Η3 🔴 tsconfig: alias αλλάζει στόχο ⇒ κόκκινο', () => {
    buildTree();
    writeJson('tsconfig.base.json', { compilerOptions: { strict: true, paths: { '@/*': ['./lib/*'] } } });
    expect(gate()).toContain('tsPathAliases:paths');
  });

  it('Η4 🔴 namespace bundles: μέλος προστίθεται ⇒ κόκκινο', () => {
    buildTree();
    write('src/i18n/namespace-bundles.ts', "export const COMMON_NAMESPACES = ['common', 'common-shared'] as const;\n");
    expect(gate()).toContain('namespaceBundles:COMMON_NAMESPACES');
  });

  it('Η5 🔴 toolchain: αλλαγή κώδικα στο ΑΝΤΙΓΡΑΦΟ του plan.js ⇒ κόκκινο, ονομάζει το module', () => {
    buildTree();
    const rel = 'scripts/lib/i18n-shell-slice/plan.js';
    write(rel, `${fs.readFileSync(path.join(tmpRoot, rel), 'utf8')}\nconst EXTRA = 1;\n`);
    expect(gate()).toContain(`toolchain:${rel}`);
  });

  it('Η6 🔴 toolchain: νέα εξάρτηση (νέο module στην κλειστότητα) ⇒ κόκκινο ως «νέο»', () => {
    buildTree();
    const rel = 'scripts/lib/i18n-shell-slice/slice-build.js';
    write('scripts/lib/i18n-shell-slice/extra-helper.js', 'module.exports = {};\n');
    write(rel, `${fs.readFileSync(path.join(tmpRoot, rel), 'utf8')}\nrequire('./extra-helper');\n`);
    expect(gate()).toContain('toolchain:scripts/lib/i18n-shell-slice/extra-helper.js (νέο)');
  });

  it('Η7 ΚΑΝΕΝΑ ψευδώς θετικό: μορφοποίηση/σειρά JSON · `reason` · πεδίο μόνο-πύλης · σχόλιο · άσχετο compilerOption', () => {
    buildTree();
    const reordered = baseConfig();
    reordered.dynamicKeyPolicy[POLICY_FILE].reason = 'άλλη πρόζα, ίδια απόφαση';
    reordered.shellNamespacesSeal = { count: 0, at: '2026-10-14', why: 'σφράγιση — μόνο πύλη' };
    write('.i18n-shell-slice.json', `${JSON.stringify(Object.fromEntries(Object.entries(reordered).reverse()), null, 4)}\n`);
    write('src/config/notification-keys.ts', `// σχόλιο\n\n${keysFile('notifications:files.uploaded').replace(/\n/g, '\r\n')}`);
    writeJson('tsconfig.base.json', { compilerOptions: { paths: { '@/*': ['./src/*'] }, strict: false } });
    expect(gate()).toBeNull();
  });

  it('Η8 FAIL-CLOSED: manifest χωρίς `globalInputs` (παλιός γεννήτορας) ⇒ κόκκινο', () => {
    const manifest = buildTree();
    delete manifest.globalInputs;
    writeJson('src/i18n/generated/shell-slice.manifest.json', manifest);
    expect(gate()).toContain('globalInputs');
  });

  it('Η9 ΟΛΙΚΟΤΗΤΑ: πεδίο config χωρίς ταξινόμηση έξοδος/πύλη ⇒ throw — και σήμερα ΔΕΝ υπάρχει κανένα', () => {
    expect(() => GI.assertConfigClassified()).not.toThrow();
    expect(() => GI.assertConfigClassified({ ...DEFAULTS, brandNewField: [] })).toThrow(/brandNewField/);
    expect(() => GI.assertConfigClassified(DEFAULTS, { ...GI.CONFIG_INPUTS, ghost: x => x })).toThrow(/ghost/);
  });

  it('Η10 toolchain: μη κυριολεκτικό require ⇒ άρνηση· builtins έξω· πακέτα με έκδοση', () => {
    expect(() => GI.assertLiteralRequires('const m = require(name);', 'x.js')).toThrow(/μη κυριολεκτικό require στο x\.js:1/);
    expect(() => GI.assertLiteralRequires('\nrequire(path.join(a, b));', 'x.js')).toThrow(/x\.js:2/);
    // πρόζα σε σχόλιο + `${…}` σε μήνυμα ΔΕΝ είναι κλήση require (AST, όχι regex)
    const text = "// ⇒ require(x) σε σχόλιο\nconst m = `require('${spec}')`;\nrequire('node:fs'); require('./a');";
    expect(() => GI.assertLiteralRequires(text, 'x.js')).not.toThrow();
    expect(GI.requiredSpecifiers(text)).toEqual(['node:fs', './a']);
    const real = GI.toolchainClosure(GI.CODE_ROOT);
    expect(real.files).toEqual(expect.arrayContaining([GI.TOOLCHAIN_ENTRY, 'scripts/lib/i18n-shell-slice/global-inputs.js']));
    expect(real.packages).toContain('typescript');
  });

  it('Η11 ΕΝΑ ΜΗΤΡΩΟ, ΤΕΣΣΕΡΙΣ ΚΑΤΑΝΑΛΩΤΕΣ: ό,τι διαβάζει reader είναι στα paths (στιγμιότυπο + σκανδάλη)', () => {
    const paths = GI.globalInputPaths(REPO_ROOT, CONFIG, GI.CODE_ROOT);
    expect(paths).toEqual(expect.arrayContaining([
      '.i18n-shell-slice.json', GI.TS_PATH_ALIAS_CONFIG, 'src/i18n/namespace-bundles.ts',
      ...CONFIG.keyConstants.map(entry => entry.file), ...CONFIG.lazyRouteRegistries,
      ...GI.toolchainClosure(GI.CODE_ROOT).files,
    ]));
  });
});

// ─── Group 7: slicing ────────────────────────────────────────────────────────

describe('Group 7 — pruning a namespace down to the keys the shell asks for', () => {
  const source = {
    search: { globalSearch: 'Αναζήτηση', placeholder: 'Πληκτρολογήστε', hints: { minChars: '3' } },
    unrelated: { huge: 'x'.repeat(1000) },
    item: 'μία', item_other: 'πολλές',
  };

  it('takes a single dotted key and nothing else', () => {
    const { slice, matched } = pruneNamespace(source, { keys: new Set(['search.globalSearch']), prefixes: new Set(), whole: false });
    expect(slice).toEqual({ search: { globalSearch: 'Αναζήτηση' } });
    expect(matched).toBe(1);
  });

  it('a prefix takes the whole subtree', () => {
    const { slice } = pruneNamespace(source, { keys: new Set(), prefixes: new Set(['search']), whole: false });
    expect(slice.search.hints).toEqual({ minChars: '3' });
    expect(slice.unrelated).toBeUndefined();
  });

  it('🔴 a plural suffix NEVER travels with its stem — the runtime (i18next-icu) never reads it', () => {
    // ADR-867 (2026-09-22): the old builder copied `item_other` next to `item`, modelling PLAIN i18next.
    // Our runtime resolves the plural INSIDE the key (`{count, plural, …}`); suffixes are dead weight in the
    // shell bundle and are forbidden in locales (CHECK 3.9 · scripts/lib/i18n-runtime-dialect.js).
    // ⛔ MUTATION: re-add the sibling copy ⇒ `item_other` travels ⇒ red.
    const { slice } = pruneNamespace(source, { keys: new Set(['item']), prefixes: new Set(), whole: false });
    expect(slice).toEqual({ item: 'μία' });
  });

  it('🔴 an exact key that lands on a SUBTREE takes nothing — only `prefixes` may take a subtree', () => {
    // ADR-871 §10.6: the property harvest offered `id: 'sales'` (a navigation group id) to a
    // `t(x.id)` elsewhere in the shell, `common-sales` HAS a `sales` object, and the whole
    // namespace travelled. `t()` never returns an object — a key that resolves to one is a
    // candidate that missed, not a request for the subtree.
    // ⛔ MUTATION: drop the object guard in pruneNamespace ⇒ `search.hints` travels ⇒ red.
    const { slice, matched } = pruneNamespace(source, { keys: new Set(['search.hints', 'search']), prefixes: new Set(), whole: false });
    expect(slice).toEqual({});
    expect(matched).toBe(0);
  });

  it('a key no locale defines is reported, never invented', () => {
    const { slice, missing } = pruneNamespace(source, { keys: new Set(['nope.here']), prefixes: new Set(), whole: false });
    expect(slice).toEqual({});
    expect(missing).toEqual(['nope.here']);
  });

  it('whole: true short-circuits to the untouched namespace', () => {
    expect(pruneNamespace(source, { keys: new Set(), prefixes: new Set(), whole: true }).slice).toBe(source);
  });

  it('a key found in ONE of its candidate namespaces is not reported missing', () => {
    // `buttons.cancel` is requested from every namespace the file declares, and
    // lives in exactly one. Reporting it five times would bury the real signal.
    const wants = new Map([
      ['common-actions', { keys: new Set(['buttons.cancel']), prefixes: new Set(), whole: false }],
      ['common-photos', { keys: new Set(['buttons.cancel']), prefixes: new Set(), whole: false }],
    ]);
    expect(aggregateMissing(wants, { 'common-actions': [], 'common-photos': ['buttons.cancel'] })).toEqual([]);
    expect(aggregateMissing(wants, { 'common-actions': ['buttons.cancel'], 'common-photos': ['buttons.cancel'] }))
      .toEqual(['buttons.cancel']);
  });

  it('buildSlices drops a namespace that ends up empty', () => {
    const result = buildSlices({
      wants: new Map([['a', { keys: new Set(['nope']), prefixes: new Set(), whole: false }]]),
      languages: ['el'],
      readNamespace: () => ({ real: 'x' }),
    });
    expect(result.resources.el).toEqual({});
  });
});

// ─── Group 8: determinism and line endings (LOAD-BEARING) ────────────────────

describe('Group 8 — reproducible bytes, on any platform', () => {
  it('stableStringify sorts at every depth and ends with exactly one LF', () => {
    const a = stableStringify({ b: { d: 1, c: 2 }, a: 3 });
    const b = stableStringify({ a: 3, b: { c: 2, d: 1 } });
    expect(a).toBe(b);
    expect(a.endsWith('}\n')).toBe(true);
    expect(a).not.toContain('\r');
  });

  it('carries no timestamp — provenance is a hash of the inputs (ADR-727 trap #1)', () => {
    const text = stableStringify({ common: { a: 'x' } });
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(sha256(text)).toBe(sha256(stableStringify({ common: { a: 'x' } })));
  });

  it('normalize folds CRLF and BOM so a Windows checkout is not permanently red', () => {
    expect(normalize('﻿{\r\n  "a": 1\r\n}\r\n')).toBe('{\n  "a": 1\n}\n');
  });

  it('artifact integrity compares NORMALIZED bytes against the recorded sha256', () => {
    const text = stableStringify({ common: { a: 'x' } });
    const relPath = 'out/slice.json';
    fs.mkdirSync(path.join(tmpRoot, 'out'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, relPath), text.replace(/\n/g, '\r\n'), 'utf8');

    const spy = jest.spyOn(path, 'join');
    spy.mockRestore();
    // Compare directly through the same primitives the gate uses.
    const onDisk = fs.readFileSync(path.join(tmpRoot, relPath), 'utf8');
    expect(sha256(normalize(onDisk))).toBe(sha256(text));
  });
});

// ─── Group 9: configuration is reviewed, not guessed ─────────────────────────

describe('Group 9 — config refuses to be silently wrong', () => {
  it('rejects an unknown top-level field instead of ignoring it', () => {
    expect(() => assertKnownFields({ shelRoots: [] })).toThrow(/unknown field/i);
    expect(() => assertKnownFields({ $doc: 'ok', shellRoots: [] })).not.toThrow();
  });

  it('falls back to documented defaults when the file is absent', () => {
    const config = loadConfig(tmpRoot);
    expect(config.shellRoots).toEqual(DEFAULTS.shellRoots);
    expect(config.languages).toEqual(['el']);
  });

  it('rejects malformed JSON loudly', () => {
    fs.writeFileSync(path.join(tmpRoot, '.i18n-shell-slice.json'), '{ nope', 'utf8');
    expect(() => loadConfig(tmpRoot)).toThrow(/not valid JSON/);
  });

  it('parses ns-qualified and bare policy entries', () => {
    expect(parsePolicyEntry('files:a.b')).toEqual({ ns: 'files', key: 'a.b' });
    expect(parsePolicyEntry('a.b')).toEqual({ ns: null, key: 'a.b' });
  });

  it('policyFor returns null for a file with no reviewed entry — which the generator treats as fatal', () => {
    expect(policyFor({ dynamicKeyPolicy: {} }, 'src/x.tsx')).toBeNull();
    expect(policyFor({ dynamicKeyPolicy: { 'src/x.tsx': { reason: 'r' } } }, 'src/x.tsx'))
      .toMatchObject({ reason: 'r', wholeNamespaces: [], keys: [], prefixes: [] });
  });
});

// ─── Group 10: root discovery and manifest round-trip ────────────────────────

describe('Group 10 — roots are discovered, wants survive the manifest', () => {
  it('** crosses directories, * does not', () => {
    const layouts = patternToRegExp('src/app/**/layout.tsx');
    expect(layouts.test('src/app/layout.tsx')).toBe(true);
    expect(layouts.test('src/app/admin/deep/layout.tsx')).toBe(true);
    expect(layouts.test('src/other/layout.tsx')).toBe(false);
    expect(patternToRegExp('src/app/*.tsx').test('src/app/a/b.tsx')).toBe(false);
  });

  it('wants survive serialize → hydrate unchanged', () => {
    const wants = new Map([['common', { keys: new Set(['b', 'a']), prefixes: new Set(['p']), whole: false }]]);
    const back = hydrateWants(serializeWants(wants));
    expect([...back.get('common').keys].sort()).toEqual(['a', 'b']);
    expect(back.get('common').whole).toBe(false);
  });

  it('serializeWants is order-independent', () => {
    const a = new Map([['b', { keys: new Set(['y', 'x']), prefixes: new Set(), whole: false }], ['a', { keys: new Set(), prefixes: new Set(), whole: true }]]);
    const b = new Map([['a', { keys: new Set(), prefixes: new Set(), whole: true }], ['b', { keys: new Set(['x', 'y']), prefixes: new Set(), whole: false }]]);
    expect(stableStringify(serializeWants(a))).toBe(stableStringify(serializeWants(b)));
  });
});

// ─── Group 11: small pure helpers ────────────────────────────────────────────

describe('Group 11 — helpers', () => {
  it('splitKey separates an explicit namespace', () => {
    expect(splitKey('files:a.b')).toEqual({ ns: 'files', key: 'a.b' });
    expect(splitKey('a.b')).toEqual({ ns: null, key: 'a.b' });
  });

  it('staticPrefixOf keeps everything before the last dot, and rejects a dotless head', () => {
    expect(staticPrefixOf('a.b.')).toBe('a.b');
    expect(staticPrefixOf('nodots')).toBeNull();
  });

  it('leftmostStringLiteral walks a + chain', () => {
    const call = parseSource('/x/a.ts', `const v = 'a.' + b + c;`).statements[0].declarationList.declarations[0].initializer;
    expect(leftmostStringLiteral(call)).toBe('a.');
  });

  it('resolveAccessChain marks a computed index as a wildcard', () => {
    const src = parseSource('/x/a.ts', `const v = M.a[k].b;`);
    const chain = resolveAccessChain(src.statements[0].declarationList.declarations[0].initializer);
    expect(chain.root).toBe('M');
    expect(chain.wildcard).toBe(true);
  });

  it('collectLocalConstants folds a nested const tree', () => {
    const table = collectLocalConstants(parseSource('/x/a.ts', `const T = { a: { b: 'k1' }, c: 'k2' } as const;`));
    expect([...table.get('T').entries()].sort()).toEqual([['a.b', 'k1'], ['c', 'k2']]);
  });

  it('hasDefaultValue only sees a real option object', () => {
    const call = parseSource('/x/a.ts', `t(k, { defaultValue: v });`).statements[0].expression;
    expect(hasDefaultValue(call.arguments[1])).toBe(true);
    expect(hasDefaultValue(undefined)).toBe(false);
  });

  it('parseArgs separates the --full switch from staged file paths', () => {
    const args = parseArgs(['node', 'x', '--full', 'src\\a.ts']);
    expect(args.full).toBe(true);
    expect(args.files).toEqual(['src/a.ts']);
    expect(() => parseArgs(['node', 'x', '--nope'])).toThrow(/Unknown argument/);
  });

  it('the shared CLI preamble reports, then exits, and never returns a half-started run', () => {
    const calls = { errors: [], help: 0, exits: [] };
    const harness = extra => bootstrap({
      argv: ['node', 'x'],
      parseArgs: () => ({ help: false }),
      printHelp: () => { calls.help += 1; },
      projectRoot: tmpRoot,
      reportError: (message, phase) => calls.errors.push([phase, message]),
      exit: code => calls.exits.push(code),
      ...extra,
    });

    expect(harness({ parseArgs: () => ({ help: true }) })).toBeNull();
    expect(calls.help).toBe(1);
    expect(calls.exits).toEqual([0]);

    expect(harness({ parseArgs: () => { throw new Error('bad flag'); } })).toBeNull();
    expect(calls.errors).toEqual([['args', 'bad flag']]);

    fs.writeFileSync(path.join(tmpRoot, '.i18n-shell-slice.json'), '{ broken', 'utf8');
    expect(harness()).toBeNull();
    expect(calls.errors[1][0]).toBe('config');
  });
});

// ─── Group 12: the real artifact ─────────────────────────────────────────────

describe('Group 12 — the committed slice is sane', () => {
  const REPO = path.resolve(__dirname, '..', '..');
  const slicePath = path.join(REPO, 'src', 'i18n', 'generated', 'shell-slice.el.json');
  const manifestPath = path.join(REPO, 'src', 'i18n', 'generated', 'shell-slice.manifest.json');

  // 🔴 ADR-744 §14.6 — ΑΥΤΟ ΤΟ TEST ΜΕΤΡΟΥΣΕ ΑΛΛΟ ΠΡΑΓΜΑ ΑΠΟ ΑΥΤΟ ΠΟΥ ΔΗΛΩΝΕ.
  //
  // Το σχόλιό του έλεγε — σωστά — «this ceiling exists to catch the migration ledger
  // GROWING», αλλά το κατώφλι ήταν `bytes < 220_000` πάνω στα **ΣΥΝΟΛΙΚΑ** bytes του
  // αρχείου. Μετρημένο 2026-08-19: το ledger είναι **179.301 bytes (78,3%)** και τα
  // key-sliced κλειδιά **10.443**. Δηλαδή το κατώφλι κυριαρχούνταν από το ledger αλλά
  // **κοκκίνιζε από το 10 KB** — και το key-sliced μέρος μεγαλώνει ακριβώς όταν κάποιος
  // **διορθώνει** ωμό κλειδί. Η πύλη μπλόκαρε τη ΘΕΡΑΠΕΙΑ, το αντι-πρότυπο που τα
  // CHECK 3.44 και 3.53 απορρίπτουν ρητά.
  //
  // Ήταν ήδη ΚΟΚΚΙΝΟ και κανείς δεν το έτρεχε: στο `f400ae45` το slice ήταν **227.512**
  // bytes έναντι ορίου 220.000 (ίδιο σχήμα με τα 11 tests του ADR-587 §6.1).
  //
  // ⚠️ Η διόρθωση ΔΕΝ είναι «ανέβασε το νούμερο» — θα ξαναπάλιωνε στην επόμενη νόμιμη
  // προσθήκη κλειδιού και το τρίτο νούμερο θα αντιγραφόταν σε handoff όπως το «91
  // unprotected» του N.12. Μετριέται πλέον το **ledger**, που είναι ΛΙΣΤΑ: μεγαλώνει με
  // **εγγραφές**, όχι με κλειδιά.
  it('το migration ledger ΔΕΝ μεγαλώνει — μόνο συρρικνώνεται', () => {
    const whole = JSON.parse(fs.readFileSync(
      path.join(REPO, 'src', 'i18n', 'generated', 'shell-slice.whole.json'), 'utf8'));
    const wholeNs = Array.isArray(whole) ? whole : Object.keys(whole);

    // 🔴 ADR-744 §23 — ΑΥΤΟΣ Ο ΦΡΟΥΡΟΣ ΦΥΛΑΕΙ ΤΟ ΜΙΣΟ, ΚΑΙ ΤΟ ΞΕΡΕΙ ΠΛΕΟΝ.
    // Μετρά ΜΟΝΟ όσα ταξιδεύουν ΟΛΟΚΛΗΡΑ (10). Τα 8 που ταξιδεύουν κομμένα στο κλειδί
    // τα φυλάει από σήμερα η ΑΠΟΓΡΑΦΗ (Group 17) — μέχρι τις 2026-09-04 κανείς.
    // Ο ΚΥΡΙΟΣ φρουρός: 11η εγγραφή = ένα ακόμη ΟΛΟΚΛΗΡΟ namespace στον σύγχρονο δρόμο.
    // Το ADR το λέει «should reach zero» — άρα κάθε νόμιμη κίνηση είναι ΠΡΟΣ ΤΑ ΚΑΤΩ.
    expect(wholeNs.length).toBeLessThanOrEqual(10);

    // Και σε bytes — αλλά **ΑΝΑ ΕΓΓΡΑΦΗ**, με την ίδια μηχανή που επιβάλλει ο generator
    // και το CHECK 3.34. Το όριο ΔΕΝ ζει πια εδώ: ζει στο `ledger.js` (SSoT), γιατί ένα
    // νούμερο που το ξέρει μόνο ένα test είναι νούμερο που δεν το επιβάλλει κανείς.
    const slice = JSON.parse(fs.readFileSync(slicePath, 'utf8'));
    const audit = auditLedger(CONFIG.guaranteedNamespaces, slice, wholeNs);
    expect(describeFailures(audit.failures)).toBe('');
    expect(audit.total).toBeLessThan(LEDGER_LIMIT_BYTES);
  });

  // 🔴 ADR-777 §8.38 — Ο ΦΡΟΥΡΟΣ ΠΟΥ ΕΛΕΙΠΕ, ΚΑΙ Η ΑΠΟΔΕΙΞΗ ΟΤΙ ΔΑΓΚΩΝΕΙ.
  // Το `search-results` μπήκε στο μητρώο με δηλωμένο κόστος «~1,6 KB» και έφτασε τα
  // **47.837** — 30× — με τον φρουρό ΠΡΑΣΙΝΟ, γιατί μετρούσε μόνο το ΑΘΡΟΙΣΜΑ.
  it('Λ1 — κάθε εγγραφή του μητρώου έχει ΕΛΕΓΞΙΜΟ ταβάνι, όχι πρόζα', () => {
    const entries = Object.entries(CONFIG.guaranteedNamespaces);
    expect(entries.length).toBeGreaterThan(0);
    for (const [ns, value] of entries) {
      expect(typeof value).toBe('object');
      expect(Number.isInteger(value.budget)).toBe(true);
      expect(String(value.reason).length).toBeGreaterThan(20);
      expect(ns).not.toMatch(/\s/);
    }
  });

  it('Λ2 — μια εγγραφή που ΔΙΠΛΑΣΙΑΖΕΤΑΙ μπλοκάρει ΚΑΙ ΟΝΟΜΑΖΕΤΑΙ', () => {
    const slice = JSON.parse(fs.readFileSync(slicePath, 'utf8'));
    const whole = JSON.parse(fs.readFileSync(
      path.join(REPO, 'src', 'i18n', 'generated', 'shell-slice.whole.json'), 'utf8'));
    const wholeNs = Array.isArray(whole) ? whole : Object.keys(whole);
    // Ο ΠΑΡΟΝΟΜΑΣΤΗΣ: σήμερα καθαρό.
    expect(auditLedger(CONFIG.guaranteedNamespaces, slice, wholeNs).failures).toHaveLength(0);
    // Η ΜΕΤΑΛΛΑΞΗ: το namespace που όντως φούσκωσε, ξαναφουσκωμένο.
    const swollen = { ...slice, 'search-results': { ...slice['search-results'], bloat: 'x'.repeat(50_000) } };
    const audit = auditLedger(CONFIG.guaranteedNamespaces, swollen, wholeNs);
    expect(audit.failures.length).toBeGreaterThan(0);
    expect(describeFailures(audit.failures)).toContain('search-results');
  });

  it('Λ3 — namespace που ταξιδεύει ΟΛΟΚΛΗΡΟ ΧΩΡΙΣ δήλωση μπλοκάρει', () => {
    const slice = JSON.parse(fs.readFileSync(slicePath, 'utf8'));
    const audit = auditLedger(CONFIG.guaranteedNamespaces, slice, ['properties-enums']);
    expect(describeFailures(audit.failures)).toContain('properties-enums');
  });

  it('exists, and is materially smaller than the 295.093 bytes it replaced', () => {
    // Η αναφορά είναι ΤΟ ΝΟΥΜΕΡΟ ΠΟΥ ΤΟ ΙΔΙΟ ΤΟ TEST ΟΝΟΜΑΖΕΙ — ο σύγχρονος bootstrap
    // που αντικαταστάθηκε (295.093 bytes, el+en) — όχι ένα αυθαίρετο τρίτο νούμερο.
    // Ό,τι ΠΡΕΠΕΙ να πέφτει το φυλάει το test από πάνω· εδώ φυλάγεται μόνο ότι το ADR
    // δεν έχει ακυρωθεί συνολικά.
    const bytes = Buffer.byteLength(fs.readFileSync(slicePath, 'utf8'), 'utf8');
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(295_093);
  });

  it('its manifest signs the bytes on disk', () => {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const recorded = manifest.artifacts['src/i18n/generated/shell-slice.el.json'];
    expect(sha256(normalize(fs.readFileSync(slicePath, 'utf8')))).toBe(recorded);
    expect(checkArtifactIntegrity(manifest)).toBeNull();
  });

  it('contains the namespace i18next is told is the default', () => {
    expect(Object.keys(JSON.parse(fs.readFileSync(slicePath, 'utf8')))).toContain('common');
  });

  it('the manifest records neither input tables (ADR-744 §32.11) nor shell TOPOLOGY (§32.12)', () => {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const retired of ['shellFiles', 'routeFiles', 'consultedFiles', 'unresolvedSpecs', 'shellMembers', 'boundaries']) {
      expect(manifest).not.toHaveProperty(retired);
    }
    expect(manifest.stats).not.toHaveProperty('shellFiles');
  });
});

// ─── Group 13: aliased `t` (ADR-744 §14.5) ───────────────────────────────────

describe('Group 13 — ένα aliased `t` ΜΕΤΑΦΡΑΖΕΙ, άρα μετριέται', () => {
  it('🔴 ΑΓΚΥΡΑ — `const { t: tParking } = useTranslation(…)` συνεισφέρει κλειδιά', () => {
    const source = `
      const { t } = useTranslation(COMMON_NAMESPACES);
      const { t: tParking } = useTranslation('parking');
      const a = t('search.results');
      const b = tParking('status.available');
    `;
    // Πριν από το ADR-744 §14.5 το `b` ήταν ΑΟΡΑΤΟ: ο έλεγχος ήταν `callee.text === 't'`.
    expect(keysOf(classify(source))).toEqual(['search.results', 'status.available']);
  });

  it('το σκέτο `{ t }` εξακολουθεί να μετράει — καμία παλινδρόμηση', () => {
    expect(keysOf(classify(`const { t } = useTranslation('x'); t('a.b');`))).toEqual(['a.b']);
  });

  it('`i18n.t(…)` εξακολουθεί να μετράει', () => {
    expect(keysOf(classify(`i18n.t('a.b');`))).toEqual(['a.b']);
  });

  it('🔴 ΜΗΔΕΝ ΨΕΥΔΩΣ ΘΕΤΙΚΑ — `t`-πρόθεμα ΧΩΡΙΣ δέσμευση από useTranslation ΔΕΝ μετράει', () => {
    // Ο generator ΑΡΝΕΙΤΑΙ να παράξει σε ανεπίλυτη κλήση, οπότε ένα ψευδώς θετικό εδώ
    // δεν είναι θόρυβος — είναι ΦΡΑΓΜΟΣ. Γι' αυτό το κριτήριο είναι η ΔΕΣΜΕΥΣΗ.
    const noise = `
      const s = toString('a.b');
      const r = trim('c.d');
      const v = tSomething('e.f');
    `;
    expect(keysOf(classify(noise))).toEqual([]);
  });

  it('alias από ΑΛΛΟ hook (όχι useTranslation*) ΔΕΝ μετράει', () => {
    expect(keysOf(classify(`const { t: tFake } = useSomethingElse('x'); tFake('a.b');`))).toEqual([]);
  });

  it('`useTranslationLazy` δίνει κι αυτό μεταφραστή', () => {
    expect(keysOf(classify(`const { t: tLazy } = useTranslationLazy('x'); tLazy('a.b');`))).toEqual(['a.b']);
  });

  it('collectTranslateAliases περιέχει ΠΑΝΤΑ το `t`, ακόμα και σε κενό αρχείο', () => {
    const { parseSource, collectTranslateAliases } = require('../lib/i18n-shell-slice/key-extract');
    expect([...collectTranslateAliases(parseSource('/x/a.tsx', ''))]).toEqual(['t']);
  });

  it('🔴 ΑΓΚΥΡΑ ΠΡΑΓΜΑΤΙΚΟΥ ΚΩΔΙΚΑ — τα δύο `tShell()` του ShareModal ταξιδεύουν', () => {
    // Μετρημένο 2026-08-19: το slice είχε `shareSurface.submitting` (μη-aliased κλήση)
    // αλλά ΟΧΙ τα `close`/`errorPrefix` (aliased) — το ΙΔΙΟ αρχείο, μισό ορατό.
    const slice = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', '..', 'src', 'i18n', 'generated', 'shell-slice.el.json'), 'utf8'));
    expect(typeof slice['common-shared'].shareSurface.close).toBe('string');
    expect(typeof slice['common-shared'].shareSurface.errorPrefix).toBe('string');
  });
});

// ─── Group 14: η αλυσίδα σταθερών (ADR-777 §8.36) ────────────────────────────
//
// 🔴 ΤΙ ΑΠΟΔΕΙΚΝΥΕΙ ΑΥΤΗ Η ΟΜΑΔΑ. Και οι **76** ανεπίλυτες κλήσεις που έκαναν τον
// generator να αρνηθεί route slice στις τρεις φόρμες ακινήτου είχαν ΕΝΑ σχήμα:
// `const NS = '…'; const K = \`${NS}:…\`; … t(\`${K}.suffix\`)`. Καμία δεν είναι
// δυναμική — απλώς κανείς δεν ακολουθούσε την αλυσίδα. Μετρημένο: **76 → 10**.
//
// ⚠️ Το Γ8 είναι ο ΠΑΡΟΝΟΜΑΣΤΗΣ: ό,τι ήταν πραγματικά άλυτο ΜΕΝΕΙ άλυτο. Χωρίς αυτό,
// μια «βελτίωση» που μαντεύει θα έστελνε λάθος κλειδιά — σιωπηλά.

describe('Group 14 — `t(`${K}.x`)` όπου K είναι σταθερά ΔΕΝ είναι δυναμική κλήση', () => {
  const L = (...lines) => lines.join('\n');
  const parse = (src) => parseSource('/x/File.tsx', src);
  const classify = (src) =>
    classifyTranslateCalls(src, { file: '/x/C.tsx', keyConstants: new Map(), propertyValues: null });

  it('Γ1 — σκέτη σταθερά string', () => {
    expect(collectStringConstants(parse("const NS = 'search-results';")).get('NS')).toBe(
      'search-results',
    );
  });

  it('Γ2 — αλυσίδα: το K χτίζεται από το NS', () => {
    const c = collectStringConstants(
      parse(L("const NS = 'search-results';", 'const K = `${NS}:mandate.office`;')),
    );
    expect(c.get('K')).toBe('search-results:mandate.office');
  });

  // ⚠️ Η ΣΕΙΡΑ ΔΗΛΩΣΗΣ ΔΕΝ ΕΙΝΑΙ ΕΓΓΥΗΣΗ. Μονό πέρασμα θα απαντούσε «άλυτο» εδώ.
  it('Γ3 — λύνει ΚΑΙ όταν η εξάρτηση δηλώνεται παρακάτω', () => {
    const c = collectStringConstants(
      parse(L('const K = `${NS}:mandate.office`;', "const NS = 'search-results';")),
    );
    expect(c.get('K')).toBe('search-results:mandate.office');
  });

  it('Γ4 — κύκλος σταματά, δεν κρεμάει', () => {
    const c = collectStringConstants(parse(L('const A = `${B}.x`;', 'const B = `${A}.y`;')));
    expect(c.has('A')).toBe(false);
    expect(c.has('B')).toBe(false);
  });

  // ⚠️ ΜΙΣΗ ΤΙΜΗ ΕΙΝΑΙ ΜΑΝΤΕΨΙΑ — και μια μαντεψιά εδώ στέλνει λάθος κλειδιά.
  it('Γ5 — σταθερά με άγνωστο μέρος ΔΕΝ καταγράφεται', () => {
    expect(collectStringConstants(parse('const K = `${runtimeThing}.x`;')).has('K')).toBe(false);
  });

  it('Γ6 — η κλήση λύνεται σε ΑΚΡΙΒΕΣ κλειδί, όχι σε πρόθεμα', () => {
    const sink = classify(
      L(
        "import { useTranslation } from 'react-i18next';",
        "const NS = 'search-results';",
        'const K = `${NS}:mandate.office`;',
        'export function C() {',
        '  const { t } = useTranslation(NS);',
        '  return t(`${K}.newTitle`);',
        '}',
      ),
    );
    expect(sink.unresolved).toHaveLength(0);
    expect(sink.keys).toContainEqual({ ns: 'search-results', key: 'mandate.office.newTitle' });
  });

  // 🔑 ΜΕΡΙΚΗ ΕΠΙΛΥΣΗ ΕΙΝΑΙ ΚΕΡΔΟΣ: το ωμό `head` εδώ είναι ΚΕΝΟ, άρα πριν η κλήση
  // έπεφτε σε `unresolved`. Τώρα δίνει το πρόθεμα που όντως γνωρίζουμε.
  it('Γ7 — σταθερά + πραγματικά δυναμικό μέρος ⇒ ΠΡΟΘΕΜΑ', () => {
    const sink = classify(
      L(
        "import { useTranslation } from 'react-i18next';",
        "const K = 'search-results:mandate.office';",
        'export function C({ kind }) {',
        "  const { t } = useTranslation('search-results');",
        '  return t(`${K}.notify.${kind}`);',
        '}',
      ),
    );
    expect(sink.unresolved).toHaveLength(0);
    expect(sink.prefixes).toContainEqual(
      expect.objectContaining({ ns: 'search-results', key: 'mandate.office.notify' }),
    );
  });

  it('Γ8 — άγνωστη μεταβλητή ΧΩΡΙΣ στατικό πρόθεμα ΜΕΝΕΙ άλυτη', () => {
    const sink = classify(
      L(
        "import { useTranslation } from 'react-i18next';",
        'export function C({ step }) {',
        "  const { t } = useTranslation('common');",
        '  return t(`${step.titleKey}`);',
        '}',
      ),
    );
    expect(sink.unresolved).toHaveLength(1);
  });

  it('Γ9 — το `expandTemplate` λέει ΡΗΤΑ αν ολοκλήρωσε', () => {
    const tpl = parse('const K = `${A}.x`;').statements[0].declarationList.declarations[0]
      .initializer;
    expect(expandTemplate(tpl, new Map())).toEqual({ text: '', complete: false });
    expect(expandTemplate(tpl, new Map([['A', 'a.b']]))).toEqual({ text: 'a.b.x', complete: true });
  });

  // ─── §8.36 βήματα 1+3: ΜΗΤΡΩΟ ΣΤΑΘΕΡΩΝ ΜΕΣΑ ΣΕ TEMPLATE · ΛΕΞΙΛΟΓΙΚΗ ΕΜΒΕΛΕΙΑ ───

  const TYPES = new Map([['T', new Map([['a', 'types.a'], ['b', 'types.b']])]]);
  const classifyWith = (src, keyConstants) =>
    classifyTranslateCalls(src, { file: '/x/C.tsx', keyConstants, propertyValues: null });

  // 🔴 ΤΟ ΙΔΙΟ ΕΡΩΤΗΜΑ ΕΙΧΕ ΔΥΟ ΑΠΑΝΤΗΣΕΙΣ (ADR-749). Το `t(T[x])` το έλυνε ήδη ο
  // `classifyConstantAccess` («υπολογισμένος δείκτης ⇒ κάθε τιμή»)· το ΙΔΙΟ μέσα σε
  // template έπεφτε στο `unresolved`, επειδή το `expandTemplate` δεχόταν μόνο Identifier.
  it('Γ10 — πίνακας σταθερών ΜΕΣΑ σε template ⇒ ΟΛΕΣ οι τιμές του, ακριβείς', () => {
    const sink = classifyWith(
      L(
        "import { useTranslation } from 'react-i18next';",
        'export function C({ x }) {',
        "  const { t } = useTranslation('n');",
        '  return t(`properties-enums:${T[x]}`);',
        '}',
      ),
      TYPES,
    );
    expect(sink.unresolved).toHaveLength(0);
    expect(sink.keys).toContainEqual({ ns: 'properties-enums', key: 'types.a' });
    expect(sink.keys).toContainEqual({ ns: 'properties-enums', key: 'types.b' });
  });

  // 🔴 ΤΟ ΑΛΛΟ ΚΛΑΔΙ ΤΟΥ ΙΔΙΟΥ ΣΚΑΛΙΟΥ ΔΕΝ ΕΙΧΕ ΤΡΕΞΕΙ ΠΟΤΕ (ADR-744 §27). Το Γ10 περνά
  // **υπολογισμένο** δείκτη (`T[x]` ⇒ `wildcard`)· με **σταθερό** μονοπάτι (`T.a`) το
  // `spanValues` καλούσε `leavesUnder` — όνομα που το `constant-resolution.js` δεν εισήγαγε
  // ποτέ (έμεινε πίσω στη μετακόμιση από το `key-extract.js`). Αποτέλεσμα: `ReferenceError`
  // που **έριχνε ολόκληρο τον γεννήτορα** για όποια κλειστότητα περιείχε τέτοια κλήση
  // (μετρημένο 2026-10-05: `RoleManagementPageContent`).
  it('Γ10β — σταθερό μονοπάτι πίνακα ΜΕΣΑ σε template ⇒ το ένα φύλλο, χωρίς να σκάσει', () => {
    const sink = classifyWith(
      L(
        "import { useTranslation } from 'react-i18next';",
        'export function C() {',
        "  const { t } = useTranslation('n');",
        '  return t(`properties-enums:${T.a}`);',
        '}',
      ),
      TYPES,
    );
    expect(sink.unresolved).toHaveLength(0);
    expect(sink.keys).toContainEqual({ ns: 'properties-enums', key: 'types.a' });
    expect(sink.keys).not.toContainEqual({ ns: 'properties-enums', key: 'types.b' });
  });

  it('Γ11 — και δίνει ΤΗΝ ΙΔΙΑ απάντηση με το σκέτο `t(T[x])`', () => {
    const bare = classifyWith(
      L("import { useTranslation } from 'react-i18next';",
        'export function C({ x }) {',
        "  const { t } = useTranslation('properties-enums');",
        '  return t(T[x]);',
        '}'),
      TYPES,
    );
    expect(bare.keys.map(k => k.key).sort()).toEqual(['types.a', 'types.b']);
  });

  // 🔴 Η ΑΓΚΥΡΑ ΠΟΥ ΚΡΑΤΑΕΙ ΤΗΝ ΕΜΒΕΛΕΙΑ. Ένας ΕΠΙΠΕΔΟΣ πίνακας ονομάτων θα έδινε
  // στη μία κλήση το κλειδί της ΑΛΛΗΣ: όχι «λιγότερα κλειδιά», αλλά ΛΑΘΟΣ κλειδιά,
  // σιωπηλά — η μόνη αστοχία που αυτή η μηχανή δεν επιτρέπεται να κάνει.
  it('Γ12 — δύο αδελφά components με ΤΟ ΙΔΙΟ όνομα σταθεράς δεν ανακατεύονται', () => {
    const sink = classify(
      L(
        "import { useTranslation } from 'react-i18next';",
        "const NS = 'search-results';",
        'export function A() {',
        "  const { t } = useTranslation(NS);",
        '  const K = `${NS}:demand.form.place`;',
        '  return t(`${K}.legend`);',
        '}',
        'export function B() {',
        "  const { t } = useTranslation(NS);",
        '  const K = `${NS}:offer.form.media`;',
        '  return t(`${K}.legend`);',
        '}',
      ),
    );
    expect(sink.unresolved).toHaveLength(0);
    expect(sink.keys).toContainEqual({ ns: 'search-results', key: 'demand.form.place.legend' });
    expect(sink.keys).toContainEqual({ ns: 'search-results', key: 'offer.form.media.legend' });
    expect(sink.keys).toHaveLength(2);
  });

  it('Γ13 — σταθερά εμβέλειας ΣΥΝΑΡΤΗΣΗΣ δένεται με σταθερά του MODULE', () => {
    const sink = classify(
      L(
        "import { useTranslation } from 'react-i18next';",
        "const NS = 'search-results';",
        'export function C() {',
        '  const { t } = useTranslation(NS);',
        '  const K = `${NS}:demand.form.features`;',
        '  return t(`${K}.legend`);',
        '}',
      ),
    );
    expect(sink.unresolved).toHaveLength(0);
    expect(sink.keys).toContainEqual({ ns: 'search-results', key: 'demand.form.features.legend' });
  });

  // 🔑 Ο ΠΑΡΟΝΟΜΑΣΤΗΣ ΤΟΥ ΒΗΜΑΤΟΣ 2: ό,τι είναι ΑΛΗΘΙΝΑ prop ΜΕΝΕΙ άλυτο, ώστε ο
  // generator να εξακολουθεί να ΑΡΝΕΙΤΑΙ και να ζητά `dynamicKeyPolicy` με λόγο.
  it('Γ14 — `keyBase` ως prop ΔΕΝ λύνεται από καμία εμβέλεια', () => {
    const sink = classify(
      L(
        "import { useTranslation } from 'react-i18next';",
        "const NS = 'search-results';",
        'export function C({ keyBase }) {',
        '  const { t } = useTranslation(NS);',
        '  const K = `${NS}:${keyBase}.form`;',
        '  return t(`${K}.title`);',
        '}',
      ),
    );
    expect(sink.unresolved).toHaveLength(1);
    expect(sink.keys).toHaveLength(0);
  });

  it('Γ15 — σταθερά που λύνεται σε ΠΟΛΛΕΣ τιμές δεν γίνεται «σταθερά»', () => {
    // Μια `const` έχει ΜΙΑ τιμή. Αν η σκάλα δεχόταν πίνακα εδώ, το `K` θα «ήταν» ένα
    // από τα δύο — δηλαδή μαντεψιά με σχήμα γεγονότος.
    expect(collectStringConstants(parse('const K = `x.${T[i]}`;')).has('K')).toBe(false);
  });

  // 🔴 ΑΓΚΥΡΑ ΠΡΑΓΜΑΤΙΚΟΥ ΚΩΔΙΚΑ + ΠΑΡΑΓΟΜΕΝΟΥ ARTIFACT: τα 14 ωμά κλειδιά των τριών
  // οθονών ακινήτου. Ο παρονομαστής είναι το ΜΗΤΡΩΟ σταθερών (`property-types.ts`),
  // ΟΧΙ το ίδιο το slice — αλλιώς σβήνοντας ένα κλειδί θα άλλαζαν και τα δύο σκέλη.
  it('Γ16 — και οι τρεις φόρμες κουβαλούν ΚΑΘΕ κανονικό είδος ακινήτου', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '..', '..', 'src', 'constants', 'property-types.ts'), 'utf8');
    const canonical = [...source.matchAll(/^\s{2}(\w+): '(types\.\w+)',$/gm)].map(m => m[2]);
    expect(canonical.length).toBeGreaterThanOrEqual(14);

    for (const route of ['offers__new', 'demands__new', 'o__workspace__listings__mandates__new']) {
      const slice = JSON.parse(fs.readFileSync(
        path.join(__dirname, '..', '..', 'src', 'i18n', 'generated', 'routes', `${route}.el.json`),
        'utf8'));
      const types = slice['properties-enums'].types;
      for (const key of canonical) {
        expect(typeof types[key.slice('types.'.length)]).toBe('string');
      }
    }
  });
});

// ─── Group 15: τα τρία σκαλιά του §8.39 ──────────────────────────────────────
//
// 🔴 ΤΙ ΑΠΟΔΕΙΚΝΥΕΙ. Η μετακόμιση του `property-market` (§8.38) έβγαλε 35 KB από τη
// σύγχρονη διαδρομή — και θα άφηνε **επτά** οθόνες να βάφουν ωμά κλειδιά, αν ο
// generator δεν μπορούσε να τους δώσει route slice. Τον εμπόδιζαν **τρία** κενά, και
// κανένα δεν ήταν «δυναμική κλήση»:
//
//   1. πίνακας σταθερών σε **ΑΛΛΟ module**   (`t(CATALOG_KEYS.empty)`) — 37 κλήσεις
//   2. τιμές **template** μέσα στον πίνακα   (`{ title: `${K}.title` }`)
//   3. **ενδιάμεση μεταβλητή**               (`const key = …; t(key)`)
//
// ⚠️ Το `Σ4` είναι ο ΠΑΡΟΝΟΜΑΣΤΗΣ: ό,τι δεν είναι λεξιλόγιο **δεν** ινδεξοδοτείται.

describe('Group 15 — πίνακες άλλου module · template σε πίνακα · ενδιάμεση μεταβλητή', () => {
  const L = (...lines) => lines.join('\n');
  const parse = (src) => parseSource('/x/File.ts', src);
  const { collectExportedTables, looksLikeKeyTable } = require(path.join(LIB, 'key-tables'));
  const REPO = path.resolve(__dirname, '..', '..');

  const tablesOf = (src) => collectExportedTables(parse(src));

  it('Σ1 — εξαγόμενος πίνακας διαβάζεται, ιδιωτικός ΟΧΙ', () => {
    const tables = tablesOf(L(
      "export const PUBLIC_KEYS = { a: 'ns:root.a' };",
      "const PRIVATE_KEYS = { b: 'ns:root.b' };",
    ));
    expect([...tables.keys()]).toEqual(['PUBLIC_KEYS']);
  });

  it('Σ2 — τιμές TEMPLATE μέσα στον πίνακα λύνονται από τη σταθερά του module', () => {
    const tables = tablesOf(L(
      "const K = 'property-market:offer.mandates';",
      'export const CATALOG = { empty: `${K}.empty`, deep: { x: `${K}.deep.x` } };',
    ));
    const table = tables.get('CATALOG');
    expect(table.get('empty')).toBe('property-market:offer.mandates.empty');
    expect(table.get('deep.x')).toBe('property-market:offer.mandates.deep.x');
  });

  it('Σ3 — μισή τιμή ΔΕΝ καταγράφεται (το `${x}` δεν λύνεται)', () => {
    const tables = tablesOf('export const T = { a: `ns:root.${x}` };');
    expect(tables.has('T')).toBe(false);
  });

  // 🔴 Ο ΠΑΡΟΝΟΜΑΣΤΗΣ, ΜΕ ΠΡΑΓΜΑΤΙΚΟ ΠΕΡΙΣΤΑΤΙΚΟ: το `config/jobs-registry.ts` εξάγει
  // `JOBS = { site: { id: 'site' } }` και το φύλλο `'site'` έφτασε στα κλειδιά του
  // κελύφους — το έπιασε το `shell-slice-no-raw-keys` («το μήνυμα αποτυχίας ΕΙΝΑΙ η
  // συμβολοσειρά που θα έβλεπε ο χρήστης»).
  it('Σ4 — πίνακας που ΔΕΝ είναι λεξιλόγιο i18n αγνοείται', () => {
    expect(looksLikeKeyTable(new Map([['id', 'site']]))).toBe(false);
    expect(looksLikeKeyTable(new Map([['a', 'ns:x.y'], ['b', 'x.y']]))).toBe(true);
    // ⚠️ ΟΛΑ τα φύλλα, όχι «μερικά»: μισός πίνακας αναγνωριστικών είναι αναγνωριστικά.
    expect(looksLikeKeyTable(new Map([['a', 'x.y'], ['b', 'site']]))).toBe(false);
    expect(tablesOf("export const JOBS = { site: { id: 'site' } };").has('JOBS')).toBe(false);
  });

  it('Σ5 — `t(key)` με ενδιάμεση μεταβλητή δίνει ΤΟ ΙΔΙΟ με την ενσωματωμένη έκφραση', () => {
    const viaVariable = classifyTranslateCalls(
      L(
        "import { useTranslation } from 'react-i18next';",
        'export function C({ x }) {',
        "  const { t } = useTranslation('n');",
        '  const key = `property-market:demand.concession.amount.${x}`;',
        '  return t(key, { value: 1 });',
        '}',
      ),
      { file: '/x/C.tsx', keyConstants: new Map(), propertyValues: null },
    );
    const inline = classifyTranslateCalls(
      L(
        "import { useTranslation } from 'react-i18next';",
        'export function C({ x }) {',
        "  const { t } = useTranslation('n');",
        '  return t(`property-market:demand.concession.amount.${x}`, { value: 1 });',
        '}',
      ),
      { file: '/x/C.tsx', keyConstants: new Map(), propertyValues: null },
    );
    expect(viaVariable.unresolved).toHaveLength(0);
    expect(viaVariable.prefixes).toEqual(inline.prefixes);
  });

  it('Σ6 — και ΜΕΣΑ σε template: `const key = TABLE[x]` δίνει ΟΛΕΣ τις τιμές', () => {
    const sink = classifyTranslateCalls(
      L(
        "import { useTranslation } from 'react-i18next';",
        "const TYPES = { a: 'types.a', b: 'types.b' };",
        'export function C({ x }) {',
        "  const { t } = useTranslation('n');",
        '  const key = TYPES[x];',
        '  return t(`properties-enums:${key}`);',
        '}',
      ),
      { file: '/x/C.tsx', keyConstants: new Map(), propertyValues: null },
    );
    expect(sink.unresolved).toHaveLength(0);
    expect(sink.keys.map((k) => `${k.ns}:${k.key}`).sort()).toEqual([
      'properties-enums:types.a',
      'properties-enums:types.b',
    ]);
  });

  it('Σ7 — κύκλος μεταβλητών ΣΤΑΜΑΤΑ, δεν κρεμάει', () => {
    const sink = classifyTranslateCalls(
      L(
        "import { useTranslation } from 'react-i18next';",
        'export function C() {',
        "  const { t } = useTranslation('n');",
        '  const a = b;',
        '  const b = a;',
        '  return t(a);',
        '}',
      ),
      { file: '/x/C.tsx', keyConstants: new Map(), propertyValues: null },
    );
    expect(sink.unresolved).toHaveLength(1);
  });

  it('Σ8 — 🔴 ΑΓΚΥΡΑ ΠΡΑΓΜΑΤΙΚΟΥ ΚΩΔΙΚΑ: ο κατάλογος εντολών έχει ΟΛΕΣ του τις λέξεις', () => {
    // Πριν το §8.39 αυτή η σελίδα είχε **37** ανεπίλυτες κλήσεις και **μηδέν** bytes.
    const slice = JSON.parse(fs.readFileSync(
      path.join(REPO, 'src', 'i18n', 'generated', 'routes', 'o__workspace__listings__mandates.el.json'), 'utf8'));
    const mandates = slice['property-market'].offer.mandates;
    for (const key of ['title', 'lead', 'empty', 'emptyHint', 'retry', 'truncated']) {
      expect(typeof mandates[key]).toBe('string');
    }
    // …και οι δύο πράξεις παρουσίας που πρόσθεσε το §8.39.
    expect(typeof mandates.presence.withdraw).toBe('string');
    expect(typeof mandates.presenceDone.withdraw).toBe('string');
  });

  it('Σ9 — 🔴 και οι ΕΠΤΑ οθόνες του λεξιλογίου έχουν artifact', () => {
    // Ο παρονομαστής της μετακόμισης: χωρίς αυτά, το §8.38 θα είχε ανταλλάξει μια
    // κλάση ωμού κλειδιού με άλλη.
    for (const route of ['offers', 'offers__offerId', 'demands', 'demands__demandId',
      'mandate__token', 'o__workspace__listings__mandates', 'o__workspace__listings__mandates__new']) {
      const file = path.join(REPO, 'src', 'i18n', 'generated', 'routes', `${route}.el.json`);
      expect(fs.existsSync(file)).toBe(true);
      expect(JSON.parse(fs.readFileSync(file, 'utf8'))['property-market']).toBeDefined();
    }
  });
});

// ─── Group 16: ο ανιχνευτής νεκρών εγγραφών πολιτικής ────────────────────────
//
// 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ. Μέχρι τις 2026-08-21 ο ανιχνευτής είχε **μηδενική** κάλυψη και
// ζούσε από **δύο πραγματικές** νεκρές εγγραφές: όσο τις ανέφερε σε κάθε εκτέλεση,
// «φαινόταν» να δουλεύει. Καθαρίζοντάς τες (§8.41) θα γινόταν φρουρός **χωρίς
// απόδειξη ζωής** — οι 606 αδρανείς του ADR-749 §5, μία παραπάνω.
//
// 🔑 Η ΚΡΙΣΗ ΕΙΝΑΙ **ΤΟΜΗ**, ΟΧΙ «ΑΧΡΗΣΤΗ ΣΤΟ ΚΕΛΥΦΟΣ**: το `ListingPriceBlock.tsx`
// ΔΕΝ ήταν ποτέ στην κλειστότητα του κελύφους (route boundary) και **ήταν ζωντανό**
// στο `/listing/[id]`. Ένας ανιχνευτής μόνο-κελύφους θα το κατήγγειλε ως νεκρό επί
// έντεκα μέρες — και η «διόρθωση» θα ήταν η διαγραφή φρουρού που δουλεύει.

describe('Group 16 — «νεκρή εγγραφή» σημαίνει νεκρή ΠΑΝΤΟΥ', () => {
  const { deadPolicyEntries } = require(path.join(LIB, 'plan'));
  const REPO = path.resolve(__dirname, '..', '..');

  it('Δ1 — αχρησιμοποίητη στο κέλυφος ΚΑΙ σε κάθε διαδρομή ⇒ νεκρή', () => {
    expect(deadPolicyEntries(['a.tsx'], [['a.tsx'], ['a.tsx']])).toEqual(['a.tsx']);
  });

  // 🔴 Ο ΠΑΡΟΝΟΜΑΣΤΗΣ, ΜΕ ΤΟ ΠΡΑΓΜΑΤΙΚΟ ΠΕΡΙΣΤΑΤΙΚΟ: ζωντανή σε ΜΙΑ διαδρομή αρκεί.
  it('Δ2 — ζωντανή έστω σε ΜΙΑ διαδρομή ⇒ ΔΕΝ είναι νεκρή', () => {
    // Το `/listing/[id]` τη χρησιμοποιεί ⇒ λείπει από το σύνολο των αχρησιμοποίητων.
    expect(deadPolicyEntries(['ListingPriceBlock.tsx'], [[], ['ListingPriceBlock.tsx']])).toEqual([]);
  });

  it('Δ3 — χρησιμοποιημένη από το κέλυφος δεν φτάνει καν στην τομή', () => {
    expect(deadPolicyEntries([], [['x.tsx']])).toEqual([]);
  });

  // ⚠️ ΧΩΡΙΣ ΔΙΑΔΡΟΜΕΣ ΤΟ «every» ΕΙΝΑΙ ΚΕΝΩΣ ΑΛΗΘΕΣ — και αυτό είναι **σωστό**:
  // αν δεν υπάρχει καμία διαδρομή, το κέλυφος είναι η μόνη αυθεντία.
  it('Δ4 — καμία διαδρομή ⇒ αποφασίζει μόνο το κέλυφος', () => {
    expect(deadPolicyEntries(['a.tsx'], [])).toEqual(['a.tsx']);
  });

  // 🔴 ΑΓΚΥΡΑ ΚΑΤΑΣΤΑΣΗΣ: σήμερα ΚΑΜΙΑ εγγραφή δεν είναι νεκρή. Αν ξαναεμφανιστεί,
  // ο generator το λέει — αλλά ένα «0» που δεν το ελέγχει κανείς διαβάζεται ως
  // «δεν κοίταξα» (το σχήμα που κυνηγά όλη η αλυσίδα των πυλών).
  it('Δ5 — το μητρώο πολιτικής δεν έχει σήμερα καμία νεκρή εγγραφή', () => {
    const config = JSON.parse(fs.readFileSync(path.join(REPO, '.i18n-shell-slice.json'), 'utf8'));
    const files = Object.keys(config.dynamicKeyPolicy);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(fs.existsSync(path.join(REPO, file))).toBe(true);
    }
  });
});

// ─── Group 17: ADR-744 §23 — Η ΑΠΟΓΡΑΦΗ ΤΟΥ ΚΕΛΥΦΟΥΣ ────────────────────────────
//
// 🔴 ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ ΠΟΥ ΤΗ ΓΕΝΝΗΣΕ (2026-09-04): ένα `import { criterionLabel }` μέσα
// στο `ListingCard` έριξε ΤΡΙΑ ολόκληρα namespaces στο κέλυφος (~150 διαδρομές) και
// **καμία πύλη δεν το είδε** — ο μόνος φρουρός μετρούσε τα `wholeNs` (Group 12),
// δηλαδή το ΑΛΛΟ μισό. Πιάστηκε από παρενέργεια, δηλαδή από τύχη.
//
// ⚠️ ΒΑΘΜΟΝΟΜΗΜΕΝΟ ΣΕ ΠΡΑΓΜΑΤΙΚΟ ΚΩΔΙΚΑ, ΟΧΙ ΜΟΝΟ ΣΕ FIXTURE: το περιστατικό
// ξαναφτιάχτηκε στο δέντρο (2026-09-05) — ο generator ΑΡΝΗΘΗΚΕ να γράψει και το
// CHECK 3.34 βγήκε ΚΟΚΚΙΝΟ με 2 ευρήματα, ονομάζοντας το αρχείο-αίτιο· με την
// εισαγωγή βγαλμένη, ΠΡΑΣΙΝΟ. Πύλη που δεν την είδες να δαγκώνει δεν είναι πύλη.

describe('Group 17 — η απογραφή του κελύφους: ποιος μπήκε, και ποιος το αποφάσισε;', () => {
  const REPO = path.resolve(__dirname, '..', '..');
  const generated = path.join(REPO, 'src', 'i18n', 'generated');
  const readJson = file => JSON.parse(fs.readFileSync(path.join(generated, file), 'utf8'));

  /** Ένα ελάχιστο `wants` — μόνο τα δύο πεδία που ρωτά η απογραφή. */
  const wants = (spec) => Object.fromEntries(
    Object.entries(spec).map(([ns, v]) => [ns, { whole: Boolean(v.whole), from: v.from || [] }]),
  );
  const decl = (dragger) => ({ dragger, reason: 'λόγος αρκετά μακρύς ώστε να περάσει τον έλεγχο ουσίας' });
  const SEAL = { count: 2, at: '2026-09-05', why: 'σφράγιση δοκιμής με λόγο αρκετά μακρύ για τον έλεγχο' };

  // ─── Το πραγματικό δέντρο ────────────────────────────────────────────────────

  it('Α1 — η απογραφή του ΠΡΑΓΜΑΤΙΚΟΥ δέντρου κλείνει, και το πλήθος ισούται με τη σφράγιση', () => {
    const slice = readJson('shell-slice.el.json');
    const manifest = readJson('shell-slice.manifest.json');
    const audit = auditShellCensus(
      CONFIG.shellNamespaces, CONFIG.guaranteedNamespaces,
      Object.keys(slice), manifest.wants, CONFIG.shellNamespacesSeal,
    );
    expect(describeCensusFailures(audit.failures)).toBe('');
    expect(audit.grew).toBe(false);
    // ⚠️ ΙΣΟΤΗΤΑ, ΟΧΙ «<=»: κάθε μονάδα τζόγου είναι ένα ΟΛΟΚΛΗΡΟ namespace που μπορεί
    // να μπει χωρίς να κοκκινίσει τίποτα (μάθημα ADR-598, 8× τζόγος επί 40 ημέρες).
    expect(audit.slicedCount).toBe(CONFIG.shellNamespacesSeal.count);
    expect(announceCensusSlack(audit)).toEqual([]);
  });

  it('Α2 — τα δύο κατάστιχα είναι ΔΙΑΜΕΡΙΣΗ του πραγματικού κελύφους, χωρίς τομή', () => {
    const whole = new Set(Object.keys(CONFIG.guaranteedNamespaces));
    const sliced = new Set(Object.keys(CONFIG.shellNamespaces));
    expect([...sliced].filter(ns => whole.has(ns))).toEqual([]);
    const slice = readJson('shell-slice.el.json');
    expect(new Set([...whole, ...sliced])).toEqual(new Set(Object.keys(slice)));
  });

  it('Α3 — κάθε δηλωμένος dragger ΕΞΑΚΟΛΟΥΘΕΙ να ζητά το namespace του', () => {
    const manifest = readJson('shell-slice.manifest.json');
    for (const [ns, declaration] of Object.entries(CONFIG.shellNamespaces)) {
      expect(manifest.wants[ns]).toBeDefined();
      // 🔑 Αυτό είναι το βήμα πάνω από τα --stats-reasons του webpack: η αιτιολογία
      // δεν είναι πρόζα, είναι ισχυρισμός που ΔΙΑΨΕΥΔΕΤΑΙ από το ίδιο το manifest.
      expect(manifest.wants[ns].from).toContain(declaration.dragger);
    }
  });

  // ─── Κ1: η κλειστή απογραφή, και οι αστοχίες της ────────────────────────────

  it('Κ1α — namespace που ΜΠΗΚΕ χωρίς δήλωση καταγγέλλεται ΚΑΙ ονομάζει τον αίτιο', () => {
    const audit = auditShellCensus(
      { alpha: decl('src/shell/A.tsx') }, {},
      ['alpha', 'listing-detail'],
      wants({
        alpha: { from: ['src/shell/A.tsx'] },
        'listing-detail': { from: ['src/components/search-results/ListingCard.tsx'] },
      }),
      { ...SEAL, count: 2 },
    );
    const bad = audit.failures.filter(f => f.verdict === CENSUS.UNDECLARED);
    expect(bad.map(f => f.namespace)).toEqual(['listing-detail']);
    // Το μήνυμα οφείλει να δείχνει το ΑΡΧΕΙΟ — αλλιώς ο άνθρωπος ψάχνει σε 562 modules.
    expect(describeCensusFailures(bad)).toContain('ListingCard.tsx');
  });

  it('Κ1β — δήλωση που ΕΠΑΨΕ να αντιστοιχεί σε πραγματικότητα είναι αστοχία, όχι σιωπή', () => {
    const audit = auditShellCensus(
      { alpha: decl('src/shell/A.tsx'), ghost: decl('src/shell/G.tsx') }, {},
      ['alpha'], wants({ alpha: { from: ['src/shell/A.tsx'] } }), SEAL,
    );
    expect(audit.failures.map(f => f.verdict)).toEqual([CENSUS.ABSENT]);
    expect(describeCensusFailures(audit.failures)).toContain('ΚΑΤΕΒΑΣΕ τη σφράγιση');
  });

  it('Κ1γ — λάθος κατάστιχο: οι δύο κατευθύνσεις ΞΕΧΩΡΙΖΟΥΝ, γιατί η θεραπεία είναι αντίθετη', () => {
    const shipsWhole = auditShellCensus(
      { alpha: decl('src/shell/A.tsx') }, {},
      ['alpha'], wants({ alpha: { whole: true, from: ['src/shell/A.tsx'] } }), { ...SEAL, count: 0 },
    );
    expect(shipsWhole.failures.map(f => f.verdict)).toEqual([CENSUS.SHOULD_BE_WHOLE]);

    const shipsSliced = auditShellCensus(
      {}, { beta: { budget: 10, reason: 'ολόκληρο κατά δήλωση' } },
      ['beta'], wants({ beta: { whole: false, from: ['src/shell/B.tsx'] } }), SEAL,
    );
    expect(shipsSliced.failures.map(f => f.verdict)).toEqual([CENSUS.SHOULD_BE_SLICED]);
  });

  it('Κ1δ — ο δηλωμένος αίτιος που ΕΠΑΨΕ να ζητά το namespace καταγγέλλεται ονομαστικά', () => {
    const audit = auditShellCensus(
      { alpha: decl('src/shell/OLD.tsx') }, {},
      ['alpha'], wants({ alpha: { from: ['src/shell/NEW.tsx'] } }), { ...SEAL, count: 1 },
    );
    expect(audit.failures.map(f => f.verdict)).toEqual([CENSUS.STALE_DRAGGER]);
    const message = describeCensusFailures(audit.failures);
    expect(message).toContain('src/shell/OLD.tsx');
    expect(message).toContain('src/shell/NEW.tsx');
  });

  // ─── Κ2: το πλήθος, και ΜΟΝΟ το πλήθος ──────────────────────────────────────

  it('Κ2α — το πλήθος που μεγάλωσε κοκκινίζει, ΑΝΕΞΑΡΤΗΤΑ από το αν όλα είναι δηλωμένα', () => {
    const audit = auditShellCensus(
      {
        alpha: decl('src/shell/A.tsx'),
        beta: decl('src/shell/B.tsx'),
        gamma: decl('src/shell/C.tsx'),
      }, {},
      ['alpha', 'beta', 'gamma'],
      wants({
        alpha: { from: ['src/shell/A.tsx'] },
        beta: { from: ['src/shell/B.tsx'] },
        gamma: { from: ['src/shell/C.tsx'] },
      }),
      { ...SEAL, count: 2 },
    );
    // 🔑 Η ΟΥΣΙΑ ΤΩΝ ΔΥΟ ΑΝΕΞΑΡΤΗΤΩΝ ΚΑΝΟΝΩΝ: η απογραφή ΚΛΕΙΝΕΙ (όλα δηλωμένα, όλοι
    // οι αίτιοι ισχύουν) και όμως το κέλυφος μεγάλωσε. Ένας κανόνας με «ή» θα ήταν
    // πράσινος πάνω στο ελάττωμα.
    expect(audit.failures).toHaveLength(0);
    expect(audit.grew).toBe(true);
  });

  it('Κ2β — το πλήθος που ΜΙΚΡΥΝΕ δεν κοκκινίζει, αλλά ΑΝΑΚΟΙΝΩΝΕΤΑΙ ο τζόγος', () => {
    const audit = auditShellCensus(
      { alpha: decl('src/shell/A.tsx') }, {},
      ['alpha'], wants({ alpha: { from: ['src/shell/A.tsx'] } }), { ...SEAL, count: 3 },
    );
    expect(audit.grew).toBe(false);
    expect(audit.failures).toHaveLength(0);
    expect(announceCensusSlack(audit).join(' ')).toContain('2 δωρεάν');
  });

  // ─── ΤΟ ΑΝΤΙ-ΠΡΟΤΥΠΟ ΠΟΥ ΑΥΤΗ Η ΠΥΛΗ ΑΡΝΕΙΤΑΙ ──────────────────────────────

  it('Θ — η ΘΕΡΑΠΕΙΑ ωμού κλειδιού περνά ΕΛΕΥΘΕΡΑ: ίδια namespaces, περισσότερα κλειδιά', () => {
    const declarations = { alpha: decl('src/shell/A.tsx') };
    const w = wants({ alpha: { from: ['src/shell/A.tsx'] } });
    const seal = { ...SEAL, count: 1 };
    // Η θεραπεία: το ίδιο namespace απέκτησε 500 κλειδιά επειδή κάποιος έβγαλε ωμά
    // ελληνικά από JSX. Το σύνολο ΤΩΝ NAMESPACES δεν άλλαξε — άρα τίποτα δεν αλλάζει.
    // ⚠️ Η απογραφή ΔΕΝ ΒΛΕΠΕΙ ΚΑΝ τα κλειδιά: η υπογραφή της δέχεται ΟΝΟΜΑΤΑ
    // namespace, ποτέ δέντρο τιμών. Γι' αυτό ο κανόνας δεν μπορεί να παραβιαστεί.
    const audit = auditShellCensus(declarations, {}, ['alpha'], w, seal);
    expect(audit.failures).toHaveLength(0);
    expect(audit.grew).toBe(false);
    expect(audit.slicedCount).toBe(1);
  });

  it('Δ — Η ΑΠΑΓΟΡΕΥΣΗ ΤΩΝ BYTES ΕΙΝΑΙ ΔΟΜΙΚΗ: το module δεν ΜΠΟΡΕΙ να μετρήσει μέγεθος', () => {
    const source = fs.readFileSync(path.join(LIB, 'shell-census.js'), 'utf8');
    const code = source.split('\n').filter(line => !/^\s*[*/]/.test(line)).join('\n');
    // ⚠️ ΑΥΤΟ ΕΙΝΑΙ Η ΠΥΛΗ ΤΗΣ ΠΥΛΗΣ. Ένα σχόλιο «μη μετρήσεις bytes» είναι σύσταση·
    // ένα module χωρίς ΚΑΝΕΝΑ εργαλείο μέτρησης δεν έχει από πού να παραβεί τον κανόνα.
    // Ratchet σε bytes θα μπλόκαρε τη ΘΕΡΑΠΕΙΑ ωμών κλειδιών (CHECK 3.44/3.53).
    expect(code).not.toMatch(/Buffer\s*\./);
    expect(code).not.toMatch(/byteLength/);
    expect(code).not.toMatch(/JSON\s*\.\s*stringify/);
  });

  // ─── Το σχήμα: πρόζα δεν είναι αιτιολογία ───────────────────────────────────

  it('Σ1 — μια δήλωση χωρίς ελεγχόμενο σχήμα απορρίπτεται ΘΟΡΥΒΩΔΩΣ', () => {
    expect(() => parseShellDeclaration('x', 'γιατί έτσι')).toThrow(/συμβολοσειρά/);
    expect(() => parseShellDeclaration('x', { reason: 'λόγος αρκετά μακρύς για τον έλεγχο ουσίας' })).toThrow(/dragger/);
    expect(() => parseShellDeclaration('x', { dragger: 'a.tsx', reason: 'κοντό' })).toThrow(/reason/);
    expect(parseShellDeclaration('x', { dragger: 'a.tsx', reason: 'λόγος αρκετά μακρύς για τον έλεγχο' }).namespace).toBe('x');
  });

  it('Σ2 — η σφράγιση απαιτεί ΜΕΤΡΗΣΗ με ημερομηνία και λόγο', () => {
    expect(() => parseSeal({ count: 8, at: 'πέρσι', why: 'λόγος αρκετά μακρύς για τον έλεγχο' })).toThrow(/ΥΥΥΥ-ΜΜ-ΗΗ/);
    expect(() => parseSeal({ count: -1, at: '2026-09-05', why: 'λόγος αρκετά μακρύς για τον έλεγχο' })).toThrow(/ακέραιος/);
    expect(() => parseSeal({ count: 8, at: '2026-09-05', why: 'κοντό' })).toThrow(/why/);
    expect(parseSeal(SEAL).count).toBe(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Group Δ — «ΝΕΟ ΑΡΧΕΙΟ ΜΕΓΑΛΩΣΕ ΤΗΝ ΚΛΕΙΣΤΟΤΗΤΑ»
//
// ADR-744 §32.11 — ο έλεγχος D (λίστα `unresolvedSpecs` στο manifest) ΑΠΟΣΥΡΘΗΚΕ. Το αρχείο που
// λύνει άλυτη εισαγωγή συμμετέχει στην κλειστότητα του COMMIT, άρα ο G την ξαναχτίζει: η άγκυρα
// είναι το Ξ11 (`i18n-lazy-route-namespaces.test.js`), με μετάλλαξη «συμμετοχή μόνο στον γονέα».
// Μένει εδώ η ρίζα που έκανε τον D να κοκκινίζει σε κάθε μετάφραση — ισχύει και για τον G.
// ─────────────────────────────────────────────────────────────────────────────

describe('Group Δ — νέα αρχεία που λύνουν άλυτους specifiers', () => {
  it('Δ3 — η ρίζα είναι γραμμένη στον resolver: το .json δεν είναι υποψήφια κατάληξη', () => {
    // Αν κάποιος προσθέσει το '.json' εδώ, κάθε locale JSON γίνεται μέλος κλειστότητας — και θα το δει.
    expect(MG.CANDIDATE_EXTENSIONS).not.toContain('.json');
  });
});

/**
 * 🔑 ΜΙΑ ΕΚΤΕΛΕΣΗ ΤΗΣ 3.34 (2026-12-06, ADR-744 §23.9 — μέτρο Α της ταχύτητας commit). Η Φάση 0.10 του hook
 * καταργήθηκε· η κλήση της Φάσης 1 παίρνει την ΕΝΩΣΗ σκανδαλών και ορισμάτων. Οι άγκυρες κλειδώνουν ότι η μία κλήση
 * κρίνει ⊇ ό,τι έκριναν ΚΑΙ οι δύο — ποτέ τομή. Οι άκρη-σε-άκρη (διαγραφή · μετονομασία) ζουν δίπλα στο fixture του G,
 * στο `i18n-lazy-route-namespaces.test.js` (Ξ4α · Ξ4β).
 */
describe('Group Μ — ΜΙΑ εκτέλεση: ένωση της πρώην Φάσης 0.10 με τη Φάση 1', () => {
  const { shellSliceFiles, shellSliceRoute, shellSliceChanges } = require(path.join(LIB, 'triggers'));
  /** Η όψη του hook: ACM **με** ανίχνευση μετονομασιών ⇒ το `R` λείπει· `.ts/.tsx` όλου του repo χωρίς `.d.ts`. */
  const TS_FILES = ['src/a.ts', 'scripts/z.ts'];
  /** `--no-renames`: το `R src/x.ts → src/y.ts` γίνεται «D παλιό + A νέο». */
  const EVERY_CHANGE = ['scripts/z.ts', 'src/a.ts', 'src/i18n/locales/el/c.json', 'src/shell/b.ts',
    'src/types/foo.d.ts', 'src/x.ts', 'src/y.ts', 'HANDOFFS/note.md'];
  /** Ό,τι έδινε η 0.10: ACMD (ανίχνευση μετονομασιών ενεργή ⇒ χωρίς x/y) ∩ η κλάση μονοπατιών. */
  const ZERO_TEN = ['src/a.ts', 'src/i18n/locales/el/c.json', 'src/shell/b.ts', 'src/types/foo.d.ts'];

  it('Μ1 — τα ορίσματα ⊇ της 0.10 ΚΑΙ ⊇ της παλιάς Φάσης 1, συν τη μετονομασία (και τα δύο μονοπάτια)', () => {
    const args = shellSliceFiles({ tsFiles: TS_FILES, everyChange: EVERY_CHANGE });
    expect(args).not.toContain('--index');                                // η σημαία ζει ΚΥΡΙΟΛΕΚΤΙΚΑ στη δρομολόγηση (Μ4)
    expect(args.slice(0, TS_FILES.length)).toEqual(TS_FILES);        // η παλιά έξοδος μένει πρώτη, ίδια
    expect(args).toEqual(expect.arrayContaining([...ZERO_TEN, ...TS_FILES, 'src/x.ts', 'src/y.ts']));
    expect(new Set(args).size).toBe(args.length);                         // ένωση, όχι διπλοεγγραφή
    expect(args).not.toContain('HANDOFFS/note.md');
  });

  it('Μ2 — commit ΜΟΝΟ-διαγραφής shell module (καμία ACM σκανδάλη) ⇒ η πύλη ΤΡΕΧΕΙ και παίρνει τη διαγραφή', () => {
    const route = shellSliceRoute({ baseTriggers: [], tsFiles: [], everyChange: ['src/shell/b.ts'] });
    expect(route.run).toBe(true);
    expect(route.files).toEqual(['src/shell/b.ts']);
  });

  it('Μ3 — μόνο locale ⇒ σκανδάλη· μόνο handoff ⇒ καμία (η εμβέλεια ADR-924 §9 δεν χάνει τίποτα)', () => {
    expect(shellSliceChanges(['src/i18n/locales/en/x.json'])).toEqual(['src/i18n/locales/en/x.json']);
    expect(shellSliceRoute({ baseTriggers: [], tsFiles: [], everyChange: ['HANDOFFS/a.md'] }).run).toBe(false);
  });

  it('Μ4 — ΚΑΛΩΔΙΩΣΗ: `everyChange: true` · η 3.107 ΒΛΕΠΕΙ `--index` + αναγνώστη · ο hook ΔΕΝ τρέχει πια την 3.34', () => {
    const repo = path.resolve(__dirname, '..', '..');
    const runner = fs.readFileSync(path.join(repo, 'scripts/run-checks-parallel.js'), 'utf8');
    expect(runner).toMatch(/const everyStagedChange = listStagedPaths\(\{ repoRoot: cwd, everyChange: true \}\);/);
    expect(runner).toMatch(/shellSliceRoute\(\{ baseTriggers: shellSliceTriggers, tsFiles, everyChange: everyStagedChange \}\)/);
    // 🔴 2026-12-06: με `shellSlice.args` (σημαία μέσα στη συνάρτηση) η CHECK 3.107 μέτρησε την 3.34 «undeclared» και το
    // commit έπεσε. Η άγκυρα ρωτά ΤΗΝ ΙΔΙΑ τη μηχανή της 3.107, όχι ένα regex που της μοιάζει.
    const { dispatchesOf, classifyDispatch } = require(path.join(repo, 'scripts/lib/gate-commit-view/inventory'));
    const disk = {
      has: rel => fs.existsSync(path.join(repo, rel)),
      readText: rel => { try { return fs.readFileSync(path.join(repo, rel), 'utf8'); } catch { return null; } },
    };
    const gate = dispatchesOf(runner).find(d => d.id === '3.34');
    expect(gate).toBeDefined();
    expect(classifyDispatch(gate, disk)).toEqual(expect.objectContaining({ asksIndex: true, reader: true, missing: false }));
    // ⛔ Ούτε σχόλιο «CHECK 3.34» στον hook: η 3.66 θα το μετρούσε ως πύλη του hook (`HOOK_RE`).
    const hook = fs.readFileSync(path.join(repo, 'scripts/git-hooks/pre-commit'), 'utf8');
    expect(hook).not.toMatch(/check-i18n-shell-slice|CHECK 3\.34/);
  });
});
