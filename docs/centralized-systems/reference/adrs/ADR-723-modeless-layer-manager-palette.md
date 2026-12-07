# ADR-723 — Ο Διαχειριστής Στρώσεων ως **modeless palette**: γεωμετρία, μνήμη, ιδιοκτησία πληκτρολογίου

| Πεδίο | Τιμή |
|---|---|
| **Status** | 🟢 **IMPLEMENTED (UNCOMMITTED)** 2026-07-28 — browser-verified σε `47_ergasia.dxf`· 74/74 jest σε 4 νέα suites· eslint καθαρό· jscpd 0 νέα clones |
| **Date** | 2026-07-28 |
| **Category** | Shared UI primitives (`components/ui/floating`) + DXF Viewer — Panels / Keyboard ownership |
| **Author** | Claude Opus 5 + Γιώργος Παγώνης |
| **Trigger** | Giorgio: «ΘΕΛΩ ΑΥΤΟ ΤΟ ΠΑΝΕΛ ΝΑ ΓΙΝΕΙ FLOATING ΚΑΙ ΝΑ ΜΠΟΡΩ ΝΑ ΕΠΕΞΕΡΓΑΖΟΜΑΙ ΤΑΥΤΟΧΡΟΝΑ ΟΝΤΟΤΗΤΕΣ ΣΤΟΝ ΚΑΜΒΑ» |
| **Supersedes (μερικώς)** | ADR-391 §modal wiring — το κέλυφος· η ενσύρματη σύνδεση ribbon/Ctrl+L μένει |
| **Companions** | ADR-721 (το περιεχόμενο — layer visibility SSoT)· ADR-711 + ADR-364 (ιδιοκτησία πληκτρολογίου / Escape bus)· ADR-375 v2.15 (το προηγούμενο ίδιο migration, V/G panel)· ADR-435 + ADR-650 M5α.2 (τα άλλα δύο precedents)· ADR-030 (Minimum Visible Header)· ADR-176 (pointer events)· ADR-029 (panel anchoring)· ADR-092 (storage SSoT) |
| **Industry alignment** | AutoCAD `LAYER` modeless palette · Revit Properties palette · Cinema 4D Layer Manager · Figma Layers panel · WAI-ARIA APG non-modal dialog |
| **Risk** | Medium — αγγίζει κοινό primitive με **17 καταναλωτές**· μετριάζεται με opt-in props (καμία υπάρχουσα κλήση δεν τα περνά) + regression test συμβατότητας |

---

## 1. Το πρόβλημα

Ο «Διαχειριστής Στρώσεων» άνοιγε (Ctrl+L / View tab) ως Radix `Dialog`: **focus trap**, backdrop,
`inert` στο υπόλοιπο δέντρο. Δηλαδή για να κρύψεις μια στρώση έπρεπε να **σταματήσεις** να σχεδιάζεις,
και για να σχεδιάσεις έπρεπε να **κλείσεις** τον Διαχειριστή. Ο κύκλος «κρύψε → δες → σχεδίασε →
ξανακρύψε» απαιτούσε άνοιγμα/κλείσιμο σε κάθε βήμα.

**Η modality ήταν η ανωμαλία, όχι το floating.** Ο κλάδος είναι ομόφωνος:

| Εφαρμογή | Layer / Properties palette |
|---|---|
| **AutoCAD** | `LAYER` = modeless palette· αλλαγές εφαρμόζονται **άμεσα**, χωρίς κουμπί OK |
| **Revit** | Properties palette = modeless, μένει ανοιχτή όσο δουλεύεις |
| **Cinema 4D** | Layer Manager = dockable manager σε δικό του tab |
| **Figma** | Layers panel μόνιμα ορατό, μηδενική modality |

Το ίδιο το repo είχε ήδη γράψει το δόγμα — στο `@/components/ui/dialog`:

> ⚠️ Ένα panel που πρέπει να μείνει ανοιχτό ΕΝΩ ο χρήστης δουλεύει σε ό,τι βρίσκεται πίσω του
> **δεν είναι dialog**. Ακόμη και με `modal={false}` ένας Radix dialog κλείνει στο πρώτο κλικ
> εκτός — δηλαδή τη στιγμή που ο χρήστης αγγίζει ακριβώς αυτό για το οποίο μιλά.

