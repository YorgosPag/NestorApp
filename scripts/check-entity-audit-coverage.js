#!/usr/bin/env node
/**
 * CHECK 3.17 — Entity Audit Coverage (Ratchet Mode)
 *
 * Enforces that every Firestore *write* to an audit-tracked collection
 * (projects, contacts, buildings, properties, floors, parking, storage,
 * purchase_orders, companies) lives in a file that also calls
 * `EntityAuditService.recordChange(...)` from the ADR-195 SSoT module.
 *
 * Why this exists:
 *   2026-04-11 incident — project creation via /api/projects/list was
 *   writing the new project document but never invoking the centralized
 *   audit service, so the per-project "Ιστορικό" tab was empty even
 *   though the reader side was fully wired (ADR-195 Phase 3). The SSoT
 *   registry already forbids *direct writes* to `entity_audit_trail`
 *   from anywhere but `entity-audit.service.ts`; this check closes the
 *   symmetric gap on the *writer* side — any handler that mutates an
 *   audit-tracked entity must record a matching audit entry.
 *
 * Strategy (v1 — file-level):
 *   For every src/**\/*.{ts,tsx} file:
 *     1. Detect writes to tracked collections. Accepted shapes:
 *          COLLECTIONS.<KEY>                   (anywhere in file)
 *          db.collection(COLLECTIONS.<KEY>)    followed by .set|.update|.delete|.add
 *          adminDb.collection(COLLECTIONS.<KEY>).doc(...).set|update|delete
 *          setDoc / updateDoc / deleteDoc / addDoc referencing COLLECTIONS.<KEY>
 *     2. If (write count > 0) and file does NOT contain
 *        `EntityAuditService.recordChange(` → violation.
 *
 *   File-level scope is deliberately coarse: a file with one covered
 *   write path and one uncovered write path will currently pass. This
 *   is acceptable for v1 because every existing handler we've migrated
 *   so far has been 1-write-per-file, and the baseline ratchet will
 *   force the remainder through on touch. Scope-aware refinement is a
 *   v2 follow-up.
 *
 * Ratchet semantics:
 *   - Baseline: .entity-audit-coverage-baseline.json (array of relative
 *     file paths that are grandfathered in).
 *   - New file with violations → BLOCK.
 *   - Existing baselined file → OK (still listed but allowed).
 *   - Baselined file that has been *fixed* (now covered) → OK; running
 *     `npm run audit-coverage:baseline` will ratchet it out.
 *   - Violations can only decrease.
 *
 * CLI:
 *   node scripts/check-entity-audit-coverage.js              # staged files
 *   node scripts/check-entity-audit-coverage.js --all        # full src/ scan
 *   node scripts/check-entity-audit-coverage.js --write-baseline
 *   node scripts/check-entity-audit-coverage.js path/a.ts    # explicit targets
 *
 * Exit codes:
 *   0 — no blocking violations
 *   1 — at least one new or regressed violation
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { openGateInput, commitInput } = require('./lib/gate-input');
// ---------------------------------------------------------------------------
// Paths & constants
// ---------------------------------------------------------------------------
const PROJECT_ROOT = path.resolve(__dirname, '..');
const BASELINE_FILE = path.join(PROJECT_ROOT, '.entity-audit-coverage-baseline.json');
/**
 * COLLECTIONS keys that map to an AuditEntityType (see src/types/audit-trail.ts).
 * Only these trigger the check — unlisted collections are out of scope.
 */
