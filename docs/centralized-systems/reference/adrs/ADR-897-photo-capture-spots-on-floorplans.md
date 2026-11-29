# ADR-897 — Σημεία λήψης φωτογραφιών πάνω στις κατόψεις: θέση, κατεύθυνση και οπτικό πεδίο ανά φωτογραφία

| | |
|---|---|
| **Status** | ✅ IMPLEMENTED — Φ1–Φ5.2 υλοποιημένες 2026-10-01 · εκκρεμεί ζωντανός έλεγχος σε browser |
| **Date** | 2026-10-01 |
| **Προέλευση** | αίτημα Giorgio 2026-10-01 (στιγμιότυπο Zillow: «Jump to a photo by tapping on a green square») |
| **Σχετικά** | ADR-880 *(σημείο εστίασης — η αδελφή δήλωση, ίδιο κανάλι)* · ADR-841 §7 Α17 *(οι κατόψεις της αγγελίας)* · ADR-884 *(spatial-tour — γεωμετρία κώνου)* · ADR-866 *(φάκελος ιδιώτη)* |
| **Αυθεντία** | ο κώδικας. Όπου αυτό το ADR διαφωνεί με τον κώδικα, κερδίζει ο κώδικας |

---

## 1. Το πρόβλημα

Η δημόσια αγγελία δείχνει φωτογραφίες **και** κατόψεις, αλλά **δίπλα-δίπλα, ασύνδετες** (ADR-841 §7 Α17.2: «δίπλα,
ποτέ μέσα»). Ο επισκέπτης δεν ξέρει **από πού** τραβήχτηκε μια φωτογραφία ούτε **προς τα πού** κοιτάζει. Η Zillow
(και η CubiCasa μέσω Redfin) το λύνει με σημεία πάνω στην κάτοψη ανά όροφο, τονισμένο σημείο + κώνο για την τρέχουσα
φωτογραφία, και κλικ στο σημείο ⇒ άλμα στη φωτογραφία.

## 2. Έρευνα — τι κάνουν οι μεγάλοι (2026-10-01)

| Παίκτης | Πώς τοποθετείται | Τι αποθηκεύει | Τι κρατάμε |
|---|---|---|---|
| **Zillow** 3D Home / Showcase | **αυτόματα**, CV από τα πανοράματα 360° (Zillow Indoor Dataset, CVPR 2021) | πόζα ανά φωτογραφία ως προς την κάτοψη | ✅ η εμπειρία θεατή (πάνελ κάτοψης, σημεία, κώνος, άλμα) |
| **CubiCasa** (Redfin) | AI **+ χειροκίνητη διόρθωση** («Quick Edit»: σύρσιμο θέσης, λαβή κατεύθυνσης, όροφος) | `{x,y}`, όροφος, δωμάτιο, κατεύθυνση | ✅ ο επεξεργαστής: σύρσιμο + λαβή |
| **Revit** κάμερα | χειροκίνητα: σημείο ματιού + **στόχος** + FOV | eye, target, FOV | ✅ **λαβή-στόχος** για την κατεύθυνση · FOV ως πρώτης τάξης πεδίο |
| **3DVista** «radar» · **Kuula** | χειροκίνητα | θέση, σταθερός κώνος | ⚠️ σταθερός κώνος — εμείς από τον φακό |
| **iGUIDE** · **Matterport** | αυτόματα από τη σάρωση | πόζα σταθμού | — (απαιτεί εξοπλισμό σάρωσης) |
| **idealista / Rightmove / Zoopla** | — | στατική εικόνα κάτοψης | — (δεν το έχουν) |

**Συμπεράσματα που δεσμεύουν τον σχεδιασμό:**
1. Όλοι όσοι τοποθετούν αυτόματα έχουν **χειροκίνητη διόρθωση** — η αυτόματη τοποθέτηση **δεν** είναι αξιόπιστη μόνη της.
2. Η πυξίδα του κινητού (`GPSImgDirection`) **μέσα σε κτίριο** είναι αναξιόπιστη (οπλισμός, συσκευές) ⇒ μόνο **πρόταση**.
3. FOV από EXIF: `HFOV = 2·atan(18 / FocalLengthIn35mmFilm)` — σε **όρθια** φωτογραφία η οριζόντια διάσταση είναι 24 mm
   (άρα `12` αντί `18`), αλλιώς ο κώνος βγαίνει ~1,5× φαρδύτερος.
4. Τίποτα αυτόματο δεν δημοσιεύεται χωρίς ανθρώπινη επιβεβαίωση.

## 3. Απόφαση

### 3.1 Δεύτερη δήλωση δίπλα στο σημείο εστίασης — ίδιο κανάλι, κανένα νέο

Το σημείο λήψης είναι **ίδιο είδος γνώσης** με το σημείο εστίασης (ADR-880): ανθρώπινη δήλωση ανά φωτογραφία, δεμένη
στο `FileRecord.id` (ποτέ στη θέση — το ράφι πετά απορρίψεις, άρα `published[i] ≠ sources[i]`). Ακολουθεί **ακριβώς**
την ίδια διαδρομή:

| Στάδιο | Γραφείο | Ιδιοκτήτης (φάκελος) |
|---|---|---|
| Αποθήκευση | `properties/{id}.publishedPhotoCaptureSpots` | `owner_properties/{id}.publishedFileCaptureSpots` |
| Πόρτα | `PropertyPatchSchema` (`property-patch-helpers.ts`) | `ownerPropertyDraftSchema` |
| Ανάγνωση | `agencyMediaDeclaration` → `captureSpots` | `owner-property-from-document` · `ownerListingMediaSources` |
| Πηγή ραφιού | `publishedAgencyMediaSources` | `publishedDossierMediaSources` |
| Ράφι | `PublicShelfSource.{sourceFileId, captureSpot}` → `PublicShelfImage.{sourceFileId, declaredCaptureSpot}` (αδιαφανώς) | ίδιο |
| Προβολή | `withPublishedGallery` → `withCaptureSpots` | ίδιο |
| Δημόσιο | `ListingImage.captureSpot` | ίδιο |

