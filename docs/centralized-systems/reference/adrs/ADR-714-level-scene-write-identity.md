# ADR-714 — Ταυτότητα εγγραφής επιπέδου↔σκηνής: το «Save Ticket»

**Κατάσταση:** Υλοποιημένο (2026-07-26)
**Σχετικά:** ADR-399 (cross-floor link guard — ο κανόνας που επεκτείνεται στο write path) ·
ADR-469 v1.2 (orphaned-target latch — συνυπάρχει) · ADR-293 (`canonicalScenePath` SSoT) ·
ADR-098 (debounce 2000ms) · ADR-459 Φ7 (`stripForeignFloorBim`) · ADR-505 §A (`isBimEntity` SSoT) ·
ADR-354 Phase B (`resetSceneSession`)

---

## 1. Πρόβλημα — απώλεια δεδομένων, όχι ενόχληση

Στις **2026-07-26** τα επίπεδα «1ος Όροφος» (`lvl_2a7ff5cc`) και «Ισόγειο» (`lvl_dabeb3bb`)
βρέθηκαν να δείχνουν **στο ίδιο** `sceneFileId` (`file_751f0286`, που ανήκει στο Ισόγειο).

Ένα φυσικό `.scene.json` — δύο όροφοι το γράφουν. **Όποιος σώζει τελευταίος σβήνει τον άλλο.**

Μετρημένο στο ίδιο το blob (read-only, Storage MCP):

| | Πριν | Μετά |
|---|---|---|
| DXF οντότητες | 1169 (1154 line / 9 text / 6 arc) | **0** |
| BIM οντότητες | 12 κολόνες | 12 κολόνες |
| layers | 7 | 4 (μόνο `TOPO-*`) |
| bounds | πραγματικά | `{min:{0,0}, max:{0,0}}` |

Όλες οι 12 εναπομείνασες οντότητες είχαν `layerId: lvl_2a7ff5cc` — δηλαδή **ο 1ος Όροφος
έγραψε πάνω στο Ισόγειο**. Υπήρχε σωστό, **ορφανό** FileRecord του 1ου (`file_90ee1df2`,
`entityId: flr_4275c4c9`) που κανένα επίπεδο δεν δείχνει.

**Η ενέργεια που το πυροδότησε ήταν απολύτως νόμιμη:** ο χρήστης φόρτωσε το **ίδιο**
`Ισόγειο 1.dxf` σε δύο ορόφους και πρόσθεσε ξεχωριστά BIM στοιχεία στον καθένα. Καμία
εισαγωγή, καμία επεξεργασία — μόνο εναλλαγές ορόφου και reload.

> ⚠️ Το «ίδιο αρχείο σε δύο ορόφους» **δεν προκάλεσε** τη ζημιά. **Αποκάλυψε** ότι ο όροφος
> δεν ήταν μέρος της ταυτότητας πουθενά στη διαδρομή εγγραφής.

## 1.1 Οι τέσσερις ρίζες

Καμία τους δεν είναι επαρκής μόνη της. Και οι τέσσερις μαζί παράγουν την καταστροφή.

### Ρίζα 1 — Ταυτότητα = όνομα αρχείου, όχι όροφος

`DxfFirestoreService.findExistingFileRecord` ρωτούσε `companyId + originalFilename`,
**χωρίς `entityId`**. Με δύο FileRecords ίδιου ονόματος επέστρεφε αυθαίρετα το ένα.

Και η `fileIdCacheRef` ήταν **keyed by σκέτο `fileName`**: ο πρώτος όροφος που έσωζε
«δίδασκε» στην cache το δικό του `fileId` και ο δεύτερος το κληρονομούσε.

Το σχόλιο ακριβώς από πάνω προέβλεπε το σενάριο — *«never by fileName to avoid cross-file
contamination when two files share the same originalFilename»* — και θωράκιζε το
`scenePathCacheRef`, **αφήνοντας εκτεθειμένη τη cache του `fileId`**, που είναι η κρισιμότερη
από τις δύο: καθορίζει **ποιο αρχείο γράφεται**.

### Ρίζα 2 — Το save σχεδιαζόταν με το ένα κλειδί και εκτελούνταν με το άλλο

| Πότε | Τι διαβαζόταν |
|---|---|
| Τ₀ (scheduling) | `fileName = currentFileNameRef.current` |
| **Τ₀ + 2000 ms** (μέσα στο `setTimeout`) | `fileId = injectedFileRecordIdRef.current` |

Μια εναλλαγή ορόφου στο ενδιάμεσο καλούσε `setFileRecordId(...)` → **ο όροφος Α
προγραμμάτιζε την εγγραφή και ο όροφος Β την εκτελούσε.**

Το `resetDxfAutoSaveTarget()` μηδένιζε τα refs αλλά **δεν** έκανε `clearTimeout`. Μόνο το
`resetSceneSession` (ADR-354, super-admin company switch) ακύρωνε pending save.

### Ρίζα 3 — Ο cross-floor guard ήταν μόνο στην ανάγνωση

`isCrossFloorSceneLink` καλούνταν **μόνο** στο load path. Το `linkSceneToLevel`, που **γράφει**
το `sceneFileId`, είχε έναν μόνο έλεγχο: `if (level?.sceneFileId === fileId) return` — καθαρή
idempotency, **μηδενικός έλεγχος ορόφου**.

Η λάθος σύνδεση γραφόταν ελεύθερα και ανακαλυπτόταν αργότερα, όταν το μόνο που μπορούσε να
γίνει ήταν να μείνει ο όροφος άδειος. **Ο φρουρός ήταν στη λάθος πλευρά της πόρτας.**

### Ρίζα 4 — Το `onSceneSaved` δενόταν στον όροφο της ΟΛΟΚΛΗΡΩΣΗΣ

