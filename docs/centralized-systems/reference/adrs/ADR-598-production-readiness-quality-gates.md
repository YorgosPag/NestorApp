# ADR-598 — Production-Readiness Quality Gates (Big-Player Parity Roadmap)

- **Status**: PROPOSED (roadmap — υλοποιείται σταδιακά ανά φάση)
- **Date**: 2026-07-08
- **Owner**: Giorgio + agents
- **Type**: Cross-cutting / CI + pre-commit infrastructure
- **Σχετικά**: ADR-027 (TS error budget), ADR-294 (SSoT ratchet), ADR-314 (SSoT discover), ADR-584 (jscpd), ADR-298 (Firestore rules coverage), ADR-040 (DXF micro-leaf), N.5/N.7.1/N.11/N.17/N.18

---

## 1. Πρόβλημα (Context)

Ο Giorgio ρώτησε: **«τι απαιτείται ώστε η εφαρμογή να συγκρίνεται με των μεγάλων παιχτών, και ποιοι έλεγχοι πρέπει να γίνονται πριν βγει στην παραγωγή;»**

Το repo έχει ήδη **εξαιρετική** υποδομή ratchet (28+ pre-commit checks, 7 CI workflows). Στόχος αυτού του ADR: εντοπισμός των **κενών** (gaps) έναντι Google / Meta / Microsoft / Airbnb / Vercel, με τρεις σκληρούς περιορισμούς:

1. **Μηδέν οικονομικό κόστος** — μόνο open-source, κανένα paid SaaS (όχι SonarCloud/Snyk/FOSSA), κανένας ειδικός εξοπλισμός.
2. **License N.5** — μόνο MIT / Apache-2.0 / BSD. GPL/LGPL/AGPL απαγορεύονται.
3. **N.17** — ο πράκτορας ποτέ δεν τρέχει `tsc`. Ό,τι απαιτεί full type-check → **Layer-2 CI**, ποτέ pre-commit.

Η έρευνα έγινε με orchestrator (5 parallel domain agents, 2026-07-08).

---

## 2. Υπάρχουσα υποδομή (baseline — τι ΗΔΗ ελέγχεται)

**Pre-commit hook**: `scripts/git-hooks/pre-commit` (644 γρ.), ενεργοποιείται μέσω `scripts/install-hooks.sh` (`git config core.hooksPath scripts/git-hooks`, τρέχει από `prepare`). Orchestrator: `scripts/run-checks-parallel.js` (worker-thread pool, όριο `CHECK_CONCURRENCY`, προεπιλογή = πυρήνες — §7 2026-10-24).

**Ratchet pattern (SSoT — μιμήσου το, μην εφεύρεις νέο)**:
`scripts/check-<topic>-ratchet.js` + `.<topic>-baseline.json` (repo root) + `.github/workflows/<topic>-ratchet.yml` (Layer-2). Το νέο check δηλώνεται στο `run-checks-parallel.js`, ΟΧΙ σε νέο orchestrator.

**Υπάρχοντα checks** (περίληψη): CHECK 3.7–3.28 (SSoT imports, i18n missing/ICU/resolver/option/notification keys, Firestore companyId/index/rules/storage coverage, entity-audit, SSoT-discover, dead-code/knip, native-tooltip, tabs, no-flash, tailwind-palette, dxf-timing, jscpd clones), CHECK 4 (file sizes N.7.1), CHECK 5 (jest), CHECK 6/6B/6C/6D (ADR reminders + DXF ADR-040 guards), CHECK 10 (secret scan — in-house regex), CHECK 11 (conventional commits), CHECK 12 (license — `npx license-checker --direct`), CHECK 13 (heavy-import warning).

**CI workflows (7)**: i18n-governance, ssot-discover, firestore-rules, functions-integration, deadcode-ratchet, jscpd-ratchet, docker-build.

**Εγκατεστημένα αλλά ΑΣΥΝΔΕΤΑ (dormant) εργαλεία** — η μεγαλύτερη ευκαιρία:
- `scripts/enterprise-ts-gate.js` (ADR-027, πλήρες ratchet για tsc-error-count) → **δεν καλείται από κανένα workflow/hook**.
- `scripts/bundle-analyzer.js` + `@next/bundle-analyzer` → μόνο manual `analyze:bundle`, fixed thresholds, χωρίς baseline/ratchet.
- `axe-core` + `jest-axe` + `@types/jest-axe` → installed, αλλά μόνο **2 test files** τα χρησιμοποιούν.
- `pnpm audit` (scripts `enterprise:security`) → 100% manual, σε κανένα CI.

---

## 3. Ανάλυση κενών (Gap Analysis) — τι κάνουν οι μεγάλοι που ΜΑΣ ΛΕΙΠΕΙ

> Package manager = **pnpm**. Όλες οι εντολές με `pnpm`, όχι `npm`.

| # | Έλεγχος | Εργαλείο | License | Κατάσταση | Layer | Effort | Prio | Ποιος μεγάλος |
|---|---------|----------|---------|-----------|-------|--------|------|---------------|
| G1 | **Wire `enterprise-ts-gate.js` σε CI** | in-house (ADR-027) | — | Υπάρχει, orphaned | CI | S | **P0** | Google/MS presubmit tsc |
| G2 | **Dependency-CVE audit** | `pnpm audit` | built-in | **Απόν** παντού | CI | S | **P0** | Vercel/Meta/Dependabot |
| G3 | **Coverage floor ratchet** | Jest built-in | MIT | threshold={0,0,0,0} no-op | CI | S | **P0** | Google/Meta «no decrease» |
| G4 | **jsx-a11y static lint** | `eslint-plugin-jsx-a11y` | MIT | Δεν υπάρχει | both | S | **P0** | Airbnb/Google |
| G5 | **type-coverage ratchet** | `type-coverage` | MIT | Δεν υπάρχει | CI | S | P1 | Airbnb/Slack |
| G6 | **bundle-size ratchet** | evolve `bundle-analyzer.js` | MIT | fixed thresholds, no ratchet | CI | S | P1 | Vercel/Google Lighthouse |
| G7 | **ESLint complexity ratchet** | ESLint core `complexity`/`max-depth` | MIT | Δεν υπάρχει (N.7.1 = μόνο line-count) | both | M | P1 | Airbnb |
| G8 | **SAST security lint** | `eslint-plugin-security` | MIT | Δεν υπάρχει | CI | S | P1 | Netflix/PayPal |
| G9 | **Circular-dependency detection** | `dependency-cruiser` (ή `madge`) | MIT | Δεν υπάρχει | CI | M | P1 | Vercel/Next.js CI |
| G10 | **Architecture boundary rules** | `dependency-cruiser` (ίδιο config) | MIT | Δεν υπάρχει· **112+ ήδη violations** | CI | L | P1 | Google Bazel visibility |
| G11 | **jest-axe adoption ratchet** | `jest-axe` (ήδη dep) | MIT | Dormant (2 files) | CI | M | P1 | MS Fluent/Airbnb |
| G12 | **Secret scan upgrade** | `gitleaks` | MIT | CHECK 10 = regex μόνο, χωρίς git-history/entropy | both | S | P1 | GitHub push-protection |
| G13 | **License policy engine** | `pnpm licenses list --prod` (όλος ο γράφος) + κατηγορίες Google + εξαιρέσεις με καρφωμένη άδεια (2026-09-16) | — (καμία νέα εξάρτηση) | CHECK 12 = `--direct`, npx silent-skip · ⚠️ ως 2026-09-16 το license-checker έβλεπε 126/1.071 | both | M | P1 | Google licenseclassifier · ORT · Snyk 0/1/2 |
| G14 | **type-complexity ratchet** | `tsc --extendedDiagnostics` + `@typescript/analyze-trace` | Apache/MIT | Δεν υπάρχει | CI | M | P2 | MS TypeScript team |
| G15 | **knip scope → dxf-viewer** | knip (ήδη) | MIT | knip αγνοεί `src/subapps/dxf-viewer/**` | both | S | P2 | — |

### Μετρημένα σημερινά νούμερα (grep-based, από την έρευνα)
- **`as any`**: 73 occurrences / 16 files · **`: any`**: 43 · **`@ts-ignore`**: 3 · **`@ts-expect-error`**: 2 → seed για type-coverage (G5).
- **Architecture (G10)**: 13 files `services/**` → `@/components/**` (reverse layering)· 99 files εκτός dxf-viewer/app εισάγουν εσωτερικά του `@/subapps/dxf-viewer/**` (boundary piercing, σπάει το πνεύμα ADR-040).

---

## 4. Αποφάσεις — τι ΔΕΝ κάνουμε (100% ειλικρίνεια)

- ❌ **depcheck**: redundant με knip (superset). Το πραγματικό κενό είναι «knip αγνοεί dxf-viewer» (G15) → επέκταση knip scope, ΟΧΙ νέο εργαλείο.
- ❌ **eslint-plugin-sonarjs** (cognitive-complexity): **LGPL-3.0** → παραβιάζει N.5. Χρησιμοποιούμε ESLint core `complexity` (MIT) — G7.
- ⚠️ **axe-core = MPL-2.0**: permissive & file-level copyleft, **δεν** είναι στο MIT/Apache/BSD allowlist του N.5 αυστηρά. Είναι ήδη installed & dev-only (δεν μπαίνει σε bundle). **Χρειάζεται ρητή έγκριση Giorgio** για να το κρατήσουμε/επεκτείνουμε (G11). Το `jest-axe` wrapper είναι MIT.
- ✅ **gitleaks (G12)**: κρατάμε ΚΑΙ το CHECK 10 (πιάνει project-specific patterns π.χ. Firebase keys) ΚΑΙ το gitleaks (entropy/git-history). Δεν αντικαθιστά — συμπληρώνει.

---

## 5. Roadmap (σταδιακή υλοποίηση — μία φάση/session, ≤70% context)

Σειρά κατά **απόδοση/κόπο** (πρώτα τα «ο κώδικας υπάρχει, μόνο wiring»):

### ΦΑΣΗ 0 — Wiring (μηδέν ρίσκο, τεράστια απόδοση) · P0 · ✅ **DONE (2026-07-08)**
- **G1** ✅: νέο `.github/workflows/ts-error-gate.yml` → `node scripts/enterprise-ts-gate.js` σε PR + push main + dispatch. (ΟΧΙ pre-commit, N.17.) Baseline `.ts-error-baseline.json` ήδη committed (3005) → ratchet κλειδώνει από run #1.
- **G2** ✅: νέο `scripts/check-dependency-audit-ratchet.js` (allowlist ratchet, μίμηση `check-jscpd-ratchet.js`) + `.pnpm-audit-baseline.json` (**GHSA-keyed allowlist**, seed 56 HIGH/CRITICAL) + `.github/workflows/dependency-audit.yml` (PR + weekly cron + dispatch). Ratchet = advisory-ID allowlist (όχι raw count — νέα CVE βγαίνουν σε αμετάβλητες deps). Scripts: `deps-audit:check` / `deps-audit:baseline`.
- **G13** ✅ *(ξαναγράφτηκε 2026-09-16 — δες §7)*: ~~pin `license-checker@25.0.1` … `check-license-ratchet.js` (full-tree) + `.license-allowlist.json`~~. 🔴 **Το «full-tree» ήταν ΨΕΥΔΕΣ**: με `node-linker=isolated` το `license-checker` έβλεπε **126 από 1.071** πακέτα prod, και στον hook **και** στο CI. Τώρα: **μία** μηχανή `scripts/check-license-policy.js` (hook `--lockfile=staged` + CI `--lockfile=worktree`) πάνω στο `.license-policy.json`· απογραφή `pnpm licenses list --json --prod` στη μνήμη· κατηγορίες Google· `curations` ανά name@version· εξαιρέσεις με **καρφωμένη** άδεια, όρους, `convertsOn`/`expiresOn`· έξοδοι **0/1/2**. Scripts: `license:check` · `license:report` · `license:propose` · `test:license-policy`. 🔶 Το devDep `license-checker` μένει εγκατεστημένο αλλά **αχρησιμοποίητο** — η αφαίρεση θέλει `pnpm install` (απόφαση Giorgio).

### ΦΑΣΗ 1 — ESLint additive (κανένα νέο process, μόνο rules + ratchet) · P0–P1 · ✅ **DONE (2026-07-08)**
> **SSoT ΔΙΟΡΘΩΣΗ:** Τα τρία gates ΔΕΝ γίνονται 3 ξεχωριστά scripts (`check-jsx-a11y-ratchet.js` κ.λπ. όπως σκιαγραφήθηκε αρχικά) — θα ήταν structural clones (ίδιο read-baseline→run-eslint→diff→block σχήμα) και θα έσκαγαν στο δικό μας jscpd gate (CHECK 3.28 / N.18). Αντ' αυτού: **ΕΝΑ** generic engine `scripts/check-eslint-ratchet.js` επιλεγόμενο με `--gate <name>`. Νέο gate = 1 entry στο `GATES` map + 1 standalone flat config `eslint/gates/<gate>.mjs`. Κάθε gate τρέχει ESLint με ΜΟΝΟ το δικό του config (`--no-config-lookup -c`), rules=`warn`, block on rise vs `.eslint-<gate>-baseline.json`. Heavy → Layer-2 CI μόνο (N.17), ΟΧΙ pre-commit.
- **G7** ✅ **DONE**: ESLint core `complexity:['warn',{max:15}]`, `max-depth:4`, `max-params:5` → `eslint/gates/complexity.mjs` + `.eslint-complexity-baseline.json` (seed full-src) + gate `complexity` στο engine. Κανένα νέο dependency (core rules + ήδη-υπάρχων TS parser). CI: `.github/workflows/eslint-ratchet.yml` (matrix, μόνο `complexity` active). Scripts: `eslint-gate:complexity` / `:baseline`.
- **G4** ✅ **DONE**: `eslint-plugin-jsx-a11y@6.10.2` (MIT — πέρασε G13) pinned devDep. `eslint/gates/jsx-a11y.mjs` = recommended flat set (34 rules) → `warn` μέσω κοινού `eslint/gates/_severity.mjs`. Seed `.eslint-jsx-a11y-baseline.json` = **1148 warnings / 415 files** (full-src, μόνο `jsx-a11y/*`). `+jsx-a11y` στο CI matrix. Scripts: `eslint-gate:jsx-a11y` / `:baseline`.
- **G8** ✅ **DONE**: `eslint-plugin-security@4.0.1` (Apache-2.0 — πέρασε G13) pinned devDep. `eslint/gates/security.mjs` = recommended flat set (14 rules) → `warn`, **ΜΕΙΟΝ `detect-object-injection`** (heuristic, ~95% false-positive· Netflix/PayPal/Airbnb το απενεργοποιούν). Seed `.eslint-security-baseline.json` = **208 warnings / 57 files**. `+security` στο CI matrix. Scripts: `eslint-gate:security` / `:baseline`.
- **⚙️ Engine bugfix (ίδια φάση):** ESLint 9's `--config` είναι **additive** με το discovered `eslint.config.mjs` (το `--no-config-lookup` δεν το ακυρώνει όταν συνυπάρχει `--config`) → τα plugin gates με `ruleIds:null` μετρούσαν και ξένους κανόνες (`custom/*`, `design-system/*`). Fix: νέο πεδίο `rulePrefix` στο GATES map + φίλτρο στο `summarize` — τα plugin gates μετρούν ΜΟΝΟ το δικό τους namespace (`jsx-a11y/`, `security/`). Το G7 (exact `ruleIds`) ήταν ήδη robust. +2 Jest tests (σύνολο 25).