**Απορρίφθηκε**: επέκταση του spatial-tour (ADR-884). Εκείνο είναι για πανοράματα 360° με βαθμονομημένα μέτρα, γράφημα
κόμβων και προσκλήσεις φωτογράφου — υπερβολικά βαρύ για μια επίπεδη φωτογραφία πάνω σε raster κάτοψη.
**Απορρίφθηκε**: νέα συλλογή Firestore. Τα δεδομένα είναι ένας μικρός χάρτης δίπλα στις άλλες δηλώσεις, με τον ίδιο κύκλο
ζωής (αισιόδοξη γραφή, συμφιλίωση, επαναπροβολή).

### 3.2 Το μοντέλο (SSoT: `src/lib/listings/photo-capture-spot.ts`)

```ts
interface PhotoCaptureSpot {      // αποθήκευση
  floorplanFileId: string;        // ποια ΔΗΛΩΜΕΝΗ κάτοψη (όροφος)
  x: number; y: number;           // [0,1] από πάνω-αριστερά της εικόνας κάτοψης
  headingRad: number;             // χώρος εικόνας: 0 = πάνω, δεξιόστροφα (σύμβαση SVG rotate) — ΟΧΙ πυξίδα
  fovRad: number;                 // οριζόντιο πεδίο, [10°, 125°]· προεπιλογή ≈ 69° (κύριος φακός κινητού, 26 mm)
}
interface ListingCaptureSpot {    // δημόσιο
  floorplanIndex: number;         // δείκτης στο floorplans[] του ΙΔΙΟΥ εγγράφου
  x; y; headingRad; fovRad;
}
```

- 🔴 **Καμία εσωτερική ταυτότητα αρχείου στο κοινό.** Η κάτοψη γίνεται **δείκτης** στον γραφέα. Ο δείκτης είναι σταθερός
  επειδή `gallery` και `floorplans` γράφονται μαζί, ατομικά, από τον έναν γραφέα.
- 🔴 **Κάτοψη που δεν βγήκε ⇒ το σημείο πέφτει** (ποτέ κρεμασμένος δείκτης). Η αποθηκευμένη δήλωση **επιβιώνει**, ώστε
  να ξαναφανεί αν η κάτοψη επιστρέψει. Γι' αυτό η πόρτα **δεν** διασταυρώνει «είναι η κάτοψη δηλωμένη;» — αυτό
  το κρίνει η προβολή.
- Το δέσιμο γίνεται **μετά** το πέρασμα δρομολόγησης: μια φωτογραφία μπορεί να έρχεται πριν την κάτοψή της.
- Φωτογραφία χωρίς δήλωση μένει **byte-προς-byte ίδια** (το πεδίο δεν γράφεται, ούτε `null`).
- Ο αναγνώστης (`readListingCaptureSpot`) ξαναελέγχει σχήμα **και** δείκτη: το δημόσιο έγγραφο διαβάζεται ρηχά.
- **Κανένας κρίκος μετανάστευσης** (`public-listing-schema.ts`): ίδιο σκεπτικό με το `focalPoint` — απόν ⇒ «δεν δηλώθηκε».
- Legacy `OwnerProperty.media[]` (dual-read, αποσύρεται στο ADR-866 Φ1.6): **δεν** υποστηρίζεται — το σημείο θέλει
  ταυτότητα κάτοψης, που μόνο ο φάκελος έχει.

### 3.3 Κοινή μηχανή «χάρτης ανά αρχείο» (N.0.2)

Με τη δεύτερη δήλωση ανά φωτογραφία, ο σκελετός ανάγνωσης/ισότητας/αντικατάστασης εξήχθη σε
`src/lib/listings/declared-file-map.ts` (`readDeclaredFileMap` · `sameDeclaredFileMap` · `withDeclaredFileEntry`).
Το `photo-focal-point.ts` και το `photo-capture-spot.ts` είναι λεπτοί κωδικοποιητές πάνω του.

### 3.4 Ο βορράς της κάτοψης (Φ5.2) — SSoT: `src/lib/listings/floorplan-north.ts`

**Έρευνα (2026-10-01):**

| Παίκτης | Πώς δηλώνεται ο βορράς | Τι κρατάμε |
|---|---|---|
| **Revit** | Project North = το «πάνω» του φύλλου · True North = **μία γωνία** (*Rotate True North*, «Angle from Project to True North»). Το κτίριο **δεν** στρίβει | ✅ το μοντέλο: η κάτοψη μένει όπως σχεδιάστηκε, ο βορράς είναι γωνία πάνω της |
| **ArchiCAD** | Project North στο *Location* · σύμβολο βέλους βορρά στη γωνία του σχεδίου | ✅ βέλος στη γωνία, χωρίς να κρύβει το σχέδιο |
| **CubiCasa** | ρόδα πυξίδας στο QuickEdit: στροφή με ποντίκι **ή** τιμή· αυτόματα από το κινητό κατά τη σάρωση | ✅ σύρσιμο του βέλους + ρυθμιστής |
| **Matterport** | προσανατολισμός από την πρώτη σάρωση· δεν αποθηκεύεται αλλαγή· η πυξίδα (plugin) δεν φαίνεται στην κάτοψη | — (αυτό που **δεν** θέλουμε) |
| **iGUIDE** | βέλος βορρά στα σχέδια από τη σάρωση | ✅ βέλος στη δημόσια κάτοψη |

**Απόφαση:**
- `northRad`: γωνία του **πραγματικού** βορρά στον χώρο της εικόνας, **ίδια** σύμβαση με το `headingRad`
  (0 = πάνω, δεξιόστροφα). Ανά **κάτοψη**, όχι ανά αγγελία (δύο όροφοι μπορεί να σαρώθηκαν αλλιώς).
