#!/usr/bin/env node
/**
 * CHECK 3.16 — Firestore Rules Test Coverage Static Analyzer
 *
 * Zero-tolerance pre-commit gate that ensures every top-level match block
 * in `firestore.rules` is covered by either a test suite registered in
 * `tests/firestore-rules/_registry/coverage-manifest.ts` or an explicit
 * pending list entry — and that every registered test file actually
 * declares the correct `COVERAGE` export and iterates the matrix.
 *
 * Why this exists:
 *   2026-04-11 incident — the entity_audit_trail rule shipped with its
 *   super_admin short-circuit in the wrong position of the allow-read
 *   OR-chain. Super-admin reads returned `permission-denied`. CHECK 3.15
 *   caught the missing composite index (Bug #2), but nothing caught the
 *   broken rule shape (Bug #1). This check closes the gap — it is the
 *   third pillar alongside CHECK 3.10 (client query companyId) and
 *   CHECK 3.15 (index coverage).
 *
 * How it works:
 *   1. Parse firestore.rules → every top-level match block with first
 *      OR leg of its allow-read expression (via _shared/firestore-rules-parser.js).
 *   2. Parse coverage-manifest.ts via the TypeScript AST → extract
 *      FIRESTORE_RULES_COVERAGE (collection, pattern, testFile) and
 *      FIRESTORE_RULES_PENDING (string array).
 *   3. Validation A — every block must be in one of the two lists.
 *   4. Validation B — every coverage entry must have an existing test file.
 *   5. Validation C — each test file must export `COVERAGE` referencing the
 *      correct collection name (regex scan of the test file source).
 *   6. Validation D — each test file must contain `for (const cell of COVERAGE.matrix)`
 *      so the matrix is iterated rather than hand-copied (drift prevention).
 *   7. Validation E — for every `tenant_direct` coverage entry, the first
 *      OR leg of the corresponding rule's allow-read must be `isSuperAdminOnly()`.
 *   8b. Validation G — ΚΑΜΙΑ ΜΗΤΡΑ ΔΕΝ ΕΙΝΑΙ ΜΕΡΙΚΗ ΣΙΩΠΗΛΑ (ADR-298 Α21.16):
 *       κάθε εγγραφή δηλώνει και τα 35 κελιά (7 πρόσωπα × 5 πράξεις) — είτε ως
 *       κελί που ΕΚΤΕΛΕΙΤΑΙ, είτε ως εξαίρεση με λόγο/ιδιοκτήτη/ημερομηνία
 *       επανεξέτασης — με ratchet στο ΕΙΔΟΣ του χρέους. Ο μόνος έλεγχος εδώ που
 *       ΦΟΡΤΩΝΕΙ το μητρώο αντί να το διαβάζει με AST, γιατί η μήτρα δεν είναι
 *       literal: είναι κλήση συνάρτησης. Μηχανή: `lib/firestore-rules/`.
 *   8. Validation F — no two top-level blocks may share a match PATH. Firestore
 *      unions the `allow` of every matching block, so a second block silently
 *      cancels the stricter one. Added 2026-09-08 (ADR-841 §7 Α21.14.8) after
 *      `leads`/`opportunities`/`activities` each carried two blocks for 8 months
 *      and the PR-1D security tightening never took effect. The sibling gate
 *      CHECK 3.19 had this validation from the start; the Firestore side did not.
 *
 * The manifest carries NO line ranges, deliberately — see ADR-841 §7 Α21.14. Matching is
 * by IDENTITY (collection name), and the location of each rule block is GENERATED on
 * demand via `--map`, so it can never go stale. The former `rulesRange` field was parsed
 * and never compared; measured 2026-09-08, 124 of 127 entries pointed at the wrong line
 * (98%), the worst by 1853 lines. Removing it follows the practice of the tools this repo
 * already treats as the baseline standard: PHPStan states "No line numbers" as a
 * deliberate trade-off, and ESLint bulk suppressions (v9.24+) store no line at all.
 *
 * CLI:
 *   node scripts/check-firestore-rules-test-coverage.js                # staged (no targets)
 *   node scripts/check-firestore-rules-test-coverage.js --map          # collection → rules lines
 *   node scripts/check-firestore-rules-test-coverage.js --all          # full scan
 *   node scripts/check-firestore-rules-test-coverage.js --verbose      # extra output
 *   node scripts/check-firestore-rules-test-coverage.js file1 file2    # explicit targets
 *
 * Exit codes:
 *   0 — no violations
 *   1 — one or more violations (commit blocked)
 *
 * See ADR-298 §3.4.
 *
 * @since 2026-04-11 (ADR-298 Phase A)
 */

'use strict';

const path = require('node:path');
const ts = require('typescript');
const { openGateInput, INDEX_FLAG } = require('./lib/gate-input');

const {
  parseFirestoreRules,
  findDuplicateMatchPaths,
  validateSuperAdminShortCircuit,
} = require('./_shared/firestore-rules-parser');
const { renderRulesLocationMap } = require('./_shared/rules-location-map');
const {
  validateCompleteness,
  generateBaseline,
} = require('./lib/firestore-rules/completeness');

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RULES_FILE = path.join(PROJECT_ROOT, 'firestore.rules');
const MANIFEST_FILE = path.join(
  PROJECT_ROOT,
  'tests',
  'firestore-rules',
  '_registry',
  'coverage-manifest.ts',
);
const BIM_TIERS_FILE = path.join(
  PROJECT_ROOT,
  'tests',
  'firestore-rules',
  '_registry',
  'bim-tiers.ts',
);

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const targets = args.filter((a) => !a.startsWith('--'));
// ADR-924 — η είσοδος της πύλης, νωχελικά: με `--index` (εκτελεστής) κανόνες · μητρώο · tests ΤΟΥ COMMIT.
let gateInputMemo = null;
const gateInput = () => (gateInputMemo = gateInputMemo || openGateInput({ root: PROJECT_ROOT, index: flags.has(INDEX_FLAG) }));
const MODE_ALL = flags.has('--all');
const VERBOSE = flags.has('--verbose');
/** 🏆 Ο **παραγόμενος** δείκτης προς τους κανόνες — δες ADR-841 §7 Α21.14. */
const MODE_MAP = flags.has('--map');
/**
 * Σπορά της baseline της Validation G **από το ίδιο εκτελέσιμο με τον έλεγχο**.
 *
 * ⚠️ ΟΧΙ ξεχωριστό script — είναι το ρητό μάθημα του ADR-749: τέσσερις
 * υλοποιήσεις σε πέντε διαλέκτους έδιναν **τρεις αριθμούς** για το ίδιο δέντρο,
 * και το ratchet συνέκρινε `τρέχον(μηχανή Α)` με `baseline(μηχανή Β)`. Πρότυπο:
 * PHPStan / ESLint / detekt — `--generate-baseline` **μέσα** στον έλεγχο.
 */
