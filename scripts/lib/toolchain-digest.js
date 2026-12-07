#!/usr/bin/env node
/**
 * =============================================================================
 * ΤΟ ΑΠΟΤΥΠΩΜΑ ΤΟΥ ΚΩΔΙΚΑ ΠΟΥ ΤΡΕΧΕΙ (toolchain digest): η κλειστότητα `require` ενός action
 * =============================================================================
 *
 * Μεταφέρθηκε αυτούσιο από το `i18n-shell-slice/global-inputs.js` (2026-12-06, ADR-744 §31 · ADR-812 §9),
 * με ΜΙΑ αλλαγή: η αρχή (`entry`) είναι παράμετρος. Το μοιράζονται η CHECK 3.34 (manifest του shell slice)
 * και η CHECK 3.73 (χώρος ονομάτων της μνήμης σάρωσης).
 *
 * 🏆 Bazel: το toolchain είναι μέρος του action digest · Nx `externalDependencies`: η έκδοση που ΟΝΤΩΣ
 * φορτώνεται. ⚠️ ESLint `--cache`: τεκμηριωμένο κενό, αναβάθμιση plugin ΔΕΝ ακύρωνε την cache. Γι' αυτό
 * εδώ μπαίνουν ΚΑΙ οι εκδόσεις των εξωτερικών πακέτων της κλειστότητας.
 *
 * @module scripts/lib/toolchain-digest
 */

'use strict';

const path = require('node:path');
const { builtinModules } = require('node:module');

const { toLf } = require('./text-eol');
const { readRunningCode, isRunningCodeFile } = require('./gate-trap');
const { readEnvironmentText, ENVIRONMENT_KINDS } = require('./environment-read');

const TOOLCHAIN_EXTENSIONS = Object.freeze(['', '.js', '/index.js']);

// ─── Toolchain: η κλειστότητα `require` του action ──────────────────────────