- Αποθήκευση: χάρτης `floorplanFileId → northRad` στην ίδια μηχανή `declared-file-map` —
  `properties/{id}.publishedFloorplanNorth` (γραφείο) · `owner_properties/{id}.publishedFileFloorplanNorth` (ιδιώτης).
  Ταξιδεύει όπως όλες οι δηλώσεις: `PublicShelfSource.northRad` → `CarriedFacts.declaredNorthRad` (μία γραμμή) →
  `withPublishedGallery` **μόνο στον κλάδο `floorplan`** → `ListingImage.northRad` (απόν ⇒ κανένα βέλος).
- **Η σχέση**: `heading(εικόνα) = north(εικόνα) + compass(από βορρά)`. Λύνεται **και προς τις δύο μεριές**:
  - βορράς + πυξίδα ⇒ **πρόταση κατεύθυνσης** (`headingFromCompass`), με κουμπί «Χρήση»·
  - 🏆 **πάνω από CubiCasa/Revit**: κατευθύνσεις που ο άνθρωπος ήδη έβαλε + πυξίδες ⇒ **πρόταση βορρά**
    (`estimateNorthFromCompass`): **κυκλικός** μέσος (ποτέ αριθμητικός — 350° και 10° δίνουν 180°), απόρριψη μίας
    εξαίρεσης >45° όταν υπάρχουν ≥3 δείγματα, και **μέτρο συμφωνίας** (κυκλική τυπική απόκλιση): >30° ⇒ «οι πυξίδες
    διαφωνούν», καμία πρόταση. Ο άνθρωπος δεν χρειάζεται να ξέρει πού είναι ο βορράς.
- **Μαγνητικός vs γεωγραφικός** (απόκλιση ~+5° Α στην Ελλάδα, 2026): **καμία διόρθωση WMM**. (α) Η πυξίδα κινητού μέσα
  σε κτίριο ξεφεύγει >20° σε ~15% των μετρήσεων, άρα τα 5° χάνονται στον θόρυβο· (β) όταν ο βορράς **εκτιμάται από τις ίδιες
  πυξίδες**, η απόκλιση **αλληλοαναιρείται** στην πρόταση κατεύθυνσης· (γ) όλα είναι προτάσεις που ελέγχει άνθρωπος.
  Το `GPSImgDirectionRef` συνεχίζει να διαβάζεται στον διακομιστή, αλλά ο πελάτης δεν το διακρίνει.
- 🔴 **Ποτέ αυτόματη εφαρμογή**: ούτε στη νέα τοποθέτηση. Η πρόταση φαίνεται με την τιμή της· «Χρήση» την περνά
  στο **πρόχειρο** — και αυτό σώζεται μόνο με «Αποθήκευση».

### 3.5 Ατομική αποθήκευση — ΕΝΑ PATCH για σημεία και βορρά (Φ5.2)

Ο χώρος εργασίας κρατά **ένα** πρόχειρο (`CaptureSurvey = { spots, north }`, `lib/listings/capture-survey.ts`) και σώζει
με **μία** πράξη. Στο γραφείο, δύο `usePropertyDeclaration` θα ήταν δύο PATCH με δύο κλειδώματα — το δεύτερο θα
σκόνταφτε στο `saving` του πρώτου και θα **χανόταν σιωπηλά**, ή η αγγελία θα έμενε **μισοαποθηκευμένη**.

**Λύση**: ο κύκλος ζωής εξήχθη σε `usePropertyDeclarationPatch<T>(propertyId, stored, equals, toPatch)` — αισιοδοξία,
κλείδωμα, επαναφορά και συμφιλίωση **μία φορά**, για δήλωση που πιάνει **N πεδία**. Το `PropertyDeclarationPatch`
είναι `Partial<Record<PropertyDeclarationField, unknown>>` — **κλειστό** σύνολο κλειδιών (η πόρτα είναι `.passthrough()`).
Το `usePropertyDeclaration` (ένα πεδίο) έγινε λεπτό περιτύλιγμά του. `useListingCaptureSurvey` = **ένα** `updateProperty`
με `publishedPhotoCaptureSpots` **και** `publishedFloorplanNorth`· το αισιόδοξο αποσύρεται μόνο όταν το έγγραφο
συμφωνήσει **και στα δύο**. Ο ιδιώτης γράφει τα δύο πεδία φόρμας στην ίδια πράξη (`form.setValue` ×2), και τα παίρνει
η **μία** αποθήκευση της φόρμας.

### 3.6 Η κάτοψη στον επεξεργαστή = η ΙΔΙΑ εικόνα που παραλαμβάνει το ράφι (Φ3.1, 2026-11-29)

Τα σημεία ζουν σε κανονικοποιημένες συντεταγμένες **της εικόνας** της κάτοψης. Ο κόσμος τα βλέπει πάνω στο `imagePath` του
ραφιού (`publishedDossierFiles`): η ίδια η εικόνα για φωτογραφία/εικόνα κάτοψης, το **PNG δημοσίευσης** για DXF/PDF
(ADR-922 §3.13, κομμένο στο μελάνι). Άρα ο επεξεργαστής **δείχνει ακριβώς αυτά τα pixels**. Μια δεύτερη απόδοση θα
μετατόπιζε κάθε σημείο δημόσια. Είναι η πρακτική Zillow/Matterport/Figma: ο επεξεργαστής σχεδιάζει πάνω στο rendition που σερβίρεται.

- **Ρίζα του σφάλματος** (μετρημένο 2026-11-29): το `captureSpotMaterialOf` έδινε για κάθε κάτοψη `{ kind: 'file' }`.
  Το `usePhotoSource` κατέβαζε τότε τα **ακατέργαστα** DXF/PDF σε `<img>` ⇒ «Η κάτοψη δεν φορτώθηκε».
- **Λύση**: το `CaptureSpotSourceEntry.image` (προαιρετικό) = τα bytes που δημοσιεύονται. Ο φάκελος το γεμίζει από το
  `imagePath` + `storagePlacement` του **ίδιου** επιλογέα με τον γραφέα, άρα δεν γράφτηκε δεύτερος κριτής. Νέα προέλευση
  `FocalPointPhoto.kind: 'guarded-path'`, που διαβάζεται από τον **φρουρούμενο proxy** (`fileDisplayUrl` χωρίς `downloadUrl` →
  `/api/storage/file/…`, κριτής `isOwnStorageCustody`). Δεν χρησιμοποιείται `getDownloadURL`, που δίνει μόνιμο token URL.
  Άγνωστη θέση Storage ⇒ `failed`.
