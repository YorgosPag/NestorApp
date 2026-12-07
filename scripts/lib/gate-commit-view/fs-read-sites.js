/**
 * CHECK 3.107 — **ΜΕΤΡΗΤΗΣ AST ΤΩΝ ΣΗΜΕΙΩΝ ΑΝΑΓΝΩΣΗΣ `fs`** (ADR-924 §8.13): πόσες φορές ένα αρχείο κώδικα **αποτιμά**
 * συνάρτηση ανάγνωσης του module `fs`, όποιο όνομα κι αν της έδωσε.
 *
 * 🔴 ΓΙΑΤΙ ΔΕΝ ΑΡΚΕΙ ΤΟ REGEX (μετρημένο 2026-12-06, HEAD 6f9dc926f4): το `\breadFileSync\s*\(` μετρούσε μόνο ΚΛΗΣΗ ΜΕ ΤΟ
 *    ΟΝΟΜΑ. Περνούσαν με 0 το `(… || require('node:fs').readFileSync)(f)` (`gate-trap.js:60,64`) και το DI με προεπιλογή
 *    `{ readFile = fs.readFileSync }` ⇒ `readFile(f)` (7 κλήσεις στο `third-party-notices`). Το 0 σήμαινε «δεν το είδα».
 *    Η απάντηση απαιτεί **ροή δεσμεύσεων**, που κανένα regex δεν κάνει.
 *
 * 🔑 ΤΙ ΜΕΤΡΑ ΩΣ ΣΗΜΕΙΟ (ένα ανά αποτίμηση):
 *    (1) πρόσβαση `<module>.<μέλος ανάγνωσης>` (ή `<module>['μέλος']`), όπου `<module>` = `require('fs'|'node:fs'|…)`,
 *        όνομα δεμένο σε αυτό, ή `<module>.promises`·
 *    (2) πρόσβαση με ΜΗ κυριολεκτικό κλειδί `<module>[x]`: άγνωστο μέλος ⇒ μετρά (συντηρητικά)·
 *    (3) κάθε ΑΝΑΦΟΡΑ σε όνομα δεμένο σε μέλος ανάγνωσης: αποδόμηση (`{ readFileSync: r }`), ψευδώνυμο (`const r = fs.x`),
 *        προεπιλογή παραμέτρου (`readFile = fs.readFileSync`), `import { x as r }`.
 *    Η πρόσβαση που ΑΠΛΩΣ δίνει όνομα σε ψευδώνυμο ΔΕΝ μετρά: μετρούν οι αναφορές του ψευδωνύμου (αλλιώς διπλομέτρηση).
 *
 * 🧭 ΕΜΒΕΛΕΙΑ: λεξική, με δήλωση-ταυτότητα (όχι επίπεδο σύνολο ονομάτων): ένα τοπικό `stat` που ΣΚΙΑΖΕΙ το αποδομημένο
 *    `stat` δεν μετρά. Το `var` ανεβαίνει στη συνάρτηση. Ό,τι δεν μοντελοποιείται (`with`, `eval`, δυναμικό `require`)
 *    δεν υπάρχει στα scripts των πυλών.
 *
 * @module scripts/lib/gate-commit-view/fs-read-sites
 */

'use strict';

const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');
const ts = require(path.join(PROJECT_ROOT, 'node_modules', 'typescript'));

/** Τα specifiers του module (σύγχρονο, promises). */
const FS_SPECIFIERS = Object.freeze(new Set(['fs', 'node:fs', 'fs/promises', 'node:fs/promises']));

/** Οι συναρτήσεις ΑΝΑΓΝΩΣΗΣ: σύγχρονες (ίδιες με την παγίδα του worker + `readdirSync`), ασύγχρονες, ροές. */
const READ_MEMBERS = Object.freeze(new Set([
  'readFileSync', 'existsSync', 'statSync', 'lstatSync', 'readdirSync', 'openSync', 'readSync', 'accessSync', 'opendirSync',
  'readFile', 'readdir', 'stat', 'lstat', 'open', 'read', 'access', 'opendir', 'exists', 'createReadStream',
]));

/** Το μέλος που κρατά το API promises: `fs.promises` είναι κι αυτό module. */
const PROMISES_MEMBER = 'promises';

const isScope = (n) => ts.isSourceFile(n) || ts.isBlock(n) || ts.isModuleBlock(n) || ts.isCaseBlock(n)
  || ts.isForStatement(n) || ts.isForInStatement(n) || ts.isForOfStatement(n) || ts.isCatchClause(n)
  || ts.isFunctionLike(n) || ts.isClassLike(n);
const isFunctionScope = (n) => ts.isSourceFile(n) || ts.isFunctionLike(n);

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, child => walk(child, visit));
}