const MODE_GENERATE_BASELINE = flags.has('--generate-baseline');

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

const C = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
  reset: '\x1b[0m',
};

function log(msg) {
  process.stdout.write(`${msg}\n`);
}

// ---------------------------------------------------------------------------
// Manifest parser — TypeScript AST walker
// ---------------------------------------------------------------------------

/**
 * @typedef {{ collection: string, pattern: string, testFile: string }} ManifestEntry
 * @typedef {{ coverage: ManifestEntry[], pending: string[] }} ParsedManifest
 */

/**
 * 🔑 **SSoT — ΕΝΑΣ περιπατητής top-level `const`.** Δύο parsers (manifest, bim-tiers)
 * έκαναν το ίδιο: «διάτρεξε τα top-level `const`, ξεχώρισε με το ΟΝΟΜΑ, δώσε τον
 * initializer». Το jscpd το μέτρησε ως κλώνο *(2026-09-08)* — ίδια δομή, άλλα ονόματα,
 * ακριβώς το είδος που το `ssot:discover` (name/regex) δεν βλέπει ποτέ.
 *
 * @param {ts.SourceFile} sourceFile
 * @param {Record<string, (init: ts.Expression | undefined) => void>} handlers
 */
function forEachTopLevelConst(sourceFile, handlers) {
  ts.forEachChild(sourceFile, (node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const decl of node.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name)) continue;
      const handler = handlers[decl.name.text];
      if (handler) handler(decl.initializer);
    }
  });
}

/**
 * 🔑 **SSoT — ΕΝΑΣ περιπατητής `[{…}, …] as const`.** Καλεί το `onEntry` με χάρτη
 * *όνομα ιδιότητας → κόμβος αρχικοποιητή*· ο καλών αποφασίζει τι τον ενδιαφέρει και
 * πώς το διαβάζει. Το «ποιες ιδιότητες» ήταν η ΜΟΝΗ διαφορά των δύο αντιγράφων.
 *
 * @param {ts.Expression | undefined} init
 * @param {(props: Record<string, ts.Expression>) => void} onEntry
 */
function forEachConstObjectEntry(init, onEntry) {
  if (!init) return;
  const arr = unwrapAsConst(init);
  if (!arr || !ts.isArrayLiteralExpression(arr)) return;

  for (const el of arr.elements) {
    if (!ts.isObjectLiteralExpression(el)) continue;
    /** @type {Record<string, ts.Expression>} */
    const props = {};
    for (const prop of el.properties) {
      if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
      props[prop.name.text] = prop.initializer;
    }
    onEntry(props);
  }
}

/**
 * Η τιμή μιας ιδιότητας ΜΟΝΟ αν είναι κυριολεκτική συμβολοσειρά — αλλιώς `null`.
 * (Οι κατασκευαστές πίνακα ζουν σε κλήσεις συναρτήσεων και δεν διαβάζονται εδώ.)
 *
 * @param {ts.Expression | undefined} node
 * @returns {string | null}
 */
function stringProp(node) {
  return node && ts.isStringLiteral(node) ? node.text : null;
}

/**
 * @returns {ParsedManifest}
 */
function parseManifest(input = gateInput()) {
  const source = input.read(MANIFEST_FILE) ?? '';
  const sourceFile = ts.createSourceFile(
    MANIFEST_FILE,
    source,
    ts.ScriptTarget.Latest,
    true,
  );

  /** @type {ManifestEntry[]} */
  const coverage = [];
  /** @type {string[]} */
  const pending = [];

  forEachTopLevelConst(sourceFile, {
    FIRESTORE_RULES_COVERAGE: (init) => extractCoverageArray(init, coverage),
    FIRESTORE_RULES_PENDING: (init) => extractPendingArray(init, pending),
  });

  return { coverage, pending };
}

/**
 * Walk an array literal of object literals and extract (collection, pattern,
 * testFile) from each entry. Anything that does not look like a
 * straightforward string/number literal is silently skipped — the matrix
 * builders live in function calls and are not parsed here.
 *
 * @param {ts.Expression | undefined} init
 * @param {ManifestEntry[]} out
 */
function extractCoverageArray(init, out) {
  // ⛔ **Κανένα `rulesRange`** — αφαιρέθηκε στην Α21.14. Ήταν εύρος γραμμών που
  //    διαβαζόταν εδώ και **δεν συγκρινόταν πουθενά**: 124/127 μετρήθηκαν λάθος (98%).
  //    Η θέση παράγεται πλέον με `--map`, από το ίδιο το `firestore.rules`.
  forEachConstObjectEntry(init, (props) => {
    const entry = {
      collection: stringProp(props.collection) ?? '',
      pattern: stringProp(props.pattern) ?? '',
      testFile: stringProp(props.testFile) ?? '',
    };
    if (entry.collection && entry.testFile) out.push(entry);
  });
}

/**
 * @param {ts.Expression | undefined} init
 * @param {string[]} out
 */
function extractPendingArray(init, out) {
  if (!init) return;
  const arr = unwrapAsConst(init);
  if (!arr || !ts.isArrayLiteralExpression(arr)) return;
  for (const el of arr.elements) {
    if (ts.isStringLiteral(el)) out.push(el.text);
  }
}

/**
 * Unwrap `[...] as const` → `[...]`.
 *
 * @param {ts.Expression} expr
 * @returns {ts.Expression | null}
 */
function unwrapAsConst(expr) {
  if (ts.isAsExpression(expr)) return expr.expression;
  return expr;
}

// ---------------------------------------------------------------------------
// BIM tier SSoT parser — bim-tiers.ts (ADR-657, CHECK 3.16 tier conformance)
// ---------------------------------------------------------------------------