- DXF/PDF χωρίς έτοιμο PNG **δεν δημοσιεύονται**, άρα δεν φτάνουν ποτέ στον επεξεργαστή. Η κατάστασή τους φαίνεται στη γραμμή
  του φακέλου (`rasterPreparing`/`rasterFailed`).
- **Γραφείο**: δεν επηρεάζεται. Κάτοψη φεύγει μόνο ως `isDeliverableAgencyImage`, άρα τα bytes του αρχείου (`kind: 'file'`) είναι ήδη εικόνα.
- Το ανοιχτό «νέα απόδοση ⇒ μετατοπισμένα σημεία» λύθηκε στο §3.7.

### 3.7 Συντεταγμένες στον χώρο της πηγής: τα σημεία επιβιώνουν μια νέα απόδοση (2026-11-29)

Το PNG δημοσίευσης **ξαναβγαίνει**: με νέα μέθοδο, όταν αλλάξει το σχέδιο DXF ή όταν αλλάξει το μελάνι. Κάθε φορά αλλάζει το
κόψιμο. Οι Zillow/Matterport ζητούν τότε ξανατοποθέτηση. Εδώ ισχύει η αρχή Figma/Revit: **η αλήθεια ζει στον χώρο του
εγγράφου**.

- **Το manifest** (ADR-922) καταγράφει `publishRaster.sourceFrame`, το ορθογώνιο της πηγής που δείχνει **ολόκληρο** το PNG:
  - `dxf-world`: μονάδες σχεδίου, y προς τα πάνω. Είναι ο αντίστροφος του **ενός** `tx/ty` του `serializeDxfSceneToSvg` (`worldFrame`).
  - `pdf-page`: κλάσματα της σελίδας 1, y προς τα κάτω. Βγαίνει από τα `trimOffsetLeft/Top` του `sharp.trim` + το περιθώριο.
  PNG χωρίς παράθυρο ⇒ `needsPublishRaster` ⇒ ξαναποδίδεται **χωρίς νέα μέθοδο**. Τα pixels είναι ίδια, άρα το
  `contentHash` και η ταυτότητα δεν αλλάζουν.
- **Η δήλωση** κρατά `PhotoCaptureSpot.frame?`, το παράθυρο τη στιγμή της τοποθέτησης. Το σφραγίζει το `placeSpot`.
  **Δεν** φεύγει στο κοινό: το `ListingCaptureSpot` δεν αλλάζει.
- **Ο ΕΝΑΣ κριτής** `lib/listings/capture-spot-frame.ts` → `reprojectCaptureSpot(spot, current)`:
  - `same`: ίδιο παράθυρο, ή κάποιο λείπει.
  - `moved`: μετατόπιση + ομοιόμορφη κλίμακα, ακριβής. Κατεύθυνση, πεδίο και βορράς μένουν ίδια, `frame = current`.
  - `displaced`: έξω από τη νέα εικόνα ή άλλος χώρος.
  Τον ρωτούν **και** ο επεξεργαστής **και** ο παραγωγός του ραφιού (`publishedDossierMediaSources`).
- **Επεξεργαστής**: το πρόχειρο ανοίγει επαναπροβεβλημένο, και η βάση του `dirty` είναι η επαναπροβεβλημένη δήλωση, οπότε
  σκέτο άνοιγμα δεν ζητά αποθήκευση. Τα `displaced` **μένουν** στο πρόχειρο, ώστε να μη χάνεται δεδομένο, και φαίνονται σε
  νέα ομάδα «Η κάτοψη άλλαξε». Το σημάδι τους δεν ζωγραφίζεται και το επόμενο κλικ τα ξανατοποθετεί.
- **Ράφι**: το `displaced` ⇒ `captureSpot: null`. Το σημείο κρύβεται δημόσια και δεν εμφανίζεται ποτέ σε λάθος δωμάτιο.
- **Γραφείο**: δεν επηρεάζεται, αφού οι κατόψεις του είναι εικόνες χωρίς παράθυρο.
- **Εκτός**: αντικατάσταση με άλλη έκδοση (`versions/promote` ⇒ νέα διαδρομή). Είναι άλλο σχέδιο, οπότε δεν υπάρχει
  εγγύηση ίδιων συντεταγμένων.

## 4. Φάσεις

| Φάση | Περιεχόμενο | Κατάσταση |
|---|---|---|
| **Φ1** | τομέας · πόρτες (γραφείο + ιδιοκτήτης) · μεταφορά στο ράφι · προβολή · δημόσιος τύπος | ✅ 2026-10-01 |
| **Φ2** | `conePath` → `lib/geometry/view-cone.ts` (κοινό με spatial-tour) · `CaptureSpotLayer` / `CaptureSpotMarkers` (SVG, μηδέν inline style) | ✅ 2026-10-01 |
| **Φ3** | επεξεργαστής (`CaptureSpotWorkspaceDialog`): κάτοψη + ταινία σε 4 ομάδες, κλικ = θέση, λαβή-στόχος = κατεύθυνση, λαβές κώνου = FOV, πληκτρολόγιο, **ένα πρόχειρο / μία αποθήκευση** · hosts γραφείου και φακέλου | ✅ 2026-10-01 |
| **Φ4** | δημόσια προβολή: lightbox με προηγ./επόμ./σάρωση + πάνελ «πού τραβήχτηκε» · σημεία στη σελίδα/κάρτα κατόψεων · `?photo=N` | ✅ 2026-10-01 |
| **Φ5.1** | FOV από EXIF (`/api/files/[fileId]/capture-facts`), διορθωμένο για όρθια φωτογραφία · κοινός χειριστής `owned-file-insight-route` με το `focal-point` | ✅ 2026-10-01 |
| **Φ5.2** | βορράς κάτοψης (δήλωση ανά κάτοψη: σύρσιμο βέλους · ρυθμιστής · **εύρεση από τις πυξίδες**) + πρόταση κατεύθυνσης από πυξίδα («Χρήση») · βέλος βορρά σε **κάθε** δημόσια κάτοψη · **ένα PATCH** (§3.5) | ✅ 2026-10-01 |

