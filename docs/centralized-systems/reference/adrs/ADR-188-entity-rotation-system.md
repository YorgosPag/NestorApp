# ADR-188: Entity Rotation System — DXF Viewer

**Status**: PHASE 1 IMPLEMENTED — Core Rotation + UI + Preview
**Date**: 2026-02-19
**Author**: Claude Opus 4.6 + Giorgos Pagonis
**Scope**: DXF Viewer (`src/subapps/dxf-viewer/`)
**Priority**: Medium

---

## 1. Context & Problem

Η εφαρμογή DXF Viewer δεν διαθέτει σύστημα περιστροφής (rotation) οντοτήτων.
Το AutoCAD και το MicroStation παρέχουν πλήρες rotation system ως βασική λειτουργία.

**Ερωτήματα που απαντά αυτό το ADR:**
- Τι rotation code υπάρχει ήδη στο codebase;
- Πώς υλοποιούν τα AutoCAD/MicroStation το rotation;
- Τι χρειάζεται να υλοποιηθεί;

---

## 2. Τρέχουσα Κατάσταση (Codebase Audit)

### 2.1 Rotation Code που ΥΠΑΡΧΕΙ

| Σύστημα | Status | Σημειώσεις |
|---------|--------|------------|
| **Text rendering rotation** | ✅ Πλήρης | `TextRenderer.ts` — `ctx.rotate(degToRad(-rotation))` |
| **MText rendering rotation** | ✅ Πλήρης | Ίδιο pattern με Text |
| **Ellipse rendering rotation** | ✅ Πλήρης | `EllipseRenderer.ts` — axis endpoints + `ctx.rotate()` |
| **PDF background rotation** | ✅ Πλήρης + UI | `PdfControlsPanel.tsx` — CW/CCW buttons, 15° step |

### 2.2 Rotation Code που ΛΕΙΠΕΙ

| Σύστημα | Status | Σημειώσεις |
|---------|--------|------------|
| **Rotate command/tool** | ❌ Λείπει | Δεν υπάρχει στο toolbar ή context menu |
| **Rotation UI controls** | ❌ Λείπει | Κανένα input field, slider, ή button |
| **Rotation keyboard shortcut** | ❌ Λείπει | Δεν υπάρχει `R` ή `Ctrl+R` |
| **Rotation grips** | ❌ Λείπει | Grip system handles μόνο move/stretch |
| **RotateEntityCommand** | ❌ Λείπει | Υπάρχει MoveEntityCommand αλλά ΟΧΙ rotate |
| **Rectangle rotation rendering** | ❌ Λείπει | Type `rotation` exists, rendering δεν εφαρμόζεται |
| **Block rotation rendering** | ❌ Λείπει | Type `rotation` required, rendering δεν εφαρμόζεται |
| **Hatch pattern rotation** | ❌ Λείπει | Type `patternAngle` exists, rendering δεν εφαρμόζεται |
| **Real-time rotation preview** | ❌ Λείπει | Ghost entity rendering κατά drag |
| **AI assistant rotate tool** | ❌ Λείπει | `dxf-tool-definitions.ts` δεν έχει rotate |

### 2.3 Entity Rotation Capability Matrix

| Entity | Rotation Property | Renders? | Editable? |
|--------|-------------------|----------|-----------|
| Line | ΔΕΝ εχει (vertex transform) | N/A | ❌ |
| Circle | ΔΕΝ εχει (radius δεν αλλάζει) | N/A | ❌ |
| Arc | startAngle/endAngle (offset) | N/A | ❌ |
| Polyline | ΔΕΝ εχει (vertex transform) | N/A | ❌ |
| Ellipse | ✅ `rotation` | ✅ | ❌ |
| Text | ✅ `rotation` | ✅ | ❌ |
| MText | ✅ `rotation` | ✅ | ❌ |
| Rectangle | ✅ `rotation` (type only) | ❌ | ❌ |
| Block/INSERT | ✅ `rotation` (required) | ❌ | ❌ |
| Hatch | ✅ `patternAngle` (type only) | ❌ | ❌ |
| Dimension | ΔΕΝ υλοποιημένο | ❌ | ❌ |

### 2.4 Σχετικά Αρχεία

