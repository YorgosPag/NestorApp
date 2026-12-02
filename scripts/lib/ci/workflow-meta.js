'use strict';

/**
 * ADR-757 — Ο **ΜΟΝΟΣ** αναγνώστης αρχείων workflow του έργου.
 *
 * Ξεκίνησε με δύο πεδία για την ιεράρχηση πυλών:
 *   1. το `name:` (αυτό που βλέπει ο άνθρωπος στο email και στο Actions UI)
 *   2. τη λίστα `on.workflow_run.workflows:` (αυτό που παρακολουθεί ο συγκεντρωτής)
 *
 * ΑΠΟ ΤΟ ADR-783 (CHECK 3.54) διαβάζει και **τι εκτελεί** ένα workflow:
 *   3. τα `on:` κλειδιά + τα `paths:` φίλτρα (πότε ξυπνά)
 *   4. τα βήματα `run:` με τα `continue-on-error`/`if` τους (τι τρέχει, και αν μπορεί
 *      να κοκκινίσει)
 * Ζουν **εδώ** και όχι σε δεύτερο αρχείο: ένας δεύτερος αναγνώστης YAML θα ήταν η
 * «δεύτερη διάλεκτος» του ADR-749 — τέσσερις μηχανές, πέντε διάλεκτοι, τρεις αριθμοί.
 *
 * ΓΙΑΤΙ ΟΧΙ ΠΛΗΡΗΣ YAML PARSER: το έργο δεν έχει εξάρτηση yaml/js-yaml και δεν προστίθεται
 * μία για δύο πεδία (N.5 — κάθε πακέτο θέλει έλεγχο άδειας και συντήρηση). Ο αναγνώστης εδώ
 * είναι σκόπιμα ΑΥΣΤΗΡΟΣ και ΠΕΡΙΟΡΙΣΜΕΝΟΣ: δέχεται μόνο το σχήμα που γράφουν τα ίδια τα
 * workflows του repo και ΠΕΤΑΕΙ σφάλμα σε ό,τι δεν καταλαβαίνει, αντί να επιστρέψει «τίποτα».
 *
 * 🔴 Η ΠΑΓΙΔΗ ΠΟΥ ΑΠΟΦΕΥΓΕΤΑΙ ΕΔΩ (CHECK 3.36, ADR-752): ένας regex αναγνώστης γέννησε
 * φάντασμα-namespace επειδή διάβασε ένα παράδειγμα μέσα σε ΣΧΟΛΙΟ. Άρα:
 *   - γραμμές σχολίου (πρώτος μη-κενός χαρακτήρας `#`) αφαιρούνται ΠΡΙΝ από κάθε ανάλυση·
 *   - η ένταξη σε μπλοκ γίνεται με ΕΣΟΧΗ (δομή), όχι με «η επόμενη γραμμή που ταιριάζει»·
 *   - `#` ΜΕΣΑ σε τιμή δεν πειράζεται όταν η τιμή είναι σε εισαγωγικά.
 */

const fs = require('fs');
const path = require('path');

/** Αρχεία που ΔΕΝ είναι ενεργά workflows (κρατιούνται στο δέντρο ως ιστορικό). */
const DISABLED_SUFFIX = '.disabled';

/**
 * Ο αναγνώστης του δίσκου — η προεπιλογή κάθε `readWorkflow*`. Καταναλωτής με είσοδο πύλης (ADR-924) δίνει
 * `input.readRequired`: κρίνεται το workflow που θα δεσμευτεί, όχι η ξένη αστάδιοποίητη αλλαγή του δίσκου.
 */
const readDisk = (filePath) => fs.readFileSync(filePath, 'utf8');

/** Οι σημαντικές γραμμές ενός workflow — ΕΝΑ σημείο ανάγνωσης (ήταν έξι αντίγραφα). */
const linesOf = (filePath, read = readDisk) => significantLines(read(filePath));

