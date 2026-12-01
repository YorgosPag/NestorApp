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
- **Δ13 — Μία ταυτότητα επιπέδου, κανονικοποιημένη στη φόρτωση** (2026-12-01, διόρθωση DXF). Οι πηγές του gallery
  είναι κυρίως `DxfSceneData` (server `processed.json` · ανάλυση του ωμού `.dxf` στον browser — τα αρχεία φακέλου στο
  `files_personal` δεν έχουν καν `processedData`): `layers` **κατά όνομα**, οντότητες με `layerId: lyr_<uuid>`. Η
  αντίστροφη του `toDxfSceneData`, **`fromDxfSceneData`** (`services/floorplans/dxf-scene-data-binding.ts` — χωριστά από την προβολή, ώστε η προεπισκόπηση DXF να μην κουβαλά τη μετανάστευση· CHECK 3.34 G),
  ξανακλειδώνει τα layers με το **δικό τους id** (πλήρες `SceneLayer` μέσω `migrateSceneLayerV1ToV2` — frozen,
  linetype, lineweight επιβιώνουν), και δένει κάθε οντότητα σε υπαρκτό layer με τον ΕΝΑ κανόνα `matchLayerEntry`
  (id ⇒ όνομα ⇒ «0»). Μετά από εκεί renderer, μετρητής, έλξεις και επιλογή ρωτούν **μόνο** `layerId` — καμία εφεδρεία
  κατά όνομα στους καταναλωτές, κανένα άγγιγμα στον κριτή `dxf-entity-layer-skip.ts` (Revit/AutoCAD: η ταυτότητα
  είναι σταθερό handle, η μετάφραση γίνεται μία φορά στο import).
- **Δ14 — Το κάδρο του θεατή = το ΜΕΛΑΝΙ, με τον ΙΔΙΟ κριτή με την εικόνα δημοσίευσης** (2026-12-01). Μετρημένο: το
  τοπογραφικό `file_c34cfa74…` έχει 12 LINE μηδενικού μήκους στο (0,0) ⇒ το `computeSceneBounds` άπλωνε το πλαίσιο 0…17.178
  και το σχέδιο ήταν σημάδι στη δεξιά άκρη· η κάτοψη έχει 11 ισοϋψείς σε OFF+FROZEN ⇒ κενό ~32 m. Το `currentBounds` του
  gallery βγαίνει πλέον από το **`floorplanViewBoundsOf`** (`components/shared/files/media/floorplan-view-framing.ts`), που
  ρωτά τον κριτή `publishFramingOf` (ADR-922 §3.6: ορατό layer · μη μηδενικό μέγεθος · απομονωμένα ελάχιστα έξω, με
  καταγραφή). **Μία ρητή διαφορά από τον server**: ο θεατής ζωγραφίζει τα πάντα (μηχανή του editor), άρα όπου ο κριτής
  μελανιού δεν απαντά — είδος που ο server δεν βάφει (hatch · block · …) ή κείμενο χωρίς φορτωμένη όψη (ο browser δεν
  φορτώνει τις όψεις CAD όπως ο server) — το κουτί είναι το **Zoom Extents του editor** (`getEntityBounds`,
  `dxf-viewer/systems/zoom/utils/bounds-entity.ts`) μέσω της προαιρετικής `fallbackBoxOf`· ο server δεν την περνά και δεν
  αλλάζει. XLINE/RAY μένουν εκτός (AutoCAD). Η κατάσταση layers είναι του **εγγράφου**, ποτέ η «Απόκρυψη» του ανθρώπου
  (Autodesk Viewer: το κρύψιμο δεν μετακινεί την προβολή). Τίποτα μελάνι ⇒ τα γεωμετρικά όρια. Μνήμη ανά σκηνή (WeakMap)
  ⇒ καμβάς · επικαλύψεις · κλικ · μέτρηση · πίνακας μοιράζονται **μία** τιμή. Το ψιλό alias `computeActualBounds`
  διαγράφηκε (ο μόνος λόγος ύπαρξής του ήταν αυτή η εισαγωγή).