Και το είχε ήδη εφαρμόσει **τρεις φορές**: `ClashReportPanel` (ADR-435), topography QA panel
(ADR-650 M5α.2), Visibility/Graphics (ADR-375 v2.15, ίδιο ακριβώς migration από dropdown σε παλέτα).
Ο Διαχειριστής Στρώσεων ήταν απλώς ο επόμενος στη σειρά.

---

## 2. Τι έλειπε από το κοινό primitive (και γιατί διορθώθηκε **εκεί**)

Το SSoT audit (grep πριν από κάθε γραμμή κώδικα) βρήκε ώριμη υποδομή:

| Υπάρχον SSoT | Ρόλος |
|---|---|
| `@/components/ui/floating` → `FloatingPanel` | compound, draggable, `aria-modal="false"`, χωρίς backdrop, **17 καταναλωτές** |
| `@/hooks/useDraggable` | θέση· pointer events (ADR-176), όρια, Minimum Visible Header (ADR-030) |
| `@/lib/storage` | SSR/quota-safe localStorage του **κοινού** επιπέδου |
| `systems/escape-bus` + `ESC_PRIORITY` | ιδιοκτησία του Escape (ADR-364) |
| `@/lib/a11y/keyboard-scope` | «ποιος κατέχει το πληκτρολόγιο;» (ADR-711) |
| `stores/createToggleStore` | factory για `{isOpen}` singleton stores |
| `config/panel-tokens` → `PanelPositionCalculator` | αγκύρωση panel από το DOM (ADR-029) |

Έλειπαν **δύο** πράγματα — και έλειπαν από **όλες** τις 17 παλέτες, όχι μόνο από αυτήν:

1. **Αλλαγή μεγέθους.** Καμία. (Το `react-resizable-panels` του repo λύνει άλλο πρόβλημα:
   split-pane groups μέσα σε ροή διάταξης, όχι ελεύθερα τοποθετημένο `fixed` στοιχείο.)
2. **Μνήμη θέσης/μεγέθους.** Καμία παλέτα δεν θυμόταν τίποτα.

Υλοποιημένα μέσα στον Διαχειριστή θα ήταν το **18ο αντίγραφο** λογικής διάταξης. Υλοποιημένα στο
primitive είναι **προαιρετικά** (`resizable`, `persistenceKey`) και οι 17 υπάρχουσες κλήσεις μένουν
byte-identical — καμία τους δεν περνά τα νέα props (regression test το κλειδώνει, §6).

---

## 3. Ο ΕΝΑΣ κανόνας γεωμετρίας

Μέχρι τώρα ο κανόνας «πόσο μπορεί να βγει εκτός οθόνης» ζούσε **inline** στο `FloatingPanel.tsx`, ως
δύο literals στην κλήση του `useDraggable`. Με **έναν** καταναλωτή (το σύρσιμο) αυτό αρκούσε. Το
ADR-723 προσθέτει **δύο** ακόμη: την αλλαγή μεγέθους και την **επαναφορά** από localStorage.

Τρία αντίγραφα του ίδιου κανόνα αποκλίνουν σιωπηλά: το σύρσιμο θα σταματούσε στα 40px και η
επαναφορά θα επέτρεπε 0px ⇒ **παλέτα που δεν πιάνεται**. Γι' αυτό ο κανόνας εξήχθη σε καθαρές
συναρτήσεις (`floating-panel-geometry.ts`) και τον **εισάγουν** και οι τρεις.

```
panelDragBounds(size, viewport):
  min.x = -(width - 40)      // βγαίνει αριστερά, μένουν 40px της δεξιάς άκρης
  max.x = viewport.w - 40    // βγαίνει δεξιά,   μένουν 40px της αριστερής
  min.y = 0                  // ΠΟΤΕ πάνω από την κορυφή: εκεί δεν πιάνεται
  max.y = viewport.h - 40
```

**Η σειρά στο `clampPanelGeometry` δεν είναι στιλιστική:** μέγεθος **πρώτα**, θέση **μετά**. Τα όρια
θέσης είναι συνάρτηση του πλάτους· αν η θέση κρινόταν πρώτη, θα κρινόταν με το **παλιό** πλάτος και το
αποτέλεσμα θα ήταν εκτός ορίων μετά τη συρρίκνωση. (Test: §6, «περιορίζει ΠΡΩΤΑ το μέγεθος».)

