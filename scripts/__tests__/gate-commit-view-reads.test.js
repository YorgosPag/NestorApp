/**
 * @jest-environment node
 *
 * CHECK 3.107 / ADR-924 §8.13 — οι αναγνώσεις ΕΚΤΟΣ εισόδου: η αυθεντία περιβάλλοντος και ο μετρητής AST.
 *
 *   Α1–Α15 `scripts/lib/environment-read.js`: η διαδρομή είναι ΠΡΑΓΜΑΤΙ εκτός όψης commit, αλλιώς ρίχνει
 *          (και η ίδια η ρίζα, σε κάθε γραφή της· και ρίζα που δεν είναι git repo ⇒ έξω, κάθε άλλη αποτυχία git ⇒ ρίχνει·
 *          `..cache` είναι μέσα, όχι έξω· σχετική διαδρομή = ως προς τη ρίζα, και στην ταξινόμηση και στην ανάγνωση).
 *          Ψεύτικο `git` (καταγράφει κλήσεις) ⇒ κάθε κλάδος του ταξινομητή απομονωμένα.
 *   ΑΓ1–ΑΓ3 ίδια αυθεντία πάνω σε ΠΡΑΓΜΑΤΙΚΟ git: η σημασιολογία του `check-ignore` (tracked ⇒ ΔΕΝ αναφέρεται) δεν
 *          υποτίθεται, μετριέται· και κατάλογος εκτός git ⇒ έξω από το repo, κάθε άλλη αποτυχία του git ⇒ ρίχνει.
 *   ΑΓ4–ΑΓ7 ταξινομείται ο ΣΤΟΧΟΣ (ADR-924 §8.13): junction προς tracked ⇒ ρίχνει · ρίζα μέσω junction ⇒ ίδια κρίση ·
 *          αποτυχία `realpath` εκτός «δεν υπάρχει» ⇒ ρίχνει · ανύπαρκτη διαδρομή κάτω από junction ⇒ λύνεται ο πρόγονος.
 *   Α8/Α15/ΑΓ8 (ADR-924 §8.14) κάτω από ΓΝΩΣΤΟ αγνοημένο πρόγονο ⇒ καμία νέα κλήση git (1.000 διαδρομές ⇒ 1 `check-ignore`),
 *          και η μνήμη ΔΕΝ αλλάζει την κρίση: κοινός αναγνώστης === φρέσκος === `git status --ignored`, μαζί με `!`.
 *   Μ1–Μ4  `scripts/lib/gate-commit-view/fs-read-sites.js`: πίνακας μορφών (ψευδώνυμο · DI · ενσωματωμένο `require` σε
 *          παρένθεση · `fs.promises` · `fs/promises` · μετονομασία · σκίαση ⇒ 0 · σχόλιο ⇒ 0).
 *   Ζ1–Ζ2  το ζωντανό δέντρο: τα σημεία που το regex έχανε, και οι αυθεντίες δηλωμένες ονομαστικά. Το «0 ωμά» των
 *          καλούντων ΔΕΝ ζει πια εδώ ως χειρόγραφη λίστα: το κρίνει το Ζ3 του `gate-commit-view.test.js` σε ΟΛΗ την κλειστότητα.
 *
 * 🔴 Το περιστατικό: 8 ωμές αναγνώσεις περιβάλλοντος (μνήμη · έκδοση πακέτου · κατάστιχο στο `.git`) ανέβαζαν τη baseline,
 *    ενώ το μήνυμα της πύλης έλεγε «δήλωσε ανάγνωση περιβάλλοντος». Και το regex μετρούσε 0 εκεί όπου ζούσαν 9 αναγνώσεις.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  ENVIRONMENT_KINDS, PLACEMENT, EnvironmentPathError, NotARepositoryError, createEnvironmentReader,
} = require('../lib/environment-read');
const { findFsReadSites, countFsReadSites } = require('../lib/gate-commit-view/fs-read-sites');
const { READ_AUTHORITIES, countRawReads } = require('../lib/gate-commit-view/raw-reads');

const ROOT = path.resolve(__dirname, '..', '..');
const { SPEED_ONLY, KEYED } = ENVIRONMENT_KINDS;

let tmp;
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'env-read-')); });
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

function write(root, rel, text) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text, 'utf8');
}

/**
 * Ψεύτικο git: `ignored` = σχετικές διαδρομές που ταιριάζουν σε κανόνα αγνόησης ΚΑΙ δεν είναι tracked (όπως το
 * πραγματικό `check-ignore`) · `tracked` = ό,τι επιστρέφει το `ls-files`. Καταγράφει κάθε κλήση.
 */