- **Δ15 — Το μάτι σβήνει τον τονισμό της γραμμής του** (2026-12-01). Ο τονισμός hover δείχνει το layer **και κρυφό**
  (Revit «Highlight in view»), και ο δείκτης μένει πάνω στη γραμμή μετά το κλικ ⇒ ένα layer που μόλις κρύφτηκε συνέχιζε
  να ζωγραφίζεται πορτοκαλί (`#ff6600`), σαν να μην κρύφτηκε — μέχρι να φύγει ο δείκτης από τον πίνακα ή reload. Το κλικ
  στο μάτι κάνει `setHoveredKey(null)`· ο τονισμός ξανανάβει μόνο όταν ο δείκτης ξαναμπεί σε γραμμή (`mouseenter`).
  Ο τονισμός των κρυφών με hover **μένει** όπως ήταν. Πληκτρολόγιο (Space) και «Επιλογή από το σχέδιο» αμετάβλητα.
- **Δ16 — Η «Description» του AutoCAD στον πίνακα, ποτέ μετονομασία στον θεατή** (2026-12-01). Οι θεατές (Autodesk Viewer,
  DWG TrueView, Navisworks Freedom) δεν μετονομάζουν layers — το όνομα είναι δεδομένο του αρχείου, η μετονομασία ζει στον
  editor (`LayerOperationsService`). Το AutoCAD/TrueView όμως **δείχνει** τη στήλη Description. Ο ΕΝΑΣ αναγνώστης
  `autocadLayerDescriptionOf` (`dxf-viewer/utils/dxf-layer-description.ts`: XDATA `AcAecLayerStandard`, 2ο `1000`, όπως το
  ezdxf) τρέφει και τους δύο parsers (`parseLayerColors` της εισαγωγής ⇒ `registerDxfLayer` / layer «0» · `parseLayerTable`
  ως εφεδρεία μετά το `NestorLayerMeta`). Η περιγραφή ταξιδεύει μέσα στο `SceneLayer.description` (το projection κρατά
  ολόκληρο το layer) ⇒ `DrawingLayerNode.description` ⇒ δεύτερη αχνή γραμμή + **αναζήτηση** και στην περιγραφή. Κενή
  περιγραφή = καμία. Μετρημένο: τα τοπικά DXF του έργου έχουν **0** περιγραφές (τοπογραφικό: 13 XDATA, όλα κενά· και
  στα 24 DXF του φακέλου έργου μόνο τα Α-3/Α-5/Α-6 έχουν `AcAecLayerStandard`, 54 θέσεις το καθένα, **όλες κενές**). Ήδη
  επεξεργασμένα αρχεία (`processed.json`) τη δείχνουν μόνο μετά από νέα επεξεργασία/εισαγωγή. **Εξαγωγή**: το
  `emitLayerDescriptionXData` (`dxf-layer-table-writer.ts`) γράφει την περιγραφή και ως `NestorLayerMeta` (δικός μας
  round-trip) **και** ως `AcAecLayerStandard` (`1000 ""` · `1000 <περιγραφή>`) ⇒ τη βλέπει το AutoCAD/TrueView. Το AppID
  μπαίνει στο `LAYER_XDATA_APPS` ⇒ δηλώνεται αυτόματα στο `EXPORT_APPID_NAMES` (χωρίς APPID το AutoCAD απορρίπτει τον
  πίνακα)· η σταθερά είναι ΜΙΑ, του αναγνώστη (`AUTOCAD_LAYER_DESCRIPTION_APP`).