**Existing (rotation-aware):**
- `rendering/entities/TextRenderer.ts` — rotation rendering
- `rendering/entities/EllipseRenderer.ts` — rotation rendering
- `types/entities.ts` — entity type definitions (rotation fields)
- `pdf-background/components/PdfControlsPanel.tsx` — PDF rotation UI

**To be modified/created:**
- `core/commands/entity-commands/` — πρέπει RotateEntityCommand
- `ui/toolbar/toolDefinitions.tsx` — πρέπει rotate tool
- `hooks/canvas/useCanvasKeyboardShortcuts.ts` — πρέπει shortcut
- `hooks/grips/` — πρέπει rotation grips

---

## 3. AutoCAD Rotation — Πλήρης Αναφορά

### 3.1 ROTATE Command Flow

```
Command: ROTATE (shortcut: RO)

1. Select objects → Enter
2. Specify base point (pivot)
3. Specify rotation angle:
   a) Αριθμητική εισαγωγή (π.χ. 45°) → Enter
   b) Mouse drag → real-time preview
   c) [Copy] option: δημιουργεί αντίγραφο στη νέα γωνία
   d) [Reference] option: ορίζεις αρχική + τελική γωνία
```

### 3.2 Reference Angle (Advanced)

Η πιο χρήσιμη option — επιτρέπει ακριβή περιστροφή:
```
actual_rotation = new_angle - reference_angle
```
Παράδειγμα: entity στις 23° → θέλεις 0° → rotation = -23°

### 3.3 Grip-Based Rotation

1. Click grip → γίνεται HOT (κόκκινο)
2. Cycle modes: **Stretch → Move → Rotate → Scale → Mirror**
3. Στο Rotate mode: drag ή type angle

### 3.4 Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `RO` + Enter | ROTATE command |
| Grip + Enter ×3 | Cycle to Rotate grip mode |
| `C` (in ROTATE) | Copy option |
| `R` (in ROTATE) | Reference angle option |

---

## 4. MicroStation Rotation — Σύγκριση

### 4.1 Τρεις Μέθοδοι

| Method | Βήματα |
|--------|--------|
| **Active Angle** | Type angle → click pivot |
| **2 Points** | Click pivot → click point1 → click point2 |
| **3 Points** | Click pivot → click start → click end |

### 4.2 Επιπλέον Features

- **About Element Center**: Auto-rotation γύρω από κέντρο entity
- **Copies**: N αντίγραφα ταυτόχρονα (AutoCAD μόνο 1)
- **AccuDraw**: Real-time angle display + polar coords

### 4.3 AutoCAD vs MicroStation

| Feature | AutoCAD | MicroStation |
|---------|---------|--------------|
| Base Point | Χρήστης επιλέγει | Χρήστης ή Element Center |
| Angle Input | Numeric ή mouse | Active Angle ή Points |
| Reference | Reference option | 3-Point method |
| Copy | 1 αντίγραφο max | N αντίγραφα |
| Preview | Ghost + rubber band | Ghost + AccuDraw |
| Shortcut | `RO` | `<Q, R>` |

---

## 5. DXF Format — Rotation Group Codes

### 5.1 Ανά Entity Type

| Entity | Group Code | Σημασία | Μονάδα | Default |
|--------|-----------|---------|--------|---------|
| **INSERT** | 50 | Rotation angle | degrees | 0 |
| **TEXT** | 50 | Rotation angle | degrees | 0 |
| **TEXT** | 51 | Oblique angle | degrees | 0 |
| **MTEXT** | 50 | Rotation angle | radians (input) | 0 |
| **MTEXT** | 11/21/31 | Text direction vector | WCS | (1,0,0) |
| **ARC** | 50 | Start angle | degrees | — |
| **ARC** | 51 | End angle | degrees | — |
| **ELLIPSE** | 41/42 | Start/end parameter | radians | 0 / 2π |
| **DIMENSION** | 50 | Dimension line angle | degrees | 0 |
| **DIMENSION** | 53 | Text rotation | degrees | 0 |
| **LINE** | — | ΔΕΝ εχει rotation | — | — |
| **CIRCLE** | — | ΔΕΝ εχει rotation | — | — |
| **POLYLINE** | — | ΔΕΝ εχει rotation | — | — |

### 5.2 Κρίσιμος Κανόνας