**Εκτός (ρητά)**: αυτόματη τοποθέτηση με AI (θέλει ουρά αναθεώρησης + μοντέλο εντοπισμού τύπου F3Loc — ξεχωριστό ADR) ·
isovist/χάρτης κάλυψης δωματίων (θέλει διανυσματική κάτοψη με δωμάτια — όταν οι κατόψεις έρθουν από DXF, `provenance: 'measured'`).

## 5. Επαλήθευση

- `src/lib/listings/__tests__/photo-capture-spot.test.ts` — ανάγνωση, κανονικοποίηση κατεύθυνσης, δημόσια μορφή, FOV από EXIF (οριζόντια/όρθια/όρια/σιωπή), πόρτα.
- `src/app/api/properties/[id]/__tests__/property-patch-capture-spots.test.ts` — Π1 έγκυρο · Π2 σκουπίδι απορρίπτεται · Π3 το υπάρχον όριο.
- `src/components/listings/__tests__/image-overlay-frame.test.tsx` — Π1 η σταθερά απαγορεύει τέντωμα (`w-fit` + `self-start`, όχι `inline-block`) · Π2 ο επεξεργαστής σημείων · Π3 ο επιλογέας εστίασης τη φορούν. ⚠️ Καρφώνει την **αιτία**· το κουτί το μετρά μόνο ο ζωντανός έλεγχος.
- `src/lib/geometry/__tests__/view-cone-reach.test.ts` — Ρ1 κύριες κατευθύνσεις ως τον τοίχο μείον περιθώριο · Ρ2 διαγώνια ως τον πρώτο τοίχο · Ρ3 μέσα στο περιθώριο ⇒ 0.
- `src/components/listings/capture-spots/__tests__/capture-spot-edit-handles.test.tsx` — Λ1 καμία λαβή έξω από την εικόνα · Λ2 η λαβή κοντεύει, η κατεύθυνση μένει.
- `src/components/listings/capture-spots/__tests__/capture-spot-layer.test.tsx` — +Λ5 δακτύλιος αφής σε pixel οθόνης, που ενεργοποιεί το ίδιο σημείο· μύτη/κώνος δεν τρώνε την αφή.
- `src/components/listing-detail/media/__tests__/listing-photo-capture-spots.test.tsx` — +Δ6 ο διάλογος έχει περιγραφή (οδηγία ← →).
- `src/lib/listings/__tests__/floorplan-north.test.ts` — Β1 ανάγνωση/δημόσιος αναγνώστης · Β2 πρόταση κατεύθυνσης · Β3 κυκλικός μέσος (350°+10° ⇒ 0°) · Β4 εκτίμηση (λίγα · συμφωνία με αναδίπλωση · εξαίρεση · διαφωνία) · Β5 η αποτύπωση ως **μία** δήλωση.
- `src/hooks/listings/__tests__/useListingCaptureSurvey.test.tsx` — Α1 **ένα** PATCH με τα δύο πεδία · Α2 αποτυχία ⇒ και τα δύο πίσω · Α3 το αισιόδοξο περιμένει **και τα δύο**.
- `src/components/listings/capture-spots/__tests__/capture-spot-workspace.test.tsx` — +Χ6 βορράς στο πρόχειρο/βέλος/αφαίρεση · Χ7 πυξίδα: χωρίς βορρά εξήγηση, με βορρά πρόταση **μόνο** με «Χρήση» · Χ8 εκτίμηση βορρά από δύο φωτογραφίες.
- `src/services/listings/__tests__/public-listing-capture-spots.test.ts` — +Σ6 ο βορράς **μόνο** στην κάτοψη που τον δήλωσε (ποτέ σε φωτογραφία, απόν ⇒ κανένα πεδίο) · Σ7 οι δύο παραγωγοί τον δένουν στο αρχείο. **Μεταλλάξεις** (`toListingImage` στον κλάδο κάτοψης · αριθμητικός αντί κυκλικού μέσου) ⇒ 5 κόκκινα, μετρημένο.
- `src/services/listings/__tests__/public-listing-capture-spots.test.ts` — Σ1 δείκτης χωρίς διαρροή ταυτότητας · Σ2 φωτογραφία πριν την κάτοψη · Σ3 ορφανό πέφτει · Σ4 καμία ψευδής αλλαγή · Σ5 και οι δύο παραγωγοί δένουν στο αρχείο. **Μετάλλαξη** (όλα τα σημεία στον δείκτη 0) ⇒ 2 κόκκινα, μετρημένο.

- `src/components/listings/capture-spots/__tests__/capture-spot-material.test.ts` — κάτοψη με εικόνα ραφιού ⇒ `guarded-path` στο PNG (με θέση Storage) · χωρίς ⇒ `file` · ταυτότητα = id αρχείου · φωτογραφίες/μοντέλα αμετάβλητα (§3.6).
- `src/components/listings/focal-point/__tests__/use-photo-source.test.ts` — `guarded-path` ⇒ URL proxy, καμία λήψη bytes, κανένα `getDownloadURL` · άγνωστη θέση ⇒ `failed` · κλειστό ⇒ τίποτα (§3.6).

- `src/lib/listings/__tests__/capture-spot-frame.test.ts` — `same` · DXF (y πάνω) / PDF (y κάτω) ακριβώς · κατεύθυνση/πεδίο αμετάβλητα · έξω/άλλος χώρος ⇒ `displaced` · χάρτες (τα `displaced` μένουν, κανένα ψευδές «άλλαξε») · ανάγνωση παραθύρου (§3.7).
- `svg-from-dxf-scene.test.ts` (`worldFrame` = ο αντίστροφος των ζωγραφισμένων συντεταγμένων) · `pdf-publish-rasterizer.server.test.ts` (παράθυρο σελίδας) · `publish-raster(.service).test.ts` (καταγραφή + `needsPublishRaster`) · `dossier-media-publication.test.ts` (επαναπροβολή / κρυφό) · `photo-capture-spot-edit.test.ts` (ομάδα `displaced`) (§3.7).