/**
 * @typedef {{ collection: string, requiredKeys: string[] | null }} BimTierEntry
 * @typedef {{ authoring: BimTierEntry[], presentation: BimTierEntry[], legacy: string[],
 *             serverAuthored?: string[] }} BimTiers
 */

/**
 * Parse `bim-tiers.ts` via the TypeScript AST — the same approach as
 * {@link parseManifest}. Extracts the two tier arrays (each a list of
 * `{ collection, requiredKeys }` object literals, `requiredKeys` being either
 * an array of string literals or the `null` keyword) plus the flat
 * `LEGACY_FLOORPLAN_CONTAINERS` string array.
 *
 * @returns {BimTiers}
 */
function parseBimTiers(input = gateInput()) {
  const source = input.read(BIM_TIERS_FILE) ?? '';
  const sourceFile = ts.createSourceFile(
    BIM_TIERS_FILE,
    source,
    ts.ScriptTarget.Latest,
    true,
  );

  /** @type {BimTierEntry[]} */
  const authoring = [];
  /** @type {BimTierEntry[]} */
  const presentation = [];
  /** @type {string[]} */
  const legacy = [];
  /** @type {string[]} */
  const serverAuthored = [];

  forEachTopLevelConst(sourceFile, {
    BIM_AUTHORING_COLLECTIONS: (init) => extractTierEntries(init, authoring),
    BIM_PRESENTATION_COLLECTIONS: (init) => extractTierEntries(init, presentation),
    // Same shape as FIRESTORE_RULES_PENDING (a `[...] as const` string array).
    LEGACY_FLOORPLAN_CONTAINERS: (init) => extractPendingArray(init, legacy),
    // ADR-340 §3.13 Β — blocks no client may write (same `[...] as const` string-array shape).
    SERVER_AUTHORED_BIM_COLLECTIONS: (init) => extractPendingArray(init, serverAuthored),
  });

  return { authoring, presentation, legacy, serverAuthored };
}

/**
 * Walk a `[{ collection, requiredKeys }, ...] as const` array literal.
 *
 * @param {ts.Expression | undefined} init
 * @param {BimTierEntry[]} out
 */
function extractTierEntries(init, out) {
  forEachConstObjectEntry(init, (props) => {
    const collection = stringProp(props.collection);
    if (!collection) return;
    // `requiredKeys`: either an array of string literals, or the `null` keyword
    // (legacy / raster tiers declare no required keys).
    const rk = props.requiredKeys;
    const requiredKeys =
      rk && ts.isArrayLiteralExpression(rk)
        ? rk.elements.filter(ts.isStringLiteral).map((n) => n.text)
        : null;
    out.push({ collection, requiredKeys });
  });
}

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------

/** @typedef {{ kind: string, message: string, location?: string, hint?: string }} Violation */

/**
 * @param {ParsedManifest} manifest
 * @param {import('./_shared/firestore-rules-parser').RuleBlock[]} blocks
 * @returns {Violation[]}
 */
function validateOrphans(manifest, blocks) {
  const known = new Set([
    ...manifest.coverage.map((c) => c.collection),
    ...manifest.pending,
  ]);

  /** @type {Violation[]} */
  const violations = [];
  for (const block of blocks) {
    if (known.has(block.collection)) continue;
    violations.push({
      kind: 'orphan_collection',
      message: `match /${block.collection}/{id} has no manifest entry and is not pending`,
      location: `firestore.rules:${block.lineStart}`,
      hint: orphanHint(block.collection, block.lineStart, block.lineEnd),
    });
  }
  return violations;
}

/**
 * 🔴 **Validation F — ΜΙΑ ΔΙΑΔΡΟΜΗ, ΕΝΑ ΜΠΛΟΚ** *(ADR-841 §7 Α21.14.8)*
 *
 * Στο Firestore, όταν πολλά `match` ταιριάζουν στην ίδια διαδρομή, το `allow` είναι η
 * **ΕΝΩΣΗ** τους: αρκεί **ένα** να επιτρέψει. Άρα δύο μπλοκ για την ίδια διαδρομή δεν
 * είναι «διπλότυπο κώδικα» — είναι **σιωπηλή ακύρωση του αυστηρότερου**.
 *
 * 🔴 **ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ ΠΟΥ ΤΗ ΓΕΝΝΗΣΕ**: `leads` / `opportunities` / `activities` είχαν η
 * καθεμία **δύο** μπλοκ, από δύο PR της ίδιας εκστρατείας (2026-01-29). Η αυστηροποίηση
 * του δεύτερου γράφτηκε, πέρασε review, μπήκε στο main — και **δεν ίσχυσε ΠΟΤΕ**, επειδή
 * δίπλα της έμεινε το χαλαρότερο. Μετρημένο 2026-09-08: **8 μήνες** ανενεργή.
 *
 * ⚠️ **ΓΙΑΤΙ ΚΑΜΙΑ ΠΥΛΗ ΔΕΝ ΤΟ ΕΙΔΕ**: το CHECK 3.16 ρωτούσε *«είναι κάθε μπλοκ
 * δηλωμένο;»* — και **και τα δύο** απαντούσαν «ναι» από την **ίδια** εγγραφή του
 * manifest. Το αδελφό **CHECK 3.19** είχε **Validation F** ακριβώς γι' αυτό *(διπλό
 * `@pathId` ⇒ BLOCK)*· η πλευρά του Firestore **δεν την είχε ποτέ**. Αυτή είναι.
 *
 * ⛔ **ZERO TOLERANCE, και ΜΟΝΟ τώρα**: μέχρι σήμερα θα μπλόκαρε **τρία υπάρχοντα**, γι'
 * αυτό η Α21.14.8 την άφησε ratchet *(`rules-location-map.test.js`, ομάδα Γ)*. Τα τρία
 * ενώθηκαν, ο μετρητής είναι **0**, και η μετατροπή σε φραγμό είναι η **τελευταία** πράξη
 * — όπως ακριβώς προβλεπόταν.
 *
 * 🔑 **Η ερώτηση γίνεται στη ΔΙΑΔΡΟΜΗ, όχι στη συλλογή**: το `collection` δίνει **40%
 * ψευδώς θετικά** στις υποσυλλογές *(`/rfqs/{id}/lines/{lineId}` vs `/rfqs/{id}`)* —
 * δοκιμάστηκε και μετρήθηκε. Άγκυρα: `rules-location-map.test.js`, ομάδα Γ.
 *
 * @param {import('./_shared/firestore-rules-parser').RuleBlock[]} blocks
 * @returns {Violation[]}
 */