### 3.1 Το ελάττωμα του κλάδου που κλείνει εδώ

«Layer Properties palette lost off-screen» είναι **τεκμηριωμένο** πρόβλημα του AutoCAD: η παλέτα
αποθηκεύει x/y, ο χρήστης αποσυνδέει τη δεύτερη οθόνη, και στο επόμενο άνοιγμα επαναφέρεται σε
συντεταγμένες που **δεν υπάρχουν πια**. Η θεραπεία είναι χειροκίνητη (registry / Move+βελάκια). Ίδιο
σχήμα και στα Windows — γι' αυτό υπάρχει το «Remember window locations based on monitor connection»,
που και αυτό αστοχεί.

**Εδώ η αποθηκευμένη γεωμετρία δεν είναι ποτέ αλήθεια — είναι ιστορικό.** Κάθε ανάγνωση περνά από
`clampPanelGeometry` με το **τρέχον** viewport, και το ίδιο ξανασυμβαίνει σε κάθε `window.resize`
(μικρότερο παράθυρο, αποσύνδεση οθόνης, περιστροφή tablet, άνοιγμα devtools). Η παλέτα **δεν μπορεί
δομικά** να χαθεί.

Δύο λεπτομέρειες που δεν είναι προφανείς:

- Ο φύλακας του resize ρωτά **πρώτα** `isPanelGeometryWithinBounds`. Στη συνήθη περίπτωση δεν γράφεται
  state ⇒ κανένα render. Το `resize` συγχωνεύεται σε frame (rAF), ένα render ανά frame το πολύ.
- Η διάσωση **δεν κάνει persist**. Η μεγιστοποίηση/επαναφορά παραθύρου είναι προσωρινή· ο χρήστης δεν
  «χάνει» τη διάταξή του για τη δεύτερη οθόνη επειδή μίκρυνε στιγμιαία το παράθυρο. Επιβεβαιώθηκε
  ζωντανά: μετά τη διάσωση, το localStorage κρατούσε ακόμη το `{x:5200, y:2400}`.

### 3.2 Η αλλαγή μεγέθους: η απέναντι άκρη δεν κουνιέται

`useResizable` (νέο, αδελφός του `useDraggable`, ίδιο λεξιλόγιο — Pointer Events, pointer capture,
`pointercancel`, μηδέν `any`, **καμία νέα εξάρτηση** ⇒ ο κανόνας N.5 δεν ενεργοποιείται).

Στις άκρες **βόρεια/δυτικά** το σταθερό σημείο είναι η **απέναντι** άκρη, άρα η θέση πρέπει να
μετακινηθεί κατά ό,τι άλλαξε το μέγεθος. Ο αφελής υπολογισμός (`width -= dx` χωρίς `x += dx`) παράγει
panel που «γλιστράει» — και **χειρότερα**, στο ελάχιστο μέγεθος συνεχίζει να μετακινείται ενώ δεν
συρρικνώνεται πια.

Η θεραπεία είναι δομική, όχι φύλακας: η θέση υπολογίζεται από το **περιορισμένο** μέγεθος
(`x + (width - nextWidth)`), όχι από το ωμό `dx`. Στο ελάχιστο, το `nextWidth` παύει να αλλάζει ⇒
παύει και η θέση. **Αδύνατο να γλιστρήσει.**

Επιπλέον, το πάνω όριο στις βόρειες/δυτικές άκρες κόβεται στο `origin.y + height` / `origin.x + width`:
η παλέτα σταματά να μεγαλώνει όταν η άκρη της φτάσει στην κορυφή / αριστερή πλευρά του viewport, αντί
να συνεχίσει «κάτω από» την οθόνη.

---

## 4. Ιδιοκτησία πληκτρολογίου — γιατί ο καμβάς επιβιώνει

**Το κλειδί είναι μια αφαίρεση, όχι μια προσθήκη:** η παλέτα **δεν** καλεί
`pushModalKeyboardScope()` (ADR-711).

