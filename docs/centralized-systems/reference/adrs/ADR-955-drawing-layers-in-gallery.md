# ADR-955 — Επίπεδα σχεδίου στο gallery: PDF (OCG) και DXF, ένας πίνακας, μία πηγή αλήθειας

| | |
|---|---|
| **Status** | 🟡 **ΥΛΟΠΟΙΗΘΗΚΕ — αναμένει επαλήθευση** (2026-12-01). Κώδικας γραμμένος (μοντέλο · προσαρμογείς · απόδοση · έλξεις · μνήμη · πίνακας). Τα στοχευμένα jest, η σουίτα κανόνων και ο ζωντανός έλεγχος **δεν έτρεξαν ακόμη** (N.(-2): μόνο με έγκριση Giorgio). Οι κανόνες Firestore χρειάζονται **χειροκίνητο deploy** (CHECK 3.86). |
| **Ημερομηνία** | 2026-12-01 |
| **Τομείς** | Files · Floorplan gallery · PDF (pdf.js) · DXF viewer (σημασιολογία layers) · Firestore (μνήμη χρήστη) |
| **Σχετικά** | ADR-340 (gallery κάτοψης · έλξεις PDF) · ADR-941 Φ1.1 (OCG του PDF) · ADR-929 (σάρωση ή CAD · `nativeImageScale`) · ADR-358 §5.9 (Layer States — κοινός πυρήνας) · ADR-721 (απουσία δήλωσης = αναμμένο) · ADR-882 (σχήμα `user_place_searches`: ένα έγγραφο ανά χρήστη, μόνο `get`) · ADR-341 (debounce 500ms του autosave) · ADR-001 (Radix Select) · ADR-912 §2.1 (`useContainerClass`) · ADR-728 (μηχανή έλξεων) |

## 1. Το πρόβλημα

Στο gallery ο χρήστης βλέπει κατόψεις PDF και DXF, αλλά **δεν μπορεί να κρύψει ή να δείξει επίπεδα** — ούτε στο ένα ούτε
στο άλλο. Πίνακας επιπέδων υπήρχε μόνο μέσα στον DXF editor (εργαλείο επεξεργασίας, δεμένο με το singleton `LayerStore`).
Ένα τοπογραφικό με 34 επίπεδα AutoCAD (ρυμοτομία, περίφραξη, πίνακας συντεταγμένων, ιδιοκτησίες) διαβαζόταν «όλα μαζί».

## 2. Μέτρηση (pdf.js 4.5.136 του έργου, «Τοπογραφικό Διάγραμμα», `file_ad5ed471…`)

- **34 OCG** με ονόματα AutoCAD, όλα ορατά, με `/Order`.
- Από τις 19.306 πράξεις σχεδίασης οι **19.132 (99,1%)** βρίσκονται μέσα σε OCG ⇒ το κρύψιμο κάνει πραγματική διαφορά.
- Το `getTextContent()` **δεν** δίνει OCG ανά κείμενο ⇒ ευθυγράμμιση της ακολουθίας BDC/EMC του κειμένου με του operator
  list (**150/150** ταυτίστηκαν). Ό,τι δεν ταυτίζεται δηλώνεται `oc: null` = «άγνωστο», ποτέ σιωπηλή ανάθεση.
- Το `getOptionalContentConfig()` φτιάχνει **ΝΕΟ** αντικείμενο σε κάθε κλήση, και το `render()` χωρίς config φτιάχνει
  δικό του με την προεπιλογή ⇒ **ΕΝΑ config ανά σελίδα**, δοσμένο σε κάθε απόδοση (βάση και λεπτομέρεια).
- Το `getGroups()[id].visible` είναι η **τρέχουσα** ορατότητα, όχι του εγγράφου ⇒ η «κατάσταση εγγράφου» διαβάζεται
  **μία φορά, στο άνοιγμα**, πριν από οποιοδήποτε `setVisibility`.

