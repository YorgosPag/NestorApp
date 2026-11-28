/**
 * @jest-environment node
 *
 * ΑΓΚΥΡΕΣ CHECK 3.65 — Η ΠΥΛΗ ΤΗΣ ΜΙΑΣ ΕΚΔΟΣΗΣ (ADR-800)
 *
 * ⚠️ **ΟΙ ΜΕΤΑΛΛΑΞΕΙΣ ΕΙΝΑΙ ΣΤΙΣ ΕΙΣΟΔΟΥΣ** — μίνι-repo από **πραγματικά** αρχεία,
 *    μία γραμμή αλλαγή. Μετάλλαξη στην πύλη αποδεικνύει ότι το test *τρέχει*·
 *    μετάλλαξη στην είσοδο αποδεικνύει ότι *κοιτάζει το σωστό πράγμα*.
 *
 * ⚠️ **Ο ΜΕΤΑΛΛΑΚΤΗΣ ΟΥΡΛΙΑΖΕΙ ΑΝ ΔΕΝ ΑΛΛΑΞΕ ΤΙΠΟΤΑ — ΚΑΙ ΑΝΑ ΑΝΤΙΚΑΤΑΣΤΑΣΗ.**
 *    Ένας φρουρός μόνο στο **τελικό** αποτέλεσμα μένει σιωπηλός όταν ένα
 *    `s.replace(a).replace(b)` ταιριάξει μόνο το `a` — και τότε το test δοκιμάζει
 *    **μισό** σενάριο, πράσινο. Το πλήρωσα γράφοντας το `Μ2`· είναι το μάθημα #3
 *    της 2026-08-25 (και το `Μ11` του CHECK 3.44) σε νέα θέση.
 *
 * ⚠️ `@jest-environment node`: η πύλη διαβάζει τον δίσκο (μάθημα CHECK 3.46 —
 *    σφάλμα περιβάλλοντος διαβάζεται ως «σπασμένη πύλη»).
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const contract = require('../lib/one-version/contract.js');
const lockfile = require('../lib/one-version/lockfile.js');
const workspace = require('../lib/one-version/workspace.js');
const { BLOCKING, LEDGER_STATES, sweep } = require('../lib/one-version/gate.js');
const cli = require('../check-one-version.js');
const ciTools = require('../lib/one-version/ci-tools.js');
const singletons = require('../lib/one-version/singletons.js');

const CI_OWNER = ciTools.CI_TOOLS['firebase-tools'].owner;
const CI_AUTHORITY = ciTools.CI_TOOLS['firebase-tools'].authority;

const S = contract.GATE_STATES;
const REPO_ROOT = path.join(__dirname, '..', '..');

/** ⚠️ ΚΑΡΦΩΜΕΝΟ commit, ΠΟΤΕ `HEAD`: το `HEAD` μετακινείται και η βαθμονόμηση
 *  θα αυτοακυρωνόταν σιωπηλά (μάθημα CHECK 3.41 · 3.50 · 3.55). */
const PRE_FIX_COMMIT = 'a3003038';

function gitShow(commit, rel) {
  const out = execFileSync('git', ['show', `${commit}:${rel}`], { cwd: REPO_ROOT, encoding: 'utf8' });
  if (!out.trim()) throw new Error(`git show ${commit}:${rel} επέστρεψε κενό — η βαθμονόμηση δεν έχει είσοδο.`);
  return out;
}

/**
 * Το πραγματικό μπλοκ `importers:`, **αυτούσιο**. Δεν αντιγράφουμε ολόκληρο το
 * 1 MB lockfile σε κάθε test: αντιγράφουμε **ακριβώς** τις γραμμές που κρίνει η
 * πύλη, και προσθέτουμε επόμενο μπλοκ ανώτατου επιπέδου ώστε να ασκείται και ο
 * τερματισμός του αναγνώστη.
 */
function importersBlockOf(lockText) {
  const lines = lockText.split(/\r?\n/);
  const start = lines.indexOf('importers:');
  if (start < 0) throw new Error('importers: δεν βρέθηκε στο lockfile του fixture.');
  let end = start + 1;
  while (end < lines.length && !(/^\S/.test(lines[end]) && lines[end].trim())) end++;
  return lines.slice(start, end).join('\n');
}

