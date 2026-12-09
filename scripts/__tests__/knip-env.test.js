/**
 * Το περιβάλλον εκτέλεσης του knip — ΕΝΑ σημείο (`scripts/lib/knip/env.js`, 2026-12-08).
 *
 * Κ1  Windows ⇒ `KNIP_DISABLE_RAW_TRANSFER=1` (το 6 GiB `ArrayBuffer` του oxc-parser χρεώνεται
 *     στο όριο δέσμευσης και αποτυγχάνει υπό πίεση — https://knip.dev/reference/known-issues).
 * Κ2  Linux/macOS ⇒ η γρήγορη διαδρομή μένει (καμία μεταβλητή).
 * Κ3  Ρητή τιμή του ανθρώπου κερδίζει· το `process.env` του γονέα δεν μεταλλάσσεται.
 * Κ4  Το `readUnusedFiles` (CHECK 3.22) **παραδίδει** το περιβάλλον στο παιδί — εκτελείται, όχι grep.
 * Κ4β Το ΕΝΑ σημείο εκκίνησης (`lib/knip/run.js`) βάζει μόνο του το env· τοπικό knip, χωρίς shell/npx· το CLI
 *     `scripts/knip.js` περνά έξοδο και κωδικό εξόδου.
 * Κ5  ΚΑΜΙΑ κλήση του knip έξω από τον runner — scripts (.js/.mjs/.cjs, πίνακας ή string), package.json, workflows, hook·
 *     ο σαρωτής αποδεικνύει ότι ΒΛΕΠΕΙ κάθε μορφή (Κ5α) και οι καλούντες είναι κλειδωμένοι (Κ5γ).
 * Κ6  Το εγκατεστημένο knip **αναγνωρίζει** τη μεταβλητή (≥ 6.20.0) — υποβάθμιση ⇒ κόκκινο, όχι σιωπηλή αναποτελεσματικότητα.
 * Κ7  Το εγκατεστημένο knip **ΔΕΝ** εξαρτάται από `globster` (knip ≥ 6.50.0): στα Windows το globster 1.0.1 επιστρέφει
 *     0 αρχεία για ΚΑΘΕ μοτίβο που ξεκινά με διπλό αστερίσκο και κάθετο ⇒ τα jest tests παύουν να είναι σημεία εισόδου ⇒ 43 ψευδώς «νεκρά»
 *     αρχεία (μετρημένο 2026-12-08). Όταν διορθωθεί upstream: αναβάθμιση + επαλήθευση ότι το knip βρίσκει ΜΟΝΟ τη baseline.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { knipEnv, DISABLE_RAW_TRANSFER_VAR } = require('../lib/knip/env');
const { spawnSync } = require('node:child_process');
const { readUnusedFiles } = require('../lib/knip/file-scope');
const { knipInvocation, spawnKnipInvocation } = require('../lib/knip/run');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPTS = path.join(ROOT, 'scripts');

describe('knipEnv — Κ1-Κ3', () => {
  it('Κ1: στα Windows κλείνει το raw transfer', () => {
    expect(knipEnv({ platform: 'win32', baseEnv: { PATH: 'x' } })).toEqual({ PATH: 'x', [DISABLE_RAW_TRANSFER_VAR]: '1' });
  });

  it.each(['linux', 'darwin'])('Κ2: στο %s η γρήγορη διαδρομή μένει', (platform) => {
    expect(knipEnv({ platform, baseEnv: { PATH: 'x' } })).toEqual({ PATH: 'x' });
  });

  it('Κ3: ρητή τιμή κερδίζει και ο γονέας δεν μεταλλάσσεται', () => {
    const baseEnv = { [DISABLE_RAW_TRANSFER_VAR]: '0' };
    expect(knipEnv({ platform: 'win32', baseEnv })[DISABLE_RAW_TRANSFER_VAR]).toBe('0');
    const parent = { PATH: 'x' };
    knipEnv({ platform: 'win32', baseEnv: parent });
    expect(parent).toEqual({ PATH: 'x' });
  });
});

describe('readUnusedFiles — Κ4', () => {
  let dir;
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-env-')); });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('το παιδί βλέπει το περιβάλλον του knipEnv', () => {
    const file = path.join(dir, 'echo-env.js');
    fs.writeFileSync(file, [
      `const v = process.env.${DISABLE_RAW_TRANSFER_VAR} ?? 'unset';`,
      "process.stdout.write(JSON.stringify({ issues: [{ file: 'env=' + v, files: [{}] }] }));",
    ].join('\n'), 'utf8');
    const invocation = { command: process.execPath, args: [file], shell: false };
    expect(readUnusedFiles(dir, { invocation, env: knipEnv({ platform: 'win32', baseEnv: {} }) })).toEqual(['env=1']);
    expect(readUnusedFiles(dir, { invocation, env: knipEnv({ platform: 'linux', baseEnv: {} }) })).toEqual(['env=unset']);
  });
});

describe('Κ4β — το ΕΝΑ σημείο εκκίνησης (`lib/knip/run`) βάζει μόνο του το περιβάλλον', () => {
  let dir;
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-run-')); });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('χωρίς ρητό env, το παιδί λαμβάνει το knipEnv() της πλατφόρμας', () => {
    const file = path.join(dir, 'echo.js');
    fs.writeFileSync(file, `process.stdout.write(process.env.${DISABLE_RAW_TRANSFER_VAR} ?? 'unset');`, 'utf8');
    const expected = knipEnv()[DISABLE_RAW_TRANSFER_VAR] ?? 'unset';
    expect(spawnKnipInvocation({ command: process.execPath, args: [file] }, { cwd: dir }).stdout).toBe(expected);
  });

  it('η κλήση είναι το ΤΟΠΙΚΟ knip, χωρίς shell και χωρίς npx', () => {
    const invocation = knipInvocation(['--version']);
    expect(invocation.command).toBe(process.execPath);
    expect(fs.realpathSync(invocation.args[0])).toBe(fs.realpathSync(path.join(ROOT, 'node_modules', 'knip', 'bin', 'knip.js')));
  });

  it('το CLI `scripts/knip.js` τρέχει το καρφωμένο knip και περνά τον κωδικό εξόδου', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'knip', 'package.json'), 'utf8'));
    const ok = spawnSync(process.execPath, [path.join(SCRIPTS, 'knip.js'), '--version'], { cwd: ROOT, encoding: 'utf8' });
    expect({ status: ok.status, out: ok.stdout.trim() }).toEqual({ status: 0, out: manifest.version });
    const bad = spawnSync(process.execPath, [path.join(SCRIPTS, 'knip.js'), '--no-such-flag-xyz'], { cwd: ROOT, encoding: 'utf8' });
    expect(bad.status).not.toBe(0);
  });
});

/**
 * Κ5 — κανείς δεν ξεκινά το knip παρακάμπτοντας το ένα σημείο. Ο σαρωτής κοιτά ΟΛΕΣ τις πόρτες: τα `scripts/**`
 * (`.js` · `.mjs` · `.cjs`, σε μορφή πίνακα ΚΑΙ ενιαίου string), τις εντολές του `package.json`, τις γραμμές `run:` των
 * workflows και τον hook. (Ο παλιός Κ5 έβλεπε μόνο `.js` και μόνο τη μορφή `('npx', ['knip' …])` ⇒ το
 * `check-dead-types.mjs` με `execSync('npx knip …')` περνούσε αόρατο.)
 */
