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

### 3.10 Η μικρογραφία 1200×800 με τον ΙΔΙΟ κριτή — και η Function τρέχει το ΙΔΙΟ αρχείο (2026-11-29, πρώην §5.4)

**Το κενό:** η μικρογραφία (κάρτες · PDF · showcase) ρωτούσε τα όρια του viewer και ζωγράφιζε τα FROZEN layers ⇒ ίδιο
ελάττωμα με τη δημοσίευση πριν το §3.6. Την παράγουν **τρεις**: Cloud Function `onDxfProcessedFinalize` (+ gen2
περιφερειακά) · Next self-heal `rasterizeDxfThumbnail` (showcase + `migrate-dxf-thumbnails`) · browser
`generateDxfThumbnail` (`floorplan-save-orchestrator`, 300×200). Η Function δεν βλέπει το `src/` ⇒ ζούσε με **χειρόγραφο
αντίγραφο** του σειριοποιητή (`functions/src/shared/svg-from-dxf-scene.ts`) και δικό της `extractScene`.

**Απόφαση (ΕΝΑΣ κριτής, ΕΝΑ αρχείο, έκδοση συνταγής — Bazel action key):**
- **Ορατότητα στον σειριοποιητή**: `svg-from-dxf-scene` κρίνει με `isLayerRenderable` (ON **και** όχι FROZEN) ⇒ κάθε
  raster του server (μικρογραφία **και** δημοσίευση) κρύβει τα ίδια. Το `monochromeLayers` της δημοσίευσης αφαιρεί πλέον
  **μόνο** το χρώμα — ίδια έξοδος, `DXF_PUBLISH_RASTER_METHOD` μένει 2.
- **Συνταγή** `src/services/dxf-raster/dxf-thumbnail-recipe.ts`: `thumbnailSceneOf` (πλαίσιο = μελάνι, `publishFramingOf`)·
  χρώματα layers και 1200×800 **μένουν** (ταυτότητα της μικρογραφίας). `DXF_THUMBNAIL_METHOD = 3` στην εγγραφή ως
  `thumbnailMethod` (απούσα = 1· το 2 έζησε μόνο σε ζωντανή επαλήθευση dev, βλ. παρακάτω).
- **`isThumbnailCurrent`**: ο server ξαναποδίδει **μόνο ό,τι έφτιαξε ο ίδιος** (έχει `thumbnailStoragePath`, που το γράφουν
  ΜΟΝΟ Function + self-heal) με παλιότερη συνταγή. Η μικρογραφία του **browser** (με κείμενα, χωρίς `thumbnailStoragePath`)
  **δεν** αντικαθίσταται: η του server δεν έχει ακόμη κείμενα (§5.1) και η αντικατάσταση θα άνοιγε κούρσα με το
  `finalizeFileRecord` του πελάτη.
- **Ένας αναγνώστης** `src/lib/dxf/processed-scene.ts` (`processedSceneFromJson`) — κλείνει το διπλότυπο `extractScene`.
  🔴 **Βρέθηκε στη ζωντανή επαλήθευση** (localhost, `file_227cec18…`): το σημερινό `scene.json` (ADR-358) έχει `layersById`
  (κλειδί id) και οντότητες με `layerId` **χωρίς** `layer` — ο παλιός `extractScene` (και η πρώτη μου εκδοχή) διάβαζαν
  μόνο `layers` ⇒ **κανένα** layer ⇒ άχρωμη μικρογραφία **και καμία απόκρυψη OFF/FROZEN** (προϋπήρχε για κάθε
  επαναπόδοση· οι παλιές μικρογραφίες είχαν βγει πριν αλλάξει η μορφή). Ο αναγνώστης μεταφράζει πλέον στο σύνορο:
  `layersById` ⇒ layers με κλειδί το όνομα, `layerId` ⇒ `entity.layer` **id-first** (το `layerId` κερδίζει το παλιό
  `layer` — ADR-358· η πρώτη εκδοχή έκανε το ανάποδο και τη μπλόκαρε το CHECK 3.7 `entity-layer-id-canonical`).
- **Προβολή αντί αντιγράφου** (ADR-874): `angle` · `scene-fit-transform` · `scene-bounds` · `layer-visibility` ·
  `processed-scene` · `svg-from-dxf-scene` · `publish-ink-bounds` · `dxf-thumbnail-recipe` στο `.functions-projection.json`
  (μόνο σχετικές εισαγωγές). Το χειρόγραφο `functions/src/shared/svg-from-dxf-scene.ts` **διαγράφηκε**· το CHECK 3.93
  αποδεικνύει ότι η Function τρέχει **αυτό** το αρχείο. Ο `dxf-raster-generator` μένει κάτοπτρο (θέλει το πακέτο
  `@resvg/resvg-js`, μη προβάλλιμο) και διαφέρει σε **μία** γραμμή κώδικα: την εισαγωγή του σειριοποιητή.
- **Browser**: ίδιος κριτής ορατότητας· **κρατά** το πλαίσιό του, γιατί ζωγραφίζει και κείμενα, που για τον κριτή δεν
  είναι ακόμη μελάνι (§5.5) — πλαίσιο μόνο από γραμμές θα έκοβε τις ετικέτες.