/** Τα ονόματα του φακέλου — από την είσοδο αν δοθεί, αλλιώς ο δίσκος· φάκελος που λείπει ⇒ σφάλμα, ποτέ «κανένα». */
function workflowDirNames(workflowsDir, input) {
  if (!input) return fs.readdirSync(workflowsDir);
  const children = input.children(workflowsDir);
  if (children === null) throw new Error(`${workflowsDir}: ο φάκελος λείπει από την όψη (${input.mode})`);
  return children.files;
}

/**
 * @param {string} workflowsDir
 * @param {?object} [input] η είσοδος της πύλης (ADR-924)· χωρίς αυτήν ο δίσκος
 * @returns {string[]} ονόματα αρχείων (.yml), αλφαβητικά, χωρίς τα .disabled
 */
function listWorkflowFiles(workflowsDir, input = null) {
  return workflowDirNames(workflowsDir, input).filter((f) => f.endsWith('.yml') && !f.endsWith(DISABLED_SUFFIX)).sort();
}

/** Τα `*.yml.disabled` — workflow που **υπάρχει και δεν τρέχει ποτέ** (ίδιος λιστωτής, ίδια όψη). */
function listDisabledWorkflowFiles(workflowsDir, input = null) {
  return workflowDirNames(workflowsDir, input).filter((f) => f.endsWith(`.yml${DISABLED_SUFFIX}`)).sort();
}

/**
 * Γραμμές χωρίς γραμμές-σχόλια και χωρίς κενές γραμμές, με διατηρημένη εσοχή.
 * @param {string} text
 * @returns {{ indent: number, body: string }[]}
 */
function significantLines(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/, ''))
    .filter((line) => line.trim().length > 0 && !/^\s*#/.test(line))
    .map((line) => ({ indent: line.length - line.trimStart().length, body: line.trimStart() }));
}

/**
 * Αφαιρεί εισαγωγικά και σχόλιο-στο-τέλος-γραμμής από μια βαθμωτή τιμή YAML.
 * Σε τιμή με εισαγωγικά, ό,τι είναι ΜΕΣΑ επιστρέφεται αυτούσιο (τα `#` επιτρέπονται).
 * @param {string} raw
 * @returns {string}
 */