const TRACKED_COLLECTION_KEYS = new Set([
  'CONTACTS',
  'COMPANIES',
  'PROJECTS',
  'BUILDINGS',
  'PROPERTIES',
  'FLOORS',
  'PARKING_SPACES',
  'STORAGE',
  'PURCHASE_ORDERS',
  // ADR-864 Φ1β — η αγγελία ιδιοκτήτη (audit entityType: 'owner_property', βιβλίο 'custody').
  // Κάθε ανθρώπινη πράξη περνά από το `persist()` του owner-property-write.service.ts.
  'OWNER_PROPERTIES',
  // ADR-866 Φ1.1 — ο φάκελος του ακινήτου (audit entityType: 'property_dossier', βιβλίο 'custody').
  // Κάθε γραφή περνά από το property-dossier-write.service.ts (ίχνος μετά το commit).
  'PROPERTY_DOSSIERS',
  // ADR-945 Δ4β — «οι επαγγελματίες μου» του ιδιώτη (audit entityType: 'owner_professional', βιβλίο 'custody').
  // Ο ΕΝΑΣ γραφέας `stageOwnerProfessionalUpsert` ζει στο ίδιο αρχείο με τον καταγραφέα του (`recordOwnerProfessionalWrite`).
  'OWNER_PROFESSIONALS',
  // ADR-916 §5.2 — η παράδοση φακέλου από πώληση (audit entityType: 'property_handover', βιβλίο 'company').
  // Κάθε γραφή περνά από το property-handover-write.service.ts (ίχνος μετά το commit).
  'PROPERTY_HANDOVERS',
  // ADR-867 Β5 — η ομάδα της πράξης (audit entityType: 'network_act_team', βιβλίο 'company').
  // Κάθε αλλαγή μετά τη γέννηση περνά από το `commitActTeamVersion` του act-team-writer.ts.
  'NETWORK_ACT_TEAMS',
  // ADR-901 Φ1 — η υπόθεση μεταβίβασης (audit entityType: 'conveyance_case', βιβλίο 'company').
  // Κάθε γραφή περνά από το conveyance-case.service.ts.
  'CONVEYANCE_CASES',
  // ADR-930 — η ευκαιρία πώλησης (audit entityType: 'opportunity', βιβλίο 'company').
  // Η αλλαγή σταδίου περνά από το opportunity-stage-transition.server.ts (ίχνος μετά το commit).
  'OPPORTUNITIES',
  // ADR-917 Φ3β — γραμμή προϋπολογισμού έργου (audit entityType: 'project', βιβλίο 'company').
  // Κάθε γραφή περνά από το project-budget-lines.server.ts (ίχνος μετά το commit).
  'PROJECT_BUDGET_LINES',
  // ADR-923 §5.9 — το σχήμα του καταλόγου προμηθευτή (audit entityType: 'catalog_*', βιβλίο 'company').
  // Κάθε γραφή περνά από τη μηχανή `src/server/catalog/catalog-store.server.ts` (ίχνος μετά το commit).
  'CATALOG_ATTRIBUTES',
  'CATALOG_ATTRIBUTE_GROUPS',
  'CATALOG_MEASUREMENT_FAMILIES',
  'CATALOG_CATEGORIES',
  'CATALOG_FAMILIES',
  // ADR-923 §5.10 — τα δεδομένα του καταλόγου, ίδια μηχανή. (`CATALOG_UNIQUE_VALUES` ΟΧΙ: ευρετήριο, όχι οντότητα.)
  'CATALOG_PRODUCT_MODELS',
  'CATALOG_PRODUCTS',
  'CATALOG_ASSETS',
  'CATALOG_SETTINGS',
  'CATALOG_SUPPLIER_PROFILES',
  // ADR-344 Phase 7.B — DXF text templates (audit entityType: 'text_template')
  'TEXT_TEMPLATES',
  // ADR-363 Phase 1D-C — BIM wall entities (audit via wall-audit-client.ts → /api/audit-trail/record)
  'FLOORPLAN_WALLS',
  // ADR-363 Phase 2 — BIM opening entities (audit via opening-audit-client.ts → /api/audit-trail/record)
  'FLOORPLAN_OPENINGS',
  // ADR-363 Phase 3 — BIM slab entities (audit via slab-audit-client.ts → /api/audit-trail/record)
  'FLOORPLAN_SLABS',
  // ADR-363 Phase 3.7 — BIM slab-opening entities (audit via slab-opening-audit-client.ts → /api/audit-trail/record)
  'FLOORPLAN_SLAB_OPENINGS',
  // ADR-363 Phase 4 — BIM column entities (audit via column-audit-client.ts → /api/audit-trail/record)
  'FLOORPLAN_COLUMNS',
  // ADR-363 Phase 5 — BIM beam entities (audit via beam-audit-client.ts → /api/audit-trail/record)
  'FLOORPLAN_BEAMS',
]);
/**
 * Files that are allowed to write to tracked collections without recording
 * an audit entry themselves. These fall into three categories:
 *   - The audit service itself (it IS the SSoT — nothing to record against).
 *   - Read-only query/lookup services (the check is write-focused but some
 *     files reference COLLECTIONS.* in cast/type positions).
 *   - Infrastructure layers that delegate writes upward (e.g. deletion guards
 *     that return metadata but do not themselves mutate).
 *
 * Use sparingly — prefer fixing the handler over exempting it.
 */