- **Θετική γωνία = counterclockwise** (σύμβαση AutoCAD/DXF)
- Group codes 50-59 = angles
- Στα DXF αρχεία: **degrees**
- Μέσω AutoLISP/ARX API: **radians**

---

## 6. Μαθηματικά Μετασχηματισμών

### 6.1 Rotation γύρω από Base Point

```
// Translate-Rotate-Translate method
x' = (x - bx) · cos(θ) - (y - by) · sin(θ) + bx
y' = (x - bx) · sin(θ) + (y - by) · cos(θ) + by
```

### 6.1.1 SSoT περιστροφής σημείου (2026-12-06)

Ο τύπος του §6.1 ζει σε **ένα** σημείο: `src/lib/geometry/point-rotation.ts` (καθαρή αριθμητική, μόνη εισαγωγή χρόνου εκτέλεσης το `lib/geometry/angle.ts`).

| Export | Μονάδα | Τι κάνει |
|--------|--------|----------|
| `rotateVectorCS(v, cos, sin)` | — | `x·c − y·s`, `x·s + y·c` με ήδη υπολογισμένα cos/sin |
| `rotateVectorRad` / `rotateVectorDeg` | ακτίνια / μοίρες | διάνυσμα γύρω από την αρχή |
| `rotatePointAboutRad` / `rotatePointAboutDeg` | ακτίνια / μοίρες | σημείο γύρω από pivot: `(R·(p − pivot)) + pivot` |

**Αποφάσεις:**
- **Η μονάδα ζει στο όνομα** (`…Rad`/`…Deg`). Ένας branded τύπος γωνίας αναβάλλεται.
- **Χωριστά από το `affine-2x3.ts`.** Εδώ ζει η περιστροφή ενός σημείου, εκεί η σύνθεση μετασχηματισμών.
- **Η σειρά των πράξεων είναι μέρος του συμβολαίου.** Οι 7 προϋπάρχοντες βοηθοί του `dxf-viewer` έγιναν λεπτές αναθέσεις με **ίδια bits**. Το αποδεικνύει το golden `utils/__tests__/point-rotation-golden.test.ts` (+ `point-rotation.golden.json`, καταγεγραμμένο **πριν** την αλλαγή, hex IEEE-754 ανά τιμή, `−0 → +0`). Οι βοηθοί είναι οι εξής:
  - `utils/rotation-math.ts` `rotatePoint` [μοίρες]
  - `rendering/entities/shared/geometry-vector-utils.ts` `rotatePoint` [ακτίνια]
  - `bim/grips/grip-math.ts` `rotateVector` [μοίρες]
  - `systems/dimensions/builders/shared-geometry-helpers.ts` `rotateVector` [ακτίνια]
  - `bim/geometry/stairs/stair-geometry-shared.ts` `rotateVec` [ακτίνια]
  - `bim/walls/perimeter-polygon-math.ts` `rotate` [ακτίνια]
  - `bim/columns/column-grip-utils.ts` `rotate` [μοίρες, μέσω `grip-math`]
- Τα ονόματα των βοηθών **μένουν**, ώστε οι καλούντες να μη χρειαστούν καμία αλλαγή. Η μετονομασία των εκδοχών με μοίρες σε `…Deg` και η ανάθεση των ~16 τοπικών βοηθών γίνονται σε επόμενες φάσεις της εκστρατείας (`HANDOFFS/2026-12-06_point-rotation-ssot_plan.md`).
- Το `inverseRotateVectorCS` (ο ανάστροφος `Rᵀ`) **δεν** υπάρχει ακόμη. Μπαίνει στη Φ4, μαζί με τον πρώτο του καταναλωτή και κάλυψη golden, ώστε να μην υπάρχει export χωρίς χρήστη (CHECK 3.22).
- **Εκτός πεδίου:** κατοπτρισμοί, μίξεις διανυσμάτων βάσης, και περιστροφή με προϋπολογισμένο πίνακα ή μοναδιαίο διάνυσμα.

### 6.2 Entity-Specific Transform Logic

**Γεωμετρικά entities (LINE, POLYLINE):**
- Transform **κάθε vertex** με τον τύπο 6.1
- Αποθήκευσε τα νέα coordinates
- Κανένα rotation attribute

**INSERT / TEXT / MTEXT:**
- Transform **insertion/alignment point** με 6.1
- Πρόσθεσε γωνία: `new_rotation = old_rotation + θ`

