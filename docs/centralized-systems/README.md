# 🏢 **CENTRALIZED SYSTEMS DOCUMENTATION**

> **Enterprise-Grade Architecture Documentation**
>
> Complete documentation για όλα τα κεντρικοποιημένα συστήματα της εφαρμογής

**📊 Quick Stats**: 34 Enterprise Systems + Accounting Subapp (11 ADRs) | 24,000+ Lines | Fortune 500 Quality

> **🆕 Latest**: ADR-260 Collection Names SSoT Centralization — 15+ files migrated from hardcoded strings to `COLLECTIONS.*`, Cloud Functions mirror, archive view for files (Google Drive pattern) (2026-04-09)

---

## 🏛️ **ARCHITECTURAL DECISIONS (ADRs)**

### 📐 **DOMAIN ADRs** (Consolidated)

| Domain ADR | Περιεχόμενο | Merged ADRs | Status |
|------------|-------------|-------------|--------|
| **[ADR-GEOMETRY](reference/adrs/ADR-GEOMETRY.md)** | Geometry & Math Operations | 26 ADRs | ✅ Active |

> **🎯 Domain ADR Pattern**: Αντί για πολλά μικρά ADRs, ομαδοποιούμε σε domain-based ADRs.
> Νέες αποφάσεις **ΠΡΟΣΤΙΘΕΝΤΑΙ** στο υπάρχον domain ADR αντί να δημιουργούν νέο αρχείο.

### 🎨 **KEY DECISIONS**

| ADR | Decision | Canonical Component | Deprecated | Date |
|-----|----------|---------------------|------------|------|
| **ADR-001** | Select/Dropdown Component | `@/components/ui/select` (Radix) | `EnterpriseComboBox` | 2026-01-01 |

| **ADR-781** | Ωμά i18n κλειδιά στο SSR HTML — **CHECK 3.51** | `scripts/lib/i18n-ssr/**` + `scripts/lib/i18n/locale-keys.js` | φρουρός render πάνω σε ετοιμότητα ns | 2026-08-09 |

> **🚫 ΑΠΑΓΟΡΕΥΣΗ (ADR-781)**: **ΜΗΝ** αρχικοποιείς ετοιμότητα μετάφρασης σε **σταθερά** που διορθώνει
> **μόνο** `useEffect` — δεν τρέχει σε SSR. Αρχικοποίησε **σύγχρονα**, όπως το `src/i18n/hooks/useTranslation.ts`:
> `useState(() => nsList.every(ns => isBundleComplete(lang, ns)))`.
> Το περιστατικό: **17 ωμά κλειδιά × 141 διαδρομές**, μόνιμα, στην παραγωγή, με **και τις πέντε** πύλες i18n
> πράσινες — γιατί όλες ρωτούν «**υπάρχει** το κλειδί;» και η μετάφραση **ήταν ήδη εκεί**.
> **SSoT κλειδιών locale**: `scripts/lib/i18n/locale-keys.js` (μην γράψεις τρίτο flatten).