```ts
setOnSceneSaved((fileId) => { if (currentLevelId) linkSceneToLevel(currentLevelId, …); });
}, [currentLevelId, linkSceneToLevel, setOnSceneSaved]);   // ← αντικαθίσταται σε κάθε εναλλαγή
```
Το save του Α τελείωνε μετά την εναλλαγή → καλούσε το **νέο** callback →
`linkSceneToLevel(όροφος Β, fileId του Α)`. **Εδώ γράφτηκε** το
`lvl_2a7ff5cc.sceneFileId = file_751f0286`.

### Ρίζα 5 — Ο loader ρωτούσε «έχει κάτι;» αντί «έχει DXF;» *(εντοπίστηκε 2026-07-27)*

> Οι Ρίζες 1-4 εξηγούν **πού** γραφόταν η ζημιά. Η Ρίζα 5 εξηγεί **γιατί υπήρχε ζημιά να γραφτεί.**

Μετά την v1.0 ο φρουρός `isDxfWipe` **χτυπούσε στο runtime** (`execute-scene-save.ts:184`,
«αποτροπή εγγραφής που μηδενίζει τη γεωμετρία DXF»). Σωστά — αλλά αυτό σήμαινε ότι η σκηνή στη
μνήμη **όντως** έχανε τα DXF της. Ο φρουρός ήταν το σύμπτωμα· η αιτία ήταν στο load path:

```ts
// useLevelSceneLoader.ts — ΠΡΙΝ
if (existingScene && existingScene.entities.length > 0) return;   // «έχει κάτι;»
```

Το `reconcileLoadedSceneBim` (**ADR-390 Φ4**) πετά το BIM του snapshot ως παράγωγο cache, και τα
per-entity Firestore subscriptions (floorId-keyed) το ξαναγεμίζουν **ασύγχρονα**. Αν αυτά
προλάβουν το load, η in-memory σκηνή είναι **μόνο-BIM**: `entities.length > 0` → ο loader την
έκρινε «φορτωμένη» → **το DXF δεν κατέβαινε ΠΟΤΕ από το Storage**. Στη συνέχεια το auto-save
έγραφε αυτή τη μόνο-BIM σκηνή πάνω από το αρχείο — δηλαδή **παρήγαγε** ακριβώς την εγγραφή που
μπλοκάρει ο `isDxfWipe`.

**Fix:** η σωστή ερώτηση, με το **ίδιο SSoT που χρησιμοποιεί ο φρουρός**:

```ts
// ΜΕΤΑ
if (existingScene && countDxfEntities(existingScene) > 0) return;  // «έχει DXF;»
```

Ίδιο μοτίβο με το **ADR-469** («έχει κάτι;» → «έχει BIM;»), κατοπτρικά. Κρίσιμο ότι load και
guard μοιράζονται τον **ίδιο** ορισμό του «DXF»: δύο ορισμοί θα ξανάνοιγαν το κενό. Δεν
δημιουργείται re-fetch loop — το `loadedSceneLevelsRef` κρατά την προσπάθεια one-shot ακόμη κι
όταν το αρχείο όντως δεν έχει DXF οντότητες.

⚠️ **Μην «χαλαρώσεις» τον `isDxfWipe` για να πάψει να εμφανίζεται το μήνυμα.** Είναι σήμα, όχι
θόρυβος: αν ξαναχτυπήσει, κάποιος καταναλωτής ξαναρώτησε λάθος ερώτηση.

### 1.2 Γιατί δεν έπιασε το δίχτυ ασφαλείας

```ts
const isEmptyScene = scene.entities.length === 0;   // incident 2026-06-08
```
Η καταστροφική σκηνή είχε **12 κολόνες** ⇒ `12 > 0` ⇒ πέρασε και έγραψε 12 πάνω από 1181.

Ο φρουρός ρωτούσε **«είναι κενό;»** αντί για **«χάνεται ό,τι υπάρχει;»**.

---

## 2. Απόφαση

### 2.1 Το αμετάβλητο

> **Ένα save γράφει πάντα στο αρχείο του ορόφου που το γέννησε· ένα `sceneFileId` δεν αλλάζει
> ποτέ σε αρχείο άλλου ορόφου· ένα auto-save δεν μηδενίζει ποτέ τη DXF γεωμετρία μιας
> αποθηκευμένης σκηνής.**

### 2.2 Το μοντέλο δεδομένων: ένα DXF ανά όροφο

Απόφαση Giorgio (2026-07-26). Κάθε όροφος έχει **δικό του** FileRecord και **δικό του**
`.scene.json`, ακόμη κι όταν το αρχείο-πηγή είναι το ίδιο. Το σύστημα ήδη δημιουργούσε σωστά
ξεχωριστά FileRecords (`file_751f0286` / `file_90ee1df2`) — η αστοχία ήταν αποκλειστικά στο
ποιο από τα δύο διάλεγε η διαδρομή εγγραφής.

Απορρίφθηκε το μοντέλο Revit *linked model* / ArchiCAD *Hotlink* (N:M αρχείο↔όροφος): δεν
χρειάζεται όσο κάθε όροφος διατηρεί ανεξάρτητο snapshot, και θα εισήγαγε επίπεδο έμμεσης
αναφοράς χωρίς αντίκρισμα.

### 2.3 Ο μηχανισμός: Save Ticket

Revit (transaction με ρητό document target), Figma (κάθε operation φέρει το `fileKey` της),
ArchiCAD Teamwork (reserve-before-write) συγκλίνουν στην ίδια αρχή:

> **Το save φέρει μαζί του τον προορισμό του, αντί να τον διαβάζει από μεταβλητό ambient
> state τη στιγμή της εκτέλεσης.**

Το `SceneSaveTicket` (`hooks/scene/scene-save-ticket.ts`) είναι `Object.freeze`-αρισμένο και
παγώνει στο Τ₀ **ολόκληρη** την ταυτότητα: `levelId`, `floorId`, `companyId`, `userUid`,
`fileId`, `fileName`, `canonicalScenePath`, `saveContext`, `scene`.

