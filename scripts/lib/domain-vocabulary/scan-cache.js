'use strict';
/**
 * =============================================================================
 * CHECK 3.73: ΜΝΗΜΗ ΣΑΡΩΣΗΣ ΚΑΤΑ ΠΕΡΙΕΧΟΜΕΝΟ, ΣΕ ΣΚΙΩΔΗ ΛΕΙΤΟΥΡΓΙΑ (ADR-812 §9)
 * =============================================================================
 *
 * «Τι έχει ήδη κριθεί, για ΑΥΤΟ το κείμενο, από ΑΥΤΟΝ τον κώδικα, απέναντι σε ΑΥΤΟ το μητρώο;»
 *
 * 🔑 ΚΛΕΙΔΙ ανά αρχείο = `blob sha + μονοπάτι` (το `scanParsed` εξαρτάται και από το μονοπάτι: `relPath ===
 * vocab.root`, πεδίο `file`). ΠΟΤΕ `mtime` (μάθημα CHECK 3.33). Κρατιούνται ΜΟΝΟ καθαρές συναρτήσεις του κειμένου:
 *   · `pre`       = τα ids που κρατά το προφίλτρο·
 *   · `h:<id>`    = τα ΩΜΑ hits του `scanParsed`, ΠΡΙΝ από το `classifyHits`.
 * Η ταξινόμηση (αδέλφια · εξαιρέσεις · ρίζα) και το `verifyRoot` τρέχουν ΠΑΝΤΑ φρέσκα.
 *
 * 🧂 ΧΩΡΟΣ ΟΝΟΜΑΤΩΝ (το «αλάτι») = sha256 του κώδικα που ΤΡΕΧΕΙ (κλειστότητα `require` από το
 * `check-domain-vocabulary.js`, με τις εκδόσεις των πακέτων της) + node + typescript + ΟΛΟ το μητρώο εκτός
 * από το τμήμα `cache` (ρυθμίζει ΠΟΤΕ τρέχει η μνήμη, όχι τι βγάζει η σάρωση). Αλλάζει οτιδήποτε ⇒ νέος χώρος,
 * η παλιά μνήμη σβήνεται. 🏆 Bazel (toolchain στο action key) · Turborepo (global hash) · ESLint (version + config,
 * με το τεκμηριωμένο κενό του plugin: γι' αυτό μπαίνουν και οι εκδόσεις).
 *
 * 🌗 ΛΕΙΤΟΥΡΓΙΕΣ (`.domain-vocabulary.json` → `cache.mode`):
 *   · `shadow` (προεπιλογή): η ετυμηγορία βγαίνει ΠΑΝΤΑ από την κρύα σάρωση· ο δρόμος της μνήμης τρέχει δίπλα
 *     και συγκρίνεται (υποψήφια · tally · ευρήματα). ΚΑΘΕ σύγκριση ⇒ γραμμή στο `.git/precommit-timing/3.73-cache.jsonl`
 *     (`git rev-parse --git-path`: μέσα στο `.git`, ανά worktree, ΠΟΤΕ στο δέντρο)· απόκλιση ⇒ ορατό ⚠️, ΠΟΤΕ
 *     μπλοκ, και η μνήμη πετιέται. Το `shadowExitReport` κρίνει από αυτό το ημερολόγιο το κριτήριο εξόδου
 *     (`cache.exit`). Όριο μεγέθους: εναλλαγή σε `.1` πάνω από `LOG_MAX_BYTES`.
 *   · `cache`: η ετυμηγορία από τη μνήμη, ΜΕ ΣΥΝΕΧΗ ΔΕΙΓΜΑΤΟΛΗΨΙΑ: σε 1 στα `sampleEvery` (ντετερμινιστικά από
 *     το αποτύπωμα της όψης, όχι τυχαία) τρέχει και η κρύα και κρίνει αυτή. Απόκλιση ⇒ ΑΥΤΟΜΑΤΗ επιστροφή σε σκιά
 *     (αρχείο κατάστασης) ως ότου τη σβήσει άνθρωπος. Ένα βήμα πέρα από Bazel/Gradle, που επαληθεύουν μόνο hit/miss.
 *   · `off`: μόνο κρύα. Το CI (`CI`) και το `DOMAIN_VOCAB_NO_CACHE=1` είναι ΠΑΝΤΑ `off`.
 * ⚠️ Καμία αποτυχία της μνήμης δεν είναι σφάλμα της πύλης: μόνο ταχύτητα, ποτέ ορθότητα.
 *
 * @module scripts/lib/domain-vocabulary/scan-cache
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { openPack } = require('../cache/content-pack');
const { writeFileAtomic } = require('../fs/atomic-write');
const { toLf } = require('../text-eol');
const { readRunningCode } = require('../gate-trap');
const { timingDir } = require('../gate-timing');
const { readEnvironmentText, statEnvironment, ENVIRONMENT_KINDS } = require('../environment-read');

/** Κατάσταση και κατάστιχο σκιάς: μέτρηση, εκτός commit, δεν αλλάζει ποτέ το αποτέλεσμα (CHECK 3.107 · ADR-924 §8.13). */
const SHADOW_READ = ENVIRONMENT_KINDS.SPEED_ONLY;
const TD = require('../toolchain-digest');
const { TS_VERSION } = require('./scan');