- **Δ17 — Μικρογραφία DXF στη λίστα αρχείων = η εικόνα δημοσίευσης του server** (2026-12-01, έγκριση Giorgio). Google
  Drive / Dropbox / Autodesk Docs: η μικρογραφία σχεδίου είναι **παράγωγο του server**, ποτέ απόδοση του πρωτοτύπου ανά
  γραμμή. Το παράγωγο υπάρχει ήδη (ADR-922 `publishRaster`, `….dxf.publish.png`) και το έδειχναν μόνο η φόρμα/κάρτες
  (`dossierMediaView`)· η λίστα (`FileThumbnail`) έπεφτε στο εικονίδιο, γιατί το DXF της φόρμας δεν ανοίγει ποτέ στον
  editor ⇒ χωρίς `.thumbnail.png`/`thumbnailUrl`. Νέο καθαρό `publishRasterThumbnailSubjectOf`
  (`components/shared/files/publish-raster-thumbnail.ts`) = ο ΕΝΑΣ μετασχηματισμός «εγγραφή ⇒ PNG δημοσίευσης ως subject»
  (χωρίς `downloadUrl` ⇒ φρουρούμενος proxy · μετρημένες διαστάσεις ⇒ `?w=` του server)· το `dossierMediaView` τον καλεί
  αντί για δική του αντιγραφή. `FileThumbnail`: DXF με `ready` ⇒ αυτό, με `contain` (κομμένη άκρη σχεδίου = πληροφορία που
  λείπει)· αλλιώς η κλίμακα πηγών ως είχε (`thumbnailUrl` ⇒ εικονίδιο). **Το PDF μένει** στη σελίδα 1 του pdf.js (εκτός
  εντολής). ⚠️ Ανοιχτό: η σελίδα του φακέλου **δεν** ζητά εικόνα δημοσίευσης για νέο DXF (`usePublishRasterRequests` ζει μόνο
  στη φόρμα και στα εξώφυλλα της λίστας φακέλων) ⇒ DXF που ανεβαίνει εκεί δείχνει εικονίδιο μέχρι να ζητηθεί αλλού.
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
  drawing-layer-views-model}.ts` · `services/floorplans/dxf-scene-data-binding.ts` (`fromDxfSceneData`, Δ13) · `dxf-scene-data-projection.ts` (`toDxfSceneData`).
- Κάδρο (Δ14): `components/shared/files/media/floorplan-view-framing.ts` · `services/dxf-raster/publish-ink-bounds.ts`
  (`fallbackBoxOf`) · `floorplan-dxf-renderer.ts` (χωρίς `computeActualBounds`) · μητρώο CHECK 3.62: `bounds-entity`.
- Ανάγνωση PDF: `services/pdf/pdf-path-walker.ts` · `dxf-viewer/pdf-background/services/pdf-vector-content.ts` ·
  `components/file-manager/pdf-canvas-config.ts`.
- Gallery: `floorplan-pdf-page-source.ts` · `useFloorplanPdfLoader.ts` · `useFloorplanPdfDetail.ts` ·
  `floorplan-pdf-snap-geometry.ts` · `useFloorplanSnapSource.ts` · `floorplan-scene-render.ts` ·
  `useFloorplanCanvasRender.ts` · `floorplan-layer-highlight.ts` · `measure-snap-bridge.ts` (`useNearestEntityPicker`) ·
  `useFloorplanLayers.ts` · `useFloorplanLayerPick.ts` · `FloorplanLayersPanel.tsx` (+ `FloorplanLayersDock`) ·
  `FloorplanLayerTree.tsx` · `FloorplanLayerViews.tsx` · `FloorplanGalleryToolbar.tsx` · `FloorplanGallery.tsx` ·
  `overlay-renderer/colors.ts` (`OVERLAY_LAYER_HIGHLIGHT`).
- Μικρογραφία λίστας (Δ17): `components/shared/files/publish-raster-thumbnail.ts` · `FileThumbnail.tsx` ·
  `listings/media-thumbnail/listing-media-subject.ts` (`dossierMediaView`).
- Περιγραφή layer (Δ16): `dxf-viewer/utils/dxf-layer-description.ts` (ανάγνωση) · `dxf-layer-table-writer.ts`
  (`emitLayerDescriptionXData`, εξαγωγή).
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
| 2026-12-01 | **Διόρθωση DXF (Δ13)** — στην παραγωγή όλα τα επίπεδα DXF έβγαιναν «κενό» και η απόκρυψη δεν έπιανε. Μετρημένη αιτία: το `toSceneModel` του gallery ξαναχτίζε το `layersById` με κλειδί το **όνομα** (`id: name`, μόνο χρώμα/ορατότητα) ενώ οι οντότητες έδειχναν `lyr_<uuid>` ⇒ `dxfLayerKeyOf` = `null` παντού και ο κριτής δεν έβρισκε layer. Νέο `fromDxfSceneData` (αντίστροφη του `toDxfSceneData`) · `getFloorplanSceneModel` (cache ανά σκηνή) · η πηγή έλξεων παίρνει τις **δεμένες** οντότητες · σχόλια `dxf-scene-layers.ts` / `dxf-types.ts` · μητρώο CHECK 3.62: `dxf-scene-migration` δηλωμένο με λόγο, `createSceneLayer` αφαιρέθηκε (κανείς απ' έξω δεν το ζητά πια). ⚠️ Το «μικροσκοπικό σχέδιο στη δεξιά άκρη» **δεν** αποδόθηκε ακόμη — το `f23bb14abd` δεν άγγιξε όρια/fit· ανοιχτό. Tests/ζωντανός έλεγχος: εκκρεμούν (N.(-2)). |
| 2026-12-01 | **Κάδρο = μελάνι (Δ14)** (έγκριση Giorgio) — λύνει το «μικροσκοπικό σχέδιο στη δεξιά άκρη». `floorplanViewBoundsOf` (νέο) ρωτά τον κριτή `publishFramingOf` με εφεδρεία το Zoom Extents του editor· ο κριτής απέκτησε την προαιρετική `fallbackBoxOf`, που ρωτιέται και όταν το μελάνι βγει **χωρίς έκταση** (κείμενο χωρίς γλύφους — βρέθηκε από το test, αλλιώς η πινακίδα θα κοβόταν). Ο server δεν την περνά ⇒ αμετάβλητος. Διαγραφή `computeActualBounds` (κανένας άλλος καταναλωτής). Μητρώο CHECK 3.62: `bounds-entity` (`getEntityBounds` · `BoundsEntity`) δηλωμένο με λόγο. Προβολή Functions ξαναπαράχθηκε (`functions/src/generated/services/dxf-raster/publish-ink-bounds.ts`). jest: `floorplan-view-framing` 6/6 (νέο) · `publish-ink-bounds` 10/10 (+1) · `floorplan-dxf-renderer-empty` + `floorplan-monochrome` 5/5 · `dxf-preview-source` 9/9· μεταλλάξεις 4/4 κόκκινες (χωρίς εφεδρεία · `computeSceneBounds` · κενό μελάνι χωρίς εφεδρεία · χωρίς μνήμη). Πύλες (3.62 κ.ά.)/tsc **δεν έτρεξαν**· ζωντανός έλεγχος εκκρεμεί. Uncommitted. |
| 2026-12-01 | **Μάτι ⇒ σβήνει ο τονισμός (Δ15)** (έγκριση Giorgio) — το «κρυμμένο `ISO_ON_OFF` φαίνεται ακόμη πορτοκαλί» δεν ήταν σφάλμα ορατότητας (η απόκρυψη πέφτει στην κατάσταση εγγράφου, OFF+FROZEN, σωστά), αλλά ο τονισμός hover που έμενε ενεργός με τον δείκτη πάνω στη γραμμή. `FloorplanLayerTree.tsx` `onEye` ⇒ `model.setHoveredKey(null)`. ✅ Ζωντανός έλεγχος (local, κάτοψη 3/3 του `/dossiers/pdos_b91cff5b…`): «Εμφάνιση όλων» ⇒ «Ορατά 12 από 12», ισοϋψείς ορατές · μάτι `ISO_ON_OFF` με τον δείκτη ακόμη στη γραμμή ⇒ ισοϋψείς εξαφανίζονται, καμία πορτοκαλί, «Ορατά 11 από 12», «Κατάσταση εγγράφου» · έξοδος και επανείσοδος του δείκτη ⇒ ο τονισμός του κρυφού layer ξανανάβει πορτοκαλί (σχεδιασμένο). jest: δεν έτρεξε (N.(-2)). Ανοιχτό, άγνωστη αιτία: ο μετρητής έγραψε «… από 13» και μετά «… από 12» στην ίδια συνεδρία. |
| 2026-12-01 | **Περιγραφή layer (Δ16)** (έγκριση Giorgio, «αν το κάνουν οι μεγάλοι» — AutoCAD/TrueView Description). Νέο `dxf-layer-description.ts` · `dxf-table-parsers.ts` · `dxf-parser-types.ts` (`LayerColorEntry.description`) · `dxf-layer-registration.ts` · `dxf-scene-builder.ts` (layer «0») · `dxf-layer-table-parser.ts` · `drawing-layer-model.ts` (πεδίο + αναζήτηση) · `dxf-scene-layers.ts` · `FloorplanLayerTree.tsx`. Μετονομασία στον θεατή **απορρίφθηκε** (καμία στους θεατές· ζει στον editor). jest (έγκριση Giorgio): νέο `dxf-layer-description.test.ts` 7/7 (αναγνώστης · `parseLayerColors` · `parseLayerTable` προτεραιότητα · builder ⇒ `dxfLayerTree` ⇒ αναζήτηση «ισοϋψεις» · layer «0» · κενό ⇒ χωρίς πεδίο) + 6 υπάρχουσες σουίτες layers — σύνολο 77/77· μετάλλαξη (λάθος θέση `1000`) ⇒ 4/7 κόκκινα. tsc/πύλες: δεν έτρεξαν (N.17). Ζωντανός έλεγχος: όχι — κανένα διαθέσιμο αρχείο με περιγραφές. |
| 2026-12-01 | **Δ16 ζωντανά + εξαγωγή** (έγκριση Giorgio, «ναι και στα δύο»). ✅ Ζωντανός έλεγχος (local, `/dossiers/pdos_b91cff5b…`): σάρωση των 24 DXF του φακέλου έργου ⇒ καμία μη κενή περιγραφή· ανέβηκε αντίγραφο του τοπογραφικού (scratchpad, UTF-8, AC1021) με 3 περιγραφές ως «Τοπογραφικό Διάγραμμα» ⇒ ο πίνακας «Επίπεδα» δείχνει τη δεύτερη γραμμή στα ΚΑΝΑΒΟΣ / ΟΙΚΟΠΕΔΑ / # ΟΙΚΟΠΕΔΑ · αναζήτηση «ισοϋψεις» (χωρίς τόνο) ⇒ μόνο ΚΑΝΑΒΟΣ · το αρχείο δοκιμής στον Κάδο (όχι οριστική διαγραφή). **Εξαγωγή**: `dxf-layer-table-writer.ts` — νέο `emitLayerDescriptionXData` (γράφει `NestorLayerMeta` **και** `AcAecLayerStandard`), `LAYER_XDATA_APPS.autocadDescription` ⇒ APPID αυτόματα· η `emitLayerXData` μίκρυνε αντί να μεγαλώσει. jest: +3 στο `dxf-layer-description.test.ts` (μορφή AutoCAD · round-trip + APPID · χωρίς περιγραφή ⇒ τίποτα) — **δεν έτρεξαν** (N.(-2), αναμένουν έγκριση). tsc/πύλες: όχι (N.17). |
| 2026-12-01 | **Μικρογραφίες DXF στη λίστα (Δ17)** (έγκριση Giorgio). SSoT audit: υπήρχε ήδη το παράγωγο (`publishRaster`, ADR-922) και ο μετασχηματισμός του μέσα στο `dossierMediaView` ⇒ εξαγωγή στο νέο `publish-raster-thumbnail.ts`, κλήση από `dossierMediaView` (`listing-media-subject.ts`) **και** `FileThumbnail.tsx`. ✅ Ζωντανά (local, `/dossiers/pdos_b91cff5b…`, Προβολή Λίστας): τα 2 DXF φορτώνουν `….dxf.publish.png?w=320` (`complete`, `naturalWidth > 0`) και δείχνουν το σχέδιο ολόκληρο· το PDF αμετάβλητο. jest/tsc/πύλες: **δεν έτρεξαν** (N.(-2) · N.17). Ανοιχτό: αίτηση εικόνας δημοσίευσης από τη σελίδα του φακέλου (Δ17). |
| 2026-12-01 | **Εύρημα pre-commit (CHECK 3.34 G)** — το `fromDxfSceneData` ζούσε στο `dxf-scene-data-projection.ts` και έφερνε τη μετανάστευση layers (+ κατάλογο τύπων γραμμής) στη στατική κλειστότητα **κάθε** προεπισκόπησης DXF (`DxfPreview` → `floorplan-scene-bytes`), άρα και στις διαδρομές quotes/RFQ. Θεραπεία = κόψιμο της εισαγωγής, όχι επανασφράγιση: νέο `dxf-scene-data-binding.ts` με την αντίστροφη· η προβολή κρατά μόνο το `toDxfSceneData` (+ `DEFAULT_LAYER_NAME`, ένας κανόνας «0»). Μετρημένο με στατικό walk: quotes ⇒ `dxf-scene-migration` **καμία διαδρομή**. |
