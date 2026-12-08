# Claude Memory - Nestor Pagonis Project

## 🚨 N.15 — ΑΠΑΓΟΡΕΥΣΗ ΚΑΤΑΓΡΑΦΗΣ ΕΚΚΡΕΜΟΤΗΤΩΝ (Giorgio 2026-06-23)
- ❌ **ΠΟΤΕ** μην γράφεις στο `C:\Nestor_Pagonis\local_ΕΚΚΡΕΜΟΤΗΤΕΣ.txt` — το tracker εκκρεμοτήτων **καταργήθηκε**. Μην το αγγίζεις, μην φτιάχνεις άλλο στη θέση του. Κατάσταση εργασίας → ADR changelog (N.0.1) + git + `.claude-rules/pending-ratchet-work.md` (ratchet) + MEMORY.md. Κανόνας N.15 CLAUDE.md.
- ❌ **Το `pending-ratchet-work.md` κρατά ΜΟΝΟ ό,τι εκκρεμεί** (Giorgio 2026-10-31, N.13): ολοκληρώθηκε → σβήνεται ολόκληρη η εγγραφή, χωρίς ✅/`[x]`/«ΕΚΛΕΙΣΕ»/changelog. Η ολοκλήρωση γράφεται στο ADR + git.

## Quality Standard
- [Google-level quality](feedback_google_quality_standard.md) — All solutions at Google engineering level. No patched solutions, proper architecture, root cause fixes.

## AI Pipeline Testing
- [AI Pipeline Mandatory Testing](feedback_ai_pipeline_mandatory_testing.md) — When touching ai-pipeline code: RUN tests + WRITE new tests. Pre-commit hook enforces. Google Presubmit Pattern.

## Critical Workflow Rules
- [ADR-Driven Workflow (4 Phases)](feedback_adr_driven_workflow.md) — NON-NEGOTIABLE: Phase 1 Plan Mode (code→ADR update), Phase 2 Implementation, Phase 3 ADR Update, Phase 4 Commit
- [ADR Phase 3 MANDATORY](feedback_adr_phase3_mandatory.md) — NEVER commit code without ADR update in the SAME commit. Fixed 2026-03-12.
- [No push without explicit order](feedback_no_push_without_order.md) — NON-NEGOTIABLE: NEVER git push without explicit order from Giorgio
- [Giorgio fa commit + push](feedback_only_commit_no_push.md) — **AGGIORNATO 2026-05-16**: Giorgio fa SIA commit SIA push. Agent NEVER committa né pusha autonomamente. Vedi CLAUDE.md N.(-1).
- 🆕 [Κανένα deploy Firestore από κλαδί](feedback_no_firestore_deploy_from_branch.md) — **2026-10-31**. Κανόνες/δείκτες μόνο μέσω `main` και γραμμής· deploy από κλαδί = DRIFT, ρίχνει το release.
- 🆕 [Ζωντανός έλεγχος: ένας πράκτορας ανά εγγραφή](feedback_live_check_one_agent_per_record.md) — **2026-11-24**. Αλλαγή στην οθόνη που δεν προκάλεσες ⇒ πρώτα audit log με χρονοσφραγίδες + πρακτικά άλλων συνεδριών, μετά θεωρίες (ADR-950 §8.15).
- 🆕 [Ζωντανή δοκιμή = ΠΑΝΤΑ `npm run dev:emulator`](feedback_live_check_dev_emulator_only.md) — **2026-12-05, εντολή Giorgio**. Ποτέ `npm run dev` για δοκιμή/επαλήθευση: γράφει στην ΠΑΡΑΓΩΓΗ (περιστατικό: ορφανό FileRecord). Τρέχει ήδη server; χρησιμοποίησέ τον αν είναι emulator, αλλιώς ρώτα.
- 🆕 [Κανένας πράκτορας δεν κάθεται](feedback_coordination_no_idle_agents.md) — **2026-12-06 + 2026-12-08, εντολή Giorgio**. Ο συντονιστής ΑΠΟΦΑΣΙΖΕΙ μόνος του commit/LOCK/ανάθεση (στον Giorgio μόνο push · απόφαση προϊόντος · εγγραφή παραγωγής)· έχει πάντα έτοιμη την επόμενη εργασία κάθε πράκτορα· το παράθυρο commit ΔΕΝ παγώνει τη δουλειά (μόνο τα αρχεία της λίστας + scripts/config πυλών)· context ≥75% ⇒ handoff + `/clear` αμέσως.
- [Never ask about commit/push](feedback_never_ask_commit_push.md) — NEVER ask "do you want a commit?" — Giorgio says so himself
- 🆕 [ΠΟΤΕ `TMP`/`TEMP`/`TMPDIR` ως μεταβλητή σε Git Bash](feedback_tmp_env_var_git_bash.md) — **2026-09-16**. Εξαγόμενες μεταβλητές Windows· το git.exe κάνει το `TMP` → `TMPDIR` των hooks ⇒ `mktemp` αποτυγχάνει. Χρησιμοποίησε `IDX`/`T`. Πύλες: έξοδος στη μνήμη, ποτέ `2>/dev/null`.
- 🆕 [Έλεγχος heavy-task.lock: κλειδί ΑΛΛΗΣ συνεδρίας](feedback_heavy_lock_guard.md) — **2026-10-24**. Το `heavy-mutex.js` κλειδώνει με το ΔΙΚΟ μας sessionId πριν τρέξει το jest ⇒ σκέτο `if [ -f lock ]` = πάντα LOCKED. Έλεγξε `! grep -q <session-id>`.
- 🆕 [Γράψε με `Write`/`Edit`, όχι heredoc](feedback_write_tool_not_heredoc.md) — **2026-09-04 · διάγνωση διορθώθηκε 09-10**. Δεν φταίνε τα ελληνικά/απόστροφοι: το εργαλείο Bash στα Windows **σπάει κάθε εντολή > ~7.000 χαρακτήρων** με ψευδές `unexpected EOF ... matching '` (μετρημένο σε 45.253 εντολές). Φρένο: `.claude/hooks/bash-length-guard.js` (> 6.000 ⇒ άρνηση). Περιεχόμενο αρχείου → `Write`, με την πρώτη. Μήνυμα commit → `Write` + `git commit -F`. ⛔ ΠΟΤΕ `sed -i` σε αρχείο με ελληνικά.