function validateNoDuplicateMatchPaths(blocks) {
  /** @type {Violation[]} */
  const violations = [];
  for (const path of findDuplicateMatchPaths(blocks)) {
    const where = blocks.filter((b) => b.matchPath === path);
    violations.push({
      kind: 'duplicate_match_path',
      message:
        `match ${path} έχει ${where.length} μπλοκ — το allow είναι η ΕΝΩΣΗ τους, ` +
        'άρα το χαλαρότερο νικά και το αυστηρότερο δεν ισχύει ΠΟΤΕ',
      location: where.map((b) => `firestore.rules:${b.lineStart}`).join(' + '),
      hint: [
        '  → ΕΝΩΣΕ τα σε ΕΝΑ μπλοκ. ΜΗΝ σβήσεις απλώς το ένα: τα δύο συνήθως',
        '     διαφέρουν σε ΑΝΕΞΑΡΤΗΤΟΥΣ άξονες και το καθένα έχει δίκιο στον δικό του.',
        '  → ΠΡΙΝ σβήσεις οτιδήποτε, ΜΕΤΡΗΣΕ τη διαφορά — μην τη διαβάσεις:',
        '     FIRESTORE_RULES_FILE=<παραλλαγή> npm run test:firestore-rules',
        '     (το tests/firestore-rules/_harness/emulator.ts δέχεται τη μεταβλητή)',
        '  → Πρότυπο: ADR-841 §7 Α21.14.8 + tests/.../_harness/crm-owner-contract.ts',
      ].join('\n'),
    });
  }
  return violations;
}

function orphanHint(collection, lineStart, lineEnd) {
  return [
    '  → add to tests/firestore-rules/_registry/coverage-manifest.ts',
    '     FIRESTORE_RULES_COVERAGE array with a full matrix, OR',
    '  → add the string to FIRESTORE_RULES_PENDING to stage it:',
    `     '${collection}',   // lines ${lineStart}-${lineEnd}`,
  ].join('\n');
}

/**
 * @param {ParsedManifest} manifest
 * @returns {Violation[]}
 */
function validateTestFilesExist(manifest, input = gateInput()) {
  /** @type {Violation[]} */
  const violations = [];
  for (const entry of manifest.coverage) {
    if (!input.exists(entry.testFile)) {
      violations.push({
        kind: 'missing_test_file',
        message: `coverage entry for '${entry.collection}' points at a non-existent file`,
        location: entry.testFile,
        hint: `  → create ${entry.testFile} following the ADR-298 §3.3 template`,
      });
    }
  }
  return violations;
}

/**
 * Regex-check each test file for the required COVERAGE export and matrix loop.
 *
 * @param {ParsedManifest} manifest
 * @returns {Violation[]}
 */
