# ADR-922 — Η εικόνα δημοσίευσης ενός DXF (DXF → PNG για την αγγελία)

| | |
|---|---|
| **Status** | 🟡 **ΥΛΟΠΟΙΗΜΕΝΟ σε κώδικα — uncommitted (2026-10-24)** · jest: δες §8 · **όχι** σε browser · **χρειάζεται deploy κανόνων Firestore** |
| **Date** | 2026-10-24 |
| **Category** | Files / Listings / Owner property dossier / DXF |
| **Canonical Location** | `src/services/floorplans/dxf-publish-raster.ts` (κριτής) · `src/services/floorplans/dxf-publish-raster.service.ts` (γραφέας) · `src/services/dxf-raster/dxf-publish-rasterizer.ts` (απόδοση) |
| **Author** | Γιώργος Παγώνης + Claude Code (Anthropic AI) |
| **Σχετικά** | ADR-866 (φάκελος ιδιώτη, Φ1.3 δημοσίευση) · ADR-841 Α17.7.1 («τα DXF δεν μπαίνουν σε `<img>`») · ADR-033 (αγωγός κάτοψης, ο ΕΝΑΣ parser) · ADR-312 Φ3 (μικρογραφία DXF) · ADR-899 §2.2 (μητρώο συνοδευτικών) · ADR-899 §3.7 (μετρημένα πεδία) · ADR-895 Α2 (κάδος από την εγγραφή) · ADR-920 (τοπογραφικό ως έδαφος) |

---

## 1. Πρόβλημα

Στιγμιότυπο 2026-10-24 (`/offers/new`): ο ιδιώτης ανέβασε **τοπογραφικό σε DXF** στη φόρμα αγγελίας. Η γραμμή
έγραφε *«Δεν δημοσιεύεται σε αυτή τη μορφή — μένει στον φάκελό σου»* και ο μετρητής έμενε *«Δημοσιεύονται 0 από 24»*.

Η μετατροπή DXF → PNG **υπήρχε ήδη**, αλλά δεν έφτανε ποτέ στον ιδιώτη. Μετρημένο στον κώδικα:

| Κρίκος | Κατάσταση |
|---|---|
| `onDxfProcessedFinalize` (Cloud Function) | ❌ μόνο `companies/…` — ο φάκελος ζει σε `people/…` |
| ο trigger ξεκινά από `.processed.json` | ❌ το παράγει μόνο το `/api/floorplans/process`, που θέλει ικανότητα **εταιρείας** |
| `dxf-thumbnail-selfheal` | ❌ γράφει μόνο στη `FILES`, ποτέ στη `FILES_PERSONAL` |
| κριτής καταλληλότητας (`isDeliverableListingImage`) | ❌ δέχεται μόνο αποκωδικοποιήσιμες εικόνες |
| η υπάρχουσα μικρογραφία (1200×800, `#f8f9fa`, χρώματα επιπέδων) | ⚠️ ακόμη κι αν υπήρχε: σταθερό πλαίσιο, λευκό ACI 7 αόρατο σε λευκό χαρτί |

## 2. Έρευνα — πώς το κάνουν οι μεγάλοι

| Πηγή | Πρότυπο |
|---|---|
| **Autodesk Platform Services** (Model Derivative) | Ασύγχρονη «μετάφραση» μετά το ανέβασμα· **manifest** με κατάσταση `inprogress`/`success`/`failed` και σημαία `hasThumbnail` ανά παράγωγο |
| **Box** (Representations) | Ο πελάτης **ζητά** αναπαράσταση· `202 Accepted` αν δεν είναι έτοιμη — φτιάχνεται κατ' απαίτηση |
| **Google Drive** | Μικρογραφίες ασύγχρονα μετά το ανέβασμα· απουσιάζουν από την απάντηση της δημιουργίας |
| **Zillow · Idealista · Rightmove** | Η κάτοψη αγγελίας είναι **εικόνα**: μονόχρωμη γραμμή σε λευκό χαρτί, ποτέ το αρχείο CAD |
| **CAD plotting** (`monochrome.ctb`) | Στην εκτύπωση όλα τα χρώματα γίνονται μελάνι — το ACI 7 (λευκό στην οθόνη) τυπώνεται μαύρο |

⇒ **Παράγωγο με καταγεγραμμένη κατάσταση, φτιαγμένο από τον διακομιστή μόλις υπάρξει το πρωτότυπο, με δίχτυ ασφαλείας
κατ' απαίτηση** — και **μονόχρωμη απόδοση** για τον κόσμο.

## 3. Απόφαση

### 3.1 Ένα παράγωγο, ένα συνοδευτικό, μία κατάσταση

- **Συνοδευτικό** `dxfPublishRaster` (`{storagePath}.publish.png`, `beside-original`) στο μητρώο
  `lib/files/file-companion-objects` ⇒ το purge/ΓΚΠΔ το σβήνει μαζί με το DXF **χωρίς καμία επιπλέον γραμμή**.
  ⚠️ Χωριστό από τη `dxfRasterThumbnail`: εκείνη εξυπηρετεί κάρτες/PDF (1200×800)· αυτή το δημόσιο ράφι (ως 2560px).