## Pending Work
- 🟢 [ADR-369 BIM Elevation — Q&A COMPLETE, Phase A NEXT](handoff-adr369.md) — **STATUS: ACTIVE** (2026-05-20). Q&A 10/10 ✅ done. ADR=READY_FOR_IMPLEMENTATION. **Next**: Phase A Schema + Factory functions (~20-25h). **PRE-REQ**: Giorgio MUST WIPE TEST DB first (Wipe & Reseed strategy). **READ HANDOFF FIRST** if ADR-369/BIM/elevation work mentioned.
- [ADR-344 DEFERRED — DIMENSION + LEADER text editing](pending-adr344-dimension-leader.md) — **STATUS: DEFERRED** (2026-05-11, Q9 decision). ADR-344 (Enterprise Text Engine) ships TEXT/MTEXT only. DIMENSION + LEADER + MLEADER editing deferred to dedicated future ADR. They render read-only in current scope. **Reminder at every session start until implemented.** Full context: `src/subapps/dxf-viewer/PENDING.md` §0 + `docs/centralized-systems/reference/adrs/ADR-344-dxf-enterprise-text-engine.md` §4-BIS Q9.
- [ADR-340 Phase 9 — Multi-Kind Overlays — handoff after STEP G](handoff-adr340-phase9-after-step-g.md) — **STATUS: IN-FLIGHT** (2026-05-08). STEPS A/B/C/D/E/F/G done in working tree (NOT committed). 6 STEPS pending (H-M). Next: STEP H (FloorplanGallery transient measure tool, NEVER writes Firestore). Plan: `C:\Users\user\.claude\plans\declarative-snuggling-kay.md`. tsc verde su STEP G files; full tsc errori solo in procurement/contacts pre-esistenti.
- 🚨 [Ratchet Backlog — ADR-299 live checklist](pending-ratchet-work.md) — **STATUS: ACTIVE** (2026-05-22). **ΥΠΟΧΡΕΩΤΙΚΗ ΑΝΑΓΝΩΣΗ ΣΕ ΚΑΘΕ SESSION.** ADR-365 Tailwind palette ratchet (CHECK 3.26) ενεργό — baseline **2,740/371** (Phase 4 DONE: Properties+Contacts+Building 23 files). ΟΧΙ raw palette utilities (`hover:bg-amber-100`, `text-red-600`, `dark:bg-*` κλπ) σε νέα/αγγιγμένα αρχεία. Χρήση semantic tokens (`bg-destructive`, `bg-muted`, CSS vars). Boy Scout υποχρεωτικό. Mapping table: ADR-365 §3.1.
- [SSoT Discovery — ADR-314 baseline](ssot-discovery-pending.md) — **STATUS: ALL_DONE** (2026-04-19, baseline 0/0/0 ALL GREEN dal 2026-04-20). Phase A-E completate.
- [Notification SSoT — Boy Scout Migration](pending-notification-migration.md) — **STATUS: ACTIVE** (2026-04-22). ~100 file usano ancora `useNotifications()` diretto. 3 domain hook esistenti (contacts/projects/files). Quando tocchi un file con `useNotifications` → menzionalo a Giorgio.
- [Firestore Orphan Indexes Cleanup](pending-firestore-orphan-indexes.md) — **STATUS: DEFERRED** (2026-04-29). 9 indici orfani in prod non nel JSON dopo deploy step (b) ADR-327. Zero impact. ADR-327 Phase 1 ora COMPLETO (a-i) → cleanup ora valutabile. Audit-first protocol; NEVER blind `--force`.