- **Φρουρός**: `thumbnailMethod` στα `measuredKeys()` (+ γραμμή στο `MEASURED_FIELD_CASES` της σουίτας `files`).
- **Ο parser αρνείται ό,τι ΔΕΝ είναι DXF** (2026-11-29, εύρημα του πρώτου migrate στην παραγωγή): `parseDxfScene` ρωτά
  πρώτα τα **bytes** με τον **υπάρχοντα** κριτή `classifyScenePayloadHead` (ADR-899 §9 θέμα 8 — ίδιος με τον φορτωτή του
  πελάτη, ίδια αποκωδικοποίηση κεφαλής UTF-8) και πετά `NotDxfPayloadError(payloadKind)` αντί για «επιτυχία με 0
  οντότητες». Ένα σημείο ⇒ καλύπτει **και τους τρεις** καλούντες: `/api/floorplans/process` · self-heal/`migrate`
  (εκεί ⇒ `skipped: not a DXF payload (…)`, **κανένα** `processedData` δεν γράφεται) · εικόνα δημοσίευσης (ήδη ⇒
  `unreadable`). 🔴 **Ρίζα**: ο `FloorFloorplanService` ανέβαζε τη **σκηνή** (JSON) με `originalFilename` το όνομα του DXF
  και χωρίς `ext` ⇒ το `file-record-core` έβγαζε `ext: 'dxf'` από το όνομα ⇒ `….dxf` με bytes JSON. Διορθώθηκε με ρητό
  `ext: 'json'` — η **ίδια** σύμβαση με Property/Building όταν δεν υπάρχει πρωτότυπο. Μόνος αναγνώστης `ext` στις εγγραφές
  ορόφου είναι ο ίδιος ο `FloorFloorplanService` (μη-PDF/μη-εικόνα ⇒ σκηνή, διαδρομή V1/V2) ⇒ καμία αλλαγή ανάγνωσης.
  ⚠️ **Ξεπεράστηκε από το §3.11**: ο όροφος ανεβάζει πλέον το **πρωτότυπο**, και η διαδρομή V1/V2 δεν διαβάζει μόνη της.
  **Μόνιμη άρνηση, όχι βλάβη:** το `/api/floorplans/process` απαντά **422** `errorCode: NOT_DXF_PAYLOAD` (σταθερά
  `NOT_DXF_PAYLOAD_ERROR_CODE` στο `floorplan-processability`, το διαβάζουν και οι δύο πλευρές)· ο `useFloorplanAutoProcess`
  κρατά το id στα `submittedIds` ⇒ **καμία** επανάληψη (πριν: κάθε αποτυχία ⇒ νέο αίτημα στο επόμενο render).

**Επαναπόδοση των υπαρχουσών:** (α) τεμπέλικα, στο self-heal του showcase· (β) μαζικά, `POST /api/admin/migrate-dxf-thumbnails`
(παραλείπει μόνο τις τρέχουσες).

⚠️ **Όρια που μένουν:** (α) το `migrate-dxf-thumbnails` διαβάζει `limit × 3` έγγραφα ανά κλήση χωρίς σελιδοποίηση — με
πολλά DXF, οι τρέχουσες μπορεί να γεμίζουν το παράθυρο και οι μπαγιάτικες πέρα από αυτό να μη φτάνονται (το Firestore δεν
ρωτά «πεδίο που λείπει»)· για τα σημερινά δεδομένα δεν είναι πρόβλημα, **δεν** μετρήθηκε στην παραγωγή. (β) Η κούρσα
πελάτη/server στο `thumbnailUrl` κατά τη δημιουργία προϋπήρχε — **δεν** διορθώθηκε, απλώς **δεν** χειροτέρεψε.
(γ) Ο εσωτερικός `computeBounds` του σειριοποιητή (όταν λείπουν όρια) είναι ακόμη δεύτερο αντίγραφο του `scene-bounds` —
**δεν** αλλάχτηκε (πρόταση).

### 3.11 Ο όροφος κρατά το ΠΡΩΤΟΤΥΠΟ · ΜΙΑ απόφαση ανεβάσματος · επεξεργασία αμέσως (μοντέλο APS) (2026-11-29)

**Τα κενά (επαληθευμένα στον κώδικα):**
- Η εισαγωγή DXF σε **όροφο** (`useFloorplanImport`) ανέβαζε μόνο τη σκηνή, **χωρίς** το πρωτότυπο και **χωρίς** το
  `userDrawingUnits` (ADR-716 Φ5). Ακίνητο/Κτίριο κρατούσαν το πρωτότυπο. Η ρίζα του `file_dfd2582b` (§3.10).
- Η απόφαση `ext/contentType/payload` ήταν **αντίγραφο** σε `PropertyFloorplanService` και `BuildingFloorplanService`.
- **Καμία επεξεργασία μετά το ανέβασμα από τον orchestrator.** Ο `FloorplanSaveOrchestrator` τρέχει στον browser, ενώ ο
  post-finalize hook (`file-record-post-finalize-hooks.ts`) γυρίζει αμέσως όταν υπάρχει `window`. Άρα το πρωτότυπο έμενε
  ανεπεξέργαστο μέχρι να ανοίξει κάποιος την καρτέλα κατόψεων (`useFloorplanAutoProcess`). Ως τότε τα gzip bytes κρίνονταν
  `unknown`: «σφάλμα σκηνής» στο gallery, σιωπηλό «καμία κάτοψη» στον read-only viewer ορόφου (`safeJsonParse` πάνω σε gzip).

**Έρευνα:** Autodesk APS (Revit/ACC): ανέβασμα πρωτοτύπου ⇒ η εφαρμογή **ζητά ρητά** τη μετατροπή
(`POST /modelderivative/v2/designdata/job`) ⇒ κατάσταση από manifest. Google Drive: η μετατροπή ξεκινά από το γεγονός
του ανεβάσματος. Trigger Function στο ωμό `.dxf` **αποκλείεται**: θα χρειαζόταν δεύτερο αναλυτή DXF στις Functions,
που το ADR-033 απαγορεύει (`dxf-thumbnail-onfinalize.ts`). Το μοτίβο APS υπήρχε ήδη στο `useFloorplanUpload` (Phase 3).