const SCHEMA = 1;
const CACHE_REL = path.join('node_modules', '.cache', 'nestor', 'domain-vocabulary');
/** Έξω από τον φάκελο της συσκευασίας: το `persist` σβήνει κάθε άλλο `.json` εκεί. */
const STATE_REL = path.join('node_modules', '.cache', 'nestor', 'domain-vocabulary-state', 'state.json');
const DIVERGENCE_FILE = '3.73-cache.jsonl';
const CODE_ROOT = path.resolve(__dirname, '..', '..', '..');
const ENTRY = 'scripts/check-domain-vocabulary.js';
/**
 * Το ΜΟΝΟ μη κυριολεκτικό require της κλειστότητας: το typescript από το `node_modules` του cwd. Η έκδοσή
 * του μπαίνει ρητά στο αλάτι (`TS_VERSION`). Οποιοδήποτε ΑΛΛΟ ⇒ άρνηση, γιατί το αλάτι δεν θα ήξερε την είσοδό του.
 */
const DYNAMIC_REQUIRE_COVERED = new Set(['scripts/lib/domain-vocabulary/scan.js']);
const MODES = Object.freeze(['off', 'shadow', 'cache']);
/** Κριτήριο εξόδου από τη σκιά (ADR-812 §9, απόφαση Giorgio μέσω συντονιστή 2026-12-06). */
const EXIT_DEFAULTS = Object.freeze({ minCommits: 30, minDays: 7, minRegistryChanges: 1, minToolchainChanges: 1 });
const DEFAULTS = Object.freeze({ mode: 'shadow', sampleEvery: 20, exit: EXIT_DEFAULTS });
/**
 * Όριο του ημερολογίου: μετά την έξοδο η δειγματοληψία 1/N γράφει ΓΙΑ ΠΑΝΤΑ. Πάνω από το όριο το αρχείο γίνεται
 * `<όνομα>.1` (το παλιό `.1` χάνεται) ⇒ ο δίσκος φράσσεται στο ~2× όριο. ~250 bytes/γραμμή ⇒ ~1.000 γραμμές ανά αρχείο,
 * πολύ πάνω από το παράθυρο των 30 commits. 🏆 logrotate `size` + `rotate 1`.
 */
const LOG_MAX_BYTES = 256 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