## Code Architecture
- [File size → EXTRACT, never trim](feedback_file_size_extract_not_trim.md) — When hook blocks for size: create new module, NEVER cut comments/code. Google SRP.
- [No hardcoded i18n defaultValue (SOS. N.11)](feedback_no_hardcoded_i18n_defaultvalue.md) — NEVER `defaultValue: 'literal text'` — only `defaultValue: ''`. Enforced by hook + ESLint (2026-04-05).

## Pre-commit Hook
- [Disable slow pre-commit checks](feedback_disable_slow_precommit.md) — No tsc/prettier/madge/eslint in hook. Run on-demand only.

## TSC — ΑΠΑΓΟΡΕΥΜΕΝΟ ΓΙΑ ΠΡΑΚΤΟΡΕΣ (N.17 — ΑΠΑΡΑΒΑΤΟ)
- [Προϋπολογισμός εκτέλεσης — tests **ΚΑΙ** βαριά scripts](test-execution-budget.md) — 🔴 **4 πυρήνες**: τρέξε ΜΟΝΟ τις σουίτες που άγγιξες, ΠΟΤΕ ολόκληρο subapp/`src` τοπικά (683 σουίτες γονάτισαν το PC, 2026-07-31). `jest.config.js` έχει `maxWorkers: 2` τοπικά — μην το αφαιρέσεις. Τρέξε ΜΙΑ φορά, κράτα την έξοδο σε αρχείο. 🆕 **ΜΕΡΟΣ Β (2026-08-03)**: `ssot:audit` και `ssot:discover:check` **ΠΟΤΕ** από πράκτορα. **Ένα βαρύ τη φορά.** ⚠️ **Τα bash scripts κάνουν buffer: κενό output αρχείο ΔΕΝ σημαίνει κόλλημα** — ποτέ επανεκκίνηση (Incident 2: 3 αντίγραφα ταυτόχρονα, 44′). ⚠️ **ΔΙΟΡΘΩΣΗ 03/08**: το «το τρέχει το hook» για το `ssot:audit` ήταν **ΨΕΥΔΕΣ** — το hook τρέχει CHECK 3.7 + 3.18· τον αριθμό του `ssot:audit` **δεν τον επικυρώνει καμία πύλη**. Κόστος μετά το **ADR-749**: ~60′ → **84,4s** (μία μηχανή αντί για τέσσερις).
- [ΠΟΤΕ tsc από πράκτορα](feedback_single_tsc_at_a_time.md) — ❌ ΑΠΑΓΟΡΕΥΕΤΑΙ να τρέχεις `tsc`/`tsc --noEmit`/typecheck (foreground ή background, 1 ή 100 αρχεία). Γράψε κώδικα & σταμάτα. ✅ jest επιτρέπεται. Τον TS έλεγχο τον κάνει ο Giorgio περιοδικά + pre-commit hook. Χάνεται τεράστιος χρόνος, τα σφάλματα είναι λίγα. CLAUDE.md N.17.

