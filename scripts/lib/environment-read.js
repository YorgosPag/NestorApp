/**
 * **Η ΑΥΘΕΝΤΙΑ ΤΗΣ ΑΝΑΓΝΩΣΗΣ ΠΕΡΙΒΑΛΛΟΝΤΟΣ** (CHECK 3.107 · ADR-924 §8.13): ο ΕΝΑΣ δρόμος με τον οποίο μια βιβλιοθήκη
 * πύλης διαβάζει από τον δίσκο κάτι που **ΔΕΝ** ανήκει στο commit, όπως μνήμη (`node_modules/.cache`), έκδοση
 * εγκατεστημένου πακέτου (`node_modules/<πακέτο>/package.json`) ή κατάστιχο μέσα στο `.git`.
 *
 * 🔑 Η ΕΓΓΥΗΣΗ: πριν διαβάσει, ελέγχει ότι η διαδρομή είναι **ΠΡΑΓΜΑΤΙ** εκτός όψης commit, με μία από τρεις συνθήκες:
 *    (1) έξω από τη ρίζα του repo · (2) μέσα στο git dir (`--absolute-git-dir` / `--git-common-dir`) ·
 *    (3) αγνοημένη ΚΑΙ μη παρακολουθούμενη (`git check-ignore`, που εξ ορισμού ΔΕΝ αναφέρει tracked αρχεία· μετρημένο
 *    2026-12-06: το tracked `.env.example` ταιριάζει στο `.env.*` και δίνει exit 1).
 *    Αλλιώς ΡΙΧΝΕΙ `EnvironmentPathError` με το όνομα. Μια δήλωση δεν μπορεί να «νομιμοποιήσει» είσοδο του commit.
 *    Η ΙΔΙΑ η ρίζα ανήκει στο commit (όχι «έξω»). Ρίζα που δεν είναι git repo (στιγμιότυπο) ⇒ όλα «έξω από το repo»·
 *    κάθε ΑΛΛΗ αποτυχία του git ρίχνει (fail-closed).
 *
 * 🏷️ ΚΑΤΗΓΟΡΙΑ ΥΠΟΧΡΕΩΤΙΚΗ (πρότυπο Pants: `ProcessCacheScope` ↔ `workspace_invalidation_sources`):
 *    `speed-only` = μνήμη, που δεν αλλάζει ποτέ το αποτέλεσμα (αποδείξιμο από σκιά/κρύο πέρασμα)·
 *    `keyed` = η τιμή ΜΠΑΙΝΕΙ στο κλειδί/αλάτι (Bazel `getenv`/`watch`, Nx `runtime`/`externalDependencies`).
 *
 * 📚 Γιατί αυθεντία και όχι απαγόρευση: κανένα από Bazel/Buck2/Nx/Turborepo δεν μπλοκάρει τοπικά μια ανάγνωση με απόλυτη
 *    διαδρομή («Sandboxing doesn't hide the host environment in any way», https://bazel.build/docs/sandboxing). Εδώ
 *    είμαστε αυστηρότεροι: η κλήση ρίχνει αν η διαδρομή ανήκει στο commit.
 *
 * ⚠️ Το σφάλμα κατάχρησης ρίχνεται ΠΡΙΝ από κάθε ανάγνωση. Ο καλών ΔΕΝ το τυλίγει σε `try {} catch {}` που καταπίνει,
 *    γιατί τότε η εγγύηση γίνεται σιωπηλή. Οι αστοχίες του δίσκου (λείπει, δεν διαβάζεται) γυρίζουν `null`/`[]` αντί να
 *    ρίξουν, ακριβώς για να μη χρειάζεται `try` γύρω από την κλήση.
 *
 * @module scripts/lib/environment-read
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/** Οι δύο κατηγορίες (κλειστό σύνολο). */
const ENVIRONMENT_KINDS = Object.freeze({ SPEED_ONLY: 'speed-only', KEYED: 'keyed' });
const KNOWN_KINDS = new Set(Object.values(ENVIRONMENT_KINDS));