const HARD_EXEMPT_PATTERNS = [
  // SSoT audit module — cannot record against itself
  /[\\/]services[\\/]entity-audit\.service\.ts$/,
  // Type/interface files
  /\.d\.ts$/,
  // Test files
  /\.test\.(ts|tsx)$/,
  /\.spec\.(ts|tsx)$/,
  /[\\/]__tests__[\\/]/,
  // Audit infrastructure — writes go TO audit subcollections (audit_logs, system_audit_logs).
  // Calling recordChange() here would create infinite recursion (audit writing to audit).
  /[\\/]lib[\\/]auth[\\/]audit-core\.ts$/,
  // Client-SDK files — EntityAuditService has `import 'server-only'` and cannot be
  // imported from browser context. These files use firebase/firestore (client SDK).
  /[\\/]components[\\/]debug[\\/]FirestoreTestData\.tsx$/,                   // debug test-data seeder
  /[\\/]database[\\/]migrations[\\/]002_normalize_floors_collection\.ts$/,   // client-SDK migration
  /[\\/]services[\\/]ownership[\\/]ownership-table-service\.ts$/,            // client-SDK; millesimalShares writes in finalizeTable
  // ADR-363 Phase 1D-C — client-SDK wall service; audit is recorded via wall-audit-client.ts in the hook layer
  /[\\/]bim[\\/]walls[\\/]wall-firestore-service\.ts$/,
  // ADR-363 Phase 2 — client-SDK opening service; audit via opening-audit-client.ts in the hook layer
  /[\\/]bim[\\/]walls[\\/]opening-firestore-service\.ts$/,
  // ADR-363 Phase 3 — client-SDK slab service; audit via slab-audit-client.ts in the hook layer
  /[\\/]bim[\\/]slabs[\\/]slab-firestore-service\.ts$/,
  // ADR-363 Phase 3.7 — client-SDK slab-opening service; audit via slab-opening-audit-client.ts in the hook layer
  /[\\/]bim[\\/]slab-openings[\\/]slab-opening-firestore-service\.ts$/,
  // ADR-363 Phase 4 — client-SDK column service; audit via column-audit-client.ts in the hook layer
  /[\\/]bim[\\/]columns[\\/]column-firestore-service\.ts$/,
  // ADR-363 Phase 5 — client-SDK beam service; audit via beam-audit-client.ts in the hook layer
  /[\\/]bim[\\/]beams[\\/]beam-firestore-service\.ts$/,
  // ADR-864 Φ1β — η ΠΥΛΗ ΓΡΑΦΗΣ της αγγελίας: το ίχνος το γράφει το `owner-property-audit.ts`
  // (που καλεί `EntityAuditService.recordChange`), και το `persist()` το απαιτεί ΣΤΟΝ ΤΥΠΟ —
  // ισχυρότερο από αυτόν τον file-level έλεγχο. Άγκυρα που το ΕΚΤΕΛΕΙ:
  // `services/owner-property/__tests__/owner-property-audit-trail.test.ts` (Β2 · Β2β).
  // ⚠️ Δηλωμένο κενό: το `setOwnerPropertyMandate` (συναλλαγή, όχι `persist`) — βιβλίο ADR-861.
  /[\\/]services[\\/]owner-property[\\/]owner-property-write\.service\.ts$/,
  // ADR-898 Φ3β — οι ΔΗΛΩΣΕΙΣ ΤΗΣ ΑΝΤΙΚΕΙΜΕΝΙΚΗΣ: γράφει σε συναλλαγή (καμία απάντηση δεν χάνεται), και το ίχνος
  // περνά από την ίδια συνέχεια με κάθε γραφή αγγελίας (`owner-property-write-completion.ts` → `owner-property-audit.ts`
  // → `EntityAuditService.recordChange`). Άγκυρα που το ΕΚΤΕΛΕΙ:
  // `services/owner-property/__tests__/owner-property-declarations.test.ts` (Δ4 — ΕΝΑ ίχνος, με τα πεδία· απόρριψη ⇒ κανένα).
  // ⚠️ 2026-10-13 (ADR-777 §8.93): η συναλλαγή ανέβηκε στο `owner-property-amendment.ts` — ΕΝΑΣ γραφέας για δηλώσεις
  // αντικειμενικής ΚΑΙ κοινόχρηστα. Οι δύο υπηρεσίες δεν αγγίζουν πια τη συλλογή· η εξαίρεση ακολούθησε τον γραφέα.
  /[\\/]services[\\/]owner-property[\\/]owner-property-amendment\.ts$/,
  // ADR-864 Φ3 (Α18) — η ΣΥΝΑΙΝΕΣΗ ΚΛΕΙΣΤΗΣ ΔΙΑΘΕΣΗΣ: γράφει σε συναλλαγή (CAS), και το ίχνος περνά από
  // το ίδιο `owner-property-audit.ts` (`recordOwnerPropertyWrite` + `extraChanges`) — μία πράξη, μία
  // εγγραφή. Άγκυρα που το ΕΚΤΕΛΕΙ: `services/mandate/__tests__/private-marketing-consent.test.ts`
  // (Α18 — αίτημα · παροχή · ανάκληση, μετάλλαξη M14 κόκκινη).
  /[\\/]services[\\/]mandate[\\/]private-marketing-consent\.service\.ts$/,
  // ADR-864 Φ1β — γραφείς ΠΑΡΑΓΩΓΩΝ του `owner_properties`, ΟΧΙ πράξεων ανθρώπου. Ονομαστικά,
  // με λόγο — ΠΟΤΕ σιωπηλή baseline. Το ιστορικό της αγγελίας καταγράφει ό,τι ΑΠΟΦΑΣΙΣΕ κάποιος·
  // αυτοί ξαναγράφουν ό,τι ήδη αποφασίστηκε:
  //   · publication: η κατάσταση δημοσίευσης (`publication`) μετά την επαναπροβολή
  /[\\/]services[\\/]owner-property[\\/]owner-property-publication\.service\.ts$/,
  //   · mandate-expiry: ο δείκτης σάρωσης `mandatesExpireAt` (παράγεται από τις εντολές)
  /[\\/]services[\\/]mandate[\\/]mandate-expiry\.service\.ts$/,
  //   · property-handover-progress-write (ADR-916 §5.19): ΤΗΛΕΜΕΤΡΙΑ της παράδοσης μετά τη συμφιλίωση — έκβαση email
  //     πρόσκλησης/ανάκλησης, πρόοδος αντιγραφής. Τα παρακολουθούμενα πεδία (κύκλος ζωής · παραλήπτης · πρόσκληση ·
  //     ανάκληση) τα γράφει ΜΟΝΟ το `property-handover-write.service.ts`, με ίχνος· ο δείκτης Πρωτοκόλλου επιστρέφει
  //     `write` και το ίχνος του το γράφει ο καλών (`property-handover-protocol-write.service.ts` → `recordHandoverWrite`).
  //     Εξήχθη από τον γραφέα για το N.7.1 (468/500) — πριν, περνούσε μόνο επειδή μοιραζόταν αρχείο με εκείνον.
  //     Άγκυρες: `property-handover-withdrawal-flow.test.ts` (Ζ48β CAS) · `handover-withdrawal-authority.test.ts` (Η4).
  /[\\/]services[\\/]property-handover[\\/]property-handover-progress-write\.ts$/,
  //   · agency-listings-sweep: σάρωση συστήματος `mandate.agencyRevokedAt` όταν ανακαλείται
  //     γραφείο — το βιβλίο της εντολής είναι το ADR-861 (έκδοση συναίνεσης), όχι το ADR-195
  /[\\/]services[\\/]mandate[\\/]agency-listings-sweep\.service\.ts$/,
  // ADR-884 Κ3β — η ΓΕΝΝΗΣΗ ΕΠΑΦΗΣ ΛΟΓΑΡΙΑΣΜΟΥ: η επαφή γράφεται μέσα στη συναλλαγή της πράξης
  // (αποδοχή εντολής · έγκριση θέασης), και το ίχνος το γράφει ο ΕΝΑΣ γραφέας
  // `services/contact/account-contact-resolver.ts` (`recordAccountContactBirth` →
  // `EntityAuditService.recordChange`) μετά το commit — μόνο για επαφή που όντως γεννήθηκε.
  // Άγκυρες: `server/spatial-tour/__tests__/tour-access-contact.test.ts` ·
  // `services/mandate/__tests__/mandate-decision.test.ts`.
  /[\\/]server[\\/]spatial-tour[\\/]tour-access-decision\.ts$/,
  /[\\/]services[\\/]mandate[\\/]mandate-acceptance\.service\.ts$/,
  //   · ίδιο σχήμα, ADR-923 §5.13 Τ4: η επαφή προμηθευτή πλατφόρμας γράφεται στη ΜΙΑ συναλλαγή του `createRfq`, και το
  //     ίχνος το γράφει ο ίδιος γραφέας (`recordAccountContactBirth`) στο `rfq-service.ts` μετά το commit, μόνο για `new`.
  //     Άγκυρα: `subapps/procurement/services/__tests__/rfq-create.test.ts` («το ίχνος της νέας επαφής…», μετάλλαξη M15).
  /[\\/]subapps[\\/]procurement[\\/]services[\\/]rfq-create-transaction\.ts$/,
  // 2026-10-06 — ΜΕΤΑΠΤΩΣΕΙΣ ΜΟΡΦΗΣ που έγιναν ορατές με το δηλωμένο πεδίο γραφής (`flushInBatches`). Ονομαστικά,
  // με λόγο — ΠΟΤΕ σιωπηλή baseline. Καμία δεν είναι πράξη ανθρώπου· την ίδια την εκτέλεση την καταγράφει ο φάκελος
  // της μετάπτωσης (`logMigrationExecuted`, ADR-704):
  //   · address-labels: γράφει ΜΟΝΟ `contacts`, που έχουν CDC (`auditContactWrite`) — η γραμμή γράφεται από το
  //     trigger· κλήση `recordChange` εδώ θα ήταν το διπλότυπο που αφαίρεσε η Φάση 3 του ADR-195
  /[\\/]api[\\/]admin[\\/]migrate-address-labels[\\/]migration-operations\.ts$/,
  //   · postal-codes: «546 24» ➜ «54624», ίδια τιμή σε κανονική μορφή. `contacts` ⇒ CDC όπως πάνω.
  //     ⚠️ Δηλωμένο κενό: `projects` · `buildings` ΔΕΝ έχουν CDC ⇒ εκεί η αλλαγή δεν αφήνει γραμμή ανά οντότητα.
  /[\\/]api[\\/]admin[\\/]migrate-postal-codes[\\/]migration-operations\.ts$/,
  //   · contact-hq-container (ADR-332 §D30 Φάση 2): υλοποιεί την αυθεντική λίστα διευθύνσεων όπου λείπει και σβήνει
  //     τα κλειδιά διεύθυνσης της ρίζας. ΜΟΝΟ `contacts` ⇒ CDC όπως πάνω.
  /[\\/]api[\\/]admin[\\/]migrate-contact-hq-container[\\/]migration-operations\.ts$/,
  //   · search-backfill (`migrateContactTenants`, 2026-10-30): συμπληρώνει `companyId` σε επαφές χωρίς οργανισμό —
  //     ΜΟΝΟ `contacts` ⇒ CDC όπως πάνω. Έγινε ορατό όταν το χειρόγραφο `batch.update(doc.ref)` πέρασε στο
  //     `flushInBatches`· ο γραφέας σφραγίζει πλέον τον διαχειριστή, άρα η γραμμή του CDC λέει «από ποιον» (ADR-704).
  /[\\/]api[\\/]admin[\\/]search-backfill[\\/]search-backfill\.handlers\.ts$/,
  //   · legal-form-codes (ADR-948 §8 · CHECK 3.73, 2026-11-23): `AE` ➜ `ae`, ο κωδικός της ρίζας
  //     (`canonicalLegalForm`). ΜΟΝΟ `contacts` ⇒ CDC όπως πάνω· ο γραφέας σφραγίζει τον διαχειριστή (ADR-704).
  /[\\/]api[\\/]admin[\\/]migrate-legal-form-codes[\\/]migration-operations\.ts$/,
  // 2026-12-09 — ADR-964 §3.3: η «Υιοθέτηση επωνυμίας ΓΕΜΗ» γράφει πλέον την επωνυμία στην ΕΠΑΦΗ της εταιρείας
  // (`companyName`), ΜΟΝΟ `contacts` ⇒ CDC (`auditContactWrite`) όπως πάνω· ο γραφέας σφραγίζει τον άνθρωπο
  // (`performerStamp`), άρα η γραμμή του CDC λέει «από ποιον». `recordChange` εδώ = το διπλότυπο της Φάσης 3 του
  // ADR-195. Η λογιστική πλευρά (`COMPANY_LEGAL_NAME_CHANGED`) γράφεται ήδη στην ΙΔΙΑ συναλλαγή.
  // Άγκυρα: `services/company-registry/__tests__/legal-name-adoption.test.ts` Υ1 (σφραγίδα `_lastModifiedBy` στην επαφή).
  /[\\/]services[\\/]company-registry[\\/]legal-name-adoption\.service\.ts$/,
];
/**
 * Write operations to detect.
 *
 * v1.1 precision refinement (2026-04-11): the original scanner matched any
 * `.set(` / `.add(` / `.update(` / `.delete(` within a 600-char window of
 * `COLLECTIONS.<KEY>`, which produced false positives for plain-JS calls
 * like `Map.set()`, `Set.add()`, `Array.push()` ... in files that only
 * *read* from a tracked collection. Example: building-spaces.service.ts
 * iterates parking docs and calls `spaceLookup.set(id, ...)` — not a
 * Firestore write.
 *
 * The fix: chain writes must be preceded by a Firestore-ref shape
 * (`.doc(...)` or `.collection(...)`) so we never match bare method calls
 * on arbitrary identifiers. Module fns (setDoc/updateDoc/deleteDoc/addDoc)
 * are already precise and stay as-is.
 */