## 3. Τι κάνουν οι μεγάλοι

- **Adobe Acrobat**: μάτι ανά επίπεδο· οι αλλαγές είναι προσωρινές, η αρχική κατάσταση είναι το Default State του
  εγγράφου («Reset to initial visibility»).
- **Bluebeam Revu**: δέντρο με γονέα που παρασύρει τα παιδιά, Isolate, αποθηκευμένες **Configurations** σε dropdown — η
  προεπιλογή δεν διαγράφεται.
- **AutoCAD**: LAYISO με «pick» από το σχέδιο· `PDFIMPORT` «Use PDF layers».
- **Figma**: hover σε layer ⇒ περίγραμμα στον καμβά.
- **Revit**: Visibility/Graphics Override — η προβολή αλλάζει, το μοντέλο όχι.

**Πέρα από αυτούς** (μόνο ό,τι στέκει τεχνικά): (1) **οι έλξεις ακολουθούν την ορατότητα**, και στους δύο τύπους — ο
κέρσορας δεν «κολλά» ποτέ σε γραμμή που δεν φαίνεται· (2) **μετρητής περιεχομένου** ανά επίπεδο και σήμανση **κενών**·
(3) **hover ⇒ τονισμός** στον καμβά από την ήδη διαβασμένη γεωμετρία· (4) **«Επιλογή από το σχέδιο»** (το Acrobat και το
Bluebeam δεν το έχουν στον viewer)· (5) **ένας** πίνακας για PDF και DXF.

## 4. SSoT audit (grep, πριν γραφτεί κώδικας)

- **Μηδενική** διαχείριση OCG σε όλο το `src/` (`getOptionalContentConfig` · `optionalContentConfigPromise`: 0).
- Ο ΕΝΑΣ αναγνώστης εντολών: `services/pdf/pdf-path-walker.ts`. Ο ΕΝΑΣ αναγνώστης διανυσμάτων:
  `dxf-viewer/pdf-background/services/pdf-vector-content.ts` (gallery + editor).
- Η ΜΙΑ απόδοση PDF του gallery: `floorplan-pdf-page-source.ts`.
- Ο ΕΝΑΣ κριτής «ζωγραφίζεται;» του DXF: `dxf-entity-layer-skip.ts` (`layerSource: 'scene'` ⇒ μόνο το `layersById` της
  σκηνής· η εφεδρεία κατά όνομα διαβάζει το `LayerStore`, άδειο στο gallery).
- Ο ΕΝΑΣ κανόνας ταύτισης «ποιο επίπεδο είναι αυτό που γράφτηκε»: ζούσε μέσα στο `LayerStore.matchLayerForSnapshotEntry`
  ⇒ εξήχθη στον κοινό πυρήνα (§5 Δ4).
- Η ΜΙΑ μηχανή έλξεων (`ProSnapEngineV2`, `measure-snap-bridge.ts`), ο ΕΝΑΣ πυρήνας πληκτρολογίου δέντρου
  (`lib/a11y/tree-navigation`), ο ΕΝΑΣ κανονικοποιητής αναζήτησης (`normalizeSearchText`), η ΜΙΑ στοίβα Escape
  (`lib/a11y/escape-layers`).
- Ο πίνακας επιπέδων του editor (`LayerItem.tsx`) **δεν** επαναχρησιμοποιείται ως component: θα έφερνε τον editor (merge,
  μετονομασία, χρώμα, `useUniversalSelection`) μέσα σε έναν viewer. Επαναχρησιμοποιείται η **σημασιολογία**.

## 5. Αποφάσεις

