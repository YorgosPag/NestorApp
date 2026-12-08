#!/usr/bin/env node
/**
 * ADR-863 — ΓΕΝΝΗΤΟΡΑΣ ΤΗΣ ΑΠΟΔΟΣΗΣ ΑΔΕΙΩΝ ΓΙΑ Ο,ΤΙ ΔΙΑΝΕΜΕΤΑΙ.
 *
 * «Οι άδειες NOTICE απαιτούν το κείμενό τους να **συνοδεύει τα αντίγραφα**. Ό,τι κατεβαίνει
 *  στον browser είναι αντίγραφο. Το συνοδεύει;»
 *
 * **ΜΙΑ ΠΗΓΗ**: η απογραφή και η απόφαση άδειας είναι **αυτές του CHECK 12** — `runLicenseInventory`
 * + `resolveLicense` + `.license-policy.json`. Δεύτερη λίστα αδειών οπουδήποτε θα ήταν ADR-749
 * σε μικρογραφία. Το «απαιτεί απόδοση;» είναι το `requiresAttribution` της **ίδιας** πολιτικής,
 * που ρωτά και το CHECK 3.69 για τις γραμματοσειρές.
 *
 * CLI:
 *   node scripts/generate-third-party-notices.js            # γράφει τα artifacts
 *   node scripts/generate-third-party-notices.js --report   # μόνο λογιστική, καμία εγγραφή
 *
 * @module scripts/generate-third-party-notices
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const I = require('./lib/license-policy/inventory');
const P = require('./lib/license-policy/policy');
const J = require('./lib/license-policy/judge');
const T = require('./lib/third-party-notices/texts');
const G = require('./lib/third-party-notices/judge');
const S = require('./lib/third-party-notices/surfaces');
const R = require('./lib/third-party-notices/render');
const { openGateInput } = require('./lib/gate-input');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'third-party');
const NOTICES_FILE = path.join(OUT_DIR, 'THIRD_PARTY_NOTICES.txt');
const SBOM_FILE = path.join(OUT_DIR, 'sbom.json');
/**
 * ADR-863 Φ3 — ο **συμπαγής** κατάλογος που διαβάζει η σελίδα `/open-source`.
 * Ζει δίπλα στα αδέλφια του: **ένας** φάκελος, **ένα** αποτύπωμα, καμία τρίτη αυθεντία.
 */
const INDEX_FILE = path.join(OUT_DIR, 'index.json');

/**
 * Το αποτύπωμα των **εισόδων**. Πρότυπο CHECK 3.33/3.34: ένα παραγόμενο artifact χωρίς
 * αποτύπωμα **παλιώνει σιωπηλά** — μετρημένα τέσσερις φορές σε αυτό το repo.
 * ⚠️ **Ποτέ `mtime`** (μάθημα 3.33): περιεχόμενο, με σταθερή σειρά.
 *
 * `input` (ADR-924 · CHECK 3.107): τα bytes ΤΗΣ ΕΙΣΟΔΟΥ — με `--index` του commit, όπου ένα untracked `licenses/*`
 * ή μια αστάδιοποίητη πολιτική ΔΕΝ υπάρχουν (σενάριο c0f). Χωρίς `input` ⇒ ο δίσκος, ανοιγμένος μόνο εδώ. Οι σχετικές
 * διαδρομές που μπαίνουν στο hash είναι οι ίδιες με πριν ⇒ ίδιες είσοδοι, ίδιο αποτύπωμα.
 */