Οι ~43 window-level accelerators του viewer περνούν από `shouldGlobalShortcutYield`, που ρωτά δύο
ανεξάρτητα πράγματα:

1. ενεργό modal scope; → **πάντα `false`** εδώ ⇒ οι συντομεύσεις ζουν όσο η παλέτα είναι ανοιχτή·
2. καταναλώνει το εστιασμένο στοιχείο τον χαρακτήρα; → **`true`** όταν ο χρήστης γράφει στο πεδίο
   αναζήτησης της παλέτας ⇒ ο καμβάς δεν κλέβει τα γράμματα.

**Το ίδιο πρωτόκολλο απαντά σωστά και στις δύο καταστάσεις, χωρίς ούτε έναν νέο listener.**
(Επαληθεύτηκε ζωντανά: πληκτρολόγηση `VT_KANABOS` στην αναζήτηση δεν ενεργοποίησε κανένα εργαλείο.)

### 4.1 Το Escape

Νέο σκαλί `ESC_PRIORITY.FOCUSED_PALETTE = 990`, με **υποχρεωτικό** έλεγχο εστίασης στο `canHandle()`.

⚠️ Ο έλεγχος δεν είναι προαιρετικός. Χωρίς αυτόν, μια ανοιχτή παλέτα θα κατανάλωνε **κάθε** ESC της
εφαρμογής ⇒ θα σκότωνε το «ακύρωση εντολής / αποεπιλογή», το συχνότερο πλήκτρο του σχεδιαστή. Αυτό
είναι ακριβώς η παλινδρόμηση §10.12 του ADR-364 σε νέα συσκευασία.

**Γιατί καθόλου ESC, αφού οι μεγάλοι δεν το κάνουν;** Σε Revit / AutoCAD / Figma το ESC με εστίαση σε
παλέτα δεν κάνει τίποτα — νεκρό πλήκτρο. Το WAI-ARIA για non-modal dialogs το ζητά. Επειδή είναι
φραγμένο στην εστίαση, **δεν μπορεί δομικά** να ενοχλήσει τον καμβά: γνήσια προσθήκη πάνω από την
πρακτική του κλάδου, όχι απόκλιση από αυτήν. (Και όταν ο χρήστης γράφει στην αναζήτηση, ο bus
παραιτείται μόνος του — το ESC ακυρώνει **πρώτα** το πεδίο, όπως παντού.)

### 4.2 Εστίαση κατά το άνοιγμα

Η παλέτα **δεν** κλέβει την εστίαση. Είναι η συμπεριφορά AutoCAD/Revit **και** η κυριολεκτική
απαίτηση του αιτήματος: αν το Ctrl+L έπαιρνε την εστίαση, το επόμενο πλήκτρο δεν θα πήγαινε στο σχέδιο.

Το `role="dialog"` απέκτησε **προσβάσιμο όνομα** (`aria-labelledby` → ο `<h3>` του header). Μέχρι το
ADR-723 και οι 17 παλέτες ήταν ανώνυμες — πραγματική παραβίαση axe («dialog must have accessible name»),
που διορθώθηκε για όλες ταυτόχρονα.

### 4.3 Δύο ψεύτικες υποσχέσεις που αφαιρέθηκαν

- Η **λαβή συρσίματος** ήταν `role="button"` + `tabIndex={0}` **χωρίς κανέναν χειριστή πληκτρολογίου**:
  ο χρήστης έφτανε με `Tab`, πατούσε `Enter`, δεν συνέβαινε τίποτα. Μία ψεύτικη στάση **σε καθεμία από
  τις 17 παλέτες**. Έγινε `aria-hidden` βοήθημα δείκτη· η επικεφαλίδα παραμένει συρόμενη.
- Οι **8 λαβές αλλαγής μεγέθους** είναι εξαρχής `aria-hidden`. Ο πειρασμός `role="separator"` +
  `tabIndex` είναι λάθος: (α) οκτώ νέες στάσεις `Tab` ανά παλέτα πριν καν το περιεχόμενο, και το
  `separator` του APG περιγράφει διαχωριστικό **μεταξύ δύο περιοχών** με `aria-valuenow` (VS Code sash),
  όχι περίγραμμα παραθύρου· (β) η αλλαγή μεγέθους **δεν φράζει περιεχόμενο** — το σώμα κυλά, άρα κάθε
  γραμμή είναι προσβάσιμη και στο προεπιλεγμένο μέγεθος. Κατά WCAG 2.1.1 απαιτείται λειτουργική με
  πληκτρολόγιο η **λειτουργία**, όχι κάθε βοήθημα δείκτη. Ίδια στάση με Revit/AutoCAD.