**Απόφαση:**
- **ΜΙΑ απόφαση ανεβάσματος** `resolveFloorplanUpload` (`floorplan-save-orchestrator.ts`, ADR-202). Το πρωτότυπο κερδίζει
  πάντα. Τη χρησιμοποιούν Property · Building · Floor. Ο όροφος κρατά χωριστά **μόνο** την παλιά περίπτωση «PDF αποδομένο σε
  PNG data URL χωρίς πρωτότυπο».
- **Ο όροφος ανεβάζει το πρωτότυπο** (`raw-file`, gzip, `ext: 'dxf'`) **και** το `userDrawingUnits`.
- **Step 5 του orchestrator**: πρωτότυπο DXF/PDF ⇒ `requestFloorplanProcessing(fileId)` (gateway, fire-and-forget,
  ιδεμποτικό με το κλείδωμα Firestore). Ο ίδιος βοηθός αντικατέστησε το inline δίδυμο του `useFloorplanUpload`. Η αυτόματη
  επεξεργασία της καρτέλας μένει δίχτυ ασφαλείας.
- **Πέρα από το APS — το πρωτότυπο φαίνεται αμέσως**: ο ΕΝΑΣ αναγνώστης bytes (`loadSceneFromBytes`) αποσυμπιέζει πρώτα
  ό,τι έχει σφραγίδα gzip (`isGzipHead`, `scene-payload-kind.ts`) και μετά ρωτά το `classifyScenePayloadHead`. Ο χρήστης
  δεν περιμένει τη μετατροπή· όταν γραφτεί το `processedData`, το gallery περνά στη διαδρομή B.
- **Ο φορτωτής ορόφου δεν διαβάζει μόνος του**: χωρίς `processedDataPath` επιστρέφει `sourceUrl` (`fileDisplayUrl`), και
  το `adaptFloorFloorplanToFileRecord` το δίνει ως `downloadUrl` ⇒ το FloorplanGallery διαβάζει με τον ΕΝΑ αναγνώστη (PATH C).
  Καλύπτει πρωτότυπο gzip, ασυμπίεστο DXF και τις παλιές σκηνές JSON (όπως η `file_dfd2582b`).

⚠️ **Όρια:** (α) Μέχρι να τελειώσει η επεξεργασία, ο browser αναλύει το πρωτότυπο **και** ο server το ίδιο. Είναι η ίδια
διπλή δουλειά που ήδη έκανε το PATH C για ασυμπίεστο DXF. (β) Το `json` payload του orchestrator δεν έχει πια γραφέα.
Μένει στην ένωση· η αφαίρεσή του είναι **πρόταση**. (γ) Ο read-only viewer ορόφου κρατά το αντίγραφο της εγγραφής από τη
στιγμή της φόρτωσης. Όταν τελειώσει η επεξεργασία, η σκηνή μένει αυτή του browser μέχρι νέα φόρτωση. Είναι σωστή, απλώς
όχι το παράγωγο του server.

### 3.12 Η μικρογραφία ακολουθεί το σχέδιο — σφραγίδα έκδοσης, ουρά, ένας πυρήνας (2026-11-29)

**Εύρημα (μετρημένο στον κώδικα).** Μετά από επεξεργασία η μικρογραφία δεν άλλαζε **ποτέ**. Υπήρχαν τρία ελαττώματα, όχι ένα:
1. **Λάθος πηγή.** Το Cloud Function διάβαζε **πάντα** το `.processed.json`, δηλαδή το σχέδιο της εισαγωγής. Το auto-save
   γράφει το `.scene.json` και ξαναδείχνει εκεί το `processedDataPath`. Το self-heal διάβαζε το σωστό αρχείο, αλλά από τον
   κάδο της εγγραφής, ενώ το `.scene.json` ζει στον κάδο του **είδους** του (`cadScene.home = 'client-default'`).
   Ήταν δύο αδελφά αντίγραφα με δύο διαφορετικά λάθη.
2. **Κανένα έναυσμα.** Το trigger ακούει μόνο `.dxf.processed.json`.
3. **Η κρίση «τρέχουσα» δεν έβλεπε περιεχόμενο.** Έκρινε μόνο τη συνταγή. Η μικρογραφία του browser θεωρούνταν τρέχουσα
   για πάντα.
Ζωντανά υπάρχουν επίσης εγγραφές γεννημένες από τον viewer **χωρίς** `storagePath` (π.χ. «2ος Όροφος», `revision` 23), που
δεν είχαν ποτέ μικρογραφία.

**Πρακτική.** Google Drive: η μικρογραφία ακυρώνεται σε κάθε αλλαγή περιεχομένου και ξαναβγαίνει ασύγχρονα
(`thumbnailVersion` για ακύρωση cache). Autodesk APS: κάθε παράγωγο ανήκει σε **έκδοση**. Figma: ασύγχρονα, «ως 60s» κατά
την υποστήριξή της, αλλά χωρίς σταθερό ρυθμό στην πράξη (αναφορές χρηστών). **Πέρα από αυτούς:** σφραγίδα **ακριβούς
έκδοσης** αντί για «κάποια στιγμή», μία απόδοση ανά ριπή αποθηκεύσεων, **εγγυημένη σύγκλιση** στην τελευταία έκδοση και
**καμία οπισθοδρόμηση**.

**Απόφαση.**
- **Μετρητής = `files.revision`.** Υπάρχει ήδη, γράφεται μόνο από το `POST /api/cad-files` και χρησιμοποιείται με ακριβή
  ισότητα για τα μοντέλα (`model-source-revisions.ts`). Κανένας δεύτερος μετρητής. Νέο μετρημένο πεδίο
  `thumbnailSourceRevision`: μόνο Admin SDK, μπαίνει στο `measuredKeys()`.