/** Το τμήμα `cache` του μητρώου, επικυρωμένο. Λάθος τιμή ⇒ άρνηση ΜΕ ΟΝΟΜΑ (fail-closed, όπως το μητρώο). */
function cacheSettings(cfg) {
  const own = cfg.cache || {};
  const settings = { ...DEFAULTS, ...own, exit: { ...EXIT_DEFAULTS, ...(own.exit || {}) } };
  if (!MODES.includes(settings.mode)) {
    throw new Error(`.domain-vocabulary.json: cache.mode «${settings.mode}» — επιτρέπονται ${MODES.join(' · ')}`);
  }
  if (!Number.isInteger(settings.sampleEvery) || settings.sampleEvery < 1) {
    throw new Error(`.domain-vocabulary.json: cache.sampleEvery πρέπει να είναι ακέραιος ≥ 1 (δόθηκε ${settings.sampleEvery})`);
  }
  for (const [name, value] of Object.entries(settings.exit)) {
    if (!(name in EXIT_DEFAULTS)) throw new Error(`.domain-vocabulary.json: cache.exit.${name} — άγνωστο πεδίο`);
    // ≥ 1: ένα κριτήριο με 0 θα δεχόταν «καμία εκτέλεση» ως απόδειξη (το «0 = κανείς δεν κοίταξε»).
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`.domain-vocabulary.json: cache.exit.${name} πρέπει να είναι ακέραιος ≥ 1 (δόθηκε ${value})`);
    }
  }
  return settings;
}

/** Ο κώδικας που ΤΡΕΧΕΙ: κείμενα της κλειστότητας + εκδόσεις των πακέτων της. */
function toolchainDigest(codeRoot = CODE_ROOT) {
  const { files, packages } = TD.toolchainClosure(codeRoot, { entry: ENTRY });
  const parts = {};
  for (const rel of files) {
    const text = toLf(readRunningCode(path.join(codeRoot, rel)));
    if (!DYNAMIC_REQUIRE_COVERED.has(rel)) TD.assertLiteralRequires(text, rel);
    parts[rel] = sha256(text);
  }
  for (const name of packages) parts[`npm:${name}`] = TD.installedVersion(name);
  return sha256(JSON.stringify(parts));
}

/** Ο χώρος ονομάτων. Το `cache` του μητρώου ΕΞΑΙΡΕΙΤΑΙ ρητά: δεν αλλάζει την έξοδο της σάρωσης. */
function namespaceOf(cfg, toolchain) {
  const { cache: _ignored, ...registry } = cfg;
  return sha256(JSON.stringify({ schema: SCHEMA, toolchain, node: process.version, ts: TS_VERSION, registry })).slice(0, 16);
}

/** Η όψη της μνήμης που βλέπει η `measure`: κλειδί ΜΙΑ φορά ανά αρχείο. */
function createScanMemo(pack, keyOf) {
  const keys = new Map();
  const key = abs => {
    if (!keys.has(abs)) keys.set(abs, keyOf(abs));
    return keys.get(abs);
  };
  return {
    key,
    pre: abs => pack.read(key(abs), 'pre'),
    setPre: (abs, ids) => pack.write(key(abs), 'pre', ids),
    hits: (abs, id) => pack.read(key(abs), `h:${id}`),
    setHits: (abs, id, hits) => pack.write(key(abs), `h:${id}`, hits),
    counts: pack.counts,
  };
}

/** Αποτύπωμα της όψης: κλειδιά (blob sha + μονοπάτι) όλων των αρχείων, με σειρά. Με `--index` = sha του ΕΥΡΕΤΗΡΙΟΥ. */
function viewFingerprint(files, key) {
  return sha256(files.map(abs => key(abs) || '').join('\n'));
}

/** Ντετερμινιστική δειγματοληψία: από το αποτύπωμα της όψης, όχι τυχαία (ίδια όψη ⇒ ίδια απόφαση). */
function isSampled(files, key, every) {
  return parseInt(viewFingerprint(files, key).slice(0, 8), 16) % every === 0;
}

/** Οι διαφορές κρύας ↔ μνήμης: υποψήφια · tally · ευρήματα (με τη ΣΕΙΡΑ τους). */
function compareResults(cold, warm) {
  const diffs = [];
  for (const field of ['candidateList', 'tally', 'findings']) {
    const a = cold[field];
    const b = warm[field];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const first = Array.isArray(a) ? a.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(b[i])) : -1;
    const at = first >= 0 ? first : Math.min(a.length || 0, (b && b.length) || 0);
    diffs.push({ field, at, cold: Array.isArray(a) ? a[at] : a, warm: Array.isArray(b) ? b[at] : b });
  }
  return diffs;
}