---

## 5. Αρχεία

**Νέα (6):**

| Αρχείο | Ρόλος |
|---|---|
| `src/components/ui/floating/floating-panel-geometry.ts` | ο ΕΝΑΣ κανόνας ορίων· καθαρές συναρτήσεις, μηδέν React/DOM |
| `src/components/ui/floating/floating-panel-persistence.ts` | μία πόρτα read/write· κλειδί **με έκδοση σχήματος** (`…:v1:<id>`) |
| `src/components/ui/floating/useFloatingPanelGeometry.ts` | σύνθεση draggable + resizable + persist· η **μία** αποθήκη γεωμετρίας |
| `src/components/ui/floating/FloatingPanelResizeHandles.tsx` | οι 8 λαβές (`aria-hidden`) |
| `src/hooks/useResizable.ts` | ο μηχανισμός· ελεγχόμενο (controlled) hook. Εξάγει τον τύπο `ResizeEdge` (= `CompassHandle`) · **όχι** κέρσορα |
| `src/lib/cursor/resize-cursor.ts` | ο κέρσορας κάθε λαβής πυξίδας: `resizeCursorFor(handle, { rotationRad })` (ADR-957 §3.30). Ο κόσμος του hook **δεν** τον καλεί: τον ζητούν οι λαβές της παλέτας (`FloatingPanelResizeHandles`, μέσω ref — `useElementCursor`)· το token `getOverlayResizeHandleClasses()` (`styles/design-tokens/modules/performance-components.ts`) κρατά μόνο θέση και μέγεθος <!-- 4i-K1 --> |
| `src/subapps/dxf-viewer/ui/components/AdminLayerManagerPalette.tsx` | η παλέτα |

**Μετονομασμένα (3 → οι λέξεις λένε την αλήθεια):**

- `AdminLayerManagerDialog.tsx` → `AdminLayerManagerPalette.tsx`
- `AdminLayerManagerDialogStore.ts` → `LayerManagerPaletteStore.ts` **και** μετανάστευση στον SSoT
  factory `createToggleStore` (η τεκμηρίωση του factory ονόμαζε ρητά αυτό το store ως λόγο ύπαρξής
  του, αλλά η μετανάστευση δεν είχε γίνει ποτέ — N.0.2 Boy Scout)
- `AdminLayerManagerDialogHost.tsx` → **καταργήθηκε** (καθαρό pass-through των props)

**Τροποποιημένα (9):** `FloatingPanel.tsx`, `floating/index.ts`, `escape-priority.ts`,
`performance-components.ts` (νέο token `getOverlayResizeHandleClasses`), `useKeyboardShortcuts.ts`,
`dxf-special-actions.ts`, `DxfViewerDialogs.tsx`, `dxf-viewer-lazy-components.tsx`,
`view-tab-layer-manager.ts` + locales `el`/`en` (`layerManagerDialog` → `layerManagerPalette`).

### 5.1 Δύο παγίδες που κοστίζουν ώρες

- **ΚΑΜΙΑ κλάση `relative` στη ρίζα.** Η ρίζα φέρει ήδη `fixed` (design tokens), που από μόνο του
  ορίζει containing block για τις απόλυτες λαβές. Το `relative` δεν θα ήταν περιττό — θα **έσπαγε** το
  panel: στο Tailwind οι utilities θέσης παράγονται με σταθερή σειρά (static, fixed, absolute,
  **relative**, sticky) και νικά η τελευταία **στο CSS**, όχι η τελευταία στο `className`.
- **`min-h-0` στο `CardContent`.** Flex item με προεπιλογή `min-height:auto` δεν συρρικνώνεται κάτω
  από το περιεχόμενό του ⇒ το `overflow-auto` δεν θα ενεργοποιούνταν ποτέ και η παλέτα θα ξεχείλιζε
  αντί να κυλά.