- **`isThumbnailCurrent` = συνταγή ΚΑΙ περιεχόμενο.** Αν δεν έγινε καμία αποθήκευση σκηνής (`revision` απόν), ισχύει η εικόνα
  της εισαγωγής. Αλλιώς η μικρογραφία είναι τρέχουσα **μόνο** αν `thumbnailSourceRevision >= revision`. Η μικρογραφία του
  browser ισχύει πλέον μόνο όσο το σχέδιο μένει ανέγγιχτο. Έτσι ο server γίνεται ο **ένας** ιδιοκτήτης μετά την πρώτη
  επεξεργασία.
- **`thumbnailRenderPlanOf`** (συνταγή, προβαλλόμενη) δίνει τη **μία** απάντηση στο «ποια σκηνή, ποιος κάδος, πού η εικόνα,
  ποια έκδοση». Χωρίς πρωτότυπο, η εικόνα ονομάζεται `{fileId}.dxf.thumbnail.png` δίπλα στη σκηνή, σχήμα που ο φρουρός του
  purge ήδη αναγνωρίζει.
- **Ένας πυρήνας απόδοσης** `renderDxfThumbnailWith` (`dxf-thumbnail-render-core.ts`, προβαλλόμενος). Περιέχει τη σειρά και
  τις κρίσεις· Functions και Next δίνουν μόνο θύρες I/O. Η σειρά: απόδοση → **επανέλεγχος `revision` ακριβώς πριν το
  ανέβασμα** → ανέβασμα → σφραγίδα σε **transaction CAS** (`mayStampThumbnail`: ποτέ πάνω σε σφραγίδα νεότερης έκδοσης).
- **Έναυσμα και ουρά** (`functions/src/storage/dxf-thumbnail-refresh.ts`). Το `onDxfSceneRevision` (Firestore, `files/{id}`)
  ενεργεί μόνο όταν **αλλάζει** το `revision` ενός DXF και η μικρογραφία δεν είναι τρέχουσα. Τότε βάζει στην ουρά
  Cloud Tasks την εργασία `dxfThumbnailRefresh` με καθυστέρηση `DXF_THUMBNAIL_SETTLE_SECONDS` (20s) και ντετερμινιστικό `id`.
  Αν όταν τρέξει η εργασία υπάρχει νεότερο `revision`, **παραλείπεται**. Έτσι γίνεται μία απόδοση ανά ριπή αποθηκεύσεων
  (το auto-save γράφει ~2s μετά από κάθε παύση). Οι επαναλήψεις (5, backoff 30–600s) εξασφαλίζουν τη σύγκλιση.
  Δεν μπαίνει νέο πακέτο npm.
- **Γιατί δεν γυρίζει ποτέ πίσω το PNG.** Η απόδοση ελέγχει το `revision` πριν ανεβάσει την εικόνα. Η εργασία μιας νεότερης
  αποθήκευσης τρέχει το νωρίτερο 20s μετά από αυτήν, άρα πολύ μετά το ανέβασμα. Η σφραγίδα είναι CAS.
- **`revision` σε transaction** (`cad-files.handlers.ts` · `commitCadFileRevision`). Η ανάγνωση και η γραφή γίνονταν
  χωριστά, οπότε δύο ταυτόχρονες αποθηκεύσεις έπαιρναν τον ίδιο αριθμό για διαφορετικό περιεχόμενο. Η σφραγίδα ισότητας θα
  έλεγε ψέματα. Το ίχνος της απόρριψης ενοικιαστή γράφεται έξω από το transaction, μία φορά ανά αίτημα.
- **Οθόνη.** Καμία αλλαγή. Η κάρτα επιπέδου διαβάζει την εγγραφή με ζωντανή συνδρομή (`useFileMetadataById`), οπότε δείχνει
  την παλιά εικόνα μέχρι να σφραγιστεί η νέα και μετά αλλάζει μόνη της. Το self-heal της βιτρίνας μένει δίχτυ ασφαλείας
  στην ανάγνωση.

⚠️ **Όρια (μόνο αναφορά).** (α) Το `.scene.json` εγγραφής ΕΕ ζει στον κανονικό κάδο (`cadScene.home`). Είναι προϋπάρχον
ζήτημα τοποθεσίας (ADR-895). Η ουρά τρέχει στην κανονική περιοχή και δεν μεταφέρει bytes ΕΕ πέρα από όσα ήδη ζουν εκεί.
(β) Η μικρογραφία του server δεν έχει ακόμη κείμενα (§5.1). Όταν μια μικρογραφία browser αντικατασταθεί μετά την πρώτη
επεξεργασία, χάνονται τα κείμενά της μέχρι να λυθεί το §5.1.

## 4. Τι ΔΕΝ άλλαξε

- Ο εταιρικός αγωγός (`/api/floorplans/process`) — ανέγγιχτος, **εκτός** από τον φρουρό bytes του §3.10 (ό,τι δεν είναι DXF ⇒ σφάλμα, όχι κενή σκηνή). ⚠️ Το `onDxfProcessedFinalize` και η μικρογραφία 1200×800 **άλλαξαν** στο §3.10.
- Το `isDeliverableListingImage` — το DXF δεν έγινε «εικόνα»· έγινε αρχείο **με** εικόνα.
- ~~Τα αντίγραφα `functions/src/shared/*` του rasterizer — καμία αλλαγή~~ ⇒ **ισχύει μέχρι το §3.6**· το §3.10 διέγραψε τον χειρόγραφο σειριοποιητή και θέλει deploy Functions.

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
4. ✔️ **Μικρογραφία (ADR-312)** — **έκλεισε στο §3.10** (2026-11-29).
5. **Τα `text` στο πλαίσιο**: όταν λυθεί το §5.1, μπαίνουν στα `INKED_TYPES` και ανεβαίνει η `DXF_PUBLISH_RASTER_METHOD`.
6. ✔️ **Διπλότυπο** `extractScene` — **έκλεισε στο §3.10** (`src/lib/dxf/processed-scene.ts`, προβεβλημένο).

## 6. Deploy

