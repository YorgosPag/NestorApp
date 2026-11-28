/**
 * CHECK 3.96 — η πύλη της ζωντανής σύνδεσης (ADR-894 §10.7).
 *
 * | Άγκυρα | Τι φυλά |
 * |---|---|
 * | Α1–Α5 | ο κανόνας της απαίτησης: `&&` αρκεί ένας · `||` χρειάζεται όλους · `!` ποτέ · μέθοδος ≠ κλήση · σταθερό σημείο |
 * | Δ1–Δ3 | η δομή: `{database}` δεν είναι μπλοκ · αριθμός γραμμής του ΠΗΓΑΙΟΥ · το εσωτερικό `match` |
 * | Ζ | το ΖΩΝΤΑΝΟ δέντρο: 0 ευρήματα ΚΑΙ ο πληθυσμός που μετρήθηκε (όχι «πράσινο επειδή δεν είδε τίποτα») |
 * | Μ1–Μ5 🔴 | μεταλλάξεις που ΕΚΤΕΛΟΥΝ την πύλη πάνω στους πραγματικούς κανόνες |
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { parse, requires, tokenize, guardedFunctions } = require('../lib/rules-liveness/liveness.js');
const { readRulesStructure } = require('../lib/rules-liveness/rules-structure.js');
const { sweep } = require('../lib/rules-liveness/gate.js');
const { GATE_STATES } = require('../lib/rules-liveness/contract.js');

const ROOT = path.resolve(__dirname, '..', '..');
const real = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const P = 'signInIsLive';
const req = (expr, guarded = new Map()) => requires(parse(tokenize(expr)), P, guarded);

/** Σάρωση με ΕΝΑ αρχείο πειραγμένο — το άλλο πραγματικό. */
function sweepWith(file, mutate) {
  return sweep(ROOT, (f) => (f === file ? mutate(real(f)) : real(f)));
}
const statesOf = (result) => result.violations.map((v) => v.state);

describe('Α — ο κανόνας της απαίτησης', () => {
  it('Α1 — `&&`: αρκεί ένας κλάδος να απαιτεί', () => {
    expect(req(`request.auth != null && ${P}()`)).toBe(true);
  });
  it('Α2 🔴 `||`: ΚΑΘΕ κλάδος πρέπει να απαιτεί', () => {
    expect(req(`request.auth.uid == x || ${P}()`)).toBe(false);
    expect(req(`(${P}() && a) || (b && ${P}())`)).toBe(true);
  });
  it('Α3 — `!` ποτέ δεν απαιτεί', () => {
    expect(req(`!${P}()`)).toBe(false);
  });
  it('Α4 — μέθοδος με το ίδιο όνομα ΔΕΝ είναι κλήση του κατηγορήματος', () => {
    expect(req(`request.auth.token.${P}()`)).toBe(false);
  });
  it('Α5 — σταθερό σημείο: α → β → κατηγόρημα', () => {
    const guarded = guardedFunctions([
      { name: 'a', expr: 'b() && x == 1' },
      { name: 'b', expr: `request.auth != null && ${P}()` },
      { name: 'c', expr: 'request.auth.uid == y' },
    ], P);
    expect([...guarded]).toEqual([['a', true], ['b', true], ['c', false]]);
  });
});

describe('Δ — η δομή του αρχείου', () => {
  const source = [
    'service cloud.firestore {',
    '  match /databases/{database}/documents {',
    "    function f() { return x == '}'; } // }",
    '    match /a/{id} {',
    '      allow read: if true;',
    '    }',
    '  }',
    '}',
  ].join('\n');

  it('Δ1 — το `{database}` και το `}` σε συμβολοσειρά/σχόλιο δεν σπάνε τη δομή', () => {
    const { functions, allows } = readRulesStructure(source);
    expect(functions.map((fn) => fn.name)).toEqual(['f']);
    expect(allows).toHaveLength(1);
  });
  it('Δ2 — αριθμός γραμμής του ΠΗΓΑΙΟΥ (τα σχόλια δεν τον μετακινούν)', () => {
    expect(readRulesStructure(source).allows[0].line).toBe(5);
  });
  it('Δ3 — το εσωτερικό `match` της δήλωσης', () => {
    expect(readRulesStructure(source).allows[0].matchPath).toBe('/a/{id}');
  });
});