const RUNNER = 'scripts/lib/knip/run.js';

/** Το knip σε θέση ΕΝΤΟΛΗΣ shell (αρχή · `$(` · `&&` · `||` · `;` · `|`), γυμνό ή μέσω npx/pnpm/yarn/bunx. */
const SHELL_KNIP = /(?:^|\$\(|&&|\|\||;|\|)\s*(?:npx\s+|pnpm\s+(?:exec\s+|dlx\s+)?|yarn\s+|bunx\s+)?knip(?=\s|$|\))/m;
/** Το knip μέσα σε κώδικα JS: string-εντολή, πίνακας ορισμάτων με πρώτο το `knip`, ή το εκτελέσιμό του. */
const JS_KNIP = [
  /['"`]\s*(?:npx|pnpm(?:\s+exec|\s+dlx)?|yarn|bunx)\s+knip\b/,
  /\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\(\s*['"`]knip\b/,
  /\[\s*['"`]knip['"`]/,
  /knip\/bin\/knip/,
  /require\.resolve\(\s*['"`]knip(?:\/[^'"`]*)?['"`]/,
];

function stripJsComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).filter((line) => !line.trim().startsWith('//')).join('\n');
}

const jsInvokesKnip = (source) => JS_KNIP.some((pattern) => pattern.test(stripJsComments(source)));

const shellInvokesKnip = (script) => script.split(/\r?\n/)
  .map((line) => line.replace(/^\s*#.*$/, '').replace(/\s#\s.*$/, ''))
  .some((line) => SHELL_KNIP.test(line));

/** Οι εντολές των βημάτων `run:` ενός workflow (μονογραμμικές και μπλοκ `|`/`>`). */
function workflowRunCommands(yaml) {
  const lines = yaml.split(/\r?\n/);
  const commands = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^(\s*)(?:-\s+)?run:\s*(.*)$/.exec(lines[i]);
    if (!match) continue;
    if (!/^[|>][-+]?\s*$/.test(match[2])) { commands.push(match[2]); continue; }
    const indent = match[1].length;
    for (i += 1; i < lines.length && (lines[i].trim() === '' || lines[i].search(/\S/) > indent); i += 1) commands.push(lines[i]);
    i -= 1;
  }
  return commands.join('\n');
}

function scriptFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' || entry.name === 'node_modules' ? [] : scriptFiles(full);
    return /\.(?:c|m)?js$/.test(entry.name) ? [full] : [];
  });
}

const rel = (file) => path.relative(ROOT, file).replace(/\\/g, '/');

describe('Κ5 — ΚΑΜΙΑ κλήση του knip έξω από το `lib/knip/run.js`', () => {
  it('Κ5α — ο σαρωτής ΒΛΕΠΕΙ κάθε μορφή (αλλιώς το «0 παραβάτες» δεν σημαίνει τίποτα)', () => {
    expect(jsInvokesKnip("execSync('npx knip --include types --reporter json')")).toBe(true);
    expect(jsInvokesKnip("spawnSync('npx', ['knip', '--reporter', 'json'], { shell: true })")).toBe(true);
    expect(jsInvokesKnip("spawn('knip', ['--reporter', 'json'])")).toBe(true);
    expect(jsInvokesKnip("require.resolve('knip/bin/knip.js')")).toBe(true);
    expect(jsInvokesKnip("throw new Error(`knip produced no JSON output`);")).toBe(false);
    expect(jsInvokesKnip("// execSync('npx knip')\nconst x = 1;")).toBe(false);
    expect(jsInvokesKnip("const { runKnip } = require('./lib/knip/run'); runKnip(['--reporter', 'json']);")).toBe(false);
    expect(shellInvokesKnip('knip --reporter compact')).toBe(true);
    expect(shellInvokesKnip('pnpm exec knip --dependencies && echo ok')).toBe(true);
    expect(shellInvokesKnip('OUT=$(npx knip --reporter json)')).toBe(true);
    expect(shellInvokesKnip('node scripts/knip.js --reporter compact')).toBe(false);
    expect(shellInvokesKnip('echo "CHECK 3.22: knip crashed"')).toBe(false);
    expect(shellInvokesKnip('# runs npx knip on CI')).toBe(false);
    expect(workflowRunCommands('name: knip ratchet\n      - run: npx knip\n')).toBe('npx knip');
    expect(workflowRunCommands('      - name: x\n        run: |\n          set -e\n          knip --x\n      - name: y\n')).toBe('          set -e\n          knip --x');
  });

  it('Κ5β — scripts/** (.js · .mjs · .cjs): το knip το ονομάζει ΜΟΝΟ ο runner', () => {
    const files = scriptFiles(SCRIPTS);
    expect(files.length).toBeGreaterThan(100);
    const offenders = files.map(rel).filter((file) => file !== RUNNER)
      .filter((file) => jsInvokesKnip(fs.readFileSync(path.join(ROOT, file), 'utf8')));
    expect(offenders).toEqual([]);
    expect(jsInvokesKnip(fs.readFileSync(path.join(ROOT, RUNNER), 'utf8'))).toBe(true);
  });

  it('Κ5γ — οι καλούντες του runner είναι οι γνωστοί (ο σαρωτής δεν «περνά» επειδή δεν βρήκε τίποτα)', () => {
    const runnerPath = path.join(ROOT, RUNNER);
    const requiresRunner = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)]
      .some(([, spec]) => [spec, `${spec}.js`].some((candidate) => path.resolve(path.dirname(file), candidate) === runnerPath));
    const users = scriptFiles(SCRIPTS).filter((file) => rel(file) !== RUNNER && requiresRunner(file)).map(rel);
    expect(users.sort()).toEqual([
      'scripts/check-knip-deps-ratchet.js', 'scripts/delete-deadcode.js', 'scripts/knip.js', 'scripts/lib/knip/file-scope.js',
    ]);
    // Ο runner είναι ο μόνος που καλεί spawnSync για το knip — και περνά ΠΑΝΤΑ env, ΠΟΤΕ shell.
    expect(fs.readFileSync(path.join(ROOT, RUNNER), 'utf8')).toMatch(/env = knipEnv\(\)[\s\S]*spawnSync\([^;]*\benv\b[^;]*shell: false/);
  });

  it('Κ5δ — package.json: καμία εντολή δεν καλεί το knip απευθείας· οι deadcode:audit* περνούν από το CLI', () => {
    const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const offenders = Object.entries(scripts).filter(([, command]) => shellInvokesKnip(command)).map(([name]) => name);
    expect(offenders).toEqual([]);
    const audits = Object.entries(scripts).filter(([name]) => name.startsWith('deadcode:audit'));
    expect(audits.length).toBe(4);
    for (const [name, command] of audits) expect({ name, viaRunner: command.startsWith('node scripts/knip.js ') }).toEqual({ name, viaRunner: true });
  });

  it('Κ5ε — workflows (`run:`) και hook: καμία απευθείας κλήση του knip', () => {
    const workflowDir = path.join(ROOT, '.github', 'workflows');
    const workflows = fs.readdirSync(workflowDir).filter((name) => /\.ya?ml$/.test(name));
    expect(workflows.length).toBeGreaterThan(10);
    const offenders = workflows.filter((name) => shellInvokesKnip(workflowRunCommands(fs.readFileSync(path.join(workflowDir, name), 'utf8'))));
    const hook = fs.readFileSync(path.join(SCRIPTS, 'git-hooks', 'pre-commit'), 'utf8');
    if (shellInvokesKnip(hook)) offenders.push('scripts/git-hooks/pre-commit');
    expect(offenders).toEqual([]);
  });
});

describe('Κ6 — το εγκατεστημένο knip αναγνωρίζει τη μεταβλητή', () => {
  it(`το dist του knip διαβάζει το ${DISABLE_RAW_TRANSFER_VAR}`, () => {
    const dist = path.join(ROOT, 'node_modules', 'knip', 'dist', 'typescript', 'ast-nodes.js');
    expect(fs.readFileSync(dist, 'utf8')).toContain(`process.env.${DISABLE_RAW_TRANSFER_VAR}`);
  });
});

describe('Κ7 — όχι knip με globster (σφάλμα `**/` στα Windows)', () => {
  it('το εγκατεστημένο knip δεν δηλώνει εξάρτηση globster', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'knip', 'package.json'), 'utf8'));
    expect(Object.keys(manifest.dependencies ?? {})).not.toContain('globster');
  });
});