function scalar(raw) {
  const quoted = raw.match(/^(['"])([\s\S]*?)\1\s*(?:#.*)?$/);
  if (quoted) return quoted[2];
  return raw.replace(/\s+#.*$/, '').trim();
}

/**
 * Οι γραμμές-παιδιά ενός κλειδιού: όσες ακολουθούν με ΜΕΓΑΛΥΤΕΡΗ εσοχή, μέχρι την πρώτη
 * γραμμή με εσοχή ≤ του γονέα. Αυτή είναι η δομική ερώτηση — όχι «η επόμενη που ταιριάζει».
 * @param {{indent:number, body:string}[]} lines
 * @param {number} parentIndex
 * @returns {{indent:number, body:string}[]}
 */
function childLines(lines, parentIndex) {
  const parentIndent = lines[parentIndex].indent;
  const out = [];
  for (let i = parentIndex + 1; i < lines.length; i += 1) {
    if (lines[i].indent <= parentIndent) break;
    out.push(lines[i]);
  }
  return out;
}

/**
 * @param {{indent:number, body:string}[]} lines
 * @param {string} key
 * @param {number} [expectedIndent] αν δοθεί, το κλειδί πρέπει να είναι ΑΚΡΙΒΩΣ σε αυτή την εσοχή
 * @returns {number} δείκτης γραμμής ή -1
 */
function findKey(lines, key, expectedIndent) {
  return lines.findIndex(
    (line) =>
      line.body.startsWith(`${key}:`) &&
      (expectedIndent === undefined || line.indent === expectedIndent)
  );
}

/**
 * Το εμφανιζόμενο όνομα του workflow — αυτό που μπαίνει στο θέμα του email
 * («Run failed: <name> — main») και αυτό με το οποίο ταιριάζει το `on.workflow_run.workflows`.
 *
 * @param {string} filePath
 * @returns {string}
 * @throws αν λείπει `name:` στο ανώτατο επίπεδο — ένα workflow χωρίς όνομα είναι
 *         απαρακολούθητο εξ ορισμού (το GitHub δείχνει τη διαδρομή αρχείου).
 */
function readWorkflowName(filePath, read = readDisk) {
  const lines = linesOf(filePath, read);
  const index = findKey(lines, 'name', 0);
  if (index === -1) {
    throw new Error(`${path.basename(filePath)}: λείπει "name:" στο ανώτατο επίπεδο`);
  }
  const value = scalar(lines[index].body.slice('name:'.length).trim());
  if (!value) {
    throw new Error(`${path.basename(filePath)}: το "name:" είναι κενό`);
  }
  return value;
}

/**
 * Η λίστα `on.workflow_run.workflows:` — τα ονόματα που παρακολουθεί ο συγκεντρωτής.
 * Επιστρέφει [] όταν το workflow δεν έχει καθόλου σκανδάλη `workflow_run` (το κανονικό).
 *
 * @param {string} filePath
 * @returns {string[]}
 */
function readWorkflowRunWatchList(filePath, read = readDisk) {
  const lines = linesOf(filePath, read);

  // `on:` στο ανώτατο επίπεδο. (Το YAML 1.1 θα το διάβαζε ως boolean true· εδώ είναι κείμενο.)
  const onIndex = findKey(lines, 'on', 0);
  if (onIndex === -1) return [];

  const onChildren = childLines(lines, onIndex);
  const runIndex = findKey(onChildren, 'workflow_run');
  if (runIndex === -1) return [];

  const runChildren = childLines(onChildren, runIndex);
  const listIndex = findKey(runChildren, 'workflows');
  if (listIndex === -1) return [];

  return childLines(runChildren, listIndex)
    .filter((line) => line.body.startsWith('- '))
    .map((line) => scalar(line.body.slice(2).trim()));
}

/**
 * Οι **αυτόματες** σκανδάλες ενός workflow και τα φίλτρα διαδρομών τους.
 *
 * ⚠️ Το `workflow_dispatch` **δεν** είναι αυτόματη σκανδάλη: ένα workflow που ξυπνά μόνο
 * με το χέρι δεν εκτελεί τίποτα σε κανένα PR — και αν κάποιος το μετρήσει ως εκτελεστή,
 * η πύλη λέει «εκτελείται» για κάτι που **κανείς δεν τρέχει ποτέ**.
 *
 * @param {string} filePath
 * @returns {{ automatic: string[], pathFiltered: boolean, pushBranches: string[]|null }}
 *   `automatic` = όσα από `push`/`pull_request`/`schedule`/`workflow_run` υπάρχουν·
 *   `pathFiltered` = **κάθε** αυτόματη σκανδάλη έχει `paths:` ⇒ υπάρχει αλλαγή που δεν
 *   την ξυπνά (δηλωμένο κενό, όχι παράβαση)·
 *   `pushBranches` = οι κλάδοι του `push` (ADR-865 §11.8: ποιο ref πυροδοτεί τη γραμμή).
 */
function readWorkflowTriggers(filePath, read = readDisk) {
  const lines = linesOf(filePath, read);
  const onIndex = findKey(lines, 'on', 0);
  if (onIndex === -1) return { automatic: [], pathFiltered: false, pushBranches: null };

  const onChildren = childLines(lines, onIndex);
  const topIndent = onChildren.length > 0 ? onChildren[0].indent : 0;
  const AUTOMATIC = ['push', 'pull_request', 'pull_request_target', 'schedule', 'workflow_run'];

  const automatic = [];
  let filtered = 0;
  let pushBranches = null;
  for (let i = 0; i < onChildren.length; i += 1) {
    if (onChildren[i].indent !== topIndent) continue;
    const key = onChildren[i].body.replace(/:.*$/, '').trim();
    if (!AUTOMATIC.includes(key)) continue;
    automatic.push(key);
    if (findKey(childLines(onChildren, i), 'paths') !== -1) filtered += 1;
    if (key === 'push') pushBranches = branchesOf(childLines(onChildren, i));
  }
  return { automatic, pathFiltered: automatic.length > 0 && filtered === automatic.length, pushBranches };
}

/**
 * `branches:` μιας σκανδάλης — εν σειρά (`[main, dev]`) ή λίστα με `- `. `null` ⇒ δεν δηλώνεται
 * (το GitHub τότε ξυπνά σε **κάθε** κλάδο — διαφορετικό από «κανένας»).
 */
function branchesOf(children) {
  const index = findKey(children, 'branches');
  if (index === -1) return null;
  const inline = children[index].body.slice('branches:'.length).trim();
  if (inline.startsWith('[')) {
    return inline.replace(/^\[|\]\s*(?:#.*)?$/g, '').split(',').map((b) => scalar(b.trim())).filter(Boolean);
  }
  return childLines(children, index).filter((l) => l.body.startsWith('- ')).map((l) => scalar(l.body.slice(2).trim()));
}

/**
 * Κάθε βήμα με `run:` του workflow, με **ό,τι κρίνει αν μπορεί να κοκκινίσει**.
 *
 * 🔴 Το `continue-on-error` διαβάζεται σε **δύο** επίπεδα (βήμα ΚΑΙ job) επειδή αυτό
 * ακριβώς είναι το ελάττωμα που γέννησε το ADR-783: το `coverage-ratchet.yml` **τρέχει**
 * ολόκληρη τη σουίτα με `continue-on-error: true` στο βήμα ⇒ 3.259 αρχεία test
 * εκτελούνται και **κανένα δεν μπορεί να κοκκινίσει τίποτα**.
 *
 * Το `if:` μετριέται κι αυτό: βήμα υπό συνθήκη **δεν** είναι εγγύηση εκτέλεσης (τα
 * βήματα `seed` του coverage-ratchet τρέχουν μόνο σε χειροκίνητο dispatch).
 *
 * @param {string} filePath
 * @returns {{ job: string, run: string, continueOnError: boolean, conditional: boolean }[]}
 */
/**
 * Το `env:` ενός βήματος, ως χάρτης ονόματος → τιμή.
 *
 * ΑΠΟ ΤΟ ADR-788 (CHECK 3.57): το **περιβάλλον** ενός production build είναι μέρος
 * του **τι χτίζεται**, όχι διακόσμηση. Μετρημένο στις 2026-08-21: το job του
 * χρησμού έχτιζε με **1 από τις 20** μεταβλητές των δύο άλλων καλούντων του
 * `build:ci` — και πέθαινε σε OOM. Χωρίς αυτό το πεδίο, καμία πύλη δεν μπορεί να
 * ρωτήσει «χτίζουν όλοι τον ίδιο server;».
 *
 * ⚠️ Η πρώτη γραμμή του βήματος έχει το πρόθεμα `- `, άρα τα κλειδιά του βήματος
 * κάθονται **δύο** κενά πιο μέσα από τον δείκτη του `-`. Ένας υπολογισμός εσοχής
 * που το αγνοεί βρίσκει **μηδέν** κλειδιά και επιστρέφει `{}` — δηλαδή «δεν έχει
 * env», που είναι το ίδιο σχήμα «0 = κανείς δεν κοίταξε».
 *
 * @param {{indent:number, body:string}[]} stepLines γραμμές ΕΝΟΣ βήματος, με εσοχή
 * @returns {Record<string,string>}
 */
function stepEnv(stepLines) {
  return stepMap(stepLines, 'env');
}

/**
 * Ένας χάρτης στο **άμεσο** επίπεδο ενός βήματος (`env:`, `with:`), γραμμένος είτε ως μπλοκ
 * είτε ως flow (`with: { node-version: '20' }` — υπάρχει στο `ssot-discover.yml`). Μόνο τα
 * **άμεσα** παιδιά: οι γραμμές ενός `script: |` μέσα στο `with:` δεν είναι κλειδιά.
 * @param {{indent:number, body:string}[]} stepLines γραμμές ΕΝΟΣ βήματος, με εσοχή
 * @param {string} key
 * @returns {Record<string,string>}
 */
function stepMap(stepLines, key) {
  if (stepLines.length === 0) return {};
  const keyIndent = stepLines[0].indent + 2;
  const normalized = stepLines.map((line, index) =>
    index === 0 ? { indent: keyIndent, body: line.body.replace(/^- /, '') } : line,
  );
  const mapIndex = findKey(normalized, key, keyIndent);
  if (mapIndex === -1) return {};

  const inline = normalized[mapIndex].body.slice(key.length + 1).trim();
  const children = childLines(normalized, mapIndex);
  const entries = inline.startsWith('{')
    ? inline.replace(/^\{|\}$/g, '').split(',')
    : children.filter((line) => line.indent === children[0].indent).map((line) => line.body);

  const out = {};
  for (const entry of entries) {
    const match = entry.trim().match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (match) out[match[1]] = scalar(match[2]);
  }
  return out;
}

/** Τα βήματα `run:` κάθε job, με τη σειρά τους. */
function readWorkflowRunSteps(filePath, read = readDisk) {
  return readWorkflowSteps(filePath, read).filter((s) => s.run !== null).map(({ uses, ...step }) => step);
}

/**
 * **Όλα** τα βήματα κάθε job, με τη σειρά τους — `run:` **και** `uses:` (ένα από τα δύο είναι `null`).
 * Χρειάζεται όταν η **σειρά** μετρά: ένα composite action (`uses: ./.github/actions/…`) μπορεί να
 * κάνει το `pnpm install` που ένα `run:` βήμα από κάτω προϋποθέτει (ADR-770, `preinstall-steps.js`).
 * Τα βήματα `uses:` φέρουν και το `with` τους — το χρειάζεται ο κανόνας του σιωπηρού cache.
 */
function readWorkflowSteps(filePath, read = readDisk) {
  const lines = linesOf(filePath, read);
  const jobsIndex = findKey(lines, 'jobs', 0);
  if (jobsIndex === -1) return [];

  const jobLines = childLines(lines, jobsIndex);
  const jobIndent = jobLines.length > 0 ? jobLines[0].indent : 0;
  const steps = [];

  for (let i = 0; i < jobLines.length; i += 1) {
    if (jobLines[i].indent !== jobIndent) continue;
    const job = jobLines[i].body.replace(/:.*$/, '').trim();
    const body = childLines(jobLines, i);
    const stepsIndex = findKey(body, 'steps');
    if (stepsIndex === -1) continue;

    // `continue-on-error` του job: ΜΟΝΟ στο άμεσο επίπεδο του job, ποτέ μέσα στα steps.
    const jobIndentBody = body.length > 0 ? body[0].indent : 0;
    const jobContinue = body.some(
      (l) => l.indent === jobIndentBody && /^continue-on-error:\s*true\b/.test(l.body),
    );

    const stepLines = childLines(body, stepsIndex);
    const starts = stepLines.reduce((acc, l, idx) => (l.body.startsWith('- ') ? [...acc, idx] : acc), []);
    starts.forEach((start, n) => {
      const end = n + 1 < starts.length ? starts[n + 1] : stepLines.length;
      const chunk = stepLines.slice(start, end).map((l) => l.body.replace(/^- /, ''));
      const runIndex = chunk.findIndex((b) => b.startsWith('run:'));
      if (runIndex === -1) {
        const usesLine = chunk.find((b) => b.startsWith('uses:'));
        if (usesLine) {
          steps.push({
            job,
            run: null,
            uses: scalar(usesLine.slice('uses:'.length).trim()),
            with: stepMap(stepLines.slice(start, end), 'with'),
          });
        }
        return;
      }

      // `run: |` / `run: >` ⇒ το σώμα είναι οι γραμμές που ακολουθούν. Το `>` (folded)
      // ενώνει με ΚΕΝΟ: μια εντολή σπασμένη σε γραμμές είναι ΜΙΑ εντολή, και αν διαβαστεί
      // ως πολλές, το «pnpm exec jest» μόνο του μοιάζει με ΟΛΗ τη σουίτα (μετρημένο λάθος).
      let run = chunk[runIndex].slice('run:'.length).trim();
      if (/^[|>][-+]?$/.test(run) || run === '') {
        run = chunk.slice(runIndex + 1).join(run.startsWith('>') ? ' ' : '\n');
      }
      steps.push({
        job,
        run,
        uses: null,
        env: stepEnv(stepLines.slice(start, end)),
        continueOnError: jobContinue || chunk.some((b) => /^continue-on-error:\s*true\b/.test(b)),
        conditional: chunk.some((b) => /^if:/.test(b)),
      });
    });
  }
  return steps;
}

/**
 * Η τιμή ενός κλειδιού στο **άμεσο** επίπεδο ενός job: inline (`key: x`), λίστα flow (`[a, b]`),
 * λίστα μπλοκ (`- a`), folded (`>-`) ή χάρτης μπλοκ (`environment:\n  name: x` ⇒ το `name`).
 * @returns {string|string[]|null}
 */
function jobValue(body, key) {
  const direct = body.length > 0 ? body[0].indent : 0;
  const index = body.findIndex((l) => l.indent === direct && l.body.startsWith(`${key}:`));
  if (index === -1) return null;
  const inline = body[index].body.slice(key.length + 1).trim();
  const children = childLines(body, index).map((l) => l.body);
  if (inline.startsWith('[')) return inline.replace(/^\[|\]$/g, '').split(',').map((s) => scalar(s.trim())).filter(Boolean);
  if (inline !== '' && !/^[|>][-+]?$/.test(inline)) return scalar(inline);
  if (children.length > 0 && children[0].startsWith('- ')) return children.map((b) => scalar(b.slice(2).trim()));
  const named = children.find((b) => b.startsWith('name:'));
  if (named && inline === '') return scalar(named.slice('name:'.length).trim());
  return children.join(inline.startsWith('>') ? ' ' : '\n');
}

/**
 * Χάρτης μπλοκ (`permissions:` / `concurrency:`) ⇒ αντικείμενο. Η τιμή εν σειρά
 * (`permissions: read-all`) μένει **ως έχει** κάτω από το κλειδί `''` — ποτέ σιωπηλό «κανένα».
 * @param {string|string[]|null} value η έξοδος του `jobValue`
 * @returns {Record<string,string>|null}
 */
function mapOf(value) {
  if (value === null) return null;
  const text = [].concat(value).join('\n');
  const out = {};
  for (const line of text.split('\n')) {
    const match = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (match) out[match[1]] = scalar(match[2]);
    else if (line.trim() !== '') out[''] = scalar(line.trim());
  }
  return out;
}

/**
 * ADR-865 §11.9 — τα δικαιώματα του `GITHUB_TOKEN` στο **επίπεδο του workflow** (`permissions:`
 * στη ρίζα). Όπου ένα job δεν δηλώνει δικά του, ισχύουν αυτά.
 * @param {string} filePath
 * @returns {Record<string,string>|null}
 */
function readWorkflowPermissions(filePath, read = readDisk) {
  const lines = linesOf(filePath, read);
  const index = findKey(lines, 'permissions', 0);
  if (index === -1) return null;
  const inline = lines[index].body.slice('permissions:'.length).trim();
  if (inline !== '') return { '': scalar(inline) };
  return mapOf(childLines(lines, index).map((l) => l.body));
}

/**
 * ADR-783 §7.1 — οι διαστάσεις του `strategy.matrix` ενός job: `{ shard: ['1','2','3','4'] }`.
 * Χωρίς matrix ⇒ `null`. Κάθε **άμεσο** κλειδί είναι διάσταση (και το `include`/`exclude` — ώστε
 * ο καταναλωτής να τα **δει** και να αρνηθεί, αντί να τα χάσει σιωπηλά).
 */
function matrixOf(body) {
  const direct = body.length > 0 ? body[0].indent : 0;
  const strategyIndex = body.findIndex((l) => l.indent === direct && l.body.startsWith('strategy:'));
  if (strategyIndex === -1) return null;
  const strategy = childLines(body, strategyIndex);
  const matrixIndex = findKey(strategy, 'matrix', strategy.length > 0 ? strategy[0].indent : 0);
  if (matrixIndex === -1) return null;
  const dimensions = childLines(strategy, matrixIndex);
  const out = {};
  dimensions.forEach((line, index) => {
    if (line.indent !== dimensions[0].indent) return;
    const key = line.body.replace(/:.*$/, '').trim();
    out[key] = [].concat(jobValue(dimensions.slice(index), key) ?? []);
  });
  return out;
}

/** `timeout-minutes: 20` ⇒ `20` · απόν ή έκφραση `${{ }}` ⇒ `null`. */
const timeoutOf = (value) => (value === null || !/^\d+$/.test(String(value)) ? null : Number(value));

/**
 * ADR-865 §11 — **η ΔΟΜΗ** ενός workflow: ποιο job περιμένει ποιο (`needs`), ποιο ζει πίσω από
 * **environment** (ανθρώπινη έγκριση), και με ποια συνθήκη (`if`). Χωρίς αυτό, καμία άγκυρα δεν
 * μπορεί να ρωτήσει «κυκλοφορεί ο κώδικας ΜΟΝΟ αφού αναπτυχθούν οι κανόνες του;» — και μια
 * αφαίρεση του `needs` θα άνοιγε ξανά την τρύπα **σιωπηλά**.
 * §11.9: και το **όνομα** (αυτό επιστρέφει το API `…/jobs` — η διαδοχή βρίσκει εκεί το δικό της
 * apply), τα **δικαιώματα** και το **concurrency** (ουρά · `cancel-in-progress`).
 * §11.11: και το **`timeout-minutes`** — ένα job που κόβεται από το GitHub δεν γράφει εξόδους.
 * @param {string} filePath
 * @returns {Record<string, {name:string|null, needs:string[], environment:string|null, if:string|null,
 *   permissions:Record<string,string>|null, concurrency:Record<string,string>|null,
 *   timeoutMinutes:number|null, matrix:Record<string,string[]>|null}>}
 */
function readWorkflowJobs(filePath, read = readDisk) {
  const lines = linesOf(filePath, read);
  const jobsIndex = findKey(lines, 'jobs', 0);
  if (jobsIndex === -1) return {};
  const jobLines = childLines(lines, jobsIndex);
  const jobIndent = jobLines.length > 0 ? jobLines[0].indent : 0;
  const jobs = {};
  for (let i = 0; i < jobLines.length; i += 1) {
    if (jobLines[i].indent !== jobIndent) continue;
    const body = childLines(jobLines, i);
    const needs = jobValue(body, 'needs');
    jobs[jobLines[i].body.replace(/:.*$/, '').trim()] = {
      name: jobValue(body, 'name'),
      needs: needs === null ? [] : [].concat(needs),
      environment: jobValue(body, 'environment'),
      if: jobValue(body, 'if'),
      permissions: mapOf(jobValue(body, 'permissions')),
      concurrency: mapOf(jobValue(body, 'concurrency')),
      timeoutMinutes: timeoutOf(jobValue(body, 'timeout-minutes')),
      matrix: matrixOf(body),
    };
  }
  return jobs;
}

module.exports = {
  listWorkflowFiles,
  listDisabledWorkflowFiles,
  readWorkflowName,
  readWorkflowRunWatchList,
  readWorkflowRunSteps,
  readWorkflowSteps,
  readWorkflowTriggers,
  readWorkflowJobs,
  readWorkflowPermissions,
  // εκτεθειμένα για τα tests — η αυστηρότητα του αναγνώστη ΕΙΝΑΙ ο μηχανισμός
  significantLines,
  scalar,
  childLines,
};