## Firestore Security
- **CHECK 3.10**: Every `query()` + `where()` MUST include `where('companyId', '==', companyId)` — otherwise permission-denied
- Baseline: `.firestore-companyid-baseline.json` (48 violations, 30 files, 2026-04-10)
- `npm run firestore:audit` — check progress vs baseline

## Language Rule (2026-05-17 — αλλαγή από Giorgio)
- Giorgio writes in Greek. Claude ALWAYS responds in **Greek**. NEVER English, NEVER Italian. See CLAUDE.md top section.

## User Preferences

### Vercel Deploy Limit — Work on localhost
- [No Vercel deploy when limit reached](feedback_no_vercel_deploy_limit.md) — When 100 deploys/day limit hit, work on localhost:3000. DO NOT push.
- [No push — Vercel queue overloaded 2026-03-14](feedback_no_push_vercel.md) — 100+ deployments stuck build queue. Only commit, NO push until further notice.

### "Safety checkpoint" = commit + push ONLY
- Does NOT mean BACKUP_SUMMARY.json or enterprise-backup.ps1
- Just: `git add` → `git commit` → `git push origin main`
- Backup ZIP ONLY when explicitly requested

## Key Learnings

### Environment Variables on Vercel
- NEVER use `echo` to pipe env vars — adds trailing newline
- USE `printf` instead: `printf "value" | npx vercel env add NAME production --yes`
- Always add `.trim()` in code as defensive measure

### Firestore: NEVER write undefined values
- Firestore accepts `null` but REJECTS `undefined`
- Every optional field must use `?? null`. Pattern: `reason: params.reason ?? null`
- For optional object fields: conditional spread `...(value ? { field: value } : {})`
- Fixed in: audit-service, appointment-module, operator-inbox-service, email-channel-adapter

### Shared Email Rendering Components
- Location: `src/components/shared/email/EmailContentRenderer.tsx`
- Extracted from AIInboxClient.tsx for reuse across AI Inbox, Operator Inbox
- Components: SafeHTMLContent, EmailContentWithSignature, RenderContentWithLinks
- Features: XSS protection (DOMPurify), 3 URL patterns, signature detection (ADR-073)

### OpenAI Structured Outputs — Strict Mode Rules
- NEVER use `oneOf`/`anyOf` at root level with `strict: true`
- Split discriminated unions into separate schemas, select by context
- ALL properties must be in `required` array
- Optional fields → nullable: `type: ['string', 'null']` AND listed in `required`
- ALL objects must have `additionalProperties: false`
- Use `stripNullValues()` before Zod validation
- Schemas: AI_MESSAGE_INTENT_SCHEMA, AI_DOCUMENT_CLASSIFY_SCHEMA
- Fixed in: ai-analysis-config.ts, OpenAIAnalysisProvider.ts

### Firestore Composite Indexes
- Queries with `.where().orderBy()` require composite index
- Deploy: `firebase deploy --only firestore:indexes --project pagonis-87766`
- Index building takes 2-5 min — may return empty during build
- FAILED_PRECONDITION disappears before index is fully populated

### Firebase CLI
- Installed globally. Project ID: `pagonis-87766`. User authenticated.

### Email Pipeline Architecture (ADR-070, ADR-071)
- Status: FULLY OPERATIONAL (2026-02-06)
- Mailgun webhook → `email_ingestion_queue` → `after()` triggers processing
- Routing rules: `system/settings` → `integrations.emailInboundRouting`
- `claimNextQueueItems()` uses composite index on `status` + `createdAt`
- AI Provider: OpenAI `gpt-4o-mini`. AI Inbox reads Firestore `messages` collection. IDs: `msg_email_XXXXX`

### Vercel Hobby Plan Limitations
- Cron: only daily, no hourly. Workaround: Next.js 15 `after()`
- CRITICAL: Default serverless timeout = 10s. Set `export const maxDuration = 60` for routes using `after()` with OpenAI
- `feedTelegramToPipeline` must be awaited (NOT fire-and-forget) before `after()`

### Project Structure
- Centralized systems: `docs/centralized-systems/README.md`
- ADR index: `docs/centralized-systems/reference/adr-index.md`
- Firestore collections SSoT: `src/config/firestore-collections.ts`
- Navigation: `src/config/smart-navigation-factory.ts`
- i18n locales: `src/i18n/locales/{en,el}/navigation.json`