function enclosing(node, predicate) {
  for (let n = node.parent; n; n = n.parent) if (predicate(n)) return n;
  return null;
}

/** Η εμβέλεια όπου ζει μια δήλωση: `var` και παράμετροι ⇒ συνάρτηση· ό,τι άλλο ⇒ η πλησιέστερη εμβέλεια. */
function declarationScope(nameNode) {
  let decl = nameNode.parent;
  while (decl && ts.isBindingElement(decl)) decl = decl.parent.parent;
  if (ts.isParameter(decl)) return decl.parent;
  if (ts.isFunctionExpression(decl) || ts.isClassExpression(decl)) return decl;
  if (ts.isVariableDeclaration(decl) && decl.parent && ts.isVariableDeclarationList(decl.parent)
    && !(decl.parent.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const))) return enclosing(decl, isFunctionScope);
  return enclosing(decl, isScope);
}

/** Κάθε όνομα που ΔΗΛΩΝΕΤΑΙ στο αρχείο ⇒ η εμβέλειά του: `Map<scopeNode, Map<όνομα, κόμβος-ονόματος>>`. */
function collectDeclarations(sf) {
  const scopes = new Map();
  const declare = (nameNode) => {
    const scope = declarationScope(nameNode);
    if (!scope) return;
    if (!scopes.has(scope)) scopes.set(scope, new Map());
    scopes.get(scope).set(nameNode.text, nameNode);
  };
  const declarePattern = (n) => {
    if (ts.isIdentifier(n)) { declare(n); return; }
    for (const el of n.elements) if (ts.isBindingElement(el)) declarePattern(el.name);
  };
  walk(sf, (n) => {
    if (ts.isVariableDeclaration(n) || ts.isParameter(n)) declarePattern(n.name);
    else if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) && n.name) declare(n.name);
    else if ((ts.isFunctionExpression(n) || ts.isClassExpression(n)) && n.name) declare(n.name);
    else if (ts.isImportClause(n) && n.name) declare(n.name);
    else if (ts.isNamespaceImport(n) || ts.isImportSpecifier(n)) declare(n.name);
  });
  return scopes;
}

/** Η δήλωση στην οποία λύνεται ένα όνομα από τη θέση του, ή `null` (καθολικό / αδήλωτο). */
function resolve(id, scopes) {
  for (let n = id.parent; n; n = n.parent) {
    const names = scopes.get(n);
    if (names && names.has(id.text)) return names.get(id.text);
  }
  return null;
}

/** Το `id` είναι ΑΝΑΦΟΡΑ (αποτιμάται) — όχι όνομα ιδιότητας, κλειδί, δήλωση ή όνομα εισαγωγής. */
function isReference(id) {
  const p = id.parent;
  if (!p) return false;
  if ((ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)
    || ts.isPropertyDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p)) && p.name === id) return false;
  if (ts.isBindingElement(p) && (p.name === id || p.propertyName === id)) return false;
  if ((ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isFunctionDeclaration(p) || ts.isFunctionExpression(p)
    || ts.isClassDeclaration(p) || ts.isClassExpression(p)) && p.name === id) return false;
  if (ts.isImportClause(p) || ts.isNamespaceImport(p) || ts.isImportSpecifier(p) || ts.isExportSpecifier(p)) return false;
  if (ts.isLabeledStatement(p) || ts.isBreakOrContinueStatement(p)) return false;
  return true;
}

const stripParens = (e) => { let x = e; while (x && ts.isParenthesizedExpression(x)) x = x.expression; return x; };
const memberName = (e) => (ts.isPropertyAccessExpression(e) ? e.name.text
  : ts.isElementAccessExpression(e) && ts.isStringLiteralLike(e.argumentExpression) ? e.argumentExpression.text : null);

/**
 * Η ανάλυση ενός αρχείου: ποιες δηλώσεις είναι module `fs` και ποιες μέλη ανάγνωσης (σημείο σταθερό: επαναλαμβάνεται ώσπου
 * να μην αλλάζει, ώστε η σειρά των δηλώσεων να μη μετρά).
 */
function createAnalysis(sf) {
  const scopes = collectDeclarations(sf);
  const modules = new Set();
  const members = new Set();
  const boundTo = (e, set) => ts.isIdentifier(e) && set.has(resolve(e, scopes));

  const isModuleExpr = (raw) => {
    const e = stripParens(raw);
    if (!e) return false;
    if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'require'
      && e.arguments.length === 1 && ts.isStringLiteralLike(e.arguments[0])) return FS_SPECIFIERS.has(e.arguments[0].text);
    if (ts.isAwaitExpression(e)) return false;
    if (memberName(e) === PROMISES_MEMBER) return isModuleExpr(e.expression);
    return boundTo(e, modules);
  };
  const isMemberExpr = (raw) => {
    const e = stripParens(raw);
    if (!e) return false;
    if ((ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) && isModuleExpr(e.expression)) {
      return READ_MEMBERS.has(memberName(e));
    }
    return boundTo(e, members);
  };
  return { scopes, modules, members, isModuleExpr, isMemberExpr };
}