- **Η αποθηκευμένη θέση νικά τον `getClientPosition`.** Το `useDraggable` τρέχει τον υπολογιστή θέσης
  σε effect **μετά** το mount και κάνει άνευ όρων `setPosition`. Χωρίς ρητή απόσυρσή του όταν υπάρχει
  επαναφορά, η παλέτα θα «θυμόταν» για ένα frame και μετά θα πηδούσε στην προεπιλογή.

---

## 6. Επαλήθευση

### 6.1 Αυτοματοποιημένη — 74/74 σε 4 suites

| Suite | Τι φυλάει |
|---|---|
| `floating-panel-geometry.test.ts` (34) | **αναλλοίωτο**: μετά από κάθε clamp η παλέτα είναι πιάσιμη (≥40×40 ορατά) — γραμμένο ως κατηγόρημα πάνω σε 6 ακραίες εισόδους, όχι ως «η θέση έγινε X»· ιδεμποτικό clamp (αλλιώς ο φύλακας resize θα βρόχιζε)· σειρά μέγεθος-πριν-θέση· 11 μορφές σκουπιδιών απορρίπτονται **ολόκληρες** |
| `useResizable-geometry.test.ts` (14 στη v1.0 · 13 από 2026-12-06: τα tests του κέρσορα μετακόμισαν στο `lib/cursor/__tests__/resize-cursor.test.ts`) | **η απέναντι άκρη δεν κουνιέται** σε κάθε άκρη/γωνία· **μηδέν ολίσθηση στο ελάχιστο**· δεν μεγαλώνει πέρα από κορυφή/αριστερά |
| `floating-panel-persistence.test.tsx` (13) | round trip· corrupt → `null`· **διάσωση στο ζωντανό component**· **συμβατότητα**: χωρίς `persistenceKey` δεν γράφεται τίποτα και το ύψος δεν επιβάλλεται |
| `AdminLayerManagerPalette.test.tsx` (13) | **modal scope depth === 0** (αν σπάσει, η παλέτα ξαναέγινε modal χωρίς να το δει κανείς)· ESC έξω = δεν καταναλώνεται· ESC μέσα = κλείνει· χωρίς backdrop· προσβάσιμο όνομα |

Regression sweep: `escape-bus`, `useLayerCommandShortcuts`, `FloorplanBackgroundPanel.a11y` → 53/53.
eslint 0 errors. `jscpd:diff` → 0 νέα clones (N.18).

### 6.2 Browser — `47_ergasia.dxf`, 58 στρώσεις / 3107 οντότητες

| Έλεγχος | Μέτρηση |
|---|---|
| Αρχική θέση | `980×620 @ (1412, 140)` = `viewport.w − 980 − 8` ✅ ακριβώς |
| Backdrop / `inert` | κανένα· `body.pointerEvents = auto` |
| **Συντομεύσεις καμβά με την παλέτα ανοιχτή** | **F8 ΟΡΘΟ** `unchecked→checked`, **F7 ΠΛΕΓΜΑ** `unchecked→checked` ✅ |
| ESC με εστίαση στον καμβά | η παλέτα **επιβίωσε** ✅ |
| Πληκτρολόγηση στην αναζήτηση | κανένα εργαλείο δεν ενεργοποιήθηκε ✅ |
| Κλικ στο ribbon («Εστίαση Ορίων») | εκτελέστηκε κανονικά, η παλέτα έμεινε ✅ |
| Σύρσιμο | `(1412,140) → (570,470)`, μέγεθος αμετάβλητο, persist ακριβές |
| Resize γωνία SE | `980×620 → 735×436`, **πάνω-αριστερή γωνία αμετακίνητη** |
| Resize άκρη W | `x 570→397`, `width 735→908`, **δεξί περίγραμμα έμεινε ΑΚΡΙΒΩΣ 1305** |
| Reload | επανήλθε `397/470/908×436` — byte-identical |
| **Διάσωση** | φυτεμένο `{x:5200, y:2400}` → απέδωσε `(2360, 1081)`, ορατή λωρίδα **ακριβώς 40×40**, localStorage **άθικτο** |
| Ζωντανή απόκρυψη | `Περίγραμμα` (132 οντ.) → η γεωμετρία εξαφανίστηκε **άμεσα**, «Ορατά 58→54», auto-save «Saved» |
| Επαναφορά | και οι 4 στρώσεις ξανά ορατές, «Ορατά: 58/58» — τα δεδομένα του χρήστη ανέπαφα |
| Ctrl+L | πραγματικό toggle (ανοίγει/κλείνει) |