describe('Ζ — το ζωντανό δέντρο', () => {
  // Μετρήθηκε 2026-10-03: 759 (2026-09-30) + 2 (`a228f670` ADR-901 Φ1) + 3 (`c715669a` ownership) + 2 (`3972a48a`
  // ADR-862 Φ1) — η πύλη έμεινε κόκκινη από τότε — + 2 (ADR-901 Φ3, `engagement_invitations`: read/write `if false`) + 2 (ADR-901 Φ4.4, `conveyance_contributions`: read/write `if false`) + 2 (ADR-900 §8 #2 2β.4, `public_units`: read `if true` δηλωμένο στο συμβόλαιο + write `if false`) + 2 (ADR-901 Φ4.5, `conveyance_document_requests`: read/write `if false`) + 3 (ADR-901 §14.8, `conveyance_view_signals`: get του κατόχου με `isAuthenticated` + list `if false` + create/update/delete `if false`). Νέο `allow` ⇒ νέα μέτρηση **με** τη σύνθεσή της, ποτέ σκέτος αριθμός.
  // 2026-10-08: −2 (ADR-845 §7.17 Α4β — τα σκέλη κάδου/επαναφοράς της `files` έφυγαν: ο κάδος είναι πράξη διακομιστή) ⇒ 775.
  // 2026-10-16: +1 (`9bf4ba32` ADR-910 — `floor_stack_locks`: read/write `if false`) −2 (`720e2ef5` ADR-ACC-010 §2.1.1 Φ6 —
  // `accounting_fiscal_periods`: τα create/update/delete του πελάτη ενώθηκαν σε ΕΝΑ `if false`· οι μεταβάσεις πέρασαν στο API,
  // το read με `canReadAccounting` έμεινε) +2 (`4ed7d455` ADR-915 Φ5α — `document_expiry_alert_ledgers`: read/write `if false`) ⇒ 776.
  // 2026-10-17: +2 (ADR-915 §26 — `document_obligor_designations`: read/write `if false`) ⇒ 778.
  // 2026-10-17: +2 (ADR-915 §27 — `document_issuance_assignments`: read/write `if false`) ⇒ 780.
  // 2026-10-17: +2 (ADR-915 §28 — `document_issuance_invitations`: read/write `if false`) ⇒ 782.
  // 2026-10-18: +2 (ADR-915 §35 — `property_upkeep_declarations`: read/write `if false`) ⇒ 784.
  // 2026-10-24 (μετρημένο ανά commit με την πύλη, 0 παραβιάσεις σε κάθε σημείο): +2 (`409045e7` ADR-916 —
  // `property_handovers`: read με `isAuthenticated` + `isInternalUserOfCompany`, write `if false`) +2 (`8ee306bc` ADR-916 —
  // `property_handover_invitations`: read/write `if false`) +2 (`bf6a1a6a` ADR-916 — `property_handover_deliveries`:
  // read/write `if false`) +2 (`3183c2bf` ADR-917 F3b — `project_budget_lines`: read/write `if false`) +2 (`2a5c4f55`
  // ADR-918 — `property_handover_protocols`: read/write `if false`) ⇒ 794. Το `92d7d427` (ADR-917 F4) ΜΕΤΕΤΡΕΨΕ κλάδους, ±0.
  // 2026-10-25: +10 (ADR-923 Φ1β — πέντε συλλογές σχήματος καταλόγου `catalog_attributes` · `catalog_attribute_groups` ·
  // `catalog_measurement_families` · `catalog_categories` · `catalog_families`: η καθεμία read με `isAuthenticated` +
  // `isInternalUserOfCompany`, write `if false`) ⇒ 804.
  // 2026-10-25: +10 (ADR-923 Φ2β — πέντε συλλογές δεδομένων καταλόγου `catalog_product_models` · `catalog_products` ·
  // `catalog_assets` · `catalog_settings` · `catalog_unique_values`: ίδιο σχήμα, read με `isAuthenticated` +
  // `isInternalUserOfCompany`, write `if false`) ⇒ 814.
  // 2026-10-27: +16 (ADR-923 Φ3β — οκτώ συλλογές τιμολόγησης `catalog_price_lists` · `catalog_price_list_versions` ·
  // `catalog_price_list_lines` · `catalog_discount_groups` · `catalog_customer_groups` · `catalog_customer_assignments` ·
  // `catalog_discount_conditions` · `catalog_pricing_slots`: ίδιο σχήμα, read με `isAuthenticated` +
  // `isInternalUserOfCompany`, write `if false`) ⇒ 830.
  // 2026-10-31: το `main` μετρούσε ήδη 833, όχι 830: +3 από το `catalog_pricing_view_signals` (ADR-923 «3δ» Ζ, get · list ·
  // write), χωρίς ενημέρωση αυτής της άγκυρας. +6 (ADR-923 Φ4 — τρεις συλλογές εισαγωγής `catalog_import_profiles` ·
  // `catalog_import_batches` · `catalog_import_proposals`: read/write `if false`) ⇒ 839.
  // 2026-10-31: +4 (ADR-923 Φ5 — `catalog_publication_recipes` · `catalog_publication_runs`: read/write `if false`) ⇒ 843,
  // και +1 στο Storage (`catalog-publications`: read, write `if false`) ⇒ 72.
  // 2026-11-01: +2 (ADR-923 Φ4 Ε6 — `catalog_import_page_readings`: read/write `if false`) ⇒ 845.
  // +2 (ADR-923 Φ6α — `catalog_visibility_rules`: read/write `if false`) ⇒ 847.
  // +6 (ADR-923 §5.12 — `supply_relationships` · `supply_invitations` · `supply_request_links`: read/write `if false`) ⇒ 853.
  // 2026-11-02: +6 (ADR-923 §5.13 — η δημόσια βιτρίνα, χωρίς ενημέρωση αυτής της άγκυρας) και +3 (§22 Υ8 — `catalog_supplier_profiles` read/write ·
  // `public_supplier_profiles` read, write) ⇒ 862. +1 (§16 — `supplier_brand_claims`) ⇒ 863.
  // 2026-11-07: +2 (ADR-923 §5.15 Θ.1β — `catalog_editions`: read/write `if false`) ⇒ 865.
  // 2026-11-09: η άγκυρα ήταν ήδη κόκκινη στο κλαδί: το δέντρο μετρούσε 877, όχι 865 (+12 από commits που άλλαξαν το
  // `firestore.rules` χωρίς αυτή την άγκυρα — πιθανότατα `968ee82f` ADR-931 · `f79d01ae` ADR-930, δεν επαληθεύτηκε ανά commit).
  // +2 (ADR-923 §5.5.2 Β5 — `catalog_import_label_memory`: read/write `if false`) ⇒ 879, μετρημένο με τη μηχανή.
  // +4 (ADR-934 §5.2.2 Μ-β3 — `catalog_media_sources` · `catalog_import_asset_fetches`: read/write `if false`) ⇒ 883.
  // +2 (ADR-942 Φ0 — `document_requests`: read/write `if false`) −2 (ADR-942 Φ0 contract — σβήστηκε το
  // `conveyance_document_requests`) ⇒ 883. ⚠️ Μετρημένο 2026-11-16: το δέντρο είχε ΗΔΗ 891 (όχι 883) πριν από
  // το ADR-942 — απόκλιση +8 από αλλαγές που δεν ενημέρωσαν την άγκυρα· ΔΕΝ αποδόθηκε εδώ.
  // 2026-11-18 (ADR-945 Φ1β): η πύλη μετρά 899. Μετρημένο με γραμμές `allow` ανά revision: `main` πριν την Φ1β
  // (`cebce5de`) = 897, μετά = 899 ⇒ **+2 δικά μας** (`document_issuance_requests`: read/write `if false`). Τα υπόλοιπα
  // +14 πάνω από το 883 προϋπήρχαν (τα +8 του 2026-11-16 και +6 από τότε)· ΔΕΝ αποδόθηκαν ανά commit. 883 + 14 + 2 = 899.
  // 2026-11-19: +1 (ADR-332 §D33 — `address_position_work`: read, write `if false`) ⇒ 900, μετρημένο με την πύλη.
  // 2026-11-23: +2 (ADR-947 Φ2 — `objective_value_snapshots`: read/write `if false`) ⇒ 902. ⚠️ ΔΕΝ μετρήθηκε με την
  // πύλη (κανένα test χωρίς έγκριση Giorgio): 900 + 2 υποθέτει ότι η άγκυρα ήταν πράσινη πριν.
  // 🔴 2026-11-29 (ADR-783 χάρτης κόκκινων): η υπόθεση ήταν ΨΕΥΔΗΣ. Μετρημένο ανά commit: `984a4159` = 900 · `3bf9d7c8`
  // +2 (ADR-948 §8 — `contact_registry_checks`: read/write `if false`, παράλληλο του ADR-947, ΧΩΡΙΣ ενημέρωση άγκυρας)
  // · `72feb4c1` +2 (ADR-947 Φ2) · `081a6baa` +1 (ADR-951 §4.4 — `companies/{W}/brand_logo_versions`: read, write `if false`)
  // ⇒ 905. Όλα `if false` ⇒ κανένα δεν αγγίζει συνδεδεμένο άνθρωπο, 0 ευρήματα. Επιβεβαιωμένο με την πύλη.
  it('Ζ 🔑 0 ευρήματα — ΚΑΙ ο πληθυσμός είναι αυτός που μετρήθηκε (905 + 72 allow)', () => {
    const result = sweep(ROOT);
    expect(result.violations).toEqual([]);
    expect(result.perFile.map((f) => f.allows)).toEqual([905, 72]);
    expect(result.tally[GATE_STATES.COVERED]).toBeGreaterThan(600);
    expect(result.claimName).toBe('revokedSignIns');
  });
});