Ο executor (`hooks/scene/execute-scene-save.ts`) **δεν διαβάζει κανένα `*Ref.current`**.

**Πλεονέκτημα έναντι του προφανούς «ακύρωσε το pending save στην εναλλαγή ορόφου»:
καμία απώλεια δουλειάς.** Το save του Α ολοκληρώνεται σωστά στον Α ακόμη κι αν ο χρήστης
βρίσκεται ήδη στον Β. Δεν χρειάζεται καν ακύρωση.

### 2.4 Πέντε στρώματα άμυνας

| # | Στρώμα | Πού | Τι σταματά |
|---|---|---|---|
| 1 | Παγωμένο ticket | `scene-save-ticket.ts` | Ρίζες 2 + 4 |
| 2 | Floor-scoped resolution | `findFloorFloorplanFileRecord` | Ρίζα 1 |
| 3 | Floor-scoped cache key | `${floorId}::${fileName}` | Ρίζα 1 (cache) |
| 4 | Write-side cross-floor guard | `executeSceneSave` + `linkSceneToLevel` | Ρίζα 3 (client) |
| 5 | **Server-side guard** | `/api/dxf-levels` PATCH/POST → **409** | Ρίζα 3 (μη παρακάμψιμο) |
| 6 | `isDxfWipe` | `executeSceneSave` | §1.2 |

Το **5** είναι το μόνο που δεν παρακάμπτεται: ο client δεν είναι έμπιστος. Χρησιμοποιεί το
**ίδιο pure predicate** `isCrossFloorSceneLink` (ADR-399) — dependency-free, άρα εκτελείται
αυτούσιο και στον διακομιστή. **Ένας ορισμός, δύο σημεία επιβολής.**

### 2.5 `isDxfWipe` — γιατί «μηδέν» και όχι ποσοστό

```ts
isDxfWipe(next, baseline) := baseline > 0 && countDxfEntities(next) === 0
```

Το αποτύπωμα της ζημιάς είναι ακριβώς **«DXF → 0 ενώ το BIM επιβιώνει»**, γιατί το BIM
ξαναγεμίζει από τα per-entity Firestore docs ενώ η DXF γεωμετρία ζει **μόνο** στο blob.

Ποσοστιαίο κατώφλι θα εισήγαγε false positives σε νόμιμες μαζικές διαγραφές. Το «έπεσε στο
απόλυτο μηδέν ενώ πριν υπήρχε» είναι **ντετερμινιστικό** και πρακτικά αδύνατο ως πρόθεση
χρήστη. Με άγνωστο baseline (`0`) επιστρέφει `false` — γνήσιο πρώτο save δεν μπλοκάρεται ποτέ.

Ο διαχωριστής DXF↔BIM είναι το υπάρχον SSoT `isBimEntityType` (`types/entities.ts`) — **καμία
δεύτερη λίστα τύπων**, όπως και στο `export/core/export-entity-scope.ts` (ADR-505 §A).

### 2.6 Θεραπεία παλαιών λάθος συνδέσμων

Απόφαση Giorgio: **αυτόματη αποσύνδεση + ειδοποίηση**. Όταν το load path πιάσει cross-floor
link, εκτός από την προστασία της σκηνής κάνει PATCH `sceneFileId: null` και εμφανίζει
`scene.crossFloorLinkCleared`. **Καμία σκηνή δεν διαγράφεται — μόνο ο λάθος σύνδεσμος.**

Χωρίς αυτό ο όροφος έμενε μόνιμα «άδειος με προειδοποίηση» και κάθε συνεδρία ξαναέτρεχε το
ίδιο αποτυχημένο load.

### 2.7 Object Versioning (υποδομή)

Το bucket ήταν `Suspended` — **γι' αυτό δεν υπήρχε τίποτα να ανακτηθεί**. Ενεργοποιείται
versioning + lifecycle 30 ημερών (`scripts/storage-lifecycle-30d.json`), το ισοδύναμο του
Revit `.0001.rvt` backup και του Figma version history.

> ⚠️ **ΔΙΟΡΘΩΣΗ ADR vs πραγματικότητα (μετρημένο 2026-11-29):** το versioning του bucket
> `pagonis-87766.firebasestorage.app` είναι **Suspended**. Η ενεργοποίηση που περιγράφει αυτή η
> ενότητα **δεν** ισχύει σήμερα. Το περιστατικό της §2.9 ανακτήθηκε μόνο χάρη στο **soft delete
> 7 ημερών**. Η ενεργοποίηση εκκρεμεί ως ξεχωριστή, εγκεκριμένη αλλαγή υποδομής (ιστορικό εκδόσεων).

### 2.8 Ρητό άδειασμα — ο χρήστης έσβησε, δεν χάσαμε (2026-11-14)

**Εύρημα (ADR-941 §8.3, ζωντανά δύο φορές):** Delete της τελευταίας οντότητας ή Ctrl+Z
εισαγωγής σε άδειο όροφο **δεν αποθηκευόταν ποτέ, σιωπηλά** ⇒ μετά την ανανέωση γύριζε το
παλιό· όροφος δεν άδειαζε ποτέ. Μπλόκαραν **και τα δύο** στρώματα: `!isEmptyScene` στον hook
(καμία προγραμματισμένη εγγραφή) και `isDxfWipe` στον executor (DXF → 0 με baseline > 0 — οι
γραμμές/κείμενα της εισαγωγής PDF είναι DXF). Και τα δύο ρωτούν «πόσα έμειναν;», όχι «γιατί».

**Απόφαση: πράξη, όχι αριθμός** (Google Docs / Figma: το «διέγραψα τα πάντα» είναι πράξη με
πρόθεση και σώζεται· η άμυνα είναι ότι κατάσταση που **δεν** προήλθε από πράξη χρήστη δεν
γράφεται). Στο `setLevelSceneWithAutoSave` η μετάβαση `previous → next` κρίνεται **πριν**
γραφτεί η νέα σκηνή (`hooks/scene/explicit-emptying.ts`, καθαρό):