/** Γιατί μια διαδρομή είναι εκτός όψης commit (ή ότι δεν είναι). */
const PLACEMENT = Object.freeze({
  OUTSIDE_REPO: 'outside-repo', GIT_DIR: 'git-dir', IGNORED_UNTRACKED: 'ignored-untracked', COMMIT_VIEW: 'commit-view',
});

class EnvironmentPathError extends Error {
  constructor(message) {
    super(message);
    this.name = 'EnvironmentPathError';
  }
}

/**
 * Η ρίζα ΔΕΝ είναι git repo (π.χ. υλοποιημένο στιγμιότυπο ευρετηρίου, όπου τρέχει ο γεννήτορας
 * `generate:i18n-shell-slice:index`): εκεί δεν υπάρχει commit, άρα τίποτα δεν ανήκει σε όψη commit. Ρίχνεται ΜΟΝΟ για
 * exit 128 με «not a git repository»· κάθε άλλη αποτυχία του git μένει σφάλμα (fail-closed).
 */
class NotARepositoryError extends Error {
  constructor(root) {
    super(`η ${root} δεν είναι git repo`);
    this.name = 'NotARepositoryError';
  }
}

const toPosix = (p) => p.split(path.sep).join('/');

/**
 * Βγαίνει μια σχετική διαδρομή (του `path.relative`) έξω από τη βάση της; Μόνο όταν το `..` είναι ΟΛΟΚΛΗΡΟ το πρώτο
 * τμήμα, ή όταν η διαδρομή είναι απόλυτη (άλλος δίσκος στα Windows). Το `..cache/x` είναι όνομα φακέλου ΜΕΣΑ στη βάση.
 */
const escapesBase = (rel) => path.isAbsolute(rel) || rel === '..'
  || rel.startsWith('../') || rel.startsWith(`..${path.sep}`);

/**
 * Σχετική posix διαδρομή μέσα στη ρίζα (`''` = η ίδια η ρίζα), ή `null` αν είναι έξω. Το `path.relative` κανονικοποιεί
 * την τελική κάθετο και (Windows) τα κεφαλαία του γράμματος δίσκου.
 */
function insideRoot(root, abs) {
  const rel = toPosix(path.relative(root, path.resolve(root, abs)));
  return escapesBase(rel) ? null : rel;
}

/** Μηνύματα του git αμετάφραστα: η αναγνώριση του «not a git repository» δεν εξαρτάται από τη γλώσσα του χρήστη. */
const GIT_ENV = Object.freeze({ ...process.env, LC_ALL: 'C', LANGUAGE: 'C' });
const NOT_A_REPOSITORY = /not a git repository/i;

/** Ο προεπιλεγμένος εκτελεστής git: `{status, stdout}`· το exit 1 του `check-ignore` («τίποτα») ΔΕΝ είναι σφάλμα. */
function spawnGit(root, args, input) {
  const r = spawnSync('git', args, { cwd: root, input, encoding: 'utf8', env: GIT_ENV, stdio: ['pipe', 'pipe', 'pipe'] });
  if (r.error) throw r.error;
  if (r.status === 128 && NOT_A_REPOSITORY.test(r.stderr || '')) throw new NotARepositoryError(root);
  if (r.status !== 0 && r.status !== 1) {
    throw new Error(`git ${args.join(' ')} απέτυχε (${r.status}): ${(r.stderr || '').trim()}`);
  }
  return { status: r.status, stdout: r.stdout || '' };
}

/** Το «δεν υπάρχει» του `realpath` (το μόνο που πέφτει στη λεξική διαδρομή)· κάθε άλλο σφάλμα ρίχνει (fail-closed). */
const MISSING_CODES = new Set(['ENOENT', 'ENOTDIR']);

/**
 * Ο ΠΡΑΓΜΑΤΙΚΟΣ στόχος μιας απόλυτης διαδρομής: junction/symlink και σύντομα ονόματα 8.3 λυμένα. Για διαδρομή που δεν
 * υπάρχει (ακόμη), λύνεται ο βαθύτερος πρόγονος που υπάρχει και προστίθεται το υπόλοιπο, ώστε και ένα «δεν υπάρχει»
 * κάτω από junction να ταξινομείται στον ΙΔΙΟ χώρο ονομάτων με τη ρίζα (αλλιώς μια λυμένη ρίζα δίπλα σε λεξικό στόχο
 * θα έβγαζε «έξω από το repo», δηλαδή fail-open).
 * @param {string} abs απόλυτη διαδρομή
 * @param {(p: string) => string} realpath
 */