- **Δ1 — Ένα μοντέλο, δύο προσαρμογείς.** `lib/drawing-layers/drawing-layer-model.ts`: `DrawingLayerNode` (κλειδί ·
  όνομα · παιδιά · `contentCount`) και **ορατότητα = σύνολο ΚΡΥΦΩΝ κλειδιών** (ό,τι λείπει είναι ορατό — ADR-721).
  Μόνο τα φύλλα είναι διακόπτες· μια ομάδα είναι on/off/**mixed** και το κλικ της παρασύρει τα παιδιά. Προσαρμογείς:
  `pdf-optional-content-layers.ts` (`/Order` → δέντρο) και `dxf-scene-layers.ts` (`layersById` → λίστα, φυσική ταξινόμηση).
- **Δ2 — Ο ΕΝΑΣ αναγνώστης γίνεται OC-aware, όχι δεύτερος αναγνώστης.** Ο walker κρατά τη στοίβα marked content
  (`MarkedContentStack.step()`, ο ΕΝΑΣ κανόνας BMC/BDC/EMC)· κάθε διαδρομή/κείμενο κουβαλά `oc` (εξωτερικό → εσωτερικό).
  Προσθετικό: οι υπάρχοντες καταναλωτές (ADR-923, ADR-941) δεν αλλάζουν. `paintedMarkChains` μετρά **σημάδια** (πινελιά ·
  γέμισμα · κείμενο · εικόνα · σκίαση) για τον ειλικρινή μετρητή «κενό».
- **Δ3 — Ο κριτής ορατότητας είναι του pdf.js.** «Φαίνεται;» = `OptionalContentConfig.isVisible` (αποτιμά και OCMD) — ο
  ΙΔΙΟΣ που ρωτά ο καμβάς του. Άρα «τι ζωγραφίζεται» και «πού έλκομαι» απαντώνται από έναν κριτή. Για το DXF, η επιλογή
  εφαρμόζεται ως **επικάλυψη** στο `layersById` (`withDxfHiddenLayers`) και την κρίνει ο ίδιος κριτής του editor.
- **Δ4 — Κοινός πυρήνας «κατάστασης επιπέδων» με τον editor** (`layer-visibility-state.ts`, ADR-358 §5.9): `LayerRef`
  (id + όνομα), `matchLayerEntry` (**id πρώτα, όνομα μετά**, χωρίς πεζά/κεφαλαία), `resolveHiddenLayerRefs` (με
  `unmatched` — δηλώνεται, δεν μαντεύεται). Ο editor (`LayerStateEntry`, `LayerSnapshotEntryInput`) **επεκτείνει** τον
  ίδιο τύπο — ίδια πεδία, άρα `.las` και αποθηκευμένα Layer States αμετάβλητα.
- **Δ5 — Κρυφό σημαίνει: δεν ζωγραφίζεται, δεν έλκεται, δεν προτείνεται στη βαθμονόμηση.** Οι κρυφές οντότητες
  **αφαιρούνται** πριν τη μηχανή έλξεων (η Endpoint δεν ρωτά `visible`). Το φίλτρο τρέχει πάνω στην **ήδη διαβασμένη**
  γεωμετρία — καμία νέα ανάγνωση ανά διακόπτη.
- **Δ6 — Καμία λευκή λάμψη, κανένα καρέ με κρυφό επίπεδο.** Η αλλαγή ορατότητας ξαναζωγραφίζει τη βάση μετά από
  `PDF_RENDER_SETTLE_MS` (το ΙΔΙΟ SSoT με τη λεπτομέρεια), με ακύρωση· ο παλιός καμβάς αποδεσμεύεται **μετά** το commit
  του νέου (βάση **και** λεπτομέρεια). Κάθε καμβάς γράφει με ποια ορατότητα ζωγραφίστηκε (`revision` = `getHash()`), και
  η λεπτομέρεια με άλλη ορατότητα δεν «εξυπηρετεί». Το **πρώτο** καρέ περιμένει την αποθηκευμένη επιλογή του αρχείου
  (`ready`), με όριο `HIDDEN_LAYERS_WAIT_MS` = 1,5 s ώστε ένα αργό/αποτυχημένο Firestore να μην κρατά το σχέδιο όμηρο.
- **Δ7 — Μνήμη ανά (χρήστη, αρχείο), σε κάθε συσκευή** (§6).
- **Δ8 — «Ίδια με το έγγραφο» ⇒ δεν γράφεται τίποτα** (`current` απόν). Ένα αρχείο που αντικαθίσταται με νέα προεπιλογή
  ακολουθεί τη νέα του προεπιλογή αντί να «παγώσει» την παλιά. Η **ενεργή όψη δεν αποθηκεύεται, προκύπτει**: η όψη που,
  ταυτισμένη στο τρέχον σχέδιο, δίνει ακριβώς τα ίδια κρυφά.
- **Δ9 — Ένας κάτοχος στο gallery**: `useFloorplanLayers` — δέντρο, κρυφά, όψεις, έλξεις, τονισμός, επιλογή. Καμβάς,
  έλξεις, πίνακας παίρνουν την ίδια απάντηση.
- **Δ10 — «Ποιο επίπεδο;» με τη μηχανή έλξεων.** Η επιλογή ρωτά τη μηχανή «Πλησιέστερο» μόνη της (ο finder των έλξεων
  σταματά νωρίς σε άκρο/μέσο, που δεν λένε πάντα σε ποια οντότητα ανήκουν), στο ίδιο διάφραγμα pixel, πάνω στις
  **ορατές** οντότητες. Στήνεται μόνο όταν ζητηθεί. Esc από την κοινή στοίβα Escape.
- **Δ11 — Τονισμός χωρίς νέα απόδοση pdf.js.** PDF ⇒ περίγραμμα από τις διαδρομές και τα πλαίσια κειμένων της
  γεωμετρίας έλξεων· DXF ⇒ η σκηνή απομονωμένη στα επίπεδα, αποδοσμένη από την ΙΔΙΑ μηχανή σε πρόχειρο καμβά, βαμμένη με
  `applyMonochromeInk` και επικαλυμμένη. Χρώμα: `OVERLAY_LAYER_HIGHLIGHT` = `UI_COLORS.DRAWING_HIGHLIGHT` (ο τονισμός
  του `DxfRenderer`). Ο τονισμός δείχνει και κρυφό επίπεδο («τι έχει μέσα;»).
- **Δ12 — Ο πίνακας δένει στο πλάι του σχεδίου** (Bluebeam/Acrobat), **έξω** από το `<figure>` — ο τροχός και το σύρσιμο
  μέσα του δεν μετακινούν ποτέ το σχέδιο. Στενός περιέκτης (< 40rem, `useContainerClass`) ⇒ από κάτω.

## 6. Μνήμη: ΕΝΑ έγγραφο ανά (χρήστη, αρχείο)

`drawing_layer_views/dlview_{uid}_{fileId}` = `{ userId, fileId, schemaVersion, current?: { hidden: LayerRef[], updatedAt },
views?: { dlv_*: { name, hidden, createdAt, updatedAt } } }` (σχήμα ADR-882). Ids από `enterprise-id.service`
(`generateDrawingLayerViewsId` δομικό · `generateDrawingLayerViewId` για όψη — N.6).

- **Μόνο τα ΚΡΥΦΑ** επίπεδα, ως id + όνομα: νέο επίπεδο ξεκινά ορατό, το έγγραφο μένει μικρό σε σχέδια με εκατοντάδες
  layers, και η επιλογή επιβιώνει αντικατάσταση αρχείου (νέα ids OCG ⇒ ταύτιση κατά όνομα).
- **Κάθε πράξη αγγίζει μόνο το φύλλο της** (`merge`: `current` · `views.<id>`) ⇒ δύο συσκευές δεν σβήνουν η μία την άλλη·
  η πρώτη γραφή δημιουργεί το έγγραφο χωρίς αγώνα create/update.
- **Αισιόδοξο**: το μάτι αλλάζει την οθόνη αμέσως· το `current` γράφεται μετά από 500ms ηρεμίας (ADR-341) και μια
  εκκρεμής αλλαγή **στέλνεται** σε αλλαγή αρχείου/unmount. Οι όψεις γράφονται αμέσως (το `onSnapshot` τις δείχνει πριν
  απαντήσει ο server). Η ηχώ του server δεν πατά νεότερη τοπική αλλαγή.
- **Χωρίς σύνδεση** (δημόσια σελίδα): μόνο για τη συνεδρία, καμία γραφή, και ο κώδικας Firestore δεν κατεβαίνει καν
  (δυναμικό import).
- **Κανόνες** (`isValidDrawingLayerViews`): μόνο ο κάτοχος (`userId == auth.uid`, μέσω `isAuthenticated()` ⇒
  `signInIsLive()`, CHECK 3.96)· id δομικά `dlview_{uid}_{fileId}`· `list: false` (κανένα ερώτημα, κανένας δείκτης)·
  όρια **25 όψεις / 2000 κρυφά / 80 χαρακτήρες** — τα ΙΔΙΑ με το `DRAWING_LAYER_VIEWS_LIMITS`. Οι κανόνες δεν διατρέχουν
  χάρτη ⇒ το σχήμα κάθε όψης το φιλτράρει ο αμυντικός parser (`parseDrawingLayerViews`), ποτέ σφάλμα οθόνης.

**Γιατί όχι `UserSettingsRepository`**: ένα έγγραφο **ανά χρήστη** για όλα τα αρχεία του μεγαλώνει χωρίς όριο προς το
1 MiB του Firestore, και κάθε μάτι σε ένα αρχείο θα ξαναέγραφε (και θα ξανάστελνε σε κάθε συσκευή) την κατάσταση όλων των
άλλων. **Γιατί όχι συλλογή με ένα έγγραφο ανά όψη και query**: χρειάζεται δείκτη (CHECK 3.15/3.91), κανόνα `list` και
φέρνει δύο αναγνώσεις (τρέχουσα + όψεις) — ενώ η ερώτηση είναι πάντα «για ΑΥΤΟ το αρχείο, ΑΥΤΟΣ ο άνθρωπος»: ένα `get`.

## 7. Τι ΔΕΝ υποσχόμαστε (γραμμένο, όχι μαντεψιά)

- **`/Locked`**: το pdf.js 4.5 δεν το εκθέτει ⇒ ένα κλειδωμένο OCG κρύβεται κι αυτό (το Acrobat δεν το επιτρέπει).
- **Radio-button groups (`/RBGroups`)**: το pdf.js 4.5 δεν τα επιβάλλει στο `setVisibility` ⇒ δύο αμοιβαία αποκλειόμενα
  επίπεδα μπορούν να φανούν μαζί.
- **Ξεχωριστή κατάσταση εκτύπωσης/εξαγωγής** (Acrobat View/Print): δεν υπάρχει· η λήψη δίνει το πρωτότυπο αρχείο.
- **Πρώτο καρέ DXF**: δεν φράσσεται από το `ready` (μόνο το PDF). Η σκηνή κατεβαίνει από Storage και κατά κανόνα έρχεται
  μετά το έγγραφο όψεων — **όχι** εγγύηση.
- **Σαρωμένο PDF** (ADR-929 `raster`): δέντρο και μετρητές υπάρχουν, τονισμός όχι (δεν υπάρχουν διανύσματα σχεδίου).
- **Κείμενα PDF**: δεν συμμετέχουν στην «Επιλογή από το σχέδιο» (η μηχανή έλξεων τρέφεται με διαδρομές).
- **3D overlay του gallery** και **editor**: δεν ακολουθούν τα κρυφά επίπεδα του gallery (§9).

## 8. Αρχεία

- Καθαρά: `lib/drawing-layers/{drawing-layer-model, pdf-optional-content-layers, dxf-scene-layers, layer-visibility-state,
  drawing-layer-views-model}.ts`.
- Ανάγνωση PDF: `services/pdf/pdf-path-walker.ts` · `dxf-viewer/pdf-background/services/pdf-vector-content.ts` ·
  `components/file-manager/pdf-canvas-config.ts`.
- Gallery: `floorplan-pdf-page-source.ts` · `useFloorplanPdfLoader.ts` · `useFloorplanPdfDetail.ts` ·
  `floorplan-pdf-snap-geometry.ts` · `useFloorplanSnapSource.ts` · `floorplan-scene-render.ts` ·
  `useFloorplanCanvasRender.ts` · `floorplan-layer-highlight.ts` · `measure-snap-bridge.ts` (`useNearestEntityPicker`) ·
  `useFloorplanLayers.ts` · `useFloorplanLayerPick.ts` · `FloorplanLayersPanel.tsx` (+ `FloorplanLayersDock`) ·
  `FloorplanLayerTree.tsx` · `FloorplanLayerViews.tsx` · `FloorplanGalleryToolbar.tsx` · `FloorplanGallery.tsx` ·
  `overlay-renderer/colors.ts` (`OVERLAY_LAYER_HIGHLIGHT`).
- Μνήμη: `services/drawing-layer-views/drawing-layer-views-transport.ts` · `hooks/drawing-layers/useDrawingLayerViews.ts` ·
  `enterprise-id-*` · `config/firestore-collections.ts` · `services/firestore/tenant-config.ts` · `firestore.rules` ·
  `tests/firestore-rules/suites/drawing-layer-views.rules.test.ts` (+ harness, manifest).
- Editor (κοινός πυρήνας): `dxf-viewer/stores/LayerStore.ts` · `dxf-viewer/types/layer-state.ts`.
- i18n: `files-media.json` (el + en) `floorplan.layers.*` — πληθυντικοί ICU (CHECK 3.115).

## 9. Εκτός εμβέλειας (προτάσεις, μόνο με έγκριση)

- Εισαγωγή PDF στον editor με τα OCG ως DXF layers (AutoCAD «Use PDF layers», ADR-941 Φ1.1) — ο walker κουβαλά ήδη `oc`.
- Ο editor να υιοθετήσει τις όψεις του gallery.
- Το 3D overlay του gallery να σέβεται τα κρυφά layers.

## 10. Επαλήθευση (εκκρεμεί — με έγκριση Giorgio)

Στοχευμένα jest: walker (εμφωλευμένο / OCMD) · `paintedMarkChains` · ευθυγράμμιση κειμένων · μοντέλο · κοινός πυρήνας ·
`dxf-scene-layers` · φίλτρο έλξεων · επαναφορά `LayerStore` · `floorplan-scene-render-layers`. Σουίτα κανόνων
`drawing-layer-views`. Ζωντανά στο `/dossiers/pdos_b91cff5b…`: κρύψιμο `Pinakas-Syntetagmenon` ⇒ φεύγει από βάση και
λεπτομέρεια, καμία έλξη πάνω του· reload ⇒ μένει κρυφό· DXF του ίδιου φακέλου ⇒ ίδιος πίνακας.

## Changelog

| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-12-01 | Δημιουργία (Opus 5.5, εγκεκριμένο σχέδιο Giorgio): μέτρηση pdf.js 4.5.136, έρευνα, SSoT audit, αποφάσεις Δ1–Δ12, μνήμη ανά (χρήστη, αρχείο), «τι δεν υποσχόμαστε». Υλοποίηση γραμμένη· tests/ζωντανός έλεγχος εκκρεμούν. Μαζί: διόρθωση μπαγιάτικου σχολίου `DxfScene.layersById` («keyed by layer name» → κλειδώνεται με το id) και αποδέσμευση λεπτομέρειας PDF **μετά** το commit της αντικαταστάτριας (`useFloorplanPdfDetail`). |