---

## 7. Ρητά **εκτός** σκοπού

| Θέμα | Γιατί όχι τώρα |
|---|---|
| **z-order / bring-to-front** σε πολλαπλές παλέτες | Και οι 17 μοιράζονται `zIndex.toast` (1700) ⇒ νικά η **τελευταία στο DOM**, όχι η τελευταία που πατήθηκε. Πραγματικό κενό, αλλά χρειάζεται **κεντρικό stacking manager**· μια opt-in ημιλύση ανά panel θα ήταν το ακριβώς λάθος SSoT. |
| **Docking** (AutoCAD/C4D) | Ο viewer δεν έχει έννοια dock zone. Μεγάλης τάξης εργασία, ανεξάρτητη από το αίτημα. |
| **Διατήρηση της κατάστασης «ανοιχτό»** μεταξύ συνεδριών | Το AutoCAD το κάνει **ανά workspace**· δεν έχουμε workspaces. Παλέτα που ανοίγει μόνη της στο load εκπλήσσει. |
| **Αλλαγή μεγέθους με πληκτρολόγιο** | Δες §4.3(β) — τεκμηριωμένη απόφαση, όχι παράλειψη. |
| **Ανακοίνωση σε screen reader κατά το άνοιγμα** | Υπάρχει `ariaLiveBus`, αλλά το `AriaLiveRegion` είναι mounted **μόνο** μέσα στο `BimViewport3D`. Ανακοίνωση από 2D θα ήταν **no-op** — δηλαδή ψεύτικο χαρακτηριστικό. Το προσβάσιμο όνομα (§4.2) είναι πραγματικό και επαληθεύσιμο. |

---

## 8. Changelog