function realOrLexical(abs, realpath) {
  const rest = [];
  for (let dir = abs; ; dir = path.dirname(dir)) {
    try {
      return path.join(realpath(dir), ...rest.reverse());
    } catch (error) {
      if (!MISSING_CODES.has(error.code)) throw error;
      if (path.dirname(dir) === dir) return abs;   // ούτε η ρίζα του δίσκου δεν υπάρχει
      rest.push(path.basename(dir));
    }
  }
}

/** Οι πρόγονοι-φάκελοι μιας σχετικής διαδρομής, από τον ρηχότερο: `a/b/c.json` ⇒ `['a', 'a/b']`. */
function ancestorsOf(rel) {
  const parts = rel.split('/');
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'));
}

/**
 * Οι φάκελοι git μιας ρίζας (`--absolute-git-dir` · `--git-common-dir`), λυμένοι από το ίδιο `real` με τον στόχο, με
 * μνήμη. `gitDirsOf()` = `null` αν η ρίζα δεν είναι repo· ΜΟΝΟ το `NotARepositoryError` πιάνεται (fail-closed).
 */
function createGitDirLocator({ root, git, real }) {
  let gitDirs;
  const gitDirsOf = () => {
    if (gitDirs !== undefined) return gitDirs;
    try {
      const out = git(root, ['rev-parse', '--absolute-git-dir', '--git-common-dir']).stdout.split(/\r?\n/).filter(Boolean);
      gitDirs = out.map(dir => real(path.resolve(root, dir)));
    } catch (error) {
      if (!(error instanceof NotARepositoryError)) throw error;
      gitDirs = null;
    }
    return gitDirs;
  };
  return { gitDirsOf, inGitDir: (abs) => gitDirsOf().some(dir => !escapesBase(path.relative(dir, abs))) };
}

/**
 * Η μνήμη αγνόησης μιας ρίζας: `check-ignore` (δέσμη ανά αλυσίδα) + `ls-files` ανά αγνοημένο φάκελο. `placementOf(rel)`
 * κρίνει διαδρομή ΜΕΣΑ στη ρίζα και ΕΚΤΟΣ git dir: IGNORED_UNTRACKED ή COMMIT_VIEW.
 *
 * ⚡ Κάτω από ΗΔΗ γνωστό αγνοημένο πρόγονο ΚΑΜΙΑ κλήση git (ADR-924 §8.14): χωρίς αυτό, 1 spawn ανά νέα διαδρομή κάτω από
 *    το `node_modules` (CHECK 3.84: 2.062 spawns, ~60 s) για μια απάντηση που δεν χρησιμοποιούνταν ποτέ.
 * 📚 Γιατί αρκεί ΟΠΟΙΟΣΔΗΠΟΤΕ αγνοημένος πρόγονος (όχι ο ρηχότερος): (α) «It is not possible to re-include a file if a parent
 *    directory of that file is excluded» (https://git-scm.com/docs/gitignore) — ένα `!` κάτω από αποκλεισμένο φάκελο ΔΕΝ
 *    επανεισάγει (μετρημένο, git 2.54: `check-ignore -v` το αποδίδει στον κανόνα του φακέλου, `status --ignored` = `!!`)·
 *    (β) το `ls-files -- D` περιέχει το `rel` ⇔ το `rel` είναι tracked, για ΚΑΘΕ πρόγονο D. Φάκελος με tracked περιεχόμενο
 *    ΔΕΝ αναφέρεται ως αγνοημένος (μετρημένο), άρα εκεί η ερώτηση πέφτει ανά αρχείο: περισσότερα spawns, ποτέ λάθος κρίση.
 */