## 6. Changelog

- **2026-10-01** — Φ1: `photo-capture-spot.ts` · `declared-file-map.ts` (εξαγωγή από `photo-focal-point.ts`) · πόρτες γραφείου/ιδιοκτήτη · μεταφορά στο ράφι (`CarriedFacts` στο `public-shelf.service.ts`, ώστε κάθε νέα δήλωση να είναι μία γραμμή) · προβολή `withCaptureSpots` · `ListingImage.captureSpot`.
- **2026-10-01** — **Φ2**: `lib/geometry/view-cone.ts` (`conePath` μετακόμισε από το spatial-tour · `pointAlongHeading` · `headingTowards`) · `components/listings/capture-spots/CaptureSpotLayer.tsx` (σημεία με «μύτη» κατεύθυνσης για **κάθε** φωτογραφία, κώνος με το πραγματικό πλάτος για την τρέχουσα, χρώματα `--plan-*` κοινά με την περιήγηση).
- **2026-10-01** — **Φ3**: `lib/listings/photo-capture-spot-edit.ts` (καθαρές πράξεις — οι γωνίες σε **pixel**, ποτέ σε κλάσματα: σε κάτοψη 2:1 το `(+0,1; −0,1)` είναι 63,4°, όχι 45°) · χώρος εργασίας πίσω από όριο `next/dynamic` · **ένα πρόχειρο, μία αποθήκευση**: η δήλωση γραφείου κλειδώνει όσο γράφεται (`usePropertyDeclaration.saving`), άρα γραφή ανά σύρσιμο θα έχανε σιωπηλά αλλαγές · ομάδα «η κάτοψή τους αποσύρθηκε» (σημεία που δεν φαίνονται στο κοινό). Οι τύποι του χώρου εργασίας σε `capture-spot-types.ts`, ώστε η στατική κλειστότητα του route slice να **μην** περνά το όριο (μετρημένο: `mandates/new` 21.801 > 19.860 πριν τη διάσπαση). Αφαιρέθηκε `aria-label` από το κουμπί (WCAG 2.5.3 — το ορατό κείμενο είναι το όνομα). Μεταλλάξεις: χωρίς `stopPropagation` στα σημεία ⇒ το Χ5 κοκκινίζει.
- **2026-10-01** — **Φ4**: `lib/listings/listing-capture-spots.ts` (σημεία ανά κάτοψη, δεμένα στη σειρά του **lightbox**, μόνο κατόψεις που παρουσιάζονται, σταθερή «Κάτοψη N») · `ListingPhotoLightbox` (εξήχθη από τη σελίδα, πίσω από όριο `next/dynamic`: μετρημένο 1.015 > 521 bytes χωρίς αυτό) · `PhotoFloorplanPanel` (όλοι οι όροφοι μαζί, όπως η Zillow· «αυτή η φωτογραφία δεν έχει θέση» όταν ισχύει) · `ListingFloorplanWithSpots` στην κάρτα και στη σελίδα κατόψεων (σημείο ⇒ `/listing/[id]/photos?photo=N`) · `?photo=N` ζει στη διεύθυνση (`useListingPhotoParam`, `replaceState`, ανάγνωση με `useUrlQuery`).
- **2026-10-01** — **Φ5.1**: `services/listings/photo-capture-facts.ts` (`exifr` με `pick` **μόνο** εστιακής + κατεύθυνσης — ποτέ συντεταγμένες · όρθια **όπως τη βλέπει ο θεατής**, με `Orientation` 5–8) · `GET /api/files/[fileId]/capture-facts` · ο σκελετός «αλυσίδα κατοχής → bytes → απάντηση» εξήχθη σε `api/files/_shared/owned-file-insight-route.ts` (δεύτερος καταναλωτής μετά το `focal-point`)· οι φρουροί μένουν **ρητοί** σε κάθε `route.ts`, γιατί οι πύλες (3.78) διαβάζουν το αρχείο στατικά. Η αποτυχία δικτύου **δεν** απομνημονεύεται.
- **2026-10-01** — **Φ5.2**: `lib/listings/floorplan-north.ts` (δήλωση · `headingFromCompass` · `estimateNorthFromCompass` · `readListingNorthRad`) · `lib/listings/capture-survey.ts` (σημεία + βορράς ως **μία** δήλωση) · `lib/geometry/angle.ts` +`circularMeanRad`/`circularSpreadRad` · `lib/geometry/north-arrow.ts` (το περίγραμμα του βέλους **μετακόμισε** από το DXF `north-arrow-config.ts`, που το επανεξάγει· το `NorthArrowLeaf` ζητά πλέον τη διαδρομή από το `northArrowSvgPath` — ADR-040 changelog) · `usePropertyDeclarationPatch` (ο κύκλος ζωής για N πεδία, §3.5) · `useListingCaptureSurvey` · πόρτες `publishedFloorplanNorth` / `publishedFileFloorplanNorth` · `PublicShelfSource.northRad` → `CarriedFacts.declaredNorthRad` → `ListingImage.northRad` · `publishedDossierMediaSources` πήρε **δοχείο** `DossierMediaDeclaration` αντί για χάρτες σε σειρά ορισμάτων (μια αντιμετάθεση θα ήταν σιωπηλή) · UI: `FloorplanNorthArrow` (ένα σύμβολο, θεατής + επεξεργαστής με σύρσιμο) · `FloorplanNorthPanel` · `DegreeSlider` (εξήχθη από τον επιθεωρητή) · `use-north-estimate` (κατά απαίτηση, 4 αιτήματα ταυτόχρονα, κοινή μνήμη `loadCaptureFacts`) · `ListingFloorplanFigure` (βέλος σε **κάθε** δημόσια κάτοψη, με ή χωρίς σημεία) · χρώμα `PLAN_NORTH_CLASS` (μελάνι + λευκή άλω). Τα στοιχεία λήψης ζητούνται πλέον για **κάθε** επιλεγμένη φωτογραφία (όχι μόνο χωρίς θέση), ώστε η πρόταση πυξίδας να ισχύει και σε υπάρχουσα θέση — μία κλήση ανά αρχείο ανά συνεδρία.
- **2026-10-01** — **Φ5.2 ζωντανός έλεγχος — εύρημα #1 (κρίσιμο, σιωπηλή αλλοίωση δεδομένων).** Στον χώρο εργασίας το `<figure>`
  ήταν `inline-block` μέσα σε `flex-col` ⇒ μπλοκοποιήθηκε και **τεντώθηκε** στο πλάτος της στήλης, ενώ η εικόνα περιορίζεται από
  το ύψος (`max-h-[70vh]`). **Μετρημένο** (Chrome, 2400 CSS px, κάτοψη 1200×800): κουτί 1894 vs εικόνα 1176 ⇒ το SVG κεντράρει το
  `viewBox` ⇒ κλικ στο **κέντρο** της κάτοψης γράφτηκε `x = 0,195`. Ο επεξεργαστής φαινόταν σωστός (σημάδι και κλικ μετατοπίζονταν
  μαζί) και το βέλος βορρά κρεμόταν στο κενό· η δημόσια σελίδα θα έδειχνε το σημείο σε **άλλο δωμάτιο**. Το jsdom δεν το βλέπει.
  Ίδια κλάση με ADR-880 (24/09, κάθετος άξονας) ⇒ το αναλλοίωτο έγινε **μία** σταθερά `IMAGE_OVERLAY_FRAME_CLASS`
  (`components/listings/image-overlay-frame.ts`: `w-fit` + `self-start` + `mx-auto`), την οποία φορούν `CaptureSpotEditSurface` και
  `FocalPointSurface`. Test `components/listings/__tests__/image-overlay-frame.test.tsx` (Π1–Π3)· μετάλλαξη (πίσω στο `inline-block`)
  ⇒ Π2 κόκκινο, μετρημένο. Άλλα από τον έλεγχο: τα ωμά κλειδιά της καρτέλας 360° **δεν** αναπαράχθηκαν (namespace που αργούσε)·
  η δήλωση κάτοψης χρειάζεται και ταξινόμηση «Δημόσιο» (μαζικές ενέργειες) — η σήμανση «δεν φεύγει» έσβησε **ζωντανά**, όπως υπόσχεται.
