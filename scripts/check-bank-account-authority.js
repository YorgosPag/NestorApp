#!/usr/bin/env node
/**
 * =============================================================================
 * CHECK 3.121 — Η ΠΥΛΗ ΤΟΥ ΕΝΟΣ ΓΡΑΦΕΑ ΤΩΝ ΤΡΑΠΕΖΙΚΩΝ ΛΟΓΑΡΙΑΣΜΩΝ (ADR-963)
 * =============================================================================
 *
 * «Αγγίζει κάποιος την ταυτότητα (`contacts/{id}/bank_accounts`) ή τον ρόλο τιμολόγησης (`accounting_bank_accounts`)
 *  ΕΞΩ από τους δηλωμένους γραφείς;»
 *
 * 🔴 ΓΙΑΤΙ: ο λογαριασμός που τυπώνεται στα τιμολόγια είναι στόχος BEC. Οι αναλλοίωτες — μοναδικός ενεργός IBAN,
 * ακριβώς ένας κύριος, ακριβώς ένας προεπιλεγμένος για τιμολόγια, BIC↔IBAN, αμετάβλητο IBAN, απόσυρση από τα
 * τιμολόγια στην απενεργοποίηση — ζουν ΜΟΝΟ στους γραφείς του `src/server/banking/`, μέσα σε συναλλαγή. Πριν το ADR-963
 * υπήρχαν ΤΡΕΙΣ γραφείς (Επαφές · Λογιστικό · απευθείας batch του AI). Οι κανόνες κλείνουν τον πελάτη, ΟΧΙ το Admin
 * SDK· αυτή η πύλη εμποδίζει τον ΕΠΟΜΕΝΟ γραφέα να γεννηθεί σιωπηλά.
 *
 * ── ΤΑ ΚΡΙΤΗΡΙΑ ──────────────────────────────────────────────────────────────────────
 *  Κ1 οι σταθερές `ACCOUNTING_BANK_ACCOUNTS` / `BANK_ACCOUNTS` χρησιμοποιούνται ΜΟΝΟ από δηλωμένους κατόχους
 *     (γραφείς) ή δηλωμένους αναγνώστες (κλειστό σύνολο, ο καθένας με λόγο)
 *  Κ2 η διαδρομή γραμμένη με το χέρι: string `'bank_accounts'` / `'accounting_bank_accounts'` ως όρισμα
 *     `collection` · `collectionGroup` · `doc`, ή μέσα σε διαδρομή `…/bank_accounts…`
 *  Κ3 εξαίρεση ΜΟΝΟ με λόγο
 *  Κ4 καλωδίωση: οι κάτοχοι υπάρχουν και κάνουν ό,τι δηλώνουν (συναλλαγή · δημιουργία · γραφή ρόλου)
 *  Κ5 οι άλλες πόρτες μένουν ΚΛΕΙΣΤΕΣ: κανόνες και των δύο διαδρομών (`if false`) · MCP · AI
 *
 * 🔓 Εξαίρεση ΜΟΝΟ με λόγο, στη γραμμή πάνω: `// bank-account-authority-exempt: <λόγος>`.
 *
 * @see ADR-963 §4.6 · docs/gates/3.121.md · αδελφές: CHECK 3.118 · 3.113
 */

'use strict';

const ast = require('./lib/write-authority/ast');
const { openGateInput } = require('./lib/gate-input');
const { defineScanGate } = require('./lib/write-authority/gate-runner');
const { mcpAllowListFindings } = require('./lib/write-authority/mcp-write-allowlist');

const { ts, PROJECT_ROOT, calleeName } = ast;

const ROLE_CONSTANT = 'ACCOUNTING_BANK_ACCOUNTS';
const IDENTITY_CONSTANT = 'BANK_ACCOUNTS';
const PATHS = ['bank_accounts', 'accounting_bank_accounts'];
const DECLARATION = 'src/config/firestore-collections.ts';
const IDENTITY_STAGES = 'src/server/banking/bank-account-identity-tx.server.ts';
const IDENTITY_WRITER = 'src/server/banking/bank-account-writer.server.ts';
const ROLE_WRITER = 'src/server/banking/bank-account-invoice-role.server.ts';
const RULES_FILE = 'firestore.rules';
const AI_EXECUTOR = 'src/services/ai-pipeline/tools/executor-shared-types.ts';

/** Οι γραφείς, με το πώς ΑΠΟΔΕΙΚΝΥΟΥΝ τον ρόλο τους (Κ4). Κλειστό σύνολο. */
const WRITERS = {
  [IDENTITY_STAGES]: 'tx.create(',
  [IDENTITY_WRITER]: 'runTransaction(',
  [ROLE_WRITER]: 'tx.set(',
};