function createIgnoreMemory({ root, git }) {
  const ignored = new Map();
  const trackedUnder = new Map();
  const ignoredAncestorOf = (rel) => ancestorsOf(rel).find(dir => ignored.get(dir) === true);
  const askIgnored = (paths) => {
    const unknown = paths.filter(p => !ignored.has(p));
    if (unknown.length === 0) return;
    const out = git(root, ['check-ignore', '--stdin', '-z'], `${unknown.join('\0')}\0`).stdout;
    const hits = new Set(out.split('\0').filter(Boolean));
    for (const p of unknown) ignored.set(p, hits.has(p));
  };
  const trackedIn = (dir) => {
    if (!trackedUnder.has(dir)) {
      const out = git(root, ['ls-files', '-z', '--', dir]).stdout;
      trackedUnder.set(dir, new Set(out.split('\0').filter(Boolean)));
    }
    return trackedUnder.get(dir);
  };
  return {
    placementOf(rel) {
      let ancestor = ignoredAncestorOf(rel);
      if (ancestor === undefined) {
        askIgnored([...ancestorsOf(rel), rel]);
        ancestor = ignoredAncestorOf(rel);
      }
      if (ancestor !== undefined) return trackedIn(ancestor).has(rel) ? PLACEMENT.COMMIT_VIEW : PLACEMENT.IGNORED_UNTRACKED;
      return ignored.get(rel) ? PLACEMENT.IGNORED_UNTRACKED : PLACEMENT.COMMIT_VIEW;
    },
  };
}

/**
 * Ο ταξινομητής μιας ρίζας, με μνήμη ανά διεργασία. Ένας αγνοημένος φάκελος (π.χ. `node_modules`) ρωτιέται ΜΙΑ φορά,
 * και ρωτιέται επίσης ΜΙΑ φορά ποια αρχεία του παρακολουθούνται (ένα tracked αρχείο μέσα σε αγνοημένο φάκελο ανήκει στο
 * commit). Όλες οι επόμενες διαδρομές κάτω από αυτόν δεν χρειάζονται άλλη κλήση git (`createIgnoreMemory`).
 *
 * 🔗 Ταξινομείται ο ΣΤΟΧΟΣ, όχι το όνομα (ADR-924 §8.13): το `node_modules/@geo-alert/core` είναι junction προς το tracked
 * `packages/core`· με λεξική διαδρομή θα ήταν «αγνοημένο» και η αυθεντία θα διάβαζε περιεχόμενο του commit ως περιβάλλον.
 * Ρίζα · φάκελοι git · στόχος περνούν ΟΛΑ από το ίδιο `realOrLexical`, ώστε να συγκρίνονται στον ίδιο χώρο ονομάτων.
 * @param {{root: string, git?: (root: string, args: string[], input?: string) => {status: number, stdout: string},
 *          realpath?: (p: string) => string}} options
 */
function createPlacementClassifier({ root, git = spawnGit, realpath = fs.realpathSync.native }) {
  const real = (abs) => realOrLexical(abs, realpath);
  let realRoot;
  const rootOf = () => (realRoot === undefined ? (realRoot = real(path.resolve(root))) : realRoot);
  const { gitDirsOf, inGitDir } = createGitDirLocator({ root, git, real });
  const memory = createIgnoreMemory({ root, git });

  /** @returns {string} μία από τις τιμές του `PLACEMENT` */
  return function classify(abs) {
    const resolved = real(path.resolve(root, abs));
    const rel = insideRoot(rootOf(), resolved);
    if (rel === null || gitDirsOf() === null) return PLACEMENT.OUTSIDE_REPO;
    if (rel === '') return PLACEMENT.COMMIT_VIEW;
    if (inGitDir(resolved)) return PLACEMENT.GIT_DIR;
    return memory.placementOf(rel);
  };
}

/**
 * Ο αναγνώστης περιβάλλοντος μιας ρίζας. Κάθε μέθοδος δέχεται `(abs, kind)` και ρίχνει πριν διαβάσει αν η διαδρομή
 * ανήκει στο commit ή αν η κατηγορία λείπει.
 * @param {{root?: string, git?: Function, fs?: object}} [options]
 */