/** Δένει τα ονόματα ενός μοτίβου αποδόμησης πάνω σε module: μέλη ανάγνωσης ⇒ μέλη· `promises` ⇒ module. */
function bindPattern(pattern, a, changed) {
  for (const el of pattern.elements) {
    if (!ts.isBindingElement(el)) continue;
    const key = el.propertyName ? (ts.isIdentifier(el.propertyName) || ts.isStringLiteralLike(el.propertyName)
      ? el.propertyName.text : null) : (ts.isIdentifier(el.name) ? el.name.text : null);
    if (ts.isObjectBindingPattern(el.name)) { if (key === PROMISES_MEMBER) bindPattern(el.name, a, changed); continue; }
    if (!ts.isIdentifier(el.name)) continue;
    if (READ_MEMBERS.has(key)) changed.add(a.members, el.name);
    else if (key === PROMISES_MEMBER) changed.add(a.modules, el.name);
  }
}

/** Ένα πέρασμα δέσμευσης· επιστρέφει αν άλλαξε κάτι. */
function bindOnce(sf, a) {
  let dirty = false;
  const changed = { add(set, node) { if (!set.has(node)) { set.add(node); dirty = true; } } };
  walk(sf, (n) => {
    const holder = ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n) ? n : null;
    if (holder && holder.initializer) {
      if (ts.isIdentifier(holder.name)) {
        if (a.isModuleExpr(holder.initializer)) changed.add(a.modules, holder.name);
        else if (a.isMemberExpr(holder.initializer)) changed.add(a.members, holder.name);
      } else if (ts.isObjectBindingPattern(holder.name) && a.isModuleExpr(holder.initializer)) {
        bindPattern(holder.name, a, changed);
      }
    }
    if (ts.isImportDeclaration(n) && ts.isStringLiteralLike(n.moduleSpecifier)
      && FS_SPECIFIERS.has(n.moduleSpecifier.text) && n.importClause) bindImport(n.importClause, a, changed);
  });
  return dirty;
}

function bindImport(clause, a, changed) {
  if (clause.name) changed.add(a.modules, clause.name);
  const nb = clause.namedBindings;
  if (nb && ts.isNamespaceImport(nb)) changed.add(a.modules, nb.name);
  if (nb && ts.isNamedImports(nb)) {
    for (const s of nb.elements) {
      const key = (s.propertyName || s.name).text;
      if (READ_MEMBERS.has(key)) changed.add(a.members, s.name);
      else if (key === PROMISES_MEMBER) changed.add(a.modules, s.name);
    }
  }
}

/** Η πρόσβαση/αναφορά είναι ακριβώς ο αρχικοποιητής ενός ψευδωνύμου που ΗΔΗ παρακολουθείται ⇒ μετρούν οι αναφορές του. */
function namesTrackedAlias(node, a) {
  let p = node.parent;
  while (p && ts.isParenthesizedExpression(p)) p = p.parent;
  const holder = p && (ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p)) ? p : null;
  return Boolean(holder && stripParens(holder.initializer) === node && ts.isIdentifier(holder.name)
    && a.members.has(holder.name));
}

/**
 * Τα σημεία ανάγνωσης ενός κειμένου κώδικα, με γραμμή.
 * @param {string} text
 * @param {string} [fileName]
 * @returns {Array<{line: number, form: string}>}
 */
function findFsReadSites(text, fileName = 'file.js') {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const a = createAnalysis(sf);
  while (bindOnce(sf, a)) { /* σημείο σταθερό */ }
  const sites = [];
  const at = (node, form) => sites.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, form });
  walk(sf, (n) => {
    if ((ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) && a.isModuleExpr(n.expression)) {
      const name = memberName(n);
      if (name === null && ts.isElementAccessExpression(n)) at(n, 'computed');
      else if (READ_MEMBERS.has(name) && !namesTrackedAlias(n, a)) at(n, `access:${name}`);
    } else if (ts.isIdentifier(n) && isReference(n) && a.members.has(resolve(n, a.scopes)) && !namesTrackedAlias(n, a)) {
      at(n, `alias:${n.text}`);
    }
  });
  return sites;
}

/** Πόσα σημεία ανάγνωσης έχει ένα κείμενο κώδικα. */
const countFsReadSites = (text, fileName) => findFsReadSites(text, fileName).length;

module.exports = { FS_SPECIFIERS, READ_MEMBERS, findFsReadSites, countFsReadSites };