**ARC:**
- Transform **center** με 6.1
- Offset angles: `new_start = old_start + θ`, `new_end = old_end + θ`
- Radius δεν αλλάζει

**ELLIPSE:**
- Transform **center** με 6.1
- Rotate **major axis direction** vector
- Start/end parameters δεν αλλάζουν (parametric space)

**CIRCLE:**
- Transform **center** μόνο (radius αμετάβλητη)

---

## 7. Proposed Implementation Plan

### Phase 1: Core Infrastructure (Μεσαία προτεραιότητα)

1. **RotateEntityCommand** — Command class (pattern: MoveEntityCommand)
2. **rotatePoint() utility** — Translate-Rotate-Translate math
3. **rotateEntity() dispatcher** — Per-entity-type logic (6.2)
4. **Undo support** — Αποθήκευση pre-rotation state

### Phase 2: User Interface

5. **Toolbar rotate tool** — `toolDefinitions.tsx` entry
6. **Keyboard shortcut** — `R` ή `Ctrl+R`
7. **Context menu option** — "Rotate" στο DrawingContextMenu
8. **Angle input** — Modal ή inline input field

### Phase 3: Visual Feedback

9. **Ghost entity preview** — Semi-transparent clone κατά drag
10. **Rubber band line** — Base point → cursor
11. **Angle tooltip** — Degrees display κοντά στον cursor
12. **Base point marker** — Crosshair στο pivot point

### Phase 4: Advanced Features

13. **Reference angle** — Pick 2 points for reference, then new angle
14. **Copy + rotate** — Δημιουργία αντιγράφου
15. **Rotation grips** — Circular grip handles
16. **Snap angles** — 0°, 15°, 30°, 45°, 90° snap increments
17. **AI assistant integration** — `rotate_entity` tool definition

### Phase 5: Missing Renderers

18. **Rectangle rotation rendering** — Apply ctx.rotate()
19. **Block/INSERT rotation rendering** — Apply ctx.rotate() to block geometry
20. **Hatch pattern rotation rendering** — Rotate pattern fill

---

## 8. State Machine — User Interaction Flow

```
IDLE
  └── Click "Rotate" tool ──→ SELECT_ENTITIES

SELECT_ENTITIES
  └── Marquee/click selection ──→ PICK_BASE_POINT

PICK_BASE_POINT
  └── Click pivot point ──→ SPECIFY_ANGLE

SPECIFY_ANGLE
  ├── Mouse move ──→ PREVIEW (ghost + rubber band)
  ├── Type angle + Enter ──→ EXECUTE
  ├── Press 'C' ──→ COPY_MODE → SPECIFY_ANGLE
  └── Press 'R' ──→ REFERENCE_MODE

REFERENCE_MODE
  └── Pick 2 points ──→ SPECIFY_NEW_ANGLE

SPECIFY_NEW_ANGLE
  └── Pick point / type angle ──→ EXECUTE

EXECUTE
  └── Apply transform ──→ IDLE
```

---

## 9. Key Implementation Details

### 9.1 Conventions

- Θετική γωνία = **counterclockwise** (AutoCAD σύμβαση)
- Αποθήκευση σε **degrees** (DXF σύμβαση)
- Μετατροπή σε radians **μόνο** κατά Math operations
- Canvas Y-axis flip: `ctx.rotate(-angle)` αντί `ctx.rotate(angle)`

### 9.2 Existing Infrastructure

| Pattern | Location | Reusable? |
|---------|----------|-----------|
| `degToRad()` | rendering utils | ✅ Ήδη χρησιμοποιείται |
| `ctx.rotate()` | TextRenderer, EllipseRenderer | ✅ Pattern to follow |
| `ICommand` interface | core/commands | ✅ For RotateEntityCommand |
| MoveEntityCommand | entity-commands | ✅ Template to follow |
| Grip system | hooks/grips/ | ✅ Extensible for rotation |
| PDF rotation UI | PdfControlsPanel | ✅ UI pattern to follow |
| PreviewCanvas | canvas-v2/preview-canvas | ✅ For ghost rendering |

### 9.3 Performance Considerations

- Ghost rendering: Χρήση **overlay canvas** (ήδη υπάρχει PreviewCanvas)
- Real-time preview: Max 60fps, throttle mousemove events
- Multi-entity rotation: Batch transform σε requestAnimationFrame