function validateTestFileContract(manifest, input = gateInput()) {
  /** @type {Violation[]} */
  const violations = [];
  for (const entry of manifest.coverage) {
    const src = input.read(entry.testFile);
    if (src === null) continue;
    const exportPattern = new RegExp(
      `export\\s+const\\s+COVERAGE\\s*=\\s*FIRESTORE_RULES_COVERAGE\\s*\\.find\\s*\\(\\s*\\(?[a-zA-Z_]+\\)?\\s*=>\\s*[a-zA-Z_]+\\.collection\\s*===\\s*['"]${escapeRegex(entry.collection)}['"]`,
    );
    if (!exportPattern.test(src)) {
      violations.push({
        kind: 'missing_coverage_export',
        message: `${entry.testFile} does not export a COVERAGE matching '${entry.collection}'`,
        location: entry.testFile,
        hint: `  → add: export const COVERAGE = FIRESTORE_RULES_COVERAGE.find(c => c.collection === '${entry.collection}')!`,
      });
    }

    if (!/for\s*\(\s*const\s+cell\s+of\s+COVERAGE\.matrix\s*\)/.test(src)) {
      violations.push({
        kind: 'missing_matrix_loop',
        message: `${entry.testFile} does not iterate COVERAGE.matrix — cells may drift from the manifest`,
        location: entry.testFile,
        hint: '  → wrap every describe() block in: for (const cell of COVERAGE.matrix) { ... }',
      });
    }
  }
  return violations;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @param {ParsedManifest} manifest
 * @param {import('./_shared/firestore-rules-parser').RuleBlock[]} blocks
 * @returns {Violation[]}
 */
function validateRuleShape(manifest, blocks) {
  // Phase A scope: apply the super_admin short-circuit check ONLY to
  // collections with the `immutable` pattern — this is the Bug #1 class
  // that motivated the ADR. Phase B/C expand to tenant_direct after the
  // legacy rule ordering backlog is cleaned up.
  const targets = manifest.coverage
    .filter((c) => c.pattern === 'immutable')
    .map((c) => c.collection);
  const shapeViolations = validateSuperAdminShortCircuit(blocks, targets);

  return shapeViolations.map((v) => ({
    kind: 'rule_shape_violation',
    message:
      v.problem === 'missing_super_admin_short_circuit'
        ? `allow read: first OR leg is '${v.actualFirstLeg ?? '<empty>'}', expected isSuperAdminOnly() (Bug #1 shape)`
        : `allow read: no explicit allow-read expression found`,
    location: `firestore.rules:${v.lineStart} (${v.collection})`,
    hint: '  → reorder the OR-chain so isSuperAdminOnly() is the first leg (see ADR-195 Phase 10)',
  }));
}

// ---------------------------------------------------------------------------
// BIM tier conformance (ADR-657) — the RATCHET
// ---------------------------------------------------------------------------
//
// Because firestore.rules is LIVE, this validator continuously re-proves the
// deployed rule text against the tier SSoT (bim-tiers.ts). For every match
// block whose collection is a floorplan_* / *floorplans, it asserts:
//   (a) it is in EXACTLY ONE tier list                         (untiered/double)
//   (b) allow-read calls the helper its tier mandates          (wrong_read_helper)
//   (c) allow-create keys match bim-tiers.ts requiredKeys       (drift/wrong helper)
//   (d) allow-update / allow-delete grant NO ownership OR-leg   (ownership_write_leg)
//   (e) allow-update / allow-delete call the tier write helper  (wrong_write_helper)
//   (f) a SERVER-AUTHORED block grants NO client write at all   (client_write_on_server_authored)
//       — replaces (c)(d)(e) for that block: there is no write leg left to qualify.
//   (g) every server-authored name is a tiered block that exists (orphan_server_authored)

/** The three tier-specific read helpers — a block must call exactly one. */
const BIM_READ_HELPERS = [
  'canReadBimAuthoring',
  'canReadBimPresentation',
  'canReadLegacyFloorplan',
];

/**
 * @param {string} collection
 * @returns {boolean} whether the block is a BIM/floorplan block the ratchet owns.
 */
function isBimFloorplanBlock(collection) {
  return /^floorplan_/.test(collection) || /floorplans$/.test(collection);
}

/**
 * Strip `//` and block comments so allow-expressions extract cleanly.
 *
 * @param {string} s
 * @returns {string}
 */
function stripRuleComments(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

/**
 * Extract the body of an `allow <op>: if ...;` expression from a match block,
 * with comments stripped and whitespace collapsed. Mirrors the shared parser's
 * `extractFirstAllowRead` but is parameterised by operation.
 *
 * @param {string} blockBody
 * @param {'create' | 'update' | 'delete'} op
 * @returns {string | null}
 */
function extractAllowExpr(blockBody, op) {
  const stripped = stripRuleComments(blockBody);
  const re = new RegExp(`allow\\s+${op}\\s*:\\s*if\\s+`);
  const m = re.exec(stripped);
  if (!m) return null;
  const after = stripped.slice(m.index + m[0].length);
  const semicolonIdx = after.indexOf(';');
  if (semicolonIdx < 0) return null;
  return after.slice(0, semicolonIdx).replace(/\s+/g, ' ').trim();
}

const CLIENT_WRITE_OPS = new Set(['write', 'create', 'update', 'delete']);

/**
 * Every `allow <ops>: if <expr>;` statement of a block that names a WRITE op — including the comma forms
 * (`allow create, update: if …`) and the umbrella `write`, which {@link extractAllowExpr} cannot see because it is
 * parameterised by ONE op. Comments stripped, whitespace collapsed.
 *
 * @param {string} blockBody
 * @returns {Array<{ ops: string[], expr: string }>}
 */
function extractWriteStatements(blockBody) {
  const stripped = stripRuleComments(blockBody);
  const statements = [];
  for (const m of stripped.matchAll(/allow\s+([a-z,\s]+?)\s*:\s*if\s+([^;]*);/g)) {
    const ops = m[1].split(',').map((op) => op.trim()).filter(Boolean);
    if (ops.some((op) => CLIENT_WRITE_OPS.has(op))) {
      statements.push({ ops, expr: m[2].replace(/\s+/g, ' ').trim() });
    }
  }
  return statements;
}

/**
 * (f) — **does this block deny every client write, and say so?** Why it fails, or `null` when it conforms.
 *
 * Two legs, both required: no write statement grants on anything but the literal `false`, AND the denial is DECLARED
 * for all three ops (`write`, or `create` + `update` + `delete`). Firestore is default-deny, so a block with no write
 * statement at all would also deny — but silence is indistinguishable from an omission, and the next edit that adds
 * `allow update` would look like filling a gap rather than re-opening a closed door.
 *
 * @param {string} blockBody
 * @returns {string | null}
 */
function serverAuthoredWriteDefect(blockBody) {
  const statements = extractWriteStatements(blockBody);
  const granting = statements.filter((s) => s.expr !== 'false');
  if (granting.length > 0) {
    return `grants a client write: ${granting.map((s) => `allow ${s.ops.join(', ')}: if ${s.expr}`).join(' · ')}`;
  }
  const denied = new Set(statements.flatMap((s) => s.ops));
  const declared = denied.has('write') || ['create', 'update', 'delete'].every((op) => denied.has(op));
  return declared ? null : 'does not declare the denial (no `allow write: if false`)';
}

/**
 * (g) — a server-authored name must be a tiered block that exists: the tier owns its READ gate, and a name with no
 * block is a declaration nobody enforces.
 *
 * @param {Set<string>} serverAuthored
 * @param {Set<string>} blockNames
 * @param {(name: string) => boolean} inExactlyOneTier
 * @returns {Violation[]}
 */
function orphanServerAuthored(serverAuthored, blockNames, inExactlyOneTier) {
  return [...serverAuthored]
    .filter((name) => !blockNames.has(name) || !inExactlyOneTier(name))
    .map((name) => ({
      kind: 'orphan_server_authored',
      collection: name,
      message: `SERVER_AUTHORED_BIM_COLLECTIONS names '${name}' but ${
        blockNames.has(name) ? 'it is not in exactly one tier list' : 'no match block exists'
      }`,
      location: 'tests/firestore-rules/_registry/bim-tiers.ts',
      hint: '  → every server-authored name needs a match block AND a tier (its read gate)',
    }));
}

/**
 * Extract the string-literal keys passed to `canCreateBimEntity([...])`.
 * Returns null if the call is absent (a wrong-helper condition).
 *
 * @param {string} createExpr
 * @returns {string[] | null}
 */
function extractCreateKeys(createExpr) {
  const marker = 'canCreateBimEntity(';
  const idx = createExpr.indexOf(marker);
  if (idx < 0) return null;
  let depth = 1;
  let i = idx + marker.length;
  const start = i;
  for (; i < createExpr.length && depth > 0; i++) {
    if (createExpr[i] === '(') depth++;
    else if (createExpr[i] === ')') depth--;
  }
  const inner = createExpr.slice(start, i - 1);
  return [...inner.matchAll(/['"]([^'"]+)['"]/g)].map((mm) => mm[1]);
}

/**
 * Order-insensitive set equality on two key lists.
 *
 * @param {readonly string[]} a
 * @param {readonly string[]} b
 * @returns {boolean}
 */
function keyListsEqual(a, b) {
  if (a.length !== b.length) return false;
  const sb = new Set(b);
  return a.every((k) => sb.has(k));
}

/**
 * @param {string} collection
 * @param {BimTiers} tiers
 * @returns {'authoring' | 'presentation' | null}
 */
function tierOf(collection, tiers) {
  if (tiers.authoring.some((e) => e.collection === collection)) return 'authoring';
  if (tiers.presentation.some((e) => e.collection === collection)) return 'presentation';
  return null;
}

/**
 * The core ratchet. Returns one Violation per failed assertion (each tagged
 * with `.collection` so the verbose report can group by block).
 *
 * @param {import('./_shared/firestore-rules-parser').RuleBlock[]} blocks
 * @param {BimTiers} tiers
 * @param {string[]} rulesLines
 * @returns {Violation[]}
 */
function validateBimTierConformance(blocks, tiers, rulesLines) {
  /** @type {Violation[]} */
  const violations = [];
  const authoringMap = new Map(tiers.authoring.map((e) => [e.collection, e.requiredKeys]));
  const presentationMap = new Map(tiers.presentation.map((e) => [e.collection, e.requiredKeys]));
  const legacySet = new Set(tiers.legacy);
  const serverAuthoredSet = new Set(tiers.serverAuthored ?? []);

  violations.push(...orphanServerAuthored(
    serverAuthoredSet,
    new Set(blocks.map((b) => b.collection)),
    (name) => authoringMap.has(name) !== presentationMap.has(name),
  ));

  for (const block of blocks) {
    const c = block.collection;
    if (!isBimFloorplanBlock(c)) continue;

    const loc = `firestore.rules:${block.lineStart} (${c})`;
    const inAuthoring = authoringMap.has(c);
    const inPresentation = presentationMap.has(c);

    // (a) TIER MEMBERSHIP — exactly one list.
    if (!inAuthoring && !inPresentation) {
      violations.push({
        kind: 'untiered_bim_block',
        collection: c,
        message: `match /${c}/ is untiered — in neither BIM tier list`,
        location: loc,
        hint: '  → add to bim-tiers.ts (BIM_AUTHORING_COLLECTIONS or BIM_PRESENTATION_COLLECTIONS) and pick a tier',
      });
      continue;
    }
    if (inAuthoring && inPresentation) {
      violations.push({
        kind: 'double_tiered_bim_block',
        collection: c,
        message: `match /${c}/ appears in BOTH tier lists`,
        location: loc,
        hint: '  → remove it from one of the two lists in bim-tiers.ts',
      });
      continue;
    }

    const tier = inAuthoring ? 'authoring' : 'presentation';
    const requiredKeys = inAuthoring ? authoringMap.get(c) : presentationMap.get(c);
    const isLegacy = legacySet.has(c);
    // entity  → 29 collections with requiredKeys; canCreate/Update/DeleteBimEntity
    // legacy  → 5 containers; canCreate/WriteLegacyFloorplan + isBimWriter
    // raster  → backgrounds/overlays; bespoke create, isBimWriter writes
    const category = isLegacy ? 'legacy' : requiredKeys === null ? 'raster' : 'entity';

    const body = rulesLines.slice(block.lineStart - 1, block.lineEnd).join('\n');
    const readExpr = block.firstAllowReadExpression || '';
    const createExpr = extractAllowExpr(body, 'create') || '';
    const updateExpr = extractAllowExpr(body, 'update') || '';
    const deleteExpr = extractAllowExpr(body, 'delete') || '';

    // (b) READ HELPER — exactly the tier's helper, none of the others.
    const expectedRead =
      tier === 'authoring'
        ? 'canReadBimAuthoring'
        : isLegacy
          ? 'canReadLegacyFloorplan'
          : 'canReadBimPresentation';
    if (!readExpr.includes(`${expectedRead}(`)) {
      violations.push({
        kind: 'wrong_read_helper',
        collection: c,
        message: `${tier} block '${c}' allow-read must call ${expectedRead}() (found: ${readExpr || '<none>'})`,
        location: loc,
        hint: `  → allow read: if isAuthenticated() && ${expectedRead}(resource.data.companyId);`,
      });
    } else {
      for (const other of BIM_READ_HELPERS) {
        if (other !== expectedRead && readExpr.includes(`${other}(`)) {
          violations.push({
            kind: 'wrong_read_helper',
            collection: c,
            message: `${tier} block '${c}' allow-read also calls wrong-tier helper ${other}()`,
            location: loc,
            hint: `  → it must call only ${expectedRead}()`,
          });
        }
      }
    }

    // (f) SERVER-AUTHORED — no client write at all. Replaces (c)(d)(e): there is no write leg left to qualify.
    if (serverAuthoredSet.has(c)) {
      const defect = serverAuthoredWriteDefect(body);
      if (defect !== null) {
        violations.push({
          kind: 'client_write_on_server_authored',
          collection: c,
          message: `server-authored block '${c}' ${defect}`,
          location: loc,
          hint: '  → allow write: if false;   (or remove it from SERVER_AUTHORED_BIM_COLLECTIONS — a conscious decision)',
        });
      }
      continue;
    }

    // (c) CREATE KEYS — entities match requiredKeys; legacy call legacy helper.
    if (category === 'entity') {
      const actualKeys = extractCreateKeys(createExpr);
      if (actualKeys === null) {
        violations.push({
          kind: 'wrong_create_helper',
          collection: c,
          message: `entity block '${c}' allow-create must call canCreateBimEntity([...])`,
          location: loc,
          hint: `  → allow create: if isAuthenticated() && canCreateBimEntity([${requiredKeys.map((k) => `'${k}'`).join(', ')}]);`,
        });
      } else if (!keyListsEqual(actualKeys, requiredKeys)) {
        violations.push({
          kind: 'drifted_create_keys',
          collection: c,
          message: `'${c}' canCreateBimEntity keys [${actualKeys.join(', ')}] ≠ bim-tiers.ts requiredKeys [${requiredKeys.join(', ')}]`,
          location: loc,
          hint: '  → sync the hasAll([...]) list in firestore.rules with bim-tiers.ts requiredKeys',
        });
      }
    } else if (category === 'legacy') {
      if (!createExpr.includes('canCreateLegacyFloorplan(')) {
        violations.push({
          kind: 'wrong_create_helper',
          collection: c,
          message: `legacy container '${c}' allow-create must call canCreateLegacyFloorplan()`,
          location: loc,
          hint: '  → allow create: if isAuthenticated() && canCreateLegacyFloorplan();',
        });
      }
    }
    // raster (backgrounds/overlays): create is a bespoke inline gate — not tiered.

    // (d) NO OWNERSHIP WRITE LEG — flag createdBy == request.auth.uid in
    //     UPDATE/DELETE only. Deliberately does NOT match the legitimate
    //     immutability form (createdBy == resource.data.createdBy) nor the
    //     create self-attribution (which lives in the create body we skip).
    const OWNERSHIP_LEG = /createdBy\s*==\s*request\.auth\.uid/;
    for (const [op, expr] of [
      ['update', updateExpr],
      ['delete', deleteExpr],
    ]) {
      if (OWNERSHIP_LEG.test(expr)) {
        violations.push({
          kind: 'ownership_write_leg',
          collection: c,
          message: `'${c}' allow-${op} grants on ownership (createdBy == request.auth.uid) — forbidden by ADR-657`,
          location: loc,
          hint: '  → delegate to the tier write helper; remove the createdBy==uid OR-leg',
        });
      }
    }

    // (e) WRITE HELPER — update per-category; delete accepts canDelete/isBimWriter.
    const expectedUpdate =
      category === 'entity'
        ? 'canUpdateBimEntity'
        : category === 'raster'
          ? 'isBimWriter'
          : 'canWriteLegacyFloorplan';
    if (!updateExpr.includes(`${expectedUpdate}(`)) {
      violations.push({
        kind: 'wrong_write_helper',
        collection: c,
        message: `${category} block '${c}' allow-update must call ${expectedUpdate}()`,
        location: loc,
        hint: `  → allow update: if isAuthenticated() && ${expectedUpdate}(...);`,
      });
    }
    const deleteOk =
      category === 'entity'
        ? deleteExpr.includes('canDeleteBimEntity(')
        : deleteExpr.includes('isBimWriter(') || deleteExpr.includes('canDeleteBimEntity(');
    if (!deleteOk) {
      const expectedDelete = category === 'entity' ? 'canDeleteBimEntity' : 'isBimWriter';
      violations.push({
        kind: 'wrong_write_helper',
        collection: c,
        message: `${category} block '${c}' allow-delete must call ${expectedDelete}()`,
        location: loc,
        hint: `  → allow delete: if isAuthenticated() && ${expectedDelete}(resource.data.companyId);`,
      });
    }
  }

  return violations;
}

/**
 * `--all --verbose` per-collection tier + PASS/FAIL grid.
 *
 * @param {import('./_shared/firestore-rules-parser').RuleBlock[]} blocks
 * @param {BimTiers} tiers
 * @param {Violation[]} bimViolations
 */
function printBimTierReport(blocks, tiers, bimViolations) {
  const failed = new Set(bimViolations.map((v) => v.collection).filter(Boolean));
  log('');
  log(`${C.cyan}── BIM tier conformance (ADR-657) ──${C.reset}`);
  let pass = 0;
  let total = 0;
  for (const block of blocks) {
    const c = block.collection;
    if (!isBimFloorplanBlock(c)) continue;
    total += 1;
    const tier = tierOf(c, tiers) ?? 'UNTIERED';
    const ok = !failed.has(c);
    if (ok) pass += 1;
    const status = ok ? `${C.green}PASS${C.reset}` : `${C.red}FAIL${C.reset}`;
    log(`  ${status}  ${C.dim}${tier.padEnd(12)}${C.reset} ${c}`);
  }
  log(`  ${C.dim}${pass}/${total} BIM blocks tier-conformant${C.reset}`);
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

/**
 * @param {Violation[]} violations
 */
function reportViolations(violations) {
  if (violations.length === 0) {
    log(`${C.green}✔ CHECK 3.16 — Firestore Rules Test Coverage: OK${C.reset}`);
    return;
  }

  log(
    `${C.red}✖ CHECK 3.16 — Firestore Rules Test Coverage: ${violations.length} violation(s)${C.reset}`,
  );
  log('');

  for (const v of violations) {
    const loc = v.location ? `${C.cyan}${v.location}${C.reset}  ` : '';
    log(`  ${loc}${C.yellow}${v.kind}${C.reset}`);
    log(`    ${v.message}`);
    if (v.hint) {
      log(`${C.dim}${v.hint}${C.reset}`);
    }
    log('');
  }

  log(`  ${C.dim}ℹ Every rule change must have matching test coverage before commit.${C.reset}`);
  log(`  ${C.dim}→ Run: pnpm firestore-rules:coverage:audit for a full scan.${C.reset}`);
  log(`  ${C.dim}→ Run: pnpm test:firestore-rules to execute the suite locally.${C.reset}`);
}

/**
 * 🏆 **Ο ΠΑΡΑΓΟΜΕΝΟΣ ΔΕΙΚΤΗΣ** — *«σε ποιες γραμμές ζει ο κανόνας που καλύπτω;»*
 *
 * Αντικατέστησε το χειρόγραφο `rulesRange` του manifest *(ADR-841 §7 Α21.14)*. Δεν
 * αποθηκεύεται τίποτα, άρα δεν υπάρχει τιμή να παλιώσει — και ο πίνακας λέει **και τις
 * δύο** κατευθύνσεις, που ένα λάθος νούμερο δεν μπορούσε ποτέ να πει.
 *
 * @param {import('./_shared/firestore-rules-parser').RuleBlock[]} blocks
 * @param {ParsedManifest} manifest
 */
function printLocationMap(blocks, manifest) {
  const rendered = renderRulesLocationMap({
    blocks: blocks.map((b) => ({ identity: b.collection, lineStart: b.lineStart, lineEnd: b.lineEnd })),
    registered: [...manifest.coverage.map((e) => e.collection), ...manifest.pending],
    rulesFileName: 'firestore.rules',
    title: 'CHECK 3.16 — collection → firestore.rules (ΠΑΡΑΓΟΜΕΝΟ)',
    colors: C,
  });
  for (const line of rendered) log(line);

  // 🔴 **ΔΥΟ ΜΠΛΟΚ ΓΙΑ ΤΗΝ ΙΔΙΑ ΔΙΑΔΡΟΜΗ ΕΙΝΑΙ ΕΝΩΣΗ ΔΙΚΑΙΩΜΑΤΩΝ, ΟΧΙ ΔΙΠΛΟΤΥΠΟ.**
  //    ⛔ Από 2026-09-08 (Α21.14.8) είναι **ΠΑΡΑΒΑΣΗ ΠΟΥ ΜΠΛΟΚΑΡΕΙ** — δες
  //    `validateNoDuplicateMatchPaths()`. Ο χάρτης το δείχνει ακόμη εδώ γιατί το
  //    `--map` τρέχει και **χωρίς** τους επικυρωτές: η εικόνα πρέπει να λέει την
  //    αλήθεια ακόμη κι όταν κανείς δεν ρώτησε την πύλη.
  const duplicates = findDuplicateMatchPaths(blocks);
  if (duplicates.length > 0) {
    log('');
    log(`${C.red}  ⚠ ΔΙΠΛΕΣ ΔΙΑΔΡΟΜΕΣ (το allow είναι η ΕΝΩΣΗ τους — το χαλαρότερο νικά):${C.reset}`);
    for (const path of duplicates) {
      const where = blocks.filter((b) => b.matchPath === path).map((b) => b.lineStart);
      log(`${C.red}      ${path} → γραμμές ${where.join(', ')}${C.reset}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Validation G — τρέχει τη μηχανή πληρότητας και τη μεταφράζει σε `Violation`.
 *
 * 🔴 **Το `catch` ΔΕΝ είναι αμυντικός θόρυβος — είναι το κύριο κανάλι.** Όταν
 * ένας builder είναι μερικός, η `defineMatrix()` πετάει στο ίδιο το `require`
 * του μητρώου, με μήνυμα που **ονομάζει** τον builder και **απαριθμεί** τα κελιά
 * που λείπουν. Το μεταφέρουμε αυτούσιο: μια πύλη που το κατάπινε και έλεγε
 * «σφάλμα φόρτωσης» θα έκρυβε ακριβώς την πληροφορία που υπάρχει για να δώσει.
 *
 * @returns {{ violations: Violation[], warnings: string[], notes: string[] }}
 */
function runCompleteness() {
  try {
    const { violations, warnings, notes } = validateCompleteness(gateInput());
    return {
      violations: violations.map((message) => ({
        kind: 'incomplete-coverage-matrix',
        message,
        location: 'tests/firestore-rules/_registry/',
        hint:
          '      → Ο κατασκευαστής: tests/firestore-rules/_registry/coverage-completeness.ts\n' +
          '      → Οι λόγοι:        tests/firestore-rules/_registry/coverage-exemptions.ts\n' +
          '      → Νέα baseline:    node scripts/check-firestore-rules-test-coverage.js --generate-baseline',
      })),
      warnings,
      notes,
    };
  } catch (err) {
    return {
      violations: [
        {
          kind: 'coverage-manifest-failed-to-load',
          message: err instanceof Error ? err.message : String(err),
          location: 'tests/firestore-rules/_registry/coverage-manifest.ts',
        },
      ],
      warnings: [],
      notes: [],
    };
  }
}

function main() {
  if (!gateInput().exists(RULES_FILE)) {
    log(`${C.red}✖ firestore.rules not found at ${RULES_FILE}${C.reset}`);
    process.exit(1);
  }
  if (!gateInput().exists(MANIFEST_FILE)) {
    log(`${C.red}✖ coverage-manifest.ts not found at ${MANIFEST_FILE}${C.reset}`);
    process.exit(1);
  }
  if (!gateInput().exists(BIM_TIERS_FILE)) {
    log(`${C.red}✖ bim-tiers.ts not found at ${BIM_TIERS_FILE}${C.reset}`);
    process.exit(1);
  }

  // When invoked by the pre-commit hook, `targets` is the list of staged
  // files routed through the CHECK 3.16 trigger. If none of them touch the
  // rules file or the test dir, we still run the static gate — orphans can
  // only appear when firestore.rules changes, but the contract validators
  // cost pennies and catch regressions from unrelated edits.
  if (VERBOSE || MODE_ALL) {
    log(`${C.cyan}🔍 CHECK 3.16 — scanning firestore.rules + coverage manifest${C.reset}`);
    if (targets.length > 0) {
      log(`${C.dim}  staged targets: ${targets.join(', ')}${C.reset}`);
    }
  }

  const rulesContent = gateInput().read(RULES_FILE) ?? '';
  const rulesLines = rulesContent.split('\n');
  const blocks = parseFirestoreRules(rulesContent);
  const manifest = parseManifest();
  const tiers = parseBimTiers();

  if (VERBOSE) {
    log(`${C.dim}  parsed ${blocks.length} top-level match blocks${C.reset}`);
    log(
      `${C.dim}  manifest: ${manifest.coverage.length} covered, ${manifest.pending.length} pending${C.reset}`,
    );
    log(
      `${C.dim}  bim-tiers: ${tiers.authoring.length} authoring, ${tiers.presentation.length} presentation, ${tiers.legacy.length} legacy${C.reset}`,
    );
  }

  if (MODE_MAP) {
    printLocationMap(blocks, manifest);
    process.exit(0);
  }

  if (MODE_GENERATE_BASELINE) {
    const seeded = generateBaseline();
    log(
      `${C.green}✔ Validation G baseline: ${seeded.totals.collections} συλλογές, ` +
        `${seeded.totals.cells} κελιά, ${seeded.totals.exemptions} εξαιρέσεις${C.reset}`,
    );
    process.exit(0);
  }

  const bimViolations = validateBimTierConformance(blocks, tiers, rulesLines);
  const completeness = runCompleteness();

  /** @type {Violation[]} */
  const violations = [
    ...validateOrphans(manifest, blocks),
    ...validateTestFilesExist(manifest),
    ...validateTestFileContract(manifest),
    ...validateRuleShape(manifest, blocks),
    ...validateNoDuplicateMatchPaths(blocks),
    ...bimViolations,
    ...completeness.violations,
  ];

  for (const w of completeness.warnings) log(`  ${C.yellow}${w}${C.reset}`);
  for (const n of completeness.notes) log(`  ${C.dim}ℹ ${n}${C.reset}`);

  if (VERBOSE && MODE_ALL) {
    printBimTierReport(blocks, tiers, bimViolations);
  }

  reportViolations(violations);
  process.exit(violations.length === 0 ? 0 : 1);
}

module.exports = {
  parseManifest,
  parseBimTiers,
  extractTierEntries,
  validateBimTierConformance,
  extractAllowExpr,
  extractWriteStatements,
  serverAuthoredWriteDefect,
  extractCreateKeys,
  keyListsEqual,
  isBimFloorplanBlock,
  tierOf,
  validateTestFilesExist,
  validateTestFileContract,
  main,
};

if (require.main === module) {
  main();
}