```ts
isExplicitDxfEmptying(prev, next, origin) :=
  origin === 'local-edit' && countDxfEntities(prev) > 0 && countDxfEntities(next) === 0
```

Η πρόθεση **μένει ανά επίπεδο** (debounce: άδειασμα + κολόνα μέσα στα 2″ ⇒ το ticket κουβαλά
ακόμη σκηνή χωρίς DXF) και σβήνει με `load` του επιπέδου, με επιστροφή γεωμετρίας ή με
`resetSceneSession`. Το ticket τη φέρει ως `explicitEmptying` (ίδιο μοτίβο με το `birth`)·
μόνο τότε περνούν ο `!isEmptyScene` και ο `isDxfWipe`.

**Γιατί δεν ξανανοίγει τα περιστατικά:** 2026-06-08 (αποτυχημένη φόρτωση ⇒ άδεια σκηνή) — η
μετάβαση είναι `load`, και ο loader ήδη μηδενίζει τον στόχο (`resetDxfAutoSaveTarget`) ·
2026-07-26 / Ρίζα 5 (σκηνή μόνο-BIM, τα DXF δεν κατέβηκαν) — η προηγούμενη σκηνή είχε **ήδη**
μηδέν DXF ⇒ καμία μετάβαση δεν τα αφαίρεσε ⇒ μπλοκάρει όπως πριν. Σημαία «φορτώθηκε» αντί για
μετάβαση **απορρίφθηκε**: στη Ρίζα 5 ο όροφος είχε φορτωθεί, άρα θα άφηνε την εγγραφή.

**Ανοιχτό (σκόπιμα εκτός):** όροφος **χωρίς** DXF όπου ο χρήστης σβήνει την τελευταία BIM
οντότητα ⇒ ο `!isEmptyScene` εξακολουθεί να μην προγραμματίζει εγγραφή. Το BIM σώζεται από τα
δικά του per-entity docs· μένει μόνο μπαγιάτικο BIM στο blob (το διαβάζει η 3Δ πολλών ορόφων,
ADR-399). Δεν διευρύνθηκε χωρίς απόφαση.

### 2.9 Ταυτότητα ΕΓΓΡΑΦΟΥ, όχι μόνο ορόφου — η εισαγωγή δεν γράφει ποτέ πάνω στο ανοιχτό σχέδιο (2026-11-29)

**Περιστατικό (ζωντανή δοκιμή ADR-922 §3.11).** Viewer ανοιχτός στο «1ος Όροφος» (σχέδιο Σμύρνης,
57 οντότητες). «Enhanced DXF Import» → όροφος SP → `regression.dxf`. Ο διάλογος αποθήκευσε σωστά
στον SP **και** έστειλε το αρχείο στο `handleFileImportWithEncoding(file)` **χωρίς στόχο** ⇒ ενεργό
επίπεδο ⇒ `commitImportedScene` (`local-edit`) ⇒ το ticket πάγωσε `fileId` = το αρχείο **του ανοιχτού
επιπέδου** ⇒ 57 → 7 οντότητες. Ανακτήθηκε μόνο από το soft delete.

**Γιατί κανένα από τα έξι στρώματα δεν το είδε.** Όλα ρωτούν «**ποιος όροφος**;». Εδώ ο όροφος ήταν
σωστός· λάθος ήταν το **έγγραφο**. Ο `isDxfWipe` δεν χτυπά (7 > 0).

**Η αρχή (Revit · Figma · ISO 19650).** Revit: η εισαγωγή πάει στη ρητή όψη/στάθμη. Figma: κάθε
operation φέρει το `fileKey` του εγγράφου που άνοιξες. ISO 19650 / ADR-862: αντικατάσταση = **νέα
αναθεώρηση** + η παλιά αρχειοθετείται, ποτέ υπεργραφή. Τρία ανεξάρτητα στρώματα:

| # | Στρώμα | Πού | Τι εγγυάται |
|---|---|---|---|
| 7 | **Μία πόρτα στόχευσης** | `useViewerImportComplete` (`ui/components/level-panel-hooks.ts`) | Οδηγός ribbon + «Enhanced Import» + πάνελ επιπέδων περνούν από το ΙΔΙΟ `useFloorplanImportComplete` (ADR-420): επίπεδο του επιλεγμένου ορόφου, μετάβαση, εισαγωγή **εκεί**. Ο διάλογος δεν αγγίζει πια τον ανοιχτό καμβά (ούτε `resetScene` στο PDF). |
| 8 | **Εισαγωγή = νέο έγγραφο** | `openImportDocumentTarget` (`systems/levels/level-file-less-target.ts`) | Εισαγωγή χωρίς δικό της FileRecord γεννά **νέο** (enterprise id, στόχος γέννησης ADR-913)· **ποτέ** το αρχείο του επιπέδου. Χωρίς κάτοχο ⇒ άρνηση (`callbacks.importNoDocumentOwner`). Εκκρεμής εισαγωγή κρατά τον στόχο της απέναντι στο `levels` snapshot (`pendingImportTargetDecision`). |
| 9 | **CAS «πηγή σκηνής»** | `isSceneSourceMismatch` (`scene-save-ticket.ts`) + `executeSceneSave` | Το ticket φέρει `sceneSourceFileId` (έγγραφο που φόρτωσε ο loader ή άνοιξε η εισαγωγή)· εγγραφή σε **άλλο** έγγραφο ⇒ `blocked: 'scene-source-mismatch'` + `scene.sceneSourceMismatchBlocked`. Πρώτος φρουρός, χωρίς δίκτυο. Άγνωστη πηγή ⇒ καμία κρίση (fail-safe). |