const realImportersBlock = () =>
  importersBlockOf(fs.readFileSync(path.join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8'));

function lockFrom(importersBlock) {
  return `lockfileVersion: '9.0'\n\n${importersBlock}\npackages:\n\n  some-pkg@1.0.0: {}\n`;
}

const NO_EXCEPTIONS = JSON.stringify({ sharedDependencies: {}, singletons: {} }, null, 2);
const LONG_REASON = 'δοκιμαστικός λόγος, αρκετά μακρύς ώστε να περάσει το υποχρεωτικό κατώφλι της πύλης';

/** Μία αντικατάσταση· αν δεν ταίριαξε, σφάλμα — ποτέ σιωπηλά μισό σενάριο. */
function replaceOnce(text, pattern, replacement) {
  const next = text.replace(pattern, replacement);
  if (next === text) throw new Error(`η αντικατάσταση ${pattern} ΔΕΝ ταίριαξε σε τίποτα.`);
  return next;
}

/** Μετάλλαξη manifest ως JSON (ανεξάρτητη από σειρά κλειδιών και κόμματα). */
const editManifest = (mutate) => (text) => {
  const manifest = JSON.parse(text);
  mutate(manifest);
  return `${JSON.stringify(manifest, null, 2)}\n`;
};

/**
 * Μίνι-repo από **πραγματικά** αρχεία. `edits` = { relPath: (text) => text }
 * για μετάλλαξη, ή συμβολοσειρά για νέο αρχείο.
 */
/**
 * ⚠️ **ΟΛΟΚΛΗΡΗ Η ΚΑΤΑΣΤΑΣΗ ΑΠΟ ΤΟ ΙΔΙΟ ΣΗΜΕΙΟ, ΠΟΤΕ ΜΙΣΗ.** Με `fromCommit`, **ΚΑΘΕ**
 * είσοδος (manifests **και** lockfile) διαβάζεται από το καρφωμένο commit. Η πρώτη γραφή
 * ζευγάρωνε το **παλιό** manifest με το **σημερινό** lockfile — κατάσταση που **δεν υπήρξε
 * ποτέ**, και που έδινε σωστή απάντηση **κατά τύχη** μέχρι να τρέξει το `pnpm install`.
 * Το έπιασε η ίδια η βαθμονόμηση, μόλις η πραγματικότητα προχώρησε.
 */
function miniRepo(edits = {}, fromCommit = null) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onever-'));
  const read = (rel) => (fromCommit ? gitShow(fromCommit, rel) : fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
  const files = {
    'pnpm-workspace.yaml': read('pnpm-workspace.yaml'),
    'pnpm-lock.yaml': lockFrom(importersBlockOf(read('pnpm-lock.yaml'))),
    '.one-version.json': NO_EXCEPTIONS,
    'package.json': read('package.json'),
    'packages/core/package.json': read('packages/core/package.json'),
    'src/subapps/dxf-viewer/package.json': read('src/subapps/dxf-viewer/package.json'),
    // ΣΤ · ΕΡΓΑΛΕΙΑ CI — πάντα από το ΤΡΕΧΟΝ δέντρο: είναι ορθογώνια στο pnpm ιστορικό των Π.
    [CI_OWNER]: fs.readFileSync(path.join(REPO_ROOT, CI_OWNER), 'utf8'),
    [CI_AUTHORITY]: fs.readFileSync(path.join(REPO_ROOT, CI_AUTHORITY), 'utf8'),
  };
  for (const [rel, mutate] of Object.entries(edits)) {
    const before = files[rel];
    if (before === undefined && typeof mutate !== 'string') {
      throw new Error(`άγνωστο fixture ${rel} — πέρασε συμβολοσειρά για να δημιουργηθεί νέο αρχείο.`);
    }
    const after = typeof mutate === 'string' ? mutate : mutate(before);
    if (before !== undefined && after === before) throw new Error(`η μετάλλαξη στο ${rel} ΔΕΝ άλλαξε τίποτα.`);
    files[rel] = after;
  }
  for (const [rel, text] of Object.entries(files)) {
    const dest = path.join(root, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text);
  }
  return root;
}

const counts = (result, ledger) => result.ledgers[ledger].tally;
const idsOf = (result, state) => result.rows.filter((r) => r.state === state).map((r) => r.id);

/** Προσθέτει εγγραφή στον importer του subapp, στο μπλοκ `dependencies:`. */
const addSubappLockEntry = (name, specifier, version) => (text) =>
  replaceOnce(
    text,
    /( {2}src\/subapps\/dxf-viewer:\n {4}dependencies:\n)/,
    `$1      ${name}:\n        specifier: ${specifier}\n        version: ${version}\n`,
  );

// =============================================================================
// Μ0 — Ο ΠΑΡΟΝΟΜΑΣΤΗΣ: η πύλη κρίνει το ΠΡΑΓΜΑΤΙΚΟ δέντρο
// =============================================================================

describe('Μ0 — παρονομαστής', () => {
  it('Μ0α: τα μέλη του workspace προκύπτουν από τα globs και είναι τρία', () => {
    const { members } = workspace.readWorkspace(REPO_ROOT);
    expect(members.map((m) => m.dir).sort()).toEqual(['.', 'packages/core', 'src/subapps/dxf-viewer']);
  });

  it('Μ0β: ο αναγνώστης του lockfile βρίσκει τους ίδιους importers', () => {
    const { importers } = lockfile.readLockfile(REPO_ROOT);
    expect(Object.keys(importers).sort()).toEqual(['.', 'packages/core', 'src/subapps/dxf-viewer']);
  });

  it('Μ0γ: ΚΑΘΕ κατάστιχο κλείνει πάνω στο πραγματικό δέντρο', () => {
    const result = sweep(REPO_ROOT);
    for (const [ledger, states] of Object.entries(LEDGER_STATES)) {
      const summed = states.reduce((n, s) => n + result.ledgers[ledger].tally[s], 0);
      const emitted = result.rows.filter((r) => r.ledger === ledger).length;
      expect({ ledger, summed }).toEqual({ ledger, summed: result.ledgers[ledger].population });
      expect({ ledger, emitted }).toEqual({ ledger, emitted: summed });
    }
  });

  it('Μ0δ: το `.one-version.json` υπάρχει και είναι καλοσχηματισμένο', () => {
    expect(() => contract.loadDeclarations(REPO_ROOT)).not.toThrow();
  });
});

// =============================================================================
// Π — ΒΑΘΜΟΝΟΜΗΣΗ σε ΠΡΑΓΜΑΤΙΚΟ ιστορικό κώδικα
// =============================================================================

describe('Π — βαθμονόμηση', () => {
  it('Π1: στην ΚΑΤΑΣΤΑΣΗ ΠΡΙΝ τη διόρθωση η πύλη είναι ΚΟΚΚΙΝΗ και ονομάζει jest/jsdom', () => {
    const result = sweep(miniRepo({}, PRE_FIX_COMMIT));
    expect(counts(result, 'names')[S.REDECLARED]).toBeGreaterThanOrEqual(20);
    expect(idsOf(result, S.VERSION_SPLIT)).toEqual(
      expect.arrayContaining(['jest', 'jsdom', '@types/jest', 'lucide-react', 'pixelmatch']),
    );
  });

  it('Π2: Ο ΠΑΡΟΝΟΜΑΣΤΗΣ — με το ΣΗΜΕΡΙΝΟ manifest οι ίδιοι κάδοι μηδενίζουν', () => {
    const result = sweep(miniRepo());
    expect(counts(result, 'names')[S.REDECLARED]).toBe(0);
    expect(counts(result, 'declarations')[S.OVERRIDDEN_DECLARATION]).toBe(0);
    expect(counts(result, 'catalog')[S.UNREFERENCED_CATALOG]).toBe(0);
  });

  it('Π3: το subapp κρατά ΜΟΝΟ ό,τι κατέχει — η ρίζα δεν τα έχει, και μηδέν scripts', () => {
    const sub = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/subapps/dxf-viewer/package.json'), 'utf8'));
    const root = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
    const rootAll = { ...root.dependencies, ...root.devDependencies };
    for (const name of Object.keys(workspace.declaredDependencies(sub))) {
      expect({ name, inRoot: name in rootAll }).toEqual({ name, inRoot: false });
    }
    expect(sub.scripts).toBeUndefined();
  });
});

// =============================================================================
// Μ1-Μ9 — ΜΕΤΑΛΛΑΞΕΙΣ ΣΤΙΣ ΕΙΣΟΔΟΥΣ, μία ανά μπλοκάρουσα κατάσταση
// =============================================================================

describe('Μ — μεταλλάξεις στις εισόδους', () => {
  /**
   * 🔑 Η ΑΠΟΔΕΙΞΗ ΟΤΙ ΤΟ Κ1 ΔΕΝ ΕΙΝΑΙ ΠΕΡΙΤΤΟ ΔΙΠΛΑ ΣΤΟ Κ2.
   * Το subapp ξαναδηλώνει `jest` **με την ΙΔΙΑ έκδοση με τη ρίζα** ⇒ καμία
   * διχασμένη επίλυση, άρα το Κ2 (lockfile) είναι **πράσινο** — και όμως το
   * δεύτερο manifest έχει ξαναγεννηθεί, εγγυημένα αποκλίνον στην πρώτη
   * αναβάθμιση της ρίζας. Ένας κανόνας με «ή» θα το άφηνε να περάσει.
   */
  it('Μ1: το subapp ξαναδηλώνει `jest` με ΙΔΙΑ έκδοση ⇒ redeclared χωρίς version-split', () => {
    const root = miniRepo({
      'src/subapps/dxf-viewer/package.json': (s) =>
        replaceOnce(s, '"fast-check"', '"jest": "^30.2.0",\n    "fast-check"'),
      'pnpm-lock.yaml': addSubappLockEntry('jest', '^30.2.0', '30.2.0'),
    });
    const result = sweep(root);
    expect(idsOf(result, S.REDECLARED)).toContain('jest');
    expect(idsOf(result, S.VERSION_SPLIT)).not.toContain('jest');
  });

  it('Μ2: δύο εγκατεστημένες εκδόσεις ⇒ version-split', () => {
    const root = miniRepo({
      'packages/core/package.json': (s) =>
        replaceOnce(s, '"@types/geojson"', '"polygon-clipping": "0.15.7",\n    "@types/geojson"'),
      'pnpm-lock.yaml': (s) =>
        replaceOnce(
          s,
          /( {2}packages\/core:\n {4}devDependencies:\n)/,
          '$1      polygon-clipping:\n        specifier: 0.15.7\n        version: 0.15.3\n',
        ),
    });
    expect(idsOf(sweep(root), S.VERSION_SPLIT)).toContain('polygon-clipping');
  });

  /**
   * ⚠️ Μ3/Μ4 μεταλλάσσουν το manifest ως **JSON**, όχι ως κείμενο. Η γραφή με regex
   * έσπασε όταν το `e2dea909` μετέφερε το `polygon-clipping` από το subapp στη ρίζα
   * (ADR-800): το Μ3 έψαχνε το κλειδί στο λάθος manifest, και το Μ4 ήθελε κόμμα μετά
   * το `@formulajs` — που έμεινε τελευταίο. Η μετάλλαξη δεν εξαρτάται πια από σειρά ή κόμματα.
   */
  it('Μ3: το manifest λέει άλλο εύρος από το lockfile ⇒ overridden-declaration', () => {
    const root = miniRepo({
      'package.json': editManifest((m) => {
        if (m.dependencies['polygon-clipping'] !== '0.15.7') throw new Error('polygon-clipping: δεν είναι 0.15.7 στη ρίζα.');
        m.dependencies['polygon-clipping'] = '^0.15.0';
      }),
    });
    expect(idsOf(sweep(root), S.OVERRIDDEN_DECLARATION)).toContain('. -> polygon-clipping');
  });

  it('Μ4: εξάρτηση σβήστηκε από το manifest χωρίς install ⇒ lockfile-desync', () => {
    const root = miniRepo({
      'src/subapps/dxf-viewer/package.json': editManifest((m) => {
        if (!('@formulajs/formulajs' in m.dependencies)) throw new Error('@formulajs/formulajs: λείπει από το subapp.');
        delete m.dependencies['@formulajs/formulajs'];
      }),
    });
    expect(idsOf(sweep(root), S.LOCKFILE_DESYNC)).toContain('src/subapps/dxf-viewer');
  });

  it('Μ5: νέο package.json μέσα στα globs, εκτός lockfile ⇒ unlisted-manifest', () => {
    const root = miniRepo({
      'src/subapps/newcomer/package.json': '{ "name": "newcomer", "private": true }\n',
    });
    expect(idsOf(sweep(root), S.UNLISTED_MANIFEST)).toContain('src/subapps/newcomer');
  });

  it('Μ6: importer του lockfile χωρίς φάκελο ⇒ orphan-importer', () => {
    const root = miniRepo({
      'pnpm-lock.yaml': (s) => replaceOnce(s, 'importers:\n', 'importers:\n\n  packages/ghost: {}\n'),
    });
    expect(idsOf(sweep(root), S.ORPHAN_IMPORTER)).toContain('packages/ghost');
  });

  it('Μ7: εγγραφή καταλόγου που δεν τη ζητά κανείς ⇒ unreferenced-catalog-entry', () => {
    const root = miniRepo({
      'pnpm-workspace.yaml': (s) => `${s}\ncatalog:\n  zod: "3.25.76"\n`,
    });
    expect(idsOf(sweep(root), S.UNREFERENCED_CATALOG)).toContain('zod');
  });

  it('Μ8: δήλωση εξαίρεσης που δεν εξαιρεί τίποτα ⇒ orphan-declaration', () => {
    const root = miniRepo({
      '.one-version.json': JSON.stringify({ sharedDependencies: { zod: { reason: LONG_REASON } }, singletons: {} }, null, 2),
    });
    expect(idsOf(sweep(root), S.ORPHAN_DECLARATION)).toContain('zod');
  });

  it('Μ9: δήλωση χωρίς ουσιαστικό λόγο ⇒ reasonless-declaration', () => {
    const root = miniRepo({
      '.one-version.json': JSON.stringify({ sharedDependencies: { zod: { reason: 'γιατί ναι' } }, singletons: {} }, null, 2),
    });
    expect(idsOf(sweep(root), S.REASONLESS_DECLARATION)).toContain('zod');
  });
});

// =============================================================================
// Κ — ΤΟ ΚΡΙΤΗΡΙΟ ΚΑΙ ΤΑ ΟΡΙΑ ΤΟΥ
// =============================================================================

describe('Κ — κριτήριο', () => {
  it('Κ1: το «διανεμητέο» ΠΑΡΑΓΕΤΑΙ και δίνει σωστή απάντηση στα τρία πραγματικά manifests', () => {
    const read = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
    expect(contract.isDistributable(read('package.json'))).toBe(false);
    expect(contract.isDistributable(read('src/subapps/dxf-viewer/package.json'))).toBe(false);
    expect(contract.isDistributable(read('packages/core/package.json'))).toBe(true);
  });

  it('Κ2: `private: true` ΜΟΝΟ ΤΟΥ δεν αρκεί — σημείο εισόδου ⇒ διανεμητέο', () => {
    expect(contract.isDistributable({ private: true, main: 'dist/index.js' })).toBe(true);
    expect(contract.isDistributable({ private: true })).toBe(false);
  });

  it('Κ3: το peer-επίθεμα ΔΕΝ είναι έκδοση — αλλιώς ΨΕΥΔΗΣ διχασμός', () => {
    expect(lockfile.bareVersion('0.542.0(react@19.2.1)')).toBe('0.542.0');
    const root = miniRepo({
      'pnpm-lock.yaml': (s) =>
        replaceOnce(s, /(polygon-clipping:\n {8}specifier: 0\.15\.7\n {8}version: 0\.15\.7)/, '$1(react@19.2.1)'),
    });
    expect(idsOf(sweep(root), S.VERSION_SPLIT)).not.toContain('polygon-clipping');
  });

  it('Κ4: FAIL-CLOSED — μη αναγνωρίσιμη γραμμή importers ⇒ σφάλμα με το περιεχόμενο', () => {
    const root = miniRepo({
      'pnpm-lock.yaml': (s) => replaceOnce(s, 'importers:\n', 'importers:\n    ??? bogus\n'),
    });
    expect(() => sweep(root)).toThrow(/μη αναγνωρίσιμη γραμμή importers/);
  });

  it('Κ5: FAIL-CLOSED — μη υποστηριζόμενο glob ⇒ σφάλμα ΜΕ ΤΟ pattern μέσα', () => {
    const root = miniRepo({
      'pnpm-workspace.yaml': (s) => replaceOnce(s, "  - 'packages/*'", "  - 'pack{a,b}ges/*'"),
    });
    expect(() => sweep(root)).toThrow(/pack\{a,b\}ges/);
  });

  it('Κ6: FAIL-CLOSED — απόν `.one-version.json` ⇒ σφάλμα, ΠΟΤΕ σιωπηλό {}', () => {
    const root = miniRepo();
    fs.unlinkSync(path.join(root, '.one-version.json'));
    expect(() => sweep(root)).toThrow(/one-version\.json/);
  });

  it('Κ7: FAIL-CLOSED — κακοσχηματισμένο κλειστό σύνολο ⇒ σφάλμα', () => {
    const root = miniRepo({ '.one-version.json': '{"somethingElse": 1}' });
    expect(() => sweep(root)).toThrow(/sharedDependencies/);
  });

  it('Κ8: η δήλωση εξαίρεσης ΚΑΤΑΝΑΛΩΝΕΤΑΙ — redeclared γίνεται declared-shared', () => {
    const edits = {
      'src/subapps/dxf-viewer/package.json': (s) =>
        replaceOnce(s, '"fast-check"', '"zod": "3.25.76",\n    "fast-check"'),
      'pnpm-lock.yaml': addSubappLockEntry('zod', '3.25.76', '3.25.76'),
    };
    expect(idsOf(sweep(miniRepo(edits)), S.REDECLARED)).toContain('zod');

    const declared = sweep(miniRepo({
      ...edits,
      '.one-version.json': JSON.stringify({ sharedDependencies: { zod: { reason: LONG_REASON } }, singletons: {} }, null, 2),
    }));
    expect(idsOf(declared, S.REDECLARED)).not.toContain('zod');
    expect(idsOf(declared, S.DECLARED_SHARED)).toContain('zod');
    expect(counts(declared, 'exceptions')[S.ORPHAN_DECLARATION]).toBe(0);
  });

  it('Κ9: το ΔΙΑΝΕΜΗΤΕΟ μέλος εξαιρείται από το Κ1 αλλά ΟΧΙ από το Κ2', () => {
    const result = sweep(miniRepo());
    expect(idsOf(result, S.DISTRIBUTABLE_OWNED)).toContain('@types/geojson');
    expect(idsOf(result, S.REDECLARED)).not.toContain('@types/geojson');

    const split = sweep(miniRepo({
      'pnpm-lock.yaml': (s) =>
        replaceOnce(
          s,
          /( {2}packages\/core:\n {4}devDependencies:\n {6}'@types\/geojson':\n {8}specifier: [^\n]+\n {8}version: )[^\n]+/,
          '$17946.0.99',
        ),
    }));
    expect(idsOf(split, S.VERSION_SPLIT)).toContain('@types/geojson');
  });

  it('Κ10: κάθε ⛔ κατάσταση ανήκει σε κατάστιχο', () => {
    const all = new Set(Object.values(LEDGER_STATES).flat());
    for (const state of BLOCKING) expect({ state, known: all.has(state) }).toEqual({ state, known: true });
  });

  it('Κ11: Ο ΚΩΔΙΚΑΣ ΤΗΣ ΙΔΙΑΣ ΤΗΣ ΠΥΛΗΣ ΕΙΝΑΙ ΣΚΑΝΔΑΛΗ', () => {
    expect(cli.affects('scripts/check-one-version.js')).toBe(true);
    expect(cli.affects(path.join('scripts', 'lib', 'one-version', 'gate.js'))).toBe(true);
    expect(cli.affects('pnpm-lock.yaml')).toBe(true);
    expect(cli.affects('pnpm-workspace.yaml')).toBe(true);
    expect(cli.affects('.one-version.json')).toBe(true);
    expect(cli.affects(path.join('src', 'subapps', 'dxf-viewer', 'package.json'))).toBe(true);
    expect(cli.affects(path.join('src', 'app', 'page.tsx'))).toBe(false);
  });

  it('Κ12: άγνωστη κατάσταση σε κατάστιχο ⇒ throw ΜΕ ΟΝΟΜΑ', () => {
    // Η λογιστική δεν επιτρέπεται να χαθεί ΣΙΩΠΗΛΑ: το `pushTo` ρίχνει όταν μια
    // κατάσταση δεν ανήκει στο κατάστιχο που τη δέχεται (πρότυπο CHECK 3.39 `Κ15β`).
    const source = fs.readFileSync(path.join(REPO_ROOT, 'scripts/lib/one-version/gate.js'), 'utf8');
    expect(source).toMatch(/throw new Error\(`ΑΓΝΩΣΤΗ κατάσταση/);
    expect(LEDGER_STATES.catalog).not.toContain(S.VERSION_SPLIT);
  });
});

// =============================================================================
// ΣΤ — ΕΡΓΑΛΕΙΑ CI: μία έκδοση και για ό,τι ΔΕΝ ζει στο lockfile (ADR-875 §12)
// =============================================================================

describe('ΣΤ — εργαλεία CI', () => {
  const PRE_FIX = '2aa205ef'; // οι 5 ροές ΠΡΙΝ από το composite action
  const FLOWS = ['firestore-rules', 'storage-rules', 'functions-integration', 'service-integration', 'i18n-ssr-oracle'];

  /** Ρίζα με αυθεντία + ιδιοκτήτη από το τρέχον δέντρο, και ό,τι άλλο δοθεί. */
  function ciRepo(files = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'citools-'));
    const all = {
      [CI_OWNER]: fs.readFileSync(path.join(REPO_ROOT, CI_OWNER), 'utf8'),
      [CI_AUTHORITY]: fs.readFileSync(path.join(REPO_ROOT, CI_AUTHORITY), 'utf8'),
      ...files,
    };
    for (const [rel, text] of Object.entries(all)) {
      if (text === null) continue;
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    }
    return root;
  }
  const judgeCi = (root, tools) => {
    const rows = [];
    ciTools.judgeCiTools(root, (state, id, detail) => rows.push({ state, id, detail }), tools);
    return rows;
  };
  const statesOf = (rows) => rows.map((r) => r.state);
  const S = contract.GATE_STATES;
  const wf = (body) => `jobs:\n  t:\n    steps:\n${body}\n`;

  it('ΣΤ1: το ΠΡΑΓΜΑΤΙΚΟ δέντρο — ένας ιδιοκτήτης, οι 5 ροές τον ζητούν, μηδέν παραβάσεις', () => {
    const tally = sweep(REPO_ROOT).ledgers.ciTools.tally;
    expect(tally[S.CI_TOOL_OWNER]).toBe(1);
    expect(tally[S.CI_TOOL_VIA_OWNER]).toBeGreaterThanOrEqual(FLOWS.length);
    expect(tally[S.CI_TOOL_BYPASS] + tally[S.CI_TOOL_VERSION_LITERAL] + tally[S.CI_TOOL_OWNER_BROKEN]).toBe(0);
  });

  it('ΣΤ2: 🔴 ΒΑΘΜΟΝΟΜΗΣΗ — οι ροές όπως ήταν ΠΡΙΝ κοκκινίζουν: 5 παρακάμψεις + 1 γραμμένη έκδοση', () => {
    const files = Object.fromEntries(
      FLOWS.map((f) => [`.github/workflows/${f}.yml`, gitShow(PRE_FIX, `.github/workflows/${f}.yml`)]),
    );
    const rows = judgeCi(ciRepo(files));
    expect(statesOf(rows).filter((s) => s === S.CI_TOOL_BYPASS)).toHaveLength(5);
    expect(rows.filter((r) => r.state === S.CI_TOOL_VERSION_LITERAL).map((r) => r.id)).toEqual([
      expect.stringMatching(/^\.github\/workflows\/i18n-ssr-oracle\.yml:\d+$/),
    ]);
  });

  it('ΣΤ3: `npx firebase-tools` σε workflow ΠΙΑΝΕΤΑΙ — όχι μόνο το `npm i -g`', () => {
    const rows = judgeCi(ciRepo({ '.github/workflows/x.yml': wf('      - run: npx --yes firebase-tools deploy') }));
    expect(statesOf(rows)).toContain(S.CI_TOOL_BYPASS);
  });

  it('ΣΤ4: ο ΠΑΡΟΝΟΜΑΣΤΗΣ — σχόλιο που περιγράφει την εγκατάσταση ΔΕΝ είναι εντολή', () => {
    const rows = judgeCi(ciRepo({ '.github/workflows/x.yml': wf('      # npm install -g firebase-tools@1.2.3\n      - run: echo ok') }));
    expect(statesOf(rows)).toEqual([S.CI_TOOL_OWNER]);
  });

  it('ΣΤ5: γραμμένη έκδοση ΜΕΣΑ στον ιδιοκτήτη ⇒ ⛔ (δεύτερη αλήθεια, όποιος κι αν τη γράφει)', () => {
    const owner = fs.readFileSync(path.join(REPO_ROOT, CI_OWNER), 'utf8').replace(
      /"firebase-tools@\$\{\{ steps\.version\.outputs\.version \}\}"/,
      'firebase-tools@15.13.0',
    );
    expect(owner).toContain('firebase-tools@15.13.0'); // η μετάλλαξη ΕΓΙΝΕ
    expect(statesOf(judgeCi(ciRepo({ [CI_OWNER]: owner })))).toContain(S.CI_TOOL_VERSION_LITERAL);
  });

  it('ΣΤ6: ιδιοκτήτης που ΔΕΝ διαβάζει την αυθεντία ⇒ ⛔ owner-broken', () => {
    const owner = fs.readFileSync(path.join(REPO_ROOT, CI_OWNER), 'utf8').split(CI_AUTHORITY).join('elsewhere.js');
    expect(statesOf(judgeCi(ciRepo({ [CI_OWNER]: owner })))).toContain(S.CI_TOOL_OWNER_BROKEN);
  });

  it('ΣΤ7: αυθεντία που δίνει ΔΥΟ εκδόσεις ή καμία ακριβή ⇒ ⛔ owner-broken (ποτέ σιωπηλό)', () => {
    const real = fs.readFileSync(path.join(REPO_ROOT, CI_AUTHORITY), 'utf8');
    const twice = `${real}\nconst FIREBASE_TOOLS_VERSION = '1.0.0';\n`;
    const range = real.replace(/const FIREBASE_TOOLS_VERSION = '[^']+';/, "const FIREBASE_TOOLS_VERSION = '^15';");
    expect(range).not.toBe(real);
    for (const text of [twice, range, null]) {
      expect(statesOf(judgeCi(ciRepo({ [CI_AUTHORITY]: text })))).toContain(S.CI_TOOL_OWNER_BROKEN);
    }
  });

  it('ΣΤ8: δήλωση εργαλείου ΧΩΡΙΣ λόγο ⇒ ⛔ owner-broken', () => {
    const tools = { 'firebase-tools': { ...ciTools.CI_TOOLS['firebase-tools'], reason: 'ok' } };
    expect(statesOf(judgeCi(ciRepo(), tools))).toEqual([S.CI_TOOL_OWNER_BROKEN]);
  });

  it('ΣΤ9: η αυθεντία που διαβάζει η πύλη ΕΙΝΑΙ η έκδοση του deployer', () => {
    const model = require('../lib/firestore-deploy/model.js');
    expect(ciTools.readAuthorityVersion(REPO_ROOT, ciTools.CI_TOOLS['firebase-tools'])).toBe(
      model.FIREBASE_TOOLS_VERSION,
    );
  });

  it('ΣΤ10: η σκανδάλη — αλλαγή σε workflow/action/αυθεντία ΞΥΠΝΑ την πύλη', () => {
    for (const f of ['.github/workflows/x.yml', `${CI_OWNER}`, CI_AUTHORITY]) expect(cli.affects(f)).toBe(true);
  });
});

// =============================================================================
// Ζ — ΚΑΤΟΧΟΙ ΚΑΘΟΛΙΚΗΣ ΣΤΟΙΒΑΣ: μία έκδοση σε ΟΛΟ τον γράφο (ADR-915 §15)
// =============================================================================

describe('Ζ — κάτοχοι καθολικής στοίβας', () => {
  /** ⚠️ ΚΑΡΦΩΜΕΝΟ: το τελευταίο commit ΠΡΙΝ τα `pnpm.overrides` των κατόχων (ποτέ `HEAD`). */
  const PRE_SINGLETON_FIX = '7336a6c4';
  const REAL_SINGLETONS = () => contract.loadSingletons(REPO_ROOT);
  const REAL_LOCK = () => fs.readFileSync(path.join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8');

  /** Κρίνει ΜΟΝΟ το κατάστιχο Ζ πάνω σε ένα lockfile — ορθογώνιο στα Α-ΣΤ. */
  function judge(lockText, set) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onever-z-'));
    fs.writeFileSync(path.join(root, 'pnpm-lock.yaml'), lockText);
    const rows = [];
    singletons.judgeSingletons(root, set, (state, id, detail) => rows.push({ state, id, detail }));
    return rows;
  }
  const idsIn = (rows, state) => rows.filter((r) => r.state === state).map((r) => r.id).sort();
  const aria = (reason = LONG_REASON) => ({ 'aria-hidden': { holds: 'counterMap', reason } });

  it('Ζ1: το ΠΡΑΓΜΑΤΙΚΟ δέντρο — πέντε κάτοχοι, μία έκδοση ο καθένας', () => {
    const rows = judge(REAL_LOCK(), REAL_SINGLETONS());
    expect(rows).toHaveLength(5);
    expect(idsIn(rows, S.SINGLETON_ONE)).toEqual(Object.keys(REAL_SINGLETONS()).sort());
  });

  it('Ζ2: 🔴 ΒΑΘΜΟΝΟΜΗΣΗ — το lockfile ΠΡΙΝ τη διόρθωση κοκκινίζει ΑΚΡΙΒΩΣ στους τρεις του Radix', () => {
    const rows = judge(gitShow(PRE_SINGLETON_FIX, 'pnpm-lock.yaml'), REAL_SINGLETONS());
    expect(idsIn(rows, S.SINGLETON_SPLIT)).toEqual([
      '@radix-ui/react-dismissable-layer', '@radix-ui/react-focus-guards', '@radix-ui/react-focus-scope',
    ]);
    expect(rows.find((r) => r.id === '@radix-ui/react-dismissable-layer').detail).toMatch(/1\.1\.11 και 1\.1\.15/);
    // Ο ΠΑΡΟΝΟΜΑΣΤΗΣ: οι δύο που ήταν ήδη μοναδικοί ΔΕΝ γίνονται ψευδώς κόκκινοι.
    expect(idsIn(rows, S.SINGLETON_ONE)).toEqual(['aria-hidden', 'react-remove-scroll']);
  });

  it('Ζ3: μετάλλαξη — δεύτερη έκδοση του aria-hidden στο μπλοκ packages ⇒ singleton-split', () => {
    const lock = replaceOnce(REAL_LOCK(), /\n {2}aria-hidden@1\.2\.6:\n/, '\n  aria-hidden@1.2.6:\n\n  aria-hidden@1.1.3:\n');
    expect(idsIn(judge(lock, aria()), S.SINGLETON_SPLIT)).toEqual(['aria-hidden']);
  });

  it('Ζ4: δηλωμένος κάτοχος που ΔΕΝ υπάρχει στον γράφο ⇒ singleton-absent (ποτέ σιωπηλό πράσινο)', () => {
    const rows = judge(REAL_LOCK(), { 'aria-hiden': { holds: 'counterMap', reason: LONG_REASON } });
    expect(idsIn(rows, S.SINGLETON_ABSENT)).toEqual(['aria-hiden']);
  });

  it('Ζ5: χωρίς «holds» ή με κοντό λόγο ⇒ singleton-reasonless', () => {
    expect(idsIn(judge(REAL_LOCK(), aria('κοντός')), S.SINGLETON_REASONLESS)).toEqual(['aria-hidden']);
    const noHolds = judge(REAL_LOCK(), { 'aria-hidden': { reason: LONG_REASON } });
    expect(idsIn(noHolds, S.SINGLETON_REASONLESS)).toEqual(['aria-hidden']);
  });

  it('Ζ6: το `@` της εμβέλειας ΔΕΝ είναι διαχωριστικό · άγνωστο κλειδί ⇒ throw ΜΕ το περιεχόμενο', () => {
    expect(singletons.splitKey('@radix-ui/react-focus-scope@1.1.12')).toEqual({ name: '@radix-ui/react-focus-scope', version: '1.1.12' });
    expect(() => singletons.splitKey('@radix-ui/react-focus-scope')).toThrow(/χωρίς έκδοση/);
    const broken = replaceOnce(REAL_LOCK(), /\n {2}aria-hidden@1\.2\.6:\n/, '\n  ??? σπασμένο\n  aria-hidden@1.2.6:\n');
    expect(() => judge(broken, aria())).toThrow(/σπασμένο/);
  });

  it('Ζ7: FAIL-CLOSED — `.one-version.json` χωρίς "singletons" ⇒ σφάλμα, ΠΟΤΕ σιωπηλό {}', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onever-z7-'));
    fs.writeFileSync(path.join(root, '.one-version.json'), JSON.stringify({ sharedDependencies: {} }));
    expect(() => contract.loadSingletons(root)).toThrow(/singletons/);
  });

  it('Ζ8: Η ΜΗΧΑΝΗ ΤΗΣ ΔΙΟΡΘΩΣΗΣ — κάθε κάτοχος του Radix καρφώνεται στο pnpm.overrides στην ΙΔΙΑ έκδοση με το lockfile', () => {
    const overrides = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')).pnpm.overrides;
    const versions = singletons.resolvedVersions(REPO_ROOT);
    for (const name of Object.keys(REAL_SINGLETONS()).filter((n) => n.startsWith('@radix-ui/'))) {
      expect({ name, pin: overrides[name] }).toEqual({ name, pin: [...versions.get(name)][0] });
    }
  });

  it('Ζ9: η σκανδάλη — ο κώδικας του κατάστιχου ΞΥΠΝΑ την πύλη', () => {
    expect(cli.affects(path.join('scripts', 'lib', 'one-version', 'singletons.js'))).toBe(true);
  });
});

// =============================================================================
// Η — ΕΙΚΟΝΕΣ CI: η ετικέτα της εικόνας ΠΡΟΒΑΛΛΕΙ το lockfile (ADR-775 §11.1)
// =============================================================================

describe('Η — εικόνες CI', () => {
  const ciImages = require('../lib/one-version/ci-images.js');
  const IMAGE = 'mcr.microsoft.com/playwright';
  /**
   * 🔑 ΔΥΟ λίστες, γιατί απαντούν σε ΔΥΟ ερωτήσεις:
   * - `LIVE_FLOWS` = οι ροές με browser του **σημερινού** δέντρου — golden: νέα ροή με browser
   *   ⇒ προστίθεται ΕΔΩ συνειδητά (ADR-950 §8.19 πρόσθεσε το `contact-evidence-states-gate`, CHECK 3.117).
   * - `CALIBRATION_FLOWS` = οι ροές όπως ήταν στο **καρφωμένο** `bffd72ca` — ιστορικό, **δεν μετακινείται
   *   ΠΟΤΕ** μαζί με το δέντρο (ADR-790 §9.1: ο παρονομαστής δεν αλλάζει μαζί με τη θεραπεία).
   */
  const CALIBRATION_FLOWS = [
    'address-field-width-gate', 'camera-motion-gate', 'public-floorplan-pixels-gate',
    'public-reflow-gate', 'ui-contrast-ratchet',
  ];
  const LIVE_FLOWS = [
    'address-field-width-gate', 'camera-motion-gate', 'contact-evidence-states-gate',
    'public-floorplan-pixels-gate', 'public-reflow-gate', 'ui-contrast-ratchet',
  ];
  const REAL_LOCK = () => fs.readFileSync(path.join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8');
  const realFlow = (f) => fs.readFileSync(path.join(REPO_ROOT, `.github/workflows/${f}.yml`), 'utf8');
  const wf = (body) => `jobs:\n  t:\n    runs-on: ubuntu-latest\n${body}\n    steps:\n      - run: echo ok\n`;

  /** Κρίνει ΜΟΝΟ το κατάστιχο Η πάνω σε lockfile + αρχεία CI — ορθογώνιο στα Α-Ζ. */
  function judge(files, lockText = REAL_LOCK(), images) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onever-h-'));
    for (const [rel, text] of Object.entries({ 'pnpm-lock.yaml': lockText, ...files })) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    }
    const rows = [];
    ciImages.judgeCiImages(root, (state, id, detail) => rows.push({ state, id, detail }), images);
    return rows;
  }
  const statesOf = (rows) => rows.map((r) => r.state);

  it('Η1: το ΠΡΑΓΜΑΤΙΚΟ δέντρο — ΟΛΕΣ οι ροές με browser καρφωμένες στην έκδοση του lockfile, μηδέν παραβάσεις', () => {
    const { ledgers, rows } = sweep(REPO_ROOT);
    const tally = ledgers.ciImages.tally;
    expect(tally[S.CI_IMAGE_DRIFT] + tally[S.CI_IMAGE_UNPINNED] + tally[S.CI_IMAGE_AUTHORITY_BROKEN] + tally[S.CI_IMAGE_BYPASS]).toBe(0);
    const pinned = rows
      .filter((r) => r.state === S.CI_IMAGE_PINNED)
      .map((r) => r.id.replace(/^\.github\/workflows\/|\.yml:\d+$/g, ''));
    expect(pinned.sort()).toEqual(LIVE_FLOWS);
  });

  it('Η2: 🔴 ΒΑΘΜΟΝΟΜΗΣΗ — ετικέτα που έμεινε πίσω από το lockfile ⇒ version-drift, ΜΟΝΟ στη μεταλλαγμένη ροή', () => {
    const files = Object.fromEntries(LIVE_FLOWS.map((f) => [`.github/workflows/${f}.yml`, realFlow(f)]));
    const key = '.github/workflows/public-reflow-gate.yml';
    files[key] = replaceOnce(files[key], /playwright:v1\.57\.0-noble/, 'playwright:v1.56.1-noble');
    const rows = judge(files);
    expect(rows.filter((r) => r.state === S.CI_IMAGE_DRIFT).map((r) => r.id)).toEqual([
      expect.stringMatching(/^\.github\/workflows\/public-reflow-gate\.yml:\d+$/),
    ]);
    // Ο ΠΑΡΟΝΟΜΑΣΤΗΣ: όλες οι άλλες μένουν πράσινες.
    expect(statesOf(rows).filter((s) => s === S.CI_IMAGE_PINNED)).toHaveLength(LIVE_FLOWS.length - 1);
  });

  it('Η3: χωρίς ακριβή έκδοση ⇒ unpinned — σκέτο όνομα, latest, μισή έκδοση, σκέτη σύνοψη', () => {
    for (const ref of [IMAGE, `${IMAGE}:latest`, `${IMAGE}:v1.57-noble`, `${IMAGE}:next-noble`, `${IMAGE}@sha256:abc123`]) {
      const rows = judge({ '.github/workflows/x.yml': wf(`    container:\n      image: ${ref}`) });
      expect({ ref, states: statesOf(rows) }).toEqual({ ref, states: [S.CI_IMAGE_UNPINNED] });
    }
  });

  it('Η4: ο ΠΑΡΟΝΟΜΑΣΤΗΣ — σχόλιο δεν είναι εικόνα · άλλο προϊόν (/python) δεν είναι η ίδια εικόνα · σύνοψη μετά από σωστή ετικέτα περνά', () => {
    const body = [`    # παλιά: ${IMAGE}:v1.40.0-jammy`, `    container:\n      image: ${IMAGE}/python:v1.40.0-jammy`].join('\n');
    expect(judge({ '.github/workflows/x.yml': wf(body) })).toEqual([]);
    const digest = judge({ '.github/workflows/y.yml': wf(`    container:\n      image: ${IMAGE}:v1.57.0-noble@sha256:abc123`) });
    expect(statesOf(digest)).toEqual([S.CI_IMAGE_PINNED]);
  });

  it('Η5: `docker run` με την εικόνα ΚΡΙΝΕΤΑΙ ίδια με το `container.image`', () => {
    const rows = judge({ '.github/workflows/x.yml': wf(`      - run: docker run --rm ${IMAGE}:v1.50.0-noble npx playwright test`) });
    expect(statesOf(rows)).toEqual([S.CI_IMAGE_DRIFT]);
  });

  it('Η6: FAIL-CLOSED — lockfile με ΔΥΟ ή ΚΑΜΙΑ έκδοση του playwright-core ⇒ authority-broken (ποτέ σιωπηλό)', () => {
    const files = { '.github/workflows/x.yml': wf(`    container:\n      image: ${IMAGE}:v1.57.0-noble`) };
    const two = replaceOnce(REAL_LOCK(), /\n {2}playwright-core@1\.57\.0:\n/, '\n  playwright-core@1.57.0:\n\n  playwright-core@1.56.1:\n');
    const none = REAL_LOCK().split('playwright-core@').join('playwright-kore@');
    expect(none).not.toBe(REAL_LOCK()); // η μετάλλαξη ΕΓΙΝΕ
    for (const lock of [two, none]) expect(statesOf(judge(files, lock))).toEqual([S.CI_IMAGE_AUTHORITY_BROKEN]);
  });

  it('Η7: δήλωση εικόνας ΧΩΡΙΣ λόγο ⇒ authority-broken', () => {
    const images = { [IMAGE]: { ...ciImages.CI_IMAGES[IMAGE], reason: 'ok' } };
    const files = { '.github/workflows/x.yml': wf(`    container:\n      image: ${IMAGE}:v1.57.0-noble`) };
    expect(statesOf(judge(files, REAL_LOCK(), images))).toEqual([S.CI_IMAGE_AUTHORITY_BROKEN]);
  });

  it('Η8: η αυθεντία ΕΙΝΑΙ η έκδοση που εγκαθιστά η ρίζα — playwright-core == @playwright/test == playwright', () => {
    const root = lockfile.readLockfile(REPO_ROOT).importers['.'];
    const core = [...singletons.resolvedVersions(REPO_ROOT).get('playwright-core')];
    expect(core).toHaveLength(1);
    expect(lockfile.bareVersion(root['@playwright/test'].version)).toBe(core[0]);
    expect(lockfile.bareVersion(root.playwright.version)).toBe(core[0]);
  });

  it('Η10: 🔴 ΒΑΘΜΟΝΟΜΗΣΗ — οι 5 ροές όπως ήταν ΠΡΙΝ την εικόνα (καρφωμένο bffd72ca) ⇒ ΑΚΡΙΒΩΣ 5 bypass', () => {
    const PRE_IMAGE = 'bffd72ca';
    const files = Object.fromEntries(CALIBRATION_FLOWS.map((f) => [`.github/workflows/${f}.yml`, gitShow(PRE_IMAGE, `.github/workflows/${f}.yml`)]));
    const rows = judge(files);
    const bypass = rows.filter((r) => r.state === S.CI_IMAGE_BYPASS).map((r) => r.id.replace(/^\.github\/workflows\/|\.yml:\d+$/g, ''));
    expect(bypass.sort()).toEqual(CALIBRATION_FLOWS);
    expect(statesOf(rows).filter((s) => s !== S.CI_IMAGE_BYPASS)).toEqual([]);
  });

  it('Η11: ο ΠΑΡΟΝΟΜΑΣΤΗΣ του bypass — σχόλιο που ΑΝΑΦΕΡΕΙ το install δεν είναι εντολή · `npx playwright install` πιάνεται', () => {
    expect(judge({ '.github/workflows/x.yml': wf('    # παλιά: pnpm exec playwright install --with-deps chromium') })).toEqual([]);
    const rows = judge({ '.github/workflows/x.yml': wf('      - run: npx playwright install chromium') });
    expect(statesOf(rows)).toEqual([S.CI_IMAGE_BYPASS]);
  });

  it('Η9: η σκανδάλη — το κατάστιχο, ένα workflow και το lockfile ΞΥΠΝΟΥΝ την πύλη', () => {
    for (const f of [path.join('scripts', 'lib', 'one-version', 'ci-images.js'), '.github/workflows/x.yml', 'pnpm-lock.yaml']) {
      expect(cli.affects(f)).toBe(true);
    }
  });
});