function inputsFingerprint(input) {
  const source = input || openGateInput({ root: ROOT });
  const hash = crypto.createHash('sha256');
  const files = [
    I.LOCKFILE,
    P.POLICY_FILE_NAME,
    S.SNAPSHOT_FILE,
    ...listCanonical(source).map((name) => `${T.CANONICAL_DIR}/${name}`),
  ];
  for (const rel of files) {
    hash.update(rel);
    hash.update('\0');
    hash.update(source.readBytes(rel) || Buffer.from('<απόν>'));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** Τα ονόματα των κανονικών κειμένων ΤΗΣ ΕΙΣΟΔΟΥ (ταξινομημένα) — με `--index` μόνο τα tracked. */
function listCanonical(input) {
  return (input.children(T.CANONICAL_DIR) || { files: [] }).files;
}

/** Η πολιτική ΤΗΣ ΕΙΣΟΔΟΥ που δεν διαβάζεται ⇒ σφάλμα ΜΕ ΟΝΟΜΑ, ποτέ «καμία παραβίαση». */
function loadPolicyOrThrow(input) {
  const loaded = P.loadPolicy(P.POLICY_FILE_NAME, input);
  if (!loaded.ok) throw new Error(`${P.POLICY_FILE_NAME}: ${loaded.error}`);
  return loaded.policy;
}

/**
 * ADR-924 §8.14 (Βήμα 8): η απογραφή (`pnpm licenses list`) περιγράφει το **εγκατεστημένο** δέντρο. Κρίνεται μόνο όταν
 * αυτό είναι το δέντρο του lockfile ΤΗΣ ΕΙΣΟΔΟΥ (με `--index`: του commit)· αλλιώς ρητό «unmeasurable», ποτέ πράσινο.
 * Ο ίδιος έλεγχος με το CHECK 12 (`checkLockfileDrift`), όχι δεύτερη υλοποίηση· `worktree` = το lockfile της `input`.
 * @returns {string|null} η αιτία, ή `null` όταν το εγκατεστημένο δέντρο είναι in-sync
 */
function lockfileUnmeasurable(input) {
  const drift = I.checkLockfileDrift({ repoRoot: input.root, source: 'worktree', input });
  return drift.state === 'in-sync' ? null : `unmeasurable — ${drift.detail} (τρέξε pnpm install)`;
}

/** Τι άδεια **είναι** το πακέτο — με τη λογική του CHECK 12, όχι δεύτερη υλοποίηση. */
function licenseOf(policy, pkg) {
  const resolved = J.resolveLicense(policy, pkg);
  return resolved.drift ? pkg.license : resolved.license;
}

/**
 * Ένα «υποκείμενο κρίσης» ανά πακέτο: ταυτότητα, άδεια, επιφάνεια, κείμενο. `input` = η είσοδος της πύλης (κανονικά
 * κείμενα του commit)· τα κείμενα του πακέτου είναι περιβάλλον της `input.root` (αυθεντία `environment-read`).
 */
function subjectOf(policy, snapshot, pkg, input) {
  const license = licenseOf(policy, pkg);
  const requiresAttribution = P.requiresAttribution(policy, license);
  return {
    id: pkg.id,
    name: pkg.name,
    version: pkg.version,
    license,
    requiresAttribution,
    surface: S.surfaceOf(snapshot, pkg.name),
    text: T.resolveNoticeText(input.root, pkg, license, { input }),
  };
}

/**
 * `input` (ADR-924): η είσοδος της πύλης — η CHECK 3.84 δίνει την όψη του commit (`--index`)· ο ίδιος ο γεννήτορας
 * (`main`) μετρά τον δίσκο, γιατί γράφει από τον δίσκο. Η ρίζα είναι ΠΑΝΤΑ η ρίζα της εισόδου.
 * @returns {{ok: true, verdict, subjects, snapshot, fingerprint} | {ok: false, detail: string}}
 */
function measure({ input } = {}) {
  const gateInput = input || openGateInput({ root: ROOT });
  const unmeasurable = lockfileUnmeasurable(gateInput);
  if (unmeasurable) return { ok: false, detail: unmeasurable };
  const inventory = I.runLicenseInventory({ cwd: gateInput.root });
  if (!inventory.packages) {
    return { ok: false, detail: `απογραφή (${inventory.outcome}): ${inventory.detail || inventory.stderr || ''}` };
  }
  const loaded = S.loadSnapshot(gateInput.root, { input: gateInput });
  if (!loaded.ok) return { ok: false, detail: loaded.detail };

  const policy = loadPolicyOrThrow(gateInput);
  const subjects = inventory.packages.map((pkg) => subjectOf(policy, loaded.snapshot, pkg, gateInput));
  const verdict = G.judge(subjects);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  verdict.rows = verdict.rows.map((row) => ({ ...byId.get(row.id), ...row }));
  return { ok: true, verdict, subjects, snapshot: loaded.snapshot, fingerprint: inputsFingerprint(gateInput) };
}

/** Κλειστή λογιστική — κάθε κάδος τυπώνεται **και στο μηδέν**. */
function printReport(m) {
  console.log(`📋 ADR-863 — απόδοση αδειών · στοιχεία: ${m.verdict.rows.length} · αποτύπωμα: sha256:${m.fingerprint.slice(0, 12)}…`);
  if (m.snapshot.measured !== true) {
    console.log(`   ⏳ Η ΕΠΙΦΑΝΕΙΑ ΔΕΝ ΕΧΕΙ ΜΕΤΡΗΘΕΙ: το ${S.SNAPSHOT_FILE} περιμένει σπορά από το CI.`);
  }
  for (const state of Object.values(G.STATES)) {
    const mark = G.BLOCKING.includes(state) ? '⛔' : (G.RATCHETED.includes(state) ? '🔴' : '✅');
    console.log(`   ${mark} ${state.padEnd(26)} ${m.verdict.tally[state]}`);
  }
  const total = Object.values(m.verdict.tally).reduce((a, b) => a + b, 0);
  if (total !== m.verdict.rows.length) {
    throw new Error(`ADR-863 — η λογιστική δεν κλείνει: ${total} ≠ ${m.verdict.rows.length}`);
  }
  for (const row of [...m.verdict.blocking, ...m.verdict.ratcheted].slice(0, 20)) {
    console.log(`\n   ${row.state}: ${row.id}\n      ${row.detail}`);
  }
}

function write(m) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const meta = { generatedAt: new Date().toISOString(), fingerprint: m.fingerprint };
  fs.writeFileSync(NOTICES_FILE, R.renderNotices(m.verdict, meta), 'utf8');
  fs.writeFileSync(SBOM_FILE, R.renderSbom(m.verdict, meta), 'utf8');
  // ⚠️ Το `measured` ΔΕΝ είναι διακοσμητικό: χωρίς αυτό η οθόνη δεν μπορεί να ξεχωρίσει
  //    το «κανένα δεν διανέμεται» από το «κανείς δεν κοίταξε ακόμη» (ADR-863 Φ3).
  fs.writeFileSync(INDEX_FILE, R.renderIndex(m.verdict, { ...meta, measured: m.snapshot.measured }), 'utf8');
  console.log(`✅ ${path.relative(ROOT, NOTICES_FILE)} · ${path.relative(ROOT, SBOM_FILE)} · ${path.relative(ROOT, INDEX_FILE)}`);
  console.log(`   αποδόθηκαν: ${R.attributedCount(m.verdict)} · αποτύπωμα sha256:${m.fingerprint.slice(0, 12)}…`);
}

function main(argv) {
  const m = measure();
  if (!m.ok) {
    console.error(`❌ ADR-863 — αδύνατη η μέτρηση: ${m.detail}`);
    return 1;
  }
  printReport(m);
  if (!argv.includes('--report')) write(m);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = {
  ROOT, NOTICES_FILE, SBOM_FILE, INDEX_FILE, inputsFingerprint, listCanonical, loadPolicyOrThrow, lockfileUnmeasurable,
  licenseOf, subjectOf, measure, printReport, main,
};
