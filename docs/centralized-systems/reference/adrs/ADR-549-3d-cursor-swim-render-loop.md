# ADR-549 — 3D cursor «swim»: render-loop profiling & on-demand fix

**Status:** ✅ Phase 1 FIX IMPLEMENTED + browser-verified (spurious-dirty root cause διορθώθηκε· Finding 3 overlay-rAF unification = open follow-up)
**Date:** 2026-06-29
**Domain:** DXF Viewer / BIM 3D viewport / rendering loop (performance)
**Model:** Opus 4.8
**Related:** ADR-366 §B.5 (3D BIM adaptive shadows/quality), ADR-040 (UnifiedFrameScheduler micro-leaf SSoT), ADR-516 (idle escalation), ADR-452 (section-cap quality ladder)
**Handoffs:** `HANDOFF_2026-06-29_3d-swim-PROVEN-render-culprit-NEXT.md`, `HANDOFF_2026-06-29_3d-cursor-swim-scene-render-40ms-NEXT.md`, `HANDOFF_2026-06-29_3d-perf-settle-tail.md`

---

## Context

Ο κέρσορας/σταυρόνημα στο **3D BIM viewport «κολυμπάει»** (δεν είναι 1:1 με το φυσικό ποντίκι),
παντού & σε production, σε αδύναμη/integrated GPU.

### Τι αποδείχθηκε με bisection (browser-proven, ΟΧΙ εικασία)
Σκοτώθηκε ένα-ένα κάθε υποσύστημα με hard `DIAG_*_DEAD` guards (browser reload + test ανά βήμα,
Giorgio 2026-06-29):

| Σκοτώθηκε | Αποτέλεσμα στο swim |
|-----------|--------------------|
| Ribbon, floating panels, sidebar, ProSnap toolbar, CAD status bars, render button, top status bar, 3D cut slider | ❌ κολυμπάει ακόμα |
| **Σκιές μόνο** (ShadowModulator force-OFF κάθε frame) | ❌ **κολυμπάει ακόμα** |
| **Hover μόνο** (bim3d-pointer-scheduler) | ❌ **κολυμπάει ακόμα** |
| **ΟΛΟ το render** (`renderSceneFrame` skip στο `ThreeJsSceneManager.tick`) | ✅ **σταμάτησε πλήρως** |

➡️ **Ένοχος = το 3D scene render pass συνολικά** (`renderSceneFrame` / `bim-3d-scene` tick στον
`UnifiedFrameScheduler`). Όλα τα UI panels/ribbon/status bars/snap bar/hover είναι **ΑΘΩΑ**.

### Κρίσιμη εκλέπτυνση — διάψευση της παλιάς υπόθεσης «φταίνε οι σκιές»
Το προηγ. handoff υπέθετε ότι ο ένοχος ήταν οι σκιές (40ms PCF). Η bisection το **διαψεύδει μερικώς**:
σκοτώνοντας ΜΟΝΟ σκιές → swim παρέμεινε· ΜΟΝΟ hover → swim παρέμεινε· μόνο ΟΛΟ το render → σταμάτησε.

Άρα ο ένοχος είναι ένα από:
- **(α)** το **base raster κόστος** (`renderRaster` + overlays + per-frame bookkeeping) ανά render,
- **(β)** η **συχνότητα** που render-άρει η σκηνή (μένει dirty σχεδόν κάθε frame ή σε κάθε micro-pause),
- **(γ)** συνδυασμός: ο σύγχρονος (sync) WebGL render μέσα στο RAF μπλοκάρει το main thread →
  starve-άρει το `mousemove` του crosshair → swim.

**ΔΕΝ ξέρουμε ποιο ισχύει → PROFILE ΠΡΙΝ FIX.**

---

## SSOT Audit (τι υπάρχει ΗΔΗ — reuse, μηδέν διπλότυπα)

Ο on-demand μηχανισμός **υπάρχει ήδη και είναι σωστός στη βάση**:

- `bim-3d-scene` registered στον `UnifiedFrameScheduler` (`BimViewport3D.tsx:154`) με
  `isDirty = () => isSceneDirty()` → το `renderSceneFrame` τρέχει **μόνο όταν dirty**.
- `scene-dirty-state.ts::isSceneDirtyFromState` — pure 5-input OR
  (`isInteracting / viewportAnimating / animationManagerActive / pathTracerActive / explicitDirty`).
- `ThreeJsSceneManager.markSceneDirty()` — ο sticky `_sceneDirty` writer (~25 call-sites· grep).
- Σε καθαρό cursor sweep: `use-bim3d-pointer-handlers.handleMouseMove` → **μόνο** `requestPointerPick`
  (ΟΧΙ `markSceneDirty`). Το hover-render **αναβάλλεται** (`resettlePending`, gated σε `SHADOW_SETTLE=350`).
- `ShadowModulator` — **δικό του** global `window mousemove` capture listener + settle timer
  (`SHADOW_SETTLE=350`): σε στ.σ. κίνηση σκιές OFF· σε settle ζητά **ΕΝΑ** repaint (μόνο αν σκιές OFF).
- `IdleDetector` (`CAMERA_IDLE=800`) + `QualityModulator`/`SSAOModulator` — genuine-idle escalation SSoT.
  **REUSE — ΜΗ φτιάξεις νέο timer.**
- `pointer-activity.ts` (`markPointerMoved`/`isPointerActive`) — leaf motion signal για section caps.
- `systems/cursor/*` (ImmediatePositionStore / CrosshairCompositor / BimCrosshairOverlay3D) —
  ο κέρσορας είναι **ήδη βέλτιστος** (sync mousemove + GPU translate3d)· **ΜΗΝ τον αλλάξεις**.

**Στατική αντίφαση:** σε συνεχές sweep δεν εντοπίστηκε `markSceneDirty` caller → θεωρητικά η σκηνή
δεν θα έπρεπε να render-άρει. Όμως η bisection λέει render-άρει. Πιθανές αιτίες: renders σε κάθε
settle/micro-pause (shadow-settle + deferred hover), ή κρυφός dirty caller. **Το profile θα το λύσει.**

---

## Decision — big-player doctrine

Ο στόχος: το 3D scene render να ΜΗΝ μπλοκάρει/starve-άρει τον κέρσορα κατά την ενεργή εργασία —
όπως Revit / Maxon Cinema4D / Autodesk Forge-APS Viewer / iModel.js / Three.js Editor:

1. **On-demand rendering (ΟΧΙ per-frame)** — single master RAF + per-subsystem dirty check + render
   ΜΟΝΟ όταν κάτι ορατό άλλαξε. Αν render-άρει ενώ τίποτα δεν αλλάζει → κόψε τα spurious `markSceneDirty`.
2. **Adaptive degradation κατά την κίνηση** — φθηνό raster εν κινήσει, ακριβό quality (σκιές/SSAO/AA)
   ΜΟΝΟ σε γνήσιο idle. **REUSE** `IdleDetector`/`CAMERA_IDLE`/modulators.
3. **Μην starve-άρει το paint** — priority/budget στον `UnifiedFrameScheduler` ώστε ο κέρσορας να
   παίρνει προτεραιότητα έναντι του sync WebGL render.

**ΚΑΝΟΝΑΣ: PROFILE → DATA → FIX.** Καμία γραμμή fix χωρίς μετρημένα δεδομένα.

---

## Solution

### Phase 0 — PROFILE (αυτό το ADR, ΤΩΡΑ· revertible diagnostic instrumentation)

Lightweight, revertible instrumentation (όπως τα προηγ. diag flags· revert με `git restore`):

1. **Render counter + timing** (`ThreeJsSceneManager.tick`): wrap `renderSceneFrame` με
   `performance.now()` → `window.__bim3dPerf`: `renderCount / totalMs / maxMs / avgMs`.
2. **Dirty-reason breakdown**: στο `tick` (τρέχει μόνο όταν dirty) → counter ποιο flag του
   `isSceneDirty` ήταν true.
3. **markSceneDirty caller histogram** (πίσω από diag flag): ring-buffer top stack frame → ποιος
   καλεί πιο συχνά κατά το sweep.