/** Ποια σταθερά επιτρέπεται πού. Γραφέας ⇒ γράφει· αναγνώστης ⇒ ΜΟΝΟ διαβάζει (ο λόγος είναι μέρος της δήλωσης). */
const CONSTANT_OWNERS = {
  [ROLE_CONSTANT]: {
    [ROLE_WRITER]: 'γραφέας του ρόλου τιμολόγησης',
    'src/config/deletion-registry.ts': 'deletion-guard — ορατότητα του λογαριασμού (μόνο ανάγνωση)',
  },
  [IDENTITY_CONSTANT]: {
    [IDENTITY_STAGES]: 'στάδια του γραφέα ταυτότητας',
    'src/services/banking/BankAccountsService.ts': 'browser — ανάγνωση/συνδρομή (οι κανόνες αρνούνται εγγραφή)',
    'src/services/ai-pipeline/tools/handlers/banking-handler.ts': 'AI `list` — μόνο ανάγνωση· οι πράξεις περνούν από τον adapter',
    'src/app/api/contacts/[contactId]/bank-accounts/[accountId]/bank-account-audit.ts': 'ανάγνωση της προηγούμενης κατάστασης για το Ιστορικό',
  },
};

const PATH_CALLS = new Set(['collection', 'collectionGroup', 'doc']);
const exemptions = ast.exemptionsFor('bank-account-authority-exempt');

const STATES = {
  OWNER: 'declared-owner-uses-collection',
  EXEMPT: ast.EXEMPTION_STATES.EXEMPT,
  CONSTANT_OUTSIDE: 'bank-account-collection-outside-owner',
  LITERAL_PATH: 'bank-account-literal-path',
  OWNER_UNPROVEN: 'declared-owner-unproven',
  OUTSIDE: 'direct-write-door-open',
  EXEMPT_NO_REASON: ast.EXEMPTION_STATES.EXEMPT_NO_REASON,
  SOURCE_DRIFT: 'source-drift',
};
const BLOCKING = [
  STATES.CONSTANT_OUTSIDE, STATES.LITERAL_PATH, STATES.OWNER_UNPROVEN, STATES.OUTSIDE, STATES.EXEMPT_NO_REASON,
  STATES.SOURCE_DRIFT,
];

const DETAIL = {
  [STATES.CONSTANT_OUTSIDE]: 'σταθερά τραπεζικού λογαριασμού έξω από τους δηλωμένους κατόχους — πέρασε από `src/server/banking/`',
  [STATES.LITERAL_PATH]: 'διαδρομή τραπεζικού λογαριασμού γραμμένη με το χέρι — πέρασε από `src/server/banking/`',
};

/** Ποια σταθερά ανήκει σε ποιο μητρώο — `API_ROUTES.ACCOUNTING.BANK_ACCOUNTS` (διαδρομή API) ΔΕΝ είναι συλλογή. */
const CONSTANT_REGISTRY = { [ROLE_CONSTANT]: 'COLLECTIONS', [IDENTITY_CONSTANT]: 'SUBCOLLECTIONS' };

/** `COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS` / `SUBCOLLECTIONS.BANK_ACCOUNTS` ως τιμή — ποια σταθερά, ή `null`. */
function constantOf(node) {
  if (!ts.isPropertyAccessExpression(node) || !ts.isIdentifier(node.expression)) return null;
  const name = node.name.text;
  return CONSTANT_REGISTRY[name] === node.expression.text ? name : null;
}

/** Διαδρομή ως κυριολεκτικό: όρισμα `collection('bank_accounts')` ή string που περιέχει `/bank_accounts`. */
function isLiteralPath(node) {
  if (!ts.isStringLiteral(node) && !ts.isNoSubstitutionTemplateLiteral(node)) return false;
  const text = node.text;
  if (/(^|\/)(accounting_)?bank_accounts(\/|$)/.test(text) && text.includes('/')) return true;
  return PATHS.includes(text) && ts.isCallExpression(node.parent) && PATH_CALLS.has(calleeName(node.parent));
}

/** Η κατάσταση του κόμβου για αυτή την πύλη — ή `null` όταν δεν την αφορά. */
function stateOf(node, rel) {
  const constant = constantOf(node);
  if (constant !== null) {
    if (rel === DECLARATION) return null;
    return CONSTANT_OWNERS[constant][rel] ? STATES.OWNER : STATES.CONSTANT_OUTSIDE;
  }
  if (isLiteralPath(node)) return rel === DECLARATION ? null : STATES.LITERAL_PATH;
  return null;
}

/** Κ1 + Κ2 + Κ3 για ένα αρχείο. */
function findingsIn(sf, rel) {
  const findings = [];
  ast.walk(sf, (node) => {
    const state = stateOf(node, rel);
    if (state === STATES.OWNER) findings.push({ state, file: rel });
    else if (state) findings.push(exemptions.classify(sf, node, rel, state, DETAIL[state]));
  });
  return findings;
}