function createEnvironmentReader({ root = PROJECT_ROOT, git = spawnGit, fs: fsImpl = fs } = {}) {
  const classify = createPlacementClassifier({ root, git, realpath: fsImpl.realpathSync.native });
  /**
   * Ρίχνει αν η κατηγορία λείπει ή αν η διαδρομή ανήκει στο commit· αλλιώς γυρίζει την απόλυτη διαδρομή ως προς τη
   * ΡΙΖΑ. Η ανάγνωση γίνεται σε ΑΥΤΗ, ώστε να διαβάζεται ό,τι ταξινομήθηκε (μια σχετική διαδρομή θα την έλυνε αλλιώς το
   * `fs`, ως προς το `cwd`).
   */
  const guard = (abs, kind, operation) => {
    if (!KNOWN_KINDS.has(kind)) {
      throw new EnvironmentPathError(`${operation}: άγνωστη κατηγορία «${kind}» για ${abs} — `
        + `δήλωσε ${[...KNOWN_KINDS].join(' ή ')} (CHECK 3.107 · ADR-924 §8.13)`);
    }
    const placement = classify(abs);
    if (placement === PLACEMENT.COMMIT_VIEW) {
      throw new EnvironmentPathError(`${operation}: η ${toPosix(path.relative(root, path.resolve(root, abs)))} ανήκει `
        + 'στην ΟΨΗ ΤΟΥ COMMIT (tracked, ή untracked χωρίς κανόνα αγνόησης) — διάβασέ την από την είσοδο '
        + '(`gate-input`), όχι ως περιβάλλον (CHECK 3.107 · ADR-924 §8.13)');
    }
    return path.resolve(root, abs);
  };
  return {
    classify,
    /** Κείμενο utf8, ή `null` αν δεν διαβάζεται (λείπει, φάκελος, δικαιώματα). */
    readEnvironmentText(abs, kind) {
      const file = guard(abs, kind, 'readEnvironmentText');
      try { return fsImpl.readFileSync(file, 'utf8'); } catch { return null; }
    },
    /** `fs.Stats`, ή `null` αν δεν υπάρχει. */
    statEnvironment(abs, kind) {
      const file = guard(abs, kind, 'statEnvironment');
      try { return fsImpl.statSync(file, { throwIfNoEntry: false }) || null; } catch { return null; }
    },
    /** Τα ονόματα ενός φακέλου, ή `[]` αν δεν υπάρχει. */
    listEnvironmentDir(abs, kind) {
      const file = guard(abs, kind, 'listEnvironmentDir');
      try { return fsImpl.readdirSync(file); } catch { return []; }
    },
  };
}

/**
 * Ο ΕΝΑΣ αναγνώστης ανά ρίζα, ανά διεργασία, με τεμπέλικη κατασκευή: η μνήμη του ταξινομητή (κλήσεις git) μοιράζεται
 * από κάθε καλούντα της ίδιας ρίζας. Μια βιβλιοθήκη που δέχεται `root` (π.χ. fixture) ζητά από ΕΔΩ, ποτέ δική της μνήμη.
 * Χωρίς `root` ⇒ το repo αυτών των scripts.
 */
const readersByRoot = new Map();
function environmentReaderFor(root = PROJECT_ROOT) {
  const key = realOrLexical(path.resolve(root), fs.realpathSync.native);   // ίδια ρίζα μέσω junction ⇒ ΙΔΙΟΣ αναγνώστης
  if (!readersByRoot.has(key)) readersByRoot.set(key, createEnvironmentReader({ root: key }));
  return readersByRoot.get(key);
}
const reader = () => environmentReaderFor(PROJECT_ROOT);

module.exports = {
  ENVIRONMENT_KINDS, PLACEMENT, EnvironmentPathError, NotARepositoryError, createEnvironmentReader, createPlacementClassifier,
  environmentReaderFor,
  readEnvironmentText: (abs, kind) => reader().readEnvironmentText(abs, kind),
  statEnvironment: (abs, kind) => reader().statEnvironment(abs, kind),
  listEnvironmentDir: (abs, kind) => reader().listEnvironmentDir(abs, kind),
};