4. **Base raster χωρίς σκιές**: υπάρχον `dxf-no-shadows=1` + timing (#1) → απομόνωση `renderRaster`.
5. **SSAO/composer state**: log `autoPreviewEnabled` + `ssaoModulator.isSsaoActive()`.
6. **`window.__bim3dPerf.dump()` / `.reset()`** για A/B χωρίς reload.

**Test protocol (Giorgio):** prod-build (`npm run build && npm run start` — dev=ψέματα ~86% inflation),
5s καθαρό cursor sweep χωρίς camera move, `dump()`. Δεδομένα → απαντούν (α)/(β)/(γ).

### Phase 1 — FIX (TBD μετά τα δεδομένα)
Θα οριστεί από το profile. Κατεύθυνση: cleanup spurious renders + adaptive degradation εν κινήσει,
reuse υπαρχόντων μηχανισμών. **Δεν γράφεται πριν τα νούμερα.**

---

## Consequences
- **Pro:** η διόρθωση θα βασιστεί σε μετρημένα δεδομένα, όχι εικασία (η bisection ήδη διέψευσε μία υπόθεση).
- **Con:** ένα έξτρα profiling cycle πριν τον κώδικα — αλλά αποτρέπει λάθος fix.
- ADR-040 CHECK 6B: το `UnifiedFrameScheduler.ts` είναι micro-leaf critical — αν το αγγίξει η Phase 1,
  stage ADR-040. Το Phase 0 αγγίζει `ThreeJsSceneManager`/scene files → ADR-366 §B.5 + αυτό το ADR.

---

## 🔬 Phase 0 — FINDINGS (browser-measured 2026-06-29, prod-build)

### Finding 1 — το 3D scene render ΔΕΝ είναι ο ένοχος (διάψευση #2 της bisection)
`window.__bim3dPerf.dump()` σε 6.7s καθαρό cursor sweep:
- **`renders=0`** — το `renderSceneFrame` έτρεξε **0 φορές**.
- **dirty-reason histogram = όλα 0**, **markSceneDirty callers = none** (με `dxf-trace-dirty`=1).
➡️ Ο on-demand μηχανισμός (`isSceneDirtyFromState`) δουλεύει **τέλεια** σε καθαρό sweep. Η αρχική
bisection («kill renderSceneFrame → swim σταμάτησε») μας παραπλάνησε — αφορούσε διαφορετικό σενάριο
(η σκηνή render-άρε λόγω hover-settle/camera εκείνη τη στιγμή).

### Finding 2 — ο κέρσορας ΑΚΟΜΑ κολυμπάει, με long tasks ΕΚΤΟΣ render
Στο ΙΔΙΟ sweep (`mouse-perf`, υπάρχον instrumentation):
- **`cursor.totalLag` avg ~64-72ms · p95 ~97-120ms** (OS event → painted crosshair).
- **`cursor.inputLatency` avg ~2ms** → το input ΔΕΝ μπλοκάρεται· το **paint** καθυστερεί ~63ms.
- Console violations: `UnifiedFrameScheduler.ts:186 'rAF' handler took 50-130ms` (×πολλά) **+**
  `overlay-raf.ts:41 'rAF' handler took 143ms`.
➡️ Υπάρχει **per-frame long task** ΕΚΤΟΣ του scene render: (α) κάποιο registered system στον
scheduler, ΚΑΙ/Ή (β) κάποιο overlay `draw()`.

### Finding 3 (ΑΡΧΙΤΕΚΤΟΝΙΚΟ — root candidate) — 7 ιδιωτικά rAF loops = SSoT violation
Το `overlay-raf.ts::useRafWhile` ξεκινάει **ξεχωριστό `requestAnimationFrame` loop ΑΝΑ overlay**
(crosshair, snap-indicator, hover-glow, grips, placement, wall-hud, tracking) — **7 loops + το master
rAF του scheduler**. Τρέχουν `draw()` **κάθε frame όσο active**, ασυντόνιστα, και μερικά κάνουν βαριά
δουλειά (GPU occlusion raycast μέσω `GripDepthOccluder`, projection) ανά frame.
- **Παραβιάζει το ίδιο το SSoT** που διακηρύσσει ο κώδικας (`scene-dirty-state.ts:8` / ADR-040: «single
  master rAF + per-subsystem dirty check»). Είναι **διπλότυπο της ευθύνης frame-loop**.
- **Οι big players (Forge/APS, iModel.js, Three.js Editor, AutoCAD Web) ΔΕΝ το δέχονται** — ΕΝΑ master
  rAF, prioritized, on-demand.
- Απόδειξη: ο scheduler `onFrame` **δεν βλέπει** τα 143ms του `overlay-raf` — ζουν εκτός SSoT.

### Phase 0.2 — extra instrumentation (UNCOMMITTED, revertible) για να δείξει ΠΟΙΟ
- `bim3d-perf-diag.ts`: (2) scheduler per-system timing μέσω **υπάρχοντος** `UnifiedFrameScheduler.onFrame`
  (collectMetrics ήδη true — ΟΧΙ edit στο CHECK-6B αρχείο, reuse metrics SSoT), (3) per-overlay `draw()`
  timing μέσω optional `diagLabel` στο `useRafWhile` (7 labelled call-sites).
- Test → Giorgio: το `dump()` τώρα δείχνει «scheduler systems» + «overlay draws» πίνακες → εντοπίζει
  το long task.

### Finding 4 — spurious `markSceneDirty` ανά move: `useBim3DWireWaypointInteraction.onMove`
Δεύτερο dump (tool='select', ενεργό MEP circuit ΟΧΙ): `renders=33/6s (5.5/s, avg 27ms dev)`,
`dirty-reason: explicitDirty=33`, **`markSceneDirty callers: useBim3DWireWaypointInteraction.onMove ×205`**.
- Ο hook (`use-bim3d-wire-waypoint-interaction-3d.ts`) είναι **armed όποτε `is3D && tool==='select'`**
  (προεπιλογή → σχεδόν πάντα) και ο `onMove` καλεί `manager.markSceneDirty()` σε **ΚΑΘΕ** pointermove —
  ακόμα και όταν `getActiveContext()===null` (καμία ενεργή MEP γραμμή· γρ.201) ή χωρίς αλλαγή hover/insert
  (γρ.209/216). Καθαρή παραβίαση on-demand → 205 spurious dirties → scene render 5.5/s για το τίποτα.
- Overlays εδώ ΦΘΗΝΑ (crosshair 1ms, snap 0.3ms) — δεν αναπαρήχθη το 143ms (situational, run-1).
- ⚠️ scheduler watch `frames=0` (dev/HMR έσπασε το onFrame) → Phase 0.2 σκληρύνθηκε (force `collectMetrics`
  + re-arm στο reset). Χρειάζεται **prod** run για το baseline scheduler long task (run-1 50-130ms).

### Phase 1 — FIX direction (μετά το επόμενο dump)
Ιεραρχία (επιβεβαίωση με prod dump πρώτα):
1. **Spurious dirty (Finding 4):** ο `onMove` του wire-waypoint να ΜΗΝ μαρκάρει dirty όταν τίποτα δεν
   άλλαξε (idempotent· dirty μόνο σε πραγματική αλλαγή hover-index/insert-marker/handles-visibility) — ή
   να μην είναι armed χωρίς ενεργό circuit. (Audit: μήπως κι άλλοι «select»-armed hooks κάνουν το ίδιο.)
2. **Baseline scheduler long task (run-1):** ποιο registered system = 50-130ms (prod dump «scheduler systems»).
3. **7 ιδιωτικά rAF (Finding 3):** ενοποίηση overlays στον ΕΝΑ scheduler + on-demand occlusion.
Big-player ενοποίηση: τα overlays γίνονται **registered systems στον ΕΝΑ `UnifiedFrameScheduler`**
(crosshair = CRITICAL priority) με dirty-gating — **κατάργηση** των 7 ιδιωτικών rAF· + το per-frame
occlusion/projection γίνεται **on-demand** (όχι κάθε frame). ⚠️ Η ενοποίηση μόνη δεν σβήνει ένα ακριβό
`draw()` — χρειάζεται ΚΑΙ μείωση του κόστους (το dump θα δείξει ποιο). Γράφεται μετά τα δεδομένα.

## ✅ Phase 1 — FIX IMPLEMENTED + browser-verified (2026-06-29, dev relative-breakdown)

**Root cause επιβεβαιώθηκε 100% (Finding 4)**, scheduler breakdown ΔΕΝ χρειάστηκε. Dump σε καθαρό
6s sweep (tool='select', ΚΑΝΕΝΑ ενεργό circuit):
- `renders=42/6s (7/s, avg 26.6ms)`, `dirty-reason: explicitDirty=42`,
  **`markSceneDirty callers: useBim3DWireWaypointInteraction.onMove ×150`** + OrbitControls ×1.
- Δηλ. 150 spurious dirties → 42 full-scene renders × 26.6ms ≈ 1.1s render σε 6s sweep = το «swim».
- Overlays φθηνά (crosshair total 36.6ms, snap 12.7ms σε 6s) → **ΟΧΙ** ο ένοχος.

### Η διόρθωση (1 αρχείο: `bim-3d/animation/use-bim3d-wire-waypoint-interaction-3d.ts`)
Big-player on-demand doctrine, belt-and-suspenders, FULL SSoT (μηδέν νέο store/timer/helper):
1. **Arm gate σε ενεργό circuit** (`apply`): armed μόνο όταν `selectIs3D && tool==='select' &&
   activeSystemId !== null` + **νέο `useMepCircuitEditorStore.subscribe(apply)`** ώστε το arming να
   επανεκτιμάται όταν ενεργοποιείται/απενεργοποιείται κύκλωμα. Όταν δεν επεξεργάζεσαι MEP → ο hook
   **εντελώς ανενεργός** (μηδέν pointermove listener, μηδέν dirty). Σβήνει τη dominant περίπτωση (150).
2. **Idempotent redraw** (`onMove`): tracked `shownHandles / shownHovered / shownInsert` → `markSceneDirty()`
   **μόνο** σε πραγματική αλλαγή handles-visible / hovered-index / insert-ghost-position. 2η γραμμή άμυνας
   (π.χ. activeSystemId set αλλά `getActiveContext()` null λόγω non-electrical/χωρίς fixtures). reset στο teardown.

### SSoT audit (ΠΡΙΝ τον κώδικα — grep `selectIs3D` σε bim-3d/**)
ΟΛΟΙ οι άλλοι interaction hooks είναι armed σε **συγκεκριμένο εργαλείο** (`mep-radiator`, `beam-from-wall`,
`column`, `opening`, `furniture`, `mep-segment`...) όπου το per-move ghost redraw είναι **σωστή** συμπεριφορά.
**Μόνο** ο wire-waypoint ήταν armed στο default 'select' → μοναδικός ένοχος. Καμία άλλη αλλαγή.

### Αποτέλεσμα (ίδιο 6s sweep, πριν→μετά)
| Μέτρηση | ΠΡΙΝ | ΜΕΤΑ |
|---|---|---|
| 3D-scene renders | 42 (7/s) | **0** |
| explicitDirty | 42 | **0** |
| markSceneDirty callers | onMove ×150 | **none** |
| cursor.totalLag (steady-state) | ~55-62ms | **~9.6ms** |

Tests: `__tests__/use-bim3d-wire-waypoint-interaction-3d.test.ts` (4/4 — arm-gate, re-arm-on-activate,
idempotent-no-op-hover, teardown-on-deactivate). ADR-040 CHECK 6B **δεν** ενεργοποιείται (δεν αγγίχτηκε
`UnifiedFrameScheduler`)· CHECK 6D → staged αυτό το ADR + ADR-366.

### Open follow-ups (ΟΧΙ μέρος αυτού του fix)
- **Finding 3 (big-player):** ενοποίηση των 7 ιδιωτικών overlay rAF στον ΕΝΑ `UnifiedFrameScheduler` +
  on-demand occlusion. Φθηνά τώρα (~0.15ms/frame) → χαμηλή προτεραιότητα, αλλά SSoT-σωστό.
- **scheduler per-system breakdown:** `frames=0` ακόμα και σε φρέσκο dev (diag `onFrame` quirk) — δεν
  χρειάστηκε αφού ο ένοχος ήταν το scene render, όχι registered system. Revert το Phase 0 diag όποτε.

---

## ✅ Phase 2 — hover-glow «stuck highlight» + lag σε DXF οντότητα (2026-06-29, browser-reported)

**Σύμπτωμα (Giorgio):** σαρώνεις τον κέρσορα πάνω σε DXF οντότητα → φωτίζεται· συνεχίζεις να κινείσαι
γρήγορα σε άλλο σημείο → ο κέρσορας **βαραίνει** ΚΑΙ η οντότητα **μένει φωτισμένη** όσο κινείσαι· σβήνει
μόλις **σταματάς**, και τότε φεύγει το lag.

**Root cause** (`bim-3d/viewport/snap/bim3d-pointer-scheduler.ts::runPick`): το **refine-on-settle** (ADR-366
§B.5) ανέβαλλε **μαζί** το φθηνό `setHoveredEntity` (που οδηγεί το DXF glow = `DxfHoverGlowOverlay2D`,
**Canvas2D overlay χωρίς WebGL render**) ΚΑΙ το ακριβό `applyBimHover`+`markSceneDirty` (BIM silhouette =
full WebGL re-render). Όσο `isPointerActive(SHADOW_SETTLE=350ms)`, **τίποτα** δεν εφαρμοζόταν → το
`HoverStore` πάγωνε στην παλιά οντότητα → το glow overlay έμενε `active` → το `useRafWhile` rAF του
ζωγράφιζε **per-frame** (full-DPR canvas clear + project + stroke) → lag. Καθάριζε μόνο στο settle.

**FIX (big-player decouple, FULL SSoT, μηδέν νέο store):**
1. `bim3d-pointer-scheduler.ts` — **διαχωρισμός**: το unified hover id (`setHoveredEntity`) ενημερώνεται
   **live** σε κάθε pick (όπως το snap glyph)· **μόνο** το BIM silhouette (`applyBimHover`+`markSceneDirty`)
   μένει refine-on-settle, με ξεχωριστό tracker `lastBimHoverId`. Pure-DXF hover → `bimHoverId` μένει null
   → **μηδέν** WebGL re-render (το glow είναι Canvas2D).
2. `grips/DxfHoverGlowOverlay2D.tsx` — `active` gated σε **πραγματική DXF οντότητα** (`findDxfEntityInScope`,
   memoized ανά hover-change) → το rAF μένει OFF σε BIM hover (αλλιώς θα καθάριζε τον full-DPR canvas κάθε
   frame για no-op draw).

**Αποτέλεσμα:** το glow ακολουθεί τον κέρσορα 1:1 και σβήνει live μόλις φεύγεις από την οντότητα (≤ ένα
HOVER_HITTEST ~50ms), χωρίς να χρειάζεται να σταματήσεις· ο κέρσορας δεν βαραίνει. Tests:
`bim3d-pointer-scheduler.test.ts` 12/12 (2 νέα: live-hover-while-sweeping, DXF-only-zero-WebGL· +
silhouette-clear-on-leave). 🔴 browser-verify (Giorgio).

**Open (Finding 3):** το glow `useRafWhile` ακόμα redraw-άρει per-frame ΟΣΟ είσαι πάνω σε DXF οντότητα με
στατική κάμερα (δεν αλλάζει τίποτα) → redraw-on-demand cleanup μαζί με την ενοποίηση των 7 overlay rAF.

---

## 🔬 Phase 4 — A/B overlay isolation + crosshair sync-decouple (2026-06-29)

### A/B DEFINITIVE — `dxf-no-overlays` flag (browser-measured, dev)
Νέο revertible gate στο `overlay-raf.ts::useRafWhile`: `localStorage['dxf-no-overlays']==='1'` →
κατάστειλε ΚΑΘΕ ιδιωτικό overlay rAF (cleanup + `onStop`). Σάρωση πάνω σε οντότητες, dump πριν/μετά:

| Μέτρηση | overlays ON | overlays OFF |
|---|---|---|
| 3D-scene `renders` | **676** (avg **21.88ms**/render) | **3** |
| `cursor.totalLag` (steady) | ~40ms | **16–21ms** (best) … 32–38ms (typ.) |
| overlay draws (CPU) | όλα **<1ms** (crosshair 0.94 / hover-glow 0.26 / snap 0.25 / grips 0.29) | — |

### Διορθωμένο συμπέρασμα (διάψευση «GPU compositing των layers»)
Τα overlay Canvas2D draws κοστίζουν **<1ms CPU** το καθένα → **ΔΕΝ** φταίει το compositing των στρωμάτων.
Ο ένοχος = **πλήρη WebGL scene re-renders ~22ms** (όχι CPU path → αόρατα στο `performance.now()` diag,
γι' αυτό «όλα φαίνονταν φθηνά»). Με overlays OFF → renders 676→3 → best-case lag 40→16ms· το residual
~32ms = το **καθαρό κόστος ενός scene-render** που περνά μέσα από OrbitControls damping / shadow-modulator /
settle. **Το BIM silhouette είναι ήδη refine-on-settle (Phase 2) — δεν φταίει στο sweep.** Το σκληρό όριο =
κόστος/συχνότητα render σε αδύναμη GPU, **όχι** τα overlays.

### §2.2 FIX — crosshair snap-glue → 100% σύγχρονο (1 αρχείο: `BimCrosshairOverlay3D.tsx`)
Ο cursor-follow ήταν **ήδη** σύγχρονος (window `mousemove`, capture). Το RAF έμπαινε **μόνο** στο
snap-glue (`gluedRef`): ενώ glued, ο move-handler υποχωρούσε **εντελώς** στο RAF → το κέντρο
προχωρούσε μόνο σε RAF cadence → **ένα extra frame lag ανά BIM snap-hover** (το μετρημένο BIM > DXF gap).

**Big-player decouple, FULL SSoT (μηδέν νέο store):** το RAF (`draw`) κρατά **φρέσκια** την προβολή του
snap σε νέο `snapProjectedRef` (η βαριά projection — camera + GPU depth readback μέσω `GripDepthOccluder`
— μένει στο RAF, εκτός hot path)· ο **σύγχρονος** move-handler την καταναλώνει μέσω του pure
`resolveCrosshair3DCenter` SSoT → glue-vs-cursor αποφασίζεται **on-the-event**, χωρίς GPU stall.
Το πλέον-νεκρό `gluedRef` (write-only μετά) **αφαιρέθηκε** (Boy-Scout). Το RAF παραμένει για το μόνο
σενάριο όπου το κέντρο κινείται χωρίς mousemove: **κάμερα κινείται ενώ ο κέρσορας στέκεται**.

**Στόχος:** BIM crosshair == DXF crosshair (κλείσιμο του ~10ms gap). CHECK 6D → stage αυτό το ADR.

### 🔬 Phase 4 — ΜΕΤΡΗΜΕΝΟ ΑΠΟΤΕΛΕΣΜΑ (641-sample window, 2026-06-29) — διόρθωση υπόθεσης
Νέο tooling: `__bim3dPerf.download()` (flat `.txt` στις Λήψεις, reuse `triggerExportDownload`+`nowISO`) +
`resetPerf()`/hold-window στο `mouse-handler-perf.ts` (το `reset()` μηδενίζει ΚΑΙ τον cursor + κρατά ΟΛΟ
το παράθυρο, όχι μόνο τα τελευταία <60). Καθαρό δείγμα BIM sweep 26.6s:

| Μετρική | Τιμή |
|---|---|
| `cursor.totalLag` | avg **31.6ms** · **min 1.3ms** · p95 62 · max 100 (641 samples) |
| `cursor.inputLatency` | avg **1.9ms** (input ΟΚ) |
| renders | 14/26.6s (μερικά camera frames) · overlays όλα <1ms |

**Διόρθωση:** το «spikes» (από sparse 10-sample dumps) **διαψεύστηκε**. Αφαιρώντας τα ~7% render-frames,
τα υπόλοιπα ~600 frames βγάζουν **σταθερό πάτωμα ~28ms ≈ 1.7 frames**. inputLatency ~2ms αλλά paint ~28ms
→ **καθαρά present/compositor latency** (το σταυρόνημα-DOM layer συνθέτεται μαζί με το vsync-locked WebGL
present σε αδύναμη GPU). **Επιβεβαιώνει την αρχική υπόθεση «GPU present» του handoff — με δεδομένα.**
Το §2.2 δρα ΠΡΙΝ το compositing → δεν μειώνει αυτό το πάτωμα (σωστό & ασφαλές, αλλά όχι το ψάρι· επιπλέον
το snap-glue path δεν ασκήθηκε στα samples — κανένα `crosshair` overlay-draw).

### Phase 5 — ΕΠΟΜΕΝΟΣ ΜΟΧΛΟΣ (low-latency presentation, καθαρή session)
Στόχος = το ~28ms πάτωμα present-latency. Υποψήφια (browser-verify απαραίτητο):
1. **`desynchronized: true`** στα Canvas2D overlay contexts (hover-glow/snap/grips) + **low-latency WebGL**
   (`powerPreference:'high-performance'`, `desynchronized`) στο `THREE.WebGLRenderer` creation — αποσυνδέει
   το cursor-layer compositing από το vsync-locked WebGL render.
2. Ο `CrosshairCompositor` είναι **DOM** (translate3d), όχι canvas → εξέτασε αν απομονώνεται σε δικό του
   compositor layer ανεξάρτητο του WebGL present.
3. Επιβεβαίωση με Chrome DevTools → Performance → GPU/compositor track (το `performance.now()` diag δεν το πιάνει).

### ✅ Phase 5 — IMPLEMENTED (low-latency presentation, 2026-06-29, UNCOMMITTED)
**Big-player doctrine:** ο `desynchronized` hint = web-platform ισοδύναμο του native low-latency present
(DXGI flip-model / waitable swap-chain που χρησιμοποιούν Revit & Cinema 4D), και του `desynchronized`
canvas που χρησιμοποιεί η Figma για cursor/stylus latency· `powerPreference:'high-performance'` = πρακτική
Autodesk Forge/APS & Onshape.

**SSoT audit (grep ΠΡΙΝ τον κώδικα):**
- Live WebGL renderer = `scene-setup.ts:101` (`createBimRenderer`)· ο capture renderer (γρ.134,
  `preserveDrawingBuffer:true`) **δεν** αγγίχτηκε.
- 2D overlay context SSoT = `sizeCanvasToContainerDpr` (`rendering/canvas/withCanvasState.ts`), μοναδικός
  runtime caller = το unified 3D overlay-dispatch (ADR-555). Precedent `desynchronized:true` ήδη στο
  `PreviewRenderer.ts:112` (2D DXF preview).
- **Κρίσιμο για three r0.170:** ο `THREE.WebGLRenderer` **ΔΕΝ προωθεί** το `desynchronized` στο
  `getContext` (μόνο alpha/depth/stencil/antialias/premultipliedAlpha/preserveDrawingBuffer/
  powerPreference/failIfMajorPerformanceCaveat — `three.module.js:29090`). Γι' αυτό δημιουργούμε ΕΜΕΙΣ το
  `webgl2` context με το flag και το περνάμε via την παράμετρο `context`.

**Αλλαγές (4 αρχεία, FULL SSoT, μηδέν `any`):**
1. `bim-3d/scene/scene-setup.ts` (`createBimRenderer`) — manual `getContext('webgl2', {…desynchronized:true,
   powerPreference:'high-performance'})` → `new THREE.WebGLRenderer({ canvas, context, … })`. Belt-and-suspenders
   fallback στο default three path αν αποτύχει το context.
2. `rendering/canvas/withCanvasState.ts` (`sizeCanvasToContainerDpr`) — προαιρετικό `desynchronized = false`
   param → `getContext('2d', { desynchronized })`. Default false ⇒ μηδέν regression.
3. `bim-3d/viewport/overlay-dispatch/bim-overlay-pass.ts` (`paintBimOverlayFrame`) — περνά `true` (cursor-critical).
4. `bim-3d/viewport/overlay-dispatch/BimOverlayDispatchCanvas.tsx` (onStop) — ίδιο `{desynchronized:true}` για συνέπεια.

🔴 **Browser-verify (Giorgio):** (α) μέτρηση πριν/μετά με `__bim3dPerf.download()` (baseline `cursor.totalLag`
avg ~31ms → στόχος <16ms)· (β) οπτικός έλεγχος για tearing (trade-off αποδεκτό για CAD viewer)· (γ) Chrome
DevTools → Performance → GPU/compositor track για επιβεβαίωση. Caveats: `desynchronized` × `alpha:true`
compositing — αν big-player πρακτική το διαψεύδει, ακολουθούμε αυτήν.

---

## Changelog
- **2026-12-06** — ♻️ **Phase 8 — ο ρασταροποιητής δεικτών υλικού ανυψώθηκε στο `src/lib/cursor/` (ΧΩΡΙΣ αλλαγή συμπεριφοράς · ADR-957 §3.30, commit 4g-0).**
  **Γιατί:** οι κέρσορες αλλαγής μεγέθους που γυρίζουν με το στρώμα (επεξεργαστής βίντεο, 4g) χρειάζονται τον ΙΔΙΟ μηχανισμό
  PNG + όριο 32 pixel συσκευής + σημείο ενέργειας σε dpr < 1, έξω από το dxf. Δεύτερη υλοποίηση = δεύτερη ευκαιρία να
  ξεχαστεί η διόρθωση της 2026-07-04 (παρακάτω).
  **Τι:** `src/lib/cursor/raster-cursor.ts` = `rasterizeCursorValue(spec, ink)` + `MAX_CURSOR_DEVICE_PX` (το κάτω όριο CSS
  γίνεται παράμετρος `minCssPx`: 8 σταυρόνημα · 10 δείκτες πίνακα) · `src/lib/cursor/device-pixels.ts` =
  `getDevicePixelRatio` / `toDevicePixels` (το `systems/cursor/utils.ts` τα **ξαναεξάγει** για τους υπάρχοντες importers).
  **Boy Scout (εγκρίθηκε, 87):** το `buildCrosshairCursorValue` ήταν **κλώνος** του ρασταροποιητή (ίδια αλληλουχία dpr ⇒
  συρρίκνωση ⇒ φράγμα ⇒ canvas ⇒ PNG ⇒ hotspot ⇒ `image-set`/`url`) ⇒ περνά πλέον από το SSoT· μένει μόνο το μελάνι του.
  Στο dxf μένουν: σχήματα, builders, `device-pixel-ratio.ts`, `cursor-apply-audit.ts`, `useCrosshairCursor.ts`.
  **Απόδειξη αμεταβλητότητας:** τα tests του `systems/cursor/__tests__` (ακριβείς τιμές `cursor`) πράσινα **αμετάβλητα** +
  νέο `src/lib/cursor/__tests__/raster-cursor.test.ts` (dpr 0,8/1/1,5/2 · όριο 32 · κάτω όριο · εφεδρεία πάντα) + μετάλλαξη
  «χωρίς τη διόρθωση dpr < 1».
- **2026-07-05** — 🐛 **Phase 8 bugfix: crash «useGripContext must be used within a GripProvider» στο read-only 3D preview των Properties (browser-reported Giorgio).**
  **Συμπτώμα:** `/properties?view=floorplan&…&mediaTab=floorplan-floor` → λευκή οθόνη + error boundary. Stack:
  `Bim3DReadOnlyOverlay → BimViewport3D → useCrosshairCursor → useGripContext (throw)`.
  **Root cause (SSoT audit, code = source of truth):** το commit `24dfe4e8` (2026-07-01, «crosshair cursor refine»)
  πρόσθεσε `useGripContext()` **μέσα** στον `useCrosshairCursor`, ώστε να διαβάζει το `showAperture` (το μόνο grip
  input του — όλα τα άλλα τα παίρνει από **stores**: `getCursorSettings`, `CrosshairSuppressionStore`, `device-pixel-ratio`).
  Ο `BimViewport3D` καλεί τον `useCrosshairCursor` **χωρίς όρο**. Στον πλήρη editor υπάρχει `GripProvider` (μέσω
  `UnifiedProviders`) → OK. Αλλά ο read-only mount των Properties (`Bim3DReadOnlyOverlay`, ADR-371) mount-άρει το
  `BimViewport3D` **γυμνό** (κανένας provider) → hard throw. Ένα read-only 3D preview **δεν πρέπει ποτέ** να απαιτεί τον
  grip-**editing** provider.
  **FIX (big-player + full SSoT, surgical — 1 αρχείο `useCrosshairCursor.ts`):** ο crosshair διαβάζει το `showAperture`
  από το **context-free `gripStyleStore`** (`gripStyleStore.get().showAperture` + `gripStyleStore.subscribe(apply)` για
  re-apply στο toggle) **αντί** για `useGripContext()`. Το `gripStyleStore` είναι ο SSoT mirror που γράφει ο **ΕΝΑΣ**
  canonical writer `syncGripStyleStoreFromSettings` (ίδιο single-source· ο GripProvider απλώς τον τροφοδοτεί) — άρα καμία
  νέα πηγή αλήθειας/default. Αυτό ταυτίζεται με το ίδιο το design του hook (κάθε άλλο input = store subscription) και με
  την **big-player doctrine** (Figma/C4D/Revit: cursor/input systems διαβάζουν settings-store/model, όχι React provider tree).
  Δουλεύει σε **ΚΑΘΕ** mount (editor + read-only preview + test-harness), μηδέν provider wrapping. Bonus: το toggle πλέον
  κάνει in-place `apply()` (store notify) αντί για teardown+re-attach του effect (λιγότερο churn). **Audit-verified:** μηδέν
  `useGripContext` σε ολόκληρο το `bim-3d` subtree μετά το fix (`PolygonModeToggle3D`/`CutPlaneSlider3DLeaf`/`AriaLiveRegion`
  δεν το καλούν). Απορρίφθηκαν: (A) optional-context = band-aid (κρατά το coupling)· (B) wrap σε `GripProvider` = σέρνει
  editing deps σε read-only preview (λάθος σημασιολογικά). CHECK 6D → stage αυτό το ADR + `useCrosshairCursor.ts`.
  🔴 browser-verify (Giorgio: reload Properties floorplan tab) + commit. 🟡 UNCOMMITTED.
- **2026-07-04** — 🐛 **Phase 8 bugfix: hotspot ≠ οπτικό κέντρο σε sub-1 dpr → «ο κέρσορας δείχνει εδώ, ο καμβάς διαβάζει παραδίπλα» (browser-reported Giorgio, 80% zoom).**
  **Συμπτώμα:** σχεδίαση ορθογωνίου με το εργαλείο Γραμμή — η κάτω πλευρά κλείδωνε ~444,86 αντί 450 (η ελεύθερη κάτω-δεξιά κορυφή «γλιστρούσε» ~5cm), ενώ το πεδίο ήταν καθαρό.
  **Root cause (SSoT audit, code = source of truth — `crosshair-cursor-image.ts`):** ο hardware cursor (ADR-549 Phase 8)
  δηλώνει hotspot `hot = round(cssSize/2)`. Όμως το εμφανιζόμενο μέγεθος του PNG **διαφέρει ανά emit path**: σε `dpr>1`
  βγαίνει `image-set(url … ${dpr}x)` → εμφανίζεται `devicePx/dpr = cssSize`· σε `dpr≤1` βγαίνει **σκέτο `url()`** →
  εμφανίζεται το raster **1:1 = `devicePx`**. Ο σταυρός σχεδιάζεται πάντα στο κέντρο `devicePx/2`. Στα **80% zoom → dpr 0.8**:
  `cssSize=32` αλλά `devicePx=round(32×0.8)=26`, άρα οπτικό κέντρο = 13 CSS px ενώ `hot=round(32/2)=16` → **hotspot 3px κάτω-δεξιά
  του σταυρού** → ο pointer που διαβάζει ο καμβάς (`clientX/Y−rect.left → screenToWorld`) πέφτει 3px παραδίπλα. Σταθερή
  μετατόπιση → σβήνεται σε κορυφές που κουμπώνουν (snap), μένει στην ελεύθερη κορυφή → στραβό μήκος. Καθαρό μόνο σε dpr 1/2
  (όπου `devicePx==cssSize`), γι' αυτό δεν φαινόταν στα 100%/200%.
  **FIX (surgical, 1 αρχείο — `crosshair-cursor-image.ts`):** ο hotspot βγαίνει από το **πραγματικό εμφανιζόμενο** μέγεθος:
  `emittedCssSize = dpr>1 ? cssSize : devicePx; hot = round(emittedCssSize/2)`. Στα 0.8: `hot 16→13` = ταυτίζεται με το οπτικό
  κέντρο. dpr 1/2 αμετάβλητα (0 regression). CHECK 6B/6D → stage αυτό το ADR + `crosshair-cursor-image.ts`. 🔴 browser-verify
  (Giorgio: ορθογώνιο 450 στα 80%) + commit. 🟡 UNCOMMITTED.
- **2026-07-01** — 🐛 **Phase 8 bugfix: το hardware-cursor σταυρόνημα «εξαφανιζόταν» συχνά στο 3D (browser-reported Giorgio).**
  **Root cause (SSoT audit, code = source of truth):** ο builder (`crosshair-cursor-image.ts`) έφτιαχνε το PNG σε
  **σταθερά 32 CSS px χωρίς DPR scaling**. Σε HiDPI οθόνη / OS display-scaling / browser page-zoom (dpr>1) το device
  μέγεθος γίνεται >32px (π.χ. 32×1.5=48) → **Windows/Chrome απορρίπτει σιωπηλά** ΟΛΗ τη δήλωση `cursor` → ισχύει η
  κλάση `cursor-none` του container → **αόρατος κέρσορας**. Χειρότερα: το `apply()` ξανα-έτρεχε **μόνο** σε αλλαγή
  settings/suppression (`useCrosshairCursor.ts`) — **ΟΧΙ** σε αλλαγή dpr/zoom/resize → μόλις «έπεφτε», έμενε πεσμένο
  μέχρι άσχετο event («δεν καταλαβαίνω πότε φεύγει/ξαναέρχεται»). ΔΙΑΨΕΥΣΤΗΚΕ ότι φταίει stale θέση/NaN/RAF stall
  (δεν υπάρχουν στον hardware-cursor σχεδιασμό).
  **FIX (C = A+B, Google-level belt-and-suspenders, FULL SSoT — μηδέν νέο store/helper):**
  **(A) DPR-aware, μη-απορριπτόμενο PNG** (`crosshair-cursor-image.ts`): νέα σταθερά `MAX_CURSOR_DEVICE_PX=32`· ο builder
  **συρρικνώνει το CSS size** ώστε `cssSize×dpr ≤ cap` σε ΚΑΘΕ dpr (device μέγεθος ποτέ >32 → ποτέ rejection), rasterise
  στο physical μέγεθος (`ctx.scale`) και δήλωση μέσω `image-set(url ... Ndpr x)` για crisp σε HiDPI· dpr==1 → plain `url()`
  (backward-compat). Reuse SSoT `getDevicePixelRatio`/`toDevicePixels` (`systems/cursor/utils`). **(A2) Re-apply σε dpr change**:
  `useCrosshairCursor` κάνει `subscribeDevicePixelRatio(apply)` (reuse SSoT re-arming matchMedia, ADR-549 Phase 7) → σε
  monitor-switch / OS-scale / page-zoom ξανα-χτίζεται στο σωστό μέγεθος. **(B) Native safety-net**: η κλάση των container
  (`BimViewport3D` 3D + `CanvasLayerStack` 2D) `cursor-none` → **`cursor-crosshair`** — αν ποτέ πέσει/καθαριστεί το inline
  PNG, fallback σε **native σταυρόνημα** αντί για τίποτα. Tests: `crosshair-cursor-image.test.ts` ξαναγράφτηκε (10/10 — device-cap
  ≤32 σε dpr 1/1.25/1.5/2/3, image-set@2x, plain@1x, pickbox). CHECK 6B/6D → stage αυτό το ADR + `crosshair-cursor-image.ts`
  + `useCrosshairCursor.ts` + `BimViewport3D.tsx` + `CanvasLayerStack.tsx` + το test. 🔴 browser-verify (Giorgio: 3D σταυρόνημα
  ΔΕΝ εξαφανίζεται πλέον σε zoom/HiDPI) + commit. 🟡 UNCOMMITTED.
- **2026-06-30** — **Bugfix Phase-0 diag: `[FrameScheduler] Error in frame listener: TypeError: e.get is not a function` κάθε frame** (browser-reported, prod). Ρίζα: το `recordSchedulerFrame` (wired στο `BimViewport3D` via `onFrame`) καλούσε `bump(s.schedFrame, '_frame', …)` — αλλά το `bump()` περιμένει **Map** (`map.get(key)`) ενώ το `s.schedFrame` είναι ένα **single `Stat`** (`{count,total,max}`), όχι Map → `schedFrame.get` undefined → throw κάθε frame (πιανόταν από το try/catch του scheduler, άρα spam χωρίς να σπάει το render). Fix SSoT: εξήχθη `bumpStat(stat, ms)` (το χρησιμοποιεί κιόλας εσωτερικά το `bump`) και το `schedFrame` ενημερώνεται απευθείας με `bumpStat`. `bim3d-perf-diag.ts` only. 🟡 UNCOMMITTED.
- **2026-06-29** — Phase 8 polish #2: οι 4 βραχίονες του σταυρού ΚΟΛΛΑΝΕ στις παρειές του pickbox
  (αίτημα Giorgio) — όταν υπάρχει κουτί `gap = pickbox/2` (η άκρη κάθε γραμμής πέφτει ακριβώς πάνω
  στην πλευρά του τετραγώνου, χωρίς κενό)· χωρίς κουτί ισχύει το `center_gap_px` του χρήστη ή 6.
  `useCrosshairCursor.ts` only. 🟡 UNCOMMITTED.
- **2026-06-29** — Phase 8 polish: σταθερό pickbox 7×7 px (αίτημα Giorgio). Το κεντρικό τετραγωνάκι
  του hardware-cursor σταυρονήματος (`useCrosshairCursor`) αποσυνδέθηκε από το osnap `apertureSize`
  (ανοχή έλξης, ρυθμιζόμενη) → νέα σταθερά `CURSOR_PICKBOX_PX = 7`· ο toggle `showAperture` το
  δείχνει/κρύβει· το κενό βραχιόνων = pickbox/2 + 2. Boy-Scout: αφαιρέθηκε το νεκρό 3ο αντίγραφο
  `canvasOverlayWithPointerControl` (`design-tokens/modules/canvas-ui.ts`, μηδέν consumers,
  grep-verified)· τα 2 ζωντανά overlays γίνονται `cursor:'inherit'`. 🟡 UNCOMMITTED.
- **2026-06-29** — ADR δημιουργήθηκε. Phase 0 (PROFILE) ορίστηκε. Καταγράφηκε η bisection (render
  pass = αποδεδειγμένος ένοχος) + η διάψευση της «μόνο σκιές» υπόθεσης + το SSOT audit. Fix pending data.
- **2026-06-29** — Phase 0 instrumentation IMPLEMENTED (UNCOMMITTED, revertible). NEW
  `bim-3d/scene/bim3d-perf-diag.ts` (`window.__bim3dPerf`: renderCount/avg/max + dirty-reason
  histogram + `markSceneDirty` caller histogram πίσω από `dxf-trace-dirty`=1). Hooks: 2 call-sites
  στο `ThreeJsSceneManager` (tick timing+sample, markSceneDirty trace). Test protocol → Giorgio.
- **2026-06-29** — Phase 0 FINDINGS καταγράφηκαν (renders=0 → scene render αθώο· cursor.totalLag ~65ms
  με long tasks στο scheduler + overlay-raf· **7 ιδιωτικά rAF loops = SSoT/big-player violation, root
  candidate**). Eager init fix στο diag (window handle πάντα διαθέσιμο). Phase 0.2 instrumentation
  (UNCOMMITTED): scheduler per-system via `onFrame` (reuse, no CHECK-6B edit) + per-overlay `draw()`
  timing via `diagLabel` στο `useRafWhile` (7 labelled call-sites). Phase 1 = ενοποίηση overlays στον
  ΕΝΑ scheduler + on-demand occlusion.
- **2026-06-29** — Finding 4: `useBim3DWireWaypointInteraction.onMove` κάνει spurious `markSceneDirty`
  (επιβεβαιωμένο 2 runs: ×205 & ×42). 3ο run πάλι dev (`scheduler frames=0`) → **αιτία = dev/Turbopack
  φορτώνει το `UnifiedFrameScheduler` ως ΔΙΠΛΟ module**, το diag onFrame έπεφτε σε dead instance. FIX:
  το onFrame subscription μεταφέρθηκε στο `BimViewport3D` (δίπλα στο `register('bim-3d-scene')` = το
  running instance, dev-proof)· το diag έγινε καθαρός recorder (`recordSchedulerFrame`). Νέο στοιχείο:
  overlay `crosshair` max=46.5ms spike. Επόμενο run (dev OK πλέον για relative breakdown) → scheduler systems.
- **2026-06-29** — ✅ **Phase 1 FIX IMPLEMENTED + browser-verified.** Φρέσκο dev run επιβεβαίωσε
  Finding 4: `renders=42/6s`, `markSceneDirty: onMove ×150`, ΚΑΝΕΝΑ ενεργό circuit → καθαρό spurious-dirty
  bug. FIX (1 αρχείο `use-bim3d-wire-waypoint-interaction-3d.ts`): (1) arm-gate σε `activeSystemId !== null`
  + `useMepCircuitEditorStore.subscribe`, (2) idempotent redraw (`shownHandles/shownHovered/shownInsert`).
  SSoT audit: μοναδικός 'select'-armed hook (οι υπόλοιποι tool-gated, αθώοι). Αποτέλεσμα: **renders 42→0,
  cursor.totalLag ~60ms→~9.6ms**. 4 jest tests (arm-gate/re-arm/idempotent/teardown). Δεν αγγίχτηκε
  `UnifiedFrameScheduler` (no CHECK 6B). Open: Finding 3 overlay-rAF unification (φθηνό τώρα, low-pri) +
  revert Phase 0 diag όποτε. Stage: αυτό το ADR + ADR-366 + ο hook + το test.
- **2026-06-29** — ✅ **Phase 2: hover-glow «stuck highlight» + lag FIX.** Browser-reported: σάρωση πάνω
  σε DXF οντότητα → φωτίζεται → συνεχής κίνηση = κέρσορας βαραίνει + glow κολλάει μέχρι να σταματήσεις.
  Root cause: το refine-on-settle ανέβαλλε **μαζί** το φθηνό `setHoveredEntity` (Canvas2D glow) με το ακριβό
  WebGL silhouette → πάγωνε το `HoverStore` → glow overlay `active` → per-frame rAF draw → lag. FIX (2 αρχεία):
  `bim3d-pointer-scheduler.ts` αποσύνδεση (hover id live, silhouette refine-on-settle με `lastBimHoverId`) +
  `DxfHoverGlowOverlay2D.tsx` `active` gated σε `findDxfEntityInScope` (rAF OFF σε BIM hover). Pure-DXF hover =
  μηδέν WebGL render. 12/12 jest. CHECK 6D → stage αυτό το ADR + τα 2 αρχεία + το test. 🔴 browser-verify.
- **2026-06-29** — 🔬 **Phase 4: A/B overlay isolation + crosshair sync-decouple (§2.2).** Νέο revertible
  `dxf-no-overlays` flag στο `overlay-raf.ts` → A/B: overlays OFF ρίχνει renders **676→3** & best-case
  `totalLag` **40→16ms**, αλλά τα overlay draws κοστίζουν **<1ms CPU** → **διάψευση «GPU compositing των
  layers»**. Ένοχος = **πλήρη WebGL scene re-renders ~22ms** (residual ~32ms = render-bound floor, όχι
  overlays). FIX §2.2 (1 αρχείο `BimCrosshairOverlay3D.tsx`): το snap-glue έγινε **σύγχρονο** — RAF κρατά
  φρέσκια την projection σε `snapProjectedRef` (GPU readback μένει στο RAF), ο σύγχρονος move-handler την
  καταναλώνει μέσω `resolveCrosshair3DCenter` → κλείνει το ~10ms BIM>DXF gap (extra RAF frame). Νεκρό
  `gluedRef` αφαιρέθηκε. Pure `crosshair-3d-center.test.ts` αμετάβλητο (resolver δεν άλλαξε). CHECK 6D →
  stage αυτό το ADR + το αρχείο. 🔴 browser-verify (BIM dump πριν/μετά).
- **2026-06-29** — 🔬 **Phase 4 ΜΕΤΡΗΜΕΝΟ + tooling.** NEW `__bim3dPerf.download()` (flat `.txt` στις Λήψεις,
  reuse `triggerExportDownload`+`nowISO`· καθαρό αρχείο αντί για console expand-arrows) + `resetPerf()`/
  hold-window στο `mouse-handler-perf.ts` (reset μηδενίζει cursor + κρατά ΟΛΟ το window). Καθαρό 641-sample
  BIM sweep: `cursor.totalLag` avg **31.6ms** min **1.3** p95 62, inputLatency **1.9ms**, renders 14/26.6s.
  **Διόρθωση «spikes»→λάθος:** σταθερό **~28ms present-latency πάτωμα** (paint-bound, όχι render/CPU) →
  επιβεβαιώνει «GPU present» με δεδομένα. §2.2 δεν το μειώνει (δρα προ-compositing· snap-glue path δεν
  ασκήθηκε). **Phase 5 (επόμενη session): low-latency presentation** — `desynchronized` Canvas2D overlays +
  low-latency `THREE.WebGLRenderer` + DevTools GPU track. Stage: αυτό το ADR + diag files.
- **2026-06-29** — ✅ **Phase 5 IMPLEMENTED (low-latency presentation, UNCOMMITTED).** Στόχος = το ~28ms
  present-latency πάτωμα. `desynchronized:true` + `powerPreference:'high-performance'` στον live WebGL
  renderer (`scene-setup.ts createBimRenderer` — manual webgl2 context + `context` param, γιατί three r0.170
  δεν προωθεί `desynchronized`) **και** στο 2D overlay-dispatch context (`sizeCanvasToContainerDpr` optional
  param, default false· `paintBimOverlayFrame` + onStop περνούν true). SSoT reuse: `PreviewRenderer` precedent,
  ΕΝΑΣ context-factory util. Big-player: native low-latency present (Revit/C4D) ≈ Figma desynchronized canvas ≈
  Forge/Onshape high-performance. 4 αρχεία, μηδέν `any`. CHECK 6B/6D → stage αυτό το ADR + τα 4 αρχεία.
  🔴 browser-verify (dump πριν/μετά + tearing + GPU track).
- **2026-06-29** — 🔬 **Phase 8 A/B IMPLEMENTED (HARDWARE-cursor crosshair, UNCOMMITTED).** Δοκιμή να
  παρακαμφθεί τελείως το present-latency πάτωμα: ζωγραφίζουμε το σταυρόνημα ως **OS cursor** πάνω στον
  3D container (CSS `cursor: url(...)`, παρακάμπτει το `cursor-none`) → 1:1 tracking όπως το «χέρι» του
  ViewCube, μηδέν compositor-present latency. NEW `systems/cursor/crosshair-cursor-image.ts` (pure —
  φτιάχνει το data-URL του σταυρού + hotspot) + `systems/cursor/useCrosshairCursor.ts` (hook — εφαρμόζει/
  καθαρίζει το cursor style στον container) + colocated test. Συνυπάρχει με το Canvas2D σταυρόνημα στο A/B
  (forced bright-green/bold/big για να ξεχωρίζει). Wired στο `BimViewport3D`. **Boy-Scout (N.7.1):** το
  `BimViewport3D.tsx` ξεπέρασε ξανά τις 500 γρ. → εξαγωγή των ViewCube compass/accessibility prefs σε νέο
  hook `use-bim3d-viewcube-prefs.ts` (load-effect + compass-wiring effect + optimistic toggle + state). CHECK
  6D → stage αυτό το ADR + τα cursor αρχεία. 🔴 browser-verify (A/B hardware vs canvas crosshair feel).
- **2026-06-29** — ✅ **Phase 8 ΟΡΙΣΤΙΚΟ — hardware cursor ΚΑΙ στο 2D + retire canvas crosshair (UNCOMMITTED).**
  Το A/B έκλεισε: ο **OS hardware cursor** (CSS `cursor: url(png)`, PNG υποχρεωτικό ≤32px σε Chrome/Windows)
  είναι **τέλειο 1:1** (GPU cursor plane, μηδέν compositor-present latency) → υιοθετείται ΚΑΙ στο 2D, ο
  Canvas2D `CrosshairCompositor` **αποσύρεται** (βλ. ADR-545).
  **2D root cause (SSoT audit, grep ΠΡΙΝ τον κώδικα):** το hook έβαζε σωστά το hardware cursor inline στον
  `.canvas-stack` container (`CanvasLayerStack`), ΑΛΛΑ το `DxfCanvas` (z-`docked`, `pointerEvents:'auto'`, το
  **topmost στοιχείο κάτω από τον δείκτη**) όριζε δικό του inline `cursor:'none'` → το explicit cursor του child
  νικά το inherited → σταυρόνημα αόρατο. Στο 3D δούλευε γιατί το three.js canvas είναι child ΧΩΡΙΣ δικό του cursor
  → κληρονομεί. **FIX (1 αρχείο, SSoT):** `styles/design-tokens/modules/canvas-ui.ts` — `dxfCanvasWithTools` +
  `layerCanvasWithTools` cursor fallback `'none'` → **`'inherit'`** (pan→`grab`/zoom→`zoom-in` αμετάβλητα). ΕΝΑ
  στοιχείο (ο container) ορίζει τον cursor, όλα τα canvases τον κληρονομούν — ακριβώς όπως το 3D. Big-player:
  Figma/Google web tools βασίζονται στον OS/CSS cursor (ποτέ canvas), ΕΝΑ owner + inherit.
  **Gate:** αφαιρέθηκε το `!!dxfScene` από το `useCrosshairCursor` στο 2D → φαίνεται πάντα (parity με 3D, ο
  χρήστης το επιβεβαίωσε), όπως σε άδειο canvas στο 3D.
  **Τίμημα (web-platform limit, αποδεκτό):** PNG ≤32px (όχι full-screen βραχίονες), όχι center snap-glue (ο
  hardware cursor είναι πάντα στην πραγματική θέση) — ΟΜΩΣ το snap marker ανάβει + το κλικ πιάνει το snap.
  **Retire/cleanup (dead-code ratchet CHECK 3.22):** διαγράφηκαν 11 νεκρά αρχεία — `CrosshairOverlay`,
  `CrosshairCompositor`, `crosshair-compositor-paint`/`-layout` (+2 tests), `BimCrosshairOverlay3D`, και το
  cascade που υπηρετούσε ΜΟΝΟ τον retired compositor: `crosshair-3d-center` (snap-vs-cursor center — άχρηστο,
  ο hardware cursor μένει στην πραγματική θέση) + `hover-add-badge` ("+"/"−" badge — δεν ζωγραφίζεται σε PNG
  cursor) (+2 tests). Grep επιβεβαίωσε μηδέν live importers.
  **ΕΚΚΡΕΜΕΙ (ξεχωριστά):** revert των Phase 0 διαγνωστικών (`bim3d-perf-diag` wiring σε 4 committed perf-critical
  3D αρχεία + flags `dxf-no-render`/`dxf-no-overlays` + `mouse-handler-perf` hold-window) — flag-gated, μηδέν
  production impact, ΔΕΝ μπλοκάρει commit· shared-tree risk → δική του εστιασμένη συνεδρία.
  CHECK 6B/6D → stage αυτό το ADR + ADR-545 + canvas-ui.ts + CanvasLayerStack.tsx + τις διαγραφές. 🔴 browser-verify
  (2D 1:1 όπως το «χέρι» του ViewCube) + commit (Giorgio).
- **2026-07-22** — ✅ **Φ3 — INSTANT hover κίτρινο περίγραμμα: live silhouette + 60fps pick + HoverBeautyCache (UNCOMMITTED).**
  Παράπονο Giorgio: στο 3D το κίτρινο hover περίγραμμα «καθυστερεί πολύ» ενώ στο 2D είναι ακαριαίο.
  **Διάγνωση (3 στρώματα):**
  1. **Refine-on-settle**: το silhouette (`applyBimHover`+`markSceneDirty`) ΑΝΑΒΑΛΛΟΤΑΝ κατά `SHADOW_SETTLE`
     (**350ms** ακινησίας) για να coalesce-άρει με το shadow-on frame → φαινόταν «αργό». **FIX:** LIVE — βάφεται
     αμέσως σε κάθε hover-id change (`bim3d-pointer-scheduler.runPick`). Το DXF glow ήταν ήδη live (Canvas2D).
  2. **Throttle 20fps**: ο pick έτρεχε max κάθε `HOVER_HITTEST`=50ms. **FIX:** νέα σταθερά `BIM3D_HOVER_PICK`=**16ms**
     (60fps) στο `dxf-timing.ts` — dedicated ώστε να ΜΗΝ επηρεάζει το κοινό 2D `HOVER_HITTEST`.
  3. **Το πραγματικό κόστος** (μετρημένο με `window.__bim3dPerf`, 2 sweeps): το `bim-3d-scene` render **avg 37-44ms,
     max 187ms** — κάθε live hover-change πυροδοτούσε **full-scene raster** (dirty-reason=`explicitDirty`, SSAO off).
     Ο raycast pick ήταν **0.4-2.6ms** (BVH — ο εντοπισμός ΔΕΝ ήταν το πρόβλημα). Το shadow map είναι ήδη static
     (ADR-366 §B.5), οπότε δεν υπήρχε φθηνό «static-shadows» win.
  **ΛΥΣΗ — `HoverBeautyCache`** (καθρέφτης του `DxfBackdropCache`/ADR-516 + του 2D bitmap cache/ADR-040): όταν
  αλλάζει ΜΟΝΟ το hover (camera+geometry+lights+selection static), snapshot του καθαρού beauty framebuffer
  (`copyFramebufferToTexture`, three 0.170) **ΜΕΤΑ** το beauty / **ΠΡΙΝ** το outline overlay· σε hover-only frame
  → **blit το cached beauty + redraw μόνο το outline** (~1-2ms αντί 40ms). Νέο flag `_hoverDirty` (≠ `markSceneDirty`)
  → `markHoverDirty()`· το `tick()` παίρνει fast-path όταν `_hoverDirty && !_sceneDirty && hasCapture`. Invalidation
  κληρονομεί το υπάρχον `_sceneDirty` SSoT: κάθε non-cacheable frame (backdrop-drag/section/path-trace/camera-
  interaction/animation) κάνει `invalidate()` → ποτέ stale blit.
  **SCOPE (Giorgio ενέκρινε «χωρίς section»):** section-cut → fallback στο τωρινό full render (cacheable=false),
  καμία οπισθοδρόμηση· section σε δεύτερη φάση αν χρειαστεί.
  **Αρχεία:** νέο `scene/hover-beauty-cache.ts` (+colocated test) · `scene-render-frame.ts` (capture hook +
  `renderHoverOnlyFrame`) · `ThreeJsSceneManager.ts` (`_hoverDirty`/`markHoverDirty`/tick fast-path· 500/500 μετά
  blank-line/comment μάζεμα) · `scene-manager-construct.ts` (wire) · `bim3d-pointer-scheduler.ts` (hover→`markHoverDirty`).
  **Tests:** `hover-beauty-cache.test.ts` (state machine 3/3) + scheduler 12/12 (markSceneDirty→markHoverDirty στα BIM
  hover assertions) + dxf-backdrop/scene-dirty regression green. **REVERTIBLE:** τα σχόλια στον scheduler δείχνουν
  το refine-on-settle path (επιλογή «Α»: dedicated μικρό settle) αν το live αποδειχθεί βαρύ.
  CHECK 6D → stage αυτό το ADR + τα 5 αρχεία. 🔴 browser-verify (hover 60fps, όχι FPS drop σε πυκνά mesh π.χ. σκάλα)
  + commit (Giorgio).
- **2026-07-26** — ✅ **Φ4 — `RedrawLevel`: το overlay επίπεδο γίνεται πρώτης τάξεως πολίτης του render gate.**
  **ΤΟ INCIDENT:** ο Giorgio ανέφερε ότι στο 3D οι raw-DXF οντότητες φωτίζονται στο hover, αλλά **οι κολώνες
  (BIM meshes) ΟΧΙ**. Browser-verified με Chrome (2026-07-26): (α) το **κλικ** σε κολώνα την επιλέγει κανονικά
  (χρυσό silhouette + grips) → raycast/highlighter/`SelectionOutlinePass` **υγιή**· (β) το κίτρινο hover
  περίγραμμα εμφανιζόταν **σε κολώνα από την οποία ο κέρσορας είχε ήδη φύγει** (παγωμένο highlight)· (γ) ένα
  απλό scroll το **ξεκόλλαγε** ακαριαία. Άρα η κατάσταση υπολογιζόταν σωστά — **δεν ζωγραφιζόταν ποτέ καρέ**.
  **ROOT CAUSE (regression του ΙΔΙΟΥ του Φ3):** το Φ3 πρόσθεσε δεύτερο επίπεδο ακύρωσης (`_hoverDirty` →
  `markHoverDirty()`), αλλά το gate του scheduler — `isSceneDirtyFromState` (`scene-dirty-state.ts`), που καλείται
  από `BimViewport3D.tsx:158` — έμεινε με **έξι booleans, κανένα εκ των οποίων το `_hoverDirty`**. Άρα:
  `markHoverDirty()` → gate=**false** → `tick()` **ποτέ** → η fast path του Φ3 ήταν **κώδικας που δεν εκτελείτο
  ποτέ από μόνος του**· φαινόταν μόνο όταν κάτι *άλλο* έκανε τη σκηνή dirty. Το raw-DXF glow επιβίωσε επειδή
  είναι Canvas2D overlay με δικό του RAF (`use-hover-glow-pass`) και δεν ρωτά αυτό το gate — **το ίδιο το
  σύμπτωμα «DXF ναι / BIM όχι» ήταν η υπογραφή της αιτίας**. Το `🔴 browser-verify` του Φ3 δεν είχε γίνει ποτέ.
  **ΓΙΑΤΙ ΤΟ ΞΕΦΥΓΕ ΤΟ TEST:** το `scene-dirty-state.test.ts` ήταν **χειρόγραφο ανά πεδίο** — καθρέφτιζε τον
  κώδικα αντί να τον ελέγχει, οπότε έμεινε πράσινο. Το ίδιο σχήμα με το ADR-693 Φ2, που **σωστά** πρόσθεσε
  7η είσοδο (`meshRevealActive`) για ακριβώς αυτόν τον λόγο· το hover απλώς ξεχάστηκε.
  **ΑΠΟΦΑΣΗ (big-player doctrine):** η αιτία δεν ήταν η ξεχασμένη γραμμή αλλά η **αναπαράσταση** — N booleans
  απαιτούν χειροκίνητο OR σε **δύο** σημεία (`buildSceneDirtyState` + `isSceneDirtyFromState`), άρα κάθε νέο
  επίπεδο είναι νέα ευκαιρία σιωπηλής αστοχίας. Ο **APS/Forge Viewer** εκθέτει
  `Viewer3DImpl.invalidate(needsClear, needsRender, overlayDirty)` — το overlay είναι **ρητά** ξεχωριστό επίπεδο
  ακύρωσης· το three.js `OutlinePass` είναι επίσης ξεχωριστό pass πάνω από το beauty. Πάμε **ένα βήμα παραπέρα**
  από τα N παράλληλα booleans: **ΕΝΑ ολικά διατεταγμένο επίπεδο** με **monotonic escalation**.
  **ΛΥΣΗ — νέο SSoT `scene/scene-redraw-level.ts`** (pure, μηδέν THREE/React):
  `RedrawLevel = { NONE:0, OVERLAY:1, FULL:2 }` (**η σειρά ΕΙΝΑΙ ο μηχανισμός** — συγκρίνεται με `>`) +
  `escalateRedraw` (max· ένα overlay αίτημα **δεν μπορεί** να υποβαθμίσει εκκρεμές full → εξαφανίζεται δομικά
  μια κατηγορία race που το Φ3 κάλυπτε ad-hoc με `&& !_sceneDirty`) + `needsRedraw` + `isOverlayOnlyRedraw` +
  `allDirtyRedrawLevels` (η βάση των anchors).
  **ΑΛΛΑΓΕΣ:** `scene-dirty-state.ts`: `explicitDirty: boolean` → `requestedRedraw: RedrawLevel`, τελευταίος όρος
  = `needsRedraw(...)` ώστε **νέο επίπεδο να ανοίγει το gate αυτόματα** · `ThreeJsSceneManager.ts`:
  `_sceneDirty`+`_hoverDirty` → ΕΝΑ `_redraw: RedrawLevel` με μοναδικό γραφέα το ιδιωτικό `_request()`·
  `markSceneDirty()`/`markHoverDirty()` **αμετάβλητα ως δημόσιο API** (≈29 call sites δεν αγγίχτηκαν) ·
  `bim3d-perf-diag.ts`: μετονομασία πεδίου (το `NONE:0` είναι falsy → το reason-histogram μετρά σωστά).
  **ΒΟΝUS FIX — consume-before-render:** το `tick()` μηδενίζει το επίπεδο **πριν** σχεδιάσει, ώστε ένα
  `markSceneDirty` που πυροδοτείται *μέσα* στο render να επιβιώνει για το επόμενο καρέ· η παλιά σειρά (reset στο
  τέλος) το κατάπινε σιωπηλά.
  **ANCHORS (ADR-587 pattern) — το κομμάτι που είναι αυστηρότερο από τους μεγάλους παίχτες:** τα tests παράγονται
  από τον **ορισμό** (`it.each(allDirtyRedrawLevels())`), όχι από λίστα γραμμένη στο χέρι → **κάθε νέο
  `RedrawLevel` μπαίνει αυτόματα υπό έλεγχο και οφείλει να ανοίγει το gate**. Επαληθεύτηκε με **mutation test**:
  επαναφορά της παλιάς σημασιολογίας (`=== FULL`) → το anchor **κοκκίνισε** (1 failed/12), δηλαδή πιάνει
  ακριβώς το bug που πέρασε αόρατο επί ~1 μήνα. Επίσης anchors για monotonic/idempotent/commutative-fold.
  **Αρχεία:** νέο `scene/scene-redraw-level.ts` + `__tests__/scene-redraw-level.test.ts` · `scene-dirty-state.ts`
  (+test σε exhaustive anchors) · `ThreeJsSceneManager.ts` · `bim3d-perf-diag.ts` · `hover-beauty-cache.ts` (σχόλιο).
  **Tests:** 24 suites / 174 tests πράσινα στο `bim-3d/scene/__tests__` + scheduler 12/12. N.18 `jscpd:diff` καθαρό.
  **+ `__tests__/scene-manager-tick.test.ts`** (νέο): τα άλλα δύο suites κατοχυρώνουν τη σημασία των
  επιπέδων και ότι ανοίγουν το gate, αλλά **κανένα δεν απέδειχνε ότι το καρέ σχεδιάζεται στη σωστή
  διαδρομή** — ίδιο σχήμα με το incident (κάθε κρίκος σωστός, η σύνδεσή τους ανέλεγκτη). Καλύπτει
  OVERLAY→blit, FULL→beauty, **OVERLAY σε cache MISS→fallback σε full** (χωρίς αυτό ένα hover πάνω σε
  άδειο cache θα άφηνε το καρέ ΑΣΧΕΔΙΑΣΤΟ — το ίδιο σύμπτωμα από άλλη πόρτα), + exhaustive anchor
  «κάθε dirty επίπεδο σχεδιάζει πάντα κάτι». **Browser-verified 2026-07-26** (1568px viewport): hover
  σε κολώνα → κίτρινο ΑΚΑΡΙΑΙΑ· μετακίνηση σε άλλη → ακολουθεί, η προηγούμενη σβήνει· κενός χώρος →
  καθαρίζει πλήρως· status readout «Στύλος · 500×250mm»· snap glyph αναλλοίωτο. Και τα τρία σκέλη του
  συμπτώματος (δεν εμφανιζόταν / κολλημένο σε παλιά κολώνα / χρειαζόταν scroll) εξαφανίστηκαν.
  `ThreeJsSceneManager` 498/500 μετά την εξαγωγή του `scene-manager-tick.ts` (N.7.1).
  CHECK 6B/6D → stage αυτό το ADR + τα 6 αρχεία. 🔴 browser-verify (hover σε κολώνα → κίτρινο ΑΚΑΡΙΑΙΑ· καμία
  οπισθοδρόμηση σε FPS/selection) + commit (Giorgio).
- **2026-07-26** — 🐛 **Φ4 — το κίτρινο περίγραμμα του Φ3 ΔΕΝ εμφανιζόταν ΠΟΤΕ στα BIM στοιχεία: `RedrawLevel` SSoT.**
  **Σύμπτωμα:** hover σε κολώνα → κανένα silhouette, ενώ ΟΛΗ η αλυσίδα (raycast → highlighter →
  `SelectionOutlinePass`) δούλευε. Το raw-DXF glow επιβίωνε μόνο επειδή είναι Canvas2D overlay με δικό του RAF
  (`use-hover-glow-pass`) που δεν ρωτά το gate.
  **Root cause — Η ΑΝΑΠΑΡΑΣΤΑΣΗ, ΟΧΙ Η ΞΕΧΑΣΜΕΝΗ ΓΡΑΜΜΗ.** Η σκηνή είναι on-demand: ο `UnifiedFrameScheduler`
  καλεί `tick()` ΜΟΝΟ όταν το gate (`isSceneDirtyFromState`) πει «βρώμικη». Το Φ3 πρόσθεσε δεύτερο επίπεδο
  ακύρωσης (`_hoverDirty`) αλλά το gate έμεινε με ΕΝΑ boolean (`explicitDirty`) → το hover σήκωνε σημαία που
  **κανείς δεν διάβαζε** → το `tick()` δεν καλούνταν ποτέ, άρα ούτε το fast-path του Φ3. N ανεξάρτητα booleans
  απαιτούν χειροκίνητο OR σε **δύο** σημεία (`buildSceneDirtyState` + `isSceneDirtyFromState`) — κάθε νέο επίπεδο
  είναι μια νέα ευκαιρία να ξεχαστεί, σιωπηλά. Έμεινε αόρατο ~1 μήνα.
  **FIX — ΕΝΑ ολικά διατεταγμένο επίπεδο** (νέο `scene/scene-redraw-level.ts`, pure): `RedrawLevel`
  `NONE(0) < OVERLAY(1) < FULL(2)`. Το `explicitDirty: boolean` → `requestedRedraw: RedrawLevel`· το gate κλείνει με
  `needsRedraw(level)`, άρα **νέο επίπεδο ανοίγει το gate αυτόματα** — το «ξέχασα το OR» γίνεται αδύνατο by
  construction (δεν υπάρχει δεύτερο πεδίο). `_sceneDirty`+`_hoverDirty` → ένα `_redraw`, με μοναδικό γραφέα το
  `_request()` = **monotonic escalation**: φθηνό αίτημα δεν υποβαθμίζει ποτέ εκκρεμές ακριβό (έσβησε ολόκληρη
  κατηγορία race — hover μετά από `markSceneDirty` θα «έτρωγε» τη γεωμετρική αλλαγή για ένα καρέ). Το fast-path
  guard `_hoverDirty && !_sceneDirty` του Φ3 αντικαταστάθηκε από `isOverlayOnlyRedraw(level)` (ο ίδιος αποκλεισμός,
  by construction). Επίσης **consume-before-render**: το επίπεδο μηδενίζεται ΠΡΙΝ το render, ώστε ένα `markSceneDirty`
  που πυροδοτείται ΜΕΣΑ στο render (subscription/callback) να επιβιώνει για το επόμενο καρέ αντί να καταπίνεται.
  **Σύγκλιση big players:** Autodesk Forge `Viewer3DImpl.invalidate(needsClear, needsRender, overlayDirty)` — το overlay
  είναι ρητά ξεχωριστό επίπεδο ακύρωσης. Εδώ ένα βήμα παραπέρα: ordered level αντί για N παράλληλα booleans που ο
  call site πρέπει να συνδυάσει σωστά.
  **Αρχεία:** νέο `scene/scene-redraw-level.ts` (+colocated test) · `scene-dirty-state.ts` (`requestedRedraw` +
  ⚠️ σχόλιο-φράχτης «νέα είσοδος → πρόσθεσέ την ΚΑΙ στον predicate») · `ThreeJsSceneManager.ts` · `bim3d-perf-diag.ts` ·
  `hover-beauty-cache.ts` (διόρθωση σπασμένου `@see` path).
  **Tests:** `scene-redraw-level.test.ts` + `scene-dirty-state.test.ts` **εξαντλητικό anchor** πάνω στο
  `allDirtyRedrawLevels()` — κάθε ΝΕΟ `RedrawLevel` μπαίνει αυτόματα στον έλεγχο και οφείλει να ανοίγει το gate,
  χωρίς να το θυμηθεί κανείς (24/24 green· hover-beauty-cache regression green).
  **Καθαρίστηκαν:** αναφορές σε ανύπαρκτο `ADR-549-3d-cursor-swim-perf.md` (σωστό: `…-render-loop.md`) σε 2 αρχεία.
  **N.7.1 split (CHECK 4 μπλόκαρε στις 510/500):** νέο `scene/scene-manager-tick.ts` — **εξαγωγή, όχι
  ψαλίδισμα σχολίων**. Ο manager κρατά την **κατάσταση** (`_redraw`, `lastTickTime`) και το lifecycle·
  το module κρατά την **απόφαση διαδρομής** ενός καρέ (`renderTickFrame` = overlay-blit ή full render,
  με fallback σε cache miss) + το `captureFrameDataURL` (ίδιο concern: σύγχρονο render ενός καρέ, στο
  ίδιο task ώστε να δουλεύει χωρίς `preserveDrawingBuffer`) + το `dxf-no-render` diag flag (απομονωμένο
  ώστε η αφαίρεση του Φ0 διαγνωστικού να είναι μία διαγραφή). `ThreeJsSceneManager` 510 → **498**.
  CHECK 6D → stage αυτό το ADR + τα 7 αρχεία. 🔴 browser-verify (hover σε κολώνα → κίτρινο περίγραμμα ακαριαία).
- **2026-07-26** — 🐛 **Φ5 — ΜΑΥΡΗ 3D ΣΚΗΝΗ σε κάθε hover πάνω σε BIM στοιχείο: το snapshot του Φ3 δεν
  γραφόταν ΠΟΤΕ (MSAA read framebuffer).** Browser-reported Giorgio· browser-proven root cause.
  **Σύμπτωμα:** μόλις ο κέρσορας μπει στη σκηνή και κάνει hover σε κολώνα/τοιχίο, **όλη η οθόνη
  μαυρίζει** και μένουν μόνο τα κίτρινα περιγράμματα «φαντάσματα» + ο ViewCube· βγαίνοντας εκτός
  σκηνής επανέρχεται. Ντετερμινιστικό, σε κάθε όροφο και στο «Όλοι οι όροφοι».
  **Συσχέτιση:** ΔΕΝ το προκάλεσε το Φ4. Το Φ4 **ενεργοποίησε** τη διαδρομή του Φ3 που **δεν είχε
  εκτελεστεί ΠΟΤΕ** (το gate ήταν κλειστό ~1 μήνα) και εξέθεσε προϋπάρχον σφάλμα του Φ3.
  **Root cause (μετρημένο ζωντανά στον browser, ΟΧΙ εικασία):** ο main renderer φτιάχνεται με
  `antialias: true` (`scene-setup.ts:139`) → το default framebuffer είναι **multisampled**
  (`gl.SAMPLES = 4`). Το `HoverBeautyCache.capture()` καλούσε `renderer.copyFramebufferToTexture(...)`,
  δηλαδή `glCopyTexSubImage2D`, που κατά **OpenGL ES 3.0 §3.8.5** παράγει **INVALID_OPERATION όταν το
  `SAMPLE_BUFFERS` του read framebuffer είναι > 0**. Μετρημένο: `glErrorAfterCopy = 1282` σε **κάθε**
  κλήση, `SAMPLES = 4`, `FRAMEBUFFER_BINDING = null`. Το `FramebufferTexture` έμενε **μηδενισμένο**, το
  `capture()` δήλωνε παρ' όλα αυτά επιτυχία (`captured = true` **χωρίς κανέναν έλεγχο**), και το
  `blit()` ζωγράφιζε **μαύρο** πάνω από το σωστό καρέ. Ο αδελφός `DxfBackdropCache` (ADR-516) δεν
  έπασχε γιατί **σχεδιάζει μέσα** στον RT αντί να αντιγράφει την οθόνη.
  **Διάγνωση (πρωτόκολλο handoff §4Α):** η διχοτόμηση beauty-vs-cache έδειξε αμέσως ότι το beauty ήταν
  υγιές (κέρσορας εκτός canvas → τέλεια σκηνή) και ο cache ένοχος. Επιβεβαίωση με GL instrumentation
  στο ζωντανό context (patch του `copyTexSubImage2D` + `getError`).
  **FIX (ο τρόπος που το ορίζει η ίδια η spec):** ένα multisampled framebuffer **δεν αντιγράφεται —
  αναλύεται (resolve)**. `capture()` πλέον: `renderer.setRenderTarget(rt)` (DRAW = cache RT) →
  raw `gl.bindFramebuffer(READ_FRAMEBUFFER, null)` (READ = οθόνη) → `gl.blitFramebuffer(1:1, NEAREST)`
  = **MSAA resolve** → `renderer.setRenderTarget(null)`. Μετρημένο μετά: `blitErr = 0` με πραγματικό
  περιεχόμενο (avg 128 / max 190 vs 0 πριν).
  **Τρεις παγίδες που κλειδώθηκαν με σχόλιο + test (όλες browser-measured, όχι θεωρία):**
  (1) ο RT **ΠΡΕΠΕΙ** να μείνει **γραμμικός RGBA8** — ο multisample resolve απαιτεί **ταυτόσημα**
  internal formats, και το `SRGBColorSpace` κάνει το three να διαλέξει `SRGB8_ALPHA8` → **1282 + μαύρο
  ξανά** (μετρημένο). Γι' αυτό το blit-back γίνεται με **pass-through `ShaderMaterial`** (ένα raw
  shader δεν εφαρμόζει τον sRGB output transfer· τα bytes είναι ήδη screen-encoded → pixel-identical,
  καμία διπλή μετατροπή). (2) η **αντίστροφη** διαδρομή (blit RT → οθόνη) απαγορεύεται από την
  ES 3.0 §4.3.2 (multisampled DRAW) — μετρημένο `1282` → η επαναφορά μένει fullscreen quad.
  (3) το READ **δεν** δένεται μέσω `renderer.state.bindFramebuffer`: η cache του three ενημερώνει μόνο
  τα FRAMEBUFFER/DRAW κλειδιά, οπότε ο wrapper θα ΠΑΡΕΛΕΙΠΕ το bind και το blit θα διάβαζε τον ΙΔΙΟ
  τον RT. Το `setRenderTarget(null)` στο τέλος ξανα-συγχρονίζει την cache.
  **Belt-and-suspenders (N.7.2 §4) — η βελτιστοποίηση δεν κρατά όμηρο την ορθότητα:** το `capture()`
  **επαληθεύει** το resolve **μία φορά** (`getError()` — sync stall, απαγορευμένο per-frame) και
  κρατά το αποτέλεσμα. Αποτυχία / WebGL1 → ο cache **αυτο-απενεργοποιείται μόνιμα**, `hasCapture()`
  μένει `false`, το `renderTickFrame` πέφτει σε πλήρες render. Χειρότερη περίπτωση = πιο αργό hover·
  **ποτέ ξανά λάθος εικόνα**. Αυτό ακριβώς έλειπε: το παλιό `capture()` **δήλωνε επιτυχία χωρίς να
  ρωτήσει κανέναν**.
  **ΔΕΥΤΕΡΟ ΕΥΡΗΜΑ (SSoT ασυμμετρία, από το grep audit):** ο `hoverBeautyCache` **δεν** ακυρωνόταν σε
  `resize()` / `syncDevicePixelRatio()`, ενώ ο αδελφός `dxfBackdrop` ακυρωνόταν. Ό,τι αλλάζει το
  **drawing buffer** είναι η μοναδική κατηγορία που δεν καλύπτεται από το «κάθε FULL redraw ξανα-πιάνει
  snapshot» → ένα hover καρέ μπορούσε να blit-άρει τεντωμένο καρέ άλλου μεγέθους. Νέο ιδιωτικό
  `invalidateFrameCaches()` = ο ΕΝΑΣ ορισμός του «το drawing buffer άλλαξε ⇒ κανένα cached καρέ δεν ισχύει».
  **SSoT audit (ΠΡΙΝ τον κώδικα):** `ensureSizedRenderTarget` (`scene/sized-render-target.ts`) είναι ο
  υπάρχων SSoT για size-managed RTs (4 καταναλωτές) → **χρησιμοποιήθηκε, δεν αντιγράφηκε**· το
  `renderer.getContext() as WebGL2…` είναι ήδη καθιερωμένο idiom (`section-stencil-renderer`,
  `section-cut-parity`)· καμία άλλη «screen → texture» βοηθητική δεν υπήρχε → η λογική έμεινε **μέσα
  στον μοναδικό ιδιοκτήτη** του snapshot, κανένα νέο module. N.18 `jscpd:diff` καθαρό.
  **Tests — το παλιό suite ήταν ΠΡΑΣΙΝΟ ενώ το feature ήταν 100% σπασμένο:** mock-άριζε το
  `copyFramebufferToTexture` και μετρούσε ότι *κλήθηκε*, ποτέ ότι *πέτυχε*. Ξαναγράφτηκε σε **11 tests**
  που κλειδώνουν το συμβόλαιο: σειρά GL κλήσεων του resolve, 1:1 ορθογώνιο + NEAREST, 🔴 «GL σφάλμα ⇒
  ΠΟΤΕ hit», αυτο-απενεργοποίηση χωρίς retry storm, probe-once, WebGL1 = μόνιμο miss, **anchor ότι ο RT
  μένει γραμμικός** (αν κάποιος τον κάνει sRGB «για χρωματική ακρίβεια», κοκκινίζει ΠΡΙΝ τον browser).
  **Mutation test:** αφαίρεση της επαλήθευσης → **2 anchors κόκκινα** (9/11) — δηλαδή πιάνουν ακριβώς
  το bug. Σύνολο `bim-3d/scene/__tests__`: **25 suites / 189 tests πράσινα**.
  **Browser-verified 2026-07-26** (1568px viewport, ίδιο URL αναπαραγωγής): hover σε κολώνα → σκηνή
  **πλήρως ορατή** + κίτρινο περίγραμμα + status «Στύλος · 250mm»· επαληθεύτηκε σε **1ος Όροφος**,
  **Ισόγειο** (549 στοιχεία) και **«Όλοι οι όροφοι»** (πολυόροφη σκηνή). Το γρήγορο μονοπάτι όντως
  τρέχει (δεν είναι σιωπηλό fallback): GL counters σε 3 hover → `blitFramebuffer(capture) = 0`
  (άρα **κανένα** full render — όλα τα καρέ ήταν overlay-only blit), `copyTexSubImage2D = 0`
  (η σπασμένη κλήση εξαφανίστηκε), `getError = 0` (τηρείται το probe-once).
  **N.7.1 — ΕΞΑΓΩΓΗ, ΟΧΙ ΨΑΛΙΔΙΣΜΑ:** ο `ThreeJsSceneManager` χτύπησε 507/500. Η ακύρωση δΕΝ
  έμεινε ως ιδιωτική μέθοδος εκεί: μετακινήθηκε στο `scene-manager-resize.ts` ως νέο dep
  `invalidateFrameCaches`, που το καλούν **και οι δύο** apply συναρτήσεις. Σωστότερο SSoT
  (ο κανόνας ανήκει στον ιδιοκτήτη του resize, όχι στα call sites) — μία θέση, όχι δύο. 507 → **499**.
  **Αρχεία:** `scene/hover-beauty-cache.ts` (ξαναγράφτηκε) · `scene/__tests__/hover-beauty-cache.test.ts`
  (ξαναγράφτηκε) · `scene/scene-manager-resize.ts` (`invalidateFrameCaches` dep) ·
  `scene/ThreeJsSceneManager.ts` (περνά το callback).
  CHECK 6B/6D → stage αυτό το ADR + τα 4 αρχεία. ✅ browser-verified. 🟡 UNCOMMITTED (commit: Giorgio).