**Σύνδεση + αρχειοθέτηση σε ΕΝΑ σημείο** (`systems/levels/level-scene-link.ts` →
`switchLevelSceneFile`). Η προηγούμενη έκδοση αρχειοθετείται **μόνο** μετά από επιτυχή σύνδεση —
πριν, το `link` επέστρεφε `void` και η αρχειοθέτηση έτρεχε ακόμη κι αν απέτυχε. Ο κανόνας ζει μέσα
στη συνάρτηση (όχι στο hook), ώστε η άγκυρα να εκτελεί τον ίδιο κώδικα που τρέχει. Για νέο έγγραφο
η σύνδεση γίνεται στην πρώτη αποθήκευση (`onSceneSaved`), γιατί η `PATCH /api/dxf-levels` απαιτεί
υπαρκτό αρχείο.

**Belt-and-suspenders: επιβεβαίωση.** «Άνοιξε εδώ» (χωρίς ρητό στόχο: legacy modal, `.tek`,
`dxf:import-file`) σε επίπεδο με DXF γεωμετρία ⇒ `LevelReplaceConfirmDialog` με αριθμούς, και ότι η
τρέχουσα έκδοση **κρατιέται**. Ο ρητός στόχος του οδηγού έχει ήδη δική του ερώτηση.
⚠️ Ο διάλογος είναι χτισμένος στο SSoT `ConfirmDialog` (Radix AlertDialog, ADR-003), **όχι** σε δικό
του portal: ανοίγει πάνω από το modal εισαγωγής (Radix Dialog), που βάζει `pointer-events: none` στο
`<body>`. Μετρημένο ζωντανά: το αρχικό portal το κληρονομούσε ⇒ το «Άκυρο» δεν δεχόταν κλικ και το κλικ
έπεφτε στο κουμπί μονάδων από κάτω (άλλαζε σιωπηλά τις μονάδες σε «Πόδια»).

**Ζωντανή επαλήθευση (2026-11-29, dev, Firestore/Storage πριν/μετά).**
(1) Ενεργό κενό «Πρόχειρο 7» → Enhanced → SP: νέο `files` + νέο επίπεδο SP, μετάβαση καμβά, το
πρόχειρο ανέγγιχτο. (2) Ενεργό «1ος Όροφος» (57) → Enhanced → SP: μετάβαση στο SP, md5/generation του
`file_5eb60a3d` **αμετάβλητα**, το προηγούμενο αρχείο του SP `SUPERSEDED` με `supersededByFileId`.
(3) Ενεργό «1ος Όροφος» → legacy → διάλογος «57 οντότητες» → Άκυρο: καμία εγγραφή, κανένα upload.
(4) «Αντικατάσταση» σε δοκιμαστικό επίπεδο: σειρά δικτύου `cad-files` → `PATCH dxf-levels` → `POST …/cde`.

**Γνωστά όρια (σκόπιμα).** (α) Το «Enhanced Import» ανοίγει στον καμβά **μόνο** κάτοψη ορόφου: για
ακίνητο/κτίριο αποθηκεύει αλλά δεν αγγίζει τον καμβά — το `Unit` του διαλόγου δεν φέρει όροφο και το
`BuildingFloorplanService` δεν επιστρέφει ενιαία ταυτότητα εγγράφου. (β) Αν ο άνθρωπος αλλάξει
επίπεδο και επιστρέψει **πριν** την πρώτη αποθήκευση νέου εγγράφου, ο στόχος κλείνει (`'reset'`):
η σκηνή μένει στη μνήμη αναποθήκευτη, το παλιό αρχείο ανέγγιχτο.

### 2.10 «Σχέδιο DXF» = DXF χωρίς παράγωγα τοπογραφίας — μία προβολή για εγγραφή ΚΑΙ φρουρούς (2026-11-29)

Η αποθήκευση (`execute-scene-save.ts`) γράφει πλέον
`withoutDerivedTopoProducts(stripForeignFloorBim(scene, floorId))`: οι ισοϋψείς, οι ετικέτες υψομέτρων
και το footprint επιφάνειας **δεν** μπαίνουν στο blob, γιατί ξαναχτίζονται από την αποτύπωση σε κάθε
φόρτωση (ADR-650 §M10g). Ο `isDxfWipe` και το `dxfCount` του outcome μετρούν ήδη τη σκηνή **προς
εγγραφή**, άρα `countDxfEntities` / `isDxfWipe` **δεν άλλαξαν**.

**Ο κανόνας:** κάθε μέτρηση που **συγκρίνεται** με ό,τι γράφεται μετρά την ΙΔΙΑ προβολή —
`countDrawingDxfEntities` (`scene-save-ticket.ts`, δίπλα στο `countDxfEntities`):

| Σημείο | Τι θα έσπαγε με το παλιό «DXF» |
|---|---|
| baseline στη φόρτωση (`useLevelSceneLoader`) | παλιό blob με ψημένες ισοϋψείς ως μόνο DXF ⇒ baseline > 0, εγγραφή 0 ⇒ **ψευδές `dxf-wipe` για πάντα** |
| «έχει ήδη σχέδιο;» του loader | ο reconciler γράφει ισοϋψείς σε κενή σκηνή ⇒ «έχει DXF» ⇒ το αρχείο δεν κατεβαίνει ποτέ ⇒ η πρώτη επεξεργασία γράφει 0 με baseline 0 ⇒ **απώλεια** |
| ρητό άδειασμα (§2.8, `explicit-emptying.ts`) | ο χρήστης σβήνει όλη την κάτοψη, οι ισοϋψείς μένουν ⇒ δεν αναγνωρίζεται άδειασμα ⇒ ψευδές μπλοκάρισμα |
| ερώτηση αντικατάστασης (§2.9) | «57 οντότητες» όπου οι 8 ήταν ισοϋψείς — ο άνθρωπος αποφασίζει πάνω σε λάθος αριθμό |

Κριτήριο: `isDerivedTopoProduct` (`systems/topography/contour-entity-ids.ts`) — **μία** λίστα ονομάτων
layer, παραγόμενη από τη λίστα ισοϋψών + `TOPO-SURFACE`.

