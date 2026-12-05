/**
 * @fileoverview **Άγκυρα ADR-860 §Ε2** — «ένα asset που ΔΕΝ υπάρχει φεύγει ως αληθινό 404,
 * και κανένας κανόνας δεν το σφραγίζει `immutable`;»
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * 🔴 ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ
 *
 * 2026-09-14, παραγωγή: `GET /_next/static/chunks/doesnotexist.js` → `200` + HTML +
 * `Cache-Control: public, max-age=31536000, immutable`. Ο browser κρατούσε μια αποτυχία
 * φόρτωσης κώδικα **για ένα χρόνο**. Δύο διορθώσεις στο `next.config.js`, που αυτή η
 * άγκυρα κρατά ζωντανές:
 *
 *   Κ1  το `afterFiles` στέλνει το `/_next/static/*` που λείπει στο `/api/static-asset-miss`·
 *   Κ2  κανένα `beforeFiles` δεν αγγίζει το `/_next/static/*` (θα έκλεβε και τα υπαρκτά)·
 *   Κ3  κανένας κανόνας `headers()` με `immutable` δεν ταιριάζει σε `/_next/static/*`,
 *       `*.js` ή `*.css`·
 *   Κ4  ο προορισμός υπάρχει και απαντά `404` + `no-store` + `nosniff`.
 *   Κ5  (§Ε5, 2026-09-25) καμία σελίδα δεν φεύγει με `stale-while-revalidate`: ο browser
 *       σέρβιρε RSC **προηγούμενου build** από τη δική του cache μέσα στον νέο runtime.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * 🔑 ΕΚΤΕΛΕΙ ΤΟ CONFIG — ΔΕΝ ΤΟ ΔΙΑΒΑΖΕΙ
 *
 * Ίδια μέθοδος με το `firebase-emulator-destination.test.js`: το `next.config.js` φορτώνεται
 * σε **ξεχωριστή διεργασία** με `NODE_ENV=production` (το `headers()` διακλαδώνεται σε dev),
 * περνώντας **και** από το `withSentryConfig`. Ό,τι κρίνεται εδώ είναι ό,τι θα δει το Next.
 *
 * 🔑 **Το ταίριασμα γίνεται με τον matcher ΤΟΥ ΙΔΙΟΥ ΤΟΥ NEXT** (`getPathMatch`), όχι με δική
 * μας regex — αλλιώς θα ρωτούσαμε τον κριτή αν είναι σωστός.
 *
 * 🔑 **Παρονομαστής**: αν το config επέστρεφε **κανέναν** κανόνα, το Κ3 θα περνούσε κενό. Γι'
 * αυτό η Λ1 απαιτεί να υπάρχει τουλάχιστον ένας κανόνας `headers()` και ένα `afterFiles`.
 *
 * @jest-environment node
 * @see docs/centralized-systems/reference/adrs/ADR-860-deploy-skew-resilience.md
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { getPathMatch } = require('next/dist/shared/lib/router/utils/path-match');
const { getCacheControlHeader } = require('next/dist/server/lib/cache-control');
const { CACHE_ONE_YEAR } = require('next/dist/lib/constants');

/**
 * `revalidate` που δίνει το Next σε σελίδες: 1s (ελάχιστο), 1 ώρα (μετρημένο στην παραγωγή
 * 2026-09-25) και 1 έτος (στατική σελίδα χωρίς revalidate).
 */
const PAGE_REVALIDATE_SECONDS = [1, 3600, CACHE_ONE_YEAR];

const ROOT = path.join(__dirname, '..', '..');
const CONFIG_PATH = path.join(ROOT, 'next.config.js');
const MISS_ROUTE = path.join(ROOT, 'src', 'app', 'api', 'static-asset-miss', 'route.ts');
const MISS_DESTINATION = '/api/static-asset-miss';

/** Διαδρομές που **ΠΟΤΕ** δεν επιτρέπεται να σφραγιστούν `immutable` από κανόνα διαδρομής. */
const PROBE_PATHS = [
  '/_next/static/chunks/doesnotexist.0000000000000000.js',
  '/_next/static/css/doesnotexist.css',
  '/_next/static/chunks/app/(light)/listing/%5Bid%5D/page-0000.js',
  '/react-bugfix-guards.js',
  '/some/unhashed/stylesheet.css',
];