/** Το σώμα ενός `match /<path>/{…}` ΠΡΙΝ το επόμενο `match`, χωρίς σχόλια — ή `null`. */
function rulesBlockHead(text, path) {
  const start = new RegExp(`match \\/${path}\\/\\{[^}]+\\}\\s*\\{`).exec(text);
  if (!start) return null;
  const rest = text.slice(start.index + start[0].length);
  const nested = rest.search(/\bmatch \//);
  return (nested === -1 ? rest : rest.slice(0, nested)).replace(/\/\/.*$/gm, '');
}

/** Κ5α: σε κάθε διαδρομή ο browser δεν γράφει τίποτα — κάθε `allow` εγγραφής είναι `if false`, και υπάρχει. */
function rulesFindings(input) {
  const text = input.exists(RULES_FILE) ? input.read(RULES_FILE) : '';
  return PATHS.flatMap((path) => {
    const head = rulesBlockHead(text, path);
    if (head === null) return [{ state: STATES.SOURCE_DRIFT, file: RULES_FILE, detail: `δεν βρέθηκε το \`match /${path}/{…}\`` }];
    const writes = [...head.matchAll(/\ballow\s+([a-z,\s]+?)\s*:\s*([^;]*);/g)]
      .filter((m) => /\b(write|create|update|delete)\b/.test(m[1]));
    if (writes.length === 0) {
      return [{ state: STATES.SOURCE_DRIFT, file: RULES_FILE, detail: `το \`${path}\` δεν δηλώνει ρητά εγγραφή \`if false\`` }];
    }
    return writes.filter((m) => !/^if\s+false$/.test(m[2].trim())).map((m) => ({
      state: STATES.OUTSIDE, file: RULES_FILE,
      detail: `\`${path}\`: \`allow ${m[1].trim()}: ${m[2].trim()}\` — ο browser γράφει λογαριασμό χωρίς τις αναλλοίωτες`,
    }));
  });
}

/** Κ5γ: καμία από τις δύο διαδρομές στη λίστα εγγραφής του AI. */
function aiFindings(input) {
  const text = input.exists(AI_EXECUTOR) ? input.read(AI_EXECUTOR) : null;
  const list = text && /ALLOWED_WRITE_COLLECTIONS\s*=\s*new Set\(\[([\s\S]*?)\]\)/.exec(text);
  if (!list) return [{ state: STATES.SOURCE_DRIFT, file: AI_EXECUTOR, detail: 'δεν βρέθηκε το `ALLOWED_WRITE_COLLECTIONS` του AI' }];
  return /\b(ACCOUNTING_)?BANK_ACCOUNTS\b|bank_accounts/.test(list[1].replace(/\/\/.*$/gm, ''))
    ? [{ state: STATES.OUTSIDE, file: AI_EXECUTOR, detail: 'τραπεζικοί λογαριασμοί στη λίστα εγγραφής του AI — παρακάμπτει τους γραφείς' }]
    : [];
}

/** Κ4 + Κ5. */
function wiringFindings(root, input = openGateInput({ root })) {
  const findings = [];
  for (const [owner, proof] of Object.entries(WRITERS)) {
    const text = input.read(owner);
    if (text === null) findings.push({ state: STATES.SOURCE_DRIFT, file: owner, detail: 'δηλωμένο αρχείο που ΔΕΝ ΥΠΑΡΧΕΙ' });
    else if (!text.includes(proof)) {
      findings.push({ state: STATES.OWNER_UNPROVEN, file: owner, detail: `δηλωμένος γραφέας χωρίς την απόδειξή του (λείπει \`${proof}\`)` });
    }
  }
  return [
    ...findings,
    ...rulesFindings(input),
    ...mcpAllowListFindings(input, STATES, {
      forbidden: /bank_accounts/,
      detail: 'τραπεζικοί λογαριασμοί στη λίστα απευθείας εγγραφής του MCP — παρακάμπτει τους γραφείς',
    }),
    ...aiFindings(input),
  ];
}

const RELEVANT = /BANK_ACCOUNTS|bank_accounts/;

const { measure, report, main } = defineScanGate({
  projectRoot: PROJECT_ROOT, relevant: RELEVANT, findingsIn, wiringFindings, states: STATES,
  check: '3.121', skipEnv: 'SKIP_BANK_ACCOUNT_AUTHORITY',
  ok: 'οι τραπεζικοί λογαριασμοί γράφονται ΜΟΝΟ από τους γραφείς του `src/server/banking/`',
  report: {
    title: '🏦 CHECK 3.121 — Πύλη του ενός γραφέα των τραπεζικών λογαριασμών (ADR-963)',
    blocking: BLOCKING,
    healthy: [STATES.OWNER, STATES.EXEMPT],
    width: 40,
    remedy: [
      `ΘΕΡΑΠΕΙΑ: ταυτότητα → \`createBankAccount\` · \`updateBankAccount\` · \`setPrimaryBankAccount\` · \`deactivateBankAccount\` (${IDENTITY_WRITER});`,
      `ρόλος τιμολόγησης → \`writeInvoiceRole\` (${ROLE_WRITER}). ⚠️ ΜΗΝ προσθέσεις κάτοχο «επειδή βολεύει».`,
    ],
  },
});

if (require.main === module) process.exit(main());

module.exports = {
  measure, report, main, findingsIn, wiringFindings, rulesBlockHead,
  STATES, BLOCKING, WRITERS, CONSTANT_OWNERS, IDENTITY_STAGES, IDENTITY_WRITER, ROLE_WRITER, RULES_FILE, AI_EXECUTOR,
};