---

## 3. Αρχεία

| Αρχείο | Ρόλος |
|---|---|
| `hooks/scene/scene-save-ticket.ts` | **νέο** — pure· ticket + `countDxfEntities` + `isDxfWipe` |
| `hooks/scene/execute-scene-save.ts` | **νέο** — async executor· μηδενική πρόσβαση σε refs |
| `hooks/scene/explicit-emptying.ts` | **νέο (v1.3)** — pure· ρητό άδειασμα από τη μετάβαση previous → next (§2.8) |
| `hooks/scene/useAutoSaveSceneManager.ts` | παγώνει το ticket στο Τ₀· floor-scoped cache key |
| `systems/levels/hooks/useLevelSceneLoader.ts` | `setLevelFloorScope`· baseline· write guard· θεραπεία |
| `services/dxf-firestore.service.ts` | `findFloorFloorplanFileRecord`· `getFileFloorScope` (πηγή σκηνής = `fileRecordSceneSource`, v1.4) |
| `app/api/dxf-levels/dxf-levels.handlers.ts` | server-side 409· ξαναπετά τα `ApiError` |
| `i18n/locales/{el,en}/dxf-viewer.json` | `scene.*` μηνύματα (N.11)· v1.6: `scene.sceneSourceMismatchBlocked`, `callbacks.importNoDocumentOwner` |
| `systems/levels/level-scene-link.ts` | **νέο (v1.6)** — σύνδεση επιπέδου↔αρχείου + αρχειοθέτηση μόνο μετά από επιτυχές link (§2.9) |
| `systems/levels/level-file-less-target.ts` | v1.6: `openImportDocumentTarget` · `pendingImportTargetDecision` (§2.9) |
| `systems/levels/level-replace-confirm-store.ts` + `ui/dialogs/LevelReplaceConfirmDialog.tsx` | **νέα (v1.6)** — επιβεβαίωση «άνοιξε εδώ» (§2.9) |
| `ui/components/level-panel-hooks.ts` | v1.6: `useViewerImportComplete` — η μία πόρτα εισαγωγής (§2.9) |

**N.7.1:** ο executor εξήχθη και για μέγεθος — η `setLevelSceneWithAutoSave` ήταν **154
γραμμές** με ~107 μέσα στο `setTimeout` (όριο: 40).

### 3.1 Παρενέργεια που διορθώθηκε

Το `catch` του `handleUpdateDxfLevel` **κατάπινε** κάθε `ApiError` και το μετέτρεπε σε
αδιάκριτο **500**. Το 409 του guard θα έφτανε στον χρήστη ως «κάτι έσπασε» αντί για «αυτό
απαγορεύεται και να γιατί». Προστέθηκε `if (error instanceof ApiError) throw error`, όπως
έκανε ήδη ο create handler.

---

## 4. Tests

| Suite | Τι κλειδώνει |
|---|---|
| `scene-save-ticket.test.ts` (10) | freeze· `isDxfWipe` στο **πραγματικό** σενάριο (1169→0 με 12 BIM)· fail-safe |
| `execute-scene-save-floor-scope.test.ts` (8) | **εναλλαγή ορόφου μέσα στο debounce δεν ανακατευθύνει την εγγραφή**· cross-floor block· cached path ≠ ιδιοκτησία· floor-scoped resolution |
| `cross-floor-guard.test.ts` (8) | server 409/404· null πάντα επιτρεπτό· κρίση με τον όροφο **μετά** το PATCH |
| `level-import-document-identity.test.ts` (9, v1.7) | `isSceneSourceMismatch` · `openImportDocumentTarget` (νέα ταυτότητα, fail-closed χωρίς κάτοχο) · `pendingImportTargetDecision` (ποτέ επιστροφή στο παλιό `sceneFileId`) |
| `level-scene-link.test.ts` (6, v1.7) | αρχειοθέτηση **μόνο** μετά από `'linked'`, και **μετά** το PATCH· failed/offline/cross-floor/already-linked ⇒ καμία αρχειοθέτηση. Μετάλλαξη (αφαίρεση φρουρού) ⇒ 3 κόκκινα |

Σύνολο επηρεαζόμενων: **20 suites / 221 tests πράσινα**.

---

## 5. Changelog

- **2026-11-29 — v1.9 (αναβάθμιση μορφής στο άνοιγμα, Opus 5.5, `main`).** Νέα `SceneWriteOrigin` = `'format-upgrade'` (`originSchedulesAutoSave` ⇒ `true`): η ΜΙΑ εγγραφή που ξαναγράφει blob παλιάς μορφής περνά από τον **ίδιο** executor και **όλους** τους φρουρούς του (CAS πηγής §2.9, wipe guard, cross-floor) — καμία παράκαμψη. Ο loader (`useLevelSceneLoader`) την ζητά μέσα στο ίδιο `requestAnimationFrame` που απελευθερώνει τον φρουρό φόρτωσης, μόνο αν η φόρτωση δεν ακυρώθηκε (αλλαγή επιπέδου ⇒ abort ⇒ καμία εγγραφή σε ξένο στόχο). Απόφαση/ιδεμπότητα: `systems/levels/level-scene-format-upgrade.ts`. Επαλήθευση: ADR-650 v47.
- **2026-11-29 — v1.8 (§2.10 «σχέδιο DXF» χωρίς παράγωγα τοπογραφίας, Opus 5.5, `main`).** Η αποθήκευση αφαιρεί τα παράγωγα τοπογραφίας (`withoutDerivedTopoProducts`)· νέο `countDrawingDxfEntities` στην ΙΔΙΑ προβολή για baseline φόρτωσης, πρόωρη έξοδο του loader, ρητό άδειασμα και ερώτηση αντικατάστασης. `countDxfEntities` / `isDxfWipe` αμετάβλητα. Αρχεία: `execute-scene-save.ts` · `scene-save-ticket.ts` · `explicit-emptying.ts` · `useLevelSceneLoader.ts` · `useDxfViewerCallbacks.ts` · `level-replace-confirm-store.ts` (σχόλιο).