function readState(file) {
  const text = readEnvironmentText(file, SHADOW_READ);
  if (text === null) return {};
  try {
    return JSON.parse(text) || {};
  } catch {
    return {};
  }
}

/**
 * Μία γραμμή ανά ΣΥΓΚΡΙΣΗ (ίδια ή απόκλιση): χωρίς τις επιτυχίες, το «0 αποκλίσεις» δεν ξεχωρίζει από το «καμία
 * εκτέλεση». Πάνω από `maxBytes` ⇒ εναλλαγή σε `.1`. Δεν ρίχνει για αστοχία δίσκου (μέτρηση, όχι πύλη)· ρίχνει ΜΟΝΟ σε κατάχρηση
 * της αυθεντίας περιβάλλοντος (φάκελος μέσα στην όψη του commit).
 */
function appendRun(dir, record, maxBytes = LOG_MAX_BYTES) {
  if (!dir) return;
  const file = path.join(dir, DIVERGENCE_FILE);
  // ΕΞΩ από το `try`: η κατάχρηση της αυθεντίας ΔΕΝ καταπίνεται· οι αστοχίες του δίσκου γυρίζουν `null`.
  const stat = statEnvironment(file, SHADOW_READ);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const size = stat ? stat.size : 0;
    if (size >= maxBytes) fs.renameSync(file, `${file}.1`);
    fs.appendFileSync(file, `${JSON.stringify(record)}\n`);
  } catch { /* μέτρηση, όχι πύλη */ }
}

/** Η εγγραφή μίας σύγκρισης· `registry` = hash του μητρώου ΧΩΡΙΣ `cache` (ίδιος ορισμός με το αλάτι). */
function runRecord({ at, settings, mode, sampled, view, cfg, toolchain, diffs }) {
  const { cache: _ignored, ...registry } = cfg;
  return {
    at, mode: settings.mode, effective: mode, sampled, view: view.slice(0, 16),
    registry: sha256(JSON.stringify(registry)).slice(0, 16), toolchain: String(toolchain).slice(0, 16), diffs,
  };
}

/** Ανάγνωση `.1` + τρέχοντος· κατεστραμμένη γραμμή ⇒ παραλείπεται αλλά ΜΕΤΡΙΕΤΑΙ (`skipped`). */
function readRunLog(file) {
  const records = [];
  let skipped = 0;
  for (const part of [`${file}.1`, file]) {
    const text = readEnvironmentText(part, SHADOW_READ);
    if (text === null) continue;
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line);
        if (r && typeof r.at === 'string' && Array.isArray(r.diffs) && r.view) records.push(r); else skipped += 1;
      } catch { skipped += 1; }
    }
  }
  return { records, skipped };
}

/**
 * Το κριτήριο εξόδου (ADR-812 §9). Μετρά ΜΟΝΟ μετά την τελευταία απόκλιση (μία απόκλιση μηδενίζει το ρολόι).
 * «Commit» = ΔΙΑΚΡΙΤΗ όψη: η επανάληψη του hook στην ίδια όψη δεν είναι νέα απόδειξη. Αλλαγές μητρώου/toolchain =
 * διακριτές τιμές − 1 μέσα στο παράθυρο. Η έξοδος μένει ΑΠΟΦΑΣΗ ΑΝΘΡΩΠΟΥ: η αναφορά λέει μόνο τι λείπει.
 */