- **Κανόνες Firestore** (`firestore.rules` — `measuredKeys()`): χωρίς deploy ο πελάτης **μπορεί** να γράψει
  `publishRaster` (η εφαρμογή δουλεύει, απλώς λείπει ο φρουρός).
- Next server (νέα διαδρομή + αλλαγές κριτή).
- **§3.10 (σειρά):** (1) `firestore.rules` (`thumbnailMethod` στα `measuredKeys()`) **πριν** τον κώδικα · (2) **Cloud Functions**:
  `onDxfProcessedFinalize` + τα gen2 περιφερειακά bindings της μικρογραφίας (`regional-storage-triggers.ts`) · (3) Next ·
  (4) `POST /api/admin/migrate-dxf-thumbnails` για τις υπάρχουσες.
- **§3.12 (σειρά, όλα από τον Giorgio):** (1) ενεργοποίηση **Cloud Tasks API** στο έργο · (2) `firestore.rules`
  (`thumbnailSourceRevision` στα `measuredKeys()`) · (3) Cloud Functions `onDxfSceneRevision` + `dxfThumbnailRefresh` +
  `onDxfProcessedFinalize` + `onDxfProcessedFinalizeFilesEu` · (4) Next (self-heal, migrate, `cad-files` transaction) ·
  (5) `POST /api/admin/migrate-dxf-thumbnails`: όποια μικρογραφία έχει πλέον μπαγιάτικη έκδοση ξαναποδίδεται μία φορά,
  μαζί με εκείνες χωρίς πρωτότυπο.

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
| `src/services/dxf-raster/dxf-thumbnail-recipe.ts` | συνταγή μικρογραφίας + `isThumbnailCurrent` (§3.10) |
| `src/lib/dxf/processed-scene.ts` | ο ΕΝΑΣ αναγνώστης processed JSON (§3.10) |
| `src/services/dxf-raster/svg-from-dxf-scene.ts` | ορατότητα με `isLayerRenderable` · προβεβλημένο (§3.10) |
| `.functions-projection.json` · `functions/src/generated/**` · `functions/src/shared/dxf-raster-generator.ts` | προβολή στα Functions (§3.10) |
| `functions/src/storage/dxf-thumbnail-onfinalize.ts` · `src/services/floorplans/dxf-thumbnail-selfheal.ts` · `src/app/api/admin/migrate-dxf-thumbnails/helpers.ts` | οι παραγωγοί του server (§3.10) |
| `src/services/thumbnail-generator.ts` | browser: κριτής ορατότητας (§3.10) |
| `tests/firestore-rules/suites/files.rules.test.ts` | `thumbnailMethod` στο `MEASURED_FIELD_CASES` (§3.10) |
| `src/app/api/floorplans/process/floorplan-process.service.ts` | `NotDxfPayloadError` · ο parser κρίνει τα bytes (§3.10) |
| `src/services/floorplans/FloorFloorplanService.ts` | ~~σκηνή ορόφου με ρητό `ext: 'json'` (§3.10)~~ ⇒ πρωτότυπο + `userDrawingUnits` μέσω `resolveFloorplanUpload` · φορτωτής με `sourceUrl` (§3.11) |
| `src/services/floorplans/floorplan-save-orchestrator.ts` | `resolveFloorplanUpload` + Step 5 αίτηση επεξεργασίας (§3.11, ADR-202) |
| `src/services/floorplans/floorplan-processing-mutation-gateway.ts` · `src/hooks/useFloorplanUpload.ts` (+ mock στο `useFloorplanUpload.level-floor.test.tsx`) | `requestFloorplanProcessing` — ο ΕΝΑΣ βοηθός (§3.11) |
| `src/services/floorplans/PropertyFloorplanService.ts` · `src/services/floorplans/BuildingFloorplanService.ts` | καταναλωτές του `resolveFloorplanUpload` (§3.11) |
| `src/subapps/dxf-viewer/components/useFloorplanImport.ts` | ο όροφος περνά `file` + `userDrawingUnits` (§3.11) |
| `src/lib/dxf-scene/scene-payload-kind.ts` · `src/components/shared/files/media/floorplan-scene-bytes.ts` | `isGzipHead` · ο αναγνώστης bytes αποσυμπιέζει (§3.11) |
| `src/features/read-only-viewer/components/read-only-media-types.ts` | `sourceUrl` ⇒ `downloadUrl` του προσαρμογέα (§3.11) |
| `src/app/api/floorplans/process/route.ts` · `src/services/floorplans/floorplan-processability.ts` · `src/components/shared/files/hooks/useFloorplanAutoProcess.ts` | 422 `NOT_DXF_PAYLOAD` + καμία επανάληψη (§3.10) |
| `src/app/api/floorplans/process/__tests__/not-dxf-payload-guard.test.ts` | άγκυρες του φρουρού bytes (§3.10) |
| `src/services/dxf-raster/dxf-thumbnail-recipe.ts` | + `thumbnailRenderPlanOf` · `mayStampThumbnail` · έκδοση περιεχομένου στο `isThumbnailCurrent` (§3.12) |
| `src/services/dxf-raster/dxf-thumbnail-render-core.ts` | ο ΕΝΑΣ πυρήνας απόδοσης, θύρες I/O (§3.12, προβεβλημένο) |
| `functions/src/storage/dxf-thumbnail-render.ts` · `functions/src/storage/dxf-thumbnail-refresh.ts` · `functions/src/index.ts` | προσαρμογέας Functions · έναυσμα `revision` + ουρά Cloud Tasks (§3.12) |
| `src/app/api/cad-files/cad-files.handlers.ts` · `src/app/api/cad-files/dual-write-to-files.ts` | `revision` σε transaction (§3.12) |

## 8. Επαλήθευση

- jest: `dxf-publish-raster.test.ts` · `dxf-publish-raster.service.test.ts` · `dxf-publish-rasterizer.test.ts` ·
  `dossier-media-publication.test.ts` (Α41.4). Αποτελέσματα: δες changelog.