- **2026-10-01** — **Φ5.2 ζωντανός έλεγχος — ολοκληρώθηκε** (Chrome υπολογιστή + Playwright Chromium 390×844 αφής). Επαληθευμένο: μετά το #1
  πλαίσιο = εικόνα = SVG σε **όλες** τις επιφάνειες (επεξεργαστής 1176×785 · κάρτα · `/floorplan` · πάνελ lightbox, **και** κάθετα)· κλικ στο
  σαλόνι ⇒ `0,403 / 0,736` (αναμενόμενο από τη θέση κλικ `0,404 / 0,738`)· σύρσιμο βέλους ⇒ 43° (ρυθμιστής + βέλος συμφωνούν)· «Εύρεση από
  τις πυξίδες» χωρίς EXIF πυξίδα ⇒ «βρέθηκαν 0», τίποτα δεν εφαρμόστηκε· **ΕΝΑ** PATCH ⇒ `publishedPhotoCaptureSpots` + `publishedFloorplanNorth`
  μαζί· `public_listings`: `floorplans[0].value.northRad` + `gallery[i].captureSpot.floorplanIndex`, **καμία** ταυτότητα αρχείου· σημείο ⇒
  `/photos?photo=N`, ← → ενημερώνουν `?photo` και `aria-current`· κινητό: καμία οριζόντια υπερχείλιση στις τρεις σελίδες. Ευρήματα:
  **#2** λαβή-στόχος / άκρες πεδίου κόβονταν στο άκρο της εικόνας (σημείο κοντά στον τοίχο ⇒ λαβή απρόσιτη στο ποντίκι) ⇒
  `reachInsideBox` στο `lib/geometry/view-cone.ts` (η λαβή **κοντεύει**, η κατεύθυνση μένει ίδια). **#3** βέλος βορρά σταθερά 56 px = 26% της
  κάρτας κάτοψης 213 px, πάνω σε δωμάτιο ⇒ `ARROW_BOX_CLASS` = 12% του σχεδίου, φραγμένο 24–56 px (καθαρό CSS, Tailwind 3 χωρίς container
  queries). **#4** σημεία 8×8 px στο κινητό (WCAG 2.5.8 ζητά 24) ⇒ αόρατος δακτύλιος αφής `TAP_RING_SCREEN_PX` με
  `vector-effect="non-scaling-stroke"` (pixel **οθόνης** χωρίς μέτρηση)· μύτη και κώνος `pointer-events-none` (η μύτη ζωγραφιζόταν πάνω
  από τον δακτύλιο και έτρωγε την αφή — μετρημένο). **#5** η Radix προειδοποιούσε ότι ο διάλογος του lightbox δεν έχει περιγραφή ⇒
  `DialogDescription` με την οδηγία ← → (`listing-detail:media.photosPage.keyboardHint`, el+en). Tests: `view-cone-reach.test.ts` (Ρ1–Ρ3) ·
  `capture-spot-edit-handles.test.tsx` (Λ1–Λ2) · `capture-spot-layer.test.tsx` +Λ5 · `listing-photo-capture-spots.test.tsx` +Δ6· μεταλλάξεις
  (χωρίς όριο λαβής · χωρίς δακτύλιο · χωρίς περιγραφή) ⇒ κόκκινα, μετρημένο. **Εκτός ADR-897, μόνο αναφορά**: ωμά κλειδιά στην καρτέλα
  ακινήτου (`tabs.labels.*`, `panel.*`, `upload.*` — namespaces που άλλοτε φορτώνουν κι άλλοτε όχι)· 4 μένουν μόνιμα, αλλά μόνο στο **κρυφό**
  native `<select>` της Radix (`aria-hidden`). Η κάτοψη της σελίδας `/floorplan` είναι `loading="lazy"` ενώ είναι το κύριο θέμα της σελίδας.
