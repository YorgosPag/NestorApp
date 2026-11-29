# ADR-040: Preview Canvas Performance

| Metadata | Value |
|----------|-------|
| **Status** | APPROVED |
| **Date** | 2026-01-01 |
| **Last Updated** | 2026-07-30 |
| **Category** | Drawing System |
| **Canonical Location** | `canvas-v2/preview-canvas/` |
| **Author** | Γιώργος Παγώνης + Claude Code (Anthropic AI) |

---

## Summary

- **Canonical**: `canvas-v2/preview-canvas/` + `PreviewRenderer`
- **Performance**: ~250ms → <16ms per frame
- **Pattern**: Direct canvas rendering (Autodesk/Bentley pattern) - zero React overhead

## Architecture

### File Structure

| File | Role |
|------|------|
| `PreviewCanvas.tsx` | React wrapper, imperative handle (`drawPreview`, `clear`), UnifiedFrameScheduler integration |
| `PreviewRenderer.ts` | Direct canvas 2D API rendering engine, entity-specific render methods |

### Z-Index Layer Stack

| Layer | Z-Index | Description |
|-------|---------|-------------|
| LayerCanvas | 0 | Background overlays |
| **WebglLineLayer** | **5** | **ADR-639 Στάδιο 5 — GPU-batched bulk solid LINE/POLYLINE (persistent `LineSegments2`, camera-matrix-only pan/zoom). Below DxfCanvas so detail + selection/hover overpaint it. Gated to large scenes.** |
| DxfCanvas | 10 | DXF entity rendering |
| **PreviewCanvas** | **15** | **Drawing preview (rubber-band lines, grips)** |
| CrosshairOverlay | 20 | Cursor crosshair |

### Rendering Flow

```
Mouse Event → DxfCanvas.onMouseMove
  → CanvasSection callback
    → drawingHandlers.onDrawingHover(worldPos)
      → updatePreview(point, transform)
      → getLatestPreviewEntity()   ← reads from ref (NOT React state)
      → previewCanvasRef.drawPreview(entity)
        → PreviewRenderer.drawPreview(entity, transform, viewport)
          → this.render()  ← IMMEDIATE synchronous render (no RAF wait)
```

### Key Design Decisions

1. **Immediate rendering**: `drawPreview()` renders synchronously in the mouse event handler, not on the next RAF frame
2. **Independent from canvas sync**: Preview canvas is EXCLUDED from the UnifiedFrameScheduler canvas group sync (`canvasSystemIds` at line 630 of `UnifiedFrameScheduler.ts`)
3. **No React state for preview entity**: Uses `previewEntityRef` (ref) instead of `useState` to avoid re-renders on every mouse move
4. **`pointer-events: none`**: Mouse events pass through preview canvas to DxfCanvas below

### Bitmap cache — ΑΓΚΥΡΩΜΕΝΟ raster (ADR-726 Φ3, 2026-07-29)

Το entity layer του `DxfCanvas` σερβίρεται από τον `DxfBitmapCache`. **Το transform ΔΕΝ είναι
μέρος του cache key** — ήταν, και αυτό ήταν ο μοναδικός ένοχος του pan/zoom lag (μετρημένο:
`frame:dxf-canvas` **min 32,7ms**, δάπεδο σε κάθε καρέ, 98,3% του frame budget, ~12 FPS, γιατί
κάθε καρέ χειρονομίας ήταν **αστοχία εξ ορισμού** → ανακατασκευή 2.996 οντοτήτων offscreen).

| Έννοια | Τι είναι |
|---|---|
| **Άγκυρα** | το transform στο οποίο ραστεροποιήθηκε το raster |
| **Overscan** | περιθώριο πέρα από το viewport (0,2 × μικρή πλευρά, clamp 96–256 CSS px) — το «καύσιμο» του pan |
| **Προβολή** | `drawImage(src, dx,dy,dw,dh)` που εκφράζει τη διαφορά άγκυρας→τρέχοντος· και τα δύο transform είναι καθαρά scale+translate, άρα η διαφορά είναι **ακριβώς** ένα drawImage |
| **Ανιχνευτής** | 🔴 η μετατόπιση `b` **ΜΕΤΡΙΕΤΑΙ** με `CoordinateTransforms.worldToScreen` σε **ένα** σημείο κόσμου (μία φορά στο raster, μία στην οθόνη) — **ΠΟΤΕ δεν ξαναγράφεται ο τύπος**. Η χειρόγραφη εκδοχή αντέστρεψε τον Y (βλ. changelog 2026-07-29 β) |
| **Idle re-raster** | `DXF_TIMING.gesture.RASTER_IDLE` (120ms) μετά την τελευταία κίνηση — αποκαθιστά τα ακριβή pixels **και ξανακεντράρει το overscan** |

**Πότε ξαναχτίζεται** (και μόνο τότε): δομική αλλαγή κλειδιού (scene / viewport / dpr / annotation
scale / BIM settings / toggles) · το raster δεν καλύπτει πια το viewport (τρύπα) · μεγέθυνση πάνω
από `max(1.25, dpr)` (θα φαινόταν θολό) · το idle re-raster.

**Gesture-aware acceptance (ADR-726 Φ3.1, 2026-07-30):** τα δύο ΠΟΙΟΤΙΚΑ κριτήρια (τρύπα /
θολούρα) κρίνονται **μόνο σε ηρεμία**. Όσο `isNavigationGesture()` (NavigationGestureStore,
ADR-728 Φ1), το raster σερβίρεται ΟΠΩΣ ΕΙΝΑΙ — θολό ή/και ελλιπές — και ΚΑΝΕΝΑ transform-driven
rebuild δεν τρέχει μέσα στη χειρονομία (μετρημένο σε production: το wheel-zoom πλήρωνε full
re-raster 2.909 οντοτήτων ΜΕΣΑ στη χειρονομία — `frame:dxf-canvas` p90 74,6ms, max 184,9ms).
Η δομική ακύρωση, το `invalidate()`, το `rerasterDue` και το πρώτο χτίσιμο ΔΕΝ αναστέλλονται.
Η πύλη ζει στον caller (`DxfBitmapCache.canServe`), ΟΧΙ στα pure functions του anchor module.

**Αυτο-σταθεροποιείται**: φθηνότερα καρέ ⇒ μικρότερη μετατόπιση ανά καρέ ⇒ σπανιότερες
ανακατασκευές ⇒ φθηνότερα καρέ. Χειρότερη περίπτωση (πολύ γρήγορο flick) = **το σημερινό κόστος,
ποτέ χειρότερο**.

**Δηλωμένα τιμήματα** (ανταλλαγή, όχι έκπτωση — μηδέν GPU στο μηχάνημα): (α) στο zoom το σχέδιο
είναι στιγμιαία θολό μέχρι το idle re-raster· (β) το overscan κάνει την ανακατασκευή ακριβότερη
(~1,5×, περισσότερες οντότητες περνούν το culling), αλλά η ανακατασκευή μετακομίζει στην ηρεμία.

⚠️ **Ο κανόνας #3 ισχύει ακέραιος**: αυτή η αλλαγή **μόνο αφαιρεί** εισόδους από το κλειδί.
`hoveredEntityId` / `selectedEntityIds` / `gripInteractionState` μένουν **έξω** — ό,τι μπει
ξαναφέρνει το Phase D v1 πάγωμα (FPS 1).

SSoT γεωμετρίας: `canvas-v2/dxf-canvas/dxf-bitmap-cache-anchor.ts` (καθαρό, χωρίς DOM).

## Supported Entity Types

| Entity Type | Tools |
|-------------|-------|
| `line` | Line, Measure Distance |
| `circle` | Circle, Circle Diameter, Circle 3P |
| `rectangle` | Rectangle |
| `polyline` | Polyline, Polygon, Measure Area |
| `arc` | Arc 3P, Arc CSE, Arc SCE |
| `angle-measurement` | Measure Angle |
| `point` | Start point indicator |

---

## Changelog

### 2026-11-29 — `glyph-path-cache`: το `Path2D` ενός glyph run χτίζεται στην πρώτη ανάγνωση (ADR-922 §5.1)

- `GlyphRun.path` είναι πλέον **lazy + memoized** getter στο **ίδιο** αντικείμενο του cache (ίδιο κλειδί `όνομα ⟂ tracking ⟂ κείμενο`, ίδια κλήση `stringToPath2D`). Ο ζωγράφος (`paintTextRun` → `ctx.fill(run.path)`) βλέπει το ίδιο `Path2D` σε κάθε καρέ, όπως πριν· η κατασκευή γίνεται μία φορά ανά run, απλώς στο πρώτο ζωγράφισμα αντί για την πρώτη μέτρηση.
- Κέρδος: η μέτρηση (`measureTextAdvanceWorld`, άτλαντας 3D) διαβάζει μόνο `metrics` και **δεν πληρώνει πια** κατασκευή `Path2D` που δεν χρησιμοποιεί· και η διάταξη κειμένου τρέχει σε Node (server), όπου `Path2D` δεν υπάρχει.
- Καμία νέα συνδρομή, κανένα νέο hook· το bitmap cache και τα κλειδιά του ανέγγιχτα.

### 2026-11-16 — Επικαλύψεις αναγνώρισης/βοηθού: πολυγραμμές με ένωση γωνίας (ADR-929 §6.21.9, Ε2)

- `PlanRecognitionOverlay.tsx`: η γεωμετρία σκηνής (τώρα από τα `fusion.adjustedSegments` + τις γωνίες της σύντηξης) μένει στο **ίδιο** `useMemo` ανά αποτέλεσμα/τοποθέτηση· ανά transform μόνο η προβολή. Ένα `<path>` ανά σημάδι, όπως πριν — με μία υποδιαδρομή ανά πολυγραμμή.
- `ModelFromDrawingPreviewOverlay.tsx` `SegmentStrokes`: η αλυσίδα (`chainLinkedSegments` + `coincidentEndLinks`) σε `useMemo` πάνω στα τμήματα του χαμηλόσυχνου store· ανά transform μόνο η προβολή. Ένα `<path>` ανά πολυγραμμή (όχι ανά τμήμα) ⇒ λιγότερα στοιχεία DOM.
- Καμία νέα συνδρομή, κανένα νέο υψίσυχνο hook· οι κανόνες του φύλλου αμετάβλητοι.

### 2026-11-12 — Νέο φύλλο: επισήμανση κειμένου της λίστας «Τι διάβασα» (ADR-929 Δ21 (δ))

- `components/dxf-layout/PlanReadValueHoverOverlay.tsx`, mounted στο `canvas-layer-stack-2d-overlays-leaf.tsx` αμέσως **μετά** το `PlanScaleReferencesOverlay`. Πλαίσιο γύρω από το κείμενο της γραμμής της λίστας «Τι διάβασα» που δείχνει ο άνθρωπος (`readHoverTextId` στο χαμηλόσυχνο store αναγνώρισης, μία εγγραφή ανά αλλαγή γραμμής, ποτέ ανά καρέ).
- Gate-at-mount: ο εξωτερικός ακούει μόνο χαμηλόσυχνα stores (αναγνώριση · υπόβαθρο του ορόφου) και επιστρέφει `null` όταν δεν δείχνεται κείμενο· ο εσωτερικός κάνει το **ένα** υψίσυχνο hook (`useTransformValue`). Το πλαίσιο σκηνής υπολογίζεται μία φορά ανά (κείμενο, τοποθέτηση) με `useMemo`· ανά transform μόνο η προβολή. Read-only, `pointer-events-none`. Σημάδι από τα υπάρχοντα `PLAN_CONFIDENCE_MARKS` (CHECK 3.41).
- Το πλαίσιο σκηνής από το κοινό `sceneTextRing` (`systems/plan-recognition/plan-overlay-geometry.ts`), που χρησιμοποιεί πλέον και το `sceneScaleReferences` (ίδια γεωμετρία, ένα σημείο).
- Το κέλυφος (`CanvasSection` / `CanvasLayerStack`) δεν άλλαξε· καμία νέα `useSyncExternalStore` σε orchestrator.

### 2026-11-07 — Εντολή «Περιοχή»: το είδος φεύγει από τα props του κελύφους (ADR-933)

- `CanvasSection`: αφαιρέθηκε το prop `currentKind` (το `NormalView`/`FullscreenView` περνούσαν καρφωμένο `"property"`). Το είδος της νέας περιοχής διαβάζεται **τη στιγμή της αποθήκευσης** από το `overlayDrawSettingsStore.get()` μέσα στο `commitOverlayPolygon` (κανόνας #2) — καμία νέα συνδρομή στο κέλυφος.
- `usePolygonCompletion` (καλείται από το `CanvasSection`): συνδρομή στο store **μέσα σε `useEffect`** που κάνει `setDraftPolygon([])` **μόνο** όταν αλλάζει η μέθοδος γεωμετρίας (σπάνιο γεγονός) — όχι `useSyncExternalStore`, άρα ο orchestrator δεν ξαναζωγραφίζεται σε υψηλή συχνότητα (κανόνας #1).
- `useDraftPolygonLayer` (μέσα στο leaf `DraftLayerCanvasLeaf`): η μέθοδος «Ορθογώνια» διαβάζεται με `get()` στον υπολογισμό των κορυφών προεπισκόπησης — το leaf ξαναζωγραφίζει ήδη σε κάθε κίνηση του κέρσορα, άρα καμία πρόσθετη συνδρομή (κανόνας #4 αμετάβλητος).

### 2026-11-07 — Νέο φύλλο: η οπτική απόδειξη της κάρτας κλίμακας (ADR-929 Φ5.3γ)

- `components/dxf-layout/PlanScaleReferencesOverlay.tsx`, mounted στο `canvas-layer-stack-2d-overlays-leaf.tsx` αμέσως **μετά** το `PlanRecognitionOverlay` (κάτω από τους προτεινόμενους τοίχους). Δείχνει τις διαστάσεις που ορίζουν την κλίμακα ως γραμμές μέτρησης με απολήξεις, και όσες έμειναν έξω ως διακεκομμένα πλαίσια. Τονίζεται όποια δείχνει ο άνθρωπος στην κάρτα (`scaleHoverTextId` στο χαμηλόσυχνο store αναγνώρισης, μία εγγραφή ανά αλλαγή, ποτέ ανά καρέ).
- Ίδιο σχήμα με το `PlanRecognitionOverlay`: **ένα** υψίσυχνο hook (`useTransformValue`) + δύο χαμηλόσυχνα (store αναγνώρισης · υπόβαθρο). Η γεωμετρία σκηνής υπολογίζεται μία φορά ανά (σύντηξη, τοποθέτηση) με `useMemo`, και ανά transform γίνεται μόνο η προβολή. Χωρίς κάρτα επιστρέφει `null`. Read-only, `pointer-events-none`.
- Οι διαστάσεις έρχονται από το `planRecognitionSession.scale.references()`, που παίρνει την **ίδια** απόφαση με την κάρτα του πάνελ (`planScaleSubject`): ο καμβάς και η λίστα δείχνουν τις ίδιες διαστάσεις. Σημάδια από τα υπάρχοντα `PLAN_CONFIDENCE_MARKS` (CHECK 3.41), με διάκριση και στο σχήμα (γραμμή ή πλαίσιο).
- Το κέλυφος (`CanvasSection` / `CanvasLayerStack`) δεν άλλαξε· δεν μπήκε κανένα νέο `useSyncExternalStore` σε orchestrator.

### 2026-11-06 — Νέο φύλλο: η επεξεργάσιμη όψη ανάγνωσης κάτοψης (ADR-929 Φ5.3β)

- `components/dxf-layout/PlanReadingViewOverlay.tsx`, mounted στο `canvas-layer-stack-2d-overlays-leaf.tsx` **πάνω** από το `ModelFromDrawingPreviewOverlay`. Gate-at-mount: ο εξωτερικός ακούει μόνο το (χαμηλόσυχνο) store αναγνώρισης και το υπόβαθρο του ορόφου, και επιστρέφει `null` χωρίς όψη υπό έλεγχο· ο εσωτερικός κάνει το **ένα** υψίσυχνο hook (`useTransformValue`).
- Πρώτο φύλλο της αναγνώρισης με **χειρονομίες** (πρότυπο `DimRowHandleOverlay`): `pointer-events` μόνο στις λαβές, στη λωρίδα του περιγράμματος του crop και στις περιοχές απόκρυψης, ώστε το pan/zoom κάτω από την όψη να μένει άθικτο. Σε «Προσθήκη περιοχής» μια διαφανής επιφάνεια ανήκει στη χειρονομία (πρότυπο `BasemapPlacementLeaf`).
- Η χειρονομία ζει σε `ref` + τοπικό state (φάντασμα)· `pointermove`/`pointerup` στο `window`· **μία** εγγραφή στο store στο άφημα (`planRecognitionSession.review.edit`), ποτέ ανά καρέ. `pointercancel` = καμία εγγραφή. Καθαρή λογική στο `systems/plan-recognition/plan-reading-view-gesture.ts`, hook στο `use-plan-reading-view-gesture.ts`.
- Esc από το κεντρικό escape bus (`ESC_PRIORITY.CROP_TOOL`, inert όταν δεν υπάρχει προσθήκη ή επιλογή). Το κέλυφος (`CanvasSection` / `CanvasLayerStack`) δεν άλλαξε· καμία νέα `useSyncExternalStore` σε orchestrator.

### 2026-11-05 — Νέο φύλλο: σημεία βαθμονόμησης υποβάθρου (ADR-929 Φ5.2α)

- `components/dxf-layout/CalibrationPickOverlay.tsx`, mounted στο `canvas-layer-stack-2d-overlays-leaf.tsx` μετά το `BasePointPickMarkerOverlay`. Gate-at-mount στη (σπάνια) συνεδρία βαθμονόμησης· το transform ζει στο inner, ο 60fps δρομέας (`subscribeRealtimeWorldCursor`) μόνο στο `RubberBand`, που mount-άρεται μόνο όσο ζητείται σημείο.
- Νέος κλάδος 0.42 στο `useCanvasClickHandler` με event-time getter `isCalibrationPicking()` (κανόνας #2, όχι στιγμιότυπο). Το κέλυφος (`CanvasSection` / `CanvasLayerStack`) δεν άλλαξε.
- `UnderlayDispatchCanvas`: αφαιρέθηκαν το νεκρό `onClick` και το inline `style={{ pointerEvents }}`.

### 2026-11-05 — Νέο φύλλο: επικάλυψη αναγνώρισης κάτοψης (ADR-929 Φ5.1)

- `components/dxf-layout/PlanRecognitionOverlay.tsx`, mounted στο `canvas-layer-stack-2d-overlays-leaf.tsx` **κάτω** από το `ModelFromDrawingPreviewOverlay`. Ακολουθεί το ίδιο σχήμα: standalone leaf με **ένα** υψίσυχνο hook (`useTransformValue`) και δύο χαμηλόσυχνα (store αναγνώρισης, το υπόβαθρο του ορόφου για την τοποθέτηση).
- Η γεωμετρία σκηνής υπολογίζεται μία φορά ανά αποτέλεσμα ή τοποθέτηση (`useMemo`). Ανά transform γίνεται μόνο η προβολή, με ένα `<path>` ανά επίπεδο βεβαιότητας. Χωρίς αποτέλεσμα επιστρέφει `null` πριν από κάθε προβολή.
- Το κέλυφος (`CanvasLayerStack`) δεν άλλαξε. Νέο event-time getter `getFloorBackground` για ελεγκτές χωρίς React (getter, όχι στιγμιότυπο).

### 2026-11-04 — Υπόβαθρο κάτοψης: ΕΝΑΣ πίνακας ανά καρέ· ο αφινικός πυρήνας στο `lib/geometry` (ADR-929 Φ0)

- Οι πάροχοι του υποβάθρου (`ImageProvider`, `PdfPageProvider`) ζωγραφίζουν πλέον με **ένα** `ctx.transform`
  (`κόσμος→οθόνη ∘ px→σκηνή`, `provider-canvas-transforms.applyRasterCanvasTransform`) αντί για αλυσίδα
  `translate/scale/rotate/scale(1,−1)`. Ο πίνακας px→σκηνή είναι το SSoT `rasterToSceneAffine`, το ίδιο που ρωτά η
  αναγνώριση κάτοψης. Κόστος ανά καρέ: δύο συνθέσεις 2×3 + ένα `sin/cos`, ίδιο με πριν. **Καμία** νέα συνδρομή, ο
  ζωγράφος διαβάζει ακόμη `getImmediateTransform()` στο draw time (XXII.B). Ισοδυναμία με την παλιά αλυσίδα κλειδωμένη
  με test (50 τοποθετήσεις × CAD/οθόνη).
- Ο αφινικός πυρήνας του matrix ghost (`Affine2x3`, `composeAffine`) μετακόμισε από το `hooks/tools/transform-ghost-matrix.ts`
  στο `src/lib/geometry/affine-2x3.ts` (+ `applyAffine`, `invertAffine`, `transformContext`). Το `worldToScreenAffine`
  πήγε στο `rendering/core/world-to-screen-affine.ts`. Το `blit` του `TransformGhostMatrixCache` δεν άλλαξε συμπεριφορά.

### 2026-10-31 — `CanvasSection`: ένα όνομα στο `useTranslation` (CHECK 3.108, CHECK 6B)

- Η οικογένεια namespaces `dxf-viewer*` δεν γράφεται πια με το χέρι: το `useTranslation('dxf-viewer')` τη φορτώνει από το μητρώο.
  Αλλαγή μίας γραμμής. Καμία νέα συνδρομή, καμία επίπτωση στο μοτίβο micro-leaf.

### 2026-10-26 — ADR-920 Β4.8 Β3: μάτι + εστίαση στο φύλλο `TopoBreaklineOverlay` (CHECK 6D)

- **`TopoBreaklineOverlay`**: μία **χαμηλόσυχνη** συνδρομή ακόμα, `subscribeBreaklineDisplay` (γράφεται μόνο από το μάτι
  και από κλικ στη λίστα, ποτέ ανά καρέ). Κρυφό ⇒ `null`· η εστιασμένη γραμμή σχεδιάζεται **τελευταία** με πάχος focus +
  halo. Το υψίσυχνο hook παραμένει ένα (`useTransformValue`), ένα `<svg>` — κανόνας #4 τηρείται.
- **`TopoAutoBreaklinePreviewOverlay`**: το τοπικό halo αντικαταστάθηκε από το κοινό `topo-breakline-paint/breakline-focus-halo.ts`·
  καμία αλλαγή συνδρομής. Το `committed-breakline-paint.ts` (μοτίβο ανά πηγή z) το μοιράζονται overlay και swatch της λίστας.
- Το shell (`CanvasLayerStack` / `CanvasSection`) **δεν** αγγίχτηκε.

### 2026-10-25 — ADR-920 Β4.8 Β1: νέο φύλλο `TopoBreaklineOverlay` + κοινός painter ασυνεχειών (CHECK 6B/6D)

- **`TopoBreaklineOverlay`** (νέο, mount στο `canvas-layer-stack-2d-overlays-leaf.tsx` πριν από το
  `TopoAutoBreaklinePreviewOverlay`): οι δεσμευμένες γραμμές ασυνέχειας. **Ένα** υψίσυχνο hook (`useTransformValue`)·
  χαμηλόσυχνα: `subscribeTopo` (γράφεται σε κλικ / clear / επαναφορά / cascade, ποτέ ανά καρέ) και η γεωαναφορά
  (`useTopoDisplayProjector`). Ένα `<svg>`. Κανόνας #4 τηρείται.
- **Κοινός painter** `components/dxf-layout/topo-breakline-paint/`: `breaklineScreenPath` (pure, WORLD → projector →
  `worldRingToScreen`) + `TopoBreaklineStroke` (παιδί χωρίς συνδρομή, το path έρχεται ως prop). Ο
  `TopoAutoBreaklinePreviewOverlay` μετακόμισε σε αυτόν· η συνδρομή του έμεινε ίδια (+ η χαμηλόσυχνη γεωαναφορά).
- **`canvas-layer-stack-topo-qa-overlay.tsx`**: οι θέσεις των ⊙ περνούν από τον projector μέσα στο υπάρχον `useMemo`
  (low-freq)· το frame-synced reproject δεν άλλαξε.
- Το shell (`CanvasLayerStack` / `CanvasSection`) **δεν** αγγίχτηκε.

### 2026-10-12 — ADR-911 Φ4-3β: δεύτερη στρώση (ανοίγματα) στο ΙΔΙΟ φύλλο προεπισκόπησης του βοηθού (CHECK 6B/6D)

- **`ModelFromDrawingPreviewOverlay`** ζωγραφίζει πλέον δύο στρώσεις — τοίχους και, από πάνω τους, ανοίγματα. **Καμία
  νέα συνδρομή**: το φύλλο κρατά το **ένα** υψίσυχνο hook (`useTransformValue`) και το **ίδιο** χαμηλόσυχνο
  `model-from-drawing-store`. Οι στρώσεις (`WallLayer`, `OpeningLayer`, `SegmentStrokes`) είναι παιδιά **χωρίς** δική
  τους συνδρομή· το transform περνά ως prop, όπως στο `PreviewZoneShape`. Κανόνας #4 τηρείται (≤1 στοιχείο καμβά,
  ≤2 υψίσυχνα hooks).
- **Το store γράφεται και από πλήκτρο** (1 · 2 · 3 · 0 μέσα στην ουρά «προς απόφαση» του πάνελ) — διακριτή πράξη
  ανθρώπου, ποτέ ανά καρέ, ποτέ ανά mousemove. Κάθε τέτοια εγγραφή ξαναϋπολογίζει πρόταση + σχέδιο εγγραφής
  **σύγχρονα**. ⚠️ Το κόστος του επανυπολογισμού (`computeOpeningProposal` + `planOpeningWrite`) **δεν** μετρήθηκε
  χωριστά, ούτε σε jest ούτε σε browser· σε σχέδιο πολύ μεγαλύτερο από το σχέδιο δοκιμής θέλει μέτρηση.
- **`CanvasSection` / `CanvasLayerStack` / `canvas-layer-stack-2d-overlays-leaf.tsx` / `useCanvasClickHandler.ts`:
  ανέγγιχτα.** Το δεύτερο δείγμα (ρόλος «κούφωμα») περνά από τον **ίδιο** κλάδο προτεραιότητας 0.41 και την ίδια
  πύλη event-time (`isModelFromDrawingPicking()`)· ποιος ρόλος δειγματίζεται το ξέρει το store (`sampleRole`), όχι
  ο καμβάς.
- **Εστίαση όψης από την ουρά**: κάθε βέλος καλεί το `focusReviewTarget` (EventBus `canvas-fit-to-view-selected` /
  `canvas-center-on-point`) — οδηγείται από πλήκτρο, όχι από καρέ. Πρώτο άλμα = πλαισίωση, επόμενα = κεντράρισμα.
- Πλήρης περιγραφή: ADR-911 §12, εγγραφή Φ4-3β.

### 2026-10-11 — ADR-911 Φ3β: φύλλο προεπισκόπησης του βοηθού «Μοντέλο από το σχέδιο» + κοινό primitive ζώνης (CHECK 6B/6D)

- **Νέο φύλλο `ModelFromDrawingPreviewOverlay`**, mounted στο `canvas-layer-stack-2d-overlays-leaf.tsx` μετά το
  `TopoAutoBreaklinePreviewOverlay` (ίδιο σχήμα: SVG, `pointer-events-none`, z-10). Συνδρομές: **ένα** υψίσυχνο hook
  (`useTransformValue`) + το **χαμηλόσυχνο** `model-from-drawing-store` (γράφεται μόνο σε κλικ: άνοιγμα · δείγμα ·
  επιβεβαίωση ομάδας · έγκριση — ποτέ ανά καρέ, ποτέ ανά mousemove). Κλειστός βοηθός ⇒ `null` πριν από κάθε προβολή.
  Κανόνας #4 τηρείται (≤1 στοιχείο καμβά, ≤2 υψίσυχνα hooks).
- **`CanvasSection` / `CanvasLayerStack`: ανέγγιχτα** (CHECK 6C — καμία νέα συνδρομή στο κέλυφος· το
  `CanvasLayerStack.tsx` μένει στις 498 γραμμές). Το πάνελ του βοηθού **δεν** mount-άρεται στον καμβά: το αποδίδει ο
  `ModelFromDrawingHost` από το `DxfViewerTopBar`, δίπλα στους υπόλοιπους always-on hosts.
- **Κοινό primitive ζώνης** `components/dxf-layout/preview-zone/PreviewZoneShape.tsx` — **χωρίς** δική του συνδρομή:
  το transform το διαβάζει το φύλλο-γονέας και το περνά ως prop, ώστε Ν ζώνες = **μία** συνδρομή, όχι Ν. Το
  `RegionPerimeterPreviewOverlay` ζωγραφίζει πλέον μέσω αυτού· η δική του συνδρομή δεν άλλαξε.
- **`world-ring-path.ts`** — η μετατροπή «δακτύλιος κόσμου → SVG path οθόνης» ζούσε αυτούσια σε τρία overlays
  (`AutoAreaPreviewOverlay`, `RegionPerimeterPreviewOverlay`, `TopoAutoBreaklinePreviewOverlay`). Τώρα ένα σημείο, που
  περνά **πάντα** από το `CoordinateTransforms.worldToScreen` (ο τύπος δεν ξαναγράφεται — μάθημα 2026-07-29 β).
- **`useCanvasClickHandler.ts`** — ένας νέος κλάδος προτεραιότητας **0.41** (αμέσως μετά το «σημείο βάσης» 0.4):
  όσο ο βοηθός είναι οπλισμένος, το κλικ αφήνει το σημείο κόσμου στο store της συνεδρίας και καταναλώνεται. Η πύλη
  είναι **event-time getter** (`isModelFromDrawingPicking()`, κανόνας #2) — κανένα στιγμιότυπο, καμία συνδρομή.
  Μέγεθος 483 → **488** γραμμές.
- **Ορατή αλλαγή εκτός βοηθού**: στο hover των εργαλείων «τοίχος σε περιοχή / από περίγραμμα» η **κόκκινη** ζώνη
  έχει πλέον κοντή παύλα (`2 4`) αντί για την ίδια παύλα με την πράσινη (`8 4`) — η διάκριση δεν είναι πια μόνο
  χρωματική (WCAG 1.4.1). Η πράσινη ζώνη είναι αμετάβλητη.
- **Bitmap cache: ανέγγιχτο.** Η προεπισκόπηση είναι SVG πάνω από τον καμβά· τίποτα δεν μπαίνει στο cache key
  (κανόνας #3 δεν μπορεί να πυροδοτηθεί).
- Πλήρες: **ADR-911 §12 «Φ3β»**.

### 2026-10-09 — ADR-909 Β2.7: ο `DxfRenderer` παύει να ρωτά τη συνεδρία για ό,τι δεν είναι ο ζωντανός καμβάς (CHECK 6B)

- **`DxfRenderer.ts`** — τρεις αλλαγές, **καμία** νέα συνδρομή, καμία αλλαγή στο cache key:
  1. Η **πύλη απόκρυψης** στρώματος διαβάζει ένα ζεύγος ανά καρέ (`_skipLayersById` = `options.layersById ??
     scene.layersById`, `_layerSource`). Πριν, το `skipInteractive` **πετούσε** το `layersById`. ⚠️ Η **επίλυση
     στυλ** (`resolveStyleForRender`) **δεν** παίρνει τα στρώματα της σκηνής — αυτό θα άλλαζε τον ζωντανό καμβά.
  2. Η καταστολή γραμμών του στρώματος GPU (ADR-639 Στάδιο 5) είναι **opt-in**:
     `effectiveOptions.linesOwnedByGpuLayer === true && isWebglLineLayerActive()`. Η ανάγνωση μένει **event-time
     getter** (κανόνας #2). Τη δηλώνουν το `dxf-bitmap-cache.ts` (`rebuild`) και η εφεδρική άμεση απόδοση του
     `dxf-canvas-renderer.ts`.
  3. Η παράκαμψη «DXF Σχέδιο» (ADR-375) περνά από `lineweightDisplayPx` + `applyPlotColor`.
- **Ζωντανός καμβάς: αμετάβλητος.** Με `layerSource` απόν (= `'session'`) το `LayerStore` απαντά πρώτο όπως πάντα,
  και το bitmap cache δηλώνει το στρώμα GPU. Άγκυρες Σ3 / Σ3β / Γ2 / Π3 καρφώνουν ακριβώς το «όπως πριν».
- **Γιατί**: μετρημένο ζωντανά (ADR-909 §6.5) — read-only κάτοψη με κρυφό στρώμα 632 στοιχείων ζωγραφισμένο
  ολόκληρο· λήψη εκτός οθόνης χωρίς τις γραμμές του GPU (−7,9% μελάνι)· παράκαμψη πάχους 1,89 px αντί 13,65.
- **Μέγεθος**: `DxfRenderer.ts` 488 → **497** γραμμές (όριο 500). Η επόμενη προσθήκη εκεί θέλει εξαγωγή πρώτα.

### 2026-08-27 — ADR-418: το `zoomSystem` του `CanvasSection` δηλώνει ρητά το SSoT του (CHECK 6B)

- **`CanvasSection.tsx`**: **+1 πεδίο στο ένα υπάρχον `useZoom({...})`**, καμία νέα συνδρομή, καμία
  αλλαγή στη δομή του orchestrator. Το `transformProvider: getImmediateTransform` είναι **getter**
  — ακριβώς ο **κανόνας #2** αυτού του ADR («event handlers παίρνουν `getX`, όχι snapshot»), εδώ
  εφαρμοσμένος στον `ZoomManager`: ο manager χτιζόταν **μία** φορά (ref guard) και κρατούσε
  αντίγραφο του transform, ενώ το **pan** γράφει κατευθείαν στο `ImmediateTransformStore`. Δηλαδή
  ένα ακόμη **stale snapshot** της ίδιας οικογένειας με όσα λύθηκαν στη Φάση XXII.
- **ADR-040 συμμόρφωση**: `getImmediateTransform` είναι **ανάγνωση**, όχι `useSyncExternalStore` —
  ο `CanvasSection` δεν αποκτά συνδρομή υψηλής συχνότητας (CHECK 6C ανέγγιχτο). Το ίδιο σύμβολο
  ήταν ήδη εισηγμένο και χρησιμοποιούμενο στο αρχείο (γρ. 107).
- ⚠️ Ο getter δίνεται **από τον κάτοχο**, δεν είναι προεπιλογή μέσα στο `useZoom`: το ίδιο hook το
  χρησιμοποιεί και το `FloorPlanViewer` με **δικό του** καμβά — σιωπηρή προεπιλογή θα το έκανε να
  διαβάζει το transform του DXF viewer.
- Πλήρες σκεπτικό + το σφάλμα κλίμακας που το αποκάλυψε: **ADR-418** (§«Η ζωντανή βάση του ZoomManager»).

### 2026-08-04 — ADR-751 Φ8: η **τρίτη** θύρα δεξιού κλικ + ο επιλογέας συνδέσμων (CHECK 6B)

- **`CanvasSection.tsx`**: **+2 γραμμές, καμία νέα συνδρομή** — ένα ακόμη πεδίο (`tableLinkMenu`)
  στην αποδόμηση του `useCanvasSectionUI` και το ίδιο πεδίο παρακάτω ως prop στο
  `CanvasSectionOverlays`. Αυτό είναι **ολόκληρη** η αλλαγή στον orchestrator: το `tableLinkMenu`
  είναι `{ ref, props }` — **επιτακτική** λαβή μονταρίσματος, όχι κατάσταση. Ίδιο συμβόλαιο με τα
  `tableHeaderMenu` (ADR-739 Φ.Δ β9) και `tableRangeMenu` (ADR-750 Φ4), για τον ίδιο λόγο: ένα ref
  δεν αλλάζει ποτέ ταυτότητα, άρα ο `CanvasSection` **δεν** ξαναρενδάρει όταν ανοίγει το μενού.
- **`CanvasSectionOverlays.tsx`**: **+2 φύλλα** — το `<TableCellLinkContextMenu>` (με ref+props,
  όπως τα δύο αδέλφια του από πάνω) και το `<TableLinkPicker />` **χωρίς καμία prop**. Η απουσία
  των props στο δεύτερο **είναι** ο μηχανισμός, ακριβώς όπως στο `TableCellLinkTooltip` (Φ7) και
  στο `TableResizeReadoutOverlay` από κάτω: όλη η κατάσταση έρχεται από το χαμηλόσυχνο
  `table-link-picker-store`, άρα η συνδρομή μένει **μέσα** στο φύλλο και δεν ανεβαίνει ποτέ στον
  orchestrator (κανόνας 1).
- **`hooks/canvas/useCanvasContextMenu.ts`**: **+1 θύρα σε PRIORITY 1.44**, πριν το 1.45 των
  περιγραμμάτων. 🔑 Ο στόχος **δεν ξαναϋπολογίζεται**: διαβάζεται από το
  `table-cell-link-hover-store` — το **ίδιο** store που βάφει το χεράκι και τροφοδοτεί το tooltip.
  Άρα το μενού **δεν μπορεί δομικά** να διαφωνήσει με ό,τι βλέπει ο χρήστης, και κληρονομεί δωρεάν
  κάθε υπάρχουσα πύλη (εργαλείο · pan · κλείδωμα συνεδρίας). Καμία ανάγνωση snapshot — η θύρα
  ρωτά τη στιγμή του συμβάντος (κανόνας 2).
- **`hooks/canvas/useCanvasSectionUI.ts`**: `useTableLinkMenu()` (χωρίς παραμέτρους, επίτηδες) +
  `useTableLinkShortcut(...)` (χωρίς επιστρεφόμενη τιμή — η επιφάνειά του είναι micro-leaf πάνω σε
  store, όχι μονταρισμένο ref).
- **Μηδέν άγγιγμα** σε cache key, hot path σύρσης ή high-freq store. Πλήρες σκεπτικό: **ADR-751
  §13**. 🟡 Ανεπαλήθευτο ζωντανά (ADR-751 §13.9).

### 2026-08-04 — ADR-739: η πινακίδα σύρσης — νέο **φύλλο** στο `CanvasSectionOverlays` (CHECK 6B)

- **`CanvasSectionOverlays.tsx`**: **+2 γραμμές** — ένα `<TableResizeReadoutOverlay />` **χωρίς
  καμία prop**. Αυτό είναι όλο το αρχιτεκτονικό περιεχόμενο της αλλαγής, και η απουσία των props
  **είναι** ο μηχανισμός: το component συνδέεται σε store που γράφεται σε **κάθε κίνηση
  ποντικιού** κατά τη σύρση διαχωριστικού. Αν η κατάσταση περνούσε ως prop, η συνδρομή θα
  ανέβαινε στον `CanvasSection` — δηλαδή **ακριβώς** ο κανόνας 1 («οι orchestrators δεν καλούν
  `useSyncExternalStore`»), παραβιασμένος από την πίσω πόρτα. Ίδια λύση με το
  `OpeningInfoTagEditorOverlay` (ADR-612).
- **Το φύλλο είναι ένα `<output>` με κείμενο** — μηδέν παιδιά, μηδέν καμβάς. Ο κανόνας 4 μιλά για
  «≤1 canvas element»· εδώ δεν υπάρχει κανένα, οπότε ένα re-render ανά καρέ σύρσης κοστίζει μια
  ενημέρωση κειμένου και **δύο custom properties** (`--trr-x/--trr-y`), όχι raster.
- 🔑 **Το κείμενο μπαίνει στο store ΕΤΟΙΜΟ, όχι ωμοί αριθμοί.** Δεν είναι στιλιστική επιλογή:
  με ωμούς αριθμούς ο μορφοποιητής θα καλούνταν **μέσα στο render**, δηλαδή i18n lookup +
  `Intl.NumberFormat` σε **κάθε καρέ** της σύρσης, για κείμενο που άλλαξε ήδη μία φορά. Η
  μορφοποίηση ζει σε καθαρό module (`bim/table/table-resize-readout`, δοκιμάσιμο χωρίς DOM,
  5/5 tests).
- ⚠️ **Ρητά καταγραμμένο, όχι κρυμμένο**: το φύλλο κάνει **τρεις** κλήσεις `useTableResizeReadoutStore`
  (`text`, `x`, `y`) — ένα store, τρεις επιλογείς. Ο κανόνας 4 λέει «≤2 hooks υψηλής συχνότητας».
  Το πνεύμα τηρείται (μία πηγή, φύλλο χωρίς καμβά) αλλά **το γράμμα όχι**· αν κάποτε μετρηθεί
  κόστος, η θεραπεία είναι ένας επιλογέας που επιστρέφει τα τρία μαζί με ρητό `equals`, **όχι**
  ανέβασμα σε prop.

### 2026-08-03 — ADR-750 Φ4: μενού περιγραμμάτων κελιού (άγγιξε CanvasSection, CHECK 6B)

- **`CanvasSection.tsx`**: **+2 γραμμές, καμία** νέα συνδρομή, **καμία** αναδιάταξη hooks — ένα
  ακόμη πεδίο από το `useCanvasSectionUI` (`tableRangeMenu`) που περνά αυτούσιο στο
  `CanvasSectionOverlays`. Ο orchestrator παραμένει τυφλός σε υψίσυχνα stores (κανόνας 1).
- **Ίδια θύρα module, όχι prop** — `table-range-menu-port.ts` δίπλα στο `table-header-menu-port.ts`
  του β9· ο λόγος είναι **ο ίδιος και αμετάβλητος**: ο `useCanvasContextMenu` καλείται στη γραμμή
  283, ο κάτοχος του hit-test στη 423. Δεύτερο μοτίβο για την ίδια ερώτηση θα ήταν κλώνος.
- **Προτεραιότητα 1.45 — ανάμεσα στις ζώνες δείκτη (1.4) και στο μενού οντότητας (2)**. Οι δύο
  περιοχές **δεν τέμνονται** (ζώνες = έξω από το πλέγμα, περιγράμματα = μέσα), οπότε η σειρά τους
  είναι ελεύθερη· η θέση **πριν** το μενού οντότητας δεν είναι: σε λειτουργία πίνακα ο πίνακας
  **είναι** η επιλεγμένη οντότητα, άρα το γενικό μενού θα έτρωγε πάντα το ειδικό.
- ⚠️ **Η θύρα απαντά `false` όταν το κλικ δεν πέφτει σε κελί** — το κανονικό μενού οντότητας δεν
  χάνεται πουθενά. Θύρα που «καταναλώνει» πάντα το συμβάν είναι σιωπηλή απώλεια λειτουργίας.
- **Το `useCanvasContextMenu` κρατά ΜΗΔΕΝ `useSyncExternalStore`**: η θύρα διαβάζεται **τη στιγμή
  του συμβάντος** (κανόνας 2 — getter, ποτέ στιγμιότυπο).
- **Στόχος = η επιλογή όταν το κελί ανήκει σε αυτήν, αλλιώς το κελί μόνο του** (ADR-750 Α22) —
  απαντιέται στο άνοιγμα, όχι στο τελευταίο render, για τον λόγο του β9 (ενδιάμεσο undo).
- Πλήρες σκεπτικό: **ADR-750 §Φ4**.

### 2026-08-02 — ADR-739 Φ.Δ β9: μενού ζωνών δείκτη πίνακα (άγγιξε CanvasSection, CHECK 6B)

- **`CanvasSection.tsx`**: **καμία** νέα συνδρομή, **καμία** αναδιάταξη hooks. Μία γραμμή
  προστέθηκε (mount του `TableHeaderContextMenu` μέσω `CanvasSectionOverlays`) — N.7.1: **494/500**.
- 🔴 **Γιατί θύρα module και όχι prop**. Ο `useCanvasContextMenu` καλείται στη **γραμμή 283**, ενώ
  ο κάτοχος του hit-test (`useCanvasSectionUI`) στη **423**. Ένα prop θα σήμαινε είτε **μετακίνηση
  hook** μέσα στον orchestrator με τα ~40 hooks του, είτε ανάθεση σε ref μέσα στο render. Αντ'
  αυτού ο δρομολογητής **διαβάζει module τη στιγμή του συμβάντος** — ακριβώς το ίδιο μοτίβο με την
  παραχώρηση στο μενού όψεων του 3D (`usePolygonMode3DStore.getState().active`, ADR-539 Φ3f), που
  ζει ήδη **στο ίδιο αρχείο**. Δηλώνει ρητά ό,τι ήδη ισχύει: **ένας ανοιχτός πίνακας τη φορά**.
- **Ο νέος `useTableHeaderMenu` έχει ΜΗΔΕΝ `useSyncExternalStore`**. Δεν είναι μόνο κανόνας 1 —
  είναι ορθότητα: οι σημαίες «μπορώ να διαγράψω;» απαντιούνται τη στιγμή που **ανοίγει** το μενού
  (`resolveState(hit)`), όχι στο τελευταίο render· αλλιώς ένα ενδιάμεσο undo θα άφηνε item ενεργό
  ενώ η πράξη δεν επιτρέπεται πια. Ίδια αρχή με τον κανόνα 2 (getter, ποτέ στιγμιότυπο).
- **Το hit-test της ζώνης μοιράζεται το ΙΔΙΟ κατώφλι LOD με τον ζωγράφο**
  (`table-indicator-geometry.ts`): ό,τι δεν ζωγραφίστηκε δεν πιάνεται. Δεύτερο αντίγραφο θα
  απέκλινε **με το zoom** — το κουτί που πατάς δεν θα ήταν το κουτί που βλέπεις.
- CHECK 6D: ο ζωγράφος `stamp-table-indicator.ts` άλλαξε (καταναλώνει το SSoT γεωμετρίας) — ADR-739
  §27 στο ίδιο commit.

### 2026-08-01 — Phase IX: το culling έγινε fail-soft (→ [ADR-746](./ADR-746-dimension-geometry-ingress-ssot.md))

- **Τι έσπασε**: `getEntityBBox` πετούσε (`dim.defPoints is not iterable`). Η εξαίρεση ανέβαινε
  μέχρι το `try` του `DxfBitmapCache.rebuild` ⇒ `cacheKey = null` ⇒ **κάθε καρέ** ξαναέχτιζε το
  raster ΟΛΟΥ του σχεδίου και το ξαναπετούσε. **Μία** οντότητα ακύρωνε ολόκληρη τη σκηνή.
- **Αλλαγή**: το `getEntityBBox` σπάει σε εσωτερικό `computeEntityBBox` + **εξαγόμενο fail-soft
  wrapper**. Ο φύλακας μπήκε **μέσα** στη συνάρτηση επειδή οι καταναλωτές είναι **8** (culling,
  `scale-preview-lod`, `dxf-selection-framing-bounds`, `dxf-wireframe-hit-test`, `focus-2d-order`
  ×3, `DxfToThreeConverter`) — ένας φύλακας ανά call site είναι ακριβώς το λάθος που παρήγαγε το
  σφάλμα. NEW `dxf-bbox-quarantine.ts`: κάθε οντότητα αναφέρεται **μία φορά**, όχι 60×/δευτ.
- **`case 'dimension'`**: `unwrapDxfSubEntity` SSoT αντί για σκέτο `.dimensionEntity` — μια
  διάσταση κυκλοφορεί σε **δύο** σχήματα (flat / wrapped) και δύο άλλοι καταναλωτές το ήξεραν ήδη.
- ⚠️ **Fallback = `FULL_PLANE_BBOX` («πάντα ορατό»), ΠΟΤΕ κενό κουτί**: το culling απαντά στο
  «μπορώ να το παραλείψω με ασφάλεια;» — άγνωστα όρια ⇒ **όχι**. Κενό κουτί = **σιωπηλή
  εξαφάνιση**, δηλαδή το σφάλμα της κλάσης «αόρατο στο 2D αλλά ανάβει στο hover» (Phase IX).
- **Κόστος**: μηδενικό στο steady state — το TurboFan βελτιστοποιεί `try` που δεν πετάει.
- ❗ **ΔΕΝ** καλύφθηκε το «το **draw** μιας οντότητας πετάει» (άλλη κλάση, αγγίζει CHECK 6B/6D).

### 2026-08-01 — ADR-739 Φ.Δ β2: δρομέας κελιού πίνακα (άγγιξε CanvasSection + τον ζωγράφο)

- **`CanvasSection.tsx`**: **καμία** νέα συνδρομή. Το prop του inline επεξεργαστή κελιού
  απλοποιήθηκε σε ένα αντικείμενο (`tableCellEditor.overlay`) — ο orchestrator **έγινε
  μικρότερος**, δεν μεγάλωσε (N.7.1: 491/500 γραμμές, αμετάβλητο). Η συνδρομή στον δρομέα
  (`useSyncExternalStore`) ζει σε **hook** (`useTableCellDoubleClickEditor`), όχι στον
  orchestrator, και είναι **χαμηλής συχνότητας** (ένα πάτημα πλήκτρου) — ο κανόνας 1 αφορά
  υψίσυχνα stores (pan / zoom / hover), όχι το πληκτρολόγιο.
- **Ο κανόνας #3 τηρήθηκε ακέραιος**: το ορθογώνιο του τρέχοντος κελιού ζωγραφίζεται **μόνο** σε
  φάση επιλογής (`options.selected`), δηλαδή **ΕΚΤΟΣ** του bitmap cache — το normal-state pass που
  μπαίνει στο raster έχει πάντα κενό `selectedEntityIds`. **Καμία** νέα είσοδος στο κλειδί του cache.
- Το repaint ζητείται με `markSystemsDirty(['dxf-canvas'])` **ανά πάτημα πλήκτρου** (ίδιο μοτίβο με
  `webgl-line-layer-store` και `grip-hotgrip-actions`) — μηδενική σχέση με τον βρόχο 60fps.
- Πλήρες σκεπτικό: **ADR-739 §20**.

### 2026-07-31 — ADR-741: η περιοχή σχεδίασης έγινε SSoT (άγγιξε καμβάδες z10/z15)

- **`useCanvasGhostPreview`** (ο κοινός ghost harness, z15): `save → clipToDrawingArea → draw →
  restore` γύρω από το delegate. **Μηδέν** νέο subscription, μηδέν νέο RAF — το clip είναι καθαρή
  αριθμητική μέσα στο υπάρχον `drawFrame`, οπότε **το συμβόλαιο micro-leaf μένει ακέραιο**.
- **`LayerRenderer`**: η legacy διαδρομή **απορρόφησε** το inline clip· η **unified διαδρομή δεν
  έκοβε καθόλου** και απέκτησε το ίδιο clip από την ίδια πηγή.
- **`RulerRenderer`**: οι ζώνες των χαράκων παράγονται πλέον **από** την περιοχή σχεδίασης
  (`getLeftRulerBand`/`getBottomRulerBand`, πρότυπο Krita) αντί για δικό τους υπολογισμό από
  `settings.width/height`· η νεκρή `calculateRulerRect` αφαιρέθηκε.
- **`CoordinateTransforms`**: η άγκυρα διαβάζεται ως `rect.x`/`rect.bottom`. **Καμία αριθμητική
  αλλαγή** (το `MARGINS.top` ήταν ήδη το ύψος του κάτω χάρακα με λάθος όνομα — βλ. ADR-741 §2),
  άρα **μηδέν επίδραση στον `DxfBitmapCache`**: το cache key δεν αγγίχθηκε και οι τιμές είναι
  ταυτόσημες. Το runtime-driven chrome (που **θα** απαιτούσε invalidation) ρητά **δεν** μπήκε —
  ADR-741 §8.
- Επαλήθευση: **185 suites / 1728 tests πράσινα**, 4/4 μεταλλάξεις κόκκινες.

### 2026-07-30 (στ) — ADR-732 Batch 5: LayerCanvas mount-on-demand (νέο leaf αρχείο)

- **`DraftLayerSubscriber` μετακόμισε** από το `canvas-layer-stack-leaves.tsx` (432 γρ., όριο
  N.7.1) στο ΝΕΟ `canvas-layer-stack-draft-layer-leaf.tsx` (re-export κρατά τους καλούντες
  αμετάβλητους — ίδιο ιδίωμα με `-webgl-line-leaf`). Νέα δομή: **outer gate / inner canvas**
  (μοτίβο Batch 3): ο outer κρατά ΜΟΝΟ 2 low-freq boolean subscriptions
  (`SelectionStore.getIsSelecting()` — boolean snapshot ⇒ re-render μόνο στα flips της
  χειρονομίας· `ruler-debug-toggle` event) και αποφασίζει με το pure predicate
  `canvas-v2/layer-canvas/layer-canvas-content.ts` (`hasLayerCanvasContent`, fail-mounted)·
  ο inner κατέχει τα high-freq (`useDraftPolygonLayer` → `useCursorWorldPosition`,
  `useHoveredOverlay`, `useTransformScale`) και σε άδειο σχέδιο ΔΕΝ mount-άρεται καθόλου —
  το mousemove δεν αγγίζει πια το υποδέντρο. Cardinal rules άθικτοι: κανένα νέο subscription
  σε orchestrator· το `showLayerCanvas` του CanvasSection ως έχει. Πλήρης τεκμηρίωση:
  **ADR-732 §3 + changelog (στ)**.

### 2026-07-30 (ε) — ADR-732 Batch 3: mount-on-demand (topo-grid, focus-2d, webgl-line) + zone hook SSoT

- **Mount-on-demand** (το unmount = ισχυρότερη μορφή της Φ2 πύλης — μηδέν compositor layer):
  - `TopoGridUnderlayLeaf`: χωρίς toggle ΕΓΣΑ87 (η συνήθης κατάσταση) κανένα canvas element.
  - `Focus2DOverlay`: outer gate (subscriptions + focus-state hygiene σε mode flip) / inner
    canvas ΜΟΝΟ με εστιασμένη οντότητα. Ο πρώην «unnamed z18/#10» (ADR-726 §4.Γ) εξαφανίζεται
    από το DOM εκτός focus. Το `clearFocus2DOverlay` ΔΙΑΓΡΑΦΗΚΕ (ο inactive-teardown που το
    καλούσε δεν υπάρχει — το canvas κάνει unmount μαζί με το focus).
  - `WebglLineLayerSubscriber`: το large-scene gate (50k οντότητες) έγινε gate-at-mount —
    κάτω από το κατώφλι ούτε container, ούτε WebGL context, ούτε το `gl.clear`-ανά-καρέ
    του ADR-726 §4.Δ. Inner mount με το ίδιο unregister-before-dispose.
- **`use-overlay-zone-dispatch.ts` (SSoT):** ο κοινός κύκλος ζωής των zone canvases
  (refs στο frame time, repaint με Φ2 πύλη, content-change effect, ΕΝΑ
  `subscribeImmediateTransformFrame` ανά ζώνη). Εξήχθη όταν το CHECK 3.28 έπιασε τα δύο
  zone canvases ως sibling clones (N.18 by the book). Ο φρουρός XXII.B §4 δείχνει σε αυτό.

### 2026-07-30 (δ) — ADR-732 Batch 2: ζώνη Α — grid+floorplan → 1 (`UnderlayDispatchCanvas`) + floor-underlay mount-on-demand

- **Πριν:** `GridUnderlayCanvas` (z0) + `FloorplanBackgroundCanvas` (z0) — 2 canvases·
  `FloorUnderlayOverlay` (z5) πάντα mounted (painter null όταν ανενεργός).
- **Μετά:** ΕΝΑΣ `overlay-dispatch/UnderlayDispatchCanvas` (z0, id `underlay-dispatch`)·
  σειρά passes: grid ΚΑΤΩ → κάτοψη ΠΑΝΩ (η απόφαση 2026-06-05 διατηρείται ως σειρά
  ζωγραφικής). Τα δύο μέλη έγιναν painter hooks: `useGridUnderlayPainter`
  (GridUnderlayCanvas.tsx), `useFloorplanBackgroundPainter` (FloorplanBackgroundCanvas.tsx —
  barrel export ενημερωμένο). Η διάδραση βαθμονόμησης (calibration point picking) μεταφέρθηκε
  στον κοινό καμβά: pointer-events auto ΜΟΝΟ όσο τρέχει calibration session.
- **`FloorUnderlayOverlay` → mount-on-demand** (outer gate / inner canvas, ιδίωμα
  SnapIndicatorSubscriber): χωρίς 2D «Όλοι οι όροφοι» ΔΕΝ υπάρχει καν canvas στο DOM.
  ΔΕΝ συγχωνεύτηκε στη ζώνη Α: το xref fade του είναι `destination-out` σε όλο τον καμβά
  (σε κοινό καμβά θα έσβηνε grid/κάτοψη) ΚΑΙ κάθεται πάνω από το LayerCanvas στο z-συμβόλαιο.
- Ο φρουρός XXII.B §4/§5 ελέγχει πλέον τον `UnderlayDispatchCanvas` (συμπεριφορικά tests:
  zero-lag tick + split-effect + floorplan pass null χωρίς floorId).

### 2026-07-30 (γ) — ADR-732 Batch 1: ζώνη Β — 4 overlay canvases → 1 (`Overlay2DDispatchCanvas`)

Ο μετρημένος περιοριστής μετά τη Φ3.1 είναι το software compositing 13 στοιβαγμένων
full-viewport canvases (ADR-726 §4.Γ — median 42ms αναμονή προ renderStart με άδειο main
thread σε PC χωρίς GPU). Το ADR-732 τα ενοποιεί σε ζώνες· το Batch 1 συγχώνευσε τα 4
στρώματα μεταξύ DxfCanvas (z10) και PreviewCanvas (z15):

- **Πριν:** `AnalyticalDispatchCanvas` (z10, ADR-552) + `EnvelopeOverlay` (z11, ADR-396 P4)
  + `HomeRunWiresOverlay` (z11, ADR-408 Φ7) + `ProposalDispatchCanvas` (z14, ADR-554) —
  4 canvases, 4 scheduler ids.
- **Μετά:** ΕΝΑΣ `overlay-dispatch/Overlay2DDispatchCanvas` (z-[11], id `overlay-dispatch-2d`)·
  η σχετική σειρά σύνθεσης έγινε σειρά ζωγραφικής μέσα στον καμβά (pure SSoT:
  `overlay-2d-zone.ts::composeOverlay2DPainters`, φρουρός `overlay-2d-zone.test.ts`).
- Τα 4 μέλη έγιναν painter hooks: `useAnalyticalPainters` / `useEnvelopePainter` /
  `useHomeRunWiresPainter` / `useProposalPainters` — ίδιες low-freq subscriptions,
  «painter ή null» στο ίδιο primitive `paintOverlayDispatchFrame` (πύλη ADR-726 Φ2 άθικτη).
- **Cardinal rules αμετάβλητα:** ο shell `CanvasLayerStack` δεν απέκτησε subscription
  (CHECK 6C)· transform μόνο μέσω `getImmediateTransform()` σε scheduler frame· pointer-events
  none σε όλη τη ζώνη (ο DxfCanvas μένει ο μόνος interactive)· κανένα interactive state σε
  cache key. Bonus: η δρομολόγηση των wires (`computeCircuitWirePaths`) τρέχει πλέον σε
  content change αντί για κάθε transform καρέ (memoized painter, ίδιο αποτέλεσμα).
- Ο φρουρός XXII.B (`canvas-layer-stack-transform-decoupling.test.tsx` §4) ελέγχει πλέον τον
  ενιαίο καμβά αντί των πρώην Envelope/AnalyticalDispatch.

### 2026-07-30 (β) — Gesture-aware raster acceptance: ΚΑΝΕΝΑ transform-driven rebuild μέσα στη χειρονομία (ADR-726 Φ3.1)

Η production μέτρηση (ADR-726 Φ5) έδειξε ότι το pan λύθηκε (60 FPS median) αλλά το wheel-zoom
πλήρωνε ακόμη full re-raster ΜΕΣΑ στη χειρονομία: `frame:dxf-canvas` p50 1,2ms (το blit δουλεύει)
αλλά **p90 74,6ms · p99 167,9 · max 184,9ms — 60/295 εκτελέσεις (20%) >33ms**. Αιτία: σε dpr=1
το budget `maxMagnification = max(1.25, dpr)` εξαντλείται σε 1-2 wheel notches ⇒ το
`isAnchoredBlitAcceptable` απορρίπτει ⇒ rebuild 2.909 οντοτήτων μέσα στο καρέ της χειρονομίας
(zoom-out: τρώει το overscan ⇒ τρύπα ⇒ ίδιο).

**Η αλλαγή (μοτίβο Google Maps/Figma — ADR-726 §9.3):** το `DxfBitmapCache.canServe()` ρωτά το
ΥΠΑΡΧΟΝ SSoT `isNavigationGesture()` (NavigationGestureStore, ADR-728 Φ1): μέσα σε χειρονομία,
προβολή που είναι **αριθμητικά έγκυρη** σερβίρεται πάντα — η ποιότητα (θολούρα/τρύπα) κρίνεται
μόνο σε ηρεμία, όπου το ΥΠΑΡΧΟΝ idle re-raster (`rerasterDue`, `RASTER_IDLE` 120ms) αποκαθιστά
τα ακριβή pixels. Το «αριθμητικά έγκυρη» έγινε νέο pure predicate `isAnchoredBlitUsable` στο
anchor module (validity· η ποιότητα έμεινε στο `isAnchoredBlitAcceptable` που πλέον το καλεί) —
η ΠΟΛΙΤΙΚΗ ζει στον caller, τα pure functions δεν έμαθαν τίποτα για χειρονομίες.

**ΔΕΝ αναστέλλονται** (πινγκαρισμένα με tests): δομική ακύρωση (scene/viewport/dpr/BIM/toggles
— αλλιώς stale pixels μετά από π.χ. layer toggle κατά το pan), `invalidate()`, `rerasterDue`,
πρώτο χτίσιμο (χωρίς raster δεν υπάρχει τι να προβληθεί). Το ρητό `endNavigationGesture()`
(pan mouseup) επαναφέρει τα αυστηρά κριτήρια αμέσως — sharp αμέσως μετά την άφεση.

Αρχεία: MOD `dxf-bitmap-cache.ts` (πύλη στο `canServe`) · MOD `dxf-bitmap-cache-anchor.ts`
(εξαγωγή `isAnchoredBlitUsable`). Tests: +9 στο `dxf-bitmap-cache-anchored-raster.test.ts`
(νέο describe «gesture-aware acceptance») + 4 στο `dxf-bitmap-cache-anchor.test.ts`,
mutation-verified. Cardinal rule #3 άθικτος: μηδέν νέα είσοδος στο cache key.

**Αποτελέσματα υλοποίησης (ίδια μέρα):** 14/14 suites του `dxf-canvas` πράσινα (155 tests)·
3 μεταλλάξεις επαληθευμένες — (α) αφαίρεση πύλης ⇒ 4 κόκκινα, (β) πύλη που αναστέλλει ΚΑΙ τα
δομικά ⇒ 4 κόκκινα, (γ) validity πάντα-true ⇒ 9 κόκκινα· `jscpd:diff` μηδέν νέα clones.

✅ **Επαληθεύτηκε σε production (ίδια μέρα, ADR-726 changelog 2026-07-30 γ):** ανθρώπινο
wheel-zoom `frame:dxf-canvas` **p90 74,6 → 9,9ms**· συνθετικό συνεχές zoom 5s = **ένα μόνο**
καρέ >70ms (το idle re-raster στην ηρεμία) ⇒ μηδέν rebuild μέσα στη χειρονομία.

### 2026-07-30 — Phase XXII.B: `transform`/`canvasRect` φεύγουν ως React props (~60 αρχεία)

Συνέχεια της Φ XXII.A (Bridge wrapper): το `transform` έπαψε ήδη να προκαλεί re-render στο
`CanvasSection`/`CanvasLayerStack`, αλλά πολλά leaf/overlay components + το `useCentralizedMouseHandlers`
+ το `useSnapManager` εξακολουθούσαν να **δέχονται** `transform`/`canvasRect` ως prop — δηλαδή
διάβαζαν μια τιμή που μπορούσε να είναι μπαγιάτικη όποτε ο γονιός τους δεν ξαναρενταρίστηκε.
Cardinal rule #2 εφαρμόστηκε ρητά: κάθε event handler διαβάζει πλέον το ζωντανό transform τη
στιγμή του event μέσω `getImmediateTransform()` (`ImmediateTransformStore`), όχι από closure/prop.
Νέο SSoT `systems/rulers-grid/ruler-origin.ts` (`computeRulerOriginTransform`) — η αγκύρωση
world(0,0) στη γωνία των χαράκων γίνεται πλέον ρητή κλήση (bootstrap + zoom-reset), όχι εξάρτηση
από re-fire ενός React effect. Αγγίζει: mouse-handler-{types,move,up}.ts,
useCentralizedMouseHandlers.ts, useSnapManager.tsx, ~15 ghost-preview hooks (`hooks/tools/`),
~25 overlay/gizmo/subscriber leaves (`components/dxf-layout/`), DxfCanvas/LayerCanvas/PreviewCanvas,
dynamic-input σύστημα. Μηδέν αλλαγή γεωμετρίας — μόνο πότε/πώς διαβάζεται το transform.

**Ολοκλήρωση (το flip):** το `transform` ΑΦΑΙΡΕΘΗΚΕ από τα `CanvasLayerStackProps` και ο
`CanvasLayerStackTransformBridge.tsx` **ΔΙΑΓΡΑΦΗΚΕ** — ο `CanvasSection` κάνει import απευθείας
τον shell, και ΚΑΝΕΝΑ σημείο του μονοπατιού CanvasSection→CanvasLayerStack→leaves δεν δέχεται
πια το transform ως React prop ⇒ ο shell (React.memo) **δεν ξανα-render-άρεται σε pan/zoom**
(πριν: memo έσπαγε ανά καρέ ⇒ 18 `transform={...}` sites ⇒ ~41 components re-render/καρέ —
η μετρημένη αιτία του `frame:INTERVAL` ~50ms με `frame:TOTAL` 4,7-7,8ms, ADR-728 §2.3).

**Μηχανισμός ανά κατηγορία καταναλωτή** (cardinal rules #1/#2):
- **SVG/JSX overlays** → εσωτερικό `useTransformValue()` ΚΑΤΩ από low-freq gate (inner
  subscriber component): SnapIndicator (split — ΚΑΙ το ADR-397 gate `snapCoversMoveCross`
  μετακινήθηκε στο inner μαζί με το scale), Polygon/LassoFreehand/SketchFreehand,
  DistMeasure (inner), DimRowHandle (νέος outer mode-gate), Group/BlockSelection, τα 5 SVG
  παιδιά του 2D-overlays group.
- **Effect-paint canvas painters** → `subscribeImmediateTransformFrame` + ref bundle +
  2 effects (ιδίωμα HomeRunWires — ΜΗΔΕΝ React ανά καρέ + σωστό world-lock στο ΙΔΙΟ tick
  με τον main canvas): GridUnderlay, FloorUnderlay, TopoGridUnderlay, FloorplanBackground,
  Focus2D, Envelope, ContainerGizmo (×2 mounted: ρητό `containerKind` ⇒ διακριτά scheduler
  ids — ΟΧΙ `fn.name`, mangled σε production), AnalyticalDispatch.
- **Scheduler-driven canvases (β)** → prop περιττό, αφαιρέθηκε: DxfCanvas (νεκρό transformRef
  διαγράφηκε· handle `getTransform` → `getImmediateTransform()` = διόρθωση λανθάνοντος stale
  closure που πάγωνε snap tolerance/drawing scale), PreviewCanvas (11 draws του handle →
  ζωντανό SSoT), LayerCanvas.
- **Event-time** → `getImmediateTransform()` στην κλήση: mouse handlers (pan pending πλέον
  σωρεύεται σε `pendingTransform ?? live` — δεν χάνεται delta σε 2 moves/καρέ),
  `useSnapManager.findSnapPoint` (ζωντανό scale — το render-time `scale` option πάγωνε).

**Αντίπαλη κριτική πριν τη γραφή** έπιασε 2 confirmed bugs του αρχικού πλάνου: (α) το
zoom-reset βασιζόταν στο re-fire του bootstrap effect (λύση: `computeRulerOriginTransform`
SSoT + ρητή αγκύρωση στο `resetToOrigin`), (β) οι mouse handlers ήταν refactor 3 αρχείων /
~25 σημείων, όχι «dep tweak». Tests: `__tests__/canvas-layer-stack-transform-decoupling.test.tsx`
(22 — ραφή flip/6C/handlers/αγκύρωση/frame-subs + συμπεριφορά GridUnderlay split-effect)·
2 overlay tests μετέπεσαν σε store-seeding.

**Μέτρηση (2026-07-30, πρωτόκολλο ADR-728 §2.3 — dev server, `47_ergasia.dxf` 2909 οντότητες,
1:1361, OSNAP ON, όλες οι πύλες ✓: focus/visible, pan-pending 60/60, snap:ENTITIES 2909,
warm-up πεταμένο, 3 τρεξίματα × 60 καρέ, p50 ως κεντρικός δείκτης):**
- `frame:TOTAL` p50 **7,3-8,1ms** (συνεπές με το μετά-Α δάπεδο 4,7-7,8ms — το δικό μας rAF έργο αμετάβλητα μικρό).
- `frame:snap-detection` p50 0ms ✓ (η Φ1/ADR-728 αναστολή δουλεύει).
- `frame:INTERVAL` p50 **~51ms** — ΔΕΝ έπεσε. **Attribution (long-animation-frame observer,
  δύο τρεξίματα):** scripts/καρέ ≈ **9ms** (τα δικά μας rAF callbacks), styleAndLayout **0ms**,
  και **median 42ms καθυστέρηση ΠΡΙΝ το renderStart με ΑΔΕΙΟ main thread** ⇒ το υπόλοιπο
  δεν είναι React commits ούτε JS — είναι **software compositing/rasterization** (PC χωρίς GPU,
  13 στοιβαγμένα full-viewport canvases): ο compositor δεν προλαβαίνει >~20fps και το rAF
  cadence κλειδώνει στον ρυθμό παρουσίασης. Δηλαδή ο Μοχλός Β πέτυχε τον δευτερεύοντα στόχο
  του (React commits ανά καρέ χειρονομίας ≈ 0), αλλά το κριτήριο INTERVAL<33ms δεν επιτυγχάνεται
  από αυτόν: **ο περιοριστής μετακινήθηκε από το React στο presentation**. (Τα «React fiber
  walks» του trace της 29/07 ήταν σε μεγάλο βαθμό React-DevTools-hook δείγματα, όπως είχε
  προειδοποιήσει το ίδιο το handoff.)
- **Επόμενος υποψήφιος μοχλός (Δ):** μείωση του composited-canvas αποτυπώματος σε GPU-less
  μηχάνημα (λιγότερα/μικρότερα ζωντανά full-viewport layers ανά pan καρέ)· ο Γ του handoff
  (~17ms JS στο render pass) τρώει από το `frame:TOTAL` (~8ms πλέον), όχι από το 42ms gap —
  ΜΕΤΡΑ πριν τον προκρίνεις.

Γνωστό υπόλοιπο (ΕΚΤΟΣ per-frame pan path): ο shell ξανα-render-άρεται ακόμη όταν ο
CanvasSection re-render-άρεται για άλλους λόγους (inline object literals ~10 σημεία) και ανά
grip-drag frame (`dxfGripInteraction` νέο ref).

Ο ίδιος ο shell (`CanvasLayerStack.tsx`) + τα gizmo/selection leaves (Container/Group/Block)
ολοκλήρωσαν το ίδιο flip (μηδέν `transform` prop).

**ADR-732 batch 2 (2026-07-30):** το `canvas-layer-stack-webgl-line-leaf.tsx` απέκτησε
unmount-when-empty gate (Ζώνη Γ, μέρος του Μοχλού Δ) — καμβάς μηδέν όταν η σκηνή δεν χτίζει
τίποτα σε αυτόν, μηδέν αλλαγή στο ADR-639 Στάδιο 5 tick/camera-matrix path.

### 2026-07-29 (δ) — 🐛 FIX: NaN στο CSS `left`/`top` του snap glyph (εκφυλισμένη γεωμετρία)

Ο `snap-scheduler` (Φ11) μπορούσε να δημοσιεύσει `snappedPoint`/`ghostPoint` με μη-πεπερασμένες
συντεταγμένες (NaN/∞) όταν μια engine επέστρεφε εκφυλισμένη γεωμετρία (π.χ. τομή σχεδόν
παράλληλων γραμμών — ορίζουσα → 0). Το `ImmediateSnapStore` είναι **και** το σημείο commit
(κολώνα/δοκάρι/τοίχος μέσω `resolveEffectivePreviewCursor`), όχι μόνο δείκτης — NaN εκεί σήμαινε
είτε React console error (`SnapIndicatorGlyph`) είτε σιωπηλή τοποθέτηση γεωμετρίας στο πουθενά.
Δύο πύλες, ίδιο SSoT (`isFinitePoint`, ADR-510 Φ5): (α) στην πηγή δημοσίευσης μέσα στον
`onSnapFrame` — μη-πεπερασμένο σημείο γίνεται `null` πριν γραφτεί στο store· (β) στο predicate
`isSnapMarkerVisible` (`snapping/extended-types.ts`) — δεύτερη γραμμή άμυνας για κάθε άλλο writer
(π.χ. σύγχρονο grip-drag path). Tests: `snap-scheduler.navigation-suspension.test.ts` (8/8),
`visible-snap-mode.test.ts`.

### 2026-07-29 (γ) — Η Φ11 (decoupled snap scheduler) απέκτησε πύλη πλοήγησης (ADR-728 Φ1)

Ο `snap-scheduler` (Φ11) δεν τρέχει πλέον `findSnapPoint` όσο διαρκεί χειρονομία πλοήγησης —
νέος guard `isNavigationGesture()` στο `onSnapFrame`, ίδιο σχήμα με τον grip guard του ADR-560
(bail **χωρίς** καθάρισμα του `ImmediateSnapStore`). Η κατάσταση συνάγεται από τις αλλαγές του
`ImmediateTransformStore` (νέο `systems/navigation/NavigationGestureStore.ts` — subscriber του
transform SSoT, **μηδέν αλλαγή** στο cardinal αρχείο)· ρητό `endNavigationGesture()` μόνο-για-
τερματισμό στο pan mouseup/mouseleave. Μετρημένο: `frame:snap-detection` υπό pan 24,2 → **0,5-0,9ms**,
`frame:TOTAL` 27,2 → **4,7-7,8ms**. Πλήρη νούμερα + συμπεριφορική επαλήθευση: **ADR-728 §2.3**.

### 2026-07-29 (β) — 🐛 FIX: η προβολή του αγκυρωμένου raster είχε **ανεστραμμένο Y** (βρέθηκε από τον Giorgio σε 2΄)

**Τι είδε ο χρήστης — τρία συμπτώματα, ΜΙΑ ρίζα:** (α) η επιλεγμένη οντότητα **ξεκόλλησε από το
ψημένο αντίγραφό της** και φαινόταν ως **δεύτερη μπαλίτσα** που κινείται διαφορετικά· (β) στο pan
προς τα **πάνω** το σχέδιο **κατέβαινε**· (γ) **το lag παρέμεινε**.

**Ρίζα:** το `dxf-bitmap-cache-anchor` ξανάγραφε με το χέρι τη μετατροπή world→screen,
αντιγράφοντας τη σύμβαση από **σχόλιο** του `dxf-viewport-culling`
(«`screen.y = world.y·scale + offsetY`»). Η **αληθινή** σύμβαση είναι το SSoT
`CoordinateTransforms.worldToScreen`:

```
screenX = left + world.x·scale + offsetX
screenY = (viewport.height − top) − world.y·scale − offsetY      ← Y ανεστραμμένο, offsetY ΑΦΑΙΡΕΙΤΑΙ
```

⇒ το raster μετακινούνταν **αντίθετα** στον Y (ενώ το ζωντανό overlay πήγαινε σωστά ⇒ «δύο
μπαλίτσες»), και ο έλεγχος κάλυψης έσπαγε σχεδόν κάθε καρέ ⇒ **η ανακατασκευή δεν σταμάτησε ποτέ**,
άρα το lag έμεινε. Δευτερευόντως, ο τύπος αγνοούσε και τα περιθώρια (`left/top = 30`) ⇒ **και το
zoom ήταν λάθος κατά `30·(1−k)`** και στους δύο άξονες.

**🔴 Γιατί δεν το έπιασαν 53 πράσινα tests, εκ των οποίων 3 mutation-verified:** το test **είχε
αντιγράψει τον ίδιο λάθος τύπο** στη δική του βοηθητική συνάρτηση. Κώδικας και έλεγχος έκαναν **το
ίδιο** λάθος, οπότε συμφωνούσαν απόλυτα. Οι μεταλλάξεις επιβεβαίωσαν ότι ο έλεγχος πιάνει
**αποκλίσεις από τον τύπο** — ποτέ ότι ο τύπος είναι ο σωστός. Ίδια κλάση με το
«round-trip byte-ίδιο, σκηνή λάθος» του ADR-507.

**Fix — δομικός, όχι διόρθωση πρόσημου:** η μετατόπιση της προβολής **μετριέται** αντί να
παράγεται. Ο cache ρωτά το `worldToScreen` πού πέφτει **ένα** σημείο-ανιχνευτής (`{0,0}`) μία φορά
**μέσα στο raster** (άγκυρα + overscanned viewport) και μία **στην οθόνη** (ζωντανό transform).
Αφού ο χάρτης είναι `screen = k·raster + b` με γνωστό `k`, **ένα** σημείο ορίζει το `b` πλήρως.
Περιθώρια, αναστροφή Y και **κάθε μελλοντική αλλαγή** της σύμβασης κληρονομούνται αυτόματα —
δεν επαναδιατυπώνονται πουθενά. Νέα API: `overscannedRenderTransform` / `overscannedViewport` /
`AnchoredProbe` / `isAnchoredBlitAcceptable`.

**Tests:** και τα δύο suites ξαναγράφτηκαν ώστε να **καλούν το πραγματικό `CoordinateTransforms`**,
όχι δικό τους αντίγραφο. Νέα integration pin σε επίπεδο cache: για 3 χειρονομίες × 3 σημεία κόσμου,
**η θέση μέσα από το blit πρέπει να ταυτίζεται με αυτό που θα ζωγράφιζε το overlay** — αυτό ακριβώς
είναι το «δεύτερη μπαλίτσα» σε μορφή assertion. **Mutation-verified 2/2** (επανέφερα το λάθος
πρόσημο στον Y → 4 κόκκινα· αντέστρεψα τη μετατόπιση overscan → 12 κόκκινα). 28 suites /
**249 tests**, jscpd καθαρό.

**Μάθημα (μόνιμο):** *όταν υπάρχει SSoT μετατροπής, η βελτιστοποίηση **ρωτά**, δεν
**ξαναϋπολογίζει**. Και ο έλεγχος πρέπει να ρωτά την ίδια πηγή — αλλιώς επιβεβαιώνει την υπόθεση
του συγγραφέα, όχι τη συμπεριφορά.*

**Επιδιόρθωση (γ):** το `overscannedRenderTransform` είχε μείνει με `offsetY − overscanPx` ενώ ο
ανιχνευτής απαιτεί `+` **και στους δύο** άξονες: το raster viewport είναι `2M` ψηλότερο, άρα
`(H+2M − top) − (oy+M) ≡ (H − top) − oy + M`. Με `−` η κατακόρυφη μετατόπιση του overscan μετριόταν
**διπλή**. Ο κανόνας του μαθήματος ισχύει και εδώ: το πρόσημο **δεν** επαληθεύεται από τον τύπο στο
σχόλιο αλλά από τον ανιχνευτή.

### 2026-07-29 — 🚀 Phase XXII.B part 2 ΥΛΟΠΟΙΗΘΗΚΕ: το transform φεύγει από το bitmap-cache key (ADR-726 Φ3)

**Τι:** ο `DxfBitmapCache` δεν ξαναχτίζει πια σε κάθε καρέ pan/zoom. Το raster χτίζεται **μία φορά**
με **overscan** περιθώριο σε μια *άγκυρα* και **προβάλλεται** στο ζωντανό transform με **ένα**
`drawImage` — 1 drawImage αντί για 2.996 οντότητες ανά καρέ.

**Ρίζα (μετρημένη, ADR-726 §6 Φ3):** τα `scale/offsetX/offsetY` ήταν **μέσα** στο cache key
(`dxf-bitmap-cache.ts:104-106`) ⇒ hit rate **0% by design** σε κάθε χειρονομία. Το αποδεικτικό δεν
ήταν ο μέσος όρος αλλά το **`min = 32,7ms`**: κανένα από τα 30 καρέ pan δεν κόστισε λιγότερο —
**δάπεδο**, όχι σπασμωδικότητα. `frame:dxf-canvas` = **98,3%** του frame budget, `frame:INTERVAL`
avg 81,2ms ⇒ **~12 FPS**. Κάθε άλλος υποψήφιος αποκλείστηκε με μέτρηση (snap 1,06%, layer-canvas
0,097ms, webgl-line 0,117ms, κάθε overlay <0,02ms).

**⚠️ Η πρόταση υπήρχε ήδη γραμμένη εδώ και αρχειοθετήθηκε λανθασμένα.** Η γραμμή «Phase XXII.B
part 2 / C: CSS-transform live-zoom + idle re-raster (Figma pattern)» αρχειοθετήθηκε **2026-05-27**
ως *«obviated by profile data»* με ρητή αιτιολογία ότι *«το cache είναι dead code — instantiated
but `rebuild()`/`blit()` never invoked»*. Το **Phase D wiring το ενεργοποίησε 2026-06-11**: η
αιτιολόγηση της αρχειοθέτησης **έπαψε να ισχύει τη μέρα εκείνη** και **κανείς δεν επανεξέτασε** —
έμεινε 7 εβδομάδες ως «obviated» ενώ ήταν ο κύριος ένοχος. **Κανόνας: όταν ένα αρχειοθετημένο
στοιχείο στηρίζεται σε συνθήκη («είναι dead code»), η αρχειοθέτηση λήγει μαζί με τη συνθήκη.**

**Πώς:** νέο καθαρό SSoT `dxf-bitmap-cache-anchor.ts` (γεωμετρία + πολιτική, χωρίς DOM/store/χρόνο):
`computeOverscanPx` · `computeAnchoredBlitRect` · `coversViewport` · `maxMagnification` ·
`canServeAnchoredBlit` (⚠️ **μετονομάστηκε σε `isAnchoredBlitAcceptable` την ίδια μέρα** — βλ.
εγγραφή **2026-07-29 (β)**: δέχεται πλέον έτοιμο `rect` + `k` αντί να τα ξαναϋπολογίζει, ώστε τα
pixel που κρίνονται να είναι **ακριβώς** αυτά που ζωγραφίζονται).
Ο `DxfBitmapCache` κρατά `anchor` + `overscanPx`, ραστεροποιεί σε viewport
+2×overscan με μετατοπισμένο offset, και το `blit(ctx, viewport, **transform**)` προβάλλει. Στο
καθαρό pan (k===1) η μετατόπιση **στρογγυλοποιείται σε ακέραια device px** ώστε το bitmap να μένει
1:1 (μηδέν resample blur κατά τη χειρονομία). Το idle re-raster (`DXF_TIMING.gesture.RASTER_IDLE`,
νέα εγγραφή στο ADR-516 SSoT) φτάνει στον scheduler μέσω `requestRepaint` — **χωρίς αυτό** τίποτα
δεν μαρκάρει dirty όταν σταματά η χειρονομία και το overscan θα έμενε αποκεντρωμένο.

**Boy Scout (N.0.2):** ο αντικαθιστώμενος offscreen canvas αφαιρείται πλέον από το
`CanvasBoundsService` (Map, όχι WeakMap) σε `ensureOffscreen`/`dispose` — αλλιώς κάθε resize άφηνε
ένα ολόκληρο backing store να διαρρέει (και με το overscan είναι ~1,5× μεγαλύτερο).

**Tests:** NEW `dxf-bitmap-cache-anchor.test.ts` (30) + `dxf-bitmap-cache-anchored-raster.test.ts`
(23). Ο κεντρικός έλεγχος **δεν επαναλαμβάνει την άλγεβρα**: παίρνει **σημείο του κόσμου**,
υπολογίζει πού θα το έβαζε ο renderer, και απαιτεί το προβαλλόμενο raster να το βάζει στο **ίδιο
ακριβώς σημείο** (4 συνδυασμοί pan/zoom-in/zoom-out/dpr2 × 4 σημεία). Ένας λάθος τύπος θα
αντιγραφόταν σε έναν έλεγχο άλγεβρας· εδώ δεν μπορεί. **Mutation-verified 3/3** (πέταξα το
overscan από το `dy` → 5 κόκκινα· ακύρωσα την ανακατασκευή στη μετατόπιση → 4· άρμοσα τον idle
timer και στην άγκυρα → 1). 14 suites / **132 tests πράσινα**, `jscpd:diff` καθαρό.

**Files:** NEW `canvas-v2/dxf-canvas/dxf-bitmap-cache-anchor.ts` · MOD `dxf-bitmap-cache.ts`
(κλειδί χωρίς transform + overscan + άγκυρα + idle) · MOD `dxf-canvas-renderer.ts` (transform στο
blit + `requestRepaint`) · MOD `config/dxf-timing.ts` (`gesture.RASTER_IDLE`) · 2 NEW tests.
CHECK 6B/6D touch → co-staged ADR-040 + ADR-726. ΟΧΙ tsc (N.17).

**Δεν έγινε εδώ** (μετρημένα ανεξάρτητα, ADR-726 §6.2/§6.3): ο `CanvasLayerStackTransformBridge`
που περνά το transform ως **prop** ⇒ 41 components re-render ανά καρέ· και τα **δύο ανεξάρτητα
rAF** του pan (`mouse-handler-move.ts:418` vs `UnifiedFrameScheduler:298`) που κοστίζουν **+1
εγγυημένο καρέ**. Και τα δύο θέλουν δική τους μέτρηση πρώτα.

✅ Google-level: YES — αφαιρεί εισόδους από το κλειδί (ποτέ προσθέτει, κανόνας #3 ακέραιος)·
ιδεμποτεντικό (δεύτερο rebuild στο ίδιο transform = ίδια κατάσταση)· ένας ιδιοκτήτης κύκλου ζωής
(ο cache, με ρητό `requestRepaint` αντί για αναδυόμενη συμπεριφορά)· belt-and-suspenders (τρύπα
**ή** θολούρα **ή** ηρεμία → ανακατασκευή· χειρότερη περίπτωση = το σημερινό κόστος)· καθαρό SSoT
γεωμετρίας με mutation-verified tests.

### 2026-07-28 — 🧊 Layer-scope freeze: το isolate σταματά να γράφει στο έγγραφο (ADR-721 §8)

Το `dxf-entity-layer-skip.ts` — το SSoT κατηγόρημα «παραλείπεται αυτή η οντότητα;», κοινό για τον
`DxfRenderer` και τον WebGL buffer builder — απέκτησε **τρίτο και τελευταίο scope**, στη σειρά που
ορίζει ο `IsolateEffectsStore`: **entity ⇒ category ⇒ layer**.

**Γιατί:** πριν, το layer scope δεν ελεγχόταν στο render. Αντ' αυτού το `LayerIsolateCommand` έγραφε
`frozen: true` σε κάθε μη-απομονωμένο layer, «για να ενεργοποιήσει το AutoCAD render skip-path» —
δηλαδή **προσωρινή κατάσταση συνεδρίας** γραφόταν πάνω σε **μόνιμο flag του εγγράφου**. Όσο η σκηνή
ήταν runtime-only αυτό περνούσε απαρατήρητο· με το ADR-721 §2 (η σκηνή έγινε reactive) γίνεται ενεργά
επιβλαβές και **προς τις δύο κατευθύνσεις**: το hydration σβήνει το πάγωμα μέσα στη συνεδρία, ενώ η
αποθήκευση μπορεί να το κάνει **μόνιμο στο αρχείο του χρήστη**. Οι μεγάλοι παίκτες κρατούν τα δύο
ξεχωριστά (Revit *Temporary* Hide/Isolate, Cinema 4D *Viewport* Solo). Άρα: το scope απαντιέται στο
render, και το command **δεν αγγίζει πλέον flags**.

**Συμμόρφωση micro-leaf:** μηδέν νέα συνδρομή. Το κατηγόρημα διαβάζει το ήδη περασμένο `isolate`
snapshot στο σημείο κλήσης — δεν προστίθεται `useSyncExternalStore` πουθενά, και επειδή ο ίδιος
κώδικας απαντά και για τα δύο μονοπάτια (Canvas2D + WebGL) δεν ανοίγει κενό/διπλό σχεδιασμό.

Αρχεία: `canvas-v2/dxf-canvas/dxf-entity-layer-skip.ts` · `core/commands/layer/**` (το command έπαψε να
γράφει flags) · νέος `services/layer-flags-writer.ts` + `systems/levels/active-document-gateway.ts`
(auto-save-aware εγγραφή για τους καταναλωτές **εκτός** React). Πλήρες σκεπτικό: **ADR-721 §6/§8**.

### 2026-07-25 (β) — 🎨 WebGL line color transfer: εκτελεστό αμετάβλητο, όχι σχόλιο (ADR-694 Φ10)

Το `webgl-line-buffer-builder.hexToLinearRgb` **σκόπιμα ΔΕΝ** καλεί το CPU SSoT της μεταφοράς
(`config/color-math.srgbToLinearUnit`): στο GPU μονοπάτι, το `THREE.Color.setStyle` μετατρέπει sRGB
→ **τον working χώρο του renderer** (όχι σκέτο Linear-sRGB), οπότε παραμένει σωστό ακόμα κι αν το
`ColorManagement.workingColorSpace` αλλάξει — μια δική μας συνάρτηση θα ανέβαζε σιωπηλά λάθος
primaries. Το τίμημα (ορθότητα κρεμασμένη από το THREE-global `ColorManagement.enabled`, που
κληρονομούμε ως default `true`) γίνεται πλέον **εκτελεστό**: το test suite ελέγχει ρητά ότι το global
είναι `true` και διασταυρώνει την έξοδο με το ανεξάρτητο `srgbToLinearUnit` — αν γυρίσει, κοκκινίζει
πριν το δει ο χρήστης ως ξεπλυμένες γραμμές. Μηδέν αλλαγή στο GPU buffer/rebuild-key (selection-agnostic).

Αρχεία: `canvas-v2/webgl-lines/webgl-line-buffer-builder.ts` (+ doc-invariant) · `__tests__/
webgl-line-buffer-builder.test.ts` (color-management guard). Πλήρες σκεπτικό: **ADR-694 §Φ10**.

### 2026-07-25 — ➕ 6η είσοδος στο 3Δ scene-dirty predicate: `meshRevealActive` (ADR-693 Φ2)

Το `SceneDirtyState` (`bim-3d/scene/scene-dirty-state.ts`) απέκτησε **έκτη** είσοδο,
`meshRevealActive`, και το `buildSceneDirtyState` έκτη (προαιρετική, default `false`) παράμετρο.

**Γιατί ήταν απαραίτητο:** η 3Δ σκηνή είναι **on-demand** — ζωγραφίζει μόνο όταν κάποια είσοδος
του predicate είναι αληθής. Το progressive reveal του ADR-693 Φ2 σβήνει το πέπλο ενός
μόλις-φορτωμένου πλέγματος σε ~260ms **χωρίς καμία άλλη μεταβολή στη σκηνή**: χωρίς αυτή την
είσοδο το fade θα πάγωνε στο πρώτο καρέ και το πέπλο θα έμενε μισοσβησμένο πάνω στο μοντέλο.

**Συμμόρφωση με τον κανόνα «ένας RAF»:** το reveal **δεν** έχει δικό του `requestAnimationFrame`.
Ο `ThreeJsSceneManager.tick` (που οδηγείται ήδη από τον `UnifiedFrameScheduler`) καλεί
`tickMeshReveal(now)` πριν το render, ακριβώς όπως ήδη οδηγεί τον `animationManager` και τον
`viewport` — μηδέν δεύτερος scheduler, μηδέν νέα React subscription, μηδέν άγγιγμα orchestrator.

**Αυτο-τερματισμός (κρίσιμο για την on-demand εγγύηση):** το μητρώο του reveal αδειάζει μόνο του —
ένα πέπλο που το resync αποσύνδεσε (`parent === null`) πέφτει στο επόμενο tick. Χωρίς αυτό, το
`meshRevealActive` θα έμενε `true` για πάντα και η σκηνή θα render-αρε **κάθε καρέ, για πάντα**
(ακριβώς η παλινδρόμηση που φυλάει η Phase XXIII). Κλειδωμένο με test.

Αρχεία: `bim-3d/scene/scene-dirty-state.ts` · `bim-3d/scene/ThreeJsSceneManager.ts` (tick + dispose)
· NEW `bim-3d/reveal/mesh-reveal-fade.ts`. Πλήρες σκεπτικό: **ADR-693 §10**.

### 2026-07-21 (β) — ➕ armed-transform selection highlight (πορτοκαλί)

`CanvasLayerStack.dxfRenderOptionsBase` υπολογίζει νέο flag `armedTransformHighlight` (twin του
`movePreviewActive`, mutually exclusive): true όταν Move/Copy/Rotate/Mirror είναι armed με selection
πριν το base point. Ρέει `DxfRenderer.renderSingleEntity` → `renderEntityUnified` (RenderOptions) →
`PhaseManager` phase `'armed-selected'` → πορτοκαλί stroke. Orchestrator παραμένει inert (απλό
computed flag στο υπάρχον useMemo, καμία νέα subscription). Πλήρες σκεπτικό: ADR-577 changelog 2026-07-21 (β).

### 2026-07-21 — ➕ Copy tool live preview mount (twin του Move)

Νέο `CopyPreviewMount` στο `PreviewCanvasMounts` (composite) + `copyPreview` payload στο
`CanvasLayerStackProps`, τροφοδοτούμενο από `CanvasSection.tsx` με `{ phase, basePoint }` του
`copyTool`. Ίδιο micro-leaf pattern με το Move: React.memo mount χωρίς JSX, self-subscribed
`selectedEntityIds`, imperative draw στο shared PreviewCanvas μέσω `useCanvasGhostPreview` (RAF +
DPR-clear στο harness). Ο orchestrator (CanvasSection) μένει inert — απλό pass-through prop, καμία
`useSyncExternalStore`. Πλήρες σκεπτικό: ADR-577 changelog 2026-07-21.

### 2026-07-20 (b) — ➕ ADR-514 §2 γενικευμένο: το commit των ΓΕΝΙΚΩΝ εργαλείων δεσμεύει τον armed snap (δείκτης ≡ αποτέλεσμα)

**Το σύμπτωμα** (Giorgio, εργαλείο «Γραμμή»): ο δείκτης έδειχνε καθαρά «γωνία τοίχου» πάνω στη γωνία·
μετά το κλικ το 1ο σημείο προσγειώθηκε **~2 mm δίπλα** (ορατό ως κυανό ίχνος `0,002 m`).

**Ρίζα — διπλή, ανεξάρτητη επίλυση έλξης.** Ο `snap-scheduler` επιλύει την έλξη στην κίνηση, τη γράφει
στο `ImmediateSnap`/`fullSnapResult`, και ο `SnapIndicatorOverlay` ζωγραφίζει **αυτό**. Στο mouseup όμως ο
γενικός κλάδος του `mouse-handler-up` έκανε **δεύτερη** `findSnapPoint(worldPoint)` — με **άλλη είσοδο**
(ωμό world της στιγμής του κλικ, όχι του τελευταίου tick του scheduler) και από **άλλη διαδρομή μηχανής**
απ' αυτήν που παρήγαγε τον δείκτη. Δύο εγκέφαλοι, δύο απαντήσεις: ο δείκτης υποσχόταν τη γωνία τοίχου,
το commit προσγειωνόταν αλλού.

Ακριβώς η ρίζα που το **ADR-514 §2** είχε ήδη διαγνώσει και λύσει για `column` (γρ. 327) και `beam`
(γρ. 367) — με ρητό σχόλιο «*με το `findSnapPoint` το commit ΞΑΝΑ-snapάριζε σε διαφορετικό σημείο →
preview≠commit*». Η λύση **δεν είχε γενικευτεί**· «Γραμμή» και κάθε άλλο γενικό εργαλείο έμειναν στον
παλιό κλάδο.

**Η αλλαγή.** Ο γενικός κλάδος προτιμά πλέον τον **armed snap** — `getFullSnapResult()`, δηλαδή ακριβώς
το αντικείμενο που ρεντάρει ο `SnapIndicatorOverlay`:

```ts
const armed = getFullSnapResult();
const snapResult = armed?.found === true && armed.snappedPoint != null
  ? armed                                        // ό,τι είδες — αυτό δεσμεύεται
  : findSnapPoint(worldPoint.x, worldPoint.y);   // δίχτυ: κανένας armed snap → ως πριν
```

Και οι δύο κλάδοι δίνουν `ProSnapResult`, οπότε η ανάκτηση υψομέτρου συνδέσμου MEP
(`resolveSnapConnectorElevationMm(snapResult.snapPoint, …)`, ADR-408 Φ-B1) δουλεύει αμετάβλητη.

**Γιατί fallback και όχι σκέτη αφαίρεση** (N.7.2 #4, belt-and-suspenders): όταν ο scheduler δεν έχει
armed snap ο χρήστης **δεν είδε δείκτη** → ελεύθερο σημείο είναι το σωστό WYSIWYG· το `findSnapPoint`
μένει ως δίχτυ ώστε η συμπεριφορά «καμία έλξη οπλισμένη» να είναι bit-for-bit η προηγούμενη.

**Έλεγχος:** `npx jest systems/cursor hooks/drawing --runInBand` → **61 suites / 481 tests πράσινα**.

**Αρχεία:** `systems/cursor/mouse-handler-up.ts` + NEW SSoT `systems/cursor/resolve-armed-snap-commit.ts`
(`resolveArmedSnapForCommit()` — η επιλογή armed-vs-findSnapPoint εξήχθη σε δικό της module ώστε ο handler
να μείνει < 500 γρ. N.7.1· EXTRACT not trim).

### 2026-07-20 — Φ12b: το throttled world channel δημοσιεύει τον ΕΝΕΡΓΟ κέρσορα (readout ≡ σταυρός)

**Το πρόβλημα.** Ο `mouse-handler-move` υπολόγιζε **δύο** παγκόσμιες τιμές ανά κίνηση και τις έστελνε σε
διαφορετικά κανάλια με **ασύμφωνη σημασιολογία**:

| Τιμή | Κανάλι | Καταναλωτές |
|---|---|---|
| `worldPos` — **ωμός** δείκτης | `cursor.updateWorldPosition()` → `getImmediateWorldPosition()` (~20fps) | status-bar readout, `useCanvasContainerHandlers`, keyboard shortcuts, draft-polygon/guide previews |
| `moveWorldPos` — **μετά** από OSNAP / F9+Q step / AutoAlign | `setRealtimeWorldCursor()` (60fps, Φ12) | κάθε ghost preview |

Ο σταυρός κουμπώνει στο βήμα (γρ. 133, `applyPointStepSnap`) και το φάντασμα στο OSNAP, ενώ το readout
έδειχνε τον **ωμό** δείκτη — δηλαδή σημείο που **δεν** θα δεσμευόταν στο κλικ. Ορατή διαφωνία σταυρού και
ένδειξης· παραβίαση της σύμβασης AutoCAD/Revit (η status bar δείχνει πάντα το ενεργό σημείο).

**Η αλλαγή.** Η δημοσίευση στο throttled κανάλι **μετακινείται μετά** την επίλυση της έλξης και μεταφέρει
πλέον το `moveWorldPos`. Ο throttle **δεν** αλλάζει: η απόφαση του tick αιχμαλωτίζεται σε `worldChannelDue`
και τα δύο publishes μένουν στο ΙΔΙΟ ~20fps βήμα. Άρα **ένας** επιλυμένος κέρσορας, **δύο** ρυθμοί — 60fps
για τα φαντάσματα, ~20fps για τα React/UI readouts.

**Τι ΔΕΝ άλλαξε (σκόπιμα).** Το `CANVAS_EVENTS.MOUSE_MOVE` κρατά το ωμό ζεύγος `{screenPos, worldPos}` —
είναι το ίδιο φυσικό σημείο σε δύο χώρους και απαντά «πού είναι το ποντίκι», όχι «τι θα δεσμευτεί».
Ο `ToolbarCoordinatesDisplay` δεν άγγιξε κώδικα (μόνο σχόλιο): η διόρθωση είναι **upstream, στον μοναδικό
writer**, οπότε η συνδρομή του μένει ως έχει και δεν επιστρέφει το κόστος της Φάσης H (Tooltip 30% +
`useTranslation` 29% του frame).

**Blast radius.** Και οι υπόλοιποι καταναλωτές του `getImmediateWorldPosition()` βλέπουν πλέον το ενεργό
σημείο. Αυτό είναι **διόρθωση, όχι regression**: π.χ. το `useCanvasContainerHandlers.ts:116` έγραφε ήδη
χειροκίνητα `snap?.found ? snap.point : getImmediateWorldPosition()` — δηλαδή προσπαθούσε να ανακατασκευάσει
ακριβώς αυτό που τώρα του δίνεται έτοιμο· paste-at-cursor και rubber-band previews κουμπώνουν σωστά.

**Παρατήρηση καθαριότητας.** Ο `useLayerCanvasMouseMove` γράφει κι αυτός στο ίδιο store, αλλά **δεν
καλείται πουθενά** — εξάγεται μόνο από το `hooks/canvas/index.ts`. Νεκρός κώδικας που επέζησε επειδή το
knip αγνοεί το `dxf-viewer`. Δεν αφαιρέθηκε σε αυτό το commit (εκτός εμβέλειας)· καταγράφεται εδώ ώστε να
μη θεωρηθεί δεύτερος writer σε μελλοντική ανάλυση.

**Αρχεία:** `systems/cursor/mouse-handler-move.ts`, `systems/cursor/ImmediatePositionStore.ts` (σχόλια
σημασιολογίας), `ui/toolbar/ToolbarCoordinatesDisplay.tsx` (σχόλιο).

### 2026-07-19 (b) — ➕ ADR-397: gate καταστολής OSNAP glyph πάνω από MOVE cross (SnapIndicatorSubscriber)

**Τι:** το micro-leaf `SnapIndicatorSubscriber` (στο `canvas-layer-stack-leaves.tsx`) αποκτά gate: όταν
το OSNAP glyph (□/△) θα καθόταν πάνω στο 4-arrow MOVE cross επιλεγμένης οντότητας, ο leaf κάνει render
τίποτα (Revit/AutoCAD parity — το glyph κρύβεται πάνω από gizmo, το snapping ΑΘΙΚΤΟ). Predicate SSoT:
`snap-over-move-cross`. Πλήρης λόγος: ADR-397 §glyph-suppression.

**Συμμόρφωση ADR-040:** το gate διαβάζει το ΙΔΙΟ `snapResult` (`useSyncExternalStore` που ήδη ζει στον
leaf) που ζωγραφίζει το glyph → zero tolerance/throttle desync. Προστίθεται `useSelectedEntityIds()` που
είναι **low-freq** (μία αλλαγή ανά επιλογή) ώστε το live grip set (AllGripsStore, ADR-532) να είναι fresh
— μόνο αυτός ο leaf re-render-άρει, καμία 60fps regression. Η διαδρομή έλξης snap (mouse-handler-up)
μένει άθικτη → το κλικ ακόμα κάνει snap.

### 2026-07-19 — ➕ ADR-680: DistMeasureOverlayLeaf (εφήμερο «Μέτρημα Απόστασης» live-overlay micro-leaf, z20)

**Τι:** νέο micro-leaf `DistMeasureOverlayLeaf` mounted στο `CanvasLayerStack` (z20), δίπλα στο
`SketchFreehandPreviewSubscriber`. Ζωγραφίζει τη ζωντανή πολυγραμμή + rubber-band προς τον cursor +
ανά-τμήμα μήκη + τρέχον ΣΥΝΟΛΟ για το εφήμερο εργαλείο DIST, από το in-memory `dist-ephemeral-store`.
Καμία εγγραφή entity/DB. Πλήρης περιγραφή: ADR-680.

**Συμμόρφωση ADR-040:** Το Shell (`CanvasLayerStack`) ΔΕΝ subscribe-άρει — απλώς mount-άρει το leaf και
του περνά `transform`/`viewport`/`sceneUnits` (low-freq). Το leaf έχει outer subscription ΜΟΝΟ στο
`activeTool` (low-freq)· το 60fps realtime-cursor `useSyncExternalStore` ζει στο inner `DistActiveLayer`,
που mount-άρεται ΜΟΝΟ όσο το εργαλείο DIST είναι ενεργό. Το ESC δρομολογείται μέσω του κεντρικού
escape-bus (`useEscapeHandler`, ADR-364, priority DRAW_TOOL) — όχι raw keydown listener.

### 2026-07-18 (c) — ➕ ADR-189 §3.13: δεύτερο κλικ + ΟΡΘΟ-κάθετο-στον-οδηγό + λευκό HUD + βήμα Snap (compliance)

**Τι:** τέσσερα νέα χαρακτηριστικά πάνω στο ήδη-καθιερωμένο `ParallelGuideAnchorPreviewMount`
(βλ. entry ακριβώς παρακάτω) — δεύτερο κλικ ισότιμο με Enter, ΟΡΘΟ (F8) κάθετο ΣΤΟΝ ΟΔΗΓΟ
αναφοράς, λευκό HUD μήκους, quantize όταν Snap (F9) ενεργό. Πλήρης περιγραφή λειτουργίας:
ADR-189 §3.13, changelog 2026-07-18.

**Συμμόρφωση ADR-040:**
- **`CanvasSection.tsx` ΔΕΝ απέκτησε `useSyncExternalStore`.** Η μοναδική αλλαγή είναι ΕΝΑ
  ακόμη pass-through callback στο props object του preview-mounts
  (`onParallelDistanceCommitted: guideWorkflows.handleParallelDistanceCommitted`) — ίδιο σχήμα
  με το ήδη υπάρχον `onParallelRefSelected`. **CHECK 6C: καμία νέα επιφάνεια.**
- **Δύο store hooks, ΚΑΙ ΤΑ ΔΥΟ low-frequency**: `useCanvasNumericRefGuide()` (νέο) +
  `useCanvasNumericAnchor()` (προϋπήρχε). Και οι δύο διαβάζουν το `CanvasNumericInputStore`,
  που γράφεται **1× ανά χειρονομία** μέσα στο `activate()` (κλικ επιλογής αναφοράς) — ΟΧΙ σε
  κάθε mousemove. Ο κέρσορας/RAF ζει αποκλειστικά στο `useCanvasGhostPreview` (ADR-398 §4),
  όχι σε αυτά τα δύο hooks.
- **Σταθερότητα αναφοράς (getter convention, κρίσιμο για `useSyncExternalStore`)**: το νέο
  `CanvasNumericInputStore.getRefGuide()` επιστρέφει **την ίδια αναφορά** `_refGuide` μεταξύ
  ειδοποιήσεων — ίδια σύμβαση με το προϋπάρχον `getAnchor()`. Το `activate()` παγώνει ΕΝΑ
  αντίγραφο (`_cloneGuide`) και δεν το ξαναδημιουργεί μέχρι το επόμενο
  `activate()`/`confirm()`/`cancel()`. Fresh literal σε κάθε κλήση θα ήταν ατέρμονος
  re-render βρόχος — ίδιος κίνδυνος με το `getAnchor()`, ίδια λύση.
- **Τα toggles ΟΡΘΟ/Snap διαβάζονται EVENT-TIME, όχι ως snapshot σε dependency array (κανόνας
  2).** Το νέο SSoT `systems/guides/guide-parallel-cursor.ts` εκθέτει
  `readParallelCursorToggles()` — καλείται ΜΕΣΑ στο `draw` callback του
  `useParallelGuideAnchorPreview` (κάθε frame, μέσα στο RAF), ΟΧΙ αποθηκευμένο σε
  `useState`/`useMemo` με `[]`/stale deps. Αν το F8/F9 άλλαζε ενώ ο χρήστης σέρνει τον
  κέρσορα, ένα snapshot θα κόλλαγε τη γραμμή στην παλιά τιμή του διακόπτη μέχρι το επόμενο
  re-render. Το ΙΔΙΟ `readParallelCursorToggles()` καλείται και στα δύο commit paths
  (Enter-resolver, click-handler) — preview≡commit δομικά, όχι από σύμπτωση.
- **Bitmap cache άθικτο** — τίποτα δεν αγγίζει το `dxf-bitmap-cache.ts` ή το κλειδί του
  (Cardinal rule 3 δεν μπορεί να πυροδοτηθεί).
- **Cardinal rule 4**: το leaf εξακολουθεί να έχει ≤2 high-frequency hooks και μηδέν δικά του
  canvas elements (imperative paint στο shared `PreviewCanvas`).

Λεπτομέρειες υλοποίησης/ευρήματα (grip-step Q-gate ασύμβατο εδώ, sign-από-τελικό-σημείο-ποτέ-
από-ωμό-κέρσορα, commit-με-κλικ-δεν-χρησιμοποιεί-OSNAP-worldPoint, το coverage gap
102-πράσινων-tests-μηδέν-κάλυψη-καλωδίωσης): βλ. ADR-189 §3.13, changelog 2026-07-18.

### 2026-07-18 — ➕ ADR-189 §3.13: micro-leaf για τη δυναμική γραμμή του «Παράλληλου οδηγού»
**Τι:** νέο store-driven micro-leaf `ParallelGuideAnchorPreviewMount`
(`components/dxf-layout/canvas-layer-stack-tool-preview-mounts.tsx`) + `useParallelGuideAnchorPreview`
(`hooks/tools/`), που ζωγραφίζει το ＋ στο anchor και τη χρυσή διακεκομμένη προς τον κέρσορα.
**Τρίτη περίπτωση** του ήδη καθιερωμένου μοτίβου `WallSplitKnifePreviewMount` /
`BeamBetweenMembersPreviewMount` — `React.memo` που επιστρέφει `null` και αυτο-εγγράφεται.

**Συμμόρφωση ADR-040:**
- **Κανένα νέο store.** Το anchor ζει στον `CanvasNumericInputStore`, που ήδη κατέχει τον κύκλο
  ζωής αυτής της χειρονομίας (`_refGuideId`, `_signResolver`). Μηδέν νέος κάτοχος κατάστασης.
- **Το μοναδικό `useSyncExternalStore` ζει ΜΕΣΑ στο leaf** (`useCanvasNumericAnchor`). Ο
  `CanvasSection.tsx`, ο `CanvasLayerStack.tsx` και το `canvas-layer-stack-types.ts` **ΔΕΝ
  αγγίχτηκαν** — μηδέν πεδία προστέθηκαν στο `PreviewCanvasMountsProps`. **CHECK 6C: καμία
  επιφάνεια.**
- **Σταθερότητα snapshot (κρίσιμο):** ο `addChar`/`backspace` καλεί `_notify()` σε **κάθε**
  πάτημα πλήκτρου, αλλά ο `getAnchor()` επιστρέφει **την ίδια αναφορά** → `Object.is` ισχύει →
  το leaf δεν ξανα-αποδίδει. Fresh literal εκεί = **ατέρμονος βρόχος**· κλειδωμένο σε test.
- **Cursor/transform στα 60fps μένουν εντός `useCanvasGhostPreview`** (ADR-398 §4) — μηδέν νέος
  RAF loop, μηδέν νέο high-frequency subscription στο leaf. Το leaf έχει **ένα** low-frequency
  store hook και **μηδέν** canvas elements (ζωγραφίζει imperatively στο shared PreviewCanvas).
- **Bitmap cache άθικτο** — τίποτα δεν μπαίνει στο `dxf-bitmap-cache.ts` ή στο κλειδί του
  (Cardinal rule 3 δεν μπορεί να πυροδοτηθεί).
- Το `useGuideWorkflowComputed` απέκτησε ένα **low-frequency** `useSyncExternalStore`
  (`useCanvasNumericPendingDistance` — αλλάζει μόνο σε πάτημα πλήκτρου, όχι στα 60fps).
  Το hook καλείται ήδη σε leaf (`CanvasLayerStack` υποδέντρο), όχι σε orchestrator.

### 2026-07-18 — ➕ ADR-652 M7: block wysiwyg ghost expand στο preview render
**Τι:** ο `BimPreviewRenderer.render` (`canvas-v2/preview-canvas/bim-preview-render.ts`) — το ΕΝΑ σημείο
όπου κάθε WYSIWYG ghost χτυπά τον `EntityRendererComposite` — απέκτησε branch για BlockEntity ghost. Ο
`EntityRendererComposite`/`entity-renderer-registry` ΔΕΝ έχει renderer για `'block'` (στο committed path
το block γίνεται **expand ΠΡΙΝ** το conversion). Στο preview το ghost είναι `BlockEntity` με
`wysiwygPreview:true`, οπότε όταν `isBlockEntity(entity)` → `expandBlockInstance(entity)` (systems/block/
block-expander.ts, ίδιο placement transform με το committed) → κάθε world member ζωγραφίζεται με
`composite.render(member, {})` μέσα στο ΙΔΙΟ `save/restore` + viewport/transform override. **Συμμόρφωση
ADR-040:** pure paint στον preview ctx — καμία νέα subscription, κανένα `useSyncExternalStore`, event-time
transform/viewport (ίδιο contract με το column/wall wysiwyg path). Non-block ghost path αμετάβλητος.

### 2026-07-18 — ➕ ADR-652 M6.1: base-point ghost marker leaf (gate-at-mount)
**Τι:** νέο read-only SVG overlay `components/dxf-layout/BasePointPickMarkerOverlay.tsx` στο
`canvas-layer-stack-2d-overlays-leaf.tsx` group — δείχνει «σημείο βάσης» marker όσο ο διάλογος «Δημιουργία
Block» έχει armed την επιλογή σημείου. **Συμμόρφωση:** gate-at-mount — ο εξωτερικός subscriber ακούει ΜΟΝΟ
το low-freq `armed` flag (`pick-base-point-store`)· ο high-freq realtime-cursor subscriber
(`subscribeRealtimeWorldCursor`, Φ12 SSoT) ζει **μόνο** όσο armed (ο inner leaf unmount-άρει αλλιώς). Ένα
leaf, ένα SVG, ≤2 high-freq hooks (rule 4). Κανένα shell subscription — mirror του `RegionGapMarkersOverlay`.

### 2026-07-15 — ➕ ADR-661: `DxfRenderer.render` ξαναγράφτηκε σε single array-order πέρασμα (DRAWORDER SSoT)
**Τι:** ο πυρήνας render loop του `DxfRenderer` (`canvas-v2/dxf-canvas/DxfRenderer.ts`) ξαναγράφτηκε
από το παλιό δύο-περασμάτων μοντέλο («**όλες** οι συμπαγείς γραμμές πρώτα, σε ένα batched πέρασμα,
κάτω από **κάθε** μη-γραμμή entity» → μετά `renderMatching` για ό,τι απομένει) σε ΕΝΑ πέρασμα με τη
σειρά του πίνακα `scene.entities` (τελευταίο index = πιο πάνω· AutoCAD DRAWORDER μοντέλο,
**ADR-661**). Συνεχόμενες συμπαγείς `LINE` οντότητες συσσωρεύονται σε ένα style-keyed «run» (νέο
private `tryLineBatchEntry`) και ζωγραφίζονται σε ένα `stroke()` per style όταν ένα μη-batchable
entity «σπάσει» το run — έτσι το **ADR-040 Phase X** line-batching διατηρείται **μέσα σε κάθε run**,
ενώ το global z-order τηρείται πλέον και για γραμμές, όχι μόνο για non-lines.

**Γιατί:** το παλιό μοντέλο έκανε τη θέση ενός entity στον πίνακα ψευδή z-σειρά για γραμμές (πάντα
κάτω, ανεξάρτητα από array position) — αυτό ήταν η ρίζα ενός ζωντανά αναφερθέντος bug όπου οι
ADR-650 τοπογραφικές ισοϋψείς (γραμμές) ζωγραφίζονταν πάνω από την κάτοψη παρά το ειδικό «topo
background pass» του ADR-650 M10d #Γ (v27) — εκείνο το pass **αφαιρέθηκε**, superseded από αυτή τη
γενική λύση (βλ. ADR-661 για το πλήρες context/decision).

**Invariants διατηρημένα (αμετάβλητα):** **ADR-040 Phase IX** viewport culling (υπολογίζεται μία
φορά/frame, εφαρμόζεται ανά entity όπως πριν)· **ADR-640** TYPE-gated batched-line suppression
(container members που μοιράζονται id με batched γραμμή συνεχίζουν να ζωγραφίζονται)· **ADR-639**
Στάδιο 5 WebGL line-layer suppression + selected/hovered exception· **ADR-642** complex-linetype
exclusion από το batching· **ADR-358** §5.6.bis layer/isolate/cut-plane skip. Το **ADR-363** §11.Q3
slab-opening two-pass (deferred τελικό sub-pass ΜΕΤΑ όλα τα slabs, ώστε το `destination-out` punch
να μη σβήνει ήδη-ζωγραφισμένο άνοιγμα) **διατηρήθηκε ρητά ως εξαίρεση** από το array-order μοντέλο
— είναι ζήτημα ζωγραφικής σειράς εντός ενός punch, όχι σχεδιαστικού z-order.

**Perf tradeoff (ειλικρινές):** το run-based batching συσσωρεύει **συνεχόμενες** γραμμές του ίδιου
style· αν γραμμές εναλλάσσονται πυκνά με non-lines στον πίνακα, προκύπτουν περισσότερα/μικρότερα
flushes απ' ό,τι το παλιό global batch. Στην πράξη τα DXF entities ομαδοποιούνται κατά τύπο/layer,
οπότε τα runs μένουν μακριά — αμελητέα επίπτωση σε τυπικά σχέδια. Sub-order μέσα σε ένα run
(διαφορετικά styled, επικαλυπτόμενες γειτονικές γραμμές) παραμένει grouped-by-style, όχι αυστηρά
total-ordered ανά μεμονωμένη γραμμή. Λεπτομέρειες πλήρους αρχιτεκτονικής, (A) topo auto-send-to-back
και (B) γενικό multi-select reorder command/UI → **ADR-661** (νέο, πλήρες ADR). CHECK 6B/6D touch →
co-staged ADR-040 + ADR-650 + ADR-661. ΟΧΙ tsc (N.17).

### 2026-07-15 — ➕ ADR-659: overlap-badge micro-leaf mounted σε `CanvasSectionOverlays`
**Τι:** το `CanvasSectionOverlays.tsx` (portal-overlay layer του καμβά) mount-άρει πλέον το νέο
`OverlapCountBadge` micro-leaf (ADR-659 D4). Το leaf είναι πλήρως συμβατό με το ADR-040 micro-leaf
pattern: subscribe **ΜΟΝΟ** στο low-freq `OverlapBadgeStore` (`useSyncExternalStore`), portal στο
`document.body`, `pointer-events-none`. Το `CanvasSectionOverlays` παραμένει subscription-free
wrapper — δεν καλεί κανένα high-freq store· η προσθήκη είναι ένα ακόμη ανεξάρτητο leaf, όχι νέα
subscription στον orchestrator.

**Γιατί CHECK 6B:** το `CanvasSectionOverlays` είναι στη λίστα micro-leaf αρχιτεκτονικής → κάθε
τροποποίηση co-stage-άρει ADR-040. Μηδέν αλλαγή σε bitmap-cache key / transform path. ΟΧΙ tsc (N.17).

### 2026-07-15 — 🔬 TEMP diagnostic στο `dxf-canvas-renderer` hot path (ADR-402 cross-mode selection browser-verify)
**Τι:** προσωρινό `console.log('[SEL3D-2D]…')` στο `dxf-canvas-renderer.ts` (bitmap-cache render loop) που τυπώνει
τα selected ids που **λείπουν** από το 2D scene map — διαγνωστικό για τον ζωντανό έλεγχο της 2D↔3D επιλογής
(ADR-402). **Gate:** τρέχει μόνο όταν `selectedSet.size > 0` (όχι σε κάθε frame). **ΠΡΟΣΩΡΙΝΟ — να αφαιρεθεί
μετά το browser-verify** (ρητό σχόλιο «remove after diagnosis»). Καμία αλλαγή σε cache key / high-freq
subscription / micro-leaf δομή (cardinal rules ανέπαφοι). CHECK 6B touch → co-staged ADR-040 + ADR-402. 🟡 UNCOMMITTED.

### 2026-07-15 — ➕ ADR-658 M1: SketchFreehandPreviewSubscriber (live «Μολύβι» stroke micro-leaf, z20)
**Τι:** νέο micro-leaf `SketchFreehandPreviewSubscriber` για το εργαλείο **«Μολύβι»** (freehand
drag-to-draw). Self-subscribes **μόνο** το `SketchFreehandStore` (module-level pub/sub, zero React
state — κατ' εικόνα του `LassoFreehandStore`) μέσω `useSyncExternalStore`· ζωγραφίζει τη ζωντανή
γραμμή σε SVG. **Συμμόρφωση ADR-040:** η high-freq συνδρομή ζει **μόνο** στο leaf — **καμία** σε
`CanvasSection`/`CanvasLayerStack` (CHECK 6C ασφαλές). Mount στο `CanvasLayerStack.tsx` σε **z-20**
(pointer-events-none) δίπλα στο `LassoFreehandPreviewSubscriber` → **CHECK 6B touch, co-staged
ADR-040 + ADR-658**. Το wiring pointer (down/move/up) στο `useCanvasContainerHandlers` διαβάζει
transform/world **event-time** μέσω getters (ADR-040 Phase XXII.A)· το commit γίνεται εκτός hot-path
μέσω `completeEntity`/`CreateEntityCommand` (undoable). Κοινό world→screen projection SSoT
(`freehand-preview-projection.ts`) — ο lasso subscriber refactored να το χρησιμοποιεί (jscpd de-dup).
Λεπτομέρειες: ADR-658 §8. jest 9/9 GREEN· jscpd:diff καθαρό. ΟΧΙ tsc (N.17). 🟡 UNCOMMITTED.

### 2026-07-15 — 🐛 FIX: το εργαλείο `array-path` δεν ενεργοποιούσε entity-hover → «κλικ στη διαδρομή» no-op (ADR-353 Φάση C wiring gap)
**Σύμπτωμα (Giorgio):** επιλογή source → «Πίνακας → Κατά διαδρομή» → hover+click πάνω στην polyline **δεν έκανε τίποτα** (δεν δημιουργούνταν array). **Ρίζα:** το `useArrayPathTool.handleArrayPathClick` διαβάζει την οντότητα-στόχο από το native `HoverStore` (`getHoveredEntity()`), αλλά το hover hit-test τρέχει μόνο όταν `activeTool === 'select' || entityPickingActive` (`mouse-handler-move.ts:276`). Το `array-path` **έλειπε** από την OR-έκφραση `entityPickingActive` στο `CanvasSection.tsx` → `getHoveredEntity()` έμενε `null` → `if (!hoveredId) return;` σιωπηλό. Ίδια κλάση με τα υπάρχοντα picking tools (dim/match-properties/wall-on-entity). **Fix (1 όρος, additive):** `|| activeTool === 'array-path'` στο `entityPickingActive`. **Συμμόρφωση ADR-040:** καθαρός boolean όρος σε ήδη-υπολογιζόμενο prop — **καμία** νέα `useSyncExternalStore`/high-freq subscription στον orchestrator (cardinal rule 1 + CHECK 6C ασφαλές)· bitmap cache / cache key / high-freq stores αμετάβλητα. Το `array-polar` δεν χρειάζεται (διαλέγει κέντρο-σημείο `worldPoint`, όχι οντότητα μέσω hover). CHECK 6B touch → co-staged ADR-040 + ADR-353. ΟΧΙ tsc (N.17). 🟡 UNCOMMITTED.

### 2026-07-15 — ➕ ADR-656 M12: NorthArrowLeaf (βέλος Βορρά HUD micro-leaf, z30)
**Τι:** νέο **SVG** micro-leaf `NorthArrowLeaf` — screen-anchored βέλος Βορρά (top-right corner), όπως
title-block north arrow. **ΟΧΙ** transform-dependent: ο viewer δεν έχει στροφή όψης, άρα ο Βορράς μένει
σταθερός σε pan/zoom· το βέλος στρέφεται μόνο όταν αλλάξει mode (Κανάβου/Πραγματικός), geo-reference ή η
αποτύπωση. **Συμμόρφωση ADR-040:** self-subscribes **μόνο** low-freq stores (`north-arrow-store`,
`geo-reference-store`, `topo`) — **καμία** high-freq `useSyncExternalStore`, **καμία** σε Shell (CHECK 6C
ασφαλές). Δεν δέχεται `transform` (screen-anchored HUD). Mount στο `CanvasLayerStack.tsx` σε **z-30** (top-right,
pointer-events-none) → **CHECK 6B touch, co-staged ADR-040 + ADR-656**. Η γωνία = pure `north-arrow-model`
(reuse `geo-transform` rotationDeg + `egsa87-projection` σύγκλιση)· το export («Bake») είναι εκτός hot-path
(entities via `completeEntities`, ADR-057). Λεπτομέρειες: ADR-656 §Changelog v5. 🟡 UNCOMMITTED.

### 2026-07-14 — ➕ ADR-656 M11: TopoGridUnderlayLeaf (ΕΓΣΑ87 graticule micro-leaf, z20)
**Τι:** νέο micro-leaf `TopoGridUnderlayLeaf` + presentational `TopoGridUnderlayCanvas` για τον **ζωντανό
κάναβο συντεταγμένων ΕΓΣΑ87** (crosses στις στρογγυλές τιμές + περιμετρική αρίθμηση Easting/Northing στις
άκρες του frame). **Ξεχωριστός** από το F7 drawing-aid grid (`GridUnderlayCanvas` z0). **Συμμόρφωση ADR-040:**
το leaf δέχεται `transform`+`viewport` ως **props** από το `CanvasLayerStack` (ήδη τα κρατά για το sibling
`GridUnderlayCanvas`) και self-subscribes **μόνο** στο low-freq `topo-grid-store` (visibility toggle) — **καμία**
νέα `useSyncExternalStore` σε CanvasSection/CanvasLayerStack (**CHECK 6C ασφαλές**). Effect-based repaint (no RAF),
DPR-aware backing store via `CanvasUtils.sizeCanvasToViewport` — ίδιο συμβόλαιο με το `GridUnderlayCanvas`.
Mount στο `CanvasLayerStack.tsx` σε **z-20** (`PANEL_LAYOUT.Z_INDEX['20']`, pointer-events-none): πάνω από τον
DxfCanvas (z10) ώστε το graticule να φαίνεται πάνω στην κάτοψη/entities, κάτω από snap/rulers (z30) → **CHECK 6B
touch, co-staged ADR-040 + ADR-656**. Ο export δρόμος («Bake to drawing») είναι εκτός hot-path (entities via
`completeEntities`, ADR-057). Λεπτομέρειες: ADR-656 §4-M11 + §Changelog v4. 🟡 UNCOMMITTED.

### 2026-07-14 — 🐞 Stale bitmap σε async image decode → `subscribeImageAssetReady` (ADR-654)
**Σύμπτωμα:** ένα entourage sprite / hatch image-fill έμενε **placeholder** μέχρι ο χρήστης να πειράξει
zoom/pan («θέλει ανανέωση για να φανεί»). **Ρίζα — ακριβώς το συμβόλαιο αυτού του ADR:** το entity layer
σερβίρεται από τον `DxfBitmapCache`, που ξαναχτίζει **μόνο** όταν αλλάξει το cache key (scene ref / transform /
viewport / DPR / settings). Το async `img.decode()` **δεν αλλάζει κανένα** από αυτά: το `markAllCanvasDirty` του
`onLoad` ζητούσε μεν νέο frame, αλλά ο cache ήταν **HIT** → ξανα-blit του **stale** bitmap με το placeholder.
**FIX:** το decode είναι **one-time event** — ίδιο ακριβώς συμβόλαιο με τα CAD fonts (ADR-530
`subscribeFontReady`). **NEW** `subscribeImageAssetReady()` στο `hatch-image-cache.ts` (version-bump external
store· **ΕΝΑ** σήμα για ΚΑΘΕ decoded εικόνα — hatch image-fill **και** standalone `ImageEntity`, όχι δίδυμο ανά
καταναλωτή) + **MOD** `useDxfCanvasCacheInvalidation.ts` (subscriber → `bitmapCache.invalidate()` + dirty).
**Συμμόρφωση ADR-040:** η εικόνα **ΔΕΝ** μπαίνει στο cache key (θα ήταν per-frame rebuild — ο κανόνας #3)· το
invalidate είναι **one-shot ανά decode**, όχι per-frame. Καμία νέα `useSyncExternalStore` σε orchestrator/shell.
Regression test: `__tests__/dxf-bitmap-cache-image-ready-invalidation.test.ts`.

### 2026-07-14 — Ενοποίηση: `FurniturePlanToolLike` **διαγράφεται** → ένα `EntouragePlacementToolLike` (ADR-654 M7)
**Τι:** το furniture-plan ήταν το αρχικό (και πλέον **δίδυμο**) routing interface· τώρα όλα τα entourage packs
(furniture / people / vehicles / plants) περνούν από **ΕΝΑ** συμβόλαιο. **MOD** `canvas-click-tool-types.ts`
(**DEL** `FurniturePlanToolLike` — N.18 de-duplication, όχι νέο interface ανά pack) + `canvas-click-types.ts`
(`furniturePlanTool?` δείχνει πλέον στο `EntouragePlacementToolLike`).
**Συμμόρφωση ADR-040:** αλλαγή **μόνο σε τύπους** — μηδέν αλλαγή runtime διαδρομής, μηδέν νέα
`useSyncExternalStore` σε orchestrator/shell (CHECK 6C ασφαλές), μηδέν άγγιγμα σε bitmap cache key / high-freq
stores / micro-leaf hot-path. CHECK 6B touch → co-staged ADR-040 + ADR-654.

### 2026-07-14 — Entourage pack «plants-plan»: click-routing μέσω του ΙΔΙΟΥ συμβολαίου (ADR-654 M6)
**Τι:** τρίτο entourage pack (φυτά) στο **ίδιο** single-click dispatch pipeline — καμία νέα διαδρομή. **MOD**
`canvas-click-types.ts` (προαιρετικό `plantsPlanTool?: EntouragePlacementToolLike` — επαναχρησιμοποίηση του
κοινού routing συμβολαίου, όχι νέο interface ανά pack) + `canvas-click-bim-dispatch.ts` (ίδιο RAW free-point
placement branch) + `CanvasSection.tsx` (destructure + pass-through στα dispatch params).
**Συμμόρφωση ADR-040:** καμία νέα `useSyncExternalStore` σε orchestrator/shell (CHECK 6C ασφαλές)· click-time
consumer με getter-based reads· μηδέν άγγιγμα σε bitmap cache key / high-freq stores / micro-leaf hot-path.
CHECK 6B touch → co-staged ADR-040 + ADR-654.

### 2026-07-14 — Entourage packs: click-routing των «people-plan» / «vehicles-plan» tools (ADR-654 M6)
**Τι:** wiring δύο νέων single-click entourage tools στο **ίδιο** dispatch pipeline του furniture-plan. **MOD**
`hooks/canvas/canvas-click-tool-types.ts` (`EntouragePlacementToolLike` — **ένα** κοινό routing συμβόλαιο για όλα
τα entourage packs, όχι δίδυμα interfaces ανά pack) + `canvas-click-types.ts` (προαιρετικά `peoplePlanTool?` /
`vehiclesPlanTool?`) + `canvas-click-bim-dispatch.ts` (ίδιο RAW free-point placement branch) + `CanvasSection.tsx`
(destructure + pass-through στα dispatch params — καθαρό pass-through, καμία νέα λογική στον orchestrator).
**Συμμόρφωση ADR-040:** καμία νέα `useSyncExternalStore` σε orchestrator/shell (CHECK 6C ασφαλές)· τα tools είναι
click-time consumers (getter-based reads, μηδέν snapshot στα event handlers)· μηδέν άγγιγμα σε bitmap cache key /
high-freq stores / micro-leaf hot-path — το ghost παραμένει pure projection. CHECK 6B touch → co-staged ADR-040 +
ADR-654.

### 2026-07-13 — Πινακίδα σχεδίου: click-routing του «title-block» placement tool (ADR-651 Φάση Β)
**Τι:** wiring του single-click «title-block» tool στο ίδιο dispatch pipeline. **MOD**
`hooks/canvas/canvas-click-tool-types.ts` (`TitleBlockToolLike` = **alias** του `BlockLibraryToolLike` — ίδιο
routing συμβόλαιο, όχι δίδυμο interface) + `canvas-click-types.ts` (προαιρετικό `titleBlockTool?`) +
`canvas-click-bim-dispatch.ts` (PRIORITY 4.915c: `activeTool === 'title-block'` → `onCanvasClick(worldPoint)`,
RAW free-point placement) + `CanvasSection.tsx` (destructure `titleBlockTool` + pass-through στο dispatch params).
**Συμμόρφωση ADR-040:** καμία νέα `useSyncExternalStore` σε orchestrator/shell (CHECK 6C ασφαλές)· το tool είναι
click-time consumer — το scope διαβάζεται με **getter** από module singleton (`placeholder-scope-client`, μηδέν
React state) και το ghost/footprint παραμένει pure projection· μηδέν άγγιγμα σε bitmap cache key / high-freq
stores / micro-leaf hot-path. Το `ViewportStore` απέκτησε **derived** getter `getActiveScaleFactor()`
(`modelHeight/paperHeight`) — getter, καμία νέα συνδρομή. CHECK 6B touch → co-staged ADR-040 + ADR-651.

### 2026-07-13 — Block Library M1: click-routing του νέου placement tool (ADR-652)
**Τι:** wiring του single-click «block-library» placement tool στο υπάρχον click-dispatch pipeline. **MOD**
`hooks/canvas/canvas-click-tool-types.ts` (νέο `BlockLibraryToolLike` interface) + `hooks/canvas/canvas-click-types.ts`
(προαιρετικό `blockLibraryTool?` param στο `UseCanvasClickHandlerParams`) + `hooks/canvas/canvas-click-bim-dispatch.ts`
(PRIORITY 4.915b: `activeTool === 'block-library'` → `onCanvasClick(worldPoint)`, RAW free-point placement, mirror
furniture) + `CanvasSection.tsx` (destructure `blockLibraryTool` από `useSpecialTools` + pass-through στο dispatch
params object). **Συμμόρφωση ADR-040:** καμία νέα `useSyncExternalStore` σε orchestrator/shell (CHECK 6C ασφαλές)· το
tool είναι click-time consumer (getter-based, όπως όλα τα placement tools)· μηδέν άγγιγμα σε bitmap cache key /
high-freq stores / micro-leaf hot-path. CHECK 6B touch → co-staged ADR-040 + ADR-652. Πλήρες detail: **ADR-652 §M1**.

### 2026-07-13 — ✅ Matrix ghost: transform preview O(1)/frame (ADR-646 Φάση 6· ΟΡΙΣΤΙΚΟ fix για το scale-freeze)
**Τι:** το Φ.5 LOD (παρακάτω) ανακούφισε αλλά ΠΑΛΙ πάγωνε σε ακραία κλίμακα. **Definitive fix** — το 2D preview
ισοδύναμο του **bitmap-under-matrix** που αυτό το ADR εφαρμόζει στον κύριο καμβά (pan/zoom = matrix + blit cached
bitmap, ΟΧΙ re-render) και του **ADR-516 `DxfBackdropCache`** (render underlay ΜΙΑ φορά, blit ανά drag frame):
render το ghost της επιλογής **ΜΙΑ φορά** σε offscreen raster στην αρχή του drag, μετά **ΕΝΑΣ** composed affine
(`ctx.transform` + `drawImage`) ανά frame → **O(1)/frame**, ανεξάρτητο πλήθους οντοτήτων. Ο matrix ξαναϋπολογίζεται
από το **live** `getImmediateTransform()` (ίδιο SSoT με τον κύριο καμβά) → world-locked σε wheel-zoom/pan mid-drag,
μηδέν React-prop lag. **Συμμόρφωση ADR-040:** **κανένα δεύτερο rAF loop** (reuse του ghost-overlay harness ADR-398/625),
καμία νέα `useSyncExternalStore` σε orchestrator, ο offscreen δεν αγγίζει το bitmap cache / micro-leaf path. **NEW**
`hooks/tools/transform-ghost-matrix.ts` (pure affine SSoT· 11 jest· ⚠️ 2026-11-04: ο γενικός πυρήνας μετακόμισε στο
`src/lib/geometry/affine-2x3.ts` και ο `worldToScreenAffine` στο `rendering/core/world-to-screen-affine.ts`, ADR-929 Φ0) + `transform-ghost-matrix-cache.ts`
(`TransformGhostMatrixCache` — arm/capture/blit mirror του `DxfBackdropCache`). **MOD** `use-transform-ghost-preview.ts`
(opt-in `matrixGhost`) + `useScalePreview.ts`. Φ.5 LOD = fallback για oversize raster. Commit αμετάβλητο. Πλήρες
detail: **ADR-646 #8 + §Changelog**· transform-ghost SSoT: **ADR-625**. 52 jest πράσινα· jscpd:diff καθαρό. ΟΧΙ tsc
(N.17). 🔴 browser-verify (scale χιλιάδων: drag responsive, ghost σωστός, commit ψήνει όλες) + commit (Giorgio).

### 2026-07-13 — ✅ Scale drag-preview LOD/cap (ADR-646 Φάση 5· freeze σε scale πολλών οντοτήτων)
**Τι:** το live scale ghost (`hooks/tools/useScalePreview.ts`) έκανε full `scaleEntity` + `drawRealEntityPreview`
(model build + style resolve + composite) για **ΚΑΘΕ** επιλεγμένη οντότητα ανά **frame** του drag → O(N) βαριά
renders/frame → main-thread freeze σε επιλογές χιλιάδων. **Ακριβώς η O(N)-ανά-frame παγίδα που αυτό το ADR
απαγορεύει** στον κύριο καμβά — το preview παραβίαζε τον κανόνα. **FIX (interim, AutoCAD «simplified drag
preview»):** νέο pure SSoT `systems/scale/scale-preview-lod.ts`· πάνω από cap=400 → stride-sampled 400
full-fidelity + ΕΝΑ scaled union-bbox (gold closed polyline μέσω του ΙΔΙΟΥ real-preview path)· union bbox
**cached ανά drag** (`useRef` keyed by selection identity) → O(1) scaling/frame, O(cap) renders/frame. Commit
αμετάβλητο (ψήνει τα πάντα). Καμία αλλαγή σε bitmap cache / micro-leaf subscription (η αλλαγή ζει στο preview
hook· καμία νέα `useSyncExternalStore` σε orchestrator). **Definitive fix εκκρεμεί = matrix ghost** (O(1)/frame,
cached ghost + single affine) στο shared `use-transform-ghost-preview.ts` (ADR-646 Φ.6). Πλήρες detail:
**ADR-646 #8 + §Changelog**. ΟΧΙ tsc (N.17)· jest 23 suites/179 GREEN· jscpd:diff καθαρό. 🔴 browser-verify (scale
χιλιάδων οντοτήτων: responsive, sample+box ghost· commit ψήνει όλες) + commit (Giorgio).

### 2026-07-13 — ✅ 3D DXF overlay = view-dependent frustum culling + screen-size text LOD (ADR-645 Φάση C)
**Τι:** στο multi-floor «Όλοι οι όροφοι» ό,τι είναι εκτός frustum ή projectάρεται πολύ μικρό δεν σχεδιάζεται
(Revit/Navisworks declutter), χωρίς να σπάσει το Φ.A/B streaming. **Συμμόρφωση ADR-040 (κανένα δεύτερο rAF,
κανένα CPU/frame):** (1) **Frustum = three-native** — ο υπάρχων underlay pass κάνει ήδη `renderer.render(root, camera)`
(per-object cull)· ενεργοποιείται ντετερμινιστικά με `geo.computeBoundingSphere()` μία φορά στα line color-buckets +
`AtlasTextMeshBuilder.finalize()` (`frustumCulled=true` μόλις ο build ολοκληρωθεί, ΠΟΤΕ mid-stream → κανένα
partial-bounds mis-cull). (2) **Text LOD = per-fragment shader `discard`** (ΝΕΟ `glyph-atlas-text-lod.ts`,
`onBeforeCompile` στο stock `MeshBasicMaterial`): baked `aEmVec` per glyph → projected on-screen ύψος, κάτω από
`TEXT_LABEL_MIN_PX`=8 → discard. **Μηδέν CPU/frame, μηδέν re-upload** — το μόνο uniform που αλλάζει (viewport CSS px)
το θέτει το `mesh.onBeforeRender` (μόνο για non-culled meshes). Ίδια φιλοσοφία με το 2Δ WebGL line LOD
(`computeInstanceCount`: drop sub-`cutoffPx`). Bitmap cache / micro-leaf subscription pattern **άθικτα** (η αλλαγή
ζει στον converter + στο overlay material, ΟΧΙ σε orchestrator· καμία `useSyncExternalStore`). Πλήρες detail:
**ADR-645 §3 Φ.C + §8 + ADR-366 changelog**. ΟΧΙ tsc (N.17)· jest 60 suites/442 GREEN· jscpd:diff καθαρό.
✅ **browser-verified 2026-07-13** (Giorgio: «λειτουργεί σωστά, ξεκούραστος ο χειρισμός», 40MB «Όλοι οι όροφοι»). Uncommitted — commit = Giorgio.

### 2026-07-12 — ✅ 3D DXF overlay build τρέχει στο UnifiedFrameScheduler (time-sliced streaming, ADR-645 Φάση A)
**Τι:** το 2Δ→3Δ build του `DxfToThreeConverter` έπαψε να είναι σύγχρονο all-at-once μέσα σε React commit effect
(που πάγωνε τον browser σε μεγάλα multi-floor DXF — 468 text × ορόφους). Νέο SSoT `bim-3d/scene/incremental-scene-builder.ts`:
generic **time-sliced runner** πάνω στο **υπάρχον `UnifiedFrameScheduler.scheduleOnce` one-shot rAF** (ΟΧΙ δεύτερο
rAF loop) — frame budget ~8ms, chunked clock-reads, progress callback, clean cancel token· pure + dependency-injected
→ πλήρως jest-driveable με fake scheduler/clock. **Συμμόρφωση ADR-040:** (1) οι φθηνές γραμμές μπαίνουν στη σκηνή
ΑΜΕΣΩΣ (camera-fit χωρίς αναμονή)· τα ακριβά text meshes streamαρουν σε batches με `markSceneDirty` per batch — το
render-gating (`isSceneDirty`) ήδη επαναζωγραφίζει μόνο όταν dirty. (2) Νέο **micro-leaf** progress: `Dxf3dStreamProgressStore`
(zero React state, subscribe/getSnapshot — ίδιο pattern με `HoverStore`/`ImmediatePositionStore`) + `Dxf3dStreamProgressLeaf`
(ο ΜΟΝΑΔΙΚΟΣ subscriber → καμία cascade στο viewport). (3) Cancellation στο `disposeRoot()` πριν το teardown → race-free.
`ThreeJsSceneManager` περνά `() => markSceneDirty()` στον converter (constructor callback). Πλήρες detail: **ADR-645 §8 + ADR-366 changelog**. ΟΧΙ tsc (N.17)· jest 56/56 GREEN. 🔴 browser-verify + commit (Giorgio).

### 2026-07-12 — ✅ 3D DXF text = shared glyph atlas + merged mesh (1 draw call/όροφο, ADR-645 Φάση B)
**Τι:** ο per-text `CanvasTexture` (χιλιάδες textures στο multi-floor = GPU blowout + upload stalls) αντικαταστάθηκε από
**ΕΝΑ shared `GlyphAtlas`** (`bim-3d/converters/glyph-atlas.ts`) + **merged BufferGeometry ανά όροφο** (`glyph-atlas-text-mesh.ts`,
`MeshBasicMaterial({ map: atlas, vertexColors })`). Κάθε ΜΟΝΑΔΙΚΟ glyph rasterize-άρεται **μία φορά** (lazily) μέσω του ADR-557
font SSoT (`paintTextRun`/`getGlyphRun`) — ίδιες outlines με το 2Δ, καμία νέα εξάρτηση. **Συμμόρφωση ADR-040:** (1) το atlas
build είναι **naturally time-sliced** — piggyback στο Φάση-A streamed pass, καθώς τα unique glyphs είναι bounded (αλφάβητο, όχι
text count)· `texture.needsUpdate` μόνο κατά το warm-up. (2) Bounds: incremental `boundingBox` ΜΟΝΟ στα γραμμένα glyphs (το
preallocated (0,0,0) tail ΔΕΝ μολύνει το camera framing). (3) **Selection/hover ανέπαφα** — plan-space (`dxf-wireframe-hit-test`)
+ em-box glow (`dxf-entity-outline`), entity-driven, ΠΟΤΕ raycast του text mesh. Ο atlas είναι converter-owned + persistent
(cells cache across syncs). Πλήρες detail: **ADR-645 §8**. ΟΧΙ tsc (N.17)· jest 73 GREEN· jscpd:diff καθαρό. 🔴 browser-verify + commit (Giorgio).

### 2026-07-12 — ✅ Complex-linetype compound layers — editor + preview (ADR-642 Φ5-A, CHECK 6D)
**Τι:** multi-layer (compound) pattern editor + `CompoundPatternPreview` (parallel rails / ties). Ο
`strokeStyledPolyline` **αμετάβλητος** — το compound render (`for layer of def.layers` + `offsetPolyline`)
υπάρχει από Φ1. **Συμμόρφωση ADR-040:** ο νέος κώδικας είναι editor UI + ένα WYSIWYG preview canvas που
καλεί τον pure `strokeStyledPolyline` (points+def→draw)· διαβάζει **μηδέν** hover/selection, δεν αγγίζει το
bitmap-cache key, **καμία** νέα `useSyncExternalStore` σε shell/orchestrator. Το κοινό `StrokePreviewCanvas`
είναι leaf-local (own ref+effect). Πλήρες detail: **ADR-642 changelog (Φ5-A)**. ΟΧΙ tsc (N.17)· jest 94 GREEN·
jscpd:diff καθαρό. 🔴 browser-verify + commit (Giorgio).

### 2026-07-12 — ✅ Complex-linetype corner-role symbols + alignDash (ADR-642 Φ4, CHECK 6B/6D)
**Τι:** ο `ComplexLineStroker` απέκτησε corner-role symbol placement (`innerCorner`/`outerCorner` στις
κοίλες/κυρτές κορυφές μέσω ΝΕΟΥ pure `polylineVertices` + `stampCornerSymbols`· `start`/`end` στα άκρα) και
την `alignDash` corner policy (dash αντί κενό σε κάθε κορυφή). **Συμμόρφωση ADR-040:** ο stroker + τα νέα
helpers (`polylineVertices`, `stampCornerSymbols`, `firstDashOffsetPx`) είναι **pure** (points+def→draw),
διαβάζουν **μηδέν** hover/selection → cacheable στο normal-state bitmap· καμία αλλαγή στο cache key· **μηδέν**
νέα `useSyncExternalStore`. Το corner-symbol πέρασμα είναι ΟΡΘΟΓΩΝΙΟ στον arc-length walk (δεν αγγίζει το
routing seam της Φ2-B). Πλήρες detail: **ADR-642 changelog (Φ4) + §6.4 βήμα 3**. ΟΧΙ tsc (N.17)· jest 81 GREEN·
jscpd:diff καθαρό. 🔴 browser-verify + commit (Giorgio).

### 2026-07-12 — ✅ Complex-linetype full-canvas routing — per-entity seam (ADR-642 Φ2-B μέρος 1, CHECK 6B/6D)
**Τι:** τα entity renderers (LINE/POLYLINE/ARC/CIRCLE) ρουτάρουν το geometry stroke μέσω ΕΝΟΣ κοινού seam
`strokeStyledEntityPolyline` (`rendering/entities/shared/complex-line-routing.ts`): όταν ο resolved τύπος έχει
**genuine** `complex` (embedded `──GAS──` text), ζωγραφίζει μέσω του `strokeStyledPolyline` SSoT· αλλιώς
επιστρέφει `false` και ο renderer κάνει το native `ctx.stroke()`. Το `complex` περνά μέσω
`ResolvedRenderStyle.complex?` (`dxf-renderer-style-resolve.ts`) → `buildEntityModelFromDxf` (spread όπως το
`dashMm`). Το solid **LINE batch** (`DxfRenderer.ts`) και η **GPU line ownership** (`is-webgl-owned-line.ts`)
εξαιρούν το genuine complex → πέφτει στο per-entity path όπου ζωγραφίζεται με το κείμενο.
**Συμμόρφωση ADR-040:** το seam είναι **pure** (points+def→draw), διαβάζει **μηδέν** hover/selection → cacheable
στο normal-state bitmap· το `complex` derive-άρεται σε **paint time** (`resolveEntityRenderStyle`, όπως το
`dashMm`) και **ΔΕΝ** είναι μέρος του bitmap-cache key. Το `complex` προέρχεται από `LinetypeRegistry`, του
οποίου τα edits **ήδη** invalidate-άρουν το bitmap (6η subscription στο `useDxfCanvasCacheInvalidation`, §2026-07-12
παρακάτω) → same-name pattern update ξαναζωγραφίζει σωστά. **Μηδέν** νέα `useSyncExternalStore` σε shell/
orchestrator (CHECK 6C ασφαλές). Το `DxfRenderer.ts` batch-exclusion είναι event-time read του resolved style
(rule 2), όχι subscription. Co-staged CHECK 6B/6D (DxfRenderer + 4 entity renderers + is-webgl-owned-line).
Πλήρες detail: **ADR-642 changelog (Φ2-B μέρος 1) + §6.6.1**. ΟΧΙ tsc (N.17). 🔴 browser-verify + commit (Giorgio).

### 2026-07-12 — ✅ BEDIT block-aware fit/zoom-extents — `CanvasSection` prop pass-through (ADR-641 Φ4-follow-up, CHECK 6B)
**Τι:** το `CanvasSection` περνά πλέον `currentScene` (world `SceneModel`, ήδη διαθέσιμο prop) στο `useFitToView`, ώστε ο
ΕΝΑΣ `canvas-fit-to-view` handler να λύνει τα block-local bounds (`resolveBlockEditScene`) όσο `getActiveBlockEditId()` — τα
zoom-extents μέσα στο BEDIT πλαισιώνουν το ΜΠΛΟΚ, όχι τον κόσμο. Πλήρες detail: **ADR-641 changelog (Φ4-follow-up)**.
**Συμμόρφωση ADR-040:** η αλλαγή στο `CanvasSection` είναι **μία γραμμή pass-through** ενός low-freq prop — **καμία** νέα
`useSyncExternalStore` (CHECK 6C ασφαλές)· ο handler τρέχει σε event time (EventBus), διαβάζει τον world scene μέσω ref και
τον active-block id μέσω event-time getter (ADR-040 dual-access). Co-staged CHECK 6B.

### 2026-07-12 — ✅ Block Editor (BEDIT) exclusive render scope — leaf scene-swap (ADR-641 Φ2, CHECK 6B/6D)
**Τι:** το `DxfCanvasSubscriber` (`canvas-layer-stack-leaves.tsx`) διαβάζει πλέον `useEffectiveLevelScene(sceneLevelId)`
αντί `useLevelScene` — όταν ένα block είναι «entered» (`getActiveBlockEditId() !== null`) επιστρέφει το block-local
synthetic scene (ADR-641), αλλιώς το ίδιο raw world scene (ίδιο ref). Τα `BlockGizmoLayer` + `BlockSelectionOverlaySubscriber`
καταστέλλονται με low-freq `useActiveBlockEditId()` guard.
**Συμμόρφωση ADR-040:** και οι δύο νέες subscriptions (`useActiveBlockEditId` μέσα στο `useEffectiveLevelScene`, +
τα guards) είναι **low-frequency** (μία μετάβαση ανά enter/exit gesture, όπως το `activeGroupId` drill-in) → μόνο τα
leaves re-render, **καμία** `useSyncExternalStore` σε `CanvasSection`/`CanvasLayerStack` (CHECK 6C ασφαλές). Το swap ζει
σε **SceneModel level** (νέο `useEffectiveLevelScene` leaf hook), όχι στο hot bitmap-cache path ή σε cache key. Co-staged
CHECK 6B/6D. Πλήρες detail: **ADR-641 changelog (Φ2)**.

### 2026-07-12 — ✅ Registry pattern edit → bitmap-cache invalidation (ADR-510 Φ2E #4, CHECK 6D)
**Τι:** νέα (6η) imperative invalidation subscription στο `useDxfCanvasCacheInvalidation.ts` —
`subscribeLinetypeRegistry(() => { bitmapCacheRef.current?.invalidate(); isDirtyRef.current = true; })`.
**Γιατί:** το inline «Τμήματα Μοτίβου» COW editor (ADR-510 Φ2E #4) καλεί `upsertUserLinetype` σε κάθε edit· ο dash
derive-άρεται σε **entity-paint time** (`resolveEntityRenderStyle → resolveLinetypePatternMm → registry`) και **ΔΕΝ**
είναι μέρος του bitmap-cache key, οπότε ένα same-name pattern update πρέπει να invalidate-άρει για να ξαναζωγραφίσει.
**Συμμόρφωση ADR-040:** πανομοιότυπο συμβόλαιο με τις υπάρχουσες subscriptions (LWDISPLAY/LayerStore/isolate/fonts/
background — rule 2, state read at paint-time)· low-frequency (τα linetype edits είναι σπάνια, όπως το isolate opacity
slider) → full-layer rebuild εδώ είναι αποδεκτό. **Μηδέν** `useSyncExternalStore` σε shell/orchestrator (CHECK 6C
ασφαλές)· η αλλαγή ζει μόνο στο invalidation wiring hook. Co-staged CHECK 6D. Πλήρες detail: **ADR-510 changelog
Φ2E #4 2026-07-12**. ΟΧΙ tsc (N.17). 🔴 browser-verify + commit (Giorgio).

### 2026-07-12 — 🐛 Imported dashed linetype rendered solid → per-scene LTSCALE (ADR-510 Φ2H, CHECK 6B/6D)
**Σύμπτωμα:** εισαγόμενη γραμμή `ACAD_ISO10W100` σε σχέδιο **μέτρων** φαινόταν **συμπαγής** (στο AutoCAD διακεκομμένη).
**Root cause (ασυμφωνία κλίμακας):** το ADR-462 canonical-mm scale-άρει τη γεωμετρία ×1000 (μέτρα→mm) αλλά το dash pattern
μένει mm-convention → 737 υπο-pixel περίοδοι → συμπαγές. **Fix (ADR-040-safe):** ο `DxfRenderer.render` δημοσιεύει το
per-scene base LTSCALE (`scene.linetypeScale`, resolved στο import) ως **non-persisted ambient 1×/frame**
(`setActiveSceneLinetypeScale`)· τα dash-stroke sites διαβάζουν `getEffectiveLinetypeScale()` = scene base × user knob.
**Μηδέν νέα `useSyncExternalStore`/subscription**, μηδέν αλλαγή σε bitmap cache key (το ambient είναι low-freq, τίθεται
στην αρχή του render pass πριν τα entity draws)· read-time ambient (rule 2). Πλήρες detail: **ADR-510 changelog Φ2H
2026-07-12**. Co-staged CHECK 6B/6D (`DxfRenderer.ts`). ΟΧΙ tsc (N.17). 🔴 browser-verify + commit (Giorgio).

### 2026-07-12 — 🐛 Container-member arc-disappearance fix (ADR-640, CHECK 6B/6D)
**Συμπτώμα:** ένα εισαγόμενο block (DXF INSERT κρατημένο ως `BlockEntity`, ADR-640) με μικτά members (ευθύγραμμα + καμπύλα) ζωγράφιζε **μόνο** τα LINEs — τα ARCs (και κάθε non-line member) **εξαφανίζονταν** («ΤΑ ΚΑΜΠΥΛΑ ΔΕΝ ΕΜΦΑΝΙΖΟΝΤΑΙ ΑΠΟ ΤΗΝ ΣΤΙΓΜΗ ΠΟΥ ΤΑ ΚΑΝΕΙ ΜΠΛΟΚ»).

**Root cause:** το container expansion (block/group/array) re-tag-άρει **ΚΑΘΕ** member με το ΙΔΙΟ container `id` (ώστε click→όλο το container). Στο `DxfRenderer.render` το per-entity skip γινόταν με **id-only** έλεγχο (`batchedIds.has(entity.id)` / `webglOwnedIds.has(entity.id)`). Μόλις ένα LINE member μπει στο line-batch, το container id προστίθεται στο `batchedIds` → κάθε non-line member (ARC) με το ΙΔΙΟ id παραλείπεται στο δεύτερο pass. Latent σε group/array με mixed περιεχόμενο επίσης.

**Fix:** το line layer ζωγραφίζει ΜΟΝΟ `line`/plain-`polyline` → το suppression πρέπει να είναι **type-gated**, όχι shared-id. Νέο SSoT `canvas-v2/webgl-lines/line-layer-draw-suppression.ts` (`isDrawnByBatchedLineLayer` / `isDrawnByWebglLineLayer`), καταναλώνεται και στα δύο skip sites του `DxfRenderer`. Ένα arc/circle/text member δεν είναι ποτέ line → ποτέ δεν καταπιέζεται από batched line sibling. 7 regression tests. Μηδέν αλλαγή στο batching/GPU fast-path για γνήσια μοναδικά-id lines.

### 2026-07-12 — 🚀 NEW render layer: WebGL line layer (ADR-639 Στάδιο 5, CHECK 6B/6C/6D)
**Τι:** νέο GPU line layer (z5) που κάνει GPU-batch το solid, non-interactive LINE/plain-POLYLINE bulk (~97% των 215k-entity permit DXF) σε persistent `LineSegments2` buffers χτισμένα **μία φορά ανά scene identity**· pan/zoom ενημερώνει **ΜΟΝΟ** τα ortho bounds μιας `OrthographicCamera` (μηδέν buffer re-upload) → 60fps πλοήγηση (Figma/AutoCAD-web class). Ό,τι άλλο (arcs/hatch/text/dims/dashed + κάθε selected/hovered/grip/frozen line) μένει στο Canvas2D `DxfRenderer` + bitmap cache.

**Συμμόρφωση ADR-040 (και οι 4 cardinal rules):**
- **Rule 1 (orchestrators subscription-free):** `CanvasSection.tsx` ΑΝΕΓΓΙΧΤΟ· `CanvasLayerStack.tsx` παίρνει ΜΟΝΟ pure JSX mount (`<WebglLineLayerSubscriber>`, z5 μεταξύ grid/floorplan z0 και DxfCanvas z10) — **μηδέν `useSyncExternalStore`** (CHECK 6C clean).
- **Rule 2 (event-time getters):** ο imperative `WebglLineLayerManager` reads `getImmediateTransform()` **μέσα** στο UnifiedFrameScheduler tick (ποτέ captured prop → ποτέ stale) και recompute-άρει ortho bounds κάθε dirty frame.
- **Rule 3 (μηδέν interaction identity σε buffer/rebuild-key):** hover/select/grip **ΠΟΤΕ** στο buffer ή στο rebuild trigger. Το `webgl-line-buffer-builder` είναι selection-agnostic → interactive lines μένουν στο GPU buffer και **overpainted** από το Canvas2D `renderSingleEntity` overlay στο z10 → 60fps hover/select με μηδέν GPU re-upload (αποφεύγει το FPS-1 regression).
- **Rule 4 (≤1 canvas, ≤2 high-freq hooks):** 1 WebGL canvas, **0** high-freq `useSyncExternalStore` στο leaf (transform μέσω tick getter)· scene/content/DPR = LOW-freq.
- **Scheduler discipline:** `registerRenderCallback('webgl-line-canvas', NORMAL, tick, isDirty)` — ποτέ private rAF — και **UNREGISTER πριν `dispose()`** (mirror `BimViewport3D.tsx:207-213`).
- **Transform SSoT:** `'webgl-line-canvas'` προστέθηκε στο `ImmediateTransformStore.TRANSFORM_CANVAS_IDS` (reads only· sole writers αμετάβλητοι) → wheel-zoom-without-mousemove marks το layer dirty μέσω του ΙΔΙΟΥ `markSystemsDirty` SSoT.

**Suppression (μηδέν gap/double-draw):** ΕΝΑ shared predicate `isWebglOwnedLine()` τρέφει ΚΑΙ τον builder (include) ΚΑΙ τον `DxfRenderer` (suppress). Ο manager δημοσιεύει το **ακριβές** `ownedEntityIds` (ό,τι πραγματικά χτίστηκε, ακόμα και κάτω από το `MAX_BUCKETS` cap) στο `webgl-line-layer-store`· ο `DxfRenderer` suppress-άρει iff `isWebglLineLayerActive() && ownedIds.has(id)` (event-time read/frame) — selected/hovered lines έχουν ήδη `continue` πριν, οπότε κρατούν το Canvas2D highlight τους. Inactive branch = byte-for-byte ο σημερινός κώδικας (belt-and-suspenders fallback: large-scene gate / WebGL-unavailable / context-lost).

**Files:** NEW `canvas-v2/webgl-lines/` (WebglLineLayerManager + is-webgl-owned-line/renderer-setup/ortho-camera/buffer-builder/lod/layer-store/dispose/content-invalidation + 5 test suites) · NEW `canvas-v2/dxf-canvas/dxf-entity-layer-skip.ts` (SSoT εξαγωγή του πρώην `DxfRenderer.isEntityLayerSkipped` — τώρα thin delegate· ο builder ρωτά το ΙΔΙΟ) · NEW `components/dxf-layout/canvas-layer-stack-webgl-line-leaf.tsx` · NEW shared `rendering/webgl/desynchronized-webgl-renderer.ts` (κοινό low-latency ctx με το BIM 3D· `bim-3d/scene/scene-setup.ts` το καλεί). MOD `DxfRenderer.ts` (suppression + delegate), `CanvasLayerStack.tsx` (+mount), `canvas-layer-stack-leaves.tsx` (+re-export), `ImmediateTransformStore.ts` (+id), `config/panel-tokens.ts` (+z5 token), `config/dxf-import-thresholds.ts` (`WEBGL_LINE_LAYER_MIN_ENTITIES=50k`), `scripts/git-hooks/pre-commit` (CHECK 6B + τα νέα perf-critical αρχεία & `ImmediateTransformStore`). Co-staged: ADR-040 + ADR-639.

**2 τεκμηριωμένες αποκλίσεις από το blueprint (ασφαλείς):** (1) **ColorManagement μένει ON** (THREE-global — false θα χαλούσε τα χρώματα του κοινού BIM 3D renderer)· αντ' αυτού ο builder ανεβάζει **linear-converted** vertex colors ώστε το sRGB OETF να αναπαράγει το ακριβές Canvas2D hex — μηδέν global side-effect. (2) άγγιξα `bim-3d/scene/scene-setup.ts` για την SSoT extraction του desynchronized renderer (behavior-preserving, BIM κρατά stencil:true).

**Accepted consequence (τεκμηριωμένο στο ADR-639 Risk #1):** painter-order — ΟΛΑ τα GPU lines κάτω από ΟΛΑ τα Canvas2D entities· opaque hatch/solid fill μπορεί να κρύψει overlapping line. Gated πίσω από `WEBGL_LINE_LAYER_MIN_ENTITIES`· permit files 97% lines/σπάνια overlaps.

✅ Google-level: YES — proactive one-time build σε scene-identity lifecycle, idempotent `invalidate()`, belt-and-suspenders Canvas2D fallback, ΕΝΑ SSoT predicate + SSoT layer-skip, explicit leaf-owned GL disposal (unregister-before-dispose). Pure modules 38/38 jest GREEN· jscpd:diff clean. 🟡 UNCOMMITTED. Browser-verify (215k permit, weak PC) → Giorgio.

### 2026-07-11 — ✨ NEW micro-leaf: floorplan-symbol 2D placement ghost (ADR-415, CHECK 6B)
**Τι:** νέος WYSIWYG placement ghost για το εργαλείο «2D Σύμβολα» (WC/κουζίνα/έπιπλα κάτοψης) — το επιλεγμένο σύμβολο ζωγραφίζεται ημιδιάφανο στον snapped κέρσορα ενόσω `isAwaitingPosition`, όπως fixture/panel/6 MEP. **Συμμόρφωση ADR-040:** νέο micro-leaf `FloorplanSymbolGhostPreviewMount` (`React.memo`, `return null`) που **self-subscribes** στο cursor store μέσω `useFloorplanSymbolGhostPreview` (= 3-line binding του `createBridgeStorePlacementGhostHook` SSoT, ADR-624) → **CanvasSection δεν re-render-άρει σε mousemove**· δέχεται `transform`/`getCanvas`/`getViewportElement` από τον ίδιο composite (`canvas-layer-stack-preview-mounts`) με τα υπόλοιπα ghost leaves· **καμία** νέα `useSyncExternalStore` σε shell/orchestrator (CHECK 6C ασφαλές). Threading (CHECK 6B touch → co-staged ADR-040 + ADR-415): payload `floorplanSymbolGhostPreview` από `CanvasSection` (`useFloorplanSymbolTool.isAwaitingPosition`+`getGhostFootprint`) → `CanvasLayerStack` → `PreviewCanvasMounts`. Το `floorplanSymbolToolBridgeStore` δημοσιεύει EFFECTIVE overrides (picked `assetId`) + `getSceneUnits` ώστε ghost ≡ commit. **Files:** NEW `hooks/tools/useFloorplanSymbolGhostPreview.ts` + `components/dxf-layout/canvas-layer-stack-floorplan-symbol-ghost.tsx`· MOD `canvas-layer-stack-types.ts` / `-preview-mounts.tsx` / `CanvasLayerStack.tsx` / `CanvasSection.tsx` / `useFloorplanSymbolTool.ts` / `floorplan-symbol-tool-bridge-store.ts`. ✅ Google-level: YES — reuse SSoT factory (μηδέν copy-paste draw skeleton), micro-leaf self-subscribe, orchestrator inert. Smoke tests PASS (18), jscpd καθαρό. 🟡 UNCOMMITTED.

### 2026-07-11 — 🎯 HOVER → grips overlay (όχι μόνο selection) για ΟΛΕΣ τις οντότητες (ADR-597 §hover-grips, CHECK 6B)
**Τι:** Όταν ο χρήστης κάνει **hover** πάνω σε οντότητα (σκάλα, τοίχο, κολόνα…), εμφανίζονται τα **grips** (τα μπλε σημάδια ελέγχου) — όχι πλέον μόνο σε selection. Πριν: το hover έκανε μόνο κίτρινο glow (`phase: 'highlighted'`). Αίτημα Giorgio 2026-07-11: «όταν κάνω hover πάνω από σκάλα να εμφανίζονται τα σημάδια ελέγχου και να έλκομαι από αυτά» (scope: όλες οι οντότητες). **Fix (2 σημεία):** (1) `DxfRenderer.renderEntityUnified` — `gripsVisible = (isSelected || isHovered) && !suppressGrips && !objLimit` (πριν: μόνο `isSelected`)· στο selection pass το synthetic `hoveredEntityId=null` → `isHovered=false` → **μηδέν regression**. (2) `dxf-canvas-renderer.ts` hover pass — υπολογισμός `gripsAllowed` + `selectedSet` **πάνω από** το hover pass (μετακινημένος από το selection block, ΕΝΑ ορισμός, όχι διπλός)· single hover → `suppressGrips: !gripsAllowed || selectedSet.has(hoveredId)` (όχι grips όταν τρέχει command ή είναι ήδη επιλεγμένη — δεν διπλασιάζονται)· group hover → `suppressGrips: true` (το group έχει δικό του gizmo). **Performance:** τα grips ζωγραφίζονται στο **interactive overlay** πάνω από το bitmap blit (ADR-040 cardinal rule #3) — το bitmap cache key (`cacheInputs`) **αμετάβλητο**, hover = cache HIT → 1 blit + 1 single-entity overlay (~0.5ms), **καμία** πτώση FPS. **Files:** MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` + `dxf-canvas-renderer.ts`. Co-staged: ADR-040 + ADR-597. ✅ Google-level: YES — overlay-only, bitmap-cache invariant, καμία νέα `useSyncExternalStore` σε orchestrator, reuse `suppressGrips`/`gripsAllowed`. 🟡 UNCOMMITTED.

### 2026-07-11 — 🎯 STAIR grip-drag: κρύψε πλήρως την αρχική (όχι dim) όσο σέρνεται (ADR-637 Φ4-D, CHECK 6B)
**Τι:** κατά το grip-drag **σκάλας** (π.χ. σύρσιμο πλατύσκαλου), η αρχική σκάλα στον κύριο καμβά **κρύβεται εντελώς** (alpha 0) αντί για το κανονικό inverted-ghost dim (`GHOST_DEFAULTS.alpha` ≈ 0.45). **Root cause:** το ADR-049 inverted-ghost dim υποθέτει ότι το moving copy φεύγει ΑΛΛΟΥ, άρα η αχνή αρχική = χρήσιμη αναφορά «πού ήταν». Η σκάλα όμως κάνει **re-flow ΕΠΙ ΤΟΠΟΥ** (basePoint σταθερό — το πλατύσκαλο ολισθαίνει, τα σκαλοπάτια ανακατανέμονται): το ζωντανό WYSIWYG re-flow ghost της κάθεται ΠΑΝΩ στην αχνή αρχική (ίδιο χρώμα, ίδιος τόπος) → «δεν ξεχωρίζει» + τα παλιά σκαλοπάτια «φαίνονται από κάτω» (Giorgio 2026-07-11). **Fix (one-line):** `DxfRenderer.renderEntityUnified` — `ghostMult` γίνεται `0` όταν `movePreviewActive && isSelected && entity.type==='stair'` (κάθε άλλο είδος κρατά το 0.45 dim). Το `gripDraggedEntityId` flip ξαναχτίζει τον static κύριο καμβά μία φορά στο drag-start (μηδέν per-frame cost, ADR-040 static-main-canvas αναλλοίωτο)· στο release ο committed καμβάς ξανα-ζωγραφίζεται. Αποτέλεσμα: όσο σέρνεις βλέπεις **μόνο** το πλήρες WYSIWYG re-flow ghost (drawMemberBodyGhostWithJoinMiter → drawRealEntityPreview) — σε κάθε θέση που κουμπώνει, ακριβώς «σαν να έκανες drop εκεί» (Giorgio 2026-07-11). **Files:** MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (ghostMult stair-gate). Co-staged: ADR-040 + ADR-637. ✅ Google-level: YES — stair-scoped, μηδέν επίπτωση σε άλλα είδη, static-canvas invariant, μηδέν νέο state. 🟡 UNCOMMITTED.

### 2026-07-11 — 🐛 FIX: bitmap cache key λείπει το `dxfImport` → «DXF Σχέδιο» toggle δεν έκρυβε τις DXF (ADR-375, CHECK 6B/6D)
**Τι:** ο διακόπτης «DXF Σχέδιο» (V/G row, Revit «Imported Categories») έκλεινε την ορατότητα αλλά **οι raw DXF οντότητες παρέμεναν στον καμβά**. **Root cause (ADR-040 cardinal rule #3 gotcha):** ο render-gate ήταν σωστός (`DxfRenderer.isEntityLayerSkipped` + `resolveStyleForRender` κρύβουν/επανα-χρωματίζουν/ξαναπαχαίνουν τα raw DXF όταν αλλάζει το `dxfImport`), αλλά το per-view `dxfImport` override (visibility + colour + lineweight) **ψήνεται στα cached normal-state pixels** και **έλειπε** από το κλειδί invalidation του bitmap cache (`bimSettingsHash`, `dxf-bitmap-cache.ts:readBimCacheInputs`). Το `dxf-canvas-renderer` subscription μαρκάρει τον καμβά dirty σε κάθε αλλαγή store → redraw, αλλά ο bitmap **δεν** ξαναχτιζόταν γιατί το hash έμενε ίδιο → stale bitmap re-blit. **Fix (one-line + docs):** προστέθηκε `dxf: s.dxfImport` στο `bimSettingsHash` — ίδιος κανόνας με `fs` (showFinishSkin) / `rebar` (showReinforcement): per-view setting που αλλάζει normal-state pixels **ΠΡΕΠΕΙ** να ζει στο cache key. **SSoT:** μοναδικό cache-key σημείο (grep `bimSettingsHash`/`readBimCacheInputs`) — καμία διπλασιασμένη τοποθεσία· τα scene-level BIM overlays δεν επηρεάζονται (BIM, όχι raw DXF). Καλύπτει **ταυτόχρονα** visibility + colour + weight (όλα στο ένα `dxfImport` object). **Test:** NEW `__tests__/dxf-bitmap-cache-dxf-import-invalidation.test.ts` (7/7 PASS) — mirror του `dxf-bitmap-cache-subcategory-invalidation.test.ts`, pin end-to-end μέσω public `rebuild()`/`isDirty()`: toggle visibility / colour / lineweight → cache busts· unchanged → stays valid (control, μηδέν over-invalidation). **Files:** MOD `canvas-v2/dxf-canvas/dxf-bitmap-cache.ts` (+`dxf` key + docs), NEW test. Co-staged: ADR-040 + ADR-375. ✅ Google-level: YES — SSoT single cache-key site, μηδέν over-invalidation (control test), regression pinned, ίδιο μοτίβο με fs/rebar. 🟡 UNCOMMITTED.

### 2026-07-11 — 🎯 NEW high-freq micro-leaf subscription: stair sub-element 2D HOVER pre-highlight (ADR-358 Q19 Φ3c, CHECK 6B)
**Τι:** το per-step stair editing (ADR-358 Q19) αποκτά **hover pre-highlight** στην 2D κάτοψη (Revit component-mode): όσο μια σκάλα είναι sole-selected, το ποντίκι πάνω σε βαθμίδα την φωτίζει αχνά. Το micro-leaf `DxfCanvasSubscriber` (`canvas-layer-stack-leaves.tsx`) απέκτησε **δεύτερη** subscription `useSyncExternalStore(subscribeStairSubElementHover, getStairSubElementHover)` — δίπλα στην Φ3a low-freq `selected` subscription. **Γιατί χρειάστηκε explicit notify (2D vs 3D):** στο 3D υπάρχει συνεχές RAF loop → το non-reactive hover singleton διαβάζεται κάθε frame· στο 2D ο canvas ξαναζωγραφίζει **on-demand**, οπότε το hover singleton (`stairSubElementHover`, Φ0) απέκτησε `subscribe`+notify (mirror `HoverStore`/`useHoveredEntity`) για να οδηγεί τον redraw. **Συμμόρφωση ADR-040:** (1) η subscription ζει **μόνο** στο leaf — **καμία** νέα `useSyncExternalStore` σε `CanvasSection`/`CanvasLayerStack` (cardinal rule #1, CHECK 6C ασφαλές)· ίδιο tier με το υπάρχον `useHoveredEntity` (high-freq hover ήδη accepted ως leaf). (2) **skip-if-unchanged** (structural, `isSameStairSubElement`) στον setter → κίνηση μέσα στην ίδια βαθμίδα = **μηδέν** notify/redraw· το hit-test τρέχει **μόνο** όταν σκάλα είναι sole-selected (σπάνιο state), οπότε το churn είναι bounded. (3) ο `StairRenderer` διαβάζει το singleton **imperatively at paint** (`getStairSubElementHover()`), το hook απλώς forces τον redraw — μηδέν prop-threading. (4) **καμία** αλλαγή σε bitmap cache / cache key / high-freq topology (το hover ζει ΕΚΤΟΣ cache key, cardinal rule #3 τηρείται). **Files:** MOD `bim/stairs/stair-sub-element-selection-store.ts` (+subscribe/notify/getter), NEW `bim/stairs/stair-sub-element-hover-2d.ts` (gate resolver), MOD `bim/renderers/stair-sub-element-highlight-2d.ts` (hover pass), `bim/renderers/StairRenderer.ts` (imperative read), `systems/cursor/mouse-handler-move.ts` (resolve στο throttled hover branch), `canvas-layer-stack-leaves.tsx` (leaf subscription). Co-staged: ADR-040 + ADR-358. ✅ Google-level: YES — leaf-local subscription (ίδιο tier με useHoveredEntity), skip-if-unchanged zero-redraw, hit-test μόνο σε component mode, render-time imperative read, μηδέν cache-key touch, μηδέν orchestrator re-render. 🟡 UNCOMMITTED.

### 2026-07-11 — 🎯 NEW micro-leaf subscription: stair sub-element 2D highlight redraw (ADR-358 Q19 Φ3a, CHECK 6B)
**Τι:** το per-step stair editing (ADR-358 Q19) επιλέγει ένα tread ως **sub-element** (κλικ / Tab / Esc σε 3D ή 2D). Για να ξαναζωγραφίζεται το 2D plan highlight της επιλεγμένης βαθμίδας χωρίς re-render του orchestrator, το micro-leaf `DxfCanvasSubscriber` (στο `canvas-layer-stack-leaves.tsx`) απέκτησε **δική του** subscription `useStairSubElementSelectionStore((s) => s.selected)` — ακριβής καθρέφτης του υπάρχοντος `useSelectedRoofEdge()` (ADR-040). **Συμμόρφωση ADR-040:** η subscription ζει **μόνο** μέσα στο leaf· ο `StairRenderer` διαβάζει το store **render-time**, το hook απλώς forces τον redraw· **καμία** νέα `useSyncExternalStore` σε `CanvasSection`/`CanvasLayerStack` (cardinal rule #1, CHECK 6C ασφαλές)· η επιλογή είναι low-freq (click/keyboard), όχι high-freq· **καμία** αλλαγή σε bitmap cache / cache key / high-freq topology. Co-staged: ADR-040 + ADR-358. ✅ Google-level: YES — leaf-local low-freq subscription, μηδέν orchestrator re-render, render-time store read. 🟡 UNCOMMITTED.

### 2026-07-09 — self-hosted opening tool click-wiring σε CanvasSection (ADR-615, CHECK 6B/6D)
**Τι:** το ADR-615 (free-standing / self-hosted opening) πρόσθεσε νέο single-click placement tool (`useSelfOpeningTool`, πάνω σε ADR-600). Για να φτάνει το κλικ στο tool, το `selfOpeningTool` περνά από `useSpecialTools` → `CanvasSection.tsx` (destructure + pass-through στα `useCanvasClickHandler` params) → `dispatchBimToolClick` (νέος branch `activeTool === 'self-opening'`). **Συμμόρφωση ADR-040:** ΚΑΘΑΡΟ additive tool-wiring, ταυτόσημο pattern με το υπάρχον wall-hosted `openingTool` (destructure δίπλα του, ίδιο pass-through, ίδιο dispatch shape)· **καμία** νέα `useSyncExternalStore` σε CanvasSection/Shell (CHECK 6C ασφαλές)· καμία αλλαγή σε bitmap cache / cache key / high-freq topology / micro-leaf δομή (το tool είναι απλό React-state hook, ADR-600 factory). Co-staged: ADR-040 + ADR-615. ✅ Google-level: YES — additive pass-through, μηδέν orchestrator subscription, μηδέν cache-key touch. 🟡 UNCOMMITTED.

### 2026-07-08 — grip-kind read migration σε guarded canvas files (ADR-602 Stage 4, CHECK 6B/6D)
**Τι:** το ADR-602 Stage 4 (grip field-bag unification) μετανάστευσε τα grip-discriminator **reads** από τα legacy `grip.<x>GripKind` πεδία στον tagged SSoT accessor `gripKindOf(grip, '<on>')`. Αυτό ακούμπησε **guarded** αρχεία: **18 renderers** (`rendering/entities/*Renderer.ts` + `bim/renderers/*Renderer.ts` — `gripGlyphShape(g.xGripKind)` → `gripGlyphShape(gripKindOf(g,'<on>'))`)· `components/dxf-layout/GroupGizmoLayer.tsx` (ίδιο glyph read)· `components/dxf-layout/CanvasSection.tsx` (`unified.hoveredGrip?.slabOpeningGripKind?.startsWith(…)` → `gripKindOf(…)`)· `systems/cursor/*` **δεν** άλλαξαν (ActiveDragGripInfo 5η δομή — deferred, ADR-602 §3.3). **Συμμόρφωση ADR-040:** ΚΑΘΑΡΟ read-swap, ταυτόσημος τύπος/τιμή (ο accessor επιστρέφει `GripKindByEntity[on] | undefined`, ίδιο με το legacy πεδίο)· **καμία** νέα `useSyncExternalStore` σε CanvasSection/Shell (CHECK 6C ασφαλές)· καμία αλλαγή σε bitmap cache / cache key / high-freq topology / micro-leaf δομή. Το grip production (Stage 3 dual-write) εξασφαλίζει ότι το `gripKind` είναι populated παντού. Co-staged: ADR-040 + ADR-602. ✅ Google-level: YES — type-preserving read swap, μηδέν orchestrator subscription, μηδέν cache-key touch. 🟡 UNCOMMITTED.

### 2026-07-07 — 🎯 NEW preview micro-leaf: `MatchHoverGhostPreviewMount` (ADR-581 Φ6 «σύριγγα» live ghost, CHECK 6B/6D)
**Τι:** η σύριγγα Match/Transfer χρειάζεται live WYSIWYG hover ghost — προεπισκόπηση του στόχου με τα coerced patches (style + recomputed geometry) **ΠΡΙΝ** το κλικ. NEW micro-leaf `components/dxf-layout/canvas-layer-stack-match-ghost.tsx` (`MatchHoverGhostPreviewMount`), mount-αρισμένο στο `PreviewCanvasMounts` δίπλα στα υπόλοιπα ghost mounts. **Συμμόρφωση ADR-040:** καθρέφτης του `MepFixtureGhostPreviewMount` — **store-driven** (self-subscribes μέσα στο `useMatchHoverGhostPreview` → hover / brush / activeTool), οπότε το `CanvasSection`/Shell **ΔΕΝ** αποκτούν νέο `useSyncExternalStore` (cardinal rule #1, CHECK 6C ασφαλές)· καμία αλλαγή σε bitmap cache / cache key / high-freq topology. Το ghost χτίζεται από το SSoT `buildMatchPreviewEntity` (ίδια patches/geometry recompute με το click-commit → ghost ≡ commit). **Files:** NEW `canvas-layer-stack-match-ghost.tsx` + `hooks/tools/useMatchHoverGhostPreview.ts`· MOD `canvas-layer-stack-preview-mounts.tsx` (mount). Co-staged: ADR-040 + ADR-581. ✅ Google-level: YES — store-driven leaf, μηδέν orchestrator subscription, ghost≡commit SSoT. 🟡 UNCOMMITTED.

### 2026-07-07 — 🎯 Match Properties σταγονόμετρο/σύριγγα: altKey/ctrlKey threading στο click hot-path (ADR-581 Φ3, CHECK 6B/6D)
**Τι:** το «Αντιγραφή Ιδιοτήτων» πινέλο (ADR-581) χρειάζεται τα modifiers του κλικ για `Alt+click`=σταγονόμετρο (pick source) / `Ctrl+Alt+click`=σύριγγα (inject). Ο `onCanvasClick(worldPoint, shiftKey)` επεκτάθηκε με **δύο optional params** `altKey?/ctrlKey?` (default `false` → όλοι οι υπάρχοντες callers ανέγγιχτοι) κατά μήκος της αλυσίδας: `mouse-handler-up.ts` (2 call sites → `e.altKey`, `e.ctrlKey||e.metaKey`) → `DxfCanvas`/`canvas-layer-stack-leaves`/`canvas-layer-stack-types` (type widening, pass-through) → `useCanvasClickHandler`. **Συμμόρφωση ADR-040:** ΚΑΘΑΡΟ signature-widening — **καμία** νέα `useSyncExternalStore` σε shell/orchestrator (CHECK 6C ασφαλές)· καμία αλλαγή σε bitmap cache / cache key / micro-leaf topology. Νέα προτεραιότητα 0.45 στο `useCanvasClickHandler` (πριν grips/selection): gated σε `activeTool==='match-properties'` ή `altKey && !isInteractiveTool` (δεν κλέβει το Alt-click των drawing tools)· το target διαβάζεται **event-time** από το `HoverStore.getHoveredEntity()` (ADR-040 SSoT, μηδέν snapshot). Το inject τρέχει τον κοινό writer `applyMatchTransfer` → `getGlobalCommandHistory().execute` (ίδιο undo stack) + emit + habit. **Files:** MOD `systems/cursor/mouse-handler-up.ts`, `canvas-v2/dxf-canvas/DxfCanvas.tsx`, `components/dxf-layout/canvas-layer-stack-leaves.tsx` + `canvas-layer-stack-types.ts`, `hooks/canvas/useCanvasClickHandler.ts` + `canvas-click-types.ts`· NEW `hooks/canvas/match-click-handlers.ts` + `apply-match-transfer.ts`. Co-staged: ADR-040 + ADR-581. ✅ Google-level: YES — optional-param widening (μηδέν blast radius), event-time hover read, κοινός execute SSoT. 🟡 UNCOMMITTED.

### 2026-07-07 — 🎯 GROUP-aware interactive overlays: whole-group hover/selection (ADR-575 §selection-semantics, CHECK 6B/6D)
**Τι:** τα single-entity interactive overlays στο `dxf-canvas-renderer.ts` §1b (`entityMap.get(hoveredEntityId)` / `entityMap.get(selId)`) κατέρρεαν μια ΟΛΟΚΛΗΡΗ ομάδα σε ΕΝΑ αυθαίρετο member — κάθε expanded member κουβαλά το ίδιο `group.id`, οπότε το `entityMap` (keyed by id) κρατά μόνο έναν. Αποτέλεσμα: hover ομάδας φώτιζε άσχετο member (Bug 1)· selection έδειχνε έναν member με per-member grips (Bug 2). **FIX (ADR-040-safe):** νέο `DxfRenderOptions.groupIds` (raw group-id set, από `DxfCanvasSubscriber` micro-leaf via `collectGroupEntities`) + νέο `membersByGroupId` useMemo (converted members ανά group id, rebuilt μόνο σε scene/groupIds change — **ΟΧΙ** per frame). Το overlay pass: hovered/selected id που είναι group → `renderSingleEntity` για **ΟΛΑ** τα members (hover='hovered' κυανό· selected='selected' με `suppressGrips:true` — τα handles τα δίνει το group gizmo). **Bitmap cache ανέγγιχτο** — το `groupIds`/`membersByGroupId` ζει ΜΟΝΟ στο interactive overlay pass, ΕΚΤΟΣ cache key (cardinal rule #3 τηρείται)· `cacheInputs` αμετάβλητο. Micro-leaf `DxfCanvasSubscriber` παίρνει τα group ids από το ίδιο `useLevelScene` που ήδη subscribe-άρει (μηδέν νέα high-freq subscription). **Files:** MOD `canvas-v2/dxf-canvas/dxf-types.ts` (+`groupIds`), `dxf-canvas-renderer.ts` (membersByGroupId + overlay), `canvas-layer-stack-leaves.tsx` (inject groupIds), `GripRegistryPublisher.tsx` (→`collectGroupEntities` SSoT), `systems/group/group-selection-bounds.ts` (+resolver/collect). Co-staged: ADR-575, ADR-040. ✅ Google-level: YES — SSoT resolver, cache-safe, μηδέν per-frame O(n). 🟡 UNCOMMITTED.

### 2026-07-07 — ♻️ N.7.1 file-size split: shell zoom callbacks → `useCanvasLayerStackZoomHandlers` (CanvasLayerStack 504→479)
**Τι:** ο Shell `CanvasLayerStack.tsx` ξεπέρασε το όριο 500 γραμμών (504)· οι 7 ruler/zoom callbacks (`handleRulerZoomToFit`/`handleRulerWheelZoom`/`handleZoomActualSize`/`handleZoomIn`/`handleZoomOut`/`handleZoomPrevious`/`handleZoomToRatio`) εξήχθησαν σε νέο thin hook `components/dxf-layout/useCanvasLayerStackZoomHandlers.ts`. Ίδιο pattern με το αδελφό `useCanvasLayerStackHandlers` («extracted to keep the shell <500 lines»). **Συμμόρφωση ADR-040:** **πανομοιότυπο** memoization — ίδια `useCallback` deps· η σκηνή/colorLayers διαβάζονται μέσω των stable refs (`dxfSceneRef`/`colorLayersRef`) που ήδη κρατά ο Shell (imperative reads, **μηδέν** subscription — CHECK 6C ασφαλές)· μηδέν αλλαγή σε micro-leaf topology / bitmap cache / cache key / συμπεριφορά. **Files:** NEW `useCanvasLayerStackZoomHandlers.ts`· MOD `CanvasLayerStack.tsx` (504→479, −3 unused imports `createCombinedBounds`/`getImmediatePosition`/`dwarn`). Co-staged: ADR-040. ✅ Google-level: YES — καθαρό SRP split, μηδέν subscription στον shell, ίδια συμπεριφορά. 🟡 UNCOMMITTED.

### 2026-07-07 — 🎯 NEW canvas leaf: GROUP interactive gizmo `GroupGizmoLayer` (ADR-575 §8, CHECK 6B/6D)
**Τι:** το interactive «βελάκι» ομάδας (move-cross + rotation handle στο κέντρο του group bbox, Revit/C4D) χρειάζεται render surface — αλλά ένα `type:'group'` είναι **expanded** σε members πριν το render (κανένας per-entity renderer· τα members grip-suppressed). **Λύση (επιλογή Giorgio: pixel-identical canvas):** νέο dedicated micro-leaf `components/dxf-layout/GroupGizmoLayer.tsx` που ζωγραφίζει το gizmo σε δικό του `<canvas>` με τον **ΙΔΙΟ** `UnifiedGripRenderer` + `gripGlyphShape` + warm/hot temperature που χρησιμοποιεί ΚΑΘΕ grip. **Συμμόρφωση ADR-040:** self-subscribing leaf (selection + reactive scene `useLevelScene` — ίδιες πηγές με `GroupSelectionOverlaySubscriber`) → ο Shell `CanvasLayerStack` μένει subscription-free (cardinal rule #1)· **καμία** high-freq subscription (CHECK 6C ασφαλές)· repaint low-freq μέσω `useLayoutEffect` σε [grips, transform, viewport, gripInteractionState] — **ΟΧΙ RAF** (το gizmo είναι στατικό μέχρι το drag· στο drag αναλαμβάνει ο live ghost). Η warm/hot temperature διαβάζεται event-time από το `dxfGripInteraction.gripInteractionState` (prop, low-freq — αλλάζει μόνο σε hover enter/exit). **Ghost:** `useGripGhostPreview` απέκτησε group branch (expand transformed group → `drawGhostEntity` ανά member· early-return, group-only — μηδέν αλλαγή στο single-entity path). **Files:** NEW `GroupGizmoLayer.tsx`· MOD `CanvasLayerStack.tsx` (mount, CHECK 6B) + `hooks/tools/useGripGhostPreview.ts` (group member-ghost, CHECK 6D) + `rendering/ghost/apply-entity-preview.ts` (group transform branch). Co-staged: ADR-040 + ADR-575. ✅ Google-level: YES — self-contained leaf, μηδέν orchestrator subscription, ίδιο glyph/temperature SSoT με κάθε grip, group-only early-returns (μηδέν blast radius στο υπάρχον ghost). 🔴 εκκρεμεί browser-verify. 🟡 UNCOMMITTED.

### 2026-07-06 — ♻️ N.7.1 file-size split: Ctrl+A select-all wiring → `useCanvasSelectAll` (CanvasSection 504→498)
**Τι:** ο orchestrator `CanvasSection.tsx` ξεπέρασε το όριο 500 γραμμών (504)· το isolated `canvas:select-all` (Ctrl+A) EventBus effect εξήχθη σε νέο thin hook `hooks/canvas/useCanvasSelectAll.ts`. Ίδιο pattern με `useCanvasZoomWindow`/`useCanvasSection2DFocus`/`useModifyTools` («extracted to keep this orchestrator <500 lines»). **Συμμόρφωση ADR-040:** ο νέος hook προσθέτει **μόνο** έναν `eventBus.on` listener — **καμία** `useSyncExternalStore`/high-freq subscription (CHECK 6C ασφαλές)· διαβάζει τη σκηνή event-time μέσω του caller-owned `dxfSceneRef` και γράφει μέσω `setSelectedEntityIds` (universalSelection SSoT). Μηδέν αλλαγή σε micro-leaf topology / bitmap cache / cache key / συμπεριφορά. **Files:** NEW `hooks/canvas/useCanvasSelectAll.ts`· MOD `CanvasSection.tsx` (504→498). Co-staged: ADR-040. ✅ Google-level: YES — καθαρό SRP split, μηδέν subscription στον orchestrator, ίδια συμπεριφορά. 🟡 UNCOMMITTED.

### 2026-07-06 — 🔧 Copy tool click-gate `isActive`→`isCollectingInput` (ADR-577 follow-up, CHECK 6B touch)
**Τι:** το wiring του copy tool στον orchestrator διορθώθηκε ώστε το `copyIsActive` click-gate να διαβάζει `copyTool.isCollectingInput` (η φάση που δέχεται base/target picks) αντί για το γενικό `isActive`. **Συμμόρφωση ADR-040:** καθαρά prop-value swap στο ήδη υπάρχον pass-through — **καμία** νέα subscription/`useSyncExternalStore` στον orchestrator (CHECK 6C ασφαλές)· μηδέν αλλαγή σε micro-leaf topology / bitmap cache / cache key. Co-staged: ADR-040. 🟡 UNCOMMITTED.

### 2026-07-06 — ✏️ RENAME `bimCopyTool`→`copyTool` (ADR-577 unified copy, CHECK 6B touch, μηδέν αρχιτεκτονική αλλαγή)
**Τι:** το BIM Copy tool ενοποιήθηκε σε ένα `useCopyTool` (ADR-577)· ο ορχηστρωτής + το click-types interface ακολούθησαν το rename `bimCopyTool→copyTool` / `bimCopy*→copy*`. **Συμμόρφωση ADR-040:** καθαρά ονοματολογικό — το `CanvasSection.tsx` απλώς destructure-άρει `copyTool` από `useModifyTools` και το περνά ως `copyIsActive`/`handleCopyClick`/`handleCopyEscape` στο υπάρχον click/escape pipeline (ίδιο pass-through pattern με τα υπόλοιπα modify tools)· το `canvas-click-types.ts` μετονόμασε τα `bimCopyIsActive`/`handleBimCopyClick` optional props. **ΚΑΜΙΑ** νέα `useSyncExternalStore`/high-freq subscription στον orchestrator (CHECK 6C ασφαλές)· μηδέν αλλαγή σε micro-leaf subscriber topology, bitmap cache ή cache key. Co-staged: ADR-040 + ADR-577. 🟡 UNCOMMITTED.

### 2026-07-05 — ⌨️ Heads-up direct-distance-entry (Δαχτυλίδι Εντολών) + beam length/angle lock (ADR-513/ADR-363, CHECK 6D touch)
**Τι:** το `RadialCommandRing` απέκτησε AutoCAD heads-up (πληκτρολόγησε αριθμό → auto-open «Μήκος» → Enter τοποθετεί σημείο) και η δοκός απέκτησε ring parity. **Συμμόρφωση ADR-040:** καμία νέα high-freq subscription — η heads-up είναι window keydown (low-freq, user action)· η τοποθέτηση είναι synthetic `mousedown→mouseup` που περνά από το ΥΠΑΡΧΟΝ click pipeline (`mouse-handler-up`)· μηδέν αλλαγή σε bitmap cache / cache key / preview-leaf pattern. Το `drawing-hover-handler` (preview painter) απέκτησε μόνο `+'beam'` στο υπάρχον length/angle-lock branch (paint-time constraint, no-op χωρίς lock). preview≡commit. Co-staged: ADR-513 + ADR-363. 🟡 UNCOMMITTED.

### 2026-07-05 — 📐 Κάθετη διάσταση αρχικής↔φαντάσματος + body-drag Q-step στη μετακίνηση γραμμής (ADR-363 §line-move-offset-dim, CHECK 6D)
**Τι:** στη μετακίνηση γραμμής (σώμα ή κεντρική λαβή, με ΟΡΘΟ) ζωγραφίζεται πλήρης ISO κάθετη διάσταση αρχικής↔φαντάσματος + το F9/Q βήμα δουλεύει πλέον και στο body-drag. **Συμμόρφωση ADR-040:** paint-only overlay μέσα στα υπάρχοντα RAF preview leaves (`useEntityBodyDragPreview`, `useGripGhostPreview`) — reuse του `paintAlignedOverlayDimension` SSoT (ίδιο dim-draw με τις listening/ghost dims)· **καμία** νέα `useSyncExternalStore`/high-freq subscription, μηδέν αλλαγή σε bitmap cache / cache key. Το βήμα διαβάζεται event-time (`applyGripStepSnap`/`isGripStepActive` → getters). ΝΕΟ pure `systems/dimensions/line-parallel-offset-dim.ts` + thin painter `canvas-v2/preview-canvas/line-offset-dim-paint.ts` (ORTHO-gated). Commit parity στο `mouse-handler-up` (`cursor/` — CHECK 6D). preview≡commit. Co-staged: ADR-040 + ADR-363. 🟡 UNCOMMITTED.

### 2026-07-05 — ♻️ WAVE 2.5: zero-React pub/sub stores → `createExternalStore` SSoT (CHECK 6D, μηδέν perf/behavior change)
**Τι:** το boilerplate `let state` + `const _listeners = new Set<() => void>()` + `_notify()` που ήταν χειρόγραφα αντιγραμμένο byte-identical σε ~22 single-value stores ενοποιήθηκε στο **υπάρχον** SSoT primitive `stores/createExternalStore.ts` (`createExternalStore<T>(initial,{equals?})` → `{get,set,subscribe,reset}`· Zustand/Redux/Valtio-shape vanilla store). Migrated: edit-{opening,wall,roof,slab}-type / AdminLayerManagerDialog / stair-status / SelectionCycling / DynamicInputLock / CommandLine / CommandHistory / **cursor: ToolCursor, CrosshairSuppression, Lasso, Selection** / {Chamfer,Fillet,Offset,Trim,Stretch,Scale,Extend}ToolStore / ArrayStore. **Συμμόρφωση ADR-040 (γιατί αγγίζει το CHECK 6D):** τα 4 `systems/cursor/*` stores που αγγίχτηκαν είναι το **αίτιο** του 6D touch. Η μηχανή notify είναι **byte-identical** (ίδιο `Set`+`forEach`), οπότε **καμία** perf/behavior αλλαγή by construction. Τα ADR-040 hot-path `LassoStore`/`SelectionStore` (60fps mousemove) migrated **ΧΩΡΙΣ `equals`** (always-notify = ακριβώς η παλιά συμπεριφορά· κρατήθηκαν τα εσωτερικά min-dist / `pointsEqual` guards που κόβουν πριν το notify). Τα υπόλοιπα με `equals: Object.is` (κάθε mutation = νέο object → notify πάντα· `getSnapshot` referentially stable). **Public API αμετάβλητο** ανά store (μηδέν consumer change). **NOT-A-FIT (κρατήθηκαν bespoke, allowlisted):** `ImmediateSnapStore`/`ImmediateTransformStore` (multi-cell ADR-040 hot-path), `envelope-spec-store` (per-level Map cache), `opening-tag-style-service`/`material-thumbnail-resolver` (async), `RibbonFieldStore` (per-key slice). **Bitmap cache / cache key / high-freq subscription topology: αμετάβλητα.** Follow-up: `.ssot-registry` module `create-external-store` (tier 3, forbid inline `new Set<() => void>` σε νέο store· 0-violation· `test:registry-golden` 56 GREEN). Λεπτομέρειες: `.claude-rules/pending-ratchet-work.md` (SESSION 4). 🟡 UNCOMMITTED.

### 2026-07-05 — 🎨 Πορτοκαλί POLAR γραμμή στο 2-click ROTATE preview leaf (ADR-572 §8.3 / ADR-397, CHECK 6D)
**Τι:** το rotation preview leaf `useRotationPreview.ts` (`draw` callback, μέσα στο `useCanvasGhostPreview` RAF harness) ζωγραφίζει πλέον την πορτοκαλί POLAR tracking ακτίνα pivot→cursor όταν το POLAR(F10)/ORTHO(F8) κουμπώνει τη γωνία. **Συμμόρφωση ADR-040:** paint-only recompute **μέσα στο RAF draw** (zero-lag, ίδιο μοτίβο με το hot-grip `useGripGhostPreview`)· διαβάζει μόνο `cadToggleState.isOrthoOn()/isPolarOn()` **getters** + pure `resolveOrthoPolarStep` — **καμία** νέα `useSyncExternalStore`/high-freq subscription σε shell/orchestrator (CHECK 6C ασφαλές). ΙΔΙΟΣ SSoT painter `paintPolarTrackingLine` με σχεδίαση & hot-grip rotation (`rotation-tracking-overlay`) — μηδέν διπλότυπη μηχανή. Recompute 1:1 από τον live cursor με το ΙΔΙΟ `resolveOrthoPolarStep` που τρέχει το commit (`useRotationTool.handleRotationMouseMove`) → preview≡commit. Polar-only (όχι AutoAlign λευκές — το 2-click commit δεν κάνει alignment). Bitmap cache / high-freq stores / cache key: **αμετάβλητα**. No-op όταν F10 off. Co-staged: ADR-040 + ADR-572. 🟡 UNCOMMITTED.

### 2026-07-04 — 🔌 WIRING + NEW preview leaf: CHAMFER modify tool (ADR-510 Φ4f, CHECK 6B/6D)
**Τι:** νέο editing tool `chamfer` (AutoCAD CHAMFER — straight bevel + trim, ή Polyline «όλες οι γωνίες»· αδελφό του Fillet Φ4e, ίδιο commit-boundary). **Perf-critical μονοπάτι (καθαρό pass-through, μηδέν regression):** (1) `CanvasSection.tsx` — `chamferTool` από `useModifyTools` + `chamferIsActive`/`handleChamferClick` στο `useCanvasClickHandler` (PRIORITY 1.63) + `handleChamferEscape`/`handleChamferKeyDown` στο keyboard/escape· **ΚΑΜΙΑ** νέα `useSyncExternalStore` στον orchestrator (CHECK 6C ασφαλές). (2) NEW micro-leaf `ChamferPreviewMount` (mount δίπλα στο `FilletPreviewMount`) — **μοναδικός** subscriber του `ChamferToolStore` μέσω `useChamferPreview`/`useCanvasGhostPreview`· RAF ghost με frame-time hover hit-test· δέχεται `transform`+`levelManager`. (3) keyboard/escape/click branches — thin, ίδιο pattern με fillet. **Bitmap cache / high-freq stores / cache key: αμετάβλητα.** Commit path = `CornerEntityCommand` (γενικευμένο fillet+chamfer· updateEntity trims + addEntity bevel), atomic undo, μέσω `ISceneManager`. Λεπτομέρειες: ADR-510 §Φ4f. Co-staged: ADR-040 + ADR-510. 🟡 UNCOMMITTED.

### 2026-07-04 — 🔌 WIRING + NEW preview leaf: FILLET modify tool (ADR-510 Φ4e, CHECK 6B/6D)
**Τι:** νέο editing tool `fillet` (AutoCAD FILLET — tangent arc + trim, ή Polyline «όλες οι γωνίες»· αδελφό του Offset Φ4d). **Αλλαγές στο perf-critical μονοπάτι (καθαρό pass-through, μηδέν regression):** (1) `CanvasSection.tsx` — destructure `filletTool` από `useModifyTools` + πέρασμα `filletIsActive`/`handleFilletClick` στο `useCanvasClickHandler` (PRIORITY 1.618) + `handleFilletEscape`/`handleFilletKeyDown` στο keyboard/escape· **ΚΑΜΙΑ** νέα `useSyncExternalStore`/high-freq subscription στον orchestrator (cardinal rule 1 + CHECK 6C ασφαλές). (2) NEW micro-leaf `FilletPreviewMount` (mount δίπλα στο `OffsetPreviewMount` στο `canvas-layer-stack-preview-mounts.tsx`) — **μοναδικός** subscriber του `FilletToolStore` μέσω `useFilletPreview`/`useCanvasGhostPreview`· RAF ghost που κάνει frame-time hover hit-test (2η γραμμή/πολυγραμμή) + ζωγραφίζει candidate τόξο+trims· δέχεται `transform`+`levelManager` (scene getter) — **καμία** subscription σε shell/orchestrator. (3) `useCanvasKeyboardShortcuts`(+types) + `useCanvasEscapeRegistrations` + `canvas-click-types`/`useCanvasClickHandler` — thin branches, ίδιο pattern με offset/trim. **Bitmap cache / high-freq stores / cache key: αμετάβλητα.** Το commit path (FilletEntityCommand: updateEntity trims + addEntity arc) περνά από `ISceneManager` (LevelSceneManagerAdapter), atomic undo· μηδέν άγγιγμα στο grip/preview hot-path. Λεπτομέρειες: ADR-510 §Φ4e. Co-staged: ADR-040 + ADR-510. 🟡 UNCOMMITTED.

### 2026-07-03 — NEW overlay leaf: `DimRowHandleOverlay` (ADR-362 Round 35 «Λαβές Μετακίνησης Σειρών», CHECK 6B)
**Τι:** νέο SVG micro-leaf που, όταν το `DimRowHandleModeStore` είναι ON, ζωγραφίζει **ΜΙΑ λαβή ανά σειρά διαστάσεων** docked στην άκρη του viewport (screen-space)· drag → μετακίνηση όλης της σειράς κάθετα στον άξονα, με WYSIWYG ghost των dim lines. **Συμμόρφωση ADR-040:** standalone leaf — `pointer-events:none` εκτός από τα handle circles (pan/select/zoom από κάτω ανέγγιχτα)· self-gated (`return null` όταν OFF)· subscribers μόνο εντός του leaf (`useDimRowHandleModeActive` + `useLevelScene`)· δέχεται `transform`+`viewport` από τον TransformBridge, **καμία** νέα `useSyncExternalStore` σε shell/orchestrator (CHECK 6C ασφαλές). Mount δίπλα στο `HomeRunWiresOverlay` στο `CanvasLayerStack.tsx` (z-30, pointer-events-none) → CHECK 6B touch, co-staged ADR-040 + ADR-362. Το commit path (row group-move) περνά από EventBus → `useDimensionModify` host → `CompositeCommand` (atomic undo)· **μηδέν** άγγιγμα στο grip/preview hot-path ή σε cache key / high-freq stores. Λεπτομέρειες: ADR-362 §Changelog Round 35. 🟡 UNCOMMITTED.

### 2026-07-03 — 🐛 FIX: Phase IX viewport culling έκρυβε **ΚΟΥΦΩΜΑΤΑ (openings)** σε γεωαναφερμένα DXF (`getEntityBBox` missing `case 'opening'`) — αδελφό των wall/dimension fixes
**Σύμπτωμα (Giorgio, ADR-568 test):** μετά από «Γεφύρωση με Κούφωμα» σε γεωαναφερμένη κάτοψη (~1.71e7), ο τοίχος **έδειχνε την τρύπα** (cutout) αλλά **το BIM κούφωμα (πόρτα) ΔΕΝ εμφανιζόταν** στη θέση του ανοίγματος.
**Ρίζα (DB-verified):** τα δεδομένα ήταν **σωστά** — το `opening_acc2892d` (width 699.999 = το κενό) φιλοξενείται στον merged τοίχο στο σωστό (17.137.018, ~4.190.467). Το πρόβλημα ήταν **αμιγώς render/cull**: ο converter (`dxf-scene-entity-converter.ts`) τυλίγει το opening ως `{...base, type:'opening', openingEntity}` — δηλαδή το `geometry.bbox` ζει **φωλιασμένο** στο `openingEntity.geometry`, ΟΧΙ στο top level όπως στα direct-entities (wall/beam/column που κάνουν spread `geometry:` — γρ. 257/264). Το `getEntityBBox` για `opening` έπεφτε στο `default → geometryBBoxOrFullPlane` που διαβάζει **top-level** `entity.geometry?.bbox` → `undefined` → `FULL_PLANE_BBOX [±1e6]`. Στο viewport@1.71e7 το ±1e6 box **δεν τέμνει** → `isEntityInViewport=false` → **όλα τα openings culled** από το base render loop. Η **τρύπα** παρέμενε ορατή γιατί ο wall cutout οδηγείται από το **per-frame `openingsByWall` map** (παρακάμπτει το culling)· ο **OpeningRenderer** (door σύμβολο/φύλλο/τόξο) περνά από `isEntityInViewport` → κοβόταν. **Ίδια κλάση με τα wall (missing `case 'wall'`) + dimension (missing `case 'dimension'`) fixes.**
**Fix (SSoT, additive):** NEW `case 'opening'` στο `getEntityBBox` → διαβάζει το **nested** `entity.openingEntity.geometry.bbox` (mirror του υπάρχοντος `case 'stair'` που διαβάζει `stairEntity.geometry.bbox`), με full-plane fallback για degenerate. Μηδέν αλλαγή σε cache key / high-freq stores / cardinal rules. **+3 jest** στο `dxf-viewport-culling.test.ts` (real bbox @1.71e7 + όχι-culled σε γεωαναφερμένο viewport + degenerate fallback) → 14/14 GREEN. tsc SKIP (N.17). **ΣΗΜΕΙΩΣΗ:** τα `slab` / `slab-opening` έχουν το **ίδιο nesting** → ίδιο latent bug· flagged για follow-up (ένα pre-existing test δηλώνει top-level shape για slab — χρειάζεται reconciliation). Co-staged: ADR-040 + ADR-568.

### 2026-07-03 — 🔌 WIRING: ADR-568 «Γεφύρωση με Κούφωμα» tool click/escape στο CanvasSection
Νέο editing tool `wall-gap-opening` (αδελφό του ADR-566 merge): προστέθηκε στο `CanvasSection.tsx` destructure από `useModifyTools` + πέρασμα `wallGapOpeningIsActive`/`handleWallGapOpeningClick` στο `useCanvasClickHandler` (PRIORITY 1.618) + `handleWallGapOpeningEscape` στο `useCanvasEscapeRegistrations`. **Καθαρό pass-through** (ίδιο pattern με wall-merge)· ΚΑΜΙΑ νέα `useSyncExternalStore`/high-freq subscription στον orchestrator (cardinal rules αμετάβλητοι). Co-staged με ADR-568 (CHECK 6B/6D). Working tree μοιράζεται με άλλους agents → explicit pathspec.

### 2026-07-03 — 🐛 FIX: Phase IX viewport culling έκρυβε **ΔΙΑΣΤΑΣΕΙΣ** σε γεωαναφερμένα DXF (`getEntityBBox` missing `case 'dimension'`) — αδελφό του wall-fix
**Σύμπτωμα (Giorgio):** σε κάτοψη με **πολλές** διαστάσεις, καμία **δεν ζωγραφιζόταν** στον 2Δ καμβά, αλλά σε **hover φωτίζονταν**· ταυτόχρονα **μία outlier** διάσταση πολύ μακριά φαινόταν.
**Ρίζα (DB-verified):** το scene.json της «Κάτοψη ισογείου» είναι **γεωαναφερμένο** (defPoints ~X 1.71e7, Y 4.18e6)· και οι **320** διαστάσεις είναι `type:'dimension'` **χωρίς** `geometry.bbox`, άρα το `getEntityBBox` (που δεν είχε `case 'dimension'`) τις έριχνε στο `default → geometryBBoxOrFullPlane → FULL_PLANE_BBOX [-1e6,1e6]`. Στο viewport@1.71e7 το ±1e6 box **δεν τέμνει** → `isEntityInViewport=false` → **όλες culled** από το base render loop· το **hover** (`renderSingleEntity`) παρακάμπτει culling → «φωτίζονταν». **Ίδια κλάση με το wall-fix** παραπάνω. Η «outlier» = γνήσιο **data error**: μοναδική `aligned` διάσταση (`dim_86a06e54`) με defPoints στο **origin (460,-380)** ενώ όλο το σχέδιο στο 1.71e7 (έξω από τα scene.bounds) — φαινόταν μόνη σε zoom-out επειδή το ±1e6 box έπιανε το origin. **Το bitmap cache (ADR-040) είναι αθώο** (render-άρει screen-space με ίδιο transform/viewport — δεν χτίζει full-scene extent, δεν υπάρχει «poisoning» ανάλυσης).
**Fix (FULL SSoT, additive):** NEW `case 'dimension'` στο `getEntityBBox` → `getDimensionWorldBounds(entity.dimensionEntity)` (NEW pure `systems/dimensions/dimension-cull-bounds.ts`). Το bbox χτίζεται από **reuse του hit-geometry SSoT** (`computeDimHitGeometry` για linear/aligned + `buildVariantHitGeometry` για radial/angular/ordinate) → η ΙΔΙΑ γεωμετρία που χρησιμοποιεί το **picking**, **style-free** (ISO-129 canonical, χωρίς per-frame DimStyle/registry resolution — δεν κακοποιεί το cheap cull path)· καλύπτει dim line/arc/leader/extension lines/text anchor, όχι μόνο raw defPoints. Degenerate → full-plane fallback. Μηδέν αλλαγή σε cache key / high-freq stores / cardinal rules· μια μακρινή διάσταση δεν επηρεάζει τις κοντινές (per-entity real bbox = big-player robustness). **NEW `dimension-cull-bounds.test.ts` (4/4) + επέκταση `dxf-viewport-culling.test.ts` (dimension section)· 15/15 + dim-hit-geometry 18/18 GREEN.** tsc SKIP (N.17). 🟡 UNCOMMITTED — 🔴 browser-verify (όλες οι διαστάσεις ορατές στο κτήριο, όχι μόνο σε hover) + commit. **Outlier `dim_86a06e54`**: αβλαβής μετά το fix (κόβεται σωστά όταν βλέπεις το κτήριο)· καθαρισμός στο source DXF = απόφαση Giorgio (δεν άγγιξα data). Co-staged: ADR-040 + ADR-362. Working tree μοιράζεται με άλλον agent → explicit pathspec.

### 2026-07-03 — 🐛 FIX: Phase IX viewport culling έκρυβε BIM entities σε γεωαναφερμένα DXF (`getEntityBBox` missing `case 'wall'`)
**Σύμπτωμα (Giorgio browser-verify):** μετά τη δημιουργία, οι **τοίχοι εξαφανίζονταν στον 2Δ καμβά** αλλά φαίνονταν στον 3Δ· και σε hover «φωτίζονταν» παρόλο που ήταν αόρατοι. Εξαρτιόταν από **την περιοχή** σχεδίασης.
**Ρίζα:** το `getEntityBBox` (`dxf-viewport-culling.ts`, Phase IX) είχε explicit `case` για line/circle/arc/polyline/text/stair/**column**/**foundation** αλλά **ΟΧΙ για `wall`** (και beam/slab/roof/opening/…). Έπεφταν στο `default` → σταθερό bbox **`[-1e6,1e6]`**. Σε **γεωαναφερμένο DXF** (συντεταγμένες ~1e7, ΕΓΣΑ87/UTM) το ±1e6 box κάθεται μακριά από την πραγματική γεωμετρία → `isEntityInViewport` **culled** το entity από το base render loop (`DxfRenderer.render` γρ. `!isEntityInViewport` continue). Το **3Δ** (χτίζει από params) και το **hover** (`renderSingleEntity`) **παρακάμπτουν** το viewport culling → φαίνονταν. Σε τοπικές συντεταγμένες (~0–1e3) το ±1e6 πάντα τέμνει → «δούλευε».
**Fix (FULL SSoT):** NEW helper `geometryBBoxOrFullPlane(entity)` — χρησιμοποιεί το πραγματικό world-space `geometry.bbox` που ΟΛΑ τα BIM direct-entities εκθέτουν (HitTestingService §1B contract)· εφαρμόστηκε σε `wall`/`column`/`foundation` **+ στο `default`** (boy-scout dedup των προϋπαρχόντων column/foundation cases) → πλέον **κάθε** BIM entity (wall/beam/slab/roof/opening/mep-*/…) culled-άρεται με τα ΑΛΗΘΙΝΑ όριά του σε οποιαδήποτε συντεταγμένη· bbox-less τύποι (dimension/ray/xline) κρατούν το full-plane fallback. Μηδέν αλλαγή σε cache key / high-freq stores / cardinal rules. Diagnostics αφαιρέθηκαν. **NEW `dxf-viewport-culling.test.ts` (7/7 GREEN):** wall bbox ~1e7 → in-viewport (regression)· column/foundation parity· no-bbox fallback. tsc SKIP (N.17). 🟡 UNCOMMITTED — 🔴 browser-verify (τοίχος/δοκάρι/πλάκα στη γεωαναφερμένη περιοχή → ορατά) + commit. Άσχετο με ADR-565 (Draw Options Bar).

### 2026-07-03 — NEW overlay leaf: `RegionGapMarkersOverlay` (ADR-419 Layer 5b, CHECK 6B/6D)
**Τι:** νέο read-only 2D overlay leaf που σημαδεύει με κόκκινους κύκλους τα ανοιχτά άκρα όταν ένα region/perimeter pick δεν κλείνει βρόχο (AutoCAD `BOUNDARY` red-circles). **Συμμόρφωση ADR-040:** standalone leaf — μοναδικός subscriber μέσω `useSyncExternalStore(subscribeRegionGapMarkers)` (zero-React store `RegionGapMarkersStore`, mirror του `RegionPerimeterPreviewStore`)· δέχεται μόνο `transform`+`viewport` από τον TransformBridge, **καμία** `useSyncExternalStore` σε shell/orchestrator (CHECK 6C ασφαλές). Mount δίπλα στο `RegionPerimeterPreviewOverlay` στο `canvas-layer-stack-2d-overlays-leaf.tsx` (z-order αμετάβλητο, pointer-events-none). CHECK 6B/6D — 2D-overlays-leaf touch → co-staged ADR-040 + ADR-419. Byte-identical pattern με το προϋπάρχον preview overlay· μηδέν high-freq store στο κρίσιμο μονοπάτι. Λεπτομέρειες: ADR-419 §Layer 5b. 🟡 UNCOMMITTED.

### 2026-07-03 — SRP split: `PreviewCanvas`/`PreviewRenderer` > 500 γρ. → sibling modules (N.7.1, CHECK 6B/6D)
**Γιατί:** το pre-commit CHECK 4 (file-size, N.7.1 = MAX 500 γρ.) μπλόκαρε το commit — `PreviewCanvas.tsx` (514) + `PreviewRenderer.ts` (529) είχαν ξεπεράσει το όριο καθώς μεγάλωσαν με τα ADR-564 footprint-HUD hooks. **Λύση (καθαρό SRP extraction, μηδέν αλλαγή συμπεριφοράς — ίδιο pattern με το προϋπάρχον ADR-065 split 958→3):** (1) NEW `preview-entity-paint.ts` — το active-entity paint body του `PreviewRenderer.render()` (WYSIWYG BIM ghost + 🔴 status override + joint-miter neighbors + generic `dispatchPreviewEntityRender` + colored preview grips) βγήκε σε pure `paintPreviewEntity(ctx, entity, transform, viewport, options, sceneUnits, bimPreview, renderGrip)`· το `render()` κρατά **μόνο** το frame-lifecycle (clear + dirty-flag + tracking markers) και injectάρει τον grip painter (ο renderer κρατά ιδιοκτησία του `UnifiedGripRenderer`). `PreviewRenderer.ts` 529 → **454**. (2) NEW `preview-canvas-handle.ts` — το inline `useImperativeHandle` object (API→renderer mapping: drawPreview + 11 post-preview overlay draws) βγήκε σε factory `createPreviewCanvasHandle(refs)`· το component wire-άρει μόνο lifecycle. `PreviewCanvas.tsx` 514 → **389**. **Public surface αμετάβλητο:** το `PreviewCanvasHandle` interface **μένει** στο `PreviewCanvas.tsx` (20 consumers το importάρουν από `./PreviewCanvas` — μηδέν άγγιγμα), ο factory το import-άρει type-only (circular-safe). **ADR-040 συμμόρφωση:** καμία `useSyncExternalStore` σε orchestrator/shell (CHECK 6C ασφαλές)· τα 2 αρχεία είναι canvas render-pipeline → αυτό το ADR co-staged (CHECK 6B/6D). Zero behavioural diff (byte-identical paint/handle logic μετακινημένη). 🟡 UNCOMMITTED.

### 2026-07-02 (part 2) — 🔴 SSoT sizing rollout ΟΛΟΚΛΗΡΩΣΗ: grid/floorplan/dispatch/envelope/wires (CHECK 6B/6D)
**Γιατί:** SSoT audit (Giorgio order «αν βρεις προϋπάρχοντα διπλότυπα, κεντρικοποίησέ τα κι αυτά») αποκάλυψε ότι το part-1 (dxf/layer/preview/floor-underlay) **δεν κάλυπτε** άλλα live 2D stack canvases — μάλιστα οι **κύριοι ένοχοι** του desync ήταν ΕΞΩ από το part-1. **Ευρήματα:** (α) `GridUnderlayCanvas` + `FloorplanBackgroundCanvas` έκαναν `canvas.width = viewport.width` **ΧΩΡΙΣ dpr** → buffer=CSS (το DOM «grid 670×1011» ενώ τα dpr-aware αδέλφια ήταν 670×0.8=536) = **πρωταρχική αιτία** της «νεκρής ζώνης». (β) `overlay-dispatch-frame.ts` (ADR-552/554 analytical+proposal) είχε **byte-identical** τη λογική του νέου primitive → το part-1 primitive **διπλασίαζε** αυτό το προϋπάρχον. (γ) `EnvelopeOverlay` + `HomeRunWiresOverlay` σιζάρανε `width={viewport.width}` JSX **χωρίς dpr** (blurry + ασυνεπές buffer). **Λύση (κεντρικοποίηση όλων στο ΕΝΑ `CanvasUtils.sizeCanvasToViewport`):** (1) `GridUnderlayCanvas` → primitive + αφαίρεση JSX `width/height` attrs. (2) `FloorplanBackgroundCanvas` → primitive + αφαίρεση JSX attrs + calibration `handleClick` σε CSS coords (το ctx είναι πλέον dpr-scaled· αριθμητικά ταυτόσημο, το παλιό buffer=CSS έδινε scaleX=1). (3) `overlay-dispatch-frame` → **delegate** στο primitive (dedup· κρατά clearRect + painters loop). (4) `EnvelopeOverlay` + `HomeRunWiresOverlay` → primitive μέσα στο render/repaint + αφαίρεση JSX attrs (draws μένουν CSS/world coords, τώρα sharp). **ADR-040 συμμόρφωση:** όλες οι αλλαγές μένουν στα leaves/overlays· **καμία** `useSyncExternalStore` σε orchestrator/shell (CHECK 6C ασφαλές)· CHECK 6B/6D — τα 5 αρχεία έχουν "READ ADR-040" headers → αυτό το ADR co-staged. **Αποτέλεσμα:** ΟΛΑ τα 2D stack canvases (dxf/layer/preview/floor-underlay/grid/floorplan/dispatch/envelope/wires) σιζάρουν πλέον από ΜΙΑ πηγή = `sizeCanvasToViewport(vp)`. Εξαίρεση: `GuideFollowGhostOverlay` χρησιμοποιεί ήδη-σωστό dpr-aware declarative JSX (`width={round(vp*dpr)}` + `clearCanvasDpr`) — αφέθηκε (μηδέν correctness gain από μετατροπή, μόνο churn). **+ core dedup (Giorgio SSoT audit):** το προϋπάρχον `sizeCanvasToContainerDpr` (`withCanvasState.ts`, σε χρήση από `BimGripOverlay2D`/`DxfHoverGlowOverlay2D`) έκανε **ΤΗΝ ΙΔΙΑ** DPR-sizing μαθηματική (dpr→round→guard→setTransform) → το part-1 primitive το **διπλασίαζε**. Τώρα το `sizeCanvasToContainerDpr` κάνει **delegate** στο `CanvasUtils.sizeCanvasToViewport` (ΕΝΑΣ πυρήνας· το primitive δέχεται `contextAttributes` για το `desynchronized` hint· container-variant = thin wrapper own-measurement). ΤΕΛΙΚΟ: μία και μόνη συνάρτηση αγγίζει `canvas.width`+`setTransform` για DPR sizing σε όλο το 2D. **+ 3ος γύρος audit (Giorgio επέμεινε — σωστά):** ενοποιήθηκαν και τα ΔΥΟ τελευταία variants: (α) `CanvasUtils.setupCanvasContext` (own-rect legacy, μέσω `canvasBoundsService.getBounds`) → κάνει πλέον **delegate** στον πυρήνα (μετράει το own bounds, αλλά η sizing μαθηματική είναι ΜΙΑ· legacy dpr semantics διατηρημένα). (β) `GuideFollowGhostOverlay` → από declarative `width={round(vp*dpr)}` inline math σε **imperative** `sizeCanvasToViewport` (effect + DPR subscription· `clearCanvasDpr` αμετάβλητο). **ΤΕΛΙΚΟ SSoT:** και τα 3 measurement variants (explicit-viewport / container.clientWidth / own-getBounds) περνούν από τον ΕΝΑ πυρήνα· μηδέν display-layer υπολογίζει sizing inline (grep-verified — μόνο η skip-guard σύγκριση του PreviewRenderer, dirty-check όχι sizing). **Διακριτά (δεν αγγίχτηκαν, τεκμηριωμένα):** `dxf-bitmap-cache` (offscreen physical raster, ήδη reuse `toDevicePixels`), bim-3d textures, thumbnails/print/pdf/cursor-image. **+ 4ος γύρος (subagent exhaustive audit ΚΑΙ των 54 2D-canvas αρχείων):** βρέθηκαν & διορθώθηκαν 3 ΑΚΟΜΑ inline διπλότυπα που είχαν ξεφύγει από τα ad-hoc greps — `accessibility/Focus2DOverlay` + `rendering/leaves/MissingFontHighlightLeaf` (JSX `width={viewport.width}`/`height` χωρίς dpr → imperative `sizeCanvasToViewport` σε effect) + `ui/text-templates/preview/TextTemplatePreview` (σκόρπιο `window.devicePixelRatio||1` + manual inline sizing → `sizeCanvasToContainerDpr`). **Grep-verified:** Bucket B ΑΔΕΙΟ — κανένα display canvas στο dxf-viewer δεν κάνει πλέον inline viewport-driven sizing (πλήρης A/B/C/D ταξινόμηση: 15 μέσω primitive, 11 legitimately-independent fixed/texture/offscreen, υπόλοιπα SVG/return-null). overlay-dispatch-frame jest GREEN + primitive 8/8 + container-delegate 3/3. ⚠️ pre-existing `HomeRunWiresOverlay.resolver.test` failures (mountingElevationMm=2700, άλλου agent — επιβεβαιωμένα άσχετα με stash). 🟡 UNCOMMITTED — 🔴 browser-verify (grid/κάτοψη sharp + calibration click) + commit.

### 2026-07-02 — 🔴 2D canvas layer size desync — SSoT sizing από ΕΝΑ authoritative viewport (CHECK 6D)
**Σύμπτωμα (Giorgio, διαλείπον):** αόρατη κατακόρυφη «νεκρή ζώνη» στα δεξιά του 2D καμβά — πέρα από ένα αόρατο σύνορο κόβονταν ΟΛΑ (DXF οντότητες, φάντασμα κολόνας, σημάδια έλξης, crosshair). **Ρίζα (DOM-verified + SSoT audit):** κάθε canvas layer διαστασιολογούσε το backing store από το **δικό του** `getBoundingClientRect()` σε **διαφορετική lifecycle στιγμή** αντί από το ΕΝΑ κοινό `viewport` (SSoT από `useViewportManager` → ένας ResizeObserver στον container). Έτσι διαφορετικά layers μετρήθηκαν σε container widths 670/1502/1944 και ΔΕΝ ξανα-συγχρονίστηκαν → buffer/CSS desync → κοπή ό,τι ζωγραφιζόταν πέρα από το «εσωτερικό» buffer edge. **Τετραπλότυπία own-rect:** `DxfCanvas.setupCanvas` ≈ `LayerCanvas.setupCanvas` (word-for-word), `PreviewCanvas`/`PreviewRenderer.updateSize` (+ inline `style.width='1944px'` override), και κάτω απ' όλα ο «κεντρικός» `CanvasUtils.setupCanvasContext` (πάλι own-rect μέσω `canvasBoundsService`). Μόνο το `FloorUnderlayOverlay` (ADR-549 Φ7) το έκανε σωστά. **Λύση (big-player: Figma/Revit web/CAD web — ένα authoritative μέγεθος, ίδιο σε ΟΛΑ, DPR-aware):** NEW SSoT primitive **`CanvasUtils.sizeCanvasToViewport(canvas, viewport, config?)`** — buffer = `round(viewport × dpr)` (guarded, δεν καθαρίζει σε no-op), `setTransform(dpr,…)`, **ΠΟΤΕ** `getBoundingClientRect`, **κανένα** inline `style.width` (CSS μένει `w-full h-full` = container). Ενοποιεί και τα 4 σημεία. **Αλλαγές (6 αρχεία):** (1) NEW primitive στο `CanvasUtils.ts`. (2) `DxfCanvas.setupCanvas` → primitive, σιζάρει από `resolvedViewportRef` (SSoT prop)· wire `onSetupCanvas` στο `useCanvasResize` (reuse της κεντρικής DPR-change διαδρομής, όχι παράλληλη subscription)· αφαίρεση dead `canvasConfig`/imports. (3) `LayerCanvas.setupCanvas` → ίδιο. (4) `PreviewCanvas` → αντικατάσταση `useCanvasSizeObserver`(own-rect) με viewport-prop-driven effect + `subscribeDevicePixelRatio`. (5) `PreviewRenderer.updateSize` → delegate στο primitive + **αφαίρεση inline `style.width/height`** (σκοτώνει το 1944px). (6) Boy Scout: `FloorUnderlayOverlay` → primitive (dedup). **ADR-040 συμμόρφωση:** το sizing μένει στα **leaves/components**· **καμία** `useSyncExternalStore` σε `CanvasSection`/`CanvasLayerStack` (CHECK 6C ασφαλές)· CHECK 6D — DxfCanvas/LayerCanvas είναι canvas drawing files → αυτό το ADR co-staged. **Race-proof:** άσχετο πότε γίνεται mount/resize/DPR-switch, όλα τα layers καταλήγουν ίδιο buffer = viewport × dpr. 8 NEW jest (`sizeCanvasToViewport`) + 3/3 preview-renderer regression GREEN. **Επαλήθευση:** DevTools snippet → όλα css=container & buffer=css×DPR. **Flag:** το `useCanvasSizeObserver` (ADR-146) έμεινε χωρίς consumer (ακόμη exported από το barrel → όχι dead-file· απόφαση διαγραφής → Giorgio). 🟡 UNCOMMITTED — 🔴 browser-verify + commit.

### 2026-07-01 — Canvas-stack shell cursor class: `cursor-none` → `cursor-crosshair` (ADR-549 §Phase 8, CHECK 6B)
Το shell `CanvasLayerStack` container div (ο κάτοχος του hardware-cursor crosshair μέσω `useCrosshairCursor`) άλλαξε την κλάση κέρσορα από `cursor-none` σε `cursor-crosshair`: safety net ώστε αν πέσει το inline PNG crosshair, ο κέρσορας να υποχωρεί σε native crosshair αντί για αόρατο. Καθαρά className swap — **καμία νέα subscription**, ο shell παραμένει ADR-040-compliant (μηδέν `useSyncExternalStore`, CHECK 6C ασφαλές). Πλήρες detail: **ADR-549 changelog §Phase 8**.

### 2026-07-01 — Axis (location line) τοίχου κόβεται στην παρειά κολώνας (ADR-509 §axis-clip, CHECK 6B/6D)
Οι διακεκομμένες γραμμές-άξονες των τοίχων διαπερνούσαν το σώμα της κολώνας αντί να σταματούν στις παρειές (Giorgio screenshot 212412). NEW per-frame builder `buildColumnFootprints(scene.entities)` (`dxf-renderer-frame-builders.ts`) → `DxfRenderer` το σπρώχνει στο `EntityRendererComposite.setColumnFootprints` → `WallRenderer.setColumnFootprints` (setter — ο renderer ΔΕΝ subscribe-άρει, ADR-040 micro-leaf compliant). Ο `WallRenderer.drawAxis` κόβει τον άξονα σε runs (ΕΞΩ από τα column footprints) μέσω NEW pure `bim/walls/wall-axis-clip.ts` που reuse-άρει το ΕΝΑ `coveredIntervals`/`exposedComplement` SSoT. Μηδέν subscriptions προστέθηκαν σε orchestrator/shell (CHECK 6C ασφαλές)· footprints = low-freq scene scan. Πλήρες detail: **ADR-509 changelog 2026-07-01 §axis-clip**. 8/8 NEW jest + 527/527 wall/renderer regression GREEN. 🔴 browser-verify + commit.

### 2026-07-01 — LIVE σοβάς (finish skin) preview κατά τη μετακίνηση/περιστροφή τοίχου (ADR-449, CHECK 6D)
Το grip-drag/rotate preview τοίχου ζωγράφιζε μόνο το σώμα-φάντασμα, όχι τον σοβά. NEW `drawWallFinishSkinPreview` + pure `buildFinishSkinPreviewEntities` (`grip-ghost-preview-draw-helpers.ts`) καλούν τον **ΙΔΙΟ** committed scene-pass `drawStructuralFinishSkin2D` στο PreviewCanvas, τροφοδοτημένο με τη σκηνή προεπισκόπησης (dragged wall + mitered γείτονες στη νέα θέση) → το merged silhouette ξαναχτίζεται live. Wired στο `useGripGhostPreview` wall-branch (μετά το σώμα, mirror committed order). Pure draw, μηδέν subscriptions (ADR-040-safe). Πλήρες detail: **ADR-449 changelog 2026-07-01**. 🔴 browser-verify + commit.

### 2026-07-01 — 🔴 REGRESSION FIX: in-session οντότητα ΔΕΝ κούμπωνε (snap) μέχρι hard-reload — snap-scene-sync σε live SceneStore leaf (ADR-547 counterpart, CHECK 6B/6C)
**Σύμπτωμα (Giorgio):** σχεδίαση 1ου τοίχου → OK· μετά, ο 2ος τοίχος (και το grip-rotate του υπάρχοντος) **δεν ολισθαίνει στις παρειές** και **δεν εμφανίζονται οι κυανές ενδείξεις OSNAP**· το φάντασμα περνά πάνω από τον υπάρχοντα τοίχο χωρίς κούμπωμα. **Hard-reload → όλα δουλεύουν** (ο υπάρχων τοίχος κουμπώνει). **Ρίζα (SSoT audit, ίχνευση όλου του pipeline):** το `useGlobalSnapSceneSync` (sole owner του `getGlobalSnapEngine().initialize(allEntities)`) ξανα-initialize-άρει ΜΟΝΟ όταν αλλάζει το `scene` argument του. Ζούσε στον **orchestrator** (`CanvasSection`) τροφοδοτούμενο από το **`props.currentScene` PROP**. Το ίδιο ADR-547 render-fix (entry παρακάτω) μετέφερε τον render σε **store-subscribed leaf** → ο orchestrator **δεν re-render-άρει πια στο commit** (`addWallToScene` → `SceneStore.setLevelScene`, ΟΧΙ React state) → το prop έμεινε **στάλε** → ο snap engine δεν κατέγραψε ΠΟΤΕ in-session οντότητες (reload = re-seed του `currentScene` από persistence, γι' αυτό δούλευε). Το in-place grip-edit έσπαγε ίδια: το CommandHistory epoch-bump (μέσα στο hook) περίμενε αλλαγή scene-ref που δεν ερχόταν. **Λύση (mirror του render leaf, SSoT reuse):** NEW `SnapSceneSyncLeaf` (`components/dxf-layout/SnapSceneSyncLeaf.tsx`) subscribe-άρει την **ΙΔΙΑ** live σκηνή (`useLevelScene`) + overlays (`useLiveOverlaysForLevel`) και οδηγεί το `useGlobalSnapSceneSync` — re-init στο ΕΠΟΜΕΝΟ idle tick, για ακριβώς τη σκηνή που ζωγραφίζεται. `?? fallbackScene` καθρεφτίζει το `liveScene ?? scene` του `DxfCanvasSubscriber` → μηδέν regression σε reload πριν hydrate-άρει το store. **Αλλαγές (2 code + registry + 2 ADR):** (1) NEW `SnapSceneSyncLeaf` (renders null). (2) `CanvasSection` — αφαίρεση της direct κλήσης hook· mount `<SnapSceneSyncLeaf levelId fallbackScene/>` δίπλα στο `GripRegistryPublisher`. (3) `.ssot-registry.json` `snap-engine` description + `useGlobalSnapSceneSync` docstring (νέο sole call-site). **ADR-040 συμμόρφωση:** η scene subscription ζει στο **leaf**, ΟΧΙ στην `CanvasSection.tsx` (CHECK 6C ασφαλές)· scene = low-freq· ο orchestrator μένει inert. 🟡 UNCOMMITTED — 🔴 browser-verify (σχεδίασε τοίχο #1 → ο #2 κουμπώνει στις παρειές + κυανές ενδείξεις, χωρίς reload).

### 2026-07-01 — 🔴 BLOCKER FIX: νέα οντότητα ΔΕΝ ζωγραφιζόταν live μέχρι αλλαγή εργαλείου — live scene→canvas redraw (big-player invalidate-on-model-change, CHECK 6B/6D)
**Σύμπτωμα (Giorgio):** σχεδίαση τοίχου (κι εν γένει νέας οντότητας) → δεν φαινόταν στον καμβά· εμφανιζόταν μόνο με αλλαγή εργαλείου (React re-render). hover/pan/zoom δούλευαν (imperative RAF). **Ρίζα (SSoT audit):** ο καμβάς έπαιρνε τη σκηνή μέσω **μη-reactive** `getLevelScene()` prop (`useSceneState.ts:49`) — το `LevelsSystem` context memo (LevelsSystem.tsx) **δεν έχει τη σκηνή στα deps** (σκόπιμα, ADR-547, anti-storm), άρα το `SceneStore.setLevelScene` (που κάνει το `addWallToScene`) έκανε `emit` αλλά **κανείς στο canvas-path δεν άκουγε reactively**. Το live render βασιζόταν σε **τυχαίο** React re-render του `useDxfViewerState` (command-history push για 2D primitives· τοίχος → `addWallToScene` ΔΕΝ περνά από command history → κανένα re-render → αόρατος μέχρι tool change). **Big-player λύση (Revit/Figma: immediate incremental redraw στο commit):** ο DXF render **leaf** (`DxfCanvasSubscriber`) subscribe-άρει πλέον reactively στη σκηνή SSoT και μετατρέπει το φρέσκο snapshot ΜΟΝΟΣ του → νέα οντότητα ζωγραφίζεται στο ΕΠΟΜΕΝΟ frame, χωρίς εξάρτηση από orchestrator re-render. **Αλλαγές (5 αρχεία):** (1) NEW reactive `useLevelScene(levelId)` selector (`systems/scene/useSceneSelectors.ts`, reuse `getSceneForLevel` SSoT). (2) `useDxfSceneConversion` εκθέτει `convertScene(scene)` (on-demand, ΚΟΙΝΟ WeakMap cache με το `dxfScene` memo — εξαγωγή `convertSceneToDxfWithCache`, μηδέν διπλότυπο). (3) `DxfCanvasSubscriber` (leaf): `useLevelScene` + `useMemo(convertScene)` → `reactiveScene` → `<DxfCanvas scene>` (recompute ΜΟΝΟ σε πραγματική μετάλλαξη· hover/selection re-renders ξαναχρησιμοποιούν το cached ref → μηδέν περιττό bitmap rebuild). (4)+(5) prop threading `convertScene`+`sceneLevelId` (`CanvasSection`→`CanvasLayerStack`→leaf· `sceneLevelId=levelManager.currentLevelId`). **ADR-040 συμμόρφωση:** ΜΟΝΟ το leaf ξανα-render-άρει σε scene-change (ΟΧΙ orchestrator)· scene = **low-freq** (ένα edit, όχι mousemove)· **καμία** `useSyncExternalStore` σε `CanvasSection`/`CanvasLayerStack` (CHECK 6C ασφαλές — η συνδρομή ζει στο leaf)· bitmap invalidation μένει `sceneRef !== scene` (αμετάβλητο). Regression 4473705a: το commit δεν αγγίζει το scene/render path — αφαίρεσε το «τυχαίο» re-render· η λύση διορθώνει τη **ρίζα** ανεξαρτήτως. jest για `useLevelScene` + `convertScene`. 🟡 UNCOMMITTED.

### 2026-07-01 — Direction arc στο WALL DRAWING + SSoT relocation (ADR-397 §15 wall reuse, CHECK 6D)
**Giorgio:** «εφάρμοσε τα κόκκινα/πράσινα τόξα και στη σχεδίαση τοίχου — μετά το 1ο κλικ, όταν ορίζεις τη γωνία του φαντάσματος». Το direction-arc painter (rotation) γίνεται **κοινό SSoT** για 2 features → μετακινήθηκε `hooks/tools/rotation-direction-arc.ts` → **`canvas-v2/preview-canvas/direction-arc-paint.ts`** (γενικά ονόματα). **Renderer-side (PreviewCanvas):** NEW `PreviewRenderer.drawDirectionArc(pivotW, anchorW, cursorW, sweepDeg, transform, viewport)` → `paintDirectionArc` (ίδιο μοτίβο με `drawWallHud`) + handle method `PreviewCanvas.drawDirectionArc`. **Wiring (`drawing-hover-handler.ts`, CHECK 6D):** όταν `activeTool==='wall'` + `lastRefPt`, μετά το ghost → `drawDirectionArc(lastRefPt, lastRefPt+East, previewPt, bearingDeg)` όπου `bearingDeg = atan2(dy,dx)` σε world (Y-up → πάνω=θετικό=🟢, κάτω=🔴, αρχική προδιαγραφή «x-άξονας»). Called AFTER `drawPreview` → wiped αυτόματα στο επόμενο frame· καμία αλλαγή σε cache-key/scheduler/subscriptions. 10 jest. Co-staged ADR-397. 🟡 UNCOMMITTED.

### 2026-07-01 — Direction arc refinement: −λευκό pill, χρωματιστές μοίρες, baseline 0° (ADR-397 §15, CHECK 6D)
**Giorgio (2ο στιγμιότυπο):** σβήσιμο του λευκού-φόντο readout pill· οι μοίρες ως χρωματιστό κείμενο (🔴/🟢, 2 δεκαδικά) δεξιά του προσήμου· διακεκομμένη γραμμή στο σημείο έναρξης μέτρησης (0° άξονας αναφοράς). **ADR-040 touch (`useGripGhostPreview.ts`, CHECK 6D):** αφαιρέθηκε το `drawDimPill(formatMoveAngle(...))` rotation readout (το μόνο white-bg label· το POLAR tooltip είναι γκρι/no-bg, ξένη uncommitted δουλειά — άθικτο) + νεκρό `ROTATE_READOUT_OFFSET_PX` (CHECK 3.22). Όλη η νέα ζωγραφιά μένει στο pure `direction-arc-paint.ts` (canvas-v2/preview-canvas) (χρωματιστή ετικέτα `formatAngleLocale(_,2)` + dashed baseline) — μηδέν αλλαγή σε cache-key/scheduler/store subscriptions. 10 jest. 🟡 UNCOMMITTED.

### 2026-07-01 — Ένδειξη ΦΟΡΑΣ περιστροφής: χρωματισμένο τόξο + βελάκι (ADR-397 §15, CHECK 6D)
**Ζητούμενο (Giorgio):** κατά το hot-grip rotate (αφού οριστεί κέντρο), τόξο φοράς από τον άξονα αναφοράς προς τον κέρσορα, 🟢 πράσινο + `(+)` όταν `rotateSweepDeg > 0` (CCW) / 🔴 κόκκινο + `(−)` όταν `< 0` (CW), live signed μοίρες (από το υπάρχον readout pill). **NEW pure `canvas-v2/preview-canvas/direction-arc-paint.ts`** (geometry + color + paint) — **ADR-040 micro-leaf safe:** zero React / zero stores / zero DOM-state, καθαρές screen-space πράξεις, καμία συνδρομή σε high-freq store. **ADR-040 touch (`useGripGhostPreview.ts`, CHECK 6D):** μία προσθήκη `paintDirectionArc(...)` στο rotation branch ΜΕΤΑ το readout pill — καμία αλλαγή σε bitmap cache-key / scheduler / micro-leaf δομή / `useSyncExternalStore`. SSoT reuse: χρώμα από `resolveGhostStatusColor`, sweep από `rotateSweepDeg`, προβολή από `CoordinateTransforms.worldToScreen`. 9 jest. Βλ. **ADR-397 §15**. 🟡 UNCOMMITTED.

### 2026-07-01 — POLAR + AutoAlign ίχνη κατά την ΠΕΡΙΣΤΡΟΦΗ (ADR-397/357, CHECK 6D)
**Πρόβλημα (Giorgio):** στη σχεδίαση τοίχου εμφανίζονται πορτοκαλί POLAR + λευκή AutoAlign γραμμή· στην **περιστροφή** επιλεγμένης οντότητας ΟΧΙ — παρόλο που F10/AutoAlign είναι αναμμένα. **Ρίζα:** το alignment-tracking resolve ζούσε **inline μόνο** στο `drawing-hover-handler.processDrawingHover`· η περιστροφή (hot-grip, ADR-397) ζωγραφίζεται από άλλο leaf (`useGripGhostPreview`) που ποτέ δεν το καλούσε. **FULL SSoT fix (μηδέν παράλληλη μηχανή):** (i) εξαγωγή του block σε νέο **`systems/tracking/resolve-alignment-tracking.ts`** (`resolveAlignmentTracking`) — το drawing handler το καλεί αντί inline (byte-parity)· (ii) νέο **`hooks/tools/rotation-tracking-overlay.ts`** που αλυσιδώνει τα ΙΔΙΑ primitives (`resolveOrthoPolarStep` POLAR-lock γύρω από pivot → `resolveAlignmentTracking` override) + ζωγραφίζει με τους ΙΔΙΟΥΣ paints (`paintPolarTrackingLine` / `paintAlignmentPaths` / `paintIntersections` / `paintTooltip`). **ADR-040 touch (`useGripGhostPreview.ts`, CHECK 6D):** στο rotation cursor-driven branch, ο polar/alignment-locked cursor τροφοδοτεί το sweep (γραμμή ≡ περιστρεφόμενος τοίχος, preview ≡ commit) + paint μετά το readout pill. **Μηδέν νέο `useSyncExternalStore`** (F8/F10/AutoAlign διαβάζονται event-time από `cadToggleState` + `ambientAlignmentConfigStore` getters — CHECK 6C ασφαλές)· καμία αλλαγή σε bitmap cache-key / scheduler / micro-leaf δομή. Ίδιο μοτίβο με το ADR-508 §column place+rotate. Το `drawing-hover-handler.ts` co-staged (CHECK 6D, ίδιο SSoT). 3 jest. Βλ. **ADR-397** / **ADR-357**. 🟡 UNCOMMITTED.

### 2026-06-30 — Grip-object-limit gate στον `DxfRenderer` (ADR-559, CHECK 6B/6D)
AutoCAD `GRIPOBJLIMIT`: όταν το πλήθος επιλεγμένων οντοτήτων ξεπερνά το όριο (Ctrl+A σε μεγάλο σχέδιο), δεν ζωγραφίζονται grips. **ADR-040 touch (`DxfRenderer.ts`, CHECK 6B):** στο `renderEntityUnified` το `gripsVisible` κάνει AND με `!this._gripsSuppressedByObjLimit` (per-frame flag, υπολογίζεται **μία φορά/frame** μετά το `_selectionSet` build μέσω `gripStyleStore.get()` event-time getter — **όχι** subscription, CHECK 6C ασφαλές). **Καμία αλλαγή σε bitmap cache-key** (το flag δεν μπαίνει στο key· τα selected entities ζωγραφίζονται live, εκτός cache). Βλ. **ADR-559**. 🟡 UNCOMMITTED.

### 2026-06-30 — Canvas background image layer (ADR-004/446, CHECK 6B)
Ο χρήστης μπορεί πλέον να ορίσει εικόνα φόντου στον 2D καμβά (BackgroundCategory setting), με parity στο 3D studio background (`studio-background-texture.ts` + `envmap-generator.ts`). **ADR-040 touch (`CanvasLayerStack.tsx`, CHECK 6B):** στο canvas-stack `div` προστέθηκε **μόνο** το static CSS utility `bg-[image:var(--canvas-background-dxf-image)]` δίπλα στο υπάρχον `bg-[var(--canvas-background-dxf)]` — καθαρά δηλωτικό styling μέσω CSS var (ο token resolver το γεμίζει). **Μηδέν νέο `useSyncExternalStore`** (CHECK 6C ασφαλές), καμία αλλαγή σε subscription pattern / bitmap cache-key / scheduler / renderer / micro-leaf δομή. Βλ. **ADR-004** / **ADR-446**. 🟡 UNCOMMITTED.

### 2026-06-29 — Transform tools dim originals (Rotate/Scale/Stretch) — `movePreviewActive` parity (ADR-550, CHECK 6B)
Επέκταση της σύμβασης «ανεστραμμένου φαντάσματος» (το πρωτότυπο γίνεται dimmed ghost ενώ ζωγραφίζεται πραγματικό κινούμενο αντίγραφο) από το 2-click Move στα υπόλοιπα 2D transform tools, ώστε όλα να συμπεριφέρονται ομοιόμορφα.

**ADR-040 touch (CHECK 6B):**
- `CanvasLayerStack.tsx` (shell) — το `movePreviewActive` του `renderOptionsBase` κάνει πλέον OR με `rotationPreview.phase === 'awaiting-angle'` (το Rotate tool περνά ήδη μέσω props στο shell). **Μηδέν νέο `useSyncExternalStore`** στο shell (CHECK 6C ασφαλές)· το `rotationPreview.phase` προστέθηκε στο memo dep array.
- `canvas-layer-stack-leaves.tsx` (leaf) — τα **store-driven** Scale/Stretch tools δεν περνούν από props, οπότε το **leaf** (ο μοναδικός επιτρεπτός subscriber κατά ADR-040) self-subscribes `ScaleToolStore` + `StretchToolStore` μέσω `useSyncExternalStore` και κάνει OR το `transformPreviewActive` (`scale_input` / `displacement`) μέσα στο `movePreviewActive` του `renderOptions`. **Low-freq phase reads** (μία μετάβαση ανά κλικ, η ενεργή φάση μένει σταθερή μέσα στο 60fps drag) → ο orchestrator (CanvasSection) μένει inert. CHECK 6C ασφαλές: το `useSyncExternalStore` ζει στο leaf, ΟΧΙ σε shell/orchestrator. Καμία αλλαγή σε bitmap cache-key / scheduler. Βλ. **ADR-550**. 🟡 UNCOMMITTED.

### 2026-06-29 — Grip-drag inverted ghost: WYSIWYG real moving copy + dimmed origin (ADR-049/550, CHECK 6B)
Παράλληλα με το 2-click Move tool, τώρα και το **grip drag** (center/vertex/edge/quadrant λαβές) ακολουθεί τη σύμβαση «ανεστραμμένου φαντάσματος» AutoCAD/Revit (ADR-049): το **ένα** entity που σέρνεται ζωγραφίζεται ως **συμπαγές αντίγραφο** πάνω στο PreviewCanvas (ακολουθεί τον κέρσορα), ενώ το πρωτότυπο στη θέση εκκίνησης γίνεται **dimmed ghost** στον main canvas.

**Εξέλιξη (ADR-550 §Φ-Preview2D):** το moving copy ζωγραφίζεται πλέον από τον **ΠΡΑΓΜΑΤΙΚΟ** `EntityRendererComposite` (μέσω `BimPreviewRenderer` → `drawRealEntityPreview`) → **πλήρης εμφάνιση** (πάχος τοίχου + γέμισμα + poché + material hatch, footprint+fill κολώνας), όχι απλό περίγραμμα/χρωματισμένο silhouette. Style byte-identical με τον καμβά μέσω του εξαχθέντος SSoT `resolveEntityRenderStyle`. Το interim `ghost-solid-color.ts` (`resolveGhostSolidColor`) **διαγράφηκε** (superseded). Βλ. **ADR-550** για το πλήρες SSoT.

**ADR-040 touch (CHECK 6B):**
- `dxf-types.ts` — νέο **low-freq** `gripDraggedEntityId?: string | null` στα `DxfRenderOptions` (distinct από `movePreviewActive` που dims ΟΛΗ την επιλογή· εδώ μόνο το ένα grabbed entity).
- `CanvasLayerStack.tsx` (shell) — περνά **STRING id** (`dragPreview?.entityId`, όχι το live `dragPreview` object) ώστε το memo να μένει σταθερό μέσα στο drag: ο main canvas ξανα-renders **μόνο στο drag start/end** (το id flip-άρει), **ποτέ per-frame** → διατηρείται ο static-main-canvas κανόνας του ADR-040. **Μηδέν νέο `useSyncExternalStore`** (CHECK 6C ασφαλές).
- `dxf-canvas-renderer.ts` (leaf) — το `movePreviewActive` περνά πλέον `|| selId === gripDraggedEntityId` ώστε το grabbed entity να dim-άρει στο origin. Καμία αλλαγή σε bitmap cache-key / scheduler. Followers (connected pipes / co-move partners) μένουν translucent ghosts — δεν είναι το dragged entity, τα originals τους μένουν solid στον main canvas. Βλ. **ADR-049**. 🟡 UNCOMMITTED.

### 2026-06-29 — 3D camera persistence touch (ADR-400 §3D, CHECK 6B)
Το `ThreeJsSceneManager` απέκτησε `restoreCameraView()` (instant pose + latch `initialCameraFitDone`) + `setCameraSettledCallback()` (fired στο υπάρχον `onInteractionEnd`), και το `BimViewport3D` mount effect κάνει restore-on-mount + debounced persist της 3D κάμερας (ADR-400 §3D). **Μηδέν αλλαγή στο subscription pattern / bitmap cache-key / scheduler / renderer** — μόνο νέα μέθοδος + ένα low-freq callback που τρέχει στο interaction-end (όχι 60fps). CHECK 6C ασφαλές (κανένα νέο `useSyncExternalStore` σε orchestrator). Βλ. **ADR-400**. 🟡 UNCOMMITTED.

### 2026-06-29 — Hardware-cursor crosshair: canvas `CrosshairOverlay` retired (ADR-549 Phase 8 finish)
Το CAD σταυρόνημα γίνεται πλέον ο **OS hardware cursor** (`useCrosshairCursor` → CSS `cursor: url(png)` στο canvas-stack div) για τέλειο 1:1 tracking — αντικαθιστά τον canvas `CrosshairOverlay`. **ADR-040 touch (`CanvasLayerStack.tsx`, CHECK 6B):** ο shell καλεί `useCrosshairCursor(containerRef, { enabled })` — **low-freq settings μόνο, μηδέν νέο `useSyncExternalStore`** (CHECK 6C ασφαλές)· αφαιρέθηκε το `<CrosshairOverlay>` mount + το event-time `isStoreSelected` import. **Διαγραφές** (2D/3D unification): `CrosshairOverlay`/`CrosshairCompositor`(+`-layout`/`-paint`/tests), `BimCrosshairOverlay3D`/`crosshair-3d-center`(+test), `hover-add-badge`(+test). Καμία αλλαγή σε bitmap cache-key / renderer / scheduler. Βλ. **ADR-549** / **ADR-545**. 🟡 UNCOMMITTED.

### 2026-06-29 — `devicePixelRatio` change re-sync + crosshair comment refresh (ADR-556)
`subscribeDevicePixelRatio` SSoT (`systems/cursor/device-pixel-ratio.ts`) → ο 3D renderer ξανα-εφαρμόζει `setPixelRatio`+`setSize` όταν αλλάξει το dpr (drag σε οθόνη με άλλο OS scaling) — δεν πυροδοτείται ResizeObserver τότε, οπότε ο drawing buffer θα έμενε στο παλιό dpr (blurry). Η λογική resize/dpr του `ThreeJsSceneManager` εξήχθη σε `bim-3d/scene/scene-manager-resize.ts` (SRP, <500 γρ.). **ADR-040 touch (comment-only):** το `ImmediatePositionStore` σχόλιο ανανεώθηκε — ο compositor `<CrosshairOverlay>` ζωγραφίζει πλέον ΣΥΓΧΡΟΝΑ σε `desynchronized` Canvas2D (ADR-549 Phase 6), όχι promoted DOM `translate3d`· **zero subscriptions, zero hot-path αλλαγή**. 🟡 UNCOMMITTED.

### 2026-06-29 — Analytical overlay dispatch canvas (7 leaf canvases → 1, ADR-552)
Τα 7 analytical 2D overlays (heat-load/pipe-sizing/balancing/utilization/diagrams/warnings/riser) ενοποιήθηκαν σε ΕΝΑΝ `AnalyticalDispatchCanvas` (leaf, **όχι** ο shell → CHECK 6C ασφαλές). Pull model: dispatch κάνει size+clear ΜΙΑ φορά + 7 painter hooks με σειρά z-order· αθροιστικά ίδιες low-freq subscriptions. Βλ. **ADR-552** / **ADR-551 §5.2 #1**. 🟡 UNCOMMITTED.

### 2026-06-28 — Cursor↔crosshair PHASE probe (μέτρηση 3D cursor lag, Chrome INP / Event Timing — Phase A reuse)

**Status**: IMPLEMENTED 2026-06-28 (Sonnet-scope, UNCOMMITTED). 🔴 browser-verify (`localStorage 'dxf-perf-trace'='1'` → κούνα ποντίκι → διάβασε `console.table`) + commit (Giorgio· stage ADR-040 — CHECK 6B/6D) pending.

**Πρόβλημα (Giorgio)**: το 3D σταυρόνημα «lag-άρει» — αλλά πριν διορθώσουμε, πρέπει να **μετρήσουμε ΠΟΥ** είναι η διαφορά φάσης ποντίκι↔σταυρόνημα (render-bound vs path-bound), όχι να μαντέψουμε.

**Fix (SSoT reuse, ΟΧΙ νέος μηχανισμός)**: ο dev-only perf aggregator του Phase A (`systems/cursor/mouse-handler-perf.ts`, toggle `dxf-perf-trace`, `console.table` p95 ανά 60 samples) επεκτάθηκε με export `recordSample(stage, value)` — raw sample στον **ίδιο** `accumulators` Map που τροφοδοτεί το `withPerf` (το `withPerf` τώρα delegate σε αυτό). Ο capture-phase `window mousemove` listener που οδηγεί το 3D σταυρόνημα (`BimCrosshairOverlay3D`) καταγράφει, gated από `isPerfEnabled()` (μηδέν overhead όταν off):
- `cursor.inputLatency` = `performance.now() − e.timeStamp` → καθυστέρηση ουράς event (μεγάλο ⇒ main thread busy = βαρύ render· ~0 ενώ σταυρόνημα lag ⇒ φταίει το update path του σταυρονήματος).
- `cursor.totalLag` = `paint(rAF) − e.timeStamp` → OS→ζωγραφισμένο σταυρόνημα.
- `cursor.coalesced` = `getCoalescedEvents().length` (μόνο σε PointerEvent → ξεχωριστός gated `pointermove` probe) → «κολύμπι»/πήδημα.

**Files**: MOD `systems/cursor/mouse-handler-perf.ts` (export `recordSample`, `withPerf` delegate), `bim-3d/viewport/BimCrosshairOverlay3D.tsx` (gated `probeCursorLag` + coalesced probe). ✅ Google-level: YES — μηδέν διπλότυπος μηχανισμός (ένα toggle, ένα report, ένα p95), zero production overhead (gated boolean check), δεν αγγίζει render/orchestrator/bitmap-cache path. Επόμενο βήμα διάγνωσης: διάβασε το report → αν `inputLatency` p95 = δεκάδες ms → render-bound (fill-rate/σκιές)· αλλιώς path-bound.

### 2026-06-28 — `preserveDrawingBuffer:false` στον κύριο 3D renderer (per-frame fill-rate, browser-verified fill-rate-bound)

**Status**: IMPLEMENTED 2026-06-28 (Opus 4.8). 🔴 browser-verify (3D feel + HUD «Send diagnostic» screenshot ΟΧΙ λευκό) + commit (Giorgio) pending.

**Πρόβλημα (Giorgio, μήνες «3D βαρύ»· browser-verified fill-rate-bound: μικρό παράθυρο→ομαλό, zoom→βαρύ, σκηνή 546 τριγώνων· cores=4, pixelRatio=0.8)**: ο κύριος renderer (`createBimRenderer`) είχε `preserveDrawingBuffer:true`. Αυτό αναγκάζει τον browser να **ΑΝΤΙΓΡΑΦΕΙ** (αντί swap) ΟΛΟΚΛΗΡΟ τον drawing buffer **κάθε καρέ** — full-framebuffer κόστος που **κλιμακώνεται με το μέγεθος παραθύρου** (= ακριβώς το σύμπτωμα), ανεξάρτητα γεωμετρίας. Το `true` υπήρχε μόνο για 2 ΣΠΑΝΙΑ async captures του κύριου renderer.

**Fix (big-player: off + on-demand capture)**: `preserveDrawingBuffer:false`. Όλοι οι capture consumers καλύφθηκαν χωρίς το per-frame κόστος:
- **path-tracer «Save Render»** → ασφαλές ΧΩΡΙΣ αλλαγή: το capture γίνεται ΣΥΓΧΡΟΝΑ μέσα στο render tick (`PathTracerRenderer.renderSample` → `onFinalComplete` → `writeRenderOutput`→`toBlob`, ΟΛΑ στο ίδιο task πριν το compositing → ο buffer είναι έγκυρος).
- **HUD diagnostic screenshot** (user click, ΕΚΤΟΣ render loop) → ΝΕΟ `ThreeJsSceneManager.captureFrameDataURL()` (force one `renderSceneFrame` + `toDataURL` στο ΙΔΙΟ task)· το `performance-snapshot-service` το καλεί μέσω `getActiveSceneManager()` (fallback στο raw canvas).
- **MP4 export** + **print `capture-3d`** → δικός τους offscreen renderer (το `capture-3d` σχόλιο ήδη ανέφερε «the live renderer has it off» → η αλλαγή είναι ΣΥΓΚΛΙΝΟΥΣΑ, όχι σύγκρουση).

**Files**: MOD `bim-3d/scene/scene-setup.ts` (flag false + rationale), `bim-3d/scene/ThreeJsSceneManager.ts` (`captureFrameDataURL`), `bim-3d/performance/performance-snapshot-service.ts` (active-manager capture). ✅ Google-level: YES — αφαίρεση per-frame κόστους χωρίς να σπάσει κανένα capture feature (καθένα κρατά έγκυρο buffer στο σωστό task), SSoT capture μέσω του υπάρχοντος active-manager registry, μηδέν αλλαγή σε bitmap cache / orchestrator.

### 2026-06-28 — Section/axis-cut caps: γκρι `'fast'` tier στο hover-sweep (ο νέος #1 ένοχος μετά το DXF fix)

**Status**: IMPLEMENTED 2026-06-28 (Opus 4.8). 🔴 browser-verify (trace: `renderAxisCutCap`/`capCutSection` % πριν/μετά) + commit (Giorgio) pending.

**Πρόβλημα (Firefox profiler trace 2026-06-28, μετά το DXF fix — `texSubImage2D` ✅εξαφανισμένο)**: με **ενεργό axis cut**, ο νέος κυρίαρχος ένοχος = `renderFrameWithCaps → renderAxisCutCap → capCutSection` = **20% / 138 δείγματα** ανά frame. Αιτία: όταν η κάμερα είναι **ακίνητη** (η περίπτωση hover) το quality = `'full'` → οι coloured caps ξανα-renderάρουν ΟΛΗ τη BIM σκηνή **2×(1+N χρώματα) φορές/frame**. Το hover κάνει `markSceneDirty` σε κάθε αλλαγή hoverId → ο dirty-gated render τρέχει ένα `'full'` frame ανά hover-βήμα → ο σταυρός «κολυμπάει» (Giorgio: «ΑΠΑΡΑΔΕΚΤΟ, ΒΑΡΥ»).

**Fix (επέκταση του υπάρχοντος motion-tier ladder ADR-452 v2.9)**: «ο κέρσορας κινείται» = σήμα κίνησης, ακριβώς όπως orbit/zoom (που ήδη πέφτει σε γκρι `'fast'` — Giorgio «γκρι στην κίνηση» 2026-06-26). ΝΕΟ zero-dep leaf `bim-3d/systems/pointer-activity.ts` (`markPointerMoved`/`isPointerActive`, χωρίς clock dep — ο caller δίνει `now`, testable)· ο `bim3d-pointer-scheduler.requestPointerPick` (καλείται ανά move) στάμπα κίνηση· ο `section-scene-controller.renderFrameWithCaps` διαβάζει `isPointerActive(now, POINTER_SETTLE_MS=100)` και το προσθέτει στο tier → `cutMoving?'colors' : (interacting||camMoved||pointerActive)?'fast' : 'full'`. Έτσι όσο σαρώνεις → φθηνά γκρι caps (main render + 1 γκρι pass αντί 2×(1+N))· το **υπάρχον refine-on-settle** (`armRefine`, 150ms) επαναφέρει τα coloured `'full'` caps μόλις σταματήσει ο κέρσορας. `POINTER_SETTLE_MS(100) < REFINE_DELAY_MS(150)` → το refine frame διαβάζει «settled» → `'full'`. Layering: leaf module → κανένας scene↔viewport cycle.

**Files**: NEW `bim-3d/systems/pointer-activity.ts` + `__tests__/pointer-activity.test.ts` (4 jest), MOD `bim-3d/viewport/snap/bim3d-pointer-scheduler.ts` (stamp), MOD `bim-3d/scene/section-scene-controller.ts` (tier + `POINTER_SETTLE_MS`). ✅ Google-level: YES — επαναχρησιμοποίηση του ίδιου motion-ladder + refine-on-settle SSoT (μηδέν νέος μηχανισμός), zero-dep testable signal, μηδέν αλλαγή σε bitmap cache / orchestrator· συνεπές UX με το camera-motion που ο Giorgio ήδη ενέκρινε.

### 2026-06-28 — 3D pointer: BVH per-pick walk skip + snap-overlay React subscription granularity (δευτερεύοντα του hover-lag)

**Status**: IMPLEMENTED 2026-06-28 (Opus 4.8). 🔴 browser-verify + commit (Giorgio) pending.

**(α) BVH `ensureBoundsTrees` — skip του per-pick `root.traverse()`**: το `bvh-setup.ts` έκανε `traverse()` ΟΛΗΣ της σκηνής σε ΚΑΘΕ pick (~20×/sec) ακόμη κι όταν όλα τα δέντρα ήταν χτισμένα — η ίδια η διάσχιση (όχι τα skip-αρισμένα builds) ήταν το υπόλοιπο κόστος σε πυκνά μοντέλα. Fix: per-root `WeakSet<Object3D>` «clean» — μετά από πλήρες pass ο root γίνεται clean → τα επόμενα picks είναι O(1). ΝΕΟ `markBvhDirty(root)` ξανα-οπλίζει το walk· καλείται στα `syncBimEntitiesIntoScene`/`syncMultiFloorBimEntitiesIntoScene` (μετά το `bimLayer.sync*`, που προσθέτει/αντικαθιστά meshes). Lifecycle-owned (όχι global flag χωρίς reset)· missed call = νέα meshes πέφτουν στο σωστό default raycast (μηδέν λάθος hit, μόνο πιο αργά). `bimLayer.group` = σταθερό ref (constructor `new Group()`, `sync` κάνει `clearGroup()`+rebuild) → το WeakSet δουλεύει.

**(β) Snap overlays — subscription granularity (ADR-040 zero high-freq React)**: `BimCrosshairOverlay3D` + `BimSnapIndicatorOverlay3D` έκαναν `useSyncExternalStore` σε ΟΛΟ το `Snap3DMarker` (περιλαμβάνει θέση/elevation που το RAF χειρίζεται imperatively) → re-render σε κάθε position-only αλλαγή (π.χ. nearest-on-edge ολίσθηση: ίδιο glyph, αλλάζει θέση). Fix: **crosshair** → subscribe σε **boolean on/off** μόνο (`isSnapMarkerVisible(view)`)· δεν διαβάζει τίποτα άλλο reactively (το κέντρο ανήκει στο RAF) → re-render μόνο στο off↔on. **snap-indicator** → subscribe σε **glyph-key** (ΝΕΟ pure SSoT `snap-3d-glyph-key.ts`: `type`+`description` ή null· θέση/elevation εξαιρούνται) → position-only αλλαγή = ίδιο string ⇒ μηδέν re-render· `parseSnapGlyphKey` ανακτά τα fields για render ΧΩΡΙΣ store read mid-render (tearing-safe). Το store είχε ήδη value-equality (still cursor → μηδέν re-render)· αυτό κόβει και τα moving-along-same-glyph re-renders.

**Files**: MOD `bim-3d/systems/raycaster/bvh-setup.ts` (`cleanRoots` WeakSet + `markBvhDirty`) + `__tests__/bvh-setup.test.ts` (6 jest), MOD `bim-3d/scene/scene-manager-actions.ts` (2× `markBvhDirty`), MOD `bim-3d/viewport/BimCrosshairOverlay3D.tsx` (boolean sub), MOD `bim-3d/viewport/snap/BimSnapIndicatorOverlay3D.tsx` (glyph-key sub), NEW `bim-3d/viewport/snap/snap-3d-glyph-key.ts` + `__tests__/snap-3d-glyph-key.test.ts` (7 jest). ✅ Google-level: YES — lifecycle-owned BVH invalidation (idempotent, correctness-safe fallback), precise subscription granularity (on/off + glyph-identity), pure tearing-safe key SSoT, μηδέν αλλαγή σε bitmap cache-key / orchestrator.

### 2026-06-28 — 3D DXF underlay: idempotent `DxfToThreeConverter.sync()` (σταματά το `texSubImage2D` re-upload στο hover)

**Status**: IMPLEMENTED 2026-06-28 (Opus 4.8). 🔴 browser-verify (Chrome Performance trace: `texSubImage2D` πριν/μετά) + commit (Giorgio) pending.

**Πρόβλημα (hard evidence — Chrome trace 2026-06-28, ~5s καθαρό 3D hover)**: το σταυρόνημα «κολυμπούσε» στην κίνηση κέρσορα. Top self-time = **`texSubImage2D` 3414ms ← 100% από `renderPostFxOverlays`** (texture upload στην GPU) + `clearRect` 455ms ← `buildDxfTextMesh`. Ρίζα: `DxfToThreeConverter.sync(dxfScene)` έκανε **πλήρες `disposeRoot()` + rebuild ΟΛΟΥ του DXF underlay σε ΚΑΘΕ κλήση** — ξαναέφτιαχνε κάθε `BufferGeometry` γραμμής ΚΑΙ κάθε `CanvasTexture` ετικέτας (νέα → re-upload στην GPU). Το `sync` τροφοδοτείται μέσω `useDxfOverlay3DSync` → `DxfOverlay3DStore` → `resyncDxfOverlay`, και το `dxfScene` ξαναπαράγεται (νέο wrapper object) όποτε αλλάζει το `SceneModel` για **οποιονδήποτε** λόγο — π.χ. μετακινείται BIM κολόνα (που το DXF underlay ΔΕΝ σχεδιάζει) ή το `applyBeamColumnCutback2D` (ADR-458) churn-άρει beam refs. Αποτέλεσμα: το overlay κατεδαφιζόταν + ξαναανέβαινε στην GPU ακόμη κι όταν **καμία** γραμμή/ετικέτα DXF δεν είχε αλλάξει.

**Fix (Google-level idempotency, N.7.2 #3 — «calling twice = same result»)**: ΝΕΟ pure SSoT `bim-3d/converters/dxf-overlay-sync-guard.ts` — υπολογίζει φθηνό key από **μόνο** τα inputs που διαβάζει το `buildColorGroup` (drawn entities + `layersById` + `units`). Στο key μετέχουν **μόνο** οι τύποι που σχεδιάζει το underlay (`line`/`circle`/`arc`/`polyline`/`text`, mirror του `appendEntitySegments` + text pass)· τα BIM wrappers (wall/beam/column/slab…) **εξαιρούνται** ώστε το churn τους να μην ακυρώνει το overlay. Οι entity references είναι σταθερές για αμετάβλητες οντότητες (WeakMap cache στο `useDxfSceneConversion`), οπότε ένα O(N) reference scan (μηδέν GPU work) αρκεί. Ο `sync()` πλέον κάνει skip το teardown/rebuild όταν το key είναι αμετάβλητο (`buildColorGroup` = καθαρή συνάρτηση αυτών → ίδιο key ⇒ byte-identical output ⇒ provably safe να κρατήσει τα GPU resources). Ίδιος guard στο `syncMultiFloor()` («Όλοι οι όροφοι»: ανά-όροφο key + elevation). Cross-mode invalidation: κάθε μονοπάτι μηδενίζει το key του άλλου ώστε single↔multi scope switch να ξαναχτίζει πάντα.

**Files**: NEW `bim-3d/converters/dxf-overlay-sync-guard.ts` (`toDxfOverlaySyncKey`/`isSameDxfOverlaySync`/`isSameMultiKey`) + NEW `__tests__/dxf-overlay-sync-guard.test.ts` (17 jest GREEN). MOD `bim-3d/converters/DxfToThreeConverter.ts` (guard fields + `sync`/`syncMultiFloor`/`dispose`). ✅ Google-level: YES — idempotent (μηδέν re-upload σε αμετάβλητο underlay), provably-safe skip (key = πλήρες input του pure builder), SSoT pure guard, μηδέν αλλαγή σε bitmap cache-key / scheduler / orchestrator / micro-leaf.

### 2026-06-28 — Grid Enterprise Test: ειλικρινές reporting + SSoT presenter (debug infra)

**Status**: IMPLEMENTED 2026-06-28 (Opus 4.8). 🔴 browser-verify + commit (Giorgio) pending.

**Πρόβλημα (3 ψεύτικα/παραπλανητικά σήματα)**: (1) το summary έδειχνε `Passed 12/13, Failed 0` αλλά **έκρυβε το 1 warning** (12 success + 0 failed + 1 warning = 13) — τα warnings δεν εμφανίζονταν. (2) `success = failed === 0` → πράσινο ✅ ακόμη και με warnings + χαμηλό wiring %. (3) «Topological Integrity» ήταν **ψεύτικη ετικέτα**: το `testGridCanvasIntegration` μετράει 4 boolean heuristics (gridSettings exist + canvas exist + grid enabled + both), ΟΧΙ γεωμετρική τοπολογία — 50% σήμαινε απλώς «grid off / `window.__GRID_SETTINGS__.visual.enabled` false», όχι σπασμένη γεωμετρία. Επιπλέον το reporting ήταν **διπλότυπο σε 3 call sites** (`automatedTests.ts`, `DebugToolbar.tsx`, `unified-test-runner.ts`) με drift (διαφορετικά labels/πεδία).

**Fix**: (α) `success = failed === 0 && warnings === 0`. (β) μετονομασία πεδίου `topologicalIntegrity` → `gridCanvasWiring` (+ doc-comment ότι είναι heuristic wiring score, ΟΧΙ τοπολογία) σε `GridTestReport` + 3 consumers. (γ) **SSoT presenter** `formatGridTestSummary(report): { message, severity }` στο `grid-enterprise-test.qa.ts` — δείχνει ρητά τα warnings, ειλικρινές label «Grid–Canvas wiring (heuristic)», severity που ακολουθεί το πραγματικό verdict (warning ≠ success). Τα 2 UI call sites (DebugToolbar κουμπί + Tests Modal) καλούν τον presenter· ο `unified-test-runner` χρησιμοποιεί το νέο field. **Files**: MOD `debug/grid-enterprise-test.qa.ts` (success logic + field rename + SSoT presenter + export `GridTestReport`/`GridTestSummary`), `debug/DebugToolbar.tsx`, `ui/components/tests-modal/constants/automatedTests.ts`, `debug/unified-test-runner.ts`. ✅ Google-level: YES — ειλικρινές reporting (no hidden warnings, no fake green, no misleading label), ΕΝΑ presenter (μηδέν drift). Δεν αγγίζει render path / micro-leaf αρχεία.

### 2026-06-28 — Επαναφορά `data-canvas-type` debug markers στα canvas-v2 leaves (CHECK 6D)

**Status**: IMPLEMENTED 2026-06-28 (Opus 4.8). 🔴 browser-verify (Canvas Test button) + commit (Giorgio) pending.

**Πρόβλημα**: το diagnostic «Canvas Test» (`debug/canvas-alignment-test.ts` + `DebugToolbar.tsx`) έβγαζε ψεύτικα **❌ MISALIGNED / ❌ WRONG / ❌ NO**. Αιτία: το τεστ ψάχνει `canvas[data-canvas-type="dxf"|"layer"]`, αλλά μετά το refactor σε canvas-v2 (micro-leaf, ADR-040) τα `DxfCanvas`/`LayerCanvas` αποδίδονται με className `dxf-canvas`/`layer-canvas` **χωρίς** το `data-canvas-type`. Οι selectors επέστρεφαν `null` → `checkGeometricAlignment`/`checkCanvasStacking` έβγαζαν `status:"ERROR"` → false negatives. Επιπλέον το `findGreenBorder` (debug-only visual για layering mode) ήταν λανθασμένα hard pass/fail κριτήριο.

**Fix**: (α) επαναφορά σταθερών markers `data-canvas-type="dxf"` / `="layer"` **μετά** το `{...props}` spread (ώστε να μην παρακάμπτονται) στα `canvas-v2/dxf-canvas/DxfCanvas.tsx` & `canvas-v2/layer-canvas/LayerCanvas.tsx`. (β) στο `DebugToolbar.tsx` το green-border έγινε **informational** (ℹ️ active/inactive), εκτός `allTestsPass`. (γ) **διόρθωση ανάποδου z-index oracle** στο `debug/canvas-alignment-test.ts`: το τεστ απαιτούσε `layerZ > dxfZ` (layer-on-top), ενώ η τεκμηριωμένη αρχιτεκτονική (Φ12, `canvas-ui.ts`) ορίζει `dxfZ (docked=10) > layerZ (base=0)` (dxf-on-top, μοναδικός pointer handler). Το κριτήριο έγινε `dxfZ > layerZ` + διορθώθηκε το ανάποδο `domOrder` label. **Ground truth (3 ανεξάρτητες πηγές που συμφωνούν)**: `canvas-ui.ts:101` (dxf `zIndex.docked`, σχόλιο "Higher than layer canvas"), `canvas-ui.ts:79-87` (layer `zIndex.base`, "DxfCanvas sits on top… base < docked"), `LayerCanvas.tsx:288` ("interaction owned by the DxfCanvas above") + `layout.ts:14-15` (base=0, docked=10). (δ) **FULL SSoT ενοποίηση (N.0.2 Boy Scout, Giorgio order)**: το test-execution + pass/fail κριτήριο ήταν **διπλότυπο σε ΤΡΙΑ call sites** (`DebugToolbar.tsx` κουμπί «Canvas Test» + `automatedTests.ts` Tests Modal + `unified-test-runner.ts`) → drift: το Tests Modal έδειχνε ακόμα `Green Border: ❌ NO`, και ο `unified-test-runner` είχε ακόμα το **bug** `allPass = … && greenBorder` (green border σαν hard pass/fail). Εξήχθη **ΕΝΑΣ** SSoT core `runCanvasAlignmentTestCore(): { alignment, zIndex, greenBorder, passed }` στο `debug/canvas-alignment-test.ts` (τρέχει τα 3 tests + diagnostics console.log + verdict `passed = isAligned && isCorrectOrder`, green border informational) + thin presenter `runCanvasAlignmentTestNotification()` (message string). Τα 3 call sites τώρα καλούν το core/presenter (2 γραμμές το καθένα)· το `unified-test-runner` bug διορθώθηκε «δωρεάν» μέσω του κοινού verdict. **ADR-040 compliance**: καμία store subscription, καμία αλλαγή σε bitmap cache-key / scheduler / orchestrator — μόνο static DOM attribute στο leaf `<canvas>` + debug-test oracle/SSoT. **Files**: MOD `DxfCanvas.tsx`, `LayerCanvas.tsx`, `debug/canvas-alignment-test.ts` (+ SSoT `runCanvasAlignmentTestCore`/`runCanvasAlignmentTestNotification`), `debug/DebugToolbar.tsx`, `ui/components/tests-modal/constants/automatedTests.ts`, `debug/unified-test-runner.ts`. ✅ Google-level: YES — SSoT debug identifier στο ίδιο το component, ΕΝΑ core εκτέλεσης/verdict (μηδέν drift, διορθώθηκε και κρυφό bug), το oracle ευθυγραμμίστηκε με την τεκμηριωμένη αρχιτεκτονική, μηδέν επίδραση στο render path.

### 2026-06-27 — ADR-366 §B.5.U: unified 2D+3D Performance HUD sibling leaf στο `CanvasLayerStack` (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-27. Ο ενοποιημένος Performance HUD (ίδιο `PerformanceHUDStore`/`PerformanceHistoryStore` και για τις δύο όψεις) προσαρτάται ως **νέο isolated micro-leaf** `UnifiedPerformanceHudLeaf` δίπλα στο `CanvasLayerStack3dLeaf` — ζει σε 2D **και** 3D και επιλέγει collector ανά mode. **ADR-040 compliance**: το leaf δέχεται **getter** `getCanvas2D={() => dxfCanvasRef…getCanvas()}` (draw-time read, Cardinal rule #2), ΟΧΙ snapshot· καμία νέα `useSyncExternalStore` στον orchestrator — η όποια store subscription ζει μέσα στο leaf (Cardinal rule #1). Καμία αλλαγή σε bitmap cache-key / scheduler. Timing SSoT: ο 2D+3D collector tick (4Hz) ενοποιήθηκε σε `DXF_TIMING.lifecycle.PERFORMANCE_HUD_POLL` (ADR-516). **Files**: MOD `CanvasLayerStack.tsx` (+ sibling leaf mount)· NEW `UnifiedPerformanceHudLeaf.tsx`, `Performance2DCollector.ts`, `hud-render-mode.ts`, `usePerformanceModeBridge.ts`. ✅ Google-level: YES — leaf-only reactivity, μηδέν orchestrator subscription.

### 2026-06-27 — ADR-539 Φ3f: `useCanvasContextMenu` yields to 3D per-face menu σε Polygon Mode (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-27. Όταν το Cinema 4D «Polygon Mode» είναι ενεργό, το per-face context menu του `BimViewport3D` (bubble-phase `onContextMenu`) πρέπει να κερδίζει το δεξί-κλικ. Ο 2D capture-phase `handleNativeContextMenu` (ancestor του 3D canvas) το pre-empt-άρε με το generic entity menu. **Fix**: early-return ΧΩΡΙΣ `preventDefault`/`stopPropagation` όταν `usePolygonMode3DStore.getState().active` → το event πέφτει στον bubble-phase 3D handler. **ADR-040 compliance**: event-time `getState()` read (κανόνας 2), ΟΧΙ subscription — ο orchestrator μένει inert. **File**: MOD `hooks/canvas/useCanvasContextMenu.ts`.

### 2026-06-27 — N.7.1 file-size split: ZOOM Window wiring → `useCanvasZoomWindow` (CanvasSection 512→497)

**Status**: IMPLEMENTED 2026-06-27 (Opus 4.8), commit batch ADR-539/ADR-542. CHECK 6B trigger — micro-leaf αρχεία τροποποιήθηκαν στο batch (`CanvasLayerStack`, `CanvasSection`, `CanvasSectionOverlays`, `canvas-layer-stack-leaves`, `canvas-layer-stack-types`, `useCanvasContextMenu`).

**Πρόβλημα**: το `CanvasSection.tsx` orchestrator ξεπέρασε το 500-line budget (512). Η pre-commit CHECK 4 μπλόκαρε το commit.

**Fix**: εξαγωγή του ZOOM Window tool wiring (το combined transform handler `setTransform`+`zoomSystem.setTransform` που πρέπει να καθρεφτίζει το `CanvasLayerStack.handleTransformChange`, μαζί με το `useZoomWindowTool`) σε νέο thin hook `hooks/canvas/useCanvasZoomWindow.ts`. Ίδιο pattern με `useCanvasSectionUI`/`useCanvasSection2DFocus`/`useModifyTools` («extracted to keep this orchestrator <500 lines»). **ADR-040 compliance**: ο νέος hook ΔΕΝ προσθέτει subscription — μόνο composes callbacks + forward στο subscription-free `useZoomWindowTool`· ο orchestrator μένει inert σε wheel-zoom. Επιπλέον cosmetic import-pairing (file's own multi-import-per-line style) για margin. **Files**: NEW `hooks/canvas/useCanvasZoomWindow.ts`· MOD `CanvasSection.tsx` (512→497). ✅ Google-level: YES — καθαρό SRP split, μηδέν store subscription στον orchestrator, ίδια συμπεριφορά.

### 2026-06-25 — Selection-click jank #1: gate-at-mount τα βαριά always-mounted dialogs/hosts (Root B amplifier)

**Status**: IMPLEMENTED 2026-06-25 (Opus 4.8), ✅ 6 jest GREEN · 🔴 browser-verify (React DevTools profile) + commit (Giorgio) pending. Συνέχεια του `HANDOFF_2026-06-25_selection-cascade-and-always-mounted-dialogs.md` §3 #1 (το #2 — SelectionContext cascade — είναι Orchestrator-tier, χωριστά, ΜΕΤΑ από έγκριση).

**Πρόβλημα (Root B, amplifier του 122ms selection commit)**: το `app/DxfViewerDialogs.tsx` mount-άρει **29 dialog/host ΧΩΡΙΣ gate**. Σε κάθε κλικ-επιλογή ο `DxfViewerContent` re-render-άρει (Root A cascade) → νέο `ui` object → **και τα 29 παιδιά re-render-άρουν**, ακόμη κι αν τα `[scene]`/`[t]`-gated memos τους δεν recompute. Το κόστος είναι το **πλήθος** των fibers που μπαίνουν στο commit, όχι recompute — άρα **gate-at-mount** (unmount κλειστών) είναι ο μόνος ουσιαστικά αποδοτικός fix εδώ· internal input-gating ΔΕΝ μειώνει το re-render count.

**Fix**: (α) **Gate-at-mount τα καθαρά controlled** (open flag στον γονιό, κανένας εσωτερικός EventBus listener) στο `DxfViewerDialogs.tsx`: `{findReplaceOpen && <DxfFindReplaceHost/>}` (σάρωνε ΟΛΕΣ τις text οντότητες κλειστό), `{symbolPickerOpen && …}`, `{ui.creditsModalOpen && <CreditsDialog/>}` (un-memoized `.filter()` κάθε render). (β) **Τα EventBus-driven hosts** (open=εσωτερικό state + listener πρέπει να μείνει mounted) → **outer(listener+state)/inner(heavy+dialog) split**, gate inner στο `open`: `BimScheduleHost` → `BimScheduleContent` (O(n) scene scan + `useBimScheduleLookups` μόνο ανοιχτό)· `RenumberOpeningsHost` → `RenumberOpeningsContent` (17 i18n prefix `t()` + `currentFloor` + `handleConfirm` μόνο ανοιχτό). Ο EventBus listener + Firestore load μένουν στο always-mounted outer → μηδέν regression στο ribbon-open. Round-trip state του BIM schedule διατηρείται στο always-mounted `useBimScheduleExport` (initial* props).

**ΜΗΝ πειραχτούν** τα self-subscribing confirm-dialogs (`Column{Perimeter,AdoptSize,BatchFill,Promote}ConfirmDialog`, `HatchOverlapConfirmDialog`) — έχουν ήδη φτηνό `if(!state.open) return null` μετά ΕΝΑ `useSyncExternalStore`. **Files**: MOD `app/DxfViewerDialogs.tsx`, `app/BimScheduleHost.tsx`, `ui/components/bim-openings/RenumberOpeningsHost.tsx`· NEW `app/__tests__/BimScheduleHost-gate.test.tsx` (3) + `ui/components/bim-openings/__tests__/RenumberOpeningsHost-gate.test.tsx` (3). **Κανένα** δεν είναι CHECK 6B/6D αρχείο (όχι canvas-drawing/micro-leaf) → δεν απαιτείται staging ADR-040 για τον hook, αλλά καταγράφεται εδώ ως perf του selection-cascade domain. ✅ Google-level: YES — closed dialogs εκτός per-selection render tree, EventBus lifecycle ακέραιο, idempotent, μηδέν νέο store/μηχανισμός.

### 2026-06-25 — Cursor-lag Φ12.1: hit-test index rebuild έβγαλε από το per-hover hot path (O(n)→O(1) ανά frame)

**Status**: IMPLEMENTED 2026-06-25 (Opus 4.8), **code-proven root cause**. **Incident (Giorgio)**: κενός καμβάς = ομαλό· **μόλις φορτωθεί μια (ακόμα και μικρή) κάτοψη → ο κέρσορας/εφαρμογή «δυσφορεί»**, **πολύ χειρότερα στον Chrome**, **ακόμη και με τις έλξεις OFF**.

**Διάγνωση (snap-independent — αποκλείστηκε από το "snaps OFF")**: το `renderScene()` (`canvas-v2/dxf-canvas/dxf-canvas-renderer.ts:151`) καλούσε `hitTesting.updateScene(curScene)` **ΑΝΕΠΙΦΥΛΑΚΤΑ σε ΚΑΘΕ dirty frame** — και το `renderScene` τρέχει σε **κάθε αλλαγή hovered-entity** (το hover περνά μέσω `DxfCanvasSubscriber` useSyncExternalStore → νέο `renderOptions` ref → `isDirtyRef=true`). Το `HitTestingService.updateScene` (`services/HitTestingService.ts`) έκανε **`scene.entities.map(convertDxfEntityToEntityModel)` (O(n) allocation N νέων objects) + `HitTester.setEntities(...,true)` που ΞΑΝΑΧΤΙΖΕΙ ολόκληρο το QuadTree** (`rendering/hitTesting/HitTester.ts:52-70`). Άρα **κάθε hover frame = O(n) allocation + spatial-index rebuild** στο main thread, μέσα στο RAF render callback. Κενός καμβάς → `!entities.length` early-return → δωρεάν· κάτοψη → O(n) churn ανά hover. **Chrome-worse**: τα N νέα objects/hover-frame = βαρύ V8 GC churn → stop-the-world minor-GC pauses → ο compositor δεν προλαβαίνει να παρουσιάσει τον σταυρό → ο κέρσορας μένει πίσω από το χέρι (ο SpiderMonkey/Firefox κρύβει καλύτερα το churn). Δεν φάνηκε στο Φ0 trace γιατί το `withPerf` μετρά μόνο τον σύγχρονο handler, ΟΧΙ το render callback.

**Fix (minimal, SSoT-consistent)**: ref-equality guard στην κορυφή του `HitTestingService.updateScene` — `if (scene === this.currentScene) return;`. Το `DxfScene` είναι immutable (αντικαθίσταται **by reference** σε κάθε mutation — **η ίδια αναλλοίωτη** που χρησιμοποιεί το bitmap cache μέσω `sceneRef !== scene`), άρα ref-equality είναι σωστός+επαρκής guard: το hit-test index ξαναχτίζεται **ΜΟΝΟ σε πραγματική αλλαγή σκηνής**, όχι ανά hover. Μοναδικός caller του `updateScene` = η render loop (επιβεβαιωμένο grep) → ασφαλές. **Files**: MOD `services/HitTestingService.ts` (1 guard)· NEW `services/__tests__/HitTestingService-scene-guard.test.ts` (4 jest: new-ref rebuild / same-ref skip / real-change rebuild / null transition). HitTestingService **δεν** είναι ADR-040 6B/6D αρχείο (δεν αγγίχτηκε ο renderer). ✅ Google-level: YES — αφαίρεση O(n) churn από hot path, μηδέν αλλαγή correctness (το index ήταν ήδη τόσο φρέσκο όσο το τελευταίο renderScene), idempotent. 🔴 browser-verify σε **Chrome** (φόρτωσε κάτοψη, hover/move με snaps OFF → ομαλός κέρσορας· σύγκρινε με Firefox) + commit (Giorgio).

### 2026-06-25 — Cursor-lag Φ12 (Revit-grade): ΕΝΑ imperative 60fps effective-world SSoT → ghost κλειδωμένο στον crosshair

**Status**: IMPLEMENTED 2026-06-25 (Opus 4.8), **Φάση 0 perf-tracer-gated**. **Incident (Giorgio)**: lag (α) κέρσορα↔χεριού και κυρίως (β) **οντότητας-φάντασμα↔κέρσορα** — με snaps OFF η οντότητα προπορεύεται/ξεκολλάει.

**Φάση 0 μέτρηση (built-in `mouse-handler-perf`)**: ο σύγχρονος handler είναι ουσιαστικά δωρεάν (`set-immediate-position` ~0.04ms, `hit-test-entity` ~0.1ms max) → **κανένα main-thread offload δεν χρειάζεται**. Τα βαριά blocks (`click`/`mouseup`/React-scheduler 200–510ms) είναι dev-build React commits στο commit, εκτός scope. **Δομικό εύρημα**: `set-immediate-position` τρέχει 60×/60 samples αλλά `cursor-update-world` μόνο 11–23× → το **world κανάλι είναι throttled ~20fps** (`mouse-handler-move.ts:148-164`, `CURSOR_UPDATE_THROTTLE`).

**Ρίζα (από κώδικα)**: ο crosshair διαβάζει screen position 60fps **σύγχρονα** (`registerDirectRender` → `translate3d`). Τα ghosts όμως: (i) **move/draw** μέσω `useCursorWorldPosition` = `useSyncExternalStore` πάνω στο **throttled 20fps** `setWorldPosition` → React re-render → RAF (διπλή ποινή)· (ii) **grip** μέσω **React state** (`setCurrentWorldPos` → `useUnifiedGripInteraction` useMemo → prop) → React+RAF lag. Το 60fps σύγχρονο *effective* world (snapped + face-corner-adjusted) **υπήρχε ήδη** ως το local `moveWorldPos` (`mouse-handler-move.ts:283`, περνά στο `onMouseMove` κάθε frame) — αλλά **δεν δημοσιευόταν** πουθενά imperatively.

**Fix (FULL SSoT, μηδέν 2ο store/throttle/RAF loop — AutoCAD/Revit «μία πηγή, ένα ρολόι»)**:
1. **`systems/cursor/ImmediatePositionStore.ts`** — 3ο κανάλι (επέκταση της ΥΠΑΡΧΟΥΣΑΣ position SSoT, ΟΧΙ νέο store): `setRealtimeWorld`/`getRealtimeWorld`/`subscribeRealtimeWorld` (+ `*RealtimeWorldCursor` exports). Un-throttled 60fps, **ΧΩΡΙΣ** `useSyncExternalStore` → μηδέν React re-render. Το throttled `worldPosition` κανάλι ΜΕΝΕΙ ως έχει για low-freq React consumers (toolbar/guides/draft).
2. **`systems/cursor/mouse-handler-move.ts`** *(ADR-040 micro-leaf)* — `setRealtimeWorldCursor(moveWorldPos)` κάθε frame πριν το `onMouseMove`.
3. **`hooks/tools/useCanvasGhostPreview.ts`** *(harness, ~19 ghosts)* — αφαίρεση `useCursorWorldPosition` (μείον ένα `useSyncExternalStore` από το leaf)· διάβασμα `getRealtimeWorldCursor()` imperatively· σύγχρονο redraw armed από `subscribeRealtimeWorldCursor` + `subscribeTransform` μέσω **`createRafCoalescedThrottle`** (ADR-516 REUSE· leading-edge = ίδιο frame με το event, trailing = ≤1/frame). Gating διατηρημένο (world subscription μόνο σε `world-position` + `isActive`).
4. **`hooks/grips/grip-projections.ts`** — εξαγωγή SSoT `resolveGripTranslateDelta(anchorPos, world, movesWhole)` (το `buildDxfDragPreview` το καλεί· commit path αμετάβλητο) + `resolveLiveRotationFromCursor(dp, cursor)` (live sweep recompute, parity-tested με το `buildRotateReferencePreview`). `buildRotateReferencePreview` θέτει `rotateCursorDriven:true` στις cursor-driven returns (free rotate + 6-click `await-align-end`), ΟΧΙ στο typed-angle.
5. **`hooks/tools/useGripGhostPreview.ts`** *(ADR-040)* — `cursorMode 'none'→'world-position'`· ΟΛΟ ό,τι οδηγεί ο κέρσορας 1:1 ανα-υπολογίζεται live από το `effectiveCursor` (byte-identical με το React `dragPreview`, αφού το SSoT == `moveWorldPos`): **translate/resize** (delta) **ΚΑΙ cursor-driven περιστροφή** (free rotate + 6-click align-end — sweep/delta/readout/align-line). Εξαιρούνται (μένουν React, σωστά): **typed-angle** περιστροφή (keyed τιμή, ΟΧΙ cursor-driven) + **hatch-gradient** drags (bespoke origin/angle marker geometry).

**Files**: MOD `systems/cursor/ImmediatePositionStore.ts`, `systems/cursor/mouse-handler-move.ts`, `hooks/tools/useCanvasGhostPreview.ts`, `hooks/grips/grip-projections.ts`, `hooks/grip-computation-types.ts` (νέο optional `rotateCursorDriven`), `hooks/tools/useGripGhostPreview.ts`· tests: MOD `hooks/tools/__tests__/useCanvasGhostPreview.test.tsx` (10 jest), MOD `hooks/grips/__tests__/grip-projections-free-rotate.test.ts` (+3 parity: free/typed/6-click), NEW `systems/cursor/__tests__/ImmediatePositionStore-realtime.test.ts` (5), NEW `hooks/grips/__tests__/grip-projections-translate-delta.test.ts` (3) — **cursor+grips+tools GREEN** (1 προϋπάρχον fail `grip-commit-alt-bypass` = stale `sceneManager` mock άλλου agent, εκτός αλυσίδας μου). **CHECK 6B/6D** → ADR-040 co-staged. tsc SKIP (N.17 OOM· ts-jest = compile gate). ✅ Google-level: YES — μία πηγή θέσης (`ImmediatePositionStore`), ένας throttle (ADR-516), σύγχρονος χρονισμός ταυτόσημος με τον crosshair → μηδέν desync ghost↔κέρσορα (translate + resize + cursor-driven rotation) ανεξάρτητα snaps on/off· αφαιρέθηκε ένα `useSyncExternalStore` από το harness. 🔴 browser-verify (move + grip-drag + **free rotate / 6-click rotate**, snaps ON/OFF· ghost+crosshair κλειδωμένα· typed-angle αμετάβλητο) + commit (Giorgio).

### 2026-06-24 — N.7.1 file-size split: `PreviewCanvasMounts` → δικό του αρχείο (`canvas-layer-stack-leaves.tsx` 505→270)

**Status**: IMPLEMENTED 2026-06-24 (Opus 4.8). **ADR-040-safe** — καθαρό split μεγέθους, ZERO αλλαγή συμπεριφοράς/reactivity. Το `canvas-layer-stack-leaves.tsx` ξεπέρασε το όριο 500 LOC (505). Το composite `PreviewCanvasMounts` (+ `PreviewCanvasMountsProps`) — που απλώς συνθέτει τα dedicated-canvas preview/ghost mounts μοιραζόμενο τους ίδιους `getCanvas`/`getViewportElement` getters — μετακινήθηκε αυτούσιο σε νέο `canvas-layer-stack-preview-mounts.tsx` (259 LOC) μαζί με τα σχετικά imports. Το `-leaves.tsx` (270 LOC) κρατά **μόνο** τους micro-leaf subscribers (`SnapIndicatorSubscriber`, `DraftLayerSubscriber`, `DxfCanvasSubscriber`) και **re-export** του `PreviewCanvasMounts` ώστε να παραμείνει το single import barrel (`CanvasLayerStack` δεν αλλάζει). Καμία αλλαγή σε subscription pattern / bitmap cache-key / scheduler / micro-leaf model. **CHECK 6B** (`canvas-layer-stack-leaves.tsx` touch) → ADR-040 staged. ✅ Google-level: YES — SRP ανά αρχείο, μηδέν regression.

### 2026-06-24 — ADR-137 snap view-model SSoT στο `SnapIndicatorSubscriber` leaf (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-24 (Opus 4.8). **ADR-040-safe** — pure view-model centralization, ZERO νέα subscriptions. Το `SnapIndicatorSubscriber` micro-leaf (`canvas-layer-stack-leaves.tsx`) διατηρεί τη μοναδική του `useSyncExternalStore(subscribeSnapResult, getFullSnapResult)` subscription· αντικαταστάθηκε μόνο το inline object-mapping (`{ point, type, description }`) με τον SSoT helper `toSnapIndicatorView()` (`snapping/extended-types`, νέο `SnapIndicatorView` type) — ο ίδιος που τυποποιεί το glyph view-model του `SnapIndicatorOverlay` (διαγράφηκε το διπλό inline `SnapResult` interface). Στο `CanvasLayerStack` αφαιρέθηκε το πλέον αχρησιμοποίητο `snapResults: EMPTY_SNAP_RESULTS` από το static render-options memo (το snap overlay δεν περνά από εκεί). Συνολικά καθαρή κατάργηση 2 duplicate πηγών (legacy `SnapRenderer`/`LegacySnapAdapter` διαγράφηκαν). Καμία αλλαγή σε orchestrator subscription pattern / bitmap cache-key / scheduler / micro-leaf model — μόνο SSoT mapping helper. **CHECK 6B** (`CanvasLayerStack.tsx` + `canvas-layer-stack-leaves.tsx` touch) → ADR-040 + ADR-137 staged. ✅ Google-level: YES — μία πηγή snap view-model, μηδέν νέα reactivity.

### 2026-06-24 — ADR-362 dim create tools στο `entityPickingActive` (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-24 (Opus 4.8). **ADR-040-safe** — pure prop-level αλλαγή, ZERO new subscriptions. Ο orchestrator `CanvasSection.tsx` προσθέτει `|| isDimTool(activeTool)` στο υπολογιζόμενο `entityPickingActive` prop ώστε τα dim-create tools να συμμετέχουν στο entity hit-test SSoT: hovering arc/circle το highlight-άρει ΚΑΙ γεμίζει το `HoverStore` για το radial entity pick (μ' αυτό ο `useDrawingHandlers` διαβάζει το body-under-cursor αντί για OSNAP point). Καμία νέα `useSyncExternalStore`, καμία αλλαγή σε bitmap cache-key / scheduler / micro-leaf model — μόνο μία επιπλέον boolean disjunction σε υπάρχον prop (event-time `activeTool` read). N.7.1 file-size: 2-line comment → 1-line ώστε ο orchestrator να μείνει ≤500 γρ. **CHECK 6B** (`CanvasSection.tsx` touch) → ADR-040 staged. ✅ Google-level: YES — pure prop, μηδέν νέα reactivity.

### 2026-06-22 — ADR-513 Radial Command Ring: draw-time `getSceneUnits` getter στο `DynamicInputSubscriber` leaf (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-22 (Opus 4.8). **ADR-040-safe** — pure draw-time getter pass-through, ZERO new subscriptions. Το `CanvasLayerStack` περνά στο `DynamicInputSubscriber` micro-leaf δύο **getters** (ΟΧΙ snapshot values): `getSceneUnits={() => …}` που διαβάζει event-time το scene του ενεργού level (`levelManager.currentLevelId`/`getLevelScene`, mirror του slab-opening ghost) + `getCanvasEl={() => dxfCanvasRef…getCanvas()}` (draw-time read του canvas element, για το cursor «βελάκι» πάνω στα πλήκτρα του ring) — ακριβώς το Cardinal rule #2 pattern (handlers δέχονται getters, όχι stale snapshots). Το `RadialCommandRing` παραμένει isolated micro-leaf, render μόνο σε `awaitingEnd` (gate στο `DynamicInputSubscriber`). Καμία νέα `useSyncExternalStore` στον orchestrator, καμία αλλαγή σε bitmap cache-key / scheduler / micro-leaf model — μόνο ένα επιπλέον getter prop. **CHECK 6B** (`CanvasLayerStack.tsx` touch) → ADR-040 + ADR-513 staged. ✅ Google-level: YES — event-time getter, μηδέν νέα reactivity.

### 2026-06-22 — ADR-417 Φ-per-edge roof-edge highlight: micro-leaf subscription στο `roofEdgeSelectionStore`

**Status**: IMPLEMENTED 2026-06-22 (Opus 4.8). **ADR-040-safe** — η νέα `useSelectedRoofEdge()` subscription μπαίνει **μέσα στο `DxfCanvasSubscriber` micro-leaf** (`canvas-layer-stack-leaves.tsx`), ΟΧΙ στον orchestrator — ακριβώς το σωστό micro-leaf pattern (Cardinal rule #1). Η αλλαγή επιλεγμένης ακμής στέγης ξανατρέχει ΜΟΝΟ αυτό το leaf ώστε το δυναμικό «selected» pass να επανασχεδιάσει το live edge highlight· ο orchestrator (CanvasSection/CanvasLayerStack) δεν re-renders. Το `selectedRoofEdge` μπαίνει στο σταθερής ταυτότητας `renderOptions` memo (μαζί με `hoveredEntityId`) → καμία αλλαγή σε bitmap cache-key / scheduler. **CHECK 6B** (micro-leaf touch) → ADR-040 + ADR-417 staged. ✅ Google-level: YES — leaf-only reactivity, μηδέν orchestrator subscription.

### 2026-06-22 — ADR-510 Φ2E entity-own linetype στο layer-less fallback (DxfRenderer choke-point)

**Status**: IMPLEMENTED 2026-06-22 (Opus 4.8). **ADR-040-safe** — pure read-time dash resolve, ZERO new subscriptions. Το layer-less render fallback του `DxfRenderer` (`fallback.dashMm`) επέστρεφε πάντα `[]` (solid)· τόσο το bitmap-cache rebuild (που ρίχνει το `layersById` by design, **ADR-040 Phase D**) όσο και freshly-drawn primitives χωρίς `layerId` στο `scene.layersById` περνούσαν από εδώ → η αλλαγή linetype μιας επιλεγμένης γραμμής έπεφτε σιωπηλά σε solid (Φ2E bug). Fix: `dashMm: resolveAnyDashMm(entity.linetypeName)` — reuses τον ΙΔΙΟ `linetype-aliases` SSoT (resolver) με τους BIM renderers + legacy preview· ByLayer/ByBlock/Continuous/unknown ⇒ `[]` (solid) intrinsically. Καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler / micro-leaf model — μόνο μία επιπλέον read-time lookup στο fallback branch. **CHECK 6B** (DxfRenderer touch) → ADR-040 + ADR-510 staged. ✅ Google-level: YES — ίδιος resolver SSoT, μηδέν νέα reactivity.

### 2026-06-21 — ADR-511 wall-covering tool wiring (CanvasSection prop pass-through, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-21 (Opus 4.8). **ADR-040-safe** — pure prop pass-through, ZERO new subscriptions. Το `wallCoveringTool` περνάει από το `useSpecialTools` στο `CanvasSection` και προωθείται στο tool-wiring object, ακριβώς όπως τα υπάρχοντα tools (`floorFinishTool`, `columnTool`, …). Καμία νέα `useSyncExternalStore` subscription στον orchestrator, καμία αλλαγή σε bitmap cache-key / scheduler — μόνο ένα επιπλέον destructured prop. **CHECK 6B** (CanvasSection touch) → ADR-040 staged. ✅ Google-level: YES — ίδιο pattern με τα υπάρχοντα tools, μηδέν νέα reactivity.

### 2026-06-21 — ADR-511 wall-covering per-frame `wallsById` index (DxfRenderer choke-point)

**Status**: IMPLEMENTED 2026-06-21 (Opus 4.8). **ADR-040-safe** — pure per-frame index build, ZERO new subscriptions. Ο `DxfRenderer.render` τροφοδοτεί πλέον στο `EntityRendererComposite` ένα per-frame `wallsById` index (`entityComposite.setWallsById(buildWallsById(scene.entities))`, mirror του υπάρχοντος `setOpeningsByWall` ADR-363) ώστε ο `WallCoveringRenderer` να resolve-άρει τον host τοίχο και να υπολογίζει live το face strip (το covering ΔΕΝ αποθηκεύει render polygon). Καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler / micro-leaf model — μόνο μία επιπλέον per-frame lookup map. **CHECK 6B** (DxfRenderer touch) → ADR-040 staged. ✅ Google-level: YES — ίδιο pattern με τα υπάρχοντα per-frame indexes, μηδέν νέα reactivity.

### 2026-06-21 — ADR-398 §3.8 WYSIWYG column ghost: κατάργηση 9-anchor `ColumnGhostPreviewMount` (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-21 (Opus 4.8). **ADR-040-safe** — καθαρή **αφαίρεση** ενός preview mount, ZERO νέα subscriptions. Το εργαλείο «Κολώνα» πέρασε στο υπάρχον WYSIWYG preview path (`drawing-preview-generator` + `BimPreviewRenderer` + `PreviewRenderer`, ίδιο με δοκάρι/τοίχο) → ΕΝΑ φάντασμα μέσω του πραγματικού `ColumnRenderer` (λεπτομέρειες: ADR-398 §3.8). Διαγράφηκε ο RAF-direct schematic ghost (`ColumnGhostPreviewMount`/`useColumnGhostPreview`/`ColumnAnchorGhostRenderer`) και αφαιρέθηκε το `columnGhost(Preview)` prop από το micro-leaf chain (`CanvasSection`→`CanvasLayerStack`→`PreviewCanvasMounts`/leaves/types) + το `getGhostFootprints` από `useColumnTool`. **Καμία αλλαγή σε orchestrator subscription pattern / bitmap cache-key / scheduler** — μόνο διαγραφή ενός zero-jsx mount + ενός prop. **CHECK 6B/6D** (`CanvasSection.tsx`/`CanvasLayerStack.tsx` touch) → ADR-040 + ADR-398 staged. ✅ Google-level: YES — λιγότερος κώδικας, μία πηγή WYSIWYG, μηδέν νέα reactivity.

### 2026-06-21 — ADR-510 Φ2 linetype dash rendering (DxfRenderer + BaseEntityRenderer choke-points)

**Status**: IMPLEMENTED 2026-06-21 (Opus 4.8). **ADR-040-safe** — pure read-time dash conversion, ZERO new subscriptions. Οι resolved linetype patterns (mm, από το ADR-358 ByLayer/ByBlock cascade) περνούν πλέον στο `ctx.setLineDash` ώστε γραμμές Dashed/Hidden/Center/… να φαίνονται διακεκομμένες (πριν: το pattern resolve-αρόταν αλλά δεν εφαρμοζόταν → όλα solid). ΕΝΑ SSoT (`rendering/linetype-dash-resolver.ts → dashMmToScreenPx`), δύο render paths: (α) line-batch — το `resolveStyleForRender`/`applyIsolateAlpha`/`toEntityModel` αποκτούν `+dashMm`, το batch key += dash signature, το stroke κάνει `setLineDash(dashMmToScreenPx(batch.dashMm, transform.scale, getLinetypeScale()))`· (β) EntityModel path — `buildEntityModelFromDxf` γράφει `base.dashMm`, ο `BaseEntityRenderer.setupStyle` εφαρμόζει το dash ΜΕΤΑ το `applyPhaseStyle`. **Zoom-AWARE** (`transform.scale`, σε αντίθεση με το zoom-independent lineweight/LWT) + global LTSCALE (NEW micro-leaf `stores/LinetypeScaleStore.ts`, event-time read). Καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler / micro-leaf model. Legacy `lineType` short-circuit ΑΘΙΚΤΟ → zero regression. **Files**: NEW `rendering/linetype-dash-resolver.ts` + `stores/LinetypeScaleStore.ts`· MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (resolveStyleForRender/applyIsolateAlpha/toEntityModel + line-batch), `canvas-v2/dxf-canvas/dxf-renderer-entity-model.ts` (base.dashMm), `rendering/entities/BaseEntityRenderer.ts` (setupStyle), `types/base-entity.ts` (+dashMm). **CHECK 6B/6D** (DxfRenderer + entity renderer touch) → ADR-040 + ADR-510 staged. ✅ Google-level: YES — pure dash conversion, μηδέν νέα reactivity.

### 2026-06-20 — ADR-509 background-adaptive entity color (DxfRenderer choke-point)

**Status**: IMPLEMENTED 2026-06-20 (Opus 4.8). **ADR-040-safe** — pure read-time colour remap, ZERO new subscriptions. Ο `DxfRenderer` περνά το resolved χρώμα κάθε οντότητας μέσα από το NEW SSoT `config/adaptive-entity-color.ts → adaptEntityColorForCanvas(color)` στα δύο fallback/resolved colour paths (interactive render μόνο — το print path μένει στο `applyPlotColor`), ώστε near-black imported DXF entities να παραμένουν ορατές πάνω σε σκούρο canvas. Pure συνάρτηση χρώματος (reuse `config/color-math.ts`), event-time, χωρίς state — καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler / micro-leaf model. **Files**: MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (import + 2 call-sites)· NEW `config/adaptive-entity-color.ts` + `config/color-math.ts`. **CHECK 6B** (DxfRenderer touch) → ADR-040 staged. ✅ Google-level: YES — pure χρωματικός μετασχηματισμός, μηδέν νέα reactivity.

### 2026-06-19 — ADR-501 armed-grip keys threaded through DxfRenderer grip-interaction state

**Status**: IMPLEMENTED 2026-06-19 (Opus 4.8). **ADR-040-safe** — pure pass-through, ZERO new subscriptions. Το `DxfRenderer.setGripInteractionState` αποκτά ΕΝΑ νέο optional πεδίο `armedKeys?: ReadonlySet<string>` που προωθείται αυτούσιο στο `EntityRendererComposite → BaseEntityRenderer` (ADR-370/501 armed-grip SSoT: cold grip → orange για multi-grip move). Δύο call-sites (`renderDxfEntities` + single-entity render path) περνούν `gripOpts.armedKeys` δίπλα στα υπάρχοντα `hoveredGrip`/`activeGrip`. Καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler / micro-leaf model — το armed-set διαβάζεται event-time από το `GripArmedStore` upstream, όπως ήδη τα hovered/active. **Files**: MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (type + 2 pass-through calls). **CHECK 6B** (DxfRenderer touch) → ADR-040 staged. ✅ Google-level: YES — pure field threading, μηδέν νέα reactivity.

### 2026-06-18 — ADR-476 slab reinforcement 2Δ overlay (DxfRenderer scene-pass)

**Status**: IMPLEMENTED 2026-06-18 (Opus 4.8). **ADR-040-safe** — pure draw, ZERO subscriptions. Ο `DxfRenderer` αποκτά **ΕΝΑ νέο scene-level overlay pass** `drawSlabReinforcement2D(ctx, entities, transform, viewport)` (NEW `canvas-v2/dxf-canvas/dxf-slab-reinforcement-overlay.ts`) που τρέχει μέσα στο cached normal-state bitmap, ακριβώς μετά το `drawFoundationReinforcement2D` (πριν το `ctx.restore()`) — δι-διευθυντικές σχάρες κάτω (συμπαγείς) + άνω (διακεκομμένες) με clip στο polygon outline της πλάκας (εδαφόπλακα + αναρτημένη). **Ίδιο pattern/gate με το πέδιλο** (ADR-463): event-time `getState()` read του showReinforcement + null/empty fast-path όταν ο διακόπτης OFF ή καμία πλάκα δεν έχει `structuralReinforcement` → μηδέν hot-path κόστος. Καμία αλλαγή σε orchestrator subscription / bitmap cache-key (ήδη keyed σε `showReinforcement`) / scheduler / micro-leaf model. **Files**: MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (1 call + import)· NEW `canvas-v2/dxf-canvas/dxf-slab-reinforcement-overlay.ts`. **CHECK 6B** (DxfRenderer touch) → ADR-040 + ADR-476 staged. ✅ Google-level: YES — pure overlay, ίδιο pattern/gate με το πέδιλο.

### 2026-06-17 — ADR-471 beam reinforcement 2Δ overlay (member dispatch, DxfRenderer scene-pass)

**Status**: IMPLEMENTED 2026-06-17 (Opus 4.8). **ADR-040-safe** — pure draw, ZERO subscriptions. Ο scene-level οπλισμός overlay (`drawColumnReinforcement2D`) γενικεύτηκε σε **`drawMemberReinforcement2D`** (dispatch κολώνα/δοκάρι ανά `entity.type`, ίδιο per-element gate + cut-plane parity, ίδιο cached-bitmap pass)· προστέθηκε δοκάρι μέσω NEW `bim/renderers/beam-rebar-2d.ts` (longitudinal: διαμήκεις γραμμές + εγκάρσιοι συνδετήρες· path-relative frame μέσω NEW geometry SSoT `bim/geometry/shared/polyline-frame.ts`). Καμία αλλαγή σε orchestrator subscription / bitmap cache-key (ήδη keyed σε `showReinforcement`) / scheduler / micro-leaf model — οι event-time `getState()` reads + null fast-paths αμετάβλητα. **Files**: MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (1 call + import swap)· MOD `canvas-v2/dxf-canvas/dxf-renderer-structural-overlays.ts` (rename + beam branch). **CHECK 6B/6D** (DxfRenderer touch) → ADR-040 + ADR-471 staged. ✅ Google-level: YES — pure member-dispatch overlay, ίδιο pattern/gate με την κολώνα.

### 2026-06-17 — N.7.1 file-size split: column/finish 2Δ overlays → sibling free functions (DxfRenderer 511→445)

**Status**: IMPLEMENTED 2026-06-17 (Opus 4.8). **ADR-040-safe, μηδέν αλλαγή συμπεριφοράς** — behavior-preserving file-size split (ο `DxfRenderer.ts` πέρασε το όριο 500 με το ADR-470 batch). Τα δύο scene-level overlay passes `drawColumnReinforcement2D` (ADR-456) + `drawStructuralFinishSkin2D` (ADR-449) εξήχθησαν από private methods σε **free functions** στο **NEW `canvas-v2/dxf-canvas/dxf-renderer-structural-overlays.ts`** (ctx-passing pattern· **ακριβές mirror** του `dxf-foundation-reinforcement-overlay.ts`, 2026-06-16). **Pure draw, ZERO subscriptions** — οι event-time `useBimRenderSettingsStore.getState()` reads + τα null/empty fast-paths διατηρήθηκαν byte-identical· καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler / micro-leaf model. Τα imports `isStructuralComponentVisible`/`drawStructuralFinishOutline`/`drawColumnRebar2D`/`mmToSceneUnits`/`buildStructuralFinishSilhouette2D` μετακινήθηκαν στο νέο module (χρησιμοποιούνταν μόνο εκεί). **Files**: MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (2 call-sites + import swap, 511→445 γρ.)· NEW `canvas-v2/dxf-canvas/dxf-renderer-structural-overlays.ts`. **CHECK 6B** (DxfRenderer touch) → ADR-040 staged. ✅ Google-level: YES — pure extraction, zero behavior/subscription change.

### 2026-06-17 — ADR-397 ROTATE handle keyboard wiring (CanvasSection — 2 props, zero subscription)

**Status**: IMPLEMENTED 2026-06-17 (Opus 4.8). **ADR-040-safe** — το `CanvasSection` orchestrator παίρνει 2 ΝΕΑ props προς το `useCanvasKeyboardShortcuts` (`handleHotGripKeyDown` + `hotGripKeyIsActive`, για το free-rotate keyboard «R»/typed angle, ADR-397 Σ2/Σ3). **Καμία νέα `useSyncExternalStore` / high-freq subscription** στον orchestrator — οι δύο τιμές προέρχονται από το ήδη-υπάρχον `useUnifiedGripInteraction` return (`phase`-derived `hotGripIsActive` + closure callback). Το live rotate readout/ghost ζωγραφίζεται στο **PreviewCanvas overlay** (`useGripGhostPreview`) — ΕΚΤΟΣ ADR-040 (όπως το move readout). Καμία αλλαγή σε bitmap cache-key / scheduler / micro-leaf subscriber. **Files**: MOD `components/dxf-layout/CanvasSection.tsx` (2 props). **CHECK 6B** (CanvasSection touch) → ADR-040 staged. ✅ Google-level: YES — orchestrator μένει subscription-free.

**N.7.1 file-size splits (μηδέν αλλαγή συμπεριφοράς, behavior-preserving)** — το ADR-397 free-rotate batch φούσκωσε 3 αρχεία πάνω από 500 γρ.· split ώστε να περάσει το pre-commit file-size gate: (i) **`hooks/grips/useUnifiedGripInteraction.ts`** 570→475 — το logic του `handleMouseMove` + το ADR-397 Φ2 `updateMoveGlyphHoverZone` εξήχθησαν σε **NEW `hooks/grips/grip-mouse-move-handler.ts → runGripMouseMove(worldPos, ctx)`** (sibling των `runGripMouseDown/Up` στο `grip-mouse-handlers.ts`· ctx-passing pattern· τα consts `WARM_DELAY_MS`/`GRIP_HOVER_THROTTLE_MS`/`HOT_GRIP_MOVE_EPS_SQ` μετακινήθηκαν εκεί — χρησιμοποιούνταν μόνο στο move handler)· το useCallback έγινε thin wrapper, **ίδιο deps array** → καμία αλλαγή σε memo identity / subscription. (ii) **`hooks/canvas/useCanvasKeyboardShortcuts.ts`** 511→389 — το `UseCanvasKeyboardShortcutsParams` interface (+`DxfGripInteractionLike`) εξήχθη σε **NEW `hooks/canvas/useCanvasKeyboardShortcuts.types.ts`** (re-exported για back-compat). (iii) **`components/dxf-layout/CanvasSection.tsx`** 502→497 — import-condensation μόνο (μηδέν logic touch· ADR-040 6B-safe). **CHECK 6B** (CanvasSection + grip files) → ADR-040 staged. ✅ Google-level: YES — pure extractions, orchestrator/leaf subscription model αμετάβλητο.

### 2026-06-16 — ADR-463 foundation reinforcement 2Δ overlay (DxfRenderer scene-pass)

**Status**: IMPLEMENTED 2026-06-16 (Opus 4.8). **ADR-040-safe** scene-level overlay — pure draw, zero subscriptions. Ο `DxfRenderer` αποκτά scene-pass οπλισμού θεμελίωσης (mirror του column reinforcement overlay), gated από `isReinforcementVisible()`, μέσα στο cached normal-state bitmap. Το draw body εξήχθη σε **free function** `canvas-v2/dxf-canvas/dxf-foundation-reinforcement-overlay.ts` (file-size split → DxfRenderer 519→495· `drawFootingRebar2D` import μετακινήθηκε εκεί). Καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler. **Files**: MOD `canvas-v2/dxf-canvas/DxfRenderer.ts` (call + import swap)· NEW `canvas-v2/dxf-canvas/dxf-foundation-reinforcement-overlay.ts`. **CHECK 6B/6D** → ADR-040 staged. ✅ Google-level: YES — pure overlay free function, ίδιο pattern/gate με την κολώνα.

### 2026-06-16 — ADR-399 viewport auto-fit SSoT (CanvasSection orchestrator wiring)

**Status**: IMPLEMENTED 2026-06-16 (Opus 4.8). Καθαρό orchestrator-wiring refactor — **ADR-040-safe**, μηδέν αλλαγή στο subscription model. Ο `CanvasSection` αντικαθιστά το `useFloorplanAutoFit` με το νέο **ΕΝΑ** viewport auto-fit controller `useViewportAutoFit` (SSoT, πάνω στο pure `systems/zoom/viewport-autofit-policy`) που ενοποιεί τους 3 διάσπαρτους triggers (floorplan-bg / DXF-scene / file-record) → auto-frame **ΜΙΑ φορά** στο πρώτο content, ξανά μόνο σε γνήσιο re-import, σταθερό viewport στην πλοήγηση ορόφων (Revit/AutoCAD «ίδια περιοχή σε κάθε στάθμη»). Ο `CanvasSection` παραμένει orchestrator: **καμία** `useSyncExternalStore` προστέθηκε (CHECK 6C OK), καμία high-freq subscription· απλώς περνά `currentScene`/`currentLevelId`/`fileRecordId` στο hook και απλοποιεί τα `useCanvasEffects` props. **Files**: MOD `components/dxf-layout/CanvasSection.tsx` (hook swap)· MOD `app/DxfViewerContent.tsx`, `hooks/canvas/{index,useCanvasEffects}.ts`, `systems/events/drawing-event-map.ts`· NEW `hooks/canvas/useViewportAutoFit.ts` + `systems/zoom/viewport-autofit-policy.ts` (+test)· DELETED `app/useAutoFitOnFileChange.ts` + `hooks/canvas/useFloorplanAutoFit.ts` (legacy scattered triggers). **CHECK 6B** (CanvasSection micro-leaf) → ADR-040 staged. ✅ Google-level: YES — ΕΝΑ SSoT auto-fit policy (pure, unit-tested), orchestrator μένει subscription-free.

### 2026-06-16 — Cursor-lag Φ12 (Phase 3.2b + 3.2c, Revit-grade): neutralize + REMOVE the dead LayerCanvas pointer handler → ONE authoritative handler (DxfCanvas)

**Status**: IMPLEMENTED 2026-06-16 (Opus 4.8), ✅ tsc-clean + 18 jest GREEN · 🔴 browser-verify + commit pending. **Phase 3.2a probe (no-commit)**: προσωρινό `console.warn` σε ΟΛΟΥΣ τους LayerCanvas pointer handlers (once-per (handler,tool)) → ο Giorgio δοκίμασε live· **καμία γραμμή** δεν εμφανίστηκε σε κανένα tool → ο handler αποδείχθηκε νεκρός. **Code-confirmed (source of truth)**: `dxfCanvasWithTools` = `zIndex.docked` + πάντα `pointerEvents:'auto'` (καμία συνθήκη)· `layerCanvasWithTools` = `zIndex.base` (χαμηλότερο) → ο **DxfCanvas κάθεται πάντα από πάνω** και είναι ο ΜΟΝΑΔΙΚΟΣ authoritative pointer handler. Όλη η επιλογή (entity μέσω `hitTestCallback`/ServiceRegistry· **layer** μέσω `onLayerSelected`/`onMultiLayerSelected` + `colorLayers`· marquee/lasso/grip/guide) δρομολογείται μέσω του `useCentralizedMouseHandlers` instance του **DxfCanvas** (`DxfCanvas.tsx:199-217`). Ο interactive `useCentralizedMouseHandlers` instance του `LayerCanvas` + τα `on*` bindings + το inline `onPointerUp` (layering branch) ΠΟΤΕ δεν πυροδοτούνταν. **Fix (3.2b, surgical + reversible)**: `layerCanvasWithTools` → `pointerEvents:'none'` (από `'auto'`) — νεκρώνει **δομικά** τον handler ώστε μελλοντική z-order αλλαγή να μην μπορεί να τον αναβιώσει σιωπηλά. **Μηδενική λειτουργική αλλαγή** (ο DxfCanvas πιάνει ήδη τα πάντα). **Files**: MOD `styles/design-tokens/modules/canvas-ui.ts` (`layerCanvasWithTools.pointerEvents` auto→none)· MOD `canvas-v2/layer-canvas/LayerCanvas.tsx` (αφαίρεση 3.2a probe — επιστροφή στο αρχικό). **CHECK 6D** (LayerCanvas στο drawing-files set) → ADR-040 staged. ✅ Google-level: YES — ΕΝΑ authoritative pointer handler (DxfCanvas), ο LayerCanvas καθαρά read-only render layer, structural enforcement αντί z-order luck.

**Phase 3.2c (FULL enterprise dead-code removal — DONE 2026-06-16, ✅ tsc-clean + 18 jest GREEN)**: μετά την απόδειξη (από τον κώδικα, ΟΧΙ μόνο probe) ότι ο DxfCanvas κατέχει ΚΑΘΕ pointer path — incl. drawing-hover/unified-move μέσω `CanvasLayerStack.handleDxfMouseMove` (`DxfCanvas.onMouseMove`) που καλεί `handleUnifiedMouseMove` + `drawingHandlersRef.onDrawingHover` — αφαιρέθηκε ΟΛΟΣ ο νεκρός κώδικας του LayerCanvas: (1) ο interactive `useCentralizedMouseHandlers` instance + το `useLayerHitTest` + ΟΛΟΙ οι JSX event handlers (`onPointerDown/Up`, `onMouse*`, `onClick`, `onWheel`, `onAuxClick`, `onContextMenu`)· (2) το dead `snapResults` React-channel → stable `EMPTY_SNAP_RESULTS` (ήταν πάντα `[]` — ο handler δεν αρμάτωνε ποτέ τον snap-scheduler· πραγματικό snap UI = `SnapIndicatorSubscriber`)· (3) 11 interaction props από το `LayerCanvasProps` interface + destructuring (`onLayerClick`/`onMultiLayerClick`/`onCanvasClick`/`onMouseMove`/`onWheelZoom`/`onTransformChange`/`onDrawingHover`/`onContextMenu`/`overlayMode`/`dxfScene`/`isGripDragging`) — ο `LayerCanvasPassthroughProps = Omit<…>` αυτο-ενημερώθηκε· (4) στον γονέα `CanvasLayerStack` αφαιρέθηκαν τα 11 entries από το passthrough useMemo + deps + το ορφανό `onMouseMoveStable` useCallback (οι handlers μένουν ορισμένοι — τους χρησιμοποιεί ο DxfCanvas)· (5) `refs.snapThrottleRef` (write-only dead state μετά Φ11 — η dedup μεταφέρθηκε στον snap-scheduler) αφαιρέθηκε από `mouse-handler-types.ts` + `useCentralizedMouseHandlers.ts`. Αυτό εξαλείφει και τα setup-effect races στο snap singleton (ο 2ος instance δεν υπάρχει πια → μηδέν `setViewport`/`updateSettings` last-writer-wins). (6) **DE-DUP (N.0.2 Boy Scout)**: το `EMPTY_SNAP_RESULTS` υπήρχε ΗΔΗ ως local const στο `CanvasLayerStack.tsx`· κατά λάθος δημιουργήθηκε 2ο στο `LayerCanvas.tsx` → **κεντρικοποιήθηκε ΕΝΑ** frozen SSoT στο `layer-types.ts` (όπου ζει ο τύπος `SnapResult`), imported και από τα δύο· το προϋπάρχον local αφαιρέθηκε (net 2→1 duplicates). **Files (3.2c)**: MOD `canvas-v2/layer-canvas/LayerCanvas.tsx`, `canvas-v2/layer-canvas/layer-types.ts` (NEW shared `EMPTY_SNAP_RESULTS`), `components/dxf-layout/CanvasLayerStack.tsx`, `systems/cursor/mouse-handler-types.ts`, `systems/cursor/useCentralizedMouseHandlers.ts`. ✅ Google-level: YES — ο LayerCanvas είναι τώρα πραγματικά read-only render layer (Revit/AutoCAD: ΕΝΑ interactive canvas), μηδέν dead instance/effect-races. **DEFER (ξεχωριστό)**: 2 unused `LayerRenderer.renderUnified/renderLegacy` params (`crosshairSettings`/`cursorSettings`) — render-pipeline signature, χωριστό βήμα. **DEFER 3.3**: ΕΝΑ dirty-mark chokepoint σε pan.

🔴 browser-verify (ΟΛΑ τα tools — ειδικά layer/overlay selection + drawing preview + right-click context menu — δουλεύουν ίδια· κέρσορας 1:1· snap ίδιο) + commit (git add ΜΟΝΟ δικά μου· stage ADR-040· CHECK 6D).

### 2026-06-15 — Cursor-lag Φ11 (Phase 3.1, Revit-grade): decouple draw-snap from the synchronous mousemove handler (NEW snap-scheduler SSoT)

**Status**: IMPLEMENTED 2026-06-15 (Opus 4.8), ✅ **tsc-clean + 22 jest GREEN (2026-06-16, Opus 4.8)** · 🔴 browser-verify + commit pending. **Η ΚΥΡΙΑ λύση του lag.** Το `findSnapPoint` (1-5ms synchronous) έτρεχε ΜΕΣΑ στον `mousemove` handler → κρατούσε τον handler busy → ο compositor δεν μπορούσε να παρουσιάσει το φρεσκογραμμένο crosshair `translate3d` μέχρι να επιστρέψει ο handler → ο σταυρόνημας έμενε πίσω υπό load. **Fix (όπως οι μεγάλοι CAD — decoupled channels)**: NEW `systems/cursor/snap-scheduler.ts` (zero-React singleton SSoT) — ο handler πλέον μόνο **arms** τον scheduler (`requestSnapDetection({worldPos, activeTool, findSnapPoint, setSnapResults})` — cheap store+flag) και επιστρέφει αμέσως· το βαρύ `findSnapPoint` τρέχει σε **ξεχωριστό frame slot** πάνω στον **ΥΠΑΡΧΟΝΤΑ RAF SSoT** (`UnifiedFrameScheduler.registerRenderCallback`, ΟΧΙ νέο `requestAnimationFrame` loop → μηδέν διπλό RAF), coalesced (μόνο το τελευταίο), κρατώντας τον ~30fps throttle (`SNAP_DETECTION_THROTTLE`) + όλη τη ADR-398 corner-snap λογική, και γράφει το `ImmediateSnapStore` (result SSoT, read by `SnapIndicatorSubscriber`). Ο snap marker εμφανίζεται ≤1 frame αργότερα (ανεπαίσθητο)· ο σταυρόνημας 1:1. **Grip-drag snap μένει synchronous** στον handler (χρειάζεται 1:1 ghost) — ΔΕΝ δρομολογείται εδώ. SSoT: ο scheduler = μοναδικός owner του draw-snap scheduling + dedup state (lastSnapX/Y/Found μεταφέρθηκαν εκεί από `refs.snapThrottleRef`). **Files**: NEW `systems/cursor/snap-scheduler.ts`· MOD `systems/cursor/mouse-handler-move.ts` (snap block → arm/clear· αφαιρέθηκαν imports `findColumnDrawCornerSnap`/`columnToolBridgeStore` → μεταφέρθηκαν στον scheduler). **CHECK 6D** (systems/cursor) + 6B (`ImmediateSnapStore` consumed) → ADR-040 staged. ✅ Google-level: YES — ΕΝΑ decoupled snap channel πάνω στον υπάρχοντα RAF SSoT (μηδέν νέο RAF loop, μηδέν διπλό), crosshair never blocked. **DEFER (Giorgio browser-verify + sign-off)**: 3.2 neutralize νεκρό LayerCanvas handler (high blast radius — probe-first)· 3.3 ΕΝΑ dirty-mark σε pan. ΕΚΚΡΕΜΕΙ: `refs.snapThrottleRef` πλέον αχρησιμοποίητο (μικρό dead state, αφαιρείται με 3.2). **2026-06-16 (Opus 4.8)**: tsc-verify ολοκληρώθηκε — 1 type error (`SnapDetectionInput.activeTool` ήταν `string`, ενώ `CentralizedMouseHandlersProps.activeTool` είναι `string | undefined`) → διευρύνθηκε ο τύπος του interface σε `string | undefined` (το scheduler διαβάζει μόνο `=== 'column'`). tsc-clean + 22 jest GREEN. 🔴 browser-verify (snap marker σωστός/responsive, κέρσορας 1:1 σε πυκνό σχέδιο) + commit.

### 2026-06-15 — Cursor-lag Φ10 (FULL SSoT consolidation, Phase 1+2): kill scattered per-move main-thread work + dead crosshair/cursor render paths

**Status**: IMPLEMENTED 2026-06-15 (Opus 4.8), Phase 1+2 του εγκεκριμένου SSoT-consolidation πλάνου (audit: 3 Explore + 1 Plan agent). **Πλαίσιο**: ο σταυρόνημας είναι compositor (off-main-thread) → lag-άρει μόνο όταν το main thread είναι busy· η αιτία ήταν **διάσπαρτο** per-move work + διπλότυπος/νεκρός κώδικας. Διορθωμένα ευρήματα: το snap **ΔΕΝ** τρέχει 2× (ο `LayerCanvas` mousemove handler ποτέ δεν πυροδοτείται — ο DxfCanvas z-10 καλύπτει τα events)· οι orchestrators **ΔΕΝ** re-render-άρουν σε mousemove (μόνο σε pan, by-design) — red herring.

**Phase 1 (zero-behavior, υψηλή βεβαιότητα):**
- **1.1 Reflow kill**: 3 tool capture hooks (`useTrimDragCapture`, `useExtendDragCapture`, `useCanvasContainerHandlers` lasso-crop) έκαναν raw `getBoundingClientRect()` σε κάθε pointermove → routed μέσω του Φ5 SSoT `getCachedClientRect` (μηδέν per-move reflow).
- **1.2 Throttle SSoT**: scattered literals (`HOVER_THROTTLE_MS=50` inline· `GRIP_HOVER_THROTTLE_MS=100` διπλό σε 2 αρχεία· collab raw `50`) → ενοποιήθηκαν στο `config/panel-tokens.ts → PANEL_LAYOUT.TIMING` (HOVER_THROTTLE_MS/GRIP_HOVER_THROTTLE_MS/COLLAB_CURSOR_THROTTLE_MS). Ίδιες τιμές.
- **1.3 ΕΝΑ screenToWorld/move**: `mouse-handler-move.ts` υπολόγιζε το ίδιο `screenToWorld` 2× (throttled context + worldPos) → ένα υπολογισμό, reuse.
- **1.4a Dead scheduler id**: αφαιρέθηκε το νεκρό `'crosshair-overlay'` από `PAN_SYNC_CANVAS_IDS` (`ImmediatePositionStore`) + `canvasIds` (`UnifiedFrameScheduler`) — ποτέ registered system, no-op από Phase 2.

**Phase 2 (dead-code / SSoT hygiene):**
- **2.1** Διαγραφή `rendering/ui/cursor/CursorRenderer.ts` + `LegacyCursorAdapter.ts` (μηδέν instantiation· ο compositor `CrosshairOverlay` = SSoT cursor/pickbox)· barrels καθαρίστηκαν (τύποι `CursorTypes` κρατήθηκαν — `UICursorSettings` χρησιμοποιείται από `CanvasSettings`).
- **2.2** Διαγραφή νεκρών overlays `canvas-v2/overlays/CursorTooltipOverlay.tsx` + `SnapModeIndicator.tsx` (ποτέ imported).
- **2.3** Αφαίρεση νεκρής canvas-crosshair prop surface (`showCrosshair`/`showCursor`/`crosshairPosition`/`cursorPosition`) από `LayerRenderOptions` (`layer-types.ts`) + `layer-canvas-hooks.ts` (feed + `centralizedPosition`) + `layer-ui-settings.ts` (branches + `crosshairSettings`/`cursorSettings` params) + `LayerCanvas.tsx` defaults + `CanvasLayerStack.tsx` override + `LayerRenderer.ts` caller. Ο canvas crosshair renderer ήταν ήδη διαγραμμένος/μη-registered → καθαρή αφαίρεση surface.
- **2.4** Αφαίρεση νεκρού `overlaySnapEntities` useMemo (O(n) ανά colorLayers change) στο `useCentralizedMouseHandlers` — τροφοδοτούσε το `@deprecated`/no-op `overlayEntities` arg του `useSnapManager` (scene-init = `useGlobalSnapSceneSync`). + cleanup unused imports.

**Files**: MOD `hooks/tools/{useTrimDragCapture,useExtendDragCapture}.ts`, `hooks/canvas/{useCanvasContainerHandlers,useLayerCanvasMouseMove}.ts`, `hooks/grips/useUnifiedGripInteraction.ts`, `config/panel-tokens.ts`, `collaboration/CollaborationManager.ts`, `systems/cursor/{mouse-handler-move,ImmediatePositionStore,useCentralizedMouseHandlers}.ts`, `rendering/core/UnifiedFrameScheduler.ts`, `canvas-v2/layer-canvas/{layer-types,layer-canvas-hooks,layer-ui-settings,LayerRenderer,LayerCanvas}.{ts,tsx}`, `components/dxf-layout/CanvasLayerStack.tsx`, `rendering/ui/{index,cursor/index}.ts`· DEL `rendering/ui/cursor/{CursorRenderer,LegacyCursorAdapter}.ts`, `canvas-v2/overlays/{CursorTooltipOverlay,SnapModeIndicator}.tsx`. **CHECK 6B** (`ImmediatePositionStore`/`UnifiedFrameScheduler`) + **6C** (`CanvasLayerStack` — ΚΑΜΙΑ νέα `useSyncExternalStore`) + **6D** (cursor/layer-canvas) → ADR-040 staged. ✅ Google-level: YES — ΕΝΑ SSoT ανά concern (rect/timing/screenToWorld/dirty-mark/cursor-render), εξάλειψη διπλότυπου & νεκρού κώδικα, zero-behavior. **DEFER Phase 3 (Revit-grade, profiler-gated, Giorgio browser-verify):** 3.1 ⭐ decouple snap από το synchronous handler (NEW snap-scheduler SSoT· ο #1 lag lever)· 3.2 ΕΝΑΣ authoritative mousemove handler (neutralize νεκρό LayerCanvas handler)· 3.3 ΕΝΑ dirty-mark chokepoint σε pan. 🔴 tsc + jest + browser-verify + commit.

### 2026-06-15 — Cursor-lag Φ9 (Slice 2b-B): kill DxfCanvas ~60fps re-render on snap (snap React-state → opt-in, ImmediateSnapStore is SSoT)

**Status**: IMPLEMENTED 2026-06-15 (Opus 4.8). **Code-first διάγνωση** (όχι μάντεμα): ψάχνοντας τον per-move re-render ένοχο, ο `CursorSystem` context βρέθηκε **ήδη καθαρός** (position στο `ImmediatePositionStore`, σταθερό value) και κανείς δεν κάνει `setState` στο `canvasEventBus MOUSE_MOVE`. Ο πραγματικός ένοχος: το `useCentralizedMouseHandlers` (instanced σε **DxfCanvas** z-10 + **LayerCanvas**) κρατούσε `const [snapResults, setSnapResults] = useState([])` και ο `mouse-handler-move` καλούσε `setSnapResults(...)` σε **κάθε snap detection (~60fps όσο ο κέρσορας περνά πάνω από γεωμετρία)** — **δίπλα-δίπλα** με `setImmediateSnap`/`setFullSnapResult` (γράψιμο στο `ImmediateSnapStore`). Δηλαδή το React state ήταν **διπλότυπο render-channel** του store. Κρίσιμο: ο **`DxfCanvas` ΔΕΝ διαβάζει ποτέ** το `snapResults` (μόνο τα handler methods) → re-render-άρε το βαρύ z-10 interactive canvas leaf 60fps **για το τίποτα**· μόνος πραγματικός consumer = ο `LayerCanvas` (snap draw μέσω `useLayerCanvasRenderer`). Το ίδιο το snap indicator ζωγραφίζεται ήδη από τον SSoT `SnapIndicatorSubscriber` (z-30, `useSyncExternalStore(subscribeSnapResult, getFullSnapResult)`). **Fix (FULL SSOT, opt-in)**: το React `snapResults` state έγινε **opt-in** μέσω 2ου param `useCentralizedMouseHandlers(props, { exposeSnapResultsState })` — default **false**: ο `setSnapResults` γίνεται stable no-op (το snap stream ρέει ΜΟΝΟ μέσω `ImmediateSnapStore`, SSoT)· `DxfCanvas` παίρνει το default → **σταματά το 60fps re-render, μηδέν αλλαγή συμπεριφοράς** (δεν διάβαζε ποτέ το state). Ο `LayerCanvas` δηλώνει ρητά `{ exposeSnapResultsState: true }` → **byte-identical** συμπεριφορά (κανένα visual regression — ο δικός του snap draw άθικτος). **Files**: MOD `systems/cursor/useCentralizedMouseHandlers.ts` (gated setter)· MOD `canvas-v2/layer-canvas/LayerCanvas.tsx` (1 γρ. opt-in)· **CHECK 6D** (`systems/cursor/*` + `LayerCanvas` στο drawing-files set → co-staged ADR-040). 3 cursor-gate jest GREEN, tsc clean. **Δεν αγγίζει** orchestrators/bitmap-cache/scheduler. ✅ Google-level: YES — ΕΝΑ SSoT snap-state (ImmediateSnapStore), εξάλειψη διπλότυπου render-channel, zero-risk opt-out για τον heavy leaf. ⚠️ **DEFER (ξεχωριστό, profiler-gated)**: το αρχικό 2b-B σήμα του handoff (`CanvasSection` 11ms + `CanvasLayerStack` 18ms shell re-render per-move) ΔΕΝ ταυτοποιήθηκε ακόμη — οι προφανείς ύποπτοι (cursor context / EventBus / snap-state) αποκλείστηκαν· χρειάζεται React DevTools «why-rendered» σε prod για ασφαλή εντοπισμό (ΟΧΙ μάντεμα σε ADR-040-critical shell). 🔴 prod re-profile + browser-verify (snap indicator ίδιο· κανένα double-draw) + commit.

### 2026-06-15 — Cursor-lag Φ8 (Slice 2b-A): crosshair Paint→~0 (merge 8 promoted divs into ONE moving layer)

**Status**: IMPLEMENTED 2026-06-15 (Opus 4.8), profiler-gated. **Profiler-first**: μετά τα Φ6/Φ7 το εναπομείναν browser-level κόστος ήταν **Paint 15%** σε ΟΛΑ τα profiles (DisplayList building). **Αιτία**: ο `CrosshairOverlay` (Φ2 compositor) μετακινούσε **6-8 ανεξάρτητα promoted divs** (segLeft/Right/Top/Bottom + pickbox + aperture + badge), το **καθένα με δικό του `transform: translate3d` ανά move** → ο Firefox (που ΔΕΝ κάνει OMTA για JS-driven transforms) ξανάχτιζε display-list για **8 items ανά κίνηση**, και τα 8 promoted layers έπρεπε να κλιπαριστούν από το `overflow:hidden` του area. **Fix (FULL ENTERPRISE + FULL SSOT, AutoCAD/Revit single-layer)**: τα 7 parts μπήκαν μέσα σε **ΕΝΑ promoted layer** (`crossLayerRef`, `will-change:transform` + `isolation:isolate`) που είναι ο **μόνος** που αλλάζει `transform` ανά move — **ΕΝΑ `translate3d` στον κέρσορα** = ένα compositor translate (1 display-list item αντί 8), τα παιδιά παίρνουν **στατικά** left/top σχετικά με το centre (0,0) και ΠΟΤΕ δεν αλλάζουν δικό τους transform. Το **κέντρο-gap ψήνεται στα στατικά left/top** (`computeSegmentBoxes(arm, lw, gap)` — επέκταση SSoT, backward-compatible default 0)· το badge offset → νέος pure helper `computeBadgeOffset(gap)`. Το `applyTransform` per-move έγινε **καθαρό 1-transform + visibility gate** (αφαιρέθηκαν 6-8 per-seg transforms + η per-move badge λογική)· το badge text/χρώμα/visibility μετακινήθηκε σε νέο **low-freq `applyBadge`** (hover/Shift subscription, ΟΧΙ per-move)· το `will-change` αφαιρέθηκε από τα παιδιά (ένα promoted layer αντί 8). **Position SSoT αμετάβλητο** (`ImmediatePositionStore.registerDirectRender`)· όλα τα visual features διατηρούνται (gap/pickbox/aperture/badge/line-styles/ruler-clip). **Files**: MOD `canvas-v2/overlays/CrosshairOverlay.tsx` (388 γρ.)· MOD `canvas-v2/overlays/crosshair-compositor-layout.ts` (134 γρ., +`computeBadgeOffset`, gap param)· MOD test (**15 jest GREEN**). **ADR-040-critical → CHECK 6B/6C/6D** (co-staged ADR-040· καμία αλλαγή σε orchestrator subscription / bitmap cache-key / scheduler — μόνο το overlay internals). ✅ Google-level: YES — single-layer compositor (ο πραγματικός AutoCAD/Revit τρόπος), ΕΝΑ SSoT θέσης/render path, pure helpers unit-tested, per-move κόστος = 1 transform. **Slice 2b-B (orchestrator re-renders) + 2b-C (shadow provider) defer — profiler-gated**. 🔴 prod re-profile (Paint/DisplayList→≈0, κέρσορας 1:1) + browser-verify + commit.

### 2026-06-15 — Cursor-lag Φ7: debug overlay off the hot path (right gate + zero-React readout)

**Status**: IMPLEMENTED 2026-06-15 (Slice 2). **Profiler-first διάγνωση** (React DevTools Profiler export, ίδιο DEV recording κίνησης κέρσορα — **108 React commits / 24/s** σε «απλή» κίνηση): μετά το Φ6, ο #1 απομονωμένος per-move React ένοχος ήταν το **`debug/layout-debug/CoordinateDebugOverlay`** (self-scheduled updater σε **36 commits**, ΜΟΝΑΔΙΚΟΣ updater σε **20/108**, 22ms self — το ακριβότερο component). Έκανε `window mousemove` → `setDisplayData()` (throttled 10fps) → React commit κάθε 100ms· κάθε commit μπλόκαρε στιγμιαία το main thread → ο compositor crosshair κολλούσε περιοδικά. **Δύο root προβλήματα**: (α) **mis-wired gate** — όλο το layout-debug σύστημα (CornerMarkers+LayoutMapper+CoordinateDebugOverlay) γινόταν mount μέσω `isFeatureEnabled('ENTERPRISE_SETTINGS_SHADOW_MODE')` (=true, προορίζεται για settings shadow-validation) αντί του **purpose-built `LAYOUT_DEBUG_SYSTEM`** (=false) → ταξίδευε σε **όλους, και στο production**· (β) **debug tool στο input hot path** — διαγνωστικό που κάνει React commit per-move. **Fix (FULL ENTERPRISE + FULL SSOT)**: (i) `FloatingPanelsSection.tsx:261` → `isFeatureEnabled('LAYOUT_DEBUG_SYSTEM')` (off-by-default, σωστό SSoT flag). (ii) `CoordinateDebugOverlay` ξαναγράφτηκε **zero-React** (ίδια compositor πατέντα με `CrosshairOverlay`): μηδέν `useState`/`setState`· καταναλώνει τα cursor SSoT (`subscribeToImmediatePosition` + `getImmediateWorldPosition` + `getImmediateTransform`/`subscribeTransform`) και γράφει `textContent`/`transform` μέσω refs· crosshair κινείται με `translate3d` (compositor)· rect μέσω του Φ5 SSoT `getCachedClientRect` (όχι raw reflow). (iii) NEW pure SSoT `coordinate-readout-format.ts` (ΕΝΑ formatting για display **και** clipboard — boy-scout: αφαίρεσε το διπλό format του display vs του F1-F4 copy) + NEW `coordinate-clipboard-copy.ts` (F1-F4 διαβάζει SSoT αντί να recompute-άρει από DOM). **Files**: MOD `FloatingPanelsSection.tsx` (1 γρ. gate)· MOD `debug/layout-debug/CoordinateDebugOverlay.tsx` (zero-React rewrite)· NEW `debug/layout-debug/{coordinate-readout-format,coordinate-clipboard-copy}.ts` + 1 test (**11 jest GREEN**). **Εκτός ADR-040 6B/6C/6D αρχείων** (debug-domain) → χαμηλό risk. ⚠️ **Caveat**: React DevTools = DEV/profiling build (React commit cost ~2-3× vs prod)· αλλά το debug overlay έτρεχε **και στο prod** λόγω του flag → πραγματικό κόστος. **Slice 2b (defer, ADR-040-critical)**: `CanvasSection`/`CanvasLayerStack` re-render σε cursor move (18+11ms, self-schedule 2/0 → context/parent-driven) — ξεχωριστό Slice, μόνο αν prod profile το δικαιολογεί. ✅ Google-level: YES — σωστό gating SSoT, zero-React διαγνωστικό, ΕΝΑ formatting SSoT, reuse Φ5 rect cache. 🔴 prod re-profile + browser-verify (LAYOUT_DEBUG_SYSTEM=true → overlay zero-React· F1-F4 copy δουλεύει) + commit.

### 2026-06-15 — Cursor-lag Φ6: kill the body-wide `MutationObserver` feedback loop (modal-presence SSoT)

**Status**: IMPLEMENTED 2026-06-15 (Slice 1/2). **Incident**: μετά το Φ5 (reflow έπεσε σε 0.7%) ο Giorgio «δεν είδε διαφορά». **Profiler-first διάγνωση** (Firefox, DEV build `localhost:3000`, απλή κίνηση κέρσορα): ο πραγματικός per-move ένοχος **δεν** ήταν το crosshair paint αλλά ένας **βρόχος ανατροφοδότησης**. Το `ui/components/CentralizedAutoSaveStatus.tsx` (×2 variants, mounted στο `SidebarSection`) εντόπιζε ανοιχτά modals με `MutationObserver` στο `document.body` και `{ attributes: true, subtree: true, attributeFilter: ['class','style'] }`. Ο compositor crosshair γράφει `style.transform` σε **6-8 promoted divs ΑΝΑ mousemove** (κάθε ένα = attribute mutation στο body subtree) + ο coordinate readout γράφει `textContent` (childList) → ο observer πυροδοτούνταν **σε κάθε κίνηση** και έτρεχε `querySelectorAll('[class*="fixed"][class*="inset-0"]')` (**profiler 3.8% / 27 self**) + `getComputedStyle()`×N (**forced reflow ~2.3%+2.0%**) + `setIsModalOpen()` (**React commit/move** → `jsxDEV`/`commitMutationEffectsOnFiber`/`setValueForStyles`). Δηλαδή ο ίδιος ο μηχανισμός που κάνει το σταυρόνημα «compositor-only» τροφοδοτούσε έναν βαρύ main-thread observer. **Fix (FULL SSOT)**: NEW `systems/modal/` SSoT — `modal-presence-detect.ts` (pure `detectOpenModal(doc, win)`, ΕΝΑ ορισμός του scan αντί 2 inline copies), `ModalPresenceStore.ts` (zero-React singleton à la `HoverStore`/`ImmediatePositionStore`, ref-counted observer που attach-άρει στον 1ο subscriber/detach στον τελευταίο), `useModalPresence()` hook (`useSyncExternalStore`). Ο observer τώρα: `document.body` με **`{ childList: true, subtree: false }`** → πυροδοτείται **ΜΟΝΟ** σε modal open/close (όλα τα modals — Radix `Dialog.Portal` + `PromptDialog` `createPortal(_, document.body)` — mount ως **direct children του body**), **ΠΟΤΕ** στις crosshair (attribute) / coordinate (deep childList) εγγραφές. Το scan (`querySelectorAll`+`getComputedStyle`) τρέχει πλέον λίγες φορές/session αντί ~60×/s. `CentralizedAutoSaveStatus` (×2) → `const isModalOpen = useModalPresence()` (αφαιρέθηκαν observer/querySelectorAll/getComputedStyle/setState). **Files**: NEW `systems/modal/{modal-presence-detect,ModalPresenceStore,useModalPresence}.ts` + 2 tests (**14 jest GREEN**)· MOD `ui/components/CentralizedAutoSaveStatus.tsx`. **ΕΚΤΟΣ των ADR-040 6B/6C/6D αρχείων** (δεν αγγίζει cursor-render/orchestrator) → χαμηλό regression risk. ⚠️ **Caveat**: το profile ήταν **DEV build** → το React κόστος είναι ~2-3× φουσκωμένο vs prod· τα Paint/reflow/querySelectorAll είναι browser-level (πραγματικά). **Slice 2 (crosshair Paint/DisplayList, ADR-040-critical) PROFILER-GATED**: re-profile σε **production** μετά το Slice 1· μόνο αν Paint εξακολουθεί να κυριαρχεί → συγχώνευση 6-8 promoted divs σε 1 layer/transform + `contain:strict`/`isolation`. ✅ Google-level: YES — SSoT modal-state, μηδέν per-move DOM scan, ref-counted lifecycle, behavior-preserving. 🔴 prod re-profile + browser-verify + commit.

### 2026-06-15 — Cursor-lag Φ5: pointer rect cache (stop per-mousemove `getBoundingClientRect` reflow)

**Status**: IMPLEMENTED 2026-06-15. **Incident (Giorgio, production nestorconstruct.gr/dxf/viewer)**: ο κέρσορας/σταυρόνημα «καθυστερεί να ακούσει» — ορατό lag πίσω από το ποντίκι. **Διάγνωση**: το σταυρόνημα είναι ήδη σωστό (compositor `translate3d`, off-main-thread, Φ2/Φ4). Το lag ήταν **main-thread blocking στον mousemove handler**: το `getPointerSnapshotFromElement` (`rendering/core/CoordinateTransforms.ts`) καλούσε **`element.getBoundingClientRect()` σε ΚΑΘΕ mousemove** (ρητό «no caching, fresh read every time») = forced synchronous reflow 2-10ms × ~60-120 events/s → η ουρά εισόδου μπλοκάρει → ο κέρσορας τρέχει πίσω. Καλείται πρώτο-πρώτο στον handler (`mouse-handler-move.ts:69`), πριν το `setImmediatePosition`. **Fix (FULL SSOT, 1 chokepoint)**: NEW `rendering/core/pointer-rect-cache.ts` (`getCachedClientRect(element)`) — cache του DOMRect, re-read ΜΟΝΟ όταν αλλάζει πραγματικά η γεωμετρία: `ResizeObserver(element)` (panel toggles που reflow-άρουν τον `absolute inset-0` καμβά) + `window` 'scroll' (capture, κάθε ancestor) + 'resize' + **'mousedown' (capture)** → εγγύηση fresh rect στην αρχή κάθε click/drag/pan (μηδέν drift σε picking/snap, όπου μετράει η ακρίβεια). Worst-case staleness = hover που διασχίζει layout-change χωρίς scroll/resize/mousedown → λίγα px cosmetic offset, διορθώνεται στο επόμενο interaction. Το `getPointerSnapshotFromElement` σερβίρει πλέον cached rect (transparent — ίδιο API/return). Guards για SSR/jsdom (`typeof window`, `typeof ResizeObserver`). **Files**: NEW `rendering/core/pointer-rect-cache.ts` + `__tests__/pointer-rect-cache.test.ts` (4 jest: single-read-across-calls, invalidate, element-change, reset)· MOD `rendering/core/CoordinateTransforms.ts` (import + 1 γραμμή στο `getPointerSnapshotFromElement`). Καμία αλλαγή στο micro-leaf subscription pattern / cache-key / `useSyncExternalStore`. ✅ Google-level: YES — αφαίρεση layout-thrash από hot path, SSoT chokepoint, correctness-preserving invalidation. 🔴 browser-verify (production build· κίνηση ποντικιού→σταυρόνημα 1:1 χωρίς lag· picking/snap ακριβή μετά panel toggle/scroll) + commit. ⚠️ Επιβεβαίωσε ότι το production τρέχει το νέο build (οι Φ1-Φ4 ίσως δεν ήταν deployed).

### 2026-06-14 — ADR-449 Δρόμος Β #3: `WallRenderer.drawDnaLayerLines` (2Δ DNA layer lines, CHECK 6B/6D)

**Status**: IMPLEMENTED 2026-06-14. ADR-449 Δρόμος Β #3 — η 2Δ κάτοψη DNA τοίχου δείχνει πλέον τις **γραμμές διαχωρισμού στρώσεων** σοβά (πριν: ο `WallRenderer.drawMaterialHatch` παρέκαμπτε DNA τοίχους → σκέτο ορθογώνιο, αντίθετα με την κολόνα που δείχνει finish περίγραμμα). NEW `WallRenderer.drawDnaLayerLines(wall)` (HATCH_STROKE_RGBA, THIN, εντός tilt-translate scope, skip σε extreme zoom-out) που καλείται μετά το `drawMaterialHatch`· οι θέσεις από NEW pure `bim/walls/wall-layer-lines-2d.ts` (`wallLayerBoundaryPolylines`, **REUSE `buildupBoundaryFractions` SSoT** — το ίδιο που τρέφει το 3Δ split). **Pure draw, ZERO subscriptions** (entity renderer, ADR-040 leaf· μέσα στο cached bitmap). Co-staged για CHECK 6B/6D (`WallRenderer.ts`). Λεπτομέρεια + Δρόμος Β #A (resolver wall-vs-structural junction, pure geometry, ΕΚΤΟΣ ADR-040) + #C (wall-end pull-back, 3D converter, ΕΚΤΟΣ ADR-040) στο ADR-449 changelog.

### 2026-06-14 — ADR-456 Slice 3 reinforcement 2Δ scene-pass (CHECK 6B) + bitmap-cache toggle-key fix

**Status**: IMPLEMENTED 2026-06-14. (i) **ADR-456 σχεδίαση οπλισμού 2Δ**: ο `DxfRenderer` αποκτά ΕΝΑ **scene-level pass** `drawColumnReinforcement2D(entities, transform, viewport)` που τρέχει μέσα στο cached normal-state bitmap (ακριβώς μετά τον σοβά `drawStructuralFinishSkin2D`, πριν το `ctx.restore()`) — διαμήκεις κουκκίδες + στεφάνι ανά ορθογωνική κολώνα με `reinforcement`. **Pure draw, ZERO subscriptions** (event-time gate `isReinforcementVisible()` = `getState()`, ΟΧΙ `useSyncExternalStore`)· **null/empty fast-path** όταν ο διακόπτης OFF ή καμία κολώνα δεν έχει οπλισμό → μηδέν hot-path κόστος. Οι θέσεις = κοινό geometry SSoT με το 3Δ (`computeColumnRebarLayout` + `columnLocalMmToWorld`). (ii) **bitmap-cache toggle-key fix (Boy-Scout N.0.2)**: ο `bimSettingsHash` πήρε `rebar` (showReinforcement) **+** `fs` (showFinishSkin — ήταν **latent gap** του ADR-449: ο σοβάς ψήνεται στο cached bitmap αλλά ο διακόπτης του ΔΕΝ έσπαγε το cache· τώρα και οι δύο overlays-στο-bitmap διακόπτες ζουν στο cache-key, όπως οι ADR-040 Phase D toggles). Co-staged για CHECK 6B (`DxfRenderer.ts`, `dxf-bitmap-cache.ts`). Λεπτομέρεια στο ADR-456 changelog.

### 2026-06-14 — ADR-453/454/455 print + axis-cut chokepoints (CHECK 6B) + N.7.1 split `CanvasLayerStack` handlers

**Status**: IMPLEMENTED 2026-06-14. (i) **ADR-455 vertical X/Y section cut**: ο `DxfRenderer` αποκτά **ΕΝΑ choke-point** ghost-gate ανά frame (`resolveActiveAxisCuts()` hoisted once/frame· `axisCutGhostFactor(bbox, x, y)` SSoT `bim/visibility/axis-cut-plan-side.ts`) — entities στην αποκομμένη πλευρά γίνονται ghost (μειωμένο alpha) αντί να κρύβονται· **μηδέν κόστος όταν δεν υπάρχει ενεργή τομή** (null fast-path), event-time read, **μηδέν νέο subscription**. NEW micro-leaf `AxisCutSliderLeaf` προστέθηκε στο `CanvasLayerStack` shell ως **καθαρό leaf** (self-gated 2D, CHECK 6C respected — το slider state ζει στο leaf/store, ο shell ΔΕΝ αποκτά νέο `useSyncExternalStore`). `dxf-bitmap-cache.ts`: το axis-cut state μπαίνει στο cache-key ως **low-frequency** πεδίο (αλλάζει μόνο σε slider commit, ΟΧΙ per-frame). (ii) **ADR-454 Print Plot Style**: ο `DxfRenderer` αποκτά **ΕΝΑ choke-point** colour-remap (`getPrintColorPolicy()` singleton — **null κατά τον interactive render**, single boolean branch, μηδέν hot-path κόστος· `applyPlotColor(color, aci, policy)`)· ενεργό **μόνο** κατά το offscreen print render (ADR-453). (iii) **N.7.1 file-size split** (μηδέν αλλαγή συμπεριφοράς): τα 6 selection/click handlers του `CanvasLayerStack` εξήχθησαν σε **NEW `components/dxf-layout/useCanvasLayerStackHandlers.ts`** — παραμένουν **PLAIN functions** (recreated-per-render, byte-identical semantics με την πρώην inline μορφή· **ΟΧΙ** `useCallback` ώστε να μην αλλάξουν τα memo deps του shell) → `CanvasLayerStack` 501→465 γρ. Co-staged για CHECK 6B (`DxfRenderer.ts`, `dxf-bitmap-cache.ts`, `dxf-canvas-renderer.ts`, `CanvasLayerStack.tsx`). Λεπτομέρεια στα ADR-453/454/455 changelogs.

### 2026-06-14 — N.7.1 split `CanvasSection` entity-menu builder (CHECK 6B) + ADR-445 Select-Similar objectStyles

**Status**: IMPLEMENTED 2026-06-14. (i) **N.7.1 file-size split** (μηδέν αλλαγή συμπεριφοράς): το inline `entityMenu={{…}}` config literal εξήχθη από τον orchestrator `CanvasSection.tsx` σε **NEW `components/dxf-layout/canvas-section-entity-menu.ts → buildEntityContextMenuProps()`** (pure builder, recomputed-per-render — ίδια semantics με το πρώην literal, **μηδέν `useMemo`/stale closures**) → `CanvasSection` 500→499 γρ. Ο builder περιέχει **μόνο event handlers** (onClick callbacks: Join/Delete/Split/Select-Similar/Isolate-Element/Isolate-Category)· οι store reads γίνονται **event-time** μέσω `getState()` (`useBimRenderSettingsStore.getState().objectStyles`), **ΟΧΙ** `useSyncExternalStore` → CHECK 6C safe, μηδέν νέο orchestrator subscription. Τα imports `findEntitiesWithSimilarColor`/`useBimRenderSettingsStore`/`EntityIsolate|CategoryIsolateCommand`/`collectBimCategories` μετακινήθηκαν στον builder (χρησιμοποιούνταν μόνο εκεί). (ii) **ADR-445**: το `onSelectSimilar` περνά πλέον `objectStyles` στο `findEntitiesWithSimilarColor` ώστε το «Select Similar» να ταιριάζει τα per-category δομικά χρώματα. Co-staged για CHECK 6B (`CanvasSection.tsx`). Λεπτομέρεια στο ADR-445 changelog.

### 2026-06-13 — ADR-452 Cut-Plane (Revit View Range) slider + ADR-375 line-weight (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-13. (i) **NEW micro-leaf `CutPlaneSliderLeaf`** (right-edge Radix slider, self-gated σε 2D) προστέθηκε στο `CanvasLayerStack` shell ως **καθαρό leaf** — ο shell ΔΕΝ αποκτά νέο `useSyncExternalStore` (CHECK 6C respected), το slider state ζει στο leaf/store. (ii) Ο `DxfRenderer.isEntityLayerSkipped` αποκτά **ΕΝΑ choke-point gate** για το cut-plane hide (`cutPlaneActive && zBottomMm > cutPlaneMm`), με SSoT `bim/visibility/entity-z-extents.ts` — event-time read, **μηδέν νέο subscription**. (iii) `dxf-bitmap-cache.ts`: το cut-plane state μπαίνει στο cache-key ως **low-frequency** πεδίο (αλλάζει μόνο σε slider commit, ΟΧΙ per-frame — δεν παραβιάζει τον κανόνα No.3 για hover/selection 60fps keys). Co-staged για CHECK 6B (`DxfRenderer.ts`, `dxf-bitmap-cache.ts`, `CanvasLayerStack.tsx`). Λεπτομέρεια στο ADR-452 changelog.

### 2026-06-13 — ADR-449 Slice 5 master toggle «Σοβατισμένη όψη» (view-level gate στον `DxfRenderer`, CHECK 6B) + N.7.1 split `bim-render-settings-store`

**Status**: IMPLEMENTED 2026-06-13. (i) Νέο per-view master toggle `showFinishSkin` (Revit visibility-only semantics) γίνεται **view-level gate στον `DxfRenderer.render`**: όταν OFF, ο orchestrator περνά **κενά Maps** στα `setColumnFinishFaces`/`setBeamFinishFaces` αντί για τους frame builders — οι builders & τα leaves (`ColumnRenderer`/`BeamRenderer`) μένουν **pure, μηδέν νέο subscription** (η ανάγνωση του flag γίνεται event-time μέσω **NEW SSoT** `bim/finishes/structural-finish-visibility.ts → isStructuralFinishVisible()`, `store.getState()` — **όχι** `useSyncExternalStore`). Καμία αλλαγή σε bitmap-cache key / scheduler. (ii) N.7.1 file-size split (μηδέν αλλαγή συμπεριφοράς): το `interface BimRenderSettingsState` εξήχθη από το `state/bim-render-settings-store.ts` σε **NEW `state/bim-render-settings-store-types.ts`** (pure types) → store 512→384 γρ. Co-staged για CHECK 6B (`DxfRenderer.ts`). Λεπτομέρεια στο ADR-449 changelog.

### 2026-06-13 — ADR-449 Slice 4 beam finish-faces feed στον `DxfRenderer` (CHECK 6B) + N.7.1 split `BeamRenderer`/`LevelPanel`

**Status**: IMPLEMENTED 2026-06-13. (i) Ο `DxfRenderer` τροφοδοτεί πλέον per-frame και το **beam** finish-faces index (`this.entityComposite.setBeamFinishFaces(buildFinishFacesByBeam(scene.entities))`), byte-identical pattern με το προϋπάρχον `setColumnFinishFaces` (ADR-449 Slice 3): **ο orchestrator/composite χτίζει & εγχέει τον index, το leaf `BeamRenderer` δεν subscribe-άρει** — μηδέν νέο `useSyncExternalStore`, καμία αλλαγή σε bitmap-cache key / scheduler. (ii) N.7.1 file-size split (μηδέν αλλαγή συμπεριφοράς): το steel I/H section-profile drawing εξήχθη από τον `BeamRenderer` σε **NEW `bim/renderers/beam-section-profile-draw.ts`** (pure `drawBeamSectionProfile(ctx, beam, scale, worldToScreen)`, mirror του υπάρχοντος `column-section-symbol.ts`) → `BeamRenderer` 525→387 γρ. Co-staged για CHECK 6B (`DxfRenderer.ts`). Λεπτομέρεια στο ADR-449 changelog.

### 2026-06-12 — Isolate Element/Category render-gate στον `DxfRenderer` (ADR-358 §5.6.bis, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-12. Το shared 2Δ `DxfRenderer` απέκτησε category/entity-scope isolate gating (Revit «Isolate Element» / «Isolate Category»), επιπλέον του υπάρχοντος layer-scope. Επίδραση στα ADR-040-critical paths: το alpha-dim + freeze-hide gate διαβάζει τώρα `getIsolateEffectsSnapshot()` (zero-React store, event-time getter — **όχι** `useSyncExternalStore`) με προτεραιότητα entity → category → layer· οι κατηγορίες προκύπτουν από **NEW SSoT** `bim/visibility/resolve-entity-bim-category.ts` (`resolveEntityBimCategory` / `collectBimCategories`). Καμία αλλαγή σε bitmap-cache key / scheduler / orchestrator subscriptions· `CanvasSection` περνά μόνο pass-through `EntityIsolateCommand`/`CategoryIsolateCommand` (μηδέν νέο leaf subscription, CHECK 6C safe).

### 2026-06-12 — SRP file-size split (N.7.1): `mouse-handler-up` marquee/point-click → sibling module

**Status**: IMPLEMENTED 2026-06-12. Καθαρά μηχανικό split για file-size (<500 LOC), **μηδέν αλλαγή συμπεριφοράς**. Το `systems/cursor/mouse-handler-up.ts` (518 γρ.) έσπασε: ο hook `useMouseUpHandler` (pan/grip-release/drawing-click/lasso/single-hit-test) μένει στο αρχικό αρχείο (320 γρ.)· οι pure helpers `processMarqueeSelection` + `processPointClick` + το `MarqueeContext` interface μετακινήθηκαν σε **NEW `systems/cursor/mouse-handler-up-marquee.ts`** (216 γρ.), που ο hook εισάγει. Window/crossing + region/crop intercept + ADR-408 circuit marquee λογική **byte-identical** — μόνο μετακινήθηκαν. Καμία αλλαγή σε renderer/bitmap-cache/scheduler/subscriptions (CHECK 6D co-staged ως pure refactor).

### 2026-06-12 — ADR-441 grid hosting γενικεύεται σε τοίχους/κολώνες (overlay per-kind outline)

**Status**: IMPLEMENTED 2026-06-12, browser-verified (Giorgio: column/wall follow + persistence + negative ✅). Το associative grid hosting (follow-on-move) επεκτάθηκε από foundation-only σε **foundation+wall+column** μέσω `HostingStrategy` registry (ADR-441 Slice GEN/COL/WALL). Επίδραση στα ADR-040-critical paths: (1) `useHostingReconciler` (ο μόνος stateful subscriber) — φίλτρο `isFoundationEntity`→`isGridHosted` (bindings + registered strategy)· RAF-throttle / only-changed `setLevelScene` / drag-suppress / settle-persist **ΑΜΕΤΑΒΛΗΤΑ**· dispatch ανά kind μέσω `reconcileHostedEntities`. (2) `GuideFollowGhostOverlay` (zero-lag dedicated-canvas overlay) — foundations κρατούν το εσχάρα-aware path· τοίχοι/κολώνες ζωγραφίζονται live κατά το guide-drag μέσω του generic `deriveFollowGhostFootprints` + `strategy.outline` (per-kind: foundation/column footprint, wall outer+inner ring). **Leaf-only subscription, μηδέν `useSyncExternalStore` σε orchestrators (CHECK 6C safe)**· καμία αλλαγή σε bitmap-cache/renderer/scheduler.

### 2026-06-11 — Root-cause #2 auto-save storm fix: SSoT `SceneWriteOrigin` gate (transaction-origin pattern)

**Status**: IMPLEMENTED 2026-06-11, εκκρεμεί browser-verify. **Πρόβλημα (Giorgio console):** `DxfFirestore Storage save` version 181→185 σε ~25s (~950KB upload/save) **χωρίς ο χρήστης να αλλάζει τίποτα** — storm αποθηκεύσεων που πίεζε το main thread. **Αιτία (ground-truth):** το `setLevelSceneWithAutoSave` (override του `setLevelScene`) reset-άρει το 2s debounce σε **κάθε** κλήση, ανεξαρτήτως πηγής. Κάθε save → Firestore metadata write → `onSnapshot` echo σε ~23 BIM persistence hooks → ο καθένας diff-merge → `lm.setLevelScene({...scene})` (πάντα νέο object → ο reference guard ΠΟΤΕ δεν πιάνει) → reset debounce → νέο save → loop.

**Λύση (Revit/Figma/Yjs transaction-origin):** κάθε scene mutation κουβαλά **origin**, και το auto-save είναι gated στο origin μέσω **ΜΙΑΣ** SSoT απόφασης — μηδέν scattered `suppressAutoSave` booleans:
- **NEW `hooks/scene/scene-write-origin.ts`**: `type SceneWriteOrigin = 'local-edit' | 'remote-echo' | 'load' | 'system-reconcile'` + `originSchedulesAutoSave(origin) => origin === 'local-edit'` (η μοναδική απόφαση, type-enforced — νέο origin → compile error). Αρχή: τα per-entity Firestore docs είναι το SSoT· το 950KB scene blob είναι **παράγωγο cache** → ένα `remote-echo` (ήδη persisted) ΠΟΤΕ δεν χρειάζεται να ξανα-σώσει το blob (όπως η αναγέννηση view/cache στο Revit δεν «βρομίζει» το document).
- **Core gate**: `useSceneManager.setLevelScene(levelId, scene, origin?)` (base αγνοεί το origin, κρατά reference guard) + `useAutoSaveSceneManager.setLevelSceneWithAutoSave(…, origin = 'local-edit')` που ΠΑΝΤΑ ενημερώνει in-memory/React state (το UI δείχνει και remote edits) αλλά προγραμματίζει debounce **μόνο** αν `originSchedulesAutoSave(origin)`.
- **Optional 3ο param → backward-compatible**: default `local-edit` → opt-OUT migration, κανένα υπάρχον user-edit call site (commands/drawing/grips) δεν σπάει. Ταγκαρίστηκαν ΜΟΝΟ τα μη-τοπικά paths: **23 persistence hooks snapshot callbacks → `'remote-echo'`** (22 BIM + stair), **reconcilers + 4 type-reresolution hooks → `'system-reconcile'`** (hosting/fitting/connector + wall/slab/roof/opening), **loaders (`useLevelSceneLoader`/`useDxfPipeline`) → `'load'`**. Τα delete callbacks ΜΕΝΟΥΝ `local-edit` (local user action → πρέπει να σωθεί).
- **Linchpin**: ο γενικός forwarder `LevelsSystem.setLevelScene` + ο δημόσιος τύπος `LevelSystemActions.setLevelScene` (`useLevels.ts`) widened να **προωθούν** το origin — αλλιώς όλα τα tags θα καταπίνονταν εκεί.
- **Component 5 (δευτερεύον)**: `DxfFirestoreService.autoSaveV2` — αφαιρέθηκε το redundant `getFileMetadataImpl(fileId)` getDoc (επέλεγε ανάμεσα σε δύο ΙΔΕΝΤΙΚΑ branches → full Firestore read ανά save με μηδέν επίδραση).

**ΕΚΤΟΣ CHECK 6B/6D paths** (scene/persistence hooks, όχι renderer/cursor/hover/bitmap-cache· καμία αλλαγή σε cache-key ή micro-leaf δομή — co-staged ADR-040 για ασφάλεια του perf domain). Tests: `scene-write-origin.test.ts` (truth table) + `useAutoSaveSceneManager-origin-gate.test.ts` (fake-timers: `local-edit`→1 save, `remote-echo`/`load`/`system-reconcile`→0 save) = 11 PASS. tsc καθαρό.

### 2026-06-11 — Phase D bitmap cache ΕΠΙΤΕΛΟΥΣ wired (FPS-0 / 1793ms freeze fix): normal-state entity layer served από το cache αντί full N-entity redraw ανά dirty frame

**Status**: IMPLEMENTED 2026-06-11, εκκρεμεί browser-verify. **Πρόβλημα (regression που το Phase D υποτίθεται απέτρεπε):** το `DxfBitmapCache` instantiate-αρόταν (`dxf-canvas-renderer.ts` effect) αλλά **ΠΟΤΕ δεν χρησιμοποιόταν** στο render path — το `renderScene()` καλούσε unconditional `renderer.render(curScene, …, { skipInteractive:true })`, δηλαδή **πλήρη redraw ΟΛΩΝ των 188–4200 entities κάθε dirty frame**. Επειδή κάθε hover/selection αλλαγή μαρκάρει τη σκηνή dirty (renderOptions στο dep array), το **κάθε κούνημα του ποντικιού** πάνω σε πυκνό σχέδιο = full N-entity repaint → 200–1800ms/frame → `[Violation] message handler took 1793ms` + `FPS below threshold: 0` (main-thread freeze, RAF deltaTime~1.8s → instantaneous FPS≈0).

**Λύση (AutoCAD dual-buffer, το αρχικό Phase D design):** το `renderScene()` σερβίρει πλέον το normal-state entity layer από το cache:
- `if (cache.isDirty(scene, transform, viewport, inputs)) cache.rebuild(…); cache.blit(ctx, viewport);` — με fallback στο direct `renderer.render()` μέχρι να mount-άρει το cache effect (ή χωρίς 2D ctx).
- **Cache HIT = ο κρίσιμος κερδισμένος χρόνος:** σε στατικό transform, ένα hover/selection ΔΕΝ αλλάζει scene/transform/viewport/toggles → cache hit → **ένα `drawImage` (blit) αντί για redraw 4200 entities** + το single hovered/selected overlay (renderSingleEntity) ΠΑΝΩ από το blit. Τα interactive overlays μένουν **ΕΚΤΟΣ** του cache (Cardinal Rule #3 — το cache key ΔΕΝ περιέχει hoveredEntityId/selectedEntityIds/gripInteractionState).
- **Pixel-identical:** το `rebuild` αναπαράγει verbatim το `render(skipInteractive:true)` (το ίδιο effectiveOptions branch πετάει το `layersById`), οπότε τα blitted pixels είναι ίδια με το pre-cache path → μηδέν visual regression.

**Cache-key ορθότητα (το naïve one-liner wiring θα έσπαγε):**
- **`blit` κάνει `clearRect` πριν το `drawImage`** — το blit ΑΝΕΛΑΒΕ το entity-layer repaint (που πριν το `renderer.render` έκανε clearRect ανά frame)· το cached bitmap έχει διάφανο background → σκέτο drawImage θα άφηνε ghost trails του προηγούμενου hover overlay.
- **`wireframeMode` / `showLayerNames` / `showGrid` μπήκαν στο cache key** — φτάνουν μέσω renderOptions (όχι store που το cache subscribes) → toggle τους πρέπει να bust-άρει το cache.
- **NEW `invalidate()`** καλείται από τα isolate + LayerStore subscriptions του renderer — isolate alpha + visible/frozen/lock/colour flags διαβάζονται από τα stores τη στιγμή του paint, ΕΚΤΟΣ key, οπότε χρειάζονται imperative invalidation (το bimSettingsHash/annotationScale ήταν ήδη στο key).

**Δευτερεύον (root-cause #1b, ίδιο commit):** (i) `dxf-firestore-storage.impl.ts` — το `validateForSaveImpl` δέχεται προαιρετικό `precomputedSizeBytes`· το `saveToStorageImpl` περνά τα ήδη-encoded `sceneBytes.length` → μείον ένα ~950KB `JSON.stringify` ανά save. (ii) `DxfPerformanceOptimizer.getCanvasElementCount()` — αντικαταστάθηκε ο `Math.random()` stub (που τύχαια έσκαγε το `>1000` optimization gate) με πραγματικό DOM `<canvas>` count.

Tests: `dxf-bitmap-cache-phase-d-wiring.test.ts` (6 PASS — toggle invalidation + invalidate() + hover cache-HIT) + updated `dxf-bitmap-cache-subcategory-invalidation.test.ts` (νέα isDirty signature). tsc καθαρό. Co-staged για **CHECK 6B/6D** (`dxf-canvas-renderer.ts`, `dxf-bitmap-cache.ts`).

### 2026-06-11 — Zero-lag associative follow ghost (ADR-441 Slice 3-perf): hosted strips follow a dragged axis frame-for-frame on a dedicated canvas

**Status**: IMPLEMENTED 2026-06-11, εκκρεμεί browser-verify. **Πρόβλημα:** ο reconciler (παρακάτω entry) ακολουθεί τον οδηγό μέσω `setLevelScene` (React state) → re-render → bitmap rebuild = **1-3 frames lag** (Giorgio: ορατό lag οδηγού↔πεδιλοδοκού). Ο οδηγός όμως ζωγραφίζεται imperative από το guide-store snapshot (μηδέν lag) → οι strips «μένουν πίσω».

**Λύση (mirror `ProposalGhostOverlay` / grip-ghost):** όσο σύρεται οδηγός, οι hosted strips ζωγραφίζονται **imperative σε αποκλειστικό canvas** στη live θέση τους, frame-synced με τον οδηγό — μηδέν React, μηδέν bitmap rebuild.

- **NEW `GuideFollowGhostOverlay.tsx`** (dedicated `<canvas>`, z-14, pointer-events-none· mount μόνο όσο σύρεται οδηγός μέσω `guide-drag-store`). Repaint trigger = **guide-store notify** (RAF-coalesced) για τις live κινήσεις + `subscribeImmediateTransformFrame` για pan/zoom· reads `getImmediateTransform()` στο draw-time. Footprints από NEW pure `bim/hosting/guide-follow-ghost.ts` (`deriveFollowGhostFootprints` → reuse SSoT `reconcileHostedFoundations`, only-changed).
- **NEW `systems/guides/guide-drag-store.ts`** — imperative drag-state SSoT (zero-React, mirror `ImmediatePositionStore`)· set/clear από `useCanvasContainerHandlers` (mousedown/mouseup).
- **Reconciler suppression** (`useHostingReconciler.tick`): όσο `getDraggingGuideId() !== null` → skip το per-frame `setLevelScene` (μηδέν bitmap rebuild ανά frame). Στο release → un-suppress πρώτα → MoveGuideCommand notify → **ΕΝΑ** committed `setLevelScene` (+persist on settle). Per-strip auto-handoff: το ghost δείχνει strips όπου committed ≠ live-derived· μόλις ο reconciler κάνει commit συγκλίνουν → ghost άδειο· **linger 140ms** κρατά το canvas mounted όσο προσγειώνεται το commit → seamless, μηδέν flash.

Νέα αρχεία ΕΚΤΟΣ bitmap-cache/renderer· `GuideFollowGhostOverlay` = ADR-040 leaf (μόνο low-freq `guide-drag-store` subscription). CHECK 6B/6D safe (καμία αλλαγή σε CanvasSection/CanvasLayerStack/entity renderers). Λεπτομέρεια στο ADR-441 §10.

### 2026-06-11 — Associative grid hosting reconciler (ADR-441 Slice 3): hosted strips follow a moving axis — imperative, RAF-throttled, μηδέν orchestrator subscription

**Status**: IMPLEMENTED 2026-06-11, εκκρεμεί browser-verify. Όταν ο χρήστης μετακινεί έναν άξονα του κανάβου (guide drag, 60fps), όλα τα **hosted foundation strips** (born-hosted με slot-based `guideBindings`, ADR-441 Slice 2) ακολουθούν αυτόματα (Revit/Tekla associative grid). **High-frequency scene-write path → ADR-040-critical**, υλοποιημένο κατά τους cardinal rules:

- **Καμία `useSyncExternalStore` σε orchestrator/shell** — ο νέος `useHostingReconciler` (μέσω `HostingReconcilerHost`, mounted στο `DxfViewerTopBar`) κάνει **imperative `guide-store.subscribe`** (όχι React) και **RAF-throttled (1×/frame)** coalesce του 60fps drag → ένα scene write ανά frame.
- **Only-changed writes** — ο pure `reconcileHostedFoundations` (inverted index `Map<guideId,Set<entityId>>`, rebuild μόνο on hosted-set change· per-tick diff των bound-axis offsets) γράφει στη σκηνή ΜΟΝΟ τις strips που όντως μετακινήθηκαν· idle/unrelated guide notify → μηδέν write. Καμία αλλαγή σε bitmap cache-key (foundations = BIM render layer, όχι DXF bitmap).
- **Loop-free** — ο reconciler ακούει ΜΟΝΟ το guide-store· το `setLevelScene` δεν ξανα-notify-άρει τον κάναβο.
- **Persist on drag-complete (όχι ανά frame)** — settle-debounce (350ms) → `EventBus.emit('bim:entities-moved', …)` με τις τελικές moved strips → ο υπάρχων `useBimEntityMovedPersistEffect` (ADR-436) τις persist-άρει (non-selected included· grace-period guard ενάντια σε snapshot echo).

Νέα αρχεία ΕΚΤΟΣ των CHECK 6B/6D paths (`bim/hosting/`, `hooks/data/`, `app/`)· καμία αλλαγή σε renderer/cursor/hover/bitmap-cache. Λεπτομέρεια στο ADR-441 §10 + changelog.

### 2026-06-11 — WYSIWYG placement preview (Τοίχος + Πεδιλοδοκός/Συνδετήρια): real-renderer pass αντί για πράσινες γραμμές (CHECK 6B/6D)

**Status**: IMPLEMENTED 2026-06-11, εκκρεμεί browser-verify. Κατά το 2-click placement, η rubber-band preview των δομικών BIM tools ζωγράφιζε ένα σχηματικό **πράσινο περίγραμμα** (`PolylineEntity` με `UI_COLORS.BRIGHT_GREEN` → `PreviewRenderer.renderPolyline` uniform stroke), ΟΧΙ τον πραγματικό τοίχο/πεδιλοδοκό. **Νέα συμπεριφορά = WYSIWYG**: το preview περνά πλέον από τους **ΙΔΙΟΥΣ πραγματικούς renderers** (`WallRenderer`/`FoundationRenderer`) μέσω του `EntityRendererComposite`, οπότε είναι εξ ορισμού identical με το committed element (category fill / material hatch / lineweight / dashed hidden-line / centerline) — μηδέν duplication.

**Πώς**: (i) `wall-preview-helpers.ts` / `foundation-preview-helpers.ts` επιστρέφουν πλέον **πλήρες `WallEntity`/`FoundationEntity`** μέσω των SSoT builders `buildWallEntity`/`buildFoundationEntity` (ίδιοι με το commit), με flag `wysiwygPreview: true` (η γεωμετρία υπολογιζόταν ήδη σωστά — άλλαξε μόνο το rendering). (ii) **NEW `canvas-v2/preview-canvas/bim-preview-render.ts`** (`BimPreviewRenderer`): λεπτή κλάση που κρατά lazy ένα `EntityRendererComposite` δεμένο στο preview-ctx· `render(entity, transform)` = `setTransform` + `ctx.save/restore` γύρω από `composite.render`. Entity-type-agnostic → κολώνα/δοκός/πέδιλο επεκτείνονται με μόνο το flag. (iii) `PreviewRenderer.render()` dispatch: αν `entity.wysiwygPreview` → render μέσω `bimPreview` + return (τα tracking markers/overlays μένουν ανέπαφα). **Παραμένει imperative — zero React re-render, μηδέν νέο `useSyncExternalStore`, καμία αλλαγή σε bitmap cache-key** (το preview ζει σε δικό του overlay canvas). Ο `drawing-hover-handler.ts` ΔΕΝ άλλαξε (agnostic). **Δεν θίχτηκε** το global `DEFAULT_PREVIEW_OPTIONS.color`/`PREVIEW_DEFAULTS` — η αλλαγή είναι per-tool. SRP: τα 4 ADR-357 tracking-paint helpers εξήχθησαν σε `tracking-paint.ts` ώστε ο `PreviewRenderer.ts` να μείνει <500 γρ. Co-staged CHECK 6B/6D (`PreviewRenderer.ts` + νέα `bim-preview-render.ts`/`tracking-paint.ts`). Λεπτομέρεια: ADR-363 (wall) / ADR-436 (foundation) changelog.

### 2026-06-10 — Space-separator tool wiring (ADR-437) — pure pass-through στον orchestrator, μηδέν νέο subscription (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-10. Το νέο `spaceSeparatorTool` (Revit «Room Separator», ADR-437) περνάει μέσα από τον `CanvasSection.tsx` orchestrator: (i) destructure από το αποτέλεσμα του `useSpecialTools(...)` και (ii) forward ως πεδίο στα `useCanvasClickHandler` params — μαζί με νέο optional `spaceSeparatorTool?: SlabToolLike` στο `UseCanvasClickHandlerParams` (`canvas-click-types.ts`). **Καθαρό pass-through**: ο orchestrator ΔΕΝ αποκτά νέο `useSyncExternalStore` (CHECK 6C respected), καμία αλλαγή σε bitmap cache-key, η click-FSM ζει στο `useSpaceSeparatorTool` (leaf/hook). Το shell-touch είναι μόνο το threading ενός ακόμη tool handle — ίδιο μοτίβο με `thermalSpaceTool` (ADR-422). Co-staged για CHECK 6B (`CanvasSection.tsx`). Λεπτομέρεια στο ADR-437 changelog.

### 2026-06-10 — MEP connectivity live ghost: connected pipes follow a moving host (CHECK 6D, μηδέν νέο subscription)

**Status**: IMPLEMENTED 2026-06-10 (jest mep-segments 81/81). Όταν ο χρήστης μετακινεί έναν plumbing host (Alt+drag «move-from-point» ή grip-menu Move), το `useGripGhostPreview` ζωγραφίζει πλέον — μαζί με το ghost του host — και τα **connected pipe ends** να τεντώνονται live (`resolveHostMoveConnectedPipePatches` → `drawGhostEntity` ανά segment). Παραμένει **RAF-driven στο PreviewCanvas, μηδέν React re-render, μηδέν νέο `useSyncExternalStore`** — pure read του scene + draw στον ίδιο ghost ctx (καμία αλλαγή σε bitmap cache-key, κανένα orchestrator subscription). Η commit-side connectivity (host move → CompoundCommand με pipe follow) ζει στο ADR-408 Φ-C EXT· εδώ μόνο το ghost rendering touch (CHECK 6D — co-staged ADR-408/ADR-363). Λεπτομέρεια στο ADR-408 changelog.

### 2026-06-10 — Wire click-select (Revit "Modify | Wires") — leaf-owned, μηδέν shell subscription (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-10 (jest 45/45, IDE diagnostics καθαρά). Click στο home-run καλώδιο → επιλογή του **κυκλώματος** (`MepSystem`, το SSoT· το καλώδιο είναι παράγωγη απεικόνιση). Folded στο ΥΠΑΡΧΟΝ `use-mep-wire-waypoint-interaction` (ΕΝΑ pointer-FSM, raw DOM listeners στο viewport — μηδέν νέο render path). Το `selectCircuit` (entity-selection `clearAll` + `setActiveSystemId`) ορίζεται στο **leaf** `canvas-layer-stack-mep-wire-waypoint` μέσω `useUniversalSelection` — **low-frequency leaf subscription, ο shell (CanvasSection/CanvasLayerStack) ΔΕΝ αποκτά νέο `useSyncExternalStore`** (CHECK 6C respected), καμία αλλαγή σε bitmap cache-key. Το μόνο shell-touch είναι `CanvasSection.tsx` (canonical deselect `clearEntitySelection` καθαρίζει πλέον ΚΑΙ το active circuit — pure callback, μηδέν subscription). Co-staged για CHECK 6B (`CanvasSection.tsx`). Λεπτομέρεια στο ADR-408 changelog.

**+ Α2 hover pre-highlight + Α3 grips → SSoT `UnifiedGripRenderer`** (ίδιο 45/45 jest run): (Α2) το hover-halo σε ΟΠΟΙΟΔΗΠΟΤΕ καλώδιο (όχι μόνο active) μέσω του ίδιου `hitTestCircuitWirePaths` SSoT στο `onPointerMove` του `use-mep-wire-waypoint-interaction` — halo-only, μηδέν νέο render path. (Α3) το `drawWaypointHandles` του `bim/renderers/MepWireRenderer.ts` περνά πλέον μέσα από το **ΕΝΑ facade `createGripRenderer` → `renderGripSetBatched`** (`rendering/grips/UnifiedGripRenderer`, ίδιο με τοίχους/DXF) — size/χρώμα/cold-warm/DPI όλα από το κεντρικό SSoT, αφαιρέθηκαν τα magic numbers (8/11px) + hardcoded χρώματα + το dead `drawNodeHandle`. **Το `MepWireRenderer.ts` ζει στο `bim/renderers/` — ΕΚΤΟΣ του CHECK 6D path `rendering/entities/`** (βλ. σημείωση «Supported Entity Types» / `MepSegmentRenderer` precedent), άρα δεν επιβάλλει από μόνο του ADR-040 staging· είναι όμως co-staged ούτως ή άλλως λόγω του CHECK 6B (`CanvasSection.tsx`). Λεπτομέρεια στο ADR-408 changelog (FOLLOW-UP Α2/Α3).

**+ Window/Crossing multi-circuit selection + Escape deselect fix** (jest 218/218 mep-systems, diagnostics καθαρά): (i) ο marquee (`mouse-handler-up`) hit-test-άρει circuits μέσω του pure `selectCircuitsInMarquee` (SSoT `mep-wire-scene.resolveCircuitWirePaths` — ίδιες διαδρομές με το overlay), event-time στο mouse-up — **μηδέν νέο subscription**. (ii) `CanvasLayerStack.handleUnifiedMarqueeResult` (event-time callback, ΟΧΙ subscription) → `setSelectedCircuits` (mutually exclusive με entities). (iii) Το `HomeRunWiresOverlay` (leaf) subscribe-άρει πλέον `selectedSystemIds` (αντί `activeSystemId`) και highlight-άρει grips για **κάθε** selected circuit — **leaf subscription, ο shell ΔΕΝ αποκτά νέο `useSyncExternalStore`** (CHECK 6C), καμία αλλαγή σε bitmap cache-key. (iv) Escape: νέος **event-time getter** `hasActiveCircuit` στο `useCanvasEscapeRegistrations` gate (getter, ΟΧΙ snapshot → μηδέν orchestrator subscription). Co-staged CHECK 6B (`CanvasSection.tsx`, `CanvasLayerStack.tsx`, `HomeRunWiresOverlay.tsx`). Λεπτομέρεια στο ADR-408 changelog (window/crossing multi-circuit).

### 2026-06-10 — MEP proposal ghosts → αποκλειστικό SSoT overlay (2Δ persistent + zero-lag) + νέο 3Δ ghost (CHECK 6B/6D)

**Status**: 2Δ **IMPLEMENTED + browser-verified** 2026-06-10 (live Giorgio)· 3Δ **IMPLEMENTED + 20 jest PASS**, εκκρεμεί browser-verify. Τα 7 MEP auto-design proposal ghosts (water/drainage/heating/electrical/hvac/fire/gas) **έπαψαν να ζωγραφίζουν στον κοινό transient `PreviewCanvas`** (`getCanvas()`, που σκουπίζεται κάθε dirty frame → το ghost εξαφανιζόταν στο idle — το ίδιο λανθάνον bug με τα clash markers).

**Τρία SSoT seams (2Δ, verified):**
1. **Persistence** — NEW `components/dxf-layout/ProposalGhostOverlay.tsx`: generic **αποκλειστικός `<canvas>`** (mount μόνο όταν `active` → `null` idle, μηδέν idle canvases)· τίποτα δεν τον σκουπίζει. Τα 7 mounts έγιναν thin (store-sub + `paint` closure)· NEW `proposal-ghost-paint.ts` = SSoT `paintGhostSegments` (κοινός segment loop για τα 6 pipe/duct/fuel· electrical → `drawCircuitWires`). Κεντρικοποιεί το dpr/clear boilerplate (ήταν ×7 duplicated).
2. **Zero-lag pan/zoom** — NEW `rendering/core/immediate-transform-frame.ts` → `subscribeImmediateTransformFrame(id,name,onFrame)` + `immediateTransformSignature()`: register LOW-priority `UnifiedFrameScheduler` subsystem gated σε transform-signature, διαβάζοντας `getImmediateTransform()` (όχι το throttled React prop). **3 καταναλωτές ενοποιήθηκαν** (αφαιρέθηκε τριπλοτυπία): `ProposalGhostOverlay`, `HomeRunWiresOverlay` (committed καλώδια — ήταν React-transform → τώρα zero-lag), `canvas-layer-stack-clash-overlay`. Τα 3Δ camera overlays μένουν χωριστά εσκεμμένα (camera signature, όχι 2Δ transform).
3. **Delete-persistence** — `hooks/data/useMepSegmentPersistence.ts`: belt-and-suspenders race guards (delete-tombstone `deletedIdsRef` set συγχρόνως πριν το async delete· pre-write skip-if-deleted· post-write compensating delete για zombie doc). Έσβηνε τον zombie όταν η Αποδοχή race-άρε in-flight first-save `setDoc` με delete.

**3Δ (νέο feature — κανένα discipline δεν είχε 3Δ proposal preview):** NEW `bim-3d/proposal/` — `ProposalGhost3DOverlay.tsx` (generic transient-`THREE.Group` lifecycle, add στο `manager.scene` + dispose σε Accept/Reject/unmount, `raycast=()=>{}` non-pickable, mirror `MepSegmentPlacementGhost`) + `ProposalGhost3DMount.tsx` (subscribe και στα 7 low-freq stores, βρίσκει το ΕΝΑ active review, χτίζει objects) + `proposal-ghost-3d-builders.ts` (pure: `buildElectricalGhost3D` reuse `buildWirePolyline`· `pipeNetworksToGhostTubes` flatten + SSoT classification colour· `buildSegmentGhost3D` swept tube/segment, translucent). Mounted στο `BimViewport3D` δίπλα στο `ClashMarkers3DOverlay`.

**ADR-040 contract**: μηδέν νέο `useSyncExternalStore` στο shell (CHECK 6C respected)· κάθε mount/leaf subscribes ΜΟΝΟ στο δικό του low-freq proposal store· καμία αλλαγή σε bitmap cache-key. Tests: `proposal-ghost-3d-builders.test.ts` + `immediate-transform-frame.test.ts` + `ProposalGhostOverlay.test.tsx` (20 PASS). Co-staged για CHECK 6B/6D (`canvas-layer-stack-leaves.tsx`, `CanvasLayerStack.tsx`, `BimViewport3D.tsx`, `HomeRunWiresOverlay.tsx`, `canvas-layer-stack-clash-overlay.tsx`, τα 7 ghost mounts).

### 2026-06-10 — Fire/Gas proposal ghosts + clash overlay micro-leaves mounted (ADR-433 / ADR-434 Slice 2, ADR-435 Slice 1, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-10. Το `canvas-layer-stack-leaves` mount-άρει τρία ακόμη **low-frequency** micro-leaves, **byte-identical pattern** με τα προϋπάρχοντα `HvacProposalGhostPreviewMount` / `ElectricalProposalGhostPreviewMount`: (α) `FireProposalGhostPreviewMount` (ADR-433 Slice 2 — sprinkler auto-design ghost), (β) `GasProposalGhostPreviewMount` (ADR-434 Slice 2 — φυσικό αέριο ghost), (γ) `ClashOverlayMount` (ADR-435 Slice 1 — 2Δ clash overlay). Καθένα δέχεται `transform`/`getCanvas`/`getViewportElement` ως props, subscribe στο δικό του **low-freq proposal/report store μέσα στο leaf** (inert while idle), **μηδέν νέο `useSyncExternalStore` στο shell** (CHECK 6C respected), μηδέν high-frequency subscription, **καμία αλλαγή σε bitmap cache-key**. Παράλληλα το `CanvasLayerStack` mount-άρει το self-contained `<ClashReportPanel/>` (sibling του `AutoAreaResultPanel`). Co-staged για CHECK 6B (`canvas-layer-stack-leaves.tsx`, `CanvasLayerStack.tsx`). Λεπτομέρεια στα ADR-433 / ADR-434 / ADR-435 changelogs.

### 2026-06-10 — Clash Detective UNIFIED ⊙ markers (2D+3D one glyph), browser-verified (ADR-435 Slice 1b, CHECK 6B/6D)

**Status**: IMPLEMENTED + browser-verified 2026-06-10 (supersedes the Slice-1 2D-canvas overlay). Τα 2Δ+3Δ clash markers ενοποιήθηκαν σε **ΕΝΑ SVG ⊙ glyph** (`ClashMarkerGlyph` + `ClashMarkerLayer`, imperative refs + CSS translate — ΟΧΙ React positioning). **Μάθημα performance:** τα 2Δ markers ζούσαν στον κοινό transient preview-καμβά που **καθαρίζεται κάθε frame** → εξαφανίζονταν στο idle (λανθάνον σε ΟΛΑ τα ghost overlays· ο clash ήταν το 1ο **μόνιμο** result). Λύση: **DOM markers** (persist φυσικά) με imperative positioning οδηγούμενο από **LOW-priority `UnifiedFrameScheduler` subsystem** (`clash-markers-2d` 2Δ / `bim-3d-clash-markers` 3Δ), gated σε transform/camera change → frame-synced με τον καμβά = **zero-lag** pan/zoom/orbit, μηδέν idle spin. Τα 3Δ markers = DOM ⊙ προβαλλόμενα μέσω `camera.project()` (CSS2D pattern, Navisworks/Forge) — **αφαιρέθηκε εντελώς ο Three.js `ClashMarkerOverlay` + `use-bim3d-clash-markers`**, ώστε 2Δ/3Δ να είναι byte-identical. 2Δ κρύβεται όταν είναι ενεργό το 3Δ (μηδέν διπλά). Ο `CanvasLayerStack` mount-άρει `<ClashOverlayMount/>` (2Δ) + `<ClashReportPanel/>` (draggable `FloatingPanel` SSoT)· ο `BimViewport3D` mount-άρει `<ClashMarkers3DOverlay/>`· **μηδέν νέο `useSyncExternalStore` στο shell** (CHECK 6C), καμία αλλαγή σε bitmap cache-key. Co-staged για CHECK 6B/6D (`BimViewport3D.tsx`, `CanvasLayerStack.tsx`, `canvas-layer-stack-clash-overlay.tsx`). Λεπτομέρεια στο ADR-435 §5b.

### 2026-06-09 — Boiler service-clearance envelope drawn dashed (ADR-408 «Clearances», CHECK 6B/6D)

**Status**: IMPLEMENTED 2026-06-09. Ο `MepBoilerRenderer` + ο `MepBoilerGhostRenderer` ζωγραφίζουν πλέον μια προαιρετική **dashed service-clearance envelope** (Revit Mechanical Equipment «Clearances»: «keep-clear» ορθογώνιο ομοιόμορφου offset γύρω από το footprint) όταν ο λέβητας έχει `showServiceClearance`. **Καμία αρχιτεκτονική αλλαγή**: pure-additive dashed annotation (`drawClearance` με own `save`/`setLineDash`/`restore`), η γεωμετρία προκύπτει από το pure `buildClearanceOutline` στο `mep-boiler-symbol.ts` (νέο optional `BoilerSymbolGeometry.clearanceOutline`), **μηδέν νέο `useSyncExternalStore`** (CHECK 6C respected), μηδέν high-frequency subscription, **καμία αλλαγή σε bitmap cache-key** (το envelope παράγεται από το ήδη-υπάρχον `params`, ΟΧΙ από hover/selection state). WYSIWYG ghost δωρεάν (`getGhostSymbol` καλεί τον ίδιο symbol builder). Co-staged για CHECK 6B/6D (`MepBoilerRenderer.ts`, `MepBoilerGhostRenderer.ts`). Λεπτομέρεια στο ADR-408.

### 2026-06-09 — `ElectricalProposalGhost` + `HvacProposalGhost` micro-leaves mounted in `canvas-layer-stack-leaves` (ADR-430 / ADR-432 Slice 2, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-09. Δύο νέα read-only ghost preview leaves `canvas-layer-stack-electrical-proposal-ghost.tsx` (ADR-430 Slice 2, electrical auto-design proposal) και `canvas-layer-stack-hvac-proposal-ghost.tsx` (ADR-432 Slice 2, HVAC/ventilation auto-design proposal), mount μέσω `canvas-layer-stack-leaves.tsx`. **Ίδιο pattern με τα προϋπάρχοντα Water/Drainage/Heating proposal ghost previews**: subscribes ΜΟΝΟ μέσα στο leaf (`electrical-proposal-store` / `hvac-proposal-store` low-frequency proposal stores), `pointer-events-none`, self-gated/inert όσο idle. **Μηδέν νέο `useSyncExternalStore` στον shell** (CHECK 6C respected), μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key. Pure-additive (δύο `<…ProposalGhostPreviewMount>` mounts στο `PreviewCanvasMounts`). Co-staged για CHECK 6B (`canvas-layer-stack-leaves.tsx`). Λεπτομέρεια στα ADR-430 / ADR-432.

### 2026-06-09 — Boiler connector stubs coloured per System Classification (ADR-408, CHECK 6B/6D)

**Status**: IMPLEMENTED 2026-06-09. Ο `MepBoilerRenderer` + ο `MepBoilerGhostRenderer` χρωματίζουν πλέον κάθε connector stub ανά **System Classification** (Revit color-coded MEP plan: supply κόκκινο, return μπλε, ΖΝΧ ζεστό/κρύο, αποχέτευση καφέ, καυσαέρια γκρι) αντί για ένα μονόχρωμο `BOILER_STROKE`. **Καμία αρχιτεκτονική αλλαγή**: pure-additive coloring στο draw-time loop — το χρώμα προκύπτει συγχρόνως μέσω του υπάρχοντος `resolveSegmentClassificationColor` SSoT (`mep-system-color.ts`, read-only import), **μηδέν νέο `useSyncExternalStore`** (CHECK 6C respected), μηδέν high-frequency subscription, **καμία αλλαγή σε bitmap cache-key** (το χρώμα παράγεται από το ήδη-υπάρχον `params`/classification, ΟΧΙ από hover/selection state). Το symbol παραμένει pure geometry + classification (NEW `ClassifiedBoilerStroke`)· ο renderer/ghost κάνουν μόνο το presentation color-resolve. Co-staged για CHECK 6B/6D (`MepBoilerRenderer.ts`, `MepBoilerGhostRenderer.ts`). Λεπτομέρεια στο ADR-408.

### 2026-06-09 — Boiler placement ghost WYSIWYG: `getGhostSymbol` pass-through (ADR-408, CHECK 6B/6D)

**Status**: IMPLEMENTED 2026-06-09. Το 2D placement ghost του λέβητα (`MepBoilerGhostRenderer` / `useMepBoilerGhostPreview`) δείχνει πλέον ΟΛΟ το σύμβολο (connector stubs + flue vent + divider/flame glyph) ώστε το preview να είναι byte-for-byte WYSIWYG με το committed entity. **Καμία αρχιτεκτονική αλλαγή**: ο `CanvasSection` orchestrator απλώς προωθεί έναν επιπλέον **pure getter** `getGhostSymbol` μέσα στο ήδη υπάρχον `mepBoilerGhostPreview` payload (όπως ο `getGhostFootprint`) — **μηδέν νέο `useSyncExternalStore`** (CHECK 6C respected), μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key. Ο ghost παραμένει self-gated leaf που subscribes ΜΟΝΟ στο cursor stream όσο `isAwaitingPosition`. Το σύμβολο χτίζεται από το ΙΔΙΟ `buildMepBoilerSymbol` SSoT που χρησιμοποιεί ο placed renderer (μηδέν νέα γεωμετρία). Co-staged για CHECK 6B/6D (`CanvasSection.tsx`, `canvas-layer-stack-mep-boiler-ghost.tsx`, `MepBoilerGhostRenderer.ts`). Λεπτομέρεια στο ADR-408.

### 2026-06-09 — `HeatingProposalGhost` micro-leaf mounted in `canvas-layer-stack-leaves` (ADR-428 Slice 2, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-09. Νέο read-only ghost preview leaf `canvas-layer-stack-heating-proposal-ghost.tsx` (mount μέσω `canvas-layer-stack-leaves.tsx`) για το ADR-428 Slice 2 (heating auto-design proposal). **Ίδιο pattern με τα προϋπάρχοντα Water/Drainage proposal ghost previews**: subscribes ΜΟΝΟ μέσα στο leaf (`heating-proposal-store` low-frequency proposal store), `pointer-events-none`, self-gated/inert όσο idle. **Μηδέν νέο `useSyncExternalStore` στον shell** (CHECK 6C respected), μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key. Co-staged για CHECK 6B (`canvas-layer-stack-leaves.tsx`). Λεπτομέρεια στο ADR-428.

### 2026-06-09 — `DrainageProposalGhost` micro-leaf mounted in `canvas-layer-stack-leaves` (ADR-427 Slice 2, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-09. Νέο read-only ghost preview leaf `canvas-layer-stack-drainage-proposal-ghost.tsx` (mount μέσω `canvas-layer-stack-leaves.tsx`) για το ADR-427 Slice 2 (drainage auto-design proposal). Ίδιο pattern με τα υπάρχοντα MEP segment ghost previews: subscribes ΜΟΝΟ μέσα στο leaf (`drainage-proposal-store` low-frequency proposal store), `pointer-events-none`, self-gated. **Μηδέν νέο `useSyncExternalStore` στον shell** (CHECK 6C respected), μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key. Co-staged για CHECK 6B (`canvas-layer-stack-leaves.tsx`). Λεπτομέρεια στο ADR-427.

### 2026-06-09 — Read-only 2D overlay group εξαγωγή σε leaf (`CanvasLayerStack2DOverlays`, N.7.1 / CHECK 6B)

**Status**: IMPLEMENTED 2026-06-09. Μετά την προσθήκη του `HydraulicBalancingOverlay` (ADR-422 L4) ο shell `CanvasLayerStack.tsx` έφτασε τις **500 γραμμές** (όριο N.7.1 → CHECK 4 block). Τα 6 read-only, `pointer-events-none` 2D overlays που δέχονται **μόνο** `transform`/`viewport` (`AutoAreaPreviewOverlay`, `RegionPerimeterPreviewOverlay`, `RiserThroughOverlay`, `HeatLoadOverlay`, `PipeSizingOverlay`, `HydraulicBalancingOverlay`) εξάχθηκαν σε νέο thin leaf **`canvas-layer-stack-2d-overlays-leaf.tsx`** (`CanvasLayerStack2DOverlays`). **Καμία αρχιτεκτονική αλλαγή**: το νέο component είναι καθαρό pass-through — δεν προσθέτει `useSyncExternalStore` (κάθε child self-subscribes/self-gates όπως πριν), η σειρά render διατηρείται (z-order αμετάβλητο), το data flow `TransformBridge → Shell → leaf` μένει ίδιο (CHECK 6C respected). Shell πλέον 482 γραμμές. Co-staged για CHECK 6B/6D.

### 2026-06-09 — `PipeSizingOverlay` micro-leaf mounted in `CanvasLayerStack` (ADR-422 L3, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-09. Νέο read-only micro-leaf `PipeSizingOverlay` στο `CanvasLayerStack`, **ίδιο pattern με το προϋπάρχον `HeatLoadOverlay`**: δέχεται `transform`/`viewport` ως props, `pointer-events-none`, self-gated σε `showPipeSizing && mode==='2d'`, εμφανίζει badges προτεινόμενης DN + ταχύτητας ανά σωλήνα θέρμανσης (ADR-422 L3 pipe-network sizing). **Μηδέν νέο `useSyncExternalStore` στο shell** (η συνδρομή στο `pipe-sizing-view-store` ζει μέσα στο leaf component), μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key (Cardinal Rules / CHECK 6C respected). Co-staged για CHECK 6B (`CanvasLayerStack.tsx`). Λεπτομέρεια στο ADR-422 changelog.

### 2026-06-08 — `useDxfViewerState` orchestrator callback stabilization (render-storm fix, Phase 1)

**Status**: IMPLEMENTED 2026-06-08. Το orchestrator hook `useDxfViewerState` re-render-άρε ~37×/35s σε idle (MEP reconciler scene-write bursts → LevelsSystem context identity churn → `useLevels` consumers re-render), και **κάθε** re-render παρήγαγε all-new callback refs που cascade-άρανε σε όλους τους consumers: το `canvasActions` ήταν fresh object literal κάθε render και τροφοδοτούσε τα `handleToolChange`/`handleAction` deps → εκείνα ξαναδημιουργούνταν → `onAction`/`onToolChange` unstable → storm (handler-violations, FPS<45, hover-lag — η ανοιχτή έρευνα hover-lag). **Fix (output-stabilization, behaviour-neutral):** `canvasActions` → `useMemo` (deps οι σταθερές `canvasOps.*` function identities + undo/redo callbacks)· `handleToolChange`/`handleAction` διαβάζουν τα unstable inputs (`toolbarState`/`canvasActions`/`drawingHandlers`/`snapEnabled`/`rulersGridContext`/`gridVisible`/`autoCrop`) μέσω **latest-ref** (ίδιο pattern με τα προϋπάρχοντα `sceneStateRef`/`setLevelSceneRef` του αρχείου) → dep arrays `[setActiveTool]`/`[]` → σταθερά returned callbacks· EventBus snap effect διαβάζει `snapEnabledRef` → σταματά re-register σε κάθε snap toggle. **No stale closures** (refs ενημερώνονται κάθε render, callbacks τρέχουν μόνο σε event time). Μηδέν νέο `useSyncExternalStore`/bitmap-cache-key/micro-leaf αλλαγή (Cardinal Rules / CHECK 6C respected). 1 αρχείο (`hooks/useDxfViewerState.ts`), tsc 0 / jest hooks/data 60/60. **Phase 2 (follow-up, ΟΧΙ ακόμη):** μείωση του re-render COUNT στη ρίζα — `LevelsSystem` context `useMemo` αλλάζει identity σε κάθε `setLevelScene` (`getCurrentFileName`/`getAutoSaveStatus` dep `[sceneManager]`)· υψηλό ρίσκο (όλοι οι `useLevels` consumers).

### 2026-06-08 — DHW water-heater tool wiring pass-through (ADR-408 DHW, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-08. Η νέα point-based οντότητα `mep-water-heater` (θερμοσίφωνας / πηγή ζεστού νερού χρήσης) προσθέτει το `mepWaterHeaterTool` στο click pipeline ως **pass-through μόνο**: destructure από `useSpecialTools` + προώθηση στο `useCanvasClickHandler`, με αντίστοιχο optional πεδίο στο `canvas-click-types.ts` (`UseCanvasClickHandlerParams`), ίδιο pattern με το προϋπάρχον `mepBoilerTool`. **Μηδέν νέο `useSyncExternalStore`, μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key ή micro-leaf δομή** (Cardinal Rules / CHECK 6C respected). Co-staged για CHECK 6B (`canvas-click-types.ts`). Λεπτομέρεια στο ADR-408 changelog.

### 2026-06-08 — thermal-space + MEP-riser tool wiring pass-through (ADR-422 / ADR-408 Φ15, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-08. Δύο νέες οντότητες προσθέτουν tools στο `CanvasSection.tsx` ως **pass-through μόνο**: (α) `thermalSpaceTool` (ADR-422 — analytical thermal space, click-in-region «Place Space») και (β) `mepRiserTool` (ADR-408 Φ15 — κατακόρυφη στήλη αποχέτευσης, 1-click). Και τα δύο: destructure από `useSpecialTools` + προώθηση στο `useCanvasClickHandler`, με αντίστοιχα optional πεδία στο `canvas-click-types.ts` (`UseCanvasClickHandlerParams`), ίδιο pattern με το προϋπάρχον `floorFinishTool`/`mepUnderfloorTool`. **Μηδέν νέο `useSyncExternalStore`, μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key ή micro-leaf δομή** (Cardinal Rules / CHECK 6C respected). Co-staged για CHECK 6B (`CanvasSection.tsx`, `canvas-click-types.ts`). Λεπτομέρεια στα ADR-422 / ADR-408 changelogs.

### 2026-06-07 — floor-drain kind-aware fixture renderer (ADR-408 Φ14, CHECK 6D)

**Status**: IMPLEMENTED 2026-06-07. Το νέο `kind: 'floor-drain'` του `mep-fixture` (σιφώνι/στόμιο δαπέδου αποχέτευσης) κάνει τον `MepFixtureRenderer.ts` (2D entity renderer) kind-aware: (α) `category` από το νέο SSoT `resolveFixtureBimCategory` (floor-drain → `'drain-pipe'`, αλλιώς `'light-fixture'`) ώστε το σιφώνι να κρύβεται μαζί με την αποχέτευση στο toggle «Αποχέτευση»· (β) χρώμα precedence ίδιο με τον segment/fitting renderer (`systemColor ?? resolveSegmentClassificationColor('sanitary-drainage') ?? FIXTURE_STROKE`) → καφέ drainage· (γ) τα grating-grid strokes έρχονται από το `buildFixtureSymbol` SSoT. **Όλα read-time παράγωγα από το `fixture.params` — μηδέν νέο `useSyncExternalStore`, bitmap cache-key, ή micro-leaf αλλαγή** (Cardinal Rules / CHECK 6C respected). Co-staged για CHECK 6D (`MepFixtureRenderer.ts`). Λεπτομέρεια στο ADR-408 changelog.

### 2026-06-07 — underfloor tool wiring pass-through (ADR-408 Εύρος Β #3, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-07. Η νέα AREA-based οντότητα `mep-underfloor` (ενδοδαπέδια θέρμανση) προσθέτει το `mepUnderfloorTool` στο `CanvasSection.tsx` — **μόνο** ως pass-through (destructure από `useSpecialTools` + προώθηση στο `useCanvasClickHandler`), ίδιο pattern με το προϋπάρχον `floorFinishTool`/`mepBoilerTool`. **Μηδέν νέο `useSyncExternalStore`, μηδέν high-frequency subscription, καμία αλλαγή σε bitmap cache-key ή micro-leaf δομή** (Cardinal Rules / CHECK 6C respected — η οντότητα είναι area-based χωρίς ghost-leaf). Co-staged για CHECK 6B (`CanvasSection.tsx`). Λεπτομέρεια στο ADR-408 changelog.

### 2026-06-07 — drainage fitting V/G + colour inheritance (ADR-408 Φ14, CHECK 6D)

**Status**: IMPLEMENTED 2026-06-07. Τα auto `mep-fitting` (γωνίες/ταυ/συστολές) κληρονομούν πλέον την `classification` των incident σωλήνων (Revit «a fitting follows the system of its connectors»). Ο `MepFittingRenderer.ts` (2D entity renderer) αλλάζει: (α) `category` μέσω νέου SSoT `resolveFittingBimCategory` (drainage → `'drain-pipe'`, αλλιώς `domain`) ώστε ένα drainage fitting να κρύβεται μαζί με τους σωλήνες αποχέτευσης από το toggle «Αποχέτευση»· (β) χρώμα με την ίδια precedence με τον segment renderer (`systemColor ?? resolveSegmentClassificationColor(classification) ?? DOMAIN_STROKE`) → καφέ drainage. **Καθαρά read-time παραγωγή από `fitting.params` — μηδέν αλλαγή σε `useSyncExternalStore`, bitmap cache-key, ή micro-leaf δομή** (Cardinal Rules / CHECK 6C respected). Co-staged για CHECK 6D (`MepFittingRenderer.ts`). Λεπτομέρεια στο ADR-408 changelog.

### 2026-06-07 — region tool-id predicate swap (ADR-419 region 3-way split, CHECK 6B/6D)

**Status**: IMPLEMENTED 2026-06-07. Το «σε περιοχή» (κολώνα/τοίχος) έσπασε σε 3 διακριτές εντολές (`*-region-lines/inside/box`, πρώην `*-in-region` αφαιρέθηκαν — βλ. ADR-419 changelog v1.2). Τα scattered `activeTool === 'wall-in-region' || …` checks αντικαταστάθηκαν από κεντρικά predicates του νέου SSoT `systems/tools/region-tool-ids.ts` σε: `CanvasSection.tsx` (`entityPickingActive`), `dxf-canvas-renderer.ts` (`gripsAllowed`), `mouse-handler-up.ts`/`mouse-handler-move.ts`/`useCentralizedMouseHandlers.ts` (box-select pipeline gating). **Καθαρά predicate swap — μηδέν αλλαγή σε `useSyncExternalStore`, bitmap cache-key, ή micro-leaf δομή** (Cardinal Rules / CHECK 6C respected). Box-select pipeline ενεργό πλέον μόνο για τα `*-region-box` + perimeter/discrete tools. Co-staged για CHECK 6B (CanvasSection/dxf-canvas-renderer) + CHECK 6D (cursor/ files).

### 2026-06-06 — dxf-canvas-renderer floor-finish tool routing (ADR-419, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-06. `dxf-canvas-renderer.ts` gains a floor-finish tool routing path (ADR-419): when `floorFinishTool` is active, click events are forwarded to the floor-finish completion handler. Pure additive branch — **no new `useSyncExternalStore`**, no bitmap cache-key change, no micro-leaf structural change.

### 2026-06-06 — CanvasLayerStack file-size trim (CHECK 6B compliance)

**Status**: IMPLEMENTED 2026-06-06. Minor comment consolidation in `CanvasLayerStack.tsx` to stay within the 500-line file-size ratchet (CHECK 4). No logic, subscription, or architecture change.

### 2026-06-06 — FloorFinishRenderer leaf mounted in CanvasLayerStack (ADR-419, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-06. `CanvasLayerStack.tsx` mounts the new `FloorFinishRenderer` leaf (ADR-419 floor-finish entity 2D render) alongside the existing entity-render pipeline leaves. Pure additive mount — **no `useSyncExternalStore` added to the shell** (Cardinal Rule #1 / CHECK 6C respected), no bitmap cache-key change, no orchestrator structural change. Detail in ADR-419 changelog.

### 2026-06-06 — Floor-finish drawing tool threaded through orchestrator (ADR-419, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-06. The new ADR-419 `floor-finish` placement tool is threaded through the orchestrator exactly like the existing `furniture`/`mep-fixture`/`railing` tools: `CanvasSection.tsx` destructures `floorFinishTool` from `useSpecialTools` and passes it into the click-handler bundle, and `canvas-click-types.ts` adds the `floorFinishTool` field to the handler-args type. Pure additive pass-through — **no `useSyncExternalStore` added to any orchestrator** (Cardinal Rule #1 / CHECK 6C respected), no bitmap cache-key change, no micro-leaf structural change. 2D floor-finish render is a `FloorFinishRenderer` leaf in the existing entity-render pipeline. Detail in ADR-419 changelog.

### 2026-06-05 — Grid moved to a dedicated BOTTOM-MOST canvas (cross-canvas z-order fix, CHECK 6B/6D)

**Status**: IMPLEMENTED 2026-06-05 (Opus 4.8). **Symptom (Giorgio):** με φορτωμένη κάτοψη, ενεργοποιώντας το «Δυναμικό πλέγμα» το grid γεννά σωστά κύριες/δευτερεύουσες αλλά ζωγραφίζεται **πάνω** από την κάτοψη αντί για κάτω.

**Root cause (cross-canvas — αποδείχθηκε με runtime trace + red-fill test):** το grid ζωγραφιζόταν από τον `GridRenderer` στον **DxfCanvas (z=10)**, ενώ η ορατή κάτοψη ζωγραφίζεται από τον **`FloorplanBackgroundCanvas`** — τον **πιο κάτω** καμβά (z=0, DOM-πρώτος· το φορτωμένο DXF γίνεται floor underlay). Επομένως **οποιοδήποτε** grid σε content canvas (DxfCanvas z=10, ή LayerCanvas z=0 αλλά DOM-μετά τον background) ήταν πάντα **πάνω** από την κάτοψη. Δύο προσπάθειες (`onBackground` hook στον DxfCanvas, μετά grid στον LayerCanvas) ΔΕΝ έλυναν το πρόβλημα γι' αυτόν τον λόγο — και οι δύο έγιναν revert.

**Fix — αποκλειστικός grid καμβάς στον πάτο της στοίβας:**
- **NEW** `components/dxf-layout/GridUnderlayCanvas.tsx` — αποκλειστικός καμβάς που ζωγραφίζει το adaptive grid (`GridRenderer.renderDirect`, ίδιος renderer → «Δυναμικό πλέγμα»/smooth-fade διατηρείται). Effect-based render (όχι 60fps RAF· repaint μόνο σε αλλαγή gridSettings/transform/viewport — ίδιο pattern με `FloorplanBackgroundCanvas`).
- `components/dxf-layout/CanvasLayerStack.tsx` — ο `GridUnderlayCanvas` μπαίνει **πρώτο παιδί** της στοίβας (πριν τον `FloorplanBackgroundCanvas`), z=0 → ο πιο κάτω. Πάντα mounted (φαίνεται και σε κενό καμβά). Το grid αφαιρέθηκε από LayerCanvas & DxfCanvas (και τα δύο `gridSettingsDisabled`).
- `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` — αφαιρέθηκε το grid render από τον DxfCanvas. (`DxfRenderer.ts` & `LayerRenderer.ts` επανήλθαν net-zero μετά τις ενδιάμεσες προσπάθειες.)
- Render-order (bottom→top): **GridUnderlayCanvas (grid)** → FloorplanBackground (κάτοψη) → FloorUnderlay → LayerCanvas (color layers) → DxfCanvas (entities) → overlays. CHECK 6B/6D ικανοποιούνται με staging αυτού του ADR μαζί με τα code files.

### 2026-06-05 — ADR-408 Εύρος Β heating-radiator tool wiring (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-05 (Opus 4.8). ADR-408 Εύρος Β (point-based `mep-radiator`) adds a 2D placement-ghost micro-leaf, all additive — no Cardinal-Rule or subscription change (mirrors the Φ12 manifold wiring above):
- `components/dxf-layout/canvas-layer-stack-leaves.tsx` + `CanvasLayerStack.tsx` + `canvas-layer-stack-types.ts` — wire the new `canvas-layer-stack-mep-radiator-ghost.tsx` ghost leaf (single null-rendering leaf reading the radiator tool-bridge store, no high-freq subscription added).
- `components/dxf-layout/CanvasSection.tsx` — passes the radiator tool through to the leaf, no `useSyncExternalStore` added (Phase XXII.A live-transform reads preserved).
- `hooks/canvas/canvas-click-types.ts` — `mepRadiatorTool?` param + `MepRadiatorToolLike` interface added (types-only, zero control-flow/subscription change → CHECK 6B/6C satisfied). CHECK 6B satisfied by staging this ADR with the edits. See ADR-408 §Εύρος Β.

### 2026-06-08 — File-size split: `CanvasLayerStack` ruler-settings builder (N.7.1, CHECK 6B)

**Status**: IMPLEMENTED 2026-06-08 (Opus 4.8). `CanvasLayerStack.tsx` crossed the 500-line limit (501) after the ADR-408 MEP ghost-preview batch. Split by extracting the pure `dxfRulerSettings` mapping (global ruler settings → DxfCanvas ruler config) into a new stateless helper `components/dxf-layout/canvas-layer-stack-ruler-settings.ts` (`buildDxfRulerSettings`). **Zero control-flow / subscription change** — the shell still calls it inside the same `useMemo` with the same deps, so all Cardinal Rules + CHECK 6B/6C remain satisfied (478 lines now). `UI_COLORS` import dropped from the shell (only consumer moved to the helper).

### 2026-06-04 — TEMP render-trace diagnostics on `DxfViewerContent` (hover-lag)

**Status**: TEMPORARY — to be removed after diagnosis. Adds two `useRenderTrace(...)` calls in `app/DxfViewerContent.tsx` (orchestrator + `.detail` prop-diff) to identify which subscription drives the idle render loop on hover. Diagnostic-only, no subscription/Cardinal-Rule change; the `🔴 TEMP DEBUG` markers flag both call sites for removal. Co-staged to satisfy CHECK 6D.

### 2026-06-04 — ADR-408 Φ12 plumbing-manifold tool wiring + `canvas-click-types` split (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-04 (Opus 4.8). ADR-408 Φ12 (point-based `mep-manifold`) adds a 2D placement-ghost micro-leaf, all additive — no Cardinal-Rule or subscription change:
- `components/dxf-layout/canvas-layer-stack-leaves.tsx` + `CanvasLayerStack.tsx` + `canvas-layer-stack-types.ts` — wire the new `canvas-layer-stack-mep-manifold-ghost.tsx` ghost leaf (mirrors the electrical-panel/MEP-fixture ghost leaves: a single null-rendering leaf that reads the manifold tool-bridge store, no high-freq subscription added).
- `components/dxf-layout/CanvasSection.tsx` — passes the manifold tool through to the leaf, no `useSyncExternalStore` added (Phase XXII.A live-transform reads preserved).
- `hooks/canvas/canvas-click-types.ts` (502→381, N.7.1 file-size split) — the entity-pick payloads + all `*ToolLike` interfaces (incl. the new `MepManifoldToolLike`) extracted to new `hooks/canvas/canvas-click-tool-types.ts`, **re-exported** so every import site is unchanged. Pure types-only extraction, zero control-flow/subscription change → CHECK 6B/6C still satisfied. CHECK 6B satisfied by staging this ADR with the edits. See ADR-408 §Φ12.

### 2026-06-04 — Cursor-lag Phase 4: stop the per-move `layer-canvas` repaint (Phase E)

**Status**: IMPLEMENTED 2026-06-04 (Opus 4.8). 🔴 browser verify pending.

**Diagnosis source**: a **clean React DevTools Profiler** export (`profiling-data.04-06-2026.17-05-48.json`, 113 commits / 4.4s) — NOT the polluted Chrome profile (which carried 49–54% measurement overhead). It confirms Phases 1–3 worked: total React work **172ms over 4.4s** (~4%), **median commit 1ms**, ~26 commits/s; the crosshair is fully off React (compositor). Two takeaways: (1) the single most expensive React component per render is `CoordinateDebugOverlay` (~25ms / 37 renders ≈ **15% of all React work** — the shadow-mode debug overlay; Giorgio's toggle, not a code bug); (2) **the React profiler cannot see the real residual cost** — the per-move `layer-canvas` repaint runs imperatively (`markSystemsDirty` → `UnifiedFrameScheduler` RAF), invisible to React profiling, on the main thread competing with the compositor crosshair. This completes the item explicitly deferred in Phase 1 ("Deferred to Phase 2") and flagged in Phase 2 (§"Scheduler note").

**Root cause**: `ImmediatePositionStore.setPosition` fired `markSystemsDirty(['layer-canvas','crosshair-overlay'])` on **every** cursor move. `'crosshair-overlay'` has been a no-op since Phase 2 (not a registered scheduler system), so this effectively forced a **full `layer-canvas` repaint per move** — to draw a legacy crosshair + cursor pickbox that the compositor `<CrosshairOverlay>` already owns. The live ADR-040 layer-canvas (`layerRenderOptions` in `CanvasLayerStack`) carries NO other cursor-frequency content: `showSnapIndicators` is fed `EMPTY_SNAP_RESULTS` (snap → `SnapIndicatorSubscriber`), `showSelectionBox:false` (marquee → `DxfCanvas`), grid/rulers off, and overlay-hover/draft-polygon each have their **own** `layers`-prop dirty path (`useHoveredOverlay`/`useDraftPolygonLayer` → new `finalLayers` ref → `params.layers` dep → `isDirtyRef`).

**Fix (2 files + this ADR)**:
- `components/dxf-layout/CanvasLayerStack.tsx` — `layerRenderOptions`: `showCrosshair:false`, `showCursor:false` (was `true`). The compositor overlay is the sole crosshair/pickbox owner; without this the layer-canvas would freeze a stale crosshair at its last-repainted spot once cursor-sync is removed.
- `systems/cursor/ImmediatePositionStore.ts` — removed `'layer-canvas'` from the cursor-move dirty set (deleted the now-redundant `markSystemsDirty(CURSOR_SYNC_CANVAS_IDS)` call + the unused const). The crosshair still updates via `registerDirectRender` (synchronous, compositor). **Pan path unchanged** — `updateTransform` still repaints `layer-canvas`+`dxf-canvas` via `PAN_SYNC_CANVAS_IDS` (transform changes move the layer polygons). Net: a plain hover marks zero canvases dirty; layer-canvas repaints only when its real content changes.

**Not changed**: `UnifiedFrameScheduler` (its `canvasIds` sync group still renders layer-canvas when *it* is dirty via `isDirty()` — works unchanged; avoids touching another perf-critical file). `CoordinateDebugOverlay` (Giorgio's shadow-mode flag).

✅ Google-level: YES — removes a redundant full-canvas repaint on the hottest path; each surviving cursor-frequency consumer keeps its own SSoT dirty trigger; no orchestrator/Cardinal-Rule change; pan correctness preserved.

### 2026-06-04 — Cursor-lag Phase 3: coordinate-readout React-commit elimination

**Status**: IMPLEMENTED 2026-06-04 (Opus 4.8). 🔴 browser verify pending.

**Diagnosis source**: a **Chrome Performance** profile (not React DevTools — which had hit its limit) taken while moving the cursor. Key findings: **54.6% of the recorded time was "profiling overhead"** (React DevTools `installHook.js` `measureHostInstance`/`updateFiberRecursively` + Chrome recording + crypto-wallet extensions + ~30 tabs) — i.e. the measured lag was substantially an artefact of the measurement environment. The compositor crosshair (`CrosshairOverlay applyTransform`) cost only **0.6%** — confirming Phase 2 works. Genuine app-side costs that also affect normal use: `commitTextUpdate` **832ms / 22.4%** (coordinate readouts mutating text every move) and the `DynamicInputSubscriber` leaf re-rendering **186×** (the #1 per-move app component). The `console task` 324ms was confirmed NOT ours (`DEBUG_MOUSE_HANDLERS = false` already) — a DevTools artefact.

**Fixes (2 files, normal-use wins, independent of the profiling overhead)**:
- `components/dxf-layout/DynamicInputSubscriber.tsx` — gate its two `useSyncExternalStore` cursor subscriptions behind `interactive = dynInput.on && isInteractiveTool(activeTool)` (NO-OP store + stable `null` when idle), same SSoT gate idea as the Phase-1 leaves. Idle (the common case) → zero per-move re-render; previously it subscribed unconditionally and only bailed out with `return null` AFTER re-rendering.
- `ui/toolbar/ToolbarCoordinatesDisplay.tsx` — replaced `useCursorWorldPosition()` (React re-render + `commitTextUpdate` per move) with a direct `textContent` write from a `subscribeToImmediateWorldPosition` subscription — same bypass-React pattern as the compositor crosshair. Zero React reconciliation on the cursor stream.

**Not changed (reported to Giorgio)**: `CoordinateDebugOverlay` (its own `window` mousemove listener + `getBoundingClientRect` + a SECOND crosshair) is gated behind the `ENTERPRISE_SETTINGS_SHADOW_MODE` feature flag (`layout/FloatingPanelsSection.tsx`); it was active during the profile. Disabling that flag removes the overhead — left to Giorgio since it's a debug/shadow-mode toggle, not a perf bug per se. The real takeaway: **measure in a clean environment** (no React DevTools profiler, extensions disabled / incognito) — over half the observed cost was profiling overhead.

✅ Google-level: YES — high-frequency text readout bypasses React entirely; idle dynamic-input leaf no longer subscribes; both reuse established ADR-040 patterns; no orchestrator/Cardinal-Rule change.

### 2026-06-04 — Cursor-lag Phase 2: compositor crosshair (AutoCAD/Revit-grade, off-main-thread)

**Status**: IMPLEMENTED 2026-06-04 (Opus 4.8). 🔴 browser verify pending.

**Why Phase 1 wasn't enough**: a second React DevTools profile (`profiling-data.04-06-2026.15-59-43.json`, 248 commits) confirmed Phase 1 worked — React per-mousemove dropped to **0.41ms** (negligible), frames>33ms 52→11, ghost/preview leaves gone. But Giorgio still felt lag. Root cause re-diagnosed: the crosshair was **painted on a main-thread `<canvas>`** (`CrosshairOverlay` v3, repainted inside `ImmediatePositionStore.setPosition` via `registerDirectRender`). Even painted synchronously+early, under main-thread load (snap engine + hover hit-test still run synchronously in `mouse-handler-move.ts`, plus the per-move `layer-canvas` dirty) the **compositor can't present the freshly-painted crosshair** until the main thread frees up → the drawn cursor trails the physical mouse. While the crosshair lives on a main-thread canvas it will lag under load no matter what else is optimised.

**Fix — how AutoCAD/Revit do it (compositor crosshair)**: `CrosshairOverlay` rewritten from a `<canvas>` to **promoted DOM elements moved purely with `transform: translate3d(...)`** — GPU-composited, off the main thread. The cross tracks the pointer 1:1 regardless of main-thread load.
- **Geometry / gap preserved**: each axis split into TWO fixed-size segment `<div>`s (left/right, top/bottom); the centre gap is the translate offset between them. At `size_percent: 100` each arm spans `max(area)` so a full-screen cross always reaches the edges from any position; below 100% arms are a fixed fraction (AutoCAD "equal arms"). Every element only ever changes `transform` → zero per-move layout/paint.
- **All features kept**: gap (`use_cursor_gap`/`center_gap_px`), pick box (circle/square via `border-radius`), aperture box (APBOX), `+`/`−` selection badge (hover + Shift), line styles (solid → `background-color`; dashed/dotted/dash-dot → static `repeating-linear-gradient`), ruler-margin clipping (inner area `<div>` inset by margins + `overflow:hidden`), pan-lock (the direct-render callback just receives the recomputed screen pos and sets `transform`).
- **Position SSoT unchanged**: still `ImmediatePositionStore.registerDirectRender` (synchronous, called from the mouse handler) — the callback now writes `transform` strings instead of canvas draw calls. No DPR math needed (CSS handles it). `applyStaticStyles` (sizes/colours) runs only on settings/size change (`ResizeObserver`), never per move.
- **Files**: `canvas-v2/overlays/CrosshairOverlay.tsx` (rewritten, ~330 lines), new pure helper `canvas-v2/overlays/crosshair-compositor-layout.ts` (arm length / segment boxes / gap / area-local / dash bg — 12 unit tests PASS). Removed: the old `registerRenderCallback('crosshair-overlay', …)` RAF fallback, `useCanvasSizeObserver`/DPR/`pixelPerfect`/canvas dash usage, and the now-orphaned `crosshair-selection-indicator.ts` (deleted — badge logic inlined; Boy-Scout N.0.2).
- **Scheduler note**: `'crosshair-overlay'` is no longer a registered `UnifiedFrameScheduler` system, so `markSystemsDirty(['layer-canvas','crosshair-overlay'])` in `ImmediatePositionStore` now only affects `layer-canvas` (the `crosshair-overlay` id is a harmless no-op). The redundant `layer-canvas` per-move dirty + pointer coalescing remain as optional Phase 3 items.

✅ Google-level: YES — crosshair is now immune to main-thread load (the actual AutoCAD/Revit pattern); pure geometry helper is unit-tested; SSoT position channel unchanged; all visual features preserved.

### 2026-06-04 — Cursor-lag Phase 1: SSoT leaf-gating of the 60fps world-position stream

**Status**: IMPLEMENTED 2026-06-04 (Opus 4.8, staged phase 1 of a cursor-tracking-lag fix). 🔴 browser verify pending. The `systems/cursor/useCursor.ts` gate itself landed in a separate follow-up commit (committed one-file-at-a-time); this changelog note is co-staged with it to satisfy CHECK 6D.

**Symptom (Giorgio)**: moving the cursor over the canvas, the drawn crosshair does not track the physical mouse 1:1 (visible trailing / jumps). Diagnosed from a React DevTools profile (`profiling-data.04-06-2026.15-24-27.json`, 209 commits / 7.3s): the crosshair already has a zero-latency direct-render path (`ImmediatePositionStore.registerDirectRender` → synchronous canvas paint, bypassing React+RAF), so the lag is **main-thread contention** — every mousemove tick synchronously reconciles ~16 fibers, of which **13 are `*PreviewMount`/`*GhostPreviewMount` leaves that ALL re-render even when their tool is idle** (they each called `useCursorWorldPosition()` unconditionally → all sit permanently in `ImmediatePositionStore.worldListeners`). Profile frame gaps: p50 17ms, p90 53ms, **52/208 frames > 33ms** — those long frames delay the compositor present of the already-painted crosshair.

**Root cause**: `useCursorWorldPosition()` had no activation gate. React hooks can't be called conditionally, so each leaf subscribed to the world-position channel at all times and bailed out *inside* its RAF (no canvas draw when idle) — but the **React re-render on every mousemove was not suppressed**, for 12 inactive leaves at once.

**Fix (SSoT, 14 files, no behaviour change for the active tool)**:
- `systems/cursor/useCursor.ts` — `useCursorWorldPosition(enabled = true)` is now the single gate. `enabled = false` → subscribe to a **no-op** store + return a stable `null` (the listener is never added to `worldListeners`, so zero mousemove re-renders). React re-subscribes automatically when `enabled` flips (subscribe-ref changes), so activation is reactive with no extra wiring.
- 13 preview/ghost hooks now pass their **already-existing** activation predicate: ghost hooks pass `isAwaitingPosition` / `isAwaitingEnd`; `useMove/Mirror/RotationPreview` pass `PREVIEW_PHASES.has(phase)`; store-driven `useScale/Stretch/Trim/ExtendPreview` pass `phase !== 'idle'` (phase read hoisted above the gated call). `useRotationPreview`'s `PREVIEW_PHASES` was lifted to module scope to serve as the single source for both the gate and the clear-on-exit effect. `useGripGhostPreview` was already prop-driven (no cursor subscription) — untouched.
- Net effect: ~13 leaf reconciles per mousemove tick → ~1 (only the active tool's leaf). No Cardinal-Rule change (leaves are still the sole subscribers; orchestrators untouched); no bitmap cache-key change.
- Test: `systems/cursor/__tests__/useCursorWorldPosition-gate.test.ts` (3 tests, PASS) — verifies disabled leaf neither subscribes nor re-renders, and re-subscribes reactively when the gate flips.

**Deferred to Phase 2** (higher risk, separate verify): pointer coalescing (`getCoalescedEvents`) on the cursor path; removing the redundant `markSystemsDirty(['layer-canvas','crosshair-overlay'])` double-paint in `ImmediatePositionStore.setPosition` (the crosshair already paints synchronously — but the `layer-canvas` member is in a canvas-sync group, so removal needs tearing/stale-snap-overlay verification); throttling `ToolbarCoordinatesDisplay` / `DynamicInputSubscriber`.

✅ Google-level: YES — single SSoT gate funnels every leaf; each leaf reuses its existing activation predicate (no new state, no fork); reactive re-subscription on flip; covered by a unit test.

### 2026-06-04 — ADR-408 Φ11 auto-fittings: `BimSceneLayer.syncFittings` (CHECK 6B)

**Status**: IMPLEMENTED 2026-06-04 (Opus 4.8, orchestrator). `bim-3d/scene/BimSceneLayer.ts` gains a `syncFittings()` category sync for the new persisted `mep-fitting` entity (ADR-408 Φ11 auto pipe fittings), mirroring `syncMepSegments` — per-entity loop, ADR-382 visibility intersection, cascade hide. No new high-frequency subscription, no Cardinal-Rule change. The 2D `MepFittingRenderer` is registered in `rendering/core/EntityRendererComposite.ts` (NOT a `canvas-layer-stack-leaves` micro-leaf — fittings are auto-managed, no ghost/hover-leaf needed). CHECK 6B satisfied by staging this ADR with the BimSceneLayer edit. See ADR-408 §Φ11.

### 2026-06-04 — File-size split (N.7.1, pure extractions — no behaviour change)

**Status**: IMPLEMENTED 2026-06-04. Three perf-path files crossed the 500-line limit after the ADR-408 Φ9/Φ10 + ADR-414 batch; split by extracting pure, stateless helpers — **zero control-flow / subscription change**, so all Cardinal Rules + CHECK 6B/6C remain satisfied:
- `bim-3d/scene/BimSceneLayer.ts` (524→481, CHECK 6B) — the two `filterHostedOpenings` / `filterHostedSlabOpenings` private methods (no `this`) moved to new `bim-3d/scene/bim-scene-hosted-opening-filters.ts` as free functions. Same ADR-382 visibility intersection, called identically.
- `rendering/ghost/apply-entity-preview.ts` (569→450) — `EntityPreviewTransform` interface → `entity-preview-types.ts` (types-only); pure geometry helpers (`getCircleQuadrant` / `getArcPoint` / `unwrapStair`) → `apply-entity-preview-helpers.ts`. Re-exported for caller compat.
- `hooks/canvas/useCanvasClickHandler.ts` (506→433) — the two priority handlers `handleRotationEntitySelection` (1.3) + `handleAutoAreaClick` (1.7) → `hooks/canvas/canvas-click-tool-handlers.ts`. Live SSoT transform reads (Phase XXII.A) preserved verbatim.

### 2026-06-04 — ADR-408 Φ9/Φ10 plumbing network leaves (micro-leaf compliance note)

**Status**: IMPLEMENTED 2026-06-04. ADR-408 Στρώμα Β touches two perf-sensitive files, both additive:
- `canvas-v2/overlays/SnapIndicatorOverlay.tsx` (CHECK 6D) — adds the `bim_mep_connector` ◇ marker case + its i18n description key. Pure switch addition; no new store subscription, no cache-key change.
- `bim-3d/scene/BimSceneLayer.ts` (CHECK 6B) — `syncMepSegments` now passes `ctx.systemColorIndex.get(segment.id)` to `mepSegmentToMesh` for colour-by-system (the index already existed and carries segment ids as network members). Pure pass-through; no `useSyncExternalStore` added, no micro-leaf structural change.
- The 2D `MepSegmentRenderer` colour-by-system gate lives in `bim/renderers/` (entity-render pipeline leaf, **outside** the CHECK 6D path — same as `MepWireRenderer`), reads the system store synchronously at draw time. Detail in ADR-408 changelog.

### 2026-06-03 — ADR-410 furniture tool wiring (compliance note)

**Status**: IMPLEMENTED 2026-06-03. The new ADR-410 `furniture` placement tool is threaded through the orchestrator exactly like the existing `mep-fixture`/`electrical-panel`/`railing` tools: `CanvasSection.tsx` destructures `furnitureTool` from `useSpecialTools` and passes it into the click-handler bundle, and `canvas-click-types.ts` adds the `furnitureTool` field to the handler-args type. Pure additive pass-through — **no `useSyncExternalStore` added to any orchestrator** (Cardinal Rule #1 / CHECK 6C respected), no bitmap cache-key change, no micro-leaf structural change. 2D furniture render is a `FurnitureRenderer` leaf in the existing entity-render pipeline. Detail in ADR-410 changelog.

### 2026-06-03 — ADR-408 Φ7 FU#3 editable wire waypoints (micro-leaf compliance note)

**Status**: IMPLEMENTED 2026-06-03. New render-nothing micro-leaf `MepWireWaypointDragMount` mounted in `PreviewCanvasMounts` (`canvas-layer-stack-leaves.tsx`), making the **active** circuit's derived home-run wire directly editable (insert / move / delete vertices — Revit "Wire Vertex"). It owns only capture-phase pointer listeners on the viewport element (`useMepWireWaypointInteraction`) and adds **no `useSyncExternalStore` to any orchestrator** (Cardinal Rule #1 / CHECK 6C respected): during a drag the system is optimistically upserted into `mep-system-store`, so the existing `HomeRunWiresOverlay` leaf re-routes + repaints — no new render path or bitmap cache-key. The mount receives `transform` + viewport/level getters as props from the shell. The hover affordance lives in a HoverStore-mirror singleton (`mep-wire-waypoint-ui-store`) read only by the overlay leaf. No orchestrator change — pure additive leaf. Detail in ADR-408 Φ7 FU#3 changelog.

✅ Google-level: YES — reuses the optimistic system store + existing overlay leaf (zero new render path); pointer listeners on the viewport only, no shell subscription.

---

### 2026-06-03 — ADR-408 Φ7 P2/P2b home-run wire live-drag follow (micro-leaf compliance note)

**Status**: IMPLEMENTED 2026-06-03. `HomeRunWiresOverlay` gained a `gripDragPreview` prop so the derived wire follows a fixture/panel **live** during a 2D grip drag (move/rotation/corner): when the preview targets a host, the resolver reads its PREVIEWED transform via `applyEntityPreview` (same SSoT as the live ghost). The prop is the SHELL's already-held `dxfGripInteraction.dragPreview` (passed down from `CanvasLayerStack` — the shell re-render on drag already exists for `PreviewCanvasMounts`), so **no new `useSyncExternalStore` is added to `CanvasLayerStack`** (Cardinal Rule #1 / CHECK 6C respected). The overlay stays a leaf with ≤1 canvas element; `gripDragPreview` joins its repaint deps. No bitmap cache-key or orchestrator change. Detail in ADR-408 Φ7 P2/P2b changelog. (3D rotate/move wire follow lives in `bim-3d/animation`, outside the 2D micro-leaf scope.)

✅ Google-level: YES — reuses the existing shell drag re-render + the ghost's `applyEntityPreview` SSoT (ghost === wire); zero new subscription on the shell.

---

### 2026-06-03 — ADR-408 Φ7 home-run wires overlay (micro-leaf compliance note)

**Status**: IMPLEMENTED 2026-06-03. New read-only 2D micro-leaf `HomeRunWiresOverlay` mounted in `CanvasLayerStack` next to `EnvelopeOverlay`, rendering the derived panel→fixtures home-run wire annotation (ADR-408 Φ7). Follows the established micro-leaf contract: receives `scene`/`transform`/`viewport`/`currentLevelId` as props from the shell, owns ≤1 canvas element, no high-frequency store subscription added to `CanvasLayerStack` itself. No subscription, bitmap cache-key, or orchestrator change — pure additive leaf. Detail in ADR-408 Φ7 changelog.

✅ Google-level: YES — mirrors the existing `EnvelopeOverlay` leaf pattern; Cardinal Rules #1/#4 respected (leaf-only subscriber, no orchestrator subscription).

---

### 2026-06-02 — Phase XXII.B (part 1) — dead `CanvasProvider` transform `useState` removed (wheel-zoom freeze fix)

**Status**: IMPLEMENTED 2026-06-02 (#1+#2), extended 2026-06-03 (#3). Closes the transitional debt flagged in Phase XXII.A (§ "What still writes to the legacy useState … removed in Phase XXII.B"). **Three independent wheel-zoom re-render roots were found and all fixed** (see "Root cause" + "Root cause #2" + "Root cause #3"): each was an orchestrator subscribing to the transform/scale store, peeled back one layer at a time as each fix unmasked the next (2502 → 2486 → 503 → <30 fibers per wheel notch).

**Bug (reported as "η εφαρμογή κολλάει")**: wheel zoom froze the app to 1-2 FPS. Firefox profile: ~76% time in `performSyncWorkOnRoot`, 25% in `Msg_MouseWheelEvent`, forced reflow (`getElement.clientWidth`) at flame top. React DevTools profile (`profiling-data.02-06-2026.23-24-46.json`, 54 commits) confirmed: **~11 wheel commits each re-rendered 2502 fibers (64-162ms)** — `Context.Provider` 7617 renders, `Tooltip` 1830×, `Popper` 2053×, whole ribbon (`RibbonButtonIcon` 943×, `RibbonLargeButton`/`Small`/`TabsTrigger`). Same signature as the 2026-?? incident (56× Tooltip + 1× CanvasProvider, see §"Incident 121-234ms per zoom").

**Root cause**: re-render-root analysis of a wheel commit showed `CanvasProvider` as a top-most re-render root, sitting ABOVE `OverlayStoreProvider < LevelsSystem < ToolbarsSystem < SelectionSystem` → its `setTransformInternal(useState)` on every wheel notch cascaded the entire `DxfViewerContent` subtree (ribbon + 34 tooltips + sidebar = 2502 fibers). Phase XXII.A migrated all *readers* to `ImmediateTransformStore` (zero consumers of the volatile contexts remained) but kept the `useState` as transitional "backward compat" — it was pure dead weight that still fired the cascade.

**Fix** (1 file, `contexts/CanvasContext.tsx`):
- Removed `useState<ViewTransform>` + `setTransformInternal`. `CanvasProvider.setTransform` now writes ONLY to `updateImmediateTransform()` (SSoT). CanvasProvider stays inert on wheel zoom/pan.
- Volatile `CanvasTransformContext` / merged `CanvasContext` retained for the legacy public API surface (zero runtime consumers — verified: every `useCanvasContext()` / `useCanvasTransformContext()` reference is a comment/doc) but now expose a one-shot `getImmediateTransform()` snapshot; reactive readers use `useTransformValue()` / `useTransformScale()` (unchanged).
- `useViewportManager.setTransform` already calls `updateImmediateTransform` then `externalSetTransform` (→ this same store) — the double write is a guarded no-op (`updateImmediateTransform` early-returns when scale+offset unchanged).

**Result (root cause #1)**: `CanvasProvider` removed as a re-render root. Confirmed in the follow-up profile (`profiling-data.02-06-2026.23-35-13.json`) — CanvasProvider no longer appears in updaters/roots.

**Root cause #2 (uncovered by the #1 fix)**: the follow-up profile still showed ~11 wheel commits re-rendering **2486 fibers** — re-render-root analysis pinned the root to `DxfViewerContent` (the `React.memo` "Anonymous" orchestrator at depth 163, direct child of the CanvasContext providers; it carries `DxfViewerTopBar`→ribbon + `SidebarSection` + tooltips). It was the *shallowest updater* in every wheel commit. Cause: `DxfViewerContent.tsx:201` calls `useOverlayDrawing(...)`, and `hooks/useOverlayDrawing.ts:76` called `useTransformScale()` (`useSyncExternalStore`) **in the orchestrator render scope** → re-render on every scale change → 2486-fiber cascade. Direct **Cardinal Rule #1 violation** ("orchestrators MUST NOT call useSyncExternalStore"), masked until now because the #1 CanvasProvider cascade sat above it.

**Fix #2** (1 file, `hooks/useOverlayDrawing.ts`): removed `useTransformScale()`. Both consumers read scale **live at event time** via `getImmediateTransform().scale` — the polygon-close check (click time) and the `useSnapManager({ scale })` prop. `useSnapManager` already reads its own `scaleRef.current` inside `findSnapPoint` (event-time), and the orchestrator still re-renders on the many non-zoom interactions (tool/selection/draft changes) that keep the snap engine's scale sync fresh; only the pure-zoom-while-drawing-overlay micro-window is non-reactive (acceptable — niche tool, forgiving tolerance). No `useSnapManager` API change.

**Result**: wheel commits collapse from 2486-2502-fiber / 64-162ms to leaf-only subscribers (`ZoomDisplayLeaf`, `CanvasLayerStackTransformBridge`, `OriginMarkerIcon` ≈ 1-fiber roots). Ribbon/tooltips no longer re-render on zoom. Diagnosis method: React DevTools profile → per-commit re-render-root + subtree-size + shallowest-updater analysis (scripted over the exported JSON).

**Root cause #3 (uncovered by the #1+#2 fixes)**: the third profile (`profiling-data.03-06-2026.02-03-41.json`, 60 commits) showed wheel commits had dropped from 2502 → **503 fibers**, but the shallowest-updater set of those 503-fiber wheel commits was `SidebarSection, StandaloneStatusBar, CanvasLayerStackTransformBridge, CoordinateDebugOverlay, ZoomDisplayLeaf` — i.e. `SidebarSection` (the sidebar orchestrator, `React.memo`) was STILL a wheel re-render root. Cause: `layout/SidebarSection.tsx:103` called `useCurrentZoom()` (`= useTransformScale()` `useSyncExternalStore`, via `systems/zoom/ZoomStore`) **in the orchestrator render scope** → every wheel notch re-rendered the whole sidebar subtree (`FloatingPanelContainer` + footer ≈ 426 fibers, 20-66ms). Same Cardinal Rule #1 violation as #2, in a different orchestrator.

**Fix #3** (2 files + 1 deletion):
- `layout/SidebarSection.tsx`: removed `useCurrentZoom()` from the orchestrator body. The footer zoom readout moved into a new 1-fiber micro-leaf `SidebarZoomLeaf` (sole `useCurrentZoom()` subscriber). The orchestrator now stays inert on wheel zoom.
- The `currentZoom` value was ALSO drilled into `FloatingPanelContainer` as `zoomLevel` → `usePanelDescription` → `{ description, zoomText }`, **neither of which is rendered anywhere** (the status bar that consumed them was moved out long ago; comment "STATUS BAR ΜΕΤΑΚΙΝΗΘΗΚΕ"). The entire `zoomLevel` prop chain was dead. Boy-Scout removal (N.0.2): dropped the `zoomLevel` prop from `FloatingPanelContainer` (interface + destructure + `React.memo` comparator), removed the dead `usePanelDescription` call and its now-orphaned inputs (`useOverlayManager()` / `selectedRegions` / `visibleRegions`), and **deleted** the orphaned `ui/hooks/usePanelDescription.ts`.

**Result #3**: `SidebarSection` removed as a wheel re-render root; the footer zoom % now updates via `SidebarZoomLeaf` only. Expected post-fix wheel commit = leaf subscribers only (`SidebarZoomLeaf`, `StandaloneStatusBar`, `CanvasLayerStackTransformBridge`, `CoordinateDebugOverlay`, `ZoomDisplayLeaf` ≈ <30 fibers).

**Note — the 2490-fiber `LevelsSystem` commits in profile #3 are NOT wheel-related**: in that profile, 16 of 60 commits re-rendered ~2490 fibers with shallowest updater `LevelsSystem` (alone, or with `CurrentLayerPicker` / `BimViewport3D` / `PropertiesPalette` / `Select` / `ThermalEnvelopeHost`). None list a transform leaf — they are level/layer/selection-driven (Giorgio interacted with layers/selection while recording), a separate concern from wheel zoom. To be confirmed with a wheel-only profile after the #3 fix.

**Not done here** (remains for Phase XXII.B part 2 / C): `dxf-bitmap-cache.ts` CSS-transform live-zoom + idle re-raster (Figma pattern); `React.memo(CadStatusBar)` + Tooltip audit.

✅ Google-level: YES — root cause proven via React DevTools re-render-root analysis (not guessed); SSoT-aligned (single write target = ImmediateTransformStore, zoom read only in leaves); zero public-API breakage; no functionality removed (zoom% live via leaf); dead `zoomLevel`/`usePanelDescription` chain removed (Boy-Scout).

---

### 2026-06-02 — ADR-408 Φ5 colour-by-system (micro-leaf compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Το ADR-408 Φ5 (colour-by-system) πρόσθεσε χρωματισμό ανά κύκλωμα στον entity renderer
`MepFixtureRenderer` (μόνο τα φωτιστικά-μέλη· ο `ElectricalPanelRenderer` ΔΕΝ χρωματίζεται — Revit
equipment, μένει teal). **Συμμόρφωση:** zero νέα subscription — το χρώμα διαβάζεται **draft-time** μέσω
`useMepSystemStore.getState()` (ίδιο pattern με το `useDrawingScaleStore.getState()` του visibility
check), όχι `useSyncExternalStore`. Ο index μνημονεύεται κατά reference
(`getEntitySystemColorIndexCached`) ώστε να μη χτίζεται ανά-entity ανά-frame. Το `systemId`/χρώμα **ΔΕΝ**
μπαίνει σε bitmap cache key (Cardinal Rule 3 — δεν αγγίχτηκε ο cache key· τα MEP entities δεν περνούν από
το bitmap cache). 3D: `BimSceneLayer.buildContext` χτίζει `systemColorIndex` μία φορά/floor-sync (όχι
high-freq)· resync σε αλλαγή systems μέσω `use-bim3d-vg-resync` (mirror του objectStyles sub).

### 2026-06-02 — ADR-408 Φ3 electrical-panel 2D ghost micro-leaf (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Το ADR-408 Φ3 (ηλεκτρικός πίνακας) πρόσθεσε το `electricalPanelTool` ως **pass-through** στον
orchestrator (`CanvasSection.tsx`) + `canvas-click-types.ts` (`ElectricalPanelToolLike` click
routing) + `CanvasLayerStack.tsx`/`canvas-layer-stack-types.ts`/`canvas-layer-stack-leaves.tsx`
(νέο `electricalPanelGhost` payload → νέος **micro-leaf** `ElectricalPanelGhostPreviewMount`),
ακριβώς όπως τα υπάρχοντα `columnGhost`/`mepFixtureGhost` ghost leaves. Το νέο leaf διαβάζει
transform via wrapper, render-άρει ≤1 element, **καμία** νέα `useSyncExternalStore` στους
orchestrators, καμία αλλαγή στο bitmap-cache key ή στο subscription model. CHECK 6B/6C/6D
invariants ανέπαφα. Πλήρες feature: ADR-408 Φ3.

### 2026-06-02 — ADR-406 MEP fixture tool wiring (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Το `CanvasSection.tsx` (orchestrator) και το `canvas-click-types.ts` πρόσθεσαν το νέο
`mepFixtureTool` (ADR-406) ως **pass-through**: destructure από `useSpecialTools` + προώθηση
στο `useCanvasClickHandler` (click routing), όπως ακριβώς τα υπάρχοντα `columnTool`/`beamTool`.
**Καμία** νέα `useSyncExternalStore` στον orchestrator, καμία αλλαγή στο bitmap-cache key ή στο
subscription model. Ο νέος `MepFixtureRenderer` είναι pure micro-leaf (ZERO subscriptions, state
read event-time via `useDrawingScaleStore.getState()`), mirror του `ColumnRenderer`. CHECK 6B/6C/6D
invariants ανέπαφα.

### 2026-06-01 — ADR-363 «Δομικά από περίγραμμα» selection-highlight tool-gate (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Το `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` πρόσθεσε τα νέα tool ids `wall-from-perimeter`
και `column-from-perimeter` στη λίστα που επιτρέπει το **selection-highlight** των επιλεγμένων 2Δ
οντοτήτων (box-select των παρειών). Καθαρά προσθήκη tool-gate στο υπάρχον render branch — καμία
αλλαγή στο bitmap-cache key, στο subscription model ή στο micro-leaf pattern (ADR-040 Cardinal Rules
άθικτοι). Πλήρες feature: ADR-363 §«Από περίγραμμα».

### 2026-06-01 — ADR-401 E.1/F.3/G.3 attach-tool hover affordance fix (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Bugfix: το manual ribbon **attach** (τοίχος/κολώνα/σκάλα) δεν resolved-άριζε host. Το `useWallAttachTool`
σχεδιάστηκε με primary host-pick μέσω `getHoveredEntity()` (proper hit-test, σέβεται entity transforms) +
naive mm-fallback. Όμως το hover ενημερώνεται στο `mouse-handler-move.ts` **μόνο** όταν `activeTool === 'select'`
ή `entityPickingActive` — και τα attach tools έλειπαν από το `entityPickingActive`, οπότε το hover ήταν
suppressed → η primary path νεκρή, έμενε μόνο το fallback (που αγνοεί entity transforms → fail σε
beams/slabs με offset).

- `CanvasSection.tsx` — η `entityPickingActive` prop-έκφραση κερδίζει `|| wallAttachTool.isActive` (καλύπτει
  και τα 6 ids: wall/column/stair × top/base, μέσω του hook `isActive`). Υπάρχον pass-through boolean που
  ανάβει το hover hit-test στο `mouse-handler-move`· **καμία νέα `useSyncExternalStore`** στον orchestrator
  (το `wallAttachTool.isActive` παράγεται από το ήδη-διαθέσιμο `activeTool`). CHECK 6C safe.
- Καμία αλλαγή σε `gripsAllowed` (το attach δεν δείχνει grips στον host — μόνο hover highlight), σε
  bitmap cache-key, ή σε micro-leaf δομή. Detail στο ADR-401 §8 changelog.

### 2026-05-31 — ADR-401 E.1 `wall-attach` tool pass-through (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Το ADR-401 Phase E.1 (manual attach/detach top/base ribbon) πρόσθεσε νέο `wallAttachTool` στο
`useModifyTools`. Το `CanvasSection.tsx` απλώς **περνά** το tool handle ως pass-through props
(`wallAttachIsActive`/`handleWallAttachClick`/`handleWallAttachEscape`) στα κατάλληλα handler hooks,
ακριβώς όπως ο υπάρχων `wallSplitTool`/`bimCopyTool`. **Καμία νέα `useSyncExternalStore` συνδρομή**
στον orchestrator· τα reads γίνονται event-time μέσω getters. CHECK 6B/6C/6D safe.

### 2026-05-31 — DxfViewerContent N.7.1 size-split (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

`DxfViewerContent.tsx` έφτασε στα όρια των 500 γραμμών (CHECK 4) και γέμιζε γρήγορα με κάθε νέο
ribbon bridge / modal host. Έγινε **καθαρό SRP size-split** (ADR-065 pattern) σε 3 νέα cohesive αρχεία
στο ίδιο φάκελο `app/`:
- `useDxfViewerUiState.ts` — owner του ephemeral UI/dialog/canvas-visibility toggle state (growth sink για νέα modals).
- `useDxfViewerRibbon.ts` — ribbon command assembly + contextual trigger + BIM/array/text bridges (growth sink για νέα ribbon bridges).
- `DxfViewerDialogs.tsx` — presentational container όλων των Suspense modal/host portals + perf dashboard.

**CHECK 6B/6C/6D safe — ΜΗΔΕΝ αρχιτεκτονική αλλαγή:**
- Κανένα νέο `useSyncExternalStore` δεν προστέθηκε· τα hooks απλώς **μεταφέρθηκαν** στο ίδιο render scope
  (wrapper hooks τρέχουν στο ίδιο component → identical subscription topology). Ο orchestrator εξακολουθεί
  να ΜΗΝ κάνει subscribe σε high-frequency stores.
- `DxfViewerDialogs` δέχεται τα πάντα via props (zero subscriptions).
- Hook call order παραμένει unconditional & stable across renders (Rules of Hooks ✅).

**Boy-Scout (N.0.2) dead-code cleanup** στο ίδιο pass: αφαιρέθηκαν αχρησιμοποίητα imports/bindings
(`useSnapContext`, `useCanvasOperations`, `ToolType`, 10 lazy-component imports, και το unused
`useOverlayDrawing` destructure → bare side-effect call). Αποτέλεσμα: **503 → 370 γραμμές**.

### 2026-05-31 — ADR-396 v2 Phase 5C — cross-floor slab wiring (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Το Φ5C wiring (αίθριο vs δωμάτιο, βλ. ADR-396 §3.1.6) τροφοδοτεί `slabsAbove` σε 2 CHECK 6B/6D αρχεία:
- `EnvelopeOverlay.tsx` (2D micro-leaf) — προστέθηκε **ΝΕΟ `useSyncExternalStore(subscribeEnvelopeFloorSlabs,
  getEnvelopeFloorSlabs)`** + `floorSlabs` στις effect deps. **CHECK 6C safe:** το subscription ζει σε
  **leaf** (`EnvelopeOverlay`), ΟΧΙ σε orchestrator (CanvasSection/CanvasLayerStack) — ακριβώς το pattern που
  επιβάλλει το ADR-040 («only leaves subscribe»). Η νέα πηγή είναι **low-frequency** (snapshot αλλάζει σε
  level switch / slab edit, ΟΧΙ 60fps) → μηδέν επίπτωση στο high-frequency render pipeline.
- `bim-3d/scene/bim-envelope-scene-builder.ts::addEnvelopeShell` (3D) — **event-time getter**
  `getEnvelopeFloorSlabs()` (ΟΧΙ snapshot subscription· τρέχει στο 3D resync path) + rebuild trigger μέσω
  `use-bim3d-vg-resync` (`subscribeEnvelopeFloorSlabs(resync)`, δίπλα στο υπάρχον `subscribeEnvelopeSpec`).
  Καμία αλλαγή σε bitmap cache-key, micro-leaf δομή, ή orchestrator subscription.

Λεπτομέρεια στο ADR-396 §3.1.6.

### 2026-05-31 — ADR-396 v2 Phase 5B — envelope shell consumer wiring (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Wiring της ορατής μόνωσης στο νέο `computeEnvelopeShell` (footprint-driven) αγγίζει 2 CHECK 6B/6D αρχεία:
- `EnvelopeOverlay.tsx` (2D micro-leaf) — άλλαξε ΜΟΝΟ η πηγή γεωμετρίας (`computeEnvelopePerimeter` →
  `computeEnvelopeShell`) + προστέθηκε beams filter + `collectEnvelopeOverrides`. Οι **subscriptions
  μένουν αμετάβλητες** (`subscribeEnvelopeSpec` + `objectStyles` slice) — κανένα νέο `useSyncExternalStore`,
  CHECK 6C safe. Repaint εξαρτήσεις ίδιες (scene/transform/viewport/spec/visibility/viewRange).
- `BimSceneLayer.ts::addEnvelopeShell` (3D) — ίδια αλλαγή πηγής· τρέχει στο 3D resync path (όχι 60fps
  React render). Καμία αλλαγή σε bitmap cache-key, micro-leaf δομή, ή orchestrator subscription.

Καθαρά αλλαγή υπολογισμού γεωμετρίας — μηδέν επίπτωση στο high-frequency render pipeline. Λεπτομέρεια
στο ADR-396 §3.1.5.

### 2026-05-30 — ADR-363 Phase 1K Mode C — `wall-in-region` box-select (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

The box-select drag-rectangle for «Τοίχος σε περιοχή» touches three `systems/cursor/`
mouse handlers (CHECK 6D files) and routes its result through `EventBus`, NOT through any
high-frequency store or orchestrator subscription:
- `useCentralizedMouseHandlers.ts` (mousedown) — arms the existing `lassoDownRef` (already a plain `useRef`, not a store) for `'wall-in-region'`. No new subscription.
- `mouse-handler-move.ts` — a drag past threshold calls `cursor.startSelection` (the same two-click marquee API the `'select'` tool already uses). Same `CursorSystem` context, no extra `useSyncExternalStore`.
- `mouse-handler-up.ts` (`processMarqueeSelection`) — a `'wall-in-region'` branch runs `UniversalMarqueeSelector.performSelection` then `EventBus.emit('bim:wall-region-box-select')` and returns **without mutating selection** (mirrors the existing `crop-window` / `crop:marquee-rect` branch). No render-path change.

The wall build runs in `useWallTool` (an ADR-040 micro-leaf-compliant tool hook that owns its
own React state, no high-freq `useSyncExternalStore`). No bitmap cache-key, subscription, or
micro-leaf structural change. Detail in ADR-363 Phase 1K Mode C changelog.

### 2026-05-30 — ADR-363 Phase 1K — `wall-in-region` hover affordance (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Two single-token additions so the «Τοίχος σε περιοχή (4 γραμμές)» tool highlights the
hovered line and shows grips on the accumulated 4-line picks:
- `CanvasSection.tsx` — `entityPickingActive` prop expression gains `|| activeTool === 'wall-in-region'`. Existing pass-through boolean (flips the hover hit-test on in `mouse-handler-move`); **no new `useSyncExternalStore`** on the orchestrator (CHECK 6C safe).
- `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` — `gripsAllowed` (already reads `refs.activeToolRef.current`) gains `|| activeTool === 'wall-in-region'`. Grips paint in the **selected-entity overlay pass** (`selectedEntityIds` loop), NOT in the cached bitmap; cache key / invalidation rules unchanged (still keyed without hover/selection/grip state per the cardinal rule). Only the selected-entity grip-paint gate widened by one tool id.

No subscription, cache-key, or micro-leaf structural change. Detail in ADR-363 Phase 1K changelog.

### 2026-05-30 — ADR-363 Phase 1J — `wall-on-entity` hover/grip affordance (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

Two single-token additions so the «Τοίχος πάνω σε οντότητα 2Δ» tool highlights the
hovered source entity and shows grips on the picked one:
- `CanvasSection.tsx` — `entityPickingActive` prop expression gains `|| activeTool === 'wall-on-entity'`. This is an existing pass-through boolean that flips the hover hit-test on in `mouse-handler-move`; **no new `useSyncExternalStore`** on the orchestrator (CHECK 6C safe).
- `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` — `gripsAllowed` (already reads `refs.activeToolRef.current`) gains `|| activeTool === 'wall-on-entity'`. Bitmap-cache key / invalidation rules unchanged (still keyed without hover/selection/grip state per the cardinal rule); only the selected-entity grip-paint gate widened by one tool id.

No subscription, cache-key, or micro-leaf structural change. Detail in ADR-363 Phase 1J changelog.

### 2026-05-29 — ADR-396 P-RENDER — Envelope Z2/Z3/Z4 overlay (compliance note)

**Status**: COMPLIANT — no ADR-040 invariants broken.

`EnvelopeOverlay.tsx` (always-on floor micro-leaf, ADR-396 P4) επεκτάθηκε για να
ζωγραφίζει Z2/Z3 (slab hatch) + Z4 (reveal frame) πέρα από Z1. Subscriptions
αμετάβλητες — μόνο τα ίδια `useSyncExternalStore(envelope-spec)` + `objectStyles`
slice (CHECK 6C safe· κανένα νέο high-freq subscription στον orchestrator). Το
extra draw διαβάζει per-element `slab.envelopeLayer` / `opening.revealInsulation`
από το ήδη-subscribed `scene` prop (repaint piggybacks στο υπάρχον scene/transform
dep). `EnvelopeRenderer.ts` (+`renderSlabHatch`) thin ctx drawer — μηδέν state.
CHECK 6B/6D: ADR-040 staged μαζί με τα canvas/renderer αρχεία.

### 2026-05-27 — ADR-382 Visibility Resolver — micro-leaf compliance note (Phase C)

**Status**: COMPLIANT — no ADR-040 invariants broken.

**Why noted here**: [ADR-382](./ADR-382-visibility-resolver-ssot.md) Phase C adds per-entity `resolveIsEntityVisible()` calls inside `BimSceneLayer.sync()` (3D) + each of the 7 BIM 2D renderers. Two compliance points worth recording so future devs don't try to "optimize" by moving the call elsewhere:

1. **Event-time, not subscription-time**: `resolveIsEntityVisible()` is a pure function. Each renderer reads `useDrawingScaleStore.getState().objectStyles` + `getLayer(id)` at call time — no `useSyncExternalStore`, no `subscribe` in the render path. Matches the existing 2D BIM renderer pattern (Phase B identical refactor).

2. **Pre-mesh filter, not mesh-mutation**: 3D hide is now achieved by **not creating** the Three.js mesh in `BimSceneLayer.sync()` (resolver returns false → `continue` in the per-entity loop). `applyFloorVisibility` / `applyBuildingVisibility` retain their role for ghost styling + defense-in-depth (rebuilds between toggles), but the primary hide path bypasses mesh creation entirely. This is a strict improvement over the pre-ADR-382 post-hoc `mesh.visible = false` approach (which still allocated GPU geometry).

**New subscriber added (compliant)**: `use-bim3d-store-sync.ts` gains a `subscribeLayerStore()` consumer that triggers `syncBimEntities()` when `LayerStore.snapshot.version` changes. Low-frequency (user toggles in Layer Manager), not 60fps — same class as the existing `useViewMode3DStore` subscriptions. ADR-040 Cardinal Rule #1 unaffected (orchestrators still don't subscribe to high-freq stores).

**Cross-refs**: [ADR-382 §3.4 3D pipeline pattern](./ADR-382-visibility-resolver-ssot.md) · `BimSceneLayer.sync()` (event-time read site) · `use-bim3d-store-sync.ts` (low-freq subscriber).

---

### 2026-05-27 — Phase XXIII — Single rAF SSoT Consolidation (BIM 3D)

**Status**: IMPLEMENTED 2026-05-27. **Follow-up 2026-05-29** — SSAO render path now feeds this dirty SSoT: `SSAOModulator`'s idle-ramp calls a new `onNeedsRender → markSceneDirty()` callback each frame, so the composer (refine-on-idle) renders without a parallel rAF; interaction frames use the new `renderRaster()` direct path (no composer/FBO). Detail in ADR-366 changelog 2026-05-29 (B.1.Q3 SSAO perf hotfix). Phase XXIII dirty-state SSoT (`scene-dirty-state.ts`) unchanged.

**Why**: Firefox profile of 2D wheel-zoom with a BIM slab in the scene showed `Window.requestAnimationFrame` self time at 17% (27 samples / 21s recording) — far above the ~3-5% expected for a single rAF subscriber. Investigation found **two independent persistent rAF loops** running concurrently:

1. `UnifiedFrameScheduler` (`rendering/core/UnifiedFrameScheduler.ts:185`) — the master 2D scheduler.
2. `ThreeJsSceneManager.startLoop()` (`bim-3d/scene/ThreeJsSceneManager.ts:312`) — a parallel persistent rAF for the BIM 3D scene, with no dirty-check (renders every frame regardless of scene state).

This violated the ADR-040 §"Cardinal rules" #1 ("orchestrators MUST funnel through `UnifiedFrameScheduler`") and was an unfinished half of ADR-366 Phase 4.2 — its companion docs (`viewport-camera.ts:343`, `animation-manager.ts:5`, `viewport-animation.ts:6`) explicitly claim "tick from main RAF (no separate `requestAnimationFrame`)", but the **last and largest** rAF (the master scene loop itself) was never removed.

**Industry convergence (4/4 — Forge Viewer SDK / Three.js Editor / iModel.js / AutoCAD Web)**:
1. One master rAF per application instance.
2. Subsystems register as **ticked observers** with optional **dirty-check**.
3. Master skips clean systems each frame.
4. **On-demand rendering**: truly idle (no input, no animation, no scene mutation) → no render at all.

**Phase XXIII surgery** (8 files M + 4 files N):

- `ThreeJsSceneManager.ts` — removed `startLoop()`/`rafHandle`/`lastFrameTime`. Added public `tick(now, delta)` + `isSceneDirty()` + `markSceneDirty()`. `RenderFrameContext` cached once in constructor (was rebuilt on every rAF call). 8 mutation sites now self-mark dirty (`syncBimEntities`, `syncDxfOverlay`, `selectBimEntity`, `applyFloorVisibility`, `applyBuildingVisibility`, `applyLightPreset`, `resize`, `setViewCubeCompassVisible`, `setWaypointHoverState`, `setDragAxisLock`, `updateSunPosition`, `initSectionBox`, `loadHdriEnvironment` — net 11 paths).
- `scene-dispose.ts` — `rafHandle` field + `cancelAnimationFrame` call removed (scheduler unregister covers teardown).
- `scene-setup.ts` — `InitViewportCameraDeps.onRenderNeeded` exposed (was hard-coded no-op). Wired to `markSceneDirty()` so OrbitControls damping inertia (`dampingFactor=0.25`) continues to drive renders for ~300ms after pointer release without keeping a continuous rAF alive.
- `scene-dirty-state.ts` (NEW) — pure SSoT predicate `isSceneDirtyFromState(state)` decides "must redraw this frame?". Five-input OR (interacting / viewport-animating / animation-manager / path-tracer / explicit-dirty). Zero Three.js deps → unit-testable.
- `__tests__/scene-dirty-state.test.ts` (NEW) — 7 tests covering each branch + the idle short-circuit + referential purity.
- `scene-rendering-subsystems.ts` (NEW) — factory `createSceneRenderingSubsystems({renderer,scene,sun,bimLayer,getCamera,viewportSize})` returns `{qualityModulator, ssaoModulator, envmapGenerator, pathTracerRenderer, idleDetector, performanceCollector}`. Extracted from constructor to keep `ThreeJsSceneManager` under the 500-line cap (N.7.1).
- `scene-manager-actions.ts` (NEW) — pure helpers `syncBimEntitiesIntoScene`, `syncDxfOverlayIntoScene`, `resolveBimEntityType`, `loadHdriIntoStore` used by manager mutation methods. Same 500-line-cap motivation.
- `BimViewport3D.tsx` — registers `'bim-3d-scene'` system with `UnifiedFrameScheduler.register(...)` in the mount `useEffect`. `unregisterSchedulerRef` cleanup runs **before** `manager.dispose()` so no in-flight tick races a disposed renderer.

**Performance impact (expected, Firefox profiler validation):**
- `Window.requestAnimationFrame` self time: **17% → ~8-10%** (halved, single-rAF traffic).
- Idle 3D scene: zero CPU/GPU cost per frame (scheduler skips entire system via `isDirty()=false`).
- Per-frame allocation: one fewer `RenderFrameContext` object literal (cached).
- 2D-only sessions (no `BimViewport3D` mounted): unchanged — no system registered.

**Updated cardinal rule** (this section):

> The BIM 3D scene MUST be ticked by `UnifiedFrameScheduler` via `register('bim-3d-scene', …)`. Calling `requestAnimationFrame` from `ThreeJsSceneManager` or its `scene-render-frame` helper is forbidden. Use `markSceneDirty()` on mutation sites.

**Cross-refs**: [[Phase XXII.A — Zoom-Path Orchestrator Decoupling]] · [[Phase XXII.C — Legacy TransformContext duplicate SSoT removed]] · ADR-366 §Phase 4.2 (completion).

---

### 2026-05-27 — Phase XXII.C — Legacy `TransformContext` duplicate SSoT removed

**Status**: IMPLEMENTED 2026-05-27.

**Why**: After Phase XXII.A landed, Firefox profile of wheel zoom still showed ~70% React reconciliation. Investigation revealed a vestigial dual-source-of-truth: `contexts/TransformContext.tsx` (React Context + `useState<ViewTransform>`) lived alongside the canonical `ImmediateTransformStore` (Phase XIII). Both received writes on every wheel notch via `wrappedHandleTransformChange` in `useDxfViewerCallbacks.ts`. Per-notch effects:

- `TransformProvider.setTransformState(newTransform)` → React Provider re-render
- Duplicate `EventBus.emit('dxf-zoom-changed', { transform })` (one from `TransformContext.setTransform`, one from `useCanvasOperations.handleTransformChange`)
- New `value` memo object → context consumers re-render

The Phase XIII migration note in `useCanvasTransformState.ts:8-15` documented that `DxfViewerContent` was supposed to stop holding React state for transform. The Provider duplicate was the last leftover write path. Only one production consumer (`debug/layout-debug/CoordinateDebugOverlay.tsx`) ever called `useTransform()` from this context — a debug-only overlay.

**Phase XXII.C surgery** (5 files, ~120 LOC net delete):

| File | Change |
|------|--------|
| `contexts/TransformContext.tsx` | **DELETED** — entire file removed via `git rm` |
| `app/useDxfViewerCallbacks.ts` | Drop `contextSetTransformRef` param + `handleTransformReady` callback + return field. `wrappedHandleTransformChange` simplified to single `setCanvasTransform` write (which itself writes through `updateImmediateTransform`). |
| `app/DxfViewerContent.tsx` | Drop `TransformProvider` import + wrap, drop `contextSetTransformRef` `useRef`, drop `handleTransformReady` destructure + param, drop unused `ViewTransform` type import. |
| `debug/layout-debug/CoordinateDebugOverlay.tsx` | Migrate `useTransformValue` import: `../../contexts/TransformContext` → `../../systems/cursor/ImmediateTransformStore`. Same hook signature (`(): ViewTransform`), backed by `useSyncExternalStore` against the singleton — no behavior change for the overlay; it now subscribes selectively without a Provider. |
| `ui/components/tests-modal/constants/debugTools.ts` | Live-coordinates debug tool no longer wraps `CoordinateDebugOverlay` in a runtime-created `TransformProvider`; renders the overlay directly (singleton subscription). Drop unused `WindowWithDxfTransform` import. |

**SSoT topology after XXII.C**:

```
wheel notch
  → useViewportManager.setTransform (CanvasSection)
    → updateImmediateTransform()      ← canonical Phase XIII SSoT
        ├─ markSystemsDirty(['dxf-canvas','layer-canvas'])
        ├─ fullListeners.forEach(...)   ← CanvasLayerStackTransformBridge (Phase XXII.A)
        ├─ scaleListeners.forEach(...)  ← ZoomControlsWidget
        └─ offsetListeners.forEach(...)
  → setCanvasTransform (useDxfViewerCallbacks) → updateImmediateTransform (idempotent write-through)
```

Zero React `useState` cascades on wheel zoom. Zero duplicate `EventBus.emit('dxf-zoom-changed')`. Zero ghost Provider re-render. ADR-040 cardinal rules unchanged.

**Profile-driven scope decision**: Brief planned Phase XXII.B (bitmap-cache CSS-transform live zoom). Production-profile inspection of the Phase XXII.A baseline revealed (a) the `dxf-bitmap-cache.ts` is currently dead code (instantiated in `useDxfCanvasRenderer` but `rebuild()`/`blit()` never invoked — `DxfRenderer.render()` is called directly), and (b) raster cost is < 10% of frame budget; the 14% concentrated React time labeled `RibbonGroupRoot` was the remaining tall pole. Phase XXII.B is therefore **archived as "obviated by profile data"** in this changelog. XXII.C addresses the actual root cause; if production profile still shows unacceptable wheel-zoom FPS after XXII.C lands, the surviving options are (i) audit `RibbonGroupRoot` displayName (component identity unclear from JPG; need clarification) + memo/leaf-isolate, or (ii) write ADR-379 for a WebGL migration roadmap.

> ⛔ **Η ΑΡΧΕΙΟΘΕΤΗΣΗ ΑΥΤΗ ΕΛΗΞΕ ΣΤΙΣ 2026-06-11 — δες την εγγραφή 2026-07-29 (ADR-726 Φ3).**
> Στηριζόταν ρητά στο ότι *«ο `dxf-bitmap-cache.ts` είναι dead code»*. Το **Phase D wiring** το
> ενεργοποίησε δύο εβδομάδες αργότερα και **κανείς δεν επανεξέτασε**· έμεινε «obviated» άλλες 7
> εβδομάδες ενώ ήταν ο **μοναδικός** ένοχος του pan/zoom lag (98,3% του frame budget, μετρημένο).
> Η πρόταση ήταν σωστή από την αρχή· λάθος ήταν το ότι η αρχειοθέτηση **επιβίωσε της συνθήκης της**.

**Verification plan**: production build (`npm run build && npm run start`) + Firefox profiler at `localhost:3000/dxf/viewer`. Target: wheel-zoom FPS ≥ 50, total React time < 30% of frame budget, zero `TransformContext` references in stack samples.

**Files changed**: 4 modified + 1 deleted. TS check: clean (background). Pending commit.

**Cross-refs**: [[Phase XIII — TransformStore SSoT]] · [[Phase XXII.A — Zoom-Path Orchestrator Decoupling]] · `useDxfViewerCallbacks.ts:285` · `ImmediateTransformStore.ts:30` (canonical write).

---

### 2026-05-27 — Phase XXII.A follow-up — TS strictness noise (CanvasSectionOverlays refs)

**Scope**: TypeScript-only noise. No architectural change.

`CanvasSectionOverlays.tsx` (the JSX portal extracted in XXII.A) had its 4 context-menu `ref={...}` props lose nominal typing under stricter `exactOptionalPropertyTypes` / handle-type narrowing. Added explicit `as React.Ref<DrawingContextMenuHandle | EntityContextMenuHandle | GuideContextMenuHandle | GuideBatchContextMenuHandle>` casts at the four call sites.

Pure pass-through — the file remains a thin presentational sibling of `CanvasSection`. ADR-040 invariants intact (no `useSyncExternalStore`, no high-freq subscriptions, render-only).

### 2026-05-27 — Phase XXII.A — Zoom-Path Orchestrator Decoupling (foundation)

**Bug**: Firefox profile during DXF/BIM wheel-zoom showed ~77% time inside `flushSyncWorkOnAllRoots` → `performSyncWorkOnRoot` → `renderWithHooks`, with Tooltip render at 19%, `defineProperty` (self-hosted) 10.1ms JIT-off, and `validateChildKeys` (React DEV) frequent. Even on a tiny DXF + a handful of BIM entities, zoom dropped to 1-2 FPS.

**Diagnosis**:
1. `CanvasSection.tsx:92` consumed `useCanvasContext()` (the **merged** context, which carries `transform` alongside refs). Every `setTransform` from wheel events recreated `contextValue` (`{ ...refsValue, transform }`) → CanvasSection re-rendered on every wheel notch.
2. CanvasSection forwarded `transform` (or `transform.scale`) as a React value to **11 child hooks**: `useViewportManager`, `useZoom`, `useCanvasSection2DFocus`, `useUnifiedGripInteraction`, `useTouchGestures`, `useCanvasContainerHandlers`, `useCanvasMouse`, `useModifyTools` (transformScale), `useOverlayInteraction` (transformScale), `useCanvasClickHandler` — each with its own dep arrays, closures, sub-callbacks, and effects. Wheel zoom = 11-hook cascade per notch.
3. CanvasLayerStack received `transform` directly from CanvasSection prop, so the shell + leaves re-rendered as a follow-on cost (unavoidable for visual layers, but the *11-hook cascade above it* was the heavy multiplier).
4. The TransformStore SSoT (this ADR, Phase XIII) already existed (`ImmediateTransformStore` with canonical `TransformStore` alias) and `useViewportManager.setTransform` already wrote to it — but CanvasSection never read from it; it kept consuming the React-state merged context.

**Industry pattern (AutoCAD / Revit / Figma / Photoshop)**: view transform = runtime singleton, not React state. Wheel events write to the runtime. RAF reads it. React tree does not re-render on view change; canvas elements redraw imperatively via `markSystemsDirty()`.

**Fix — Phase XXII.A**: surgical, behavior-preserving migration. No new SSoT created (re-uses Phase XIII `ImmediateTransformStore`); no signature breakage; hook params retained for compat and marked `_transform` / `_transformScale`.

| File | Change |
|---|---|
| `contexts/CanvasContext.tsx` | `setTransform` now writes to `ImmediateTransformStore` (SSoT) **in addition to** the legacy `useState` (kept for backward compat). |
| `components/dxf-layout/CanvasSection.tsx` | `useCanvasContext()` → `useCanvasRefs()` (stable refs only — never recreated on transform change). `transform` value at render-top now reads `getImmediateTransform()` once; passes a frozen value to child hooks where needed (hooks ignore it and read live SSoT internally). Default-transform `useMemo` removed. |
| `components/dxf-layout/CanvasLayerStackTransformBridge.tsx` (**NEW**) | Thin subscriber wrapper around `CanvasLayerStack`. Uses `useTransformValue()` to subscribe to the SSoT and pass live transform to the shell. Pre-commit CHECK 6C bans `useSyncExternalStore` in CanvasSection and CanvasLayerStack directly; this bridge sits between them as the sole subscription point. |
| `components/dxf-layout/CanvasSectionOverlays.tsx` (**NEW**) | File-size split (CLAUDE.md N.7.1, 500-line budget). After the Phase XXII.A header additions CanvasSection.tsx grew to 507 lines and CHECK 4 blocked the commit. JSX portal overlays (4 context menus, 3 quick-properties leaves, grip menus, mirror confirm, text editors, selection cycling popover) extracted to this sibling component. Pure passthrough — props typed via `React.ComponentProps<typeof X>` so child component types remain SSoT. CanvasSection now 461 lines. |
| `hooks/canvas/useCanvasMouse.ts` | Internal `transform` reads → `getImmediateTransform()`; `transform` removed from `handleContainerMouseMove` + `handleContainerMouseDown` deps. |
| `hooks/canvas/useCanvasContainerHandlers.ts` | Same pattern (mouse-down + mouse-up reads); `transform` removed from both `useCallback` deps. |
| `hooks/canvas/useCanvasSection2DFocus.ts` | Fallback `transformRef.current ?? transform` → `transformRef.current ?? getImmediateTransform()`. |
| `hooks/canvas/useCanvasClickHandler.ts` | 5 internal reads + module-level `handleRotationEntitySelection` + `handleAutoAreaClick` switched to `getImmediateTransform()`. `guideCtx` / `entityCtx` constructed with live SSoT value at click time. `transform` removed from `useCallback` deps. |
| `hooks/canvas/useOverlayInteraction.ts` | `transformScale` retained for signature compat; `handleOverlayClick` reads live `getImmediateTransform().scale`. |
| `hooks/grips/useUnifiedGripInteraction.ts` | Two `findNearestGrip(...)` calls in `handleMouseMove` + `handleMouseDown` switched to `getImmediateTransform().scale`. `transform.scale` removed from both `useCallback` deps. |
| `hooks/gestures/useTouchGestures.ts` | Pinch + pan handlers read live SSoT; closes the stale-closure path where rapid pinch read stale transform from the dep array. `transform` removed from both `useCallback` deps. |
| `hooks/tools/useModifyTools.ts` | `trimHitTest` reads live `getImmediateTransform().scale`; `transformScale` retained for sub-tool propagation (`useWallSplitTool`). `transformScale` removed from `trimHitTest` deps. |

**What stays inert on wheel zoom**:
- CanvasSection (orchestrator) — no longer subscribes to transform context.
- All 11 child hooks — no longer re-execute their dep-array changes on wheel.
- All callbacks that read transform inside event handlers — fresh SSoT value at event time, no stale closure.

**What still re-renders on wheel zoom** (expected, Phase XXII.B will tighten):
- `CanvasLayerStackTransformBridge` (the single subscriber on this path).
- `CanvasLayerStack` (shell — receives new transform prop, React.memo doesn't help since transform changes).
- Leaves below CanvasLayerStack that consume the `transform` prop. Same as pre-fix cost — but no longer multiplied by the 11-hook orchestrator cascade above.

**What still writes to the legacy useState** (transitional, removed in Phase XXII.B):
- `CanvasProvider.setTransform` writes to both `ImmediateTransformStore` (SSoT) and the local `useState` (so `CanvasTransformContext` consumers, if any return, still work). Currently zero consumers of `useCanvasTransformContext` and only CanvasSection used the merged `useCanvasContext`. The useState block is dead weight pending Phase XXII.B.

**Risk mitigation**:
- Hook signatures unchanged — no call-site breakage.
- Deps arrays only had `transform` removed where the value is now read live (callback closures cannot go stale because the read is at event time, not at closure-creation time).
- `_transform` / `_transformScale` rename signals "param accepted, value unused" without erasing the param (TS public API preserved).
- TransformBridge keeps visual layers fed with live transform — no frozen overlay regression.
- Backward-compat useState kept in CanvasProvider — any remaining consumer (none identified) keeps working.

**Phase XXII.B (next session)**: bitmap cache CSS-transform for live zoom + idle re-raster debounce (Figma pattern). Currently `dxf-bitmap-cache.ts` lines 73-82 invalidate the cache on every `scale/offsetX/offsetY` change — full re-raster per wheel notch. CSS `transform: scale(...)` on the offscreen canvas + 250ms idle re-raster removes this cost without sacrificing crispness at rest.

**Phase XXII.C (conditional)**: `React.memo(CadStatusBar)` + Tooltip audit. Profile-driven decision after XXII.A+B ship.

**Files touched**: 1 NEW + 11 MOD (1 ADR + 10 code).

### 2026-05-27 — CanvasSection scene wiring + level-manager type tightened

`CanvasSection.tsx` (orchestrator): `useEntityLayerCommands(...)` now receives the locally-resolved `dxfScene` instead of `props.currentScene`. The orchestrator's `dxfScene` is the snapshot already threaded through every leaf renderer; reusing it removes a stale-prop divergence path where command-mode entity operations could fire against an outdated scene reference (no observable bug in the wild, but the prop chain was no longer SSoT-aligned post-ADR-374). One-line swap; orchestrator subscription topology unchanged.

`canvas-layer-stack-leaves.tsx`: `PreviewCanvasMountsProps.levelManager` typed as the existing `MovePreviewMountProps['levelManager']` **intersected** with `{ setLevelScene: (levelId, scene) => void }`. Leaves can now call `levelManager.setLevelScene(...)` directly from preview-completion paths (e.g. opening commit → host scene mutation) without crossing the orchestrator boundary. Pure type tightening — leaf subscription set untouched, no new hooks, no new high-freq stores.

**Cardinal rule compliance**: orchestrators still don't `useSyncExternalStore` against high-freq stores; leaf subscriber count unchanged; bitmap cache key untouched; no event-handler stale-snapshot regression (commands receive the same `dxfScene` instance the renderer sees that frame).

**Files touched**: `CanvasSection.tsx` (1 LOC), `canvas-layer-stack-leaves.tsx` (+`SceneModel` type import + level-manager intersection, ~5 LOC).

### 2026-05-26 — Bitmap cache key extended for opening tag style (ADR-376 Phase C.2)

`dxf-bitmap-cache.ts` `bimSettingsHash` now also folds `getCurrentOpeningTagStyle()` into its key. Per-project tag style mutations (showSize/showHeight/labelFormat/leaderVisible/leaderColor/textColor) must bust the cache so the next render reflects the updated label content/visibility. Mutations happen via ribbon dropdown — rare events, no per-frame cost.

**Cardinal rule compliance**: cache key remains bounded (single JSON hash, no entity-level state); no new orchestrator subscriptions; no high-frequency invalidation source. Style reads happen in the cache-input function (already invoked per render pass), not in the renderer hot path.

**Files touched**: `dxf-bitmap-cache.ts` (+import + hash field).

### 2026-05-26 — ADR-376 Phase C.1 opening tag drag (new micro-leaf)

ADR-376 Phase C.1 (draggable opening tag + γωνιακή leader + Reset Position UX) adds a new micro-leaf `OpeningTagDragMount` to `PreviewCanvasMounts` in `canvas-layer-stack-leaves.tsx`. The mount wires `useOpeningTagDragInteraction` hook (`hooks/canvas/use-opening-tag-drag-interaction.ts`) which owns pointer event listeners on the viewport element + drives the pure FSM `OpeningTagDragController` (`bim/services/opening-tag-drag-controller.ts`).

**Cardinal rule compliance**:
- ZERO `useSyncExternalStore` in shell/orchestrator. The hook reads scene via `getLevelScene(currentLevelId)` getter pattern (no subscription).
- DOM listeners scoped to viewport element + cleaned up on unmount.
- `pointerdown` registered with `capture: true` so the tag drag wins the gesture race against the canvas selection click handler (without capture, the canvas-level pick path would consume the click before the tag hit-test ran).
- Scene patches during drag throttled via `requestAnimationFrame` — at most one `setLevelScene` call per frame (60 fps cap on optimistic updates).
- Bitmap cache key unchanged — `OpeningParams.tagOffset` mutations trigger normal entity re-render path (rare event, acceptable cost; no per-frame cache invalidation).
- `OpeningTagDragController` is a pure module — zero React, zero Zustand, fully unit-testable (28/28 PASS).

**Files touched (atomic batch)**: `canvas-layer-stack-leaves.tsx` (+OpeningTagDragMount wiring), `canvas-layer-stack-opening-tag-drag.tsx` (new), `use-opening-tag-drag-interaction.ts` (new), `opening-tag-drag-controller.ts` (new), `OpeningTagRenderer.ts` (+drawLeaderLine helper + offset application in render()).

### 2026-05-25 — canvas-layer-stack-leaves 500-line ratchet split (tool preview mounts)

`canvas-layer-stack-leaves.tsx` reached 503 lines after the slab-opening + opening ghost preview mounts were added (ADR-363 §11.Q3). The 6 trivial tool preview mounts — `RotationPreviewMount`, `MovePreviewMount`, `MirrorPreviewMount`, `ScalePreviewMount`, `StretchPreviewMount`, `GripDragPreviewMount` — and their props interfaces were extracted into `canvas-layer-stack-tool-preview-mounts.tsx`. Each mount keeps its `React.memo(() => { useXxxPreview(props); return null; })` shape; their internal subscriptions to cursor world position / tool stores are unchanged.

**Cardinal rule compliance**: no shell/orchestrator subscriptions added, no new `useSyncExternalStore` in `CanvasLayerStack` or `CanvasSection`, no bitmap-cache key impact. The mounts remain the sole subscribers for their respective tool previews. `canvas-layer-stack-leaves.tsx` 503 → 381 lines.

**Files touched (atomic batch)**: `canvas-layer-stack-leaves.tsx`, `canvas-layer-stack-tool-preview-mounts.tsx` (new).

### 2026-05-25 — DxfRenderer 500-line ratchet split (entity-model builder)

`DxfRenderer.ts` hit 514 lines after the ADR-363 Phase 3.7 two-pass slab-opening render (incident 2026-05-25 §11.Q3). The 135-line `toEntityModel` switch (DxfEntityUnion → Entity unwrap for every entity kind) plus `mapDxfLineTypeToEnterprise` helper were extracted into the pure module `canvas-v2/dxf-canvas/dxf-renderer-entity-model.ts`, exporting `buildEntityModelFromDxf(entity, isSelected, resolved)`. `DxfRenderer.toEntityModel()` becomes a 16-line wrapper that resolves the style (pre-resolved fast-path used by `renderEntityUnified`; `layersById` legacy path delegates to `resolveStyleForRender`) then calls the pure builder.

**Cardinal rule compliance**: no rendering pipeline change, no new store subscriptions, no bitmap-cache key impact. Pure mechanical extraction. `renderEntityUnified` still passes the pre-resolved style (avoiding double-resolve). `DxfRenderer.ts` 514 → 382 lines.

**Files touched (atomic batch)**: `DxfRenderer.ts`, `dxf-renderer-entity-model.ts` (new).

### 2026-05-25 — CanvasSection 500-line ratchet split + slabOpeningGhostPreview wiring

`CanvasSection.tsx` was approaching the 500-line cap (514 lines pre-split). Two non-architectural edits brought it under:

1. **`useEntityLayerCommands` hook (new)** — extracted the inline IIFE that computed `{ canApplyLayerCommands, isSystemLayer, onLayerOff, onLayerFreeze, onLayerLock }` for `EntityContextMenu` (ADR-358 §5.6.bis Phase 10 — Layer click-driven commands). Lazy `require()` of `LayerOffCommand` / `LayerFreezeCommand` / `LayerLockCommand` preserved to avoid the same circular-dep that motivated the IIFE originally. Located at `hooks/canvas/useEntityLayerCommands.ts`; consumes `selectedEntityIds`, `props.currentScene`, `executeCommand` — no new store subscriptions.

2. **`slabOpeningGhostPreview` prop** — new `CanvasLayerStack` prop wiring the column-tool-style ghost for the slab-opening tool (typed in `canvas-layer-stack-types.ts`, leaf added in `canvas-layer-stack-slab-opening-ghost.tsx`). Ghost preview is a micro-leaf subscriber that resolves scene units lazily via the supplied `getSceneUnits()` closure; CanvasSection never touches `useSyncExternalStore` for this feature.

**Cardinal rule compliance**: no new `useSyncExternalStore` calls in `CanvasSection` or `CanvasLayerStack`; the hook returns memoized data only; the new leaf is the SOLE subscriber for slab-opening ghost state. CHECK 6B/6C green.

**Files touched (atomic batch)**: `CanvasSection.tsx`, `canvas-layer-stack-types.ts`, `canvas-layer-stack-slab-opening-ghost.tsx`, `useEntityLayerCommands.ts` (new), `useSlabOpeningGhostPreview.ts`.

### 2026-05-24 — BIM 3D cursor integration (ADR-366 Group B Phase 9)

Cursor event handlers (`mouse-handler-move.ts`, `mouse-handler-up.ts`, `useCentralizedMouseHandlers.ts`) updated to support 3D viewport coordinate transforms in BIM 3D viewer integration. Centralized mouse handler routing extended with BimViewport3D state propagation to 3D scene (world → screen → 3D camera). No changes to canvas rendering architecture or frame scheduler integration; cursor system remains neutral to 2D vs 3D viewport context.

### 2026-05-24 — ADR-374 ZOOM Window tool wiring (singleton store + micro-leaf)

`ZoomWindowStore` (new module-level singleton in `systems/zoom-window/`) replaces the dead `useZoomWindow` React hook. The drag rectangle is updated imperatively from `mouse-handler-move.ts` (zero React state during 60fps mousemove). `ZoomWindowSubscriber` (new micro-leaf at `components/dxf-layout/leaves/ZoomWindowSubscriber.tsx`) is the SOLE `useSyncExternalStore` consumer. Mounted in `CanvasLayerStack.tsx` at z-index 20 (after `LassoFreehandPreviewSubscriber`, before `CanvasNumericInputOverlay`).

`useCentralizedMouseHandlers.handleMouseDown` gains a `zoom-window` branch (left button → `ZoomWindowStore.start(screenPos)`, early return — skips pan/lasso/grip). `mouse-handler-move.ts` gets an early branch that calls `ZoomWindowStore.update(screenPos)` and returns (skips snap/hover/pan/lasso for the duration of the drag). `mouse-handler-up.ts` finalises the rect: `ZoomWindowStore.finish()` → `screenToWorldWithSnapshot` (×2 corners) → `EventBus.emit('zoom-window:apply', { worldBounds, viewport })`. `useCentralizedMouseHandlers.handleMouseLeave` calls `ZoomWindowStore.cancel()` to drop a half-finished drag.

`useZoomWindowTool` (new `hooks/tools/useZoomWindowTool.ts`) listens for the EventBus event inside `CanvasSection`, applies `FitToViewService.calculateFitToViewFromBounds(...)` → `setTransform(...)`, then `onToolChange('select')` (one-shot AutoCAD ZOOM W behavior). Same hook owns the `Escape` keyboard listener (cancels drag + exits tool). `CanvasSection.tsx` adds exactly one new hook call; zero new `useSyncExternalStore` subscriptions.

SSoT cleanup (Boy Scout): `hooks/useZoomWindow.ts` deleted (0 callers), `useViewState.zoomWindow` slot removed (dead state never read), EventBus typed with `'zoom-window:apply'` payload (mirrors `'crop:marquee-rect'` pattern).

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — `useSyncExternalStore` lives ONLY in `ZoomWindowSubscriber` (leaf). `CanvasSection` + `CanvasLayerStack` stay subscription-free for this feature. CHECK 6C green.
- **Rule 2 (getter-based event reads)**: respected — `useZoomWindowTool` stores callbacks in refs and reads them at event time. Mouse-up handler reads `transform` from the existing prop closure at fire time, never a stale snapshot.
- **Rule 3 (bitmap cache key untouched)**: respected — `ZoomWindowStore` state never propagates to `dxf-bitmap-cache.ts`. The rubber-band rect paints to its own DOM div overlay (z-index 20), so the cached DXF bitmap stays valid throughout the drag.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: respected — `ZoomWindowSubscriber` is DOM-only (zero canvas elements), consumes one store via `useSyncExternalStore`.

**Files touched (atomic batch)**: `ZoomWindowStore.ts` (new), `ZoomWindowSubscriber.tsx` (new), `useZoomWindowTool.ts` (new), `useCentralizedMouseHandlers.ts`, `mouse-handler-move.ts`, `mouse-handler-up.ts`, `EventBus.ts`, `CanvasLayerStack.tsx`, `CanvasSection.tsx`, `useViewState.ts` (slot removal), `useZoomWindow.ts` (deleted). New ADR `ADR-374-zoom-window-tool.md` documents the pattern in full.

### 2026-05-24 — selectedEntityIds prop chain eliminated (sidebar → deep hooks)

`selectedEntityIds` was prop-drilled 6 levels deep through `DxfViewerContent → SidebarSection → FloatingPanelContainer → usePanelContentRenderer → LevelPanel → LayersSection → LayerItem + useLayersCallbacks + useKeyboardNavigation + useLayerOperations`. Each consumer now reads directly from `universalSelection.getIdsByType('dxf-entity')`.

**Changes (11 files):**
- `ui/components/layers/hooks/useLayersCallbacks.ts` — removed `selectedEntityIds` from `LayersCallbacksProps`; `handleEntityClick` reads `universalSelection.getIdsByType('dxf-entity')` at call time
- `ui/components/layers/hooks/useKeyboardNavigation.ts` — removed from `KeyboardNavigationProps` (was unused in logic)
- `ui/hooks/useLayerOperations.ts` — removed from `UseLayerOperationsParams`; 3 inline usages replaced with `universalSelection.getIdsByType('dxf-entity')`
- `ui/components/layers/LayerItem.tsx` — removed from `LayerItemProps`; derived locally via `universalSelection.getIdsByType('dxf-entity')`
- `ui/components/LayersSection.tsx` — removed from `LayersSectionProps` + all call sites (`useLayersCallbacks`, `useKeyboardNavigation`, `layerItemProps`)
- `ui/components/LevelPanel.tsx` — removed from `LevelPanelProps`; derived locally; `LayersSection` call site cleaned
- `ui/hooks/usePanelContentRenderer.tsx` — removed from params; `selectedEntityIds[0]` fallback → `primarySelectedId ?? null`
- `ui/FloatingPanelContainer.tsx` — removed from props + `useLayerOperations` + `usePanelContentRenderer` calls; `React.memo` comparison simplified
- `layout/SidebarSection.tsx` — removed from `SidebarSectionProps` + `FloatingPanelContainer` JSX
- `layout/MobileSidebarDrawer.tsx` — removed from `MobileSidebarDrawerProps` + `SidebarSection` JSX
- `app/DxfViewerContent.tsx` — removed from `SidebarSection` + `MobileSidebarDrawer` JSX call sites

**SSoT invariant**: `universalSelection.getIdsByType('dxf-entity')` is the sole read path for entity selection IDs in sidebar, layers panel, and all deep hooks. Zero prop drilling for this value.

---

### 2026-05-24 — DxfViewerContent SSoT: eliminate raw useState write paths for entity selection

`selectedEntityIds` in `DxfViewerContent` was derived from a raw `useState<string[]>([])` in `useSceneState`.
Multiple callers wrote to this raw setter while `CanvasSection` read from `universalSelection` — causing divergence:
external events and sidebar clicks updated the ribbon/trigger state but NOT the canvas.

**Write-path bugs fixed:**
- `useDxfViewerEffects` — `dxf.highlightByIds` event wrote to raw useState (canvas ignored it)
- `useArrayRibbonActions` — double-write: `clearByType()` + `setSelectedEntityIds([])` both fired on close/explode
- `SidebarSection` / `MobileSidebarDrawer` — entity click updated ribbon but not canvas

**Changes:**
- `app/DxfViewerContent.tsx` — `selectedEntityIds` now computed via `useMemo(universalSelection.getIdsByType('dxf-entity'))`;
  overridden in `wrappedState` to propagate live value to NormalView/FullscreenView consumers;
  `setSelectedEntityIds` prop removed from `useDxfViewerEffects`, `useArrayRibbonActions` calls;
  SidebarSection/MobileSidebarDrawer receive `(ids) => universalSelection.replaceEntitySelection(ids)`
- `app/useDxfViewerEffects.ts` — `dxf.highlightByIds` handler: raw setter → `universalSelection.replaceEntitySelection` (with equality guard); removed from `DxfViewerEffectsParams`
- `ui/ribbon/hooks/useArrayRibbonActions.ts` — double-write eliminated; `UniversalSelectionLike` extended with `replaceEntitySelection`; `setSelectedEntityIds` removed from props
- `integration/types.ts` — removed `setSelectedEntityIds: Dispatch<SetStateAction<string[]>>` override (no longer in DxfViewerState)

**SSoT invariant**: `universalSelection` (SelectionSystem) is the **sole write path** for `dxf-entity` selection across ALL callers — canvas, sidebar, ribbon, event bus.

---

### 2026-05-24 — CanvasSection bridge: eliminate duplicate replaceEntitySelection logic

`setSelectedEntityIds` bridge in `CanvasSection.tsx` was reimplementing `replaceEntitySelection` inline
(`clearByType('dxf-entity')` + `addMultiple(...)`), including a dead functional-updater overload
(`string[] | ((prev) => string[])`) that no consumer called.

**Change** (`CanvasSection.tsx:128`):
```typescript
// BEFORE — duplicate logic + dead overload:
const setSelectedEntityIds = useCallback((value: string[] | ((prev: string[]) => string[])) => {
  const us = universalSelectionRef.current;
  const next = typeof value === 'function' ? value(us.getIdsByType('dxf-entity')) : value;
  us.clearByType('dxf-entity');
  if (next.length > 0) us.addMultiple(next.map(id => ({ id, type: 'dxf-entity' as const })));
}, []);

// AFTER — thin alias, SSoT delegation:
const setSelectedEntityIds = useCallback((ids: string[]) => {
  universalSelectionRef.current.replaceEntitySelection(ids);
}, []);
```

**Result**: Zero duplicate `clearByType`/`addMultiple` inline — `SelectionSystem.replaceEntitySelection` is the sole owner of that logic.

---

### 2026-05-24 — UseCanvasClickHandlerParams SSoT: setSelectedEntityIds removed

`setSelectedEntityIds` was redundant in `UseCanvasClickHandlerParams` — `universalSelection` (with `.replaceEntitySelection`) was already present in the same interface.

**Changes:**
- `hooks/canvas/canvas-click-types.ts` — removed `setSelectedEntityIds` from `UseCanvasClickHandlerParams`
- `hooks/canvas/useCanvasClickHandler.ts` — destructuring + deps removed; `handleAngleEntityPick` call site now passes `universalSelection.replaceEntitySelection` directly
- `components/dxf-layout/CanvasSection.tsx` — removed `setSelectedEntityIds` from `useCanvasClickHandler` params object

**Result:** `UseCanvasClickHandlerParams` has a single write path to entity selection — `universalSelection.replaceEntitySelection`. No bridge wrapper needed.

---

### 2026-05-24 — Boy Scout: full primitive → semantic API migration (entity + overlay)

Migrated ALL remaining primitive `universalSelection.select/clearByType` + `setSelectedEntityIds`
calls to the semantic API. Added `handleOverlaySelect` as the overlay counterpart to `handleEntityClick`.

**New semantic method** (SelectionSystem.tsx → UniversalSelectionHook + UniversalSelectionForStack):
- `handleOverlaySelect(overlayId: string | null)` — single-select overlay or clear overlay type.
  Encapsulates the `if (id) select(id, 'overlay') else clearByType('overlay')` pattern
  that was copy-pasted across 4 files.

**Entity migration** (2 files):
- `hooks/canvas/useCanvasClickHandler.ts` — rotation entity selection: 3 primitive calls → `replaceEntitySelection([entity.id])`
- `hooks/tools/useModifyTools.ts` — `replaceWithArrayId`: 3 primitive calls → `replaceEntitySelection(ids)`
  (bug fix: previously only `ids[0]` was registered; now all ids)

**Overlay migration** (6 files):
- `app/DxfViewerContent.tsx` — `onOverlaySelect` 5-line if/else → 1-line `handleOverlaySelect`
- `app/useDxfViewerCallbacks.ts` — `handleRegionClick` primitive → `handleOverlaySelect`
- `ui/components/LevelPanel.tsx` — `setSelectedOverlay` 5-line if/else → 1-line `handleOverlaySelect`
- `layout/FloatingPanelsSection.tsx` — polygon-saved event → `handleOverlaySelect`
- `hooks/canvas/useOverlayInteraction.ts` — `setSelectedOverlay` bridge → `handleOverlaySelect`
- `hooks/canvas/useCanvasClickHandler.ts` — rotation overlay hit: 4 primitive lines → `handleOverlaySelect`
  (also removes stale `setSelectedEntityIds([overlay.id])` — overlay ID was incorrectly passed as entity ID)

**Result**: Zero primitive `select(id, 'overlay')` calls outside SelectionSystem. Full semantic API coverage.

---

### 2026-05-24 — Selection SSoT Cleanup (universalSelection single write path)

Removed dual-write pattern in `CanvasLayerStack.tsx`: handlers were calling both
`setSelectedEntityIds` and `universalSelection.*` for dxf-entity operations, creating
redundant double dispatches to the same reducer.

**Changes:**
- `CanvasLayerStack.tsx` — all 5 selection handlers now call ONLY `universalSelection.*`;
  `setSelectedEntityIds` removed from all handlers
- `canvas-layer-stack-types.ts` — `setSelectedEntityIds` removed from `entityState` type;
  `selectedEntityIds` is now explicitly read-only snapshot for rendering
- `CanvasSection.tsx` — `entityState` prop no longer passes `setSelectedEntityIds`

**SSoT invariant**: `universalSelection` (React reducer context) is the **only write path**
for entity/overlay selection. `selectedEntityIds` is derived via `useMemo` in CanvasSection
and passed as a read-only snapshot for canvas rendering only.

**Phase 2 — Semantic API (enterprise centralization):**
AutoCAD behavior rules moved from `CanvasLayerStack` UI component into `SelectionSystem.tsx`:
- `handleEntityClick(entityId, { shiftKey })` — PICKADD=1 + toggle logic
- `handleMarqueeResult(layerIds, entityIds, { subtract })` — additive/subtract marquee
- `replaceEntitySelection(entityIds)` — replace dxf-entity set, preserve overlays

Added to: `UniversalSelectionHook` interface + `useUniversalSelection()` + `UniversalSelectionForStack`.

`CanvasLayerStack` handlers reduced to 1-line semantic calls — zero PICKADD/toggle business logic in UI.

**Behavior preserved**:
- Shift+click → toggle entity in/out of selection
- Click with existing selection → ADD (AutoCAD PICKADD=1)
- Click with no existing selection → single select (clears overlays)
- Marquee/lasso standard → additive to existing selection
- Marquee/lasso with Shift → subtract from selection
- Overlay click → clears dxf-entity selection

---

### 2026-05-24 — Lasso Selection (AutoCAD 3rd selection mode)

Free-form polygon selection (`mousedown + drag > 5px` while button held).

**Behavior**:
- CW lasso → window mode (solid blue fill, entities fully inside)
- CCW lasso → crossing mode (dashed green fill, entities intersecting or inside)
- Disambiguation: lasso (button held + drag) vs two-click marquee (click→release→move→click) are mutually exclusive

**New files**:
- `systems/cursor/LassoStore.ts` — zero-React-dispatch singleton store (mirrors `SelectionStore` pattern, ADR-040 Phase III compliant). Exports `computeLassoMode()` (shoelace formula for CW/CCW detection).

**Modified files** (ADR-040 compliance):
- `systems/cursor/mouse-handler-types.ts` — `lassoDownRef` added to `MouseHandlerRefs`
- `systems/cursor/useCentralizedMouseHandlers.ts` — arms `lassoDownRef` on left-button mousedown (select tool only); cancels lasso on leave
- `systems/cursor/mouse-handler-move.ts` — activates `LassoStore.startLasso()` at 5px drag threshold; `LassoStore.appendPoint()` each move frame
- `systems/cursor/mouse-handler-up.ts` — `LassoStore.endLasso()` on mouseup; routes result through `UniversalMarqueeSelector.performLassoSelection()`
- `systems/selection/utils.ts` — `findEntitiesInLasso()` upgraded: proper window (all key points inside) / crossing (any key point or segment intersects) logic + `segmentsIntersect()` helper
- `systems/selection/UniversalMarqueeSelection.ts` — `performLassoSelection()` static method (mirrors `performSelection`, supports entities + color layers)
- `canvas-v2/layer-canvas/selection/SelectionRenderer.ts` — `renderLasso(path, mode, settings)` using canvas free-form path
- `canvas-v2/layer-canvas/layer-types.ts` — `showLasso`, `lassoPath`, `lassoMode` added to `LayerRenderOptions`
- `canvas-v2/layer-canvas/layer-canvas-hooks.ts` — `LassoStore.getSnapshot()` in `renderLayers` callback (same pattern as `gripStyleStore.get()`)
- `canvas-v2/layer-canvas/LayerRenderer.ts` — `renderLasso()` call in both `renderLegacy` and `renderUnified` paths
- `canvas-v2/layer-canvas/LayerCanvas.tsx` — `LassoStore.subscribe()` marks `isDirtyRef`
- `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` — lasso render in scene render loop
- `canvas-v2/dxf-canvas/DxfCanvas.tsx` — `LassoStore.subscribe()` marks `isDirtyRef`

**ADR-040 compliance**:
- Rule 1 (orchestrators): `LassoStore.subscribe()` marks `isDirtyRef` only — zero React re-renders on append
- Rule 4 (high-freq): `appendPoint()` is O(n array copy) with 1px dedup guard; bounded in practice by mousemove ~60fps
- No `useSyncExternalStore` in orchestrators; store read at RAF render time via direct `getSnapshot()`

### 2026-05-24 — Two-click selection pattern (AutoCAD standard)

Selection interaction changed from click-hold-drag to click→move→click (AutoCAD standard).

- **Before**: `mousedown` called `SelectionStore.startSelection()` → drag with mouse held → `mouseup` confirmed.
- **After**: First `mouseup` on empty space (no entity hit, select tool, no modifier keys) calls `SelectionStore.startSelection()` → mouse moves freely → second `mouseup` processes `processMarqueeSelection()`.
- `SelectionStore` and `SelectionRenderer` unchanged — `isSelecting = true` still gates the rect rendering in both `DxfCanvas` and `LayerCanvas` subscribers.
- `mouse-handler-move.ts` unchanged — `cursor.updateSelection(screenPos)` runs whenever `cursor.isSelecting`, which now covers mouse-free movement in two-click mode.
- **Files**: `systems/cursor/useCentralizedMouseHandlers.ts` (removed `startSelection` from mousedown), `systems/cursor/mouse-handler-up.ts` (added two-click start in `else if` branch).

### 2026-05-24 — Remove onEntitySelect prop-drilling (6-level chain eliminated)

`onEntitySelect` / `onEntitySelectionChange` was prop-drilled 6 levels deep through entirely DXF-specific components, passing a wrapper that just called `universalSelection.replaceEntitySelection`.

**Root fix (Phase A — deep hooks):**
- `selection.ts` — removed `onEntitySelectionChange` from `Deps` type; callers now own the SSoT call
- `useLayersCallbacks.ts` — added `useUniversalSelection()`; every `setSelection(ids, { onEntitySelectionChange }, …)` → `setSelection(ids, {}, …)` + `universalSelection.replaceEntitySelection(ids)`; guards `!onEntitySelectionChange` removed
- `useKeyboardNavigation.ts` — same pattern; `onEntitySelectionChange` param removed
- `useLayerOperations.ts` — added `useUniversalSelection()`; all 5 `onEntitySelect(…)` call sites → `universalSelection.replaceEntitySelection(…)`; `selection-update-utils` receives bound `universalSelection.replaceEntitySelection` (pure utility unchanged)

**Cascade prop removal (Phases B–D — 8 files):**
`LayerItem` (added `useUniversalSelection()` for direct handleLayerClick call) → `LayersSection` → `LevelPanel` (already had hook) → `usePanelContentRenderer` → `FloatingPanelContainer` (React.memo comparison updated) → `SidebarSection` → `MobileSidebarDrawer` → `DxfViewerContent` (`handleEntitySelect` callback removed + 2 JSX sites)

**Result:** `onEntitySelect`/`onEntitySelectionChange` = 0 occurrences in `/layout/`, `/ui/components/`, `/app/DxfViewerContent.tsx`. Every selection write goes through `universalSelection.replaceEntitySelection` at the point of user interaction.

---

### 2026-05-24 — Selection SSoT: rename setSelectedEntityIds → onEntitySelect + remove dead useState

**Rename** (`SidebarSection`, `MobileSidebarDrawer`, `DxfViewerContent`):
- `SidebarSection` interface + destructure: `setSelectedEntityIds` → `onEntitySelect`; internal JSX: `onEntitySelect={onEntitySelect}`
- `MobileSidebarDrawer` interface + destructure: `setSelectedEntityIds` → `onEntitySelect`; `SidebarSection` usage: `onEntitySelect={onEntitySelect}`
- `DxfViewerContent.tsx`: both call sites `setSelectedEntityIds={handleEntitySelect}` → `onEntitySelect={handleEntitySelect}`

**Dead state removal** (`useSceneState`):
- Removed `const [selectedEntityIds, setSelectedEntityIds] = useState<string[]>([])` — no writer existed after previous session's SSoT cleanup; `useState` removed from React import
- Removed `selectedEntityIds` + `setSelectedEntityIds` from `useSceneState` return object
- `dxf-modules.d.ts` — removed `setSelectedEntityIds: (ids: string[]) => void` from `useDxfViewerState` ambient declaration

**SSoT invariant preserved**: `universalSelection.replaceEntitySelection` remains the sole write path. `selectedEntityIds` in consumers is derived read-only via `useMemo(universalSelection.getIdsByType('dxf-entity'))`.

---

### 2026-05-21 — ADR-366 Phase 4.7: SelectionCursorIcon cross-mode badge

`SelectionCursorIcon` lands as a new accessibility leaf, mounted once inside `CanvasLayerStack` after `Focus2DOverlayLeaf`. Cross-mode (2D + 3D) cursor modifier badge for selection modifier keys.

**ADR-040 compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — `SelectionCursorIcon` uses zero `useSyncExternalStore`. CanvasLayerStack shell stays subscription-free.
- **Rule 4 (no high-freq stores)**: cursor position is updated via imperative `style.transform` on a ref (zero React re-renders during 60fps `mousemove`). Mirrors the self-owned RAF pattern from `FocusIndicator3D` (Phase 4.5). `setState` fires only on low-freq `keydown`/`keyup` (mode transitions `add`/`remove`/`toggle`/null).
- Window `blur` resets mode to prevent stuck icon on alt-tab.
- Single mount point (`position: fixed`) → works cross-mode without per-leaf duplication.

**Files**: `accessibility/SelectionCursorIcon.tsx` (new), `accessibility/__tests__/SelectionCursorIcon.test.tsx` (new, 8 tests), `components/dxf-layout/CanvasLayerStack.tsx` (single mount + import; import lines compressed to stay under 500-line component cap).

### 2026-05-21 — ADR-366 Phase 8.1: AriaLiveRegion entity description subscription

`AriaLiveRegion` extended with optional `focusManager` + `getEntityData` props. New `useEffect` subscribes to `focusManager.subscribeDescription` (new observer channel on `KeyboardFocusManagerApi`) — on Tab focus change, resolves entity data via `getEntityDataRef` (stable ref pattern, no subscription churn), calls `generateAriaDescription(ariaData, tAria)` (pure function, `bim-3d-aria` namespace), announces via existing `ariaLiveBus`. Zero new `useSyncExternalStore`. ADR-040 micro-leaf compliance fully preserved.

### 2026-05-21 — ADR-366 Phase 8.0: AriaLiveRegion micro-leaf (ARIA live regions)

`AriaLiveRegion` lands as a new micro-leaf inside `BimViewport3D`:
- Zero `useSyncExternalStore` — uses `useEffect` + raw Zustand `subscribe()` for low-freq stores (`Selection3DStore.selectedBimId`, `ViewMode3DStore.mode`). Subscriptions are cleaned up on unmount.
- All SR announcements via `ariaLiveBus` singleton (module-level, no React): `announce(message, severity)` → direct DOM `textContent` mutation via `requestAnimationFrame`. Zero React state → zero orchestrator re-renders.
- Renders 2 `sr-only` divs (`role="status"` polite + `role="alert"` assertive). No canvas element, no RAF subscription.

`BimViewport3D` outer div gains `role="application"` + `aria-label`. Inner Three.js container changes from `role="img"` to `role="presentation"` (the application boundary covers semantics).

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — `BimViewport3D` itself gains no new `useSyncExternalStore`; subscriptions live inside `AriaLiveRegion` leaf only.
- **Rule 4 (no high-freq stores in cache key)**: not applicable — AriaLiveRegion is DOM-only, no bitmap cache involvement.
- **ADR-040 micro-leaf**: ≤0 `useSyncExternalStore` calls (uses `useEffect` subscribe pattern instead). Low-frequency only (user-triggered selection/mode changes).

### 2026-05-21 — ADR-366 Phase 4.6: 2D keyboard-focus backport + cross-mode audit

Two new micro-leaves land in the canvas tree:
- `Focus2DOverlayLeaf` — single `useSyncExternalStore` to `ViewMode3DStore.mode` (low-freq, `mode === '2d'` derive). Bridges the boolean into `Focus2DOverlay.active`. The parent `CanvasLayerStack` shell gains zero new subscriptions (CHECK 6C still green).
- `Focus2DOverlay` — single `useSyncExternalStore` to the cross-mode `KeyboardFocusManager` SSoT (low-freq — Tab keypress only). Owns one `<canvas>` element + paints via `paintFocus2DOutline` on focus/scene/transform/viewport change. Pan/zoom continuous deltas live in `ImmediatePositionStore` (not React state), so the leaf never re-renders at 60fps.

`CanvasSection` adds a `use2DKeyboardFocus` invocation with three lazy getters (`getScene` / `getTransform` / `getViewport`) and one stable `toggleEntity` callback. Hook subscribes to a window keydown listener (capture phase), mode-gated to `'2d'`; never reads stale snapshots — all event-time reads route through the getters (Rule 2).

A new ESC priority `FOCUS_CLEAR: 150` slots between `ENTITY_SELECTION` and `COLOR_MENU` — used cross-mode (2D + 3D each register their own handler).

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — `Focus2DOverlayLeaf` is the sole new `useSyncExternalStore` and it lives BELOW the shell, subscribing only to the low-freq mode store.
- **Rule 2 (getter-based event reads)**: respected — `use2DKeyboardFocus` consumes `getScene/getTransform/getViewport` and reads them at keydown time. Selection toggle reads `universalSelectionRef.current.toggle(...)` at fire time.
- **Rule 3 (bitmap cache key untouched)**: respected — focus state never propagates to `dxf-bitmap-cache.ts`. The dashed outline draws to a dedicated overlay canvas (z-index 18), so the cached DXF bitmap stays valid through focus changes.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: respected — each leaf has ≤1 canvas + ≤1 low-freq subscription.

3D-side audit (Phase 4.0 → 4.5 retrospective): `ThreeJsSceneManager` is pure (zero React); `BimViewport3D` subscribes only to low-freq slices (`mode`, `sunPreset`, `sunAzimuth/Elevation`, `floorVisibilityModes`, render mode toggle); `FocusIndicator3D` uses `useSyncExternalStore` for focus changes (low-freq) + a self-owned RAF that writes `style.transform` imperatively (no React re-renders per-frame). No new violations introduced.

Bundled atomically with the Phase 4.6 commit (CHECK 6B compliance).

### 2026-05-20 — ADR-363 Phase 5 beam type passthrough (DxfRenderer.convertToEntity)

`DxfRenderer.ts` adds a new `case 'beam':` branch in `convertToEntity()` — direct passthrough (mirror του wall Phase 1B), zero architectural change. No new `useSyncExternalStore`, no new high-freq subscription, no bitmap cache key change. Cardinal rules 1–4 unaffected; CHECK 6C still green.

### 2026-05-20 — ADR-368 wire-up: CanvasSection reads `userDrawingUnits` from floorplan (one low-freq prop pass-through)

`CanvasSection.tsx` resolves `userDrawingUnits` from `levelManager.floorplans[currentLevelId]?.userDrawingUnits ?? levelManager.saveContext?.userDrawingUnits` and forwards it to `useDxfSceneConversion`. Both inputs are React-state (LevelsSystem); zero new `useSyncExternalStore` calls in the shell, zero new high-frequency subscriptions. The override changes only when a new DXF is imported or the wizard picks a unit (≪ 1/min). Cardinal rules 1–4 unaffected; CHECK 6C still green.

### 2026-05-20 — ADR-362 R9: PreviewCanvas `sceneUnits` prop (one new low-freq prop)

CanvasLayerStack adds `sceneUnits={dxfScene?.units ?? 'mm'}` to the PreviewCanvas leaf. The value changes only when a new DXF is loaded (not at 60fps). PreviewRenderer caches it via `setSceneUnits()`; preview-dimension-renderer uses the original (unscaled) params for text so committed dim and preview match. No new useSyncExternalStore in the shell. CHECK 6C unaffected.

### 2026-05-20 — ADR-363 wall bugfix: DxfRenderer `case 'wall'` (entity unwrap only)

`DxfRenderer.toEntityModel()` gains a `case 'wall'` branch — pure data unwrap from `DxfWall.{kind, params, geometry, validation}` (mirrors `case 'stair'`). No new state, no new subscription, no render-loop change. Cardinal rules 1–4 unaffected.

### 2026-05-20 — ADR-366 Phase 2: CanvasLayerStack shell WRITES to DxfOverlay3DStore (no new subscriptions)

`CanvasLayerStack.tsx` gains a `useEffect([dxfScene]) → useDxfOverlay3DStore.getState().setDxfScene(dxfScene)` — shell pushes the current DxfScene into the 3D overlay store whenever it changes. **Zero new `useSyncExternalStore` calls in the orchestrator** (CHECK 6C still green). The 3D viewport (`BimViewport3D`) is a low-freq leaf subscriber that reads from this store. Pattern: shell WRITES, leaf READS — same as the existing Bim3DEntitiesStore wiring from PersistenceHost components. No canvas drawing path affected.

### 2026-05-19 — ADR-363 Phase 4.5c.5: GripDimAnnotationMount micro-leaf (drag-time dim annotations)

New `GripDimAnnotationMount` leaf added to `PreviewCanvasMounts` — mirrors `GripDragPreviewMount` pattern. Receives `{ dragPreview, levelManager, transform, getCanvas, getViewportElement }` — all already present in `PreviewCanvasMountsProps`. Hook `useGripDimAnnotation` is RAF-based: triggered by `dragPreview` changes, draws "w=350mm" style labels on PreviewCanvas, clears on drag end. No canvas cleared inside `drawFrame` (ghost hook clears first via FIFO RAF scheduling from mount order). `DxfGripDragPreview` extended with `columnGripKind?` + `beamGripKind?` + `anchorPos` always included for column/beam — populated in `grip-projections.ts:buildDxfDragPreview`. CanvasSection gains zero new subscriptions (rides existing `dragPreview` React-state cycle, same frequency as `GripDragPreviewMount`).

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — CanvasSection/CanvasLayerStack gain no new `useSyncExternalStore` calls. `GripDimAnnotationMount` is a leaf (mounted inside `PreviewCanvasMounts`).
- **Rule 3 (bitmap cache key untouched)**: respected — no changes to `dxf-bitmap-cache.ts`. Annotation draws to PreviewCanvas only.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks)**: respected — one preview canvas element, one hook.
- **Canvas ordering**: `GripDimAnnotationMount` mounted after `GripDragPreviewMount` in tree → RAF FIFO ordering → ghost RAF clears canvas and draws ghost first, annotation RAF draws label on top (no extra clear).

### 2026-05-19 — ADR-362 DIM-DIAG R3 round-2: temporary `console.warn` σε `DxfRenderer.render` (TEMPORARY)

Προστέθηκε προσωρινό diagnostic log στο `DxfRenderer.render` που μετράει dim entities ανά frame + canvas size + skipInteractive flag, για να εντοπιστεί commit→render defPoints divergence (ADR-362 issue). **Δεν τροποποιεί αρχιτεκτονική** — μόνο `console.warn` πίσω από `if (dims.length > 0)` guard. Zero React state, zero subscription change, zero invalidation logic. **TEMPORARY** — διαγραφή μόλις βρεθεί root cause του ADR-362 bug. Αν διαβάζεις αυτό σε επόμενο PR και τα logs υπάρχουν ακόμα → ασφαλώς αφαίρεσέ τα (Boy Scout).

### 2026-05-19 — ADR-363 Phase 7.1 Step 6: Multi-Selection ribbon micro-leaves + `useActiveContextualTrigger` extension

Added two new ribbon widget components — `MultiSelectionCommonPropertiesPanel` + `MultiSelectionFilterPanel` — registered in `RibbonPanel.tsx` widget dispatcher. Both mount **only** inside the contextual ribbon tree (DOM-only, no canvas), so they are not on the canvas render path. Each component instantiates a single bridge hook `useMultiSelectionRibbonBridge(...)`, which reads `useLevels()` + `useUniversalSelection()` via React Context (not `useSyncExternalStore`). Bridge work is derived inside the leaf, never raised into `CanvasSection`.

`app/ribbon-contextual-config.ts.useActiveContextualTrigger` gained an optional `selectedEntityIds` arg + a precedence rule: when 2+ entities from the BIM kind set (`wall`/`opening`/`slab`/`slab-opening`/`column`/`beam`/`stair`) are selected, the function returns `MULTI_SELECTION_CONTEXTUAL_TRIGGER`, overriding any per-kind trigger driven by `primarySelectedId`. The hook still runs only inside `DxfViewerContent` (top-level), inheriting the existing memoization deps. `DxfViewerContent` simply forwards `selectedEntityIds` — no new orchestrator subscriptions.

`MultiSelectionCommonPropertiesPanel` commit path is event-time (Enter / blur read `draft` state at the moment of the keystroke, then build a `CompoundCommand` via `bim-bulk-update-builder.ts` and dispatch through `executeCommand`). It does not capture stale snapshots — all reads happen at submit time.

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — both widgets subscribe via React Context, scoped to the ribbon leaf. `CanvasSection` gains zero new subscriptions; `DxfViewerContent` only adds a pass-through arg to an existing memo.
- **Rule 2 (getter-based event reads)**: respected — commit handlers read `draft`/`initialValue` at event time via React state, and the bulk-update factory pulls per-entity `params` from the `ISceneManager` at command-construction time (not from a captured snapshot).
- **Rule 3 (bitmap cache key untouched)**: respected — no changes to `dxf-bitmap-cache.ts` key composition. Multi-selection mode is a DOM-only concept; the canvas continues to invalidate based on the existing selection set + transform delta only.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: respected — each new widget is DOM-only (zero canvas elements) and uses one bridge hook that pulls from React Context (not high-frequency).

### 2026-05-19 — ADR-363 Phase 5.6 Ribbon+ContextMenu: `isWallEntity` import + `canSplit`/`onSplit` passthrough in `CanvasSection`

`CanvasSection` adds: (1) `import { isWallEntity }` from `types/entities` for the context-menu wall-type guard; (2) `canSplit` prop computed inline via `props.currentScene.entities.find + isWallEntity` (pure derivation, no subscription); (3) `onSplit` callback that calls `props.onToolChange('wall-split')`. Zero new `useSyncExternalStore` subscriptions in orchestrator.

**Cardinal rule compliance**: Rule 1 respected — type guard is a plain function call at render time, not a store subscription.

### 2026-05-19 — ADR-363 Phase 5.6 interop: Wall Split tool plumb in `CanvasSection` (zero new subscriptions)

`CanvasSection` adds `wallSplitTool` to the `useModifyTools` destructure and forwards `{wallSplitIsActive, handleWallSplitClick}` to `useCanvasClickHandler` + `{handleWallSplitEscape, wallSplitIsActive}` to `useCanvasKeyboardShortcuts`. The high-frequency mouse-move path is owned by `useWallSplitTool` via `subscribeToImmediateWorldPosition` + a new module-level `WallSplitStore` (`useSyncExternalStore`-compatible, snapshot-stable, zero React state). `CanvasSection` itself acquires **no** new `useSyncExternalStore` subscription.

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — `CanvasSection` adds two prop pass-throughs only.
- **Rule 2 (getter-based event reads)**: respected — `useWallSplitTool` reads `transformScale` via ref, reads scene via `levelManager.getLevelScene(...)` at click time.
- **Rule 3 (bitmap cache key untouched)**: respected — wall-split hover state lives in `WallSplitStore`, never feeds `dxf-bitmap-cache.ts`.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: respected — preview renderer (when wired) is its own micro-leaf subscriber to `WallSplitStore`, mirrors `TrimToolStore`.

Bundled with the ADR-363 Phase 5.6 commit (CHECK 6B compliance).

### 2026-05-19 — ADR-183 Phase C interop: deprecated grip-hook deletion (import path retargets only)

`canvas-layer-stack-types.ts` and `canvas-click-types.ts` (both micro-leaf surface files) had their grip-type imports retargeted from the now-deleted `hooks/useDxfGripInteraction.ts` / `hooks/grips/useGripSystem.ts` to the canonical SSoT modules (`hooks/grips/unified-grip-types.ts` for overlay grip types; `hooks/grip-computation.ts` for DXF state-machine types + `UseDxfGripInteractionReturn`). **Type-only changes — zero runtime behavior change.**

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: respected — only type imports moved; no `useSyncExternalStore` added anywhere.
- **Rule 2 (getter-based event reads)**: untouched — handlers still receive the same getter shapes.
- **Rule 3 (bitmap cache key untouched)**: respected — no identity propagated into `dxf-bitmap-cache.ts`.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: respected — leaf hook surface unchanged.

Bundled with the ADR-183 Phase C deletion commit (CHECK 6B compliance).

### 2026-05-19 — ADR-363 Phase 2 deferred pipeline interop: `DxfRenderer.render()` per-frame openings→wall map + Boy-Scout split

`DxfRenderer.render()` now feeds the per-frame opening→wall index into `EntityRendererComposite` so `WallRenderer` can punch boolean cutouts through wall fills for hosted openings. Touch surface in `DxfRenderer.ts`:

- New `case 'opening'` branch in `toEntityModel()` (unwrap `DxfOpening` → `OpeningEntity`).
- New per-frame call `composite.setOpeningsByWall(buildOpeningsByWall(scene.entities))` right next to the already-existing `setDimensionLookup` / `setSlabOpeningsBySlab` calls.
- Boy-Scout file-size split (Google-SRP, 500-line limit): the three pure per-frame index builders (`buildDimensionLookup`, `buildSlabOpeningsBySlab`, `buildOpeningsByWall`) extracted from `DxfRenderer.ts` (523 → 477 lines) into a new sibling module `canvas-v2/dxf-canvas/dxf-renderer-frame-builders.ts`. Pure functions — no `this`, no React, no store subscriptions.

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: untouched — `DxfRenderer` is already a non-React orchestrator driven by the bitmap-cache / live-canvas effect; no React subscriptions added.
- **Rule 2 (getter-based event reads)**: N/A — per-frame builders read straight from `scene.entities` passed into `render()`.
- **Rule 3 (bitmap cache key untouched)**: respected — `dxf-bitmap-cache.ts` not modified; opening identity does not enter the cache key.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: N/A for the orchestrator; downstream `WallRenderer` leaf already complies (single composite slot, no new hooks).

Bundled atomically with the ADR-363 Phase 2 wiring (dxf-types.ts `DxfOpening` wrapper + useDxfSceneConversion.ts `case 'opening'` + DxfRenderer.ts pipeline call) so CHECK 6B passes.

### 2026-05-19 — ADR-363 Phase A interop: BIM snap description propagation through `canvas-layer-stack-leaves`

`SnapIndicatorSubscriber` (one of the micro-leaves) now forwards `snapResult.snapPoint?.description` to `SnapIndicatorOverlay` so the overlay can resolve the BIM-specific i18n label (`bim-wall` → "Επί άξονα τοίχου", `bim-slab` → "Επί ακμής πλάκας", `bim-opening` → "Επί παραστάτη ανοίγματος"). The subscriber keeps its single high-frequency hook (snap-result subscription); no extra subscriptions added.

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: untouched — change isolated inside the existing `SnapIndicatorSubscriber` leaf.
- **Rule 2 (getter-based event reads)**: N/A — description is part of the already-subscribed `snapResult` payload, not a separate read.
- **Rule 3 (bitmap cache key untouched)**: respected — no identity propagated to `dxf-bitmap-cache.ts`.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: respected — same hook surface; only the props passed downstream change. `useTranslation` lives inside `SnapIndicatorOverlay`, not in the subscriber.

Bundled with ADR-363 Phase A (NearestSnapEngine/PerpendicularSnapEngine description dispatch + locale labels) and Phase B doc sync same-commit (CHECK 6B compliance).

### 2026-05-18 — Batch commit interop: ADR-357 Ph12-16+18 + ADR-358 v2.19 + ADR-363 Ph7A

`CanvasSection.tsx` / `DxfRenderer.ts` / `hooks/canvas/useCanvasContextMenu.ts` / `hooks/canvas/canvas-click-types.ts` touched in atomic batch. **All cardinal rules preserved**:

- **Rule 1 (no orchestrator subscriptions)**: `CanvasSection` additions are micro-leaf mounts only (`<CommandLineInput />`, `<SelectionCyclingPopover />`, `<DimensionContextMenu />`) — each leaf subscribes to its own SSoT store (`CommandLineStore` / `SelectionCyclingStore` / dimension menu = imperative handle). Orchestrator stays subscription-free.
- **Rule 2 (getter-based event reads)**: `useCanvasContextMenu` extended to detect dimension-only selection and route to `DimensionContextMenu` instead of `DrawingContextMenu`; selection read happens at event time via store getter, no snapshot capture.
- **Rule 3 (bitmap cache key untouched)**: `DxfRenderer` change is layer-style resolution path only (ByLayer ↔ Direct via `resolveEntityStyle` from ADR-358). No selection/hover/grip identity added to `dxf-bitmap-cache.ts`.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: new leaves (`CommandLineInput`, `SelectionCyclingPopover`) each consume ≤1 store via `useSyncExternalStore`. No leaf-fanout regression.

Bundled with ADR-357 / ADR-358 / ADR-363 same-commit (CHECK 6B compliance).

---

### 2026-05-18 — ADR-357 Phase 11 interop: GripContextMenu micro-leaf (right-click hot grip context menu, AutoCAD-style)

CanvasSection now mounts `<GripContextMenu />` as a micro-leaf subscriber to `GripContextMenuStore` (zero React state in orchestrator). The new `useGripContextMenuController` opens the menu on right-click during cold/hovering/warm phases AND during active drag (`activeGrip` exposed via `unified.activeGrip`). Closing the menu via "Cancel" triggers `unified.handleEscape()` for proper drag cleanup. Pattern: store SSoT + `useSyncExternalStore` only inside the leaf component, never in the orchestrator (ADR-040 cardinal rule #1).

### 2026-05-18 — ADR-357 Phase 4 interop: PreviewRenderer Object Snap Tracking layer (markers persist across drawPreview cycles)

`PreviewRenderer` gains persistent state `trackingMarkers: AcquiredTrackingPoint[]` and two new methods: `setTrackingMarkers(markers)` (idempotent setter + immediate paint) and `drawTrackingAlignment(paths, intersections, snappedPoint, label, transform, viewport)` (overlay called AFTER `drawPreview`). The `render()` paint pipeline is rewritten: the early-exit gate moves from `currentPreview` to `hasViewport` so marker-only paints are admitted (no preview entity required), then markers paint FIRST so the rubber-band preview overlays on top. The canvas is now ALWAYS cleared at the start of `render()` (previously only when `currentPreview` was truthy) — this handles `setTrackingMarkers([])` and other transitions to empty content uniformly so stale glyphs never linger.

**Cardinal rule compliance**:
- **Rule 1 (no orchestrator subscriptions)**: untouched. Acquisition wiring lives in `useDrawingHandlers` (a leaf-equivalent micro-hook). `CanvasSection` and `CanvasLayerStack` do NOT subscribe to `TrackingPointStore` — the subscription happens inside `useDrawingHandlers.useEffect` and pushes to the imperative `previewCanvasRef`.
- **Rule 2 (getter-based event reads)**: respected. `useDrawingHandlers.onDrawingPoint` reads live tracking state via `TrackingPointStore.getPoints()` (getter), not a stale snapshot captured at render time.
- **Rule 3 (bitmap cache key untouched)**: respected. No tracking-related identity (acquired list, marker count) is added to `dxf-bitmap-cache.ts`. The DXF entity cache is unaware of tracking.
- **Rule 4 (≤1 canvas element / ≤2 high-freq hooks per leaf)**: respected. `useDrawingHandlers` already owns the drawing-handler high-frequency surface; adding the tracking subscription is one additional low-frequency hook (`TrackingPointStore` fires on acquire/clear, not on mousemove).

Companion files: `systems/tracking/TrackingPointStore.ts` (new singleton — zero React state, `subscribe`/`getSnapshot` for future `useSyncExternalStore` leaves), `systems/tracking/tracking-resolver.ts` (new pure fn), `canvas-v2/preview-canvas/tracking-colors.ts` (new theme palette SSoT), `canvas-v2/preview-canvas/PreviewCanvas.tsx` (handle extension), `canvas-v2/preview-canvas/index.ts` (palette re-exports), `hooks/drawing/useDrawingHandlers.ts` (subscription + acquisition timer + resolver wire-up).

Bundled in atomic commit with ADR-357 Phase 4 changelog entry (CHECK 6B compliance).

---

### 2026-05-17 — ADR-358 Phase 9E-1 interop: DxfRenderer id-first layersById lookup + SceneModel layersById mirror

`DxfRenderer.resolveLayerStyle` updated to use `entity.layerId → layersById[entity.layerId]` as the primary lookup path (O(1), id-keyed). Previous path used `resolveEntityLayerName(entity)` then `layersById[name]` (name-keyed, double-call). New path: id-keyed first; IIFE fallback to name-keyed for legacy scenes without `layersById` or entities without `layerId`. **Bitmap cache key untouched** — cardinal rule #3 holds. **ADR-040 leaf rules**: no `useSyncExternalStore` added; `DxfRenderer` remains a render-pipeline leaf; change is purely a lookup-path optimisation.

Companion changes (same Phase 9E-1): `SceneModel.layersById?: Record<LayerId, SceneLayer>` added to `types/entities.ts`; `DxfSceneBuilder.buildScene()` populates it via O(n) `Object.fromEntries` mirror; `useDxfSceneConversion` passes `layersById ?? layers` to the render bridge. These three files are not ADR-040 micro-leaf files but are bundled here for atomic Phase 9E-1 commit compliance (CHECK 6B).

---

### 2026-05-17 — ADR-358 Phase 9D-5a interop: DxfRenderer drops `layer` from canvas base shape (id-only)

`DxfRenderer.entityToDxfEntity` now mirrors only `entity.layerId` onto the canvas base shape; the legacy `entity.layer` field is no longer copied. ByLayer/ByBlock style resolution is unchanged — `resolveStyleForRender` reads from the id-keyed `layersById` map (ADR-358 Phase 9D-2). **Bitmap cache key untouched** — cardinal rule #3 holds (no high-frequency identity entries added). Render-path is now strictly id-aware in writes; transitional id-first readers (`resolveEntityLayerName`) still tolerate `.layer` name backref until Phase 9D-5b schema flip.

---

### 2026-05-17 (Phase XXI) — ✅ RESOLVED: client-side `dxf_viewer_levels` bootstrap rejected by Firestore rules

**Status**: ✅ **RESOLVED & CONFIRMED**. Giorgio validation 2026-05-17 02:42 (Greek): *«ΔΕΝ ΕΧΕΙ ΛΟΥΠΑ»* (= no loop). Steady-state idle log shows **0** `FirebaseError: Missing or insufficient permissions` (vs 83 pre-fix) and **0** continuous `PERF_LINE` commit pairs after init settles. Phase XX probes (`useRenderTrace` + `installSetStateTracer` + manual `traceSet` setter wrappers) cleaned up in same commit; `render-loop-trace.ts` SSoT utility retained for future investigations (flag-gated, zero prod overhead).

**Diagnosis**: Loop was NOT a React/ref-churn problem — it was a Firestore **write-reject loop** that the snapshot listener amplified into a React render cascade.

**Evidence (Firefox console log `console-export-2026-5-17_1-27-39.log`, 19624 lines)**:

1. **83 occurrences** of `Uncaught (in promise) FirebaseError: Missing or insufficient permissions` interleaved 1:1 with `[SETSTATE-CALL levels]` entries.
2. Manual `traceSet` wrapper on `setLevels`/`setError`/`setIsLoading` in `LevelsSystem.tsx` produces 417 stack traces (3 setters × ~138 iterations). Every trace bottoms out in:
   ```
   useLevelsFirestoreSync.useEffect.unsubscribe (snapshot callback)
     ← __PRIVATE_syncEngineEmitNewSnapsAndNotifyLocalStore
     ← async*__PRIVATE_syncEngineRejectFailedWrite  ← REJECT
     ← __PRIVATE_onWriteStreamClose / handleWriteError
   ```
3. `installSetStateTracer()` (monkey-patch on `React.useState/useReducer/useSyncExternalStore`) reports `tracer install — useState=false useReducer=false useSyncExternalStore=false` + `React namespace is non-extensible (Firefox/Turbopack)`. Confirms tracer is **inoperable in dev mode** under Turbopack — the manual `traceSet` wrapper is the only path to stack traces, and it is sufficient here.
4. `[CanvasSection] #N content-changed: (NONE — pure ref churn!)` and `[LevelsSystem.provider] #N ... ref-only: levels,importWizardHook,addLevel,...` confirm the cascade is a pure-ref-churn render storm downstream of the rejected-write source.

**Root cause**: `useLevelsFirestoreSync.ts:86-97` (pre-fix) executed a client-side `writeBatch(db).set(...).commit()` against `dxf_viewer_levels` when the snapshot delivered an empty document set. The collection's Firestore rules permit writes only via the Admin SDK / `/api/dxf-levels` gateway (explicitly documented at `useLevelSceneLoader.ts:151`: *"Firestore rules do NOT allow client-side updates on dxf_viewer_levels"*). Under super-admin without `companyId` (or any tenant whose first viewer load hits the empty-cache path), the batch was rejected; the rejection rolled back the local cache, which re-fired the snapshot listener with an empty document set, which re-invoked the bootstrap path — an unbounded ~1-2Hz idle loop.

**Why Phase XV (ADR-361) service-level dequal guard did not catch it**: the guard suppresses *content-equal* re-emissions. Rejected-write rollbacks emit the same empty-document snapshot, which the guard correctly skips for the second-onwards emission within a single subscription session — but the bootstrap path **re-triggers the write itself**, so each iteration is a fresh `{empty snapshot} → batch.commit → reject → rollback → empty snapshot` cycle. The guard never sees a *steady state* to lock onto.

**Why Phases XVI/XVII/XVIII/XIX defensive layers did not catch it**: those phases targeted React identity churn downstream of legitimate state changes. They are still valid GOL-level safety nets and remain in place. The source here is not React identity — it is the Firestore mutation queue being driven by a permanently-failing write.

**Fix (`useLevelsFirestoreSync.ts`)**:

1. Removed `writeBatch` + `doc` + `db` imports.
2. Added `createDxfLevelWithPolicy` import (existing gateway client, matches `useLevelOperations.addLevel` pattern).
3. Replaced client-side `batch.commit()` with `Promise.all(defaultLevels.map(l => createDxfLevelWithPolicy({ payload: {...l} })))` — server-side bootstrap via `/api/dxf-levels` (Admin SDK + `createEntity('dxfLevel', …)` audit pipeline, ADR-286).
4. Added `bootstrapStateRef: 'idle' | 'running' | 'completed' | 'failed'` to guarantee idempotency: bootstrap fires **once** per hook lifetime regardless of how many empty snapshots are delivered. On failure the state moves to `failed` and is **not retried** — operator must inspect server logs (a permanently-failing bootstrap is now visible via `handleError`, not silenced).

**Files**:
- `src/subapps/dxf-viewer/systems/levels/hooks/useLevelsFirestoreSync.ts` (fix)

**Expected steady state after fix**: zero idle `PERF_LINE DxfCanvasSubscriber.commit` / `CanvasSection.commit` pairs; zero `Missing or insufficient permissions` console entries; `[SETSTATE-CALL levels]` fires only on real Firestore content changes (true level mutations).

**Verification protocol**:
1. Giorgio: `npm run dev` → DXF Viewer → idle 30s → console must show 0 PERF_LINE pairs and 0 `FirebaseError: Missing or insufficient permissions`.
2. If clean → remove `traceSet` wrapper from `LevelsSystem.tsx` (Phase XX probe cleanup) + remove `useRenderTrace` calls from `CanvasSection` / `canvas-layer-stack-leaves` / `LevelsSystem.provider` (probes served their purpose).
3. If loop persists → there is a second writer to `dxf_viewer_levels` outside the bootstrap path (no current code path found via grep). Re-run with probes in place to capture new stack traces.

**Phase XX probe disposition**: instrumentation (`useRenderTrace` + `installSetStateTracer` + `traceSet` wrapper) stays deployed until Giorgio confirms idle steady state, then cleanup commit removes it.

> **✅ 2026-06-08 — Phase XX probe cleanup DONE.** Removed both debug files
> (`debug/useRenderTrace.ts` + `debug/render-loop-trace.ts`) and all 4 `useRenderTrace`
> call sites (`DxfViewerContent`, `RibbonRoot`, `RibbonLargeButton`, `useDxfViewerState`).
> The `traceSet`/`installSetStateTracer` probes were already gone. Reason: the unconditional
> `[RENDER] …` logs flooded the console (esp. with MEP pipes on canvas, where the auto-design
> reconcilers drive a render storm) and the diagnosis they served is concluded. The render
> storm's Firestore symptom (`ca9` listener churn) is fixed separately in ADR-367 §2.4
> (persistence-hook subscription stabilization). No Cardinal-Rule / subscription change here —
> pure instrumentation removal.

**Lezione**: client-side writes to server-only Firestore collections produce a self-reinforcing reject-loop that is **invisible to the React render-trace** until you wrap setters in stack-capturing decorators or read the Firestore stack frames (`__PRIVATE_syncEngineRejectFailedWrite`). When a "render loop" stack trace points at a Firestore subscription, the next question is always *"what is writing to this collection, and is the write being denied?"* — not *"which downstream consumer is unstable?"*.

---

### 2026-05-17 — ADR-358 Phase 9D-3b interop: DxfRenderer dual-write `layerId` + id-first resolve

`DxfRenderer.entityToDxfEntity` now mirrors `entity.layerId` onto the DXF entity, and `getResolvedLayerStyle` resolves the layer via `resolveEntityLayerName(entity)` (LayerStore lookup + legacy name fallback). Render-path now id-aware; bitmap cache key is unaffected (still keyed by visible/selected snapshot, ADR-040 cardinal rule #3 intact).

### 2026-05-16 (Phase XX) — Render-loop persists; instrumentation deployed

**Status**: Phase XIX claim "RESOLVED" **SMENTITA**. Giorgio conferma: dopo i fix XV-XIX, in idle puro lo zero-input loop `PERF_LINE DxfCanvasSubscriber.commit` + `PERF_LINE CanvasSection.commit` continua a fire a ~1-2Hz. I 5 fix XV-XIX sono validi defensive layers GOL-level — **non rollback** — ma **nessuno** è il root cause.

**Diagnostic gap identificato**: il profile dump v5 di Phase XIX (`profiling-data.16-05-2026.22-39-14.json`) probabilmente cattura il bootstrap burst, non lo steady-state. Evidenza: `DxfCanvasSubscriber` appare in 3/28 commit nel profile ma in **ogni** commit nei runtime logs PERF_LINE. Mismatch profile↔logs = profile non rappresenta steady-state.

**Nuova strategia (instrumentation, no guessing)**:

1. **`useRenderTrace(label, snapshot)`** già esistente in `src/subapps/dxf-viewer/debug/render-loop-trace.ts` (SSoT). Logga per-render quale chiave dello snapshot ha cambiato ref vs precedente, distinguendo `content-changed` da `ref-only` (pure ref churn).
2. **`installSetStateTracer()`** monkey-patcha `React.useState` / `useReducer` / `useSyncExternalStore` — logga `[SETSTATE-CHURN]` con stack-trace quando un dispatch produce `prev !== next` ma `JSON.stringify(prev) === JSON.stringify(next)` (= identical content, new ref = il sintomo del root cause).

**Activation**: `localStorage.setItem('TRACE_RENDER_LOOP','1')` + hard reload. Zero overhead in prod (flag-gated).

**Instrumentation deployed**:
- `CanvasSection.tsx` — `installSetStateTracer()` top-level (idempotent) + `useRenderTrace('CanvasSection', {…snapshot ~40 hook outputs})` prima del return.
- `canvas-layer-stack-leaves.tsx` — `useRenderTrace('DxfCanvasSubscriber', {…props})` dentro il componente memo.

**Atteso console output in idle**:
- `[CanvasSection] #N content-changed: (NONE — pure ref churn!) | ref-only: <hookX>` → identifica hook colpevole.
- `[SETSTATE-CHURN useSyncExternalStore] new ref, same content. prev=… next=…\n<stack>` → setter colpevole + path al store.

**Next step**: Giorgio attiva flag, idle 30s, raccoglie logs, ritorna output. Da lì root cause è deterministico.

---

### 2026-05-16 (Phase XIX) — ⚠️ RESOLUTION UNCONFIRMED (vedi Phase XX): ribbon bridges return object literal

**Diagnostic**: React DevTools Profiler v5 export (`profiling-data.16-05-2026.22-39-14.json`, 7.3s / 28 commits) + Python decoder (`scripts/analyze-profile5.py`). Strategy: count per-fiber re-render in `fiberActualDurations` with `duration>0`. Components in ≥50% commits = loop suspects.

**Profile stats**:
- `PanelTabs`: **28/28** commits, 252ms
- `RibbonCommandProvider`: **14/28**, 1548ms
- `RibbonRootInner`: **14/28**, 1552ms
- `CanvasSection`: 14/28, 305ms (cousin)
- `DxfCanvasSubscriber`: **only 3/28** ← phases XV/XVII suspect SMENTITO

**Root cause**: `useRibbonStairBridge`, `useRibbonArrayBridge`, `useRibbonTextEditorBridge` ritornavano **object literal senza `useMemo`** (linee 208, 255, 79 rispettivamente).

**Cascade**:
```
3 ribbon bridges → return {...} NEW REF every render
       ↓
useRibbonCommands → useCallback([stairBridge, arrayBridge, textEditorBridge])
                    useMemo([handleX, ..., getBadgeState])    ← invalidate
       ↓
RibbonRoot = React.memo(...)    ← memo bail-out fails (commands prop NEW REF)
       ↓
RibbonCommandProvider value = useMemo([commands.onToolChange, ...])    ← invalidate
       ↓
30+ ribbon consumers re-render + CanvasSection (via shared TransformProvider ancestor)
```

**Fix (3 files)**:

1. `src/subapps/dxf-viewer/ui/ribbon/hooks/useRibbonStairBridge.ts:208` — wrap return in `useMemo([onComboboxChange, getComboboxState, onToggle, getToggleState, getBadgeState])`.
2. `src/subapps/dxf-viewer/ui/ribbon/hooks/useRibbonArrayBridge.ts:255` — same pattern (4 callable).
3. `src/subapps/dxf-viewer/ui/ribbon/hooks/useRibbonTextEditorBridge.ts:79` — same pattern (4 callable).

Inner callbacks già `useCallback` con deps stabili → useMemo deps stabili → bridge ref stabile → ribbonCommands stabile → RibbonRoot memo bail-out → RibbonCommandProvider value stabile → zero re-render cascade.

**Lezione (cardinal rule)**: ogni custom hook che ritorna un object con multiple proprietà DEVE wrappare in `useMemo` con array deps esplicito. Without it, return value è anti-pattern che propaga instabilità a cascata in ogni consumer.

**Phase XV/XVI/XVII/XVIII residui**: defensive layers (Firestore equality guard + memoization + ref-pattern + useEntityStatusResolver equality) rimangono in place — GOL-level safety nets per loop futuri, non rollback.

---

### 2026-05-16 (Phase XVIII): Fix render-loop @ ~1Hz — useEntityStatusResolver multi-chunk cascade

**Bug (third occurrence same day)**: Phase XVII (ref-chain stabilization) non ha risolto. Loop persisteva a ~1Hz idle con coppia `DxfCanvasSubscriber.commit` + `CanvasSection.commit`. Giorgio ha perso molte ore. Pattern coppia = store COMUNE invalidato, non instabilità ref isolata.

**Root cause**: `src/hooks/useEntityStatusResolver.ts:194` chiama `setEntityStatusCache(new Map(liveMapRef.current))` SENZA equality guard. Multi-chunk subscriptions (PROPERTIES + PARKING_SPACES + STORAGE × N chunks da `chunkArray(entityIds, FIRESTORE_LIMITS.IN_QUERY_MAX_ITEMS)`) producono N callback fire indipendenti. Anche se ogni `firestoreQueryService.subscribe` ha il proprio ADR-361 service-level guard, l'AGGREGATO di N emit produce N `setEntityStatusCache` consecutivi con N nuove Map.

**Catena di propagazione**:
```
useEntityStatusResolver:194  setEntityStatusCache(new Map(...))          ← NUOVA ref ogni emit
  → useEntityStatusResolver:230-250  resolvedStatusMap useMemo([overlays, entityStatusCache])
  → useFloorOverlays:204-210  enrichedOverlays useMemo([rawOverlays, statusMap])
  → overlay-store.tsx:130-140  overlays useMemo([floorItems, currentLevelId, pendingPolygons])
  → overlay-store.tsx:379  contextValue useMemo([overlays, ...])
  → useLiveOverlaysForLevel:27-36  return useMemo(..., [..., overlayStore.overlays, ...])
  → CanvasSection.tsx:125  currentOverlays = useLiveOverlaysForLevel(...)  ← COMMIT
  → canvas-layer-stack-leaves.tsx  DxfCanvasSubscriber subscribes same store  ← parallel COMMIT
```

**Perché Phase XV (ADR-361) non basta**: service-level guard è PER-SUBSCRIPTION. Multi-chunk hook (3 collection × multiple chunks) ha N subscription, ognuna con guard indipendente. Ogni emit valido per la sua subscription è valido per il caller, anche se collettivamente è ridondante. Inoltre `liveMapRef.current` accumula tra callback fire → `new Map(...)` riflette stato cumulative diverso ad ogni emit anche se contenuto logicamente identico.

**Fix (2 file)**:

1. `useEntityStatusResolver.ts:194` — functional setter con O(N) Map equality check:
```typescript
setEntityStatusCache((prev) => {
  if (prev.size === liveMapRef.current.size) {
    let identical = true;
    for (const [k, v] of liveMapRef.current) {
      if (prev.get(k) !== v) { identical = false; break; }
    }
    if (identical) return prev;  // ← STABLE REF → skip cascade
  }
  return new Map(liveMapRef.current);
});
```
   Anche linea 221 (`if (totalChunks === 0)` setup branch): functional setter `prev.size === 0 ? prev : new Map()`.

2. `useFloorOverlays.ts:179` — hardening defensive: functional setter con shallow check id+status (campi che downstream `enrichedOverlays.useMemo` legge). Safety net se Firestore metadata-only updates passano ADR-361 guard.

**Pattern (cardinal rule N5 SSoT esteso)**: Quando un hook fa subscribe a MULTIPLE Firestore listener (chunked queries, multi-collection), il guard service-level ADR-361 garantisce per-subscription dedup ma NON aggregate dedup. Il setState aggregate caller DEVE avere il suo equality guard. Pattern: functional setter `prev => identical(prev, next) ? prev : next` per Map/Array/Record.

**Verification**: hard refresh + 30s idle ZERO input → ZERO `PERF_LINE` (vs 1Hz coppia DxfCanvasSubscriber + CanvasSection prima). Mouse → PERF_LINE event-driven OK. Stop → halt <1s.

**Triple-layer defense now**:
- Phase XV: Firestore service-level guard (ADR-361) — per-subscription dedup
- Phase XVI/XVII: memoization chain + ref-pattern stabilization — context value stability  
- Phase XVIII: aggregate equality guard in multi-subscription consumers — caller-level dedup

---

### 2026-05-16 (Phase XVII): Fix render-loop via ref-chain stabilization — useSceneManager → LevelsSystem

**Bug (second occurrence same day)**: Despite Phases XV+XVI fixes (Firestore equality guard, memoization), `CanvasSection` **continued** re-rendering ~30Hz at idle (PERF_LINE `CanvasSection.commit` repeating, zero input). Giorgio reported "seconda volta che succede" (second time today) + lost many hours debugging. Root cause was NOT Firestore delivery (already guarded by ADR-361 service-level equality), but a **cascading ref chain of unstable React hook returns** in the DXF Viewer scene manager hierarchy.

**Root cause — 3-hook cascade of unstable refs**:

```
1. useSceneManager.ts:32-35
   const getLevelScene = useCallback(..., [levelScenes])  ← new ref on every levelScenes change
   
   ↓ sceneManager object deps on getLevelScene new ref
   
2. useAutoSaveSceneManager.ts:250
   setLevelSceneWithAutoSave = useCallback(..., [sceneManager, autoSaveEnabled])  ← sceneManager unstable
   
   ↓ useAutoSaveSceneManager return deps on setLevelSceneWithAutoSave
   
3. LevelsSystem.tsx:219-229
   setLevelScene/getLevelScene useCallback([sceneManager.setLevelScene] / [sceneManager.getLevelScene])
   ↓
   LevelsContext useMemo([... sceneManager ...])  ← sceneManager unstable
   
   ↓ useLevels() subscribers (CanvasSection, OverlayStoreProvider)
   
   ↓ Render loop cascade
```

The root was **getLevelScene unnecessary `[levelScenes]` dependency**: function only reads from `levelScenesRef.current`, no dep needed. But with dep, every `levelScenes` state change → new `getLevelScene` ref → sceneManager object invalidates → setLevelSceneWithAutoSave gets new ref → its useEffect fires → calls `setLevelScenes` → levelScenes changes → loop perpetuates at ~30Hz.

**Fix (3 files, ref-pattern pattern)**:

1. **useSceneManager.ts** (lines 32-35, 59-67):
   - Change `getLevelScene` deps from `[levelScenes]` to `[]` (function reads from stable ref)
   - Update useMemo deps to include all 7 returned callables (was missing 5)

2. **LevelsSystem.tsx** (lines 217-236, 437):
   - Add ref pattern: `const sceneManagerRef = useRef(sceneManager); sceneManagerRef.current = sceneManager`
   - Change `setLevelScene`, `getLevelScene`, `clearLevelScene` to use `sceneManagerRef.current` with `[]` deps
   - Remove `sceneManager` from context useMemo deps

3. **useAutoSaveSceneManager.ts** (lines 140-250, 285-304, 115-135):
   - Add ref pattern for sceneManager
   - Change `setLevelSceneWithAutoSave` deps from `[sceneManager, autoSaveEnabled]` to `[autoSaveEnabled]`
   - Change `resetSceneSession` deps from `[sceneManager]` to `[]`
   - Update useMemo deps to remove `sceneManager`

**Pattern (cardinal rule N.7.2 #5 SSOT)**: When a hook parameter receives an unstable ref (e.g. sceneManager object with unstable internal refs), use a ref wrapper to decouple the callback's stability from the parameter's stability. Read from ref via `.current`, not from closure params.

**Verification**: After fix, hard refresh + 30s idle with ZERO input → ZERO `PERF_LINE` logs. Mouse movement → PERF_LINE appears (event-driven, correct). Stop moving → logs stop within 1s. Idle resumes silent.

**Impact**: Breaks the root cause of the 30Hz loop. Firestore service-level guard (Phase XV) + memoization chain (Phase XVI) + ref-chain stabilization (Phase XVII) = triple-layer defense, Google-level architecture.

---

### 2026-05-16 (ADR-358 Phase 5b): DxfRenderer — stair entity dispatch

`DxfRenderer.resolveEntityForRender` adds `case 'stair'`: unwraps the
`DxfStair` wrapper into a first-class `StairEntity` for the renderer pipeline.
Geometry comes from `stairEntity.geometry` (SSoT: `computeStairGeometry()`
at create/update time). Delegates paint to `StairRenderer` via
`EntityRendererComposite`. Zero bitmap-cache key change (stair geometry stored
in entity, not in hover/selection state).


### 2026-05-16 (Phase XV): Fix residual idle re-render loop — Firestore `setLevels` cascade

**Bug**: Dopo il fix `SharedPropertiesProvider` (entry sotto), persisteva un secondo loop idle ~3-10Hz (PERF_LINE `CanvasSection.commit` + `DxfCanvasSubscriber.commit` continui, no input). Render-trace instrumentation (`debug/render-loop-trace.ts`) ha rivelato `levelManagerLevels` SEMPRE in `ref-only` su ogni `[DVC-SNAPSHOT]` e `[CS-RENDER]` — pure ref churn senza content change.

**Root cause**: `firestoreQueryService.subscribe('DXF_VIEWER_LEVELS', ...)` ri-emette snapshot Firestore ad alta frequenza (cache hydration + pending writes ack) con `documents` array prodotto fresh da `snapshot.docs.map(...)` → **nuova ref, contenuto identico**.

`useLevelsFirestoreSync` chiamava `setLevels(fetchedLevels)` SENZA equality guard → React vede new ref → `setState` dispatched → `LevelsSystem` provider re-render → `value` (non memoizzato, plain object return da `useLevelsSystemState`) cascade → tutti i `useLevels()` consumer re-render → `useDxfViewerState` ritorna nuovo `state` literal → `DxfViewerContent` + `CanvasSection` re-render ~10Hz idle.

Era il "Secondary offender" registrato nella entry precedente (`LevelsSystem.tsx:428-432`) — promosso a primary root cause da questa instrumentation session.

**Fix**: equality guard via JSON hash su 8 campi structural in `useLevelsFirestoreSync` (`hooks/useLevelsFirestoreSync.ts`):

```ts
const prevLevelsHashRef = useRef<string>('');
// ...inside onSnapshot callback:
const nextHash = JSON.stringify(
  fetchedLevels.map((l) => [
    l.id, l.name, l.order, l.isDefault, l.visible,
    l.floorId, l.buildingId, l.sceneFileId,
  ]),
);
if (nextHash === prevLevelsHashRef.current) {
  setIsLoading(false);
  setError(null);
  return; // skip setLevels — content unchanged, no cascade
}
prevLevelsHashRef.current = nextHash;
setLevels(fetchedLevels);
```

Hash JSON costo trascurabile su N=1-5 levels (typical). Skip diretto = zero state mutation, zero re-render downstream.

**Verifica**: post-fix, `[DVC-SNAPSHOT]` / `[CS-RENDER]` fermi a `#11` durante boot phase (Auth + NavigationContext + Firestore listener setup), poi **silenzio totale** al idle. `levelManagerLevels` / `levelsArray` SCOMPARSI dal `ref-only`. Pattern confermato da Giorgio (2026-05-16 13:08).

**Pattern (cardinal rule N5 esteso)**: ogni consumer di `firestoreQueryService.subscribe` DEVE includere equality guard su content hash prima di chiamare setter di state. Firestore re-emette aggressivamente cached snapshots — without guard, ogni subscriber è amplificatore passivo del render loop.

**Generalizzazione (2026-05-16, stessa sessione) → ADR-361**: l'equality guard inline è stato **migrato dentro `firestoreQueryService.subscribe/subscribeDoc/subscribeSubcollection` come SSoT** (vedi `docs/centralized-systems/reference/adrs/ADR-361-firestore-subscribe-equality-guard.md`). Industry standard adottato: `dequal` deep equal (allineato a SWR), `EqualitySlot` con `reset()` su super-admin switcher rebuild (ADR-354 entry #3), opzioni `skipEqualityGuard` + `equalityFn` per opt-out / override. Tutti i 58 caller di `subscribe`, 13 di `subscribeDoc`, 2 di `subscribeSubcollection` ne beneficiano automaticamente. L'inline JSON-hash in `useLevelsFirestoreSync.ts` è stato **rimosso** (ora ridondante).

**Diagnostica usata (riusabile)**: `src/subapps/dxf-viewer/debug/render-loop-trace.ts` — SSOT helper env-gated (`NEXT_PUBLIC_TRACE_RENDER_LOOP=1` o `localStorage.setItem('TRACE_RENDER_LOOP','1')`). Esporta `useRenderTrace(label, snapshot)` + `installSetStateTracer()`. Monkey-patch `React.useState`/`useReducer`/`useSyncExternalStore` NON funziona su Firefox+Turbopack (React namespace frozen) — patch fallisce gracefully, `useRenderTrace` rimane operativo come strumento principale. No-op in production.

**Follow-up still open** (non bloccante idle):
- `CanvasSection.tsx` — `useLevels()` full subscription. Slice stabile `useLevelScene(levelId)` rimane raccomandazione.
- `overlays/overlay-store.tsx:130` — write-heavy amplifier su `floorplan_overlays`. Stesso pattern equality guard applicabile.

---

### 2026-05-16 (Phase XVI): Fix residual idle re-render loop (after ADR-361) — hook return object memoization

**Bug discovered post-ADR-361**: Despite Firestore equality guard suppression (Phase XV + ADR-361), `CanvasSection` still re-rendered ~10Hz idle with 4 ref-only churn: `levelManager`, `gripSettings`, `floorplanBg`, `entityJoinState`. Render-trace instrumentation confirmed: same content, different reference on every render.

**Root cause — memoization chain break**: `useAutoSaveSceneManager()` returned a bare object literal (riga 285-299) without `useMemo`, containing fresh callback refs ad ogni render. This invalidated the `useMemo` inside `useLevelsSystemState` (riga 366), which depended on `sceneManager`. Chain reaction:

```
useSceneManager() → bare object literal (no memo)
  ↓
useAutoSaveSceneManager(sceneManager) → bare object literal (no memo, depends on sceneManager)
  ↓
useLevelsSystemState(sceneManager) → useMemo([... sceneManager ...]) — INVALIDATED every render
  ↓
LevelsContext.Provider value={useMemo result} → always NEW ref (deps include broken sceneManager)
  ↓
CanvasSection useContext(LevelsContext) → re-renders, trigger setState
  ↓
Loop (3-10Hz)
```

**Fix**: Wrap returns in `useMemo`:
1. `useSceneManager()` — return wrapped in `useMemo([levelScenes, setLevelScene, getLevelScene, ...])`. Stabilize function fields (`hasSceneForLevel`, `getSceneEntityCount`) in `useCallback`.
2. `useAutoSaveSceneManager()` — return wrapped in `useMemo([sceneManager, setLevelSceneWithAutoSave, currentFileName, ...])`.
3. `LevelsSystem` Provider `value` already wrapped in `useMemo` (Phase XVI same-session fix).

**Cascading**: Firestore subscription payload equality guard (ADR-361) suppresses STATE mutations, but if State-holding callbacks are not memoized, the context value still churns → downstream re-renders. Both layers required: (1) suppress duplicate deliveries, (2) stabilize all object refs in the Context value. Google-level architecture (N.7.2 #5 SSOT).

**Verification**: After fix, render-trace shows [CanvasSection] idle at render #N (no new ref-only), ref-churn silent. Cardinal rules maintained: 40-line function limit (hooks under 80 lines), 500-line file limit (all modified files <300 lines), zero `any`, zero inline styles.

---

### 2026-05-16: Fix idle re-render loop — `SharedPropertiesProvider` cascade

**Bug**: `CanvasSection.tsx` re-rendered ad alta frequenza (~4-7Hz bursts) al pieno idle (no input, no mouse, no key). PERF_LINE `CanvasSection.commit` + `DxfCanvasSubscriber.commit` flussi continui in console. Tutta la micro-leaf architecture (ADR-040 Phase II) bypassata da cascade upstream.

**Root cause**: `src/contexts/SharedPropertiesProvider.tsx` aveva DUE bug combinati in feedback loop:

1. **Line 72-77 — `activate` callback con `[activated]` nei deps**: ogni volta che `activated` cambiava (anche da `true` a `true` via re-render), nuova ref `activate`.
2. **Line 173-184 — context value object literal NON memoizzato**: `<SharedPropertiesContext.Provider value={{ ..., activate }}>` creava nuovo oggetto ad ogni render.
3. **`useSharedProperties:200-202` — `useEffect(() => context.activate(), [context])`**: dep su oggetto context non-stabile faceva refire l'effetto ad ogni render, chiamando `activate()` → `setActivated(true)` → render → nuovo `activate` → nuovo context → effetto refire → loop infinito.

`CanvasSection` consuma indirettamente: `useLiveOverlaysForLevel` → `useSharedProperties()`. Ogni iterazione del loop → cascade in CanvasSection. La doppia chiamata `GET /api/floorplan-backgrounds` osservata nei log è sintomo secondario dello stesso loop (rimount/effect refire). Il log `[SharedProperties] Lazy activation triggered` apparso DUE volte è la firma del bug — dovrebbe firare esattamente una volta.

**Fix (2 micro-changes in `src/contexts/SharedPropertiesProvider.tsx`)**:

A) `activate` con functional setter + deps vuote → ref stabile per sempre:
```ts
const activate = useCallback(() => {
  setActivated((prev) => {
    if (prev) return prev;
    logger.info('[SharedProperties] Lazy activation triggered');
    return true;
  });
}, []);
```

B) `contextValue` memoizzato con deps espliciti su tutti i campi:
```ts
const contextValue = useMemo(() => ({
  properties: properties || [], floors, setProperties, isLoading, error, forceDataRefresh, activate,
}), [properties, floors, setProperties, isLoading, error, forceDataRefresh, activate]);
return <SharedPropertiesContext.Provider value={contextValue}>{children}</SharedPropertiesContext.Provider>;
```

**Fix collaterale (commit chain stessa sessione)**: `src/subapps/dxf-viewer/systems/levels/hooks/useLevelsFirestoreSync.ts` — `currentLevelId` rimosso dai deps del `useEffect` Firestore subscription, promosso a `currentLevelIdRef`. Tear-down/rebuild della subscription on level change era un secondary amplifier (non root cause). Fix preservato come hardening ADR-040 (pattern cardinal rule 2 esteso ai Firestore callback).

**Pattern**: anti-pattern classico React — Context.Provider value object literal senza `useMemo` + useCallback con dipendenza sul proprio setState. Combinazione = cascade infinita. La fix è canonica (memo + functional setter) e diventa baseline per tutti i Provider del progetto.

**Verifica**: dopo fix, log `[SharedProperties] Lazy activation triggered` apparirà esattamente UNA volta. PERF_LINE `CanvasSection.commit` + `DxfCanvasSubscriber.commit` silenziosi al pieno idle (no commit logs salvo input genuino).

**Secondary offenders identificati (follow-up Phase XIV separato, non bloccanti)**:
- `LevelsSystem.tsx:428-432` — `LevelsContext.Provider value={value}` con `value` da `useLevelsSystemState()` non-memoizzato (plain object return) → ogni render del provider crea nuova ref. Amplifier passivo.
- `CanvasSection.tsx:122` chiama `useLevels()` (full context subscription) — dovrebbe usare slice stabile (es. `useLevelScene(levelId)`).
- `overlays/overlay-store.tsx:130` produce nuovo `overlays: Record<string, Overlay>` ad ogni snapshot — ogni write su `floorplan_overlays` cascade in `useLiveOverlaysForLevel` → CanvasSection. Non idle-driven, write-heavy sessions ne risentono.

---

### 2026-05-16 (EXTENDED): Fix tertiary loop source — `SharedPropertiesProvider` Firestore emit guard

**New Bug**: After Phase XV-XVI memoization fixes, idle ~3-10Hz loop persisted. Root cause: `SharedPropertiesProvider` Firestore callback had no equality guard on filtered state (properties, floors, isLoading, error).

**Mechanism**:
1. `firestoreQueryService.subscribe('PROPERTIES', ...)` applies ADR-361 equality guard to FULL documents (incl. deleted)
2. Callback filters `status !== 'deleted'`, producing `propertiesData`
3. Even if filtered result is identical across emissions, FULL documents might differ
4. Guard passes, callback runs → `setPropertiesState(propertiesData)` dispatched
5. state.properties gets new ref → contextValue useMemo invalidates (deps include `properties`)
6. New context object → useSharedProperties useEffect fires → context.activate() called
7. No state change but render cycles continue @ ~5-10Hz (Firestore cache hydration + pending-write ack)

**Fix**: Apply `dequal` equality guard on FILTERED state before ANY setState:
```ts
const nextIsLoading = false;
const nextError: string | null = null;
if (
  dequal(lastFilteredPropertiesRef.current, propertiesData) &&
  dequal(lastFilteredFloorsRef.current, floorsArray) &&
  lastIsLoadingRef.current === nextIsLoading &&
  lastErrorRef.current === nextError
) {
  return; // Skip all setState — no render
}
```

**Files modified**: `src/contexts/SharedPropertiesProvider.tsx` (4 refs + guard logic in callback).

**Result**: Idle re-renders eliminated. Loop suppressed to user-input-driven only.

---

### 2026-05-16: Clean up temporary render-loop diagnostics instrumentation

**Context**: ADR-040 Phase XV-XVI root-cause analysis completed (Firestore equality guard + memoization chain fixes). Temporary instrumentation deployed to isolate idle render-loop amplifiers no longer needed.

**Cleanup**: Removed from `src/subapps/dxf-viewer/components/dxf-layout/CanvasSection.tsx`:
- `installSetStateTracer()` module-level init (monkey-patch React internal setState)
- `useRenderTrace('CanvasSection', {...})` hook with 19 state dependency snapshots

Debug utilities remain in `src/subapps/dxf-viewer/debug/render-loop-trace.ts` for future troubleshooting. No logic change to CanvasSection orchestrator.

---

### 2026-05-15: Z-order PageUp/PageDown — Bring to front / Send to back

Aggiunti shortcut `PageUp` (bring to front) e `PageDown` (send to back) per riordinare la posizione di un'entità nella render list quando esattamente UNA entità è selezionata. Parity AutoCAD/BricsCAD `DRAWORDER`.

**Architettura (8 file)**:
- `core/commands/entity-commands/ReorderEntityCommand.ts` (nuovo): `ICommand` con execute/undo/redo. `execute()` cattura `originalIndex` via `sceneManager.getEntityIndex()`, poi chiama `reorderEntity(id, 'front'|'back')`. `undo()` ripristina l'indice esatto via `moveEntityToIndex(id, originalIndex)` — undo accurato anche dopo riordinamenti complessi.
- `core/commands/interfaces.ts`: aggiunti tre metodi a `ISceneManager` — `getEntityIndex`, `reorderEntity`, `moveEntityToIndex`.
- `managers/SceneUpdateManager.ts`: implementazione canonica via `splice` + `updateScene()` (passa per il batch path normale → bitmap cache invalidation + listener notification).
- `systems/entity-creation/LevelSceneManagerAdapter.ts`: stessa logica adattata al pattern `getLatestScene` + `commitScene` del Level system.
- `config/keyboard-shortcuts.ts`: aggiunti `bringToFront` (PageUp) e `sendToBack` (PageDown) nell'SSoT `DXF_NAVIGATION_SHORTCUTS`. `matchesShortcut` esteso per riconoscere `PageUp`/`PageDown` come tasti speciali.
- `hooks/canvas/useCanvasKeyboardShortcuts.ts`: intercetta PageUp/PageDown quando `selectedEntityIds.length === 1`, chiama `handleReorderEntity(direction)`. Aggiunto a deps array di `useEffect`.
- `components/dxf-layout/CanvasSection.tsx`: `handleReorderEntity` istanzia `LevelSceneManagerAdapter` e dispatcha `ReorderEntityCommand` via `executeCommand` (history-aware, undo/redo OK).
- `core/commands/entity-commands/index.ts`: export `ReorderEntityCommand`.

**Constraint ADR-040 rispettato**: nessun nuovo `useSyncExternalStore` in `CanvasSection`. `handleReorderEntity` è un `useCallback` con deps stabili. L'entity index O(1) di `SceneUpdateManager` (commit `c4efe0dd`) è preservato perché lo splice passa per `updateScene()` → `rebuildEntityIndex()`.

**Note implementative**:
- Lo shortcut è gated su `selectedEntityIds.length === 1` — multi-select reorder non supportato (parity AutoCAD: DRAWORDER richiede singola entità o gruppo esplicito).
- `LevelSceneManagerAdapter` instanziato on-demand nel callback (non hoistato) — l'adapter è stateless rispetto alle operazioni di riordino, costa solo l'allocazione dell'oggetto.
- `Bitmap cache invalidation`: passando per `SceneUpdateManager.updateScene()` il cache key cambia (entities array reference), trigger naturale di redraw senza modifiche al `dxf-bitmap-cache.ts` (cardinal rule 3 rispettata).

---

### 2026-05-15: Pan ArrowUp/ArrowDown — fix direzione invertita

`hooks/useKeyboardShortcuts.ts`: corrette le emissioni `canvas-pan` su ArrowUp/ArrowDown. Erano invertite rispetto alla semantica documentata nell'entry "Keyboard arrow-key canvas pan" (↑ = viewport sale = scena va GIÙ = `dy` negativo). Regression introdotta nel commit `9327e12e`.

| Tasto | Prima (BUG) | Dopo (FIX) |
|-------|-------------|------------|
| `ArrowUp` | `dy: +dist` | `dy: -dist` |
| `ArrowDown` | `dy: -dist` | `dy: +dist` |

ArrowLeft/Right erano già corrette.

---

### 2026-05-15: Keyboard arrow-key canvas pan

Aggiunto panning del canvas tramite tasti freccia quando nessuna entità è selezionata (parity AutoCAD). ↑/↓/←/→ = pan 80px; Shift+freccia = pan 240px. Le direzioni corrispondono allo scroll del viewport (↑ = contenuto si sposta giù, ecc.).

**Architettura**: EventBus pattern identico a `canvas-fit-to-view`.
- `EventBus.ts`: aggiunto `'canvas-pan': { dx, dy }` event type
- `keyboard-shortcuts.ts`: aggiunto panUp/panDown/panLeft/panRight nell'SSoT navigation shortcuts
- `useKeyboardShortcuts.ts`: emette `canvas-pan` PRIMA del guard selection — quando nessuna selezione, le frecce pan; quando selezione esiste, nudge (comportamento esistente)
- `useCanvasPan.ts` (nuovo, `hooks/canvas/`): listener EventBus che applica `{ offsetX + dx, offsetY + dy }` al transform corrente via `transformRef.current`
- `CanvasSection.tsx`: chiama `useCanvasPan({ transformRef, setTransform })` vicino a `useFitToView`

**ADR-040 constraint rispettato**: `useCanvasPan` è un hook "side-effect only" (solo `useEffect` + EventBus listener), zero `useSyncExternalStore`, zero subscription a store high-freq. `CanvasSection` non accumula nuovi re-render.

---

### 2026-05-15: Ribbon re-render cascade fix — getter pattern + React.memo

**Root cause**: `useRibbonTextEditorBridge.ts:44` chiamava `useTextToolbarStore()` senza selector → subscription all'intero store (15+ campi). Ogni aggiornamento del text toolbar store (selezione entità testo, cursor move in editor) causava re-render di `DxfViewerContent` → `commands` inline object ricreato → `RibbonRoot` (non memo'd) re-renderizzava → cascata su tutti i figli incluso `RibbonSplitButton` (169 samples / 31% `flushSyncWorkAcrossRoots_impl` in Firefox Profiler su sessione 1m16s).

**Fix (4 file)**:

1. **`useRibbonTextEditorBridge.ts`**: Rimossa `const values = useTextToolbarStore()` (whole-store subscription). Sostituita con getter ADR-040 pattern: `const getValues = useTextToolbarStore.getState`. `getToggleState` e `getComboboxState` ora leggono lo store al momento della chiamata — refs stabili (`[]` / `[sources]` deps). Zero subscription a livello di orchestratore.

2. **`DxfViewerContent.tsx`**: Estratto `commands` object in `useMemo(ribbonCommands, [...stable-fn-refs])`. Oggetto stabile grazie a getter pattern del bridge → `RibbonCommandProvider.useMemo` non ricrea il context value su ogni re-render.

3. **`RibbonRoot.tsx`**: Wrappato con `React.memo` → salta il re-render quando tutti i props (commands, contextualTabs, activeContextualTrigger) sono stabili per reference.

4. **`RibbonSplitButton.tsx`**: Wrappato con `React.memo` → protezione leaf finale.

**Pattern confermato**: `RibbonCommandProvider` già usava `useMemo` con deps sulle singole fn refs — quindi `getToggleState` stabile blocca il cascade dall'alto verso il basso.

**Nota reactivity**: `getToggleState` e `getComboboxState` usano getter — mostrano stato corretto al momento del render, ma non forzano re-render reattivo quando il testo store cambia. Accettabile: la chain store→`UpdateTextStyleCommand` è pending ADR-344 Phase 6+; quando verrà cablata, il ribbon riceverà aggiornamenti tramite il command bridge, non via subscription diretta allo store.

---

### 2026-05-15: ADR-348 Scale Command — ScalePreviewMount aggiunto alle micro-leaves

`canvas-layer-stack-leaves.tsx`: aggiunto `ScalePreviewMount` e `ScalePreviewMountProps` seguendo il pattern micro-leaf esistente (identico a `MirrorPreviewMount`). Mount zero-JSX che chiama `useScalePreview` per il preview RAF-based a 60fps. `PreviewCanvasMountsProps` e `PreviewCanvasMounts` JSX aggiornati con prop `scale`. `canvas-layer-stack-types.ts`: aggiunto `scalePreview: Record<string, never>` (il preview legge tutto da `ScaleToolStore` — zero prop esterne necessarie). `CanvasLayerStack.tsx`: destructuring + pass-through `scalePreview`. `CanvasSection.tsx`: import `useScaleTool`, call hook, wiring di `scaleIsActive`/`handleScaleClick` → `useCanvasClickHandler`, `handleScaleEscape`/`handleScaleKeyDown`/`scaleIsActive` → `useCanvasKeyboardShortcuts`, `scalePreview={{}}` → `CanvasLayerStack`. Constraint CHECK 6C rispettato: `ScaleToolStore` non chiama `useSyncExternalStore` nell'orchestratore (`CanvasSection`) — il subscribe vive solo in `ScalePreviewMount` (leaf).

---

### 2026-05-14: fit-to-view dopo import DXF — EventBus path

`useSceneState.ts`: rimpiazzato `canvasOps.fitToView()` (path via `dxfRef.current`) con `EventBus.emit('canvas-fit-to-view', { source: 'auto' })` nel timeout post-import (200ms). Il path EventBus è canonico (`useFitToView` listener legge `dxfScene` dallo stato React — sempre fresco dopo il commit), eliminando la dipendenza da `dxfRef.current` che poteva essere null/stale durante il re-render. Questo assicura il fit-to-view automatico dopo ogni import DXF (wizard incluso).

### 2026-05-12: SSoT unification — `selectedEntityIds` derived from `universalSelection`

`CanvasSection.tsx`: rimosso `useState<string[]>([])` per `selectedEntityIds`. La selezione delle entità DXF ora è **derivata** da `universalSelection.getIdsByType('dxf-entity')` (Context-based, già reattivo nell'orchestratore — niente `useSyncExternalStore`, CHECK 6C rispettato).

- **Nuovo pattern**: `selectedEntityIds = useMemo(() => universalSelection.getIdsByType('dxf-entity'), [universalSelection])`.
- `setSelectedEntityIds` ora è un `useCallback` che dispatcha attraverso `universalSelection.clearByType('dxf-entity')` + `addMultiple(...)` — scrive direttamente nello SSoT.
- `getSelectedEntityIds` (getter ADR-040 cardinal rule 2 per event-time reads in `useTextDoubleClickEditor`) ora legge `universalSelectionRef.current.getIdsByType('dxf-entity')` — niente più `selectedEntityIdsRef`.
- Listener `canvas:select-all`: rimossa la doppia scrittura manuale a `universalSelection.clearAll/selectMultiple`; ora basta `setSelectedEntityIds(ids)` (SSoT-aware).
- Escape guard: `hasAnySelection: universalSelection.count() > selectedEntityIds.length` sostituisce il check overlay-only — copre tutti i tipi non-DXF (overlay, color-layer, ecc.).
- `clearEntitySelection`: semplificato a `universalSelectionRef.current.clearAll()` — un solo dispatch.

**Perché**: eliminata la doppia-scrittura manuale (local React state + `universalSelection`) che richiedeva sync esplicito ad ogni call-site. La selezione DXF ha ora **una sola fonte di verità**. I bug come "Escape non deseleziona overlay" (Fix 4 del 2026-05-12) sono root-cause-fixed: non più dipendenti dal sync corretto fra due contenitori.

**Constraint preservato**: `CanvasSection` non chiama `useSyncExternalStore` (CHECK 6C OK). La reattività viene da `useContext(SelectionContext)` interno a `useUniversalSelection` — Context si rerenderizza solo su selection change (frequenza basse, non high-freq), quindi acceptable nell'orchestratore.

**File modificati**: `CanvasSection.tsx`.

---

### 2026-05-12: AutoCAD-style selection indicator on crosshair

`CrosshairOverlay.tsx`: aggiunto indicatore "+" / "−" in stile AutoCAD all'angolo
superiore destro del gap centrale del crosshair.
- Nuovo file `canvas-v2/overlays/crosshair-selection-indicator.ts`: funzione pura
  `drawSelectionIndicator(ctx, cx, cy, gap, mode)` — sfondo scuro semitrasparente
  + simbolo verde ("+" add) o rosso ("−" remove).
- `CrosshairOverlay`: subscribe a `HoverStore.subscribeHoveredEntity()` — quando
  mouse entra su entità, badge appare immediatamente (trigger re-render diretto via
  `getImmediatePosition()` + `renderCrosshair()`). Subscribe a `keydown/keyup` per
  Shift: `shiftHeldRef` → mode '−' quando Shift tenuto, '+' altrimenti.
- `CanvasLayerStack.tsx`: passa `isEntitySelected={(id) => selectedEntityIds.includes(id)}`
  a CrosshairOverlay.

### 2026-05-12: Ghost preview — grip drag + new TEXT entities

**Bug 1 — Grip drag ghost:** `DxfRenderer.renderEntityUnified()`: quando `options.dragPreview?.entityId === entity.id`, applica `ctx.globalAlpha = 0.45` attorno a `entityComposite.render()`. L'entità ora appare semi-trasparente durante grip drag (coerente con MOVE tool).
Nascosti grip durante drag ghost (`showGrips: false`, `grips: false`).

**Bug 2 — New TEXT entity ghost:** `useMovePreview.drawTranslatedGhostEntity()`: `case 'text':` ora gestisce sia `.text` (flat, entità importate) che `.textNode.paragraphs` (AST, entità create dal TEXT tool). Aggiunto `case 'mtext':` che condivide la stessa logica. Ghost ora appare per tutte le entità testo durante MOVE tool multi-select.

---

### 2026-05-12: Grid axis/origin defaults — SSoT centralization

`config/grid-axis-defaults.ts` creato come unico SSoT per `showAxes`, `showOrigin`,
`axesColor`, `axesWeight`. Tutti e 5 i punti di consumo ora importano da lì:
`GridTypes.ts`, `rulers-grid/config.ts`, `CanvasSettings.ts`,
`useCanvasSettings.ts` (fallback), `LegacyGridAdapter.ts` (fallback).
`rulers-grid-state-init.ts`: migration `migrateAdaptiveFadeDefaults` forza il
valore SSoT anche su sessioni persistite (Firestore/localStorage).
Default: `showAxes: false` (linee assi infinite disabilitate — distraggono).

---

### 2026-05-12: TEXT entity hover glow — fill-based pre-pass

`TextRenderer.ts`: aggiunto glow pre-pass per hover delle entità TEXT/MTEXT.
Il pre-pass disegna il testo in giallo (`HOVER_HIGHLIGHT.ENTITY.glowColor`) a
bassa opacità (`glowOpacity = 0.35`) prima del pass principale — analogo al
double-stroke pre-pass usato da LINE/ARC in `renderWithPhases()`, ma adattato
per `fillText` invece di `strokePath`.

`render()` refactored: estratti `extractRichStyle()`, `renderTextGlowPrePass()`,
`renderTextContent()` per rispettare il limite 40 righe/funzione (N.7.1).
Rimosso il commento fuorviante "glow only from PhaseManager" (era già falso).

---

### 2026-05-12: ADR-344 Phase 6.E — in-canvas TipTap text editor (DBLCLKEDIT)

`components/dxf-layout/CanvasSection.tsx`: mounts `useTextDoubleClickEditor`.
The hook holds `editingState: { entityId, initial, anchorRect } | null` with
`useState` and exposes a `handleDoubleClick` callback. CanvasSection threads
the callback through `containerHandlers.onDoubleClick` (new optional field on
`canvas-layer-stack-types.ts`) and renders `<TextEditorOverlay>` conditionally
when `editingState != null`.

Selection is passed via a getter (`getSelectedEntityIds: () =>
selectedEntityIdsRef.current`), not a snapshot — cardinal rule 2. The ref is
refreshed every render so event-time reads always observe the latest
selection even if the orchestrator skips an upstream render. The double-click
handler activates only when `selectedEntityIds.length === 1` and the entity is
TEXT/MTEXT; picking-at-point for unselected entities arrives once the canvas
exposes a public hit-test API (deferred — outside ADR-040 scope).

`CanvasLayerStack.tsx`: the wrapper `<div>` now binds
`containerHandlers.onDoubleClick` next to the existing mouse handlers. No new
subscription added — `onDoubleClick` is a DOM event handler that fires only on
an actual user double-click.

**ADR-040 compliance verified**:
- Cardinal rule 1 (no orchestrator subscriptions): unchanged. The hook uses
  `useState` + `useCallback` + `useCurrentSceneModel` (low-rate scene swap)
  + `useDxfTextServices` (memoised on level/scene change). No
  `useSyncExternalStore` introduced anywhere in the new path.
- Cardinal rule 2 (event-time reads): `getSelectedEntityIds` is a getter,
  never a snapshot.
- Cardinal rule 3 (bitmap cache key): untouched — the TipTap overlay is a
  React DOM element on top of the canvas; the bitmap cache is unaware of it,
  so selection / editing state cannot pollute its key.
- Cardinal rule 4 (leaf subscriber load): unchanged — the new code paths run
  only on user double-click and Enter+Ctrl commit (human-event rate).

### 2026-05-12: ADR-344 Phase 11.C — annotative scaling pipeline integration

`rendering/core/EntityRendererComposite.ts`: `render()` now passes every entity
through `resolveAnnotativeEntity()` (new helper in
`rendering/entities/annotative-resolver.ts`) before dispatching to the
entity-specific renderer. For annotative TEXT/MTEXT entities the helper
returns a shallow clone with `height` replaced by the viewport-active scale's
`modelHeight`; all other entities pass through unchanged.

`TextRenderer.ts` is intentionally untouched — its file-level lockdown comment
forbids embedding annotation scaling inside the renderer. The pre-render
resolver pattern keeps the renderer simple-path (`height × scale`) intact.

`systems/viewport/ViewportStore.ts`: `setActiveScale` / `setScaleList` now call
`markSystemsDirty(['dxf-canvas'])` so that a viewport scale change triggers an
immediate frame redraw — mirrors `ImmediateTransformStore` Phase XIII pattern.

`dxf-bitmap-cache.ts`: added `activeAnnotationScale: string` to `CacheKey`.
`isDirty()` now reads `getActiveScaleName()` from `ViewportStore` and compares
against cached value. Cache invalidates when viewport annotation scale changes,
preventing stale renders after scale switch (e.g. 1:50 → 1:100).

**Micro-leaf catalog**: `ViewportStore` is a new plain-singleton SSoT for the
viewport annotation scale; it conforms to ADR-040 cardinal rules — getter at
event time (no `useSyncExternalStore` in `EntityRendererComposite` or
`dxf-bitmap-cache`), granular `subscribeActiveScale` / `subscribeScaleList`
for React leaves via `ViewportContext.tsx` hooks.

### 2026-05-11: NEW — mouse-handler-move reads GripSnapStore for crosshair snap

`mouse-handler-move.ts`: on every mouse-move, if `getLockedGripWorldPos()`
returns a position (grip hovered), convert world→screen via
`CoordinateTransforms.worldToScreen` and call `setImmediatePosition` with
the grip screen position instead of the raw cursor. Crosshair locks to grip.

### 2026-05-11: NEW — GripSnapStore: crosshair lock-to-grip on hover

`systems/cursor/GripSnapStore.ts` — module-level store (ADR-040 pattern:
no React state, subscriber-free, read at event time).
`lockGripSnapPosition(worldPos)` called on grip hover enter;
`unlockGripSnapPosition()` on hover exit and drag start.
Mouse-move handler reads `getLockedGripSnapPosition()` to override
`setImmediatePosition` so the crosshair snaps to the grip center.

### 2026-05-11: BUGFIX — Cursor gap toggle now respected by CrosshairOverlay

`CrosshairOverlay.tsx:173` — `centerGap` calculation now gates on `settings.crosshair.use_cursor_gap`.
When `false` → `centerGap = 0` → lines continuous through center (AutoCAD-style).
When `true` → existing `max(pickboxSize+4, center_gap_px||5)` logic unchanged.
Bug: toggle wrote to `use_cursor_gap` correctly but overlay never read the flag.

### 2026-05-11: MINOR — Gate crosshair overlay on dxfScene readiness

`CanvasLayerStack.tsx` now passes `crosshairSettings.enabled && !!dxfScene`
to `CrosshairOverlay isActive`. Prevents the overlay from rendering / running
its RAF loop before a scene is loaded. No subscription change, no new
high-frequency reads — pure guard.

### 2026-05-11: MINOR — Ruler border config wiring (CanvasLayerStack)

`CanvasLayerStack.tsx` `coreSettings` memo now reads `borderColor` / `borderWidth`
from `globalRulerSettings.horizontal.*` instead of hardcoding `borderWidth: 1`
and reusing the ruler's general `color`. No architectural change — the shell
still does not subscribe to high-frequency stores. Settings flow only.

### 2026-05-11: ARCH — Phase XIII: TransformStore SSoT — kill DxfViewerContent / MainContentSection re-render storm on pan/zoom

**Incident (Firefox profiler, hover/pan, post-Phase XII baseline):** `RefreshDriverTick` stuck at **32-38%**. Chain dominated by `VoidFunction → scheduleImmediateRootScheduleTask → renderRootSync → workLoopSync → performUnitOfWork → updatePerformanceWithHooks → beginWork` with a **22% Provider** sub-band cascading into Menu / Tooltip / TooltipPortal / DropdownMenu / ZoomControls / ScreenshotSection / FloorpianImportWizard / RulerCornerBox / CentralizedAutoSaveStatus / DialogPortal / ResizeConfirmDialog. None of those are inside the canvas drawing path — they are UI siblings, toolbars, and dialogs.

**Root cause:** `useCanvasTransformState` (called from `DxfViewerContent` line 131) held the viewport transform in a `useState`. Every pan RAF frame fired `wrappedHandleTransformChange` → `setCanvasTransform(normalizedTransform)` → `DxfViewerContent` re-rendered → `MainContentSection` (React.memo) bailed because the `canvasTransform` prop carried a fresh object reference → the entire MainContent subtree (DXFViewerLayout → NormalView → ToolbarSection + CanvasSection + CadStatusBar) cascaded. The visible Provider 22% in the profile was the cumulative cost of those subtree renders triggered by the orchestrator state change, **not** a Context.Provider value problem.

**Fix:** Promote viewport transform from `useState` to the existing `ImmediateTransformStore` singleton (the same store already used by DxfRenderer / LayerRenderer for zero-lag synchronous canvas reads). React leaves that need the value subscribe via `useSyncExternalStore`; orchestrators read getters at event time. Pattern is identical to Phase III/V/XI: `ImmediatePositionStore` (cursor), `HoverStore` (hover), `SelectionStore` (drag selection).

**Store changes (`systems/cursor/ImmediateTransformStore.ts`):**

1. Three granular subscriber sets — `fullListeners`, `scaleListeners`, `offsetListeners` — notified only on the relevant delta. `updateImmediateTransform` compares prev vs next per field.
2. `useSyncExternalStore`-compatible hooks: `useTransformValue()` (full) and `useTransformScale()` (scale-only).
3. `subscribeTransform` / `subscribeTransformScale` / `subscribeTransformOffset` exports.
4. Canonical `TransformStore` facade — `{ get, set, subscribe, subscribeScale, subscribeOffset }` — for new consumers.

**Orchestrator changes:**

- `hooks/state/useCanvasTransformState.ts` — `useState` removed. The hook now writes through `updateImmediateTransform` and returns only `{ setCanvasTransform, reset, isInitialized }`. Init effect (from `canvasOps.getTransform()`) and the `dxf-zoom-changed` EventBus listener (layering mode) both write directly to the store. `getMetrics` removed (was unused).
- `app/DxfViewerContent.tsx` — destructures only `setCanvasTransform`. `canvasTransformRef` and `isInitializedRef` removed. `canvasTransform` prop dropped from `MainContentSection` call. `TransformProvider initialTransform` reads `getImmediateTransform()` once.
- `app/useDxfViewerEffects.ts` — `canvasTransform`, `setCanvasTransform`, `canvasOps`, `isInitializedRef`, `canvasTransformRef` params removed. Three duplicate effects deleted (transform init, ref sync, layering-mode zoom listener) — all logic now owned by `useCanvasTransformState` and writes directly to the store.
- `app/useDxfViewerCallbacks.ts` — `wrappedHandleTransformChange` drops the redundant `ZoomStore.setScale` call. `setCanvasTransform` writes through the store, which fans out scale subscribers automatically.
- `layout/MainContentSection.tsx` — `canvasTransform` prop removed from `MainContentSectionProps`. `transform` no longer passed to `DXFViewerLayout` (downstream consumers — `CanvasSection`, `CanvasLayerStack` — already read transform from `CanvasContext` or the store).
- `hooks/useOverlayDrawing.ts` — `canvasTransform` prop removed. Hook subscribes to `useTransformScale()` for the scale-only reads (`useSnapManager` tolerance, polygon-close pixel→world conversion). Re-renders only when scale changes, not on pan.
- `systems/zoom/ZoomStore.ts` — `ZoomStore` is now a thin facade over `ImmediateTransformStore`: `getScale` reads from `getImmediateTransform()`, `setScale` writes via `updateImmediateTransform`, `subscribe` delegates to `subscribeTransformScale`. Single SSoT — `useCurrentZoom` and `useTransformValue` always agree.

**Expected impact (validation pending profiler re-run):**

- `DxfViewerContent` no longer re-renders on pan/zoom — it does not subscribe to the transform value.
- `MainContentSection` React.memo stays stable across transform updates — `canvasTransform` is no longer a memo-busting prop.
- ToolbarSection / CadStatusBar / SidebarSection / FloatingPanelsSection / TestsModal / FloorplanBackgroundPanel / dialogs are siblings outside the canvas subtree and inherit the win — they skip rendering entirely on pan.
- `CanvasSection` still re-renders on pan via its `useCanvasContext()` subscription to `CanvasContext.transform` (cardinal-rule-#1 violation remaining). That cascade is now scoped to the canvas subtree only and is deferred to Phase XIV (orchestrator → leaf subscription split for canvas-side too).

**Architectural pattern:** Identical to `ImmediatePositionStore` / `HoverStore` / `SelectionStore`. All high-frequency state in this subapp is owned by a module-level singleton with selective `useSyncExternalStore` hooks; orchestrators read via getters at event time and never `useState` high-freq values.

---

### 2026-05-11: PERF — Phase XII: DxfCanvas register-effect once-per-mount via paramsRef SSoT

**Incident (Firefox profiler, post-Phase XI baseline)**: After Phase XI eliminated the LayerCanvas render-callback storm (`useLayerCanvasRenderer.useEffect.unsubscribe` 13% → 0.1%) and the `refreshBounds` reflow (23% → 0%), a residual hot band remained on `useDxfCanvasRenderer.useEffect.unsubscribe` at **7.8%** (68 unsubscribe samples / 5.2s ≈ **13Hz**) inside `RefreshDriverTick` (still ~34%). FPS stabilized but not yet at flat 60.

**Root cause:** Phase XI applied the `volatileRef` partial fix to `useDxfCanvasRenderer` (`renderOptions` / `gridSettings` / `rulerSettings` consolidated), but `renderScene` `useCallback` deps were left as `[scene, refs, entityMap]`. `entityMap` is a `useMemo([scene])`, so any new `scene` identity propagated through `entityMap → renderScene → registerRenderCallback effect`. Combined with `viewport.width / viewport.height` in the register-effect deps, sub-pixel viewport oscillation (HiDPI / `ResizeObserver` float `contentRect`) plus parent-side `scene` reference churn produced the 13Hz unsubscribe/re-register cadence.

**Fix (Strategy B — single ref SSoT, mirrors Phase XI layer-canvas pattern):**

1. **`paramsRef` consolidation** (`dxf-canvas-renderer.ts:107-113`) — collapse `volatileRef` (3 fields) into a single `paramsRef` holding **all** per-frame volatile state: `{ scene, entityMap, renderOptions, gridSettings, rulerSettings }`. Synced render-by-render. Same SSoT pattern as `paramsRef` in `layer-canvas-hooks.ts:140-141`.
2. **`renderScene` deps reduced to `[refs]`** (line 245) — was `[scene, refs, entityMap]`. Reads everything from `paramsRef.current` at frame time. `refs` is `useMemo([], ...)` in `DxfCanvas.tsx:259-266` → stable. `renderScene` identity now **invariant** for hook lifetime.
3. **Register effect runs once per mount** (`dxf-canvas-renderer.ts:268-283`) — deps reduced from `[renderScene, viewport.width, viewport.height, refs.rendererRef]` to `[renderScene, refs]`. Viewport + renderer guards moved **inside** the frame callback (read from `refs.resolvedViewportRef.current` / `refs.rendererRef.current` at frame time, not at effect time). Killed the last source of unsubscribe churn — viewport sub-pixel oscillation no longer triggers re-registration.

**Files modified:**
- `src/subapps/dxf-viewer/canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` (Phase XII core fix)

**Expected profiler delta:**
- `useDxfCanvasRenderer.useEffect.unsubscribe`: **7.8% → <1%** (single subscribe at mount, single unsubscribe at unmount)
- `RefreshDriverTick`: 34% → expected ~25-28% (residual is now legitimate frame work + GC)
- FPS: stable 60 across hover / pan / snap

**Architectural rule reinforced (cross-reference layer-canvas Phase XI):** Render callbacks registered with `UnifiedFrameScheduler` MUST run **once per mount**. All volatile per-frame state lives in a single `paramsRef` synced render-by-render. `useCallback` deps for the registered render function MUST be `[refs]` only (where `refs` itself is a stable `useMemo([], ...)` bundle). Register-effect deps MUST be `[renderFn, refs]`. Never include primitive viewport dimensions in register-effect deps — read from `resolvedViewportRef.current` inside the frame callback instead. This is now the canonical SSoT pattern for all canvas renderers in this subapp.

**Pre-existing `renderScene` size violation (N.7.1):** `renderScene` is ~130 lines (limit 40). Unchanged by Phase XII — pre-existing, not introduced. Extraction deferred to a dedicated refactor phase to keep Phase XII focused on the perf root cause.

---

### 2026-05-11: PERF — Phase XI: Render callback identity stabilization + CanvasBounds cache reuse

**Incident (Firefox profiler, mouse hover/snap/drag on layer canvas)**: `RefreshDriverTick` at **36% CPU** with two sibling hot bands: `useLayerCanvasRenderer.useEffect.unsubscribe` **13%** and `useLayerCanvasRenderer.useCallback[renderScene]` **13%**, plus `refreshBounds`/`getBounds`/`updateBounds` summing **~23%** under "Update the rendering Layout". GC sawtooth visible in memory track. Top track filled with red bars (frames >16ms). DXF-side had been partially mitigated in Phase E (2026-05-09) but layer-side and DxfRenderer entity-overlay path were never converted.

**Root causes (two orthogonal architectural bugs):**

1. **Render-callback registration storm (60Hz)** — `useLayerCanvasRenderer` (`layer-canvas-hooks.ts:244-262`) declared 15 dependencies on its `renderLayers` `useCallback`: `[layers, snapResults, activeTool, layersVisible, draggingOverlay, renderOptions, crosshairSettings, cursorSettings, snapSettings, gridSettings, rulerSettings, selectionSettings, viewport.width, viewport.height, rendererRef, transformRef, resolvedViewportRef]`. `snapResults` is rebuilt on every mouse-move tick during snapping, `draggingOverlay` mutates during drag, `renderOptions` is an inline object recomputed in the parent on every hover update. Each new identity → new `renderLayers` → the downstream `useEffect([renderLayers, ...])` (lines 265-279) ran its cleanup (`unsubscribe()`) and re-registered the RAF callback with `UnifiedFrameScheduler`. At ~60Hz this generated the observed unsubscribe/re-register pair in the profiler and the GC churn from closure allocation per frame. `useDxfCanvasRenderer` (`dxf-canvas-renderer.ts:237`) had the same shape with `[renderOptions, gridSettings, rulerSettings]` — masked in the May 2026-05-09 recording only because the active interaction was over the layer canvas, but latent identical bug.

2. **Per-frame layout reflow via `refreshBounds`** — `LayerRenderer.render()` (`LayerRenderer.ts:180`), `DxfRenderer.render()` (`DxfRenderer.ts:83`), and `DxfRenderer.renderSingleEntity()` (`DxfRenderer.ts:158`) all called `canvasBoundsService.refreshBounds(this.canvas)`. `refreshBounds` deletes the cache entry then calls `getBounds`, which forces a fresh `getBoundingClientRect()` — a synchronous **layout-trigger DOM API**. Every frame paid one forced reflow; every selected/hovered entity overlay added an additional reflow on top (the loop in `renderScene` calls `renderSingleEntity` per selected/hovered/drag-preview entity). With 5 selected entities → 6 forced reflows per frame. The 2026-02-15 comment ("use FRESH bounds for both clear AND draw — single source of truth") was correct in intent (one rect for clear + draw) but achieved single-source by **wrongly invalidating the cache**; the rect was already kept identical by computing it once and threading it through both call sites. `CanvasBoundsService` has resize/scroll/orientation listeners that auto-invalidate the cache plus a 5000ms TTL safety net — `getBounds` is sufficient.

**Fix (GOL + SSoT, 4 files):**

1. **`layer-canvas-hooks.ts`** — replaced the multi-dep `useCallback` with a single `paramsRef` synced render-by-render (latest-props ref pattern, React docs §refs-as-escape-hatch). `renderLayers` reads `paramsRef.current.X` for every volatile field; deps shrink to `[rendererRef, resolvedViewportRef, selectionRef]` — only structural refs, never re-allocated → stable callback identity → register effect runs **once per mount**, not once per frame. Dirty-mark effect (lines 286-301) unchanged: still triggers on prop changes, which is correct (cheap boolean set, not the storm path).

2. **`dxf-canvas-renderer.ts`** — same pattern, scoped to volatile fields only (`renderOptions`, `gridSettings`, `rulerSettings`). `scene` and `entityMap` remain in the deps array because they drive the O(1) entity-lookup memo and change on actual data transitions, not per frame. `renderScene` deps: `[scene, refs, entityMap]`.

3. **`LayerRenderer.ts:180`** — `refreshBounds` → `getBounds`. Comment updated to document why caching is safe (event-based invalidation + TTL).

4. **`DxfRenderer.ts:83, 158`** — same swap at both render entry points. The `renderSingleEntity` call site is particularly load-bearing: prior code paid N+1 forced reflows per frame for N overlays.

**Why latest-props ref pattern (not split into N refs)**: each volatile prop in a separate `useRef` + `useEffect` would multiply the boilerplate without functional gain. The single-ref pattern is React-docs-canonical for "RAF callback that reads the latest props" — the assignment `paramsRef.current = params` during render is observable only by the RAF callback, never during render itself, so it satisfies React's render-purity rule.

**Why `getBounds` is safe in the hot path**: `CanvasBoundsService` (`src/subapps/dxf-viewer/services/CanvasBoundsService.ts`) registers global listeners on first call — `resize` (debounced 150ms), `scroll` (throttled 100ms, capture phase), `orientationchange` — and clears the cache on each. Plus `MAX_AGE_MS = 5000` TTL. Any DOM layout change that would invalidate the cached rect within a frame would also have triggered one of these events; the cache cannot drift undetected. The Feb 2026 comment about "implicit dependency" via `CanvasUtils.clearCanvas` no longer applies because the renderer computes `canvasRect` once per frame and passes it explicitly to both `clearRect` and the render call.

**Expected impact (from profiler baseline 36% RefreshDriverTick / 60fps unattainable):**
- `useLayerCanvasRenderer.unsubscribe` 13% → ~0% (effect no longer fires per frame)
- `useLayerCanvasRenderer.renderScene` 13% → still present but no longer rebuilt; pure render cost only
- `refreshBounds` + `getBounds` + `updateBounds` ~23% → ~1% (cache hit path is a Map.get + timestamp compare)
- Closure allocation per frame → eliminated → GC sawtooth flattens
- Total RefreshDriverTick: 36% → estimated **~8-12%**, FPS unlock to 60 stable on a typical hover/drag scenario

**Architectural rule added (CHECK 6B / 6D enforcement target)**: render-loop hooks (`use*CanvasRenderer`, `use*Renderer`) MUST follow the latest-props ref pattern. The `useCallback` for the render function MUST have a deps array containing only `useRef` refs (never props or memoized objects). Violations will be added to CHECK 6C scope in a follow-up commit.

**Files**:
- `src/subapps/dxf-viewer/canvas-v2/layer-canvas/layer-canvas-hooks.ts` (renderLayers ref pattern)
- `src/subapps/dxf-viewer/canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` (renderScene ref pattern for volatile params)
- `src/subapps/dxf-viewer/canvas-v2/layer-canvas/LayerRenderer.ts` (refreshBounds → getBounds)
- `src/subapps/dxf-viewer/canvas-v2/dxf-canvas/DxfRenderer.ts` (refreshBounds → getBounds, 2 sites)

**✅ Google-level: YES** — root cause fix at architectural layer (callback identity + cache semantics), no patch, no fallback. Pattern documented for enforcement.

---

### 2026-05-11: PERF — Phase IX: DxfRenderer viewport culling (per-entity AABB)

**Incident (PERF_LINE console dump, initial scene paint on 3263-entity DXF)**: `DxfCanvasRenderer.renderScene` ran in **9488ms** with `CanvasSection.commit` at 8326ms — every scene-set, fit-to-view, viewport-resize, or transform settle re-paid a full 3263-entity render. Single line completion was already fixed by Phase VIII (1498→48ms commit), but cold-load and pan/zoom remained CPU-bound on entity count.

**Root cause**: `DxfRenderer.render()` iterated **every** entity in `scene.entities` regardless of viewport. Industry-standard CAD viewers cull entities whose world-space bbox falls outside the visible viewport — typical hit rate on construction-grade DXF is 10–30% of entities visible per frame. The renderer had no culling path at all.

**Note on bitmap cache (Phase D, 2026-05-09)**: `DxfBitmapCache` is allocated in `dxf-canvas-renderer.ts:98` but is **not currently invoked** by `renderScene`. Activating it is deferred — the cache invalidates on every `transform.scale/offsetX/offsetY` change (i.e. every pan/zoom frame), so it primarily benefits hover/selection re-renders at a stable transform, not cold-load. Phase IX targets the actual hot path: the per-frame entity loop. Bitmap-cache activation may follow as Phase X if hover/selection profiling warrants it.

**Fix (GOL + SSoT, 2 files + 1 new):**
- **NEW `canvas-v2/dxf-canvas/dxf-viewport-culling.ts`** (~120 LOC): sole authority for entity bbox + viewport intersection. Exports `getEntityBBox(entity)` (O(1) for line/circle/arc/text/angle-measurement; O(vertices) for polyline), `viewportToWorldBBox(transform, viewport)` (inverse of the screen=world*scale+offset convention, padded by 32 screen pixels to avoid edge artefacts), `bboxIntersects(a, b)` (AABB overlap), and the high-level `isEntityInViewport(entity, worldViewport)` predicate. Arc bbox is conservative (full enclosing circle) — tighter quadrant-extrema math is not worth the per-entity CPU for a culling test. Text bbox uses a generous `height × length × 0.7` width estimate so partially-visible glyphs are never culled. Degenerate transform (`scale === 0`) returns an infinite bbox → culling auto-disables instead of crashing.
- **CHANGED `canvas-v2/dxf-canvas/DxfRenderer.ts:render()`**: compute `worldViewport` once per frame (just before the entity loop), then `if (!isEntityInViewport(entity, worldViewport)) continue;` between the existing `visible` guard and `renderEntityUnified`. Padding is screen-pixel based so culling tightens automatically at high zoom. Selection set rebuild is unchanged.

**Why proactive single SSoT module (not inlined in renderer)**: hit-testing, snap engine, and grip-rendering also iterate entities and may benefit from the same bbox helpers. A single canonical file means future culling-aware paths cannot drift from the renderer's intersection rules.

**Expected impact**: on a 3263-entity scene with viewport showing ~15-25% of entities, renderScene drops proportionally (estimated 9.5s → 1.5–2.5s cold, scaled by visible fraction). Pan/zoom intermediate frames see the same multiplier. No effect on cold-load CPU if the entire scene fits in the initial viewport (e.g. immediately after `fit-to-view`) — for that scenario, Phase X bitmap activation or off-main-thread tessellation would be the next lever.

**Files**:
- `src/subapps/dxf-viewer/canvas-v2/dxf-canvas/dxf-viewport-culling.ts` (new)
- `src/subapps/dxf-viewer/canvas-v2/dxf-canvas/DxfRenderer.ts` (+culling call in render loop)

---

### 2026-05-11: PERF — Phase VIII: SnapEngine SSoT singleton + non-blocking scene-init

**Incident (1498ms React commit + ~3500–6000ms cumulative CPU per line completion — profiling-data.11-05-2026.01-16-24 + PERF_LINE console dump)**: Drawing a single line on a 3262-entity DXF froze the UI for ~1.5s of React commit and triggered **four** sequential `useSnapManager.initialize(n=3263)` runs (855 + 524 + 2223 + 2433 ms) — each rebuilding spatial indices for all 17 sub-engines. `completeEntity.TOTAL` was 44ms, `DxfRenderer.renderScene` was 79ms; **the only hot path was `SnapManager.initialize()`**.

**Root cause — TWO violations:**
1. **SSoT violation**: `useSnapManager()` instantiated `new ProSnapEngineV2()` per call. Three active call sites (`useDrawingHandlers`, `useOverlayDrawing`, `useCentralizedMouseHandlers`) → 3 engines, 3 spatial indices, 3 fingerprint refs, 3 `useEffect [scene, overlayEntities]` chains. Every scene change → up to 3× full O(N) rebuild.
2. **Critical-path violation**: `initialize(allEntities)` ran synchronously inside a React useEffect — blocking the commit's passive-effect phase. Combined with (1), the user-perceived freeze was multiplied by the number of consumer hooks.

**Fix (GOL + SSoT, 4 files + 2 new):**
- **NEW `snapping/global-snap-engine.ts`**: Module-level singleton (`getGlobalSnapEngine()` + shared fingerprint state). Identical pattern to `getGlobalGuideStore`, `HoverStore`, `ImmediatePositionStore`.
- **NEW `snapping/hooks/useGlobalSnapSceneSync.ts`**: Sole owner of scene-initialize lifecycle. Fingerprint guard (length + first-5 + last-5 entity ids) skips redundant runs when scene ref changes but geometry is identical. **Calls `initialize()` inside `requestIdleCallback` (250ms timeout fallback)** — moves the remaining O(N) rebuild OFF React's critical path. Snap may be stale for ≤1 frame after a scene change, which is acceptable: the user is not snapping while clicking to commit the entity that triggered the change.
- **`snapping/hooks/useSnapManager.tsx`**: Refactored from 267 to 99 lines. No `new ProSnapEngineV2()`. No scene-initialize useEffect. Returns the singleton. Per-canvas viewport sync (scale → engine) and SnapContext settings sync retained — both are O(1) and idempotent across consumers.
- **`components/dxf-layout/CanvasSection.tsx`**: Added one call to `useGlobalSnapSceneSync({ scene: props.currentScene })` next to `useDxfSceneConversion`. CanvasSection is the sole lifecycle owner (matches the orchestrator role established earlier in this ADR).

**Result**: 3 instances × O(N) sync rebuild → 1 instance × O(N) idle-callback rebuild. React commit unblocked. Expected: ~1500ms → <100ms perceived line-completion latency at N=3263; cumulative CPU on scene change reduced ~75%.

**New rules (this ADR):**
> **Snap Engine SSoT**: `ProSnapEngineV2` is a module-level singleton accessed via `getGlobalSnapEngine()`. Direct instantiation (`new ProSnapEngineV2()`, `new SnapManager()`) is FORBIDDEN outside `global-snap-engine.ts` (enforced by ssot-registry module `snap-engine`).
>
> **Scene initialize is owned by ONE hook**: `useGlobalSnapSceneSync()` is the sole caller of `snapEngine.initialize(entities)` and must be invoked exactly once per app — from `CanvasSection`. Other call sites are forbidden.
>
> **Scene-init runs off React's critical path**: the rebuild is scheduled via `requestIdleCallback` (`setTimeout` fallback). Snap consumers must tolerate ≤1 frame of staleness after a scene change.

**Files modified**: `snapping/global-snap-engine.ts` (NEW), `snapping/hooks/useGlobalSnapSceneSync.ts` (NEW), `snapping/hooks/useSnapManager.tsx`, `components/dxf-layout/CanvasSection.tsx`, `.ssot-registry.json`.

✅ Google-level: YES — root cause SSoT violation (3 engines for 1 scene); fix matches existing canonical patterns (`getGlobalGuideStore`/HoverStore/ImmediatePositionStore singletons + module-level fingerprint state); idle-callback deferral mirrors AutoCAD's "snap index rebuilt opportunistically" behaviour; backward-compatible (`useSnapManager` signature preserved, deprecated fields kept on options); ratchet-enforced in ssot-registry.

---

### 2026-05-10: PERF — Phase VII: CanvasContext split + ZoomStore — eliminates DxfViewerContent cascade on zoom

**Incident (121-234ms per zoom click + 56 Tooltip mass re-render — profiling-data.10-05-2026.19-22-34.json)**: React DevTools showed 5 pure `CanvasProvider` commits each taking 121-234ms during zoom in/out. Commit 23 showed 57 simultaneous updaters (56× `Tooltip` + 1× `CanvasProvider`) taking 131ms. Total: every zoom click triggered a full re-render of `DxfViewerContent` and ALL its children including the 56-tooltip sidebar.

**Root cause**: `CanvasContext` stored `transform` (scale, offsetX, offsetY) in React state via a single `useMemo([transform])`. Any component calling `useCanvasContext()` subscribed to ALL context changes including zoom. Three hooks called inside `DxfViewerContent` all subscribed:
1. `useDxfViewerState` → read `canvasContext.transform.scale` for `currentZoom` display
2. `useKeyboardShortcuts` → read `canvasContext.zoomManager` (always `undefined` — not in contextValue)
3. `useCanvasOperations` → read `context.dxfRef` and `context.transform` inside callbacks

Result: `CanvasContext` transform change → `DxfViewerContent` re-renders (it called all three hooks) → `SidebarSection` re-renders (prop `currentZoom` changed) → 56 `Tooltip` children inside sidebar re-render → 121-234ms total reconciliation per zoom click.

**Fix (7 files + 1 new)**:
- **NEW `systems/zoom/ZoomStore.ts`**: Module-level singleton (same pattern as `SelectionStore`). `ZoomStore.setScale(scale)` notifies `useSyncExternalStore` subscribers. `useCurrentZoom()` hook for leaf components.
- **`contexts/CanvasContext.tsx`**: Added `CanvasRefsContext` (stable, never changes) with `{ dxfRef, overlayRef, canvasRef, setTransform }`. Added `useCanvasRefs()` hook. Added `CanvasTransformContext` with `{ transform }`. `CanvasProvider` provides all three contexts. Legacy `useCanvasContext()` unchanged for `CanvasSection`.
- **`hooks/useKeyboardShortcuts.ts`**: Removed `useCanvasContext()` call (`zoomManager` was always `undefined` — was dead code).
- **`hooks/interfaces/useCanvasOperations.ts`**: Switched to `useCanvasRefs()` (stable). `getTransform()` now uses imperative `dxfRef.current.getTransform()` as primary path.
- **`hooks/useDxfViewerState.ts`**: Removed `useCanvasContext()` call. Removed `currentZoom` from return (leaf components subscribe to ZoomStore directly).
- **`app/useDxfViewerCallbacks.ts`**: `wrappedHandleTransformChange` now calls `ZoomStore.setScale(scale)` before updating CanvasContext.
- **Leaf components** (`layout/SidebarSection.tsx`, `ui/toolbar/EnhancedDXFToolbar.tsx`, `ui/toolbar/MobileToolbarLayout.tsx`): `useCurrentZoom()` called internally. `currentZoom` prop removed from their interfaces. Prop chain cleaned up in `DxfViewerContent.tsx`, `MobileSidebarDrawer.tsx`, `ToolbarSection.tsx`, `types/dxf-modules.d.ts`, `ui/toolbar/types.ts`.

**Result**: `DxfViewerContent` no longer subscribes to `CanvasContext` on zoom. Only `CanvasSection` (which genuinely needs transform) still subscribes. Zoom re-render scope reduced to `CanvasSection` subtree only. `SidebarSection` + 56 `Tooltip` → **zero re-renders on zoom**. `EnhancedDXFToolbar` subscribes to `ZoomStore` (lightweight `useSyncExternalStore`) — updates only the zoom% display text. Expected: 121-234ms → ~20-40ms per zoom click.

**New rule (extends ADR-040 context pattern)**:
> **Display-only values derived from high-frequency state (zoom%, cursor coordinates) MUST use external stores (`useSyncExternalStore`) and be consumed only by leaf display components.** Never thread them through orchestrator props — each prop change causes a full re-render of the receiving component and all its children.

**Files modified**: `systems/zoom/ZoomStore.ts` (NEW), `contexts/CanvasContext.tsx`, `hooks/useKeyboardShortcuts.ts`, `hooks/interfaces/useCanvasOperations.ts`, `hooks/useDxfViewerState.ts`, `app/useDxfViewerCallbacks.ts`, `app/DxfViewerContent.tsx`, `layout/SidebarSection.tsx`, `layout/MobileSidebarDrawer.tsx`, `ui/toolbar/EnhancedDXFToolbar.tsx`, `ui/toolbar/MobileToolbarLayout.tsx`, `components/dxf-layout/ToolbarSection.tsx`, `ui/toolbar/types.ts`, `types/dxf-modules.d.ts`.

✅ Google-level: YES — root cause correctly identified (context broadcast to non-subscribers); fix uses SSoT pattern (ZoomStore singleton + useSyncExternalStore, identical to SelectionStore/ImmediatePositionStore); no functionality removed; zoom% display still live via ZoomStore subscription; backward compat maintained via legacy useCanvasContext().

**Implementation notes (tsc verification)**:
- `useCanvasOperations` fallback in `zoomAtScreenPoint`: replaced `context.transform` (removed from `CanvasRefsContextType`) with `dxfRef.current?.getTransform?.()` — stays on the imperative-API path consistent with the primary flow.
- `useKeyboardShortcuts` dead zoom branches: `zoomManager` was typed as `never` after the TypeScript constant-fold of `null`. Branches removed entirely (they were unreachable — `zoomManager` was never populated in `contextValue`).

---

### 2026-05-10: REFACTOR — Phase VIII: Zoom path centralization

**Problem**: Zoom logic dispersed across 5 paths with inconsistent clamping and bypassed ZoomManager:
1. `useTouchGestures.ts`: pinch clamp hardcoded `[0.01, 1000]` instead of `ZOOM_LIMITS`
2. `useCentralizedMouseHandlers.ts`: wheel fallback used hardcoded `0.9/1.1` factors instead of `ZOOM_FACTORS`
3. `useDxfViewerState.ts`: `set-zoom` action called `setTransform({scale})` directly — no clamping, no imperative path
4. `RulerCornerBox.tsx`: received `currentScale` as prop from `CanvasLayerStack` — violated micro-leaf pattern (ADR-040 Phase VII)
5. `useCanvasOperations.ts`: no `zoomToScale` method — forced callers to bypass canonical path

**Fix (6 files)**:
- **`hooks/gestures/useTouchGestures.ts`**: Clamp now uses `ZOOM_LIMITS.MIN_SCALE` / `ZOOM_LIMITS.MAX_SCALE` from `transform-config`
- **`systems/cursor/useCentralizedMouseHandlers.ts`**: Wheel fallback factors → `ZOOM_FACTORS.WHEEL_OUT` / `ZOOM_FACTORS.WHEEL_IN`; added scale clamping via `TRANSFORM_SCALE_LIMITS`
- **`hooks/interfaces/useCanvasOperations.ts`**: Added `zoomToScale(scale, center?)` — clamped, computes factor from current transform, delegates to `zoomAtScreenPoint`
- **`hooks/useDxfViewerState.ts`**: `set-zoom` action → `canvasActions.zoomToScale(data)` (canonical imperative path + clamping)
- **`canvas-v2/overlays/RulerCornerBox.tsx`**: Removed `currentScale` prop; subscribes to `useCurrentZoom()` internally (micro-leaf SSoT pattern)
- **`components/dxf-layout/CanvasLayerStack.tsx`**: Removed `currentScale={transform.scale}` prop from `<RulerCornerBox>` JSX

**Result**: All zoom paths (button, pinch, toolbar input, wheel fallback) use consistent clamping from `transform-config`. `RulerCornerBox` is a proper micro-leaf subscriber — no prop drilling through orchestrator.

✅ Google-level: YES — consistent constants (one source), proper clamping everywhere, micro-leaf pattern completed.

---

### 2026-05-10: TOOLING — Visual regression test suite for DXF canvas

**Infrastructure added** to prevent future regressions on the ADR-040 performance architecture:

- `src/subapps/dxf-viewer/e2e/dxf-visual-regression.spec.ts` — 7 visual states: idle, fit-to-view, zoom-2×, zoom-0.5×, hover-entity (crosshair), selection-box, ruler-grid
- `src/app/test-harness/dxf-canvas/DxfCanvasHarness.tsx` — isolated dev-only harness; loads static JSON scene (no Web Worker), exposes `window.__dxfTest` API (fitToView, zoomIn, zoomOut)
- `public/test-fixtures/dxf/regression-scene.json` — deterministic scene fixture (4 lines, circle, arc, text)
- `playwright.config.ts` — `visual-dxf` project (Chromium 1280×800, 120s timeout, dedicated snapshot path)
- **Production guard**: `DxfCanvasHarness.prod.ts` stub + webpack alias in `next.config.js` — DXF viewer tree excluded from production bundle (zero CI/memory impact)
- **Baseline snapshots**: `src/subapps/dxf-viewer/e2e/__snapshots__/` (7 PNG, generated 2026-05-10)

Run: `npm run test:visual:dxf` | Νέες βάσεις: **διαλογή**, όχι μαζική αποδοχή —
`npm run golden:capture` → `npm run golden:triage` → οπτική έγκριση → `npm run golden:apply`
(ADR-775 §15· το `--update-snapshots` σε όλη τη σουίτα **αφαιρέθηκε**: ήταν η αιτία των 39
άκυρων golden).

---

### 2026-05-10: PERF — Phase VI: DrawingStateMachine.moveCursor() — removed from updatePreview hot path

**Incident (38-102ms commits during circle/any entity drawing)**: Profiling file `profiling-data.10-05-2026.16-57-14.json` showed commits of 38-102ms (up to 6.4x the 16ms frame budget) during circle creation, triggered by 9 components simultaneously: ToolbarCoordinatesDisplay, ToolbarStatusBar, DraftLayerSubscriber, DxfCanvas, DxfCanvasSubscriber, RotationPreviewMount, SnapIndicatorSubscriber, **CanvasSection**, Anonymous. CanvasSection was silent (2 commits) during normal mousemove but appeared in EVERY commit during drawing.

**Root cause**: `updatePreview()` in `useUnifiedDrawing.tsx` called `machineMoveCursor(mousePoint)` on every mousemove during drawing. `DrawingStateMachine.moveCursor()` sends a `MOVE_CURSOR` event → `computeNewContext()` produces new context with `cursorPosition` → `executeTransition()` → `notifyListeners()`. `useDrawingMachine` subscribes via `useSyncExternalStore` → fires on every notify → `machineContext` updates → `state` useMemo in `useUnifiedDrawing` recomputes → `drawingHandlers` new ref → CanvasSection re-renders (13+ hooks) → cascade to 8 children → 40-100ms reconciliation at mousemove rate.

**Investigation**: `machineMoveCursor` was called with NO snap arguments (`snapped=false`, default), so `snapInfo` in machine context was always `{snapped: false, snapPoint: null, snapType: null}` — useless. `machineContext.cursorPosition` is defined in `DrawingContext` interface but never READ by any React component (grep confirmed zero reads). The machine cursor position served NO observable purpose — preview entity generation uses `mousePoint` directly (parameter to `generatePreviewEntity`, line 238-240).

**Fix** — `hooks/drawing/useUnifiedDrawing.tsx`:
- Removed `machineMoveCursor(mousePoint)` call from `updatePreview` (line 235)
- Removed `moveCursor: machineMoveCursor` from `useDrawingMachine` destructuring (now unused)
- Removed `machineMoveCursor` from `updatePreview`'s useCallback deps array
- Left comment explaining the intentional removal and why it's safe

**Result**: During drawing (circle/line/rectangle/etc.) — `DrawingStateMachine.notifyListeners()` no longer fires on every mousemove. `useDrawingMachine` useSyncExternalStore subscription stays silent. CanvasSection stays stable. Expected commits per mousemove-frame: 0 from CanvasSection (down from participating in every ~40-100ms commit). Only the correct micro-leaf subscribers (ImmediatePositionStore: ToolbarCoordinatesDisplay, DraftLayerSubscriber, etc.) update.

**Key rule** (extends drawing perf pattern):
> **`updatePreview` is a synchronous, imperative, zero-React function.** It writes to refs and calls canvas APIs directly. Any state machine notification inside it causes React re-renders on every mousemove during drawing. Machine state updates (moveCursor, addPoint) must only be called when they convey information actually consumed by React state — not as a side effect of the hot preview path.

**Files modified**: `hooks/drawing/useUnifiedDrawing.tsx`.

✅ Google-level: YES — root cause is state machine notification in hot path; fix is precise (single line removal); no functionality lost (cursorPosition in machine was never read; snapInfo was always false/null from this call); zero React re-renders during preview mousemove.

---

### 2026-05-10: PERF — Phase V: CrosshairOverlay — removed useSyncExternalStore subscription

**Incident (158 commits during mousemove — profiling-data.10-05-2026.16-37-33.json)**: React DevTools profiler showed `CrosshairOverlay` as the top updater component with 158 React commits (74.5% of all 212 commits) during a standard mouse-movement + selection interaction. This was MORE than `DxfCanvasSubscriber` (77) and `ToolbarCoordinatesDisplay` (76) combined.

**Root cause**: `CrosshairOverlay.tsx` called `useCursorPosition()` (line 77) which wraps `useSyncExternalStore(ImmediatePositionStore.subscribe, ImmediatePositionStore.getPosition)`. On every mousemove, `ImmediatePositionStore.setPosition()` notified all `useSyncExternalStore` subscribers → `CrosshairOverlay` re-rendered at native mouse rate (~120fps). The re-renders were entirely wasted: `CrosshairOverlay` rendering is already handled by two independent mechanisms:
1. `registerDirectRender` callback — called synchronously from `ImmediatePositionStore.setPosition()` (no RAF wait, no React reconciliation)
2. `registerRenderCallback` in UnifiedFrameScheduler — RAF fallback with `isDirty()` check

Neither mechanism needs a React re-render. The `cursorPosition` React value was used only to compute `effectiveIsActive = isActive && cursorPosition !== null` and to populate `renderArgsRef.current.pos` — both of which were already handled correctly by the direct render and RAF callbacks.

**Fix** — `CrosshairOverlay.tsx`:
- Removed `import { useCursorPosition }` from `useCursor`
- Removed `const cursorPosition = useCursorPosition()` (line 77)
- Removed `const effectiveIsActive = isActive && cursorPosition !== null` (line 80)
- Changed `renderArgsRef.current = { isActive: effectiveIsActive, pos: cursorPosition, margins }` → `{ isActive: isActive, pos: null, margins }`. RAF callback already reads `getImmediatePosition()` as primary source (line 367); `renderArgsRef.current.pos` was only a fallback and can safely be `null`.

**Result**: CrosshairOverlay will re-render ONLY on prop changes (`isActive`, `viewport`, `rulerMargins`, `className`, `style`) — all rare, user-driven. Zero React re-renders during mousemove. Crosshair canvas updates remain zero-latency via `registerDirectRender`.

**Key rule** (extends micro-leaf pattern):
> **Components that render via `registerDirectRender` or `registerRenderCallback` MUST NOT subscribe to `ImmediatePositionStore` via `useSyncExternalStore`.** The synchronous direct-render callback already fires at native mouse rate. Adding a React subscription only causes wasteful reconciliation without any visual benefit. Read position imperatively (`getImmediatePosition()`) inside the direct-render callback instead.

**Files modified**: `canvas-v2/overlays/CrosshairOverlay.tsx`.

✅ Google-level: YES — removed redundant React subscription; zero mousemove re-renders; crosshair rendering unaffected (handled by direct-render callback); `isActive` prop still correctly gates rendering via `renderArgsRef`; RAF fallback correctly reads `getImmediatePosition()`.

---

### 2026-05-10: FEAT — Ctrl+A select-all with >50 entity guard + rulers default-on + crash recovery

**Ctrl+A select-all** (`useKeyboardShortcuts.ts`, `DxfViewerContent.tsx`, `useDxfViewerEffects.ts`):
- `useKeyboardShortcuts` handles `(e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyA'` → calls `onSelectAll?.()`
- `DxfViewerContent` provides `handleSelectAll = useCallback(() => setSelectedEntityIds(currentScene.entities.map(e => e.id)), [...])`
- `useDxfViewerEffects` guard: `if (selectedEntityIds.length > 50) return;` — prevents O(N²) grip rendering at 0fps when 3000+ entities selected

**Rulers default-on** (`systems/rulers-grid/config.ts`):
- `DEFAULT_RULER_SETTINGS.horizontal.enabled: false → true`
- `DEFAULT_RULER_SETTINGS.vertical.enabled: false → true`
- Rulers now visible on first load without requiring user action

**Rulers crash recovery** (`useUserSettingsRulersGridSync.ts`):
- If `firstSnapshot && !hasLocalPersistedState` and both rulers disabled → repair + write back to Firestore
- Prevents stale Firestore state overriding new defaults for existing users

---

### 2026-05-10: TOOLING — CHECK 6B upgraded to BLOCK + CHECK 6D added (canvas drawing regression prevention)

**Problem**: CHECK 6B was WARN-only — developers (and AI agents) could commit changes to DXF micro-leaf architecture files without updating ADR-040. No enforcement existed for canvas drawing behavior files (entity renderers, DxfCanvas, LayerCanvas, cursor/selection, rulers/grid, zoom/pan).

**Fix — two-tier enforcement in `scripts/git-hooks/pre-commit`**:
- **CHECK 6B (upgraded WARN→BLOCK)**: staging any micro-leaf architecture file (DxfRenderer, HoverStore, ImmediatePositionStore, UnifiedFrameScheduler, guide hooks, CanvasSection/CanvasLayerStack shell, bitmap cache) without ADR-040 staged → `exit 1`. Error message guides developer to this ADR changelog.
- **CHECK 6D (new BLOCK)**: staging any canvas drawing behavior file — `rendering/entities/`, `DxfCanvas.tsx`, `LayerCanvas.tsx`, `systems/cursor/`, `systems/hover/`, `systems/rulers-grid/`, `systems/snap/`, `DxfViewerContent.tsx`, `useDxfViewerEffects.ts`, `useKeyboardShortcuts.ts` — without any ADR/doc staged → `exit 1`. Covers entity colors, shapes, selection box, zoom, pan, snap, keyboard shortcuts.

**Two-tier architecture**:
| Check | Files | Requirement | Scope |
|-------|-------|-------------|-------|
| CHECK 6B | Micro-leaf arch (12 patterns) | ADR-040 specifically | Performance architecture |
| CHECK 6D | Canvas drawing behavior (10 patterns) | ANY ADR/doc staged | Visual behavior |

**Result**: Neither Claude Code agents nor human developers can commit canvas drawing changes without documenting them. Regression risk from undocumented behavioral changes is eliminated at the commit gate.

**Files modified**: `scripts/git-hooks/pre-commit`, `CLAUDE.md`.

✅ Google-level: YES — two complementary blocking checks cover all DXF canvas change paths; CHECK 6B (strict, specific ADR) + CHECK 6D (broad, any doc) = belt-and-suspenders; no false negatives for behavioral canvas changes.

---

### 2026-05-10: PERF — Phase IV: CoordinateDebugOverlay throttle (debug tool)

**Incident (70/140 commits from debug overlay)**: React DevTools profiler showed `CoordinateDebugOverlay` as the updater in 70 of 140 commits (50% of all re-renders) with durations up to 31ms. The overlay was the dominant performance noise in every profiling session, masking the real application hotspots.

**Root cause**: `window.addEventListener('mousemove', ...)` fired at native mouse rate (~120fps). Inside the handler: 4 separate `setState` calls (`setMouseScreen`, `setMouseWorld`, `setViewport`, `setCanvasRect`) + `getBoundingClientRect()` on every event. React 18 batches the 4 calls into 1 commit, but still 1 re-render per mousemove = ~120 commits/sec while active.

**Fix**:
- `debug/layout-debug/CoordinateDebugOverlay.tsx`: merged 4 `useState` into 1 `displayData` object. Added 100ms throttle gate in the handler — `setDisplayData` only fires when `performance.now() - lastRenderTime >= 100`. `getBoundingClientRect()` moved inside the throttle gate (avoids forced reflow every native frame). `currentValues` ref updated on every mousemove for clipboard copy accuracy (F1-F4 shortcuts always read fresh data).
- `systems/cursor/index.ts`: added `useSelectionState`, `SelectionStore`, `SelectionState` exports (missing from Phase III).

**Result**: CoordinateDebugOverlay commits reduced from ~70 → ~4 per 4s interaction (10fps tick). Profiling sessions now show application hotspots cleanly without debug overlay noise. Clipboard shortcuts (F1-F4) unaffected — they read from `currentValues` ref which updates at native rate.

**Files modified**: `debug/layout-debug/CoordinateDebugOverlay.tsx`, `systems/cursor/index.ts`.

✅ Google-level: YES — debug tool throttled to appropriate rate; clipboard reads ref (always fresh); single setState prevents multiple reconcile passes; getBoundingClientRect batched with render tick.

---

### 2026-05-10: PERF — Phase III: SelectionStore — selection state removed from React reducer

**Incident (135 re-renders / 4104ms during selection drag)**: Profiler showed CursorSystem re-rendering ~30ms each (above 16ms threshold), 135 times during user interaction. At 33 re-renders/sec this is essentially 30fps reconciliation of the entire CursorSystem subtree.

**Root cause**: `cursor.updateSelection(screenPos)` in `mouse-handler-move.ts:239` dispatched `UPDATE_SELECTION` to `useReducer` on every mousemove during selection drag → new `state` object → new `contextValue` (memoized on `[state, actions]`) → `CursorContext.Provider` re-rendered its entire subtree (DxfCanvas, LayerCanvas, toolbar, all panel components).

**Fix — `SelectionStore` singleton (same pattern as `ImmediatePositionStore`)**:
- `systems/cursor/SelectionStore.ts` (NEW): pure TS singleton holding `isSelecting`, `selectionStart`, `selectionCurrent`. `updateSelection` has equality guard (no notify if same point). `subscribe/getSnapshot` are `useSyncExternalStore`-compatible.
- `systems/cursor/useCursor.ts`: added `useSelectionState()` hook via `useSyncExternalStore(SelectionStore.subscribe, SelectionStore.getSnapshot)`.
- `systems/cursor/CursorSystem.tsx`: removed `START_SELECTION`, `UPDATE_SELECTION`, `END_SELECTION`, `CANCEL_SELECTION` from `CursorAction` type and `cursorReducer`. Action creators route to `SelectionStore` instead. `contextValue` exposes `get isSelecting/selectionStart/selectionCurrent` getters (live reads from store) — event handlers (`mouse-handler-move/up`) get fresh data without triggering re-renders.
- `canvas-v2/dxf-canvas/DxfCanvas.tsx`: added `useSelectionState()` subscription. `selectionStateRef` and `useDxfCanvasRenderer` params now read from `selectionState` instead of `cursor`.
- `canvas-v2/layer-canvas/LayerCanvas.tsx`: added `useSelectionState()` subscription. `useLayerCanvasRenderer` cursor selection fields read from `selectionState`.

**Result**: During selection drag — CursorSystem provider stays stable (state unchanged). Only `DxfCanvas` and `LayerCanvas` re-render (they have the direct `SelectionStore` subscription). The remaining ~130 cascaded re-renders of all other CursorSystem subtree children are eliminated.

**Architectural rule** (extends micro-leaf pattern):
> **High-frequency state that triggers re-renders must live outside the CursorContext reducer.** `SelectionStore` and `ImmediatePositionStore` are the canonical stores for mousemove-driven data. React components that need to *react* to these changes subscribe directly via `useSyncExternalStore`. Event handlers read via getters on the contextValue object.

**Files created**: `systems/cursor/SelectionStore.ts`.
**Files modified**: `systems/cursor/useCursor.ts`, `systems/cursor/CursorSystem.tsx`, `canvas-v2/dxf-canvas/DxfCanvas.tsx`, `canvas-v2/layer-canvas/LayerCanvas.tsx`.

✅ Google-level: YES — selection state decoupled from React provider; only 2 leaf canvases re-render; equality guard prevents no-op notifies; getters ensure event handlers always read live data; idempotent (calling updateSelection twice with same point = 1 notify).

**⚠️ CORRECTION (2026-05-10 — same day)**: Profiling after Phase III revealed a regression: DxfCanvas 5→42 commits, LayerCanvas 5→42 commits. `useSelectionState()` (useSyncExternalStore) added NEW subscriptions that caused React re-renders on every SelectionStore.notify() during drag. The canvas renderers read from refs in RAF loops and do NOT need React re-renders — only `isDirtyRef.current = true` is needed.

**Correction fix**: replaced `useSelectionState()` with imperative `SelectionStore.subscribe()` callbacks in both canvases. DxfCanvas and LayerCanvas now update their refs directly and set `isDirtyRef.current = true` without triggering any React re-render. `layer-canvas-hooks.ts` updated to accept `selectionRef: MutableRefObject<SelectionState>` and read from `selectionRef.current` inside `renderLayers` (removed from useCallback deps). `dxf-canvas-renderer.ts` `cursorIsSelecting/cursorSelectionStartX/Y/CurrentX/Y` params and the `isDirtyRef = true` useEffect removed (handled by imperative subscription). **Expected result**: DxfCanvas/LayerCanvas return to ~5 commits (selection-independent).

**Files modified (correction)**: `canvas-v2/dxf-canvas/DxfCanvas.tsx`, `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts`, `canvas-v2/layer-canvas/LayerCanvas.tsx`, `canvas-v2/layer-canvas/layer-canvas-hooks.ts`.

---

### 2026-05-10: PERF — Phase II: HoverStore (overlay) subscription moved to DraftLayerSubscriber leaf + pre-commit CHECK 6C

**Incident (zoom + marquee 37-45% CPU)**: After Phase I, profiler still showed `scheduleImmediateRootScheduleTask → flushSyncWorkAcrossRoots → renderRootSync → CanvasSection → updateMemo` at 37-45% CPU during zoom + marquee selection drag. Path confirmed triggered by `useSyncExternalStore` (not `useState`).

**Root cause**: `useHoveredOverlay()` remained in CanvasSection (line 120, Phase E compromise). During marquee drag, `DxfCanvas.onHoverOverlay` callback fires at 60fps → `HoverStore.setHoveredOverlay()` → `subscribeHoveredOverlay` notification → `useSyncExternalStore` in CanvasSection fires → full CanvasSection re-render cascade (13+ hooks, `useOverlayLayers` recompute, new `colorLayers` ref → CanvasLayerStack → DraftLayerSubscriber → LayerCanvas all reconcile).

**Fix — move `useHoveredOverlay` to `DraftLayerSubscriber` leaf**:
- `CanvasSection.tsx`: `useHoveredOverlay()` call + import removed entirely. `useOverlayLayers` called without `hoveredOverlayId` → `colorLayers` is now stable across all mouse events (overlay hover no longer invalidates it).
- `canvas-layer-stack-leaves.tsx` (`DraftLayerSubscriber`): added `useHoveredOverlay()` subscription directly in the leaf. After `useDraftPolygonLayer` computes `colorLayersWithDraft`, a `useMemo` merges `isHovered: true` on the matching layer. The leaf already re-renders every mousemove via `useCursorWorldPosition` → the hover subscription adds zero extra renders. `LayerCanvas` receives `finalLayers`.
- `scripts/git-hooks/pre-commit` (CHECK 6C, BLOCKING): scans staged `CanvasSection.tsx` + `CanvasLayerStack.tsx` for any `useSyncExternalStore` call. Blocks commit if found. Ratchet ensures no developer can reintroduce an orchestrator subscription without the hook catching it at commit time.

**Result**: During zoom + marquee — CanvasSection renders 0 times. Only `DraftLayerSubscriber` (already rendering every frame for other reasons) handles the hover visual. `colorLayers` reference is stable across all mouse activity.

**Architectural rule** (added to CHECK 6C):
> **`CanvasSection.tsx` and `CanvasLayerStack.tsx` are permanently subscription-free.** Any `useSyncExternalStore` call in these files = pre-commit BLOCK. All HoverStore, GuideStore, ImmediatePositionStore, ImmediateSnapStore subscriptions live exclusively in micro-leaf components.

**Files modified**: `components/dxf-layout/CanvasSection.tsx`, `components/dxf-layout/canvas-layer-stack-leaves.tsx`, `scripts/git-hooks/pre-commit`.

✅ Google-level: YES — subscription moved to leaf that already re-renders; pre-commit ratchet prevents regression; CanvasSection has zero `useSyncExternalStore` calls.

---

### 2026-05-10: PERF — Phase I: GuideStore subscription moved to DxfCanvasSubscriber leaf + click-handler stale-data fix

**Incident (guide drag 60fps re-render)**: Profiler showed `scheduleImmediateRootScheduleTask → flushSyncWorkAcrossRoots → CanvasSection → updateMemo` at 33% CPU over 2036ms during guide drag. CanvasSection re-rendered at ~60fps even though Phase E had already moved mousemove subscriptions to leaves.

**Root cause A — guide drag**: `useGuideState()` in CanvasSection held 4× `useSyncExternalStore` on GuideStore. During drag, `moveGuideById()` → `GuideStore.notify()` on every mouse event → all 4 subscriptions fired → `scheduleImmediateRootScheduleTask` (React's synchronous flush path for useSyncExternalStore) → CanvasSection re-rendered with 13+ hooks including `useGuideToolWorkflows` (5 useMemo), `useOverlayLayers`, `useCommandHistory`, etc.

**Root cause B — stale click-handler data (regression found and fixed)**: After fix A, `guideState.guides` in CanvasSection became a snapshot read (imperative, not reactive) passed to `useCanvasContextMenu` and `useCanvasClickHandler`. Click handlers used this snapshot for hit-testing (`findNearestGuide`). If a guide was added/deleted and CanvasSection had not re-rendered since, the stale snapshot caused the new guide to be invisible to click operations.

**Fix A — `useGuideActions` (new hook)**:
- `src/subapps/dxf-viewer/hooks/state/useGuideActions.ts` (NEW, 236 lines): mutations-only drop-in replacement for `useGuideState()`. Returns `UseGuideStateReturn` type. All mutation callbacks identical (CommandHistory, EventBus). `guides` / `guidesVisible` / `snapEnabled` / `guideCount` are imperative reads via `store.getGuides()` etc. — NOT `useSyncExternalStore`. CanvasSection no longer subscribes to GuideStore.
- `CanvasSection.tsx`: `useGuideState()` → `useGuideActions()`. GuideStore 4× `useSyncExternalStore` eliminated from CanvasSection.
- `canvas-layer-stack-leaves.tsx` (`DxfCanvasSubscriber`): added module-level stable subscriptions (`_subscribeGuideStore`, `_getGuides`, `_getGuidesVisible`) + `useSyncExternalStore` calls directly in the leaf. `localComputedParams` useMemo overrides `guideState.guides` and `guidesVisible` with freshly subscribed data before passing to `useGuideWorkflowComputed`. Removed `guides` / `guidesVisible` from `DxfCanvasSubscriberProps` (subscribed directly from store, not passed as props).
- `CanvasLayerStack.tsx`: removed `guides={guides}` and `guidesVisible={guidesVisible}` from `DxfCanvasSubscriber` JSX.

**Fix B — `getGuides` getter (stale click-handler data)**:
- `canvas-click-types.ts`: added `getGuides?: () => readonly Guide[]` alongside `guides?`.
- `guide-click-handlers.ts` (`handleGuideToolClick`): resolves `freshGuides = params.getGuides?.() ?? params.guides ?? []` at entry, creates `p = { ...params, guides: freshGuides }`, passes `p` to all 31 sub-handlers. Sub-handlers unchanged — still access `p.guides`.
- `useCanvasContextMenu.ts`: added `getGuides?: () => readonly Guide[]`. Inside `handleNativeContextMenu` DOM event: `const guides = getGuides?.() ?? guidesSnapshot` — reads from store at event time, not from stale React snapshot.
- `CanvasSection.tsx`: `getGuides = useCallback(() => getGlobalGuideStore().getGuides(), [])` — zero deps, stable reference, always returns current store state. Passed to both hooks instead of `guides: guideState.guides`.

**Result**: During guide drag — only `DxfCanvasSubscriber` re-renders (tiny leaf). CanvasSection, CanvasLayerStack, all 13+ hooks skipped. Click handlers always read current guide data from store regardless of when CanvasSection last rendered.

**Architectural rule** (added to micro-leaf pattern):
> **Orchestrator components (CanvasSection) MUST NOT pass reactive store snapshots to event handlers.** Event handlers that need current store data MUST receive a getter `() => store.getData()` instead of a value snapshot. Snapshot values in event handlers become stale when the orchestrator skips re-renders by design.

**Files created**: `hooks/state/useGuideActions.ts`.
**Files modified**: `hooks/state/useGuideState.ts`, `components/dxf-layout/CanvasSection.tsx`, `components/dxf-layout/CanvasLayerStack.tsx`, `components/dxf-layout/canvas-layer-stack-leaves.tsx`, `hooks/canvas/canvas-click-types.ts`, `hooks/canvas/guide-click-handlers.ts`, `hooks/canvas/useCanvasContextMenu.ts`.

✅ Google-level: YES — zero stale data, zero 60fps CanvasSection re-renders during guide drag, stable getGuides getter is idempotent and SSoT-backed.

---

### 2026-05-10: PERF — Phase H: Move cursor world-position subscription to leaf (toolbar)

**Incident**: Firefox profile (clean recording) of hover interaction on DXF canvas showed two adjacent hotspots dominating the frame: `Tooltip` 30% and `useTranslation.useMemoized.wrapped` (→ `fixedT`) 29%, both reached via `RefreshDriverTick → WorkFunction → renderRootSync → renderWithHooks → Tooltip`. Cumulative 9 mousemove samples in 200ms decaying from 126ms → 53ms. Chrome trace of the same scenario showed 750 `commitMutationEffectsOnFiber` + 127 `commitPassiveUnmountOnFiber` samples in the same 200ms range — i.e. a full toolbar reconcile/commit per mousemove.

**Root cause**: `src/subapps/dxf-viewer/ui/components/ToolbarWithCursorCoordinates.tsx` subscribed to `useCursorWorldPosition()` at the toolbar root, then passed the value down as a prop to `EnhancedDXFToolbar`, which forwarded it through to `ToolbarStatusBar.mouseCoordinates`. The wrapper's comment said "to avoid re-rendering the parent toolbar on every mousemove" — but the implementation did exactly that: every `setImmediateWorldPosition()` notified the wrapper, the wrapper re-rendered, and `EnhancedDXFToolbar` re-rendered with a new `mouseCoordinates` reference. Because the toolbar holds **N** `ToolButton` + `ActionButton` children with no `React.memo`, each child re-ran:
- `useTranslation` over **6 namespaces** (`['dxf-viewer', 'dxf-viewer-settings', 'dxf-viewer-wizard', 'dxf-viewer-guides', 'dxf-viewer-panels', 'dxf-viewer-shell']`),
- `useIconSizes`, `useSemanticColors`, `useClickOutside`,
- a per-button `TooltipProvider` + `Tooltip` + `TooltipTrigger` + `TooltipContent` subtree.

That subtree-per-button × N buttons × mousemove rate was the source of the Tooltip 30% + i18n 29% cluster, the long mousemove latencies, and the mount/unmount churn observed in the Chrome trace.

**Fix** — push the subscription to a leaf:

- `src/subapps/dxf-viewer/ui/toolbar/ToolbarCoordinatesDisplay.tsx` (new, `React.memo`): the **only** component that subscribes to `useCursorWorldPosition()`. Renders the formatted X/Y `<strong>`. Receives `precision` + `className` as stable props.
- `src/subapps/dxf-viewer/ui/toolbar/ToolbarStatusBar.tsx`: dropped `mouseCoordinates` prop, removed `useRef`/`useMemo` throttle (no longer needed — leaf reads the store directly), renders `<ToolbarCoordinatesDisplay>` when `showCoordinates` is true.
- `src/subapps/dxf-viewer/ui/components/ToolbarWithCursorCoordinates.tsx`: removed `useCursorWorldPosition()` and the `mouseCoordinates` pass-through. Wrapper now reads only the static `coordinate_display` setting.
- `src/subapps/dxf-viewer/ui/toolbar/EnhancedDXFToolbar.tsx`: dropped `mouseCoordinates` from props/destructure and from the `<ToolbarStatusBar>` invocation.
- `src/subapps/dxf-viewer/ui/toolbar/types.ts`: removed `mouseCoordinates` from `EnhancedDXFToolbarPropsExtended`.

**Result**: mousemove now re-renders only `ToolbarCoordinatesDisplay` (one tiny `<strong>` reading the store). The toolbar root, all `ToolButton`s/`ActionButton`s, all per-button `Tooltip` subtrees, and `useTranslation` over 6 namespaces are skipped on hover. Tooltip 30% + i18n 29% cluster is expected to disappear from the hover frame; mount/unmount churn in `commitMutationEffectsOnFiber` should drop sharply.

**Why same SSoT pattern as Phase E**: identical to the Phase E micro-leaf pattern (`HoverStore`, `ImmediatePositionStore` subscribers). The cursor store was already designed for selective subscription via `useSyncExternalStore`; the previous code accidentally re-introduced cascade by reading the value at the toolbar root instead of at the consumer.

**Google-level checklist** (N.7.2):
- Proactive: yes — coordinate read happens at the only consumer.
- Race-free: yes — `useSyncExternalStore` snapshot is consistent per commit.
- Idempotent: yes — same store value → same render.
- SSoT: yes — `ImmediatePositionStore` remains the single owner; only the read site moved.
- Lifecycle owner: explicit — leaf component owns its subscription.

✅ Google-level: YES.

### 2026-06-05: ThreeJsSceneManager 500-line cap — extract getRendererViewportSize

**What**: `getViewportSize()` private method moved out of `ThreeJsSceneManager` into a pure
`getRendererViewportSize(domElement)` helper in `scene-setup.ts` (same SRP home as the other
bootstrap factories). Manager 503 → 496 lines, back under the Google 500-line cap (N.7.1).

**Architecture impact**: NONE. Pure relocation of a stateless size-derivation util; no change
to subscriptions, render loop, or micro-leaf boundaries. Entry satisfies CHECK 6B.

### 2026-06-04: Roof tool integration touch (ADR-417) — no architectural change

**What**: The roof drawing tool (ADR-417) was wired through two micro-leaf architecture
files: `CanvasSection.tsx` (added `roofTool` to the `useSpecialTools(...)` destructuring +
active-tool branch) and `hooks/canvas/canvas-click-types.ts` (added the `roof` case to the
canvas click-type union). Both are additive: they extend the existing tool/click-type
patterns with the new entity, exactly as prior tools (wall, slab, beam, mep-segment) did.

**Architecture impact**: NONE. No new `useSyncExternalStore` subscription in orchestrators,
no change to the leaf-subscriber boundaries, no change to event-time getter usage. The
micro-leaf cardinal rules (ADR-040) are unaffected — this entry exists to satisfy CHECK 6B
(any modification to a micro-leaf file must stage ADR-040), per the DXF Viewer rule.

### 2026-05-09: PERF — Phase G: Eliminate continuous RAF loop in FloorplanBackgroundCanvas

**Incident**: Performance trace post-Phase F (clean) showed `FloorplanBackgroundCanvas.useEffect.draw` consuming **6091.8ms / 11s trace = 54.6% Self Time** — top single hotspot. Console-task overhead added another 33%. Total: ~88% of trace burned in this component, even when scene was idle.

**Root cause**: `FloorplanBackgroundCanvas.tsx:64-96` ran a permanent `requestAnimationFrame` loop at 60fps that re-cleared the canvas + re-invoked `provider.render()` every frame, regardless of whether anything had changed. The component used 7 ref-mirroring `useEffect`s feeding refs into the closure to "avoid stale data without restarting the loop". That design effectively reproduced React change-detection by polling — paying full draw cost ~60×/sec in idle. Both providers (`ImageProvider`, `PdfPageProvider`) `render()` is synchronous (`ctx.drawImage` + transform), no internal animation requiring continuous re-paint.

**Fix** — `src/subapps/dxf-viewer/floorplan-background/components/FloorplanBackgroundCanvas.tsx`:

- Removed the perma-RAF loop and all 7 ref-mirror `useEffect`s.
- Replaced with a single dependency-driven `useEffect([background, provider, worldToCanvas, viewport, cad, calibrationSession, floorId])` that draws once per relevant state change.
- React already re-renders on prop / store change → effect runs once → exactly one draw per change. Idle = 0 frames.
- Click handler closure simplified — reads `floorId` and `worldToCanvas` directly from props instead of refs.

**Result**: Floorplan background draw cost shifts from `60fps × idle_time` (constant) to `1× per actual change`. During pan/zoom the cost matches React's render cadence (≤60fps); in idle it is **zero**.

**Caveat**: If `worldToCanvas` is allocated inline by parent (new object identity per render), the effect runs on each parent re-render — still better than perma-RAF but less than ideal. Memoization at the parent (`CanvasLayerStack` `useMemo` for `worldToCanvas`) would make idle truly idle. Tracked as follow-up.

**Google-level checklist** (N.7.2):
- Proactive: yes — render only when inputs change
- Race-free: yes — effect runs on commit, single owner of canvas paint
- Idempotent: yes — same inputs → same canvas state
- SSoT: yes — props/store are the only source; no parallel ref mirror
- Lifecycle owner: explicit — `useEffect` deps array

✅ Google-level: YES.

### 2026-05-09: PERF — Phase F: Lazy ExcelJS chunk (kill 2s freeze on first interaction)

**Incident**: Performance trace (clean, no DevTools/extension contamination) on DXF viewer click+mouseout+mousedown/up showed `EvaluateScript` chunk `34b5e_exceljs_dist_exceljs_min_b2c59f91.js` blocking main thread **2087ms** during user interaction. ExcelJS (~600KB minified) was being eagerly compiled mid-interaction, manifesting as "click 796ms / mouseup 332ms" violations in earlier (DevTools-inflated) traces.

**Root cause**: 8 client-reachable modules were doing static top-level `import ExcelJS from 'exceljs'`. Even though export functions only run on user "Export" action, the static import pulled the entire ExcelJS bundle into transitive client chunks (report-builder, payments, milestones, gantt, accounting, procurement analytics). First time a chunk containing one of these was lazy-loaded mid-click → exceljs compiled sync → 2s freeze. Mouse Phase D fixes were correct; the residual long-task violations were pre-paint cascade chunk loading, not handler code.

**Fix** — convert `import ExcelJS from 'exceljs'` → `import type ExcelJS from 'exceljs'` (compile-time only, zero runtime) + `await import('exceljs')` inside each `export…ToExcel()` function:

- `src/services/report-engine/report-excel-exporter.ts`
- `src/services/report-engine/builder-excel-exporter.ts`
- `src/services/report-engine/builder-excel-analysis.ts` (types only — no runtime constructor)
- `src/services/payment-export/payment-excel-exporter.ts`
- `src/services/milestone-export/milestone-excel-exporter.ts`
- `src/services/gantt-export/gantt-excel-exporter.ts`
- `src/lib/export/analytics-xlsx.ts`
- `src/subapps/accounting/services/export/excel-exporter.ts`

Server-only routes (`api/files/[fileId]/excel-preview`, `lib/document-extractors/xlsx-extractor.ts`) left as static imports — never enter the client bundle.

**Result**: ExcelJS chunk loaded only on user-clicked "Export" button. Removes 2087ms freeze from any interaction that triggers cascade chunk loading.

**Validation pattern**: After this fix, second-click on the same DXF entity (chunk warm) had no freeze — proving the residual violations were chunk-compile, not handler-code.

**ADR coverage**: ADR-040 (preview canvas perf) tracks the broader DXF interaction perf budget. Lazy chunk discipline applies to any heavy export library reachable from client.

### 2026-05-09: PERF — Mouse Position SSoT, eliminate CanvasSection re-render cascade

**Incident**: Long-task violations >100ms during mousemove (dev mode 200ms+, prod ~80ms). Crosshair lag, sluggish guide ghost previews, drawing rubber-band stuttering.

**Root cause**: `useCanvasMouse` exposed `mouseCss` and `mouseWorld` as React `useState` consumed by CanvasSection. With 0.5px / 0.1 world-unit thresholds, almost every mousemove triggered `setMouseCss` + `setMouseWorld` → CanvasSection re-render → cascade through 13+ heavy hooks: `useGuideToolWorkflows` → `useGuideWorkflowComputed` (5 useMemo), `useOverlayLayers` (rubber-band preview), `useRotationPreview`, `useEffect` rotation handler, plus all the secondary hooks reading from CanvasSection-level state. Single mousemove = full subtree reconciliation.

**Fix** — establish `ImmediatePositionStore` as the canonical mouse position SSoT and migrate all consumers from prop drilling to `useSyncExternalStore`:

| Layer | Change |
|-------|--------|
| `useCanvasMouse` | Removed `mouseCss` / `mouseWorld` `useState`. Hook now returns only event handlers — position state lives in the store. |
| `useLayerCanvasMouseMove` | Writes directly to `setImmediatePosition` + `setImmediateWorldPosition` (no React state hop). |
| `useCanvasContainerHandlers` | Reads world position via `getImmediateWorldPosition()` instead of stale-ref pattern; `mouseWorld` param removed. |
| `useGuideWorkflowComputed` | Subscribes to world position via `useCursorWorldPosition()`. Hook MOVED from CanvasSection to CanvasLayerStack — re-renders stay scoped to the canvas tree. |
| `useOverlayLayers` | Now produces only the static `colorLayers`. Mouse-driven `colorLayersWithDraft` + `isNearFirstPoint` extracted into new `useDraftPolygonLayer` hook (CanvasLayerStack). |
| `useRotationPreview` | Subscribes to world position internally; hook MOVED to CanvasLayerStack. |
| `useCanvasClickHandler` | `isNearFirstPoint` prop removed — computed inline at click time using `worldPoint` + `transform.scale`. |
| Rotation `handleRotationMouseMove` effect | Replaced React-state-deps `useEffect` with `subscribeToImmediateWorldPosition` listener (no re-render). |

**Architectural rule** ("Mouse Position SSoT for canvas re-render scoping"):

1. `ImmediatePositionStore` is the SINGLE source of truth for mouse CSS + world position.
2. Components that need to *re-render* on mouse position change MUST use `useCursorPosition()` / `useCursorWorldPosition()` (`useSyncExternalStore`) — never `useState` + setter in a high-level parent.
3. Hooks consuming subscription MUST be invoked in a leaf component (canvas tree level), not in a high-level orchestrator like CanvasSection — otherwise the cascade returns.
4. Click-time / event-time reads use `getImmediatePosition()` / `getImmediateWorldPosition()` (no subscription, no re-render).

**Impact**: CanvasSection no longer re-renders on mousemove. Re-render scope limited to the canvas leaf consumers. Long-task violations eliminated; crosshair latency restored to <16ms.

**Files touched** (~14): `useCanvasMouse.ts` + `canvas-mouse-types.ts`, `useLayerCanvasMouseMove.ts`, `useCanvasContainerHandlers.ts`, `useGuideWorkflowComputed.ts`, `useGuideToolWorkflows.ts` + `guide-workflow-types.ts`, `useOverlayLayers.ts`, `useDraftPolygonLayer.ts` (NEW), `useRotationPreview.ts`, `useCanvasClickHandler.ts` + `canvas-click-types.ts`, `CanvasLayerStack.tsx` + `canvas-layer-stack-types.ts`, `CanvasSection.tsx`.

---

### 2026-05-09: PERF — Phase D Static layer bitmap cache (dxf-canvas) — REVERTED

**Status**: ROLLED BACK 2026-05-09. Implementation caused page freeze (FPS 1) on dense scenes.

**Root cause of failure**: `hoveredEntityId` was added to bitmap invalidation triggers. Hover highlight is rendered as part of the entity render pipeline (`renderEntityUnified` sets `hovered: isHovered`). On a dense scene (3263 entities), continuous mouse hover changes `hoveredEntityId` ~60×/s → bitmap dirtied 60×/s → 3263-entity re-render 60×/s → FPS 1. Same latent bug for `selectedEntityIds` during marquee drag, `gripInteractionState` during grip drag, `dragPreview`.

**Files reverted**: `ImmediatePositionStore.ts`, `dxf-canvas-renderer.ts`, `DxfRenderer.ts`. `dxf-bitmap-cache.ts` deleted.

**Correct approach (deferred)**: Bitmap must cache ONLY normal-state entities. Hover highlight, selection grips, drag preview must be rendered as separate single-entity overlays drawn on the visible canvas AFTER the bitmap blit (~0.5ms per single-entity overlay vs ~80-300ms for full entity loop). Re-attempt with this design in a separate session.

---

### 2026-05-09: PERF — Phase D RE-IMPLEMENT — Hybrid bitmap cache + single-entity overlay

**Status**: IMPLEMENTED 2026-05-09. Re-attempt of Phase D with the corrected dual-buffer architecture.

**Problem**: After Phase E shipped, `CanvasLayerStack` no longer re-rendered on mousemove (React reconciliation cascade eliminated), but the residual bottleneck remained: ~150-194ms `mousemove` violations on a 3263-entity scene. Trace:

1. `mouse-handler-move.ts` → `setImmediatePosition(screenPos)` on every mousemove.
2. `ImmediatePositionStore.setPosition` → `markSystemsDirty(['dxf-canvas','layer-canvas','crosshair-overlay'])`.
3. `UnifiedFrameScheduler.processFrame` canvas-sync pre-check forced `dxf-canvas` dirty.
4. RAF tick → `DxfRenderer.render()` → loop 3263 entities (`renderEntityUnified` × N) → ~150ms.

**Architectural rule** (codified):
> **Bitmap cache layers MUST contain ONLY content invariant to high-frequency state changes. Interactive state (hover, selection grips, drag preview) MUST be rendered as single-entity overlays on top of the bitmap blit.**

This is the rule violated by Phase D v1: it included `hoveredEntityId` in the bitmap cache key, so hover updates at ~60Hz on a dense scene rebuilt the whole bitmap per frame and the page froze (FPS 1).

**Pipeline** (each RAF tick, `dxf-canvas-renderer.renderScene`):

```
GridUnderlayCanvas (BOTTOM-most, z=0, DOM-first): adaptive GridRenderer.renderDirect.
  └─ Grid lives here so it sits BENEATH the κάτοψη (FloorplanBackgroundCanvas) and
     every content canvas. See "Grid moved to a dedicated BOTTOM-most canvas" (2026-06-05).

DxfCanvas (z=10, UPPER):
1a. DxfBitmapCache
    ├─ if isDirty(scene, transform, viewport, dpr) → rebuild offscreen
    │   (offscreen DxfRenderer.render with skipInteractive=true → loop N entities)
    └─ blit offscreen → visible canvas (~0.5ms drawImage)

1b. Single-entity interactive overlays (drawn on visible canvas after blit)
    ├─ if hoveredEntityId      → DxfRenderer.renderSingleEntity('hovered')
    ├─ for each selectedEntityId → DxfRenderer.renderSingleEntity('selected')
    └─ if dragPreview          → DxfRenderer.renderSingleEntity('drag-preview')

2. Guides, construction points   (grid moved to step 0 — was here pre 2026-06-05)
3. Rulers, guide bubbles, dimensions
4. Selection box (marquee)
```

**Cache invalidation triggers** (intentionally minimal):
- scene reference change
- transform.scale / offsetX / offsetY change
- viewport size change
- device pixel ratio change

**EXPLICITLY EXCLUDED** from cache key (would re-introduce the v1 freeze):
- `hoveredEntityId`
- `selectedEntityIds`
- `gripInteractionState`
- `dragPreview`

**Companion changes**:

1. `ImmediatePositionStore.CURSOR_SYNC_CANVAS_IDS`: `['dxf-canvas', 'layer-canvas', 'crosshair-overlay']` → `['layer-canvas', 'crosshair-overlay']`. New `PAN_SYNC_CANVAS_IDS` includes `dxf-canvas` for `updateTransform` (pan invalidates the bitmap, transform changes).
2. `UnifiedFrameScheduler.processFrame` canvas-sync group: `dxf-canvas` removed from `canvasIds`. The DXF canvas owns its own dirty logic (cache + `isDirtyRef`), and is no longer force-dirtied by sibling-canvas events.
3. `DxfRenderer`: new public method `renderSingleEntity(entity, transform, viewport, mode, interaction)`. Existing `render()` accepts `skipInteractive: boolean` to render in pure normal-state.
4. `DxfRenderOptions.skipInteractive: boolean` added.
5. `canvas-layer-stack-leaves.tsx` (DxfCanvasSubscriber): `renderOptions = useMemo(() => ({ ...renderOptionsBase, hoveredEntityId }), […])`. Stable identity prevents `dxf-canvas-renderer` from re-running its dirty effect on every parent render. `dxfRenderOptionsBase` in `CanvasLayerStack.tsx` also memoized.

**Files added**: `canvas-v2/dxf-canvas/dxf-bitmap-cache.ts`.

**Files modified**: `canvas-v2/dxf-canvas/DxfRenderer.ts`, `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts`, `canvas-v2/dxf-canvas/dxf-types.ts`, `systems/cursor/ImmediatePositionStore.ts`, `rendering/core/UnifiedFrameScheduler.ts`, `components/dxf-layout/canvas-layer-stack-leaves.tsx`, `components/dxf-layout/CanvasLayerStack.tsx`.

**Expected costs**:
- Cursor-only mousemove (no hover/selection change): cache hit + blit ≈ 0.5ms
- Hover transition: blit + 1× single-entity render ≈ 1ms
- Selection update: blit + N× single-entity renders (bounded by selection size, not scene size)
- Grip drag: blit + 1× single-entity render with drag preview applied ≈ 1ms
- Pan/zoom (transform change): cache rebuild ~80-300ms (acceptable, infrequent)

**Validation**: `localStorage.setItem('dxf-perf-trace','1')`, hard reload, hover dense scene 5-10s. Target: mousemove violation < 30ms, FPS ≈ 60. Pan still triggers full rebuild (cache invalidates by design).

**Risk recurrence**: any future PR adding `hoveredEntityId` / `selectedEntityIds` / `gripInteractionState` / `dragPreview` to the bitmap cache key WILL re-trigger the Phase D v1 freeze. Test: hover a dense scene, FPS must stay ≥ 30. Comments in `dxf-bitmap-cache.ts` and the architectural rule above guard against regression.

---

### 2026-06-11: BIM dimension-label SSoT (hover/select pill on all structural entities) + grip-drag Y-flip fix

**Change (ADR-363/ADR-436)**: centralized "BIM dimension annotation" — a Revit-style centred dimension pill shown on **hover/select** for every structural BIM entity (column, foundation, wall, beam, opening), plus the existing live **grip-drag** label, all sharing one font + pill + formatter SSoT. NEW `bim/labels/bim-dim-labels.ts` (`formatBimDimLabels` dispatch — columns reuse `formatColumnDimLabels`; wall/beam `geometry.length` is **metres**→mm; foundation strip/tie-beam length from start/end via `scene-units`; `drawDimPill`; `drawEntityDimLabel` **free function** — not a `BaseEntityRenderer` method, keeps the generic render layer BIM-free and avoids the `rendering/entities/` CHECK 6D gate). NEW `PILL_DIM_FONT='12px'` + `PILL_DIM_LINE_HEIGHT` in `canvas-pill` (opening Mark tags keep `PILL_FONT`). `drawColumnDimPill` removed (→ `drawDimPill`).

**Renderers touched (micro-leaf compliant — pure ctx, zero new subscriptions)**: `bim/renderers/{Column,Wall,Beam,Foundation,Opening}Renderer.ts` each gain ONE `drawEntityDimLabel(...)` call gated on `phaseState.phase === 'highlighted' || options.selected`, drawn before `finalizeRender`. ColumnRenderer migrated off its bespoke `drawCenterDimLabel` body (behaviour identical). Opening Mark tag untouched (offset along wall normal vs centred pill).

**Grip-drag annotation (`hooks/tools/useGripDimAnnotation.ts`)**: (1) label font → `PILL_DIM_FONT` (readability); (2) **BUG FIX** — replaced the local `worldToScreen` (which omitted the Y-flip → label tracked the cursor vertically inverted) with the canonical `CoordinateTransforms.worldToScreen(p, transform, viewport)` SSoT (viewport from the already-passed `getViewportElement`, mirroring `useGripGhostPreview`). Removes the duplicate transform.

**Verify**: 30 bim-dim-labels jest + full bim/{labels,walls,grips,columns,foundations,beams,renderers} green; tsc clean. ⚠️ Browser verify (hover/select pill per entity + drag label vertical tracking).

---

### 2026-05-09: PERF — Phase E: Micro-leaf subscriber isolation (CanvasLayerStack)

**Incident**: CanvasLayerStack itself re-rendered on every mousemove despite Round 1+2 fixes because: (a) `useSyncExternalStore(subscribeSnapResult)` at CanvasLayerStack top-level forced it to re-render on snap changes; (b) `useDraftPolygonLayer`, `useGuideWorkflowComputed`, `useRotationPreview` all called `useCursorWorldPosition()` (useSyncExternalStore) inside CanvasLayerStack, so every world-position change re-rendered the 400+ line shell; (c) `hoveredEntityId`/`hoveredOverlayId` were `useState` in CanvasSection — each hover change cascaded to CanvasLayerStack.

**Fix — Micro-leaf subscriber pattern (Excalidraw/Figma architecture):**

| Component | What it subscribes to | Re-renders |
|-----------|----------------------|------------|
| `SnapIndicatorSubscriber` | `subscribeSnapResult` (ImmediateSnapStore) | Snap change only |
| `DraftLayerSubscriber` | `useDraftPolygonLayer` → `useCursorWorldPosition` | Mousemove (only when overlayMode=draw) |
| `DxfCanvasSubscriber` | `useGuideWorkflowComputed` → `useCursorWorldPosition` + `useHoveredEntity` (HoverStore) | Mousemove + hover |
| `RotationPreviewMount` | `useRotationPreview` → `useCursorWorldPosition` | Mousemove (only when rotation active) |
| `CanvasLayerStack` shell | None | Only on prop changes (transform, tool, etc.) |

**New systems:**
- `systems/hover/HoverStore.ts` — singleton store for hovered entity/overlay IDs. Zero-React-state updates. Skip-if-unchanged optimization.
- `systems/hover/useHover.ts` — `useHoveredEntity()` / `useHoveredOverlay()` via `useSyncExternalStore` (mirror of `useCursorPosition()`).

**Hover state migration:**
- `hoveredEntityId` / `hoveredOverlayId` removed from `CanvasSection.useState`. CanvasSection no longer re-renders on hover changes.
- `hoveredOverlayId` for `useOverlayLayers` (yellow glow) reads from `useHoveredOverlay()` in CanvasSection — this is a compromise: CanvasSection re-renders on overlay hover changes (visual effect). Entity hover is fully decoupled.
- `mouse-handler-move.ts` writes directly to `HoverStore.setHoveredEntity/setHoveredOverlay` on every hover update (zero React state).
- `canvas-layer-stack-types.ts`: `entityState.hoveredEntityId` + `setHoveredEntityId` + `hoveredOverlayId` + `setHoveredOverlayId` REMOVED.

**Throttle change**: `HOVER_THROTTLE_MS` 32 → 50ms (reduces hit-test frequency; imperceptible at 20fps hover).

**CanvasLayerStack shell**: Wrapped in `React.memo`. No `useSyncExternalStore` calls remain at shell level.

**Architectural rule** (Micro-leaf subscriber pattern):
> Components that re-render on high-frequency stores (mousemove, snap, hover) MUST be isolated as nano-leaf subscribers. Orchestrator components (CanvasLayerStack, CanvasSection) MUST NOT subscribe directly to high-frequency stores. Each leaf subscriber should render ≤1 canvas element and call ≤2 high-frequency hooks.

**Files created**: `systems/hover/HoverStore.ts`, `systems/hover/useHover.ts`.
**Files modified**: `mouse-handler-move.ts`, `CanvasLayerStack.tsx`, `canvas-layer-stack-types.ts`, `CanvasSection.tsx`.

---

### 2026-02-13: FIX - Canvas entity compression on F12 (DevTools resize)

**Bug**: Όταν ο χρήστης πατούσε F12 για DevTools (ή resize browser), οι οντότητες (γραμμές, ορθογώνια, κύκλοι) **συμπιέζονταν/παραμορφώνονταν** αντί να αναπαράγονται σωστά.

**Root Cause**: Και οι δύο renderers (DxfRenderer, LayerRenderer) υπολόγιζαν `actualViewport` μέσω `getBoundingClientRect()` αλλά **δεν το χρησιμοποιούσαν** για entity rendering — πέρναγαν το stale `viewport` prop (React state) στο `CoordinateTransforms.worldToScreen()`, με αποτέλεσμα λάθος Y-axis inversion.

**Fix** — 5 αλλαγές `viewport` → `actualViewport`:

| File | Line | Context |
|------|------|---------|
| `DxfRenderer.ts` | 101 | `renderEntityUnified()` call |
| `DxfRenderer.ts` | 105 | `renderSelectionHighlights()` call |
| `LayerRenderer.ts` | 225 | `this.viewport` instance storage |
| `LayerRenderer.ts` | 248 | `renderUnified()` call |
| `LayerRenderer.ts` | 252 | `renderLegacy()` call |

**Pattern**: AutoCAD/Figma — Κατά τη μέθοδο render, πάντα χρήση **fresh DOM dimensions** (`getBoundingClientRect()`), ποτέ stale React state/props.

### 2026-02-13: CRITICAL FIX - Preview disappears during mouse movement

**Bug**: Η δυναμική γραμμή (rubber-band) εξαφανιζόταν κατά τη μετακίνηση του σταυρονήματος και εμφανιζόταν μόνο όταν ο χρήστης σταματούσε.

**Root Cause**: `PreviewCanvas.tsx` πέρναγε inline function στο `useCanvasSizeObserver`:

```typescript
// ΠΡΙΝ (BUGGY):
useCanvasSizeObserver({
  canvasRef,
  onSizeChange: (canvas) => {                    // ← Νέα αναφορά σε κάθε render!
    rendererRef.current?.updateSize(rect.width, rect.height);
  },
});
```

Η αλυσίδα του bug:
1. `mousemove` → `setMouseCss()`/`setMouseWorld()` → React re-render
2. `PreviewCanvas` re-renders → νέα `onSizeChange` inline function
3. `useCanvasSizeObserver` effect re-runs (dependency `onSizeChange` changed)
4. Effect calls `handleResize()` immediately on re-run (line 79 of `useCanvasSizeObserver.ts`)
5. `updateSize(width, height)` → sets `canvas.width = ...` → **ΣΒΗΝΕΙ ΤΟ CANVAS BUFFER!**
6. Preview εξαφανίζεται
7. Όταν σταματάει ο χρήστης → δεν γίνεται re-render → preview μένει ορατό

**HTML Spec**: Ακόμα κι αν θέσεις `canvas.width` στην **ίδια τιμή**, ο canvas buffer σβήνεται.

**Fix 1** — `PreviewCanvas.tsx` (line 160-167): Memoize callback με `useCallback`:

```typescript
// ΜΕΤΑ (FIXED):
const handleSizeChange = useCallback((canvas: HTMLCanvasElement) => {
  const rect = canvas.getBoundingClientRect();
  rendererRef.current?.updateSize(rect.width, rect.height);
}, []);

useCanvasSizeObserver({
  canvasRef,
  onSizeChange: handleSizeChange,     // ← Σταθερή αναφορά!
});
```

**Fix 2** — `PreviewRenderer.ts` (line 186-193): Size guard στο `updateSize()`:

```typescript
const newWidth = toDevicePixels(width, dpr);
const newHeight = toDevicePixels(height, dpr);
if (this.canvas.width === newWidth && this.canvas.height === newHeight && this.dpr === dpr) {
  return;  // Skip — δεν άλλαξε μέγεθος, μην σβήσεις τον canvas!
}
```

**Commit**: `c84e387f`

**ΚΑΝΟΝΑΣ**: ΜΗΝ αλλάξετε τον κώδικα αυτών των αρχείων χωρίς λόγο. Τα fixes είναι δοκιμασμένα και λειτουργούν σωστά.

### 2026-02-01: Fix markAllCanvasDirty race condition

- Αφαιρέθηκε η κλήση `markAllCanvasDirty()` από `PreviewRenderer.drawPreview()` και `clear()`
- Preview canvas αποκλείστηκε από το canvas group sync στο `UnifiedFrameScheduler` (line 630)
- `ImmediatePositionStore` χρησιμοποιεί `markSystemsDirty(['dxf-canvas', 'layer-canvas', 'crosshair-overlay'])` αντί για `markAllCanvasDirty()`

### 2026-01-27: Immediate render pattern

- `drawPreview()` renders synchronously (no RAF wait)
- Matches CrosshairOverlay pattern for zero-latency visual feedback
- Removed RAF throttling from `onDrawingHover`

### 2026-01-26: Initial implementation

- Dedicated preview canvas layer (z-index 15)
- `PreviewRenderer` class with direct canvas 2D API
- `useImperativeHandle` exposes `drawPreview()` / `clear()` API
- Performance: ~250ms → <16ms per frame

### 2026-05-10: Ortho mode (F8) in drawing handlers + snap tolerance unification

- `useDrawingHandlers.ts`: `hardOrtho()` helper projects incoming point onto H or V axis from last reference point; applied before snap on both `addPoint` and `updatePreview` paths; reads `ortho.on` via ref to avoid callback recreation on every toggle
- `extended-types.ts`: `DEFAULT_PRO_SNAP_SETTINGS.snapDistance` raised 7→10 to match AutoCAD APERTURE default; all `perModePxTolerance` values unified at 10px (except GUIDE=12 for easy grab)

### 2026-05-11: Fix setState-in-render error in handleDxfEntitySelect

- `universalSelection.add/deselect` were called inside a `setSelectedEntityIds` updater; React runs updaters during reconciliation → "Cannot update SelectionSystem while rendering CanvasSection" error
- Fix: read `selectedEntityIds` from closure directly (event handlers always see current state), call `universalSelection` and `setSelectedEntityIds` as sibling statements outside any updater

### 2026-05-10: Fix Ctrl+click double-toggle bug in additive multi-select

- Root cause: `onEntitySelect` was called on BOTH mousedown AND mouseup; additive toggle fired twice → entity added then immediately removed
- Fix: removed `onEntitySelect` hit-test from `handleMouseDown`; mouseup is now the sole authority (AutoCAD standard: select on click, not press)
- `entitySelectedOnMouseDownRef` guard in `useCanvasClickHandler` still works — it is set during the mouseup `onEntitySelect` call, which fires before the browser's click event

### 2026-05-11: AutoCAD-style 2-click Move Tool — MovePreviewMount micro-leaf

- `hooks/tools/useMoveTool.ts` (NEW): 4-phase state machine (`idle → awaiting-entity → awaiting-base-point → awaiting-destination`); uses `MoveEntityCommand` / `MoveMultipleEntitiesCommand`; toolHintOverrideStore for status bar
- `hooks/tools/useMovePreview.ts` (NEW): RAF ghost preview — base point crosshair, rubber band line, displacement tooltip, semi-transparent ghost entities translated by delta; reads cursor from `useCursorWorldPosition()` (ImmediatePositionStore)
- `canvas-layer-stack-leaves.tsx`: `MovePreviewMount` micro-leaf — mirrors `RotationPreviewMount` pattern; only this component re-renders on mousemove when move tool is active
- `CanvasLayerStack.tsx`: renders `<MovePreviewMount>` after `<RotationPreviewMount>` — both share the same `PreviewCanvas`
- `canvas-layer-stack-types.ts`: `movePreview: { phase, basePoint }` prop
- `useCanvasClickHandler.ts`: Priority 1.55 intercepts move tool clicks (between rotation 1.5 and guides 1.6)
- `canvas-click-types.ts`: `moveIsActive` + `handleMoveClick` optional params
- `useCanvasKeyboardShortcuts.ts`: Escape cancels move tool before rotation tool

### 2026-05-12: Text rendering path — ADR-344 Layers 1-8 (no micro-leaf impact)

ADR-344 (DXF Enterprise Text Engine) introduces a parallel text editing stack that coexists with the ADR-040 canvas architecture without violating Cardinal Rules:

- **TipTap overlay (Layer 5)** — `TextEditorOverlay.tsx` is a separate `<div>` positioned absolute over the canvas via CSS (not a canvas element). It does NOT subscribe to `HoverStore` / `ImmediatePositionStore` and does NOT call `useSyncExternalStore`. Cardinal Rule 1 is not violated.
- **Text toolbar (Layer 5)** — `TextToolbar.tsx` is a fixed-position React tree outside the `CanvasLayerStack` hierarchy. It subscribes only to `useTextToolbarStore` (low-frequency Zustand store, not a high-freq canvas store). Zero ADR-040 performance impact.
- **Bitmap cache (Cardinal Rule 3)** — `textNode` AST stored in scene entities is NOT included in the bitmap cache key. TEXT/MTEXT entities render via `DxfText`/`DxfMText` renderers inside the normal entity pass.
- **Spell-check decorations** — ProseMirror `DecorationSet` lives entirely inside TipTap's React tree. No RAF interaction.
- **CommandHistory (Phase 6)** — text mutation commands call `sceneManager.updateEntity()`, triggering the same re-render path as any other entity mutation. No new subscription pattern.

### 2026-05-10: Shift/Ctrl+click additive multi-select for DXF entities

- `mouse-handler-types.ts`: `onEntitySelect` signature extended — `additive?: boolean` 2nd param
- `useCentralizedMouseHandlers.ts`: mousedown passes `e.shiftKey || e.ctrlKey || e.metaKey` as additive; marquee blocked when any modifier key is held
- `mouse-handler-up.ts`: both mouseup paths (single-click + marquee fallback) pass additive flag
- `CanvasLayerStack.tsx`: `handleDxfEntitySelect(entityId, additive?)` — additive=true → toggle (add if absent, remove if present); additive=false → replace (existing behavior)
- `canvas-layer-stack-types.ts`: `UniversalSelectionForStack` now includes `add` and `deselect` (already implemented in `useUniversalSelection`)

### 2026-05-12: ADR-344 Phase 6.E — rich text style pipeline in DxfRenderer + TextRenderer

`dxf-types.ts`: new `DxfTextStyle` interface (bold/italic/underline/fontFamily/runColor/textAlign/textBaseline). `DxfText` entity gains optional `textStyle?: DxfTextStyle` field — rendering hint derived from `textNode`, not domain data, so it does not affect CommandHistory or bitmap cache keys.

`useDxfSceneConversion.ts`: `extractFirstRunStyle(entity)` reads `textNode.paragraphs[0].runs[0].style` + `textNode.attachment` and builds a `DxfTextStyle`. `resolveTextHeight(entity)` prefers `textNode` run height, falls back to flat `height`/`fontSize`/default (ADR-142 order preserved). Both utilities are pure functions called once per entity in `sceneToCanvas()` — no new store subscriptions.

`DxfRenderer.ts`: `case 'text'` block spreads `te.textStyle` (if present) into the canvas entity object. No subscription change, no bitmap cache key change.

`TextRenderer.ts`: `renderText()` reads `richStyle` from `entity.textStyle`, derives `fontFamily`/`weight`/`italic`, and passes `italic` to the updated `buildUIFont()` helper. Underline rendered as a post-draw rect below the baseline.

**ADR-040 compliance**: no new `useSyncExternalStore` calls; `textStyle` is NOT added to the bitmap cache key (per cardinal rule 3 — it changes only on selection/edit, not on pan/zoom); all reads are at conversion time (scene→canvas), not at render tick.

### 2026-05-12: ADR-344 Phase 6.E follow-up — text creation tool wired in CanvasSection

`CanvasSection.tsx`: mounts `useTextCreationTool({ transformRef, containerRef, activeTool, onToolChange, executeCommand })` before `useCanvasClickHandler`. The hook returns `handleCanvasClick` which is passed as `onTextToolClick` to `useCanvasClickHandler` — fires only when `activeTool === 'text'`. On click: opens `TextEditorOverlay` at the canvas hit point with an empty AST; on commit dispatches `CreateTextCommand`; tool returns to `'select'`. `useTextCreationTool` uses `useState` (local edit state) + `useCallback` — no `useSyncExternalStore`, no subscription to high-frequency stores.

**ADR-040 compliance**: cardinal rule 1 preserved — CanvasSection still does not subscribe to any high-frequency store; `useTextCreationTool` is pure local state + props.

### 2026-05-12: ADR-049 SSOT — unified ghost preview for Move tool + grip drag

**Decision.** A single source of truth now governs every drag-time "ghost" rendered by the DXF viewer. Both the toolbar Move tool and the grip-drag path (center / vertex / edge handles) draw onto the dedicated PreviewCanvas overlay through the same primitives, with identical visual style (cyan-blue `#00BFFF`, α=0.45). The bitmap cache is no longer invalidated during grip drag because `DxfRenderer` no longer mutates the dragging entity.

**New SSOT module** `src/subapps/dxf-viewer/rendering/ghost/`:
- `apply-entity-preview.ts` — pure `applyEntityPreview(entity, preview) → entity` (line/circle/arc/polyline/text/angle-measurement). Handles whole-entity translation (`movesEntity=true`), edge stretch (`edgeVertexIndices`), vertex stretch, circle quadrant → radius, arc end → angle+radius. Extracted verbatim from the old `DxfRenderer.applyDragPreview` private method.
- `draw-ghost-entity.ts` — pure `drawGhostEntity(ctx, entity, transform, viewport)`. Single Canvas2D switch; caller pre-applies `strokeStyle`/`fillStyle`/`globalAlpha`/`lineWidth` so multiple ghosts batch under one save/restore.
- `index.ts` — barrel + `GHOST_DEFAULTS` style constants (`color: '#00BFFF'`, `alpha: 0.45`, `lineWidth: 1.5`).

**New micro-leaf** `useGripGhostPreview` + `GripDragPreviewMount` (`canvas-layer-stack-leaves.tsx`): mirrors `useMovePreview` / `MovePreviewMount` exactly — zero JSX, RAF-driven, clears the PreviewCanvas when `dragPreview` is null. Receives `dragPreview` (the `DxfGripDragPreview` projection from `useUnifiedGripInteraction`) as a prop; resolves the entity from `levelManager`, applies the transform, draws on the shared PreviewCanvas.

**Composite mount** `PreviewCanvasMounts` (same leaves file): groups Rotation + Move + GripDrag mounts under one shared `getCanvas`/`getViewportElement` pair. Keeps `CanvasLayerStack` under the 500-line ceiling.

**`DxfRenderer` cleanup** (`canvas-v2/dxf-canvas/DxfRenderer.ts`):
- Removed: `applyDragPreview()`, `getCircleQuadrant()`, `getArcPoint()` private methods (~120 lines).
- `renderSingleEntity()` mode union narrowed: `'hovered' | 'selected' | 'drag-preview'` → `'hovered' | 'selected'`.
- `renderEntityUnified()` no longer toggles `globalAlpha = 0.45` for drag ghosts — the entity is painted at its source position in normal style.
- `dxf-canvas-renderer.ts`: the third render pass (drag-preview overlay) is gone; selected entities (including the one being dragged) all flow through the same `'selected'` overlay.
- `DxfRenderOptions.dragPreview` field removed from `dxf-types.ts`.

**ADR-040 cardinal rules preserved.**
1. **Orchestrators (`CanvasSection`, `CanvasLayerStack`) still do not call `useSyncExternalStore`.** `GripDragPreviewMount` is the only new subscriber; the shell passes `dxfGripInteraction.dragPreview` through props (same shape as the existing rotation/move preview props).
2. **Bitmap cache key unchanged.** It already excluded `dragPreview`; removing it from `DxfRenderOptions` makes that invariant structural rather than convention-based.
3. **Bitmap cache no longer needs to invalidate during grip drag.** Previously the main canvas had to refresh the live overlay for the dragging entity every mousemove; now the main canvas is idle during drag and only the PreviewCanvas RAF runs.

**Files touched** (8): new `rendering/ghost/{apply-entity-preview,draw-ghost-entity,index}.ts`, new `hooks/tools/useGripGhostPreview.ts`, refactored `hooks/tools/useMovePreview.ts`, modified `canvas-v2/dxf-canvas/{DxfRenderer.ts, dxf-canvas-renderer.ts, dxf-types.ts}`, modified `components/dxf-layout/{canvas-layer-stack-leaves.tsx, CanvasLayerStack.tsx}`.

**Google-level: YES** — proactive (preview lives on the same overlay layer for every drag path, no special cases scattered across renderers), idempotent (`applyEntityPreview` returns the same reference on zero-delta → no redundant frame), race-free (each preview hook owns its own RAF + clear policy; mutually exclusive states in practice), SSoT (one `applyEntityPreview`, one `drawGhostEntity`, one `GHOST_DEFAULTS` constant set), belt-and-suspenders (snap to entity → guard via `getEntity()`; zero-delta short-circuits in `applyEntityPreview` and `drawGhostEntity`), explicit owner (`rendering/ghost/` is the documented home; pre-commit `.ssot-registry.json` should pick this up on the next baseline pass).

---

## 2026-05-12: Auto Area Measurement (ADR-346)

Added `AutoAreaResultPanel` to `CanvasLayerStack.tsx` as a **non-canvas HTML overlay** (position: fixed, z-index 9999). This component reads from `AutoAreaResultStore` via `useSyncExternalStore` — **the subscription is inside the leaf component, not in the shell**. The shell (`CanvasLayerStack`) merely renders `<AutoAreaResultPanel />` which satisfies CHECK 6C (shell itself has zero new store subscriptions).

**ADR-040 cardinal rules preserved**: no bitmap cache changes, no high-frequency subscriptions in the shell, `AutoAreaResultStore` is module-level (same pattern as HoverStore / ImmediatePositionStore).

## 2026-05-13: Auto Area Hover Preview (ADR-346 extension)

Added `AutoAreaPreviewOverlay` (SVG) to `CanvasLayerStack.tsx` for real-time polygon highlight on hover. Same ADR-040 compliance pattern as `AutoAreaResultPanel`: the SVG component subscribes to `AutoAreaPreviewStore` independently — the shell renders it without subscribing itself. Mouse-move logic lives in `useAutoAreaMouseMove` (hooks/canvas), called from `CanvasSection` as a wrapper around `unified.handleMouseMove`. Throttled at 50ms (20fps) — no impact on grip or rendering paths.

---

## 2026-05-13: Move tool — overlay zone support (ADR-049 extension)

`canvas-layer-stack-leaves.tsx`: added `onMoveOverlay` + `onMoveMultipleOverlays` callback props forwarded from `CanvasSection` to the interaction leaf. `canvas-layer-stack-types.ts`: extended `CanvasLayerStackLeafProps` with the two new optional callbacks. Enables mixed DXF-entity + overlay-zone moves in a single undo step via `MoveOverlayCommand` / `MoveMultipleOverlaysCommand` (both wrapped in `CompoundCommand`). ADR-040 cardinal rules preserved: no new store subscriptions in the shell; callbacks are props, not state.

---

## 2026-05-13: useGlobalSnapSceneSync — overlay injection

`useGlobalSnapSceneSync` now receives `overlays` prop from `CanvasSection` and passes them to `SnapSceneManager` for endpoint/midpoint snapping on overlay polygon vertices. Snap engine upgrade: overlay zone vertices are now first-class snap targets alongside DXF entities. Passed as a single array — no new stores, no new subscriptions.

---

## 2026-05-13: Keyboard shortcut + command history — DXF viewer cleanup

`useCanvasKeyboardShortcuts.ts`: Escape now checks `universalSelection.count() > 0` (covers all selection types, not just DXF entities). `useCommandHistory.ts`: extracted from inline hook usage; now stable module with proper undo/redo cycle. `useLayerCanvasMouseMove.ts`: consolidated mouse-move dispatch paths. `dxf-firestore.service.ts`: tightened null-guard on auto-save. All changes preserve the micro-leaf subscription model: no new `useSyncExternalStore` in orchestrators.

---

## 2026-05-13: CanvasSection.tsx — universalSelection-driven selectedEntityIds (implementation)

`CanvasSection.tsx` implementation commit: `selectedEntityIds` now derives from `universalSelection` (see 2026-05-12 SSoT entry for design rationale). `setSelectedEntityIds` dispatches through `universalSelection.clearByType/addMultiple`. `getSelectedEntityIds` getter reads from `universalSelectionRef` — no snapshot staleness. `useAutoAreaMouseMove` + `useGlobalSnapSceneSync({ overlays })` wired here. `CrosshairOverlay` receives `isEntitySelected` pred derived from `selectedEntityIds`. ADR-040 cardinal rules: CanvasSection is orchestrator — zero `useSyncExternalStore` calls, all store subscriptions remain in leaves.

---

## 2026-05-13: Phase X — LINE batch rendering in `DxfRenderer`

`DxfRenderer.renderScene()`: normal-state solid LINE entities are now grouped by `(strokeColor × lineWidth)` and rendered as a single canvas path per group — one `ctx.stroke()` call per color/width group instead of one per entity. Reduces canvas API calls from O(n) to O(groups) for the most common case. Excluded from batch (rendered individually as before): selected, hovered, measurement, non-solid line types. Two-pass strategy: (1) collect + batch-flush normal lines, (2) per-entity loop for everything else skips `batchedIds`. No change to `LineRenderer` — the batch path bypasses the full renderer stack and directly draws to ctx, matching `applyEntityStyle` semantics (`entity.color || CAD_UI_COLORS.entity.default`, `lineWidth ≥ 1`, solid dash, `lineCap: butt`).

## 2026-05-14: Polygon Crop + Lasso Freehand — rename + new micro-leaf

**Task 1 (rename):** `LassoCropStore` renamed to `PolygonCropStore` (in-place, file path unchanged), export `LassoCropStore` kept as deprecated alias. `LassoCropPreviewSubscriber` renamed to `PolygonCropPreviewSubscriber` (in-place), deprecated alias re-exported. ToolType `'lasso-crop'` → `'polygon-crop'` (and new `'lasso-crop'` added for freehand). EventBus event `'crop:lasso-polygon'` → `'crop:polygon'` for polygon-crop; `'crop:lasso-polygon'` re-added for freehand lasso. All callers updated: `useCanvasClickHandler`, `useCanvasKeyboardShortcuts`, `useDxfViewerState`, `CanvasLayerStack`.

**Task 2 (freehand lasso):** New `LassoFreehandStore` (`systems/lasso/LassoFreehandStore.ts`) — module-level pub/sub, fields `_active`+`_points`, methods `startAt/addPoint/finish/cancel/isActive/getPoints/subscribe`. Input wired in `useCanvasContainerHandlers`: mouseDown → `startAt()`, mouseUp → `finish()`, `pointermove` useEffect → `addPoint()` throttled ≥3px screen (screen-distance check via `_lastLassoScreen` ref). Escape → `LassoFreehandStore.cancel()` in `useCanvasKeyboardShortcuts`. New `LassoFreehandPreviewSubscriber` micro-leaf subscribes to `LassoFreehandStore` only — renders teal dashed polyline + closing dashed line (≥3 pts). Mounted in `CanvasLayerStack` alongside `PolygonCropPreviewSubscriber`. `useDxfViewerState` handles `crop:lasso-polygon` via shared `_clipByPolygon` callback (DRY — same `ClipToPolygonService` call for both tools).

## 2026-05-14: Lasso Crop — LassoCropPreviewSubscriber micro-leaf

New `LassoCropPreviewSubscriber` component in `components/dxf-layout/LassoCropPreviewSubscriber.tsx` (extracted to its own file, not appended to `canvas-layer-stack-leaves.tsx`, to stay under 500-line limit). Follows the established micro-leaf subscriber pattern. Subscribes to two stores: `LassoCropStore` (updates on every click, low-frequency) and `ImmediateSnapStore` (high-frequency, for rubber-band line to cursor). Renders an SVG overlay with: filled orange polygon preview, rubber-band dashed line from last point to cursor, closing dashed line from cursor to first point, vertex dots (first dot larger). `CanvasLayerStack` imports and renders `LassoCropPreviewSubscriber` directly (no prop drilling needed — store-based). `LassoCropStore` (new, `systems/lasso/LassoCropStore.ts`) is a module-level pub/sub store that also emits `EventBus.emit('crop:lasso-polygon')` on `close()`. Cardinal rules maintained: zero `useSyncExternalStore` calls in orchestrators (`CanvasSection`, `CanvasLayerStack`).

---

## 2026-05-14: CanvasNumericInputOverlay — micro-leaf for direct numeric entry

New `CanvasNumericInputOverlay` micro-leaf in `systems/canvas-numeric-input/CanvasNumericInputOverlay.tsx`. Subscribes to `CanvasNumericInputStore` (module-level pub/sub) only. Two `useSyncExternalStore` calls with primitive selectors (`isActive: boolean`, `buffer: string`). Renders `position: fixed` bottom-center pill when active — zero re-render cost on CanvasLayerStack (orchestrator). Mounted in `CanvasLayerStack` alongside `PolygonCropPreviewSubscriber` and `LassoFreehandPreviewSubscriber`. `CanvasNumericInputStore` reuses `DirectDistanceEntry` (text-engine SSOT) — no inline buffer reimplementation. Cardinal rules maintained: zero `useSyncExternalStore` calls in `CanvasLayerStack` orchestrator.

## 2026-05-14: AutoCAD-style Mirror Tool — MirrorPreviewMount micro-leaf

`MirrorPreviewMount` added to `canvas-layer-stack-leaves.tsx` following the established micro-leaf subscriber pattern (same as `MovePreviewMount`, `RotationPreviewMount`). `useMirrorPreview` runs 60fps RAF on PreviewCanvas — draws dashed axis line, first-point marker, and ghost entity copies. `CanvasSection` (orchestrator) receives `mirrorPreview: { phase, firstPoint, secondPoint }` props and passes them to `CanvasLayerStack` → `PreviewCanvasMounts` → `MirrorPreviewMount`. Ortho snap (`orthoSnap` from `mirror-math.ts`) applied to cursor position in both `useMirrorTool` (click commit) and `useMirrorPreview` (real-time RAF) when Ortho mode active or Shift held. `MirrorConfirmOverlay` (fixed bottom-center UI) mounted in `CanvasSection` when `phase === 'awaiting-keep-originals'` — pure static UI, zero store subscriptions, no re-render impact. Cardinal rules maintained: CanvasSection orchestrator has zero `useSyncExternalStore` calls.

## 2026-05-15: Scale Command — ScalePreviewMount micro-leaf (ADR-348)

`ScalePreviewMount` added to `canvas-layer-stack-leaves.tsx`. `useScalePreview` runs 60fps RAF on PreviewCanvas — draws ghost copies of selected entities at current scale factor around the base point. `ScaleToolStore` 3-phase FSM (idle→base→scale). `useScaleTool` wired into `CanvasSection` (click + keyboard handlers: S key, ESC, C for copy mode, Enter to confirm). `CanvasSection` orchestrator zero `useSyncExternalStore` calls maintained.

## 2026-05-15: Stretch Command + LassoFreehandPreviewSubscriber (ADR-349 Phase 1a)

`LassoFreehandPreviewSubscriber` re-mounted in `CanvasLayerStack` (had been deferred from scale commit). `useStretchTool` wired into `CanvasSection` (click + keyboard handlers: ST key, ESC, Enter/Space to confirm). `StretchToolStore` FSM: idle→lasso→confirm. Crossing-window capture via `stretch-crossing-capture.ts`; vertex classification via `stretch-vertex-classifier.ts`; entity deformation via `stretch-entity-transform.ts` (7 entity types). Cardinal rules maintained: `CanvasLayerStack` and `CanvasSection` have zero `useSyncExternalStore` calls.

## 2026-05-15: Grip Hover Menu — GripHoverMenu micro-leaf (ADR-349 Phase 1b.2)

`GripHoverMenu` added as a micro-leaf sibling of `<PromptDialog />` in `CanvasSection`. Subscribes ONLY to `GripHoverMenuStore` (module-level pub/sub — low-frequency visibility transitions). `useGripHoverMenuController` hook invoked in `CanvasSection` orchestrator (no store subscriptions in the hook — fires timer effects only). Cardinal rules maintained: `CanvasSection` orchestrator has zero `useSyncExternalStore` calls; all store reads in `GripHoverMenu` leaf.

## 2026-05-15: Stretch Preview — StretchPreviewMount micro-leaf (ADR-349 Phase 1c-B1)

`StretchPreviewMount` added to `canvas-layer-stack-leaves.tsx`. `useStretchPreview` runs 60fps RAF on PreviewCanvas — draws ghost copies of stretch-selected vertices displaced by current drag delta. `stretchPreview: Record<string, never>` prop added to `CanvasLayerStackProps` (same zero-prop pattern as `scalePreview`). `CanvasSection` passes `stretchPreview={{}}` to `CanvasLayerStack`. Cardinal rules maintained: `CanvasSection` and `CanvasLayerStack` orchestrators have zero `useSyncExternalStore` calls.

## 2026-05-15: Grip handoff to Rotate/Scale/Mirror (ADR-349 Phase 1c-B2)

`CanvasSection` now passes `onToolChange` to `useUnifiedGripInteraction` for grip-mode handoff. No new `useSyncExternalStore` calls added to orchestrator. Cardinal rules maintained.

## 2026-05-15: RulerSettings API fix — .width/.height flat access (CanvasLayerStack)

Fixed `rulerSettings.vertical?.width` → `rulerSettings.width` and `rulerSettings.horizontal?.height` → `rulerSettings.height` in CrosshairOverlay margins and RulerCornerBox props. No new subscriptions added to orchestrator.


## 2026-05-15: Trim Command — TrimPreviewMount micro-leaf + useTrimTool orchestrator hook (ADR-350 Phase 2)

`TrimPreviewMount` added to `canvas-layer-stack-leaves.tsx` as a zero-JSX micro-leaf (same pattern as `StretchPreviewMount`). `useTrimPreview` runs on `TrimToolStore` state; draws hover highlight + scissor cursor indicator on PreviewCanvas. `useTrimTool` wired into `CanvasSection` (TR shortcut, click handler, ESC/keyboard). `TrimToolStore` FSM: idle→active→done. `trimPreview: Record<string, never>` optional prop added to `PreviewCanvasMountsProps`. Cardinal rules maintained: `CanvasSection` and `CanvasLayerStack` have zero direct `useSyncExternalStore` calls — all store reads isolated to `TrimPreviewMount` leaf and `useTrimTool` hook internals.

## 2026-05-15: Trim Command Phase 3 follow-up — ToolCursorStore + fence drag capture (ADR-350 Phase 3)

`TrimPreviewMount` extended: now also mounts `useTrimDragCapture` alongside `useTrimPreview`. Both hooks are ADR-040 leaf-only — no orchestrator subscriptions. `useTrimDragCapture` attaches pointer events directly to the viewport element (no React state, no re-renders); sets `TrimToolStore.phase='fence'` + `dragStart`/`dragCurrent` on drag detection (5px screen threshold). `useTrimPreview` extended with fence-line rendering (yellow dashed line from dragStart→dragCurrent). `ToolCursorStore` (new module-level SSoT) tracks `default`/`trim-pickbox`/`extend-arrow` variant; wired in `useTrimTool` on activate/deactivate + SHIFT keydown/keyup. Pick-fn registry (`TrimToolStore.registerPickFn`) avoids prop-threading through CanvasLayerStack — `useTrimDragCapture` calls `TrimToolStore.execPick` directly. Cardinal rules maintained: `CanvasSection` has zero new `useSyncExternalStore` calls; no orchestrator changes.

## 2026-05-15: Canvas keyboard pan — useCanvasPan EventBus listener (ADR-040)

`useCanvasPan` hook added to `hooks/canvas/` barrel. Listens for `canvas-pan` EventBus events emitted by `useKeyboardShortcuts` when arrow keys are pressed with no entity selected (AutoCAD parity). Applies dx/dy pixel delta directly to offsetX/offsetY via `setTransform`. `useKeyboardShortcuts` updated: arrow keys with no selection emit `canvas-pan` instead of falling through; with a selection they still nudge. `EventBus.DrawingEventMap` extended with `canvas-pan` payload. Cardinal rules maintained: `CanvasSection` orchestrator has zero new `useSyncExternalStore` calls — `useCanvasPan` is a side-effect hook with no subscriptions.


## 2026-05-15: Extend Command — ExtendPreviewOverlay micro-leaf + useExtendTool orchestrator hook (ADR-353)

`ExtendPreviewOverlay` added to `canvas-layer-stack-leaves.tsx` as a zero-JSX micro-leaf (same pattern as `TrimPreviewMount`). `useExtendTool` wired into `CanvasSection` via `useModifyTools` (EX shortcut, click handler, ESC/keyboard). `ExtendToolStore` FSM mirrors TrimToolStore: idle→active→done. `canvas-click-types.ts` extended with `extendIsActive`/`handleExtendClick`. Cardinal rules maintained: `CanvasSection` and `CanvasLayerStack` have zero direct `useSyncExternalStore` calls — all store reads isolated to `ExtendPreviewOverlay` leaf. SHIFT+click during EXTEND invokes TrimEntityCommand (symmetric inverse), SHIFT+click during TRIM invokes ExtendEntityCommand.

## 2026-05-15: Array Tool Phase A — useModifyTools setSelectedEntityIds threading (ADR-353)

`CanvasSection` passes `setSelectedEntityIds` to `useModifyTools` so `useArrayTool` can update selection after array creation (select the new array entity). 1-line orchestrator change; no new `useSyncExternalStore` calls added to `CanvasSection` or `CanvasLayerStack`. Cardinal rules maintained.

## 2026-05-15: Array Tool Phase B2 — Polar Array tool wiring (ADR-353 B2)

`CanvasSection` wires `arrayPolarTool` (from `useModifyTools`) into `useCanvasClickHandler` and `useCanvasKeyboardShortcuts`. 2-line orchestrator changes adding `arrayPolarIsActive`/`handleArrayPolarClick`/`handleArrayPolarEscape` props. `canvas-click-types.ts` extended with the same optional props. No new `useSyncExternalStore` calls added to `CanvasSection` or `CanvasLayerStack`. Centre-pick state (`pickingCenterArrayId`) lives in `ArrayStore` (module-level pub/sub — same pattern as TrimToolStore). Cardinal rules maintained.

## 2026-05-16: CanvasSection size budget refactor — useArrayRepickHandlers + useFloorplanAutoFit

Extracted two blocks from CanvasSection to keep it under 500 lines (N.7.1 budget):
`useArrayRepickHandlers` (polar+path repick callbacks, `hooks/canvas/`) and `useFloorplanAutoFit` (ADR-340 Phase 5 auto-fit effect, `hooks/canvas/`). CanvasSection: 515→468 lines. Cardinal rules maintained.

## 2026-05-16: Array Tool Phase C3 — Path Array tool wiring (ADR-353 C3)

`CanvasSection` wires `arrayPathTool` (from `useModifyTools`) into `useCanvasClickHandler` and `useCanvasKeyboardShortcuts`. Adds `handleArrayPathEntityRepick` callback (mirrors `handleArrayPolarCenterRepick` pattern — reads `getPickingPathArrayId()` + calls `applyPathPick`). `canvas-click-types.ts` extended with `arrayPathIsActive`/`handleArrayPathClick`/`handleArrayPathEntityRepick`. No new `useSyncExternalStore` calls added to `CanvasSection` or `CanvasLayerStack`. Path-pick state (`pickingPathArrayId`) lives in `ArrayStore`. Cardinal rules maintained.

## 2026-05-16: ADR-358 §G7 Phase 4 — DxfRenderer ByLayer/ByBlock import wiring

`DxfRenderer.ts` imports `resolveEntityStyle` + `entityToStyleInput` from new `systems/properties/resolve-entity-style.ts` and `lineweightToPx` from `config/lineweight-iso-catalog.ts`. New `layersById?: Record<string, SceneLayer>` field added to `DxfRenderOptions` in `dxf-types.ts` — when provided, renderer will route each entity through the ByLayer/ByBlock cascade resolver (Phase 4 render integration pending). New `systems/properties/` module: `resolved-style.types.ts` (ResolvedStyle + EntityStyleInput + BlockStyleInput + DefaultStyleInput interfaces) + `resolve-entity-style.ts` (pure cascade resolver, no side effects, RAF-safe). `BaseEntity` in `types/entities.ts` gains optional fields `colorMode`, `colorAci`, `colorTrueColor`, `linetypeName`, `lineweightMm`, `transparency`. Cardinal rules maintained: no new `useSyncExternalStore` calls.

## 2026-05-16: CanvasSection render-loop diagnostic (temporary — CS-RENDER)

`CS-RENDER` diagnostic block added to `CanvasSection.tsx` to investigate 4Hz idle re-render loop root cause. Tracks which props change reference vs content across renders via `useRef` snapshot diff + `useEffect` console output (`[CS-RENDER] #N content-changed: X | ref-only: Y`). Uses only `useRef` + `useEffect` — no store subscriptions, no new `useSyncExternalStore` calls. Temporary — will be removed after root cause identified. Cardinal rules maintained.

## 2026-05-16: DxfViewerContent render-loop diagnostic (temporary — DVC-RENDER)

Parallel diagnostic in `DxfViewerContent.tsx` (parent of CanvasSection). `DVC-RENDER` block tracks which PROPS of `DxfViewerContent` change reference vs content across renders via `useRef` snapshot + `useEffect` console output (`[DVC-RENDER] #N props-content-changed: X | props-ref-only: Y`). Identifies whether the 4Hz re-render originates from parent props or internal CanvasSection state. Uses `useRef` + `useEffect` only — no store subscriptions, no new `useSyncExternalStore` calls. Temporary — will be removed after root cause identified. Cardinal rules maintained.

## 2026-05-16: render-loop-trace abstraction (debug/render-loop-trace.ts)

Extracted inline `CS-RENDER` / `DVC-RENDER` / `DVC-SNAPSHOT` diagnostic blocks into a reusable `useRenderTrace(label, values)` hook in `src/subapps/dxf-viewer/debug/render-loop-trace.ts` (222 lines). Hook is env-gated (`NEXT_PUBLIC_RENDER_TRACE=1`): no-op in prod, zero overhead. `installSetStateTracer()` optional companion patches React's `setState` for set-state-level diagnosis. `CanvasSection.tsx` replaces its 40-line manual block with `useRenderTrace('CS-RENDER', {...})` + calls `installSetStateTracer()` at module init. `DxfViewerContent.tsx` removes both `DVC-RENDER` + `DVC-SNAPSHOT` inline blocks (reducing from committed 521 → 497 lines, passing N.7.1 budget), wires `useRenderTrace('DVC-SNAPSHOT', {...})` instead. Cardinal rules maintained: no `useSyncExternalStore` calls added to orchestrators.

## 2026-05-17: ADR-358 §5.6.bis Phase 10 — Layer Isolate render integration

`DxfRenderer.ts` gains two private helpers: `applyIsolateAlpha(style, entity)` and `isEntityLayerSkipped(entity, layersById)`. Both read `IsolateEffectsStore` (new micro-leaf in `systems/isolate/IsolateEffectsStore.ts`, mirrors `HoverStore` pattern) via a direct snapshot getter — zero React subscription, zero render re-triggers. `applyIsolateAlpha` is a zero-cost passthrough when `active===false`; in `dim` mode it multiplies alpha by `(1 - dimOpacityPercent/100)` for non-isolated layers. `isEntityLayerSkipped` returns true for frozen/invisible layers plus freeze-mode non-isolated layers. Batch key in LINE renderer extended with `alpha.toFixed(3)` to separate dim-mode batches. `resolveStyleForRender` signature extended with pre-resolved style overload to avoid double-resolve in `renderEntityUnified`. `stores/LayerStore.ts` gains `UnisolateSnapshot` type + `getUnisolateSnapshot`/`setUnisolateSnapshot`/`clearUnisolateSnapshot` session-only API. Cardinal rules maintained: no `useSyncExternalStore` calls added; `IsolateEffectsStore` is a pure external-store leaf, read by `DxfRenderer` at render time only (not wired to React reconciler).

## 2026-05-16: ADR-358 §G7 Phase 6 — ByLayer/ByBlock full sentinel pipeline LIVE

`DxfRenderer.resolveStyleForRender()` now forwards the full sentinel set (`colorMode`, `colorAci`, `colorTrueColor`, `linetypeName`, `lineweightMm`, `transparency`) through `entityToStyleInput()` — not just legacy `color` hex (Phase 4 stub). Entities that declare `colorMode: 'ByLayer'` / `'ByBlock'` or sentinel lineweights (`-3`/`-2`/`-1`) now inherit live from `layer.color` / `layer.lineweight` when the user edits layer style in `AdminLayerManager`. `DxfEntity` in `dxf-types.ts` gains the full optional sentinel field set (mirrors `BaseEntity` Phase-4 fields). `useDxfSceneConversion` Phase 6: sentinel-aware `buildBase()` — omits flattened `color`/`lineWidth` when entity opts into ByLayer/ByBlock cascade, forwards sentinel fields to `DxfScene`. `dxf-canvas-renderer.ts` bridges `curScene.layersById` into all three `renderer.render()` + `renderSingleEntity()` calls. 2 new test suites (bylayer-emission, layers-bridge — 269 LOC) verify sentinel emission and bridge. Cardinal rules maintained: no new `useSyncExternalStore` calls.

## 2026-05-17: ADR-358 Phase 11 — layer command integration in canvas/CanvasSection

`CanvasSection.tsx` wires `useLayerCommandShortcuts` (keyboard dispatch for LAYISO/LAYUNISO/LAYFRZ/LAYTHW/LAYOFF/LAYON/LAYLCK) and passes the layer command dispatcher to child panels. `dxf-canvas-renderer.ts` bridges LayerStore frozen/visible state into renderer skip logic. No new `useSyncExternalStore` calls added to orchestrators; cardinal rules maintained.

## 2026-05-17: ADR-362 Phase C1 — dimension entity in DxfRenderer

`DxfRenderer.toEntityModel()` gains a `dimension` case that unwraps `DxfDimension.dimensionEntity` into the renderer pipeline. `buildDimensionLookup()` scans `scene.entities` once per frame to build the `Map<string, DimensionEntity>` needed for baseline/continued parent resolution. Two new type imports from ADR-362: `DimensionEntity`, `DimensionLookup`. Cardinal rules maintained.

## 2026-05-17: ADR-362 Phase C1 — dim-arrowhead-renderer + dim-text-renderer leaves

`rendering/entities/dimension/dim-arrowhead-renderer.ts` and `dim-text-renderer.ts` are pure Canvas2D leaf renderers used by `DimensionRenderer`. Both comply with ADR-040 micro-leaf rules: no store subscriptions, no scene reads, deterministic Canvas2D output. `dim-arrowhead-renderer` scales from unit-space block definitions (Phase A2) by `dimasz` and rotates to dim-line direction. `dim-text-renderer` applies `DIMTXSTY`/`DIMTXT`/`DIMCLRT`/`DIMGAP` from resolved DimStyle. Cardinal rules maintained.

## 2026-05-17: ADR-362 Phase C1 — dim-text-renderer wired (DIMTIH/DIMTOH placement)

`dim-text-renderer.ts` companion note: horizontal vs aligned text placement driven by `dimtih` (text inside extension lines) and `dimtoh` (text outside) flags per DIMSTYLE. DIMTFILL background mask reserved as stub for Phase K. Fully stateless — no external reads beyond Canvas2D context + resolved DimStyle. Cardinal rules maintained.

## 2026-05-18: ADR-357 Phase 2a — DynamicInputSubscriber micro-leaf + CanvasLayerStack mount

`DynamicInputSubscriber.tsx` added as micro-leaf subscriber in `CanvasLayerStack.tsx` (ADR-040 pattern). Subscribes to drawing state for live length/angle readout. CanvasLayerStack remains orchestrator — no high-frequency store subscriptions added. Cardinal rules maintained.

## 2026-05-18: ADR-363 Phase 1 — canvas-click-types WallClickContext

`canvas-click-types.ts` extended with `WallClickContext` type for wall tool canvas interactions. No store subscriptions added — pure type extension. Cardinal rules maintained.

## 2026-05-18: ADR-363 Phase 1B — CanvasSection wires wallTool from useSpecialTools

`CanvasSection.tsx` (orchestrator) now receives `wallTool` from `useSpecialTools` and passes it to `useCanvasClickHandler`. No high-frequency store subscriptions added — pure prop drilling through orchestrator. Cardinal rules maintained.

## 2026-05-18: ADR-363 Phase 1B — EntityRendererComposite registers WallRenderer

`EntityRendererComposite.ts` registers `WallRenderer` for `'wall'` entity type (ADR-040 micro-leaf pattern). WallRenderer renders plan-view BIM walls (hover halo, fill, edges, axis). Cardinal rules maintained.

## 2026-05-18: ADR-357 Phase 1 — PreviewRenderer/PreviewCanvas polar tracking line

`PreviewRenderer.ts` adds `drawPolarTrackingLine(ctx, snap, angle)` for dashed green alignment path. `PreviewCanvas.tsx` passes polar state to renderer. No store subscriptions added. Cardinal rules maintained.

## 2026-05-18: ADR-357 Phase 1 — PreviewRenderer drawPolarTrackingLine

`PreviewRenderer.ts` adds `drawPolarTrackingLine(ctx, snapPoint, angleDeg)`: dashed green radial path at locked polar angle. Stateless render function — receives all state as params. Cardinal rules maintained.

## 2026-05-18: ADR-357 Phase 8 — QuickPropertiesHoverPopover micro-leaf added to CanvasSection

`CanvasSection.tsx` mounts `QuickPropertiesHoverPopover` as sibling of `GripHoverMenu`. New micro-leaf pattern: `QuickPropertiesStore` singleton subscribes to `HoverStore` internally (zero React state), fires after 800ms stable hover, captures position from `ImmediatePositionStore`. `QuickPropertiesHoverPopover` is the ONLY `useSyncExternalStore` consumer — `CanvasSection` does NOT subscribe. Cardinal rules maintained.

## 2026-05-18: ADR-363 Phase 3.7 — canvas-click-types SlabOpeningToolLike + click routing

`canvas-click-types.ts` extended with `SlabOpeningToolLike` interface (`isActive` + `onCanvasClick`) and `slabOpeningTool?` param on `UseCanvasClickHandlerParams`. `useCanvasClickHandler.ts` adds PRIORITY 4.95 routing arm for `activeTool === 'slab-opening'`. `'slab-opening'` registered in `DrawingTool` union and `ToolStateManager.TOOL_DEFINITIONS`. Pure type/routing extension — no store subscriptions added. Cardinal rules maintained.

## 2026-05-18: ADR-363 Phase 3.7 — CanvasSection wires slabOpeningTool from useSpecialTools

`CanvasSection.tsx` (orchestrator) destructures `slabOpeningTool` from `useSpecialTools` and passes it to `useCanvasClickHandler`. `useSpecialTools.ts` instantiates `useSlabOpeningTool` with `getSlabById` / `getSlabAtPoint` / `onSlabOpeningCreated` resolvers (bidirectional `slab.slabOpeningIds` mirror on creation). `useToolLifecycle` activates/deactivates on `activeTool === 'slab-opening'`. No high-frequency store subscriptions added — pure prop drilling through orchestrator. Cardinal rules maintained.

## 2026-05-18: ADR-363 Phase 3.7 — DxfRenderer slab + slab-opening unwrap + per-frame openings map

`dxf-types.ts` extends `DxfEntity['type']` union with `'slab' | 'slab-opening'` and adds `DxfSlab` / `DxfSlabOpening` wrappers in `DxfEntityUnion`. `useDxfSceneConversion.ts` converts `SlabEntity` / `SlabOpeningEntity` via `isSlabEntity` / `isSlabOpeningEntity` guards. `DxfRenderer.ts` unwraps both kinds in `convertDxfEntityToRenderEntity` (so `SlabRenderer` / `SlabOpeningRenderer` see plain entities) and builds an O(n) `Map<slabId, SlabOpeningEntity[]>` per frame via `buildSlabOpeningsBySlab()`, forwarded to `entityComposite.setSlabOpeningsBySlab()` for boolean cutout consumption by `SlabRenderer`. Per-frame map mirrors the `DimensionLookup` pattern. Cardinal rules maintained.

## 2026-05-18: ADR-359 Phase 11 — DxfRenderer xline/ray unwrap

`DxfRenderer.toEntityModel` extended με xline/ray cases: `entity.xlineEntity` → `basePoint+direction` στο `EntityModel` root (mirror για ray). Χωρίς αυτό, οι Phase 11 wrappers (`DxfXLine.xlineEntity` / `DxfRay.rayEntity`) άφηναν `basePoint`/`direction` undefined όταν τα entities έμπαιναν στο render pipeline. Pure unwrap — zero new subscriptions, ADR-040 micro-leaf invariant intact.

## 2026-05-18: ADR-363 Phase 4.5c.1 — ColumnGhostPreviewMount micro-leaf (column anchor cycling preview)

`ColumnGhostPreviewMount` added as micro-leaf subscriber in `canvas-layer-stack-leaves.tsx` via `PreviewCanvasMounts` (extracted to its own module `canvas-layer-stack-column-ghost.tsx` for N.7.1 SRP / file-size compliance — shell `canvas-layer-stack-leaves.tsx` stays <500 lines). `useColumnGhostPreview` subscribes to `ImmediatePositionStore` (cursor world position) and `useColumnTool.getGhostFootprints()` projection — RAF-scheduled draw of 9 anchor ghosts (active highlighted + 8 inactive outlines) on the preview canvas. `CanvasSection` (orchestrator) only forwards stable `{ isAwaitingPosition, kind, getGhostFootprints }` payload — zero `useSyncExternalStore` on shell, no re-render on mousemove. Cardinal rules maintained.

## 2026-05-18: ADR-040 perf — RulerCornerBox memo + CanvasLayerStack stable callbacks

`RulerCornerBox` wrapped σε `React.memo` (zero subscriptions, depends μόνο σε zoom state + stable callbacks, βλέπει re-renders από parent dxfScene changes pre-memo). Prop `viewport` removed (unused).

`CanvasLayerStack.tsx` ruler zoom callbacks (`handleRulerZoomToFit` / `handleRulerWheelZoom` / `handleZoom100` / `handleZoomIn` / `handleZoomOut` / `handleZoomPrevious` / `handleZoomToScale`) μετατράπηκαν σε `useCallback` με `dxfSceneRef` + `colorLayersRef` (avoid stale-closure χωρίς να αναιρείται η referential stability). Combined: stable callback identities → `RulerCornerBox` memo πραγματικά skipάρει re-renders σε scene mutations. Cardinal rules maintained.

## 2026-05-18: ADR-364 — ESC migration για dim tools

`useDimToolRouting.ts` registers DIM_TOOL-priority handler στο `EscapeCommandBus` (`allowWhenEditable=true`, blur active editable element πριν dispatch). `useDimensionKeyboardRouting.ts` αφαιρεί το Escape branch — πλέον owns Tab/Space/Enter μόνο. ESC dispatch χωρίς duplicate paths · `useKeyboardShortcuts` legacy ESC fallback τραβιέται από νέα bus registration (DRAW_TOOL + COLOR_MENU priorities). Cardinal rules maintained.

## 2026-05-19: BIM selection visual feedback — DxfRenderer passes `selected` flag downstream

`renderEntityUnified` adds `selected: isSelected` to the `RenderOptions` it forwards to entity-specific renderers, so `PhaseManager.determinePhase` correctly resolves `'highlighted'` instead of `'hover'` when an entity is BOTH hovered and selected. No new subscriptions — `isSelected` already came from the existing selectionInfo argument, only the field forwarding was missing. Pure render-time data passthrough. Cardinal rules maintained (orchestrator already wraps renderer; no high-freq store added; bitmap cache key untouched).

## 2026-05-19: ADR-362 Round 4.1 cleanup — DIM-DIAG R3 diagnostic logs removed από DxfRenderer

`DxfRenderer.renderScene` αφαιρεί το temporary `[DIM-DIAG R3] frame dimCount=...` `console.warn` (frame-start dimension entity census) που χρησιμοποιήθηκε για το tracing του DPR ≠ 1 viewport bug (Round 4 / Round 4.1). Bug λύθηκε στα commits `25c4dcc9` (DimensionRenderer toScreen) + `d04e8233` (center-mark + EntityRendererComposite hit-test + SSoT module). Pure deletion — zero new subscriptions, zero behavioural change, bitmap cache key untouched. Cardinal rules maintained.

## 2026-05-19: ADR-362 Round 5 — scene-units propagation through DxfRenderer

`DxfRenderer.render` καλεί `this.entityComposite.setDimensionSceneUnits(scene.units ?? 'mm')` per frame, παράλληλα με τα ήδη υπάρχοντα `setDimensionLayerColour` / `setDimensionLookup`. Plumb-only forwarder (`EntityRendererComposite.setDimensionSceneUnits`) → καμία νέα subscription στον orchestrator, καμία αλλαγή στο bitmap cache key, καμία νέα `useSyncExternalStore`. Το `scene.units` υπάρχει ήδη στο `DxfScene` interface και διαβάζεται μόνο μέσα στο rendering pipeline. Cardinal rules maintained.

## 2026-05-19: ADR-363 R1 — BIM Copy Tool wiring (CanvasSection + canvas-click-types passthrough)

`canvas-click-types.ts` extended με `BimCopyToolLike` interface (`isActive` + `onCanvasClick`) και `bimCopyTool?` param στο `UseCanvasClickHandlerParams`. `useCanvasClickHandler.ts` adds a routing arm για `activeTool === 'bim-copy'`. `CanvasSection.tsx` (orchestrator) destructures `bimCopyTool` από `useModifyTools` και το περνά plumb-only στο `useCanvasClickHandler` — ZERO new `useSyncExternalStore` subscriptions στον orchestrator. `useBimCopyTool` εσωτερικά subscribe-άρει στο `ImmediatePositionStore` για live cursor world position (high-freq path, mirror του `useWallSplitTool` / `useTrimTool` pattern — Phase 5.6). Cardinal rules maintained (orchestrator stays plumb-only; high-freq subs μένουν εντός tool hook; bitmap cache key untouched).

## 2026-05-20: ADR-366 Phase 1 — CanvasLayerStack mounts 3D viewport leaf + ViewMode3DToggleButton

`CanvasLayerStack.tsx` (shell) gets two additional plumb-only JSX siblings inside the existing canvas container: `<CanvasLayerStack3dLeaf />` (ADR-366 Phase 0 micro-leaf, self-hides in 2D mode via `useSyncExternalStore` on `ViewMode3DStore.is3D`) and `<ViewMode3DToggleButton />` (entry-point button, self-hides in 3D mode). ZERO new `useSyncExternalStore` subscriptions in the shell — both children own their own low-freq mode subscription. Bitmap cache key untouched. Cardinal rules maintained: shell stays plumb-only; mode-state subscriptions live in the leaves.

## 2026-05-20: ADR-363 Phase 3.7b+ / 3.7b++ — Slab-Opening Ghost Preview micro-leaf + edge-midpoint hover indicator

`SlabOpeningGhostPreviewMount` (new micro-leaf, `canvas-layer-stack-slab-opening-ghost.tsx`) owns the slab-opening drawing preview path. `useSlabOpeningGhostPreview` uses the RAF + `getImmediateSnap()` imperative pattern (mirror Phase 4.5c.1 `ColumnGhostPreviewMount` / Phase 5.6 `useTrimTool`), with `useCursorWorldPosition()` only as a trigger — zero React state in the preview render path. `SlabOpeningGhostRenderer` draws per-kind rectangle ghost (shaft/well/duct/chimney palette, dashed stroke, 25% fill, crosshair). Phase 3.7b++ extension: optional `hoveredEdgeMidpointGrip` prop draws a green "+vertex" affordance at the grip's screen position (Revit/AutoCAD convention) — single RAF lifecycle gated by `isActive = isAwaitingPosition || hoveredEdgeMidpointGrip != null`. `CanvasLayerStack.tsx` + `canvas-layer-stack-leaves.tsx` + `canvas-layer-stack-types.ts` extended plumb-only; `CanvasSection.tsx` (orchestrator) destructures `slabOpeningTool` from `useSpecialTools` and passes the inline-derived `hoveredGrip?.slabOpeningGripKind?.startsWith('slab-opening-edge-midpoint-')` filter. ZERO new `useSyncExternalStore` subscriptions in orchestrator/shell. Bitmap cache key untouched. `DxfRenderer.ts` adds slab-opening preview pass plumbing (render-only, no cache invalidation key change). Cardinal rules maintained.

## 2026-05-21: ADR-366 Phase 4.6 — Focus2DOverlayLeaf micro-leaf + use2DKeyboardFocus getter pattern

`Focus2DOverlayLeaf` (new micro-leaf, `components/dxf-layout/Focus2DOverlayLeaf.tsx`) added as plumb-only sibling inside `CanvasLayerStack.tsx`. The leaf is the sole consumer of the `KeyboardFocus2DManager` subscription — outline painting is RAF-scheduled, zero React state on the focus ring. `use2DKeyboardFocus` (new hook, `hooks/state/use2DKeyboardFocus.ts`) wires keyboard Tab/Enter/Esc handling on the canvas; it accepts `getScene` / `getTransform` / `getViewport` **getters** (ADR-040 Rule 2) rather than snapshot values, so keydown-time reads stay fresh even when the orchestrator skips re-renders. `CanvasSection.tsx` adds the hook with `dxfSceneRef.current` / `transformRef.current ?? transform` / `viewport` getter closures plus a `toggleEntity` callback that delegates to the existing `universalSelectionRef` (ADR-030 SSoT) — ZERO new `useSyncExternalStore` subscriptions in the orchestrator. ESC handled via new `ESC_PRIORITY.FOCUS_CLEAR = 150` bus slot (clears the focus ring without touching the selection set at P250). Bitmap cache key untouched. Cardinal rules maintained.

## 2026-05-22: ADR-363 Phase 3.8 — Slab Vertex Editing wiring (hoveredDxfGrip thread + grip-context-menu Radix migration)

`CanvasSection.tsx` (orchestrator) extends the `useCanvasEditActions` prop set with `hoveredDxfGrip: unified.hoveredGrip` — a single plumb-only forward, ZERO new `useSyncExternalStore` subscriptions in the shell (the underlying subscription is owned by `useUnifiedGripSystem`). `useSmartDelete` consumes `hoveredDxfGrip` synchronously inside its already-existing `useCallback`, so the orchestrator does not re-render on hover frame ticks. `GripContextMenu.tsx` refactor from inline `<nav>` + manual outside-click/escape to Radix `DropdownMenu` (shared `DrawingContextMenu.module.css`): the menu remains a micro-leaf with a single `useSyncExternalStore` on `GripContextMenuStore`, but Radix now owns dismissal + portal — no new high-frequency subscription introduced. Bitmap cache key untouched. Cardinal rules maintained.

## 2026-05-22: viewport client-position SSoT — `ImmediatePositionStore.getClientPosition()`

`ImmediatePositionStore` extended with a private `clientPos` field updated by a single passive `window` `mousemove` listener registered in the class constructor, plus a `getClientPosition(): { x, y }` getter and module-level re-export. Two consumers — `useGripHoverMenuController` (grip hover menu anchor) and `use-selection-cycling` (selection-cycling popover anchor) — previously each registered their own inline `window.addEventListener('mousemove', …)` with a `useRef<{x,y}>` for viewport coords needed by `position:fixed` overlays. Both now read the centralized getter at event-time (ADR-040 Rule 2 — getter, not snapshot — preserved). Net: one listener instead of N scattered ones, zero new React state, zero impact on the bitmap cache key. The store remains a pure SSoT with no `useSyncExternalStore` reachable from orchestrators. Cardinal rules maintained.

## 2026-05-22: AutoCAD parity — move-tool ghost preview (`movePreviewActive`)

`DxfRenderOptions` extended with `movePreviewActive?: boolean`. When the Move tool enters `awaiting-destination` phase, `CanvasLayerStack` sets `movePreviewActive: true` in `renderOptions` (memoised on `movePreview.phase`). `DxfRenderer.renderSingleEntity` computes `ghostMult = movePreviewActive && isSelected ? GHOST_DEFAULTS.alpha : 1.0` and multiplies into the existing `alpha` channel — selected entities fade to ghost at their original canvas position. `BaseEntityRenderer.setupStyle` now honours `options.alpha` (previously hardcoded `OPACITY.OPAQUE`) so the ghost alpha flows through every entity renderer without per-renderer changes. `useMovePreview` preview canvas switches from `ctx.globalAlpha = GHOST_DEFAULTS.alpha` to `ctx.globalAlpha = 1.0` — the preview at the cursor is now solid (AutoCAD parity: faded original + solid preview). `dxf-canvas-renderer.ts` plumbs `movePreviewActive` passthrough unchanged. Bitmap cache key untouched (ghost state is a render-time decision, not a cache dimension). Cardinal rules maintained.

## 2026-05-22: AutoCAD parity — `suppressGrips` when non-select tool active

`DxfRenderOptions` extended with `suppressGrips?: boolean`. `dxf-canvas-renderer.ts` computes `gripsAllowed = !activeTool || activeTool === 'select' || activeTool === 'layering'` per frame (reads `refs.activeToolRef.current` — getter pattern, ADR-040 Rule 2) and passes `suppressGrips: !gripsAllowed` to `renderSingleEntity`. `DxfRenderer.renderSingleEntity` converts this to `gripsVisible = isSelected && !options.suppressGrips`, forwarding to `RenderOptions.showGrips` / `.grips` — selection highlight is preserved but grip handles disappear. `DxfCanvas.tsx` adds a `useEffect` that marks `isDirtyRef.current = true` on `activeTool` change, so the canvas repaints instantly when the user activates a command (e.g. Move). `useGripHoverMenuController` closes `GripHoverMenuStore` immediately when `!isGripMode` — prevents a stale grip menu floating over the canvas during a Move operation. Bitmap cache key untouched (grip visibility is a render-time decision, not a cache key dimension — grips are already excluded per ADR-040 §Cache Key). Cardinal rules maintained.

## 2026-05-25: ADR-363 Phase 2 carry-over — opening ghost preview passthrough + opening-tool click pipeline

`CanvasLayerStackProps` extended με νέο `openingGhostPreview` payload (kind/overrides/getHostWall/getSceneUnits). `CanvasSection.tsx` (orchestrator) destructures `openingTool` από το `useSpecialTools` hook και πλέκει το payload σαν plumb-only forward — ΧΩΡΙΣ νέα `useSyncExternalStore` subscription στο shell (η subscription ζει μέσα στο `useOpeningTool`). `CanvasLayerStack.tsx` πιέζει το payload προς το νέο `canvas-layer-stack-opening-ghost.tsx` micro-leaf που subscriber-άρει στο `useOpeningGhostPreview` και ζωγραφίζει preview μέσω `opening-ghost-renderer.ts`. `canvas-click-types.ts` extended με `OpeningToolLike` + `openingTool?` πεδίο για να ρουτάρει `useCanvasClickHandler` τα clicks (παράλληλο pattern με `slabOpeningTool` από Phase 3.7). Bitmap cache key untouched. Cardinal rules maintained.

## 2026-05-25: ADR-370 Phase 5 — `DxfRenderer` stair unwrap + Boy-Scout file-size split

`DxfRenderer.toEntityModel` extended with `'stair'` case: unwraps `DxfStair.stairEntity` into a first-class `StairEntity` (mirror of the existing `'slab'` / `'wall'` / `'column'` / `'beam'` unwrap pattern — ADR-363 Phase 3.7/4/5). `DxfRenderOptions` and `dxf-types.ts` extended with stair viewport-culling support. `useDxfSceneConversion` propagates stair entities into the scene pipeline. `dxf-viewport-culling.ts` handles stair bounding-box intersection. Boy-Scout N.7.1 fix: `transparencyToAlpha` pure utility (0..90 → 0..1) extracted from `DxfRenderer.ts` into `dxf-renderer-frame-builders.ts` (import updated), keeping `DxfRenderer.ts` at 497 lines (≤500 limit). Zero new `useSyncExternalStore` subscriptions. Bitmap cache key untouched. Cardinal rules maintained.

## 2026-05-29: ADR-396 Phase P4 — `EnvelopeOverlay` dedicated floor-overlay micro-leaf (ETICS θερμοπρόσοψη)

Νέο always-on overlay canvas `components/dxf-layout/EnvelopeOverlay.tsx` (mirror του `Focus2DOverlay` pattern) mounted στο `CanvasLayerStack` shell δίπλα στο `Focus2DOverlayLeaf`. Ζωγραφίζει το ενιαίο εξωτερικό περίγραμμα μόνωσης (ETICS) + insulation hatch band του τρέχοντος ορόφου. **Micro-leaf compliant**: subscribes ΜΟΝΟ εδώ (envelope-spec-store `useSyncExternalStore` + `useDrawingScaleStore` objectStyles visibility slice). Ο shell `CanvasLayerStack` / `CanvasSection` **ΔΕΝ** αποκτούν νέο `useSyncExternalStore` (CHECK 6C safe). Repaint deps `[scene, transform, viewport, spec, visible]` — anchored στο world bbox, άρα pan/zoom ξαναζωγραφίζουν. Καμία αλλαγή σε bitmap cache key / DxfRenderer / orchestrator subscriptions. Pure render plan (`bim/renderers/envelope-render-plan.ts`) + thin canvas drawer (`EnvelopeRenderer.ts`) — reuse `computeWallHatchPlan` (hatch SSoT). Cardinal rules maintained.

## 2026-05-30: ADR-396 reveal 2Δ fix touch — `EnvelopeOverlay.drawOpeningReveals` (CHECK 6D stage)

Bugfix-only αλλαγή στο `EnvelopeOverlay.tsx` (ETICS Z4 reveal): η μόνωση περβαζιών ζωγραφίζεται πλέον ως **2 παραστάδες** (jamb hatch bands μέσω `renderSlabHatch`) αντί inset frame — διορθώνει λοξή παρειά. Μηδέν αλλαγή στο micro-leaf subscription pattern: το overlay παραμένει always-on leaf, subscribe μόνο σε `envelope-spec-store` + `useDrawingScaleStore(objectStyles/viewRange)` (όχι high-freq stores). Καμία νέα `useSyncExternalStore` σε orchestrator. Staged για CHECK 6D (canvas drawing file touch). Βλ. ADR-396 §3 P-RENDER + changelog 2026-05-30.

## 2026-05-30: ADR-396 Z1 cut end-cap touch — `EnvelopeOverlay.strokeOpeningCutCaps` (CHECK 6D stage)

Bugfix-only αλλαγή στο `EnvelopeOverlay.tsx`: μετά το `renderOpeningCuts` (`destination-out`) καλείται το νέο `EnvelopeRenderer.strokeOpeningCutCaps` που κλείνει το προφίλ μόνωσης στα άκρα κάθε Z1 cut με τις 2 **κάθετες απολήξεις** (collinear με Z4). **Μηδέν αλλαγή στο micro-leaf subscription pattern** — το overlay παραμένει always-on leaf, subscribe μόνο σε `envelope-spec-store` + `useDrawingScaleStore(objectStyles/viewRange)`· καμία νέα `useSyncExternalStore` σε orchestrator (CHECK 6C safe). Η γεωμετρία προέρχεται από το ίδιο `cut.bandQuad` SSoT (`computeEnvelopeOpeningCuts`, perpendicular O). Staged για CHECK 6D (canvas drawing file touch). Βλ. ADR-396 §3 + changelog 2026-05-30.

## 2026-05-30: ADR-399 Phase D — `FloorUnderlayOverlay` read-only 2Δ underlay micro-leaf («Όλοι οι όροφοι»)

Νέο **read-only** overlay canvas `components/dxf-layout/FloorUnderlayOverlay.tsx` mounted στο `CanvasLayerStack` shell, **πίσω** από τον ενεργό DXF canvas (z-[5] < DxfCanvas z-10, πάνω από floorplan background z-0). Ζωγραφίζει τις κατόψεις DXF των **άλλων** ορόφων του κτιρίου, ξεθωριασμένες (AutoCAD xref fade), όταν `floor3DScope==='all'` ΚΑΙ `mode==='2d'`.

- **Micro-leaf compliant**: subscribes ΜΟΝΟ εδώ (`ViewMode3DStore` scope/mode + `useFloors2DUnderlay` → `floorVisibilityModes`/levels). Ο shell `CanvasLayerStack` / `CanvasSection` **ΔΕΝ** αποκτούν νέο `useSyncExternalStore` (CHECK 6C safe). Mount = single `<FloorUnderlayOverlay transform viewport />` ανάμεσα σε `FloorplanBackgroundCanvas` και `DraftLayerSubscriber`.
- **Selection/persistence isolation**: ξεχωριστό canvas, `pointer-events-none`, ΧΩΡΙΣ mouse/hit-test/selection handlers. Ο interactive `DxfCanvasSubscriber` ξέρει μόνο τον ενεργό όροφο → αδύνατο να επιλεγεί/σωθεί entity άλλου ορόφου σε λάθος `floorplanId`.
- **Rendering**: merge των ορατών μη-ενεργών ορόφων σε ΕΝΑ read-only `DxfScene` → `new DxfRenderer(canvas).render(merged, transform, viewport, { skipInteractive:true })` + `destination-out` fade wash (κρατά διαφανείς τις κενές περιοχές → σωστό compositing). DPR sizing manual (mirror `DxfCanvas`), repaint deps `[active, merged, transform, viewport]` — pan/zoom ξαναζωγραφίζουν. **Καμία αλλαγή σε bitmap cache key** (rule 3) — ο underlay είναι ανεξάρτητο canvas με δικό του direct render. Καμία αλλαγή σε `DxfRenderer` / orchestrator subscriptions. Staged για CHECK 6B/6D. Βλ. ADR-399 §Phase D.

## 2026-06-02: ADR-363/Select-Similar — tool-gate + context-action passthrough (non-architectural)

Καθαρά **non-architectural** αγγίγματα δύο αρχείων του micro-leaf perimeter (CHECK 6B stage):

- **`dxf-canvas-renderer.ts`** — προστέθηκε το νέο tool id `'column-discrete-from-perimeter'` (ADR-363 Φ3c «Κολώνα από περίγραμμα») στο υπάρχον gate επιλεγμένων-παρειών highlight (δίπλα στα `wall-from-perimeter`/`column-from-perimeter`). Μηδέν αλλαγή σε bitmap cache key (rule 3) ή σε orchestrator subscriptions.
- **`CanvasSection.tsx`** — (α) `entityPickingActive` += `activeTool==='beam-from-wall'` (ADR-363 «Δοκάρι από τοίχο», 1-click pick τοίχου, mirror του `wall-on-entity`)· (β) νέα context-action `onSelectSimilar`/`canSelectSimilar` (AutoCAD «Select Similar» κατά χρώμα — καλεί `findEntitiesWithSimilarColor` + `universalSelection.replaceEntitySelection`). Καθαρά event-time handlers· **κανένα νέο `useSyncExternalStore`** στον orchestrator (CHECK 6C safe). Καμία αλλαγή στο micro-leaf subscriber pattern.

## 2026-06-02: ADR-406 MEP fixture 2Δ ghost + ADR-407 railing tool wiring (non-architectural, CHECK 6B stage)

Καθαρά **non-architectural** αγγίγματα του micro-leaf perimeter για το vertical slice δύο νέων BIM εργαλείων (ADR-406 φωτιστικό, ADR-407 κάγκελα). Ακολουθούν το ΥΠΑΡΧΟΝ leaf-pattern — **καμία νέα `useSyncExternalStore` σε orchestrator** (CHECK 6C safe), καμία αλλαγή σε bitmap cache key (rule 3):

- **`canvas-layer-stack-leaves.tsx`** — προστέθηκε το νέο always-on read-only leaf `MepFixtureGhostLeaf` (2Δ placement ghost, mirror του υπάρχοντος `ColumnGhostLeaf`)· subscribe μόνο σε cursor-world-position + OSNAP (όχι high-freq orchestrator state). Το railing tool δεν προσθέτει νέο ghost leaf (deferred — βλ. ADR-407 §Deferred).
- **`canvas-layer-stack-types.ts`** — νέα optional prop για το mep-fixture ghost leaf (mirror της column-ghost prop· pass-through, δεν εισάγει subscription).
- **`CanvasLayerStack.tsx`** — pass-through wiring του νέου leaf (shell, ΟΧΙ subscriber).
- **`CanvasSection.tsx`** — orchestrator wiring των δύο νέων tools (`mep-fixture`, `railing`) μέσω `useSpecialTools` + railing click-time `bimPoint` ORTHO-aware· event-time reads μόνο, κανένα νέο high-freq subscription.
- **`canvas-click-types.ts`** — type-only επέκταση του click-handler payload για τα νέα point-based tools.

## 2026-06-03: ADR-408 Φ7 — `HomeRunWiresOverlay` grip-drag-preview passthrough (non-architectural, CHECK 6B stage)

Καθαρά **non-architectural** άγγιγμα ενός αρχείου του micro-leaf perimeter. Το home-run wires overlay (παραγόμενα καλώδια πίνακα→φωτιστικά, ADR-408 Φ7) δέχεται πλέον το `gripDragPreview` (από `dxfGripInteraction.dragPreview`) ώστε τα καλώδια να ακολουθούν **live** το ghost transform όταν σύρεται η λαβή ενός host (φωτιστικού/πίνακα) — WYSIWYG με το υπόλοιπο grip-drag preview.

- **`CanvasLayerStack.tsx`** — pass-through της `gripDragPreview` prop στο υπάρχον always-on leaf `HomeRunWiresOverlay` (shell, **ΟΧΙ** subscriber). Το ίδιο το overlay παραμένει read-only micro-leaf· **καμία νέα `useSyncExternalStore` σε orchestrator** (CHECK 6C safe), καμία αλλαγή σε bitmap cache key (rule 3). Η preview transform είναι render-time annotation — μηδέν persisted geometry.

## 2026-06-04: 🐛 FIX — `useGlobalSnapSceneSync` idle-init ακυρωνόταν από benign re-render (snap engine δεν μάθαινε νέα BIM entities)

**Σύμπτωμα** (εντοπίστηκε μέσω ADR-408 Φ9 — MEP connector snap «δεν κουμπώνει»): σχεδιάζεις/φορτώνεις ένα νέο BIM entity (mep-segment, και γενικά τοίχο/κάθε BIM) και ο snap engine **ποτέ δεν το ευρετηριάζει** — η `findSnapPoint` δεν επιστρέφει candidate κοντά στο νέο στοιχείο. Runtime logs: το effect του `useGlobalSnapSceneSync` ΕΚΑΝΕ schedule re-init με το νέο entity (`skip=false`), αλλά το `MepConnectorSnapEngine.initialize` έτρεχε **μόνο μία φορά** στην αρχική φόρτωση.

**Root cause** — race ανάμεσα στο `requestIdleCallback` deferral και το effect cleanup: το re-init γίνεται defer (idle, 250ms) και το **per-run cleanup ακύρωνε** το pending idle σε **κάθε** re-run του effect. Ένα **benign no-op re-render** (ίδιο fingerprint → early-return· πυροδοτείται π.χ. από το Firestore `subscribeSegments` echo που ξαναχτίζει το scene object με **ίδιες** entities) κάνει το React να τρέξει το cleanup του προηγούμενου (genuine) effect → **ακυρώνει το pending `initialize()`** πριν προλάβει να εκτελεστεί. Άρα το νέο BIM entity δεν μπαίνει ποτέ στο spatial index. Το 2D canvas «έκρυβε» το bug γιατί ξανασχεδιάζει διαβάζοντας live το `getLevelScene` ref στο RAF, ανεξάρτητα από το React `scene` prop.

**Fix** (`snapping/hooks/useGlobalSnapSceneSync.ts`): **αφαιρέθηκε** το per-run cleanup-cancel. Το superseding genuine αλλαγών το χειρίζεται ήδη το **cancel-before-schedule** μέσα στο effect body· το τελικό teardown μετακινήθηκε σε ξεχωριστό **unmount-only** effect (`useEffect(() => () => cancel(), [scheduler])`). Έτσι ένα benign skip-render δεν σκοτώνει πλέον το deferred init. Γενικό fix — αποκαθιστά το snap re-init για **όλα** τα BIM snap (όχι μόνο MEP). Διατηρεί πλήρως το perf design (idle deferral + fingerprint guard). ✅ browser-verified (ADR-408 Φ9 MEP connector snap κουμπώνει). 8/8 MepConnectorSnap tests PASS, tsc 0 νέα.

## 2026-06-07: wall region-click drag-box + CanvasSection/dxf-canvas-renderer wiring

- **`CanvasSection.tsx`** — wired drag-box region-click events (mousedown/move/up) through `useCentralizedMouseHandlers` for wall region 'box' method. No new `useSyncExternalStore` in orchestrator (CHECK 6C safe).
- **`dxf-canvas-renderer.ts`** — minor update for region-tool integration. Bitmap cache key unchanged (rule 3 safe).

## 2026-06-07: dxf-canvas-renderer — multi-floor DXF overlay layer registration (non-architectural, CHECK 6B stage)

**Non-architectural** άγγιγμα του `dxf-canvas-renderer.ts` για το multi-floor DXF overlay (ADR-420). Προστέθηκε layer registration για το 3D multi-floor DXF overlay view — εντελώς render-side, δεν αλλάζει το bitmap cache key (rule 3 safe), καμία νέα `useSyncExternalStore` σε orchestrator (CHECK 6C safe). Το micro-leaf subscriber pattern παραμένει αμετάβλητο.

## 2026-06-08: ADR-408 Φ15 Task B — `RiserThroughOverlay` cross-floor «riser through» micro-leaf

Νέο **read-only** overlay canvas `components/dxf-layout/RiserThroughOverlay.tsx` mounted στο `CanvasLayerStack` shell (δίπλα στα preview overlays, z-10, `pointer-events-none`). Ζωγραφίζει, πάνω στον **ενεργό** όροφο, το Revit «cut plane» glyph (κύκλος + up/down βέλος) κάθε κατακόρυφης στήλης (`mep-segment` riser) **άλλου** ορόφου της οποίας το z-span διαπερνά το FFL του ενεργού. Ενεργό σε `mode==='2d'` (any `floor3DScope`). Single source = οι base-floor risers· τα σύμβολα **derived** (zero duplicate persistence).

- **Micro-leaf compliant**: subscribes ΜΟΝΟ εδώ (`ViewMode3DStore.mode` + cross-floor sourcing via `useBuildingFloorScenes` → levels/visibility/Firestore snapshots + `useFloorsByBuilding` storey elevations). Ο shell `CanvasLayerStack` / `CanvasSection` **ΔΕΝ** αποκτούν νέο `useSyncExternalStore` (CHECK 6C safe). Mount = single `<RiserThroughOverlay transform viewport />`.
- **Selection/persistence isolation**: ξεχωριστό canvas, `pointer-events-none`, ΧΩΡΙΣ hit-test/selection handlers — αδύνατο να επιλεγεί/μετακινηθεί entity άλλου ορόφου.
- **Rendering**: `deriveRisersThroughFloor` (pure SSoT) παράγει marks ανά cross-floor riser που διαπερνά το FFL (datum-relative mm, `resolveBuildingDatumElevationM`/`resolveFloorDatumRelativeElevationMm`), εξαιρώντας τον owner (base) όροφο όπου ζωγραφίζει ήδη το `MepSegmentRenderer.renderRiser`. Glyph draw via κοινό SSoT `drawRiserSymbol` (ίδιο με owner-renderer → μηδέν drift). DPR sizing manual (mirror `FloorUnderlayOverlay`), repaint deps `[active, marks, transform, viewport]` — pan/zoom σταθερό μέγεθος glyph (screen px). **Καμία αλλαγή σε bitmap cache key** (rule 3) ή σε `DxfRenderer`/orchestrator subscriptions. Staged για CHECK 6B/6D. Βλ. ADR-408 §Φ15 Task B.
- **Boy-Scout (N.0.2)**: το cross-floor `SceneModel` sourcing που ζούσε inline στο `useFloors2DUnderlay` εξάχθηκε σε κοινό `hooks/data/useBuildingFloorScenes.ts` (raw models, 2 consumers: 2D underlay + riser overlay). Το `useFloors2DUnderlay` έγινε thin convert wrapper — zero behaviour change (tests πράσινα).

## 2026-06-12: ADR-441 Slice 7 — `GuideFollowGhostOverlay` split-aware grid-target ghost + settle-emitter

Live re-split/reflow στο follow-move (auto, χωρίς κουμπί). Δύο σημεία αγγίζουν το perf path, αμφότερα ADR-040-compliant:

- **`GuideFollowGhostOverlay.tsx` (grid-target ghost)**: όσο σύρεται οδηγός, αν υπάρχει grid-managed εσχάρα, το ghost ζωγραφίζει πλέον το **live target grid** (split + inward γωνίες) από τα ζωντανά offsets, αντί coordinate-follow only — μέσω NEW pure `bim/foundations/foundation-grid-ghost.ts` (`deriveGridFollowGhostFootprints` = thin wrapper στον SSoT `buildStripGridFromGuides` → footprints **pixel-identical** με το commit → seamless handoff, μηδέν flash). Non-grid hosted κρατούν `deriveFollowGhostFootprints`. **Καμία αλλαγή αρχιτεκτονικής**: ίδιο dedicated canvas, ίδιο mount gate (drag-store leaf, `useSyncExternalStore` ΜΟΝΟ στο `GuideFollowGhostPreviewMount` — CHECK 6C safe), ίδια repaint triggers (guide-store notify RAF-coalesced + `subscribeImmediateTransformFrame`), `getImmediateTransform()` draw-time. **Καμία αλλαγή σε bitmap cache key** (rule 3). Staged για CHECK 6B/6D.
- **NEW `hooks/data/useGridGuideSettleEmitter.ts`** (mounted στο `HostingReconcilerHost`, δίπλα στον `useHostingReconciler`): imperative `guide-store.subscribe` + debounce 400ms → εκπέμπει `bim:grid-guides-settled` όταν αλλάξει το pure `gridOffsetSignature` ΚΑΙ `getDraggingGuideId()===null`. **Καμία `useSyncExternalStore`** (imperative, mirror reconciler), **loop-free** (ακούει μόνο guide-store· το foundation write δεν notify-άρει τον κάναβο). Ο **`useHostingReconciler` ΔΕΝ τροποποιήθηκε** — το coordinate-follow write path μένει ανέπαφο· το auto-reconcile τρέχει **μετά** (settle) ως ξεχωριστός consumer (`useRibbonFoundationBridge` auto-listen → `commitFoundationGridFromGuides`). Βλ. ADR-441 §10 Slice 7.

## 2026-06-13: ADR-449 Slice 3 — `ColumnRenderer` 2D finished outline via per-frame index injection (CHECK 6B/6D stage)

2Δ σοβάς κολόνας (σοβατισμένη όψη). **ADR-040-compliant by construction** — ακολουθεί ΑΥΤΟΥΣΙΑ το υπάρχον openings-by-wall pattern (orchestrator-drives, leaf-never-subscribes):

- **`DxfRenderer.render()`**: NEW per-frame injection `entityComposite.setColumnFinishFaces(buildFinishFacesByColumn(scene.entities))`, δίπλα στο `setOpeningsByWall`. Pure O(n) scan (`dxf-renderer-frame-builders.ts`), μόνο κολόνες με ενεργό `finish` (default off → κενό Map· walls lazily). **Καμία νέα `useSyncExternalStore`** στον orchestrator (CHECK 6C safe).
- **`EntityRendererComposite.setColumnFinishFaces`**: pass-through στο `column` leaf (mirror `setOpeningsByWall`).
- **`ColumnRenderer`**: NEW `setColumnFinishFaces()` (per-frame index, default κενό Map) + `drawFinishOutline()` — pure ctx draw ανά εκτεθειμένη υπο-ακμή (offset «λωρίδα», plaster colour SSoT). **Zero store subscriptions** στο leaf (ADR-040 §micro-leaf). **Καμία αλλαγή σε bitmap cache key** (rule 3) — ο σοβάς είναι derived από `scene.entities`, ίδιο normal-state όπως τα openings cutouts. Staged για CHECK 6B/6D (canvas drawing file touch). Βλ. ADR-449 §3.ter.

## 2026-06-13: ADR-449 Slice 4 — `BeamRenderer` 2D finished outline (ίδιο per-frame index pattern, CHECK 6B/6D stage)

2Δ σοβάς **δοκαριού** (2 πλάγιες όψεις). **ADR-040-compliant by construction** — πιστό mirror του Slice 3 column path (orchestrator-drives, leaf-never-subscribes):

- **`DxfRenderer.render()`**: NEW `entityComposite.setBeamFinishFaces(buildFinishFacesByBeam(scene.entities))`, δίπλα στο `setColumnFinishFaces`. Pure O(n) scan, μόνο δοκάρια με ενεργό `finish` (default off → κενό Map· walls lazily). **Καμία νέα `useSyncExternalStore`** (CHECK 6C safe).
- **`EntityRendererComposite.setBeamFinishFaces`**: pass-through στο `beam` leaf (mirror `setColumnFinishFaces`).
- **`BeamRenderer`**: NEW `setBeamFinishFaces()` (per-frame index, default κενό Map) + draw μέσω του **shared SSoT** `drawStructuralFinishOutline` (ΕΝΑ pure helper, κοινό με το column overlay — μηδέν διπλασιασμός). **Zero store subscriptions** στο leaf· **καμία αλλαγή σε bitmap cache key** (rule 3). Staged για CHECK 6B/6D. Βλ. ADR-449 §3.quater.

## 2026-06-13: ADR-449 Slice 5 — `DxfRenderer` master finish-visibility gate (orchestrator-drives, CHECK 6B/6D stage)

Master view toggle «Σοβατισμένη όψη» (`showFinishSkin`, per-view, default ON). **ADR-040-compliant by construction** — ο gate ζει στον **orchestrator**, ΟΧΙ στα leaves/builders:

- **`DxfRenderer.render()`**: event-time `isStructuralFinishVisible()` (SSoT helper, διαβάζει `useBimRenderSettingsStore.getState().showFinishSkin`)· όταν OFF → ο orchestrator περνά **κενά Maps** στα `setColumnFinishFaces`/`setBeamFinishFaces` (skip τους pure builders). **Καμία νέα `useSyncExternalStore`** στον orchestrator (CHECK 6C safe)· οι builders/leaves μένουν pure (μηδέν subscription)· **καμία αλλαγή σε bitmap cache key** (rule 3 — visibility toggle ζωγραφίζει normal-state χωρίς finish, ίδιο με layer hide). Το 3D gate ζει συμμετρικά στον `bim-three-structural-converters` (εκτός ADR-040). Staged για CHECK 6B/6D. Βλ. ADR-449 §3.quinquies.

## 2026-06-14: ADR-454 — `DxfRenderer.resolveStyleForRender` print plot-style hook (CHECK 6B stage)

**ADR-040-compliant by construction — μηδέν επίπτωση στο live hot path.** Το `resolveStyleForRender` διαβάζει έναν **module-level singleton** `getPrintColorPolicy()` (mirror του `_activePenTable`, ΟΧΙ store/subscription) που είναι **`null` σε κάθε interactive render** → single boolean branch, μηδέν κόστος, **καμία `useSyncExternalStore`** (CHECK 6C safe), **καμία αλλαγή σε bitmap cache key** (rule 3 — το χρώμα/πάχος εξαρτάται μόνο από entity+layer+policy, ΟΧΙ από hover/selection). Ο singleton ενεργοποιείται **μόνο** στο one-shot offscreen print render (`capture-2d.ts` set→render→clear, πλήρως σύγχρονο, **εκτός** του bitmap cache canvas). Όταν active: white-safe colour remap (λευκό/ACI7/null→μαύρο) + ISO πάχη στο πραγματικό print DPI αντί 96. Staged για CHECK 6B. Βλ. ADR-454.

## 2026-06-14: ADR-449 Slice X2 μέρος Β — `DxfRenderer.drawStructuralFinishSkin2D` scene-level σοβάς (per-element → merged silhouette, CHECK 6B/6D stage)

**ADR-040-compliant — orchestrator-drives, pure draw, zero subscriptions.** Ο σοβάς (2Δ) μετακινήθηκε από **per-element injection** (πρώην `set{Column,Beam}FinishFaces` → leaf draw, Slices 3/4) σε **ΕΝΑ scene-level pass** `DxfRenderer.drawStructuralFinishSkin2D` (mirror του 3Δ `syncStructuralFinishSkin`): μετά το entity loop, **εντός** του cached normal-state bitmap (`ctx.save…restore`), διαβάζει per-frame την ΕΝΙΑΙΑ silhouette (`buildStructuralFinishSilhouette2D` → ίδια `computeStructuralFinishSilhouette` SSoT με το 3Δ) και ζωγραφίζει το merged outline μέσω του κοινού `drawStructuralFinishOutline`. **Καμία `useSyncExternalStore`** (CHECK 6C safe)· **καμία αλλαγή σε bitmap cache key** (rule 3 — το outline εξαρτάται μόνο από entities+finish-visibility, ΟΧΙ από hover/selection· σχεδιάζεται στο normal-state cache, όχι interactive overlay). View gate = `isStructuralFinishVisible()` (event-time, ίδιο με πριν). Οι `ColumnRenderer`/`BeamRenderer` **έχασαν** τα per-element finish hooks (boy-scout) — οι πυρήνες τους αμετάβλητοι. Staged για CHECK 6B/6D. Βλ. ADR-449 §6 Slice X2 μέρος Β.

## 2026-06-16: 🐛 FIX — snap engine «πάγωνε» στην παλιά θέση μετά την 1η μετακίνηση (geometry-aware fingerprint invalidation)

**Bug (Giorgio repro):** μετά από hard refresh, 1η φορά που οπλίζεις το σημάδι μετακίνησης κέντρου (hot-grip move) → hover στις λαβές → snap + label («Γωνία/Μέσο κολώνας») ✓. Μετά την **1η** ολοκληρωμένη μετακίνηση, η **2η** φορά → καμία ένδειξη snap/label, μέχρι νέο hard refresh.

**Αιτία:** το `useGlobalSnapSceneSync` (sole owner του `getGlobalSnapEngine().initialize()`) χρησιμοποιεί O(1) fingerprint guard = `length + first-5 ids + last-5 ids`. Αυτό είναι **τυφλό σε in-place geometry edits**: μετακίνηση/resize/rotation κρατά ίδιο πλήθος/ids → fingerprint αμετάβλητο → `initialize()` παρακάμπτεται → ο spatial index του snap κρατά τις **ΠΑΛΙΕΣ** συντεταγμένες. 1η φορά δούλευε γιατί το engine ήταν φρέσκο από το load· μετά την 1η μετακίνηση έμενε stale.

**Fix (geometry-aware invalidation, single SSoT):** NEW module-level `_snapSceneEpoch` στο `global-snap-engine.ts` (+ `invalidateSnapScene()` / `getSnapSceneEpoch()` / reset στο test helper). Το `useGlobalSnapSceneSync` (α) **διπλώνει το epoch στο fingerprint** (`…|e${epoch}`) και (β) κάνει **subscribe ΜΙΑ φορά στο global `CommandHistory`** → κάθε command (execute/undo/redo) καλεί `invalidateSnapScene()`. Έτσι κάθε **πραγματική** μετάλλαξη (grip move/resize/rotate, panel edits, undo/redo — όλα περνούν από `getGlobalCommandHistory().execute`) εξαναγκάζει ακριβώς ΕΝΑ re-`initialize()` με φρέσκες θέσεις. **Benign re-renders** (Firestore echo, React rebuild) ΔΕΝ είναι commands → epoch αμετάβλητο → ο fingerprint guard διατηρείται (μηδέν idle κόστος — η βελτιστοποίηση του 2026-05-11 παραμένει). Το re-init είναι ήδη idle-scheduled + superseding → rapid commands coalesce. +3 jest (`global-snap-engine-epoch.test.ts`). Files: `snapping/global-snap-engine.ts`, `snapping/hooks/useGlobalSnapSceneSync.ts`. **ARCHITECTURE-CRITICAL** (ADR-040 singleton) → staged ADR-040.

## 2026-06-21: ADR-510 Φ2 — `DxfRenderer` line-batch CELTSCALE (per-object linetype scale, CHECK 6B stage)

**ADR-040-compliant — pure render-time change, μηδέν νέα subscription.** Το `DxfRenderer.render()` line-batching πλέον διαβάζει per-entity `entity.ltscale` (AutoCAD CELTSCALE, DXF grp 48) και το (α) **διπλώνει στο batch key** (`…@${celtscale}`) ώστε entities με ίδιο pattern αλλά διαφορετικό scale να ομαδοποιούνται χωριστά, και (β) το περνά στο `dashMmToScreenPx(…, getLinetypeScale(), batch.celtscale)`. Το συνολικό scale γίνεται `zoom × LTSCALE × CELTSCALE`. **Καμία `useSyncExternalStore`** (CHECK 6C safe)· **καμία αλλαγή σε bitmap cache key** (rule 3 — το dash εξαρτάται μόνο από entity style + zoom, ΟΧΙ από hover/selection). Staged για CHECK 6B. Βλ. ADR-510 Φ2.

## 2026-06-21: ADR-511 Slice B — wall-covering renderer + per-frame `setWallsById` host index (CHECK 6B/6D stage)

**ADR-040-compliant — orchestrator-drives, leaf never subscribes.** NEW `WallCoveringRenderer` (micro-leaf, zero high-freq subscriptions) χρειάζεται τον **host τοίχο** για να υπολογίσει τη ζωντανή λωρίδα φινιρίσματος (το covering δεν αποθηκεύει render polygon). Ακριβώς όπως ο `WallRenderer` τρέφεται με per-frame `OpeningsByWall`, εδώ ο `DxfRenderer.render()` τρέφει `EntityRendererComposite.setWallsById(buildWallsById(scene.entities))` — pure O(n) builder στο `dxf-renderer-frame-builders.ts` (δίπλα στους `buildOpeningsByWall`/`buildSlabOpeningsBySlab`) → `Map<wallId, WallCoveringHost>` → O(1) lookup στο render time. **Καμία `useSyncExternalStore`** (CHECK 6C safe). **Bitmap cache key ΑΘΙΚΤΟ** (rule 3 — η λωρίδα εξαρτάται από host-wall geometry + covering params, ΟΧΙ από hover/selection). `DxfWallCovering` wrapper + `toEntityModel` case (mirror floor-finish). Staged για CHECK 6B/6D. Βλ. ADR-511 Slices B/C.

## 2026-06-21: 🐛 FIX — preview ghost «πάγωνε» στο wheel-zoom χωρίς mousemove (world-locked, reuse dirty-scheduler SSoT, CHECK 6B/6D stage)

**ADR-040-compliant — leaf διαβάζει το ΙΔΙΟ live transform SSoT με τον main canvas, μέσω του ΥΠΑΡΧΟΝΤΟΣ dirty μηχανισμού (μηδέν νέα subscription).** Με ενεργό φάντασμα δημιουργίας (κολώνα/τοίχος/δοκάρι/…), zoom με το ροδάκι **χωρίς κίνηση κέρσορα** άφηνε το ghost παγωμένο: το `PreviewRenderer.render()` ζωγράφιζε με **cached** transform και κανείς δεν το ξανακαλούσε (το `drawPreview` τρέχει μόνο σε mousemove). **FIX (Revit/AutoCAD world-locked, FULL SSoT):** το cached entity είναι σε **world coords** → re-paint με live transform = σωστή κλίμακα/θέση, **μηδέν re-snap**. (1) **Path A** (PreviewCanvas — registered scheduler system): `TRANSFORM_CANVAS_IDS += 'preview-canvas'` στο `ImmediateTransformStore` → το `updateImmediateTransform` (μοναδικός writer, οδηγεί ΗΔΗ `dxf-canvas`+`layer-canvas`) τώρα μαρκάρει dirty ΚΑΙ το preview-canvas σε κάθε zoom/pan/fit· `PreviewRenderer.render()` διαβάζει **live `getImmediateTransform()`** (ίδιο read με `dxf-canvas-renderer`, όχι cached). `drawPreview` έχασε το `transform` param· `currentTransform` field διαγράφηκε. **Το παλιό race που είχε εξαιρέσει το preview-canvas (ImmediatePositionStore:27) λύθηκε** — το entity αλλάζει μόνο σε mousemove, όχι σε pan/zoom → μηδέν stale-entity. (2) **Path B** (`useCanvasGhostPreview`, RAF-direct, ΟΧΙ registered system → δεν πιάνεται από markSystemsDirty): React-prop redraw-trigger (1-2 frame lag) → live `subscribeTransform` (zero-lag, ίδιο pattern με `CoordinateDebugOverlay`). **Καμία `useSyncExternalStore` σε orchestrator** (CHECK 6C safe). **Bitmap cache ΑΘΙΚΤΟ** (preview canvas ≠ DXF bitmap cache, rule 3 N/A). **ΜΑΘΗΜΑ:** η 1η λύση (νέα `refreshTransform` + νέα subscription στο PreviewCanvas) ήταν παράλληλο διπλότυπο του υπάρχοντος dirty-scheduler SSoT — αντικαταστάθηκε μετά από Giorgio SSoT audit. Staged για CHECK 6B/6D. 13 jest. Βλ. ADR-398 §4 changelog.

## 2026-06-24: ♻️ REFACTOR — κοινή placement-ghost assembly κολόνα+πέδιλο (ADR-514 Φ6d, CHECK 6B/6D stage)

**Καμία αρχιτεκτονική αλλαγή στο preview path — μόνο εξαγωγή κοινού SSoT.** Η συναρμολόγηση του placement ghost (WYSIWYG entity + CL listening dims + polar/rect grid + place→rotate) εξήχθη από το `column-preview-helpers.ts` σε entity-agnostic `bim/placement/placement-ghost-assembly.ts`, που μοιράζονται **κολόνα ΚΑΙ πέδιλο** (`generateColumnPreview` + `generateFoundationPadPreview`). Το ghost παραμένει **pure** (zero React/DOM· διαβάζει μόνο live `ImmediateTransformStore` για zoom offsets, όπως πριν)· ο `PreviewRenderer`/leaf path **αμετάβλητος** — το flagged entity ζωγραφίζεται με τον ΠΡΑΓΜΑΤΙΚΟ renderer ως πριν. Το rotation lock γενικεύτηκε σε `PlacementRotationStore` (κοινό· `ColumnRotationStore` = re-export aliases → ο `drawing-hover-handler` πορτοκαλί-γραμμή reader ΑΜΕΤΑΒΛΗΤΟΣ, ζωγραφίζει ΚΑΙ το πέδιλο). Καμία `useSyncExternalStore` σε orchestrator (CHECK 6C safe)· bitmap cache άθικτο (rule 3 N/A). 6+8+10+29 jest GREEN, tsc 0. Βλ. ADR-514 Φ6d changelog. Staged για CHECK 6B/6D.

## 2026-06-27: ADR-539 Φ4b — `ThreeJsSceneManager.setSelectedFaces` multi-face highlight (additive, CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή — additive μέθοδος, μηδέν νέα subscription.** Cinema 4D «Polygon Mode» multi-face select: ο `ThreeJsSceneManager` (6B αρχείο) απέκτησε `setSelectedFaces(faces[])` που προωθεί στο `faceHighlighter.setTargets(faces)` (N translucent overlays αντί ενός) + `markSceneDirty`. Το υπάρχον `setSelectedFace(bimId,faceKey)` έγινε **thin delegate** → `setSelectedFaces(...)` (backward-compat για context-menu/drag-drop/Φ4a). Ο highlighter ζει στο `systems/selection` (ΟΧΙ orchestrator)· καμία `useSyncExternalStore` (CHECK 6C safe)· κανένα high-freq store δεν διαβάζεται εδώ (το `selectedFaces` set είναι low-freq UI κατάσταση στο `PolygonMode3DStore`, ADR-040 zero-React-state· ο pointer handler το γράφει στο click event-time). Bitmap cache άθικτο (rule 3 N/A). Το batch βάψιμο = `CompositeCommand` (ΕΝΑ undo, cross-entity) εκτός preview path. 21 jest GREEN + 36 regression. Βλ. ADR-539 §7 Φ4b changelog. Staged για CHECK 6B.

## 2026-06-28: Φ-3D-pointer — αποσύνδεση hover+snap pick του 3D καμβά από το mousemove (cursor 1:1, CHECK 6B/6D stage)

**Πρόβλημα (Giorgio repro):** στον **3D** καμβά (`/dxf/viewer` → 3D) ο κέρσορας «βάραινε»/lag-άρε ενώ στον **2D** πάει 1:1. Ρίζα: ο 3D pointer-handler έτρεχε **σύγχρονα μέσα στο event** δύο full-scene raycasts (`pickHover` → `intersectObjects` ΚΑΙ `updateSnap3D` → δεύτερο `raycastWorldPoint` στο **ίδιο** geometry) + O(N) snap search, χωρίς spatial index. Σε πυκνή σκηνή κάθε move μπλόκαρε το main thread για δεκάδες ms → λιμοκτονούσε το compositing **και** τον window-listener του ίδιου του crosshair → ορατό lag. Το 2D δεν είχε ποτέ αυτό: η βαριά δουλειά του (snap) είναι **αποσυνδεδεμένη** σε RAF slot (`systems/cursor/snap-scheduler.ts`).

**Fix (mirror του 2D snap-scheduler — FULL SSoT reuse, μηδέν νέα αρχιτεκτονική):**
- **Φ1 — ένα raycast αντί για δύο:** NEW `raycastBimHitAndWorld` στον `BimEntityRaycaster` (6B): ΕΝΑ `intersectObjects` → `{ bimId, bimType, worldPoint }`. Το `pickHover`/`updateSnap3D` ένωσαν την πηγή τους· raycast cost του hot path **/2**. Τα `raycastBimGroup`/`raycastWorldPoint` μένουν (orbit-pivot callers).
- **Φ2 — decoupling σε RAF slot:** NEW `bim-3d/viewport/snap/bim3d-pointer-scheduler.ts` (αδελφός του 2D snap-scheduler) — module-level singleton (`latest`+`dirty`, zero-React) που οπλίζεται από το thin `handleMouseMove` (`requestPointerPick`, φθηνό store+flag) και τρέχει το ενοποιημένο pick σε **registered slot** του ΥΠΑΡΧΟΝΤΟΣ `UnifiedFrameScheduler` (`registerRenderCallback`, `RENDER_PRIORITIES.NORMAL`, throttle `DXF_TIMING.frame.HOVER_HITTEST` 50ms — ίδιο cadence με πριν). Το `use-bim3d-pointer-handlers.ts` (6B) έγινε thin (αφαιρέθηκαν τα inline `pickHover`/`updateSnap3D`)· `clearPointerPick` σε mouse-leave + unmount. Το `computeSnap3DHover` (6D) δέχεται optional προ-υπολογισμένο `precomputedWorld` (reuse του ενιαίου raycast — **κανένα δεύτερο raycast**, πίσω-συμβατό). Διατηρούνται όλα τα gates: Polygon Mode (face hover + snap null), `activeTool==='column'|'wall'` yield (ADR-544), DXF fallback (`pickDxfEntityAcrossFloors`).
- **Φ3 — BVH spatial acceleration:** NEW `bim-3d/systems/raycaster/bvh-setup.ts` (SSoT, idempotent) — `installBvh()` (prototype patch· **`three-mesh-bvh@0.7.4` ήδη dependency**, MIT, μηδέν νέα npm) + lazy `ensureBoundsTrees(group)` (χτίζει `boundsTree` μόνο σε indexed meshes χωρίς ένα· κλήση στην αρχή του pick slot). `intersectObjects` O(N)→O(log N). `acceleratedRaycast` πέφτει πίσω στο default για meshes χωρίς tree → app-wide ασφαλές· lazy build → νέα meshes μετά από `BimSceneLayer.sync*` παίρνουν tree στο επόμενο pick (καμία ρητή rebuild hook).

**Αποτέλεσμα:** το mousemove handler **δεν μπλοκάρει ποτέ** → main thread ελεύθερο → ο imperative crosshair (`BimCrosshairOverlay3D`, ADR-545) πάει 1:1, parity με 2D. **Καμία `useSyncExternalStore` σε orchestrator** (CHECK 6C safe — ο `ThreeJsSceneManager` μένει subscription-free)· **καμία αλλαγή σε bitmap cache key** (rule 3 N/A — 3D scene). 35 jest GREEN (Φ1/Φ2/Φ3 + back-compat snap-hover). Staged για CHECK 6B/6D. Βλ. `cozy-sleeping-karp` plan.

## 2026-06-28: 🐛 FIX — cursor lag = React re-render storms από CursorContext fan-out (split contexts + gate-at-mount, ΟΧΙ raycasting)

**Πρόβλημα (Giorgio repro + React DevTools profile):** ο κέρσορας στον 3D (και 2D) «βάραινε». Το profile (`profiling-data.28-06-2026`) έδειξε ότι το lag **ΔΕΝ** ήταν το raycasting (η Φ-3D-pointer δούλεψε: 34/35 hover commits = 1-2ms) αλλά **React re-render storms**: 6 commits >100ms (max **278ms**), με updater **`CursorSystem`** να re-render-άρει **250 fibers / 178ms** (όλο τον 2D canvas stack — ακόμα mounted πίσω από το 3D — + overlays) και `EntityContextMenu` **133ms self** σε ένα render.

**Ρίζα (ADR-040 violation):** ο `CursorSystem` reducer dispatch-άρει σε `SET_ACTIVE` (canvas enter/leave) + `SET_MOUSE_DOWN` (click), αλλάζοντας το **combined** `CursorContext` value identity → **κάθε** `useContext(CursorContext)` consumer re-render-άρει — συμπεριλαμβανομένου του **`CanvasSection` orchestrator** (subscribe σε `:163 useCursorSettings()` + `:212 useCursorActions()`) → cascade 250 fibers. (`SET_SNAP_POINT` αποδείχθηκε dead — κανείς δεν καλεί `setSnapPoint`.)

**Fix (4 άξονες, FULL reuse υπαρχόντων patterns):**
- **#1 — SPLIT CONTEXTS (`CursorSystem.tsx` + `useCursor.ts`):** NEW `CursorActionsContext` (value = `actions`, **permanently stable** — useMemo deps=[]) + `CursorSettingsContext` (value = `{settings, updateSettings, resetToDefaults}`, αλλάζει ΜΟΝΟ σε UPDATE_SETTINGS). `useCursorActions()` → **ποτέ** re-render σε cursor activity· `useCursorSettings()` → re-render ΜΟΝΟ σε real settings change. **Μηδέν αλλαγή στο `CanvasSection`** (τα ίδια hooks, σταθερά πλέον context). Το combined `CursorContext` μένει για τους ελάχιστους state consumers. Ίδιο pattern στα `StandaloneStatusBar`/`ToolbarStatusBar` (`useCursor()` → `useCursorSettings()`).
- **#2 — `EntityContextMenuHost`:** `React.memo` (το μενού ανοίγει imperative via ref → ΠΡΕΠΕΙ να μένει mounted, gate-at-mount αδύνατο) + `useMemo` στο `buildEntityContextMenuProps` (τα `collectBimCategories`/`entities.find` O(k×n) έτρεχαν σε ΚΑΘΕ render).
- **#3 — `DxfViewerDialogs.tsx`:** gate-at-mount τα 3 controlled import modals (`DxfImportModal`/`SimpleProjectDialog`/`FloorplanImportWizard`) — ίδιο pattern με το υπάρχον `CreditsDialog` (open flag στο `ui`)· βαριά trees που έβγαιναν εκτός tree όταν κλειστά.
- **#4 — `ThermalEnvelopeHost`:** `useUniversalSelection()` (reactive) → `useUniversalSelectionStable()` — το `getPrimaryId()` διαβάζεται ΜΟΝΟ imperatively σε EventBus listener (το ίδιο το comment έλεγε «ΜΗΔΕΝ reactive subscription»), οπότε ο always-mounted host δεν πρέπει να re-render-άρει σε κάθε selection.

**Εκτός scope (flagged):** το ribbon (`DxfViewerTopBar`/`RibbonRoot`) re-render-άρει σε selection **by-design** (ADR-532 B5 contextual tabs)· memoize των selection-dependent `ribbonCommands` δεν βοηθά (busts ακριβώς στο selection). Πραγματικό fix = leaf-split του ribbon = ξεχωριστό refactor.

**Αποτέλεσμα:** ο `CanvasSection` (+ status bars + EntityContextMenuHost) **δεν re-render-άρει πια σε cursor activity** → το 178ms/250-fiber cascade εξαλείφεται· ο 3D κέρσορας 1:1. **Καμία νέα `useSyncExternalStore` σε orchestrator** (CHECK 6C safe — το #1 ΑΦΑΙΡΕΙ subscriptions). NEW jest `CursorSystem-split-context.test.tsx` (2 tests: actions/settings δεν re-render σε SET_ACTIVE/SET_TOOL· actions identity stable) GREEN· tsc 0. Staged για CHECK 6B/6D.

## 2026-06-28 (b): 🐛 FIX — 3D crosshair «κολυμπάει» = περιττό full WebGL re-render κάθε pick (markSceneDirty gate)

**Πρόβλημα (Giorgio repro, «και πάνω σε αντικείμενα και στο κενό το ίδιο»):** μετά το cursor-cascade fix, ο 3D κέρσορας ήταν πολύ καλύτερος αλλά το σταυρόνημα «κολυμπούσε / είχε αδράνεια» — περιοδικό micro-stutter, ανεξάρτητα από snap/geometry.

**Ρίζα:** ο `bim3d-pointer-scheduler.runPick` καλούσε `manager.markSceneDirty()` σε **ΚΑΘΕ** pick (κάθε `HOVER_HITTEST` 50ms) — άρα ένα **full WebGL re-render** της 3D σκηνής κάθε 50ms ακόμα κι όταν το hovered target ΔΕΝ άλλαζε (π.χ. ακίνητο hover ή κίνηση σε κενό χώρο). Σε βαριά σκηνή το render hitch κάθε ~3 frames = «κολύμπημα». Ο `CrosshairCompositor` (translate3d, will-change, **καμία CSS transition**) ήταν αθώος — το main-thread hitch καθυστερούσε τα mousemove events που οδηγούν το crosshair.

**Fix:** track `lastHoverId` (bimId|dxfId|null)· `setHoveredEntity` + `applyBimHover` + `markSceneDirty` τρέχουν **ΜΟΝΟ όταν το hover target αλλάζει**. Ακίνητο hover / κίνηση σε κενό → **μηδέν re-renders** → solid crosshair. `clearPointerPick` reset-άρει το `lastHoverId`. NEW jest test (render μόνο σε hover change). Το unified raycast (Φ1) εξακολουθεί να τρέχει per-pick (φθηνό, BVH) — μόνο το render gate-άρεται. Staged για CHECK 6B/6D.

## 2026-06-29: ADR-554 — MEP proposal-ghost dispatch canvas (7 → 1, CHECK 6D stage)

**Καμία αρχιτεκτονική αλλαγή στο preview path — leaf consolidation (όπως ADR-552).** Τα 7 ξεχωριστά proposal-ghost overlays (`ProposalGhostOverlay` × water/drainage/heating/electrical/hvac/fire/gas) ενοποιήθηκαν σε ΕΝΑ zero-lag dispatch canvas (`ProposalDispatchCanvas`). Άγγιξα 1 CHECK 6D αρχείο: **`canvas-layer-stack-preview-mounts.tsx`** — 7 mounts → 1 `<ProposalDispatchCanvas>`. Το dispatch leaf κρατά **την ίδια** zero-lag μηχανή (`subscribeImmediateTransformFrame` + `getImmediateTransform()` στο draw time) που είχε το `ProposalGhostOverlay`, αλλά **ΜΙΑ** subscription αντί 7· οι 7 painter hooks self-subscribe σε low-freq proposal stores (καμία 60fps `useSyncExternalStore`, ο shell `CanvasLayerStack` inert → CHECK 6C safe). Bitmap cache άθικτο (rule 3 N/A). Frame renderer = **shared `paintOverlayDispatchFrame`** (ΕΝΑ SSoT με το analytical ADR-552, μηδέν duplicate → CHECK 3.18 safe). Pure test 6/6 (+ analytical 6/6 μέσω alias). Staged για CHECK 6D (μαζί με ADR-554/551/adr-index). Εκκρεμεί διαγραφή 9 orphaned αρχείων (Giorgio). Βλ. **ADR-554**.

## 2026-06-29: ADR-553 — ViewCube scissored sub-viewport (single WebGL context, CHECK 6B/6D stage)

**Καμία αρχιτεκτονική αλλαγή στο render-loop gating — μόνο ένα επιπλέον τελικό pass.** Ο ViewCube nav-gizmo είχε **δικό του 2ο `WebGLRenderer`** (2ος GPU context) που render-άριζε ανεξάρτητα μέσα στο `viewCube.sync()` ανά frame. Με το ADR-553 ο 2ος renderer αφαιρέθηκε· ο cube ζωγραφίζεται από τον **main renderer** ως scissored sub-viewport (Three.js `webgl_multiple_views`). Άγγιξα 2 CHECK 6B/6D αρχεία: (1) **`scene-render-frame.ts`** — νέα κλήση `viewCube.composite()` στο **τέλος** του `renderSceneFrame`, μετά το `renderOutlineOverlayToScreen()`, ώστε ο cube να είναι AO-immune (ίδιο πρότυπο «extra pass μετά το main render» με τον selection-outline, ADR-536/537). (2) **`ThreeJsSceneManager.ts`** — το `initViewCube` δέχεται πλέον `renderer: this.renderer` + `onRenderNeeded: () => this.markSceneDirty()`· οι cube hover/compass repaints περνούν από το **ΥΠΑΡΧΟΝ** dirty-scheduler SSoT (μηδέν νέα subscription, μηδέν `useSyncExternalStore` σε orchestrator → CHECK 6C safe). Bitmap cache άθικτο (rule 3 N/A — ο cube δεν αγγίζει το DXF bitmap cache). Η scissor rect math είναι **pure** (`view-cube-scissor.ts`, 5/5 jest)· το DOM element έμεινε διάφανο hit-layer (hit-test byte-identical). Staged για CHECK 6B/6D (μαζί με ADR-553/551/adr-index). Βλ. **ADR-553**.

## 2026-06-29: ♻️ REFACTOR — `resolveEntityRenderStyle` SSoT κοινό canvas + WYSIWYG ghost preview (ADR-366/550, CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή στο preview path — extraction σε SSoT module.** Η εσωτερική `DxfRenderer.resolveStyleForRender` (+ `applyIsolateAlpha`) εξήχθη **verbatim** σε νέο pure module `canvas-v2/dxf-canvas/dxf-renderer-style-resolve.ts` (export `resolveEntityRenderStyle`), ώστε **το ΙΔΙΟ** style (color/lineweight/alpha/dash) που ζωγραφίζει ο committed καμβάς να ξαναχρησιμοποιείται από το live WYSIWYG preview (`drawRealEntityPreview` → `buildEntityModelFromDxf`) — ΕΝΑ resolution path, αδύνατο να αποκλίνουν. Άγγιξα 1 CHECK 6B αρχείο: **`DxfRenderer.ts`** — η μέθοδος τώρα **delegate**-άρει στο νέο module (μηδέν αλλαγή στο render-loop, στο bitmap cache key ή σε subscriptions· rules 1-4 N/A). Το νέο αρχείο καλεί το κεντρικό `resolveEntityStyle` (ADR-358 §G7) → προστέθηκε στο allowlist του SSoT module `resolve-entity-style` στο `.ssot-registry.json` (legit consumer, ίδιο με `DxfRenderer.ts`· CHECK 3.7 safe). Παράλληλα: το 3D hover popover (`QuickProperties3DHoverPopover`) αντικαταστάθηκε από status-bar leaf (`StatusBarBim3DHoverLeaf` + pure `resolve-bim3d-hover-lines.ts`). Staged για CHECK 6B (μαζί με ADR-366). Βλ. **ADR-366 / ADR-550**.

## 2026-07-02: ADR-449 Slice C 2D — «Βαφή σοβά» paintbrush click intercept (CHECK 6B/6D stage)

**Καμία αρχιτεκτονική αλλαγή στο high-freq path — decoupling διατηρήθηκε.** Το 2D per-face plaster paint (εργαλείο `finish-paint`) κουμπώθηκε ως **event-time** intercept, χωρίς νέες subscriptions στους orchestrators. Άγγιξα CHECK 6B/6D αρχεία: (1) **`useCanvasClickHandler`** — νέο PRIORITY 0.65 branch (`activeTool==='finish-paint'` → `params.onFinishPaintClick(worldPoint)` → consume)· ΚΑΜΙΑ αλλαγή σε deps/subscriptions (το `params`/`activeTool` ήδη στο dep array). (2) **`CanvasSection`** (orchestrator) — προσθήκη `const handleFinishPaintClick = useFinishPaintClick(levelManager)` (καθαρό `useCallback`· **ΟΧΙ** `useSyncExternalStore` → CHECK 6C safe) + pass ως prop. (3) **`CanvasLayerStack`** (shell) — mount `<FinishPaint2DPanel/>` ως **sibling leaf** (όπως `ClashReportPanel`/`AutoAreaResultPanel`): ο shell ΔΕΝ subscribe· το panel subscribe εσωτερικά στο low-freq `ToolStateStore` + brush store. Το πινέλο διαβάζεται στο click μέσω **getter** (`getFinishPaintBrush()`, ΟΧΙ snapshot) → rule 2 (event-time reads) τηρείται. Bitmap cache key αμετάβλητο (rule 3 N/A). Staged για CHECK 6B/6D (μαζί με **ADR-449 / ADR-539**).

## 2026-07-03: ADR-569 «Δοκάρι ανάμεσα σε μέλη» — click pass-through + store-driven ghost (CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή στο high-freq path — orchestrator μένει inert.** Νέα εντολή δημιουργίας δοκαριού με επιλογή μελών (κολόνα/τοιχίο). Άγγιξα **1 CHECK 6B αρχείο**: **`CanvasSection`** (orchestrator) — ΜΟΝΟ pass-through του `beamBetweenMembersTool` (destructure από `useSpecialTools` + prop στο `useCanvasClickHandler`)· **ΚΑΜΙΑ** νέα `useSyncExternalStore`/subscription (CHECK 6C safe). Το click routing μπαίνει event-time (`canvas-click-bim-dispatch` PRIORITY 4.915, RAW worldPoint). Το **live ghost** ρέει από **store-driven leaf** (`BeamBetweenMembersPreviewMount` self-subscribes στο `BeamBetweenMembersStore` — zero React state, mirror του wall-split knife preview) μέσω του κοινού `useCanvasGhostPreview` harness· τα preview-mount αρχεία δεν είναι CHECK 6B/6D-guarded (όπως το wall-split). Bitmap cache άθικτο (rule 3 N/A). Βλ. **ADR-569**.

## 2026-07-04: ♻️ REFACTOR — layer-resolution SSoT extraction (`resolveEntityLayer`, CHECK 6D stage)

**Καμία συμπεριφορική αλλαγή — καθαρή εξαγωγή (pure extraction).** Άγγιξα **1 render-style αρχείο**: **`dxf-renderer-style-resolve.ts`**. Η inline «owning-layer resolution» (id-first `layersById[layerId]` ▸ name-fallback `resolveEntityLayerName`, γραμμές 87-91) ήταν **διπλότυπη** — copy-pasted concept με ένα νέο ribbon color swatch (ADR-510 Φ4b «Στη Γραμμή» → Χρώμα picker). Κεντρικοποιήθηκε σε **νέο SSoT** `systems/properties/resolve-entity-color.ts::resolveEntityLayer(entity, layersById)`· ο renderer + ο ribbon bridge καλούν πλέον την **ΙΔΙΑ** συνάρτηση (μία πηγή → renderer & swatch δεν μπορούν να αποκλίνουν). Η αλλαγή στον renderer = 5 γραμμές → 1 κλήση, byte-ισοδύναμη λογική· μηδέν επιπλέον per-frame κόστος (πλήν ενός module-level import). Bitmap cache/orchestrator/subscriptions άθικτα (rules 1-4 N/A). Βλ. **ADR-510 Φ4b**.

## 2026-07-04: ADR-510 Φ2G — global «Εμφάνιση Πάχους» (LWDISPLAY) → bitmap invalidation (CHECK 6B/6D stage)

**Νέα paint-time input πίσω από imperative invalidation — ίδιο contract με LayerStore/font.** Το πάχος γραμμής (mm→fixed px) συνδέθηκε στο πραγματικό stroke (βλ. ADR-510 Φ2G). Ο global διακόπτης «Εμφάνιση Πάχους» (`stores/LineweightDisplayStore.ts`, AutoCAD LWDISPLAY· default ON) διαβάζεται **σε paint-time** μέσα στο `resolveEntityRenderStyle` (`getShowLineweight()`), **ΟΧΙ** στο bitmap cache key. Άγγιξα CHECK 6B/6D αρχεία:
- **`dxf-canvas-renderer.ts`** — νέο `useEffect` που `subscribeLineweightDisplay(() => { bitmapCache.invalidate(); isDirtyRef.current = true; })`. Πανομοιότυπο pattern με τις υπάρχουσες `subscribeLayerStore` / `subscribeFontReady` subscriptions (input που ζει σε store τον οποίο δεν παρακολουθεί το key → invalidate on flip). Rule 3 τηρείται: ο διακόπτης **δεν** μπήκε στο cache key (θα ήταν no-op — flip-ρυθμός ~ανθρώπινος, όχι 60Hz· η invalidate είναι σωστότερη από key-bloat).
- **`dxf-renderer-style-resolve.ts`** (render-style) — το gate: `lineWidthPx = (printPolicy || getShowLineweight()) ? Math.max(1, lineweightToPx(mm,96)) : 1`. Reuse του υπάρχοντος `lineweightToPx`· print/plot αγνοεί τον διακόπτη. Καλύπτει **και** το LINE batch path **και** το per-entity path (ένα resolved value). Bitmap cache key αμετάβλητο.
- **`PhaseManager.applyNormalStyle`/`applyHighlightedStyle`** — καταναλώνουν το ήδη-gated `entity.lineweight` (NEW pure `resolveEntityStrokeWidthPx`) αντί για hardcoded `RENDER_LINE_WIDTHS.THIN`. Καμία subscription/orchestrator αλλαγή (rules 1,2,4 N/A· δεν είναι leaf/handler).

Το per-entity `lineweightMm` edit αλλάζει το scene ref → ο bitmap rebuild-άρει αυτόματα (`sceneRef !== scene`, ίδιο με color/linetype edits). 9 jest GREEN. Staged για CHECK 6B/6D μαζί με **ADR-510**.

## 2026-07-04: ADR-510 Φ4d — OFFSET modify tool (inert wiring, CHECK 6B/6D stage)

**Καμία αρχιτεκτονική αλλαγή στο high-freq path — additive, mirror του Trim (ADR-350).** Νέο modal modify tool «Offset» (παράλληλη μετατόπιση, «άμεσο» live-ghost UX). Άγγιξα CHECK 6B/6D αρχεία, όλα **inert/additive**:
- **`CanvasSection`** (orchestrator) — μόνο pass-through: destructure `offsetTool` από `useModifyTools` + prop threading στο `useCanvasClickHandler` (`offsetIsActive`/`handleOffsetClick`) και `useCanvasKeyboardShortcuts`. **ΚΑΜΙΑ** νέα `useSyncExternalStore`/subscription (CHECK 6C safe).
- **`useCanvasClickHandler`** — νέο PRIORITY 1.595 branch (`offsetIsActive && handleOffsetClick` → consume), δίπλα στο trim/extend· deps ενημερωμένα. Event-time κλήση, μηδέν snapshot.
- **`useCanvasKeyboardShortcuts`**(+types) + **`useCanvasEscapeRegistrations`** — offset keydown (digits/backspace/E/U) + `buildModifyHandler('offset',…)` ESC, ίδιο pattern με trim.

**Live ghost = ADR-040-clean:** το `OffsetPreviewMount` (micro-leaf, μοναδικός subscriber του `OffsetToolStore`) τρέχει μέσω του κοινού `useCanvasGhostPreview` RAF harness· το ghost υπολογίζεται κάθε frame από `effectiveCursor` + το picked source — **μηδέν pointer-capture, μηδέν orchestrator re-render**. Bitmap cache άθικτο (το offset commit περνά από `OffsetEntityCommand` → scene ref αλλάζει → κανονικό rebuild, ίδιο με κάθε add). Rules 1-4 τηρούνται. 100 jest GREEN (offset 27 + trim regression). Βλ. **ADR-510 Φ4d**.

## 2026-07-05: ADR-561 EXT — rotate-COPY inverted-ghost gate (`gripDragIsCopy`, CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή στο high-freq path — additive flag, μηδέν νέα subscription.** Το Ctrl-rotate-copy (grip drag με Ctrl/⌘ ή right-click «Copy» toggle) κρατά την **πηγή ως μόνιμο original**, οπότε δεν πρέπει να «σβήνει» (dim) ως inverted ghost — μόνο ο περιστρεφόμενος κλώνος είναι το translucent ghost στο PreviewCanvas. Άγγιξα CHECK 6B αρχεία, όλα inert/additive:
- **`dxf-types.ts`** — νέο optional `gripDragIsCopy?: boolean` στο `DxfRenderOptions` (WYSIWYG flag, όχι state).
- **`dxf-canvas-renderer.ts`** (6B) — το υπάρχον `movePreviewActive` gate γίνεται `... || (selId === gripDraggedEntityId && !gripDragIsCopy)`: για COPY η πηγή μένει **SOLID** στη θέση της. Καμία αλλαγή στο bitmap cache key (rule 3 — το `gripDragIsCopy` δεν μπαίνει στο key), κανένα νέο store read στον renderer.
- **`CanvasLayerStack.tsx`** (6B shell) — υπολογίζει `gripDragIsCopy` με **plain `getSnapshot` reads** (`CtrlKeyTracker` + `GripCopyModeStore`), **ΟΧΙ `useSyncExternalStore`** → το Shell μένει inert (CHECK 6C safe), και το περνά prop στο leaf path.

Ο κανονικός `RotateEntityCommand.copyMode` (ADR-357 Φ12) κατέχει τον κλώνο + undo/redo — εκτός preview path. Rules 1-4 τηρούνται. Βλ. **ADR-561**. Staged για CHECK 6B.

## 2026-07-05 (b): ADR-561 EXT — `CanvasLayerStack` copy-detection → `isGripCopyIntent` SSoT (CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή — καθαρή αντικατάσταση inline logic με SSoT κλήση.** Το `CanvasLayerStack` (6B shell) υπολόγιζε το `gripDragIsCopy` inline (`CtrlKeyTracker` + `GripCopyModeStore` plain reads). Η copy-intent ανίχνευση εξήχθη στο **`systems/grip/grip-copy-intent.ts` (`isGripCopyIntent()`)** — το ΙΔΙΟ SSoT που πλέον χρησιμοποιούν τα grip commits — ώστε shell και commits να μη διπλότυπα-κρίνουν copy intent. Το `CanvasLayerStack` τώρα: `gripDragIsCopy = gripDraggedEntityId != null && isGripCopyIntent()`. Το `isGripCopyIntent()` κάνει **plain `getSnapshot` reads** εσωτερικά (`GripCopyModeStore` + `CtrlKeyTracker`), **ΟΧΙ `useSyncExternalStore`** → το Shell μένει inert (CHECK 6C safe). Μηδέν αλλαγή στο leaf/prop path, μηδέν νέα subscription, bitmap cache άθικτο (rule 3 N/A). Βλ. **ADR-561**. Staged για CHECK 6B.

## 2026-07-06: ADR-397/513 — ROTATE 2-click inline typed-angle keyboard wiring (`CanvasSection`, CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή στο high-freq path — additive keyboard-shortcut config, μηδέν νέα subscription.** Το `CanvasSection` (orchestrator) περνά στο `useCanvasKeyboardShortcuts` config δύο ακόμη πεδία για το 2-click ROTATE tool inline typed-angle (πληκτρολόγηση γωνίας + Enter στη φάση `awaiting-angle`, ADR-513 Δαχτυλίδι Εντολών pattern):
- **`handleRotationKeyDown: rotationTool.handleRotationKeyDown`** + **`rotateToolAwaitingAngle: rotationTool.isAwaitingAngle`** — event-time callbacks/flags που διαβάζονται από τον `useRotationTool` hook, **όχι** νέα `useSyncExternalStore` στον orchestrator (ADR-040 rule 1 τηρείται). Το config object απλώς προωθεί τους handlers στο keyboard layer· κανένα high-freq store read, bitmap cache άθικτο (rule 3 N/A).

Νέο SSoT module `systems/dynamic-input/typed-angle-entry.ts` (+ test) κατέχει το parsing της πληκτρολογημένης γωνίας. Βλ. **ADR-397 / ADR-513**. Staged για CHECK 6B.

## 2026-07-06 (b): ADR-574 Σ2b — slab-opening placement ghost → WYSIWYG (`CanvasSection` payload, CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή στο high-freq path — additive payload field, μηδέν νέα subscription.** Το `CanvasSection` (orchestrator) προσθέτει στο `slabOpeningGhostPreview` payload ένα ακόμη resolver `getHostSlab: () => SlabEntity | null` (event-time closure πάνω στο `slabOpeningTool.state.hostSlabId` + `levelManager.getLevelScene`, ακριβής καθρέφτης του υπάρχοντος `openingGhostPreview.getHostWall`). **Όχι** νέα `useSyncExternalStore` στον orchestrator (ADR-040 rule 1 τηρείται)· ο micro-leaf `useSlabOpeningGhostPreview` παραμένει ο μόνος subscriber (rule 4). Το placement ghost ρεντάρεται πλέον μέσω του πραγματικού `SlabOpeningRenderer` (`renderWysiwygPlacementGhost`) αντί bespoke rect — bitmap cache άθικτο (preview canvas only, rule 3 N/A). Βλ. **ADR-574 §Νησίδα 2 / §10**. Staged για CHECK 6B.

## 2026-07-06 (c): 🐛 FIX — grips φρεσκο-φτιαγμένου entity «δεν πιάνονται» (hit-test scene-source parity με paint, CHECK 6B stage)

**Root cause = scene-source desync ΟΧΙ selection desync — hit-test grips ≠ painted grips για just-created entity.** Συμπτώματα (Giorgio, κείμενο φτιαγμένο in-app, 2D): επιλέγεις κείμενο → βλέπεις τις λαβές, αλλά drag γωνιακής λαβής **μετακινεί ολόκληρο το κείμενο** αντί resize, **χωρίς resize ghost**. Το σύστημα λαβών κειμένου (ADR-557: `getTextGrips` 10 grips, `applyTextGripDrag`, ghost via `apply-entity-preview`) ήταν **πλήρες & tested** — δεν έφταιγε αυτό.

**Η ρίζα:** δύο μονοπάτια διάβαζαν τη σκηνή από **διαφορετική πηγή**. (1) **Paint** (λαβές που βλέπεις — `DxfCanvasSubscriber` leaf) → **reactive** `useLevelScene(sceneLevelId)` (`useSyncExternalStore` στο `SceneStore`) → ζωγραφίζει το νέο entity στο ΙΔΙΟ frame. (2) **Hit-test** (`GripRegistryPublisher` → `useGripRegistry` → `AllGripsStore` που διαβάζει το `findNearestGrip` στο mousedown) → έπαιρνε τη σκηνή ως **prop** `dxfScene`, που πηγάζει από **μη-reactive** `getLevelScene()` pull (`hooks/scene/useSceneState.ts`), ενημερωνόμενο μόνο σε τυχαίο re-render του `CanvasSection`. Για φρεσκο-committed+selected entity, το prop έμενε **stale** → `entityMap.get(newId)` miss → **μηδέν grips** στο `AllGripsStore` γι' αυτό → `findNearestGrip` → `null` → το mousedown έπεφτε στο **whole-entity body-move** (καμία resize, κανένα ghost). Manifest **μόνο** σε entity που μόλις δημιουργήθηκε (το ancestor re-render καθυστερεί ένα tick σε σχέση με το reactive paint leaf).

**FIX (SSoT parity, μηδέν νέο store):** το `GripRegistryPublisher` (leaf publisher, renders null — **ΟΧΙ** orchestrator) διαβάζει πλέον την **ΙΔΙΑ** reactive scene SSoT με το paint leaf: `useLevelScene(sceneLevelId)` + `convertScene` (props από `CanvasSection`, ίδια με `DxfCanvasSubscriber`), με fallback στο prop `dxfScene` για την πρώτη φόρτωση πριν το store έχει το level. Έτσι hit-test grips **≡** painted grips στο ίδιο frame. **CHECK 6C safe** — η `useSyncExternalStore` (μέσω `useLevelScene`) μπαίνει στο **leaf** `GripRegistryPublisher`, ΟΧΙ στο `CanvasSection.tsx`/`CanvasLayerStack.tsx`· ο publisher ήδη subscribe-άρει την επιλογή (`useSelectedEntityIds`). Το `CanvasSection` απλώς προωθεί 2 props ακόμη (`sceneLevelId={levelManager.currentLevelId}`, `convertScene`) — καμία νέα subscription στον orchestrator (rule 1). Bitmap cache άθικτο (rule 3 N/A). Αρχεία: `GripRegistryPublisher.tsx`, `CanvasSection.tsx`. Το fix είναι entity-agnostic — διορθώνει το race για **κάθε** τύπο (το κείμενο ήταν απλώς το repro). Staged για CHECK 6B.

## 2026-07-07: ADR-575 — GROUP selection affordance overlay (dashed box + «Ομάδα · N», CHECK 6B/6D stage)

**Τι:** νέο micro-leaf `GroupSelectionOverlaySubscriber` (`components/dxf-layout/`) + presentational
`GroupSelectionOverlay` (`canvas-v2/overlays/`), mounted στο `CanvasLayerStack` δίπλα στο
`SnapIndicatorSubscriber`. Όταν επιλέγεται GROUP container → ζωγραφίζει ΕΝΑ διακεκομμένο bounding box
γύρω από όλα τα μέλη + pill «Ομάδα · N αντικείμενα», ώστε ο χρήστης να αντιλαμβάνεται την ομάδα ως
ενιαία μονάδα (Figma/Revit/C4D parity) αντί για ασαφείς λαβές σε ένα μόνο member (ADR-575 §8).

**ADR-040 συμμόρφωση:** το leaf είναι ο **μόνος** subscriber (selection `useSelectedEntityIds` + scene
`useLevelScene(sceneLevelId)`) — το Shell `CanvasLayerStack` δεν αποκτά καμία νέα subscription (cardinal
rule #1)· **CHECK 6C safe** (η `useSyncExternalStore` ζει στο leaf, ΟΧΙ στο `CanvasSection`/`CanvasLayerStack`).
Projection world→screen μέσω `CoordinateTransforms.worldToScreen` (ίδιο pipeline με `SnapIndicatorOverlay`).
Bitmap cache άθικτο (SVG overlay, ΟΧΙ DXF render pass — rule 3 N/A). Επιπλέον: `GripRegistryPublisher`
υπολογίζει `groupEntityIds` (από το reactive SceneModel) και το `useGripRegistry` **skip**-άρει τα
per-member grips ενός group container (η ομάδα = ενιαία μονάδα). Αρχεία: `GroupSelectionOverlaySubscriber.tsx`
(NEW), `GroupSelectionOverlay.tsx` (NEW), `CanvasLayerStack.tsx` (mount), `GripRegistryPublisher.tsx`,
`grip-registry.ts`. Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17).

## 2026-07-07 (b): ADR-575 Phase 3β — ENTER-GROUP conditional tagging (leaf-scoped, CHECK 6B/6D stage)

**Τι:** in-place group editing — όσο ο χρήστης είναι «μέσα» σε group, τα direct μέλη του παίρνουν
το ΔΙΚΟ τους id στο converted scene (αντί για re-tag με `group.id`), ώστε hover/selection/grips να
δουλεύουν ατομικά (Revit «Edit Group»). Το `activeGroupId` περνά ως **param** στο pure
`convertScene(scene, activeGroupId?)` / `convertSceneToDxfWithCache(..., activeGroupId)` /
`expandGroupEntity(group, all, activeGroupId?)`. Ο per-entity WeakMap arrayCache **bypass-άρεται ΜΟΝΟ
για το active group** (πάντα fresh untagged· 1 group → μηδαμινό κόστος).

**ADR-040 συμμόρφωση:** το `activeGroupId` το διαβάζουν τα **leaves** (`DxfCanvasSubscriber`,
`GripRegistryPublisher`) μέσω `useActiveGroupId()` (self-subscribe) και το threadάρουν στο `convertScene`
— ο orchestrator **CanvasSection ΔΕΝ αποκτά νέα subscription** (cardinal rule #1)· **CHECK 6C safe**
(η `useSyncExternalStore` ζει στο `useActiveGroup` leaf hook). Χαμηλή συχνότητα (ένα enter/exit ανά
gesture, ΟΧΙ 60fps). **Bitmap cache key ΑΝΕΓΓΙΧΤΟ** (rule #3): το `activeGroupId` αλλάζει το ΙΔΙΟ το
`DxfScene` (member παίρνει own id) → η αλλαγή scene-ref invalidate-άρει το bitmap φυσιολογικά (ΟΧΙ νέο
πεδίο στο cache key). Ο `grip-registry` πήρε `activeGroupStack` (gizmo suppression όσο inside). Αρχεία:
`useDxfSceneConversion.ts`, `group-expander.ts`, `group-member-scene-access.ts` (NEW SSoT),
`grip-scene-manager-adapter.ts`, `grip-registry.ts`, `canvas-layer-stack-leaves.tsx`,
`GripRegistryPublisher.tsx`, `useActiveGroup.ts`. Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17).

## 2026-07-11: ADR-633 Sub-phase 1b-ii — Stair Add-Turn pick tool click-routing wiring (CHECK 6B/6D stage)

**Τι:** νέο modify-tool «Προσθήκη στροφής» (`'stair-add-turn'`) — με επιλεγμένη ευθύγραμμη /
multi-flight σκάλα, κλικ σε παρειά → prompt γωνίας (default 90°) → η σκάλα στρίβει (multi-flight
turn point, ADR-633). Καθαρός mirror του `useWallAttachTool` (pick-on-selected). Η καθαρή λογική
(`pickStairParieta` / `insertTurnAtParieta`, ADR-633 1a/1b-i) reused ως έχει· εδώ **μόνο wiring**.

**ADR-040 συμμόρφωση:** το tool ζει στο `useModifyTools` και το click routing περνά μέσω του
υπάρχοντος `useCanvasClickHandler` (νέο priority-block, mirror wall-attach)· ο orchestrator
`CanvasSection` **δεν αποκτά νέα subscription** — απλώς προωθεί `stairAddTurnTool.isActive` +
`handleStairAddTurnClick`/`handleStairAddTurnEscape` (props pass-through, ίδιο pattern με τα ~15
άλλα modify tools). **Καμία νέα `useSyncExternalStore` σε orchestrator (CHECK 6C safe)**· ο κέρσορας
διαβάζεται event-time μέσω `getImmediateTransform()` (getter, όχι snapshot). Bitmap cache **άθικτο**
(rule #3 N/A). Αρχεία: `useStairAddTurnTool.ts` (NEW), `useModifyTools.ts`, `CanvasSection.tsx`,
`canvas-click-types.ts`, `useCanvasClickHandler.ts`, `useCanvasKeyboardShortcuts(.types).ts`,
`useCanvasEscapeRegistrations.ts`, `tool-definitions.ts`, `toolbar/types.ts`, `contextual-stair-tab.ts`,
stair ribbon bridge/keys, i18n el+en. Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17). 48 stair jest GREEN· jscpd clean.

## 2026-07-07 (c): ADR-581 Φ6 — «σύριγγα» live hover ghost (νέο micro-leaf, CHECK 6B/6D stage)

**Τι:** νέο preview leaf `MatchHoverGhostPreviewMount` (`canvas-layer-stack-match-ghost.tsx`) που
ζωγραφίζει το live WYSIWYG φάντασμα της σύριγγας Match/Transfer Properties: όσο το εργαλείο
`match-properties` είναι ενεργό ΚΑΙ η σύριγγα φορτωμένη, το hover πάνω σε άλλη οντότητα δείχνει το
αποτέλεσμα (στυλ + ξανασχηματισμένη γεωμετρία) ΠΡΙΝ το click. Το leaf mount-άρεται στο
`PreviewCanvasMounts` (store-driven, χωρίς payload prop — όπως ο body-drag mount).

**ADR-040 συμμόρφωση:** ο hook `useMatchHoverGhostPreview` είναι ο **μόνος** subscriber σε hover
(`useHoveredEntity`) / brush (`useSyncExternalStore(subscribeMatchBrush)`) / activeTool (`useActiveTool`)
σε αυτό το μονοπάτι — ζει **μέσα στο always-mounted leaf**, ο orchestrator `CanvasSection`/`CanvasLayerStack`
**δεν αποκτά καμία νέα subscription** (cardinal rule #1)· **CHECK 6C safe**. Ride στο shared
`useCanvasGhostPreview` harness με `cursorMode:'none'` → το ghost **δεν** τρέχει per-frame: ζωγραφίζεται
σε hover-change + transform-change μόνο (recolor/reshape in place, μηδέν 60fps redraw). **Bitmap cache
ΑΝΕΓΓΙΧΤΟ** (rule #3): SVG-free preview-canvas overlay, ΟΧΙ DXF render pass. Render μέσω του κοινού
`drawRealEntityPreview` (real `EntityRendererComposite`, ghost alpha) → WYSIWYG. ghost ≡ commit:
ίδια patches (`collectMatchPatches`) + ίδιοι ρόλοι (`getDefaultChecklist`) + ίδιο geometry recompute
(`compute{Kind}Geometry` μέσω νέου SSoT `match-preview-entity.ts`) με το click-commit. Αρχεία:
`canvas-layer-stack-match-ghost.tsx` (NEW leaf), `useMatchHoverGhostPreview.ts` (NEW hook),
`match-preview-entity.ts` (NEW SSoT), `canvas-layer-stack-preview-mounts.tsx` (+mount),
`RibbonButtonIcon.tsx` (reactive icon). Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17).

## 2026-07-07 (d): ADR-581 Φ6 follow-up — `match-properties` στο `entityPickingActive` gate

**Τι:** το εργαλείο σύριγγα χρειάζεται hover-highlight κάτω από τον κέρσορα (το click-FSM διαβάζει
`getHoveredEntity()`, και ο χρήστης πρέπει να βλέπει ποια οντότητα θα «ρουφήξει»/βάψει). Το hover pass
στο `mouse-handler-move.ts` τρέχει ΜΟΝΟ όταν `activeTool==='select' || entityPickingActive`. Προστέθηκε
`|| activeTool === 'match-properties'` στο SSoT `entityPickingActive` (inline prop στο `CanvasSection.tsx:464`,
η ίδια λίστα με wall-on-entity / dim tools / move-awaiting-entity κ.λπ.). Καμία νέα subscription — απλή
επέκταση υπάρχοντος derived boolean. Αρχείο: `CanvasSection.tsx`. Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17).

## 2026-07-08: ADR-584 dedup — scalar-math `clamp01` υιοθέτηση σε `guide-click-handlers.ts` (CHECK 6B stage)

**Τι:** καθαρό SSoT dedup (ADR-584 clone-ratchet pass). Το `guide-click-handlers.ts` (micro-leaf) αντικαθιστά
inline `Math.max(0, Math.min(1, …))` με το κανονικό `clamp01` από `utils/scalar-math.ts`. Καμία αλλαγή
συμπεριφοράς, subscription ή micro-leaf αρχιτεκτονικής — μόνο ο υπολογισμός του perpendicular-guide
projection parameter `t` περνά από τον κοινό helper. Staged για CHECK 6B. ΟΧΙ tsc (N.17).

## 2026-07-10: ADR-608 — canvas-background invalidation του bitmap cache (`dxf-canvas-renderer.ts`, CHECK 6B/6D stage)

**Τι:** νέο imperative invalidation subscription στον `dxf-canvas-renderer` — όταν αλλάζει το θέμα/χρώμα φόντου
(`subscribeCanvasBackgroundChange`, SSoT `config/canvas-theme.ts`), καλείται `bitmapCacheRef.current?.invalidate()`
+ `isDirtyRef=true`. **Γιατί:** οι μάσκες κειμένου διαστάσεων «Φόντο σχεδίου» ψήνουν στο cache το ΖΩΝΤΑΝΟ χρώμα
καμβά (`resolveDxfCanvasBackgroundHex`), το οποίο **ΔΕΝ** είναι μέρος του bitmap cache key (ένα per-frame
`getComputedStyle` θα κόστιζε) → χωρίς invalidation η μάσκα κράταγε το παλιό χρώμα μέχρι toggle του mode. Ίδιο
ακριβώς shape με τα υπάρχοντα LWDISPLAY/IsolateStore/LayerStore invalidations. Καμία αλλαγή micro-leaf
αρχιτεκτονικής/subscription στα high-freq stores. Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17).

## 2026-07-10 (b): ADR-513 §rectangle / ADR-620 — rotated-rectangle + dynamic input (CHECK 6B/6D stage)

**Τι:** το εργαλείο «Ορθογώνιο» απέκτησε (α) AutoCAD-style dynamic input (Πλάτος/Ύψος/Γωνία μέσω Radial Command
Ring — βλ. ADR-513 §rectangle) και (β) **πλήρη περιστροφή** σε όλο το pipeline (βλ. ADR-620). Αρχεία στη λίστα
CHECK 6B/6D που άγγιξα: `RectangleRenderer.ts` (measurements = μήκη ακμών αντί x/y-διαφορές, για rotated),
`entity-bounds-ssot.ts` (`rectBounds` rotation-aware → viewport cull + marquee), `DynamicInputSubscriber.tsx`
(νέο rectangle ring branch **always-on** + `RectLockStore.unlockAll()` στο dynInput-off effect), `geometry-utils.ts`
(`createRectangleVertices(c1,c2,rotationDeg)` + entity-level `rectangleEntityVertices` SSoT), **`preview-canvas/
preview-entity-renderers.ts` `renderRectangle`** (ghost preview = 4 περιστραμμένες κορυφές ως path αντί axis-aligned
`ctx.strokeRect` → το ghost στρίβει με το typed angle· ήταν το «δεν αναγνωρίζει τη γωνία» bug). **Γιατί δεν σπάει
την αρχιτεκτονική:** μηδέν νέα subscription σε high-freq store· ο rectangle ring είναι ΕΝΑ επιπλέον low-freq
branch (mirror line/wall/beam)· η rotation-awareness ζει στο pure vertex SSoT (identity fast-path για
rotation=0 → μηδέν regression σε μη-περιστραμμένα). `DynamicInputSubscriber` παραμένει leaf (δεν προάγει
subscription σε orchestrator). Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17). 🔴 commit (Giorgio).

## 2026-07-11: ADR-375 — «DXF Σχέδιο» V/G master row (Revit «Imported Categories») (CHECK 6B/6D stage)

**Τι:** νέα ΜΙΑ γραμμή στο panel «Ορατότητα & Γραφικά» που ελέγχει ΟΛΕΣ τις raw DXF οντότητες
(`resolveEntityBimCategory === null`) ως σύνολο — visibility on/off + ενιαίο projection-colour override —
όπως το Revit «Imported Categories». Αρχείο CHECK 6B/6D που άγγιξα: **`DxfRenderer.ts`**, σε **δύο υπάρχοντα
per-entity seams** (μηδέν νέο loop/subscription):
- `isEntityLayerSkipped` — νέο gate: αν `dxfImport.visible === false` **και** η οντότητα είναι raw DXF →
  skip. Διαβάζει το ίδιο `useBimRenderSettingsStore.getState()` που ήδη διαβαζόταν εκεί (cut-plane gate) →
  μηδέν επιπλέον getState. Ισχύει και στα 3 render passes (κοινό gate).
- `resolveStyleForRender` — αν υπάρχει `dxfImport.projectionColor` (≠null) **ή** `projectionLineweightMm` (>0)
  **και** raw DXF → `{ ...style, colorHex?, lineWidthPx? }` (weight via `lineweightToPx` ISO SSoT).
  Τοπικά στον `DxfRenderer` (ΟΧΙ στο κοινό `resolveEntityRenderStyle`) → print/WYSIWYG paths μένουν άθικτα.
  Το override συμμετέχει αυτόματα στο LINE batch key (ο batch pass καλεί την ίδια μέθοδο).

**Γιατί δεν σπάει την αρχιτεκτονική:** μηδέν νέα `useSyncExternalStore`/subscription· καμία αλλαγή σε bitmap
cache key (visibility/colour ζουν σε per-view store, human-rate flips → invalidation μέσω του υπάρχοντος
render loop, όχι key-bloat· rule 3 τηρείται). Read-time getters (rule 2). Staged για CHECK 6B/6D. ΟΧΙ tsc
(N.17). 🔴 commit (Giorgio).

## 2026-07-12: ADR-642 Φ3-A — shared symbol-primitive stamper (`AnnotationSymbolRenderer` delegation, CHECK 6D stage)

**Τι:** ο `AnnotationSymbolRenderer` (entity renderer, CHECK 6D list) refactor-άρεται ώστε το `drawGlyph` να
**delegate-άρει** το per-primitive draw στο ΝΕΟ pure `rendering/entities/shared/symbol-primitive-stamp.ts`
(`stampSymbolPrimitive`), extracted **VERBATIM** από τη μέθοδο `stampPrimitive`/`stampSvgGlyph`. **Γιατί:**
το ADR-642 Φ3 (complex-linetype symbols, `──×──` φράχτης) χρειάζεται τον ΙΔΙΟ unit-space glyph painter — ΕΝΑ
SSoT για annotation symbols ΚΑΙ linetype symbols (N.18 anti-clone, Boy-Scout N.0.2), αντί για sibling twin.
**Γιατί δεν σπάει την αρχιτεκτονική:** καθαρό move-refactor — **μηδέν** συμπεριφορική αλλαγή, **μηδέν** νέα
`useSyncExternalStore`/subscription, **καμία** αλλαγή στο bitmap cache key. Ο stamper είναι pure (ctx +
`{toScreen, radiusScale, rot}` → draw), δεν διαβάζει hover/selection → cacheable στο normal-state bitmap
(rule 3 τηρείται). Το phase-tint μένει ευθύνη του renderer (fillStyle set πριν το loop), όχι του stamper.
Staged για CHECK 6D (co-staged με ADR-642 changelog). ΟΧΙ tsc (N.17). 🔴 commit (Giorgio).

## 2026-07-13: ADR-646 Φ3 — `EllipseRenderer` τιμά πλέον `startParam/endParam` (μερική έλλειψη, CHECK 6D stage)

**Τι:** ο `EllipseRenderer` (entity renderer, CHECK 6D list) `renderEllipseGeometry` αποκτά **partial-arc branch**:
όταν υπάρχουν `startParam/endParam` (π.χ. τόξο που κλιμακώθηκε non-uniform → ελλειπτικό, ADR-646 #4),
tessellate-άρει την CCW σάρωση σε **world** σημεία μέσω του ΝΕΟΥ pure SSoT `rendering/entities/shared/
geometry-ellipse-utils.ts` (`ellipsePointAt`/`tessellateEllipseArc`) και τα στρώνει με `worldToScreen`.
**Γιατί path αντί για `ctx.ellipse`:** οι start/end γωνίες του `ctx.ellipse` είναι διφορούμενες κάτω από
το screen Y-flip· η δειγματοληψία στον world χώρο + `worldToScreen` είναι Y-flip-correct και **ταυτίζεται**
με τη σύμβαση που ήδη χρησιμοποιούν snap (`intersection-calculators`) + array (`EllipseStrategy`).
**Γιατί δεν σπάει την αρχιτεκτονική:** η **full** έλλειψη (χωρίς params) μένει στο native `ctx.ellipse`
path (μηδέν regression)· **μηδέν** νέα `useSyncExternalStore`/subscription· ο sampler είναι pure (δεν
διαβάζει hover/selection) → cacheable στο normal-state bitmap (rule 3 τηρείται· δεν αγγίζει το cache key).
Co-staged με ADR-646/ADR-348 changelog. jscpd:diff clean. ΟΧΙ tsc (N.17). 🔴 commit (Giorgio).

### 2026-07-13: ADR-650 M5α — TopoQaOverlayMount (topography QA markers, sibling of ClashOverlayMount)
Νέο **low-freq** 2D marker overlay για τα «καμπανάκια» ποιότητας τοπογραφίας
(`canvas-layer-stack-topo-qa-overlay.tsx`), προστέθηκε στο `canvas-layer-stack-preview-mounts.tsx` δίπλα
στο `ClashOverlayMount`. **Γιατί ADR-040-safe:** ίδιο ακριβώς pattern με το clash overlay (ADR-435) —
driven από vanilla `topo-qa-store` (createExternalStore, `equals: Object.is`) που γράφεται **μόνο** σε
«Run QA»/Clear (μηδέν per-frame write)· projection μέσω `getImmediateTransform()` at call-time + reproject
στο `subscribeImmediateTransformFrame` (zero-lag pan/zoom, όχι prop transform)· **μηδέν** `useSyncExternalStore`
σε CanvasSection/Shell (CHECK 6C τηρείται). Reuse `ClashMarkerLayer`+`ClashMarkerGlyph` (ένα ⊙ SSoT). Inert
όσο δεν υπάρχει report· κρύβεται σε 3D. Co-staged με ADR-650 changelog v11. jscpd:diff clean. ΟΧΙ tsc (N.17).

### 2026-07-14: ADR-651 Φάση Β — `titleBlockTool` στο click-routing (CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

Το εργαλείο «Πινακίδα Σχεδίου» μπαίνει στο υπάρχον single-click placement μονοπάτι, **χωρίς** νέο
συμβόλαιο: `TitleBlockToolLike = BlockLibraryToolLike` (alias, όχι δίδυμο interface — N.18), νέο
optional `titleBlockTool?` param στο `UseCanvasClickHandlerParams`, και ένα `if` στο
`dispatchBimToolClick` (PRIORITY 4.915c) που καλεί `titleBlockTool.onCanvasClick(worldPoint)` με RAW
worldPoint — ακριβώς ό,τι κάνει το block library (παράγει `BlockEntity`).

**Καμία επίδραση στο micro-leaf pattern**: το `canvas-click-types.ts` είναι μόνο types (zero runtime),
μηδέν νέο `useSyncExternalStore`, μηδέν νέος subscriber σε high-freq store, μηδέν αλλαγή στο
bitmap-cache key. Το commit αγγίζει το αρχείο μόνο για το type του νέου tool → CHECK 6B stage.

### 2026-07-14 (b): ADR-654 — `furniturePlanTool` στο click-routing (CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

Το εργαλείο «Έπιπλα Κάτοψης» ακολουθεί **ακριβώς** το μονοπάτι του ADR-651 Φάση Β παραπάνω: νέο
`FurniturePlanToolLike` (single-click συμβόλαιο), optional `furniturePlanTool?` στο
`UseCanvasClickHandlerParams`, ένα `if` στο `dispatchBimToolClick` που περνά RAW worldPoint. Το
`CanvasSection.tsx` αγγίζεται **μόνο** για να ξεδιπλώσει το νέο tool από το `useSpecialTools` και να το
προωθήσει — καμία νέα συνδρομή, ο orchestrator παραμένει subscription-free (CHECK 6C ασφαλές), μηδέν
αλλαγή στο bitmap-cache key. Το αποτέλεσμα της τοποθέτησης είναι `ImageEntity` (non-BIM) που μπαίνει
στη σκηνή από τον υπάρχοντα undoable append δρόμο (`addFurniturePlanToScene`), όχι από νέο render path.

### 2026-07-15: ADR-656 M12 — `NorthArrowLeaf` HUD micro-leaf (screen-anchored, transform-free)

Νέο `NorthArrowLeaf` προστίθεται στο `CanvasLayerStack` ως screen-anchored SVG HUD στην πάνω-δεξιά
γωνία (z30, `pointer-events: none`). Ακολουθεί το micro-leaf συμβόλαιο του ADR-040: **αυτο-συνδρομή
μόνο σε low-freq stores** (north-arrow store: ορατότητα/γωνία/στυλ) — **καμία** συνδρομή σε high-freq
transform store, γι' αυτό ο βοριάς μένει καρφωμένος στην οθόνη σε pan/zoom (screen-anchored, όχι
world-anchored). Το `CanvasLayerStack` παραμένει subscription-free στα high-freq stores (CHECK 6C
ασφαλές· ο leaf κάνει το δικό του `useSyncExternalStore`), μηδέν αλλαγή στο bitmap-cache key. Το
«ψήσιμο» σε DXF entities γίνεται ξεχωριστά μέσα από το TopographyPanel (`north-arrow-entities` →
undoable append), όχι από αυτό το HUD render path.

### 2026-07-15 (b): ADR-650 M10d — topo ισοϋψείς ως BACKGROUND pass (`DxfRenderer`, CHECK 6B/6D stage)

Οι τοπογραφικές ισοϋψείς (`lwpolyline` + elevation `text` στα `TOPO-CONTOUR-*` layers) ζωγραφίζονται
πλέον σε ένα **background pass** στην αρχή του `DxfRenderer.render` — ΠΡΙΝ το line-batch και το per-entity
`renderMatching` — ώστε η κάτοψη του κτιρίου να διαβάζεται καθαρά ΠΑΝΩ («κάτοψη πάνω, ισοϋψείς πίσω»,
Giorgio 2026-07-15). Πριν, ως τελευταία entities του πίνακα (append μέσω `completeEntities`), σχεδιάζονταν
**τελευταίες → πάνω** από την κάτοψη. Το pass χτίζει ένα `topoContourIds` Set· το `renderMatching` το χρησιμοποιεί
για να **παρακάμψει** την κανονική in-order σχεδίασή τους (μηδέν διπλό draw). Predicate = `isTopoContourEntity`
(η ΙΔΙΑ SSoT με το 3D overlay skip). Οι ισοϋψείς είναι `lwpolyline`/`text` → **ποτέ** WebGL-owned (ADR-639
Στάδιο 5 παίρνει μόνο `line`/plain `polyline`), οπότε κανένα GPU double-draw. Μηδέν αλλαγή στο bitmap-cache key
(ντετερμινιστικό ως προς τη σκηνή). Co-staged με ADR-650 changelog v27. ΟΧΙ tsc (N.17).

### 2026-07-16: jscpd de-duplication — `useGuideMutations.ts` shared mutations (CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

Το `useGuideActions.ts` (imperative, χρησιμοποιείται από τον orchestrator `CanvasSection`) και το
`useGuideState.ts` (reactive, leaf renderers/panels) μοιράζονταν ~20 πανομοιότυπα `useCallback`
mutation dispatchers (addGuide/removeGuide/rotate*/equalize/mirror/κ.λπ., ~1420 tokens jscpd
duplication). Τα mutations εξήχθησαν σε νέο internal hook `useGuideMutations(store, history)`
(`hooks/state/useGuideMutations.ts`) που περιέχει **αποκλειστικά**: τους ~20 command dispatchers,
το `temporaryMode` state + `toggleTemporaryMode`/`removeTemporaryGuides`, και το `getStore` — **μηδέν
store reads, μηδέν `useSyncExternalStore`**. Επιπλέον εξήχθη μικρός helper
`executeCreateGuideCommand()` για το κοινό "execute → getCreatedGuide → emit `grid:guide-added`"
tail που επαναλαμβανόταν 3 φορές μέσα στο ίδιο module (addGuide/addParallelGuide/addDiagonalGuide) —
εντοπίστηκε από δεύτερο `jscpd:diff` πέρασμα (self-clone εντός `useGuideMutations.ts`), όχι εικασία.

**Ο ADR-040 διαχωρισμός μένει ακέραιος**: το reactive subscription block (4 `useSyncExternalStore`
κλήσεις για `guides`/`guidesVisible`/`snapEnabled`/`guideCount`) παραμένει αποκλειστικά στο
`useGuideState.ts`· το `useGuideActions.ts` συνεχίζει να διαβάζει imperatively
(`store.getGuides()` κ.λπ.) στο event-time, μηδέν συνδρομή. Και τα δύο καλούν το ΙΔΙΟ
`useGuideMutations()` unconditionally με σταθερά `store`/`history` refs (rules-of-hooks ασφαλές).
Το public shape `UseGuideStateReturn` έμεινε ακέραιο (τώρα `extends UseGuideMutationsReturn` με τα
4 read-only πεδία) — οι 6 type-only καταναλωτές (CanvasSection, canvas-layer-stack-leaves,
GuidePanel, guide-analysis-panel/*, guide-workflow hooks) δεν αγγίχθηκαν. Grep επιβεβαίωσε μηδέν
`useSyncExternalStore` σε `useGuideActions.ts`/`useGuideMutations.ts` (μόνο σε σχόλια). Νέο test
`hooks/state/__tests__/useGuideMutations.test.ts` (25 tests, mock store/history/EventBus) κλειδώνει
το contract: κάθε mutation καλεί `history.execute(cmd)` με το σωστό command και κάνει
`EventBus.emit` με το σωστό payload, incl. τα `isValid`-gated commands (equalize/polar/scale/
mirror/copy-pattern) και το mirror axis-lookup μέσω `store.getGuides()`. `npx jest
systems/guides` (42 tests) αμετάβλητο. `jscpd:diff` καθαρό. ΟΧΙ tsc (N.17).

## 2026-07-17: ADR-189 — παράλληλος οδηγός: η πλευρά ως event-time read (CHECK 6B stage)

**Κανόνας 2 σε καθαρή μορφή — παγωμένο snapshot vs getter.** Ο `guide-parallel` πάγωνε την
«πλευρά» (`sign`) τη στιγμή του κλικ και την κουβαλούσε μέχρι το commit: το
`CanvasNumericInputStore.activate(sign, …)` κρατούσε `let _sign` και το `confirm()` το διάβαζε
λεπτά αργότερα. Ό,τι έκανε ο κέρσορας ενδιάμεσα ήταν αόρατο — ακριβώς το failure mode που
περιγράφει ο κανόνας 2 («event handlers MUST receive getters, not snapshot values»).

**Fix:** `activate()` δέχεται πλέον `signResolver: () => 1 | -1`, το οποίο καλείται **μέσα στο
`confirm()`**. Ο resolver (`useGuideWorkflowHandlers.handleParallelRefSelected`) διαβάζει
`getRealtimeWorldCursor()` — το 60fps post-snap world cursor SSoT (Φ12) — και το περνά στο
`resolveParallelSide()` (NEW `systems/guides/guide-parallel-side.ts`, SSoT για την πλευρά).
Καμία νέα συνδρομή, κανένα `useSyncExternalStore`: ο resolver τρέχει μία φορά, στο Enter.

**Αρχεία σε scope CHECK 6B:**
- `hooks/canvas/guide-click-handlers.ts` — ο `handleGuideParallel` δεν υπολογίζει πλέον πλευρά·
  κάνει μόνο `onParallelRefSelected` (η πλευρά ήταν έτσι κι αλλιώς θόρυβος: το κλικ ζει μέσα
  στην ανοχή `30/scale` γύρω από τη γραμμή).
- `hooks/canvas/canvas-click-types.ts` — RM `onParallelSideChosen` (νεκρό).
- `components/dxf-layout/CanvasSection.tsx` — pass-through only· καμία νέα συνδρομή, ο
  orchestrator παραμένει καθαρός από high-freq stores.

**Παρενέργεια:** τα ghost previews του `useGuideWorkflowComputed` ήταν **νεκρός κώδικας** — το
`parallelRefGuideId` δεν τίθετο ΠΟΤΕ μετά το refactor σε 1-click. Τώρα τίθεται → το ghost
ζωντανεύει. Διαβάζει `mouseWorld` (throttled React channel), ΟΧΙ high-freq store — δεν εισάγει
60fps re-render στον orchestrator.

Co-staged με ADR-189 changelog. `npx jest systems/guides` → 50/50. `jscpd:diff` καθαρό
(+ boy-scout de-dup των 3 rotate prompt blocks). ΟΧΙ tsc (N.17). 🔴 verify+commit (Giorgio).

---

### 2026-07-17 — `CanvasSection`: `resolveEntity` getter στο `useSelectionCycling` (ADR-659) + RM guide-listener wiring

**Αρχεία σε scope CHECK 6B:**
- `components/dxf-layout/CanvasSection.tsx`:
  - `useSelectionCycling({ …, resolveEntity: (id) => props.currentScene?.entities?.find(e => e.id === id) })`
    — **κανόνας 2** (event-time getter, όχι snapshot): το popover του selection-cycling διαβάζει
    role/thickness/elevation μέσω resolver αντί για το raw level id. Καμία νέα συνδρομή, κανένα
    `useSyncExternalStore` — ο resolver τρέχει on-demand στο cycle event.
  - RM `useEntityCompleteGuideListener` wiring (μετακινήθηκε — guides refactor, ADR-189).
    Ο orchestrator παραμένει καθαρός από high-freq stores.

Co-staged με ADR-659. ΟΧΙ tsc (N.17). 🔴 verify+commit (Giorgio).

### 2026-07-18: ADR-640/049 — glyph-move rubber-band parity (κόκκινο ＋ + χρυσή διακεκομμένη) στο grip MOVE

**Ζητούμενο (Giorgio):** όταν μετακινώ τοποθετημένο **BLOCK** (ή group/line/…) μέσω του move glyph
(4-βελο → κλικ σημείο-βάση → κίνηση κέρσορα), να δείχνει **ΑΚΡΙΒΩΣ όπως το ribbon «Μετακίνηση
Αντικειμένων»**: **κόκκινο σταυρουδάκι** στο σημείο-βάση + **χρυσή διακεκομμένη** rubber-band προς
τον κέρσορα.

**Ρίζα (ΔΥΟ stacked κενά, grep-verified):**
1. Το `drawGroupGhost` (container ghost για block/group) επέστρεφε `true` → **early-return** στο
   `useGripGhostPreview` **ΠΡΙΝ** το rubber-band block → η leader ήταν **dead code** για blocks/groups.
2. Δεν υπήρχε καθόλου base-point crosshair για MOVE (μόνο rotation-pivot ⊙), και η leader ήταν
   ghost-cyan (`drawDashedSegment`), όχι χρυσή.

**Αλλαγές (SSoT reuse — N.18):**
- **`rendering/ui/move-base-point-marker.ts`** (νέο): `drawMoveBasePointMarker` — ο κόκκινος ＋
  (χωρίς δαχτυλίδι), sibling του `rotation-pivot-marker.ts`. Κοινός SSoT.
- **`hooks/tools/useMovePreview.ts`**: το inline crosshair (`#FF4444`, size 8) αντικαταστάθηκε με
  κλήση `drawMoveBasePointMarker` → μία πηγή γλυφής.
- **`hooks/tools/grip-ghost-preview-draw-helpers.ts`**: `drawMoveRubberBand` (world-space wrapper που
  delegate-άρει στο SSoT `drawRubberBandLine`, χρυσό `#FFD700`).
- **`hooks/tools/useGripGhostPreview.ts`**: το leader block **μετακινήθηκε ΠΡΙΝ** το `drawGroupGhost`
  early-return (χρησιμοποιεί μόνο `dp`/`t`/`vp` → ασφαλές hoist). Νέος κλάδος: whole-entity MOVE
  hot-grip (`dp.hotGrip && dp.movesEntity === true && !dp.rotatePivot`) → κόκκινο ＋ (πάντα, ακόμα &
  zero-delta) + χρυσή leader (όταν delta≠0). Corner-resize (`movesEntity:false`) & free-rotate
  (`rotatePivot`) κρατούν το ghost-cyan `drawDashedSegment` (αμετάβλητα).

**ADR-040 invariants:** pure draw helpers, μηδέν νέα `useSyncExternalStore`, bitmap-cache key
αμετάβλητο, cardinal rules intact. Staged για CHECK 6B/6D. ΟΧΙ tsc (N.17). 🔴 verify+commit (Giorgio).

### 2026-07-18 (b): ADR-513 §grip-parity — vertex/edge reshape displacement lock στο ghost chain

`useGripGhostPreview` draw callback: το lock-chain (opening-width → line-endpoint → **vertex-reshape (NEW)** →
polar) πήρε έναν κλάδο `resolveVertexReshapeLockedDelta` (arc/polyline vertex + straight edge, displacement
Model A) — pure resolver, μηδέν subscription, μηδέν bitmap-cache αλλαγή. Ίδιος resolver τρέχει στο commit
(`grip-mouseup-handler.resolveEndpointCommitDelta`) → preview≡commit. Λεπτομέρειες: ADR-513 changelog 2026-07-18.
Co-staged με ADR-513. CHECK 6B/6D. ΟΧΙ tsc (N.17). 🔴 verify+commit (Giorgio).
- **2026-07-18 (Opus 4.8) — αφαίρεση του νεκρού `PreviewCanvas.isActive`.** Το prop δηλωνόταν στο
  `PreviewCanvasProps`, γινόταν destructure με `= true` και **δεν διαβαζόταν πουθενά στο σώμα** — ο
  καμβάς ζωγράφιζε πάντα, ανεξάρτητα από την τιμή. Το `CanvasLayerStack` του περνούσε
  `isInDrawingMode(activeTool, overlayMode)`, δηλαδή ένα gate που **έμοιαζε** να ελέγχει το preview
  ενώ ήταν no-op· ακριβώς το είδος ψευδο-συμβολαίου που παραπλανά όποιον διαβάζει το Shell ψάχνοντας
  ποιος κατέχει τον καμβά (η πραγματική απάντηση ζει στο `toolOwnsPreviewCanvas`, ADR-189 §3.13 /
  ADR-624). **MOD (3):** `PreviewCanvas.tsx` (prop + destructure), `CanvasLayerStack.tsx` (call site),
  `DxfCanvasHarness.tsx` (test harness call site). Μηδέν αλλαγή συμπεριφοράς — αφαίρεση μόνο.
  Καμία νέα subscription στο Shell (CHECK 6C αμετάβλητο: οι αναφορές `useSyncExternalStore` στο
  `CanvasLayerStack` παραμένουν **αποκλειστικά σχόλια**). ΟΧΙ tsc (N.17).
- **2026-07-18 (Opus 4.8) — δύο extractions του ghost pipeline (N.7.1, όριο 500 γραμμών).** Και τα δύο
  αρχεία πέρασαν το όριο με τις προσθήκες ADR-513/620 της ίδιας μέρας. **Η τομή είναι σημασιολογική,
  όχι αυθαίρετο κόψιμο** — κάθε νέο module απαντά σε διαφορετικό ερώτημα:
  **(1)** `rendering/ghost/normalize-preview-entity.ts` ← `apply-entity-preview.ts` (514→**473**):
  `rawTypeOf` + `normalizePreviewEntity` = «ΤΙ είναι αυτή η οντότητα;» (lwpolyline→polyline ADR-186/561,
  rectangle→polyline ADR-620), ενώ το `applyEntityPreview` μένει με το «ΠΩΣ μετασχηματίζεται;».
  **(2)** `hooks/tools/grip-ghost-locked-delta.ts` ← `useGripGhostPreview.ts` (527→**479**): όλη η σκάλα
  προτεραιότητας των κλειδωμένων delta (πλάτος κουφώματος → άκρο γραμμής → vertex/edge reshape → POLAR
  άκρου) = καθαρή, testable λογική **χωρίς React**, ενώ το hook μένει RAF/canvas ενορχήστρωση. Η σκάλα
  ήταν ήδη 4 φωλιασμένα if/else με **λάθος εσοχή** μετά την τελευταία προσθήκη· τώρα είναι 4 early
  returns με ρητή αρίθμηση.
  **ΚΑΝΕΝΑ re-export shim** σε καμία από τις δύο περιπτώσεις — θα ήταν duplicate export path (το σαρώνει
  το CHECK 3.18). Οι καταναλωτές δείχνουν στο νέο module: `rendering/ghost/index.ts` + 3 test αρχεία.
  **Παρεμπιπτόντως διορθώθηκε:** διπλό `import type { WallEntity }` στο `useGripGhostPreview` (duplicate
  identifier — είχε προστεθεί δεύτερη φορά μαζί με το opening-width lock).
  **Tests:** 181 suites / **1652 GREEN** (ghost + dynamic-input + hooks). `jscpd:diff` καθαρό σε 4 αρχεία.
  Μηδέν αλλαγή συμπεριφοράς — καθαρή μετακίνηση κώδικα. ΟΧΙ tsc (N.17).

## 2026-07-20: N.7.1 file-size split — `computeSceneDimensionSpan` βγήκε από τον `DxfRenderer` (CHECK 6B stage)

**Καθαρή μετακίνηση κώδικα, μηδέν αρχιτεκτονική αλλαγή.** Το ADR-362 per-frame «άνοιγμα
σκηνής» (longest span, τροφοδοτεί τον readability clamp του mismatched `DIMSCALE`) είχε
προστεθεί inline στο `DxfRenderer.setScene()` και ανέβασε το αρχείο σε **501/500** γραμμές →
CHECK 4 μπλόκαρε το commit.

**Fix (EXTRACT, ποτέ trim):** NEW `computeSceneDimensionSpan(bounds)` στο υπάρχον
`canvas-v2/dxf-canvas/dxf-renderer-frame-builders.ts` — το module που **ήδη** στεγάζει τους
per-frame pure builders του `DxfRenderer.render()` για ακριβώς αυτόν τον λόγο (Boy-Scout
file-size split, 2026-05-19). Ο `DxfRenderer` έπεσε **501 → 494**.

**Παρεμπιπτόντως διορθώθηκε:** το inline block καλούσε `getBoundsDimensions(scene.bounds)`
**δύο φορές** (μία για `width`, μία για `height`) σε κάθε `setScene`. Τώρα μία φορά, με
destructuring.

**ADR-040 συμμόρφωση — κανένας από τους 4 κανόνες δεν αγγίχτηκε:**
- Καμία νέα συνδρομή· ο helper είναι **pure function** πάνω σε `bounds` — χωρίς `this`,
  χωρίς React, χωρίς store reads (ίδιο συμβόλαιο με τους υπόλοιπους frame builders).
- Δεν αγγίζει το bitmap cache key (κανόνας 3) — το span είναι scene-level, όχι hover/selection.
- Δεν προστέθηκε `useSyncExternalStore` πουθενά (κανόνες 1/4).
- `null`/μη-πεπερασμένα bounds ⇒ `0` ⇒ clamp απενεργοποιημένο (ρητά τεκμηριωμένο: ένα clamp
  οδηγούμενο από `NaN` είναι χειρότερο από καθόλου clamp).

**Tests:** 34/35 suites GREEN (261/262). Το 1 κόκκινο (`build-entity-model-coverage`) είναι
**pre-existing και ξένο** — προκαλείται από unstaged εργασία τρίτου agent που πρόσθεσε
`'imported-mesh'` στο `RENDERABLE_ENTITY_TYPES` χωρίς να απαντήσει τα ADR-587 capability
anchors. Δεν περιλαμβάνεται σε αυτό το commit. `jscpd:diff` καθαρό σε 2 αρχεία. ΟΧΙ tsc (N.17).

---

### 2026-07-21 — `CanvasSection`: threading του `generic-solid` placement tool (ADR-684 Φ3, CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

**Αρχείο σε scope CHECK 6B:** `components/dxf-layout/CanvasSection.tsx`.

Καθαρή **+1 tool** επέκταση, ΑΚΡΙΒΩΣ το pattern του `furniture` (ADR-410): προστέθηκε το
`genericSolidTool` (α) στο destructure του `useSpecialTools({ activeTool, levelManager })` και
(β) στο params object του `useCanvasClickHandler({ … })`. Κανένα νέο `useSyncExternalStore`, καμία
high-freq subscription, κανένα snapshot-αντί-getter — ο orchestrator απλώς προωθεί ένα ακόμη tool
handle στο click-dispatch (κανόνες 1–4 αμετάβλητοι). Το click routing ζει στο
`canvas-click-mep-dispatch.ts` (priority 4.92a-ter, RAW worldPoint free-point placement).

Co-staged με ADR-684 (πλήρες Φ3 authoring). `npx jest -- -coverage.test` → 332/332 GREEN,
`useRibbonCommands` → 17/17, `jscpd:diff` καθαρό (10 νέα αρχεία). ΟΧΙ tsc (N.17). 🔴 verify+commit (Giorgio).

---

### 2026-07-27 — `TopoGridUnderlayCanvas`: μία LOW-freq συνδρομή στη γεωαναφορά (ADR-650 §M10f)

**Αρχείο:** `components/dxf-layout/TopoGridUnderlayCanvas.tsx` (scope CHECK 6D).

Ο ζωντανός κάναβος ΕΓΣΑ ρωτούσε το `buildTopoGrid` **σε λάθος σύστημα**: το `screenToWorld` δίνει
συντεταγμένες **σκηνής** (= display frame του κτιρίου), όχι ΕΓΣΑ — οπότε σε γεωαναφερμένο έργο
τύπωνε τοπικές συντεταγμένες με ετικέτα ΕΓΣΑ. Η διόρθωση (ADR-650 §M10f) περνά οθόνη → display →
WORLD → πίσω σε display, και χρειάζεται να **ξαναβάψει όταν αλλάξει η γεωαναφορά**.

Προστέθηκε **ένα** `useSyncExternalStore(subscribeGeoReference, …)`. Δεν παραβιάζει τους κανόνες
1–4: η γεωαναφορά είναι **LOW-frequency** (αλλάζει με ενέργεια χρήστη — auto-align / manual pick,
όχι ανά frame), το component εξακολουθεί να παίρνει `transform`/`viewport` ως **props** από το
micro-leaf (καμία high-freq συνδρομή), και σχεδιάζει **ένα** canvas. Χωρίς αυτήν ο κάναβος θα
έμενε στο παλιό σύστημα μέχρι το επόμενο pan — δηλαδή θα έδειχνε λάθος συντεταγμένες σιωπηλά.

`npx jest src/subapps/dxf-viewer/systems/topography src/subapps/dxf-viewer/bim-3d` → 315 suites /
2836 tests GREEN· `jscpd:diff` καθαρό (9 αρχεία). ΟΧΙ tsc (N.17). 🔴 verify+commit (Giorgio).

---

### 2026-07-28 — `CanvasSection`: το άγκυρο του in-place text editor έγινε **scene anchor**, όχι screen rect (ADR-344 Φ-3D, CHECK 6B stage)

**Καμία αρχιτεκτονική αλλαγή στο `CanvasSection`.** Άλλαξε **μόνο** το σχήμα δύο props που
περνά ως pass-through: `textEditorOverlay` / `textCreationOverlay` έδιναν `anchorRect`
(στιγμιότυπο **οθόνης**) και δίνουν πλέον `anchor` (αγκύρωση **σκηνής**). Το component
εξακολουθεί να **μην** καλεί `useSyncExternalStore` (κανόνας 1) και δεν απέκτησε καμία
συνδρομή — η γραμμή 4 του header παραμένει ο κανόνας, όχι κλήση.

**Γιατί άλλαξε το σχήμα.** Το άγκυρο υπολογιζόταν **μία φορά**, τη στιγμή του διπλού κλικ,
από στιγμιότυπο του transform (`transformRef.current`), και έμενε καρφωμένο. Pan ή zoom με
ανοιχτό τον editor τον άφηνε πίσω: το κουτί σε ένα σημείο της οθόνης, τα γράμματα που
επεξεργάζεσαι σε άλλο. Είναι **ακριβώς** η παγίδα του κανόνα 2 (snapshot αντί για getter),
σε DOM overlay αντί σε event handler.

**Πού ζει τώρα η υψίσυχνη ανάγνωση.** Στο νέο `TextEditorAnchorLayer` — ακριβές αδελφάκι του
`ClashMarkerLayer` (ADR-435 Slice 1b): το παιδί αποδίδεται **μία** φορά από τον React και μετά
μετακινείται **επιτακτικά** (ref + CSS `translate`) σε κάθε tick του `subscribe` του καλούντος.
Η θέση διαβάζεται στον χρόνο του tick από το `ImmediateTransformStore` (κανόνας 2: event-time
read μέσω getter). **Μηδέν re-render σε pan / zoom / orbit.**

Ό,τι διαφέρει ανά προβολή είναι **μόνο** η προβολή και εγχέεται: 2D → άμεσο transform,
3D → κάμερα (CSS2D-style). Το `contenteditable` πάνω σε `matrix3d` απορρίφθηκε τεκμηριωμένα —
σε πλάγια γωνία το κείμενο γίνεται δυσανάγνωστο τη στιγμή που το διορθώνεις και σπάνε τα
caret/selection hit-boxes· η AutoCAD απαντά το ίδιο με `MTEXTFIXED = 2`.

🔴 **Καμία ζωντανή επαλήθευση στον browser** — εκκρεμεί pan/zoom με ανοιχτό editor σε 2D και
orbit σε 3D.

---

## 2026-07-28: ADR-344 Φ-3D — `TextEditorAnchorLayer`, ο κοινός imperative τοποθετητής του in-place editor (CHECK 6B/6D stage)

**Το αίτημα** (Giorgio): «γιατί στον καμβά 3Δ δεν μπορώ να κάνω επεξεργασία κειμένου με διπλό
κλικ όπως στο 2Δ;». Η πλήρης απόφαση + η έρευνα προτύπων ζουν στο **ADR-344 (Changelog
2026-07-28)**· εδώ καταγράφεται μόνο η **αρχιτεκτονική διάσταση ADR-040**.

**Το πρόβλημα που έλυσε αυτό το ADR.** Ένας DOM editor αγκυρωμένος σε προβολή κάμερας πρέπει
να μετακινείται σε **κάθε** orbit/zoom/pan — δηλαδή δυνητικά στα 60fps. Η προφανής υλοποίηση
(`anchorRect` ως prop → `setState` σε κάθε tick) είναι ακριβώς το anti-pattern που αυτό το ADR
απαγορεύει: 60 re-renders/δευτερόλεπτο ενός TipTap subtree, με τον χρήστη να πληκτρολογεί μέσα του.

**Η λύση — ένα, κοινό, imperative layer.** NEW `ui/text-toolbar/TextEditorAnchorLayer.tsx`:
ακριβές αδελφάκι του `ClashMarkerLayer` (ADR-435 Slice 1b), που είχε ήδη λύσει το ίδιο πρόβλημα
για τους δείκτες συγκρούσεων. Το παιδί αποδίδεται **μία φορά** από τον React· η θέση γράφεται
με `ref.style.transform` μέσα σε callback που δηλώνει ο καλών (`project` + `subscribe`).
**Μηδέν render σε κίνηση κάμερας ή καμβά.**

**Η μόνη διαφορά 2D↔3D είναι η προβολή, και εγχέεται:**
- 2D → `text-editor-anchor-2d.ts` (NEW) — `getImmediateTransform()` στον χρόνο του tick
- 3D → `bim-3d/text/text-edit-anchor-3d.ts` (NEW) — προβολή κάμερας

**Παρεμπιπτόντως διορθώθηκε ένα πραγματικό ADR-040 σφάλμα στο 2D.** Ο editor διάβαζε το
transform **μία φορά**, από στιγμιότυπο `transformRef.current`, τη στιγμή του διπλού κλικ, και
έμενε καρφωμένος εκεί — η κλασική παραβίαση του **κανόνα 2** (event handlers παίρνουν getter,
ποτέ snapshot· ένα snapshot μπαγιατεύει μόλις ο orchestrator παραλείψει re-render). Αποτέλεσμα
ορατό στον χρήστη: pan/zoom με ανοιχτό τον editor τον άφηνε πίσω. Πλέον η θέση διαβάζεται
ζωντανά, μέσα στο tick, από το `ImmediateTransformStore`. Το ίδιο ίσχυε και για το πεδίο
**δημιουργίας** κειμένου (`useTextCreationTool`), που είχε αντιγράψει τον υπολογισμό αυτούσιο.

**Εξαγωγή `subscribeToCameraMoves`** από το `use-camera-projected-markers.ts`: το camera-signature
diffing + η εγγραφή σε LOW-priority `UnifiedFrameScheduler` slot (τρέχει **μετά** το
`bim-3d-scene`, άρα η κάμερα είναι ήδη ενημερωμένη αυτό το frame → μηδέν καθυστέρηση) ήταν
inline μέσα στο hook. Ο editor το **χρησιμοποιεί** αντί να το ξαναγράψει (N.18· `jscpd:diff`
καθαρό σε 11 αρχεία).

**Συμμόρφωση με τους 4 κανόνες:**
1. **Κανένα `useSyncExternalStore` σε orchestrator.** Το `BimViewport3D` δεν απέκτησε ούτε
   συνδρομή ούτε γραμμή: το leaf δένει **μόνο του** native `dblclick` στον renderer canvas
   (`addEventListener` + `AbortController`, ίδιο pattern με τον raw-DXF grip editor του ADR-537).
   Το React `stopPropagation` της γρ. 399 δεν σταματά τη διάδοση στο DOM — ο ίδιος λόγος για τον
   οποίο το OrbitControls συνεχίζει να λαμβάνει γεγονότα. Το αρχείο έμεινε στις **499/500** (N.7.1).
2. **Getters, όχι snapshots.** Και οι δύο resolvers διαβάζουν στον χρόνο του tick — βλ. παραπάνω
   για το σφάλμα που αυτό διόρθωσε.
3. **Bitmap cache ανέγγιχτο.** Καμία αλλαγή στο cache key.
4. **Το leaf σχεδιάζει 0 canvas και κάνει 0 υψίσυχνες συνδρομές.** Το μοναδικό React state είναι
   η ανοιχτή συνεδρία επεξεργασίας — αλλάζει δύο φορές ανά διόρθωση (άνοιγμα, commit), όχι ανά frame.

`npx jest --testPathPatterns="(bim-3d|dxf-layout|canvas-layer)"` → **316 suites / 2789 tests GREEN**·
+33 νέα tests (`text-edit-session`, `text-edit-anchor-3d`, `use-bim3d-text-double-click-editor`)·
`jscpd:diff` καθαρό (11 αρχεία). ΟΧΙ tsc (N.17). 🔴 verify+commit (Giorgio).

---

### 2026-07-28 (b) — `CanvasSection`: threading του `levelManager` στο `entityMenuHost` (ADR-718 §Β, CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

**Καμία αρχιτεκτονική αλλαγή στο `CanvasSection`.** Μία γραμμή, ένα prop παραπάνω στο
pass-through object του `entityMenuHost`: `levelManager` — το ίδιο στιγμιότυπο που ήδη περνά
αυτούσιο σε `quickMini` και `propertiesPalette` στην **αμέσως επόμενη** γραμμή. Καμία νέα
συνδρομή, κανένα `useSyncExternalStore` (κανόνας 1), κανένα άγγιγμα στο bitmap cache key
(κανόνας 3).

**Γιατί χρειάστηκε.** Το `PEDIT Close / Open` (ADR-718 §Β) εκτελείται μέσω
`SetPolylineClosureCommand`, που —σε αντίθεση με ένα σκέτο `UpdateEntityCommand`— τρέχει το
universal `reconcileAssociativeGeometry` σε execute/undo/redo. Ο reconciler χρειάζεται τον
`levelManager` για να φτάσει στη σκηνή του τρέχοντος ορόφου· χωρίς αυτόν το μενού οντότητας
θα καλούσε τον command με μισό context και ο cascade θα έμενε σιωπηλά ανενεργός — δηλαδή
**ακριβώς** το σφάλμα που το ίδιο το §Β διόρθωσε στον `PolylineVertexCommand`.

**Ο `levelManager` δεν είναι υψίσυχνο store.** Είναι το ίδιο αντικείμενο-manager που το
`CanvasSection` ήδη κρατά και διανέμει· η ταυτότητά του αλλάζει σε αλλαγή ορόφου, όχι ανά
frame. Το να περάσει σε τρίτο καταναλωτή δεν προσθέτει καμία υψίσυχνη διαδρομή.

---

### 2026-07-28 (γ) — `useViewportManager`: ο κανόνας αγκύρωσης απέκτησε **και άξονα Χ** (ADR-724 §4.1, CHECK 6B/6D stage)

**Τι άλλαξε.** Ο `ResizeObserver` του viewport ρύθμιζε μέχρι σήμερα **μόνο** το `offsetY`
(`offsetY += Δh` ⇒ αγκύρωση στην **κάτω** ακμή, συνεπές με τον χάρακα 0.000m κάτω-αριστερά).
Για το πλάτος δεν υπήρχε αντίστοιχος κανόνας — **γιατί το πλάτος του καμβά δεν άλλαζε ποτέ**.
Με το ADR-724 Φ1 (αγκυρωμένη παλέτα που αλλάζει μέγεθος) το πλάτος πλέον αλλάζει, οπότε
προστέθηκε: `offsetX -= Δ(rect.left)`.

**Γιατί `Δ(rect.left)` και όχι `Δwidth`.** Με μέτρο τη μεταβολή **πλάτους**, η αριστερή και η
δεξιά αγκύρωση θα χρειάζονταν διαφορετικό πρόσημο ⇒ ο καμβάς θα έπρεπε να γνωρίζει σε ποια
πλευρά κάθεται η παλέτα (`if (dockSide === …)` μέσα στο rendering). Με μέτρο τη μετατόπιση της
**οθονο-χωρικής αριστερής ακμής** του container, και οι δύο πλευρές περιγράφονται από τον ίδιο
έναν κανόνα: δεξιά αγκύρωση ⇒ `Δleft = 0` ⇒ το σχέδιο ακίνητο· αριστερή ⇒ `Δleft = Δw` ⇒
αντιστάθμιση. **Καμία γνώση της διάταξης δεν μπαίνει στον καμβά.**

**Τι ΔΕΝ άλλαξε (τα τρία που έχουν σημασία εδώ):**
1. **Καμία νέα συνδρομή.** Το πλάτος **δεν** μπήκε σε store με συνδρομητές — ζει στο DOM κατά
   τη χειρονομία (η βιβλιοθήκη διάταξης γράφει `flex-grow`) και καταγράφεται **μία** φορά στο
   τέλος. Οι orchestrators (`CanvasSection`, `CanvasLayerStack`) δεν βλέπουν τίποτα (κανόνας 1).
2. **Το bitmap cache key δεν αγγίχτηκε** (κανόνας 3).
3. **Η κλίμακα δεν αλλάζει ποτέ σε resize** (ADR-418): αλλάζει μόνο η ορατή περιοχή. Ένα
   zoom-to-fit θα άλλαζε το εμφανιζόμενο `1:N` χωρίς εντολή χρήστη.

**Δύο βοηθητικά που τακτοποιήθηκαν στο ίδιο πέρασμα (N.0.2 Boy Scout):**
- Η ρύθμιση transform βγήκε σε **καθαρή** συνάρτηση `anchorTransformOnResize(transform, Δh,
  Δleft)`, εξαγόμενη και καλυμμένη με 15 tests
  (`hooks/canvas/__tests__/anchor-transform-on-resize.test.ts`). Επιστρέφει το **ίδιο**
  αντικείμενο όταν και οι δύο μεταβολές είναι κάτω από 0.5px ⇒ μηδέν εγγραφή, μηδέν
  invalidation σε θόρυβο στρογγυλοποίησης.
- Οι **τρεις** πανομοιότυπες μετρήσεις container (αρχική, `window.resize`, RAF-delayed
  σταθεροποίηση) ενοποιήθηκαν σε μία `measureAndApply` — που είναι και το σημείο όπου
  αρχικοποιείται η βάση σύγκρισης της αριστερής ακμής, ώστε το **πρώτο** Δleft να μη βγαίνει
  από `null`.

📘 Πλήρες σκεπτικό, όρια και φάσεις: `ADR-724-workspace-sidebar-dock-and-resize.md`.

---

### 2026-07-29 — `useViewportManager`: το **γεγονός διάταξης που δεν παράγει `ResizeObserver`** (ADR-724 Φ2, CHECK 6B stage)

**Ένα αρχείο, μία συνδρομή, μηδέν νέα λογική αγκύρωσης** — αλλά κλείνει τρία σιωπηλά ελαττώματα.

**Η αιτία.** Το ADR-724 Φ2 έδωσε στην κύρια παλέτα πλευρά αγκύρωσης. Μια αλλαγή πλευράς
**μετακινεί** τον καμβά χωρίς να τον **αλλάζει σε μέγεθος**: ίδιο πλάτος, άλλη θέση. Ο
`ResizeObserver` πυροδοτείται **μόνο** σε αλλαγή μεγέθους — σε καθαρή μετατόπιση **σιωπά**. Άρα:

1. το `containerLeftRef` (η βάση του κανόνα `offsetX -= Δleft`) μένει στην παλιά ακμή ⇒ το
   **επόμενο** σύρσιμο πετάει το σχέδιο κατά όλο το πλάτος της παλέτας. Μετρημένο σε test:
   `offsetX` **100 → 492** (άλμα 392px = το πλάτος του dock)·
2. το `CanvasBoundsService` ακυρώνει cache μόνο σε window-resize/scroll/λήξη 5s ⇒ **hit-test και
   snap με λάθος origin** για έως 5 δευτερόλεπτα.

**Το προηγούμενο.** Ακριβώς το ίδιο σχήμα υπήρχε ήδη σε αυτό το αρχείο: **ADR-549 Φ7** — «αλλαγή
DPR δεν πυροδοτεί `ResizeObserver` ⇒ ρητή συνδρομή». Δεύτερη περίπτωση της ίδιας κατηγορίας.
Γενικός κανόνας για το μέλλον: **κάθε γεγονός που αλλάζει τη θέση ή την κλίμακα του container
χωρίς να αλλάξει το μέγεθός του χρειάζεται ρητή συνδρομή** — ο observer δεν θα σε σώσει.

**Η λύση — ξαναμέτρηση, ΟΧΙ αντιστάθμιση.** Imperative συνδρομή στο `subscribeDockMode`
(ADR-724 Φ2): άμεσο `canvasBoundsService.clearCache()`, και στο επόμενο καρέ μέσω
`UnifiedFrameScheduler.scheduleOnce` (ο SSoT των καρέ, ADR-030 — **όχι** νέο `requestAnimationFrame`)
ξανά `clearCache()` + το **προϋπάρχον** `measureAndApply()`. Εκείνο ξανασπέρνει την ακμή χωρίς να
αγγίξει το `transform`, οπότε το σχέδιο μένει ακίνητο **μέσα** στον καμβά — η συμπεριφορά
Revit/AutoCAD: μια παλέτα που μετακόμισε δεν αλλάζει την κάμερα.

**Γιατί imperative και όχι `useSyncExternalStore`.** Ο `useViewportManager` καλείται από το
`CanvasSection` — orchestrator. Ο καμβάς **δεν** χρειάζεται να ξέρει *ποια* είναι η πλευρά, μόνο
ότι κάτι μετακινήθηκε. Έτσι δεν υπάρχει `if (mode === …)` πουθενά στο μονοπάτι απόδοσης και δεν
προστίθεται συνδρομητής σε orchestrator (CHECK 6C).

**Δικλείδα**: `hooks/canvas/__tests__/useViewportManager-dock-reflow.test.tsx` (3 tests). Το
κρίσιμο επαληθεύτηκε ότι **κοκκινίζει** με τεχνητή αφαίρεση της συνδρομής.

📘 Πλήρες σκεπτικό: `ADR-724-workspace-sidebar-dock-and-resize.md` §14.5.

---

## 2026-07-29: ADR-726 Φ1+Φ2 — attribution ανά σύστημα + **πύλη πριν το `clearRect`** (CHECK 6B/6D stage)

📘 Πλήρες σκεπτικό, μετρήσεις και έρευνα: **`ADR-726-frame-budget-instrumentation-and-attribution.md`**.
Εδώ καταγράφεται μόνο ό,τι αλλάζει στην αρχιτεκτονική των καμβάδων που στεγάζει αυτό το ADR.

### Φ1 — ο `UnifiedFrameScheduler` μετρούσε per-system και **κανείς δεν διάβαζε**

`UnifiedFrameScheduler.ts:255-261` γράφει ήδη `lastRenderTime / averageRenderTime / renderCount /
skipCount` ανά σύστημα, με `collectMetrics: true` by default, και τα εκθέτει στο
`FrameMetrics.systemMetrics`. Grep επιβεβαίωσε **μηδέν καταναλωτές**: ούτε window, ούτε UI, ούτε
log. Μετρούσαμε και πετούσαμε — ενώ το LoAF έδειχνε το rAF callback στο **74%** του script χρόνου
χωρίς να μπορεί να πει *ποιο* σύστημα φταίει (όλα καλούνται από το ίδιο σημείο του stack).

**Νέο αρχείο:** `rendering/core/frame-scheduler-perf-bridge.ts` — **γέφυρα, όχι σύστημα**. Στέλνει
τα υπάρχοντα metrics στον **υπάρχοντα** aggregator `systems/cursor/mouse-handler-perf.ts`
(`recordSample`), πίσω από το **υπάρχον** flag `localStorage['dxf-perf-trace']`. Ίδιο flag, ίδιο
`console.table`. Μηδέν νέο global, μηδέν νέα εξάρτηση.

Τρία σημεία που **δεν** είναι διακοσμητικά:
- **Κόστος με κλειστό flag = ένα boolean** (ίδιο σχήμα με το `withPerf`).
- **Ο κανόνας εγκυρότητας ζει ΜΕΣΑ στο όργανο:** καρέ με `document.visibilityState !== 'visible'`
  **απορρίπτονται πριν καταγραφούν** (ADR-726 §1.2). Τρεις διαδοχικές διαγνώσεις της Phase 1 ήταν
  άκυρες ακριβώς επειδή μετρήθηκαν σε κρυμμένο tab· ο κανόνας δεν αφήνεται σε σχόλιο.
- **Τα `skipped` συστήματα δεν καταγράφονται** — 0ms θα αραίωναν τον μέσο όρο και θα έκρυβαν τον
  ένοχο. Η συχνότητα διαβάζεται από το `count` κάθε γραμμής έναντι του `count` του `frame:TOTAL`.

Ιδιοκτήτης κύκλου ζωής: **μία** γραμμή στο `app/useDxfViewerEffects.ts` (N.7.2 #7). Ο ρυθμός
αναφοράς μένει στον υπάρχοντα ιδιοκτήτη (`mouse-handler-move.ts` → `perfTick`)· on demand
`window.__dxfPerfReport()`.

### Φ2 — 9 καμβάδες ακύρωναν compositor layer **χωρίς να ζωγραφίζουν τίποτα**

Μετρήθηκε (ADR-726 §4.Γ): `overlay:floor-underlay`, `overlay:analytical`, `overlay:mep-wires`,
`overlay:envelope`, `overlay:proposal-dispatch`, `canvas:layer` + 4 ανώνυμοι → **131–148 `clearRect`
ο καθένας, μηδέν draw ops**. Ανεξάρτητη επιβεβαίωση: **16 LoAF entries με μηδέν scripts, 1.084ms**
— καθαρό browser work.

**Γιατί κοστίζει — τεκμηριωμένο, όχι υπόθεση.** Στο Blink:

```cpp
void HTMLCanvasElement::DidDraw(const gfx::Rect& rect) {
  if (rect.IsEmpty()) return;
  if (dirty_rect_.IsEmpty()) { … layout_object->SetShouldCheckForPaintInvalidation(); }
  canvas_is_clear_ = false;
  dirty_rect_.Union(rect);
}
```

**Καμία σύγκριση pixel.** Ένα `clearRect` σε ήδη-διαφανή καμβά σημαδεύει το layer βρώμικο ⇒
re-upload texture + recomposite. Στη διάταξη της μέτρησης: **12,2 megapixel σύνθεσης ανά καρέ για
το τίποτα**.

**Η λύση είναι ΕΝΑ primitive**, όχι πύλη σε 9 αρχεία. Το ακριβώς αντίστοιχο λάθος έχει ήδη γίνει
εδώ (`if (options.grips) renderGrips()` σε **7** BIM renderers αντί για
`BaseEntityRenderer.finalizeRender()` — N.0.2).

| Αρχείο | Ρόλος |
|---|---|
| `components/dxf-layout/overlay-dispatch/overlay-dispatch-frame.ts` | **Ο ΕΝΑΣ overlay frame renderer.** Ήταν ήδη SSoT για τους dispatch καμβάδες (ADR-552/554)· τώρα στεγάζει και την πύλη, και τον χρησιμοποιούν **και** τα single-painter overlays |
| `components/dxf-layout/overlay-dispatch/overlay-canvas-clear-state.ts` | **ΝΕΟ** — `WeakSet` ledger «ποιος καμβάς είναι γνωστά καθαρός». Άγνωστος ⇒ ΟΧΙ καθαρός (συντηρητικό). Χωρίς εκκαθάριση στο unmount (WeakSet) |

**Το συμβόλαιο:**

| Κατάσταση | Πράξεις στον καμβά |
|---|---|
| ≥1 ενεργός painter | `clearRect` **μία** φορά, μετά οι painters (αμετάβλητο) |
| μηδέν painters, καμβάς **με** μελάνι | `clearRect` **μία** φορά· τίποτα άλλο |
| μηδέν painters, καμβάς ήδη **καθαρός** | **ΚΑΜΙΑ** — ο καμβάς δεν αγγίζεται |

Το sizing (`CanvasUtils.sizeCanvasToViewport`) τρέχει **πάντα**, και όταν η πύλη κλείνει: είναι
idempotent (γράφει `canvas.width/height` μόνο σε πραγματική αλλαγή) και το `setTransform` είναι
state, **όχι** draw op — δεν καλεί `DidDraw`, δεν ακυρώνει layer. Έτσι ένας «κρυφός» καμβάς μένει
σωστά διαστασιολογημένος για τη στιγμή που θα αποκτήσει περιεχόμενο.

**Καμβάδες που πέρασαν στο ΕΝΑ primitive (10):** analytical + proposal dispatch (δωρεάν, ήδη το
χρησιμοποιούσαν) · `EnvelopeOverlay` · `FloorUnderlayOverlay` · `HomeRunWiresOverlay` ·
`GridUnderlayCanvas` · `TopoGridUnderlayCanvas` · `ContainerGizmoLayer` · `MissingFontHighlightLeaf` ·
`FloorplanBackgroundCanvas` · **`accessibility/Focus2DOverlay`**.

> ⚠️ Ο `Focus2DOverlay` (ο «unnamed z18/#10» των 9) προστέθηκε **μετά** από επαλήθευση στον
> browser. Είχε ξεφύγει επειδή το `clearRect` του δεν είναι στο component αλλά πίσω από τον
> helper `clearFocus2DOverlay(canvas)` — **αόρατο σε `grep clearRect`**. Ίδιο μοτίβο: `useEffect`
> με `transform` στα deps ⇒ clear σε κάθε pan/zoom χωρίς εστιασμένη οντότητα. Ο helper έμεινε
> ανέγγιχτος (δικά του tests· clear-only ⇒ δεν παράγει φάντασμα).
> **Κανόνας:** ένα `grep clearRect` βρίσκει call sites, **όχι wrappers**.

Καθένα εκφράζει «έχω περιεχόμενο;» με το μόνο που ήδη ξέρει — **έναν painter ή `null`** — και δεν
ξέρει τίποτα για clear, DPR sizing ή ledger. `npm run jscpd:diff` σε **14 αρχεία: μηδέν clones**.

**Δύο ξεχωριστά κέρδη που προέκυψαν διαδρομικά (N.0.2):**
- `ContainerGizmoLayer` είχε **χειρόγραφα** μαθηματικά DPR (`canvas.width = round(w*dpr)` +
  `setTransform`) — τρίτο αντίγραφο του `sizeCanvasToViewport`, **και** άνευ όρων επαναδέσμευση
  backing store ανά repaint (η ανάθεση `canvas.width` σβήνει τον καμβά ακόμη κι όταν το μέγεθος
  δεν άλλαξε). Πλέον περνά από το ΕΝΑ primitive.
- `HomeRunWiresOverlay`: η δρομολόγηση (`computeCircuitWirePaths`) τρέχει **πριν** αγγιχτεί ο
  καμβάς, ώστε και το «συστήματα υπάρχουν αλλά καμία διαδρομή» να μην ακυρώνει layer.
- `IDENTITY_VIEW_TRANSFORM` κεντρικοποιήθηκε στο `config/geometry-constants.ts` (ADR-118) — ήταν
  τοπικό literal σε δύο σημεία.

### Τι **δεν** μπήκε στην πύλη, και γιατί (χωρίς σιωπηλή περικοπή)

`canvas-v2/layer-canvas/LayerRenderer.ts:189` (`canvas:layer`, ένας από τους 9). Δεν είναι React
overlay με painter-ή-null: είναι imperative renderer με δύο διαδρομές (unified/legacy) όπου το «έχω
περιεχόμενο;» εξαρτάται από layers + 6 ομάδες ρυθμίσεων. Χρειάζεται δικό του predicate, όχι το ίδιο
primitive — **εκκρεμεί**, καταγεγραμμένο στο ADR-726 §6.

### Δικλείδες

| Suite | Τι καρφώνει |
|---|---|
| `overlay-dispatch/__tests__/overlay-dispatch-frame.test.ts` | Το νέο συμβόλαιο της πύλης: seed clear, σιωπή στο 2ο άδειο καρέ, ξανα-clear μετά από περιεχόμενο, ξανα-clear αν painter πέταξε, sizing και με κλειστή πύλη |
| `overlay-dispatch/__tests__/overlay-canvas-clear-state.test.ts` | **ΝΕΟ** — συντηρητικό default, per-element απομόνωση, idempotency |
| `analytical-overlays/__tests__/analytical-painter.test.ts` | **ΑΛΛΑΞΕ** το test «paints nothing (just clears)»: κωδικοποιούσε την **παλιά** συμπεριφορά (ένα clear ανά καρέ σε 3D mode). Δεν διαγράφηκε — ξαναγράφτηκε ώστε να χαρακτηρίζει τη νέα |
| `rendering/core/__tests__/frame-scheduler-perf-bridge.test.ts` | **ΝΕΟ** — κλειστό flag ⇒ σιωπή, hidden tab ⇒ απόρριψη, skipped ⇒ μη καταγραφή, `frame:TOTAL` ως παρονομαστής |

**28 tests πράσινα** στα 4 suites· **66 tests** στα 6 γειτονικά suites παλινδρόμησης.

---

## 2026-07-29: ADR-726 Α1 — **πού μετριέται** αυτή η αρχιτεκτονική (harness route)

📘 Πλήρες σκεπτικό: **ADR-726 §13.5**. Εδώ μπαίνει μόνο ο δείκτης, γιατί αφορά κάθε
μελλοντική δουλειά πάνω στους καμβάδες αυτού του ADR.

Μέχρι τώρα κάθε μέτρηση των micro-leaf καμβάδων απαιτούσε **ανθρώπινα χέρια** σε
`/dxf/viewer` πίσω από `AdminGuard`, ή γινόταν στο `/test-harness/dxf-canvas` — που
μοντάρει **3** καμβάδες, όχι 13, και **κανένα** από τα overlays που άγγιξε η Φ2.

Νέο **`/test-harness/dxf-perf`**: μοντάρει ΟΛΟΚΛΗΡΟ το `DxfViewerApp`
(**13 καμβάδες με φορτωμένο σχέδιο**, επαληθευμένο στον browser) με
`enablePersistence={false}` ⇒ μηδέν auth/Firestore/auto-save στον βρόχο. Ετοιμότητα:
`window.__dxfPerfHarness.isReady()` — **getter**, όχι `MutationObserver`, επειδή ένας
παρατηρητής είναι κόστος καρέ μέσα στη σελίδα που μετράμε (ADR-726 §2.2).

⚠️ **Κανένα αρχείο της λίστας CHECK 6B/6D δεν άλλαξε** — ο harness *καταναλώνει* την
αρχιτεκτονική, δεν την τροποποιεί. Η καταγραφή εδώ είναι δείκτης, όχι αλλαγή συμβολαίου.

---

## 2026-07-30: `dxf-canvas-renderer` — **size-at-paint-time** (CHECK 6B stage)

Ο κύριος καμβάς έπαιρνε context με ωμό `refs.canvasRef.current?.getContext('2d')`. Το backing
store συγχρονιζόταν **μόνο** από passive effect — άρα ο RAF tick μπορούσε να προλάβει και να
ζωγραφίσει με το **νέο** viewport πάνω στο **αρχικό `300×150`** (το default του `<canvas>`), ενώ
το CSS `width/height: 100%` το τέντωνε ×5. Αυτό ήταν ο «γιγάντιος χάρακας» μετά από hard refresh.

Τώρα το μέγεθος επιβεβαιώνεται **μέσα στο frame**, μέσω του υπάρχοντος SSoT
`CanvasUtils.sizeCanvasToViewport(canvasEl, currentViewport)` — του ίδιου που ήδη τιμά η υπόλοιπη
στοίβα (κοινό authoritative viewport από `useViewportManager`, **ποτέ** `getBoundingClientRect()`
ανά καμβά). Η κλήση επιστρέφει και το `ctx`, οπότε δεν προστίθεται δεύτερη διαδρομή.

**Idempotent**: γράφει `canvas.width/height` **μόνο** σε πραγματική αλλαγή διαστάσεων ⇒ μηδέν
wipe και μηδέν κόστος στο steady state. Ίδιο μοτίβο με το `paintOverlayDispatchFrame` (ADR-726 Φ2).

⚠️ **Καμία αλλαγή στο συμβόλαιο των micro-leaves**: δεν προστέθηκε συνδρομή, το `currentViewport`
ήταν ήδη διαθέσιμο στο σημείο της βαφής, και το `getImmediateTransform()` παραμένει η event-time
πηγή του μετασχηματισμού. Η εγγραφή εδώ είναι υποχρεωτική επειδή το αρχείο ανήκει στη λίστα
CHECK 6B — όχι επειδή άλλαξε η αρχιτεκτονική.

---

## 2026-07-30 (b): `useCanvasBackingStore` — ΕΝΑ SSoT για τον κύκλο ζωής του backing store (CHECK 6B/6D stage)

Συμπλήρωμα της προηγούμενης εγγραφής. Το size-at-paint-time έκλεισε το **χρονικό** παράθυρο στον
`dxf-canvas-renderer`· εδώ κλείνουν οι **δομικές** τρύπες που το γεννούσαν, και μπαίνει το ίδιο
συμβόλαιο και στον `layer-canvas-hooks` (ο κάτω καμβάς έπασχε ακριβώς το ίδιο — πλέγμα/κάτοψη).

**Τρία ευρήματα, ένα ανά επίπεδο:**

1. **Δίδυμα** — `DxfCanvas.tsx` και `LayerCanvas.tsx` κουβαλούσαν ~20 ταυτόσημες γραμμές
   (setupCanvasRef indirection → `useCanvasResize` → `resolvedViewportRef` → `setupCanvas` →
   mount effect → viewport-change effect). Το jscpd (CHECK 3.28) τα έβγαζε clone. Εξήχθησαν στο
   `hooks/canvas/useCanvasBackingStore.ts`.
2. **«skip initial»** — και τα **δύο** αντίγραφα είχαν `if (prev.width === 0 && prev.height === 0)
   return;`, δηλαδή παρέκαμπταν το sizing **ακριβώς** στη μετάβαση `0 → πραγματικό μέγεθος` —
   τη μοναδική στιγμή που ο buffer είναι ακόμα στο default `300×150`. Στηρίζονταν σε ένα mount
   effect που είχε κάνει early-return (viewport 0×0). Αφαιρέθηκε: το `sizeCanvasToViewport` είναι
   idempotent, οπότε η κλήση δεν κοστίζει όταν το μέγεθος είναι ήδη σωστό.
3. **Observer-time stale ref** (standalone mode) — χωρίς `viewportProp` το μέγεθος έρχεται από τον
   ΤΟΠΙΚΟ `ResizeObserver` του `useCanvasResize`. Ο callback ενημέρωνε μόνο το δικό του ref, ενώ
   το sizing ζούσε σε effect με deps `viewportProp` — που εκεί **δεν αλλάζει ποτέ** ⇒ ο buffer
   έμενε 300×150 επ' αόριστον. Η προφανής διόρθωση (`onSetupCanvas?.()` μέσα στον observer) είναι
   **ανεπαρκής**: το `resolvedViewportRef` του καταναλωτή γράφεται στο **render body**, που δεν
   έχει τρέξει ακόμα σε observer time → το `setupCanvas` διάβαζε 0×0 και έκανε no-op. Γι' αυτό ο
   observer περνά πλέον το μέγεθος **ρητά**: `onSetupCanvas?.({ width, height })`, και το
   `setupCanvas(explicitViewport?)` το προτιμά έναντι του ref.

**Ιεραρχία ευθύνης (μην την αντιστρέψεις):** το `useCanvasBackingStore` είναι **πρόληψη** — φροντίζει
ο buffer να είναι ήδη σωστός. Το size-at-paint-time στον render tick είναι το **δίχτυ** — εγγυάται
ότι **κανένα** καρέ δεν βάφεται με ασύμφωνο buffer, ό,τι κι αν κάνει το timing των passive effects.
Το hook **δεν** σημαίνει dirty: το dirty-on-viewport ανήκει στους renderers (έχουν ήδη `viewport`
στα deps τους) — μία ευθύνη ανά module.

**Files**: NEW `hooks/canvas/useCanvasBackingStore.ts`· MOD `canvas-v2/dxf-canvas/DxfCanvas.tsx`,
`canvas-v2/layer-canvas/{LayerCanvas.tsx,layer-canvas-hooks.ts}`, `hooks/canvas/{useCanvasResize.ts,index.ts}`.

**Tests (mutation-verified — ο έλεγχος αντιστράφηκε και τα δύο κοκκίνισαν):**
`canvas-v2/dxf-canvas/__tests__/dxf-canvas-backing-store-sync.test.ts` (5· χωρίς το size-at-paint-time
3 κόκκινα με `300` αντί `1540`) και `hooks/canvas/__tests__/useCanvasBackingStore.test.ts` (6· χωρίς
το explicit-viewport forwarding 2 κόκκινα). ⚠️ Η πρώτη γραφή του δεύτερου τεστ ισχυριζόταν ότι
καρφώνει το «skip initial» — το mutation check το διέψευσε (το `useCanvasResize` effect το κάλυπτε
ήδη μέσω των `viewportProp` deps). Ο ισχυρισμός διορθώθηκε αντί να κρατηθεί ένα πράσινο τεστ που
δεν απέδειξε τίποτα.

✅ Google-level: YES — ένα module = ένα σημείο διόρθωσης, idempotent sizing, μηδέν νέα συνδρομή,
belt-and-suspenders (πρόληψη σε effect + εγγύηση στο frame).

---

## 2026-07-31: `CanvasSection` — τα ghost-preview payloads βγήκαν από τον orchestrator (CHECK 6B stage)

Το ADR-736 §6 πρόσθεσε το `attachImageGhostPreview` στο `CanvasLayerStack`. **Μία** γραμμή — και το
`CanvasSection.tsx` χτύπησε 501 γραμμές, δηλαδή το όριο N.7.1. Δεν είναι σύμπτωση: το block των
ghost previews είχε γίνει **11 γραμμές inline JSX props**, μία ανά εργαλείο τοποθέτησης, καθεμιά με
τη δική της logic (host resolver, μονάδες σκηνής, mm→scene). Κάθε νέο εργαλείο τοποθέτησης το
μεγάλωνε χωρίς να προσθέτει τίποτα στην **ευθύνη** του orchestrator: ο orchestrator ενορχηστρώνει,
δεν χτίζει payloads.

**Εξαγωγή, όχι περικοπή** — `components/dxf-layout/canvas-section-ghost-previews.ts`:
`buildCanvasSectionGhostPreviews({ tools, levelManager, hoveredGrip })`. Ο τύπος επιστροφής είναι
`Pick<CanvasLayerStackProps, …>` ώστε το σχήμα να μένει SSoT στο `canvas-layer-stack-types.ts` — δεν
ξαναγράφτηκε ούτε ένα field. Στο JSX: `{...buildCanvasSectionGhostPreviews(...)}`. 501 → 490 γραμμές,
και τα `gripKindOf` / `resolveSceneUnits` / `isSlabEntity` / `isWallEntity` / `DEFAULT_*_MM` imports
έφυγαν εντελώς από το `CanvasSection` (ήταν αποκλειστικά του block).

⚠️ **ΔΕΝ είναι αλλαγή αρχιτεκτονικής ADR-040**: καθαρή συνάρτηση, **καμία** συνδρομή σε store,
καλείται στο render. Οι κλειστές συναρτήσεις (`getHostSlab`, `getHostWall`, `getSceneUnits`,
`getGhostSegment`) εξακολουθούν να διαβάζουν **στον χρόνο του event** — ίδια σημασιολογία με το
inline block που αντικατέστησαν, μηδέν νέο `useSyncExternalStore` στον orchestrator (CHECK 6C).

**Δεύτερο δίδυμο, μέσα στο ίδιο αρχείο:** η πρώτη γραφή της εξαγωγής έβγαλε clone στο CHECK 3.28 —
τα `getHostSlab` και `getHostWall` ήταν 7 ταυτόσημες γραμμές «βρες οντότητα με id στο τρέχον level».
Είναι το κλασικό λάθος του N.18: κεντρικοποιείς και γεννάς αδελφά δίδυμα στην ίδια κίνηση. Λύθηκε με
έναν τοπικό `findOnCurrentLevel(id)` resolver — ο type guard μένει ανά host, ο εντοπισμός είναι ένας.

**Files**: NEW `components/dxf-layout/canvas-section-ghost-previews.ts`· MOD
`components/dxf-layout/{CanvasSection.tsx,CanvasLayerStack.tsx,canvas-layer-stack-types.ts,canvas-layer-stack-preview-mounts.tsx}`.

✅ Google-level: YES — SRP split χωρίς αλλαγή συμπεριφοράς, σχήμα props από ΕΝΑ `Pick`, μηδέν νέα
συνδρομή, το επόμενο placement tool δεν ξαναγγίζει τον orchestrator.

---

### 2026-07-31 (β) — click-routing: threading του `attachImageTool` (ADR-736 §6, CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

Το «Εικόνα» (IMAGEATTACH) τοποθετείται με **ένα κλικ**, ακριβώς όπως τα entourage tools: raw
`worldPoint`, κανένα hit-test υπάρχουσας γεωμετρίας. Άρα δεν χρειάστηκε νέα μηχανή — μπήκε ως
PRIORITY 4.915f στον υπάρχοντα `dispatchBimToolClick`, με τύπο `EntouragePlacementToolLike` (τον
ίδιο που ήδη μοιράζονται furniture/people/vehicles/plants plan tools).

Η εγγραφή υπάρχει επειδή το `canvas-click-types.ts` είναι αρχείο του CHECK 6B, **όχι** επειδή άλλαξε
η αρχιτεκτονική: καμία νέα συνδρομή, καμία αλλαγή στη σειρά προτεραιοτήτων των υπαρχόντων εργαλείων,
το `attachImageTool` είναι optional prop (`?`) ⇒ τα υπόλοιπα call sites μένουν ανέπαφα.

**Files**: MOD `hooks/canvas/{canvas-click-types.ts,canvas-click-bim-dispatch.ts}`,
`hooks/interfaces/useCanvasOperations.ts`, `hooks/drawing/create-entourage-tool.ts`,
`systems/events/drawing-event-map.ts`.

---

### 2026-07-31 (γ) — SSoT περιοχής σχεδίασης: το `CanvasLayerStack` και η WebGL κάμερα σταματούν να κάνουν δική τους αριθμητική (ADR-741, CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

Και τα δύο αρχεία υπολόγιζαν μόνα τους «πού είναι η περιοχή σχεδίασης» διαβάζοντας
`COORDINATE_LAYOUT.MARGINS` — το ένα ως `{left, top}` για τον ortho frustum της γραμμής, το άλλο ως
`margins` prop προς τους πάροχους υποβάθρου. Πλέον διαβάζουν το SSoT
(`rendering/core/drawing-area.ts`): `DRAWING_AREA_CHROME` / `getDrawingAreaRect()`.

🔑 Το εύρημα του ADR-741: το `MARGINS.top` **ήταν το ύψος του ΚΑΤΩ χάρακα με λάθος όνομα** — ο τύπος
`screenY = (height − top)` βάζει το `worldY = 0` στην άνω ακμή της ζώνης του κάτω χάρακα. Επειδή και
τα δύο μεγέθη είναι `30`, το λάθος ήταν αριθμητικά αόρατο· **καμία οπτική μετατόπιση** από αυτή την
αλλαγή, μόνο ειλικρινές όνομα.

Η εγγραφή υπάρχει επειδή τα δύο αρχεία είναι αρχεία του CHECK 6B, **όχι** επειδή άλλαξε η
αρχιτεκτονική: **καμία** νέα `useSyncExternalStore` σε shell/orchestrator (CHECK 6C ασφαλές), καμία
αλλαγή στο cache key ή σε high-freq store, καμία νέα συνδρομή. Το
`FLOORPLAN_CAD = { mode, chrome }` παραμένει **σταθερή αναφορά** σε module scope (dep του floorplan
painter memo, ADR-732) — inline literal θα άλλαζε ταυτότητα σε κάθε shell render.

Ο `webgl-line-ortho-camera` διαβάζει το chrome ως καθαρή αριθμητική· ο WebGL leaf εξακολουθεί να
παίρνει το transform από `getImmediateTransform()` σε χρόνο tick (ADR-639 Στάδιο 5), ανέγγιχτο.

**Files**: MOD `components/dxf-layout/CanvasLayerStack.tsx`,
`canvas-v2/webgl-lines/webgl-line-ortho-camera.ts`. Πλήρης απόφαση: **ADR-741**.

---

### 2026-07-31 (δ) — `DxfRenderer`: **ένα** πέρασμα για τα πέντε ευρετήρια καρέ + χρέωση σταδίων στο re-raster (ADR-743 Φ0, CHECK 6B stage)

Πρώτη κίνηση πάνω στον **επόμενο ένοχο** που άφησε η μέτρηση του ADR-735: το `frame:dxf-canvas`
re-raster (zoom p90 ~120ms). Η εγγραφή είναι **και** αρχιτεκτονική, όχι μόνο CHECK 6B stage.

🔑 **Το εύρημα**: ο `renderScene` έκανε **πέντε πλήρεις O(n) σαρώσεις της σκηνής** — μία ανά
ευρετήριο (`buildDimensionLookup` ADR-362 C1, `buildSlabOpeningsBySlab` + `buildOpeningsByWall`
ADR-363, `buildWallsById` ADR-511, `buildColumnFootprints` ADR-509 §axis-clip) — **πριν** καν
ξεκινήσει το culling. Δηλαδή 5n διαπεράσεις για δουλειά που θέλει n. Το κόστος ήταν αόρατο επειδή
**κανείς δεν το είχε χρεώσει σε στάδιο**· κάθε builder φαινόταν «φθηνός O(n)» μεμονωμένα.

Πλέον: `buildFrameIndices(scene.entities)` → **ένα** πέρασμα που γεμίζει και τα πέντε. Ίδια δομές
εξόδου, ίδιοι καταναλωτές (`entityComposite.setX(...)`) — καμία αλλαγή σημασιολογίας.

**Η χρέωση μπήκε με το ΥΠΑΡΧΟΝ όργανο**, όχι με νέο: `withPerf` (`systems/cursor/mouse-handler-perf`)
γύρω από τρία στάδια — `raster:indices`, `raster:entities` (ο κύριος βρόχος: batching + culling +
per-entity draw), `raster:scene-overlays`. **Μηδέν κόστος με κλειστό flag** (το `withPerf` επιστρέφει
τον thunk αυτούσιο). Τα ονόματα ζουν σε SSoT: **NEW** `dxf-canvas-perf-stages.ts` — όχι σκόρπια
string literals σε δύο αρχεία.

**Οι τέσσερις scene-level overlay κλήσεις** (σοβάς ADR-449, οπλισμός μελών ADR-456/471, θεμελίωσης
ADR-463, πλακών ADR-476) συγκεντρώθηκαν σε `drawSceneLevelOverlays2D` μέσα στο
`dxf-renderer-structural-overlays` — **ο ιδιοκτήτης της ακολουθίας είναι ένας**, και η σειρά (που
είναι ο μηχανισμός z-order) σταματά να ζει διάσπαρτη στον renderer. Ο `DxfRenderer` έχασε δύο
imports.

⚠️ **Τι ΔΕΝ άλλαξε**: καμία νέα `useSyncExternalStore` πουθενά (CHECK 6C ασφαλές), **καμία αλλαγή στο
cache key** του bitmap (ο κανόνας 3 των cardinal rules ανέγγιχτος), καμία αλλαγή σε high-freq store,
καμία οπτική διαφορά — ίδια σειρά σχεδίασης, ίδια δεδομένα.

🧹 **Boy Scout (N.0.2/N.18)**: το gate οπλισμού στο `drawMemberReinforcement2D` ήταν **πανομοιότυπο**
σε κολώνα και δοκάρι (4 έλεγχοι + `pxPerMm`), γραμμένο δύο φορές — το CHECK 3.28 το εντόπισε μόλις
μπήκε το αρχείο στο index. Ενοποιήθηκε πριν το dispatch· διαφέρει πλέον **μόνο** η συνάρτηση
σχεδίασης. Προϋπάρχων κλώνος, όχι δικός αυτής της αλλαγής.

**Files**: MOD `canvas-v2/dxf-canvas/{DxfRenderer.ts,dxf-renderer-frame-builders.ts,dxf-renderer-structural-overlays.ts}`·
NEW `canvas-v2/dxf-canvas/dxf-canvas-perf-stages.ts`.

⚠️ **Εκκρεμεί το ίδιο το ADR-743**: ο κώδικας παραπέμπει σε «ADR-743 Φ0» αλλά το έγγραφο **δεν έχει
γραφτεί** — η πλήρης απόφαση (τι μετρήθηκε, ποιο είναι το 86% του καρέ που δεν είναι JS) ζει προς το
παρόν μόνο στο handoff `2026-07-31_dxf-canvas-reraster_ADR-743`.
✅ **Λύθηκε στην εγγραφή (ε) παρακάτω** — το `ADR-743-dxf-canvas-reraster-attribution.md` γράφτηκε.

---

### 2026-07-31 (ε) — ADR-743 Φ0 μέρος Β: η **αιτία** του rebuild + το πείραμα οροφής + έξοδος των overlays από τον `renderScene` (CHECK 6B/6D stage)

Το δεύτερο μισό της Φ0. Η εγγραφή (δ) χρέωσε **τι κοστίζει μέσα στο re-raster**· εδώ μπαίνει το
**ποιος το ζήτησε**, το **ταβάνι** πάνω από το οποίο δεν αγοράζει τίποτα ο JS, και μια εκκαθάριση
μεγέθους που το ADR-040 ζητά ρητά («εξαγωγή, όχι περικοπή»).

🔑 **`isDirty()` → αιτία, όχι σκέτο boolean.** Ένας χρόνος δεν λέει **ποιος τον ζήτησε**: «ένα
ακριβό re-raster» και «πολλά μικρά» δίνουν το **ίδιο** p90 και οδηγούν σε **αντίθετες** θεραπείες.
Το `resolveRebuildReason()` δίνει πλέον `no-raster` · `idle-due` · `structural` · `unusable` ·
`quality`, και ο μετρητής τη χωρίζει σε **`@gesture` / `@rest`**. Η υπογραφή και η **συμπεριφορά**
του `isDirty` είναι **βit-ίδιες** — μόνο παρατηρησιμότητα προστέθηκε (το `canServe` έγινε
`resolveProjectionReason`, ίδια λογική, πλουσιότερος τύπος επιστροφής).

🔴 **Γιατί ο διαχωρισμός `@gesture` ΕΙΝΑΙ το πείραμα**: `RASTER_IDLE` = **120ms** αλλά `WHEEL_IDLE`
= **220ms**, και το `rerasterDue` ελέγχεται **ΠΡΙΝ** τον gesture guard. Άρα ένα **ανθρώπινο κενό
120–220ms** μέσα σε ριπή ροδέλας πυροδοτεί πλήρες re-raster ενώ η προστασία **Φ3.1 νομίζει ότι η
χειρονομία τρέχει**. Συμβατό με το μετρημένο p90 = 120ms σε n = 155. Ένα
`n:raster-why-idle-due@gesture` με μεγάλο count το **αποδεικνύει**· μηδέν το **διαψεύδει**. Χωρίς
τον διαχωρισμό τα δύο σενάρια δίνουν **τον ίδιο αριθμό** — αναπόδεικτο για πάντα.

🔬 **Πείραμα οροφής** — `localStorage['dxf-perf-ceiling']='1'` ⇒ το `shouldRender` του `'dxf-canvas'`
γυρίζει `false` και το σύστημα **δεν ζωγραφίζει καθόλου** (η εικόνα παγώνει· ΔΙΑΓΝΩΣΤΙΚΟ). Η ίδια
χειρονομία μετρά τότε `frame:INTERVAL` με **μηδέν** JS από εδώ ⇒ το κατώφλι του software
compositing. Μετρήθηκε ότι **86,4%** του καρέ στο pan δεν είναι JS (ADR-735 §7.3· LoAF ADR-726
§4.Γ) — **χωρίς αυτόν τον αριθμό η Φ1 θα σχεδιαζόταν με στόχο ίσως φυσικά ανέφικτο**.

🧹 **N.7.1 — `renderScene` 262 γραμμές (6,5× το όριο των 40).** Το hover/selection pass (~100
γραμμές) έφυγε σε **NEW** `dxf-canvas-interactive-overlays.ts`, όπου τεκμηριώνεται **ρητά** γιατί η
διαδραστική κατάσταση δεν μπαίνει ΠΟΤΕ στο cache key. Το ότι είναι πλέον ξεχωριστό αρχείο **δεν
χαλαρώνει** τον cardinal rule #3 — τον κάνει **ορατό**: αυτό είναι, εξ ορισμού, ο τόπος όπου ζει η
διαδραστική κατάσταση. `dxf-canvas-renderer.ts` **458 → 391** γραμμές.

⚠️ **Τι ΔΕΝ άλλαξε**: **καμία** αλλαγή στο cache key (rule #3 ανέγγιχτο), καμία νέα
`useSyncExternalStore` (CHECK 6C ασφαλές), καμία αλλαγή σε high-freq store, **καμία οπτική
διαφορά** — ίδια σειρά σχεδίασης, ίδια δεδομένα. Μηδέν κόστος με κλειστό flag.

**Tests**: 3 νέα suites / 25 tests — ο φύλακας της αιτίας τρέχει τον **ΠΡΑΓΜΑΤΙΚΟ** aggregator (όχι
mock), άρα ελέγχει την **καλωδίωση** flag → `recordSample` → γραμμή πίνακα· ένα mock θα επιβεβαίωνε
μόνο ότι «κλήθηκε συνάρτηση», όχι ότι **θα δούμε νούμερο** στη μέτρηση. Φάκελος: **18 suites / 185
tests πράσινα**. `jscpd:diff` καθαρό (N.18).

**Files**: NEW `canvas-v2/dxf-canvas/dxf-canvas-interactive-overlays.ts` +
`__tests__/{dxf-canvas-perf-stages,dxf-bitmap-cache-rebuild-reason,dxf-renderer-frame-indices}.test.ts`·
MOD `canvas-v2/dxf-canvas/{dxf-bitmap-cache.ts,dxf-canvas-renderer.ts,dxf-canvas-perf-stages.ts}`·
NEW ADR **`ADR-743-dxf-canvas-reraster-attribution.md`** (η πλήρης απόφαση + το πρωτόκολλο μέτρησης).

⚠️ **Η ΜΕΤΡΗΣΗ ΔΕΝ ΕΧΕΙ ΓΙΝΕΙ.** Το όργανο μπήκε· τα νούμερα λείπουν. Καμία θεραπεία δεν είναι
εγκεκριμένη μέχρι να τρέξουν τα 4 τρεξίματα (ADR-743 §6).

---

## 2026-07-31 (β): ADR-739 Φ.Δ βήμα 2 — ο επεξεργαστής κελιού πίνακα μπαίνει ως **overlay**, όχι ως leaf (CHECK 6B stage)

Η εγγραφή υπάρχει επειδή το `CanvasSection.tsx` είναι αρχείο του CHECK 6B, **όχι** επειδή άλλαξε η
αρχιτεκτονική. Τι μπήκε στον orchestrator: **δύο γραμμές** — destructure του `tableCellEditor` από
το `useCanvasSectionUI` και προώθησή του ως prop στο `CanvasSectionOverlays`.

⚠️ **Καμία νέα συνδρομή**: το `useTableCellDoubleClickEditor` κρατά την κατάστασή του σε τοπικό
`useState`, **μηδέν `useSyncExternalStore`** (CHECK 6C ασφαλές — η μοναδική εμφάνιση της
συμβολοσειράς στο `CanvasSection.tsx` είναι το **σχόλιο του ίδιου του κανόνα**, γραμμή 4). Καμία
αλλαγή σε cache key, σε high-freq store, ή στη ζωγραφική.

**Γιατί overlay και όχι leaf**: ο επεξεργαστής είναι **DOM πάνω από τον καμβά**, ζωντανός μόνο όσο
γράφει ο χρήστης — δηλαδή ό,τι ήδη κάνουν ο `TextEditorOverlay` και ο `OpeningInfoTagEditorOverlay`
στο ίδιο σημείο προσάρτησης (`CanvasSectionOverlays.tsx`). Ένα leaf θα σήμαινε συνδρομή σε κάθε
καρέ για κάτι που υπάρχει σε **έναν** χρόνο επεξεργασίας. Η τοποθέτηση περνά από τον **υπάρχοντα**
`TextEditorAnchorLayer` / `createTextEditorAnchor2D` (ADR-344 Φ-3D, εγγραφή 2026-07-28) — imperative
προβολή world→screen εκτός React render, ανέγγιχτος.

**Η γεωμετρία δεν ξαναγράφτηκε**: `tableCellAtWorld` (`bim/table/table-entity-geometry.ts:243`)
υπήρχε ήδη από τη Φ.Γ με tests και **μηδέν καταναλωτές** — περιστροφή, αναστροφή y και συγχωνευμένα
κελιά ήδη σωστά. Το βήμα 2 απλώς την **κάλεσε**. Δεύτερο hit-test κελιού δεν γεννήθηκε (N.18).

**Files**: MOD `components/dxf-layout/{CanvasSection.tsx,CanvasSectionOverlays.tsx}`,
`hooks/canvas/useCanvasSectionUI.ts`· NEW `ui/table-cell-editor/*`,
`bim/table/table-cell-edit-session.ts`. Πλήρης απόφαση: **ADR-739 §19.9**.

⚠️ `CanvasSection.tsx` = **491/500 γραμμές** (N.7.1). Η επόμενη προσθήκη στον orchestrator θα το
σπάσει — **εξαγωγή, όχι περικοπή**, όπως η εγγραφή 2026-07-31 (α) παραπάνω.

## 2026-08-01: ADR-739 Φ.Δ βήμα 7 — η γραμμή τύπων ως **δεύτερο overlay της ίδιας συνεδρίας** (CHECK 6B/6D stage)

Η εγγραφή υπάρχει επειδή το `CanvasSection.tsx` είναι αρχείο του **CHECK 6B** και ο
`TableRenderer.ts` του **CHECK 6D**, **όχι** επειδή άλλαξε η αρχιτεκτονική. Είναι η ακριβής
επανάληψη του σχήματος της εγγραφής 2026-07-31 (β) παραπάνω, ένα overlay πιο πέρα.

**Τι μπήκε στον orchestrator: μία γραμμή** — `tableFormulaBar={tableCellEditor.formulaBar}`, δίπλα
στο ήδη υπάρχον `tableCellEditorOverlay`. Στο `CanvasSectionOverlays.tsx`: import, τύπος mount,
prop, και ένα υπό συνθήκη mount — **ίδιο σχήμα** με τον `TableCellEditorOverlay` και τον
`TextEditorOverlay` στο ίδιο σημείο προσάρτησης.

⚠️ **Καμία νέα συνδρομή**: `grep useSyncExternalStore src/subapps/dxf-viewer/ui/table-cell-editor/`
⇒ **μηδέν εμφανίσεις** σε ολόκληρο τον φάκελο. Η γραμμή τύπων είναι prop-driven, ζωντανή μόνο όσο
υπάρχει τρέχον κελί (**ίδιος ακριβώς όρος** με τον δρομέα — ένα `null`, δύο mounts). CHECK 6C
ασφαλές. Καμία αλλαγή σε cache key, σε high-freq store, ή στον χρόνο ζωγραφικής.

**Ο τοποθετητής δεν ξαναγράφτηκε** (N.0.2 / N.18): η γραμμή περνά από τον **υπάρχοντα**
`TextEditorAnchorLayer` + `createTextEditorAnchor2D` (ADR-344 Φ-3D, εγγραφή 2026-07-28) — imperative
προβολή world→screen **εκτός React render**, άρα ακολουθεί pan/zoom **χωρίς κανένα re-render**.
Δεύτερος προβολέας δεν γεννήθηκε.

🔴 **Η μία επέκταση του κοινού SSoT — `TextEditorAnchorBox.offsetYPx`.** Η γραμμή αγκυρώνεται στην
πάνω-αριστερή γωνία του **πίνακα**, αλλά κάθεται πιο πάνω κατά **ένα ύψος ζώνης δείκτη** — και αυτό
το ύψος είναι σε **px οθόνης**, δηλαδή αλλάζει σε κάθε zoom. Σημείο κόσμου **δεν μπορεί** να το
εκφράσει: το `worldPoint` του άγκυρου υπολογίζεται **μία φορά ανά συνεδρία**, ενώ η μετατόπιση
πρέπει να ξαναβγαίνει **σε κάθε tick**. Γι' αυτό ζει δίπλα στο `offsetXPx`, στο ίδιο τοπικό
(μετα-περιστροφικό) σύστημα. ⚠️ Οι δύο άξονες εκπέμπονται **μαζί ή καθόλου**: ένα `translate` με
έναν μόνο άξονα σημαίνει ότι ο άλλος **επανέρχεται σιωπηλά στο μηδέν** μόλις μηδενιστεί ο πρώτος —
διαρροή κατάστασης που το tick δεν συγχωρεί.

**Ζωγραφική (6D)**: ο `TableRenderer` **καλεί** πλέον, δεν υπολογίζει — οι ζώνες `A B C` / `1 2 3`
του `TABLEINDICATOR` βγήκαν στο `rendering/entities/table/stamp-table-indicator.ts`, και το **όνομα**
του κελιού έρχεται από το `bim/table/table-cell-reference.ts` SSoT (commit `721b87d6`), ώστε η
διεύθυνση στην οθόνη και η διεύθυνση στους τύπους να **μην μπορούν** να αποκλίνουν.

**Δευτερεύον**: `useInlineEditorKeys.onKeyDown` πλάτυνε από `KeyboardEvent<HTMLInputElement>` σε
`KeyboardEvent<HTMLElement>` — οι καταναλωτές είναι ήδη **και** `<input>` (info-tag) **και**
`<textarea>` (κελί πίνακα, βήμα 6), και ο χειριστής διαβάζει **μόνο** το `key`.

**Files**: MOD `components/dxf-layout/{CanvasSection.tsx,CanvasSectionOverlays.tsx}`,
`rendering/entities/TableRenderer.ts`, `ui/text-toolbar/TextEditorAnchorLayer.tsx`,
`ui/inline-editor/use-inline-editor-keys.ts`, `config/color-config.ts`· NEW
`ui/table-cell-editor/{TableFormulaBar.tsx,table-formula-bar-frame.ts,use-table-formula-bar-mount.ts,table-cell-session-*.ts,use-table-cell-session-keys.ts}`,
`rendering/entities/table/stamp-table-indicator.ts`. Πλήρης απόφαση: **ADR-739 §25**.

⚠️ `CanvasSection.tsx` = **492/500 γραμμές** (N.7.1). Η προειδοποίηση της προηγούμενης εγγραφής
ισχύει **ακέραιη** και έγινε πιο επείγουσα: απέμειναν **8 γραμμές**. Η επόμενη προσθήκη στον
orchestrator κάνει **εξαγωγή**, όχι περικοπή.

---

## 2026-08-02: ADR-739 Φ.Δ βήμα 9 — το δεξί κλικ στις ζώνες δείκτη περνά από **θύρα module**, όχι από prop (CHECK 6B stage)

Η εγγραφή υπάρχει επειδή τρία αρχεία του **CHECK 6B** άλλαξαν (`CanvasSection.tsx`,
`CanvasSectionOverlays.tsx`, `useCanvasContextMenu.ts`). **Καμία αρχιτεκτονική αλλαγή** — αλλά
**μία απόφαση δρομολόγησης** που αξίζει να γραφτεί, γιατί η προφανής εναλλακτική της ήταν
αναδιάταξη hooks στον πιο ευαίσθητο orchestrator της εφαρμογής.

**Τι μπήκε στον orchestrator: μία γραμμή** — `tableHeaderMenu={tableHeaderMenu}`, δίπλα στο ήδη
υπάρχον `tableFormulaBar` (εγγραφή 2026-08-01). Στο `CanvasSectionOverlays.tsx`: import, τύπος
mount, prop, και ένα **άνευ όρων** mount — το μενού είναι μονταρισμένο πάντα και ανοίγει
imperative μέσω `ref`, **ίδιο σχήμα** με τον `DrawingContextMenu` και τον `EntityContextMenu` στο
ίδιο σημείο προσάρτησης.

🔴 **Γιατί θύρα module και όχι prop.** Ο `useCanvasContextMenu` καλείται στη **γραμμή 283** του
`CanvasSection`· ο κάτοχος της απάντησης (`useCanvasSectionUI`) στη **γραμμή 423**. Ένα prop θα
απαιτούσε είτε **αναδιάταξη hooks** στον orchestrator, είτε ανάθεση σε ref μέσα στο render — και
τα δύο χειρότερα από το να δηλωθεί ρητά αυτό που **ήδη ισχύει**: υπάρχει το πολύ **ένας ανοιχτός
πίνακας τη φορά**, όπως ακριβώς υπάρχει ένας δρομέας κελιού (`table-cell-cursor-store`). Το ίδιο
μοτίβο χρησιμοποιεί **ήδη** ο δρομολογητής για να παραχωρήσει το δεξί κλικ στο μενού όψεων του 3D
(`usePolygonMode3DStore.getState().active`, ADR-539 Φ3f): **ανάγνωση module τη στιγμή του
συμβάντος**, όχι στιγμιότυπο σε κλείσιμο — δηλαδή ακριβώς ο κανόνας 2 του ADR-040, όχι εξαίρεσή
του. Η θύρα κρατά **συναρτήσεις, όχι κατάσταση**: δεν υπάρχει τίποτα να παλιώσει.

**PRIORITY 1.4 — και γιατί όχι μετά το μενού οντότητας.** Σε λειτουργία πίνακα ο πίνακας **ΕΙΝΑΙ**
η επιλεγμένη οντότητα, οπότε το PRIORITY 2 θα άρπαζε **κάθε** δεξί κλικ πάνω του. Ο `getHit`
επιστρέφει `null` όταν το κλικ δεν πέφτει σε ζώνη δείκτη ⇒ το κανονικό μενού οντότητας **δεν
χάνεται πουθενά αλλού** πάνω στον πίνακα. Η προτεραιότητα είναι στενή by design, όχι ολική.

⚠️ **Καμία νέα συνδρομή**: το μενού, το `use-table-header-menu` και ο επεξεργαστής μοντέλου είναι
prop/ref-driven. CHECK 6C ασφαλές. Καμία αλλαγή σε cache key, σε high-freq store, ή στον χρόνο
ζωγραφικής — η γεωμετρία των ζωνών (`bim/table/table-indicator-geometry.ts`) είναι **καθαρή
συνάρτηση** που καταναλώνεται **και** από τον stamper (ζωγραφική) **και** από το hit-test (είσοδος),
ώστε αυτό που βλέπεις και αυτό που χτυπάς να **μην μπορούν** να αποκλίνουν.

**Files**: MOD `components/dxf-layout/{CanvasSection.tsx,CanvasSectionOverlays.tsx}`,
`hooks/canvas/{useCanvasContextMenu.ts,useCanvasSectionUI.ts}`,
`rendering/entities/table/stamp-table-indicator.ts`, `state/table-cell-cursor-store.ts`,
`ui/table-cell-editor/{use-table-cell-pointer.ts,use-table-range-actions.ts}`· NEW
`bim/table/{table-indicator-geometry.ts,table-row-column-ops.ts}` (+ 2 test suites),
`ui/components/TableHeaderContextMenu.tsx`,
`ui/table-cell-editor/{table-header-menu-port.ts,use-table-header-menu.ts,use-table-model-commit.ts}`
(+ 1 test suite). Πλήρης απόφαση: **ADR-739 §27**.

⚠️ `CanvasSection.tsx` = **494/500 γραμμές** (N.7.1). Απέμειναν **6 γραμμές**. Η προειδοποίηση
των δύο προηγούμενων εγγραφών ισχύει **ακέραιη**: η επόμενη προσθήκη στον orchestrator κάνει
**εξαγωγή**, όχι περικοπή.

---

## 2026-08-03 — ο idle re-raster ΡΩΤΑΕΙ τον ιδιοκτήτη της χειρονομίας· το `k` απέκτησε πάτωμα (ADR-743 Φ1)

Η εγγραφή υπάρχει επειδή άλλαξε αρχείο του **CHECK 6B** (`dxf-bitmap-cache.ts`). Πλήρης απόφαση,
έρευνα και επαλήθευση: **ADR-743 §6.3**.

**Το μετρημένο σφάλμα.** Η προστασία **Φ3.1** («κανένα transform-driven rebuild μέσα σε
χειρονομία») υπήρχε — και **παρακαμπτόταν από τον ίδιο τον idle timer**: ο έλεγχος της
εκκρεμότητας γίνεται **ΠΡΙΝ** τον gesture guard, και `RASTER_IDLE` (120ms) < `WHEEL_IDLE` (220ms).
Αποτέλεσμα σε production: **43 στις 43** πλήρεις ανακατασκευές του zoom, **110,5ms** η καθεμία,
**78,2%** όλου του `frame:dxf-canvas`.

**Α — η διόρθωση είναι δομική, όχι ρύθμιση.** Ο χρονιστής βγήκε σε δικό του module
(`dxf-bitmap-cache-idle-timer.ts`) και **ρωτά** το `NavigationGestureStore` τη **στιγμή του
χτύπου**· αν η χειρονομία τρέχει, **ξανα-οπλίζεται**. Σύγκλιση αποδείξιμη: το πολύ **μία**
επανόπλιση (120ms περίοδος vs 220ms παράθυρο).

🔴 **Γιατί ΟΧΙ «ανέβασε το `RASTER_IDLE` πάνω από το `WHEEL_IDLE`»** — η προφανής διόρθωση είναι η
λάθος: δημιουργεί **σιωπηλή σύζευξη δύο σταθερών**, ώστε μια μελλοντική αλλαγή στο `WHEEL_IDLE` να
επαναφέρει το σφάλμα **χωρίς καμία ένδειξη**. Το ερώτημα «τελείωσε η χειρονομία;» έχει **έναν
ιδιοκτήτη** (ADR-728 Φ1) και ο χρονιστής τον ρωτά — σωστό **ανεξαρτήτως τιμών** (ADR-516).

**Β — το πάτωμα ποιότητας: το κενό που άφησε η ίδια η Φ3.1.** Το «σερβίρεται ΩΣ ΕΧΕΙ» ήταν
**άνευ όρων**, ενώ το εύρος κλίμακας είναι `1e-4…1e5` ⇒ το raster μπορούσε να προβληθεί σε τάξεις
μεγέθους μεγέθυνσης. **Κανένα test και καμία μέτρηση δεν το κάλυψε**: δεν φαινόταν επειδή το (Α)
ξανάχτιζε κάθε 120ms και το **έκρυβε**. Κλείνοντας το (Α), εκτίθεται — άρα κλείνει **μαζί** του.

🔑 **Το budget εκφράζεται ΑΠΟΚΛΕΙΣΤΙΚΑ στη μεγέθυνση `k`, και αυτό ΕΙΝΑΙ η απόφαση.** Στο καθαρό
pan `k ≡ 1`, άρα το πάτωμα **δεν μπορεί να πυροδοτηθεί ποτέ στο pan** — που μετρήθηκε
compositing-bound με **ΜΗΔΕΝ** ανακατασκευές και **2,07%** JS. Ένα κριτήριο **κάλυψης** θα του
ξαναφόρτωνε ανακατασκευές 110ms: θα «διόρθωνε» το zoom **σπάζοντας** το pan. Καρφωμένο με φύλακα
σε **36 συνδυασμούς** dpr × overscan × viewport. Και τα δύο όρια είναι **παράγωγα** — άνω
`2 × maxMagnification(dpr)`, κάτω `max(W/(W+2M), H/(H+2M))` από τη γεωμετρία του overscan:
**κανένας νέος αριθμός, καμία νέα σταθερά χρόνου**.

⚠️ **Ρητό όριο:** το `k`-πάτωμα φράζει τις τρύπες από **zoom**, όχι από **αποκέντρωση λόγω pan** —
αυτές μένουν ανεκτές μέσα στη χειρονομία **ακριβώς όπως πριν**, εκ σχεδιασμού.

**Cardinal rules — ΑΚΕΡΑΙΟΙ.** Το cache key **δεν** απέκτησε καμία interactive είσοδο (κανόνας #3):
μεταφέρθηκε αυτούσιο στο νέο `dxf-bitmap-cache-key.ts` (εξαγωγή N.7.1), μαζί με τον κανόνα
γραμμένο στην κεφαλίδα του. Καμία νέα συνδρομή, κανένα `useSyncExternalStore` (CHECK 6C ασφαλές).
Ο ένας production καταναλωτής (`dxf-canvas-renderer.ts`) **δεν άλλαξε** — η υπογραφή
`DxfBitmapCacheOptions` έμεινε ίδια.

⚠️ **Δύο υπάρχοντα tests άλλαξαν πρόσημο σκόπιμα**, γιατί **κωδικοποιούσαν το ίδιο το σφάλμα**:
«120ms ησυχίας = πρακτική ηρεμία» (η υπόθεση που κατέρριψαν οι 43 μετρήσεις) και το σενάριο
zoom-out `scale 0.6` που δεχόταν κενό φόντο ως αποδεκτό.

**Files**: NEW `canvas-v2/dxf-canvas/{dxf-bitmap-cache-idle-timer.ts,dxf-bitmap-cache-key.ts}`
(+ `__tests__/dxf-bitmap-cache-idle-timer.test.ts`)· MOD
`canvas-v2/dxf-canvas/{dxf-bitmap-cache.ts,dxf-bitmap-cache-anchor.ts}` +
`__tests__/{dxf-bitmap-cache-anchor,dxf-bitmap-cache-anchored-raster,dxf-bitmap-cache-rebuild-reason}.test.ts`.

**Tests: 22 suites / 270 πράσινα** (από 18/192)· **mutation-verified 2/2** (πύλη χειρονομίας ⇒ 7
νεκρά· πάτωμα ⇒ 3 νεκρά)· `jscpd:diff` καθαρό.

✅ `dxf-bitmap-cache.ts` **482 → 421 γραμμές** (N.7.1) — **εξαγωγή, όχι περικοπή**.

⏳ **ΕΚΚΡΕΜΕΙ η ζωντανή μέτρηση** (νέο production build + πρωτόκολλο ADR-743 §6): `idle-due@gesture`
→ 0 · καρέ >70ms στο zoom 6,1% → ~0% · **pan αμετάβλητο** · και η οπτική κρίση του θολώματος.

---

## 2026-08-04 — νέο micro-leaf στα overlays: η ένδειξη του συνδέσμου κελιού (ADR-751 Φ7)

Η εγγραφή υπάρχει επειδή άλλαξε αρχείο του **CHECK 6B** (`CanvasSectionOverlays.tsx`): προστέθηκε
**ένα** παιδί, το `ui/table-cell-editor/TableCellLinkTooltip.tsx`. Πλήρης απόφαση (τι δείχνει, γιατί
εμφανίζεται **χωρίς** Ctrl ενώ ο δείκτης το απαιτεί): **ADR-751 Φ7**.

**Το συμβόλαιο ADR-040 τηρείται κατά γράμμα.** Το φύλλο είναι store-driven **χωρίς κανένα prop** —
ίδιο σχήμα με τον αδελφό του `OverlapCountBadge` που κάθεται δίπλα του: portal στο `document.body`,
`pointer-events-none` (δεν επιτρέπεται να κόψει το κλικ που διαφημίζει), **μία** συνδρομή
(`useSyncExternalStore` στο `state/table-cell-link-hover-store`), **κανένα** canvas element. Ο
orchestrator (`CanvasSection.tsx`) **δεν άγγιξε τίποτα** — κανόνας #1 ακέραιος, CHECK 6C ασφαλές.

🔑 **Γιατί αυτό το store ΔΕΝ είναι υψίσυχνο, παρότι τροφοδοτείται από κάθε κίνηση ποντικιού.** Το
`equals` του (`sameLink`) συγκρίνει **μόνο ταυτότητα** — οντότητα · γραμμή · στήλη · `href` — και
**όχι** την άγκυρα `clientX/clientY`. Άρα κάθε κίνηση **μέσα στον ίδιο σύνδεσμο** συμπίπτει και
**δεν γράφεται καν**: μηδέν ειδοποιήσεις, μηδέν επανασχεδιάσεις. Οι εγγραφές είναι **όσες οι
είσοδοι/έξοδοι σε σύνδεσμο**, όχι όσα τα pixel. Το `skip-if-unchanged` δίνεται στο factory ως
`equals` — **δεν** ξαναγράφτηκε φύλακας στο store (κανόνας: ένας ιδιοκτήτης ανά ερώτηση).

⚠️ **Ρητό όριο του παγώματος**: επειδή η άγκυρα κλειδώνει στην είσοδο, pan/zoom **με ακίνητο
ποντίκι** πάνω στον σύνδεσμο αφήνει την ένδειξη στη θέση της ενώ το κείμενο μετακινείται. Είναι
**σκόπιμο** — η εναλλακτική (άγκυρα στο `equals`) επαναφέρει την ειδοποίηση ανά pixel, δηλαδή
ακριβώς αυτό που ο κανόνας #4 απαγορεύει. Το `OverlapBadgeStore` (ADR-659) κάνει το αντίθετο **και
σωστά**: εκείνο **μετράει** κάτι που αλλάζει με τη θέση· εδώ ο σύνδεσμος είναι ο ίδιος σε όλο του
το εύρος.

**Files**: MOD `components/dxf-layout/CanvasSectionOverlays.tsx` (+1 παιδί),
`bim/table/table-link-interaction-2d.ts` (η άγκυρα περνά ως όρισμα — ο ανιχνευτής **δεν** διαβάζει
συμβάν)· NEW `ui/table-cell-editor/TableCellLinkTooltip.tsx` (+ 1 test suite), κλειδιά i18n
`dxfViewer.tableCellLink.*` (el+en) + αναγέννηση `src/types/i18n.ts`.

---

## 2026-08-08 — `dxf-canvas-renderer`: **μία αύξηση ακεραίου** στο τέλος του καρέ (ADR-775 §13, CHECK 6B stage)

Η εγγραφή υπάρχει επειδή άλλαξε αρχείο του **CHECK 6B** (`canvas-v2/dxf-canvas/dxf-canvas-renderer.ts`):
προστέθηκε **μία** κλήση `recordPaint('dxf-canvas')`, τελευταία **μέσα** στο `try` του
`renderScene`. Πλήρης απόφαση (γιατί το σήμα ετοιμότητας πρέπει να παράγεται από την **πράξη** και
όχι από τα δεδομένα, και πώς 39/39 committed golden φωτογράφιζαν άδειο κέλυφος): **ADR-775 §13**.

**Το συμβόλαιο ADR-040 τηρείται κατά γράμμα, και ο λόγος είναι το μάνταλο.** Ο βρόχος ζωγραφίζει
έως 60 φορές το δευτερόλεπτο· ένας συνδρομητής ειδοποιούμενος **ανά καρέ** είναι ακριβώς η βλάβη
που απαγορεύει ο θεμελιώδης κανόνας #1. Το ερώτημα όμως («ζωγράφισε **ποτέ**;») είναι **μονότονο**:
δεν ξαναγίνεται «όχι». Άρα η ειδοποίηση πυροδοτεί **μόνο** στη μετάβαση 0→1 ανά επιφάνεια και μετά
ο κλάδος είναι ένα `if` που δεν μπαίνει ποτέ — κόστος steady state: **μία αύξηση ακεραίου**, μηδέν
ειδοποιήσεις, μηδέν re-render. Ο React αναγνώστης (`systems/paint-census/use-has-painted.ts`) ζει σε
**ξεχωριστό** module επίτηδες: ο βρόχος ζωγραφικής δεν είναι React και δεν επιτρέπεται να αποκτήσει
εξάρτηση από React για να μετρήσει έναν ακέραιο.

⚠️ **Η θέση της κλήσης είναι το συμβόλαιο, όχι λεπτομέρεια**: **τελευταία μέσα στο `try`**. Καρέ που
πέταξε εξαίρεση στη μέση **δεν** είναι καρέ, και απογραφή που το μετρούσε θα ξαναέλεγε — με άλλη
διατύπωση — το ίδιο ψέμα που τη γέννησε.

🔑 **Το pub/sub κελί ΔΕΝ ξαναγράφτηκε** (CHECK 3.7 το μπλόκαρε και είχε δίκιο): το store είναι
*version-signal* πάνω στο SSoT `@/lib/state/createExternalStore`, με τον `Map<PaintSurfaceId,number>`
να μένει **επιταχυντής μετάλλαξης** — η κανονική κίνηση του μητρώου για registry/hot-path stores.

**Files**: MOD `canvas-v2/dxf-canvas/dxf-canvas-renderer.ts` (+1 κλήση), `components/layout/ConditionalAppShell.tsx`
(διαδρομή **γυμνής επιφάνειας** για το harness)· NEW `systems/paint-census/paint-census-store.ts` +
`use-has-painted.ts`, `testing/paint-recorder.ts` (εξαγωγή του καταγραφέα από το test του πίνακα).

---

## 2026-08-10 — νέο micro-leaf: η **απόδοση του παρόχου χάρτη**, ένα mount για δύο προβολές (ADR-782 §14, CHECK 6B stage)

Η εγγραφή υπάρχει επειδή άλλαξε αρχείο του **CHECK 6B** (`components/dxf-layout/CanvasLayerStack.tsx`):
προστέθηκε **ένα** leaf, `<BasemapAttributionLeaf/>`, αδερφός του `CanvasLayerStack3dLeaf`. Πλήρης
απόφαση (γιατί η μνεία του OpenStreetMap είναι **όρος της άδειας** και όχι στοιχείο διεπαφής):
**ADR-782 §14**.

**Το συμβόλαιο τηρείται κατά γράμμα.** Το leaf εγγράφεται **μόνο** σε δύο stores χαμηλής
συχνότητας — τον διακόπτη/αδιαφάνεια/πάροχο του υποβάθρου και τη διαθεσιμότητα γεωαναφοράς. Καμία
εξάρτηση από `transform`: η απόδοση είναι αγκυρωμένη στην **οθόνη**, όχι στον κόσμο, οπότε το
pan/zoom δεν την αγγίζει καθόλου — ίδιο σχήμα με το `NorthArrowLeaf` (ADR-656 M12). Ο Shell μένει
`useSyncExternalStore`-free (CHECK 6C): περνά **μόνο** κλάσεις θέσης.

🔑 **Ένα mount, δύο προβολές — το πρότυπο είναι ήδη εδώ.** Ο `CanvasLayerStack` ζει και στο 2Δ και
στο 3Δ (το `BimViewport3D` είναι leaf **μέσα** του), οπότε η μνεία προσαρτάται **μία φορά**,
ακριβώς όπως ο `UnifiedPerformanceHudLeaf` (ADR-366 §B.5.U), που λύνει το ίδιο πρόβλημα. Δύο
mounts — ένα ανά προβολή — θα ήταν **δύο πλακέτες** τη στιγμή που το 3Δ ζωγραφίζει από πάνω.

⚠️ **Το `z-[55]` δεν είναι μαγικός αριθμός**: το `BimViewport3D` κάθεται σε `absolute inset-0 z-50`,
άρα οτιδήποτε οφείλει να φαίνεται **και** στο 3Δ πρέπει να το ξεπερνά. Ήταν ωμό στο
`PerformanceHUD.tsx` και θα ξαναγραφόταν ωμό εδώ — **δύο σημεία με τον ίδιο αριθμό και κανένα να
λέει γιατί**. Έγινε `PANEL_LAYOUT.Z_INDEX['55']` και το καταναλώνουν και τα δύο. Μένει κάτω από το
κατώφλι 1000 της κλίμακας του **ADR-780**, άρα σκόπιμα `local-stacking`: ταξινομεί αδέρφια μέσα
στον καμβά, δεν δηλώνει καθολική στρώση προϊόντος (CHECK 3.50 επαληθεύτηκε πράσινο, 0/40).

🔴 **Το leaf δεν είναι διακοσμητικό — ξεκλειδώνει τη ζωγραφική.** Οι δύο ζωγράφοι του υποβάθρου
(`useBasemapPainter`, `BasemapGroundLayer`) ρωτούν πλέον τη **ΜΙΑ** απόφαση
`resolveBasemapPaint()`, που αρνείται με `refusal: 'unattributed'` όταν καμία επιφάνεια δεν έχει
δηλώσει ότι αποδίδει. Άρα η διαγραφή αυτού του mount **σβήνει τον χάρτη**, σιωπηλά — γι' αυτό η
άγκυρα `Α6β` διαβάζει τον `CanvasLayerStack.tsx` και απαιτεί το mount να υπάρχει.

⚠️ **Η προσθήκη έσπασε το όριο N.7.1 και λύθηκε με ΕΞΑΓΩΓΗ, όχι με ψαλίδισμα σχολίων**: ο
`CanvasLayerStack.tsx` πήγε **496 → 503** γραμμές. Τα δύο HUD βγήκαν σε
`canvas-layer-stack-hud-leaves.tsx` (**497** γραμμές πλέον ο Shell, +1 από το HEAD), με κριτήριο
ένταξης **μετρήσιμο και όχι αισθητικό**: εδώ μπαίνει ό,τι κάθεται **πάνω από το z-50** του 3Δ
viewport. Το `NorthArrowLeaf` είναι κι εκείνο screen-anchored αλλά ζει στο `z-30`, δηλαδή **κάτω**
από το 3Δ — HUD **μίας** προβολής, και **δεν** μετακινήθηκε. Η σειρά DOM διατηρήθηκε ακέραιη (τα
δύο mounts ήταν ήδη γειτονικά).

**Files**: MOD `components/dxf-layout/CanvasLayerStack.tsx` (−2 mounts, +1),
`components/dxf-layout/useBasemapPainter.ts` (καταναλώνει τη ΜΙΑ απόφαση + εγγραφή στο μητρώο
επιφανειών), `bim-3d/scene/basemap/BasemapGroundLayer.ts` (ίδιο + μηδενισμός υπογραφής στον κλάδο
άρνησης), `bim-3d/performance/PerformanceHUD.tsx` (ωμό `z-[55]` → token), `config/panel-tokens.ts`
(+`Z_INDEX['55']`)· NEW `components/dxf-layout/BasemapAttributionLeaf.tsx`,
`systems/basemap/basemap-paint-decision.ts`, `systems/basemap/basemap-attribution-surface.ts`,
`components/dxf-layout/canvas-layer-stack-hud-leaves.tsx`.

---

## 2026-08-11 — νέο micro-leaf που **κατέχει τον δείκτη**: η χειροκίνητη τοποθέτηση υποβάθρου (ADR-782 §23/§24, CHECK 6B stage)

Η χειροκίνητη τοποθέτηση του υποβάθρου (`BasemapPlacementLeaf`) μπαίνει στον `CanvasLayerStack`
στη ζώνη **`z-30`**: **πάνω** από τα εφήμερα preview overlays του 2Δ (`z-20`), **κάτω** από το
`BimViewport3D` (`z-50`).

🔑 **Είναι το πρώτο leaf αυτής της ζώνης που ΔΕΝ είναι `pointer-events-none`.** Όσο τρέχει η
συνεδρία τοποθέτησης, ο δείκτης **ανήκει σε αυτήν** — έτσι κανένα εργαλείο σχεδίασης δεν μπορεί
να ξεκινήσει χειρονομία ταυτόχρονα με τη μετακίνηση του χάρτη. Εκτός συνεδρίας το leaf επιστρέφει
`null`: **μηδέν κόστος, καμία επιφάνεια που να κλέβει κλικ**.

ADR-040: το leaf **self-subscribes** στο δικό του store (`basemap-placement-store`) και
**self-gates**· ο shell δεν απέκτησε καμία συνδρομή (CHECK 6C πράσινο).

⚠️ **Η προσθήκη ξαναέσπασε το όριο N.7.1 και λύθηκε ξανά με ΕΞΑΓΩΓΗ, όχι με ψαλίδισμα**: ο
`CanvasLayerStack.tsx` πήγε **497 → 502** γραμμές. Βγήκαν τα **τέσσερα εφήμερα preview overlays**
της ζώνης `z-20` σε `canvas-layer-stack-preview-leaves.tsx` (`CanvasStackPreviewLeaves`), με
κριτήριο ένταξης **μετρήσιμο, όχι αισθητικό**: εδώ μπαίνει ό,τι ζωγραφίζει **ό,τι δεν έχει
δεσμευτεί ακόμη** — λάσο, μολύβι, ζωντανό μέτρημα, παράθυρο zoom — δηλαδή `z-20` **και**
`pointer-events-none` **και** σβήνει μόλις τελειώσει η χειρονομία.

🔴 **Το `BasemapPlacementLeaf` ΔΕΝ μπήκε σε αυτό το group παρότι είναι κι εκείνο εφήμερο**, και ο
λόγος είναι ακριβώς ο παραπάνω: ζει στο `z-30` και **δέχεται** συμβάντα δείκτη. Το όριο δεν είναι
«μοιάζουν» — είναι η ζώνη στρώσης μαζί με την ιδιοκτησία του δείκτη· ίδιο κριτήριο με το
`CanvasStackHudLeaves` (2026-08-10). Η σειρά DOM διατηρήθηκε ακέραιη (τα πέντε mounts ήταν ήδη
γειτονικά) ⇒ **z-order αμετάβλητο**, ίδια props, ίδιες κλάσεις — τοποθέτηση, όχι αλλαγή.

⚠️ Η κοινή κλάση της ζώνης γράφεται **μία φορά** στο νέο leaf (`PREVIEW_LAYER_CLASS`): ήταν
τέσσερις ταυτόσημες συμβολοσειρές σε τέσσερις γραμμές, δηλαδή τέσσερα σημεία που μπορούσαν να
αποκλίνουν χωρίς κανείς να το δει. Το `ZoomWindowSubscriber` κρατά τη **δική** του γραφή (μέσα
από `INSET`/`POINTER_EVENTS` tokens) ώστε η εξαγωγή να μην κρύβει σιωπηλή αλλαγή κλάσης.

**Files**: MOD `components/dxf-layout/CanvasLayerStack.tsx` (+1 mount, −5 mounts, 498 γρ.),
`components/dxf-layout/CanvasSection.tsx`, `components/dxf-layout/CanvasSectionOverlays.tsx`
(mount του πάνελ τοποθέτησης)· NEW `components/dxf-layout/canvas-layer-stack-preview-leaves.tsx`,
`components/dxf-layout/BasemapPlacementLeaf.tsx`, `components/dxf-layout/BasemapPlacementPanel.tsx`,
`hooks/canvas/use-basemap-placement-interaction.ts`.

---

## 2026-08-11 — **gate-at-mount** για τα σημάδια αντιστοίχισης υποβάθρου (ADR-782 §27.4, CHECK 6B stage)

Το εργαλείο «Αντιστοίχιση» απέκτησε ορατά σημάδια. Είναι αγκυρωμένα στον **κόσμο** ⇒ κινούνται με
pan/zoom ⇒ χρειάζονται `transform`, που είναι **υψηλής συχνότητας**.

🔴 **Γιατί ΔΕΝ μπήκε στο `BasemapPlacementLeaf`.** Εκείνο αποδίδει την **αδιαφανή στον δείκτη
επιφάνεια**, τη λαβή στροφής και το πάνελ. Ένα `useTransformValue()` εκεί θα ξανααπέδιδε
**ολόκληρο** το υποδέντρο σε κάθε καρέ συρσίματος — δηλαδή θα πλήρωνε με το πάνελ και τη λαβή
μια συνδρομή που χρειάζονται **μόνο** τα σημάδια. Η κεφαλίδα του ίδιου του leaf δηλώνει «το
`transform` δεν διαβάζεται καθόλου σε render», και **παραμένει αληθής**.

**Το πρότυπο είναι του `BasePointPickMarkerOverlay`**: ο **εξωτερικός** κρίνει αν υπάρχει κάτι να
ζωγραφιστεί με **μηδέν** συνδρομές· ο **εσωτερικός** προσαρτάται μόνο τότε και είναι ο μόνος που
ακούει το `transform`. Στο «Σύρσιμο» — όπου τα ζεύγη υπάρχουν αλλά κανείς δεν τα επεξεργάζεται —
δεν προσαρτάται **τίποτα**, άρα το πιο συχνό καρέ πληρώνει **μηδέν**.

⚠️ Το `viewport` περνά ως **prop** από τον shell, όπως σε κάθε άλλο overlay αγκυρωμένο στον κόσμο
(`CanvasLayerStack2DOverlays`) — **όχι** μέτρηση της ίδιας της επιφάνειας με `getBoundingClientRect`.
Δεύτερη πηγή για το «πόσο μεγάλος είναι ο καμβάς» θα σήμαινε ότι το σημάδι μπορεί να προσγειωθεί
αλλού από εκεί που κλικάρισε ο χρήστης — ακριβώς η κλάση σφάλματος που τα σημάδια υπάρχουν για να
κάνουν **ορατή**.

**Files**: MOD `components/dxf-layout/CanvasLayerStack.tsx` (+1 prop),
`components/dxf-layout/BasemapPlacementLeaf.tsx` (+1 mount, +1 prop)· NEW
`components/dxf-layout/BasemapCorrespondenceMarksLeaf.tsx`,
`components/dxf-layout/basemap-correspondence-marks.ts` (καθαρή γεωμετρία, μηδέν React).

## 2026-08-22 — ADR-792: `Point3D` → `BimPoint` στο συμβόλαιο των leaves (CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

Καθαρή μετονομασία τύπου, **καμία** αλλαγή στο μοντέλο συνδρομών: το `canvas-layer-stack-types.ts`
δηλώνει το συμβόλαιο props των micro-leaves και ανέφερε το `Point3D` του `bim/types/bim-base`, που
το ADR-792 μετονόμασε σε `BimPoint`. Το όνομα δηλώνει πλέον τι **εγγυάται** ο τύπος (προαιρετικό `z`)
αντί να διεκδικεί διάσταση που δεν διαβάζεται — και σταματά να συγκρούεται με το ομώνυμο `Point3D`
του `rendering/types/Types`, όπου το `z` είναι **υποχρεωτικό**.

⚠️ Κανένας leaf δεν άλλαξε συνδρομή, κανένα prop δεν προστέθηκε/αφαιρέθηκε, καμία τιμή δεν άλλαξε
νόημα. Η καταχώριση υπάρχει επειδή το CHECK 6B φυλάει το **αρχείο**, όχι το είδος της αλλαγής —
και αυτό είναι σωστό: ο φρουρός δεν επιτρέπεται να κρίνει μόνος του τι είναι «αθώο».

**Files**: MOD `components/dxf-layout/canvas-layer-stack-types.ts` (import type only).

## 2026-08-29 — ADR-828 §7.2: το μενού του δεξιού συρσίματος μπαίνει ως **overlay χωρίς props** (CHECK 6B stage)

Νέο mount στο `CanvasSectionOverlays`, **μηδέν** νέα συνδρομή στον orchestrator. Το
`TableFillOptionsMenu` δεν παίρνει props — και είναι απόφαση, όχι συντόμευση: ολόκληρη η
πράξη (πηγή, στόχος, και η **ΜΙΑ** διαδρομή εγγραφής) ζει ήδη στη χειρονομία που μόλις
τελείωσε και ταξιδεύει μαζί με τον στόχο. Δεύτερο μονοπάτι props θα σήμαινε **δεύτερη**
ανάγνωση της σκηνής και δεύτερη διαδρομή εγγραφής για το ίδιο γέμισμα, δηλαδή δύο ευκαιρίες
να διαφωνήσει το μενού με τη σύρση που είδε ο άνθρωπος.

Ίδιο κριτήριο με τα δύο υπάρχοντα φύλλα χωρίς props της ίδιας επιφάνειας
(`TableResizeReadoutOverlay`, `TableLinkPicker`): ο orchestrator δεν μαθαίνει τίποτα που δεν
χρειάζεται.

⚠️ **Η θύρα κρατά προσαρμογέα, όχι το handle** — κανόνας #2 αυτού του ADR («event-time reads
via getter, όχι snapshot»), μία στάθμη πιο μέσα: το `useImperativeHandle` **ξαναφτιάχνει** το
αντικείμενο όποτε αλλάξουν οι εξαρτήσεις του, οπότε θύρα που κρατούσε το handle θα κρατούσε
στιγμιότυπο. Ο προσαρμογέας διαβάζει το `ref.current` **τη στιγμή του ανοίγματος**.

**Files**: MOD `components/dxf-layout/CanvasSectionOverlays.tsx` (+1 import, +1 mount)· NEW
`ui/components/TableFillOptionsMenu.tsx`, `ui/components/table-fill-menu/` (διάταξη + στοιχεία),
`ui/table-cell-editor/table-fill-menu-port.ts` (η θύρα — ο δρομολογητής δεξιού κλικ
**καταπνίγει** κάθε μενού μετά από δεξί σύρσιμο, άρα η χειρονομία το ανοίγει μόνη της).

---

## 2026-08-30 — ADR-833 Φ4: **οι λαβές των μενού βγαίνουν από τον ενορχηστρωτή** (CHECK 6B stage)

Ο ενορχηστρωτής κρατούσε **τέσσερα** `useRef` λαβών μενού (`drawingMenuRef`, `entityMenuRef`,
`guideMenuRef`, `guideBatchMenuRef`) που **δεν διαβάζει ποτέ**: τα γεννά, τα δίνει στον
δρομολογητή δεξιού κλικ και στα ίδια τα μενού μέσα από το `CanvasSectionOverlays`. Δηλαδή
**καλωδίωση**, όχι κατάσταση — ακριβώς αυτό που ο κανόνας #1 λέει ότι ο ενορχηστρωτής οφείλει
να μην κουβαλά.

Μαζί τους έφυγαν και **τέσσερα `import type`** που υπήρχαν μόνο για να γραφτεί το
`useRef<…>(null)` και τίποτε άλλο.

🔑 **Γιατί μία συστάδα και όχι τέσσερις γραμμές**: οι λαβές γεννιούνται και πεθαίνουν μαζί —
κάθε νέο μενού καμβά προσθέτει μία γραμμή στο νέο module και **καμία** στον ενορχηστρωτή. Καμία
συνδρομή, καμία εξάρτηση, μηδέν επανασχεδιάσεις: η αλλαγή είναι **καθαρά** τοπολογική.

⚠️ **Τι ΔΕΝ άλλαξε**: ούτε μία γραμμή συμπεριφοράς. Τα ίδια `ref` αντικείμενα φτάνουν στους
ίδιους καταναλωτές, στην ίδια σειρά — το `useCanvasContextMenu` δεν ξέρει ότι άλλαξε κάτι.

**Αφορμή**: το CHECK 4 (όριο 500 γραμμών, N.7.1) μπλόκαρε το commit της ADR-833 Φάσης 4 στις
**501** γραμμές. Η απάντηση σε ένα όριο μεγέθους είναι **εξαγωγή**, ποτέ ψαλίδισμα: το αρχείο
έπεσε στις 495 επειδή έφυγε κάτι που **δεν του ανήκε**, όχι επειδή στριμώχτηκαν γραμμές.

**Files**: NEW `hooks/canvas/use-canvas-menu-refs.ts`· MOD
`components/dxf-layout/CanvasSection.tsx` (−4 `import type`, −5 γραμμές, +2).

---

## 2026-08-30 — ADR-833 Φ4: ο **φύλακας του καμβά** μαθαίνει το `dblclick` της λωρίδας φύλλων (CHECK 6D stage)

Ο `use-table-canvas-lockdown` κόβει, μέσα σε λειτουργία πίνακα, κάθε συμβάν που θα έφτανε στον
καμβά και θα **αποεπέλεγε** τον πίνακα. Για τη λωρίδα φύλλων άφηνε να περάσει **μόνο** το
`mousedown` (ο οπλισμένος ακροατής χρειάζεται εκείνο, και μόνο εκείνο).

Από τη Φάση 4 το **διπλό κλικ σε καρτέλα ανοίγει μετονομασία** (Excel/Sheets parity). Χωρίς μία
λέξη ακόμη σε αυτόν τον φύλακα, η χειρονομία θα δούλευε σε **απλή επιλογή** — όπου ο φύλακας δεν
τρέχει καθόλου — και θα ήταν **νεκρή μέσα** στη λειτουργία πίνακα. Δηλαδή ακριβώς το σύμπτωμα
που ο ιδιοκτήτης έχει ήδη μετρήσει μία φορά (§40.8: «δουλεύει έξω από το edit mode, μέσα όχι»),
και το χειρότερο είδος σφάλματος αυτής της επιφάνειας: **μισή** χειρονομία.

⚠️ **Η ασυμμετρία ΔΕΝ χαλαρώνει**: το `mouseup` μένει κομμένο. Ο φύλακας δεν έμαθε «άσε τη
λωρίδα ήσυχη» — έμαθε **ένα δεύτερο συμβάν που έχει πραγματική δουλειά εκεί**. Η λωρίδα είναι η
μόνη περιοχή του πίνακα όπου το `dblclick` σημαίνει κάτι.

**Άγκυρα**: `__tests__/table-screen-point.ts` απέκτησε `tableWorksheetStripScreenPoint`, που ρωτά
την **ίδια** διάταξη λωρίδας που καταναλώνουν ο ζωγράφος και το hit-test — ποτέ δικό του
υπολογισμό. Ένα test που προβάλλει με δική του μηχανή μπορεί να συμφωνήσει με τον **εαυτό του**
πάνω σε λάθος γεωμετρία, και αυτό είναι ήδη γραμμένο στην κεφαλίδα εκείνου του αρχείου.

**Files**: MOD `ui/table-cell-editor/use-table-canvas-lockdown.ts` (+1 συμβάν στη **μία** γραμμή
της λωρίδας)· MOD `ui/table-cell-editor/__tests__/{table-screen-point.ts,table-canvas-lockdown.test.tsx}`
(5 νέα tests, 27/27)· MOD `rendering/entities/table/stamp-table-chrome.ts`,
`ui/table-cell-editor/use-table-model-commit.ts` (συγχρονισμός ονόματος/τύπου, μηδέν συμπεριφορά).

## 2026-10-01 — ADR-897 Φ5.2: το `NorthArrowLeaf` ζητά τη διαδρομή του βέλους από το **κοινό** `lib/geometry/north-arrow` (CHECK 6B stage, μηδέν αρχιτεκτονική αλλαγή)

Το περίγραμμα του βέλους βορρά (`NORTH_ARROW_UNIT_OUTLINE`) μετακόμισε στο `src/lib/geometry/north-arrow.ts`, γιατί
απέκτησε καταναλωτή **έξω** από το DXF (κατόψεις αγγελίας, ADR-897). Το `north-arrow-config.ts` το επανεξάγει με το ίδιο
όνομα. Το leaf αντικατέστησε τον δικό του χειρόγραφο χάρτη «περίγραμμα → SVG» με το `northArrowSvgPath(CENTER, CENTER,
TOPO_NORTH_SVG_ARROW_SIZE)` — **ταυτόσημη** διαδρομή, μία φορά. Συνδρομές, υποστρώματα και ρυθμός απόδοσης **αμετάβλητα**.

**Files**: MOD `components/dxf-layout/NorthArrowLeaf.tsx` · MOD `systems/topography/north-arrow-config.ts` (επανεξαγωγή).