- Κανόνες: `tests/firestore-rules/suites/files-personal.rules.test.ts` (χρειάζεται emulator — **δεν** έτρεξε τοπικά).
- §3.10: `processed-scene.test.ts` · `dxf-thumbnail-recipe.test.ts` · `svg-from-dxf-scene.test.ts` (FROZEN) + όλος ο
  `src/services/dxf-raster/__tests__` + `scene-bounds.test.ts` ⇒ **7 suites, 55/55 PASS**. Μετάλλαξη 2/2 κοκκίνισε
  (σειριοποιητής «μόνο `visible === false`» · ο server αντικαθιστά τη μικρογραφία του browser). Σουίτα κανόνων `files`
  (emulator) **δεν** έτρεξε. Μετά τη διόρθωση `layersById`: 6 suites, **45/45 PASS** (+4 άγκυρες σημερινού σχήματος).
  Κανένα test για το `ensureDxfThumbnail` (Admin SDK) — η απόφασή του είναι το
  `isThumbnailCurrent`, που καλύπτεται.
- §3.10 **οπτικά** (πραγματικός parser + resvg, τα DXF της δοκιμής ADR-920 §14.13 Φ3, 1200×800): τοπογραφικό — πριν
  ένα σημάδι 20 px σε λευκό καμβά (όρια σκηνής 171.784 × 44.547 μονάδες από το (0,0)), μετά πλήρες φύλλο (όρια μελανιού 2.600 × 1.836 μονάδες,
  2.947 οντότητες μελάνι, 0 αδέσποτα)· κάτοψη — πριν στριμωγμένη δεξιά, μετά κεντραρισμένη (8.400 μελάνι, 0 αδέσποτα).
- §3.10 **ζωντανά** (dev server localhost:3000, Firestore/Storage `pagonis-87766`, `POST /api/admin/migrate-dxf-thumbnails`
  `limit: 1`, μόνο `file_227cec18…`): `dryRun` διάλεξε αρχείο **με** μικρογραφία (πριν: παράλειψη) · 1η απόδοση `method 2`
  **άχρωμη** ⇒ εύρημα `layersById` · μετά τη διόρθωση `method 3`: `rasterized 1`, 1.154 αποδόθηκαν / 32 παραλείφθηκαν,
  χρώματα όπως στην αρχική, `thumbnailMethod: 3` + νέο token στην εγγραφή. Τα υπόλοιπα DXF **δεν** αγγίχτηκαν.
- §3.10 **στην οθόνη** (σελίδα ακινήτου `prop_48a7caf6…`, καρτέλα «Κάτοψη»): η εικόνα που φορτώνει η σελίδα είναι
  1200×800 με **το ίδιο token** με το `thumbnailUrl` της εγγραφής (όχι παλιό αντίγραφο cache)· έγχρωμη, ολόκληρη,
  κεντραρισμένη. Κονσόλα browser: 0 σφάλματα μετά από επαναφόρτωση. Η ένδειξη «Issue» του dev overlay **δεν**
  διαβάστηκε (μηδενικό μέγεθος στην καρτέλα του πράκτορα) — ανοιχτό.
- §3.10 **deploy** (commit `d3f21bd492`, run `46260271162`): `firestore.rules` release 2026-11-29T12:08:08 (`✓ Synced`) ·
  Cloud Functions `onDxfProcessedFinalize` + `onDxfProcessedFinalizeFilesEu` ⇒ «Successful update» · Next build
  (`build-and-push`) **success** 12:23:28 · «Κυκλοφορία στο Netcup» **success**.
- §3.10 **migrate στην παραγωγή** (`comp_9c7c1a50…`, `limit: 200`): **13 rasterized · 11 skipped · 1 failed** ⇒ 14 αρχεία
  με `thumbnailMethod: 3`· δεύτερο `dryRun` ⇒ τίποτα νέο (ιδεμποτία). Η `comp_9c7c1a50…` είναι η **μόνη** εταιρεία με DXF
  (36 εγγραφές `ext == 'dxf'` σε όλη τη συλλογή).
  - **11 skipped** = εγγραφές σκηνής **χωρίς** `storagePath` (μόνο `processedDataPath` → `*.scene.json`, `status: ready`):
    7 κατόψεις ορόφων · 2 ακινήτων · 1 έργου · 2 πρόχειρα εταιρείας. Χωρίς πρωτότυπο ⇒ η μικρογραφία δεν έχει πού να ζήσει
    (μπαίνει δίπλα στο πρωτότυπο) — **σκόπιμη** παράλειψη, όχι βλάβη.
  - **1 failed** = `file_dfd2582b…` («processed JSON has no entities»): τα 2.049.815 bytes του `….dxf` ήταν **JSON σκηνής**
    (8.897 οντότητες, 14 `layersById`· `contentType: application/json`, `originalFilename: Pal_B_D4.1.dxf`). Ο parser DXF
    τα διάβασε ως DXF ⇒ 0 οντότητες, όρια ±100 ⇒ το migrate **έγραψε** κενό `processedData` (291 bytes) ⇒ ο φορτωτής
    (`ext === 'dxf'` + `processedDataPath` ⇒ διαδρομή B) θα έδειχνε κενό. **Επαναφορά** με Admin SDK σε συναλλαγή με
    προϋπόθεση (μόνο αν `processedAt`/`entityCount: 0` ήταν αυτά του migrate): `processedData` διαγράφηκε, το
    `.dxf.processed.json` σβήστηκε — επιβεβαιωμένο με ανάγνωση μετά. Ρίζα + διόρθωση: §3.10 «Ο parser αρνείται…».