### ΦΑΣΗ 2 — Type & bundle ratchets (Layer-2 CI, N.17) · P1–P2 · ✅ **DONE (2026-07-08)**
> **Seeding = CI seed job** (απόφαση Giorgio 2026-07-08): και τα 3 gates τρέχουν βαριά (tsc/build) → ο agent ΔΕΝ τα seed-άρει τοπικά (N.17). Κάθε workflow έχει `workflow_dispatch{seed}` που γράφει το baseline, το ανεβάζει artifact + echo στο summary· ο Giorgio το committ-άρει (ΟΧΙ CI auto-commit). Τα baselines (`.type-coverage/.bundle-size/.type-complexity-baseline.json`) **δεν** committ-άρονται από τον agent — γεννιούνται στο πρώτο seed dispatch. Πλήρες βήμα-βήμα brief: `HANDOFFS/2026-07-08_ADR-598_Phase2-G5-G6-G14_type-bundle-ratchets_handoff.md`.
> **SSoT (N.18):** και τα 3 scripts μοιράζονται `scripts/lib/ratchet-baseline.js` (parseArgs/loadBaseline/writeBaselineFile/isRegression/**runRatchetCli**) — κανένα clone (jscpd:diff clean). Νέο ratchet = ~1 descriptor + gate-specific `measure()`, ίδιο πνεύμα με το ΕΝΑ eslint engine της Φ1.
- **G5** ✅ **DONE**: `type-coverage@2.29.7` (MIT, πέρασε G13 — 114 pkgs) pinned devDep → `.type-coverage-baseline.json` `{percent,typedCount,totalCount}` (ratchet **UP** — typed % μόνο ↑, μηδέν tolerance: το νούμερο είναι deterministic) → `scripts/check-type-coverage-ratchet.js` (parse `N / M P%` bottom-up, fail-closed) + `.github/workflows/type-coverage-ratchet.yml`. Scripts: `type-coverage:check` / `:baseline`.
- **G6** ✅ **DONE**: reuse `analyzeNextBuild()` export του `scripts/bundle-analyzer.js` (**όχι** size-walk clone) → `.bundle-size-baseline.json` `{totalSize,chunksCount,cssSize,tolerancePct}` (ratchet **DOWN** + tolerance **2%** αποθηκευμένο ΣΤΟ baseline = SSoT) → `scripts/check-bundle-size-ratchet.js` (pure consumer του `.next`, δεν κάνει build) + `.github/workflows/bundle-ratchet.yml` (τρέχει `pnpm run build:ci` πρώτα — **ΟΧΙ** `build`: το cross-env του τελευταίου καταπίνει το `NODE_OPTIONS` του workflow, βλ. changelog 2026-08-04). Scripts: `bundle-size:check` / `:baseline`.
- **G14** ✅ **DONE**: `tsc --extendedDiagnostics --noEmit` (κανένα νέο core dep) → parse `Instantiations`/`Types` → `.type-complexity-baseline.json` (ratchet **DOWN** + tolerance **3%** από governance SSoT `config/quality-gates/type-complexity-budget.json`, μίμηση ADR-027 `ts-error-budget.json`) → `scripts/check-type-complexity-ratchet.js` + `.github/workflows/type-complexity-ratchet.yml`. `@typescript/analyze-trace@0.11.1` (MIT) προαιρετικό για hotspots — αναβλήθηκε στη Φ3 (ο ratchet δεν το χρειάζεται). Scripts: `type-complexity:check` / `:baseline`.
- **Tests** ✅: `scripts/__tests__/check-type-ratchets.test.js` (33 tests — shared lib parseArgs/loadBaseline/isRegression + των 3 gates parse/summarize/descriptor). Script: `test:type-ratchets`. Επαληθεύτηκε: 33/33 πράσινα, `jscpd:diff` clean, `license:check` exit 0 (114 pkgs). N.17 τηρήθηκε — κανένα tsc/build τοπικά (τα `measure()` legs τρέχουν μόνο σε CI/seed dispatch).

### ΦΑΣΗ 3 — Graph, coverage, a11y-tests · P0(value)–P2 · ✅ **DONE (2026-07-08)**
> **SSoT (N.18):** τα numeric-ratchet gates (G3/G15) μοιράζονται το `scripts/lib/ratchet-baseline.js` (`runRatchetCli`)· τα gate-parameterized (G9/G10) έχουν ΕΝΑ engine `--gate` (όπως το eslint engine)· jscpd:diff clean σε ΟΛΑ τα engines μαζί (κανένα clone μεταξύ depcruise/eslint/a11y/coverage/knip).
> **Seeding:** τα βαριά (G3/G9/G10/G15 — jest --coverage / depcruise / knip crawl) seed-άρονται via **CI seed dispatch** (N.17, ίδιο μηχανισμό με Φ2)· το **G11 seed-άρεται τοπικά** (γρήγορο string-scan, χωρίς tsc/build) → baseline committed.
- **G3** ✅ **DONE**: `scripts/check-coverage-ratchet.js` διαβάζει `coverage/coverage-summary.json` (πρόσθεσα `coverageReporters: ['json-summary','text-summary','lcov']` στο `jest.config.js`), gate στο **lines %** (headline number· statements/functions/branches καταγράφονται) ratchet **UP** → `.coverage-baseline.json` + `coverage-ratchet.yml` (τρέχει `test:coverage` πρώτα, `continue-on-error`). Το jest `coverageThreshold={0,0,0,0}` μένει ως hard floor· ο ratchet είναι το κινούμενο δάπεδο. Scripts: `coverage-floor:check`/`:baseline`.
- **G9 + G10** ✅ **DONE**: ΕΝΑ `.dependency-cruiser.cjs` (SSoT, rules: `no-circular` + `services-not-to-components` + `not-to-dxf-internals` [πλην public barrel `index.ts[x]`] + `no-test-utils-in-prod`) → **ΕΝΑ** engine `scripts/check-depcruise-ratchet.js --gate cycles|boundaries` (ΟΧΙ 2 clone scripts — SSoT διόρθωση όπως το eslint engine· το ADR αρχικά έλεγε `check-circular-deps-ratchet.js`+`check-arch-boundaries-ratchet.js`) → `.depcruise-{cycles,boundaries}-baseline.json` ratchet **DOWN** (seed υπαρχόντων violations, ΟΧΙ zero-tol) + `depcruise-ratchet.yml` (matrix). `dependency-cruiser@16.10.4` (MIT· **ΟΧΙ v18 — απαιτεί Node≥22, το CI τρέχει Node 20**). Scripts: `depcruise:cycles`/`:boundaries`(+`:baseline`).
- **G11** ✅ **DONE**: `scripts/check-a11y-test-coverage-ratchet.js` — **set-diff ratchet** (όπως dead-code baseline): `.a11y-coverage-baseline.json` grandfather-άρει τα υπάρχοντα uncovered (**143** σε `src/components/ui`+`generic`)· block μόνο σε **ΝΕΟ** uncovered component (zero-tol-on-touch). «Covered» = test file (οπουδήποτε στο `src/`) με axe marker που κάνει import το **αρχείο** του component — επίλυση **μονοπατιού** (σχετικό · alias `@/` · barrel με ονομαστικό re-export), **όχι** ταίριασμα ονόματος *(έως 2026-09-21 ήταν basename: τυφλό στο `@/`, υπερ-μετρούσε ομώνυμα — βλ. changelog)*. SSoT helper `src/test-utils/a11y.tsx` (`expectNoA11yViolations`). `jest-axe`(MIT)+`axe-core`(**MPL-2.0**) ήταν **ήδη** devDeps (το `license:check --production` δεν τα σκανάρει)· πρόσθεσα ρητή MPL-2.0 exception `axe-core` στο `.license-allowlist.json` (dev/test-only, **εγκρίθηκε Giorgio 2026-07-08**). Baseline seeded τοπικά + `a11y-ratchet.yml`. Scripts: `a11y-coverage:check`/`:baseline`.
- **G12** ✅ **DONE**: pre-commit **CHECK 14** (`gitleaks protect --staged` — soft: BLOCK αν το binary υπάρχει & βρει secret, αλλιώς warn· το CI είναι authoritative) + `gitleaks-scan.yml` (full-history, pinned binary v8.18.4, **ΟΧΙ** gitleaks-action για license-free) + `.gitleaks.toml` (built-in rules + allowlist test/locale/lockfile). ΟΧΙ ratchet — secrets = zero-tol. (Το ADR έλεγε «CHECK 10b» — δεν υπήρχε CHECK 10· έγινε **CHECK 14**, N.0.1 code-wins.) · 🔴 **Το gate είναι κόκκινο από 22/07 — σκόπιμα.** 3 γνήσια διαπιστευτήρια στο ιστορικό, rotation **αναβλήθηκε μέχρι το production** (Giorgio 28/07) ⇒ **καμία καταστολή δεν μπαίνει πριν από αυτό** (§0 του runbook). **Remediation record + βήματα: [`docs/security/secret-rotation-runbook.md`](../../../security/secret-rotation-runbook.md)** — ο δείκτης που το ίδιο το `.gitleaks.toml` (γρ. 17-18) υποσχόταν και δεν υπήρχε.
- **G15** ✅ **DONE (scoped)**: `scripts/check-knip-deps-ratchet.js` ratchet-άρει **DOWN** τα knip **dependency** findings (unused deps/devDeps/unlisted/binaries/unresolved, `knip --dependencies --reporter json`) → `.knip-deps-baseline.json` + `knip-deps-ratchet.yml`. **⚠️ ΔΕΝ** επεκτάθηκε το `knip.json` project glob να include dxf-viewer (όπως πρότεινε αρχικά το ADR): verified 2026-06-21 ([[reference_knip_ignores_dxf_viewer]], ADR-357) ότι το dxf-viewer αγνοείται **σκόπιμα** (dynamic registries → false-positive dead code· το CHECK 3.22 baseline βασίζεται σε αυτό). Include = θα φούσκωνε το dead-code ratchet & θα έσπαγε το commit flow → N.0.1 reality-wins: ratchet-άρω μόνο dependency hygiene, file-level scope αμετάβλητο. Scripts: `knip-deps:check`/`:baseline`.

---

## 6. Αρχές υλοποίησης (για κάθε νέο check)

1. **Μίμηση** του `check-jscpd-ratchet.js` / `check-deadcode-ratchet.js` (δομή: read baseline → measure → diff → block-on-regression → `--write-baseline`).
2. **Baseline seed πρώτα** για ό,τι έχει υπάρχουσες violations (G7, G8, G10) — ratchet μειώνεται/αυξάνεται σταδιακά, όχι zero-tolerance shock.
3. **Layer split**: γρήγορο (grep/AST/ESLint-staged) → pre-commit· βαρύ (tsc/build/graph) → CI μόνο (N.17).
4. **Register** το νέο check στο `run-checks-parallel.js` (pre-commit) και/ή νέο `<topic>-ratchet.yml` (CI).
5. **Governance**: baseline updates πίσω από `pnpm run <topic>:baseline` (mirror `ssot:baseline`).
6. Κάθε φάση = δικό της ADR update εδώ (§7 changelog) στο ίδιο commit.

---

## 7. Changelog

- **2026-12-09** — **ΕΝΑ σημείο που ξεκινά το knip (όχι πια «ένα περιβάλλον που θυμάται ο καθένας») + G15 ανά κατηγορία** <!-- knip-one-runner -->. **Αφορμή:** το `knipEnv` του 2026-12-08 ήταν υπόσχεση ανά καλούντα· οι 4 εντολές `deadcode:audit*` του `package.json` και το `scripts/check-dead-types.mjs` (`execSync('npx knip …')`) το παρέκαμπταν, και ο παλιός Κ5 **δεν μπορούσε να το δει** (σάρωνε μόνο `.js`, μόνο τη μορφή `('npx', ['knip' …])`, καθόλου `package.json`/workflows/hook). **Θεραπεία:** (1) ΝΕΟ `scripts/lib/knip/run.js` (`runKnip` · `spawnKnipInvocation` · `knipInvocation`) — το **μόνο** `spawnSync` του knip: `process.execPath` + το `bin.knip` του εγκατεστημένου manifest (το `exports` του knip δεν εκθέτει το `bin/`), `env = knipEnv()` πάντα, `shell: false` ⇒ τρέχει εγγυημένα το καρφωμένο 6.49.0, κανένα `npx`, καμία γραμμή `npm info` πριν το JSON. Το περνούν `lib/knip/file-scope.js` (πύλη + γεννήτορας), `check-knip-deps-ratchet.js` (G15), `delete-deadcode.js` (που μέχρι τώρα έκανε ωμό `JSON.parse` πάνω στην έξοδο του npx). (2) ΝΕΟ CLI `scripts/knip.js` — οι `deadcode:audit*` ⇒ `node scripts/knip.js …` (έξοδος + κωδικός εξόδου αυτούσια). (3) Διαγραφή `scripts/check-dead-types.mjs` (καμία εντολή/workflow δεν το καλούσε· έγκριση Giorgio). (4) Άγκυρα `knip-env.test.js`: **Κ4β** (ο runner βάζει μόνος του το env · τοπικό knip · το CLI τρέχει το καρφωμένο knip και περνά τον κωδικό εξόδου) · **Κ5** ξαναγραμμένος: Κ5α ο σαρωτής **αποδεικνύει** ότι βλέπει κάθε μορφή (string, πίνακας, γυμνό `knip`, `require.resolve('knip')`, shell με `npx`/`pnpm exec`/`$(…)`) και όχι σχόλια/μηνύματα · Κ5β scripts `.js/.mjs/.cjs` · Κ5γ κλειδωμένοι καλούντες (λύση `require` ⇒ διαδρομή του runner) · Κ5δ `package.json` · Κ5ε `run:` των workflows + hook. Μετάλλαξη **2/2** (εντολή `knip` στο `package.json` · `.mjs` με `execSync('npx knip')`). (5) **G15 ανά κατηγορία:** το CI μέτρησε με το 6.49.0 **97** (baseline **456** ⇒ περιθώριο 359 — η πύλη δεν φρενάρει τίποτα) και, σε σύγκριση με το 6.6.2 (96), **ανταλλαγή** κατηγοριών (`unlisted` 53→61, `unresolved` 5→1, `binaries` 6→3) αόρατη στο σύνολο. `check-knip-deps-ratchet.js`: `budgets` + `assertWithinBudgets` — ταβάνι ανά κατηγορία απέναντι στο `perCat` της baseline (νέα κατηγορία ⇒ 0· baseline χωρίς `perCat` ⇒ fail-closed), μέσα στη μέτρηση του **ελέγχου** (`measureWithinBudgets`, όχι στη σπορά). ⚠️ Δοκιμάστηκε πρώτα στο `runRatchetCli` (μέσω του υπάρχοντος `budgetsBreached`), αλλά το `lib/ratchet-baseline.js` είναι είσοδος του γεννήτορα του **CHECK 3.34**, και η αναγέννηση **αρνείται** σήμερα για ξένο χρέος εισδοχής (`SelfContactSection.tsx` → namespace `org-structure` εκτός εκκίνησης, 333 έναντι 332 σφραγισμένων) ⇒ η βιβλιοθήκη έμεινε ανέγγιχτη. Όταν κλείσει εκείνο το χρέος, η γενίκευση στο `runRatchetCli` είναι μία γραμμή. Μήνυμα αποκατάστασης G15: `node scripts/knip.js --dependencies` (το `deadcode:audit:deps` μετρά μόνο deps/devDeps). Μετρημένο τοπικά (Windows): jest 5 σουίτες / 61 · CHECK 3.22 μέσω του runner: «no new unused files (baseline: 7)» · `deadcode:audit:files` ολοκληρώνεται (καμία κατάρρευση): 207 αρχεία, εκ των οποίων **ακριβώς τα 7 της baseline** έξω από το `dxf-viewer` (τα 200 είναι του workspace που η πύλη εξαιρεί με `--workspace .`) · G15 τοπικά = CI **ανά κατηγορία** (97: 8/24/3/1/61). **Νέα σπορά της baseline G15: 456 → 97 με `perCat`** — τοπικά, επειδή η μέτρηση των Windows συμπίπτει ακριβώς με το Linux CI και η εκτέλεση `workflow_dispatch` από τον πράκτορα δεν επιτράπηκε.
- **2026-12-08 (β)** — **knip 6.53.0 → 6.49.0: η μηχανή glob `globster` τυφλώνει το knip στα Windows** <!-- knip-pin-6-49-globster -->. Μετά την αναβάθμιση σε 6.53.0 το knip έτρεξε (καμία κατάρρευση) αλλά το CHECK 3.22 βρήκε **43 «νέα» αχρησιμοποίητα αρχεία** — όλα αρχεία που τα καλούν **μόνο** tests (ή το αγνοούμενο `functions/`). **Ρίζα (μετρημένη):** χωρίς τις αρνήσεις test του `project` το knip ανέφερε **τα ίδια τα tests** (3.380) ⇒ δεν ήταν σημεία εισόδου· από τις εισόδους του plugin jest επιλύονταν **μόνο** τα 273 των αδελφών configs (ρητά προθέματα `tests/…`), **κανένα** από το `**/__tests__/**/*.test.[jt]s?(x)` του κύριου `jest.config.js`. Απευθείας δοκιμή του `globster` 1.0.1 (νέο, πρώτη έκδοση 2026-12-01· το knip το υιοθέτησε στην **6.50.0** στη θέση του `tinyglobby`): **0** αρχεία για **κάθε** μοτίβο που ξεκινά με `**/`, ακόμη και `**/__tests__/**/*.test.ts` από τη ρίζα, ενώ `tests/firestore-rules/suites/**/*.rules.test.ts` ⇒ 250. **Θεραπεία:** καρφίτσωμα στην **6.49.0** — η τελευταία πριν το `globster`, **έχει** το `KNIP_DISABLE_RAW_TRANSFER` (επαληθευμένο στο tarball). Μετρημένο: η πύλη επιστρέφει **ακριβώς** τα 7 της baseline (ίδιο σύνολο). Άγκυρα **Κ7** στο `knip-env.test.js`: το εγκατεστημένο knip **δεν** δηλώνει `globster` — αναβάθμιση σε ≥6.50 κοκκινίζει αντί να φουσκώσει σιωπηλά τον νεκρό κώδικα. ⚠️ **Πριν ξανα-αναβαθμίσεις:** επιβεβαίωσε ότι το upstream διόρθωσε το `**/` στα Windows και ότι το knip βρίσκει **μόνο** τη baseline· τότε αφαίρεσε τον Κ7.
- **2026-12-08** — **CHECK 3.22 / G15: το knip δεν καταρρέει στα Windows υπό πίεση μνήμης** <!-- knip-raw-transfer-win32 -->. Το commit του ADR-588 Φ4δ μπλοκαρίστηκε **δύο φορές στις δύο** με `RangeError: Array buffer allocation failed` (exit 2, «καμία ετυμηγορία» — το φράγμα της 2026-12-04 δούλεψε). **Ρίζα (διαβασμένη, όχι εικασία):** ο parser του knip (`oxc-parser`) τρέχει σε «raw transfer», που δεσμεύει **ένα `ArrayBuffer` 6 GiB** ανά buffer (`raw-transfer/common.js` `createBuffer`)· στα Windows χρεώνεται στο όριο δέσμευσης (RAM + pagefile) και αρνείται υπό πίεση. Γνωστό πρόβλημα, επίσημη θεραπεία του knip: https://knip.dev/reference/known-issues («Raw transfer memory errors») ⇒ `KNIP_DISABLE_RAW_TRANSFER=1` — **υπάρχει μόνο από knip 6.20.0** (επαληθευμένο στα tarball: 6.19.0 όχι, 6.20.0 ναι). **Θεραπεία:** (1) knip **6.6.2 → 6.53.0** (ISC· νέες μεταβατικές MIT/ISC/BSD-3, έγκριση Giorgio 2026-12-08· στο lockfile ενοποιήθηκε επίσης `yaml` 2.8.2 → 2.9.1, το tailwind μένει 3.4.19). (2) ΕΝΑ σημείο για το περιβάλλον του knip: ΝΕΟ `scripts/lib/knip/env.js` (`knipEnv`) — **μόνο** στο `win32` βάζει τη μεταβλητή (στο CI/Linux η γρήγορη διαδρομή μένει), ρητή τιμή του ανθρώπου κερδίζει. Το περνούν και τα **τρία** spawn: `lib/knip/file-scope.readUnusedFiles` (πύλη + γεννήτορας baseline), `check-knip-deps-ratchet` (G15), `delete-deadcode`. Η θεραπεία **δεν** χαλαρώνει τον έλεγχο: ίδιο AST, κανονική διαδρομή parser, απλώς πιο αργή. Άγκυρα `scripts/__tests__/knip-env.test.js` (Κ1-Κ3 πλατφόρμα/override · Κ4 το παιδί **λαμβάνει** το env · Κ5 κάθε spawn του knip στα `scripts/**` περνά `env: knipEnv()`, και ο σαρωτής πρέπει να βρει τα γνωστά · Κ6 το εγκατεστημένο knip διαβάζει τη μεταβλητή — υποβάθμιση κάτω από 6.20 ⇒ κόκκινο). ✅ *(Έκλεισε 2026-12-09: οι `deadcode:audit*` περνούν από τον ΕΝΑ runner — δες την εγγραφή εκείνης της ημέρας.)*
- **2026-12-06 (δ)** — **Ταχύτητα commit, μέτρο Β2: CHECK 3.73 με ένα regex στο προφίλτρο** (ADR-812). Ο χρόνος που το (γ)
  απέδωσε στην «ανάγνωση» ήταν το προφίλτρο `includes` (αρχείο × λεξιλόγιο × τιμή). Ένα regex με lookahead + επέκταση
  προθεμάτων, ακριβής σημασιολογία `includes`· προφίλτρο 42,2 s → 5,5 s (ίδια εκτέλεση), η πύλη μόνη 75–87 s → 34–39 s
  (διαδοχικά, φορτωμένο μηχάνημα), ταυτόσημα υποψήφια/tally/ευρήματα. Το `ms.read` δεν περιλαμβάνει πια το προφίλτρο.
  Φρουροί μητρώου (`values` = πίνακας μη κενών κειμένων· σφάλμα ⇒ `❌` + exit 1). Άγκυρες Κ14–Κ14ζ, μεταλλάξεις 6/6.
- **2026-12-06 (γ)** — **Ταχύτητα commit, μέτρα Α + Β (Φάση 1).** **Α**: η CHECK 3.34 έτρεχε δύο φορές (`PHASE 0.10`
  σειριακά **46,4 s** + Φάση 1 **78,8 s**)· η 0.10 καταργήθηκε, η Φάση 1 παίρνει την **ένωση** σκανδαλών/ορισμάτων, και κλείνει
  κενό μετονομασίας (ADR-744 §37). Κέρδος: τα ~46 s σειριακά σε κάθε commit με `src/*.ts`/locale· 0 στα υπόλοιπα. **Β**: CHECK 3.73
  ένα parse ανά αρχείο (ADR-812)· μόνη της 65–105 s → 57–69 s. 🔴 Μικρότερο από την εκτίμηση: ο χρόνος της 3.73 είναι η
  **ανάγνωση** των 25.233 αρχείων (34–54 s), όχι το parse. Νέα μέτρηση της Φάσης 1 από τα `.git/precommit-timing/*.jsonl`
  μετά από 2–3 commits (περιθώριο έναντι του timeout 120 s, αφού η 3.34 δεν βρίσκει πια ζεσταμένη cache από τη 0.10).
- **2026-12-06 (β)** — **G12 / CHECK 14: gitleaks 8.18.4 → 8.30.1 με έλεγχο sha256· θόρυβος 14 → 0· ένα ψευδές μπλοκ
  εξαίρεσης σβήστηκε.** Μετρημένα (binary 8.30.1, sha256 επαληθευμένο έναντι του επίσημου `checksums.txt`, όλο το ιστορικό):
  (1) το `.gitleaks.toml` **δεν φόρτωνε** στην 8.30.1 («`[allowlist]` is deprecated, it cannot be used alongside
  `[[allowlists]]`»), και στην 8.18.4 το `[[allowlists]]` αγνοούνταν. Άρα η παλιά μέτρηση «27 → 0 με 8.30.1» δεν έγινε με αυτό
  το αρχείο. (2) 🔴 Το `[[allowlists]] condition="AND"` (64-hex **και** path του shell-slice manifest) **δεν** κάνει ό,τι
  υπόσχεται. Σε συνθετικό δέντρο: hash στο manifest ⇒ σιωπά · ίδιο hash αλλού ⇒ πιάνεται · **αλλά μη-hex κλειδί μέσα στο
  manifest ⇒ σιωπά**, ακόμη και σε αρχείο χωρίς κανένα hex. Με άλλο όνομα αρχείου πιάνεται, χωρίς το μπλοκ πιάνεται, και το
  ίδιο συμβαίνει και χωρίς `regexTarget`. Το μπλοκ τύφλωνε ολόκληρο το αρχείο, ενώ το σχόλιό του έλεγε το αντίθετο ⇒ **σβήστηκε**.
  Το manifest μένει **ρητή** εξαίρεση αρχείου, με τίμιο σχόλιο: κάλυψη από το CHECK 3.34 **ανεπιβεβαίωτη, πιθανότατα όχι**
  (ανάγνωση κώδικα). (3) `[allowlist]` ⇒ `[[allowlists]]`. (4) Διαλογή: **18** ευρήματα = 4 γνήσια του runbook + **14**
  ψευδώς θετικά (fixtures capture-api ×6 · GHSA · κλειδιά i18n · ονόματα πλήκτρων · curl με placeholder ×3 · αποθηκευμένη
  αναφορά Lighthouse ×2). Εξαιρέσεις **ανά τιμή**, και ανά path μόνο για το junk html. **Μετά: 4 ευρήματα, μόνο τα γνήσια.**
  Τα 4 μένουν κόκκινα και δεν έχουν ανακληθεί, κατά την απόφαση Giorgio της 28/07 (runbook §0/§7). (5) Workflow:
  `GITLEAKS_SHA256` + `sha256sum -c` πριν το `tar`. Runbook §6 ενημερωμένο.
  ⚠️ Η τοπική CHECK 14 χρησιμοποιεί όποιο binary έχει το μηχάνημα. Με binary < 8.21 το νέο `[[allowlists]]` δεν
  αναγνωρίζεται.

- **2026-12-06** — **CHECK 10 (G12): ο κανόνας FCM με το ΑΚΡΙΒΕΣ σχήμα του κλειδιού.** Ο κλάδος `AAAA[a-zA-Z0-9_-]{100,}`
  του `API_KEY_RE` **δεν έπιανε κανένα πραγματικό** legacy server key FCM: το σχήμα είναι `AAAA` + 7 + **`:`** + 140
  (secrets-patterns-db «FCM Server Key» · GitHub `firebase_cloud_messaging_server_key`), και το `:` κόβει τη σειρά στους 11
  χαρακτήρες. Έπιανε **μόνο** base64 δεδομένων που αρχίζει με μηδενικά bytes, δηλαδή 0 αληθώς θετικά. Πληρώθηκε δύο φορές:
  γραμματοσειρά Roboto Bold (ADR-805, εξαίρεση **ολόκληρου** αρχείου) και golden εικόνας (`straightening-rotation.golden.json`,
  εντροπία Shannon 1,35 bit/χαρ. έναντι 5,65 για τυχαίο κλειδί). Τώρα `AAAA[a-zA-Z0-9_-]{7}:[a-zA-Z0-9_-]{140}(?![a-zA-Z0-9_-])`.
  Το base64 δεν περιέχει ποτέ `:`, άρα η κλάση ψευδώς θετικών κλείνει **δομικά**. **Απορρίφθηκε** το κατώφλι εντροπίας: είναι
  περιττό με ακριβές σχήμα, και στο gitleaks η εντροπία υπηρετεί τους **γενικούς** κανόνες. **Απορρίφθηκε** η διαγραφή του κανόνα:
  τα legacy APIs αποσύρθηκαν 2023/24, αλλά ένα κλειδί που έχει διαρρεύσει παραμένει θέμα αποκατάστασης. Η εξαίρεση του
  `roboto-bold-font-data.ts` βγήκε από το `FILE_SKIP_RE`, οπότε το αρχείο ξαναβλέπεται από όλους τους κανόνες. Η εξαίρεση στο
  `.gitleaks.toml` μένει (εκεί η αιτία ήταν και το aws-token). Νέο εξαγόμενο `isSkippedPath`. Άγκυρες **Σ5–Σ8** κόκκινες πρώτα
  (θετικό σχήμα · αρνητικό base64, και μακρύ και ακριβώς 151 χαρ. · όριο 139/141 · το πραγματικό αρχείο γραμματοσειράς καθαρό),
  μετά **8/8**. **Μεταλλάξεις 4/4 κόκκινες** (αντίγραφο + `trap` + `cmp`): `{100,}` πίσω (Σ5+Σ6+Σ8) · χωρίς `:` (Σ5+Σ6: η σειρά
  151 χαρ. είναι το μόνο μήκος όπου φρουρός είναι το `:` και όχι το lookahead) · χωρίς lookahead (Σ7) · εξαίρεση πίσω (Σ8).
  `jscpd:diff` καθαρό. 🔶 Ανοιχτό, χωριστή εργασία: το
  workflow καρφώνει gitleaks 8.18.4, ενώ το `[[allowlists]] condition="AND"` του `.gitleaks.toml` θέλει >= 8.21.

- **2026-12-04** — **CHECK 3.22 (dead-code): κατάρρευση knip ≠ εύρημα.** Το `readUnusedFiles` πετούσε το stderr του knip·
  μέσα στον hook το knip τερμάτισε χωρίς JSON 3/3 (μεμονωμένα έγκυρο), και ο hook έγραφε «new dead code introduced» χωρίς
  αρχείο. Τώρα `KnipCrashError` (status · signal · ουρά stderr 40 γραμμών) + `knipFailureReport` (ΕΝΑ σημείο, πύλη + γεννήτορας
  baseline): κατάρρευση ⇒ **exit 2 = «καμία ετυμηγορία»**, fail-closed· ο hook γράφει «knip crashed (no verdict)». Άγκυρα
  `scripts/__tests__/deadcode-knip-crash.test.js` (6 tests· μεταλλάξεις stderr→ignore και crash→exit 1 κοκκινίζουν). Λεπτομέρειες:
  `docs/gates/3.22.md`. ⚠️ Το σχόλιο του `file-scope.js` παραπέμπει σε «ADR-357», που είναι το DXF Line Tool — λάθος παραπομπή,
  δεν διορθώθηκε εδώ.

- **2026-11-19** — **G5 type-coverage: heap 8192 → 12288 MB** (`type-coverage-ratchet.yml`). Μετρημένο στο run `44382268382`:
  `Mark-Compact 8060 → 8046 MB` και `heap out of memory` στα ~452s· τελευταία επιτυχία 2026-09-15, το δέντρο μεγάλωσε από τότε.
  Το repo είναι δημόσιο ⇒ ο `ubuntu-latest` έχει 16 GB RAM, άρα 12288 MB αφήνουν ~4 GB στο σύστημα. ⚠️ Αν σκάσει ξανά, το
  επόμενο βήμα δεν είναι νέο νούμερο: είναι μεγαλύτερος runner ή κομμάτιασμα της σάρωσης. Δεν έχει επαληθευτεί ακόμη στο CI.

- **2026-10-24** — **Ο orchestrator έγινε πραγματικά pool** (`scripts/run-checks-parallel.js`). Η §2 τον έλεγε «worker-thread
  pool», αλλά ήταν `Promise.all` χωρίς όριο: **72 workers = 72 V8 isolates ταυτόχρονα** σε ΕΝΑ process. Σε μηχάνημα 4 πυρήνων με
  ~4 GB ελεύθερα το process έπεφτε με native `Segmentation fault` (`pre-commit: line 343`) **χωρίς καμία έξοδο ελέγχου**, άρα
  κανένα commit δεν περνούσε (2/2 προσπάθειες). Θεραπεία: `runBounded(factories, limit)` (σειρά αποτελεσμάτων = σειρά εισόδου).
  Μετρημένο: 8 ταυτόχρονα έσκασε 1 στις 3, 1 ταυτόχρονα ποτέ ⇒ προεπιλογή **`os.availableParallelism()`**. Ρυθμίσεις:
  `CHECK_CONCURRENCY=N` (όριο) · `CHECK_TRACE=1` (τυπώνει κάθε έλεγχο όταν ξεκινά — αφού ένα native crash σκοτώνει όλο το process
  χωρίς έξοδο, μόνο έτσι ονομάζεται ο ένοχος). ⚠️ Το timeout (`CHECK_WORKER_TIMEOUT_MS`) μετρά από την **εκκίνηση** του ελέγχου,
  όχι από την ουρά. Η τεκμηρίωση έλεγε προεπιλογή 60000· ο κώδικας είχε 120000 (διορθώθηκε η τεκμηρίωση).

- **2026-10-16** — **`ui/form/form-keyboard` §3: `submitOnlyExplicitly`** (ADR-ACC-010 §2.1.1 Φάση 7). Οι φόρμες Ε-Ε και τιμολογίου
  υιοθέτησαν το `FormActions` (είχαν δίδυμο πόδι — CHECK 3.28) και έγιναν `<form>`· το «(η)» όμως κάνει το Enter σε πεδίο
  **υποβολή**, και εκεί αυτό εκδίδει παραστατικό με αύξοντα αριθμό. Xero / QuickBooks δεν αποθηκεύουν με Enter στον editor
  τιμολογίου ⇒ `onKeyDown={submitOnlyExplicitly}` στο `<form>`: Enter σε `<input>` = τίποτα, Ctrl/⌘+Enter = ρητή υποβολή,
  textarea / κουμπιά / IME ανέγγιχτα. Η προεπιλογή του «(η)» **δεν αλλάζει** — ο φύλακας είναι επιλογή της φόρμας που καταχωρεί.
  Άγκυρα `form-keyboard.test.tsx` (κοιτά το `defaultPrevented` του `keydown` — το `pressEnterToSubmit` δεν θα έβλεπε την
  ακύρωση)· μετάλλαξη 1/1.

- **2026-09-16** — **G13 / CHECK 12: ΜΗΧΑΝΗ ΠΟΛΙΤΙΚΗΣ ΑΔΕΙΩΝ — η πύλη έβλεπε 12% του γράφου, και το ψευδές της μήνυμα έκρυβε άλλη αιτία.**

  🔴 **Η ΡΙΖΑ ΤΟΥ ΣΦΑΛΜΑΤΟΣ (μετρημένη, A/B 3/3)**: «license-checker produced no output» **δεν** οφειλόταν στο σχετικό `core.hooksPath`. Ένα commit script όριζε μεταβλητή shell **`TMP`**· στο Git Bash το `TMP` είναι **εξαγόμενη** μεταβλητή Windows, και το `git.exe` τη δίνει στους hooks ως **`TMPDIR`** ⇒ `TMPDIR=<αρχείο>` ⇒ `mktemp` απέτυχε ⇒ `> ""` ⇒ exit 1, με το `2>/dev/null` να πετά την αιτία. Το εργαλείο **δεν ξεκίνησε ποτέ**. Μετονομασία `TMP`→`IDX` ⇒ ❌→✅. Κανόνας: `.claude-rules/feedback_tmp_env_var_git_bash.md`.

  🔴 **ΤΟ ΜΕΓΑΛΟ ΕΥΡΗΜΑ**: `license-checker --production` = **126** πακέτα· `pnpm licenses list --prod` = **1.071** name@version. Αιτία: `node-linker=isolated`. Το CI («full tree») ήταν στην πράξη direct. Στο αόρατο 88%: **`@img/sharp-*` LGPL-3.0-or-later** · **`@sentry/cli` FSL-1.1-MIT** (οι 2.20/2.30 ήταν BSD-3-Clause ⇒ **αλλαγή άδειας μέσα στη major**) · 2 πακέτα **χωρίς** πεδίο άδειας · 5 μη-SPDX (`MIT/X11`, `BSD`, `Public Domain`, `(MIT AND BSD)`).

  ✅ **Η ΜΗΧΑΝΗ** (`scripts/lib/license-policy/`: `spdx` · `states` · `schema` · `policy` · `inventory` · `judge` · `report`, CLI `scripts/check-license-policy.js`): απογραφή **στη μνήμη** (κανένα προσωρινό αρχείο) · αναλυτής SPDX (WITH>AND>OR, παρενθέσεις, `+`)· **OR ⇒ ευνοϊκότερη, AND ⇒ αυστηρότερη** κατηγορία, με το `unknown` πάνω από το `notice` · **απόκλιση lockfile** (blob ευρετηρίου ↔ `node_modules/.pnpm/lock.yaml`) ⇒ UNKNOWN · κλειστή λογιστική 15 καταστάσεων πακέτου + 7 αποφάσεων, τυπωμένη **και στο μηδέν**. Έξοδοι **0 καθαρό / 1 παράβαση / 2 UNKNOWN** — ο hook τυπώνει **διαφορετικό** μπάνερ για 1 και 2.

  🏆 **Πρακτική των μεγάλων, επαληθευμένη**: κατηγορίες **Google** `licenseclassifier/license_type.go` · μοντέλο τριών επιπέδων του **ORT** (classifications / curations με υποχρεωτικό σχόλιο / resolutions) · **Snyk CLI** 0/1/2 ⇒ **άγνωστη άδεια = 1** (μετρήθηκε, λείπει απόφαση), 2 μόνο για «δεν μέτρησα» · GitHub dependency review αντλεί από **ClearlyDefined**. **Και ένα σκαλί πάνω** (κανένα από dependency-review / OSV-Scanner / license-checker δεν το κάνει): εξαίρεση με **καρφωμένη** άδεια ⇒ `exception-license-drift` · FSL με **ημερομηνία μετατροπής ανά κυκλοφορία** (υπενθύμιση 90 ημέρες πριν, αυτο-λύση μετά) · **patch** σε reciprocal/restricted ⇒ `modified-copyleft` · εξαιρέσεις πλατφόρμας που **δεν** λέγονται ψευδώς «κλαδεμένες» στα Windows (`not-installed-here`: η παραγωγή Netcup είναι linux, την κρίνει το CI ubuntu).

  ⚖️ **ΑΠΟΦΑΣΕΙΣ GIORGIO (16/09)**: `@img/sharp-libvips-*` / `-win32-*` / `-wasm32` = ονομαστική εξαίρεση restricted με όρους Google (δυναμική σύνδεση, αναλλοίωτο, αντικαταστάσιμο, server-side)· κάθε άλλο LGPL μπλοκάρει · `@sentry/cli@2.58.5` + `@sentry/cli-*@2.58.5` = sourceAvailable, `convertsOn 2028-02-23` → MIT · BUSL/SSPL/Elastic/AGPL/CC-BY-NC = forbidden **χωρίς** δυνατότητα εξαίρεσης (το σχήμα το αρνείται) · **OFL-1.1 = BY_EXCEPTION_ONLY** ⇒ οι Liberation έγιναν ρητή `assetExceptions` (ADR-805). **`buffers@0.1.1`**: κανένα πεδίο σε 6 εκδόσεις, κανένα κείμενο, upstream 404, deps.dev χωρίς άδεια — **αλλά** `clearlydefined/curated-data` `declared: MIT` (7c39eb58) + ίδιος συγγραφέας `binary@0.3.0` = MIT ⇒ `curations` με `evidenceGrade: third-party-curation` και τα **αρνητικά** τεκμήρια καταγεγραμμένα. `axe-core` → `scope: dev`· `pako`/`nextn` αφαιρέθηκαν (notice / ρίζα)· `@resvg/resvg-js`, `web-ifc` με **μετρημένο** λόγο αντί «Seeded».

  ♻️ **SSoT**: ο ταξινομητής spawn του `tsc-runner.js` εξήχθη στο `scripts/lib/spawn-outcome.js` (`classifySpawnResult`, `outputTail`, `formatUnmeasured`) — το tsc-runner αναθέτει, τα 28 tests του πράσινα· `emitCiAnnotation` εξήχθη από το `announceSlack` (`ratchet-baseline.js`)· το CHECK 3.69 καλεί το **ίδιο** `decideLicense`. Διαγράφηκαν `check-license-ratchet.js` + `.license-allowlist.json`. Άγκυρα `scripts/__tests__/license-policy.test.js` (Σ/Κ/Π/Ε/Λ/Χ/Δ, εκτελεί κώδικα, Δ3 = πραγματικό CLI με `TMP=<αρχείο>`).

  🔶 **Εκτός αντικειμένου, ανοιχτά**: ~~THIRD_PARTY_NOTICES για ό,τι φτάνει στον browser~~ (✅ **ΕΚΛΕΙΣΕ 2026-09-16 — ADR-863 / CHECK 3.84**) · σάρωση devDependencies · αφαίρεση devDep `license-checker` (θέλει `pnpm install`) · εξάλειψη `buffers`/`binary` (το exceljs 4.4.0 καρφώνει `unzipper ^0.10`) · ~~επαλήθευση «server-side μόνο» για το sharp~~ (✅ **ΕΓΙΝΕ ΔΙΑΨΕΥΣΙΜΗ** — ίδιο ADR: ο ισχυρισμός ζει πλέον ως `claims` στο `.third-party-surfaces.json` και τα webpack stats του build μπορούν να τον **ανατρέψουν** ⇒ ⛔ `surface-drift`).

- **2026-09-16** — **ADR-863 / CHECK 3.84: Η ΑΠΟΔΟΣΗ ΑΔΕΙΩΝ — ΤΟ ΚΕΝΟ ΑΝΑΜΕΣΑ ΣΕ ΔΥΟ ΠΥΛΕΣ.**

  🔴 **ΤΟ ΕΡΩΤΗΜΑ ΔΕΝ ΕΙΧΕ ΓΙΝΕΙ ΠΟΤΕ.** Το CHECK 12 ρωτά «**επιτρέπεται** η άδεια;» για 1.071 πακέτα· το CHECK 3.69 ρωτά «ταξιδεύει το κείμενο;» αλλά **μόνο** για γραμματοσειρές (6 αρχεία). Ανάμεσά τους: τα **npm πακέτα που κατεβαίνουν στον browser**. Μετρημένο: **καμία απόδοση πουθενά στο προϊόν** — ολόκληρο το `public/` είχε δύο αρχεία αδειών, και τα δύο για γραμματοσειρές.

  🔴 **ΚΑΙ ΤΟ ΕΡΩΤΗΜΑ ΗΤΑΝ ΛΑΘΟΣ ΔΙΑΤΥΠΩΜΕΝΟ**: το «απαιτεί απόδοση;» ζούσε ως **χειρόγραφο** `ATTRIBUTION_REQUIRED = new Set(['Apache-2.0','OFL-1.1'])` μέσα στο `font-assets/assets.js` — δεύτερη λίστα αδειών (ADR-749 σε μικρογραφία) **και νομικά στενή**: η **MIT** απαιτεί επίσης απόδοση και **έλειπε**. Το πεδίο μετακόμισε στις `categories` του `.license-policy.json` (`attribution: required|none`, fail-closed στο `unknown`), νέα εξαγωγή `P.requiresAttribution` — **μία** αυθεντία, **δύο** πύλες. Μετρημένο αποτέλεσμα: από **6** αναγνωριστικά σε **1.064** πακέτα.

  ✅ **Η ΔΗΛΩΣΗ ΔΕΝ ΑΥΤΟΕΠΙΒΕΒΑΙΩΝΕΤΑΙ**: αυθεντία = webpack stats του build που **ήδη** τρέχει εδώ (`bundle-ratchet.yml` + `THIRD_PARTY_STATS=true`, μηδέν δεύτερο build, μηδέν νέα εξάρτηση)· το `claims` είναι **ισχυρισμός** που το build μπορεί να **διαψεύσει**. Το Chromium δηλώνει `Shipped: yes/no` **χειρόγραφα κι ανεπαλήθευτα**· Figma/Slack **παράγουν** αρχείο χωρίς κανέναν φρουρό. Επιπλέον **CycloneDX SBOM** — RFC 9472 (well-known `sbom`), που κανείς από τους πέντε δεν δημοσιεύει.

  ✅ **Κείμενα**: 951 από τα ίδια τα πακέτα + 113 κανονικά (`licenses/`, **7** αρχεία, κανένα πληκτρολογημένο — αντιγραμμένα από ονομαστικές πηγές με τεκμήριο στο `SOURCES.json`) ⇒ **0 κενά**. 🔴 **Δύο λάθη τα έπιασε η μέτρηση**: η σελίδα **SPDX** έδωσε **παραλλαγμένο MIT** (το διέψευσαν 282 αντίγραφα του δέντρου)· και η πρώτη σπορά άφησε το copyright του **Fastify** μέσα στο `licenses/MIT.txt`, δηλαδή θα απέδιδε 15 άσχετα πακέτα σε αυτόν. **Απορρίφθηκαν με μέτρηση**: ο «δανεισμός από αδελφό πακέτο» (θα κάλυπτε 89/113 με **ψευδή απόδοση**) και το consensus ως γεννήτορας (θα απαιτούσε `licenseclassifier`). **Άγκυρες**: 39, και η `Τ3` **κοκκίνισε πάνω σε πραγματικό ελάττωμα** — το κριτήριο ονόματος δεχόταν `license-check.js`, δηλαδή **κώδικα ως νομικό κείμενο**· διορθώθηκε ο κανόνας, όχι το test.

- **2026-09-11** — **CHECK 10 (Secret scan): η ΤΙΜΗ κρίνει, όχι μόνο το όνομα.** Το `SECRET_RE` ταίριαζε το `password` ως **κατάληξη** ονόματος χωρίς να κοιτά την τιμή ⇒ το `resetPassword: 'action.titles.resetPassword'` (κλειδί i18n, ADR-850 `auth-action-modes.ts`) μπλόκαρε ως «hardcoded secret». **Απορρίφθηκε** το όριο λέξης στο όνομα: θα έχανε τα πραγματικά `adminPassword: '…'` — χαλάρωση της πύλης. **Υιοθετήθηκε** κρίση της τιμής (ίδια λογική με τα allowlists τιμών του gitleaks): `I18N_KEY_VALUE_RE` = διαδρομή αναγνωριστικών με τελείες, **κάθε** τμήμα ξεκινά με γράμμα, χωρίς κενά ⇒ το `summer.2024` πιάνεται ακόμη. Το `scanFile` εξάγεται (`require.main` φρουρός)· νέα σουίτα `scripts/__tests__/check-secret-scan.test.js` **Σ1–Σ4** (και οι δύο πλευρές: το κλειδί περνά, ο κωδικός όχι)· μετάλλαξη χωρίς τον φρουρό ⇒ **Σ1 κόκκινη**. Η αυτο-εξαίρεση επεκτάθηκε στο test του (τα fixtures του είναι ψεύτικοι κωδικοί, όπως τα μοτίβα του ίδιου του script). 🔶 Δεν αγγίζει το G12 (gitleaks, ιστορικό) — άλλο επίπεδο.
- **2026-08-24** — **G2: το CVE δεν μπήκε στην allowlist — ΕΞΑΛΕΙΦΘΗΚΕ. Allowlist 21 → 12, −62 πακέτα από το δέντρο.** Το gate ήταν κόκκινο από τον **εβδομαδιαίο cron** (`0 6 * * 1`), όχι από commit: νέο `GHSA-r292-9mhp-454m` (tar, high, CVE-2026-73566, stack-overflow DoS) σε **αμετάβλητο lockfile** — ακριβώς το σενάριο για το οποίο υπάρχει ο cron. 🔑 **Η ΛΥΣΗ ΔΕΝ ΕΙΝΑΙ ΟΥΤΕ ΑΝΑΒΑΘΜΙΣΗ ΟΥΤΕ ALLOWLIST — ΕΙΝΑΙ ΑΦΑΙΡΕΣΗ ΤΟΥ ΛΟΓΟΥ ΥΠΑΡΞΗΣ**: το `tar` ερχόταν **μόνο** μέσω `canvas` (node-canvas), *optional dependency* του `pdfjs-dist` — ενώ το έργο ζωγραφίζει με **`@napi-rs/canvas`**. Το `pnpm.overrides` δέχεται `"-"` ως τιμή αφαίρεσης (τεκμηριωμένο ρητά για optionalDependencies)· **επαληθεύτηκε ότι η pnpm 9.14.0 το υποστηρίζει** με απομονωμένο install **εκτός** repo, γιατί ένα override που το pnpm αγνοεί σιωπηλά μοιάζει με επιτυχία. Αποτέλεσμα: `pnpm why -r tar|canvas|@mapbox/node-pre-gyp` → **κενό σε όλους τους importers**· allowlist **21 → 12** (κλαδεύτηκαν 8 tar + 1 brace-expansion)· το `tar` έπαψε να είναι το **38%** της allowlist.

  🔴 **Η ΑΡΧΙΚΗ ΔΙΑΓΝΩΣΗ ΗΤΑΝ ΛΑΘΟΣ ΚΑΙ ΘΑ ΕΡΙΧΝΕ ΤΗΝ ΠΑΡΑΓΩΓΗ — η μέτρηση την ανέτρεψε.** Το σκεπτικό «το υποδέντρο είναι αχρησιμοποίητο» στηριζόταν σε **τρεις στατικές** ενδείξεις (μηδέν `import 'canvas'` στο `src/` · όχι άμεση εξάρτηση · `canvas: false` στο `next.config`) — **και οι τρεις είναι bundler-level, ενώ η κατανάλωση είναι runtime μέσα στην ίδια την εξάρτηση**. (α) Το `canvas: false` ζει στο `config.resolve.fallback`, που ενεργοποιείται **μόνο όταν αποτυγχάνει** η κανονική επίλυση — και το canvas επιλυόταν κανονικά, με **χτισμένο native binary**. (β) Το `pdfjs-dist` είναι στα `serverExternalPackages`, άρα **δεν περνά καν από webpack** στον server. (γ) Το legacy build κάνει `import(/*webpackIgnore: true*/"canvas")` — **σχεδιασμένο να είναι αόρατο σε κάθε bundler**, άρα και σε κάθε grep. **Μετρημένο ζωντανά**: εισαγωγή του `pdf.mjs` σε Node γεμίζει το `globalThis.DOMMatrix` **από το node-canvas** (`globalThis.DOMMatrix === canvas.DOMMatrix` → `true`)· ο Node 20 **δεν έχει** native `DOMMatrix`/`Path2D`. Χωρίς αυτά, PDF με **tiling pattern** πέφτει με `ReferenceError: DOMMatrix is not defined` στο `TilingPattern.getPattern` — **σκέτη εξαίρεση, όχι υποβάθμιση**. Δύο ζωντανοί καταναλωτές παραγωγής: `openai-quote-analyzer.ts:194` και `logo-extractor.ts:105`.

  ✅ **Η ΠΡΟΫΠΟΘΕΣΗ ΠΟΥ ΕΛΕΙΠΕ**: το `pdf-rasterize.service.ts` δίνει πλέον `DOMMatrix`/`Path2D` στο global scope **από την ΙΔΙΑ υλοποίηση καμβά που ζωγραφίζει** (`@napi-rs/canvas`), **πριν** φορτώσει το pdf.js. **Είναι backport της απόφασης του upstream**: το pdf.js ≥ 4.8.69 αντικατέστησε το node-canvas με `@napi-rs/canvas` ακριβώς γι᾽ αυτό (ορατό και στο δικό μας δέντρο — το `pdfjs-dist@5.4.296` δηλώνει `@napi-rs/canvas` ως optional). ⚠️ **Η ΣΕΙΡΑ ΕΙΝΑΙ ΤΟ ΣΥΜΒΟΛΑΙΟ, ΓΙ᾽ ΑΥΤΟ ΖΕΙ ΜΕΣΑ ΣΤΟ `loadPdfjs()`** — ένα `Promise.all([loadPdfjs(), loadCanvas()])` στον καλούντα είναι **αγώνας δρόμου**, και μια εγγύηση που ο καλών πρέπει να θυμάται δεν είναι εγγύηση. **ΚΛΕΙΣΤΗ ΛΟΓΙΣΤΙΚΗ — και οι 4 χρήσεις του πακέτου `canvas` στο `pdf.mjs`**: γρ. 10368 `import` ⇒ `catch {}` · 10386 `DOMMatrix` ⇒ παρακάμπτεται · 10394 `CanvasRenderingContext2D` ⇒ παρακάμπτεται · 10425 `NodeCanvasFactory` ⇒ **ποτέ δεν φτάνει** (γρ. 15845: `src.canvasFactory || new DefaultCanvasFactory` — περνάμε δικό μας).

  🔬 **ΑΠΟΔΕΙΞΗ ΜΗΔΕΝΙΚΗΣ ΠΑΛΙΝΔΡΟΜΗΣΗΣ, PIXEL-ΕΠΙΠΕΔΟΥ**: 4 πραγματικά PDF (ελληνικά · δύο δημόσια έγγραφα · **tiling pattern**) rasterized με τον **πραγματικό** service και το node-canvas **όντως απόν** (νεκρός σύνδεσμος μετά από `pnpm prune`) ⇒ **4/4 ταυτόσημα sha256 των pixels** με τις τιμές πριν την αλλαγή. **Ο παρονομαστής μετρήθηκε ξεχωριστά**: χωρίς τα globals το ίδιο tiling PDF **πέφτει** — άρα το πράσινο δεν σημαίνει «δεν υπήρξε ποτέ βλάβη».

  🔴 **ΔΕΥΤΕΡΗ ΑΝΑΤΡΟΠΗ — Η ΔΙΑΔΡΟΜΗ ΔΕΝ ΗΤΑΝ ΜΟΝΑΔΙΚΗ.** Το `pnpm why` από τη ρίζα **δεν διασχίζει workspace packages**· το `pnpm audit` έδειξε δεύτερο importer: `src/subapps/dxf-viewer → jsdom@24.1.3 → canvas (peer) → node-pre-gyp → tar`. Χρειάστηκε **δεύτερο** override (`"jsdom>canvas": "-"`). ⚠️ **Σε workspace χρησιμοποίησε `pnpm why -r`, ποτέ σκέτο `pnpm why`.** Ασφαλές γιατί το **root** jest τρέχει `jsdom 26/27`, που **δεν φέρνει καθόλου canvas** — τα ~3.400 root tests **ποτέ δεν είχαν** πραγματικό canvas, και ο κώδικας το γράφει ρητά («*το jsdom είναι ΔΟΜΙΚΑ τυφλό*», «*canvas-pill which has no canvas API in jsdom*»). ⚠️ **ΜΗΝ λύσεις τέτοιο drift με `pnpm install --force`**: το `.npmrc` έχει `resolution-mode=highest`, άρα πλήρης επανεπίλυση θα ανέβαζε δεκάδες πακέτα μέσα στα ranges τους — τεράστια, μη ελέγξιμη αλλαγή. Η **ρητή δήλωση** κλαδεύει μόνο την ακμή.

  🔴 **ΤΟ `--write-baseline` ΕΣΒΗΝΕ ΤΗΝ ΑΝΘΡΩΠΙΝΗ ΑΠΟΦΑΣΗ — ΔΙΟΡΘΩΘΗΚΕ.** Καρφωμένο `reason: 'Seeded — …'` σε **κάθε** εγγραφή. Στις **2026-07-26** γράφτηκαν δύο πλήρως αιτιολογημένες εγγραφές και **αυτό ακριβώς το changelog** κατέγραψε ότι η εντολή αποφεύχθηκε **χειροκίνητα** «για να μη σβηστούν» — η επόμενη εκτέλεση τις έσβησε ούτως ή άλλως, και **και οι 21** κατέληξαν να λένε «Seeded». *Μια εγγύηση που απαιτεί από άνθρωπο να θυμάται δεν είναι εγγύηση* — το σχήμα που έχει αποτύχει μετρημένα σε **3.34** (63) · **3.37** (18 vs 26) · **3.49** (60). Πλέον `mergeAllowlistEntry`: τα **ΜΗΧΑΝΙΚΑ** πεδία (`id/severity/title/cves/url`) ανανεώνονται πάντα, η **ΑΠΟΦΑΣΗ** (`reason`/`owner`) **διατηρείται**· κλειστή λογιστική σε 3 κάδους (διατηρήθηκαν · νέες · κλαδεύτηκαν) που **τυπώνεται ΚΑΙ στο μηδέν**. Πρότυπο: Snyk `.snyk` (υποχρεωτικό `reason`) · OWASP dependency-check (`<notes>` διατηρούνται).

  **Άγκυρες**: `src/services/pdf/__tests__/pdf-rasterize-globals-order.test.ts` (5, **4/4 μεταλλάξεις κόκκινες**) + `scripts/__tests__/check-dependency-audit-ratchet.test.js` (6, **5/5 μεταλλάξεις**). ⚠️ **Δύο μεταλλάξεις βγήκαν αρχικά ΠΡΑΣΙΝΕΣ και διορθώθηκε ο ΣΧΕΔΙΑΣΜΟΣ, όχι το test**: η διατήρηση του `owner` ήταν **αφύλακτη** (μισή απόφαση χωρίς φρουρό)· και η πρώτη άγκυρα κειμένου **κοκκίνιζε πάνω στη ΘΕΡΑΠΕΙΑ**, επειδή τα σχόλια του service **ονομάζουν** τη βλάβη ⇒ χρειάστηκε `stripComments` — το μάθημα των **CHECK 3.50 (Κ7β) / 3.56**. **N.5**: κανένα νέο πακέτο· `@napi-rs/canvas` = **MIT**. **N.7.1**: `rasterizePdfPages` **50 → 39** γρ. (εξήχθη `renderPageToPng`) — προϋπάρχουσα παραβίαση, Boy Scout. **CHECK 3.37** (34 πύλες) και **3.47** αμετάβλητα, **επαληθευμένα εκτελώντας τα**.

  🔶 **ΑΝΟΙΧΤΑ — απόφαση Giorgio**: (1) τα **8 jspdf** advisories (4 critical, μαζί με Path Traversal `CVE-2025-68428`) είναι πλέον το **67%** της allowlist και το `jspdf` είναι **άμεση** εξάρτηση ⇒ θέλει **αναβάθμιση**, όχι αφαίρεση· (2) **και οι 12** εγγραφές λένε «Seeded» — allowlist χωρίς αιτιολογία είναι **αναβολή**, όχι απόφαση· (3) το `src/subapps/dxf-viewer/jest.config.ts` **δεν το εκτελεί κανείς** (ούτε npm script, ούτε workflow, ούτε ένα από τα 5 configs του CHECK 3.47) ⇒ το `jsdom@24.1.3` εκεί είναι **νεκρή devDependency**· (4) το `@napi-rs/canvas` είναι σε **devDependencies** ενώ το καλεί **server-only κώδικας παραγωγής** — σήμερα σώζεται από το outputFileTracing του standalone build, αλλά η ταξινόμηση είναι λάθος.

- **2026-08-05** — **🔴 G14 ΚΟΚΚΙΝΟ 9 ΜΕΡΕΣ ΚΑΙ ΔΟΜΙΚΑ ΑΔΙΑΓΝΩΣΤΟ — η πύλη πετούσε την απόδειξη· ένας κοινός εκκινητής `tsc` για τρεις πύλες (ADR-757 ΦΑΣΗ Β, πύλη #1).** Το `type-complexity-ratchet` απέτυχε σε **13 συνεχόμενες εκτελέσεις** (28/07 → 04/08) με **ένα μόνο** μήνυμα: `tsc --extendedDiagnostics had no "Instantiations:" line (build failed?)`. **Δεν ήταν υπέρβαση budget — ήταν μέτρηση που δεν έγινε ποτέ.** Ρίζα της **αδυναμίας διάγνωσης**: το `measure()` έκανε `spawnSync` με `stdio: ['ignore','pipe','pipe']`, **συνένωνε** stdout+stderr σε μια μεταβλητή και μετά **την πετούσε** — αν το `Instantiations:` έλειπε, πετούσε σκέτο `Error` **χωρίς** την έξοδο του μεταγλωττιστή. Επί 9 μέρες κανείς δεν μπορούσε να απαντήσει «OOM; σκοτώθηκε; δεν βρέθηκε το tsc; άλλαξε η μορφή εξόδου;» — **όχι επειδή ήταν δύσκολο, αλλά επειδή η πληροφορία δεν υπήρχε πουθενά**. Τελευταία **αληθινή** μέτρηση (27/07, `e4ec333a`): **3.642.770** instantiations / 1.512.367 types vs baseline 3.587.295, budget 3.694.914 @3% ⇒ **98,6% του budget** (περιθώριο 1,4%). ⚠️ **ΤΟ OOM ΔΕΝ ΑΠΟΔΕΙΧΘΗΚΕ — και η εύκολη εκδοχή του ΚΑΤΑΡΡΙΦΘΗΚΕ**: το handoff της ΦΑΣΗΣ Β το έδινε ως «ισχυρότατη υποψία» (ίδιο σχήμα με το G6 OOM στα 7847 MB), αλλά **φυσικό πείραμα** στα ίδια commits το αντικρούει — το `ts-error-gate.yml` (ADR-027) τρέχει **το ίδιο** `npx tsc --noEmit` στο **ίδιο** root project, στον **ίδιο** runner, **χωρίς κανένα `NODE_OPTIONS`** (default heap), και **ολοκληρώνει σε 2m52s**· το G14 «πεθαίνει» στα **5m17s** με ταβάνι **6144 MB** (η τελευταία επιτυχία του κράτησε 4m07s). Άρα σκέτο `tsc` **χωράει** κάτω από το default ταβάνι, και η αιτία του G14 παραμένει **άγνωστη**. **Γι' αυτό η διόρθωση αυτού του commit ΔΕΝ είναι «σήκωσε τη μνήμη» — είναι «κάνε την πύλη να μιλήσει».** 🔑 **Νέο SSoT: `scripts/lib/tsc-runner.js`** — **μία** μηχανή που εκκινεί `tsc` για πύλη, με **6 ρητές καταστάσεις** (`ran` · `spawn-failed` · `out-of-memory` · `killed` · `output-truncated` · `no-diagnostics`). Το μοντέλο είναι το τετράπτυχο των **Monitoring Plugins/Nagios**, που ξεχωρίζει εδώ και δύο δεκαετίες ακριβώς αυτό: **CRITICAL** = «ο έλεγχος έτρεξε και το πράγμα είναι κακό» · **UNKNOWN** = «ο έλεγχος δεν μπόρεσε να τρέξει». **Και τα δύο κλείνουν την πύλη — αλλά ΔΕΝ είναι το ίδιο μήνυμα**, και η σύγχυσή τους είναι που κόστισε τις 9 μέρες. Κάθε αποτυχία τυπώνει πλέον: κατάσταση, αιτία, **εντολή**, **ταβάνι σε ισχύ**, exit status+signal, και την **ουρά της εξόδου του tsc** (2.000 χαρ., από το **τέλος** — εκεί είναι το `FATAL ERROR`). 🔴 **Η ΣΕΙΡΑ ΤΩΝ ΕΛΕΓΧΩΝ ΕΙΝΑΙ ΦΕΡΟΥΣΑ:** ο V8 τυπώνει `FATAL ERROR: … JavaScript heap out of memory` **και μετά κάνει abort**, άρα το `signal` **είναι γεμάτο** — αν ο έλεγχος σήματος προηγηθεί του κειμένου, **κάθε OOM μεταμφιέζεται σε «killed»** και η πύλη ξαναπέφτει για λάθος λόγο. Φυλάσσεται από ρητό test (Μ2β). 🔴 **ΔΕΥΤΕΡΟ ΕΥΡΗΜΑ — ΨΕΥΔΩΣ ΠΡΑΣΙΝΟ ΣΤΟ ADR-027:** το `enterprise-ts-gate.js` μετρούσε γραμμές `error TS` **μέσα σε `catch`** — μεταγλωττιστής που **καταρρέει** δεν βγάζει καμία, άρα κατάρρευση ήταν **δυσδιάκριτη** από «0 σφάλματα» και η πύλη τύπωνε `✅ GATE PASSED: TypeScript errors DECREASED! Delta: -3005 (you fixed 3005 errors!)` — **ο πιο δυνατός δυνατός πανηγυρισμός για μέτρηση που δεν έγινε**. Είναι το «0 = κανείς δεν κοίταξε» (N.11/N.12) **με γιορτή από πάνω**. Πλέον: μη μηδενική έξοδος **χωρίς** ούτε μία γραμμή `error TS` ⇒ **UNKNOWN, fail closed**. *(Το σημερινό πράσινο του είναι **γνήσιο** — το tsc όντως τερματίζει με 0 σφάλματα· η baseline όμως λέει **3005** από **13/01/2026**, δηλαδή η πύλη είναι μονίμως ικανοποιημένη ⇒ **αδύναμο όργανο, ξεχωριστή δουλειά**.)* 🔑 **ΤΡΙΤΟ: το ταβάνι μνήμης ΠΑΡΑΓΕΤΑΙ, δεν αντιγράφεται.** Είχε γίνει **τέσσερις άσχετοι αριθμοί** (6144 σε env workflow · 8192 hardcoded στο CHECK 3.29 · 8192 στο type-coverage · 12288 στο production build) ενώ **σχόλιο** ισχυριζόταν ότι «mirror» ο ένας τον άλλον — **ποτέ δεν ίσχυσε**. Το `--max-old-space-size` είναι **ταβάνι, όχι δέσμευση**, άρα πρέπει να μετριέται στο **ΜΗΧΑΝΗΜΑ**: `resolveHeapMb()` = `clamp(RAM×75%, 4096, 12288)` ⇒ **12288 στον runner 16 GB** (αποδεδειγμένο από `docker-build`/`bundle-ratchet`), **6144 σε PC 8 GB** — γιατί ταβάνι μεγαλύτερο από τη μνήμη δίνει **SIGKILL από το λειτουργικό** αντί για καθαρό JS OOM (ADR-598 04/08 αρνήθηκε ρητά να ζητά 12 GB το τοπικό build). Override: `TSC_HEAP_MB`. ⚠️ **Το `NODE_OPTIONS` ΑΦΑΙΡΕΘΗΚΕ από το `type-complexity-ratchet.yml` επίτηδες** — αν ξαναμπεί, καπελώνει **μόνο τον γονέα** και ξαναστήνεται η παγίδα της 04/08 (workflow έλεγε 12288, η διεργασία έτρεχε στα 8192 επί 4 εβδομάδες). Φυλάσσεται από test. 🌟 **ΤΕΤΑΡΤΟ — ο γκρεμός γίνεται πλαγιά:** το `tsc --extendedDiagnostics` **ήδη τύπωνε** `Memory used: NNNNK` και κανείς δεν το διάβαζε. Μπαίνει στη baseline ως `memoryUsedKB` και σε **κάθε** εκτέλεση τυπώνεται «X MB από Y MB ταβάνι (Z%)»· πάνω από `heapWarnPct` (**80**, στο `config/quality-gates/type-complexity-budget.json`) **προειδοποιεί δυνατά χωρίς να μπλοκάρει** — γιατί η πίεση μνήμης είναι γεγονός περιβάλλοντος, όχι παλινδρόμηση κώδικα. Μέχρι σήμερα το όργανο ανακάλυπτε το ταβάνι **μόνο πεθαίνοντας πάνω του**. **Απόδειξη:** `npm run test:tsc-runner` — **27 tests**, Μ0 (ζωντανό δέντρο) + **Μ1..Μ6 μία μετάλλαξη ανά ρητή κατάσταση** + Π (η απόδειξη δεν χάνεται) + Κ (παραγωγή ταβανιού) + G14. Σύνολο **100/100** μαζί με `test:type-ratchets` + `test:dxf-tsc`· CHECK 3.37 πράσινο (31 tests). ⚠️ **Η ΠΥΛΗ ΔΕΝ ΕΙΝΑΙ ΑΚΟΜΑ ΠΡΑΣΙΝΗ — ΕΓΙΝΕ ΑΝΑΓΝΩΣΙΜΗ.** Η επόμενη εκτέλεση στο CI θα **ονομάσει** την κατάσταση. Αν βγει `out-of-memory`, το ταβάνι είναι ήδη διπλάσιο. Αν βγει μέτρηση με **υπέρβαση** budget (πιθανό: ήταν στο 98,6% πριν από 80 commits), αυτό είναι **γνήσιο εύρημα προς διερεύνηση** — **ΟΧΙ** αφορμή για reseed. 🔎 **ΠΕΜΠΤΟ, παράπλευρο: το CHECK 3.28 (jscpd) είναι ΔΟΜΙΚΑ ΤΥΦΛΟ σε όλο το `scripts/`** — το `.jscpdrc.json` ορίζει `format: ["typescript","tsx"]`, άρα **κανένα `.js` δεν σαρώθηκε ποτέ**: ο έλεγχος N.18 στα αρχεία αυτού του commit επέστρεψε «0 clones **σε 0 αρχεία**». Με ρητό `--format javascript` βρέθηκε **πραγματικός** κλώνος 9 γραμμών (`runFull`/`runSmoke` στο CHECK 3.29) — εξήχθη σε `requireBaseline()` (N.0.2). **Άλλο ένα «0 = κανείς δεν κοίταξε»**· η επέκταση του jscpd στο `scripts/` είναι >1h ⇒ `.claude-rules/pending-ratchet-work.md`.

- **2026-08-04** — **🔴 Ο ΔΙΑΚΟΠΤΗΣ ΜΝΗΜΗΣ ΤΟΥ CI ΔΕΝ ΕΚΤΕΛΕΙΤΟ ΠΟΤΕ — `pnpm run build` → `pnpm run build:ci` (G6 + docker-build).** Το `Build & Deploy Docker Image` έπεσε στο `c1e5e2b` με `FATAL ERROR: ... JavaScript heap out of memory` ⇒ **δεν χτίστηκε image, δεν έφυγε τίποτα στο Netcup** (η παραγωγή έμεινε στο χθεσινό `cac677f`). **Ρίζα:** και τα δύο workflows έδιναν `NODE_OPTIONS: --max-old-space-size=12288`, αλλά καλούσαν `pnpm run build`, του οποίου το script είναι `… && cross-env NODE_OPTIONS=--max-old-space-size=8192 next build`. **Το `cross-env` ΞΑΝΑΓΡΑΦΕΙ το κληρονομημένο `NODE_OPTIONS`** ⇒ το 12288 πεταγόταν σιωπηλά και το build έτρεχε στα **8192**. **Μετρημένο, όχι εικαζόμενο:** το heap έσκασε στα **7847 MB** — το ταβάνι των 8 GB, όχι των 12. ⚠️ **Η ρύθμιση ήταν νεκρή από τη μέρα που γράφτηκε**: η εγγραφή **2026-07-08** πιο κάτω καταγράφει «G6 bundle `next build` OOM στα 6144 MB → 12288 MB» — η αλλαγή έγινε, **δεν είχε ποτέ αποτέλεσμα**, και δεν φάνηκε επί ~4 εβδομάδες μόνο επειδή το build χωρούσε κάτω από 8 GB. **Δεν φταίει commit:** το G6 έσκαγε με τον **ίδιο** OOM ήδη σε `15579c9` (01/08) και `cac677f` (03/08) ενώ το docker-build περνούσε στο **ίδιο** SHA — κλασικό οριακό κατώφλι, όχι παλινδρόμηση· μετά από **95 commits / +39.549 γραμμές** από το τελευταίο πράσινο docker build πέρασε τη γραμμή και το δεύτερο. **Fix:** νέο script `build:ci` = `build:tokens && next build` (**χωρίς** cross-env) στο `package.json`· `docker-build.yml` + `bundle-ratchet.yml` καλούν αυτό ⇒ το `NODE_OPTIONS` του workflow φτάνει πλέον στη διεργασία. Το `build` μένει **αμετάβλητο στα 8192** — το τοπικό build του Giorgio (αδύναμο PC) δεν πρέπει να ζητά 12 GB. ⚠️ **Νέα παγίδα που εισάγεται συνειδητά:** το `build:ci` **δεν έχει δικό του όριο** ⇒ όποιο workflow το καλεί **ΠΡΕΠΕΙ** να ορίζει `NODE_OPTIONS` μόνο του, αλλιώς παίρνει το default heap του Node (~4 GB) και σκάει· γραμμένο ως σχόλιο-προειδοποίηση **και στα δύο** workflows. Ενεργοί καταναλωτές του `pnpm run build`: **μόνο** αυτά τα δύο (επαληθεύτηκε με grep· το `quality-gates.yml.disabled` είναι ανενεργό). 🔎 **Το γενικό μάθημα:** ρύθμιση περιβάλλοντος σε workflow **δεν είναι απόδειξη** ότι φτάνει στη διεργασία — ένα npm script στη μέση μπορεί να την καταπιεί, και το gate μένει πράσινο/κόκκινο για **λάθος λόγο**. Ίδιο σχήμα με το «0 = κανείς δεν κοίταξε».
- **2026-07-28** — **G12 Secret Scan: πλήρης τριάγη + εκκαθάριση working tree· καμία καταστολή, το gate μένει κόκκινο ΣΚΟΠΙΜΑ.** Το `🔐 gitleaks (full history)` ήταν κόκκινο **από 22/07** με **4 ευρήματα / 3 γνήσια διαπιστευτήρια**: Telegram webhook secret (`telegram-webhook-setup.sh:5` @`10473f11` 16/01 **+** `ADR-263:114` @`e6e16713` 25/03), `META_APP_SECRET` (`BACKUP_SUMMARY.json:35` @`a59bd551` 11/02), Sketchfab API token (`HANDOFFS/2026-06-08_adr408-…:84` @`15fe995f` 08/06). 🔎 **Η τριάγη βρήκε 5ο σημείο που κανείς δεν είχε καταγράψει:** ο Sketchfab token υπάρχει και σε **δεύτερο** handoff (`…adr411-sanitary-mesh-library-expansion_NEXT.md:94`) — ένας ακόμη λόγος που η **value-scoped** επιλογή (§5 runbook) υπερτερεί του `.gitleaksignore`: ένα entry ανά **τιμή** καλύπτει Ν αρχεία, ενώ τα fingerprints είναι ανά (SHA,αρχείο,γραμμή) και θα άφηναν το δεύτερο ακάλυπτο. **ΕΓΙΝΕ (working tree, δεν πρασινίζει το gate — το ιστορικό σαρώνεται):** (α) **διαγραφή** `telegram-webhook-setup.sh` — literal secret + νεκρό `nestor-app.vercel.app` URL· **έχει ήδη αντικατασταθεί από SSoT** `telegram-webhook-client.ts` + `POST /api/admin/telegram/webhook` (**ADR-705**), μηδέν απώλεια δυνατότητας· (β) **redaction ×2** στα handoffs (το `ADR-263` ήταν **ήδη** καθαρό — δείχνει σε env vars)· (γ) **νέο `docs/security/secret-rotation-runbook.md`** — ο φάκελος **δεν υπήρχε**, παρότι το `.gitleaks.toml` γρ. 17-18 έδειχνε εκεί επί 3 εβδομάδες (**dangling pointer** σε ADR-εγκεκριμένη πολιτική). **ΔΕΝ ΕΓΙΝΕ, ΣΚΟΠΙΜΑ:** καμία εγγραφή σε `regexes[]` / `.gitleaksignore`. **Απόφαση Giorgio 28/07: το rotation αναβάλλεται μέχρι η εφαρμογή να βγει στην παραγωγή** ⇒ allowlist **ζωντανού** secret θα παραβίαζε την ίδια την πολιτική του `.gitleaks.toml` («GENUINE secrets are NOT allowlisted — they are rotated») και θα μετέτρεπε το gate από **ειλικρινές κόκκινο** σε **τυφλό πράσινο**. Η σειρά `ROTATE → VERIFY → SUPPRESS → RECORD` (NIST SP 800-61 containment→eradication) είναι μονόδρομη. **Εκκρεμεί (μπλοκαρισμένο σε Giorgio):** §2/§3/§4 rotation → §5 value-scoped entries → §5.2 record εδώ. ⚠️ **Το repo είναι δημόσιο** — τα 3 πρέπει να θεωρούνται γνωστά σε τρίτους από την ημερομηνία του commit· το #1 ήταν εκτεθειμένο **~6,5 μήνες**. **Πρόταση πρόληψης (δεν υλοποιήθηκε):** GitHub **push protection** — το μόνο επίπεδο που μπλοκάρει *πριν* φτάσει στον GitHub (το CHECK 14 είναι soft/warn χωρίς binary· το CI πιάνει *μετά* το push)· + fail-closed CHECK 14· + κανόνας «τα HANDOFFS/ADR γράφουν μόνο **όνομα** env var» (**2 από τις 4 διαρροές ήρθαν από τεκμηρίωση, όχι από κώδικα**).
- **2026-07-26** — **G2 Dependency-CVE: 15 → 0 παραβιάσεις· το gate ξαναέγινε σήμα.** Ήταν κόκκινο **από 15/07**. **Δύο σκέλη.** **(α) Πραγματική διόρθωση** (commits `c91faea6`, `86e71896`, `02425c7c`, `e9385e3d`): `next` **15.5.12 → 15.5.22** ⇒ έκλεισαν **3 CVE ζωντανά στην παραγωγή** — CVE-2026-64641 (DoS σε Server Actions), CVE-2026-64649 + CVE-2026-64645 (**SSRF**)· `next` advisories **24 → 0**, σύνολο advisories **155 → 40**. 🔴 **Η ρίζα που δεν φαινόταν: `pnpm update next` ΔΕΝ έκανε τίποτα** — υπάρχει hard pin `pnpm.overrides.next`, και το `save-exact=true` του `.npmrc` είχε επιπλέον καρφώσει το `dependencies.next` από `^15.5.12` σε `15.5.12`. **Χρειάζεται αλλαγή ΚΑΙ ΣΤΑ ΔΥΟ σημεία.** +27 transitive πακέτα με **range-scoped** overrides (`minimatch@3/5/9/10`, `brace-expansion@1/2/5`, `ws@7/8`, `form-data@2/4`, `js-yaml@3/4`) — ⚠️ **σκέτο override θα έσπαγε**: ένα `"minimatch": "^10"` θα πίεζε και το `minimatch@3` του `glob@7`. Παγίδα: το range-syntax `"@grpc/grpc-js@1.14"` **δεν έπιασε** (χρειάστηκε σκέτο `"^1.14.4"`)· το `sharp` ερχόταν μέσω `next` ⇒ ρητό pin. Επαλήθευση: **94/94 jest** στους καταναλωτές των `dompurify`/`postcss`. **(β) Allowlist των 3 που απέμειναν — τεκμηριωμένη απόφαση «ΟΧΙ upgrade», όχι σιωπηλό rebaseline.** `tar` ×2 (GHSA-23hp-3jrh-7fpw critical, GHSA-8x88-c5mf-7j5w high): διαδρομή `pdfjs-dist > canvas > @mapbox/node-pre-gyp@1.0.11`, που **δηλώνει `tar: "^6.1.11"`** (επαληθεύτηκε στο `package.json` του πακέτου) ενώ κάθε patched range είναι **>=7.5.x** ⇒ override σε tar@7 σπάει το node-pre-gyp ⇒ **σπάει το `pnpm install` σε καθαρό clone ⇒ σπάει CI ΚΑΙ deploy**· το tar τρέχει **μόνο install-time** (unpack prebuilt binaries), δεν βλέπει user input σε runtime. `brace-expansion` (GHSA-mh99-v99m-4gvg): patched **μόνο >=5.0.8**, ενώ οι ευάλωτες εγκατεστημένες είναι **1.1.16 και 2.1.2** — και οι δύο **τελευταίες δημοσιευμένες** στα branches τους (επαληθεύτηκε με `npm view versions`) ⇒ **δεν υπάρχει backport**, μόνο major bump σε `minimatch@3/5/9` κάτω από `exceljs`/`@typescript-eslint`. **Το ρίσκο της αλλαγής ξεπερνά το ρίσκο του CVE — ακριβώς η περίπτωση που το ίδιο το gate προβλέπει allowlist.** Allowlist **56 → 21** entries (18 kept · **3 added με πλήρες σκεπτικό+επανεξέταση** · **38 stale pruned** — advisories που το `pnpm audit` δεν αναφέρει πια). ⚠️ **ΔΕΝ χρησιμοποιήθηκε `--write-baseline`**: ισοπεδώνει **όλα** τα `reason` σε generic «Seeded — pre-existing» ⇒ θα έσβηνε το σκεπτικό των 3 τη στιγμή που γράφεται. Το refresh έγινε διατηρώντας τα υπάρχοντα reasons. Αποτέλεσμα: `deps-audit:check` **✅ OK — 21 advisories, all allowlisted**.
- **2026-07-16** — **RATCHET CATCH-UP RESEED + ROOT-CAUSE CONCURRENCY FIX (G6/G9/G10/G14/G15 CI-red στο main @ `ab602a35`).** Πρώτο **πλήρες** run των βαρέων ratchets μετά από **204 commits / +125.312 γραμμές** νόμιμης ανάπτυξης (topo / point-cloud / WebGL / BIM / AI sheet-set) — τελευταίο πράσινο ήταν το `19d69601`. **VERIFY πρώτα (ΟΧΙ τυφλό reseed):** `depcruise src` full crawl → οι **+878** νέοι κύκλοι (421→**1299**) είναι **~91% (~1.190) μέσα στο `dxf-viewer`**, διάχυτοι σε **15+ subfolders** (bim 567 / core 164 / systems 123 / rendering 75 …), με cycle-length 15–25 (barrel-file over-coupling) → **legit growth, ΟΧΙ single-import regression**· εκτός subapp μόλις ~73 κύκλοι. **LOCK (reseed via CI seed dispatch, N.17 — ΟΧΙ τοπικό build):** `.depcruise-cycles` 421→**1299**, `.depcruise-boundaries` 327→**361**, `.type-complexity` 3.453.474→**3.587.295**, `.knip-deps` 450→**456**, `.bundle-size` 41.63→**42.79 MB** *(seed run 29455644913)*. **ROOT CAUSE (γιατί μαζεύτηκε σιωπηλά):** τα 20 push→main gate workflows είχαν `concurrency.group: <name>-${{ github.ref }}` + `cancel-in-progress: true` → σε **real-time πυκνά commits** κάθε νέο push **ακύρωνε** το προηγούμενο in-progress run πριν ολοκληρωθεί (bundle build ~11′· απόδειξη: 3/10 bundle runs cancelled) → τα βαριά gates σχεδόν ποτέ δεν ολοκληρώνονταν → drift αόρατο. **Fix (big-players practice — per-SHA gating):** και στα **20** workflows (a11y/bundle/coverage/deadcode/depcruise/dependency-audit/dxf-tsc/eslint/firestore-rules/functions-integration/gitleaks-scan/i18n-governance/jscpd/knip-deps/license-audit/ssot-discover/storage-rules/ts-error-gate/type-complexity/type-coverage) → `group: <name>-${{ github.event_name == 'pull_request' && github.ref || github.sha }}` + `cancel-in-progress: ${{ github.event_name == 'pull_request' }}`: PR κρατά ref-based cancel (νέο push ακυρώνει stale)· **push→main = per-SHA, ΟΧΙ cancel** → κάθε commit gate-άρεται ολόκληρος, drift δεν ξαναχάνεται. **Debt καταγράφηκε** (dxf-viewer barrel over-coupling → σταδιακή μείωση) στο `.claude-rules/pending-ratchet-work.md`. **Εκτός scope:** G12 gitleaks (leaked Sketchfab token σε `HANDOFFS/2026-06-08_…md:84`, commit `15fe995f`) — ο Giorgio το χειρίζεται χωριστά. **SSoT Discover (ADR-314/3.18)** ήταν κόκκινο **και πριν** τα 204 commits (χρόνιο) — ξεχωριστό investigation.
- **2026-07-08** — **SEED-DISPATCH SCAFFOLDING FIX (G5/G6/G9/G10/G14 CI-red στο main).** Πρώτο seed dispatch αποκάλυψε **δύο bugs** στα gate workflows (μπήκαν την ίδια μέρα): **(1)** `actions/upload-artifact@v4` εξαιρεί hidden files by default (≥v4.4) → όλα τα baseline JSON είναι **dotfiles** (`.type-*`, `.depcruise-*`, `.bundle-size-*`, `.coverage-*`) → «no files found» (soft-warn, το step περνά success) → **κανένα artifact** για download παρότι το write-baseline πέτυχε· fix: `include-hidden-files: true` και στα **7** seed uploads (type-complexity/type-coverage/depcruise/bundle/coverage + round-2: knip-deps/a11y). **(2)** `type-coverage-ratchet.yml` seed/check step **χωρίς** `NODE_OPTIONS` → το type-coverage (TS compiler API) OOM στα ~4 GB default heap· fix: `--max-old-space-size=8192` (mirror των υπόλοιπων gates). Επίσης **G6 bundle** `next build` OOM στα 6144 MB → 12288 MB (ευθυγράμμιση με `docker-build.yml`, τον canonical production build· ubuntu-latest=16 GB). Seed runs που πέρασαν πριν το fix (depcruise cycles+boundaries, type-complexity) υπολογίστηκαν σωστά αλλά το artifact χάθηκε λόγω (1) → re-dispatch μετά το merge. **Round 2 (μετά το merge c39024ca):** το include-hidden-files δούλεψε (depcruise+complexity baselines κατέβηκαν & committed)· αποκαλύφθηκαν **2 ακόμη βαθύτερα bugs**: **(3)** `check-type-coverage-ratchet.js` parser regex `(\d+)/(\d+)\s+P%` δεν έπιανε το νέο type-coverage output `(N / M) P%` (παρενθέσεις) → fail-closed «no summary line» παρότι 99.40% typed· fix: `\(?…\)?` optional parens + regression test (`(1817536 / 1828437) 99.40%`). **(4)** G6 build χωρίς Firebase env → `auth/invalid-api-key` στο static page-data collection (`/api/admin/migrations/execute`)· fix: mirror του `NEXT_PUBLIC_*` block από `docker-build.yml` (browser-exposed public config, όχι secret) στο bundle build step. **Εκκρεμεί:** re-seed G5+G6 → commit τα 2 τελευταία baselines. G12 (gitleaks) χειρίζεται χωριστά ο Giorgio.
- **2026-07-08** — **ΦΑΣΗ 3 ΟΛΟΚΛΗΡΩΘΗΚΕ (G3+G9+G10+G11+G12+G15).** SSoT audit πρώτα: `dependency-cruiser`/`gitleaks`/coverage-summary reporter απόντα· `jest-axe`+`axe-core`(MPL-2.0)+`@types/jest-axe` **ήδη** devDeps (installed)· `knip.json` αγνοεί dxf-viewer **σκόπιμα**. Νέα αρχεία: `scripts/check-{coverage,depcruise,a11y-test-coverage,knip-deps}-ratchet.js`, `src/test-utils/a11y.tsx`, `.dependency-cruiser.cjs`, `.gitleaks.toml`, `.a11y-coverage-baseline.json` (seeded τοπικά, 143), `.github/workflows/{coverage,depcruise,a11y,knip-deps,gitleaks-scan}-ratchet.yml` (το gitleaks-scan χωρίς `-ratchet`), `scripts/__tests__/check-phase3-ratchets.test.js` (18 tests). Τροποποιήθηκαν: `package.json` (+`dependency-cruiser@16.10.4` MIT — **v18 απορρίφθηκε: Node≥22, CI=Node20**· +10 gate scripts +`test:phase3-ratchets`), `pnpm-lock.yaml`, `jest.config.js` (+`coverageReporters` json-summary), `.license-allowlist.json` (+`axe-core` MPL-2.0 vetted exception, Giorgio-approved), `scripts/git-hooks/pre-commit` (+CHECK 14 gitleaks soft-scan). **Δύο reality-wins αποκλίσεις από το ADR draft (N.0.1):** (1) G9/G10 = ΕΝΑ `--gate` engine, όχι 2 clone scripts (CHECK 3.28/N.18)· (2) G15 = μόνο dependency-hygiene ratchet, **ΟΧΙ** include dxf-viewer στο knip project (verified dead-code blindspot [[reference_knip_ignores_dxf_viewer]] — θα έσπαγε το commit flow). Επαληθεύτηκε: `test:phase3-ratchets` **18/18**, `jscpd:diff` clean σε 6 engines μαζί (κανένα clone), `license:check` exit 0 (114 pkgs), G11 `--check` OK (143/143). Βαριά gates (G3/G9/G10/G15) seed-άρονται via CI dispatch· G11 baseline committed. Uncommitted batch (Φ0/Φ1/Φ2/Φ3), commit Giorgio. **Εκκρεμεί seed dispatch + commit baselines από Giorgio** για τα CI-seeded gates.
- **2026-07-08** — Δημιουργία ADR. Orchestrator research (5 agents) πάνω στην υπάρχουσα υποδομή vs big players. Καταγραφή 15 gaps (G1–G15) σε 4 φάσεις. Καμία υλοποίηση ακόμη — roadmap μόνο, εκκρεμεί έγκριση Giorgio για σειρά προτεραιότητας + MPL-2.0 (axe-core) απόφαση.
- **2026-07-08** — **ΦΑΣΗ 0 υλοποιήθηκε (G1+G2+G13).** SSoT audit πρώτα: επιβεβαιώθηκε ότι `enterprise-ts-gate.js` + `.ts-error-baseline.json` (committed, 3005) υπάρχουν, `license-checker` ΑΠΩΝ από devDeps (silent-skip risk επιβεβαιωμένος), `quality-gates.yml.disabled` κάνει raw typecheck (όχι ratchet — αγνοήθηκε). Νέα αρχεία: `.github/workflows/{ts-error-gate,dependency-audit,license-audit}.yml`, `scripts/check-{dependency-audit,license}-ratchet.js`, `.pnpm-audit-baseline.json` (56 GHSA), `.license-allowlist.json`. Τροποποιήθηκαν: `package.json` (+license-checker@25.0.1 devDep, +4 scripts), `scripts/git-hooks/pre-commit` (CHECK 12: +pnpm-lock trigger, npx→pnpm exec, fail-closed). Όλα με pnpm· repo public → CI δωρεάν. N.17 τηρήθηκε (κανένα tsc τοπικά· ο ts-gate τρέχει μόνο σε CI).
- **2026-07-08** — **ΦΑΣΗ 2 ΟΛΟΚΛΗΡΩΘΗΚΕ (G5+G6+G14).** SSoT audit πρώτα: επιβεβαιώθηκε ότι `type-coverage`/`.bundle-size-baseline`/`.type-complexity` απόντα, `analyzeNextBuild()` export + `ts-error-budget.json` policy υπάρχουν για reuse. **Κοινός helper** `scripts/lib/ratchet-baseline.js` (parseArgs/loadBaseline/writeBaselineFile/**isRegression** direction-aware/**runRatchetCli**) — τα 3 gates θα ήταν structural clones (CHECK 3.28/N.18) → ΕΝΑ shared engine + per-gate descriptor+`measure()`. Νέα αρχεία: `scripts/check-{type-coverage,bundle-size,type-complexity}-ratchet.js`, `scripts/lib/ratchet-baseline.js`, `config/quality-gates/type-complexity-budget.json` (tolerance 3% governance SSoT), `.github/workflows/{type-coverage,bundle,type-complexity}-ratchet.yml` (seed-dispatch mechanism — seed=true → write baseline + upload artifact + echo summary, ΟΧΙ auto-commit· Giorgio committ-άρει το JSON), `scripts/__tests__/check-type-ratchets.test.js` (33 tests). Τροποποιήθηκαν: `package.json` (+`type-coverage@2.29.7` MIT pinned devDep, +6 gate scripts, +`test:type-ratchets`), `pnpm-lock.yaml`. Ratchet directions: G5 **UP** (typed % μόνο ↑, μηδέν tolerance), G6/G14 **DOWN** + tolerance (2%/3%). **Baselines ΔΕΝ committ-αρίστηκαν** — γεννιούνται στο πρώτο CI seed dispatch (N.17: ο agent δεν τρέχει tsc/build/type-coverage τοπικά). Επαληθεύτηκε: `test:type-ratchets` 33/33, `jscpd:diff` clean (κανένα clone στα 4 νέα scripts), `license:check` exit 0 (114 pkgs, type-coverage MIT). Τα gates παραμένουν inert (fail-closed «seed it») μέχρι ο Giorgio τρέξει το seed dispatch + committ-άρει τα baselines. Επόμενο: ΦΑΣΗ 3 (G3/G9-G12/G15 — εκκρεμεί απόφαση MPL-2.0 axe-core για G11).
- **2026-07-08** — **ΦΑΣΗ 2 HANDOFF ετοιμάστηκε (G5+G6+G14).** SSoT audit: `type-coverage`/`@typescript/analyze-trace`/`dependency-cruiser` απόντα (όλα MIT — περνούν G13)· `@next/bundle-analyzer@16.1.0` + `scripts/bundle-analyzer.js` (εξάγει `analyzeNextBuild()`) υπάρχουν· `config/quality-gates/ts-error-budget.json` = policy pattern για reuse (G14). Απόφαση Giorgio: **seeding via CI dispatch** (ο agent δεν τρέχει tsc/build τοπικά, N.17). Δεν υλοποιήθηκε κώδικας — πλήρες βήμα-βήμα brief στο `HANDOFFS/2026-07-08_ADR-598_Phase2-G5-G6-G14_type-bundle-ratchets_handoff.md` (ratchet directions, CI seed-job template, N.18 shared-helper προειδοποίηση, file list). Επόμενο session υλοποιεί με καθαρό context.
- **2026-07-08** — **ΦΑΣΗ 1 ΟΛΟΚΛΗΡΩΘΗΚΕ — G4 + G8 DONE.** SSoT audit πρώτα: επιβεβαιώθηκε ότι τα gate entries `jsx-a11y`/`security` υπάρχουν ήδη στο engine (fail-closed), το `.eslintrc.semantic.js` είναι legacy/un-wired (δεν αγγίχτηκε), κανένα plugin installed. Νέα αρχεία: `eslint/gates/jsx-a11y.mjs`, `eslint/gates/security.mjs`, `eslint/gates/_severity.mjs` (κοινός `downgradeToWarn` — SSoT, αποφεύγει clone μεταξύ των 2 gates / CHECK 3.28), `.eslint-jsx-a11y-baseline.json` (1148/415), `.eslint-security-baseline.json` (208/57). G4 = `eslint-plugin-jsx-a11y@6.10.2` (MIT), G8 = `eslint-plugin-security@4.0.1` (Apache-2.0) — και τα δύο pinned devDeps, πέρασαν το G13 license gate (114 pkgs, exit 0). G8 recommended ΜΕΙΟΝ `detect-object-injection` (big-players practice). Τροποποιήθηκαν: `package.json` (+2 pinned devDeps, +4 scripts), `pnpm-lock.yaml`, `.github/workflows/eslint-ratchet.yml` (matrix → `[complexity, jsx-a11y, security]` + baseline paths), `scripts/check-eslint-ratchet.js` (**engine bugfix**: `--config` additive σε ESLint 9 → νέο `rulePrefix` namespace-filter ώστε plugin gates να μη μετρούν ξένους κανόνες), `scripts/__tests__/check-eslint-ratchet.test.js` (+2 tests → 25). Επαληθεύτηκε: `test:eslint-ratchet` 25/25, `--check` exit 0 και για τα δύο, `license:check` exit 0. Heavy ESLint → CI μόνο (N.17).
- **2026-07-08** — **ΦΑΣΗ 1 ξεκίνησε — G7 DONE, generic engine.** SSoT απόφαση: αντί για 3 ξεχωριστά ratchet scripts (structural clones → θα έσκαγαν στο CHECK 3.28/N.18), **ΕΝΑ** engine `scripts/check-eslint-ratchet.js` με `--gate <name>` (GATES map: complexity+jsx-a11y+security· τα 2 τελευταία fail-closed μέχρι install plugin). Νέα αρχεία: `scripts/check-eslint-ratchet.js`, `eslint/gates/complexity.mjs`, `.eslint-complexity-baseline.json` (seed full-src), `.github/workflows/eslint-ratchet.yml` (matrix, μόνο `complexity` active). `package.json` +2 scripts (`eslint-gate:complexity` / `:baseline`). G7 = ESLint core rules (complexity/max-depth/max-params) → μηδέν νέο dependency. Heavy ESLint run → CI μόνο (N.17), ΟΧΙ pre-commit. Επαληθεύτηκε τοπικά: check-pass (exit 0) + regression-block (exit 1) + fatal-parse guard. G4/G8 PENDING (θέλουν pin plugin devDep → περνούν από το G13 license gate).

---

### 2026-08-25 — G2: **η επιφάνεια του `jspdf` μετρήθηκε· και τα 8 advisories είναι ΜΗ ΠΡΟΣΠΕΛΑΣΙΜΑ**

🔴 **Τρεις αριθμοί που κυκλοφορούσαν ήταν λάθος. Μετρημένοι από το ίδιο το JSON / δέντρο:**

| ισχυρισμός | πού γραφόταν | **μετρημένο** |
|---|---|---|
| «`jspdf` **4** critical» | `.claude-rules/pending-ratchet-work.md` | **2** critical + 6 high |
| «**10** καταναλωτές» | handoff 25/08 | **31** αρχεία παραγωγής (+8 tests) |
| `reason: "pre-existing **transitive** advisory"` | και στις 12 εγγραφές | το `jspdf` είναι **ΑΜΕΣΗ** εξάρτηση ⇒ ο λόγος δεν είναι απλώς κενός, είναι **ψευδής** για τα 8 |

#### Η επιφάνεια που ΧΡΗΣΙΜΟΠΟΙΟΥΜΕ, έναντι αυτής που ονομάζουν τα CVE

Μετρημένο στα **31** αρχεία παραγωγής: η χρήση είναι **αποκλειστικά ο πυρήνας σχεδίασης** —
`text` (179) · `setFontSize` (121) · `setFont` (92) · `setTextColor` (88) · `line` · `rect` ·
`addImage` (13) · `output` (10) · `GState` · `Matrix` · `addFont`/`addFileToVFS` · `splitTextToSize`.

| CVE | επιφάνεια | δική μας χρήση |
|---|---|---|
| **CVE-2025-68428** *(critical, LFI/Path Traversal)* | `loadFile` / fs σε Node | **0** — μηδέν `.loadFile(`, μηδέν `allowFsRead` |
| **CVE-2026-31938** *(critical, HTML Injection «New Window»)* | `output('dataurlnewwindow')` | **0** — μόνο `blob` (9) και `arraybuffer` (3) |
| CVE-2026-24737 · CVE-2026-25940 *(AcroForm)* | AcroForm fields | **0** |
| CVE-2026-25755 *(addJS injection)* | `addJS` | **0** |
| CVE-2026-31898 *(FreeText color)* | FreeText annotation | **0** |
| CVE-2026-24133 *(BMP DoS)* | BMP decoder | **0** — `addImage` δέχεται **PNG (12)** και **JPEG (1)** |
| CVE-2026-25535 *(GIF DoS)* | GIF dimensions | **0** |

⇒ **Αυτός είναι ΠΡΑΓΜΑΤΙΚΟΣ λόγος allowlist**, όχι σφραγίδα: απαντά και τα τρία ερωτήματα
(*γιατί δεν μας φτάνει* = μηδέν χρήση των επτά επιφανειών· *γιατί δεν αναβαθμίζουμε ΑΚΟΜΗ* =
γράφει το κοινό `pnpm-lock.yaml`, απόφαση Giorgio· *πότε ξανακοιτάμε* = με την πρώτη χρήση
AcroForm/`addJS`/`html()`/BMP-GIF ή `output` σε νέο παράθυρο).

⚠️ **Το «μη προσπελάσιμο» ΔΕΝ σημαίνει «μην αναβαθμίσεις»** — σημαίνει ότι δεν είναι **επείγον**,
άρα η αναβάθμιση γίνεται **με τους όρους μας** και όχι βιαστικά.

#### Η αναβάθμιση: **μία γραμμή, μηδέν αλλαγές κώδικα** *(ερευνημένο στην πηγή)*

`jspdf ^3.0.3` (εγκατεστημένο **3.0.4**) → **`^4.2.1`** κλείνει **και τα 8** = **67%** της allowlist.

* **4.0.0** — *«File system access is now restricted by default … There are **no other breaking
  changes**»* + κατάργηση IE. **Το μοναδικό πραγματικό breaking change, και δεν μας αγγίζει**
  (μηδέν `loadFile`).
* **4.1.0 / 4.2.0 / 4.2.1** — **κανένα** breaking change· μόνο διορθώσεις ασφαλείας.
* **Τύποι ακέραιοι** (επαληθεύτηκε στο `jspdf@4.2.1/types/index.d.ts`): `export class jsPDF` +
  `export default jsPDF` · `export interface Matrix` · `export class TilingPattern` ·
  `export class GState` — **ακριβώς** οι τέσσερις μορφές που εισάγει το repo.
* **N.5 — ΑΔΕΙΑ: MIT** ✅, και **μηδέν νέες εξαρτήσεις**: τα σύνολα v3.0.4/v4.2.1 είναι
  **ταυτόσημα** (`@babel/runtime`, `fflate`, `fast-png`), με μόνη διαφορά το **προαιρετικό**
  `dompurify` 3.2.4 → 3.3.1 — που αφορά το `.html()`, **που δεν καλούμε**.

#### Παρονομαστής πριν την αλλαγή *(ώστε το «πράσινο μετά» να σημαίνει κάτι)*

`npx jest src/services/pdf src/services/report-engine src/subapps/dxf-viewer/print
src/subapps/dxf-viewer/bim/structural/detail-sheet src/subapps/dxf-viewer/bim/schedule`
⇒ **52 σουίτες / 656 tests / 10 snapshots — όλα πράσινα στο 3.0.4** (2026-08-25).

⚠️ Τα **10 snapshots** είναι το ευαίσθητο σημείο: αν το v4 αλλάξει έστω byte στη σειριοποίηση
του PDF, θα το πουν **αυτά** και όχι ο μεταγλωττιστής. Είναι ο λόγος που ο παρονομαστής
καταγράφηκε **πριν**.

#### ⛔ Εκκρεμεί απόφαση Giorgio — γράφει το κοινό `pnpm-lock.yaml`

Δεν εκτελέστηκε καμία αλλαγή σε `package.json`/lockfile (§0 του handoff· κανόνας Giorgio).

### 2026-08-25 — G2: **allowlist 12 → 4 μετρημένοι λόγοι + 8 υπό αίρεση** *(το #3, στο μέρος του που ΔΕΝ εξαρτάται από το #2)*

🔑 **Το #3 ΔΕΝ είναι ένα πράγμα — είναι δύο**, και μόνο το ένα εξαρτάται από την απόφαση jspdf:

* **8 εγγραφές `jspdf`** — **υπό αίρεση**: αν γίνει η αναβάθμιση σε `^4.2.1`, **εξαφανίζονται**.
  Παραμένουν σκόπιμα `Seeded`· οκτώ αιτιολογήσεις για εγγραφές που ίσως δεν υπάρξουν αύριο είναι
  δουλειά για πέταμα. Η **μέτρηση** τους όμως ζει παραπάνω σε αυτό το ADR, άρα δεν χάνεται
  ό,τι κι αν αποφασιστεί.
* **4 εγγραφές** (`fast-xml-parser` ×3 · `serialize-javascript` ×1) — **μένουν ό,τι κι αν γίνει**
  ⇒ αιτιολογήθηκαν **τώρα**, με μέτρηση.

#### `fast-xml-parser` ×3 — **μη προσπελάσιμο, δομικά**

Μοναδική διαδρομή (`pnpm why -r`): `firebase-admin 12.7.0 → @google-cloud/storage 7.18.0 →
fast-xml-parser 4.5.3`. **Μηδέν** άμεση χρήση `XMLParser`/`XMLBuilder` στο `src/`. Και μέσα στο
ίδιο το `@google-cloud/storage` ο **ΜΟΝΟΣ** καταναλωτής είναι το **`transfer-manager.js`**
(multipart XML API) — ενώ εμείς καλούμε **αποκλειστικά** το JSON API (`save` 408 · `delete` 480 ·
`copy` 136 · `download` 18 · streams) και **μηδέν** `TransferManager` / `uploadManyFiles` /
`downloadManyFiles`.

✅ **Και ο δρόμος διόρθωσης είναι έτοιμος και ελεγμένος**: override `"fast-xml-parser@4": "^4.5.7"`.
Το `@google-cloud/storage` δηλώνει **`^4.4.1`** ⇒ το `^4.5.7` είναι **εντός** ⇒ **δεν σπάει
καθαρό `pnpm install`** (ο έλεγχος που το ADR-598 απαιτεί ρητά). `legacy` dist-tag = **4.5.7**,
**MIT**. Εκκρεμεί μόνο επειδή γράφει το κοινό lockfile.

#### `serialize-javascript` ×1 — **build-time, και override ΑΠΑΓΟΡΕΥΕΤΑΙ**

devDependency, μοναδική διαδρομή `copy-webpack-plugin 13.0.1`. Τρέχει στο `next.config.js:261`
αντιγράφοντας **δύο σταθερά** αρχεία `pdfjs-dist` από το `node_modules` — μηδέν είσοδος
ελεγχόμενη από επιτιθέμενο, καμία εκτέλεση σε runtime παραγωγής.

🔴 **Το override ΕΛΕΓΧΘΗΚΕ ΚΑΙ ΑΠΟΡΡΙΦΘΗΚΕ**: patched **`>=7.0.3`** ενώ το `copy-webpack-plugin`
δηλώνει **`^6.0.2`** ⇒ ένα `^7` **παραβιάζει** το δηλωμένο range και **σπάει καθαρό
`pnpm install`** — **ακριβώς** το λάθος που αυτό το ADR απέρριψε ρητά για το `tar@7`.
Ξανακοιτάμε όταν το `copy-webpack-plugin` δηλώσει `>=7.0.3`.

⚠️ Οι λόγοι είναι **ανθεκτικοί**: το `mergeAllowlistEntry` (γρ. 166) κρατά `reason`/`owner` και
ανανεώνει μόνο τα μηχανικά πεδία. Επαληθεύτηκε ότι το diff είναι **4 γραμμές, όλες `reason`** —
καμία αναμόρφωση αρχείου. Πύλη **πράσινη** μετά (12 allowlisted).

### 2026-08-25 — G2 #4: **ο χαρακτηρισμός «νεκρό jest config» ΗΤΑΝ ΛΑΘΟΣ· το εύρημα είναι ΜΕΓΑΛΥΤΕΡΟ**

🔴 **Μετρήθηκε πριν διαγραφεί οτιδήποτε — και καλά που μετρήθηκε.**
Το `src/subapps/dxf-viewer/jest.config.ts` όντως **δεν το τρέχει καμία πύλη** (ούτε npm script,
ούτε workflow, ούτε ένα από τα 5 configs του CHECK 3.47). Αλλά «δεν το τρέχει **πύλη**» **δεν
είναι** «δεν το τρέχει **κανείς**»: **δύο handoffs** (2026-07-29 · 2026-07-30, εκστρατεία
pan-lag) το ορίζουν ρητά ως **χειροκίνητη εντολή πριν το «done»**:
`npx jest --config src/subapps/dxf-viewer/jest.config.ts <scope>`.

**Και δουλεύει.** Εκτελέστηκε το ίδιο αρχείο test και με τα δύο configs: **40/40 και στα δύο,
ταυτόσημα.** ⇒ **ΔΕΝ διαγράφεται.** Είναι thin extension της ρίζας (ADR-552, 29/06) και συμφωνεί.

#### 🔴 Το πραγματικό εύρημα: **δεύτερο manifest εφαρμογής, σε απόκλιση ολόκληρης major**

Το `src/subapps/dxf-viewer/package.json` **δεν** είναι βοηθητικό αρχείο — είναι **κανονικό pnpm
workspace package** (το `pnpm-workspace.yaml` περιλαμβάνει `src/subapps/*`), με **9 dependencies,
30 devDependencies και 46 npm scripts**. Και έχει **αποκλίνει**:

| πακέτο | ρίζα | subapp |
|---|---|---|
| `next` | **15.5.22** | **^14.2.32** |
| `react` / `react-dom` | **^19.2.1** | **^18.3.1** |
| `jest` | **^30.2.0** | **^29.7.0** |
| `jsdom` | **^27.0.0** | **^24.1.0** |
| `ts-jest` · `@napi-rs/canvas` · `@playwright/test` | νεότερα | παλαιότερα |

⇒ Το `jsdom@24.1.3` **δεν είναι απλώς «νεκρή devDependency»** — είναι **τρίτο** αντίγραφο του
jsdom στο δέντρο (ρίζα **27.3.0** · `jest-environment-jsdom` **26.1.0** · subapp **24.1.3**), και
ήταν η **δεύτερη διαδρομή** προς το ευάλωτο `tar` που έμεινε αόρατη επειδή **το `pnpm why` από τη
ρίζα δεν διασχίζει workspaces** — γι' αυτό **πάντα `pnpm why -r`**.

⚠️ Τα **46 scripts** είναι αντιγραμμένα από τη ρίζα και δείχνουν σε `scripts/seedUnits.ts`,
`scripts/generate-i18n-types.js` κ.λπ. — μονοπάτια που **δεν υπάρχουν** στο subapp.

🔶 **ΑΝΟΙΧΤΟ — απόφαση Giorgio, ΟΧΙ πράξη πράκτορα**: το ερώτημα δεν είναι «να σβήσω ένα αρχείο;»
αλλά «**πρέπει το dxf-viewer να είναι workspace package;**». Και οι δύο απαντήσεις γράφουν το
κοινό `pnpm-lock.yaml`. **Καμία αλλαγή δεν έγινε.**

#### ✅ Boy Scout που ΕΓΙΝΕ (μηδέν επίδραση σε lockfile)

`next.config.js` — αφαιρέθηκε το **`@mapbox/node-pre-gyp`** από το `serverExternalPackages`:
επαληθεύτηκε ότι **δεν υπάρχει** στο `node_modules` (έφυγε με το node-canvas, `19fbc2cc`).
Ακίνδυνη αλλά **ψευδής** εγγραφή. Το config επαληθεύτηκε ότι φορτώνει κανονικά.

### 2026-08-25 — G2: **ΕΚΤΕΛΕΣΤΗΚΕ — allowlist 12 → 1**, και το κρυμμένο εύρημα που παραλίγο να φτάσει στην παραγωγή

| | πριν | μετά |
|---|---|---|
| advisories σε allowlist | **12** (2 critical + 10 high) | **1** (high) |
| `jspdf` | 3.0.4 | **4.2.1** ⇒ −8 |
| `fast-xml-parser` | 4.5.3 | **4.5.7** (override) ⇒ −3 |
| εγγραφές με **μετρημένο** λόγο | 0 | **1/1 — καμία «Seeded»** |

Ο μηχανισμός `mergeAllowlistEntry` δούλεψε ακριβώς όπως σχεδιάστηκε: *διατηρήθηκαν 1 · seeded 0 ·
κλαδεύτηκαν 11*.

#### 🔴 ΤΟ ΕΥΡΗΜΑ: `jspdf-autotable` δήλωνε ρητά ότι **ΔΕΝ** υποστηρίζει jspdf 4

Το `pnpm install` το ανέφερε ως **απλή προειδοποίηση** — `unmet peer jspdf@"^2 || ^3": found 4.2.1`
— επειδή το `.npmrc` έχει **`strict-peer-dependencies=false`**. Δηλαδή **πέρασε αθόρυβα**.

🔴 **Και ΚΑΜΙΑ από τις 52 σουίτες / 656 tests δεν θα το έβλεπε ΠΟΤΕ**, γιατί **όλες κάνουν mock**:
`builder-pdf-exporter.test.ts` κάνει `jest.mock('jspdf')` **ΚΑΙ** `jest.mock('jspdf-autotable')`·
τα `pdf-assembler.test.ts` και `detail-pdf-renderer.test.ts` κάνουν `jest.mock('jspdf')`.
⇒ **Ο παρονομαστής για «δουλεύει η βιβλιοθήκη;» ήταν ΜΗΔΕΝ.** Τα 656 πράσινα ήταν αληθινά και
**άσχετα**: ένα mock αποδεικνύει ότι *ο δικός μας κώδικας καλεί σωστά*, **ποτέ** ότι *η
βιβλιοθήκη απαντά*. Σε αναβάθμιση **major** το δεύτερο **είναι** το ερώτημα.

Θεραπεία: `jspdf-autotable ^5.0.2 → ^5.0.8`, που δηλώνει **`"^2 || ^3 || ^4"`**. **MIT** (N.5).
Μετά τη διόρθωση η προειδοποίηση **εξαφανίστηκε** (μένει μόνο η προϋπάρχουσα, άσχετη, του `zod`).

#### ✅ Η άγκυρα που έλειπε: `src/services/pdf/__tests__/jspdf-runtime-parity.test.ts`

**8 tests, `@jest-environment node`, ΜΗΔΕΝ mocks** — ασκεί το **πραγματικό** jspdf στις μορφές
κλήσης του κώδικα παραγωγής: πυρήνας σχεδίασης · `getTextWidth`/`splitTextToSize` ·
`pdf.GState({…})` · **`addFileToVFS`+`addFont(Identity-H)`** (η διαδρομή ελληνικών του
`greek-font-loader`) · `addImage('PNG')` · **`autoTable` που ΖΩΓΡΑΦΙΖΕΙ** · έγκυρη έξοδος PDF ·
**το peer συμβόλαιο**.

⚠️ **Ο έλεγχος του autoTable απαιτεί ότι το `finalY` ΠΡΟΧΩΡΗΣΕ** — είναι ο μόνος τρόπος να
ξεχωρίσεις «έτρεξε χωρίς να πετάξει» από «ζωγράφισε».
⚠️ **Ο parser του peer range είναι FAIL-CLOSED**: καταλαβαίνει διάζευξη caret ranges και **ΠΕΤΑ**
σε ό,τι άλλο. **ΜΗΝ** τον κάνεις ανεκτικό και **ΜΗΝ** τον αντικαταστήσεις με `require('semver')`:
το `semver` **δεν είναι δηλωμένη εξάρτηση** (το `require.resolve` από τη ρίζα **αποτυγχάνει** —
λύνεται μόνο επειδή το κουβαλά το jest) και η άδειά του είναι **ISC**, εκτός της λίστας του N.5.

**Μεταλλάξεις 2/2 κόκκινες** (Μ0 πράσινο πριν ΚΑΙ μετά), στις **ΕΙΣΟΔΟΥΣ**:
Μ1 `peer → "^2 || ^3"` ⇒ **κόκκινο** (θα είχε πιάσει το πραγματικό πρόβλημα) ·
Μ2 `peer → ">=2"` ⇒ **πετά** αντί να περάσει.
⚠️ Η πρώτη απόπειρα μετάλλαξης **δεν άλλαξε τίποτα** (χάθηκε το path στο escaping του shell) και
τα «8 passed» θα διαβάζονταν ως απόδειξη — γι' αυτό ο μεταλλάκτης **ΟΥΡΛΙΑΖΕΙ** πλέον αν η τιμή
δεν άλλαξε.

⚠️ Η πρώτη γραφή της άγκυρας έγραφε `new jsPDF.GState(...)` και **έσκασε** — λάθος **του test**,
όχι breaking change: ο κώδικας παραγωγής γράφει `pdf.GState({…})`, **μέθοδο στιγμιοτύπου**.
*Άγκυρα που επινοεί δική της μορφή κλήσης καταγγέλλει τη βιβλιοθήκη για κάτι που κανείς δεν κάνει.*

#### Επαλήθευση

* **52 σουίτες / 656 tests / 10 snapshots** — πράσινα **πριν (3.0.4) και μετά (4.2.1)**, **μηδέν
  μετατόπιση snapshot**.
* **201 σουίτες / 3421 tests** σε ολόκληρο το `src/services` — πράσινα.
* Η νέα άγκυρα: **8/8**, PDF **89.051 bytes**, έγκυρη κεφαλίδα `%PDF-` και `%%EOF`.
* `@napi-rs/canvas` **devDependencies → dependencies** (το καλεί server-only κώδικας παραγωγής).

### 2026-08-25 — G2 #4 (συνέχεια): **το subapp manifest μετρήθηκε ΠΛΗΡΩΣ — δύο μηχανές, δύο απαντήσεις**

**Μετρημένο, όχι υποτεθειμένο** (`require.resolve` από τον φάκελο του subapp vs τη ρίζα):

| πακέτο | δηλώνει το subapp | **λύνεται όντως από subapp** | ρίζα | |
|---|---|---|---|---|
| `react` | ^18.3.1 | **19.2.1** | 19.2.1 | δήλωση **αγνοείται** |
| `next` | ^14.2.32 | **15.5.22** | 15.5.22 | δήλωση **αγνοείται** |
| `firebase` | ^12.2.1 | 12.7.0 | 12.7.0 | δήλωση **αγνοείται** |
| 🔴 `jsdom` | ^24.1.0 | **24.1.3** | **27.3.0** | **ΑΛΛΗ major** |
| 🔴 `jest` | ^29.7.0 | **29.7.0** | **30.2.0** | **ΑΛΛΗ major** |

🔑 **Το manifest είναι ΔΙΑΚΟΣΜΗΤΙΚΟ για τα τρία πρώτα** (ο κατάλογος του `pnpm-workspace.yaml` +
`dedupe-peer-dependents` δίνουν την έκδοση της ρίζας) **και ΠΡΑΓΜΑΤΙΚΟ για τα δύο τελευταία**.
Και το ίδιο manifest δηλώνει script **`"test": "jest"`** ⇒ όποιος τρέξει tests **από μέσα** τον
φάκελο παίρνει **jest 29 + jsdom 24**, δηλαδή **άλλη μηχανή από το CI**. Είναι το σχήμα του
**ADR-749** («δύο μηχανές, δύο αριθμοί») σε επίπεδο **εργαλείου δοκιμών**, και εξηγεί γιατί το
`jsdom@24.1.3` ήταν η **δεύτερη, αόρατη** διαδρομή προς το ευάλωτο `tar`.

#### Η ανωμαλία έχει πληθυσμό **1 στα 5**

| subapp | workspace package; |
|---|---|
| `accounting` · `geo-canvas` · `osm-building-snap` · `procurement` | **όχι** — απλοί φάκελοι, δουλεύουν κανονικά |
| **`dxf-viewer`** | **ΝΑΙ** — το μόνο |

Και **κανείς δεν το εισάγει ως πακέτο**: μηδέν αναφορές στο `nextn-dxf-viewer` σε ολόκληρο το
δέντρο. Έχει δικό του `node_modules` (**34 πακέτα / 328K**) που δεν εξυπηρετεί κανέναν
καταναλωτή.

#### 🔶 ΠΡΟΤΑΣΗ (εκκρεμεί εκτέλεση) — ευθυγράμμιση με τα τέσσερα αδέλφια του

Αφαίρεση του `src/subapps/dxf-viewer/package.json` ⇒ το subapp γίνεται απλός φάκελος όπως τα
άλλα τέσσερα· εξαφανίζονται τα **δύο** αποκλίνοντα εργαλεία (`jest 29`, `jsdom 24`) και τα **46
scripts** που δείχνουν σε ανύπαρκτα μονοπάτια.

⚠️ **ΠΡΟΫΠΟΘΕΣΕΙΣ ΠΟΥ ΕΧΟΥΝ ΗΔΗ ΕΠΑΛΗΘΕΥΤΕΙ**: το `jest.config.ts` του subapp **δουλεύει μέσω
του jest της ρίζας** (μετρημένο: 40/40 ταυτόσημα με τη διαμέριση) ⇒ **δεν εξαρτάται** από το
manifest· κανείς δεν εισάγει το πακέτο· react/next/firebase **ήδη** λύνονται από τη ρίζα.
⚠️ **ΔΕΝ ΕΚΤΕΛΕΣΤΗΚΕ**: γράφει το κοινό `pnpm-lock.yaml` και είναι **απόφαση αρχιτεκτονικής**.
⚠️ **ΜΗΝ διαγράψεις το `jest.config.ts`** — είναι τεκμηριωμένο χειροκίνητο εργαλείο (δύο handoffs)
και **δουλεύει**.


### 2026-08-25 — G2 #4 **ΕΚΛΕΙΣΕ**: η πολιτική μίας έκδοσης έγινε πύλη → **ADR-800 / CHECK 3.65**

Το ερώτημα που άφηνε ανοιχτό το §G2 #4 («το subapp τρέχει άλλη μηχανή δοκιμών από το CI»)
απαντήθηκε — **και τρία από τα δεδομένα του ήταν λάθος, ανατράπηκαν με μέτρηση**:

* **Το manifest δεν είναι διακοσμητικό, είναι ΦΕΡΟΝ**: `polygon-clipping` (**21 αρχεία**),
  `@formulajs/formulajs` (2), `fast-check` (1) υπάρχουν **μόνο** χάρη σ' αυτό. Η διαγραφή που
  προτεινόταν θα έσπαγε **και το build και τη σουίτα της ρίζας** (το `coord.prop.test.ts` είναι
  μέσα στα 3.403 tests της).
* **Αποκλίνουν 5 πακέτα, όχι 2**: + `@types/jest` (29↔30) · `lucide-react` (0.542↔0.562, **runtime
  UI**) · `pixelmatch` (5↔7).
* **Ο κατάλογος (`catalog:`) δεν ήταν «μισοεφαρμοσμένος» — ήταν μηδέν-εφαρμοσμένος ΚΑΙ λάθος**:
  **0** αναφορές `"catalog:"`, **6/12** τιμές λανθασμένες, καμία ενότητα `catalogs:` στο lockfile,
  και το `catalogMode: strict` απαιτεί **pnpm ≥10.12.1** ενώ το repo δεσμεύεται σε **9.14.0**.

**Η απόφαση (ADR-800): ένα manifest δηλώνει ό,τι ΚΑΤΕΧΕΙ, ποτέ ό,τι ΔΑΝΕΙΖΕΤΑΙ.** Το subapp πάει
από **46 εξαρτήσεις + 46 scripts** σε **3 + 0**· η απόκλιση γίνεται **μη εκφράσιμη**. Το
`jest.config.ts` **παρέμεινε** (τεκμηριωμένο χειροκίνητο εργαλείο) και η γνώση του «πώς το
τρέχεις» μετακόμισε στην κεφαλίδα του. Νέα πύλη **CHECK 3.65**, ⛔ zero-tolerance, καμία baseline·
**28 άγκυρες, 14/14 μεταλλάξεις κόκκινες**· μητρώο CI **34** πυλών **αμετάβλητο**.


### 2026-09-16 — G6: **το Δ1 (`sharp`) ΠΑΡΑΜΕΝΕΙ ΑΝΑΠΑΝΤΗΤΟ, και γράφεται ΓΙΑΤΙ**

Η Φ3 του **ADR-863** πρόσθεσε τη δημόσια σελίδα `/open-source`. Το ερώτημα *«φτάνει το `sharp`
στον browser;»* — από το οποίο εξαρτάται αν η **εξαίρεση LGPL** του `.license-policy.json`
ισχύει, αφού στηρίζεται **ρητά** στον όρο *«server-side: τα bytes δεν διανέμονται»* — **δεν
απαντήθηκε**, και η αιτία είναι **δομική, όχι παράλειψη**:

* η απάντηση απαιτεί **webpack stats πραγματικού build** (`THIRD_PARTY_STATS=true`), δηλαδή
  `next build` με **12 GB heap** ⇒ **N.17**, συμβολαιακά CI·
* το `workflow_dispatch` της σποράς τρέχει **μόνο πάνω στο `main`** ⇒ απαιτεί **πρώτα**
  commit + push του Giorgio.

Όσο το `.third-party-surfaces.json` έχει **`measured: false`**, και τα **1.071** πακέτα είναι
`surface-unknown` (**5** με ρητό ισχυρισμό `server`). **Και αυτό ΔΕΝ κρύβεται**: το Κ4 της πύλης
είναι αδρανές **δηλωμένα**, εκπέμπει `::warning` στο PR, και η **ίδια η σελίδα** λέει στον
επισκέπτη ότι η μέτρηση εκκρεμεί αντί να δείξει «0 διανέμονται» — η διαφορά ανάμεσα σε **άγνοια**
και σε **απαλλαγή**, που είναι ολόκληρη.

**Βήματα για να απαντηθεί** (Giorgio): commit + push → Actions → *T2 📦 Bundle-Size Ratchet* →
**Run workflow** με `seed=true` → artifact `third-party-surfaces` → αντικατάσταση του αρχείου στη
ρίζα → `npm run third-party-notices:generate` + `:check`. Αν το build **διαψεύσει** τον ισχυρισμό,
αυτό **είναι το εύρημα** (⛔ `surface-drift`), όχι σφάλμα.

⚠️ **Δηλωμένο όριο της Φ3**: το `index.json` **δεν** μετριέται από τη ratchet μεγέθους — ο
`analyzeNextBuild` διαβάζει **μόνο** `.next/static`, και το αρχείο ζει στο `public/`. Είναι
**απόφαση**: 67.885 bytes στο route chunk θα έκαιγαν **7,6%** του περιθωρίου των 897.358 για
σελίδα που ανοίγει σπάνια. Το τίμημα είναι ότι η αύξησή του **δεν** κοκκινίζει εδώ — το φυλά το
Κ1 του **CHECK 3.84** (αποτύπωμα), όχι το μέγεθος.

### 2026-09-21 — G11: **ΠΡΑΣΙΝΟ ΞΑΝΑ — 19 components με axe σε κάθε ορατή κατάσταση, 4 πραγματικά ελαττώματα, και ο ανιχνευτής βλέπει πλέον `@/`**

Το *T3 ♿ A11y Test-Coverage Ratchet* ήταν κόκκινο από **2026-07-17** (πρώτο fail `b8c225b2`).
**Πραγματική παλινδρόμηση, όχι μπαγιάτικη baseline**: 19 components μπήκαν στο `src/components/ui`
μετά τη baseline (143, 2026-07-08) χωρίς κανένα test που να τρέχει axe. ⛔ **Καμία** επανασπορά
(`--write-baseline`) — ο ratchet πράσινισε επειδή **πληρώθηκε** το χρέος.

**Πέντε αρχεία axe, ανά φάκελο — όχι 19** · όλα μέσω `@/test-utils/a11y`:

| Αρχείο | Components | Καταστάσεις (όχι μόνο mount) |
|---|---|---|
| `ui/__tests__/form-controls.a11y.test.tsx` | `hinted-field` · `date-picker-field` · `enum-select` · `filter-chip` · `InfoLabel` · `searchable-combobox-add-new` | σφάλμα/disabled/readOnly/κενή υπόδειξη · ημερολόγιο **ανοιχτό** · λίστα **ανοιχτή** · επεξήγηση **ανοιχτή με Tab** · «νέο» σε πληκτρολόγηση |
| `ui/__tests__/surfaces.a11y.test.tsx` | `auth-card-section` · `surface-context` | outline `h1→h2→h3→h4` και κόψιμο στο `h6` με **ενεργό `heading-order`** |
| `ui/chart-card/__tests__/chart-card.a11y.test.tsx` | τα 8 του κελύφους | πίνακας δεδομένων **ανοιχτός** · επεξήγηση κεφαλίδας ανοιχτή · κενά δεδομένα · μία σειρά · χρώμα ανά κατηγορία · tooltip recharts · `ChartPlot` εμφωλευμένο (`h4`) · φόρμα σε **pending** |
| `ui/floating/__tests__/floating.a11y.test.tsx` | `AnchoredPopover` · `FloatingPanelResizeHandles` | κλειστό · **ανοιχτό σε portal** · ρόλος μενού · 8 λαβές χωρίς στάση Tab |
| `ui/numeric-field/__tests__/numeric-field.a11y.test.tsx` | `NumericField` | ετικέτα-λαβή · `aria-label` · **κενό** (χωρίς `aria-valuenow`) · όρια · disabled · σφάλμα |

**Διορθώθηκε το component, ποτέ το test** — δύο από το axe, δύο που το axe **δομικά δεν βλέπει**:

1. 🔴 **`date-picker-field`** — το ανοιχτό ημερολόγιο ήταν `role="dialog"` **χωρίς όνομα** (axe
   `aria-dialog-name`). Όνομα `common:a11y.chooseDate` στο `PopoverContent` (πρότυπο MUI DatePicker).
2. 🔴 **`AnchoredPopover`** — ο καταναλωτής (`TableBorderDialogColor`) λέει `aria-haspopup="dialog"`
   και το αναδυόμενο δεν ήταν διάλογος ούτε είχε όνομα. Τώρα `role="dialog"` από προεπιλογή (όπως
   Radix `PopoverContent` / floating-ui `useRole`) και **ο τύπος απαιτεί** ακριβώς ένα από
   `aria-label` / `aria-labelledby` (`never` ⇒ «κανένα» και «και τα δύο» δεν μεταγλωττίζονται).
   Ο καταναλωτής ονομάζεται από την **ίδια** ετικέτα «Χρώμα:» (`labelId`).
3. 🔴 **`InfoLabel`** (το axe δεν το πιάνει) — και τα δύο ερεθίσματα ήταν **μη εστιάσιμα** (`<svg>`
   και `<span>`), άρα **καμία** επεξήγηση δεν έφτανε σε πληκτρολόγιο ή αναγνώστη οθόνης (WCAG
   2.1.1 / 4.1.2), σε 17 οθόνες. Πλέον `<button>`: εικονίδιο κατά **Fluent `InfoLabel`**
   (`aria-labelledby="ετικέτα κουμπί"` ⇒ «Επιτόκιο, Περισσότερες πληροφορίες», στόχος 24px, WCAG
   2.5.8)· υπογραμμισμένος όρος κατά **Carbon `DefinitionTooltip`**. Νέο `common:a11y.moreInfo`.
4. 🔴 **`searchable-combobox-add-new`** (το axe δεν το πιάνει) — η ενέργεια ζούσε στο `mousedown`·
   Enter/Space σε εστιασμένο κουμπί παράγουν `click`, άρα η υποβολή ήταν **νεκρή για το
   πληκτρολόγιο**. Πλέον `mousedown` = μόνο κράτημα εστίασης, `click` = ενέργεια (σχήμα cmdk /
   Radix). Και το hardcoded **«OK»** (N.11) → `common:buttons.add`· το πεδίο ονομάζεται από την
   ενέργεια που το άνοιξε, όχι από το placeholder της αναζήτησης.

**Ο ανιχνευτής — το τυφλό σημείο κρίθηκε και διορθώθηκε, με tests.** Το ταίριασμα γινόταν με το
**όνομα αρχείου** των **σχετικών** imports, και έσφαλλε **προς δύο κατευθύνσεις**: **(α)** τυφλό σε
κάθε `@/components/ui/X` — την κανονική γραφή του έργου· **(β)** υπερ-μέτρηση: test που κάνει
import το `./Button` στον φάκελο Α «κάλυπτε» **κάθε** `Button.tsx`. Επιπλέον σάρωνε tests **μόνο
μέσα στις ρίζες components**. Τώρα κάθε import **επιλύεται σε μονοπάτι** (σχετικό · `@/` = `src/` ·
barrel ⇒ το αρχείο από το οποίο ο barrel κάνει **ονομαστικό** re-export· το `export *` δεν
ονομάζει τίποτα, άρα δεν αποδεικνύει τίποτα) και τα tests σαρώνονται σε **όλο** το `src/`
(`A11Y_TEST_ROOTS`). Μετρημένο πριν την αλλαγή: **ίδιο σύνολο** (19 νέα, 0 ψευδείς απώλειες).
Το `a11y-ratchet.yml` τρέχει πλέον και σε αλλαγή οποιουδήποτε `src/**/*.test.ts(x)`.

**SSoT του helper**: το `expectNoA11yViolations` κλείνει τον κανόνα **σελίδας** `region` (ένα
component δεν έχει landmarks — ίδια στάση με το Storybook a11y addon), με γραπτό λόγο, **μία**
φορά· και εξάγει `HEADING_OUTLINE_RULES` για το `heading-order`, αντί για σταθερά ανά test.

**Αποδείξεις**: `--check` ✅ *«no new uncovered component (139/143) (−4 paid down)»* — τα 4 είναι
το `chart.tsx` (δεν υπάρχει πια) και `label` / `table` / `tooltip`, που τα νέα tests **αποδίδουν
και σαρώνουν** (το tooltip και ανοιχτό). **Δεν κλειδώθηκαν** — reseed μόνο με εντολή Giorgio.
Jest **335/335** (νέα + όλα τα υπάρχοντα των αγγιγμένων αρχείων, μαζί τα 2 του
`table-format-toolbar`). **Μεταλλάξεις 7/7 κόκκινες**: σβήσιμο του axe test του chart-card ⇒
ratchet FAIL με τα 8 · κλάδος `@/` του ανιχνευτή · `<button>`→`<span>` στον όρο · υποβολή εκτός
`click` · όνομα διαλόγου ημερολογίου · `role` του `AnchoredPopover` · `region` ξανά ανοιχτό.

**Boy Scout**: το `check-phase3-ratchets.test.js` ήταν **κόκκινο** (2 tests G9/G10) από το
`694d7fb6` (12/09), που πρόσθεσε `identities` στο `summarize` χωρίς να ενημερώσει το test.
Διορθώθηκε με **ουσία**: ο ίδιος κύκλος αναφερόμενος από δύο μέλη = 2 μετρήσεις, **1** ταυτότητα.

⚠️ **Ανοιχτά, δηλωμένα**: (1) το «Προσθήκη νέου» του `searchable-combobox` είναι κουμπί **έξω από
το listbox** — μέσα σε portal, άρα **απρόσιτο με Tab** από το πεδίο αναζήτησης. Οι μεγάλοι (MUI
Autocomplete `freeSolo`, react-select *Create*) το βάζουν ως **επιλογή** στη λίστα, πλοηγήσιμη με
βελάκια — αλλαγή στο `searchable-combobox.tsx`, εκτός αυτού του βήματος. Το ίδιο αρχείο έχει
ακόμη hardcoded προεπιλογές (`'No results found'`, `'+ Προσθήκη νέου'`). (2) Άλλα `PopoverContent`
της εφαρμογής μπορεί να είναι ανώνυμοι διάλογοι — το ερώτημα δεν σαρώθηκε πέρα από τα 19.

### 2026-09-21 (β) — G11: η «Προσθήκη νέου» του combobox έγινε **επιλογή**, και ο ίδιος ο `searchable-combobox.tsx` καλύφθηκε

Συνέχεια του παραπάνω. Το ελάττωμα #4 (`searchable-combobox-add-new`) είχε διορθωθεί **μισό**: το
κουμπί δούλευε πλέον με Enter, αλλά ήταν **έξω** από το listbox, άρα το πληκτρολόγιο **δεν έφτανε
ποτέ εκεί** από το πεδίο αναζήτησης. Το αρχείο **διαγράφηκε**: η δημιουργία είναι πλέον το
τελευταίο `role="option"` (react-select *Creatable* / MUI `freeSolo`), και η απόδοση της λίστας
βγήκε στο νέο leaf `searchable-combobox-listbox.tsx`. Λεπτομέρειες: **ADR-841 §7 Α19.4δ**.

Η πρώτη σάρωση axe του **ανοιχτού** combobox βρήκε **τρία** ελαττώματα στο component, και
διορθώθηκαν εκεί, όχι στο test:

1. `aria-dialog-name`: το `PopoverContent` ήταν ανώνυμος `dialog` → `role="presentation"`
   (το popup είναι το listbox).
2. `aria-required-attr`: `aria-expanded` χωρίς `aria-controls` σε κενό κατάλογο →
   `expanded = open && listboxRendered`, και το μήνυμα κενού γίνεται `role="status"`.
3. Το combobox **δεν ονομαζόταν** (χωρίς `id`, `aria-label`, `aria-labelledby`) → δέχεται πλέον
   και τα τρία.

| | Πριν | Τώρα |
|---|---|---|
| G11 `--check` | 139/143 (−4) | **138/143 (−5)** — βγήκε ο `searchable-combobox.tsx` |
| Μεταλλάξεις | — | **7/7** κόκκινες |

⛔ **Καμία επανασπορά** — τα −5 **δεν** κλειδώθηκαν (μόνο με εντολή Giorgio).

➡️ Το Δ (ανώνυμα `PopoverContent`) **έκλεισε** στο (γ) παρακάτω.

### 2026-09-21 (γ) — G11 · Δ: **κανένα αναδυόμενο δεν μένει ανώνυμος διάλογος**, λυμένο στο SSoT `popover.tsx`

**Μέτρηση πρώτα**: 29 `PopoverContent` στο `src/`, **28 ανώνυμα σε 27 αρχεία / 12 τομείς** (τα 11
στο dxf-viewer). Μόνο το `date-picker-field` είχε όνομα, και αυτό από το πρωί. Αιτία: το Radix δίνει
σε **κάθε** `Popover.Content` `role="dialog"` και **κανένα** όνομα (axe `aria-dialog-name`).

**Έρευνα, στον κώδικα των μεγάλων:**

| Πρότυπο | Τι κάνει | Εδώ |
|---|---|---|
| React Aria `DialogTrigger` | `triggerProps.id = useId()` · `overlayProps['aria-labelledby'] = triggerProps.id` | ✅ **προεπιλογή**: ο διάλογος ονομάζεται από το trigger |
| Fluent v9 `PopoverSurface` | `role: trapFocus ? 'dialog' : 'group'` | ✅ `role="presentation"` όταν το popup είναι **listbox** |
| ARIA APG | διάλογος **πρέπει** να έχει όνομα | ✅ ρητό όνομα κερδίζει· χωρίς trigger ⇒ υποχρεωτικό |

**Γιατί ΟΧΙ «υποχρεωτικό όνομα από τον τύπο» (το αρχικό σχέδιο)**: 24 από τα 28 έχουν `PopoverTrigger`,
του οποίου το όνομα **είναι** το σωστό όνομα του διαλόγου («Φίλτρα» ανοίγει «Φίλτρα»). Ο τύπος θα
ανάγκαζε 24 αρχεία να **ξαναγράψουν** ένα όνομα που υπάρχει ήδη, σε δεύτερο σημείο που μπορεί να
**αποκλίνει**. Το React Aria το λύνει **χωρίς** γραμμή στον καταναλωτή, και έτσι το λύνουμε κι εμείς.

**Η λύση** (`src/components/ui/popover.tsx`):

1. `Popover` = Radix `Root` + context ονομασίας. Το `PopoverTrigger` καταχωρεί το `id` που **διαβάζει
   από το DOM**: με `asChild` το Slot αφήνει το `id` του **παιδιού** να κερδίσει, και ένα
   `aria-labelledby` προς το δικό μας θα έδειχνε σε στοιχείο που δεν υπάρχει.
2. `PopoverContent`: ο **τύπος** δέχεται **ένα** από `aria-label` / `aria-labelledby` (`never` για
   το άλλο), ή `role="presentation"`, οπότε το όνομα **απαγορεύεται**. Το `role="menu"` **δεν**
   προσφέρεται: υπόσχεται βελάκια (APG Menu) που το Popover δεν δίνει, άρα τα μενού πάνε στο `DropdownMenu`.
3. `usePopoverContentNaming()`: **η μία απάντηση**, εξαγόμενη για όποιον αποδίδει ωμό
   `PopoverPrimitive.Content` (το `multi-combobox`, χωρίς Portal, που κράτησε τον δικό του Escape owner).

**Τα 4 αρχεία χωρίς trigger**, όπου κανένα runtime δεν μπορεί να μαντέψει όνομα:
`TaskDetailPanel` → `common:a11y.chooseDate` · `TimePickerPopover` → **νέο** `common:a11y.chooseTime`
(στα δύο, και το κουμπί-εικονίδιο πήρε όνομα) · `picker-popover-shell` → `role="presentation"` (host
listbox, όπως ο `searchable-combobox`) · `RulerCornerBox` → «Μενού κλίμακας». Το τελευταίο έχει και
`menuitem` **χωρίς** `menu`: καταγράφηκε στο `pending-ratchet-work`, μετάβαση σε `DropdownMenu`.

**Η φρουρά** (`ui/__tests__/popover-naming.test.ts`, AST του TypeScript σε **όλο** το `src/`):
**Κ1**: `<PopoverContent>` σε αρχείο χωρίς `<PopoverTrigger>` δηλώνει όνομα ή `role`. **Κ2**: το ωμό
`@radix-ui/react-popover` δεν αποδίδει `Root`/`Trigger` (θα έσπαγε το context) και ζητά το όνομα από
το hook. Fixtures αποδεικνύουν ότι κάθε κανόνας **πιάνει**. ⚠️ Δηλωμένο όριο: ο Κ1 κρίνει ανά αρχείο
⇒ trigger σε **άλλο** αρχείο = ψευδώς θετικό, με θεραπεία ένα ρητό όνομα. Ψευδώς αρνητικό δεν γίνεται.

| Απόδειξη | |
|---|---|
| `popover.a11y.test.tsx` | όνομα από trigger · ρητό κερδίζει · `asChild` με ξένο `id` · `presentation` · anchor ανώνυμο (η απόδειξη ότι χρειάζεται ο Κ1) · `multi-combobox` ανοιχτό |
| Μεταλλάξεις | **5/5** κόκκινες (όνομα από trigger · id από DOM · presentation · TimePicker · hook στο multi-combobox) |
| Παλινδρόμηση | **265/265** σε 17 σουίτες καταναλωτών · `radix-escape-ownership` 11/11 |
| G11 `--check` | **135/143 (−8)** — χωρίς reseed |

🔴 **Ανοιχτό, στο `pending-ratchet-work`**: ~17 καταναλωτές του `SearchableCombobox` δεν του δίνουν
όνομα. Το SSoT το δέχεται πλέον, αλλά αυτοί δεν το περνούν ακόμα. Πρόταση: υποχρεωτικό από τον τύπο.

### 2026-09-21 (δ) — G11: **κανένα `SearchableCombobox` χωρίς όνομα** — ο τύπος το απαιτεί, το DOM το επαληθεύει

**Μέτρηση πρώτα**: 18 αρχεία / ~27 σημεία / 6 τομείς αποδίδαν `role="combobox"` **χωρίς όνομα**, και
δύο ορατές ετικέτες έδειχναν με `htmlFor` σε `id` που **δεν αποδιδόταν ποτέ** (`fwa-vendor`,
`customerTaxOffice`).

| Πρότυπο | Τι κάνει | Εδώ |
|---|---|---|
| React Aria `useLabel` | `label` ή `aria-label`/`-labelledby`, αλλιώς **runtime** προειδοποίηση | ✅ και καλύτερα: **σφάλμα μεταγλώττισης** |
| Fluent `Field` / MUI `InputLabel` | η ετικέτα δείχνει στο `id` του control | ✅ `id` + `<Label htmlFor>` είναι ο προτιμώμενος δρόμος |
| — (κανείς τους) | ελέγχει ότι το `id` **έχει** ετικέτα | ✅ **φύλακας εκτέλεσης** στο πραγματικό DOM |

**Η λύση — τρία εργαλεία για τρεις ερωτήσεις:**
1. **«Δήλωσε όνομα;» → ο τύπος.** Νέο SSoT `src/lib/a11y/accessible-name.ts`: `ExplicitAccessibleName` (ακριβώς ένα από
   `aria-label` / `aria-labelledby`) και `FieldAccessibleName` (+ σκέτο `id`). Το πρώτο **αντικατέστησε δύο αντίγραφα**
   (`AnchoredPopoverName`, `PopoverDialogName`). `SearchableComboboxProps = Base & FieldAccessibleName`.
   Οι 9 wrappers (`DoyPicker`, `KadCodePicker`, `MinistryPicker`, `PublicServicePicker`, `AreaCombobox`, `TradeSelector`,
   `PO{Project,Supplier,Building}Selector`) δηλώνουν `Own & FieldAccessibleName` και **προωθούν** (`...accessibleName`).
2. **«Το όνομα ΥΠΑΡΧΕΙ;» → το DOM.** `findMissingAccessibleName(input)` (`input.labels`, **κάθε** στόχος του
   `aria-labelledby`, μη κενό `aria-label`). Ο combobox το ρωτά μετά το mount, εκτός production, και κάνει `console.error`
   (δεν πετά· πρότυπο `select.tsx` / `base-tabs.tsx`).
3. **«Και όπου δεν φτάνει ο tsc;» → φρουρά AST** `ui/__tests__/combobox-naming.test.ts` σε **όλο** το `src/` (και το
   `dxf-viewer`, εκτός root tsconfig). Οι wrappers βρίσκονται **από τον τύπο των props τους**, όχι από λίστα· και η φρουρά
   αποτυγχάνει αν ελέγξει <20 αρχεία ή δεν βρει τους γνωστούς wrappers («0 = κανείς δεν κοίταξε»).

**Καταναλωτές**, με σειρά προτίμησης (WCAG 2.5.3): ορατή ετικέτα ⇒ `useId` + `htmlFor` · ορατό κείμενο που δεν είναι
`<label>` (legend, `h3`) ⇒ `aria-labelledby` · τίποτα ορατό (κελιά πίνακα, γραμμή προσθήκης) ⇒ `aria-label` με το
κλειδί της κεφαλίδας. Φόρμες επαφών: το `disabledOnly` έγινε **`pickerRenderer`** και δίνει και το `field.id` που ο
renderer ήδη βάζει στο `<Label htmlFor>`. Boy Scout στα ίδια σημεία: τα ανώνυμα `Input` των `AddressWithHierarchy`
(οδός/αριθμός/Τ.Κ.), `RfqBuilder` και `RfqLinesPanel` (+ εικονίδιο διαγραφής).

⚠️ **Διορθωμένη υπόθεση, μετρημένη**: έγραψα αρχικά ότι το `<label>` που **περιτυλίγει** το combobox βάζει τα ×/▾ στο
όνομα. **Ψευδές**: το test έδειξε σωστό όνομα. Αληθές, και ανακαλύφθηκε με το ίδιο test: όταν μέσα στην ετικέτα ζει
**υπαινιγμός** (`AgencyDirectoryFilters` → `WhereHint`), μπαίνει **ολόκληρος** στο όνομα. Τα σχόλια λένε το μετρημένο.

**Κλώνοι που φάνηκαν όταν τα αρχεία άλλαξαν μαζί (CHECK 3.28) — προϋπάρχοντες, οι μικροί λύθηκαν εδώ (N.0.2):**
`src/hooks/useKadOptions.ts` (ο ίδιος hook ΚΑΔ ×2, **δύο** caches) · `accounting/utils/contact-party.ts` +
`accounting/hooks/useContactAutoFill.ts` (mapping επαφής ×3 και handler ×2 — ο χρονιστής του μηνύματος **δεν
καθαριζόταν** σε unmount / νέα επιλογή· τώρα ναι) · `supplierContactsToOptions` στο `usePOSupplierContacts` (×3).
Μένουν 8 προϋπάρχοντα ζεύγη procurement → `pending-ratchet-work`.
**Διαγράφηκε το `AdministrativeAddressPicker`** (CHECK 3.22 στο commit): 0 καταναλωτές, νεκρό δίδυμο του
`AddressWithHierarchy` (ADR-772 §9 το έγραφε ήδη «ακριβές δίδυμο»). Οι εγγραφές του αφαιρέθηκαν **χειροκίνητα** από τις
`.deadcode-` / `.address-vocabulary-` / `.catalog-columns-baseline.json` (ratchet προς τα κάτω, μαζί με τους μετρητές τους·
**όχι** αναπαραγωγή)· το `address-vocabulary-gate.test.js` μετρά πλέον τρία γνωστά αντί για τέσσερα.

| Απόδειξη | |
|---|---|
| `searchable-combobox-naming.test.tsx` | όνομα από κάθε δρόμο · φύλακας: κρεμασμένο `id`, λάθος `htmlFor`, φάντασμα `aria-labelledby` · πίνακας `findMissingAccessibleName` · περιτύλιξη μετρημένη |
| `combobox-naming.test.ts` | fixtures + όλο το `src/`: **0** ανώνυμα |
| `contact-party.test.ts` · `useContactAutoFill.test.tsx` | 9/9 (χρονιστής: νέα επιλογή, unmount) |
| Μεταλλάξεις | **6/6** κόκκινες: καταναλωτής χωρίς όνομα · wrapper χωρίς forwarding · φύλακας σβηστός · καταστολή pointerdown (Γ) · ενεργή κλίμακα (Γ) · cleanup χρονιστή |
| Παλινδρόμηση | 37 σουίτες / 318 tests |

➡️ **Γ ίδια μέρα**: `RulerCornerBox` → `DropdownMenu` (λεπτομέρειες ADR-418 changelog). Νέο κοινό leaf
`ui/components/ViewScalePresetRadioItems.tsx` — οι κλίμακες ως **`menuitemradio` + `aria-checked`**, κοινό με το
`ZoomControls` (που τις έδειχνε με ✓ μόνο οπτικά). Test: `RulerCornerBox.a11y.test.tsx` (7 tests· χρειάστηκε polyfill
`PointerEvent` — χωρίς αυτό η μετάλλαξη της καταστολής **επέζησε**).

⛔ Καμία επανασπορά baseline.

### 2026-09-21 (ε) — Πρόβλεψη CI πριν το push: **δύο νέα κόκκινα, ένα διορθωμένο εδώ**

Το `main` ήταν 24 commits μπροστά του `origin` (`af32dc60`)· οι έλεγχοι έτρεξαν **τοπικά** για να χωριστεί το νέο
κόκκινο από το παλιό.

- **`ui-contrast-ratchet` — παλιό κόκκινο, ρίζα βρέθηκε, ήδη λυμένο στο `09c672d8`**: το
  `check-text-primary-ratchet.js --all` έτρεχε **πριν** το `pnpm install`, ενώ από το `fcd8e094` φορτώνει
  `tailwindcss/loadConfig` ⇒ `Cannot find module` σε κάθε τρέξιμο, και τα βήματα από κάτω δεν εκτελέστηκαν ποτέ.
  Τοπικά 3.38/3.39/3.41/3.42/3.43/3.45 **πράσινα**.
- **G11 — νέο κόκκινο, ξένο**: `src/components/ui/sidebar-trigger.tsx` (`bc44d86d`, ADR-871) χωρίς axe test.
  Το component έχει όνομα (`sr-only`)· λείπει το test (και προτείνεται `aria-expanded`/`aria-controls`, μοτίβο
  disclosure). Ανήκει στον τομέα του sidebar.
- **`jest-suite` — νέο κόκκινο, ΔΙΚΟ ΜΑΣ, διορθώθηκε**: `mandate/__tests__/client-picker-vocabulary.test.tsx` 6/6.
  Το `e704cacd` έδωσε στο `SearchableCombobox` `useTranslation('common')`· το test έκανε mock το `react-i18next`
  με μόνο `{ t }` ⇒ ο hook του έργου διάβασε `i18n.language` σε `undefined`. **Όχι** θωράκιση του hook
  (`i18n?.language` θα έκρυβε ελλιπή mocks — στην παραγωγή το `i18n` υπάρχει πάντα): νέο SSoT
  `src/test-utils/i18n-mock.ts` (`keyEchoTranslation()`), πρώτος καταναλωτής αυτό το test ⇒ 6/6. Τα ~240
  χειρόγραφα mocks (25 χωρίς `i18n`) → `.claude-rules/pending-ratchet-work.md`.
- Node 20: όλα τα ενεργά workflows σε `checkout@v5`/`setup-node@v5`/`pnpm/action-setup@v5`· `@v4` μένει μόνο σε
  `*.yml.disabled` (το `docker/login-action@v4` είναι ήδη μία major πάνω από το `@v3` που προειδοποιούσε στο `af32dc60`). `package-manager-cache: false`: 9 jobs.
- Διόρθωση αριθμού του handoff: το `jest-suite` @ `af32dc60` είχε **53** κόκκινες σουίτες, όχι ~15.

### 2026-09-21 (στ) — Επαλήθευση CI μετά το push (`13d15291`): **η πρόβλεψη του (ε) επιβεβαιώθηκε, μηδέν νέα κόκκινα**

Κάθε κόκκινο workflow συγκρίθηκε με το **προηγούμενο run του ίδιου workflow** (όχι του ίδιου commit: τα workflows
έχουν φίλτρα διαδρομών)· στα workflows πολλών jobs η σύγκριση έγινε **ανά job**.

- **`ui-contrast-ratchet` ✅** (πρώτη φορά που τρέχουν τα βήματα κάτω από το install). **Docker ✅**. `firebase-drift`: δεν ενεργοποιήθηκε (φίλτρο διαδρομών).
- **`jest-suite`**: 52 → **48** κόκκινες σουίτες, **0 νέες**, 4 διορθώθηκαν· το `client-picker-vocabulary` **πράσινο**.
- **Node 20: 0 προειδοποιήσεις** σε όλα τα ολοκληρωμένα runs. ⚠️ Η πρώτη σάρωση έδωσε ψευδές «καθαρό»: σφάλμα
  σύνταξης του φίλτρου `jq` κρυβόταν πίσω από `2>/dev/null`. Το φίλτρο επικυρώθηκε **θετικά** στο `af32dc60` (πιάνει
  την προειδοποίηση) πριν μετρηθεί το μηδέν — «0 ευρήματα» από όργανο που δεν αποδείχθηκε ότι βλέπει = «δεν κοίταξα».
- **`package-manager-cache: false`**: το install περνά σε όλα τα jobs· τα κόκκινα των `ci-gate-tiers`/`ssot-discover`
  είναι στα βήματα των πυλών (3.66 · 3.18 · μετάλλαξη 3.58), ίδια με το προηγούμενο run.
- Προϋπάρχοντα, αμετάβλητα: Secret Scan, CVE, Functions Integration, ESLint, 3.82, Dependency-Graph, 3.30, 3.29,
  3.34, G5, G14, G6· `firestore-rules` jest **ακυρώνεται** στο `timeout-minutes: 8` (ίδιο και στο `aee8f601`).
- **G11 — το μόνο νέο κόκκινο — κλείνει**: `src/components/ui/__tests__/sidebar-trigger.a11y.test.tsx` (axe · όνομα
  από το i18n κλειδί · η εναλλαγή **και** το `onClick` του καταναλωτή). Mock στον **hook του έργου** μέσω του SSoT
  `keyEchoTranslation()` — mock στο `react-i18next` άφηνε τον πραγματικό loader να τρέχει και να γράφει state εκτός
  `act(...)`. Τοπικά `--check` ✅ (134/143, −9 προς κλείδωμα — **όχι** reseed χωρίς εντολή).

### 2026-09-21 (ζ) — §3 procurement: **8 δίδυμα → 0, 35 ετικέτες χωρίς πεδίο → 0, και τα ελαττώματα που έκρυβαν**

Τα δίδυμα του CHECK 3.28 δεν ήταν ζήτημα στιλ· η αφαίρεσή τους **έφερε στο φως** ελαττώματα:
- **FWA / Material dialog**: το κουμπί υποβολής ζούσε **έξω** από το `<form>` με `onClick` ⇒ η φόρμα δεν είχε κουμπί
  υποβολής ⇒ κατά την HTML το **Enter δεν έκανε τίποτα** (μετρημένο σε Chromium/Playwright: `form=` ⇒ 1 υποβολή,
  χωρίς κουμπί ⇒ 0). ⚠️ Η πρώτη μου διάγνωση («το Enter υποβάλλει χωρίς έλεγχο») ήταν **λάθος** — τη διέψευσε το test
  πριν γραφτεί κώδικας. Με το `form=` το Enter υποβάλλει ⇒ ο φύλακας `canSubmit` και το κλείδωμα **πρέπει** να ζουν
  **μέσα** στην υποβολή, όχι στο `disabled`.
- **QuoteForm / RfqBuilder**: **καμία** δεν ήταν `<form>`· σφάλμα χωρίς `role="alert"`· αποτυχημένο αίτημα έδειχνε
  το **ωμό σώμα** της απάντησης (`res.text()`) αντί για το μήνυμα του server· στο QuoteForm **κανένα** κελί γραμμής
  δεν είχε όνομα, ούτε το κουμπί διαγραφής· ταυτότητες γραμμών `Date.now()` (διπλό κλικ στο ίδιο ms = διπλό κλειδί).
- **VendorPickerSection**: κουμπί αφαίρεσης **χωρίς `type`** (μέσα στη νέα φόρμα θα την υπέβαλλε) και `aria-label`
  **ωμό αγγλικό** (`Remove ${name}`) — N.11, αόρατο σε κάθε scanner.

**SSoT (νέα):** `hooks/useFormSubmission` (κλείδωμα `ref` σύγχρονο — **όχι** `useActionState`, που βάζει τη 2η
υποβολή **σε ουρά** = διπλή εγγραφή) · `ui/form/FormActions` (`<Button type="submit" form={formId}>`, Άκυρο =
`outline`: μετρημένο 118/42/10 στα `DialogFooter`) · `procurement/components/{AtoeCategoryCodeSelect, LineItemsSection,
EmailMessageFields}` · `test-utils/implicit-submission` (το user-event 14 ψάχνει κουμπί υποβολής μόνο σε **απογόνους** —
θα έλεγε «δεν υποβάλλει» για φόρμα που στον φυλλομετρητή υποβάλλει).
**SSoT (επεκτάθηκαν, συμβατά):** `FormField` δέχεται `children: (id) => …` και φτιάχνει το id (React Aria `TextField`
/ Chakra `FormControl`) — η σύνδεση ετικέτας γίνεται **δομικά αναπόφευκτη**· `fetchJson`/`jsonRequest`,
`parseLocaleNumber` (αντικατέστησε 2 `numOrNull`), `generateOptimisticId`/`generateTempId` (αντικατέστησαν `Date.now()`).
**Φρουρά:** `subapps/procurement/__tests__/procurement-label-association.test.ts` (AST, μηδέν ανοχή, εξαιρέσεις
**κατά ταυτότητα** που απαιτούν σβήσιμο όταν κλείσουν) — βρήκε **5 ετικέτες σε 3 αρχεία** που το χειροκίνητο audit
είχε χάσει (PODeliveryAddressField · AwardReasonDialog · RfqCancelDialog).
**Verified:** jest **209/209** (procurement + SSoT + sidebar)· `jscpd:diff` 21 αρχεία **0**· μεταλλάξεις **6/6** κόκκινες
(κλείδωμα · `canSubmit` · `type="button"` · 2× regex jscpd · αγκύρωση `^`)· G11 `--check` ✅· CHECK 3.8/3.33 ✅. Χωρίς tsc (N.17).
🔒 **Baselines κλειδώθηκαν (εντολή Giorgio)**: G11 `.a11y-coverage-baseline.json` **143 → 134** (βγήκαν `button`, `chart`,
`label`, `multi-combobox`, `popover`, `searchable-combobox`, `sidebar-context`, `table`, `tooltip`) · jscpd **2641 → 1788**.
Και τα δύο μετρήθηκαν σε **HEAD + μόνο αυτή τη δουλειά** (`git archive`), όχι στο κοινό δέντρο. Τα 8 καλύπτονται από tests
ήδη στο HEAD· το `sidebar-context` από το `sidebar-trigger.a11y.test.tsx` ⇒ **ίδιο commit**, αλλιώς το G11 κοκκινίζει.
⚠️ **N.7.1 — PARTIAL**: συναρτήσεις >40 γρ. μένουν οι **προϋπάρχουσες** μεγάλες JSX (FWA 292→268, Material 331→298,
QuoteForm 238→52, RfqBuilder 285→51, γραμμές πίνακα 62/93) — καταγράφηκαν στο `pending-ratchet-work.md`.

### 2026-09-22 (η) — Επαλήθευση CI μετά το push του «(ζ)» · **το `Button` έγινε κουμπί ΕΝΕΡΓΕΙΑΣ εξ ορισμού**

**CI** — το «(ζ)» έφυγε στο push `0c0049ed`· σύγκριση ανά workflow με το προηγούμενο run του (`13d15291`):
- `jscpd-ratchet` ✅ **1787/1788** · `a11y-ratchet` ✅ **134/134** (πριν: ❌) · `i18n-governance` ✅ · `ui-contrast-ratchet` ✅
  (οι αριθμοί διαβάστηκαν **από το log**, όχι από το χρώμα).
- `jest-suite`: 48 → **47**, **1 νέο**, 2 διορθώθηκαν. Φίλτρο `FAIL …test` επικυρωμένο **θετικά** (47 = `Test Suites: 47 failed`).
  Καμία σουίτα procurement / form / jscpd στα κόκκινα.
  - 🔴 **Νέο: `check-i18n-ssr-raw-keys` Μ8/Μ9** (CHECK 3.51, ADR-781) — **ξένο** προς το «(ζ)». Ρίζα: το test μεταλλάσσει
    **πραγματικό** αρχείο παραγωγής (`sidebar-menu-item.tsx`) υποθέτοντας ότι δηλώνει `useTranslation('navigation')`·
    το `c61e953d` (ADR-871 §10.6) το αναδόμησε και το `t` έρχεται πλέον από `useSidebarLinkBehavior()`. ⚠️ Το
    σύμπτωμα είναι **`records: []`**, δηλαδή η Κ2 δεν κατέγραψε ούτε `namespace-injected`: **`t` από hook-περιτύλιγμα
    είναι αόρατο στην Κ2**, όχι μόνο το fixture σπασμένο. Πρόταση: (α) fixture **συνθετικό** μέσα στο test (όχι
    αρχείο παραγωγής ως όργανο)· (β) η Κ2 να ταξινομεί ρητά κάθε `t(...)` που δεν μπορεί να αποδώσει (κλειστό σύνολο
    καταστάσεων, όχι σιωπηλή παράλειψη).
- Επόμενο push `6eb34ba5`: 47 → 50, **3 νέα, όλα ξένα** (ADR-871 Π5 / ADR-867 Β10):
  `personal-sidebar-mobile` + `shell-utilities-identity` — κοινή ρίζα: το `NetworkUnreadBadge` (`7df89eec`/`5b2191f5`)
  έφερε `useAuth` μέσα στο `sidebar-menu-item` ⇒ τα tests του πλαϊνού χρειάζονται `AuthProvider` (ή mock του
  `useNetworkUnreadCount`), και η εισαγωγή σέρνει το πραγματικό `i18n/config` (`initReactI18next` undefined στο mock).
  `network-inbox` Ι-6/Ι-6β — timeout 10s μετά το `13202650` (tenureHistory)· υπόθεση, όχι επαληθευμένη: ο fake
  Firestore του test δεν απαντά σε νέο ερώτημα του ιστορικού θητειών.

**`Button` χωρίς προεπιλεγμένο `type` — ΕΚΛΕΙΣΕ.** Η HTML κάνει κάθε `<button>` χωρίς `type` κουμπί **υποβολής** μέσα
σε `<form>`, άρα το «Προσθήκη γραμμής» υπέβαλλε, και το Enter πατούσε το **πρώτο** τέτοιο κουμπί κατά σειρά εγγράφου.
Μέτρηση AST **πριν** την απόφαση (ανιχνευτής επικυρωμένος θετικά σε κάθε σκέλος):
| Σκέλος | Πλήθος |
|---|---|
| `<Button>` από `ui/button` (όλο το `src`, εκτός tests) | 1571 |
| μέσα σε `<form>` στο ίδιο αρχείο | 55 — **όλα** με ρητό `type` |
| χωρίς `type` με `form=` (βασίζονται στο σιωπηρό submit) | **0** |
| components εντός `<form>`, 1 επίπεδο διααρχειακά | 142 — **0** με κουμπί χωρίς `type` (9 με κουμπιά, όλα ρητά) |
| χωρίς `type` και χωρίς handler, εκτός φόρμας | 65 (+16 native) — Radix triggers, `<Link>`, placeholders· **κανένα** submit |

⇒ **Καμία** υπάρχουσα συμπεριφορά δεν αλλάζει· η αλλαγή κλείνει την **κατηγορία** για κάθε μελλοντική φόρμα.
`button.tsx`: `type={asChild ? type : (type ?? "button")}`: ίδια σημασιολογία με MUI `ButtonBase` και React Aria
`useButton` (προεπιλογή μόνο όταν το στοιχείο **είναι** `<button>`· με `asChild` το στοιχείο ανήκει στο παιδί: `<a>`
δεν έχει `type`, οι Radix triggers βάζουν ήδη το δικό τους).
**Άγκυρα:** `src/components/ui/__tests__/button-type-default.test.tsx`: Τ1 κλικ χωρίς `type` δεν υποβάλλει · Τ2
`submit`/`reset` σεβαστά · Τ3 το προεπιλεγμένο κουμπί της φόρμας (SSoT `defaultSubmitButton`) είναι το `submit`, όχι
το προηγούμενο κουμπί ενέργειας · Τ4 `asChild` χωρίς `type`. Μεταλλάξεις **2/2** (χωρίς προεπιλογή ⇒ Τ1+Τ3 κόκκινα ·
προεπιλογή και στο `asChild` ⇒ Τ4 κόκκινο). Jest: 5/5 + 29 σουίτες φορμών (procurement · `ui/form` · auth · account ·
export barrier) **312/312**. Χωρίς tsc (N.17).
⚠️ **Εκτός εμβέλειας**: 317 native `<button>` χωρίς `type` (εκτός φόρμας σήμερα). Ο κανόνας `react/button-has-type`
του ESLint θα τα κάλυπτε, αλλά το ESLint στο CI είναι ήδη κόκκινο (προϋπάρχον), άρα σήμερα δεν θα φύλαγε τίποτα.

#### (η) συνέχεια — Χειρόγραφες υποβολές → SSoT, **κύμα 1: procurement** (6 καταναλωτές)

Σειρά κυμάτων (χαμηλός → υψηλός κίνδυνος): **procurement** (όπου γεννήθηκε το SSoT) → crm/sales/shared → accounting →
dxf-viewer (ADR-040). 🔴 Ο πληθυσμός **δεν** είναι ~29: το grep `setSubmitting(true)` δεν βλέπει `setSending`/`setSaving`/
`setIsSubmitting` ⇒ **109** αρχεία. Το `VendorInviteDialog`, που το `ca8e6152` δήλωνε μεταφερμένο, τρέχει ακόμα `setSending`.

**SSoT: δύο συμβατές επεκτάσεις** (+tests):
- `useFormSubmission({ keepLockedOnSuccess })`: η επιτυχία οδηγεί σε **πλοήγηση** ⇒ το κλείδωμα **δεν** ανοίγει
  (Remix `navigation.state`, RHF `isSubmitSuccessful`)· σε αποτυχία ανοίγει πάντα (Σ6/Σ7).
- `FormActions({ submitVariant })`: `destructive` για μη αναστρέψιμη ενέργεια (Φ5).
- `type Translate` εξάγεται από `@/i18n/hooks/useTranslation`: το ίδιο alias ήταν γραμμένο σε **17** αρχεία (2 μεταφέρθηκαν).
- Νέο `hooks/useMountedRef`: το ζεύγος `mounted.current = true/false` ήταν χειρόγραφο σε **18** αρχεία· το SSoT το χρησιμοποιεί, τα 17 στο `pending-ratchet-work`.

**Ελαττώματα που έκλεισαν:**
| Καταναλωτής | Πριν | Μετά |
|---|---|---|
| `AwardReasonDialog` | χωρίς `finally` ⇒ σφάλμα δικτύου = **μόνιμο** «φόρτωση» | `<form>` + SSoT· ξεκλειδώνει πάντα |
| `RfqCancelDialog` | φύλακας μόνο στο `disabled`· `onClick` έξω από φόρμα | `<form>` + `FormActions submitVariant="destructive"` |
| `ManualQuoteDialog` | ωμό `fetch`, σφάλμα χωρίς `role="alert"` | `fetchJson` + SSoT |
| `QuoteCommentsDrawer` | αποτυχία = **αθόρυβη** (unhandled rejection)· πεδίο **χωρίς όνομα** (μόνο placeholder)· `title=` | composer σε `<form>`, ορατό σφάλμα, `aria-label`, ένα σχόλιο ανά διπλό Ctrl+Enter |
| `PurchaseOrderForm` + `usePurchaseOrderForm` | hook με δικό του `submitting`/`submitError` + ωμό `'Network error'` (N.11) | hook = καθαρό `save()`· η φόρμα έγινε `<form>` + `FormActions` |
| σελίδα `quotes/scan` | σώμα απάντησης `res.text()` στην οθόνη· `'Scan failed'`/`'No quoteId returned'` αγγλικά | `fetchJson`, i18n, `keepLockedOnSuccess` |

⚠️ **Ορατές αλλαγές:**
- **Enter στη φόρμα παραγγελίας:** δημιουργεί/αποθηκεύει (HTML implicit submission). Είναι αποδεκτό γιατί μια νέα PO είναι `draft`.
- **Σειρά κουμπιών της παραγγελίας:** «Άκυρο | Αποθήκευση» δεξιά (`FormActions`), αντί για «Αποθήκευση | Άκυρο» αριστερά.
- **Αναμονή:** ο spinner έγινε κείμενο (`pendingLabel`).

🔗 **Η εξάρτηση από το Β1, μετρημένη:** η μετατροπή της παραγγελίας σε `<form>` έφερε μέσα της 3 `<Button onClick>` χωρίς `type` (`PurchaseOrderItemsTable` :219/:251/:374)· χωρίς την προεπιλογή `type="button"` το «Προσθήκη γραμμής» **θα υπέβαλλε την παραγγελία**. Επαληθεύτηκε με το ίδιο audit AST, πριν και μετά.
**i18n:** `quotes.rfqs.comments.{composerLabel,addFailed}` · `procurement.form.saveFailed` (el+en) · `src/types/i18n.ts`
ξαναπαραγμένο: μόνο τα 3 κλειδιά.
**Άγκυρα:** `src/subapps/procurement/__tests__/procurement-form-submission.test.tsx`: Μ1/Μ2 · Ρ1/Ρ2 · Α1 · Σ1/Σ2 · Κ1/Κ2.

### 2026-09-22 (θ) — Κύμα 2α: **ΕΝΑΣ πυρήνας «μία εκτέλεση τη φορά»**, `FormDialog`, και 9 καταναλωτές (sales/payments + procurement)

**Ξαναμέτρηση πριν τον κώδικα:** ο πληθυσμός (`grep -rlE "set(Submitting|Sending|Saving|IsSubmitting|IsSaving|Pending)\(true\)" src`)
ήταν **103** (109 − 6 του κύματος 1). Η περιοχή του κύματος 2 (crm/sales/shared/components + ό,τι έμεινε στο procurement) είχε
**28** αρχεία, **όχι ~12**: η λίστα του handoff είχε βγει με το στενό grep `setSubmitting`. Ο Giorgio ενέκρινε **3 υποκύματα**:
2α (αυτό), 2β crm/shared, 2γ (όσα θέλουν απόφαση πριν τον κώδικα). Λίστες: `pending-ratchet-work.md`. Μετά το 2α: **93**
(−9 καταναλωτές, −1 ψευδώς θετικό: σχόλιο μέσα στο ίδιο το SSoT που περιέγραφε το παλιό μοτίβο).

**SSoT audit → ΤΡΕΙΣ υλοποιήσεις του ίδιου μηχανισμού.** Ο φραγμός (`ref` + `pending` state + `finally` + προστασία
unmount) ήταν γραμμένος τρεις φορές ως «SSoT»: `useFormSubmission` (φόρμες) · `useInFlightAction` (ADR-332 D27, κουμπιά
ενέργειας) · `chart-card/editor/use-entry-submit` (ADR-710, **χωρίς** κανένα test). Και οι δύο τελευταίες είχαν δικό τους
mounted ref.
Έρευνα: **Remix/React Router `useFetcher`** = ΕΝΑ primitive με δύο όψεις (`<fetcher.Form>` / `fetcher.submit()`) πάνω
στην ίδια κατάσταση. **TanStack Query v5** = ένας πυρήνας-μηχανή καταστάσεων· τη διπλή υποβολή την αφήνει στον χρήστη
(`isPending`) ή τη βάζει **σε ουρά** (`scope`). **React 19 `useActionState`** = επίσης ουρά. Για μη-ιδεμποτική εγγραφή η ουρά
**είναι** η διπλή εγγραφή, άρα εδώ η δεύτερη εκτέλεση **απορρίπτεται σύγχρονα**. Το δίχτυ ασφαλείας στον server υπάρχει
ήδη (ADR-872, `Idempotency-Key`).

| SSoT | Τι |
|---|---|
| **νέο** `hooks/useSingleFlight` | ο **μόνος** κάτοχος του φραγμού: `run(task, { holdOnSuccess })` → `{ ran:false }` \| `{ ran:true, value }`, ξαναπετά το σφάλμα |
| `useFormSubmission` | όψη «φόρμα» πάνω στον πυρήνα· **ίδιο API** + νέο προαιρετικό `validate(): string \| null` (RHF `resolver` / Formik `validate`): μήνυμα ⇒ `error`, κανένα αίτημα |
| `useInFlightAction` · `useEntrySubmit` | λεπτές όψεις· **ίδιο API** (οι 4 καταναλωτές τους δεν αγγίχτηκαν) |
| `lib/mutations/gateway-action` → `unwrapActionResult` + `ActionResultError` | γέφυρα `ActionResult` (δεν πετά ποτέ) → εξαίρεση για το SSoT· το μήνυμα = `result.error` **αυτούσιο**, όπως πριν ⇒ **η πολιτική §3.1 ΔΕΝ άλλαξε** |
| `lib/error-utils` → `getErrorMessage` | **κενό/whitespace** μήνυμα ⇒ `fallback` (πριν: κενό `role="alert"`)· μη-κενό μήνυμα: αμετάβλητο. Εγκρίθηκε ρητά στο πλάνο |
| **νέο** `ui/form/FormDialog` | ο διάλογος που **είναι** φόρμα: τίτλος, `<form id>`, υποσέλιδο `FormActions`· **δεν κλείνει όσο υποβάλλει** (Atlassian `ModalDialog`)· `secondaryAction` στην αρχή του υποσέλιδου (Material: «Διαγραφή» απέναντι από την κύρια). Πρότυπο Ant Design `ModalForm`. Το CHECK 3.28 έπιασε το σχήμα ως κλώνο **δύο φορές** πριν εξαχθεί |
| **νέο** `ui/form/form-keyboard` | `submitOnModEnter` (Ctrl/⌘+Enter σε textarea ⇒ `form.requestSubmit()`, ο ΕΝΑΣ δρόμος) · `focusNextOnEnter` (Enter στο «Θέμα» ⇒ στο κείμενο, **όχι** αποστολή — Gmail/Outlook). Αγνοούν IME (`isComposing`) |
| `EmailMessageFields` | φορά τα δύο πλήκτρα ⇒ και οι **τρεις** composers (ανανέωση, πρόσκληση, ειδοποίηση) |
| `banking/BankSelector` → `bankSelection` | η αντιστοίχιση `onChange` → `{ bankCode, bankName }` ήταν γραμμένη σε 3 διαλόγους (CHECK 3.28) |
| `ui/numeric-field/NumericField` | με `label` και **χωρίς** `id` η ετικέτα δεν ονόμαζε το πεδίο· πλέον `useId` (React Aria `TextField`) |

**Καταναλωτές και ελαττώματα που έκλεισαν:**
| Αρχείο | Πριν | Μετά |
|---|---|---|
| `sales/payments/RecordPaymentDialog` | γυμνό flag γύρω από `await` χωρίς `try` ⇒ `onRecord` που πετά = **μόνιμο «υποβάλλεται»**· χωρίς `<form>` | `FormDialog` + `validate` (ποσό) · `formatCurrency` αντί για `el-GR` |
| `sales/payments/EditInstallmentDialog` (456 γρ.) | `handleSubmit` **82 γρ.**, 3 αντιγραμμένοι κλάδοι χωρίς `try`, ωμό `'Error'`· το πεδίο «περιγραφή» είχε ετικέτα **«Ημ. Λήξης»**· 2 `Select` χωρίς όνομα | καθαρό μοντέλο `edit-installment-model.ts` (union `InstallmentChange`) + πεδία `EditInstallmentFields.tsx` + `FormDialog`· διαγραφή = `DeleteConfirmDialog` (SSoT ADR-003) + `useInFlightAction` · 181 γρ. |
| `sales/payments/CreatePaymentPlanWizard` | `handleCreate` χωρίς `try` ⇒ **μόνιμο «υποβάλλεται»**· το «Πίσω» έγραφε **«Ακύρωση»**· ετικέτα φορολογικού = «Νεόδμητο — ΦΠΑ 24%» | **ΕΝΑ** `<form>` (Material Stepper / GOV.UK): Enter = κύρια ενέργεια του **τρέχοντος** βήματος· μοντέλο `payment-plan-wizard-model.ts` (δόσεις ≤40 γρ./συνάρτηση + test σε ΚΑΘΕ πρότυπο) · βήματα `PaymentPlanWizardSteps.tsx` |
| `sales/payments/AddLoanDialog` | ωμά `'Error'`/`'Unexpected error'` · `setRequestedAmount('')` σε state **αριθμού** · τοπικό διπλότυπο `ActionResult` | `FormDialog`, SSoT τύπος |
| `sales/payments/AddChequeDialog` | `<form>` υπήρχε αλλά το κουμπί ζούσε **έξω** με `onClick` ⇒ το Enter δεν έκανε τίποτα· **8** ετικέτες χωρίς πεδίο | `FormDialog` + `FormField` |
| `sales/payments/LoanDetailDialog` (483 γρ.) | ένας χειρόγραφος `handleAction` για 4 ροές, ωμά αγγλικά | κέλυφος 106 γρ. · `LoanDetailsTab` (μεταβάσεις = `useInFlightAction`, στοιχεία = φόρμα) · `LoanActivityTabs` (εκταμίευση + επικοινωνία, δικό τους `<form>` η καθεμία) |
| `procurement/QuoteRenewalRequestDialog` + `RfqDetailDialogs` | `try/finally` **χωρίς `catch`** ⇒ αθόρυβη αποτυχία· ο καλών ωμό `fetch` + toast, και απόρριψη δικτύου χωρίς χειρισμό | `FormDialog`· ο καλών `fetchJson` (πετά) ⇒ το σφάλμα στον διάλογο, που μένει ανοιχτός |
| `procurement/RfqLinesPanel` | κουμπί προσθήκης γραμμής έγραφε **«Δημιουργία RFQ»**· `type="number"` (ADR-706)· διαγραφή **αθόρυβη** σε αποτυχία, κουμπί **χωρίς όνομα** | `<form>` + `FormActions` · `NumericField` · `useInFlightAction` ανά γραμμή + toast + `aria-label` |
| `procurement/VendorInviteDialog` | `Promise.all` + ένα γενικό toast ⇒ η επανάληψη ξανάστελνε και στους **επιτυχημένους** (διπλές προσκλήσεις)· `aria-label` «Remove …» αγγλικά· email ad-hoc χωρίς όνομα | `allSettled`: όσοι πέτυχαν **φεύγουν από την επιλογή**, μήνυμα «Χ από Υ απέτυχαν»· `FormDialog` |

⚠️ **Ορατές αλλαγές:**
- Το **Enter υποβάλλει** στους διαλόγους πληρωμής/δανείου/επιταγής/δόσης. Αξιολόγηση ανά διάλογο: κάθε ένας έχει ρητό κουμπί
  επιβεβαίωσης μέσα σε διάλογο που άνοιξε ο ίδιος ο χρήστης για αυτή την πράξη, και η HTML **δεν** υποβάλλει όταν το κουμπί είναι
  `disabled` (επιταγή: 6 υποχρεωτικά· δάνειο: τράπεζα). Τα `Select`/combobox **δεν** υποβάλλουν (Radix: `button`· το
  `SearchableCombobox` κάνει `preventDefault` στο Enter όταν είναι ανοιχτό). Στον wizard το Enter **προχωρά** βήμα και μόνο στο
  τελευταίο δημιουργεί, με το άθροισμα να ταιριάζει.
- Τα σφάλματα υποβολής εμφανίζονται **μέσα** στον διάλογο (`role="alert"`) αντί για toast· το toast επιτυχίας μένει.
- Ο διάλογος **δεν κλείνει** (Esc/εκτός/Άκυρο) όσο τρέχει η υποβολή.
- Σειρά κουμπιών «Άκυρο | Κύρια ενέργεια»· ο spinner έγινε κείμενο (`pendingLabel`)· οι ετικέτες του `FormField` είναι `text-sm`.

**Άγκυρες:**
- `hooks/__tests__/useSingleFlight.test.tsx` (Π1–Π4 + `useEntrySubmit` Ε1/Ε2 — το πρώτο του test)· τα **υπάρχοντα** tests των
  `useFormSubmission`/`useInFlightAction` περνούν **αμετάβλητα** = απόδειξη ότι το API δεν άλλαξε. Μεταλλάξεις 2/2.
- `components/sales/payments/__tests__/payment-form-submission.test.tsx` (11: Π1–Π4 · Δ1 · Ο1/Ο2 · Λ1/Λ2 · Μ1/Μ2). Μεταλλάξεις 2/2.
- `subapps/procurement/__tests__/procurement-wave2a-submission.test.tsx` (Α1/Α2 · Γ1/Γ2 · Π1). Μεταλλάξεις 2/2.
- `components/ui/form/__tests__/FormDialog.test.tsx` (Φ1–Φ3). Μετάλλαξη 1/1 (χωρίς φραγμό κλεισίματος ⇒ Φ2 κόκκινο).
- `NumericField.test.tsx` +2 · `gateway-action.test.ts` +3.
**Επαλήθευση:** jest **55 σουίτες / 884 tests** (όλα τα tests που αγγίζουν αρχείο που άλλαξε) · `jscpd:diff` **0** σε 29 αρχεία
(έπιασε 2 κλώνους μέσα στο ίδιο το diff ⇒ `FormDialog` + `bankSelection`, **όχι** skip) · N.7.1: όλες οι συναρτήσεις του 2α ≤40
γρ., όλα τα αρχεία <400 · κανένα native `<button>` χωρίς `type` στις νέες φόρμες. **Χωρίς tsc (N.17).**
**i18n:** 19 κλειδιά el+en (`payments` 8 · `payments-loans` 3 · `quotes` 8)· `src/types/i18n.ts` ξαναπαραγμένο (μόνο αυτά).
✅ **Έκλεισε 2026-11-06 (ADR-327 §7.5):** το θέμα/κείμενο της πρόσκλησης που **δεν στελνόταν ποτέ** και τα ωμά ελληνικά
προεπιλεγμένα κείμενα. Ο διακοσμητικός editor έφυγε· η φόρμα στέλνει πρότυπο συστήματος + προσωπικό σημείωμα, με
προεπισκόπηση από τον ίδιο composer, και λήξη πάντα ημερομηνία.
🔎 **Ανοιχτά (στο `pending-ratchet-work.md`):** το `ConfirmDialog` (40 καταναλωτές) κλείνει **πριν** τελειώσει η ενέργεια ·
N.7.1 σε προϋπάρχουσες συναρτήσεις αρχείων που αγγίχτηκαν (`RfqDetailDialogs` 71, `QuoteCommentsDrawer` 145, `BankSelector` 119).