---

## 10. Implementation Details (Phase 1)

### 10.1 Files Created

| File | Lines | Purpose |
|------|-------|---------|
| `utils/rotation-math.ts` | ~80 | `rotatePoint()`, `rotateEntity()`, `angleBetweenPointsDeg()` — SSoT rotation math |
| `core/commands/entity-commands/RotateEntityCommand.ts` | ~200 | ICommand with undo/redo, merge support (500ms window), snapshot-based |
| `hooks/tools/useRotationTool.ts` | ~240 | State machine: idle → awaiting-base-point → awaiting-angle → execute |
| `hooks/tools/useRotationPreview.ts` | ~250 | Ghost entity rendering (line, circle, arc, polyline, text, angle-measurement) + rubber band + angle arc + tooltip |

### 10.2 Files Modified

| File | Change |
|------|--------|
| `ui/toolbar/types.ts` | Added `'rotate'` to ToolType union |
| `systems/tools/ToolStateManager.ts` | Registered rotate tool metadata (editing, canInterrupt, allowsContinuous) |
| `config/keyboard-shortcuts.ts` | Added `Shift+R` shortcut for rotate |
| `ui/toolbar/toolDefinitions.tsx` | Added rotate tool entry with RotateCw icon |
| `constants/property-statuses-enterprise.ts` | Added `ROTATE: 'tools.rotate'` label |
| `hooks/canvas/useCanvasClickHandler.ts` | Added rotation click priority (between grips and special tools) |
| `hooks/canvas/useCanvasKeyboardShortcuts.ts` | Added Escape cancels rotation |
| `components/dxf-layout/CanvasSection.tsx` | Wired useRotationTool + useRotationPreview + mouse move routing |
| `i18n/locales/en/dxf-viewer.json` | Added `tools.rotate: "Rotate"` |
| `i18n/locales/el/dxf-viewer.json` | Added `tools.rotate: "Περιστροφή"` |

### 10.3 Entity Support Matrix

| Entity | Rotation Logic | Ghost Preview |
|--------|---------------|---------------|
| Line | Rotate start + end | ✅ |
| Circle | Rotate center | ✅ |
| Arc | Rotate center + offset angles | ✅ |
| Polyline | Rotate all vertices | ✅ |
| Text | Rotate position + accumulate rotation field | ✅ |
| Angle Measurement | Rotate vertex + point1 + point2 | ✅ |

### 10.4 User Flow

```
1. Select entities → click Rotate tool (or Shift+R)
2. "Specify base point" → click pivot
3. "Specify rotation angle" → mouse shows ghost preview
4. Click to confirm OR type angle in DynamicInput
5. Entities rotated, Ctrl+Z to undo
6. Tool stays in continuous mode (next rotation)
7. Escape cancels and returns to select
```

### 10.5 Architecture Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| Shortcut | `Shift+R` | `R` taken by rectangle |
| Preview | PreviewCanvas getCanvas() | No React re-renders (60fps RAF) |
| Multi-entity | Single command, N entities | Atomic undo/redo |
| Angle direction | CCW positive | DXF/AutoCAD convention |
| Storage | Degrees | DXF spec |
| Tool category | 'editing' | Same as 'move' |
| Scene access | LevelManagerLike + adapter | Matches useEntityJoin pattern |
| Click routing | Priority 1.5 in useCanvasClickHandler | Between grips and special tools |

---

## 11. Changelog