- **Κατάσταση** `FileRecord.publishRaster` (manifest του παραγώγου):
  `{ status: 'ready', width, height, renderedAt }` | `{ status: 'failed', failure, failedAt }` · απόν ⇒ «δεν ζητήθηκε».
- 🔑 **Η διαδρομή του PNG ΔΕΝ αποθηκεύεται** — βγαίνει από το μητρώο (`dxfPublishRasterPathOf`), όπως το εξώφυλλο
  βίντεο (ADR-907 §10.8). Δείκτης στην εγγραφή θα ήταν δεύτερη αλήθεια για το ίδιο όνομα.
- 🔒 **Μόνο ο διακομιστής γράφει την κατάσταση**: `publishRaster` προστέθηκε στο `measuredKeys()` του `firestore.rules`
  (ίδια λίστα με το `imageDimensions`, ADR-899 §3.7) — για `files` **και** `files_personal`.

### 3.2 Ένας γραφέας, δύο είσοδοι (Box: «ζήτα ⇒ φτιάχνεται»)

`ensureDxfPublishRaster` (`dxf-publish-raster.service.ts`):
bytes (αποσυμπίεση gzip από την υπογραφή) → **`parseDxfScene`** (ο ΕΝΑΣ parser — εξήχθη από το `processDxf`, που
τον καλεί πλέον κι αυτό) → **`rasterizeDxfForPublication`** → PNG δίπλα στο DXF (ίδιος κάδος, ADR-895 Α2, **χωρίς**
download token) → `publishRaster` στη συλλογή `COLLECTIONS[FILE_COLLECTION[custody]]`.