function fakeGit({ ignored = [], tracked = [] } = {}) {
  const calls = [];
  const git = (root, args, input) => {
    calls.push(args[0]);
    if (args[0] === 'rev-parse') return { status: 0, stdout: `${path.join(root, '.git')}\n.git\n` };
    if (args[0] === 'check-ignore') {
      const hits = input.split('\0').filter(p => p && ignored.includes(p));
      return { status: hits.length ? 0 : 1, stdout: hits.map(p => `${p}\0`).join('') };
    }
    if (args[0] === 'ls-files') {
      const dir = args[args.length - 1];
      return { status: 0, stdout: tracked.filter(f => f.startsWith(`${dir}/`)).map(f => `${f}\0`).join('') };
    }
    throw new Error(`απρόσμενη κλήση git ${args.join(' ')}`);
  };
  return { git, calls };
}

const readerOf = (spec) => {
  const { git, calls } = fakeGit(spec);
  return { reader: createEnvironmentReader({ root: tmp, git }), calls };
};

describe('Α — η αυθεντία περιβάλλοντος (ψεύτικο git)', () => {
  test('Α1 — αγνοημένο ΚΑΙ μη παρακολουθούμενο ⇒ διαβάζεται', () => {
    write(tmp, 'node_modules/.cache/x.json', '{"a":1}');
    const { reader } = readerOf({ ignored: ['node_modules'] });
    expect(reader.classify(path.join(tmp, 'node_modules/.cache/x.json'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
    expect(reader.readEnvironmentText(path.join(tmp, 'node_modules/.cache/x.json'), SPEED_ONLY)).toBe('{"a":1}');
  });

  test('Α2 — tracked (ή untracked χωρίς κανόνα αγνόησης) ⇒ ΡΙΧΝΕΙ, με το όνομα, πριν διαβάσει', () => {
    write(tmp, 'package.json', '{}');
    write(tmp, 'scratch.txt', 'x');
    write(tmp, 'src/a.ts', 'a');
    const reads = [];
    const spyFs = { ...fs, readFileSync: (...a) => { reads.push(a[0]); return fs.readFileSync(...a); } };
    const reader = createEnvironmentReader({ root: tmp, git: fakeGit().git, fs: spyFs });
    expect(() => reader.readEnvironmentText(path.join(tmp, 'package.json'), KEYED)).toThrow(EnvironmentPathError);
    expect(() => reader.readEnvironmentText(path.join(tmp, 'package.json'), KEYED)).toThrow(/package\.json.*ΟΨΗ ΤΟΥ COMMIT/);
    expect(() => reader.statEnvironment(path.join(tmp, 'scratch.txt'), SPEED_ONLY)).toThrow(EnvironmentPathError);
    expect(() => reader.listEnvironmentDir(path.join(tmp, 'src'), SPEED_ONLY)).toThrow(EnvironmentPathError);
    expect(reads).toEqual([]);
  });

  test('Α3 — μέσα στο git dir ⇒ επιτρέπεται, χωρίς ερώτηση `check-ignore`', () => {
    write(tmp, '.git/precommit-timing/log.jsonl', 'L');
    const { reader, calls } = readerOf();
    expect(reader.readEnvironmentText(path.join(tmp, '.git/precommit-timing/log.jsonl'), SPEED_ONLY)).toBe('L');
    expect(calls).toEqual(['rev-parse']);
  });

  test('Α4 — έξω από τη ρίζα ⇒ επιτρέπεται, χωρίς ΚΑΜΙΑ κλήση git', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'env-out-'));
    try {
      write(outside, 'v.json', 'V');
      const { reader, calls } = readerOf();
      expect(reader.classify(path.join(outside, 'v.json'))).toBe(PLACEMENT.OUTSIDE_REPO);
      expect(reader.readEnvironmentText(path.join(outside, 'v.json'), KEYED)).toBe('V');
      expect(calls).toEqual([]);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  test('Α5 — tracked αρχείο ΜΕΣΑ σε αγνοημένο φάκελο ⇒ ρίχνει· το διπλανό untracked ⇒ διαβάζεται', () => {
    write(tmp, 'vendor/kept.js', 'K');
    write(tmp, 'vendor/local.js', 'L');
    const { reader } = readerOf({ ignored: ['vendor'], tracked: ['vendor/kept.js'] });
    expect(() => reader.readEnvironmentText(path.join(tmp, 'vendor/kept.js'), SPEED_ONLY)).toThrow(/vendor\/kept\.js/);
    expect(reader.readEnvironmentText(path.join(tmp, 'vendor/local.js'), SPEED_ONLY)).toBe('L');
  });

  test('Α6 — άγνωστη ή απούσα κατηγορία ⇒ ρίχνει πριν από κάθε κλήση git', () => {
    const { reader, calls } = readerOf({ ignored: ['node_modules'] });
    const abs = path.join(tmp, 'node_modules/x.json');
    expect(() => reader.readEnvironmentText(abs, 'cache')).toThrow(/άγνωστη κατηγορία «cache»/);
    expect(() => reader.statEnvironment(abs)).toThrow(EnvironmentPathError);
    expect(calls).toEqual([]);
  });

  test('Α7 — λείπει ⇒ `null` / `null` / `[]` (καμία ανάγκη για `try` γύρω από την κλήση)', () => {
    const { reader } = readerOf({ ignored: ['node_modules'] });
    const abs = path.join(tmp, 'node_modules/.cache/none');
    expect(reader.readEnvironmentText(abs, SPEED_ONLY)).toBeNull();
    expect(reader.statEnvironment(abs, SPEED_ONLY)).toBeNull();
    expect(reader.listEnvironmentDir(abs, SPEED_ONLY)).toEqual([]);
  });

  test('Α8 — μνήμη ανά ρίζα: κάτω από ΓΝΩΣΤΟ αγνοημένο πρόγονο ⇒ καμία νέα κλήση git· κάτω από άγνωστο ⇒ ΕΝΑ `check-ignore`', () => {
    const { reader, calls } = readerOf({ ignored: ['node_modules'] });
    expect(reader.classify(path.join(tmp, 'node_modules/a/package.json'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
    const before = calls.length;
    expect(reader.classify(path.join(tmp, 'node_modules/a/package.json'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
    expect(reader.classify(path.join(tmp, 'node_modules/a/index.js'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
    expect(reader.classify(path.join(tmp, 'node_modules/b/deep/LICENSE'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
    expect(calls.slice(before)).toEqual([]);
    expect(reader.classify(path.join(tmp, 'src/a.ts'))).toBe(PLACEMENT.COMMIT_VIEW);
    expect(calls.slice(before)).toEqual(['check-ignore']);
  });

  test('Α9 — άλλη αποτυχία του git ⇒ ρίχνει (fail-closed, ποτέ «έξω από το repo»)', () => {
    const git = () => { throw new Error('git rev-parse απέτυχε (129): usage'); };
    const reader = createEnvironmentReader({ root: tmp, git });
    expect(() => reader.classify(path.join(tmp, 'node_modules/x'))).toThrow(/απέτυχε \(129\)/);
  });

  test('Α10 — ρίζα που ΔΕΝ είναι git repo (`NotARepositoryError`) ⇒ έξω από το repo, χωρίς άλλη κλήση git', () => {
    const calls = [];
    const git = (root, args) => { calls.push(args[0]); throw new NotARepositoryError(root); };
    const reader = createEnvironmentReader({ root: tmp, git });
    expect(reader.classify(path.join(tmp, 'node_modules/.cache/x'))).toBe(PLACEMENT.OUTSIDE_REPO);
    expect(reader.classify(path.join(tmp, 'src/a.ts'))).toBe(PLACEMENT.OUTSIDE_REPO);
    expect(calls).toEqual(['rev-parse']);
  });

  /** Η ρίζα γραμμένη όπως μπορεί να φτάσει: αυτούσια · με τελική κάθετο · (Windows) με άλλα κεφαλαία στο γράμμα δίσκου. */
  const rootSpellings = () => [tmp, `${tmp}${path.sep}`, ...(process.platform === 'win32'
    ? [tmp.replace(/^[a-z]:/i, d => d.toLowerCase()), tmp.replace(/^[a-z]:/i, d => d.toUpperCase())] : [])];

  test('Α11 — η ΙΔΙΑ η ρίζα ανήκει στο commit: σε κάθε γραφή της ⇒ ρίχνει, ποτέ «έξω από το repo»', () => {
    const { reader } = readerOf({ ignored: ['node_modules'] });
    for (const spelling of rootSpellings()) {
      expect({ spelling, placement: reader.classify(spelling) }).toEqual({ spelling, placement: PLACEMENT.COMMIT_VIEW });
      expect(() => reader.listEnvironmentDir(spelling, SPEED_ONLY)).toThrow(EnvironmentPathError);
    }
  });

  test('Α12 — διαδρομή μέσα στη ρίζα, με άλλη γραφή της ρίζας ⇒ ίδια ταξινόμηση', () => {
    const { reader } = readerOf({ ignored: ['node_modules'] });
    for (const spelling of rootSpellings()) {
      expect(reader.classify(path.join(spelling, 'node_modules', '.cache', 'x'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
      expect(reader.classify(path.join(spelling, 'package.json'))).toBe(PLACEMENT.COMMIT_VIEW);
    }
  });

  test('Α13 — φάκελος που ΑΡΧΙΖΕΙ με `..` (`..cache`) είναι ΜΕΣΑ: στη ρίζα ⇒ κρίνεται· στο git dir ⇒ git dir', () => {
    write(tmp, '..cache/x.json', 'X');
    write(tmp, '.git/..hooks/h', 'H');
    const { reader, calls } = readerOf();
    expect(reader.classify(path.join(tmp, '..cache/x.json'))).toBe(PLACEMENT.COMMIT_VIEW);
    expect(() => reader.readEnvironmentText(path.join(tmp, '..cache/x.json'), SPEED_ONLY)).toThrow(/\.\.cache\/x\.json/);
    expect(reader.readEnvironmentText(path.join(tmp, '.git/..hooks/h'), SPEED_ONLY)).toBe('H');
    expect(calls).toContain('check-ignore');
    // Το ΠΡΑΓΜΑΤΙΚΟ `..` μένει έξω.
    expect(reader.classify(path.join(tmp, '..', 'elsewhere.json'))).toBe(PLACEMENT.OUTSIDE_REPO);
  });

  test('Α14 — σχετική διαδρομή: ταξινομείται ΚΑΙ διαβάζεται ως προς τη ΡΙΖΑ, ποτέ ως προς το `cwd`', () => {
    write(tmp, 'node_modules/.cache/x.json', 'ROOT');
    const reads = [];
    const spyFs = { ...fs, readFileSync: (f, ...rest) => { reads.push(f); return fs.readFileSync(f, ...rest); } };
    const reader = createEnvironmentReader({ root: tmp, git: fakeGit({ ignored: ['node_modules'] }).git, fs: spyFs });
    const rel = path.join('node_modules', '.cache', 'x.json');
    expect(process.cwd()).not.toBe(tmp);
    expect(reader.readEnvironmentText(rel, SPEED_ONLY)).toBe('ROOT');
    expect(reads).toEqual([path.join(tmp, rel)]);
    expect(reader.listEnvironmentDir(path.join('node_modules', '.cache'), SPEED_ONLY)).toEqual(['x.json']);
    expect(reader.statEnvironment(rel, SPEED_ONLY)).not.toBeNull();
  });

  test('Α15 — κλίμακα (CHECK 3.84: ~2.000 κείμενα πακέτων): 1.000 διαδρομές κάτω από `node_modules` ⇒ 1 `check-ignore` + 1 `ls-files`', () => {
    // Το ψεύτικο git αναφέρει τον φάκελο ως αγνοημένο ΕΠΙΤΗΔΕΣ, ενώ έχει tracked αρχείο (το αληθινό git δεν το κάνει, §8.14):
    // έτσι ασκείται το `ls-files` του προγόνου — η κρίση «tracked ⇒ commit» δεν στηρίζεται στο `check-ignore`.
    const { reader, calls } = readerOf({ ignored: ['node_modules'], tracked: ['node_modules/.pnpm/p7/node_modules/p7/LICENSE'] });
    const placements = new Set();
    for (let i = 0; i < 500; i += 1) {
      for (const name of ['LICENSE', 'NOTICE']) {
        placements.add(reader.classify(path.join(tmp, `node_modules/.pnpm/p${i}/node_modules/p${i}/${name}`)));
      }
    }
    expect([...placements].sort()).toEqual([PLACEMENT.COMMIT_VIEW, PLACEMENT.IGNORED_UNTRACKED].sort());
    expect(reader.classify(path.join(tmp, 'node_modules/.pnpm/p7/node_modules/p7/LICENSE'))).toBe(PLACEMENT.COMMIT_VIEW);
    expect(calls.filter(c => c === 'check-ignore')).toHaveLength(1);
    expect(calls.filter(c => c === 'ls-files')).toHaveLength(1);
  });
});

describe('ΑΓ — η ίδια αυθεντία πάνω σε ΠΡΑΓΜΑΤΙΚΟ git', () => {
  const git = (...args) => spawnSync('git', ['-C', tmp, ...args], { encoding: 'utf8' });

  test('ΑΓ1 — `.env.*` αγνοείται, το tracked `.env.example` ανήκει στο commit· `node_modules` αγνοείται', () => {
    git('init', '-q');
    write(tmp, '.gitignore', '.env.*\nnode_modules/\n');
    write(tmp, '.env.example', 'E');
    write(tmp, '.env.local', 'L');
    write(tmp, 'node_modules/p/package.json', '{"version":"1.0.0"}');
    git('add', '.gitignore');
    git('add', '-f', '.env.example');
    const reader = createEnvironmentReader({ root: tmp });
    expect(reader.classify(path.join(tmp, '.env.example'))).toBe(PLACEMENT.COMMIT_VIEW);
    expect(reader.classify(path.join(tmp, '.env.local'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
    expect(reader.readEnvironmentText(path.join(tmp, 'node_modules/p/package.json'), KEYED)).toBe('{"version":"1.0.0"}');
  });

  test('ΑΓ2 — tracked αρχείο μέσα στο αγνοημένο `node_modules` (add -f) ⇒ ρίχνει', () => {
    git('init', '-q');
    write(tmp, '.gitignore', 'node_modules/\n');
    write(tmp, 'node_modules/w/package.json', '{}');
    git('add', '.gitignore');
    git('add', '-f', 'node_modules/w/package.json');
    const reader = createEnvironmentReader({ root: tmp });
    expect(() => reader.readEnvironmentText(path.join(tmp, 'node_modules/w/package.json'), KEYED))
      .toThrow(EnvironmentPathError);
  });

  test('ΑΓ3 — ρίζα που ΔΕΝ είναι git repo (στιγμιότυπο ευρετηρίου) ⇒ έξω από το repo, όχι σφάλμα', () => {
    expect(git('rev-parse', '--git-dir').status).not.toBe(0);
    write(tmp, 'node_modules/.cache/x.json', 'X');
    const reader = createEnvironmentReader({ root: tmp });
    expect(reader.classify(path.join(tmp, 'node_modules/.cache/x.json'))).toBe(PLACEMENT.OUTSIDE_REPO);
    expect(reader.readEnvironmentText(path.join(tmp, 'node_modules/.cache/x.json'), SPEED_ONLY)).toBe('X');
  });

  /** repo με tracked `packages/core/LICENSE`, αγνοημένο `node_modules`, και junction `node_modules/@x/core → packages/core`. */
  function seedJunctionRepo() {
    git('init', '-q');
    write(tmp, '.gitignore', 'node_modules/\n');
    write(tmp, 'packages/core/LICENSE', 'TRACKED');
    write(tmp, 'node_modules/a/LICENSE', 'REAL');
    git('add', '.gitignore', 'packages/core/LICENSE');
    fs.mkdirSync(path.join(tmp, 'node_modules', '@x'), { recursive: true });
    fs.symlinkSync(path.join(tmp, 'packages', 'core'), path.join(tmp, 'node_modules', '@x', 'core'), 'junction');
  }

  test('ΑΓ4 — junction μέσα στο αγνοημένο `node_modules` προς tracked φάκελο ⇒ ρίχνει (ταξινομείται ο ΣΤΟΧΟΣ)', () => {
    seedJunctionRepo();
    const reader = createEnvironmentReader({ root: tmp });
    expect(() => reader.readEnvironmentText(path.join(tmp, 'node_modules/@x/core/LICENSE'), KEYED))
      .toThrow(EnvironmentPathError);
    // αντιπαράδειγμα: πραγματικός φάκελος στο ίδιο `node_modules` ⇒ περιβάλλον, διαβάζεται
    expect(reader.readEnvironmentText(path.join(tmp, 'node_modules/a/LICENSE'), KEYED)).toBe('REAL');
  });

  test('ΑΓ5 — η ΡΙΖΑ δίνεται μέσω junction: το tracked αρχείο ανήκει στο commit, όχι «έξω από το repo»', () => {
    seedJunctionRepo();
    const link = `${tmp}-link`;
    fs.symlinkSync(tmp, link, 'junction');
    try {
      const reader = createEnvironmentReader({ root: link });
      expect(reader.classify(path.join(link, 'packages/core/LICENSE'))).toBe(PLACEMENT.COMMIT_VIEW);
      expect(() => reader.readEnvironmentText(path.join(link, 'packages/core/LICENSE'), KEYED)).toThrow(EnvironmentPathError);
      expect(reader.readEnvironmentText(path.join(link, 'node_modules/a/LICENSE'), KEYED)).toBe('REAL');
    } finally {
      fs.rmdirSync(link);   // junction: σβήνεται ο ΣΥΝΔΕΣΜΟΣ, ποτέ ο στόχος (rmSync δεν είναι εγγυημένο σε junction)
    }
  });

  test('ΑΓ6 — `realpath` αποτυγχάνει για ΑΛΛΟ λόγο (EACCES) ⇒ ρίχνει, ποτέ σιωπηλή λεξική ταξινόμηση', () => {
    const denied = Object.assign(() => { throw new Error('δεν καλείται'); }, {
      native: () => { const e = new Error('EACCES: permission denied'); e.code = 'EACCES'; throw e; },
    });
    const reader = createEnvironmentReader({ root: tmp, git: fakeGit({ ignored: ['node_modules'] }).git,
      fs: { ...fs, realpathSync: denied } });
    expect(() => reader.classify(path.join(tmp, 'node_modules/a/LICENSE'))).toThrow(/EACCES/);
  });

  test('ΑΓ7 — διαδρομή που ΔΕΝ υπάρχει κάτω από junction ⇒ λύνεται ο πρόγονος· ανήκει στο commit, δεν «αγνοείται»', () => {
    seedJunctionRepo();
    const reader = createEnvironmentReader({ root: tmp });
    expect(reader.classify(path.join(tmp, 'node_modules/@x/core/NOT_YET'))).toBe(PLACEMENT.COMMIT_VIEW);
    expect(reader.classify(path.join(tmp, 'node_modules/a/NOT_YET'))).toBe(PLACEMENT.IGNORED_UNTRACKED);
  });

  test('ΑΓ8 — η μνήμη ΔΕΝ αλλάζει την κρίση: κοινός αναγνώστης (δύο σειρές) === φρέσκος ανά διαδρομή === `git status --ignored`', () => {
    git('init', '-q');
    // `!` κάτω από αποκλεισμένο φάκελο (ΔΕΝ επανεισάγει) · `nm2/*` + `!nm2/foo/` (επανεισάγει) · tracked μέσα σε αγνοημένο.
    write(tmp, '.gitignore', 'node_modules/\n!node_modules/foo/LICENSE\nnm2/*\n!nm2/foo/\nnm3/\n');
    const files = ['nm2/foo/deep/x', 'nm3/foo/LICENSE', 'node_modules/foo/LICENSE', 'node_modules/bar/TRACKED',
      'node_modules/bar/LICENSE', 'nm2/bar/LICENSE', 'nm2/foo/LICENSE', 'src/a.ts'];
    for (const f of files) write(tmp, f, 'x');
    git('add', '.gitignore');
    git('add', '-f', 'node_modules/bar/TRACKED');
    const truth = new Map(files.map(f => [f, PLACEMENT.COMMIT_VIEW]));
    for (const line of git('status', '--porcelain', '--ignored', '-uall').stdout.split(/\r?\n/)) {
      if (line.startsWith('!! ')) truth.set(line.slice(3), PLACEMENT.IGNORED_UNTRACKED);
    }
    const expected = files.map(f => [f, truth.get(f)]);
    expect(expected.filter(([, p]) => p === PLACEMENT.IGNORED_UNTRACKED).map(([f]) => f).sort())
      .toEqual(['nm2/bar/LICENSE', 'nm3/foo/LICENSE', 'node_modules/bar/LICENSE', 'node_modules/foo/LICENSE']);
    const fresh = files.map(f => [f, createEnvironmentReader({ root: tmp }).classify(path.join(tmp, f))]);
    const shared = createEnvironmentReader({ root: tmp });
    const sharedForward = files.map(f => [f, shared.classify(path.join(tmp, f))]);
    const sharedBack = createEnvironmentReader({ root: tmp });
    const sharedBackward = [...files].reverse().map(f => [f, sharedBack.classify(path.join(tmp, f))]).reverse();
    expect(fresh).toEqual(expected);
    expect(sharedForward).toEqual(expected);
    expect(sharedBackward).toEqual(expected);
  });
});

describe('Μ — ο μετρητής AST: κάθε μορφή, όποιο όνομα κι αν πήρε η ανάγνωση', () => {
  const F = "const fs = require('fs');\n";
  test.each([
    ['κλήση με το όνομα', `${F}fs.readFileSync(a);`, 1],
    ['άλλο όνομα για το module (node:)', "const nodeFs = require('node:fs');\nnodeFs.statSync(a);", 1],
    ['μέλος που ΔΕΝ διαβάζει', `${F}fs.writeFileSync(a); fs.mkdirSync(b);`, 0],
    ['ψευδώνυμο μέλους: μετρούν οι αναφορές, όχι και ο ορισμός', `${F}const r = fs.readFileSync;\nr(a); r(b);`, 2],
    ['DI με προεπιλογή παραμέτρου', `${F}function f(x, readFile = fs.readFileSync) { return readFile(x); }`, 1],
    ['DI με αποδόμηση παραμέτρου', `${F}function f({ exists = fs.existsSync, stat = fs.statSync } = {}) { return exists(1) && stat(1); }`, 2],
    ['ενσωματωμένο require σε παρένθεση', "(UNTRAPPED.readFileSync || require('node:fs').readFileSync)(file);", 1],
    ['ενσωματωμένο require χωρίς όνομα', "require('node:fs').statSync(f);", 1],
    ['fs.promises', `${F}async function g() { return fs.promises.readFile(a); }`, 1],
    ['αποδόμηση από require(...).promises', "const { readFile } = require('fs').promises;\nreadFile(a);", 1],
    ['fs/promises', "const fsp = require('node:fs/promises');\nfsp.readdir(a); fsp.writeFile(b);", 1],
    ['import με μετονομασία από fs/promises', "import { readFile as rf } from 'fs/promises';\nrf(a);", 1],
    ['αποδόμηση με μετονομασία', "const { readFileSync: r, writeFileSync: w } = require('fs');\nr(a); w(b);", 1],
    ['υπολογιζόμενο κλειδί ⇒ συντηρητικά μετρά', `${F}fs[name](a);`, 1],
    ['createReadStream', `${F}fs.createReadStream(a);`, 1],
    ['σκίαση από παράμετρο ⇒ 0', "const { statSync } = require('fs');\nfunction g(statSync) { return statSync(1); }", 0],
    ['σκίαση σε μπλοκ ⇒ 0', "const { statSync } = require('fs');\n{ const statSync = () => 1; statSync(); }", 0],
    ['σχόλιο και συμβολοσειρά ⇒ 0', `${F}// fs.readFileSync(a)\n/* readdirSync(d) */\nconst s = 'fs.statSync(b)';`, 0],
    ['`var` ανεβαίνει στη συνάρτηση', `${F}function h(x) { if (x) { var r = fs.readFileSync; } return r(1); }`, 1],
    ['σειρά δηλώσεων αδιάφορη (σημείο σταθερό)', "function k() { return r(1); }\nconst r = fs.readFileSync;\nconst fs = require('fs');", 1],
  ])('Μ1 — %s', (_, text, expected) => {
    expect(countFsReadSites(text, 'm.js')).toBe(expected);
  });

  test('Μ2 — κάθε σημείο με γραμμή και μορφή', () => {
    expect(findFsReadSites(`${F}const r = fs.readFileSync;\nr(a);\nfs.existsSync(b);`, 'm.js'))
      .toEqual([{ line: 3, form: 'alias:r' }, { line: 4, form: 'access:existsSync' }]);
  });

  test('Μ3 — το ratchet μετρά με τον ΙΔΙΟ μετρητή (μία μηχανή)', () => {
    const text = `${F}const { readdirSync } = require('fs');\nreaddirSync(a); fs.lstatSync(b);`;
    expect(countRawReads(text, 'm.js')).toBe(countFsReadSites(text, 'm.js'));
    expect(countRawReads(text, 'm.js')).toBe(2);
  });

  test('Μ4 — η αυθεντία περιβάλλοντος ΔΕΝ είναι ωμή ανάγνωση στον καλούντα', () => {
    const text = "const { readEnvironmentText } = require('../environment-read');\nreadEnvironmentText(f, 'speed-only');";
    expect(countFsReadSites(text, 'm.js')).toBe(0);
  });
});

describe('Ζ — το ζωντανό δέντρο', () => {
  const sitesOf = rel => findFsReadSites(fs.readFileSync(path.join(ROOT, rel), 'utf8'), rel);

  test('Ζ1 — τα σημεία που το regex έχανε, τώρα μετρούν (gate-trap ≥2)', () => {
    expect(sitesOf('scripts/lib/gate-trap.js').length).toBeGreaterThanOrEqual(2);
  });

  test('Ζ2 — οι δύο αυθεντίες εκτός εισόδου δηλώνονται ΟΝΟΜΑΣΤΙΚΑ (οι καλούντες τους: Ζ3 του gate-commit-view.test.js)', () => {
    // ❌ ΑΠΟΡΡΙΦΘΗΚΕ (ADR-924 §8.14): χειρόγραφη λίστα «0 ωμά». Δεν είχε το `inventory.js` και η M13 επέζησε· το επόμενο
    //    αρχείο που θα έμπαινε στην κλειστότητα θα επαναλάμβανε το κενό. Η κρίση πλέον ΠΑΡΑΓΕΤΑΙ από την κλειστότητα.
    expect(READ_AUTHORITIES.has('scripts/lib/environment-read.js')).toBe(true);
    expect(READ_AUTHORITIES.has('scripts/lib/gate-trap.js')).toBe(true);
  });
});