describe('Μ 🔴 — μεταλλάξεις που ΕΚΤΕΛΟΥΝ την πύλη', () => {
  it('Μ1 — ρίζα «απλοποιημένη» σε σκέτο `request.auth != null` ⇒ ακάλυπτα (και ό,τι κρέμεται)', () => {
    const result = sweepWith('firestore.rules', (s) => s.replace('return request.auth != null && signInIsLive();', 'return request.auth != null;'));
    expect(result.tally[GATE_STATES.UNCOVERED_ALLOW]).toBeGreaterThan(400);
  });
  it('Μ2 — επαναφορά του σκέτου `request.auth.uid == createdBy` ⇒ τα 26 της λογιστικής', () => {
    const result = sweepWith('firestore.rules', (s) => s
      .replace('((isOwner(createdBy) && belongsToCompany(companyId)) || isCompanyAdminOfCompany(companyId))', '(request.auth.uid == createdBy || isCompanyAdminOfCompany(companyId))')
      .replace('return (isOwner(createdBy) && belongsToCompany(companyId)) || isCompanyAdminOfCompany(companyId);', 'return request.auth.uid == createdBy || isCompanyAdminOfCompany(companyId);'));
    expect(result.tally[GATE_STATES.UNCOVERED_ALLOW]).toBe(26);
  });
  it('Μ3 — κατηγόρημα που ρωτά ΑΛΛΟ claim ⇒ claim-mismatch (Storage)', () => {
    const result = sweepWith('storage.rules', (s) => s.replace("get('revokedSignIns', [])", "get('revoked', [])"));
    expect(statesOf(result)).toContain(GATE_STATES.CLAIM_MISMATCH);
  });
  it('Μ4 — νέο `if true` εκτός κλειστού συνόλου ⇒ undeclared-public', () => {
    const result = sweepWith('storage.rules', (s) => s.replace('allow read: if isInternalUserOfCompany(companyId);', 'allow read: if true;'));
    expect(statesOf(result)).toContain(GATE_STATES.UNDECLARED_PUBLIC);
  });
  it('Μ5 — το κατηγόρημα λείπει ⇒ missing-predicate', () => {
    const result = sweepWith('storage.rules', (s) => s.replace('function signInIsLive()', 'function somethingElse()'));
    expect(statesOf(result)).toContain(GATE_STATES.MISSING_PREDICATE);
  });
});