- **2026-11-29 — v1.7 (§2.9 ζωντανή επαλήθευση + διόρθωση διαλόγου, Opus 5.5, `main`).** Τα τέσσερα σενάρια της §2.9 επαληθεύτηκαν ζωντανά με Firestore/Storage πριν/μετά (όλα ✅). Εύρημα: το «Άκυρο» του `LevelReplaceConfirmDialog` **δεν δεχόταν κλικ** (portal κάτω από `pointer-events: none` του Radix modal· το κλικ άλλαζε τις μονάδες του modal από κάτω) ⇒ ο διάλογος ξαναχτίστηκε στο SSoT `ConfirmDialog` και ξαναδοκιμάστηκε ζωντανά. Ο κανόνας «αρχειοθέτηση μόνο μετά από επιτυχή σύνδεση» μεταφέρθηκε από το hook στο `switchLevelSceneFile` (`level-scene-link.ts`). Νέες άγκυρες: `level-import-document-identity.test.ts` + `level-scene-link.test.ts`. Tests: **45 suites / 481 tests πράσινα** (scene + levels + ui/components + hooks/files)· tsc όχι (N.17).

- **2026-11-29 — v1.6 (§2.9 ταυτότητα ΕΓΓΡΑΦΟΥ, Opus 5.5, `main`).** Αφορμή: το «Enhanced Import» υπεργράφει το σχέδιο του ανοιχτού επιπέδου (57 → 7, ανάκτηση από soft delete). Τρία νέα στρώματα: **(7)** μία πόρτα στόχευσης `useViewerImportComplete` για οδηγό ribbon + Enhanced + πάνελ· **(8)** εισαγωγή χωρίς FileRecord = νέο έγγραφο (`openImportDocumentTarget`), και εκκρεμής εισαγωγή δεν σκεπάζεται από το παλιό `sceneFileId` (`pendingImportTargetDecision` — εύρημα ανάγνωσης κώδικα: κάθε `levels` snapshot ξανάστρεφε τον στόχο στο παλιό αρχείο)· **(9)** CAS `sceneSourceFileId` / `'scene-source-mismatch'`. Σύνδεση + αρχειοθέτηση σε ένα σημείο (`level-scene-link.ts`, αρχειοθέτηση **μόνο** μετά από επιτυχές link). Επιβεβαίωση «άνοιξε εδώ» με αριθμούς. `FloorFloorplanService.saveFloorplan` επιστρέφει το `fileId`. `useSupersessionNotice` → `useOptionalNotifications` (ο loader ζει και σε δέντρα χωρίς πάροχο). Διόρθωση §2.7: το versioning είναι **Suspended**. **Tests: δεν έτρεξαν** (κανόνας έγκρισης 2026-11-05)· tsc όχι (N.17).