- §3.10 **φρουρός ζωντανά** (localhost, ίδιο Firestore/Storage): `dryRun` ⇒ `dfd2582b: would generate processedData` ·
  πραγματική κλήση ⇒ **`dfd2582b: skipped: not a DXF payload (scene-json)`**, 0 failed· η εγγραφή έμεινε **χωρίς**
  `processedData`.
- §3.10 **jest φρουρού** (`not-dxf-payload-guard.test.ts`, έγκριση Giorgio): ASCII DXF (CRLF/LF/`999`/BOM) · δυαδικό ·
  UTF-16LE περνούν· JSON σκηνής ⇒ `scene-json`· κείμενο/PNG/gzip χωρίς δήλωση/κενό ⇒ `unknown`· ο `parseDxfScene` αρνείται
  JSON **πριν** αναλύσει ⇒ **14/14 PASS**. Μετάλλαξη (φρουρός ⇒ no-op): **7/14 κόκκινα** — ακριβώς οι αρνήσεις.
- §3.10 **διόρθωση δεδομένων** (έγκριση Giorgio): `file_dfd2582b…` `ext: 'dxf'` ⇒ `'json'` (συναλλαγή με προϋπόθεση
  `ext dxf · contentType json · χωρίς processedData`) ⇒ ο πελάτης δεν ζητά πια επεξεργασία DXF γι' αυτήν.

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
| 2026-11-29 | **§3.10** (πρώην §5.4 + §5.6, έγκριση Giorgio): μικρογραφία 1200×800 με τον ΙΔΙΟ κριτή πλαισίου (μελάνι) και ορατότητας (`isLayerRenderable`, τώρα μέσα στον σειριοποιητή) · `DXF_THUMBNAIL_METHOD = 3` / `thumbnailMethod` + `isThumbnailCurrent` (ο server ξαναποδίδει μόνο τις δικές του) · `processedSceneFromJson` αντί για τα δύο `extractScene` (+ το σημερινό `layersById`, εύρημα ζωντανής επαλήθευσης) · 8 modules στην προβολή ADR-874, διαγραφή του χειρόγραφου `functions/src/shared/svg-from-dxf-scene.ts` · `thumbnailMethod` στα `measuredKeys()`. jest 55/55 + 45/45 · μετάλλαξη 2/2 · ζωντανά σε 1 αρχείο. **Θέλει deploy κανόνων + Cloud Functions.** |
| 2026-11-29 | **§3.10 deploy + migrate** (§8): κανόνες + 2 Functions + Next/Netcup αναπτύχθηκαν · migrate 13/11/1. Το 1 failed (`file_dfd2582b`) = JSON σκηνής αποθηκευμένο ως `.dxf` ⇒ (Α) επαναφορά του κενού `processedData` που έγραψε το migrate · (Β) `parseDxfScene` κρίνει τα bytes με το SSoT `classifyScenePayloadHead` ⇒ `NotDxfPayloadError` (migrate ⇒ `skipped`) · (Γ) `FloorFloorplanService` γράφει τη σκηνή με ρητό `ext: 'json'`. Ζωντανά: `skipped: not a DXF payload (scene-json)`. Έγκριση Giorgio. jest/tsc **δεν έτρεξαν**. |
| 2026-11-29 | **§3.10 συνέχεια** (έγκριση Giorgio): 422 `NOT_DXF_PAYLOAD` + ο πελάτης δεν ξαναδοκιμάζει · άγκυρες φρουρού 14/14, μετάλλαξη 7/14 κόκκινα · `file_dfd2582b` `ext ⇒ 'json'`. **Εκκρεμούν** (εγκρίθηκαν, νέα συνεδρία): πρωτότυπο DXF στην εισαγωγή ορόφου · μία απόφαση `ext`/`contentType`/payload στον orchestrator. tsc **δεν έτρεξε**. |
| 2026-11-29 | **§3.11** (έγκριση Giorgio, plan mode): ο όροφος ανεβάζει το **πρωτότυπο** DXF (gzip) + `userDrawingUnits` · `resolveFloorplanUpload` = η ΜΙΑ απόφαση ext/contentType/payload (Property · Building · Floor) · Step 5 του orchestrator `requestFloorplanProcessing` (μοντέλο APS· ο ίδιος βοηθός στο `useFloorplanUpload`) · ο αναγνώστης bytes αποσυμπιέζει gzip (`isGzipHead`) ⇒ το πρωτότυπο φαίνεται αμέσως · ο φορτωτής ορόφου δίνει `sourceUrl` αντί να αναλύει μόνος του. Ενημερώθηκε το ADR-202. jest/tsc **δεν έτρεξαν** (αναμένεται έγκριση για tests). |
| 2026-11-29 | **§3.11 επαλήθευση** (έγκριση Giorgio): νέες άγκυρες `src/services/floorplans/__tests__/floorplan-upload-spec.test.ts` (10 — `resolveFloorplanUpload` + Step 5, μαζί με «σκηνή με ετικέτα DXF ⇒ καμία αίτηση») · `src/components/shared/files/media/__tests__/floorplan-scene-bytes-gzip.test.ts` (5 — `isGzipHead` + gzip DXF/JSON/σκουπίδια). jest `jest.config.js`, 5 suites **36/36 PASS** (+ `not-dxf-payload-guard` · `useFloorplanUpload.level-floor` · `scene-load-plan`). Μεταλλάξεις **5/5 κόκκινες** (αποσυμπίεση off · σκηνή κερδίζει · DXF ασυμπίεστο · χωρίς Step 5 · Step 5 για κάθε payload — η τελευταία επέζησε αρχικά και έκλεισε με την άγκυρα «σκηνή με ετικέτα DXF»). tsc **δεν έτρεξε**· ζωντανή δοκιμή **δεν έγινε**. |
| 2026-11-29 | **Ζωντανή δοκιμή §3.11 — εύρημα απώλειας δεδομένων εκτός εμβέλειας αυτού του ADR.** Η νέα διαδρομή πέρασε (ext `dxf` · `userDrawingUnits` · gzip · `processingStatus: done` ~7″). Το «Enhanced Import» όμως υπεργράφει το σχέδιο του **ανοιχτού** επιπέδου («1ος Όροφος», 57 → 7· ανάκτηση από soft delete). Ρίζα και διόρθωση: **ADR-714 §2.9** (μία πόρτα στόχευσης · εισαγωγή = νέο έγγραφο · CAS «πηγή σκηνής»). Από αυτό το ADR αλλάζει μόνο ότι το `FloorFloorplanService.saveFloorplan` επιστρέφει το `fileId` του FileRecord αντί για `true`. |
| 2026-11-29 | **§3.10 μελάνι χαρτιού στη μικρογραφία (μέθοδος 4).** Μετρημένο: η μικρογραφία του 1ου Ορόφου (`file_5eb60a3d`, 1200×800) ήταν σχεδόν άδεια — `svg-from-dxf-scene` έβαζε το `#ffffff` του layer `RECOGNIZED_Geometry` αυτούσιο πάνω σε `#f8f9fa`. Λύση: ο **υπάρχων** κανόνας της πολιτικής εκτύπωσης (ADR-909: ACI 7 / σχεδόν λευκό ⇒ μαύρο μελάνι, AutoCAD plot · Revit print) εξήχθη στο φορητό `subapps/dxf-viewer/config/paper-ink-core.ts` (`survivesAsInk` · `inkOnPaper`)· το `print-color-policy` τον ξαναεξάγει και τον ρωτά (συμπεριφορά ταυτόσημη), ο σειριοποιητής τον καλεί. Το `parseHex` μετακόμισε στο `lib/color/hex-parse.ts` (μηδέν εξαρτήσεις· το `color-math` το ξαναεξάγει). Μανιφέστο προβολής +2 modules, γεννήτορας έτρεξε (37 αρχεία). `DXF_THUMBNAIL_METHOD` 3 → **4**. Ζωντανά: `migrate-dxf-thumbnails` (comp_9c7c1a50) 18 αποδόθηκαν / 12 χωρίς `storagePath` / 0 αποτυχίες· η εικόνα του 1ου Ορόφου δείχνει πλέον μαύρο σχέδιο. Κάρτα επιπέδου: βλ. ADR-462 (2026-11-29). ⚠️ **Ανοιχτό (μόνο αναφορά)**: η μικρογραφία ΔΕΝ ξαναγεννιέται σε αποθήκευση — ο trigger ακούει `.dxf.processed.json` ενώ το auto-save γράφει `{fileId}.scene.json`, και το `isThumbnailCurrent` κρίνει μόνο την έκδοση συνταγής, όχι το περιεχόμενο. Χρειάζεται σφραγίδα περιεχομένου (π.χ. revision της σκηνής) + trigger στο σωστό αντικείμενο. |
| 2026-11-29 | **§3.12** (έγκριση Giorgio, plan mode): η μικρογραφία ακολουθεί το σχέδιο. Νέα σφραγίδα `thumbnailSourceRevision` (μόνο Admin SDK, `measuredKeys()`) · `isThumbnailCurrent` = συνταγή **και** έκδοση · `thumbnailRenderPlanOf` (σωστή σκηνή + σωστός κάδος + εγγραφές χωρίς πρωτότυπο) · ένας πυρήνας `renderDxfThumbnailWith` για Functions και self-heal (σβήστηκαν τα δύο αδελφά αντίγραφα) με επανέλεγχο έκδοσης πριν το ανέβασμα και σφραγίδα CAS · έναυσμα `onDxfSceneRevision` + ουρά Cloud Tasks `dxfThumbnailRefresh` (20s, ντετερμινιστικό id, παράλειψη όταν υπάρχει νεότερο) · `revision` του `POST /api/cad-files` σε transaction. Προβολή: +1 module (γεννήτορας έτρεξε). Tests γράφτηκαν/ενημερώθηκαν (`dxf-thumbnail-recipe` · νέο `dxf-thumbnail-render-core` · `functions/…/dxf-thumbnail-onfinalize` · νέο `functions/…/dxf-thumbnail-refresh` · κανόνες `files`), **δεν έτρεξαν**. tsc **δεν έτρεξε**. **Θέλει deploy** (§6). Uncommitted. |
| 2026-11-29 | **§3.12 επαλήθευση + πύλες commit** (έγκριση Giorgio): jest 16 suites 185/185 · 3 suites εφαρμογής · Functions/προβολή 54/54 · κανόνες `files` (emulator) **122/122** · dxf-viewer levels/scene/topography 1342/1342. Διορθώσεις από το pre-commit hook: (1) CHECK 3.28 — `countDrawingEntitiesWhere` (ένας μετρητής στο `scene-entity-count`) · `isOnNamedLayer` (ένα κατηγόρημα layer στο `contour-entity-ids`). (2) CHECK 3.34 G — το `loadClientFileLabels` περνά από τη ΜΙΑ κλήση `t` του module (`getFileTranslation`). (3) CHECK 3.7 — κάδος μέσω `fileStorageBucket` · μετονομασία `toRecord`. (4) CHECK 3.78 — `category: 'SENSITIVE'` ρητά στο `repair-file-display-names`. (5) CHECK 3.62 — **καμία** αύξηση της δημόσιας επιφάνειας του dxf-viewer: ο κανόνας μελανιού μετακόμισε στο κοινό `src/lib/color/paper-ink.ts` (πρώην `subapps/dxf-viewer/config/paper-ink-core.ts`· προβολή ενημερώθηκε), και ο τύπος `LevelDrawingSummary` στο domain της κάρτας (`src/domain/cards/level/level-drawing-summary.types.ts`· η εξάρτηση πάει subapp → domain). |