### Vercel Environment Variables (Production)
- Email/AI vars set 2026-02-06: OPENAI_API_KEY, AI_PROVIDER=openai, OPENAI_TEXT_MODEL, OPENAI_VISION_MODEL, MAILGUN_WEBHOOK_SIGNING_KEY, MAILGUN_DOMAIN, MAILGUN_API_KEY

### ADR-145: Super Admin AI Assistant (2026-02-09)
- Status: OPERATIONAL. Super Admin: Giorgio Pagonis (Telegram: St€ F@no, userId: 5618410820)
- Registry: Firestore `settings/super_admin_registry` with 5-min cached resolver
- UC Modules: UC-010 (contact search+list), UC-011 (project status), UC-012 (send email), UC-013 (business stats), UC-014 (fallback)
- AI Prompt: `ADMIN_COMMAND_SYSTEM` in ai-analysis-config.ts
- RULE: Always update ADR files when changing admin system modules

### Workflow Rule: Always Update ADR Files
- Giorgio explicitly requested: update ADR files for every change
- ANY change to pipeline/admin/UC modules → update corresponding ADR
- Primary: ADR-145, ADR-134. Also ADR-080 changelog when relevant

### ADR-170: Attendance QR + GPS Geofencing + Photo (2026-02-09)
- Status: IMPLEMENTED — 14 new files, 5 modified, 0 TS errors
- Services: `src/services/attendance/`. API: `/api/attendance/`
- Worker: `/attendance/check-in/[token]` — public, mobile-first, no auth
- Firestore: `attendance_qr_tokens` (server-only write, Admin SDK)
- Security: HMAC-SHA256, daily rotation, withHeavyRateLimit
- Env: `ATTENDANCE_QR_SECRET` on Vercel production. Extends ADR-090 Phase 4A

### ADR-171: Autonomous AI Agent with Agentic Tool Calling (2026-02-10)
- Status: Phase 1 IMPLEMENTED
- Core: firestore-schema-map.ts (25 schemas), agentic-tool-definitions.ts (8 tools), agentic-tool-executor.ts, agentic-loop.ts (max 5 iter, 50s timeout), chat-history-service.ts (20 msgs, 24h TTL)
- Modified: pipeline-orchestrator.ts (executeAgenticPath), firestore-collections.ts (+AI_CHAT_HISTORY)
- Architecture: Admin commands → agentic loop → AI calls tools iteratively
- Firestore: `ai_chat_history`, key: `${channel}_${senderId}`

### Accounting Subapp — Phase 1 COMPLETE (2026-02-10)
- 10 modules for sole proprietor. Location: `src/subapps/accounting/` — portable, independent ADRs (ACC-xxx)
- ADRs: 11 (ACC-000 to ACC-010). Services: `createAccountingServices()` factory
- API: `/api/accounting/` — invoices, journal, vat, tax/estimate, bank, efka, assets, documents, setup
- AI Document Processing: OpenAIDocumentAnalyzer → gpt-4o-mini vision, 2 strict schemas
- myDATA ΑΑΔΕ: stub ready, credentials pending
- withStandardRateLimit: `segmentData?: { params: Promise<{ id: string }> }`

### TypeScript Check Workflow (ΑΝΑΘΕΩΡΗΘΗΚΕ 2026-06-29 — βλ. N.17)
- ❌ ΑΠΑΓΟΡΕΥΕΤΑΙ ο πράκτορας να τρέχει `tsc`/`tsc --noEmit`/typecheck (foreground ή background, ποτέ).
- Τον TypeScript έλεγχο τον κάνει ο Giorgio περιοδικά + το pre-commit hook στο commit. Ο πράκτορας: γράψε κώδικα & σταμάτα (jest επιτρέπεται).
- Known pre-existing errors (ignored): FloorplanGallery.tsx(727), ParkingHistoryTab.tsx(121,172), LayerCanvas.tsx(220)

## Pending Tasks
- Firebase IAM: DONE — `serviceusage.serviceUsageConsumer` role granted
- Diagnostic code in webhook GET endpoint can be cleaned up later
- Operator Inbox: polling → onSnapshot (requires Firestore rules for `ai_pipeline_queue`)
- [Accounting Pending Tasks](project_accounting_pending_tasks.md) — 9 features (2026-03-17), top: Invoice PDF, Email, APY Certificate