// Direct chain: `...doc(id).set|update|delete(` or `...collection(ref).add(`
const CHAIN_DIRECT_RE =
  /\.\s*doc\s*\([^)]*\)\s*\.\s*(?:set|update|delete)\s*\(|\.\s*collection\s*\([^)]*\)\s*\.\s*add\s*\(/g;
// Variable chain: `projectRef.update(...)`, `docRef.set(...)`, `batch.update(...)`, etc.
// Restricted to identifier shapes that look like Firestore refs so bare JS
// `Map.set()` / `Set.add()` / `Array.push()` never match.
const CHAIN_VAR_RE =
  /\b(?:\w*Ref|\w*Doc|ref|doc|batch|transaction|tx|writeBatch)\s*\.\s*(?:set|update|delete|create)\s*\(/g;
const MODULE_WRITE_RE = /\b(?:setDoc|updateDoc|deleteDoc|addDoc)\s*\(/g;
/**
 * Versioned writes (2026-10-05): `withVersionCheck({ collection: COLLECTIONS.X, … })` and
 * `withVersionCheckOnCurrent(…)` — the write happens inside `lib/firestore/version-check.ts`,
 * so NONE of the shapes above appears at the call site.
 *
 * Why this exists: `PATCH /api/buildings` wrote every human edit through `withVersionCheck`
 * and never recorded an audit entry. The gate could not see it — the file had a tracked
 * `COLLECTIONS.BUILDINGS` but no write shape — so it was "clean" by blindness, not by coverage.
 *
 * Measured before widening: 9 production call sites, 2 newly flagged, both true positives.
 *
 * ⚠️ DECLARED BLIND SPOT (not fixed here): writes whose collection is a VARIABLE
 * (`db.collection(name).doc(id).update()`). A static scan cannot resolve the variable; flagging
 * every such write measured ~80–90% false positives (admin migrations, backups, system stamps).
 * Tracked in `.claude-rules/pending-ratchet-work.md`.
 */
const VERSIONED_WRITE_RE = /\bwithVersionCheck(?:OnCurrent)?\s*\(/g;
/**
 * Declared write scope (2026-10-06): `flushInBatches(db, updates, { collections: [COLLECTIONS.X, …] })`
 * and `openDeclaredBatch(db, [COLLECTIONS.X, …])` from `lib/admin-batch-utils.ts`. The writer takes
 * ready-made refs, so no write shape and no collection literal appears at the call site — the four
 * floor chains were invisible, covered only by a test with a hard-coded file list.
 *
 * This is the remedy the VARIABLE-collection blind spot above asked for: the caller DECLARES the
 * collections at a statically resolvable point. The declaration cannot lie — the type requires it,
 * and the primitive throws at write time if a ref falls outside it — so reading it here is sound.
 * A file is a writer of every TRACKED key in the declared list (untracked keys are ignored).
 *
 * Measured before widening: 8 call sites of `flushInBatches` + 4 of `openDeclaredBatch`; 6 files
 * newly seen as writers — 4 covered (the chains), 2 admin migrations (named exemptions above).
 *
 * ⚠️ Only an INLINE array of literals is readable. A computed list (`targets.map(…)`) runs, but
 * yields no keys here — pinned by test Σ6, which requires every call site to be literal.
 *
 * ⚠️ An explicit type argument (`flushInBatches<Row>(…)`) is still a call — before 2026-10-26 the pattern required
 * `(` right after the name, so a typed call was INVISIBLE (pinned by Σ7; Σ6 counts calls with an independent pattern).
 */
const DECLARED_WRITE_RE = /\b(flushInBatches|openDeclaredBatch)\s*(?:<[^()]*>)?\s*\(/g;
/** Where the declared list starts inside the call args, per primitive. */
const DECLARED_LIST_ANCHOR = {
  flushInBatches: /\bcollections\s*:\s*\[/,
  openDeclaredBatch: /,\s*\[/,
};
/**
 * Named recorders that a writer may delegate to instead of calling
 * `EntityAuditService.recordChange(` in its own file. CLOSED list, and each entry is
 * VERIFIED on every run: the declared file must itself contain the `recordChange(` call and
 * export the function — a delegate that stops recording stops counting as coverage.
 *
 * Add an entry only when two or more writers share ONE recorder (SSoT); a single writer
 * should call `recordChange` directly.
 */
const AUDIT_RECORDER_DELEGATES = [
  // Η γραμμή μιας ΑΝΘΡΩΠΙΝΗΣ ενημέρωσης (PATCH κτιρίων ×2, PATCH ορόφων) — γεννήθηκε ως `recordBuildingUpdate`.
  { fn: 'recordEntityUpdate', file: 'src/services/audit/record-entity-update.ts' },
  // Η γραμμή μιας ΠΑΡΑΓΩΓΗΣ γραφής των αλυσίδων ορόφου (στοίβα · ειδικές στάθμες · φιλοξενούμενα): εκτελεστής η
  // μηχανή, αιτία η ανθρώπινη πράξη. Τέσσερα αρχεία είχαν η καθεμία το δικό της αντίγραφο.
  { fn: 'recordDerivedWrites', file: 'src/app/api/floors/_shared/floor-cascade-audit.ts' },
  // Η γραμμή μιας γραφής **διακομιστή** με μητρώο παρακολουθούμενων πεδίων (διαφορά → ενέργεια → εγγραφή ·
  // ιδεμπότητα): αγγελία (`owner-property-audit`) · φάκελος (`property-dossier-audit`) · παράδοση (ADR-916, απευθείας).
  { fn: 'recordTrackedEntityWrite', file: 'src/services/entity-audit-tracked-write.ts' },
];
// ---------------------------------------------------------------------------
// ANSI colours (no-op on non-TTY)
// ---------------------------------------------------------------------------
const c = require('./lib/tty-colours').ttyColours();   // SSoT (ADR-924 §8.10)
// ---------------------------------------------------------------------------
// Target selection
// ---------------------------------------------------------------------------
/**
 * Τα σταδιοποιημένα `.ts`/`.tsx` του `src/` — `input.staged` (SSoT, ADR-924 Φ3: ήταν `git diff --cached` χωρίς `-z`,
 * δηλαδή τυφλό σε μη-ASCII μονοπάτια, και σφάλμα του git ⇒ σιωπηλό «κανένα»).
 * @returns {string[]} absolute paths
 */
function listStagedFiles(input) {
  return input.staged((rel) => /^src\/.+\.(ts|tsx)$/.test(rel));
}
/** Κρυφό όνομα (`.foo`) — εκτός σάρωσης, όπως πάντα. */
const isHidden = (name) => name.startsWith('.');
/** @returns {string[]} absolute paths — από την ΕΙΣΟΔΟ (ήταν δικός του `readdirSync`) */
function listAllSrcFiles(input) {
  return input.files(['src'], {
    accept: (rel) => /\.(ts|tsx)$/.test(rel) && !isHidden(path.posix.basename(rel)),
    pruneDir: (dir) => isHidden(path.posix.basename(dir)),
  });
}
/** @param {string} abs @returns {string} relative POSIX-style path */
function relPosix(abs) {
  return path.relative(PROJECT_ROOT, abs).split(path.sep).join('/');
}
/** @param {string} abs @returns {boolean} */
function isExempt(abs) {
  return HARD_EXEMPT_PATTERNS.some((re) => re.test(abs));
}

// ---------------------------------------------------------------------------
// Detection core
// ---------------------------------------------------------------------------

/**
 * Strip line comments, block comments, and string literals so that their
 * contents cannot trigger false positives on `COLLECTIONS.PROJECTS` etc.
 * Template literals are preserved because they may contain interpolation
 * that includes a real call; tracked keys are single identifiers so the
 * risk is small. Pragmatic v1.
 *
 * @param {string} src
 * @returns {string}
 */
function stripCommentsAndStrings(src) {
  return src
    // Block comments
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    // Line comments
    .replace(/\/\/[^\n]*/g, ' ')
    // Double-quoted strings
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    // Single-quoted strings
    .replace(/'(?:\\.|[^'\\])*'/g, "''");
}

const BRACKET_PAIRS = { '(': ')', '[': ']', '{': '}' };

/**
 * Offset of the bracket that closes the one at `open` (any of `(`, `[`, `{`), or -1.
 * Runs on sanitized source, so brackets inside comments/strings are already gone.
 * @param {string} src
 * @param {number} open
 * @returns {number}
 */
function matchingClose(src, open) {
  /** @type {string[]} */
  const expected = [];
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (BRACKET_PAIRS[ch]) expected.push(BRACKET_PAIRS[ch]);
    else if (ch === expected[expected.length - 1]) {
      expected.pop();
      if (expected.length === 0) return i;
    }
  }
  return -1;
}

/**
 * Every declared-write call site in the sanitized source, with the items of its declared list.
 * `items` is null when the declaration is not an inline array (a variable, a computed list) —
 * such a site declares nothing this gate can read.
 *
 * @param {string} src
 * @returns {Array<{fn: string, pos: number, items: string[]|null}>}
 */
function declaredWriteSites(src) {
  /** @type {Array<{fn: string, pos: number, items: string[]|null}>} */
  const sites = [];
  DECLARED_WRITE_RE.lastIndex = 0;
  /** @type {RegExpExecArray|null} */
  let m;
  while ((m = DECLARED_WRITE_RE.exec(src)) !== null) {
    const openParen = m.index + m[0].length - 1;
    const args = src.slice(openParen + 1, Math.max(openParen + 1, matchingClose(src, openParen)));
    const anchor = DECLARED_LIST_ANCHOR[m[1]].exec(args);
    const listOpen = anchor ? openParen + 1 + anchor.index + anchor[0].length - 1 : -1;
    const listClose = listOpen < 0 ? -1 : matchingClose(src, listOpen);
    const items = listClose < 0
      ? null
      : src.slice(listOpen + 1, listClose).split(',').map((s) => s.trim()).filter(Boolean);
    sites.push({ fn: m[1], pos: m.index, items });
  }
  return sites;
}

const DECLARED_KEY_RE = /^COLLECTIONS\s*\.\s*([A-Z_]+)$/;

/**
 * Look for writes to any tracked collection key in the sanitized source.
 *
 * Scope-aware attribution strategy:
 *   1. Index EVERY `COLLECTIONS.<KEY>` reference (tracked + untracked) with
 *      its source offset. Untracked refs are needed so we can tell when a
 *      variable-chain write targets an untracked collection.
 *   2. For each write shape, attribute the write to a collection by:
 *      - MODULE fns (`setDoc(doc(db, COLLECTIONS.KEY, id), ...)`) →
 *        scan FORWARD ~300 chars (the ref lives inside the call args).
 *      - DIRECT chain (`.doc(id).set(...)`) → scan BACKWARD ~300 chars
 *        (the `.doc()` and the write are adjacent).
 *      - VARIABLE chain (`projectRef.update(...)`, `batch.set(docRef, ...)`)
 *        → scan BACKWARD up to ~1500 chars for the NEAREST COLLECTIONS ref
 *        (tracked OR untracked). If the nearest is untracked, the write
 *        targets an untracked collection and is ignored. If tracked, attribute.
 *
 * Why this matters: a single file can reference both a tracked and an
 * untracked collection, with variable refs to each. Without scope-aware
 * attribution we get false positives (e.g. `identitySnap.docs[0].ref.update()`
 * on an EXTERNAL_IDENTITIES result being attributed to a CONTACTS query
 * further down the file).
 *
 * @param {string} src
 * @returns {{hasWrite: boolean, keys: Set<string>}}
 */
function detectTrackedWrites(src) {
  /** @type {Array<{pos: number, key: string, tracked: boolean}>} */
  const allRefs = [];
  const refRe = /\bCOLLECTIONS\s*\.\s*([A-Z_]+)\b/g;
  /** @type {RegExpExecArray|null} */
  let m;
  while ((m = refRe.exec(src)) !== null) {
    allRefs.push({
      pos: m.index,
      key: m[1],
      tracked: TRACKED_COLLECTION_KEYS.has(m[1]),
    });
  }

  const found = new Set();
  if (allRefs.length === 0) {
    return { hasWrite: false, keys: found };
  }

  /**
   * Scan forward from writePos for the nearest tracked COLLECTIONS ref.
   * Used for module fns where the ref lives inside the call args.
   * @param {number} writePos
   * @param {number} maxDist
   * @returns {string|null}
   */
  function forwardTrackedKey(writePos, maxDist) {
    for (const ref of allRefs) {
      const d = ref.pos - writePos;
      if (d < 0) continue;
      if (d > maxDist) break;
      if (ref.tracked) return ref.key;
      // Untracked ref encountered before any tracked ref — don't attribute.
      return null;
    }
    return null;
  }

  /**
   * Scan backward from writePos for the nearest COLLECTIONS ref. If that
   * nearest ref is tracked, return its key; otherwise return null (the
   * write targets a different collection).
   * @param {number} writePos
   * @param {number} maxDist
   * @returns {string|null}
   */
  function backwardTrackedKey(writePos, maxDist) {
    /** @type {typeof allRefs[number]|null} */
    let nearest = null;
    let nearestDist = Infinity;
    for (const ref of allRefs) {
      const d = writePos - ref.pos;
      if (d < 0 || d > maxDist) continue;
      if (d < nearestDist) {
        nearestDist = d;
        nearest = ref;
      }
    }
    return nearest && nearest.tracked ? nearest.key : null;
  }

  // Phase 1: module write fns — ref lives inside args, scan forward.
  MODULE_WRITE_RE.lastIndex = 0;
  while ((m = MODULE_WRITE_RE.exec(src)) !== null) {
    const key = forwardTrackedKey(m.index, 300);
    if (key) found.add(key);
  }

  // Phase 1b: versioned writes — `collection: COLLECTIONS.KEY` lives inside the call args.
  VERSIONED_WRITE_RE.lastIndex = 0;
  while ((m = VERSIONED_WRITE_RE.exec(src)) !== null) {
    const key = forwardTrackedKey(m.index, 400);
    if (key) found.add(key);
  }

  // Phase 1c: declared write scope — the caller lists the collections in the call args. Unlike the
  // phases above this is not a nearest-ref heuristic: EVERY tracked key in the declared list counts.
  for (const site of declaredWriteSites(src)) {
    for (const item of site.items ?? []) {
      const declared = DECLARED_KEY_RE.exec(item);
      if (declared && TRACKED_COLLECTION_KEYS.has(declared[1])) found.add(declared[1]);
    }
  }

  // Phase 2a: direct chain writes — `.doc(id).set(` — scan backward tight window.
  CHAIN_DIRECT_RE.lastIndex = 0;
  while ((m = CHAIN_DIRECT_RE.exec(src)) !== null) {
    const key = backwardTrackedKey(m.index, 400);
    if (key) found.add(key);
  }

  // Phase 2b: variable-ref chain — ref defined earlier, scan backward wide.
  CHAIN_VAR_RE.lastIndex = 0;
  while ((m = CHAIN_VAR_RE.exec(src)) !== null) {
    const key = backwardTrackedKey(m.index, 1500);
    if (key) found.add(key);
  }

  return { hasWrite: found.size > 0, keys: found };
}

const RECORD_CHANGE_RE = /EntityAuditService\s*\.\s*recordChange\s*\(/;

/**
 * The delegates that are LIVE: declared file exists, exports the function, and records.
 * Computed once per run. A stale declaration yields no coverage (and says so on stderr).
 * @param {string} root
 * @returns {string[]} function names
 */
function liveRecorderDelegates(root, input = openGateInput({ root })) {
  return AUDIT_RECORDER_DELEGATES.filter(({ fn, file }) => {
    const src = stripCommentsAndStrings(input.read(file) ?? '');
    const live = RECORD_CHANGE_RE.test(src) && new RegExp(`export\\s+(?:async\\s+)?function\\s+${fn}\\b`).test(src);
    if (!live) console.error(c.red(`CHECK 3.17: stale audit delegate "${fn}" (${file}) — no longer counts as coverage`));
    return live;
  }).map(({ fn }) => fn);
}

/**
 * @param {string} src
 * @param {readonly string[]} delegates live recorder function names
 * @returns {boolean}
 */
function hasRecordChangeCall(src, delegates) {
  if (RECORD_CHANGE_RE.test(src)) return true;
  return delegates.some((fn) => new RegExp(`\\b${fn}\\s*\\(`).test(src));
}

/**
 * @param {string} abs
 * @param {readonly string[]} delegates live recorder function names
 * @returns {{relPath: string, status: 'clean'|'violation'|'covered'|'skipped', keys: string[]}}
 */
function analyzeFile(abs, delegates, input) {
  const relPath = relPosix(abs);
  if (isExempt(abs)) {
    return { relPath, status: 'skipped', keys: [] };
  }
  const raw = input.readRequired(abs);
  const src = stripCommentsAndStrings(raw);
  const { hasWrite, keys } = detectTrackedWrites(src);

  if (!hasWrite) return { relPath, status: 'clean', keys: [] };

  if (hasRecordChangeCall(src, delegates)) {
    return { relPath, status: 'covered', keys: [...keys] };
  }
  return { relPath, status: 'violation', keys: [...keys] };
}

// ---------------------------------------------------------------------------
// Baseline
// ---------------------------------------------------------------------------

/** @returns {Set<string>} — από την ΕΙΣΟΔΟ (`--index` ⇒ η baseline ΤΟΥ COMMIT) */
function loadBaseline(input) {
  const text = input.read(BASELINE_FILE);
  if (text === null) return new Set();
  try {
    const raw = JSON.parse(text);
    const files = Array.isArray(raw) ? raw : Array.isArray(raw.files) ? raw.files : [];
    return new Set(files);
  } catch (err) {
    console.error(c.red(`Failed to parse ${BASELINE_FILE}: ${err.message}`));
    return new Set();
  }
}

/** @param {string[]} files */
function writeBaseline(files) {
  const payload = {
    description:
      'CHECK 3.17 — files with Firestore writes to audit-tracked collections that do not call EntityAuditService.recordChange(). Ratchet down only.',
    generatedAt: new Date().toISOString(),
    count: files.length,
    files: [...files].sort(),
  };
  fs.writeFileSync(BASELINE_FILE, JSON.stringify(payload, null, 2) + '\n', 'utf8');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/** `input` (ADR-924) = η είσοδος — προεπιλογή: η όψη του commit με `--index`, αλλιώς ο δίσκος. */
function main(args = process.argv.slice(2), input = commitInput(PROJECT_ROOT, args)) {
  const flagAll = args.includes('--all');
  const flagWriteBaseline = args.includes('--write-baseline');
  const flagVerbose = args.includes('--verbose');
  const explicit = args.filter((a) => !a.startsWith('--'));

  /** @type {string[]} */
  let targets;
  if (flagAll || flagWriteBaseline) {
    targets = listAllSrcFiles(input);
  } else if (explicit.length > 0) {
    targets = explicit.map((p) => path.resolve(PROJECT_ROOT, p)).filter((abs) => input.exists(abs));
  } else {
    targets = listStagedFiles(input);
  }

  if (targets.length === 0) {
    console.log(c.green('CHECK 3.17: no targets — nothing to do'));
    return 0;
  }

  const baseline = loadBaseline(input);
  const delegates = liveRecorderDelegates(PROJECT_ROOT, input);
  /** @type {Array<{relPath: string, keys: string[]}>} */
  const violations = [];
  /** @type {string[]} */
  const covered = [];

  for (const abs of targets) {
    const result = analyzeFile(abs, delegates, input);
    if (result.status === 'violation') violations.push({ relPath: result.relPath, keys: result.keys });
    else if (result.status === 'covered') covered.push(result.relPath);
  }

  // --write-baseline mode: persist current violations and exit
  if (flagWriteBaseline) {
    const files = violations.map((v) => v.relPath);
    writeBaseline(files);
    console.log(
      c.green(`CHECK 3.17 baseline written: ${files.length} file(s) grandfathered → ${path.basename(BASELINE_FILE)}`),
    );
    return 0;
  }

  // Ratchet evaluation
  /** @type {Array<{relPath: string, keys: string[]}>} */
  const newViolations = [];
  for (const v of violations) {
    if (!baseline.has(v.relPath)) newViolations.push(v);
  }

  // Also: baselined files that are now covered → suggest ratchet-down
  const fixed = [...baseline].filter((f) => {
    const abs = path.join(PROJECT_ROOT, f);
    if (!input.exists(abs)) return false;
    const result = analyzeFile(abs, delegates, input);
    return result.status !== 'violation';
  });

  // Report
  if (flagVerbose || newViolations.length > 0) {
    console.log(c.cyan(`CHECK 3.17 — Entity Audit Coverage (ratchet mode)`));
    console.log(`  targets:          ${targets.length}`);
    console.log(`  covered writes:   ${covered.length}`);
    console.log(`  baseline size:    ${baseline.size}`);
    console.log(`  current viols:    ${violations.length}`);
    if (fixed.length > 0) {
      console.log(
        c.green(`  ✔ ${fixed.length} baselined file(s) now clean — run: npm run audit-coverage:baseline`),
      );
    }
  }

  if (newViolations.length === 0) {
    if (flagVerbose) console.log(c.green('  ✔ no new violations'));
    return 0;
  }

  console.log('');
  console.log(c.red(c.bold(`✗ CHECK 3.17 failed — ${newViolations.length} new violation(s):`)));
  console.log('');
  for (const v of newViolations) {
    console.log(c.red(`  • ${v.relPath}`));
    console.log(c.yellow(`      writes to: ${v.keys.join(', ')}`));
    console.log(`      fix: add EntityAuditService.recordChange({ entityType, entityId, action, changes, performedBy, performedByName, companyId })`);
    console.log(`           import from '@/services/entity-audit.service' — ADR-195 SSoT`);
  }
  console.log('');
  console.log(c.yellow('Any Firestore write to an audit-tracked collection must be paired with'));
  console.log(c.yellow('a recordChange() call in the same file. Legacy files are grandfathered in'));
  console.log(c.yellow(`${path.basename(BASELINE_FILE)} — counts can only decrease.`));
  return 1;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  declaredWriteSites,
  detectTrackedWrites,
  hasRecordChangeCall,
  liveRecorderDelegates,
  stripCommentsAndStrings,
  main,
};
