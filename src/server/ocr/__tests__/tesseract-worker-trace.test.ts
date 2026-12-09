/**
 * @jest-environment node
 *
 * ADR-963 §4.10 Βήμα 3 — ΑΓΚΥΡΑ: φτάνει στο standalone image ό,τι χρειάζεται ο node worker του tesseract.js;
 *
 * Ο worker ξεκινά από διαδρομή που υπολογίζεται στον χρόνο εκτέλεσης και φορτώνει τον πυρήνα WASM ανάλογα με το SIMD της
 * CPU — κανένα στατικό `require` δεν οδηγεί εκεί, άρα το file tracing του Next **δεν τα βλέπει**. Η λίστα ζει στο
 * `src/config/ocr/tesseract-worker-trace.json` (SSoT, το διαβάζει και το `next.config.js`). Αυτό το test διαβάζει τα
 * **πραγματικά** `require` του `src/worker-script/**` (εκτός `browser/`) και τα `dependencies` του tesseract.js, και
 * απαιτεί κάθε αρχείο που θα ζητήσει ο worker να ταιριάζει σε μοτίβο της λίστας — ή η εξάρτηση να δηλώνεται
 * «δεν χρειάζεται» με λόγο. Μια αναβάθμιση του tesseract.js που προσθέτει εξάρτηση κοκκινίζει εδώ, όχι στην παραγωγή
 * (όπου η αποτυχία θα ήταν σιωπηλή: κάθε ανάγνωση «δεν διαβάστηκε»).
 */

import fs from 'fs';
import { builtinModules } from 'module';
import path from 'path';

import trace from '@/config/ocr/tesseract-worker-trace.json';

const ROOT = process.cwd();
const PNPM_DIR = 'node_modules/.pnpm';
const TESSERACT_STORE = fs.readdirSync(path.join(ROOT, PNPM_DIR)).find((name) => /^tesseract\.js@\d/.test(name));
/** Ο φάκελος απ' όπου ο worker λύνει τις εξαρτήσεις του (pnpm isolated) — σχετικός, με `/`, όπως τα μοτίβα. */
const DEPS_DIR = `${PNPM_DIR}/${TESSERACT_STORE ?? 'missing'}/node_modules`;
const PACKAGE_DIR = path.join(ROOT, DEPS_DIR, 'tesseract.js');
const WORKER_DIR = path.join(PACKAGE_DIR, 'src', 'worker-script');
const ENGINE_FILE = path.join(ROOT, 'src', 'server', 'ocr', 'ocr-engine.server.ts');

const NODE_BUILTINS = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
const CORE_PACKAGE = 'tesseract.js-core';

// ── μοτίβα (το υποσύνολο glob που χρησιμοποιεί η λίστα: `*` · `**` · `{α,β}`) ──────────────────────────────────────────

const escapeRegExp = (text: string): string => text.replace(/[.+^$()|[\]\\?]/g, '\\$&');

function globToRegExp(glob: string): RegExp {
  let pattern = '';
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') { pattern += '.*'; i += 1; }
    else if (char === '*') pattern += '[^/]*';
    else if (char === '{') {
      const end = glob.indexOf('}', i);
      pattern += `(?:${glob.slice(i + 1, end).split(',').map(escapeRegExp).join('|')})`;
      i = end;
    } else pattern += escapeRegExp(char);
  }
  return new RegExp(`^${pattern}$`);
}