/** Εκτελεί το config σε δική του διεργασία και επιστρέφει `{ headers, rewrites }` ως JSON. */
function resolveProductionRouting() {
  const script = [
    'const c = require(process.argv[1]);',
    'const cfg = typeof c === "function" ? c("phase-production-server", {}) : (c && c.default ? c.default : c);',
    'Promise.all([cfg.headers(), cfg.rewrites()])',
    '  .then(([headers, rewrites]) => process.stdout.write(JSON.stringify({ headers, rewrites, expireTime: cfg.expireTime ?? null })))',
    '  .catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });',
  ].join('\n');

  const output = execFileSync(process.execPath, ['-e', script, CONFIG_PATH], {
    env: { ...process.env, NODE_ENV: 'production' },
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(output);
}

function isImmutableRule(rule) {
  return rule.headers.some(
    (h) => h.key.toLowerCase() === 'cache-control' && /\bimmutable\b/.test(h.value),
  );
}

function matches(source, pathname) {
  return getPathMatch(source)(pathname) !== false;
}

describe('ADR-860 §Ε2 — static asset miss: αληθινό 404, ποτέ σφραγισμένο', () => {
  let routing;

  beforeAll(() => {
    routing = resolveProductionRouting();
  });

  test('Λ1 — παρονομαστής: το config επιστρέφει κανόνες (αλλιώς το Κ3 θα περνούσε κενό)', () => {
    expect(Array.isArray(routing.headers)).toBe(true);
    expect(routing.headers.length).toBeGreaterThan(0);
    expect(Array.isArray(routing.rewrites.afterFiles)).toBe(true);
    expect(routing.rewrites.afterFiles.length).toBeGreaterThan(0);
  });

  test('Κ1 — το afterFiles στέλνει κάθε /_next/static/* που λείπει στο static-asset-miss', () => {
    const missRules = routing.rewrites.afterFiles.filter((r) => r.destination.startsWith(MISS_DESTINATION));
    expect(missRules).toHaveLength(1);
    for (const probe of PROBE_PATHS.filter((p) => p.startsWith('/_next/static/'))) {
      expect(matches(missRules[0].source, probe)).toBe(true);
    }
  });

  test('Κ2 — κανένα beforeFiles δεν αγγίζει το /_next/static/* (θα έκλεβε τα αρχεία που ΥΠΑΡΧΟΥΝ)', () => {
    const beforeFiles = routing.rewrites.beforeFiles ?? [];
    const stealing = beforeFiles.filter((r) => matches(r.source, PROBE_PATHS[0]));
    expect(stealing).toEqual([]);
  });

  test('Κ3 — κανένας κανόνας headers() με immutable δεν ταιριάζει σε static/js/css διαδρομή', () => {
    const offenders = [];
    for (const rule of routing.headers.filter(isImmutableRule)) {
      for (const probe of PROBE_PATHS) {
        if (matches(rule.source, probe)) offenders.push(`${rule.source} ⇒ ${probe}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('Κ4 — ο προορισμός υπάρχει και απαντά 404 + no-store + nosniff', () => {
    expect(fs.existsSync(MISS_ROUTE)).toBe(true);
    const source = fs.readFileSync(MISS_ROUTE, 'utf8');
    expect(source).toMatch(/status:\s*404/);
    expect(source).toMatch(/'Cache-Control':\s*'no-store'/);
    expect(source).toMatch(/'X-Content-Type-Options':\s*'nosniff'/);
    expect(source).toMatch(/export const GET\s*=/);
  });
});

/**
 * 🔑 ADR-860 §Ε2 (γενίκευση, 2026-12-05) — τα προθέματα του `public/` με πολιτική κρυφής μνήμης.
 *
 *   Κ6  κάθε πρόθεμα του `static-asset-policy.json` έχει `beforeFiles` → `/api/static-asset<πρόθεμα>`
 *       (αλλιώς το Next σερβίρει το αρχείο μόνο του, χωρίς την πολιτική)·
 *   Κ7  ΚΑΝΕΝΑΣ κανόνας `headers()` με `Cache-Control` δεν ταιριάζει σε πρόθεμα — ούτε στη διαδρομή του
 *       browser ούτε στον προορισμό του rewrite: ο κανόνας μπαίνει στην απάντηση ΠΡΙΝ ο handler ξέρει αν
 *       το αρχείο υπάρχει, και ο handler δεν τον αντικαθιστά (`send-response.js`: μόνο αν λείπει)·
 *   Κ8  κάθε αρχείο φακέλου `immutable` έχει στο όνομα τα 12 πρώτα hex του sha256 των bytes του·
 *   Λ3  παρονομαστής: ≥ 2 προθέματα, ≥ 1 φάκελος `immutable` με ≥ 1 αρχείο (αλλιώς τα Κ6–Κ8 περνούν κενά).
 */
const STATIC_POLICY = require(path.join(ROOT, 'src', 'config', 'static-asset-policy.json'));
const STATIC_ASSET_ROUTE = '/api/static-asset';
const HASHED_NAME = new RegExp(STATIC_POLICY.hashedName.pattern);

function isCacheControlRule(rule) {
  return rule.headers.some((h) => h.key.toLowerCase() === 'cache-control');
}

/** Κάθε αρχείο κάτω από τον φάκελο, αναδρομικά, ως απόλυτη διαδρομή. */
function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const abs = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(abs) : [abs];
  });
}

function sha256Prefix(abs) {
  return require('crypto').createHash('sha256').update(fs.readFileSync(abs)).digest('hex').slice(0, 12);
}

describe('ADR-860 §Ε2 — προθέματα public/ με πολιτική: η απόφαση cache ανήκει ΜΟΝΟ στον handler', () => {
  let routing;
  const immutableRows = STATIC_POLICY.prefixes.filter((row) => row.mode === 'immutable');

  beforeAll(() => {
    routing = resolveProductionRouting();
  });

  test('Λ3 — παρονομαστής: ≥ 2 προθέματα και φάκελος immutable με αρχεία', () => {
    expect(STATIC_POLICY.prefixes.length).toBeGreaterThanOrEqual(2);
    expect(immutableRows.length).toBeGreaterThanOrEqual(1);
    for (const row of immutableRows) expect(filesUnder(path.join(ROOT, row.dir)).length).toBeGreaterThan(0);
  });

  test.each(STATIC_POLICY.prefixes.map((row) => [row.prefix]))('Κ6 — %s: beforeFiles → /api/static-asset', (prefix) => {
    const probe = `${prefix}/probe-file.0123456789ab.bin`;
    const rules = (routing.rewrites.beforeFiles ?? []).filter((r) => matches(r.source, probe));
    expect(rules).toHaveLength(1);
    expect(rules[0].destination).toBe(`${STATIC_ASSET_ROUTE}${prefix}/:path*`);
  });

  test('Κ7 — κανένας κανόνας headers() με Cache-Control σε πρόθεμα ή στον προορισμό του', () => {
    const probes = STATIC_POLICY.prefixes.flatMap(({ prefix }) => [
      `${prefix}/missing.ttf`,
      `${prefix}/nested/missing.0123456789ab.m4a`,
      `${STATIC_ASSET_ROUTE}${prefix}/missing.ttf`,
    ]);
    const offenders = [];
    for (const rule of routing.headers.filter(isCacheControlRule)) {
      for (const probe of probes) {
        if (matches(rule.source, probe)) offenders.push(`${rule.source} ⇒ ${probe}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('Κ8 — κάθε αρχείο φακέλου immutable: όνομα με hash = sha256[0..12] των bytes', () => {
    const offenders = [];
    for (const row of immutableRows) {
      for (const abs of filesUnder(path.join(ROOT, row.dir))) {
        const nameHash = HASHED_NAME.exec(path.basename(abs))?.[1] ?? null;
        const actual = sha256Prefix(abs);
        if (nameHash !== actual) offenders.push(`${path.relative(ROOT, abs)} (όνομα ${nameHash} · bytes ${actual})`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('ADR-860 §Ε5 — σελίδα: κανένα stale-while-revalidate προς τον browser', () => {
  let routing;

  beforeAll(() => {
    routing = resolveProductionRouting();
  });

  test('Λ2 — παρονομαστής: το config δηλώνει expireTime (αλλιώς ισχύει η προεπιλογή του 1 έτους)', () => {
    expect(typeof routing.expireTime).toBe('number');
  });

  test('Κ5 — ο header που θα έγραφε το ΙΔΙΟ το Next δεν έχει stale-while-revalidate', () => {
    const offenders = PAGE_REVALIDATE_SECONDS
      .map((revalidate) => getCacheControlHeader({ revalidate, expire: routing.expireTime }))
      .filter((header) => /stale-while-revalidate/.test(header));
    expect(offenders).toEqual([]);
  });
});