function shadowExitReport(records, policy = EXIT_DEFAULTS) {
  const p = { ...EXIT_DEFAULTS, ...policy };
  const sorted = [...records].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const lastBad = sorted.map(r => r.diffs.length > 0).lastIndexOf(true);
  const window = sorted.slice(lastBad + 1);
  const distinct = field => new Set(window.map(r => r[field])).size;
  const commits = distinct('view');
  const days = window.length ? (Date.parse(window[window.length - 1].at) - Date.parse(window[0].at)) / DAY_MS : 0;
  const registryChanges = Math.max(0, distinct('registry') - 1);
  const toolchainChanges = Math.max(0, distinct('toolchain') - 1);
  const missing = [];
  if (commits < p.minCommits) missing.push(`commits ${commits}/${p.minCommits}`);
  if (days < p.minDays) missing.push(`ημέρες ${days.toFixed(1)}/${p.minDays}`);
  if (registryChanges < p.minRegistryChanges) missing.push(`αλλαγές μητρώου ${registryChanges}/${p.minRegistryChanges}`);
  if (toolchainChanges < p.minToolchainChanges) missing.push(`αλλαγές toolchain ${toolchainChanges}/${p.minToolchainChanges}`);
  return {
    ready: missing.length === 0, missing, commits, days, registryChanges, toolchainChanges,
    lastDivergenceAt: lastBad >= 0 ? sorted[lastBad].at : null,
  };
}

/** Η λειτουργία που ισχύει ΤΩΡΑ: CI/env ⇒ off · `cache` με επιστροφή σε σκιά ⇒ `shadow`. */
function effectiveMode(settings, env, state) {
  if (env.CI || env.DOMAIN_VOCAB_NO_CACHE === '1' || settings.mode === 'off') return 'off';
  if (settings.mode === 'cache' && state.demoted) return 'shadow';
  return settings.mode;
}

/** Απόκλιση: η μνήμη πετιέται και η `cache` γυρίζει σε σκιά (η γραμμή jsonl γράφεται για ΚΑΘΕ σύγκριση, στο `logCompare`). */
function onDivergence(root, settings, at, diffs) {
  fs.rmSync(path.join(root, CACHE_REL), { recursive: true, force: true });
  if (settings.mode === 'cache') {
    try {
      writeFileAtomic(path.join(root, STATE_REL), JSON.stringify({ demoted: { at, diffs: diffs.length } }));
    } catch { /* μόνο ταχύτητα */ }
  }
}

/**
 * Τρέχει τη `measure` κατά τη λειτουργία. Επιστρέφει `{ result, cache }`· το `result` είναι ΠΑΝΤΑ της κρύας όταν
 * τρέχει κρύα (σκιά · δείγμα · επιστροφή σε σκιά).
 *
 * @param {object} args `{ measure, opts, cfg, source, root, env?, toolchain?, divergenceDir?, now? }`
 */
function runCached(args) {
  const { measure, opts, cfg, source, root, env = process.env } = args;
  const settings = cacheSettings(cfg);
  const statePath = path.join(root, STATE_REL);
  const mode = effectiveMode(settings, env, readState(statePath));
  if (mode === 'off' || typeof source.keyOf !== 'function') return { result: measure(opts), cache: { mode: 'off' } };
  const toolchain = args.toolchain === undefined ? toolchainDigest() : args.toolchain;
  const pack = openPack(path.join(root, CACHE_REL), namespaceOf(cfg, toolchain), SCHEMA);
  const memo = createScanMemo(pack, source.keyOf);
  const sampled = mode === 'cache' && isSampled(opts.files || source.files, memo.key, settings.sampleEvery);
  const warm = measure({ ...opts, memo });
  const info = { mode, demoted: settings.mode === 'cache' && mode === 'shadow', sampled, counts: { ...pack.counts } };
  if (mode === 'cache' && !sampled) {
    pack.persist();
    return { result: warm, cache: info };
  }
  const cold = measure(opts);
  const diffs = compareResults(cold, warm);
  const at = (args.now || (() => new Date().toISOString()))();
  const view = viewFingerprint(opts.files || source.files, memo.key);
  appendRun(args.divergenceDir === undefined ? timingDir(root) : args.divergenceDir,
    runRecord({ at, settings, mode, sampled, view, cfg, toolchain, diffs }), args.logMaxBytes);
  if (diffs.length) onDivergence(root, settings, at, diffs);
  else pack.persist();
  return { result: cold, cache: { ...info, diffs: diffs.length } };
}