| Είσοδος | Πότε |
|---|---|
| `POST /api/files/{fileId}/publish-raster` | ο πελάτης βλέπει DXF χωρίς έκβαση (`useDxfPublishRasterRequests`) — **αμέσως μετά το ανέβασμα**, χωρίς κλικ |
| `withDossierPublishRasters` (δημοσίευση) | δηλωμένο DXF χωρίς έκβαση — δίχτυ ασφαλείας (N.7.2 #4) |

- Η διαδρομή περνά από την **ίδια** αλυσίδα με τη λήψη (`withHeavyRateLimit(withFileCustodyAuth(…))` →
  `loadOwnedFileBytes`): κάτοχος → ορατότητα δοχείου / ρίζα Storage → bytes. Κάθε άρνηση = το ίδιο 404.
  Το `loadOwnedFileBytes` επιστρέφει πλέον και το κριμένο έγγραφο (`record`) — καμία δεύτερη ανάγνωση.
- **Ιδεμποτία**: καταγεγραμμένη έκβαση ⇒ καμία απόδοση. Ντετερμινιστικό όνομα + καθαρή απόδοση ⇒ ταυτόχρονες κλήσεις
  γράφουν τα ίδια bytes.
- ⚠️ **`failed` ΜΟΝΟ για τα bytes** (`unreadable` · `empty-drawing` · `render-failed`). Βλάβη αποθήκευσης/δικτύου
  **πετά** χωρίς καταγραφή — αλλιώς ένα σωστό σχέδιο θα «καταδικαζόταν» για πάντα.
- ⚠️ Το δίχτυ ασφαλείας **δεν** ρίχνει τη δημοσίευση: σε βλάβη υποδομής το αρχείο απλώς δεν φεύγει αυτή τη φορά.

### 3.3 Απόδοση για αγγελία (`dxf-publish-rasterizer.ts`)

Το **ίδιο** χωνί (`rasterizeDxfScene` → `serializeDxfSceneToSvg` → resvg), άλλες παράμετροι εκτύπωσης:

| | μικρογραφία | δημοσίευση |
|---|---|---|
| πλαίσιο | 1200×800 | αναλογίες σχεδίου, μακριά πλευρά **3000px**, όριο 4:1 |
| χρώμα | επιπέδων | **μονόχρωμο μελάνι** `#1f2328` |
| φόντο | `#f8f9fa` | **λευκό** |
| γραμμή | 1px | 2px |

🔒 **Τα κρυφά επίπεδα μένουν κρυφά**: η μονοχρωμία αφαιρεί μόνο το χρώμα, ποτέ την ορατότητα.

### 3.4 Ένας κριτής για φόρμα και βιτρίνα

`dossierMediaPublication` (`dossier-media-publication.ts`) απαντά **μαζί** «φεύγει;» · «ως τι;» · **«ποια bytes;»**:
- φωτογραφία/εικόνα κάτοψης ⇒ το ίδιο το αρχείο·
- **DXF ⇒ μόνο στην καρτέλα κάτοψης/τοπογραφικού, μόνο με `ready`, και το ράφι παραλαμβάνει το PNG** (`imagePath`)·
- ίδιοι φρουροί καταλληλότητας (κάτοχος · `ready` · ζωντανό) για κάθε αρχείο.

Η φόρμα δείχνει για DXF που δεν φεύγει ακόμη *«Ετοιμάζεται εικόνα…»* ή *«Δεν βγήκε εικόνα…»* — ποτέ το γενικό
«δεν δημοσιεύεται», που για DXF σε εξέλιξη θα ήταν ψέμα.

### 3.6 Το πλαίσιο είναι το ΜΕΛΑΝΙ, όχι το σχέδιο (2026-11-29, ADR-920 §14.13 Φ3 εύρημα 1)

**Πρόβλημα (ζωντανή δοκιμή, `ownp_d3a8e321-…`)**: λευκή εικόνα τοπογραφικού με το σχέδιο ως σημάδι στη γωνία, και
κάτοψη μετατοπισμένη με κενό αριστερά. Η υπόθεση του handoff («όρια από `$EXTMIN/$EXTMAX`») **διαψεύστηκε**: τα όρια
έβγαιναν από τις οντότητες (`calculateBoundsWithBlocks`), αλλά από **όλες** — ζωγραφίζονται ή όχι. Μετρημένο με τον
πραγματικό parser στα δύο DXF:

| σχέδιο | τι τράβηξε το πλαίσιο | πριν | μετά |
|---|---|---|---|
| τοπογραφικό | **13 γραμμές μηδενικού μήκους στο (0,0)** (layer `02`) — μέσα στο `$EXTMIN=(0,0)`, άρα το φίλτρο ADR-462 τις κρατά | σχέδιο ≈1,5% του πλάτους | πλήρες φύλλο, 3000×2118 |
| τοπογραφικό | **ένα τόξο ακτίνας ~1,2 km** (`ΑΣΦΑΛΤΟΣ`) μετρημένο ως **πλήρης κύκλος** | ~20% κενό πάνω/αριστερά | ακριβές |
| κάτοψη | 11 ισοϋψείς σε layer **OFF + FROZEN** (`ISO_ON_OFF`, `62=-9`, `70=1`) | κενό ~32 m αριστερά | 2847×3000, χωρίς κενό |

**Έρευνα**: το AutoCAD πάσχει το ίδιο (Zoom Extents → «κενό σχέδιο»· η Autodesk λέει «βρες και σβήσε το απομακρυσμένο
αντικείμενο») · οι βιβλιοθήκες απόδοσης (`ezdxf` bbox, `dxf` toSVG) μετρούν **μόνο** ό,τι έχει έγκυρο, σχεδιάσιμο πλαίσιο ·
καμία δημοσιευμένη μέθοδος αυτόματης απόρριψης ακραίων.

**Απόφαση**:
1. **Πλαίσιο = μελάνι** (`src/services/dxf-raster/publish-ink-bounds.ts`): μόνο είδη που ο σειριοποιητής **βάφει**
   (`line` · `polyline` · `circle` · `arc`), σε layer που **ζωγραφίζεται** (`isLayerRenderable`: ON **και** όχι FROZEN),
   με μη μηδενικό μέγεθος. Τα `text` **όχι** όσο ο rasterizer δεν έχει γραμματοσειρές (§5.1).
2. **Ένα βήμα πέρα από το AutoCAD, με διαφάνεια**: ορατό αλλά απομονωμένο μελάνι μένει έξω **μόνο** όταν είναι
   **και** ≤1% (`STRAY_MAX_SHARE`) **και** >3 διαγωνίους (`STRAY_MIN_DISTANCE_DIAGONALS`) από τον ανθεκτικό πυρήνα
   (ποσοστημόρια 2–98% των κέντρων). Το πλήθος καταγράφεται (`publishRaster.excludedOutliers`) και η φόρμα λέει
   «Στην εικόνα δεν μπήκαν N απομονωμένα στοιχεία» — ποτέ σιωπηλή περικοπή. Στα δύο σχέδια της δοκιμής: **0**.
3. **Ακριβή όρια τόξου** στο SSoT `src/lib/dxf-scene/scene-bounds.ts` (άκρα + διασχιζόμενοι άξονες) για τη σύμβαση DXF
   (CCW, χωρίς `counterclockwise`)· τόξο του viewer με σημαία κατεύθυνσης κρατά τον συντηρητικό κύκλο. Νέο
   `computeEntityBounds` (ίδιος περίπατος, μία οντότητα). ⚠️ Σφίγγει και τους άλλους τρεις καταναλωτές του SSoT
   (`floorplan-dxf-renderer` · `thumbnail-generator` · `section-scene-controller`): πιο σωστά όρια, ποτέ περικοπή.
4. **🔒 Τα FROZEN layers μένουν κρυφά**: το `monochromeLayers` ρωτούσε μόνο `visible === false` ⇒ layer FROZEN αλλά ON
   θα **έβγαινε στη δημόσια αγγελία**. Τώρα ρωτά τον ΕΝΑ κριτή `isLayerRenderable` (δηλωμένος στο
   `.dxf-viewer-public-api.json`, CHECK 3.62). Ο τύπος `DxfSceneLayer` απέκτησε το `frozen?` που ήδη μετέφερε.
5. **Έκδοση μεθόδου** (`DXF_PUBLISH_RASTER_METHOD = 2`, πεδίο `publishRaster.method`, απούσα = 1 — Autodesk APS manifest):
   έκβαση παλιότερης μεθόδου ⇒ `needsDxfPublishRaster` = `true` ⇒ φόρμα και δίχτυ ασφαλείας την ξαναζητούν **μόνα
   τους**, χωρίς ξανανέβασμα. Ως τότε η παλιά εικόνα μένει δημοσιεύσιμη· παλιό `failed` δείχνει «ετοιμάζεται». Ο
   γραφέας ρωτά τον **ίδιο** κριτή για την ιδεμποτία.
6. **«Τίποτα δεν αφήνει μελάνι» ⇒ `failed: empty-drawing`**, ακόμη κι αν ο σειριοποιητής «απέδωσε» αόρατα κείμενα.

### 3.7 Νέα εικόνα ⇒ η αγγελία την παραλαμβάνει (2026-11-29, ζωντανή επαλήθευση του §3.6)

**Το κενό (μετρημένο ζωντανά):** η φόρμα ξαναζήτησε την εικόνα με τη μέθοδο 2 και το PNG ξαναγράφτηκε σωστό, αλλά η
`/listing/<id>/floorplan` έδειχνε ακόμη το **λευκό** τοπογραφικό. Το ράφι της αγγελίας κρατά **καθαρισμένο αντίγραφο**
(content-addressed) από τη στιγμή της δημοσίευσης, και καμία πόρτα δεν ξαναπρόβαλλε όταν άλλαζε το PNG. Η «Αποθήκευση»
ήταν ανενεργή (καμία αλλαγή στη φόρμα). ⇒ Η υπόσχεση του §3.6.5 («ξαναζητείται μόνη της») ίσχυε μόνο για τον ιδιωτικό
φάκελο· **κάθε ήδη δημοσιευμένη αγγελία θα κρατούσε την παλιά εικόνα για πάντα**.

**Απόφαση (Ο-35, ADR-845 §7.17 — «κάθε πόρτα ξαναπροβάλλει»):** η `POST /api/files/{id}/publish-raster` ρωτά τον **ίδιο**
κριτή (`needsDxfPublishRaster`) **πριν** καλέσει τον γραφέα. Αν θα αποδώσει, μετά καλεί τον ΕΝΑ βοηθό
`refreshListingsAfterFileChanges([record])`, που βρίσκει την αγγελία από τον κάτοχο (ακίνητο εταιρείας · φάκελος
ιδιοκτήτη). Τρέχει awaited, δεν πετά ποτέ, και δεν κάνει αναδρομή: η επαναπροβολή περνά από το δίχτυ ασφαλείας, ξαναρωτά τον
κριτή και βρίσκει την έκβαση ήδη τρέχουσα. Δηλώθηκε στο `MATERIAL_DOORS` (CHECK 3.76 Κ5). Το `FileBytesRecord` απέκτησε
τα πεδία κατόχου (`entityType` · `entityId` · `companyId` · `userId`, ως `unknown`).

⚠️ **Ο γραφέας ΔΕΝ ξαναπροβάλλει ο ίδιος**: τον καλεί και το δίχτυ ασφαλείας **μέσα** σε επαναπροβολή, όπου μια
δεύτερη θα ήταν αναδρομή. Η ευθύνη ζει στην **πόρτα**, όπως σε κάθε άλλη πόρτα αρχείου.

**Ζωντανά επαληθευμένο:** μαρκάροντας την έκβαση του τοπογραφικού ως `method: 1` (δεδομένα ανάπτυξης) και ανοίγοντας τη
φόρμα: `POST …/publish-raster` → 200 · PNG 3000×2118 · `publication.at` ανανεώθηκε **χωρίς Αποθήκευση** · η δημόσια
σελίδα δείχνει πλήρες τοπογραφικό και κάτοψη χωρίς κενό.

Το δίχτυ κάτω από αυτή την πόρτα είναι το §3.8.

### 3.8 Η ταυτότητα του παραγώγου στο αποτύπωμα μέσων — ως ΣΥΝΤΑΓΗ, όχι ως πηγή (2026-11-29, πρώην §5.7)

**Το κενό:** το `PublicShelfSource` ενός DXF έχει την **ίδια** διαδρομή PNG πριν και μετά την επαναπόδοση ⇒ το αποτύπωμα
μέσων (ADR-845 §7.17 Α5) δεν βλέπει αλλαγή. 🔴 **Χειρότερο από όσο φαινόταν:** η βραδινή συμφιλίωση περνά από τον ίδιο
δρόμο με τον γραφέα (`currentOwnerListingProjection` → δίχτυ ασφαλείας `withDossierPublishRasters`), άρα **η ίδια**
ξαναποδίδει το PNG μιας παλιάς μεθόδου — και μετά λέει «συμφωνεί». Μετά το deploy, κάθε αγγελία παραγωγής με εικόνα
`method 1` θα κρατούσε την παλιά εικόνα για πάντα, αν κανείς δεν άνοιγε τη φόρμα.

**Έρευνα — ο διαχωρισμός των μεγάλων:** το Bazel χωρίζει το *input digest* («τι μπαίνει») από το *action key* («με
ποιο εργαλείο/έκδοση ψήνεται»)· το Autodesk APS κρατά την έκδοση της μετάφρασης στο manifest του παραγώγου, χωριστά από το
μοντέλο. Ένα παράγωγο που ξαναβγαίνει επειδή άλλαξε η **μηχανή** είναι αλλαγή του δεύτερου — άρα στο αποτύπωμά μας είναι
**συνταγή** (ADR-920 §14.9 Γ), όχι **πηγή**. Ως πηγή θα έκανε κάθε αγγελία με DXF `stale` ⇒ ψευδές «ΠΟΡΤΑ ΠΟΥ ΞΕΦΥΓΕ»
(το περιστατικό της 2026-11-29 στο σχόλιο του `MEDIA_FINGERPRINT_VERSION`).

**Απόφαση (εγκρίθηκε από τον Giorgio):**
1. **Ταυτότητα από το περιεχόμενο** (content-addressed): ο γραφέας γράφει `publishRaster.contentHash` = sha256 των bytes
   του PNG (τα έχει ήδη στη μνήμη). Ίδια pixels ⇒ ίδια ταυτότητα ⇒ **καμία** άσκοπη επαναπροβολή. Ο ΕΝΑΣ βοηθός
   `dxfPublishRasterRevisionOf` δίνει `dxf-publish-raster:sha256:<hash>`, ή —σε εγγραφές πριν από το §3.8— 
   `dxf-publish-raster:m<method>@<renderedAt>`. Μόνο όταν η εικόνα είναι έτοιμη (ίδιος φρουρός με τη διαδρομή).
2. **Γενικό κανάλι, όχι εξαίρεση για το DXF:** `PublicShelfSource.bakeInputs?: readonly string[]` — *«είσοδοι
   ψησίματος»*, με συμβόλαιο: πηγαίνουν **μόνο** στο hash των συνταγών (`listingShelfRecipesOf` τα προσθέτει ως χωριστά
   στοιχεία, η συνταγή του ραφιού μένει η ίδια συμβολοσειρά) και **ποτέ** στο hash των πηγών (`mediaFingerprintInput` τα
   αφαιρεί — η **μία** εξαίρεση στο «ολόκληρη η έξοδος του επιλογέα»· κάθε άλλο νέο πεδίο μπαίνει στις πηγές αυτόματα).
   ⛔ Ό,τι **δηλώνει** ο άνθρωπος (εστίαση, λεζάντα, βορράς) δεν μπαίνει ποτέ εκεί — η απόκλισή του **είναι** πόρτα που ξέφυγε.
3. Ο επιλογέας του φακέλου βγάζει διαδρομή **και** ταυτότητα από την **ίδια** κρίση (`dxfPublishImageOf`: και τα δύο ή
   τίποτα). Η φωτογραφία δεν παίρνει πεδίο ⇒ οι συνταγές της μένουν ίδιες.

**Αποτέλεσμα:** νέο PNG ⇒ υλικό `current` · συνταγή `outdated` ⇒ επαναπροβολή **με ρυθμό** (`recipeBackfillWindow`),
καταγεγραμμένη ως πληροφορία. Στο deploy: κάθε αγγελία με DXF βγαίνει `outdated` μία φορά (το σωστό — χρειάζεται
ξαναψήσιμο)· η συμφιλίωση ξαναποδίδει με το δίχτυ ασφαλείας, βλέπει τη νέα ταυτότητα, ξαναπροβάλλει. Η έκδοση του
αποτυπώματος μένει `v3` — η μορφή των πηγών **δεν** άλλαξε (άγκυρα Μ3).
Κανόνες: καμία αλλαγή — όλο το `publishRaster` είναι ήδη μόνο του διακομιστή (`measuredKeys()`).

### 3.9 Όριο αποδόσεων στη βραδινή κρίση (2026-11-29)

**Το κενό:** ο κριτής της συμφιλίωσης (`judgeOwnerListings` → `currentOwnerListingProjection`) περνά από το δίχτυ
ασφαλείας, που αποδίδει **σειριακά** κάθε δηλωμένο DXF παλιάς μεθόδου. Μετά από αλλαγή μεθόδου (ή στο deploy του §3.6)
αυτό αφορά **όλα** τα DXF την ίδια νύχτα — βαριά CPU μέσα σε cron. Πόσες αγγελίες παραγωγής αφορά: **δεν μετρήθηκε**.

**Απόφαση (ουρά με ρυθμό, όπως οι μετατροπές των μεγάλων):** `LISTING_DERIVATIVE_RENDERS_PER_RUN` (10, δίπλα στο
`LISTING_RECIPE_BACKFILL_PER_RUN` στο `listing-recipe-backfill`) + `createDerivativeRenderBudget` — **ένα** όριο ανά
πέρασμα, μοιρασμένο σε όλες τις αγγελίες ιδιοκτήτη, που περνά `currentOwnerListingProjection` → `readPublicationInputs` →
`withDossierPublishRasters`. Πέρα από το όριο ο κριτής κρίνει **χωρίς** απόδοση: η αγγελία βγαίνει `recipe: outdated`
(§3.8) και η απόδοση γίνεται στην επαναπροβολή, που έχει ήδη τον δικό της ρυθμό. Ανά πέρασμα: ≤ 10 αποδόσεις στην κρίση +
το παράθυρο των 25 επαναπροβολών. Ο **γραφέας** δεν παίρνει ποτέ όριο (γράφει ό,τι βλέπει ο κόσμος). Καταγραφή
`taken`/`deferred` στο τέλος της κρίσης.

📏 **Μετρημένο 2026-11-29** (Firestore `pagonis-87766` μέσω MCP — ο ένας χρήστης της προ-παραγωγής): `files_personal` έχει
**5** DXF — 4 ενεργά, 1 αρχειοθετημένο. Από τα ενεργά, **2** έχουν εικόνα `method 1` (φάκελος `pdos_f16d8eba…`) και **2**
`method 2` (φάκελος `pdos_b91cff5b…`, χωρίς `contentHash` — γράφτηκαν πριν από το §3.8). `owner_properties`: 16 ·
`public_listings`: 24. ⇒ Το κύμα του deploy είναι **≤ 2** αποδόσεις — πολύ κάτω από το 10. Ο **χρόνος** μιας απόδοσης δεν
μετρήθηκε (τα DXF είναι από 0,7 KB ως 3,8 MB).

⚠️ **Όρια που μένουν:** (α) το 10 είναι αρχική τιμή· για τα σημερινά δεδομένα επαρκεί με μεγάλη απόσταση, αλλά με
περισσότερους χρήστες πρέπει να ξαναμετρηθεί μαζί με τον χρόνο απόδοσης· (β) το όριο ξοδεύεται με τη σειρά σάρωσης — αν ≥10
δηλωμένα DXF αποτυγχάνουν **μόνιμα για λόγο υποδομής** (όχι bytes: αυτά γράφονται `failed` και δεν ξαναζητούνται), θα
κρατούν τις θέσεις κάθε βράδυ. Οι αγγελίες τους μένουν σωστές στο υλικό, με την προηγούμενη εικόνα.

## 4. Τι ΔΕΝ άλλαξε

- Ο εταιρικός αγωγός (`/api/floorplans/process`, `onDxfProcessedFinalize`, μικρογραφία 1200×800) — ανέγγιχτος.
- Το `isDeliverableListingImage` — το DXF δεν έγινε «εικόνα»· έγινε αρχείο **με** εικόνα.
- Τα αντίγραφα `functions/src/shared/*` του rasterizer — καμία αλλαγή, άρα κανένα deploy Functions.

## 5. Ανοιχτά

1. **Κείμενα DXF**: ο rasterizer τρέχει χωρίς γραμματοσειρές (`loadSystemFonts: false`) ⇒ τα `TEXT` δεν αποδίδονται
   (ίδιο όριο με τη μικρογραφία). Λύση: ενσωματωμένη γραμματοσειρά με ελληνικά. ⚠️ Οι ελεύθερες γραμματοσειρές
   (Noto, DejaVu) είναι συνήθως **OFL**, που **δεν** είναι στη λίστα N.5 (MIT/Apache/BSD) ⇒ **απόφαση Giorgio**.
2. **2η φάση — SVG**: εκτός από PNG, καθαρισμένο SVG για απεριόριστο zoom στη σελίδα κάτοψης της αγγελίας.
3. **Αλλαγή bytes στην ΙΔΙΑ διαδρομή**: η έκβαση δεν ξέρει από ποιο generation του DXF βγήκε. ✔️ Επαληθεύτηκε
   2026-11-29: το `versions/promote` **δεν** είναι τέτοια περίπτωση — γεννά **νέο** αρχείο με **νέα** διαδρομή
   (`version-promotion.ts` → `buildPendingFileRecordData` + `copyPublicFile`) χωρίς `publishRaster` ⇒ αποδίδεται από την
   αρχή. Μένει μόνο ότι το `storage.rules` (`people/…/files/{fileName}`) επιτρέπει `write` στον κάτοχο, άρα και
   **αντικατάσταση** από πελάτη· καμία ροή της εφαρμογής που να το κάνει **δεν βρέθηκε** (δεν ελέγχθηκε εξαντλητικά).
4. **Μικρογραφία (ADR-312)**: το ίδιο κενό FROZEN και το ίδιο πλαίσιο «όλων των οντοτήτων» ισχύουν και για τη
   μικρογραφία 1200×800 (ιδιωτική εικόνα). Εκτός εμβέλειας της §3.6 (κατοπτρικό ζεύγος Functions ⇒ deploy) — **απόφαση Giorgio**.
5. **Τα `text` στο πλαίσιο**: όταν λυθεί το §5.1, μπαίνουν στα `INKED_TYPES` και ανεβαίνει η `DXF_PUBLISH_RASTER_METHOD`.
6. **Διπλότυπο** `extractScene` σε `functions/src/storage/dxf-thumbnail-onfinalize.ts` και
   `src/services/floorplans/dxf-thumbnail-selfheal.ts` → `.claude-rules/pending-ratchet-work.md`.

## 6. Deploy

- **Κανόνες Firestore** (`firestore.rules` — `measuredKeys()`): χωρίς deploy ο πελάτης **μπορεί** να γράψει
  `publishRaster` (η εφαρμογή δουλεύει, απλώς λείπει ο φρουρός).
- Next server (νέα διαδρομή + αλλαγές κριτή). **Κανένα** deploy Cloud Functions.

## 7. Αρχεία

| Αρχείο | Ρόλος |
|---|---|
| `src/services/floorplans/dxf-publish-raster.ts` | τύποι + κριτής (leaf, πελάτης & διακομιστής) |
| `src/services/floorplans/dxf-publish-raster.service.ts` | ο ΕΝΑΣ γραφέας |
| `src/services/dxf-raster/dxf-publish-rasterizer.ts` | απόδοση αγγελίας |
| `src/services/dxf-raster/publish-ink-bounds.ts` | πλαίσιο = μελάνι + αδέσποτα (§3.6) |
| `src/lib/dxf-scene/scene-bounds.ts` | `computeEntityBounds` + ακριβές τόξο (§3.6) |
| `.dxf-viewer-public-api.json` | δήλωση `isLayerRenderable` (CHECK 3.62) |
| `src/app/api/files/[fileId]/publish-raster/route.ts` | «ζήτα ⇒ φτιάχνεται» + επαναπροβολή όταν αποδόθηκε (§3.7) |
| `scripts/lib/listing-model-custody/material-doors-contract.js` | δήλωση της πόρτας (CHECK 3.76 Κ5, §3.7) |
| `src/services/filesystem/dxf-publish-raster.client.ts` · `src/hooks/owner-property/useDxfPublishRasterRequests.ts` | πελάτης |
| `src/services/property-dossier/dossier-publish-rasters.server.ts` | δίχτυ ασφαλείας δημοσίευσης (+ όριο κριτή, §3.9) |
| `src/lib/listings/listing-recipe-backfill.ts` · `src/services/owner-property/owner-property-publication.service.ts` · `src/services/listings/listing-media-reconciliation.service.ts` | όριο αποδόσεων ανά πέρασμα (§3.9) |
| `src/app/api/floorplans/process/floorplan-process.service.ts` | `parseDxfScene` εξήχθη |
| `src/app/api/files/_shared/owned-file-bytes.ts` | `record` στην έκβαση `bytes` |
| `src/services/property-dossier/dossier-media-publication.ts` | κριτής + `imagePath` + `bakeInputs` (§3.8) |
| `src/services/upload/utils/storage-path-public-shelf.ts` · `src/services/listings/listing-shelf-routing.ts` · `src/lib/listings/listing-media-fingerprint.ts` | κανάλι `bakeInputs`: στις συνταγές, ποτέ στις πηγές (§3.8) |
| `src/components/owner-property/form/OwnerPropertyDossier{Panel,Item}.tsx` · `property-market.json` (el/en) | οθόνη |
| `src/lib/files/file-companion-objects.ts` (+ προβολή Functions) · `src/types/file-record.ts` · `firestore.rules` | μητρώο · τύπος · φρουρός |

## 8. Επαλήθευση

- jest: `dxf-publish-raster.test.ts` · `dxf-publish-raster.service.test.ts` · `dxf-publish-rasterizer.test.ts` ·
  `dossier-media-publication.test.ts` (Α41.4). Αποτελέσματα: δες changelog.
- Κανόνες: `tests/firestore-rules/suites/files-personal.rules.test.ts` (χρειάζεται emulator — **δεν** έτρεξε τοπικά).

## Changelog

| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-10-24 | Δημιουργία· υλοποίηση §3 σε κώδικα (uncommitted). |
| 2026-11-29 | **§3.6** πλαίσιο = μελάνι (μηδενικά/κρυμμένα/FROZEN εκτός) · απομονωμένα ελάχιστα έξω **με καταγραφή** · ακριβές τόξο στο SSoT `scene-bounds` · FROZEN κρυφά στη δημόσια εικόνα · `DXF_PUBLISH_RASTER_METHOD = 2` (αυτόματη επαναπόδοση). Μετρημένο με πραγματικό parser + rasterizer στα DXF της δοκιμής ADR-920 §14.13 Φ3 (οπτικός έλεγχος PNG): τοπογραφικό λευκό → πλήρες φύλλο 3000×2118 · κάτοψη χωρίς κενό 32 m. jest: γράφτηκαν/ενημερώθηκαν (`publish-ink-bounds` · `scene-bounds` · `dxf-publish-raster*` · `dxf-publish-rasterizer`), **δεν έτρεξαν**. Uncommitted. |
| 2026-11-29 | **§3.7** η πόρτα `publish-raster` ξαναπροβάλλει την αγγελία όταν αποδίδει (Ο-35)· `MATERIAL_DOORS` + πεδία κατόχου στο `FileBytesRecord`. Βρέθηκε στη ζωντανή επαλήθευση του §3.6 (δημόσια αγγελία με λευκό τοπογραφικό ενώ το PNG ήταν σωστό)· ζωντανά επαληθευμένο. ⚠️ Η πρώτη ζωντανή απόδοση του §3.6 βγήκε πριν από τη διόρθωση τόξου (3000×2444 με `method: 2`) — ξαναποδόθηκε στα δεδομένα ανάπτυξης. Νέο §5.7 (αποτύπωμα). jest/πύλες **δεν έτρεξαν**. Uncommitted. |
| 2026-11-29 | **§3.8** (πρώην §5.7, έγκριση Giorgio) η ταυτότητα του PNG μπαίνει στο αποτύπωμα μέσων ως **συνταγή**: `publishRaster.contentHash` (sha256 στον γραφέα) · `dxfPublishRasterRevisionOf` · γενικό κανάλι `PublicShelfSource.bakeInputs` (στις συνταγές, αφαιρείται από τις πηγές) · ο επιλογέας φακέλου το γεμίζει από την ίδια κρίση με τη διαδρομή. Έκδοση αποτυπώματος μένει `v3`. Άγκυρες: `listing-media-fingerprint-shape` Μ3 · `listing-media-fingerprint` Φ4β · `listing-media-fingerprint-stamp` Στ4–Στ6 · `listing-shelf-routing` · `dossier-media-publication` Α41.4 · `dxf-publish-raster*`. jest/πύλες/tsc **δεν έτρεξαν**. Uncommitted. |
| 2026-11-29 | **§3.9** όριο αποδόσεων DXF στη βραδινή κρίση (`LISTING_DERIVATIVE_RENDERS_PER_RUN` = 10, αρχική τιμή μη μετρημένη · `createDerivativeRenderBudget`), περασμένο ως τον `withDossierPublishRasters`· ο γραφέας χωρίς όριο. **§5.3 διορθώθηκε**: το `versions/promote` γεννά νέα διαδρομή — η προτεινόμενη καταγραφή `sourceGeneration` **δεν** υλοποιήθηκε (δεν υπάρχει γνωστή ροή που την απαιτεί). Νέο test `dossier-publish-rasters.server.test.ts` · `listing-recipe-backfill.test.ts`. Uncommitted. |
| 2026-11-29 | **Επαλήθευση §3.8 + §3.9** (έγκριση Giorgio): jest `jest.config.js`, 10 suites (`dxf-publish-raster` · `dxf-publish-raster.service` · `listing-media-fingerprint-shape` · `listing-media-fingerprint` · `listing-media-fingerprint-stamp` · `listing-shelf-routing` · `dossier-media-publication` · `dossier-publish-rasters.server` · `listing-recipe-backfill` · `listing-media-reconciliation`) ⇒ **131/131 PASS**. Μέτρηση Firestore στο §3.9 (κύμα deploy ≤ 2 αποδόσεις). Πύλες/tsc **δεν έτρεξαν**· καμία μετάλλαξη των νέων αγκυρών. |
| 2026-11-29 | **Ευρήματα pre-commit hook** (commit `24c1a85c17`): (1) CHECK 3.7 `normalize-angle-deg` — το `scene-bounds` χρησιμοποιεί το SSoT `normalizeAngleDeg` (`src/lib/geometry/angle.ts`) αντί για τοπικό αντίγραφο. (2) CHECK 3.7 `entity-layer-id-canonical` — το `resolveEntityLayerName` **δεν** ταιριάζει στον server (διαβάζει το `LayerStore` του browser, άδειο στον server ⇒ τα FROZEN θα ξανάμπαιναν στο πλαίσιο)· νέος **ΕΝΑΣ** κριτής `sceneLayerOf` στο `svg-from-dxf-scene.ts` (σύνδεση με **όνομα** layer της αποθηκευμένης σκηνής), κοινός για σειριοποιητή και `publish-ink-bounds` ⇒ ό,τι βάφεται και ό,τι μετρά στο πλαίσιο δεν μπορούν να διαφωνήσουν· κάτοπτρο `functions/src/shared/` συγχρονισμένο (ίδια συμπεριφορά, χωρίς deploy Functions). (3) CHECK 3.62 — `LayerVisibilityFlags` + `isLayerRenderable` δηλωμένα με λόγο στο `.dxf-viewer-public-api.json` + `public-surface:baseline` (437 σύμβολα), με έγκριση Giorgio. Hook: όλες οι πύλες PASS. |