| Ημ/νία | Αλλαγή |
|---|---|
| 2026-07-28 | **v1.0 — αρχική.** Ο Διαχειριστής Στρώσεων από modal dialog σε modeless palette. Επέκταση του κοινού `FloatingPanel` με opt-in `resizable` / `persistenceKey` / `id` + προσβάσιμο όνομα για **όλες** τις 17 παλέτες. Νέο `useResizable`. Ο κανόνας ορίων εξήχθη σε καθαρές συναρτήσεις με τρεις καταναλωτές. Νέο `ESC_PRIORITY.FOCUSED_PALETTE = 990`. Μετονομασίες προς αληθή ονόματα + μετανάστευση του store στον `createToggleStore`. 74 νέα tests. |
| 2026-07-29 | **`clearAllPanelGeometry()`** — μαζική επαναφορά γεωμετρίας **όλων** των παλετών, ο πρώτος πραγματικός καταναλωτής του «Reset palette locations». Το `clearPanelGeometry(panelId)` υπήρχε από την v1.0 με **μηδέν καλούντες σε παραγωγή**: απαιτεί `panelId`, και ο καλών της επαναφοράς (μενού του ADR-724 Φ2) **δεν μπορεί να ξέρει** τη λίστα — τα ids δηλώνονται από 17 ανεξάρτητους καταναλωτές, ένας εκτός του DXF subapp. Χειρόγραφο μητρώο ids στο call site θα ξεχνούσε **σιωπηλά** κάθε νέα παλέτα, δηλαδή θα έκανε την «Επαναφορά» ψέμα. Το `GEOMETRY_KEY_PREFIX` **είναι** ήδη το μητρώο, οπότε η ερώτηση απαντιέται εκεί που ζει το πρόθεμα. Η απαρίθμηση κλειδιών προστέθηκε ως `safeRemoveItemsByPrefix()` στο κοινό `@/lib/storage` — το **ένα** module που επιτρέπεται να αγγίζει `localStorage` απευθείας· ωμή απαρίθμηση στο call site θα ήταν δεύτερο μονοπάτι πρόσβασης. ⚠️ Η υλοποίηση διασχίζει **στιγμιότυπο** της λίστας κλειδιών: διαγραφή κατά τη διάσχιση του `localStorage.key(i)` μετατοπίζει τους δείκτες και αφήνει πίσω τις μισές (καλύπτεται από test με 10 κλειδιά). 5 νέα tests. |
| 2026-12-06 | **Ο κέρσορας λαβής στο `lib/cursor` (4i Κ1).** Το `resizeCursorFor` + `ResizeCursorOptions` μετακόμισαν από το `hooks/useResizable.ts` στο `lib/cursor/resize-cursor.ts` (δέχεται `CompassHandle`), δίπλα στον πίνακα γωνιών και στον ρασταροποιητή. **Χωρίς** re-export από το hook ⇒ ένας δρόμος εισαγωγής. Καλούντες: `SelectionFrame` · `CaptureSpotFootprintHandles` (μόνο το import). Το `ResizeEdge` μένει στο hook (3 εισαγωγές της `components/ui/floating/` ανέγγιχτες). Διόρθωση απόκλισης: ο πίνακας αρχείων δεν ανέφερε πουθενά τον κέρσορα, και η παλέτα τον παίρνει από το token, όχι από το `resizeCursorFor`. Tests: 4 σουίτες 64/64 πριν = 64/64 μετά · μεταλλάξεις 3/3. |
| 2026-12-07 | **Οι λαβές της παλέτας ρωτούν τη ΜΙΑ πυξίδα (CompassHandle SSoT Φ3 + Φ3β · ADR-957 §3.30).** **Φ3:** το τοπικό `has(edge, letter)` του `useResizable.ts` σβήστηκε· το `computeResizedGeometry` ρωτά ΜΙΑ φορά το `compassHandleSign(origin.edge)` (`e` ⇒ `x === 1` · `w` ⇒ `x === -1` · `s` ⇒ `y === 1` · `n` ⇒ `y === -1`), ίδια σειρά `if / else if`, καμία αλλαγή συμπεριφοράς· σβήνει και το import του `CompassEdge`. **Φ3β:** ο κέρσορας των 8 λαβών της αιωρούμενης παλέτας έρχεται από το `resizeCursorFor(edge)` μέσω ref (`useElementCursor`, μοτίβο `SelectionFrame`)· η παλέτα δεν γυρίζει ⇒ πάντα η εγγενής λέξη (`ns` · `ew` · `nesw` · `nwse`), ίδια με τις 8 κλάσεις `cursor-*-resize` που σβήστηκαν από το token. Το `getOverlayResizeHandleClasses()` κρατά μόνο θέση και μέγεθος, με τύπο `Readonly<Record<CompassHandle, string>>` (λάθος κλειδί = σφάλμα τύπου). Διόρθωση απόκλισης: η γραμμή του `resize-cursor.ts` στον πίνακα αρχείων έλεγε ότι η παλέτα παίρνει τον κέρσορα από το token. Νέο test `floating-panel-resize-cursor.test.tsx`: χρυσός **literal** πίνακας 8 κερσόρων + καμία κλάση `cursor-*`. Registry/baseline ανέγγιχτα. Tests: 5 σουίτες 70/70 (`compass-handle` 20 · `resize-cursor` 24 · `useResizable-geometry` 13 · `floating-panel-resize-cursor` 9 · `floating.a11y` 4) · jscpd:diff 0 κλώνοι · μετάλλαξη Φ3: αντίθετο πρόσημο y στο `compassHandleSign` ⇒ 14/70 κόκκινα — `useResizable-geometry` 6/13 (βόρεια · νότια · nw · se · ολίσθηση στο ελάχιστο · κορυφή viewport) + `compass-handle` 8/20 · μεταλλάξεις Φ3β: (α) `COMPASS_HANDLE_DEG.ne` 45→135 ⇒ 4/70 — `floating-panel-resize-cursor` 1/9 (`ne`) + `resize-cursor` 1/24 + `compass-handle` 2/20· (β) `cursor-ns-resize` πίσω στο token ⇒ 1/70 — `floating-panel-resize-cursor` 1/9 («καμία κλάση `cursor-*`»)· επαναφορά (trap + cmp) σε όλες |