/** Η γραμμή της αναφοράς για τη μνήμη. */
function formatCacheLine(cache) {
  if (!cache || cache.mode === 'off') return '   μνήμη: off (κρύα σάρωση)';
  const label = cache.demoted ? 'σκιά (ΕΠΙΣΤΡΟΦΗ από cache μετά από απόκλιση)'
    : cache.mode === 'cache' ? (cache.sampled ? 'cache · ΔΕΙΓΜΑ (+κρύα)' : 'cache') : 'σκιά';
  const verdict = cache.diffs === undefined ? ''
    : cache.diffs ? ` · ⚠️ ΑΠΟΚΛΙΣΗ ${cache.diffs} πεδίου(ων) από την κρύα, η μνήμη πετάχτηκε (${DIVERGENCE_FILE})`
      : ' · ίδιο με την κρύα σάρωση';
  return `   μνήμη: ${label} · ${cache.counts.hits} hits / ${cache.counts.misses} misses${verdict}`;
}

/**
 * Οι γραμμές της αναφοράς. Το «0 εκτελέσεις» λέγεται ΔΙΑΚΡΙΤΑ και ΠΟΤΕ ως «0 αποκλίσεις»: χωρίς σύγκριση δεν
 * αποδείχθηκε τίποτα (το «0 = κανείς δεν κοίταξε» που απαγορεύει το έργο).
 */
function formatExitReport({ records, skipped }, policy = EXIT_DEFAULTS) {
  const lines = [];
  if (!records.length) {
    lines.push('   ημερολόγιο: 0 εκτελέσεις — καμία σύγκριση ακόμη, άρα ΚΑΜΙΑ απόδειξη (ούτε υπέρ ούτε κατά)');
  } else {
    const divergences = records.filter(r => r.diffs.length > 0).length;
    lines.push(`   ημερολόγιο: ${records.length} εκτελέσεις · ${divergences} αποκλίσεις`);
  }
  const r = shadowExitReport(records, policy);
  lines.push(r.ready ? '   έξοδος από τη σκιά: ΠΛΗΡΟΥΤΑΙ — απόφαση ανθρώπου (`cache.mode`: "cache")'
    : `   έξοδος από τη σκιά: ΟΧΙ — λείπουν: ${r.missing.join(' · ')}`);
  if (r.lastDivergenceAt) lines.push(`   τελευταία απόκλιση: ${r.lastDivergenceAt} (το ρολόι μετρά από εκεί)`);
  if (skipped) lines.push(`   ⚠️ ${skipped} κατεστραμμένη(ες) γραμμή(ές) παραλείφθηκαν`);
  return lines;
}

/** `--cache-report`: ΑΝΑΦΟΡΑ, όχι πύλη ⇒ επιστρέφει πάντα 0. */
function printCacheReport({ root, cfg, dir, log = console.log }) {
  const settings = cacheSettings(cfg);
  const logDir = dir === undefined ? timingDir(root) : dir;
  const file = logDir ? path.join(logDir, DIVERGENCE_FILE) : null;
  log(`📊 CHECK 3.73 — μνήμη σάρωσης · λειτουργία: ${settings.mode} · αρχείο: ${file || 'κανένα (εκτός git)'}`);
  for (const line of formatExitReport(file ? readRunLog(file) : { records: [], skipped: 0 }, settings.exit)) log(line);
  return 0;
}

module.exports = {
  SCHEMA, CACHE_REL, STATE_REL, DIVERGENCE_FILE, MODES, DEFAULTS, EXIT_DEFAULTS, LOG_MAX_BYTES,
  cacheSettings, toolchainDigest, namespaceOf, createScanMemo, viewFingerprint, isSampled, compareResults,
  appendRun, readRunLog, shadowExitReport, formatExitReport, printCacheReport, runCached, formatCacheLine,
};