> **🚫 PROHIBITION**: Νέα Select/Dropdown implementations **ΑΠΑΓΟΡΕΥΟΝΤΑΙ** εκτός Radix Select.
>
> **📍 Full Details**: [ADR Index](reference/adr-index.md#adr-001-selectdropdown-component)

---

## 🎯 **NAVIGATION INDEX**

### 📋 **QUICK ACCESS**

| Documentation Type | Location | Best For | Content |
|--------------------|----------|----------|---------|
| **📋 ADR Index** | [ADR Index](reference/adr-index.md) | **Quick lookup** | All 57 ADRs with categories |
| **🎯 Modular Docs** | **Below sections** | **Focused learning** | Organized by system type |
| **🔧 API Reference** | [API Quick Reference](reference/api-quick-reference.md) | **Implementation** | Import examples & usage |

---

## 🗂️ **ENTERPRISE DOCUMENTATION STRUCTURE**

### 🎨 **DESIGN SYSTEM**
- **[📋 Overview](design-system/index.md)** - Design system architecture & philosophy
- **[🎨 Design Tokens](design-system/tokens.md)** - Colors, spacing, typography, animations
- **[🔗 Hooks Ecosystem](design-system/hooks.md)** - 78+ enterprise hooks detailed
- **[🧱 UI Components](design-system/components.md)** - Enterprise UI components system

### 🏭 **SMART FACTORIES**
- **[📋 Overview](smart-factories/index.md)** - Smart factory architecture & guidelines
- **[📑 Tabs Factory](smart-factories/tabs-factory.md)** - Dynamic tab configuration generation
- **[🧭 Section List-Detail Layout (ADR-946)](reference/adrs/ADR-946-section-list-detail-layout.md)** - `SectionListDetail` + `SectionNavList` + `useUrlSection`: λίστα ενοτήτων με σύνοψη/μετρητή → ενότητα → πλαϊνό, για σελίδα ΜΙΑΣ εγγραφής (όχι καρτέλες· `?section=` στη διεύθυνση, drill-down στο κινητό)
- **[🧭 Navigation Factory](smart-factories/navigation-factory.md)** - Dynamic menu generation
- **[📖 Usage Guidelines](smart-factories/guidelines.md)** - When to use/avoid smart factories

### 🔄 **DATA SYSTEMS**
- **[📋 Overview](data-systems/index.md)** - Data management architecture
- **[🏠 Property Fields System](data-systems/property-fields.md)** - Extended property fields (layout, areas, features)
- **[✏️ Drawing System](data-systems/drawing-system.md)** - Line drawing, state machine
- **[🎯 Selection System](data-systems/selection-system.md)** - Multi-selection, marquee selection
- **[🔍 Filter System](data-systems/filter-system.md)** - Enterprise filtering & search
- **[📋 Entity Page State (ADR-203)](reference/adrs/ADR-203-entity-page-state-centralization.md)** - Centralized useEntityPageState hook (Projects, Buildings, Parking, Storages)
- **[🏢 Entity Systems](data-systems/entity-systems.md)** - Entity linking, uploads, ID generation
- **[🏭 Entity Creation Centralization (ADR-238)](reference/adrs/ADR-238-entity-creation-centralization.md)** - SSoT for entity creation: companyId, timestamps, audit, entity codes (PLANNING)
- **[🚨 Alert Engine](data-systems/alert-engine.md)** - Real-time monitoring & notifications
- **[🌍 Polygon System](data-systems/polygon-system.md)** - Geographic drawing engine
- **[🏗️ State Management](data-systems/state-management.md)** - Context providers & stores
- **[📧 Email/AI Ingestion](data-systems/email-ai-ingestion.md)** - Email webhooks & AI analysis
- **[📜 Entity Audit Trail (ADR-195)](reference/adrs/ADR-195-entity-audit-trail.md)** - Centralized change history: service-layer `EntityAuditService` + `useEntityAudit` hook, global admin view at `/admin/audit-log`, Phase 1 CDC `auditContactWrite` Cloud Function trigger (dual-write with `source: 'service' | 'cdc'`)
- **[🇪🇺 ESCO Professional Classification](reference/adrs/ADR-132-esco-professional-classification.md)** - EU ESCO occupations + skills taxonomy (ADR-132)
- **[👷 Attendance QR + GPS Verification](reference/adrs/ADR-170-attendance-qr-gps-verification.md)** - QR Code + GPS Geofencing + Photo Verification (ADR-170)
- **[📏 BOQ / Quantity Surveying](reference/adrs/ADR-175-quantity-surveying-measurements-system.md)** - Σύστημα Επιμετρήσεων: ΑΤΟΕ categories, cost engine, governance, UI (ADR-175)
- **[🏢 Floor Reference SSoT (ADR-903)](reference/adrs/ADR-903-floor-reference-ssot.md)** — `src/lib/floor/*` + `src/utils/floor-naming.ts`: **ένα** λεξιλόγιο στάθμης (`FloorKind`, πρότυπο Revit Level / IfcBuildingStorey: υπόγειο · ημιυπόγειο · ισόγειο · υπερυψωμένο · πυλωτή · όροφος · μεσοπάτωμα · σοφίτα · δώμα · απόληξη · θεμελίωση), **ένας** τύπος (`FloorRef { number, kind }`), **ένας** parser παλιών κειμένων (`parseLegacyFloor` — άγνωστο ⇒ `null`, ποτέ σιωπηλό 0), **μία** ετικέτα el/en (`useFloorLabel` στην UI · `floorLabelIn` στον server · `canonicalFloorLongName` για την αποθηκευμένη `longName`). ⚠️ **ΠΟΤΕ χειρόγραφο `${n}ος όροφος` / `'Ισόγειο'` / `Floor ${n}`** — το φρουρεί το `no-hand-floor-labels.test.ts`.
- **[💶 Property Price Resolver (ADR-777 Α6)](reference/adrs/ADR-777-unified-property-map-search.md)** — `src/lib/properties/price-resolver.ts`: ο **ΕΝΑΣ** κανόνας για «ποιος αριθμός είναι η τιμή αυτής της μονάδας, και τι σημαίνει όταν δεν υπάρχει». `resolveDisplayPrice` (διακριτή ένωση priced/missing, κάθε ποσό με `source`) · `getEffectivePrice` (προβολή) · `totalPrice` (άθροισμα με **κλειστή λογιστική**) · `priceSortKey` (`number | null` για comparators). Δέχεται **δομικά** και τα δύο `Property` **και** parking/storage — μην γράψεις adapter. ⚠️ **ΠΟΤΕ `?? 0` σε τιμή**: «δεν έχει τιμή» ≠ «κοστίζει 0 €», και το 0 την κατατάσσει ως τη φθηνότερη.
- **[🎬 Κοινός κωδικοποιητής MP4 (ADR-957 Φ1)](reference/adrs/ADR-957-video-composition-engine.md)** — `src/lib/media/video-encoding/`: ο **ΕΝΑΣ** κωδικοποιητής βίντεο του έργου. `detectEncodableVideoCodec` (H.264 → VP9, **ανά πραγματική διάσταση**) · `encodeCanvasVideo` (ο καλών ζωγραφίζει το καρέ `i` σε canvas· ο κωδικοποιητής κρατά codec, mux, keyframe/δευτερόλεπτο, backpressure, πρόοδο, ακύρωση). Ρυθμίσεις στο `VIDEO_ENCODING` του `src/config/media-constants.ts`. Καταναλωτές: εξαγωγή κίνησης 3D (`MP4Exporter.ts`, ADR-366) και, στη συνέχεια, η μηχανή σύνθεσης (ADR-957). ⛔ Το `mediabunny` (MPL-2.0, εξαίρεση `mediabunny-mpl`) εισάγεται **μόνο** εδώ — φρουρός: module `video-encoding` στο `.ssot-registry.json`. ⚠️ Το `new Quality(n)` με σκέτο αριθμό είναι **επίπεδο 0…1**, όχι bitrate — για bits/s: `new Quality({ bitrate })`.
- **[🎞️ Μηχανή σύνθεσης βίντεο (ADR-957 Φ2)](reference/adrs/ADR-957-video-composition-engine.md)** — `src/lib/media/video-composer/`: η **ΜΙΑ** μηχανή «χρονολόγιο σκηνών → καρέ → MP4» (ADR-956 Δ35). Σχήμα `VideoTimeline` (v1, κεφάλαια από την αρχή, γεωμετρία σε κλάσματα του καρέ) · `renderTimelineFrame` (η **ίδια** συνάρτηση για προεπισκόπηση **και** εξαγωγή, Δ20α· ντετερμινιστική) · `composeTimelineVideo` (πάνω στο `encodeCanvasVideo`) · `chapterDescriptionLines` (κεφάλαια YouTube). Μεγέθη εξόδου στο `VIDEO_OUTPUT_PROFILES` (`media-constants.ts`). Αναδίπλωση με το κοινό `src/lib/text/text-wrap-lines.ts`, καμπύλες από `src/lib/motion/`. ⛔ Εισαγωγή **μόνο** από την πόρτα `@/lib/media/video-composer` — φρουρός: module `video-composer` στο `.ssot-registry.json`.

- **[🔒 Mandate Conflict — η εντολή ως κατάληψη πόρου (ADR-832)](reference/adrs/ADR-832-mandate-as-resource-occupancy.md)** — `src/lib/mandate/mandate-conflict.ts`: ο **ΕΝΑΣ** κριτής για «συγκρούονται αυτές οι δύο εντολές;». Ο κανόνας είναι `ίδιος πόρος ∧ επικάλυψη χρόνου ∧ ασύμβατοι τρόποι` — κατά λέξη το `EXCLUDE USING GIST` της PostgreSQL, με **τρίτο** σκέλος τον πίνακα shared/exclusive (`lockModeFor` · `modesCompatible`, `types/listing-agreement.ts`) που η PostgreSQL δεν χρειάζεται επειδή τα κλειδώματά της είναι πάντα αποκλειστικά. 🔑 **Ο πόρος είναι `(ακίνητο × πράξη)`**, όχι το ακίνητο: αποκλειστική **πώλησης** δεν εμποδίζει εντολή **εκμίσθωσης** (άρθρο 200 §4 Ν.4072/2012 · RESO `Right To Sell` ≠ `…To Lease`). Τρέχει σε **τέσσερα** σημεία — υποβολή αιτήματος · αποδοχή **μέσα σε συναλλαγή** · `setOwnerPropertyMandate` · και η **οθόνη**, μέσω `mandate-occupancy-notice.ts`, που δείχνει *«ο Χ κρατά αποκλειστική πώλησης ως 12/03 — ελεύθερο από τότε»* **πριν** πατήσει ο άνθρωπος. ⚠️ **ΠΟΤΕ χειρόγραφο «έχει ήδη εντολή;»** (`mandate.kind !== 'self'`, `mandates.length > 0`): ήταν το ελάττωμα — έκρινε **τρία στα τέσσερα** σενάρια λάθος. ⚠️ **`bindingMandates`, ποτέ `activeMandates`**, στους καλούντες: ο χρόνος ανήκει στον κριτή, και το χρονικό φίλτρο **έκρυβε** τις χαλασμένες εντολές («άγνωστο» → «καθαρό»). ⛔ Το `mandatesExpireAt` είναι **ευρετήριο**, ποτέ κριτής.

### 🧮 **ACCOUNTING SUBAPP** ✨ **NEW — Phase 1 Complete**
- **[📋 Founding Decision (ADR-ACC-000)](../../src/subapps/accounting/docs/adrs/ADR-ACC-000-founding-decision.md)** - Enterprise Accounting Subapp architecture
- **[📊 Chart of Accounts (ADR-ACC-001)](../../src/subapps/accounting/docs/adrs/ADR-ACC-001-chart-of-accounts.md)** - 24 expense/income categories + myDATA/E3 codes
- **[🧾 Invoicing System (ADR-ACC-002)](../../src/subapps/accounting/docs/adrs/ADR-ACC-002-invoicing-system.md)** - 7 document types + withholding tax
- **[🏛️ myDATA/ΑΑΔΕ (ADR-ACC-003)](../../src/subapps/accounting/docs/adrs/ADR-ACC-003-mydata-aade-integration.md)** - Electronic document transmission
- **[💰 VAT Engine (ADR-ACC-004)](../../src/subapps/accounting/docs/adrs/ADR-ACC-004-vat-engine.md)** - Quarterly returns + deductibility
- **[🤖 AI Document Processing (ADR-ACC-005)](../../src/subapps/accounting/docs/adrs/ADR-ACC-005-ai-document-processing.md)** - OpenAI Vision expense tracker (IMPLEMENTED)
- **[🏥 EFKA Tracking (ADR-ACC-006)](../../src/subapps/accounting/docs/adrs/ADR-ACC-006-efka-contribution-tracking.md)** - Social security contributions
- **[🏗️ Fixed Assets (ADR-ACC-007)](../../src/subapps/accounting/docs/adrs/ADR-ACC-007-fixed-assets-depreciation.md)** - Depreciation engine
- **[🏦 Bank Reconciliation (ADR-ACC-008)](../../src/subapps/accounting/docs/adrs/ADR-ACC-008-bank-reconciliation.md)** - CSV import + smart matching
- **[📊 Tax Engine (ADR-ACC-009)](../../src/subapps/accounting/docs/adrs/ADR-ACC-009-tax-engine.md)** - Income tax + prepayment + brackets
- **[🔌 Portability (ADR-ACC-010)](../../src/subapps/accounting/docs/adrs/ADR-ACC-010-portability-abstraction-layers.md)** - Abstract interfaces for standalone deployment
- **[📋 Service Presets (ADR-ACC-011)](../../src/subapps/accounting/docs/adrs/ADR-ACC-011-service-presets.md)** - Predefined service templates for invoicing
- **[🤝 OE Partnership (ADR-ACC-012)](../../src/subapps/accounting/docs/adrs/ADR-ACC-012-oe-partnership-support.md)** - Ομόρρυθμη Εταιρεία — discriminated union, per-partner tax/EFKA

> **📍 Location**: `src/subapps/accounting/` — Portable subapp with independent ADR numbering (ACC-xxx)

### 📊 **REPORTS & ANALYTICS**
- **[📊 Dynamic Report Builder (ADR-268)](reference/adrs/ADR-268-dynamic-report-builder/ADR-268.md)** - Cross-entity tabular reports, 25 domains, filters, grouping, charts, PDF/Excel export
- **[📈 Gantt & Construction Reports (ADR-266)](reference/adrs/ADR-266-gantt-construction-reports.md)** - Gantt chart, S-Curve, EVM Dashboard, Resource Histogram, Critical Path, Schedule Alert Rules (7 rules incl. Weather Risk via Open-Meteo), Cron auto-check, Portfolio Dashboard (`/construction/portfolio`)

### 🤖 **AI ARCHITECTURE**
- **[📋 AI Suite Overview](ai/README.md)** - Enterprise AI automation platform (ADR-169)
- **[🔄 Universal Pipeline](ai/pipeline.md)** - 7-step pipeline + cross-cutting patterns
- **[📁 Use Cases](ai/use-cases/)** - UC-001~UC-008 (ραντεβού, τιμολόγια, έγγραφα, ακίνητα, reports, dashboards)
- **[🏗️ Pipeline Implementation (ADR-080)](reference/adrs/ADR-080-ai-pipeline-implementation.md)** - Phase 1 core infrastructure
- **[📬 Operator Inbox (UC-009)](ai/use-cases/UC-009-internal-operator-workflow.md)** - Human approval UI for pipeline proposals (Levels 1-3)
- **[📜 Module Contracts](ai/contracts.md)** - Zod schemas, versioning, thresholds
- **[⚡ Reliability](ai/reliability.md)** - State machine, queue, DLQ, retries
- **[📊 Observability](ai/observability.md)** - Correlation IDs, metrics, alerts
- **[🔒 Security](ai/security.md)** - Prompt injection, tenant isolation, attachment safety
- **[🏛️ Governance](ai/governance.md)** - Prompt/model registry, drift monitoring, runbooks
- **[📋 Prerequisites](ai/prerequisites.md)** - PRE-001~PRE-005 (calendar, leads, procurement)

### 🏢 **TENANT ORG STRUCTURE & ROUTING**
- **[ADR-326 — Tenant Org Structure + Departmental Routing](../../adrs/ADR-326-tenant-org-structure-departmental-routing.md)** — L1/L2/L3 org hierarchy, per-dept notification routing, onboarding wizard, AI agent tools. **SUPERSEDES ADR-198** (ACCOUNTING_NOTIFY_EMAIL env var).
  - Canonical: `src/services/org-structure/org-routing-resolver.ts` (resolver cascade)
  - Onboarding: `src/services/onboarding/` + `/onboarding/organization` wizard
  - AI tools: `src/services/ai-pipeline/tools/handlers/org-structure-handler.ts`
  - Status: ✅ **FULLY IMPLEMENTED** (Phases 0-9, 2026-04-26)

### 📡 **OMNICHANNEL COMMUNICATIONS**
- **[📱 Meta Omnichannel (ADR-174)](reference/adrs/ADR-174-meta-omnichannel-whatsapp-messenger-instagram.md)** - WhatsApp + Messenger + Instagram integration
- **[💬 Telegram Pipeline (ADR-134)](reference/adrs/ADR-134-uc-modules-expansion-telegram-channel.md)** - Telegram webhook + CRM + AI pipeline
- **[📧 Email Pipeline (ADR-070)](reference/adrs/ADR-070-email-ai-ingestion-pipeline.md)** - Mailgun webhook + email processing
- **Channels**: Email ✅ | Telegram ✅ | WhatsApp ✅ (AI + buttons) | Messenger (pending) | Instagram (pending)

### 🖼️ **UI SYSTEMS**
- **[📋 Overview](ui-systems/index.md)** - User interface systems architecture
- **[📸 Photo System](ui-systems/photo-system.md)** - Media management & display
- **[🔍 Search System](ui-systems/search-system.md)** - Unified search experience
- **[📄 Enterprise Headers](ui-systems/enterprise-headers.md)** - Header component system
- **[🖼️ Overlays](ui-systems/overlays.md)** - Crosshairs, rulers, visual feedback
- **[🎨 Canvas System](ui-systems/canvas-system.md)** - Coordinates, transforms, rendering
- **[🔲 Fullscreen Container (ADR-241)](reference/adrs/ADR-241-fullscreen-container-centralization.md)** - Centralized useFullscreen hook + FullscreenContainer component (overlay/dialog modes)
- **[🖼️ Section Frame + `Card asChild` (ADR-777 §8.87.10)](reference/adrs/ADR-777-unified-property-map-search.md)** - `@/components/ui/section-frame` (`SectionFrame`): ενότητα με τίτλο = **μία** επιφάνεια (`Card`) + επικεφαλίδα + ορόσημο με όνομα (`aria-labelledby` δεμένο μέσα). Ό,τι δεν είναι ενότητα με τίτλο (γραμμή λίστας, κάρτα οντότητας, σκελετός, `fieldset`) ⇒ `<Card asChild><article …/></Card>`. ⛔ ΜΗΝ γράψεις `rounded-* border border-border bg-card p-4` με το χέρι
- **[↔️ Scroll Rail (ADR-896 §7Α.5)](reference/adrs/ADR-896-professionals-directory-map.md)** - `@/components/ui/scroll-rail`: μία γραμμή που κυλά οριζόντια (τσιπ, κατηγορίες), βελάκια ◀ ▶ μόνο με ποντίκι και μόνο προς κρυμμένο περιεχόμενο, σβήσιμο άκρης, snap. Συνθέτει `useScrollEdges` + `scroll-edge-fade` (ADR-777 §8.79) + `lib/a11y/reveal-in-scroll` (`revealInlineWithin`: κύλιση **μόνο** του δοχείου). ⛔ ΜΗΝ γράψεις νέο `overflow-x-auto` + βελάκια με το χέρι, ούτε carousel (Embla) για τσιπ

### ⚒️ **TOOLS**
- **[📋 Overview](tools/index.md)** - Drawing tools, keyboard shortcuts, interactions

### 🎯 **DXF SNAP & ALIGNMENT** (Snapping / POLAR Tracking Traces)
- **[🧲 Snap System Master (ADR-378)](reference/adrs/ADR-378-snap-system-master-architecture.md)** - One production snap engine (`getGlobalSnapEngine` → `ProSnapEngineV2` → `SnapEngineRegistry` + 26 sub-engines). Registry-enforced (`snap-engine` module).
- **[🧠 Unified BIM Cursor Snap (ADR-514)](reference/adrs/ADR-514-unified-bim-cursor-snap.md)** - One tool-agnostic BIM placement brain (`resolveBimCursorSnap`, preview≡commit). Registry-enforced (`bim-cursor-snap`).
- **[📏 Alignment Traces SSoT (ADR-572)](reference/adrs/ADR-572-alignment-traces-ssot-audit.md)** - The dashed POLAR/alignment inference lines: ONE engine (`resolveTrackingSnap` → `composeTrackingSnap`), one store, shared 2D+3D painters, one `overlay-line-style` token file. **Registry-enforced** (`alignment-tracking` module, 2026-07-05) + §8 full-unification map (angle-quantize / perpendicular-foot / line-projection / rotate ORTHO-POLAR / naming).

### 🏗️ **INFRASTRUCTURE**
- **[📋 Overview](infrastructure/index.md)** - Performance, logging, auth systems
- **[💾 Enterprise Backup & Restore](../../adrs/ADR-313-enterprise-backup-restore.md)** - ADR-313: Manifest-driven backup/restore with schema evolution

### 🔐 **SECURITY**
- **[📋 Overview](security/index.md)** - Authentication, authorization, environment security

### ⚙️ **CONFIGURATION**
- **[📋 Overview](configuration/index.md)** - Configuration systems overview
- **[🏗️ DXF Configuration](configuration/dxf-config.md)** - CAD-specific settings
- **[📱 App Configuration](configuration/app-config.md)** - Global application settings
- **[⚙️ Settings Management](configuration/settings.md)** - User preferences & overrides

### 📚 **REFERENCE**
- **[🔗 API Quick Reference](reference/api-quick-reference.md)** - Complete imports & usage
- **[📖 Import Examples](reference/import-examples.md)** - Code examples cheatsheet
- **[🛠️ Troubleshooting](reference/troubleshooting.md)** - Common issues & solutions

---

## 🚀 **GETTING STARTED**

### 🔍 **QUICK SYSTEM LOOKUP**

**Need specific system info?** Use the quick navigation:

| System Category | Quick Links |
|-----------------|-------------|
| **UI Styling** | [Design Tokens](design-system/tokens.md), [Hooks](design-system/hooks.md) |
| **Dynamic Configuration** | [Smart Factories](smart-factories/index.md), [Guidelines](smart-factories/guidelines.md) |
| **Data & State** | [Alert Engine](data-systems/alert-engine.md), [State Management](data-systems/state-management.md) |
| **Contact / CRM** | [ESCO Classification](reference/adrs/ADR-132-esco-professional-classification.md), [Personas](reference/adrs/ADR-121-contact-persona-system.md) |
| **Components** | [Photo System](ui-systems/photo-system.md), [Search](ui-systems/search-system.md) |
| **Τιμή ακινήτου** | `src/lib/properties/price-resolver.ts` — [ADR-777 Α6](reference/adrs/ADR-777-unified-property-map-search.md) · εμφάνιση · άθροισμα · ταξινόμηση · φίλτρο, **από ένα σημείο** |

### 📖 **RECOMMENDED READING ORDER**

1. **Architecture Overview** → [Design System Index](design-system/index.md)
2. **Core Patterns** → [Smart Factories Overview](smart-factories/index.md)
3. **Implementation** → [API Reference](reference/api-quick-reference.md)
4. **Specific Systems** → Choose relevant category above

---

## 🔗 **CROSS-REFERENCES**

### 📋 **RELATED DOCUMENTATION**

- **[📋 ADR Index](reference/adr-index.md)** - Complete list of all 57 ADRs with categories
- **[🔧 API Quick Reference](reference/api-quick-reference.md)** - Import examples & usage patterns
- **[📁 DXF Architecture](../src/subapps/dxf-viewer/docs/architecture/)** - DXF-specific documentation
- **[⚙️ Settings System](../src/subapps/dxf-viewer/docs/settings-system/)** - Settings architecture details

### 🎯 **EXTERNAL REFERENCES**

- **Design System Inspiration**: Microsoft Fluent, Google Material, Adobe Spectrum
- **Smart Factory Patterns**: Gang of Four Design Patterns
- **Enterprise Architecture**: Fortune 500 best practices

---

## 📈 **DOCUMENTATION METRICS**

| Metric | Value | Status |
|--------|-------|---------|
| **Total Systems** | 32 + Accounting (11 ADRs) | ✅ **Complete** |
| **Total ADRs** | 148 + 11 ACC | ✅ **Documented** |
| **Total Code Lines** | 25,000+ | ✅ **Enterprise** |
| **Documentation Files** | 30+ | ✅ **Modular** |
| **Cross-Links** | 60+ | ✅ **Interconnected** |

---

> **💡 Tip**: Bookmark this page για quick navigation στα centralized systems!
>
> **🔄 Last Updated**: 2026-04-09
>
> **👥 Maintainers**: Γιώργος Παγώνης + Claude Code (Anthropic AI)