const INCLUDE_PATTERNS = trace.includes.map((glob) => globToRegExp(glob.replace(/^\.\//, '')));
const isTraced = (relativeFile: string): boolean => INCLUDE_PATTERNS.some((pattern) => pattern.test(relativeFile));

// ── τι ζητά ο node worker ───────────────────────────────────────────────────────────────────────────────────────────

function workerFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'browser' ? [] : workerFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

const REQUIRE = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
const NODE_WORKER_SOURCES = TESSERACT_STORE === undefined ? [] : workerFiles(WORKER_DIR).map((file) => fs.readFileSync(file, 'utf8'));

/** Κάθε `require` πακέτου (όχι σχετικό, όχι ενσωματωμένο του Node) στον node worker. */
const bareRequires = (): string[] => [...new Set(NODE_WORKER_SOURCES.flatMap((source) =>
  [...source.matchAll(REQUIRE)].map((match) => match[1])
    .filter((spec) => !spec.startsWith('.') && !spec.startsWith('/') && !NODE_BUILTINS.has(spec))))];

const packageOf = (spec: string): string => spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');

const exists = (relative: string): boolean => fs.existsSync(path.join(ROOT, relative));

/** Το αρχείο που θα φορτώσει το `require(spec)` — σχετικό από τη ρίζα, όπως το βλέπει ο worker. */
function resolvedFileOf(spec: string): string {
  const pkg = packageOf(spec);
  const base = `${DEPS_DIR}/${pkg}`;
  const sub = spec.slice(pkg.length + 1);
  if (sub === '') {
    const main = (JSON.parse(fs.readFileSync(path.join(ROOT, base, 'package.json'), 'utf8')) as { main?: string }).main ?? 'index.js';
    return [main, `${main}.js`, `${main}/index.js`].map((m) => `${base}/${m.replace(/^\.\//, '')}`).find(exists) ?? `${base}/${main}`;
  }
  return [`${base}/${sub}`, `${base}/${sub}.js`].find(exists) ?? `${base}/${sub}.js`;
}

/** Όσα αρχεία `.wasm` ονομάζει ένα φορτωτής του πυρήνα, δίπλα του. */
function wasmSiblingsOf(relativeJs: string): string[] {
  const source = fs.readFileSync(path.join(ROOT, relativeJs), 'utf8');
  const names = new Set([...source.matchAll(/['"]([\w.-]+\.wasm)['"]/g)].map((match) => match[1]));
  return [...names].map((name) => `${path.posix.dirname(relativeJs)}/${name}`).filter(exists);
}

const engineRunsLstmOnly = (): boolean => /\bOEM\.LSTM_ONLY\b/.test(fs.readFileSync(ENGINE_FILE, 'utf8'));

/** Ο πυρήνας χωρίς LSTM φορτώνεται μόνο με άλλο OEM — ποτέ όσο η μηχανή τρέχει `LSTM_ONLY` (ελέγχεται χωριστά). */
const isLoadedAtRuntime = (spec: string): boolean => packageOf(spec) !== CORE_PACKAGE || spec.endsWith('-lstm');

function requiredFiles(): string[] {
  const notTraced = new Set(Object.keys(trace.notTraced));
  return bareRequires().filter((spec) => !notTraced.has(packageOf(spec)) && isLoadedAtRuntime(spec)).flatMap((spec) => {
    const file = resolvedFileOf(spec);
    const wasm = packageOf(spec) === CORE_PACKAGE ? wasmSiblingsOf(file) : [];
    return [`${DEPS_DIR}/${packageOf(spec)}/package.json`, file, ...wasm];
  });
}

// ── η άγκυρα ────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('tesseract.js node worker — ό,τι ζητά φτάνει στο standalone image (ADR-963 §4.10)', () => {
  it('το tesseract.js είναι εγκατεστημένο εκεί όπου το περιμένουν τα μοτίβα (pnpm isolated)', () => {
    expect(TESSERACT_STORE).toBeDefined();
    expect(NODE_WORKER_SOURCES.length).toBeGreaterThan(0);
  });

  it('η μηχανή τρέχει OEM.LSTM_ONLY — η προϋπόθεση για να λείπουν οι πυρήνες χωρίς LSTM', () => {
    expect(engineRunsLstmOnly()).toBe(true);
  });

  it('κάθε αρχείο που θα φορτώσει ο worker υπάρχει ΚΑΙ καλύπτεται από μοτίβο της λίστας', () => {
    const files = requiredFiles();
    // Τουλάχιστον οι τρεις παραλλαγές LSTM του πυρήνα, ως .js ΚΑΙ .wasm.
    expect(files.filter((file) => /tesseract-core-[\w-]*lstm\.(js|wasm)$/.test(file))).toHaveLength(6);
    expect(files.filter((file) => !exists(file))).toEqual([]);
    expect(files.filter((file) => !isTraced(file))).toEqual([]);
  });

  it('ο ίδιος ο worker (src/worker-script/node/index.js) καλύπτεται', () => {
    expect(isTraced(`${DEPS_DIR}/tesseract.js/src/worker-script/node/index.js`)).toBe(true);
  });

  it('κάθε dependency του tesseract.js είναι είτε απαίτηση του worker είτε δηλωμένη «δεν χρειάζεται» με λόγο — και καμία δήλωση μπαγιάτικη', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PACKAGE_DIR, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const dependencies = Object.keys(manifest.dependencies);
    const required = new Set(bareRequires().map(packageOf));
    const notTraced = Object.keys(trace.notTraced);
    expect(dependencies.filter((dep) => !required.has(dep) && !notTraced.includes(dep))).toEqual([]);
    expect(notTraced.filter((dep) => !dependencies.includes(dep))).toEqual([]);
  });

  it('μια «δεν χρειάζεται» εξάρτηση ζητείται στον node worker ΜΟΝΟ πίσω από το `global.fetch ||`', () => {
    const notTraced = new Set(Object.keys(trace.notTraced));
    const requiredAnyway = bareRequires().filter((spec) => notTraced.has(packageOf(spec)));
    expect(requiredAnyway).toEqual(['node-fetch']);
    expect(NODE_WORKER_SOURCES.some((source) => /global\.fetch\s*\|\|\s*require\(\s*['"]node-fetch['"]\s*\)/.test(source))).toBe(true);
  });

  it('το next.config.js διαβάζει τη λίστα από το SSoT και τη δίνει στις διαδρομές βεβαίωσης', () => {
    const config = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
    expect(config).toContain("require('./src/config/ocr/tesseract-worker-trace.json').includes");
    expect(config.match(/attestation': TESSERACT_TRACE_INCLUDES/g)).toHaveLength(2);
  });
});
