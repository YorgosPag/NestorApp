'use strict';
/**
 * CHECK 3.93 (ADR-874) — the two closures the projection must be sure of.
 *
 *   checkClosure     «does this portable module reach ONLY what is also projected?»
 *                    An `@/` import, a package, or a relative import of an
 *                    unprojected file would compile in the app and break the
 *                    functions build — or worse, be satisfied by a stale copy.
 *   collectKeyReads  «which keys of the constant map does anyone read?» — the
 *                    projected modules plus every hand-written file under the
 *                    consumer root. The answer IS the key list; nobody types it.
 */

const path = require('node:path');
const { builtinModules } = require('node:module');

const { parse, moduleSpecifiers, importedBindings, memberReads, ts } = require('./ast');

const BUILTINS = new Set(builtinModules);
const isBuiltin = (spec) => BUILTINS.has(spec.replace(/^node:/, ''));
const { toLf } = require('../text-eol');

/** Projected module path that a relative specifier resolves to, or null. */
function resolveRelative(manifest, fromRel, spec) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
  const projected = new Set([...manifest.modules, ...manifest.constants.map((c) => c.module)]);
  const candidates = base.endsWith('.ts') ? [base] : [`${base}.ts`, `${base}/index.ts`];
  return candidates.find((c) => projected.has(c)) || null;
}

/** Named imports taken from a constants module must be exactly its projected exports. */
function checkConstantsImport(manifest, rel, stmt, target) {
  const allowed = new Set(manifest.constants.filter((c) => c.module === target).map((c) => c.export));
  if (allowed.size === 0) return [];
  const bindings = stmt.importClause && stmt.importClause.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) {
    return [`${rel}: imports '${target}' without named bindings — only { ${[...allowed].join(', ')} } is projected`];
  }
  return bindings.elements
    .map((el) => (el.propertyName || el.name).text)
    .filter((name) => !allowed.has(name))
    .map((name) => `${rel}: imports '${name}' from '${target}', but only { ${[...allowed].join(', ')} } is projected`);
}

function checkClosure(manifest, rel, sf) {
  const errors = [];
  for (const spec of moduleSpecifiers(sf)) {
    if (isBuiltin(spec)) continue;
    // ADR-922 §5.1 — ένα πακέτο περνά ΜΟΝΟ αν το δηλώνει η προβολή (`packages`)· η ισοτιμία έκδοσης
    // με το functions/package.json κρίνεται ΜΙΑ φορά, στο `checkPackages`.
    if ((manifest.packages || []).includes(spec)) continue;
    if (!spec.startsWith('.')) {
      errors.push(`${rel}: imports '${spec}' — a portable module may import only node builtins and other projected modules (no '@/' alias, no packages)`);
      continue;
    }
    if (!resolveRelative(manifest, rel, spec)) {
      errors.push(`${rel}: imports '${spec}', which is not in ${'.functions-projection.json'} — project it too, or cut the dependency`);
    }
  }
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !stmt.moduleSpecifier.text.startsWith('.')) continue;
    const target = resolveRelative(manifest, rel, stmt.moduleSpecifier.text);
    if (target) errors.push(...checkConstantsImport(manifest, rel, stmt, target));
  }
  return errors;
}

/** Οι καταναλωτές (`.ts`/`.tsx`, όχι `.d.ts`) κάτω από το `consumerRoot`, εκτός της ίδιας της προβολής — από την ΕΙΣΟΔΟ. */
function listConsumers(manifest, input) {
  return input.files([manifest.consumerRoot], {
    accept: (rel) => /\.tsx?$/.test(rel) && !rel.endsWith('.d.ts'),
    pruneDir: (rel) => rel === `${manifest.outputRoot}/`,
  });
}

function recordReads(sf, where, exportName, keys, errors) {
  for (const { local } of importedBindings(sf, exportName)) {
    const reads = memberReads(sf, local);
    for (const key of reads.keys) if (!keys.has(key)) keys.set(key, where);
    for (const line of reads.wholeUses) {
      errors.push(`${where}:${line}: uses \`${local}\` as a whole object — the projected key set cannot be computed; read \`${local}.KEY\` instead`);
    }
  }
}

/**
 * A consumer that reaches OUTSIDE the consumer root is the bypass this gate exists
 * to close — and it breaks the deploy: the functions `tsc` infers `rootDir` from its
 * inputs, so one `../../../src/…` import moves `lib/index.js` to
 * `lib/functions/src/index.js` while `package.json` still says `main: lib/index.js`.
 */
function boundaryErrors(root, manifest, abs, sf, where) {
  const consumerAbs = path.resolve(root, manifest.consumerRoot);
  return moduleSpecifiers(sf)
    .filter((spec) => spec.startsWith('.'))
    .filter((spec) => {
      const target = path.resolve(path.dirname(abs), spec);
      return path.relative(consumerAbs, target).startsWith('..');
    })
    .map((spec) => `${where}: imports '${spec}', outside ${manifest.consumerRoot} — project the module instead (it would also move the build's rootDir)`);
}

/** Parse every consumer once: `{ abs, where, sf }`. */
function readConsumers(root, manifest, input) {
  return listConsumers(manifest, input).map((abs) => ({
    abs,
    where: input.rel(abs),
    sf: parse(abs, toLf(input.read(abs))),
  }));
}

function checkConsumerBoundary(root, manifest, consumers) {
  return consumers.flatMap(({ abs, sf, where }) => boundaryErrors(root, manifest, abs, sf, where));
}

/** @returns {{ keys: Map<string, string>, errors: string[] }}  key → first file that reads it */
function collectKeyReads(manifest, sources, consumers, exportName) {
  const keys = new Map();
  const errors = [];
  for (const rel of manifest.modules) {
    recordReads(sources.get(rel).sf, `${manifest.sourceRoot}/${rel}`, exportName, keys, errors);
  }
  for (const { sf, where } of consumers) recordReads(sf, where, exportName, keys, errors);
  return { keys, errors };
}

/**
 * ADR-922 §5.1 — «τρέχει η Function την ΙΔΙΑ βιβλιοθήκη με την εφαρμογή;» Κάθε δηλωμένο πακέτο πρέπει να είναι
 * εξάρτηση του `functions/package.json` με **το ίδιο εύρος** με τη ρίζα — αλλιώς ο ίδιος κώδικας θα έτρεχε σε δύο
 * εκδόσεις (π.χ. άλλη ανάλυση γραμματοσειράς ⇒ άλλα περιγράμματα). Χωρίς δήλωση ⇒ καμία διαφορά από πριν.
 */
function checkPackages(manifest, input) {
  const packages = manifest.packages || [];
  if (packages.length === 0) return [];
  const rootPkg = input.readJson('package.json');
  const fnPkg = input.readJson('functions/package.json');
  const rangeOf = (pkg, name) => (pkg.dependencies || {})[name] ?? null;
  const errors = [];
  for (const name of packages) {
    const app = rangeOf(rootPkg, name);
    const fn = rangeOf(fnPkg, name);
    if (app === null) errors.push(`${'.functions-projection.json'}: package '${name}' is not a dependency of package.json — nothing to project`);
    else if (fn === null) errors.push(`functions/package.json: missing dependency '${name}' (${app}) — a projected module imports it`);
    else if (fn !== app) errors.push(`functions/package.json: '${name}' is ${fn}, package.json has ${app} — ONE version (CHECK 3.65)`);
  }
  return errors;
}

module.exports = { checkPackages, checkClosure, collectKeyReads, readConsumers, checkConsumerBoundary };