- **2026-11-15 — v1.5 (ADR-913 v1.4 — baseline 0 μόνο από αποδεδειγμένα άδειο δίσκο, Opus 5.5).** Ο loader ανοίγει πλέον τον στόχο υπαρκτού **άδειου** αρχείου με `setPersistedDxfBaseline(fileId, 0)`. Το 0 δεν είναι υπόθεση: δίνεται **μόνο** όταν κάθε βαθμίδα του Storage απάντησε «δεν υπάρχει» ή «ρητά άδεια» (`dxf-scene-storage-load.ts`, λόγος `empty`) — σφάλμα δικτύου ή κατεστραμμένο JSON δίνουν `unreadable` ⇒ latch, άρα ο `isDxfWipe` δεν χάνει ποτέ γεωμετρία που απλώς δεν κατέβηκε. Τα πέντε στρώματα αμετάβλητα. Λεπτομέρειες: ADR-913 §9 v1.4.
- **2026-11-15 — v1.4 (ADR-913 v1.3 — «πού γράφω» = «από πού διαβάζω», Opus 5.5, κλαδί `agent/pdf-import-persist`).** Το `storagePath` που επιστρέφει το `getFileFloorScope` παράγεται πλέον από το **ίδιο** SSoT με τη φόρτωση (`fileRecordSceneSource`: `storagePath`, αλλιώς `processedData.processedDataPath`). Πριν, ένα αρχείο γεννημένο στον viewer (χωρίς `storagePath`) έπεφτε στο `if (!scope.storagePath) return 'orphaned'` του `resolveKnownFileTarget` σε κάθε νέα συνεδρία — **σιωπηλή απώλεια κάθε αλλαγής**, ίδιας τάξης με το περιστατικό της v1.0. Τα πέντε στρώματα δεν αλλάζουν· ο cross-floor φρουρός κρίνει όπως πριν (`entityType`/`entityId`). Tests: +1 στο `execute-scene-save-floor-scope.test.ts` + νέο `services/__tests__/file-record-scene-source.test.ts` — **30 πράσινα**, μετάλλαξη ⇒ 3 κόκκινα. Λεπτομέρειες: ADR-913 §9 v1.3.
- **2026-11-14 — v1.3 (§2.8 ρητό άδειασμα, Opus 5.5, κλαδί `agent/sketch-recognition`).** Ο χρήστης που αδειάζει όροφο (Delete της τελευταίας οντότητας, Ctrl+Z εισαγωγής σε άδειο όροφο) πλέον **σώζεται** — πριν το έκοβαν σιωπηλά και ο `!isEmptyScene` και ο `isDxfWipe`. Κριτήριο η **μετάβαση** `local-edit` από σκηνή με DXF σε σκηνή χωρίς DXF (`explicit-emptying.ts`), με μνήμη ανά επίπεδο για το debounce· `SceneSaveTicket.explicitEmptying`. Η Ρίζα 5 και η αποτυχημένη φόρτωση μπλοκάρουν όπως πριν. Tests: `explicit-emptying.test.ts` (νέο) · `useAutoSaveSceneManager-explicit-emptying.test.ts` (νέο, και οι δύο φρουροί με baseline) · +1 στο `execute-scene-save-floor-scope.test.ts` · `hooks/scene/__tests__` **9 σουίτες / 75 πράσινα** · μετάλλαξη «χωρίς παράκαμψη του `isDxfWipe`» ⇒ **4 κόκκινα**. Το `useAutoSaveSceneManager-birth-target.test.ts` («κενή σκηνή δεν γεννά αρχείο») απομονώθηκε με `clearAllScenes()`: το καθολικό `SceneStore` κρατούσε γραμμή από προηγούμενο test, άρα «γραμμή ⇒ κενό» ήταν πλέον σωστά ρητό άδειασμα. Ανοιχτό: όροφος χωρίς DXF που χάνει την τελευταία BIM οντότητα (§2.8).
- **2026-10-11 — v1.2 (ADR-913 — το ticket κουβαλά και το context ΤΟΥ, Opus 5.5).** UNCOMMITTED. Δύο προσθήκες στο ticket, καμία αλλαγή στα πέντε στρώματα. **(α) `ownedSaveContext`:** το ambient `DxfSaveContext` γίνεται δεκτό στο Τ₀ **μόνο αν ανήκει στο `fileId` του ticket** (ρητό `fileRecordId` ή όνομα αρχείου `{fileId}.…` στο path). Αιτία: στη γρήγορη διαδρομή του loader ο στόχος ξαναδείχνεται (`fileId`, όνομα) αλλά το context **όχι** — το ticket έπαιρνε `fileId` του Α με `canonicalScenePath` του Β. Η v1.0 πάγωσε το context· δεν ρώτησε **ποιανού** είναι. ⚠️ Εύρημα ανάγνωσης κώδικα + test (`useAutoSaveSceneManager-birth-target.test.ts`, «ΚΟΛΛΗΜΕΝΟ CONTEXT»), **όχι** μετρημένο περιστατικό. **(β) `birth`:** εγγραφή γέννησης επιπέδου χωρίς αρχείο — ο executor διαβάζει «δεν υπάρχει έγγραφο» ως «δημιούργησε» μόνο με τη σημαία· ο cross-floor φρουρός ισχύει και εκεί. **Παρενέργεια στον executor:** οι δύο κλάδοι του `resolveKnownFileTarget` έγιναν ένας (ένα `getFileFloorScope`)· αρχείο άλλου ορόφου **χωρίς** `storagePath` απαντά πλέον `cross-floor` αντί για `orphaned` — αυστηρότερο, ποτέ χαλαρότερο. Λεπτομέρειες: ADR-913.
- **2026-07-27 — v1.1 (🐛 ROOT-CAUSE — Ρίζα 5: γιατί η σκηνή έχανε τα DXF της, Opus 5).** UNCOMMITTED. Μετά την v1.0 ο φρουρός `isDxfWipe` **χτυπούσε στο runtime** — δηλαδή δούλευε, αλλά η αιτία έμενε ανοιχτή. **Root cause:** ο `useLevelSceneLoader` ρωτούσε `existingScene.entities.length > 0` («έχει κάτι;»). Επειδή το `reconcileLoadedSceneBim` (ADR-390 Φ4) πετά το BIM του snapshot και τα per-entity subscriptions το ξαναγεμίζουν **ασύγχρονα**, μια in-memory σκηνή μπορεί να είναι **μόνο-BIM** — φαίνεται «φορτωμένη» ενώ έχει **μηδέν** DXF → early return → **το DXF δεν κατέβαινε ποτέ** → το auto-save έγραφε τη μόνο-BIM σκηνή, δηλαδή **παρήγαγε** την εγγραφή που ο φρουρός μπλοκάρει. **Fix (1 γραμμή, μηδέν νέα αφαίρεση):** `countDxfEntities(existingScene) > 0` — το **ίδιο SSoT** που χρησιμοποιεί ο `isDxfWipe`, ώστε load και guard να μην μπορούν να αποκλίνουν στον ορισμό του «DXF». Ίδιο μοτίβο με ADR-469 («έχει κάτι;»→«έχει BIM;»), κατοπτρικά. Καμία re-fetch loop: το `loadedSceneLevelsRef` κρατά την προσπάθεια one-shot. **Tests:** +2 cases στο `scene-save-ticket.test.ts` που καρφώνουν ρητά την **απόκλιση** που προκάλεσε το bug (μόνο-BIM σκηνή: `entities.length > 0` **ΑΛΛΑ** `countDxfEntities === 0` **ΚΑΙ** `isDxfWipe === true`) — προστατεύουν **και τους δύο** καταναλωτές από μελλοντική «απλοποίηση» σε `entities.length`. `hooks/scene` + `systems/levels` → **18 suites / 198 tests** PASS. **Ειλικρινής επιφύλαξη:** η ίδια η γραμμή του loader **δεν** καλύπτεται από test (ο hook θα απαιτούσε βαρύ mocking Firestore/Storage)· καλύπτεται η **σύμβαση** που καταναλώνει, και το call site είναι μονογραμμική κλήση του SSoT. **ΟΧΙ tsc (N.17).** 🔴 browser-verify: άνοιξε όροφο με BIM **και** DXF → hard reload → το DXF εμφανίζεται· **καμία** εμφάνιση «[SceneSave] ADR-714 — αποτροπή εγγραφής».
- **2026-07-26 — v1.0.** Αρχική υλοποίηση. Save Ticket· floor-scoped resolution + cache key·
  write-side guard (client + server)· `isDxfWipe`· αυτόματη θεραπεία λάθος συνδέσμων·
  Object Versioning. Ρίζα: περιστατικό απώλειας 537→0 DXF οντοτήτων σε δύο ορόφους.
