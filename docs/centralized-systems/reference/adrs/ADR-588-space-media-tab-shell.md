# ADR-588: Space Media Tab Shell SSoT (`EntityMediaFilesTab`)

## Status
✅ **ACTIVE — 2026-07-16 (Phase 2)** — De-duplication of the copy-pasted Parking ↔ Storage detail tabs under `src/components/space-management/{ParkingPage/ParkingDetails,StoragesPage/StorageDetails}/tabs/`.

- **Phase 1 (2026-07-08)** — (1) the four **media** tab pairs (Photos / Videos / Documents / Floorplan) collapsed onto one generic shell + per-entity binding + per-tab config; (2) the **general** tab pair de-duplicated conservatively via shared primitives (labelled select, building-link labels, save-ref hook) **without** unifying the divergent form logic. jscpd: **27 clones / 347 dup lines → 10 clones / 115 dup lines**.
- **Phase 2 (2026-07-16)** — the general-tab follow-up Phase 1 deferred: the two tabs adopt the **`useVersionedSave` SSoT** (SPEC-256A) instead of hand-rolling the 409 retry, and the remaining shared logic moves into `space-info` primitives + hooks. The **God-shell is still refused** — the two forms stay separate, only primitives are shared. jscpd on the pair: **10 clones / 115 dup lines → 0 clones / 0 dup lines** (verified). Repo-wide: **3149 → 3107 clones**.

**Related:**
- **ADR-031** (Canonical File Storage System) — `EntityFilesManager`, the centralized files engine every media tab already wrapped. Behaviour unchanged.
- **ADR-585** (Domain Card View-Model Hook) — same shell+binding archetype for the spatial cards (`domain/cards`); sibling de-dup in the same 2026-07-08 sweep.
- **ADR-586** (Meta Webhook Shared Core) — same sweep, communications bucket (core + thin adapters).
- **ADR-584** (jscpd Clone Ratchet, CHECK 3.28) — the token-based detector that surfaced these twins and gates re-introduction.
- **ADR-187** (Floor-level floorplans) — the floorplan tab this refactor preserves.

---

## Context

Parking spots and Storage units are the same spatial archetype and each carried **four near-identical media tabs**, each a thin wrapper over the centralized `EntityFilesManager` (ADR-031). jscpd (min-tokens 50) measured **27 exact clones / 347 duplicated lines (20.52%)** between the two `tabs/` folders.

The duplicated bodies were, verbatim across the Parking/Storage twins:
- `useAuth` + `useCompanyId` resolution and the `!companyId || !currentUserId` sign-in guard.
- The `<section className="p-2"><EntityFilesManager …/></section>` render.
- **Floorplan additionally** carried a byte-identical `companyDisplayName` fetch block (`useState` + `useEffect` + `getCompanyById`, "prefer companyName → tradeName → id") — a **third** copy of a pattern also living in `FloorFloorplanInline`.

Only a handful of axes genuinely differ per entity/tab: entity type, label field (`number` vs `name`), `projectId`, i18n namespace, `purpose`, file `category`/`domain`, `displayStyle`, accepted types, and the entry-point filters.

A **real SSoT audit (grep)** confirmed the files engine (`EntityFilesManager`) was already the SSoT — the duplication was **wrapper boilerplate only**. Storage's `storage-general-tab-config.ts` already signalled the config-extraction direction.

Big-player practice (Figma / Revit component registries) is exactly **one presentational shell + per-instance config/binding** — so the fix generalises that, not a new files engine.

---

## Decision

New shared module **`src/components/space-management/shared/tabs/`**:

| File | Owns |
|---|---|
| `EntityMediaFilesTab.tsx` | Generic presentational shell. Wires auth/company context + sign-in guard, then renders `EntityFilesManager`. Composes `purpose` as `` `${binding.purposePrefix}-${media.purposeKey}` `` (→ `parking-photo`, `storage-floorplan` = `FLOORPLAN_PURPOSES.STORAGE`, etc.). |
| `entity-media-binding.ts` | Per-entity binding: `parkingMediaBinding(parking)` / `storageMediaBinding(storage)` → `{ entityType, entityId, entityLabel, projectId, i18nNamespace, purposePrefix }`. |
| `media-tab-configs.ts` | Per-tab config literals: `PHOTOS_MEDIA_CONFIG`, `VIDEOS_MEDIA_CONFIG`, `DOCUMENTS_MEDIA_CONFIG`, `FLOORPLAN_MEDIA_CONFIG` (domain/category/purposeKey/displayStyle/accept/entry-point/signInKey/needsCompanyName). Config-only data file. |

> 📁 **Moved 2026-11-17 (ADR-916 Φ-Ε1 Proposal 1, `65312cee`)**: `entity-media-binding.ts` · `media-tab-configs.ts` · `media-tab-scope.ts` now live in **`src/lib/files/media-tabs/`**, and `upload-scope.ts` in **`src/lib/files/`** — pure policy, read by server judges too (the dossier share reach). `EntityMediaFilesTab.tsx` stays here. Older changelog lines keep the paths of their day.

Plus **`src/hooks/useCompanyDisplayName.ts`** — SSoT for the "fetch company → display name" pattern (eliminates the Floorplan third copy; available for the `FloorFloorplanInline` copy to adopt on next touch — Boy-Scout, N.0.2).

### General tab — shared primitives (conservative, no God-shell)
The `GeneralTab` pair genuinely diverges (fields, mutation gateways, realtime events — see *Out of scope*), so instead of one shell they now **share small entity-agnostic primitives**, exactly as a big-player form library does (Revit/Figma reuse field primitives, not whole forms):

| SSoT | Replaces (identical clone) |
|---|---|
| `components/shared/forms/LabeledSelect.tsx` (`size="sm"`) + `lib/forms/select-options.ts` (types) + `lib/forms/translate-options.ts` | The type + status `<Select>` blocks (4 identical blocks across the pair). Was `space-info/OptionSelectField` until 2026-12-07 (Φ3, see changelog): now the ONE app-wide labelled Radix Select; the `{ value, labelKey }[]` lists are `LabelKeyOption<T>`, translated once with `translateOptions`. |
| `components/shared/space-info/building-link-labels.ts` | `buildBuildingLinkLabels(t)` — the byte-identical 10-key `entityLinks.building.*` label block passed to `useEntityLink` (ADR-200). |
| `hooks/useSaveHandlerRef.ts` | The identical `onSaveRef.current = handleSave` registration effect. **3 consumers** migrated (Parking + Storage + `building-management/tabs/GeneralTabContent`, Boy-Scout N.0.2). |

### Thin per-tab wrappers (contract preserved)
The eight tab files (`ParkingPhotosTab`, `StoragePhotosTab`, …) keep their **exported name, prop shape and mapping-key contract** (`PARKING_COMPONENT_MAPPING` / `STORAGE_COMPONENT_MAPPING` / `mappings/index.ts` and `unified-tabs-factory` string keys are untouched). Each body becomes one line:
```tsx
<EntityMediaFilesTab binding={parkingMediaBinding(parking)} media={PHOTOS_MEDIA_CONFIG} />
```
The differing tokens (parking↔storage, config const) keep the thin wrappers **below the 50-token clone threshold** — empirically verified: `jscpd` on any two thin wrappers = **0 clones**.