- **2026-10-01** — **Το πάνελ «πού τραβήχτηκε» έγινε ΟΥΔΕΤΕΡΟ ως προς την πηγή ([ADR-899](./ADR-899-on-demand-internal-image-derivatives.md) §4).**
  `ListingPhotoLightbox` → κοινό `components/shared/media/PhotoLightbox` (στενός `LightboxPhoto`) · `PhotoFloorplanPanel` μετακόμισε στο
  `shared/media` · νέα `FloorplanFigure` (εικόνα + βορράς + **μέτρηση** `naturalWidth/Height` όταν η πηγή δεν ξέρει διαστάσεις) και
  `FloorplanSpotsFigure` πάνω στο σχήμα `lib/media/photo-floorplan-spots.ts`. Τα `ListingPhotoLightbox` / `ListingFloorplanFigure` /
  `ListingFloorplanSpotsFigure` έμειναν ως προσαρμογείς **με τα ίδια props** (`toFloorplanSpotsEntry`, `listingFloorplanSource`)· το
  `ListingFloorplanImage` απορροφήθηκε στο `FloorplanFigure` (με τα σχόλιά του)· το νεκρό πλέον `floorplanSpotsOf` αφαιρέθηκε
  (`floorplanEntryOf`). Δεύτερος καταναλωτής: η γκαλερί της κεφαλίδας ακινήτου, με κατόψεις από `publishedFloorplans` +
  `publishedPhotoCaptureSpots` + `publishedFloorplanNorth` (`lib/properties/property-floorplan-spots.ts`). `listing-photo-capture-spots.test.tsx`
  πράσινο **χωρίς αλλαγή**.
- **2026-11-29** — **Φ3.1 (§3.6)** (έγκριση Giorgio, plan mode): οι κατόψεις DXF/PDF του φακέλου φορτώνουν στις «Θέσεις λήψης» μέσω
  του **PNG δημοσίευσης**, δηλαδή της ίδιας εικόνας που παραλαμβάνει το ράφι. Ρίζα: `kind: 'file'` ⇒ ακατέργαστα bytes σε `<img>`.
  Αλλαγές: `use-photo-source.ts` (+`guarded-path`, proxy) · `capture-spot-material.ts` (+`image`, `floorplanSourceOf`) ·
  `OwnerPropertyDossierCaptureSpots.tsx` (περνά `imagePath` + `storagePlacement`). Το γραφείο δεν αλλάζει. Νέα tests:
  `capture-spot-material.test.ts` · `use-photo-source.test.ts`, **δεν έτρεξαν**. tsc **δεν έτρεξε**. Ζωντανή δοκιμή **δεν έγινε**. Uncommitted.
- **2026-11-29** — **Φ3.1 επαλήθευση** (έγκριση Giorgio): jest `jest.config.js`, 4 suites (`capture-spot-material` · `use-photo-source` ·
  `photo-focal-point-control` · `capture-spot-workspace`) ⇒ **31/31 PASS**. Μετάλλαξη (κάθε κάτοψη πάλι `file`) ⇒ 1 κόκκινο, μετρημένο.
  Ζωντανά (`ownp_c06bc6a2…`, φάκελος `pdos_f16d8eba…`): 2 PDF + 1 DXF φορτώνουν στον χώρο εργασίας. Τα αιτήματα ήταν
  `/api/storage/file/…{.pdf,.dxf}.publish.png` ⇒ **200** ×3, **καμία** λήψη πρωτοτύπου. Οι κατόψεις τσεκαρίστηκαν «Δημοσίευση»
  προσωρινά στη φόρμα και η «Απόρριψη» τις επανέφερε· τίποτα δεν αποθηκεύτηκε. tsc **δεν έτρεξε**.
- **2026-11-29** — **§3.7 συντεταγμένες στον χώρο της πηγής** (έγκριση Giorgio, plan mode).
  - Νέα: `lib/listings/capture-spot-frame.ts` (ο κριτής + τύπος/σχήμα `SourceFrame`).
  - Γραφείς: `worldFrame` στο `svg-from-dxf-scene` / `dxf-raster-generator` · παράθυρο σελίδας στο `pdf-publish-rasterizer.server` ·
    `sourceFrame` στο manifest (`publish-raster.service`, φρουρός για «απόν»: το Admin SDK απορρίπτει `undefined`).
  - `publish-raster`: `publishRasterFrameOf` + `needsPublishRaster` για PNG χωρίς παράθυρο.
  - Δήλωση: `PhotoCaptureSpot.frame?` · `placeSpot(…, frame)` · ομάδα `displaced`.
  - Επεξεργαστής: πρόχειρο επαναπροβεβλημένο, `frame` στην κάτοψη/επιφάνεια/χειρονομίες.
  - Ράφι: `publishedDossierMediaSources`.
  - i18n: `groupDisplaced` / `displacedHint` (el + en).
  - Προβολή Functions: ξαναγεννήθηκε (1 αρχείο, `svg-from-dxf-scene`), χωρίς αλλαγή συμπεριφοράς στα Functions.
  - Επαλήθευση: jest **22 suites, 252/252 PASS**. Μεταλλάξεις: κριτής πάντα `same` ⇒ 8 κόκκινα · λάθος φορά y στο DXF ⇒ 3 κόκκινα.
  - Ζωντανά: και τα 3 PNG του φακέλου `pdos_f16d8eba…` πήραν `sourceFrame` αυτόματα (`method: 2` αμετάβλητο): DXF σε μονάδες
    σχεδίου, PDF σε κλάσματα σελίδας.
  - Δύο προϋπάρχοντα σφάλματα test της ομάδας Α βρέθηκαν και διορθώθηκαν: TDZ στο mock του `pdf-publish-rasterizer` και
    `extract().stats()` του sharp 0.35, που μετρά όλη την εικόνα. Τα pixels της παραγωγής ήταν σωστά.
  - tsc **δεν έτρεξε**. Uncommitted.