| Date | Change |
|------|--------|
| 2026-02-19 | ADR-188 created — research complete, codebase audit + AutoCAD/MicroStation comparison |
| 2026-02-19 | Phase 1 IMPLEMENTED — 4 new files, 10 modified, 0 new TS errors |
| 2026-07-17 | **Drift καταγράφηκε (N.0.1 — ο κώδικας κερδίζει).** Αυτό το ADR σιωπούσε για δύο αλλαγές που είχαν ήδη γίνει: (α) το `RotateEntityCommand` **extends `SnapshotTransformCommand`** από το **ADR-507 §8** (in-place spine: snapshot/restore/follower-cascade) — το ίδιο το αρχείο το επικαλείται στο docblock του, το ADR-188 δεν το ανέφερε ποτέ· (β) το `copyMode` ctor flag γεννήθηκε στο **ADR-357 Φ12** και επεκτάθηκε στο **ADR-561 EXT** (Ctrl-endpoint hinge) — ποτέ δεν καταγράφηκε εδώ. |
| 2026-07-17 | **`copyMode` ΑΦΑΙΡΕΘΗΚΕ (ADR-507 §8).** Το rotate-with-copy δεν είναι πια flag του command: είναι `CloneWithTransformCommand` (Revit `ElementTransformUtils.CopyElements` — clone με το transform ψημένο μέσα), μέσω `createRotateCommand({copy: true})`. Το `RotateEntityCommand` είναι πλέον **καθαρά in-place** (χωρίς `execute/undo/redo` overrides — κληρονομεί τη base) και το `computeUpdates` delegate-άρει στο `buildRotatePatch` SSoT. Διορθώθηκαν 3 bugs που έφερνε το flag: το copy δεν έκανε BIM identity/broadcast (clone εξαφανιζόταν στο Firestore), το redo mint-αρε φρέσκο id (orphan doc), και το `mergeWith` **σιωπηλά έριχνε το `copyMode`** (5 args, 6ο default `false` → merged rotate-copy γινόταν in-place). Βλ. **ADR-507 §8** (2026-07-17) για πλήρη ανάλυση. |
| 2026-07-21 | **ORTHO (F8) στον ορισμό ΚΑΤΕΥΘΥΝΣΗΣ ΑΝΑΦΟΡΑΣ (η πορτοκαλί/χρυσή διακεκομμένη γραμμή).** Ο Giorgio: «ο ορισμός της πορτοκαλί διακεκομμένης γραμμής δεν σέβεται το ORTHO όταν επιλέγω Περιστροφή». **Root cause:** η φάση `awaiting-reference` ήταν **RAW** και στα δύο chokepoints — το commit (`useRotationTool.handleRotationClick`) έθετε `referencePoint`/`startAngleRef` από τον ωμό cursor, και το preview (`useRotationPreview.draw`) ζωγράφιζε τη rubber-band (`drawRubberBandLine`, `#FFD700` dashed) από τον ωμό `effectiveCursor` — το `if (isReferencePhase) return` έκοβε **πριν** το ORTHO/POLAR tracking που έτρεχε **μόνο** στη φάση γωνίας. Έτσι η κατεύθυνση 0° οριζόταν διαγώνια ακόμη κι με ORTHO ON, μολύνοντας κάθε επόμενη γωνία (`angle = rawAngle − startAngleRef`). **Fix (reuse SSoT, μηδέν διπλότυπο):** και τα δύο σημεία περνούν πλέον τον cursor από το **ήδη υπάρχον** `resolveOrthoPolarStep(point, pivot, {ortho, polar})` (το ΙΔΙΟ SSoT που χρησιμοποιεί η φάση γωνίας + το hot-grip rotation· `hardOrtho` dominant-axis lock, no-op όταν και τα δύο toggles OFF) → η χρυσή γραμμή, η δεσμευμένη κατεύθυνση αναφοράς και το περιστρεφόμενο ghost συμφωνούν (WYSIWYG). Η rubber-band κλειδώνει τώρα και στις ΔΥΟ φάσεις (στη γωνία συμπίπτει με την POLAR tracking γραμμή — τέλεια επικάλυψη). Tests: `useRotationTool.activation.test.ts` **+2** (ORTHO ON → H-lock `{10,0}`· OFF → raw `{10,3}`), 7/7 GREEN. Αρχεία: `hooks/tools/useRotationTool.ts`, `hooks/tools/useRotationPreview.ts`. |
| 2026-12-06 | **SSoT περιστροφής σημείου (§6.1.1) — Φ1+Φ2 της εκστρατείας «περιστροφή σημείου».** Νέο `src/lib/geometry/point-rotation.ts` (`rotateVectorCS` · `rotateVectorRad/Deg` · `rotatePointAboutRad/Deg`). Οι 7 υπάρχοντες βοηθοί του `dxf-viewer` έγιναν λεπτές αναθέσεις με τα ίδια ονόματα, χωρίς αλλαγή στους καλούντες. Golden ανά bit καταγεγραμμένο πριν την αλλαγή: `utils/__tests__/point-rotation-golden.test.ts`. |