### Google-level normalisations (not just de-dup)
- **Floorplan** previously rendered **blank** (`return null`) when unauthenticated → now shows the same sign-in message as the other tabs (strictly better UX; new keys `auth.signInToViewFloorplans`).
- **Documents** previously used **hardcoded Greek** strings (with `eslint-disable custom/no-hardcoded-strings`) → now i18n (`auth.signInToViewDocuments`). The `eslint-disable` headers are gone (N.11).
- Sign-in `<p>` padding was inconsistent (`p-4` vs `p-2`) → unified to `p-4 text-center`.
- Floorplan accepted-types unified to the **superset** (parking's, incl. `application/dxf, image/vnd.dxf`) — harmless widening, both tabs are DXF-intended.

### Out of scope (deliberate)
`ParkingGeneralTab` ↔ `StorageGeneralTab` genuinely diverge — different fields (`location` vs `floorId`/`price`/`millesimalShares`), different mutation gateways (`*ParkingWithPolicy` vs `*StorageWithPolicy`) and `RealtimeService` events. A single God-shell over two different schemas is **not** big-player practice (Revit/Figma keep per-type forms, share only primitives). **This constraint still holds after Phase 2** — the two tabs remain separate components with separate schemas; only entity-agnostic primitives are shared.

Phase 1 additionally deferred the `useVersionedSave` adoption ("adopting it rewrites the divergent create/edit save path and needs a render/behaviour verify"). **Phase 2 closes that item** — see below.

---

## Decision — Phase 2 (general tab)

A real SSoT audit (grep) found the biggest remaining clone was **not** new duplication to extract but an **existing SSoT the two tabs never adopted**: `hooks/useVersionedSave.ts` (SPEC-256A), already used by `building-management/tabs/GeneralTabContent` and `projects/general-tab/GeneralProjectTab`. Both space tabs hand-rolled the same `versionRef` + `try/catch 409` + retry-without-`_v` block instead.

| SSoT | Owns | Replaces |
|---|---|---|
| `hooks/useVersionedSave` *(adopted, pre-existing)* | `_v` injection, forward-only version tracking, silent last-write-wins retry on 409 | The hand-rolled `versionRef` + inline 409 retry in **both** tabs |
| `hooks/useSpaceGeneralSave` | Create-or-update dispatch + error→`false` + save-ref registration (wraps `useSaveHandlerRef`) | The identical `handleSave` try/catch in both tabs |
| `hooks/useSpaceNameSuggestion` | ADR-233 createMode auto-naming: seed-on-mount, `nameManuallyChanged` tracking, re-derive on type/area | The 3 hand-rolled handlers + seed effect in both tabs |
| `space-info/space-payload-builder` | The POST/PATCH payload rules: trim, diff-vs-current, cleared→`null` vs omit, `buildSpaceRealtimeUpdates` | The two hand-rolled payload blocks (the subtle rules had already drifted) |
| `space-info/SpaceCoreFields` | The three fields every space has — type + status + area — and their label keys | 3 duplicated field blocks per tab |
| `space-info/SpaceFloorCard` | The `FloorSelectField` card shell (byte-identical in both) | The floor card in both tabs |
| `space-info/LabeledInputField` | The labelled text/number input — sibling of `LabeledSelect size="sm"` | name / area / price fields |
| `space-info/space-general-tab-contracts` | `SpaceGeneralTabProps` — the isEditing/onSaveRef/createMode contract | The identical props block in both configs |
| `space-info/DescriptionNotesCard` *(API tightened)* | Now takes `form` + `onChange` + `t` and resolves its own labels | The identical 6-prop wiring block in both tabs |

**Canonical form field.** Parking's form state renamed `number` → **`name`** so both forms expose the same suggestible shape; the mapping back to the spot's `number` happens where the payload is built. Internal only — the component's public props are unchanged.

**Per-entity config symmetry.** `parking-general-tab-config.ts` now mirrors `storage-general-tab-config.ts` (props, form state, option lists, defaults, `buildFormState`) — the direction Phase 1 noted Storage had already signalled.

### Google-level normalisations (Phase 2)
- **`_v` is now declared** on `ParkingSpot` and `Storage` (`_v?: number`, lazy per SPEC-256A) — both tabs previously reached it via an `as unknown as { _v?: number }` double-cast. The API routes already return it.
- **Parking's type label key drifted**: the createMode seed used a dynamic `` t(`types.${v}`) `` while its option list used `general.types.*` — two parallel i18n blocks. Now both resolve through the option list's `labelKey` (verified: all 24 type/status keys resolve in el + en).
- **Arbitrary Tailwind colour removed**: both tabs hardcoded `text-[hsl(var(--text-success))]`; `SpaceFloorCard` uses `colors.text.success` (ADR-365 SSoT). Parking's `eslint-disable design-system/enforce-semantic-colors` header is gone.
- **Telemetry improved**: the save failure now logs under each tab's own module logger rather than a duplicated per-entity message string.

---

## Consequences
- **+** *(Phase 2)* The general tab pair is at **0 clones / 0 duplicated lines**. `ParkingGeneralTab` 429 → 299 lines, `StorageGeneralTab` 413 → 350.
- **+** *(Phase 2)* The 409 last-write-wins retry now has **one** implementation for all four entity general tabs (parking, storage, building, project) — a divergence here was a correctness risk, not just duplication.
- **~** *(Phase 2)* The two tabs have **no automated tests** — none existed before either. Verification was jscpd + ESLint + i18n key resolution + line-by-line behaviour diff against the originals. A render/behaviour smoke test of both tabs (create + edit + 409 path) is the honest next step.
- **+** jscpd across both `tabs/` folders + shared: **27 → 10 clones** (347 → 115 dup lines). Ratchet advances.
- **+** 4 media-tab pairs → 1 shell + config; general tab pair shares 3 new primitives without merging its divergent logic.
- **+** `useCompanyDisplayName` / `LabeledSelect` (ex-`OptionSelectField`) / `buildBuildingLinkLabels` / `useSaveHandlerRef` are reusable SSoTs (the save-ref hook already has 3 consumers; `FloorFloorplanInline` can adopt `useCompanyDisplayName` on next touch).
- **+** i18n coverage gaps (Documents / Floorplan sign-in) closed for both `parking` and `storage` namespaces (el + en); Documents `eslint-disable no-hardcoded-strings` removed (N.11).
- **~** Adding a new space entity (e.g. a future "Locker") = one media binding + reuse of the 4 configs; a new media kind = one config constant.
- **~** jscpd self-guard (N.18) on all new/changed files: **0 clones** — no sibling twins introduced.

---

## Changelog
- **2026-12-07 (Φ3 της ενοποίησης «Select με ετικέτα», 5e · ADR-884 §4.10)** — Το `OptionSelectField` **σβήστηκε**: ήταν δεύτερο «ετικέτα + Radix Select» δίπλα στο `@/components/shared/forms/LabeledSelect`, με ετικέτα **χωρίς** `htmlFor`, `v as T` και `<fieldset>` χωρίς `<legend>` γύρω από ΕΝΑ πεδίο. Οι 5 κλήσεις (`SpaceCoreFields` ×2 · `parking-tab-forms` ×3) καλούν πλέον `LabeledSelect size="sm"` με `value={x || null}` (το `''` = «δεν διαλέχτηκε» μένει στους τύπους τομέα· μπαίνει ως `null` ⇒ placeholder, και η επιλογή βγαίνει πάντα τυπωμένη). Το `LabeledSelect` απέκτησε `size` = **ο τύπος του `SelectTrigger`** (token `componentSizes.dropdown.trigger`, όχι νέες κλάσεις· στο `sm` η ετικέτα `text-xs` muted) και `id?` με `useId()` ως εφεδρεία. Ο τύπος `{ value, labelKey }` μετονομάστηκε σε **`LabelKeyOption<T>`** (`lib/forms/select-options.ts`: leaf, **μόνο τύποι**, μαζί με το `SelectOption`· η συνάρτηση `translateOptions` ζει **χωριστά** στο `lib/forms/translate-options.ts`, γιατί η πύλη 3.34 G ακολουθεί το module, όχι το `import type`: όσο ζούσαν μαζί, οι διαδρομές που ήθελαν μόνο τον τύπο (`/o/[workspace]/catalog/imports` · `/offers/[offerId]/tour` · `/tour-captures`) έφταναν σε δυναμική `t(option.labelKey)`, και ο hook της Φ3 απέτυχε. Θεραπεία: κόπηκε η εισαγωγή, δεν γράφτηκε εξαίρεση. Το `lib` δεν εισάγει από `components/`· **μία πηγή**: κανένα re-export από το `LabeledSelect`, οι 4 καλούντες `NewImportPanel` · `use-import-target` · `TourPlacementForm` · `TourRoomFields` εισάγουν από το `lib`) — λύνει τη σύγκρουση ονόματος με το `SelectOption` (`label`) του `LabeledSelect`· το `OPERATIONAL_STATUS_SELECT_OPTIONS` δηλώνεται πλέον `LabelKeyOption<OperationalStatus>`. ⚠️ **Οπτική αλλαγή, δεκτή ρητά:** το κείμενο της τιμής πάει από `text-sm` σε `text-xs` (ύψος `h-8` ίδιο) — ευθυγράμμιση με το token `sm`, μία όψη για κάθε πυκνότητα· και στο `sm` η απόσταση ετικέτας/πεδίου μένει `space-y-1.5`, ίδια με το `LabeledInputField` (κανένα token «ετικέτα + πεδίο» δεν υπάρχει· grep). ΝΕΟ `__tests__/SpaceCoreFields.test.tsx` (Σ1–Σ4, μεταφραστής που σημαδεύει) + `LabeledSelect.test` Λ7 (size) · Λ8 (χωρίς id). Το σώμα (πίνακες Decision/Phase 2 · Consequences) ενημερώθηκε στη νέα διαδρομή. **Μόνο αναφορά:** το `shared/unit-status/OperationalStatusSelect` (Select **χωρίς** ετικέτα της γρήγορης επεξεργασίας) διαβάζει τις ίδιες `OPERATIONAL_STATUS_SELECT_OPTIONS` — δίδυμο που δεν αγγίχθηκε. <!-- f3-optionselect-labeledselect -->
- **2026-11-17 (paths — ADR-916 Φ-Ε1 Proposal 1)** — The shell's policy modules moved below `components/` so the server can ask the **same** tab judge (`lib/files/media-tabs/*`, `lib/files/upload-scope.ts`, `lib/property-dossier/property-dossier-media.ts`). No behaviour change; the shell and its three consumers import from the new paths.
- **2026-10-25 (Phase 7 — «every file in exactly one tab», ADR-916 Φ-Γ3 · ADR-866 §5.3.1)** — A tab can now be a **shelter**: `MediaTabEntryPointScope.shelterFor` (its sibling tabs) ⇒ `mediaTabScopePolicy` emits `readsUnclaimedBy` (the siblings' **own** read scopes — never a shelter inside a shelter). One predicate `matchesTabRead` (`upload-scope.ts`) serves `useEntityFiles` (one-shot), `useEntityFilesRealtime` (listener) **and** `propertyDossierFileTabOf`; the shell forwards the policy with `tabReadParams`. Measured with the real judge: buyer-dossier copies of building studies, ΦΑΥ and legacy `video`/`photo`/`document` purposes were visible in **no** tab. Only the property dossier declares a shelter (its «Έγγραφα»); every other entity is unchanged. Anchors Γ46 · Γ46β, mutations 6/6.
- **2026-09-19 (Phase 6 — «the listener owns the list», ADR-866 §2.10.8 Β5)** — Re-running the dossier upload live showed the Phase 5 fix working (types offered, file written to the right scope, right tab) **but invisible until a manual refresh** (4/4 uploads). Measured with the Firestore SDK itself: scoped tabs send **one** canonical query (Phase 5 dropped the domain/category narrowing), so the post-upload `getDocs` was answered from the **already-live** floorplan listener's view — `fromCache: false`, yet ~100 ms before the watch stream delivered the acknowledged write (3 docs at `ready`, 4 docs 97 ms later). Cure: `fileListIsLive(displayStyle, scopes)` in `upload-scope.ts` — a tab **with scopes** is always live (the shell's `EntityFilesManager` wires `realtime` from it, no hand-written `displayStyle` test); `useEntityFiles` lets the listener **own** the list (`refetch` + bus events do not read while it lives; listener failure ⇒ one-time read as before). Parking/storage unchanged (no scopes). Also: the «Upload file» command now **opens** the zone instead of toggling it (Π4). Anchors Α39.1/Α39.2/Α39.4 (ADR-866 §7).
- **2026-09-19 (Phase 5 — «what a tab offers is what it reads», ADR-866 §2.10 Β1)** — Live verification of the property dossier in production found upload **impossible**: (a) no `property_dossier` key in `UPLOAD_ENTRY_POINTS` ⇒ empty selector under «select document type first» (dead end); (b) the **class** root — a tab **read** by its own `domain`/`category` while an upload **wrote** the entry point's, two independent truths ⇒ either a dead end or an upload that succeeds **invisibly**. Shell changes (Parking/Storage **unchanged** — they declare nothing new): `MediaTabConfig.entryPointScope { offer, read, purposeAuthority }` + `emptyKey`; new pure `media-tab-scope.ts` (`mediaTabPurpose` — the one `${prefix}-${key}` rule · `mediaTabUploadDefaults` · `mediaTabOfferedEntryPoints` · `mediaTabScopePolicy`), consumed by `EntityMediaFilesTab` **and** anchor Α38.1. Below the shell: `components/shared/files/utils/upload-scope.ts` (write resolver **extracted** from `useFileUpload`; read scopes **derived** from it; one read filter for fetch **and** realtime) · `selectOfferedEntryPoints` (moved out of `UploadEntryPointSelector`) · explicit «no document type» state. 🔴 **Measured, not fixed here** (in `pending-ratchet-work.md`): Parking/Storage **Documents** and **Videos** tabs have **zero** catalog entry points (closed set, shrink-only, in Α38.1); the property tabs of the office (`features/properties-sidebar` Photos/Videos, `sales`) offer «construction progress» types that write `construction` ⇒ invisible upload (static). Cure = the 7 hand-written sites declare `entryPointScope`.
- **2026-09-18 (Phase 4 — custody from the binding, ADR-866 Φ1.2)** — The shell stopped hard-wiring `custody={{ companyId }}`. `EntityMediaBinding` gained a **required** `custodySource: { kind: 'session-company' } | { kind: 'personal', custody: { userId } }`; `parkingMediaBinding`/`storageMediaBinding` declare `SESSION_COMPANY_CUSTODY` (behaviour **unchanged** — same session company, same `companyName`), and the new `propertyDossierMediaBinding` declares the dossier owner. `EntityMediaFilesTab` now has two branches over **one** render point (`ResolvedMediaFiles`): the personal branch **never** calls `useEntityFilesTabSession`/`useCompanyId` (a personal space never widens to the employee's company). Third consumer: the property dossier tabs (Floorplan · Documents · Photos · Videos) reuse the **same four** `*_MEDIA_CONFIG`. Two blockers found on the way, both of which would have crashed the first `(me)` page with files: `EntityFilesManager` called `useWorkspace()` in its body (throws outside `(app)`) — the “Belongs to” label moved into `EntityFilesToolbar` as `ActiveWorkspaceLabel`, rendered **only** for company custody; and `NotificationProvider` was missing from `(me)`. Anchors: ADR-866 Α37.8 (shell) · Α37.9 (no workspace provider). The 7 manual call sites (`pending-ratchet-work.md`) remain: their prerequisite is met, but they need a children slot in the shell first (>1h, 3 domains).
- **2026-09-17 (Phase 3 — building · project · property file tabs)** — Triggered by CHECK 3.28 blocking the ADR-866 Φ0 βήμα 2β commit: the `companyId` → `custody` prop rename touched 26 sibling tabs at once and exposed **27 pre-existing clones** (verified: 0 clones among the 132 new/substantively-changed files; all 27 among the 1-line-rename files). Same doctrine as Phase 1, extended beyond spaces. New SSoTs in `components/shared/files/`: **`useEntityFilesTabSession`** (auth uid + company + `useCompanyDisplayName`; an explicitly passed `companyId` — even `undefined` — never silently falls back to the session company, so super_admin cross-tenant resolution stays fail-closed · 3 jest tests, mutation `in`→`??` ⇒ 1 red) and **`EntityFilesTabPlaceholder`**. Per-family bodies: `building-management/tabs/building-files-tab.tsx` (`useBuildingFilesTab` + `BuildingMediaTab`), `projects/project-files-tab.tsx` (`useProjectFilesTab` + `ProjectMediaTab` + `ProjectFilesTabPlaceholder`), `properties-sidebar/components/property-files-tab.tsx` (`usePropertyFilesTab` returning `identity` + `fallback`, message keys as literals). Photos/Videos tabs of building + project are now thin `kind` bindings; `FloorFloorplanInline` is a binding over `SpaceFloorplanInline` (+ optional `purpose`); `EntityMediaFilesTab` adopts the session hook. **Bug class removed**: 7 tabs carried a hand-copied company-name `useEffect` **without a cancellation guard** (fast entity switch could write the previous company's name) — all now go through the one guarded hook (closes the Phase 1 note «`FloorFloorplanInline` can adopt `useCompanyDisplayName` on next touch»). Contacts: `disabledOnly` + `RendererFn` promoted from a private copy in `contactRenderersTyped` to exported SSoT in `contactRenderersCore` (also used by `communication` / `taxOffice`); `address`/`addresses` share one renderer. Behaviour notes: property `FloorPlanTab` label `Μονάδα {id}` literal → i18n `unitFallbackLabel` (same text); property «select» placeholders `div` → `section`; project placeholders `div` → `section` (same padding token). jscpd:diff on all 22 touched files: **27 → 0**. ⚠️ No render tests exist for these tabs (none before either).
- **2026-07-16 (Phase 2)** — General-tab follow-up closed. Both tabs adopt the pre-existing `useVersionedSave` SSoT (the hand-rolled 409 retry is gone); new SSoTs `useSpaceGeneralSave`, `useSpaceNameSuggestion`, `space-payload-builder`, `SpaceCoreFields`, `SpaceFloorCard`, `LabeledInputField`, `space-general-tab-contracts`; `DescriptionNotesCard` API tightened to `form`/`onChange`/`t`; `parking-general-tab-config.ts` added to mirror Storage. Parking form field `number` → canonical `name` (internal; public props unchanged). `_v?: number` declared on `ParkingSpot` + `Storage` (removes an `as unknown as` double-cast in both). Parking's dynamic `types.*` label key aligned to the option list's `general.types.*`. jscpd on the pair: **10 clones / 115 dup lines → 0 / 0**; repo-wide **3149 → 3107**. N.18 self-check on all 15 touched files: 0 new clones. ESLint clean. No new i18n keys (all 27 + 24 option keys verified in el + en).
- **2026-07-08** — Created. (1) Media-tab de-dup for Parking/Storage: `EntityMediaFilesTab` shell + `entity-media-binding` + `media-tab-configs` + `useCompanyDisplayName`; 4 i18n keys × 2 namespaces × 2 locales. (2) General-tab conservative de-dup: `OptionSelectField`, `buildBuildingLinkLabels`, `useSaveHandlerRef` (3 consumers). Divergent general save flow left for an opt-in `useVersionedSave` follow-up. Net jscpd: 27 → 10 clones.