// `$` αποκλείεται: specifier δεν το περιέχει ποτέ, ενώ το `require('${x}')` ενός μηνύματος σφάλματος
// (αυτού εδώ του αρχείου — μετρημένο) θα γινόταν «πακέτο» με όνομα `${x}`.
const REQUIRE_CALL = /\brequire\s*\(\s*(['"])([^'"$]+)\1\s*\)/g;

/**
 * Οι κυριολεκτικοί specifiers ενός module, από το ΩΜΟ κείμενο (σχόλια μαζί) ⇒ υπερσύνολο: το λάθος
 * του είναι ψευδώς κόκκινο, ποτέ ψευδώς πράσινο. Χωρίς parser, επειδή το καλεί και η σκανδάλη του hook.
 */
function requiredSpecifiers(text) {
  return [...text.matchAll(REQUIRE_CALL)].map(match => match[2]);
}

/**
 * Η ΑΡΝΗΣΗ — όπως της δυναμικής `t()`: `require(<έκφραση>)` είναι είσοδος που ο κατάλογος δεν ξέρει.
 * Με AST, όχι regex: μετρημένο, ο σαρωτής σχολίων έδινε ψευδή άρνηση πάνω στο docblock ΑΥΤΟΥ του αρχείου.
 * Τρέχει μόνο στον υπολογισμό του digest, όπου ο parser φορτώνεται ούτως ή άλλως.
 */
function assertLiteralRequires(text, relFile) {
  const ts = require('typescript');
  const source = ts.createSourceFile(relFile, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require') {
      const [argument] = node.arguments;
      if (!argument || !ts.isStringLiteralLike(argument)) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        throw new Error(`ADR-744 §30: μη κυριολεκτικό require στο ${relFile}:${line} — το toolchain digest δεν ξέρει την είσοδό του.`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

/**
 * Η πηγή κειμένου της κλειστότητας: `{ isFile(rel), read(rel) }` (σχετικά με τη ρίζα). Προεπιλογή: ο **κώδικας που
 * τρέχει** στη ρίζα (`readRunningCode` — ρητή ανάγνωση κώδικα, ADR-924 §4.2)· η `materializeGlobalInputs` δίνει την
 * ΟΨΗ ΤΟΥ COMMIT (Φ4 — η παγίδα του worker έπιασε την ανακάλυψη του toolchain να διαβάζει τον δίσκο, όπου ο κώδικας του
 * γεννήτορα αποκλίνει από ό,τι θα δεσμευτεί).
 */
function runningCodeSource(root) {
  return {
    isFile: rel => isRunningCodeFile(path.join(root, rel)),
    read: rel => readRunningCode(path.join(root, rel)),
  };
}

function resolveLocal(source, fromRel, spec) {
  const base = path.posix.join(path.posix.dirname(fromRel), spec);
  for (const ext of TOOLCHAIN_EXTENSIONS) {
    const candidate = `${base}${ext}`;
    if (source.isFile(candidate)) return candidate;
  }
  throw new Error(`ADR-744 §30: το require('${spec}') του ${fromRel} δεν λύνεται σε αρχείο.`);
}

const isBuiltin = spec => spec.startsWith('node:') || builtinModules.includes(spec.split('/')[0]);
const packageOf = spec => spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');

/**
 * @param {string} root
 * @param {{entry: string, source?: {isFile: (rel: string) => boolean, read: (rel: string) => string}}} options
 *   `entry` = η αρχή του action (σχετικό μονοπάτι)· `source` προεπιλογή ο κώδικας που τρέχει στη ρίζα
 * @returns {{files: string[], packages: string[]}} ταξινομημένα
 */
function toolchainClosure(root, { entry, source = runningCodeSource(root) }) {
  const files = new Set();
  const packages = new Set();
  const queue = [entry];
  while (queue.length > 0) {
    const relFile = queue.pop();
    if (files.has(relFile)) continue;
    if (!source.isFile(relFile)) throw new Error(`ADR-744 §30: module του toolchain λείπει: ${relFile}`);
    files.add(relFile);
    for (const spec of requiredSpecifiers(source.read(relFile))) {
      if (spec.startsWith('.')) queue.push(resolveLocal(source, relFile, spec));
      else if (!isBuiltin(spec)) packages.add(packageOf(spec));
    }
  }
  return { files: [...files].sort(), packages: [...packages].sort() };
}

/** Η έκδοση που ΟΝΤΩΣ φορτώνεται (Nx `externalDependencies`): από το `main` προς τα πάνω ως το package.json του. */
function installedVersion(name) {
  let dir = path.dirname(require.resolve(name));
  for (;;) {
    const manifest = path.join(dir, 'package.json');
    // `keyed`: η έκδοση ΜΠΑΙΝΕΙ στο αποτύπωμα (CHECK 3.107 · ADR-924 §8.13). Το εγκατεστημένο πακέτο είναι αγνοημένο
    // και μη παρακολουθούμενο. Ένα tracked package.json (π.χ. πακέτο του workspace) ρίχνει αντί να διαβαστεί από τον δίσκο.
    // ⚠️ ΚΑΙ ένα ΑΝΥΠΑΡΚΤΟ manifest σε φάκελο της όψης commit ρίχνει, ΡΗΤΑ και επίτηδες (απόφαση 2026-12-07, ADR-924 §8.13).
    // Ο περίπατος φτάνει εκεί μόνο για πακέτο που ΔΕΝ λύνεται μέσα σε αγνοημένο `node_modules`, όπως ένα workspace
    // `packages/*` (το symlink λύνεται σε realpath). Η έκδοσή του είναι περιεχόμενο του commit, όχι περιβάλλον. Το παλιό
    // `existsSync` προσπερνούσε το ανύπαρκτο και διάβαζε μετά το tracked package.json από τον ΔΙΣΚΟ, δηλαδή ακριβώς τη
    // διαρροή που απαγορεύει η 3.107. Σήμερα (μετρημένο) το toolchain φορτώνει μόνο το `typescript` από το
    // `node_modules/.pnpm`, άρα καμία εκτέλεση δεν αλλάζει.
    const text = readEnvironmentText(manifest, ENVIRONMENT_KINDS.KEYED);
    if (text !== null) {
      const pkg = JSON.parse(text);
      if (pkg.name === name) return pkg.version;
    }
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`ADR-744 §30: δεν βρέθηκε package.json για το «${name}».`);
    dir = parent;
  }
}

function toolchainParts(root, { entry }) {
  const { files, packages } = toolchainClosure(root, { entry });
  const parts = {};
  for (const relFile of files) {
    const text = toLf(readRunningCode(path.join(root, relFile)));
    assertLiteralRequires(text, relFile);
    parts[relFile] = text;
  }
  for (const name of packages) parts[`npm:${name}`] = installedVersion(name);
  return parts;
}

module.exports = {
  TOOLCHAIN_EXTENSIONS,
  requiredSpecifiers,
  assertLiteralRequires,
  runningCodeSource,
  toolchainClosure,
  installedVersion,
  toolchainParts,
};
