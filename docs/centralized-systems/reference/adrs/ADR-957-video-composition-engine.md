# ADR-957 — Μηχανή σύνθεσης βίντεο και κοινός κωδικοποιητής MP4

| | |
|---|---|
| **Status** | 🟢 **Φ1 ΥΛΟΠΟΙΗΜΕΝΗ** (2026-12-01): κοινός κωδικοποιητής MP4 `src/lib/media/video-encoding/` (Mediabunny 1.66.5, εγκατάσταση `e512c9376d`) + το 3D `MP4Exporter.ts` πάνω του· το `mp4-muxer` αφαιρέθηκε (package.json + lockfile + NOTICES). 🟡 **Φ2 ΠΥΡΗΝΑΣ** (2026-12-03): `src/lib/media/video-composer/` (χρονολόγιο → καρέ → MP4) · Μ5 (`src/lib/text/` · `src/lib/motion/bezier-easing.ts`) · `VIDEO_OUTPUT_PROFILES` · **§3.12** bitrate από τον πίνακα YouTube + όρια/ζώνες ασφαλείας πλατφορμών (`video-platform-specs.ts`). 🟡 **Οθόνη προεπισκόπησης** (§3.14): Στάδιο 1 ✅ (2026-12-04, `/admin/video-preview`) · Στάδιο 2 ✅ γραμμένο (2026-12-04): εξαγωγή MP4 (§3.15, commit `4b639acbb6`) · ζώνες ασφαλείας + εξώφυλλο (§3.16, commit `f223fd3dbd`) · Στάδιο 3 ✅ (§3.17, commit `6a177d7dae`): λωρίδα μικρογραφιών · ανάλυση αναπαραγωγής · reduced motion · `TimelineStudioPreview`. **Φ3**: §3.18 ✅ υπότιτλοι + προέλεγχος (Γ1, πυρήνας, commit `6a177d7dae`) · §3.18 ✅ πάνελ γραμμένο (2026-12-04): καρτέλες «Υπότιτλοι» + «Προέλεγχος» στον καταχωρητή `ENGINE_TABS` (tests + ζωντανή δοκιμή ⏳) · §3.19 ήχος 🟡 πυρήνας γραμμένος (μίξη · ένταση BS.1770 · AAC στον ίδιο κωδικοποιητή · προέλεγχος· χωρίς δοκιμή browser — με το πάνελ· εκκρεμούν μουσική · καρτέλα «Ήχος» · πύλη μουσικής) · **§3.20 διάταξη επεξεργαστή** ✅ κέλυφος (Στάδιο 4 (γ), 2026-12-04): ομάδα `(studio)` · `VideoEditorWorkspace` · κοινή φρουρά `AdminPageGate` · πύλη CHECK 3.119 «καμία κύλιση» (6/6 πράσινα, μετάλλαξη +200px ⇒ 6/6 κόκκινα) · (δ) μέρος 1 ✅ (2026-12-04): δύο ξενιστές (`exit` link/close · πρώτες καρτέλες) + κάτω φύλλο σε στενή οθόνη (ΜΙΑ θέση πάνελ) + 3.119 με Reel/κινητό/Κ3 · (δ) μέρος 2 ✅ γραμμένο (2026-12-04): το Reel (ADR-961) = `FullscreenOverlay` + ο ίδιος `VideoEditorWorkspace` (ζωντανή δοκιμή ⏳) · **§3.31 Κ5 συνταγή** ✅ Φ1 (2026-12-06, `770d3610a6`): καθαρή lib `video-composer/recipe/` (βάση = η πηγή · η επέμβαση ακολουθεί τη φωτογραφία · μπαγιάτικες κρατιούνται) · ✅ Φ2 γραμμένο (2026-12-06): ο editor με συνταγή (seed · ΕΝΑ `onChange` ανά βήμα · rebind με την ιστορία · «Απόρριψη» μπαγιάτικων)· Φ3–Φ6 ⏳. **§3.9 Φ3 Β4 ✅** (2026-12-06, `21533d2e36`): η αγγελία ξέρει την άρνηση codec πριν τη δημοσίευση — ένας κριτής codec (`codecAcceptanceRefusal`), `'exclude'` με ονομαστική αιτία· Β5 (αιτία στην οθόνη) · Β6 (κανονικοποίηση στον browser) ⏳. Σήμανση: ✅ αποφασισμένο · 🟡 πρόταση, περιμένει έγκριση · ❓ ανοιχτό. |
| **Ημερομηνία** | 2026-12-01 |
| **Γονικό** | **ADR-956** (ομπρέλα «Στούντιο βίντεο & Reels», §10) |
| **Υλοποιεί** | ADR-956 Δ5 · Δ19 · Δ20α · Δ23 · Δ26 · Δ35 · Δ36 · Δ37 · Δ38 · Δ34 |
| **Σχετικά** | ADR-366 (MP4Exporter, 3D) · ADR-907 (ψήστης βίντεο δημόσιου ραφιού) · ADR-034 Appendix C (άδειες — N.5) · CHECK 3.62 (δημόσια επιφάνεια `dxf-viewer`) |

---

## 1. Σκοπός

**Μία** μηχανή που παίρνει μια **δηλωτική περιγραφή σκηνών** (χρονολόγιο — ADR-956 Δ35) και βγάζει **καρέ** →
**MP4**. Την ίδια μηχανή τη χρησιμοποιούν: η προεπισκόπηση (Δ20α), η εξαγωγή στον browser, η παραγωγή στον server (Δ38),
όλες οι αναλογίες (9:16 · 1:1 · 16:9 — Δ19) και όλες οι γλώσσες. Από κάτω, **ένας** κοινός κωδικοποιητής που χρησιμοποιεί και
το 3D (`MP4Exporter.ts`, Δ26).

## 2. SSoT audit — τι υπάρχει ήδη (grep, 2026-12-01)

| Ανάγκη | Υπάρχον | Χρήση στη μηχανή |
|---|---|---|
| Κωδικοποίηση MP4 | `src/subapps/dxf-viewer/bim-3d/animation/MP4Exporter.ts` (~228 γρ.): `detectSupportedCodec` (H.264 `avc1.4D401F` → VP9), `exportAnimationMP4`, βρόχος `VideoFrame`, keyframe ανά δευτερόλεπτο, πρόοδος, ακύρωση με `AbortSignal`. Μοναδικός καταναλωτής: `animation-queue-processor.ts:46`. Test: `__tests__/mp4-exporter.test.ts` | **Εξάγεται** το γενικό μέρος σε κοινό στρώμα (§3)· το 3D μένει ως **πηγή καρέ** |
| Σκληροκωδικοποιημένα | bitrate `5_000_000` σε **δύο** σημεία (γρ. 76 · 145) · ανίχνευση codec σε 1920×1080 μόνο | → config SSoT (`src/config/media-constants.ts`, ήδη στο registry) — ✅ **Φ1**: `VIDEO_ENCODING` (codecPreference · keyFrameIntervalSec · defaultBitrate) |
| **Κοινός κωδικοποιητής** ✅ Φ1 | `src/lib/media/video-encoding/`: `detectEncodableVideoCodec(probe)` (H.264 → VP9 ανά διάσταση, `getFirstEncodableVideoCodec`) · `encodeCanvasVideo(opts)` (`Output` + `Mp4OutputFormat{fastStart:'in-memory'}` + `BufferTarget` + `CanvasSource`, backpressure από το `add`) · `assertWebCodecsAvailable`. Μοναδική πόρτα του `mediabunny` — φρουρός `video-encoding` στο `.ssot-registry.json` (+ απόδειξη στο `scripts/lib/ssot/pattern-proofs.js`) | Η μηχανή σύνθεσης (Φ2) ζωγραφίζει το καρέ `t` στο canvas και καλεί το `encodeCanvasVideo` |
| Ανάγνωση/faststart MP4 | `src/lib/media/mp4-boxes.ts` (`inspectMp4` · `planFastStart`) | Επαλήθευση εξόδου (H.264/AAC, `moov` μπροστά) |
| Καρέ εξωφύλλου | `src/lib/media/video-poster-frame.ts` | Επιλογή εξωφύλλου (ADR-956 §4.2) |
| Δημόσιος κάδος | `src/services/listings/public-shelf-video-bake.ts` (server-only) | Instagram θέλει δημόσιο URL (αργότερα) |
| Καμπύλες κίνησης | `src/lib/motion/easing.ts` (7 καμπύλες) · `bim-3d/viewport/bezier-easing.ts` (`cubicBezier`) | Επαναχρήση· ✅ Μ5: το `cubicBezier` ζει πλέον στο `src/lib/motion/bezier-easing.ts` |
| Αναδίπλωση κειμένου | `dxf-viewer/bim/text/text-wrap-lines.ts:267` `wrapTextToLines` (καθαρή συνάρτηση) | Υπότιτλοι· ✅ Μ5: ζει πλέον στο `src/lib/text/text-wrap-lines.ts` |
| QR | `src/lib/qr/qr-code.ts` (`qrSvg` · `qrPngDataUrl`) + `qrcode` 1.5.4 | Κάρτα κλεισίματος (Δ15) |
| Branding | `src/services/company/company-branding-resolver.ts` (`resolveShowcaseCompanyBranding`) | Χρώματα/λογότυπο (Δ16) |
| Ουρά εργασιών server | `src/services/ai-pipeline/pipeline-queue-service.ts` (enqueue · claim · recover stale) · μοτίβο outbox `src/server/catalog/public/public-outbox.server.ts` | Πρότυπο για την ουρά παραγωγής (Δ38) |
| Ουρά client | `bim-3d/animation/RenderQueueStore.ts` (zustand) | Μόνο για 3D· όχι για server |
| **Ήχος** (κωδικοποίηση, μίξη) | **ΔΕΝ υπάρχει** (κανένα `AudioEncoder`, `OfflineAudioContext`) | Νέο |
| **Υπότιτλοι SRT/VTT** | **ΔΕΝ υπάρχει** | Νέο |
| **Χρονολόγιο/σκηνές** | ✅ **Φ2**: `src/lib/media/video-composer/` (πριν: μόνο `keyframe-interpolator.ts` για κάμερα 3D) | Η μηχανή |
| Μητρώο | Καμία εγγραφή video/animation στο `.ssot-registry.json` ή στο `centralized-systems/README.md` | Νέες εγγραφές μαζί με τον κώδικα |

## 3. Αρχιτεκτονική (🟡 πρόταση)

```
src/lib/media/video-encoding/      ← ΚΟΙΝΟΣ κωδικοποιητής (Δ26): ανίχνευση codec ανά διάσταση, config από media-constants,
                                     βρόχος καρέ, mux, πρόοδος, ακύρωση. Δεν ξέρει τίποτα για 3D ή σκηνές.
        ▲                    ▲
        │                    └── dxf-viewer/bim-3d/animation/MP4Exporter.ts  → γίνεται «πηγή καρέ 3D» πάνω στο κοινό στρώμα
        │
src/lib/media/video-composer/      ← ΜΗΧΑΝΗ: χρονολόγιο (Δ35, καθαρά δεδομένα + σχήμα) → αποδοτής σκηνών σε canvas
                                     (κείμενο, εικόνα, λογότυπο, QR, υπότιτλοι, μασκότ = στρώμα) → καρέ
        │   + audio/  (μίξη φωνής + μουσικής, ducking — Δ37 · κωδικοποίηση ήχου)
        │   + captions/ (SRT από το ίδιο κείμενο/χρονισμό — Δ37)
        │   + preflight/ (έλεγχος ποιότητας πριν την εξαγωγή — Δ36)
        ▼
src/features/video-studio/         ← οθόνη (προεπισκόπηση, επεξεργασία) — θυγατρικό ADR «Reels οντοτήτων»
src/server/video-render/           ← ουρά παραγωγής στον server (Δ38) — ίδια μηχανή σε Chrome χωρίς οθόνη
```

Κανόνες:
1. **Ίδιος κώδικας απόδοσης** για προεπισκόπηση και εξαγωγή (Δ20α): η προεπισκόπηση ζωγραφίζει το καρέ `t` στο ίδιο canvas API.
2. **Ντετερμινισμός**: καρέ `t` = συνάρτηση μόνο του χρονολογίου και του `t` (καμία ώρα ρολογιού, κανένα τυχαίο) ⇒ ίδιο
   αποτέλεσμα σε browser και server, και δυνατότητα συνέχισης από διακοπή (όπως το `render-checkpoint.ts` του 3D).
3. **Ανεβαίνουν σε κοινό** ό,τι χρειάζεται εκτός `dxf-viewer`: `wrapTextToLines`, `cubicBezier` → `src/lib/…` και το
   `dxf-viewer` τα εισάγει από εκεί (όχι import μέσα από τη δημόσια επιφάνεια — CHECK 3.62). 🟡

### 3.1 Πηγή καρέ = ανάγνωση στη CPU, πάντα (2026-12-02, μετρημένο)

**Αιτία του κολλήματος** (Chrome φρέσκος, χωρίς 3D, `prefer-software`, 10 καρέ/δοκιμή, AMD HD 5450 με οδηγό ~2015):
κάθε `VideoFrame` που ζει στην **GPU** (κάθε GPU-backed canvas, 2D ή WebGL) πάγωσε τον `VideoEncoder` **χωρίς σφάλμα**
(0–1/10 καρέ, σε μία περίπτωση και νεκρό WebGL)· τα ίδια καρέ αντιγραμμένα πρώτα στη μνήμη (`readPixels` / `getImageData` /
`Uint8Array`) κωδικοποιήθηκαν 10/10, ακόμη και στα 1080p, με το WebGL ζωντανό. **Όχι** η ανάλυση, **όχι** το 3D, **όχι** ο κωδικοποιητής.

⇒ `canvas-frame-readback.ts`: WebGL2 → WebGL → 2D, ένα επαναχρησιμοποιούμενο buffer, κατακόρυφο αναποδογύρισμα για το WebGL
(το `readPixels` ξεκινά κάτω-αριστερά) · `VideoSampleSource` + `new VideoSample(buf, { format: 'RGBA', … })`.
Κόστος ~65 ms/καρέ στα 1080p (~16 s για 240 καρέ). `VIDEO_ENCODING.hardwareAcceleration = 'prefer-software'` (το μετρημένο ζεύγος).

**Απορρίφθηκε «πρώτα GPU, εφεδρεία CPU»**: η αποτυχία είναι **σιωπηλό κόλλημα**, όχι σφάλμα· ώσπου να το πιάσει χρονικό όριο,
το WebGL μπορεί να έχει ήδη χαθεί και η εφεδρεία δεν θα έβρισκε τι να διαβάσει.
⚠️ **Γνωστό όριο**: η ανίχνευση codec του Mediabunny (`getFirstEncodableVideoCodec`) **δεν** δέχεται `hardwareAcceleration` ⇒
ρωτά «υποστηρίζεται;» χωρίς την προτίμηση λογισμικού που χρησιμοποιεί μετά η κωδικοποίηση.

### 3.2 Φρουρός χρόνου + άμεση ακύρωση

Ο κολλημένος κωδικοποιητής **δεν βγάζει ποτέ σφάλμα** (μένει `configured`, το `encodeQueueSize` σταθερό, το `add()` δεν
επιστρέφει) ⇒ μόνο προθεσμία το πιάνει. Καμία πηγή (Remotion, Mediabunny, Chrome docs) δεν τεκμηριώνει χρονικό όριο
κωδικοποιητή — το Remotion ακυρώνει με `AbortSignal`, το `output.cancel()` του Mediabunny κλείνει τους κωδικοποιητές.
⇒ `encoder-step-guard.ts`: κάθε βήμα (`start` · `add` · `finalize`) τρέχει σε αγώνα με (α) `withTimeout` (`src/lib/async-utils.ts`,
`VIDEO_ENCODING.stallTimeoutMs` = 15 s) ⇒ `encoder-stalled` και (β) το `abort` του σήματος ⇒ `AbortError` **αμέσως**, όχι
«ανάμεσα στα καρέ». Και το `cancel()` έχει προθεσμία (`cancelTimeoutMs`). Έτσι η εργασία της ουράς **πάντα** τελειώνει και η
ουρά ξεκλειδώνει (πριν: μόνο ανανέωση σελίδας).

### 3.3 Τυποποιημένα σφάλματα

`VideoEncodingError` με `code` ∈ `webcodecs-unavailable · no-encodable-codec · encoder-stalled · encoder-failed`· κάθε άλλο
σφάλμα μέσα στην κωδικοποίηση τυλίγεται σε `encoder-failed` (το αρχικό στο `cause`). Ο χρήστης **δεν** βλέπει ποτέ ωμό μήνυμα
browser (π.χ. «Cannot call 'encode' on a closed codec») — ο καλών μεταφράζει τον κωδικό.

### 3.4 Το έργο της εξαγωγής = το έργο του ανοιχτού εγγράφου (2026-12-02)

**Σύμπτωμα**: κάθε εξαγωγή 3D αποτύγχανε αμέσως («Δεν βρέθηκε ανοιχτό έργο ή προβολή 3D»), για κάθε χρήστη, εκτός αν
είχε ανοίξει πρώτα το `SimpleProjectDialog`.

**Αιτία (μετρημένη)**: το 3D έπαιρνε το `projectId` από το `ProjectHierarchyContext.selectedProject` — δηλαδή από την
κατάσταση του **διαλόγου** επιλογής (wizard εισαγωγής), που είναι κενή μέχρι να ανοίξει ο διάλογος. Δεν υπήρχαν «δύο
providers»: το «εξωτερικό» με τα έργα ήταν το γενικό `NavigationContext` (breadcrumb), που ο τύπος του δηλώνει
**DISPLAY-ONLY — όχι για business logic**. Το ίδιο το έγγραφο ήξερε το έργο: κάθε `dxf_viewer_levels` έχει `projectId`
(επαληθεύτηκε στο Firestore για το επίπεδο της δοκιμής). Το ίδιο λάθος είχαν **8** σημεία (εξαγωγή + κτήρια/όροφοι 3D μέσω
`useBuildingFloors3DSync`, σχόλια ×2, υλικά πολυγώνου, εκτύπωση, HUD επιδόσεων, πινακίδα, `BimPropertiesShell`), και ~10
ακόμη διάβαζαν μόνο το `saveContext` (λανθάνον κενό Θεμελίωσης, ADR-650 M10) — τρεις τρόποι για την ίδια ερώτηση.

**Απόφαση** (πρότυπο Revit `Document.ProjectInformation` / Figma / Google Docs: το πλαίσιο το ορίζει το ανοιχτό έγγραφο):
- **Ένας κάτοχος**: `resolveActiveProjectScope({ saveContext, levels, currentLevelId })` στο
  `systems/levels/level-floor-resolution.ts` → `{ projectId, source }` με `source` ∈ `save-context · current-level ·
  sibling-level · none`. Το 3ο σκαλί είναι η υπάρχουσα `resolveActiveProjectId` (ADR-650 M10). Hook:
  `systems/levels/hooks/useActiveProjectScope.ts` (δίδυμο του `useActiveBuildingId`)· εκτός `LevelsSystem` (ADR-371
  read-only) ⇒ `none` και ο καταναλωτής περνά το δικό του prop.
- **Όλοι οι καταναλωτές** του viewer ρωτούν αυτόν. Εξαίρεση **σκόπιμη**: `useSceneState` (γέννηση εγγράφου — γράφει το
  πλαίσιο του ίδιου του αρχείου).
- Ο `ProjectHierarchyContext` μένει μόνο για τον διάλογο/wizard (και breadcrumb/όροφοι που τον χρησιμοποιούν ήδη).
- **Ένας κωδικός ανά αιτία** (`render-failure.ts`): `context-missing` → `viewport-missing · company-missing ·
  project-missing` (`missingContextCode`, σειρά = σειρά διόρθωσης). Η ουρά είναι in-memory ⇒ καμία μετάβαση τιμών.
- **Φρουρός**: module `viewer-project-scope` στο `.ssot-registry.json` (CHECK 3.7) — μπλοκάρει νέα ανάγνωση του
  `selectedProject?.id` του διαλόγου ως «τρέχον έργο»· απόδειξη pattern στο `scripts/lib/ssot/pattern-proofs.js`.

**Εκτός εμβέλειας**: ο διάλογος να ανοίγει προεπιλεγμένος στο έργο του εγγράφου· το fallback του `useBuildingFloors3DSync`
σε `selectedProject.buildings` και τα `DxfBreadcrumb`/`LevelFloorLink` (κτήριο/όροφος από τον διάλογο).

### 3.5 Η «Λήψη MP4» κατεβάζει, δεν πλοηγεί (2026-12-02)

**Σύμπτωμα** (δοκιμή browser, handoff-6 §2.1): μετά την εξαγωγή η καρτέλα έφυγε από την εφαρμογή και άνοιξε το MP4.
**Αιτία** (κώδικας): το κουμπί του `RenderQueuePanel` είναι `<a href={blobUrl} download>`, αλλά το `blobUrl` **δεν** είναι
blob — είναι το `getDownloadURL` του Storage, δηλαδή **άλλο domain**, όπου οι browsers αγνοούν το `download`.

**Λύση**: η κεφαλίδα λήψης ζει **πάνω στο ίδιο το αντικείμενο** (πρακτική GCS/S3) — το `uploadRenderBlob` γράφει
`contentDisposition: attachmentDisposition("<κίνηση>.mp4")` (SSoT `src/lib/http/content-disposition.ts`, RFC 6266 + 5987,
ελληνικά ονόματα χωρίς απώλειες). Το CDN σερβίρει `attachment` ⇒ ο browser αποθηκεύει και η σελίδα μένει· ροή χωρίς proxy,
χωρίς όριο μεγέθους/χρόνου του server, και ισχύει και μετά από επαναφόρτωση. Οι κανόνες Storage (`bim_animation_renders`)
ελέγχουν μόνο μέγεθος και `contentType` ⇒ δεκτό.

**Απορρίφθηκε**: `useFileDownload` (module `file-download`) — χωρίς `FileRecord` πέφτει στην είσοδο `?url=` του
`/api/download`, δηλωμένη κληρονομιά («⛔ όχι νέο σημείο κλήσης», `file-mutation-gateway.ts`), που επιπλέον φορτώνει όλο το
αρχείο στη μνήμη του server με `maxDuration = 30`.

**Όρια**: το όνομα παγώνει στο ανέβασμα (μετονομασία της κίνησης δεν το αλλάζει)· όσα MP4 ανέβηκαν πριν από την αλλαγή
δεν έχουν την κεφαλίδα. ~~Επόμενο (ανοιχτό)~~ → **ΛΥΘΗΚΕ στο §3.7**: η απόδοση είναι `FileRecord` του έργου, η λήψη
περνά από `?fileId=` και η κεφαλίδα του §3.5 δεν γράφεται πια (το `/api/download` βάζει μόνο του `Content-Disposition`).

### 3.6 Σιωπή των μετρήσεων απόδοσης όσο τρέχει απόδοση βίντεο (2026-12-02)

**Πρόβλημα** (κώδικας): το `PerformanceCollector.tick` (3D) τροφοδοτεί τρεις καταναλωτές — ειδοποίηση χαμηλών FPS, baseline +
ανιχνευτή παλινδρόμησης, ανώνυμη τηλεμετρία — και **κανείς** δεν ήξερε ότι ο κωδικοποιητής οδηγεί τον καμβά. Τα FPS εκείνη
την ώρα είναι ο ρυθμός του κωδικοποιητή, όχι διαδραστική απόδοση ⇒ ψευδής συναγερμός + μολυσμένα δείγματα.

**Λύση** (Blender / Cinema 4D: τα στατιστικά του viewport αναστέλλονται στην τελική απόδοση · ίδια σημασιολογία με τον κανόνα
της κρυφής καρτέλας): νέο `bim-3d/performance/offline-render-probe.ts` (ενέσιμος probe, προεπιλογή `false`). Όσο απαντά `true`,
το tick **δεν μετρά τίποτα** και μηδενίζει τα παράθυρα (`autoSubmitFpsThreshold.reset()` · `regressionDetector.reset()`), ώστε
καμία μέτρηση της απόδοσης να μη μετρήσει μετά. Την αλήθεια την κατέχει η ουρά (`RenderQueueStore.activeJobId !== null`), που
συνδέει τον probe κατά τη φόρτωση — καμία εισαγωγή animation από το performance (πρότυπο `setTelemetryOptInProbe`).

**Tests**: `performance/__tests__/PerformanceCollector.offline-render.test.ts` · νέο `describe` στο
`animation/__tests__/render-queue-store.test.ts` — 23/23 πράσινα· μετάλλαξη (αφαίρεση της σιωπής) ⇒ 2/4 κόκκινα.
**Επαληθευμένο στον browser**: HUD ανοιχτό, δείγμα κάθε 500 ms — όσο αποδίδονταν τα 240 καρέ (~39″) οι τιμές του HUD
**δεν άλλαξαν ούτε μία φορά**· μετά το τέλος η μέτρηση ξανάρχισε αμέσως.

### 3.7 Η απόδοση γίνεται αρχείο του ΕΡΓΟΥ (`FileRecord`) (2026-12-02)

**Πρόβλημα** (κώδικας): το MP4 ανέβαινε με σκέτο `uploadBytes` στη διαδρομή `companies/{c}/bim_animations/{a}/renders/{job}.mp4`
**χωρίς `FileRecord`** ⇒ δεν φαινόταν στα αρχεία του έργου, χωρίς εξώφυλλο/ιστορικό/κάδο/κοινή χρήση, λήψη με `<a href>` σε ξένο
domain, και χανόταν μετά από επαναφόρτωση (το `blobUrl` ζούσε μόνο στη μνήμη).

**Απόφαση** (Giorgio, «α»): το αρχείο ζει στην **καρτέλα «Βίντεο» του έργου** — πρακτική Autodesk Docs / Google Drive / BIMcloud:
τα παραγόμενα του έργου μπαίνουν στον φάκελο του έργου. Νέο `bim-3d/animation/render-project-file.ts`
(`publishRenderAsProjectFile` + `renderFileSpec`) πάνω στον **ΕΝΑ** αγωγό `uploadEntityFile` (`services/filesystem/upload-entity-file.ts`:
pending → resumable → εξώφυλλο βίντεο → ready) με `entityType: project` · `domain: construction` · `category: videos` ·
`purpose: 'video'` · κάτοχος η εταιρεία · `customTitle` = όνομα κίνησης. Λήψη: `useFileDownload` με `id` ⇒ `/api/download?fileId=`
(φρουρός κατόχου στον server). Η δουλειά απόδοσης κρατά `outputAssetId = fileId`.

⚠️ **Ο σκοπός ΠΡΕΠΕΙ να είναι `'video'`** (εύρημα κώδικα): η καρτέλα φιλτράρει με `buildPurposeFilter('video')`
(`lib/files/file-purpose-filter.ts`) και το `'video'` δεν είναι meta-σκοπός ⇒ με δικό του σκοπό (`bim-animation-render`) το αρχείο
θα ήταν **αόρατο**. Το «ποια κίνηση το γέννησε» το λέει η δουλειά, όχι ο σκοπός. Άγκυρα: `render-project-file.test.ts`.

**Ταβάνι μεγέθους** — έρευνα: Autodesk Docs **5 TB** ανά αρχείο, Google Drive **5 TB** ανά αρχείο· ο πραγματικός έλεγχος εκεί είναι η
**ποσόστωση του οργανισμού**. Άρα το όριο στους κανόνες είναι **ταβάνι ασφαλείας, όχι όριο προϊόντος**. Το πραγματικό όριο μιας
απόδοσης στον browser είναι ό,τι χωρά ως ένα Blob στη μνήμη· τα μεγαλύτερα ανήκουν στην ουρά του server (Δ38). Ταβάνι
**2 GiB** (~53′ στα 1080p/5 Mbit/s): `VIDEO_ENCODING.projectVideoMaxBytes` ⇔ σκέλος `isProjectVideoUpload()` του
`canonical_no_project` (μόνο έργο · `videos` · `video/mp4`, προσθετικό — πριν ίσχυε το γενικό 50 MB, δηλαδή κίνηση >~80″ θα
απορριπτόταν). Άγκυρα κειμένου `lib/media/video-encoding/__tests__/project-video-storage-ceiling.test.ts` + περιπτώσεις Ε1–Ε5
στη σουίτα emulator `canonical-path-no-project.storage.test.ts`.

**Πέρα από τους μεγάλους — κρίση ΠΡΙΝ την απόδοση**: ο ρυθμός bit είναι σταθερός ⇒ το μέγεθος είναι γνωστό από τη διάρκεια.
Νέο `estimateEncodedBytes` (`lib/media/video-encoding/estimate-output-bytes.ts`, γενικό για κάθε έξοδο του κοινού κωδικοποιητή,
περιθώριο `VIDEO_ENCODING.containerOverhead = 1.05`): έξοδος που δεν χωρά κόβεται με `output-too-large` **πριν** ξοδευτούν λεπτά
απόδοσης, και ξανά πάνω στο πραγματικό `blob.size` (η εκτίμηση δεν είναι υπόσχεση). Αποτυχία ανεβάσματος ⇒ δικός της κωδικός
`upload-failed` (όχι `unknown`): ο χρήστης μαθαίνει ότι η απόδοση έγινε αλλά δεν αποθηκεύτηκε. Και οι δύο μέσω `RenderPublishError`
στο `render-failure.ts`· το όριο στο μήνυμα έρχεται από τη σταθερά (`renderFailureI18nParams` + `formatFileSize`), ποτέ γραμμένο στο locale.

**Παλιά διαδρομή — expand/contract ✅ ΟΛΟΚΛΗΡΩΘΗΚΕ (2026-12-02)**: η εγγραφή στο `bim_animation_renders` έκλεισε πρώτα
(`allow write: if false`). Μετά σβήστηκαν τα 5 δοκιμαστικά MP4 της διαδρομής (μόνο στην `comp_9c7c1a50…`, οι άλλες εταιρείες άδειες,
`gcloud storage rm` από τον Giorgio — το MCP δεν έχει τη διαδρομή στη λίστα επιτρεπόμενων) και αφαιρέθηκε **όλο** το μπλοκ από το
`storage.rules` και η γραμμή του από το `coverage-manifest.ts` ⇒ default-deny. Η άγκυρα `project-video-storage-ceiling.test.ts`
απαιτεί πλέον να **μην** ξαναεμφανιστεί. Το `buildBimAnimationRenderPath` αφαιρέθηκε (κανείς
δεν το καλούσε). Το `hydrateFromFirestore` **δεν** διαβάζει το `outputAssetId` ως `fileId`: οι παλιές δουλειές κρατούν εκεί διαδρομή
Storage.

**Ανάπτυξη**: οι κανόνες Storage **δεν** φεύγουν με το push (Netcup) — θέλουν `firebase deploy --only storage`. Μέχρι τότε περνούν
μόνο βίντεο έως 50 MB· τα μεγαλύτερα αποτυγχάνουν ειλικρινά με `upload-failed`.

### 3.8 Η ενεργή δουλειά της ουράς είναι ΜΙΣΘΩΣΗ (2026-12-02)

**Σφάλμα που προϋπήρχε** (εντοπίστηκε στο §3.7): στο `processJob` οι πρόωρες έξοδοι **μετά** το `setActiveJob(jobId)` (αποτυχία
ανίχνευσης codec · `no-frames`) γίνονταν **έξω** από το `try/finally`. Έτσι το `activeJobId` έμενε κολλημένο: το `tryClaim` δεν έπαιρνε
ποτέ την επόμενη δουλειά, η σίγαση του §3.6 δεν έληγε μέχρι το τέλος της συνεδρίας και ο `AbortController` έμενε στον χάρτη.

**Λύση: η θέση κρατιέται μόνο μέσα από μίσθωση** (scoped guard, ίδιο σχήμα με `withClaimsWriteLease` / `withBrowserLock` του έργου).
- `withActiveRenderJob(jobId, work)` στο `RenderQueueStore.ts`, δίπλα στη θέση και στον χάρτη `abortControllers` που προστατεύει.
- Πιάνει τη θέση, καταχωρίζει τον controller, εκτελεί το `work(signal)` και απελευθερώνει **και τα δύο** στο `finally`: σε επιτυχία,
  σφάλμα, ακύρωση ή **οποιοδήποτε** `return` του σώματος.
- Η απελευθέρωση είναι **compare-and-release**: τα `cancel` / `removeJob` / `reset` ίσως καθάρισαν ήδη τη θέση, και η μίσθωση δεν
  καθαρίζει ποτέ θέση που δεν της ανήκει πια.

**Το `processJob` σπάει σε στάδια** (καθένα ≤ 40 γραμμές, N.7.1):
- `preflightJob`: **πριν** τη μίσθωση. Οι έλεγχοι πλαισίου και σημείων που δεν περνούν αποτυγχάνουν χωρίς να πιάσουν τη θέση.
- `runClaimedJob`: το σώμα της μίσθωσης, με **ένα** σημείο αποτυχίας.
- `renderBlob`: codec → σημείο συνέχισης → καρέ → ταβάνι → κωδικοποίηση.
- `createProgressReporter` · `completeJob`.

**Μικρή διόρθωση μαζί**: η σκηνή διαβάζεται από τον `managerRef` **τη στιγμή της κωδικοποίησης**, μετά τις αναμονές (ανίχνευση ·
σημείο συνέχισης). Αν η προβολή 3D έκλεισε στο μεταξύ, το αποτέλεσμα είναι `viewport-missing` αντί για `TypeError` → `unknown`.

**Απορρίφθηκαν:**
- Μεταφορά των εξόδων μέσα στο υπάρχον `try`: η προστασία θα εξαρτιόταν από την προσοχή του επόμενου που γράφει έξοδο.
- Μεταφορά της ανίχνευσης codec πριν τη μίσθωση: αλλάζει τη σειρά καταστάσεων του UI (`queued` → `failed` χωρίς `rendering`).

**Άγκυρα**: `render-queue-store.test.ts` › «active-job lease», 5 περιπτώσεις (κράτημα · πρόωρη έξοδος · σφάλμα · ακύρωση ·
compare-and-release).

### 3.9 Μ10 — σημείωση συμβατότητας VP9 στον χρήστη (2026-12-02, Giorgio: 1α · 2α · 3α, σε φάσεις)

**Πρόβλημα**: όταν ο browser δεν κωδικοποιεί H.264, η απόδοση πέφτει σε VP9-σε-MP4 (§3.1, Μ10) **σιωπηλά**. Ο codec αποφασιζόταν
στο `renderBlob` και χανόταν: δεν έμπαινε ούτε στη δουλειά της ουράς ούτε στο αρχείο του έργου.

**Τι ξέρουμε για τις συνέπειες, από επίσημες πηγές και από τον κώδικα:**
- **Μέσα στον Νέστορα**: ο κριτής βίντεο αγγελίας (`lib/media/mp4-boxes.ts:200`, ADR-907) δέχεται **μόνο** H.264 (`avc1`/`avc3`)·
  ένα VP9 παίρνει `unsupported-video-codec` ⇒ δεν γίνεται βίντεο αγγελίας. Αυτή είναι η πιο βέβαιη συνέπεια.
- **Instagram** (Graph API, προδιαγραφή Reels): H.264 ή HEVC. **YouTube** (συνιστώμενη κωδικοποίηση): H.264 High Profile. Κανένας
  από τους δύο **δεν αναφέρει** το VP9 στο ανέβασμα· κανένας δεν λέει ότι το **απορρίπτει** ⇒ η διατύπωση είναι «προτείνουν H.264»,
  ποτέ «απορρίπτεται».
- Το αρχείο έχει ήδη το `moov` στην αρχή (`encode-canvas-video.ts`, `fastStart: 'in-memory'`), όπως ζητούν και οι δύο.

**Πώς το δείχνουν οι μεγάλοι** (έρευνα 2026-12-02, πηγές στο §6): το Cinema 4D Render Queue κρατά λίγες καταστάσεις και βάζει τις
προειδοποιήσεις σε log ανά δουλειά, **όχι** στη γραμμή. Το ArchiCAD Publisher βάζει κίτρινο τρίγωνο **πάνω στο στοιχείο**, με
λεπτομέρεια κατ' απαίτηση. Το YouTube κρατά την επιφύλαξη **πάνω στο ίδιο το βίντεο**. Polaris / Primer / Carbon: η προειδοποίηση
μένει στη θέση της και λέει **το επόμενο βήμα**· το toast είναι μόνο για παροδικά. Το DaVinci Resolve δείχνει στήλη «Video Codec»
στη λίστα του Media Pool. **Κανένας** από όσους ελέγχθηκαν δεν προειδοποιεί **πριν** ξοδευτεί χρόνος απόδοσης.

**Τρία επίπεδα, σε φάσεις (ένα commit η καθεμία):**
1. ✅ **Σημείωση στη γραμμή της δουλειάς** (Φάση 1, παρακάτω).
2. ✅ **Υπόδειξη πριν την απόδοση** (Φάση 2, 2026-12-06): ο codec είναι ιδιότητα του **browser**, όχι της δουλειάς. Διάλογος
   «Εξαγωγή» **δεν υπάρχει** (η εντολή `animation.export` βάζει τη δουλειά κατευθείαν στην ουρά) ⇒ η ήρεμη γραμμή μπήκε στην
   καρτέλα **Animation**, κάτω από τη ρύθμιση fps (απόφαση ed, επιλογή Α): ανίχνευση στο mount, ξανά μόνο όταν αλλάξει το fps.
   Η γραμμή είναι **η ίδια** με της ουράς (`CodecCompatibilityNote`, `moment: 'upcoming' | 'rendered'`) — αλλάζει μόνο η
   εξήγηση («θα γραφτεί» / «αποθηκεύτηκε»).
   🔑 **Η σειρά του §3.8 ΔΕΝ άλλαξε**: η ανίχνευση της απόδοσης μένει μέσα στο `renderBlob`, μέσα στη μίσθωση, και ο codec
   **δεν** ταξιδεύει στο `RenderRun`. Δεν χρειάζεται: το Mediabunny απομνημονεύει το `canEncodeVideo` ανά επιλυμένη ρύθμιση για
   όλη τη ζωή του module ⇒ η δεύτερη ερώτηση (στην απόδοση) δεν κάνει νέο probe. Αυτό που εγγυάται ότι οι δύο **δεν διαφωνούν**
   είναι το **ένα probe**: `render-codec-probe.ts` (`ANIMATION_RENDER_SIZE` · `renderCodecProbe(fps)` · `toAnimationCodec`) —
   το ρωτούν και το `detectSupportedCodec` και η υπόδειξη. Η δουλειά κρατά τον codec που **πραγματικά** χρησιμοποιήθηκε
   (Φάση 1 αμετάβλητη).
   Το «ρώτα μία φορά ανά probe, πέτα τη μπαγιάτικη απάντηση, αποτυχία ⇒ «δεν κρίθηκε»» είναι **ένα** hook για όλους:
   `useEncodableVideoCodecForProbe` (`hooks/media/useEncodableVideoCodec.ts`)· το `useEncodableVideoCodec(timeline)` του
   επεξεργαστή βίντεο έγινε λεπτό περιτύλιγμα του, και το 3D ρωτά μέσω `useAnimationRenderCodec(fps)`.
   Άγκυρα: `bim-3d/animation/__tests__/render-codec-hint.test.tsx` (ίδιο probe απόδοσης/υπόδειξης · ίδιο fps ⇒ καμία νέα
   ερώτηση · άλλο fps ⇒ νέα · αποτυχία ⇒ undefined · VP9 ⇒ γραμμή «θα γραφτεί» · H.264 / πριν την απάντηση ⇒ τίποτα).
3. ⏳ **Codec στο αρχείο του έργου**: ο υπάρχων αναγνώστης `lib/media/mp4-boxes.ts` (χωρίς βιβλιοθήκη) επεκτείνεται να
   **επιστρέφει** τον codec, και η **περιγραφή** («τι είναι») χωρίζεται από την **αποδοχή** («τι δεχόμαστε για αγγελία»)· ο server
   μετρά **κάθε** βίντεο σε γενικό πεδίο του `FileRecord` (`measuredKeys()`, ίδιο δόγμα με `imageDimensions`). Απορρίφθηκαν: η
   βιβλιοθήκη `mp4box` (BSD-3· θα ήταν διπλότυπο του `mp4-boxes`) και η εγγραφή του codec από τον client (παραβιάζει το «μετρά ο server»).
   **Β1 ✅ (2026-12-06) — περιγραφή ≠ αποδοχή**: νέο `describeMp4(source)` στο `lib/media/mp4-boxes.ts` λέει **τι είναι** ένα
   βίντεο (`codec` · `durationSec` · `width`/`height` · `fastStart`) χωρίς να κρίνει· άρνηση μόνο όταν δεν διαβάζεται ως MP4
   (`not-mp4` · `malformed` · `no-video-track`). Πριν, το `requirePlayableH264` **πετούσε** `unsupported-video-codec` και ένα VP9
   δεν περιγραφόταν ποτέ. Το `inspectMp4` (αποδοχή για αγγελία) μένει **ίδιο** — ίδια σειρά ελέγχων, ίδια ονόματα άρνησης· τα
   κοινά βήματα (`requireFtyp` · `readMoov` · `videoTrackOf`) τα μοιράζονται και οι δύο. **Ρίζα λεξιλογίου** (CHECK 3.73):
   `VIDEO_CODEC_FAMILIES = h264 · hevc · vp9 · av1 · other` — ό,τι άγνωστο ⇒ `other`, ωμό fourCC ποτέ προς τα έξω· η αντιστοίχιση
   `videoCodecFamilyOf` χτίζεται από τις **ίδιες** λίστες sample entries που κρίνει η αποδοχή. Κανένα deploy.
   Άγκυρα: `lib/media/__tests__/mp4-describe.test.ts` (κόκκινο πρώτα: VP9 δεν περιγραφόταν).
   **Β2 ✅ γραμμένο (2026-12-06) — `FileRecord.videoFacts`, από τον ΕΝΑ γραφέα**. Ρητό συμβόλαιο `lib/media/video-facts.ts`:
   `{ codec · durationSec · width · height · fastStart }` — **όχι** «ό,τι δίνει ο αναγνώστης»: το `videoFactsOf` διαλέγει
   ονομαστικά τα `VIDEO_FACT_KEYS`, ώστε νέο πεδίο του `describeMp4` να μη φτάσει σιωπηλά στη βάση (άγκυρα Σ1 κοκκινίζει).
   Τρεις καταστάσεις: απόν = δεν μετρήθηκε · `null` = μετρήθηκε, δεν διαβάζεται ως βίντεο (ονομασμένη άρνηση) · αντικείμενο.
   Σφάλμα I/O ⇒ καμία γραφή (ξαναδοκιμάζεται)· καμία sentinel τιμή.
   **Μονάδα = του αναγνώστη, καμία μετατροπή** (όπως το `imageDimensions`): `durationSec` (double) — η ΜΙΑ μονάδα διάρκειας
   βίντεο του έργου (`PublishedVideoFile.durationSec` · ράφι · structured data · composer). Το `durationMillis` του
   Drive/YouTube είναι τέχνημα του JSON int64-ως-string· στο Firestore δεν υπάρχει.
   **`fastStart` μέσα — αλλά ΔΕΝ είναι κριτήριο αποδοχής**: η αγγελία δέχεται μη-fast-start βίντεο και τα αναδιατάσσει στη
   δημοσίευση (`public-shelf-video-bake.ts` → `planFastStart`). Μένει επειδή βγαίνει δωρεάν από την ίδια ανάγνωση `moov`·
   η παράλειψη θα κόστιζε δεύτερη συμπλήρωση όλων των βίντεο τη μέρα που θα αποκτήσει καταναλωτή.
   **Τι μετριέται**: ISO-BMFF — `video/mp4` · `video/quicktime` (τα `videoMime` του `content-signature`, άγκυρα Σ2· τα .mov του
   iPhone είναι η κύρια περίπτωση HEVC). WebM/MKV μένουν **απόντα** — ο αναγνώστης δεν διαβάζει Matroska.
   **Ο ΕΝΑΣ γραφέας**: ο πυρήνας `lib/images/stored-image-dimensions.ts` απέκτησε `probeVideoFacts` (μόνο `ftyp` + `moov`
   ≤ 16 MiB, με εύρη, ποτέ τα δείγματα) · `videoFactsRecordVerdict` · `videoFactsRecordUpdate`, πάνω στην **ίδια** κρίση
   ιδιοκτησίας (`ownershipVerdict`, εξήχθη από το `dimensionsRecordVerdict`). Ο trigger `image-dimensions-onfinalize`
   διακλαδώνεται ανά `contentType` (raster → σημερινός δρόμος ανέγγιχτος · ISO-BMFF → βίντεο), ίδια `fileRecordRefOf` /
   ίδιος κάδος / ίδια transaction (`recordOnDocument` δέχεται πλέον κρίση + πεδία). **Χωρίς** custom metadata στο αντικείμενο
   για βίντεο: την ιδεμποτία την κρατά η ετυμηγορία. Το handler id `imageDimensions` **δεν** μετονομάστηκε (θα ήταν
   delete + create της function). Η κανονικοποίηση MIME είναι **μία** (`mediaTypeOf` του `image-dimensions`, πλέον εξαγόμενη).
   Προβολή στα functions: `lib/media/mp4-boxes.ts` + `lib/media/video-facts.ts` (CHECK 3.93). Κανόνες: `'videoFacts'` στο
   `measuredKeys()` + σουίτες `files` / `files-personal` (CHECK 3.16/3.86).
   **Β3 ✅ γραμμένο — συμπλήρωση** στο υπάρχον `server/files/image-dimensions-backfill.ts` (όχι νέο route): `needsVideoMeasurement`
   (απόν `videoFacts` μόνο — το `null` δεν ξαναδοκιμάζεται) · `backfillVideoFacts` · ο ίδιος βρόχος διαλέγει μετρητή
   (`backfillerOf`). ⛔ **Deploy κανόνων → functions και εκτέλεση της συμπλήρωσης: μόνο με εντολή Giorgio.**
   ⚠️ **Επιφύλαξη έρευνας**: για το Cloudinary το σχήμα απόκρισης βίντεο (`video{}`/`audio{}`, `frame_rate`, `duration`)
   **δεν** επαληθεύτηκε από ανακτημένη σελίδα — μόνο η περιγραφή της παραμέτρου `media_metadata`.
   Άγκυρες: `lib/images/__tests__/stored-video-facts.test.ts` (κόκκινο πρώτα: VP9 ⇒ `vp9`) · `lib/media/__tests__/video-facts.test.ts`
   · `functions/.../image-dimensions-onfinalize.test.ts` Η8 · `server/files/__tests__/image-dimensions-backfill.test.ts` Β3.
   **Β4 ✅ (2026-12-06, `21533d2e36`) — η αγγελία ξέρει την άρνηση codec ΠΡΙΝ τη δημοσίευση.** Ως τότε ο κριτής
   `isDeliverableListingVideo` κοίταζε μόνο το δηλωμένο MIME: ένα HEVC/VP9 `.mp4` πρώτο στη σειρά του ανθρώπου έπιανε τη **μία**
   θέση βίντεο (`LISTING_VIDEO_MAX_COUNT = 1`), ο ψήστης το αρνιόταν, και η αγγελία δημοσιευόταν **χωρίς** βίντεο, παρότι υπήρχε
   έγκυρο H.264.
   - **Ένας κριτής codec**: `codecAcceptanceRefusal(family)` στο `lib/media/mp4-boxes.ts` (`Record<VideoCodecFamily, …>` ⇒ νέα
     οικογένεια χωρίς απόφαση = σφάλμα τύπου). Τη χρησιμοποιεί ο ψήστης (`requirePlayableH264`, μέσω `videoCodecFamilyOf(entry.type)`,
     ίδιες αρνήσεις, ίδια σειρά) **και** η αγγελία, πάνω στο `FileRecord.videoFacts.codec`, χωρίς bytes. Προφίλ H.264 (`avcC`),
     ήχος και όρια μένουν **μόνο** στον ψήστη.
   - **Πολιτική** (`lib/listings/listing-video-policy.ts`): `knownListingVideoRefusal(file)`. Αν το `videoFacts` λείπει ή είναι
     `null`, επιστρέφει `null` (αποφασίζει ο ψήστης). Λέει μόνο «σίγουρα όχι», ποτέ «σίγουρα ναι».
     `LISTING_VIDEO_KNOWN_REFUSAL = 'exclude'` (απόφαση Giorgio): το γνωστό απορριπτέο δεν πιάνει τη θέση βίντεο και την παίρνει
     το επόμενο έγκυρο. Η αιτία δεν χάνεται — η ίδια συνάρτηση την ονομάζει για την οθόνη (Β5). Την τιμή τη διαβάζει **μόνο** ο κριτής.
   - **Συμβόλαιο**: `videoFacts` στους `ListingFileCandidate` και `AgencyMediaCandidate` (ταξιδεύει όπως το `storagePlacement`).
     Ο `agency-media.reader` διαβάζει όλο το έγγραφο ⇒ καμία αλλαγή ερωτήματος. Ο φάκελος του ιδιώτη δεν δημοσιεύει βίντεο.
   - **Άγκυρες**: `mp4-boxes.test.ts` Κ1/Κ2 (για κάθε `VIDEO_CODEC_FAMILIES`, ίδια απάντηση με το `inspectMp4`) ·
     `listing-video-known-refusal.test.ts` (Π: τρεις καταστάσεις του `videoFacts` · Κ: ο κριτής με **και τις δύο** τιμές της
     πολιτικής, `jest.isolateModules`) · `agency-media-video-slot.test.ts` Θ1–Θ5 (HEVC πρώτο ⇒ φεύγει το H.264 · χωρίς μέτρηση ⇒
     όπως πριν · το όριο του ενός ισχύει).
   - ⚠️ Μέχρι το deploy Functions + τη συμπλήρωση (Giorgio) τα παλιά βίντεο δεν έχουν `videoFacts` ⇒ ο προέλεγχος σωπαίνει (σωστό,
     όχι λάθος). Ο ψήστης μένει η αυθεντία. 🔜 **Β5**: η οθόνη σειράς (`ListingMediaOrderPanel`) δείχνει την αιτία με όνομα.

**Φάση 1 — τι έγινε:**
- `RenderJobDoc.codec?` (persisted) · `UpdateRenderJobInput.codec` · `JobRecord.codec: AnimationCodec | null` · `StatusExtras.codec`.
- Το `renderBlob` επιστρέφει `{ blob, codec }` και το `completeJob` γράφει τον codec **στην ίδια εγγραφή** με το `done` (Firestore
  και store) ⇒ η σημείωση δεν μπορεί να φτάσει χωρίς την ολοκλήρωση.
- Hydrate: ο codec **έρχεται από το Firestore** (`d.codec ?? existing?.codec ?? null`) και μπαίνει στον φρουρό ισότητας, ώστε μια
  διαφορά μόνο στον codec να μην καταπίνεται. Το `retry` τον ξεχνά (η επόμενη απόδοση ξανανιχνεύει).
- ⚠️ **Κενό που προϋπήρχε (βρέθηκε στη ζωντανή επαλήθευση)**: το `hydrateFromFirestore` **δεν το καλεί κανείς** στην παραγωγή
  (μόνο τα tests) και το `BimAnimationsService.subscribeRenderJobs` δεν έχει καταναλωτή ⇒ η ουρά είναι **μόνο της συνεδρίας**· μετά
  από επαναφόρτωση είναι άδεια. Ο codec **είναι** στο Firestore (επαληθευμένο: `codec: "vp9"` μαζί με το `done`), και το hydrate
  τον φέρνει όταν καλεστεί — αλλά η σημείωση φαίνεται μετά από επαναφόρτωση μόνο όταν συνδεθεί η συνδρομή. ✅ **Κλειστό — §3.11** (2026-12-02):
  η ουρά συγχρονίζεται με το Firestore, με μίσθωση ανά δουλειά.
- Παλιά δουλειά χωρίς codec ⇒ `null` = «δεν ξέρουμε», **ποτέ** «H.264 εξ ορισμού».
- Νέο `render-codec-notice.ts`: η **ΜΙΑ** απάντηση «θέλει σημείωση αυτός ο codec;» (τη ρωτά και η υπόδειξη της Φάσης 2).
- `RenderQueuePanel`: το «Ολοκληρώθηκε» μένει πράσινο· από κάτω γραμμή τόνου προειδοποίησης με εικονίδιο **και** κείμενο
  («VP9 · περιορισμένη συμβατότητα»), πλήρης εξήγηση με το επόμενο βήμα στο tooltip **και** σε `sr-only` για αναγνώστες οθόνης.
  Ίδιο σχήμα με τη γραμμή αποτυχίας.
- Κανόνες Firestore: **καμία αλλαγή** — το `update` του `render_jobs` δεν περιορίζει κλειδιά.

**Άγκυρες**: `render-codec-notice.test.ts` (VP9 ⇒ σημείωση · H.264 ⇒ καμία · άγνωστο ⇒ καμία) · `render-queue-store.test.ts`
(codec από Firestore σε άδειο store · παλιά δουλειά ⇒ `null` · ο φρουρός ισότητας δεν καταπίνει τον codec · `done` τον κρατά ·
`retry` τον ξεχνά).

### 3.10 Η ΣΤΑΤΙΚΗ απόδοση γίνεται αρχείο του ΕΡΓΟΥ — ίδια κλάση με το §3.7 (2026-12-02, Giorgio: «ναι σε όλα»)

**Πρόβλημα** (μετρημένο, όχι υπόθεση): το `render-output-writer.ts` (ADR-366 §B.4) έκανε σκέτο `uploadBytes` στη διαδρομή
φωτογραφιών του έργου **και** `setDoc` σε δεύτερη συλλογή `bim_renders`. Η συλλογή **δεν είχε κανόνα** στο `firestore.rules`
⇒ default-deny (`firestore.rules:35`) ⇒ το `setDoc` απορριπτόταν, το `catch` κατέβαζε την εικόνα, και ο χρήστης έβλεπε μόνο
`console.warn`. Επαλήθευση: `bim_renders` = **0 έγγραφα** στην παραγωγή· Storage: σε **κανένα** από τα 6 έργα των 4 εταιρειών
δεν υπάρχει φάκελος `photos/` ⇒ **κανένα ορφανό**, καμία μεταφορά. Η «αποθήκευση στο έργο» δεν πέτυχε ποτέ.

**Έρευνα** (Enscape · Twinmotion · Autodesk Rendering/ACC · Archicad · Cinema 4D Picture Viewer · V-Ray VFB · Drive/Figma):
κανένας δεν κάνει την απόδοση **αρχείο του έργου** — είναι αρχείο δίσκου (Enscape, Archicad), ιστορικό που χάνεται με τη συνεδρία
(Cinema 4D), ή ξεχωριστή γκαλερί (Autodesk Rendering: χωρίς καταγραφή ρυθμίσεων). Η εικόνα **δεν κουβαλά τη συνταγή της**· η
αναπαραγωγή ζει στη σκηνή (Twinmotion/Enscape δένουν ρυθμίσεις με την όψη). Το Drive κρατά σταθερή ταυτότητα + εκδόσεις.

**Απόφαση — Φ1 (✅ υλοποιήθηκε)**:
- **ΕΝΑΣ πυρήνας για βίντεο ΚΑΙ εικόνα**: το `bim-3d/animation/render-project-file.ts` γενικεύτηκε — `PROJECT_RENDER_DESTINATIONS`
  (`video` → `videos`/`'video'` · `still` → `photos`/`'photo'`, ίδια ζεύγη με το `PROJECT_MEDIA` της καρτέλας) ·
  `projectRenderFileSpec(kind, target, title?)` · `publishProjectRenderFile`. Το API της κίνησης (`renderFileSpec` ·
  `publishRenderAsProjectFile`) μένει ίδιο, πάνω στον πυρήνα ⇒ ο `animation-queue-processor` δεν αγγίχτηκε.
- ⚠️ **Στις «Φωτογραφίες» κρίνει η ΚΑΤΗΓΟΡΙΑ, όχι ο σκοπός** (εύρημα test): το `'photo'` είναι μετα-σκοπός (`META_TAB_PURPOSES`)
  ⇒ η καρτέλα δέχεται κάθε σκοπό μέσα στο `photos`. Η μετάλλαξη που κρύβει την εικόνα είναι η κατηγορία — εκεί η άγκυρα.
- **Ο writer** περνά από τον αγωγό (`uploadEntityFile`: pending → resumable → μικρογραφία → ready) και επιστρέφει
  **ονομασμένο** αποτέλεσμα: `RenderOutputResult` = `written { savedDisk, project }` | `export-failed`, με
  `ProjectSaveState` = `not-requested` · `saved` · `company-missing` · `output-too-large` · `upload-failed`.
  **Η απόδοση δεν χάνεται ποτέ**: ό,τι δεν έγινε αρχείο του έργου κατεβαίνει — μία φορά, όχι δύο.
- **Μήνυμα στον άνθρωπο** (ήταν `console.warn`): νέο καθαρό `render-output-notice.ts` → `render.completion.*`
  (el+en `bim3d.json`· νέα `companyMissing` · `outputTooLarge` με `{limit}` από τη σταθερά · `exportFailed`), ειδοποίηση από το
  `use-bim3d-render-controls.ts` (το `BimViewport3DInner.tsx` είναι ήδη 500 γραμμές). Το `companyId ?? ''` έγινε `null` ⇒
  `company-missing` αντί για κενό κάτοχο που θα αποτύγχανε ανώνυμα στους κανόνες.
- **Ταβάνι**: το γενικό 50 MB έκοβε ένα PNG 8K. Νέο `RENDER_STILL.projectStillMaxBytes` (**2 GiB**, παράγεται από τη μεγαλύτερη
  εικόνα του διαλόγου: 16384² RGBA = 1 GiB ακατέργαστο, και PNG θορυβώδους περιεχομένου μπορεί να το ξεπεράσει) ⇔ σκέλος
  `isProjectRenderStillUpload()` του `canonical_no_project` (μόνο έργο · `photos` · `image/(png|jpeg)`, προσθετικό). Άγκυρα κειμένου
  `bim-3d/render/__tests__/project-render-still-storage-ceiling.test.ts` + Ζ1–Ζ6 στη σουίτα emulator. Πάνω από το ταβάνι ⇒
  **κανένα** ανέβασμα, `output-too-large` + λήψη.
- **Αφαιρέθηκαν**: `COLLECTIONS.BIM_RENDERS` · πρόθεμα `bimrnd` + `generateBimRenderId` (class + convenience) · `'bim_renders'` στη
  λίστα του mcp-server. Το `'bim-render'` του spatial-tour (ADR-884, πηγή λήψης 360°) είναι **άλλη** έννοια — έμεινε.

**Ανάπτυξη**: το σκέλος Storage θέλει `firebase deploy --only storage`. Μέχρι τότε περνούν εικόνες έως 50 MB· οι μεγαλύτερες
αποτυγχάνουν ειλικρινά (`upload-failed` + λήψη).

**Επόμενες φάσεις — πέρα από τους μεγάλους** (εγκρίθηκαν, σειρά εξάρτησης):
- **Φ2 — η συνταγή στο αρχείο**: `FileRecord.renderRecipe` γίνεται ένωση με διακριτικό (κάτοψη ADR-909 · απόδοση 3D)· οι αποθηκευμένες
  κατόψεις **χωρίς** `kind` διαβάζονται ως κάτοψη. Κάμερα = `Camera3DPose` (ADR-400, ίδιο σχήμα με το `restoreCameraView`) +
  ανάλυση · SPP · preset · μορφή · αποθορυβοποίηση · αποκοπή.
- **Φ3 — από ποια έκδοση του μοντέλου**: `sourceRevisions` (ADR-845 Ο-25). **Ο πελάτης λέει ΠΟΙΑ αρχεία σκηνής, ο server γράφει
  ΣΕ ΠΟΙΟ revision** (`readSourceRevisions`) — ποτέ revision από τον πελάτη.
- **Φ4 — η εικόνα περιγράφει τον εαυτό της**: η συνταγή και μέσα στο PNG (`iTXt`) — δεν βρέθηκε σε κανέναν από τους ερευνηθέντες.
- **Φ5 — στη γκαλερί**: «μπαγιάτικη» μέσω `modelFreshness` + «Ξαναπόδωσε από εδώ».

**Άγκυρες Φ1**: `render-project-file.test.ts` (8) · `render-output-writer.test.ts` (8) · `render-output-notice.test.ts` · 
`project-render-still-storage-ceiling.test.ts` · `project-video-storage-ceiling.test.ts` (η διάζευξη του `allow write` μεγάλωσε).

### 3.11 Η ουρά αποδόσεων ανήκει στο ΕΡΓΟ — επιβιώνει το reload, και κάθε δουλειά είναι ΜΙΣΘΩΣΗ (2026-12-02, Giorgio: «ναι, πριν τις Φάσεις 2/3»)

**Πρόβλημα** (§3.9 ⚠️): η ουρά ζούσε μόνο όσο η καρτέλα — `hydrateFromFirestore` χωρίς καλούντα, `subscribeRenderJobs` χωρίς
καταναλωτή. Ο έλεγχος SSoT έδειξε ότι η σκέτη σύνδεση της συνδρομής θα έφερνε **έξι** σφάλματα: (1) ορφανές δουλειές
(`queued`/`rendering` νεκρής καρτέλας) θα ξεκινούσαν μόνες τους μέσω του `tryClaim`· (2) ο processor απέδιδε τη ρύθμιση του
**φορτωμένου** `AnimationStore`, όχι της δουλειάς ⇒ επανάληψη = λάθος κίνηση· (3) το `finalizeFailed` δεν έγραφε στο Firestore
⇒ «`rendering` για πάντα»· (4) `removeJob`/`clearCompleted` δεν έσβηναν το έγγραφο ⇒ η συνδρομή θα τα ξανάφερνε· (5) η δουλειά
δεν κρατούσε όνομα/καρέ (το hydrate έδειχνε το id)· (6) το hydrate **αντικαθιστούσε** τη λίστα αντί να συμφιλιώνει.

**🔴 Υπάρχον σφάλμα που βρέθηκε (main, πριν από αυτή την αλλαγή)**: η «συνέχεια από σημείο ελέγχου» έβγαζε **βίντεο χωρίς αρχή**.
Τα καρέ μιας διακοπής ζουν μόνο στη μνήμη (`encode-canvas-video.ts`, `BufferTarget`)· η επανάληψη μιας `cancelled-resumable`
δουλειάς κωδικοποιούσε τα καρέ N…τέλος σε **νέο** MP4. Διόρθωση (Giorgio: «όπως οι μεγάλοι παίκτες»): η απόδοση ξεκινά
**πάντα από το καρέ 0** (Resolve · AME) — το `resolveStartFrame` αφαιρέθηκε, το `startFrameIndex` δεν περνά πια. Η ετικέτα
«Ακυρώθηκε — συνεχίσιμη» έγινε «**Διακόπηκε**» (η τιμή `cancelled-resumable` μένει: είναι στο Firestore και στο enum των κανόνων).
⏳ **Αληθινή συνέχεια** (κωδικοποιημένα κομμάτια σε OPFS, συνέχεια από το τελευταίο keyframe): θέλει το `src/lib/media/video-encoding/*`,
που είναι **κλειστό** σε αυτή τη γραμμή εργασίας ⇒ χωριστή εργασία, με έγκριση του ιδιοκτήτη και του Giorgio.

**Τι κάνουν οι μεγάλοι** (έρευνα 2026-12-02, §6): DaVinci Resolve / Adobe Media Encoder — η δουλειά κρατά **στιγμιότυπο** των
ρυθμίσεων τη στιγμή που μπαίνει στην ουρά· μετά από crash δεν ξεκινά μόνη της (αναφορές φόρουμ, όχι επίσημη τεκμηρίωση). Cloud
Tasks / Pub/Sub / Fowler «Lease» — **μίσθωση με heartbeat και fencing token**· όποιος δει ληγμένη μίσθωση την «θερίζει».
Firebase: υποσυλλογή όταν τα ερωτήματα είναι ανά γονέα, collection-group όταν διασχίζουν γονείς.

**Απόφαση:**
1. **Στιγμιότυπο προδιαγραφής** `RenderJobDoc.spec = { config, animationName, totalFrames }`, γραμμένο ΜΙΑ φορά στη δημιουργία
   (`createLeasedRenderJob` στο `animation-action-handlers.ts`). Ο processor αποδίδει **αυτό** (`resolveRenderConfig`)· παλιά δουλειά
   χωρίς στιγμιότυπο ⇒ η κίνηση **όπως είναι αποθηκευμένη** (`getAnimation`), ποτέ η κίνηση που είναι ανοιχτή στην οθόνη.
2. **Μίσθωση** (`render-job-lease.ts`): `leaseToken` (fencing, νέο σε κάθε κράτηση, `generateOpaqueToken`) · `leaseDevice` (= το id
   της ενεργής σύνδεσης, `sessionService.getCurrentSessionId` — υπάρχον SSoT, κοινό σε όλες τις καρτέλες, επιβιώνει το reload) ·
   `heartbeatAt` (`serverTimestamp`). Η δουλειά **γεννιέται κρατημένη**· η «Επανάληψη» κρατά με συναλλαγή (`requeueRenderJob`, μόνο
   από τελική κατάσταση ⇒ δύο καρτέλες δεν την αποδίδουν δύο φορές). Κάθε εγγραφή του κατόχου που αλλάζει κατάσταση είναι **fenced**
   (`updateRenderJobFenced`): `rendering` πριν το πρώτο καρέ (χαμένη κράτηση ⇒ καμία απόδοση), `done`/`failed`/`cancelled-resumable`
   στο τέλος — **και μετά** λήγει η κράτηση (αλλιώς ένας παρατηρητής θα έβλεπε νεκρό κάτοχο σε έγγραφο που λέει ακόμη `rendering`).
3. **Ζωντάνια — βελτίωση πάνω στους μεγάλους** (Giorgio: «Web Locks + heartbeat»):
   - **Ίδιος browser → Web Locks API.** Ο κάτοχος κρατά κλειδαριά με όνομα το token **πριν** γράψει την κράτηση· ο browser την
     ελευθερώνει αμέσως όταν η καρτέλα κλείσει ή καταρρεύσει. «Διακόπηκε» **αμέσως** μετά το reload, και **ποτέ** ψευδώς — ενώ ένα
     σκέτο heartbeat ή θα έχανε κρυμμένη ζωντανή καρτέλα (ο Chrome φρενάρει τους χρονομετρητές της έως 1/λεπτό) ή θα αργούσε λεπτά.
     ⚠️ Το σύνολο κλειδαριών ρωτιέται **φρέσκο** μετά από κάθε στιγμιότυπο, ποτέ από μνήμη: μια παλιά απάντηση θα «θέριζε» δουλειά
     που μόλις γεννήθηκε.
   - **Άλλη συσκευή → heartbeat** (`RENDER_LEASE_HEARTBEAT` 5″), κριμένο με **παρατηρημένη αλλαγή στο ΤΟΠΙΚΟ ρολόι** — όχι σύγκριση
     ρολογιών, άρα ανεπηρέαστο από απόκλιση ρολογιού. Σιωπή > `RENDER_LEASE_TTL` (2′ ≥ 2× το φρένο κρυφής καρτέλας) ⇒ νεκρός·
     heartbeat παλιότερο από TTL + 10′ ⇒ νεκρός χωρίς αναμονή.
   - Νεκρός ⇒ η οθόνη δείχνει **αμέσως** «Διακόπηκε» και ο reaper (`reapRenderJob`) γράφει `cancelled-resumable` με συναλλαγή,
     **μόνο αν το token δεν άλλαξε** (ιδεμποτές, ασφαλές για πολλούς παρατηρητές).
4. **Συγχρονισμός** (`render-queue-sync.ts`, μέσα από το `useAnimationQueueProcessor` — το `BimViewport3DInner.tsx` είναι ακριβώς
   500 γραμμές): `subscribeByProject` + `subscribeRenderJobs` ανά κίνηση — οι **υπάρχουσες** συνδρομές. **Όχι collection-group**: το
   repo το απαγορεύει ρητά στον πελάτη (`firestore.rules`: `workspace_members`, `engagements` — ADR-787 Ε-5 §4 #1), και θα ήθελε
   κανόνα + δείκτη + deploy, ενώ οι παλιές δουλειές (χωρίς `projectId`) δεν θα φαίνονταν. Συμφιλίωση σε **καθαρή** συνάρτηση
   (`render-queue-reconcile.ts`): η δουλειά που κρατά αυτή η καρτέλα μένει τοπική αρχή (πρόοδος ανά καρέ)· κάθε άλλη από το Firestore·
   ξένη δουλειά **ποτέ** `lease: 'mine'` ⇒ ο processor (`status === 'queued' && lease === 'mine'`) δεν μπορεί να την πιάσει.
   `fileId` μόνο αν το `outputAssetId` είναι ταυτότητα `FileRecord` (`isEnterpriseIdOfPrefix`).
5. **Εντολές χρήστη** (`render-queue-commands.ts`): «Επανάληψη» · «Αφαίρεση» · «Καθαρισμός» αλλάζουν πρώτα την οθόνη (αισιόδοξα) και
   μετά το Firestore. Το store μένει χωρίς I/O.
6. **UI**: ξένη κράτηση ⇒ σήμα «Σε άλλη καρτέλα ή συσκευή» με την πρόοδο του Firestore, **χωρίς** ενέργειες (el+en
   `animation.queue.status.renderingElsewhere`).

**Όροι του ιδιοκτήτη (§3.8) τηρήθηκαν**: `withActiveRenderJob` και οι 5 άγκυρές του **ανέγγιχτα** — η κράτηση στο Firestore γίνεται
μέσα στο σώμα της μίσθωσης (`startRendering`). `storage.rules` · `firestore.rules` · `src/lib/media/video-encoding/*`: **καμία
αλλαγή** (ο κανόνας `update` του `render_jobs` δεν περιορίζει κλειδιά).

**Γνωστά όρια**: (α) πρόοδος (`progress`/`lastSampleCount`) γράφεται **χωρίς** fencing — ένας κάτοχος που έχασε την κράτηση μπορεί
να γράψει πρόοδο έως ένα heartbeat (5″)· η **κατάσταση** δεν αλλάζει ποτέ χωρίς fencing. (β) Κάτοχος που έχασε την κράτηση την ώρα
του ανεβάσματος: το αρχείο του έργου υπάρχει, αλλά το `done` απορρίπτεται (fencing) — καταγράφεται `warn`. (γ) Παλιά δουλειά χωρίς
στιγμιότυπο, της οποίας η κίνηση σβήστηκε ⇒ αποτυγχάνει με `no-waypoints` (κανένα στιγμιότυπο για να αποδοθεί).

**Άγκυρες**: `render-queue-reconcile.test.ts` (νεκρός ⇒ «Διακόπηκε» · ζωντανός αλλού ⇒ μόνο ανάγνωση · ξένη δουλειά ποτέ «δική μας» ·
η δική μας κερδίζει · όνομα/καρέ από στιγμιότυπο ή κίνηση · σειρά · ίδια αναφορά) · `render-job-lease.test.ts` (κλειδαριά ίδιου
browser · άμεσος θάνατος μετά το reload · παρατηρημένη σιωπή άλλης συσκευής · κανένα ρολόι · χωρίς Web Locks) ·
`render-queue-store.test.ts` (hydrate με κρίσεις · `enqueue` αναβαθμίζει δουλειά που ήρθε πρώτα από το Firestore · έξοδος από έργο).

### 3.12 Ποιότητα εξόδου · όρια πλατφορμών · ζώνες ασφαλείας (2026-12-03, Giorgio: «όπως οι μεγάλοι, χωρίς εκπτώσεις»)

**Αρχή**: κάθε αριθμός βγαίνει από τη **σελίδα ή το πρότυπο της ίδιας της πλατφόρμας** (επαλήθευση 2026-12-03). Οι οδηγοί
τρίτων διαφωνούν μεταξύ τους (π.χ. YouTube Shorts: δεξί περιθώριο 120 ή 173 px) και **δεν** χρησιμοποιήθηκαν.

**Bitrate = παράγωγο της γεωμετρίας, όχι πεδίο του προφίλ.** `VIDEO_BITRATE_LADDER` (`media-constants.ts`) = ο επίσημος
πίνακας SDR του YouTube (VBR): 1080p → **8 Mbps** στα 24–30 fps · **12 Mbps** στα 48–60 · 2160p → 45 / 68 (το άνω όριο του
εύρους). Γραμμή = η **μικρή** πλευρά (1080×1920 = «1080p»). `outputBitrate()` το υπολογίζει· το `composeTimelineVideo` το περνά
και στην **ανίχνευση** codec και στην κωδικοποίηση (ίδια ερώτηση με ίδια απάντηση). Τα 10 Mbps που είχαν αναφερθεί είναι η γραμμή
**HDR**, όχι SDR. Το `VIDEO_ENCODING.defaultBitrate` (5 Mbps) μένει μόνο για την εξαγωγή 3D (ADR-366).

**Προφίλ ≠ πλατφόρμα.** Το προφίλ είναι **καρέ**· η πλατφόρμα **προορισμός** (ένα 9:16 πάει σε πολλές). Νέο
`src/config/video-platform-specs.ts` — `VIDEO_PLATFORM_SPECS`, ένα σημείο, με `evidence` + `sources` + `verifiedOn` ανά τιμή:

| Πλατφόρμα | Διάρκεια | Μέγεθος | Bitrate | fps | Codec | Ζώνη (πάνω · κάτω · αριστ. · δεξ.) | Απόδειξη ζώνης |
|---|---|---|---|---|---|---|---|
| YouTube Shorts | ≤ 3′ | — | — | — | — | 15% · 35% · 4,4% · 17,8% (288/672/48/192 px σε 1080×1920) | Google Ads 9128498, επίσημη εικόνα με ετικέτες |
| Instagram Reels | 3″–15′ | 300 MB | ≤ 25 Mbps VBR | 23–60 | H.264 · HEVC | 14% · 35% · 6% · 6% | Meta Ads Guide (κείμενο) |
| Facebook Reels | 3–90″ | — | — | 24–60 | H.264 · H.265 · VP9 · AV1 | ίδια με Meta | Meta Ads Guide |
| TikTok | ≤ 3′ (κάποιοι 10′) | 4 GB | — | 23–60 | H.264 · H.265 · VP8 · VP9 | 12,5% · 34,4% · 11,1% · 11,1% **+ στήλη κουμπιών** 120 px από τα 560 px και κάτω (720×1280) | επίσημο πρότυπο `Feed.png`, μετρημένο |

**Το εύρημα που οι τρίτοι έχαναν**: η ασφαλής περιοχή του TikTok **δεν είναι ορθογώνιο** — τα κουμπιά κάτω δεξιά κόβουν μια
στήλη μέσα στο περιθώριο. Γι' αυτό η ζώνη είναι «περιθώρια + `extraCovered` κουτιά», όχι 4 αριθμοί.

**Τι κάνουν οι μεγάλοι** (έρευνα 2026-12-03): Adobe Express — επικάλυψη ανά πλατφόρμα, μόνο στην επεξεργασία, δεν εξάγεται.
Premiere / CapCut — **καμία** ενσωματωμένη (αιτήματα χρηστών ανοιχτά· λύση: εισαγόμενο PNG). Kapwing / Tella — επικάλυψη. **Κανείς
δεν ελέγχει**: δείχνουν γραμμές και αφήνουν τον άνθρωπο να κοιτάξει.

**Εμείς απαντάμε** (`safe-zone-check.ts`): η μηχανή ξέρει πού είναι κάθε στρώμα σε κάθε καρέ, άρα `safeZoneIssues(timeline,
platforms)` επιστρέφει «το στρώμα X μπαίνει στη ζώνη του TikTok από 4,2″ έως 6,0″». Δειγματοληψία στα **καρέ του ίδιου του
βίντεο** με την **ίδια** `animatedBox` που ζωγραφίζει ο αποδοτής (εξήχθη από ιδιωτική σε εξαγόμενη — καμία δεύτερη γεωμετρία)· ένα
slide-in που περνά από τη ζώνη αναφέρεται μόνο όσο περνά. Στρώμα που καλύπτει όλο το καρέ = φόντο, δεν αναφέρεται. Ζώνη 9:16
δεν εφαρμόζεται σε 16:9. `platformConstraintIssues(timelineVideoFacts(timeline, codec?), platforms)` = διάρκεια · μέγεθος (το
**κοινό** `estimateEncodedBytes` με το παράγωγο bitrate) · bitrate · fps · codec. **Όλα προειδοποιήσεις (Δ36)** — τίποτα δεν
κόβεται ούτε μετακινείται: μια πλατφόρμα αλλάζει UI πριν αλλάξουμε εμείς τον αριθμό.

⏳ **Καταναλωτές**: η επικάλυψη + λίστα της προεπισκόπησης (ADR-956 §4.2) υπάρχει από 2026-12-04 → **§3.16**· ο έλεγχος
ποιότητας (Δ36, Φ3) όχι ακόμη. Τα σύμβολα εξάγονται από την πόρτα `@/lib/media/video-composer`. ⚠️ Ο TikTok δηλώνει ότι η ζώνη αλλάζει με το μήκος της λεζάντας —
το πρότυπο είναι η τυπική περίπτωση. ⚠️ Keyframe: έχουμε 1″· το YouTube ζητά GOP μισό του frame rate, η Meta κλειστό GOP 2–5″ —
**δεν** άλλαξε, ανοιχτό για απόφαση → **§3.13**.

### 3.13 Keyframes: ένα σχέδιο για όλο το βίντεο · keyframe σε κάθε αλλαγή σκηνής · μέτρηση του διαστήματος (2026-12-03, Giorgio: «ναι»)

**Εύρημα στον κώδικα του Mediabunny 1.66.5** (`dist/modules/src/media-source.js` ~γρ. 457–473):
1. Τα keyframes διαστήματος μπαίνουν σε **σταθερό πλέγμα** (`floor(timestamp / interval)`) που ένα εξαναγκασμένο keyframe **δεν
   μηδενίζει**: αλλαγή σκηνής στο 4,9″ + πλέγμα στο 5,0″ = δύο keyframes σε απόσταση 3 καρέ (χαμένα bits).
2. Η λογική διαστήματος τρέχει **μόνο** όταν λείπει το `keyFrame`· ένα ρητό `keyFrame: false` **σβήνει** και το keyframe
   διαστήματος. Το σχέδιο του handoff-16 («`isKeyFrame(i)` → true/false») θα έκοβε σιωπηλά **όλα** τα keyframes — και στο 3D.

**Λύση** (`video-encoding/key-frame-plan.ts`, καθαρή): ο κοινός κωδικοποιητής σχεδιάζει τα keyframes **όλου** του βίντεο πριν
αρχίσει και δίνει **ρητή** απόφαση σε **κάθε** καρέ (`source.add(sample, { keyFrame })`) — η λογική του Mediabunny παρακάμπτεται
επίτηδες. Κανόνες (x264 `keyint` + `scenecut`, βελτιωμένοι επειδή ξέρουμε τις αλλαγές **από πριν** — ένας ζωντανός encoder όχι):
(1) το πρώτο καρέ · (2) κάθε `requiredKeyFrames` (αλλαγή σκηνής) · (3) κανένα κενό πάνω από το διάστημα· ανάμεσα σε δύο σταθερά
keyframes τα επιπλέον μοιράζονται **ισόποσα** (ποτέ keyframe λίγα καρέ πριν από αλλαγή), μετά το τελευταίο ακολουθούν το διάστημα.
Χωρίς αλλαγές σκηνής (3D, ADR-366) το αποτέλεσμα είναι **ακριβώς** το παλιό πλέγμα (0, 30, 60…).

**Οι αλλαγές σκηνής** (`video-composer/timeline-timing.ts` `sceneCutFrames`) βγαίνουν καρέ-καρέ από την **ίδια**
`locateTimelineTime` που ρωτά ο αποδοτής — όχι από στρογγύλευση του `startSec × fps`, ώστε η αλλαγή να μην πέφτει ποτέ ένα καρέ
δίπλα από ό,τι ζωγραφίζεται. Ο `composeTimelineVideo` τις δίνει στον κωδικοποιητή. Όφελος: κάθε σκηνή αναζητήσιμη, και βάση για
ένωση κεφαλαίων χωρίς επανακωδικοποίηση (§4.5).

**Μέτρηση του διαστήματος** (ανοιχτό — αριθμοί πριν από απόφαση): `/test-harness/keyframe-measurement` κωδικοποιεί το ίδιο reel
(6 πραγματικές φωτογραφίες + κινούμενο κείμενο, 1080×1920 30 fps 8 Mbps, σκηνές **εκτός** πλέγματος) από τον **δρόμο του
προϊόντος** με 0,5″ / 1″ / 2″ (+ αλλαγές σκηνής) και 1″ **χωρίς** αλλαγές σκηνής (η παλιά συμπεριφορά), και διαβάζει το αρχείο
πίσω: μέγεθος = το Blob · keyframes **επαληθευμένα στο bitstream** (`verifyKeyPackets`, όχι ο πίνακας του container) και
συγκρίσιμα με το σχέδιο · ποιότητα = PSNR/SSIM luma **κάθε** καρέ έναντι του αποδοτή (`lib/media/image-quality-metrics.ts`,
ορισμοί x264/FFmpeg: BT.709 Y′, μπλοκ 4×4, παράθυρα 8×8 βήματος 4). Ανάγνωση MP4: `video-encoding/read-encoded-video.ts` (μέσα στην
πόρτα του `mediabunny`, όρος 3 του §4.1). Οι παράμετροι μέτρησης περνούν από `measurementOverrides` του composer — **ποτέ** από
καλούντα προϊόντος.

**Αποτελέσματα** (2026-12-03, Chrome, κωδικοποίηση στη CPU, H.264, 498 καρέ — όλα αποκωδικοποιήθηκαν):

| Παραλλαγή | Μέγεθος | vs 1″ | PSNR μέσο / ελάχ. (dB) | SSIM μέσο / ελάχ. | Keyframes | Σχέδιο |
|---|---|---|---|---|---|---|
| 0,5″ + αλλαγές | 8,02 MB | +36% | 46,31 / 41,89 | 0,9919 / 0,9832 | 36 | ✅ |
| 1″ + αλλαγές | 5,91 MB | — | 46,06 / 41,90 | 0,9916 / 0,9869 | 20 | ✅ |
| **2″ + αλλαγές** | **4,92 MB** | **−17%** | **46,10 / 41,90** | **0,9916 / 0,9869** | 12 | ✅ |
| 1″ μόνο πλέγμα (παλιό) | 6,22 MB | +5% | 45,78 / 41,06 | 0,9912 / 0,9857 | 20 | ❌ |

- Το 0,5″ πληρώνει +36% bytes για +0,26 dB (κάτω από το ορατό) και **χειρότερο** ελάχιστο SSIM.
- Τα keyframes στις αλλαγές σκηνής είναι **καθαρό κέρδος**: −5% μέγεθος **και** +0,84 dB στο χειρότερο καρέ έναντι του πλέγματος.
- 🔑 Στο «μόνο πλέγμα» ο encoder του Chrome έβαλε **μόνος του** keyframes στα 81 · 175 · 412 — ακριβώς στις αλλαγές φωτογραφίας
  (`keyFrame: false` είναι υπόδειξη, όχι εντολή) ⇒ ζεύγη 81/90 · 175/180 · 412/420, η σπατάλη που προέβλεψε το εύρημα 1. Το σχέδιο
  βάζει τα keyframes εκεί που τα θέλει και ο encoder, χωρίς διπλά.
- Ο πραγματικός ρυθμός (2,4–3,9 Mbps) έμεινε κάτω από τον στόχο 8 Mbps: στατικό υλικό ⇒ ο encoder δεν πιέζεται από bitrate. Σε υλικό
  με πολλή κίνηση (3D, drone) κάθε keyframe στερεί bits από τα P-καρέ ⇒ το μεγαλύτερο διάστημα ευνοείται **ακόμη περισσότερο**.
- ⚠️ Όρια: ένα reel, ένα μηχάνημα.

**Απόφαση (Giorgio, 2026-12-03): `keyFrameIntervalSec: 2`** + keyframe σε κάθε αλλαγή σκηνής. Meta Reels/Instagram (κλειστό GOP
2–5″) ✅· YouTube ζητά 0,5″ αλλά ξανακωδικοποιεί κάθε ανέβασμα — η μέτρηση δεν έδειξε κανένα κέρδος για το 0,5″. Επηρεάζει και την
εξαγωγή 3D (ADR-366): αναζήτηση ανά 2″ αντί για 1″.

### 3.14 Οθόνη προεπισκόπησης — Στάδιο 1: ρολόι · φόρτωση assets · player (2026-12-04, Giorgio: σχέδιο handoff-18 σε 3 στάδια)

**Δ20α σε κώδικα**: η προεπισκόπηση ζωγραφίζει με τον **ΕΝΑ** `renderTimelineFrame` — δεν υπάρχει δεύτερος ζωγράφος. Ό,τι βλέπει
ο άνθρωπος είναι καρέ-καρέ ό,τι θα κωδικοποιηθεί. Θέση: σελίδα διαχειριστή **μέσα** στην εφαρμογή (`/admin/video-preview`,
super-admin, απόφαση Giorgio 2026-12-03), πάνω στο δοκιμαστικό reel, μέχρι το στούντιο του ADR-956. Το test harness **δεν**
εισάγεται στο admin: ό,τι μοιράζονται κεντρικοποιήθηκε πίσω από την πόρτα του `video-composer`.

| Στρώμα | Αρχείο | Ευθύνη |
|---|---|---|
| ρολόι (καθαρό) | `video-composer/playback-clock.ts` | καρέ = συνάρτηση του **χρόνου που πέρασε** από άγκυρα (`anchorPlayback` → `playbackFrameAt`), όχι του πλήθους των rAF (πρότυπο Remotion `use-playback`)· άκρα **κρατιούνται** (μπροστά: τελευταίο καρέ, πίσω: 0) με `ended`· loop και στις δύο κατευθύνσεις· `playbackStartFrame` (play στο άκρο ⇒ από την άλλη άκρη)· `shuttleRate` J/K/L (±1 → ±2 → ±4, αλλαγή κατεύθυνσης ⇒ ±1) |
| φόρτωση (μία) | `video-composer/load-timeline-assets.ts` | `loadTimelineAssets(sources, signal)` — fetch + `createImageBitmap`, `Promise.allSettled`· αποτυχία/ακύρωση ⇒ κλείνει ό,τι φορτώθηκε και πετά `TimelineCompositionError('asset-unavailable', id)` (νέος κωδικός) ή το `signal.reason`· `releaseTimelineAssets` κλείνει τα bitmaps |
| δοκιμαστικό reel | `video-composer/reference-reel.ts` | `REFERENCE_REEL_SOURCES` + `referenceReelTimeline(texts)` — ίδιο χρονολόγιο με τη μέτρηση του §3.13· τα κείμενα έρχονται **απ' έξω** (ο composer δεν μεταφράζει): το admin από τα locales (`files-media:media.referenceReel.*`), το harness με τις σταθερές λεζάντες της μέτρησης |
| hooks | `hooks/media/useTimelinePlayback.ts` · `useTimelineAssets.ts` | αναπαραγωγή (rAF μόνο όσο υπάρχει ταχύτητα, νέα κατάσταση React **μόνο** όταν αλλάζει καρέ, παύση σε κρυμμένη καρτέλα, ξαναγκύρωση σε κάθε seek/αλλαγή ταχύτητας) · φόρτωση με `AbortController` και απελευθέρωση στο cleanup |
| οθόνη | `components/video-composer/TimelinePreviewPlayer.tsx` · `TimelinePlayerControls.tsx` · `timeline-player-shortcuts.ts` | καμβάς στο εγγενές μέγεθος του προφίλ (κλίμακα με CSS) · scrubber με ticks αλλαγής σκηνής και κεφαλαίων (`sceneCutFrames` · `timelineChapterMarkers`) · μεταφορά (αρχή · −1 καρέ · play/pause · +1 · τέλος) · ρολόι, καρέ, ταχύτητα |
| κοινό χειριστήριο | `components/ui/media/timeline-scrubber.tsx` | μεταφέρθηκε από το `dxf-viewer` (ADR-682) — ένας scrubber για 3D και βίντεο |

**Πληκτρολόγιο** (εστίαση στην περιοχή του player): Space εναλλαγή · K στάση · J/L shuttle · ←/→ ±1 καρέ · Shift+←/→ ±1″ · Home/End.
Συνδυασμοί με Ctrl/Meta/Alt **μένουν στον browser** (WCAG 2.1.4)· Space/Enter πάνω σε κουμπί ανήκουν στο κουμπί.

**Προσβασιμότητα**: περιοχή με `aria-roledescription` · καμβάς `role="img"` · scrubber με `aria-valuetext` «χρόνος από διάρκεια ·
κεφάλαιο» στη **λαβή** (εκεί ζει ο ρόλος `slider` στο Radix) · κουμπιά `IconButton` (ετικέτα = όνομα + tooltip).

**Tests**: `playback-clock.test.ts` · `timeline-player-shortcuts.test.ts` · `timeline-scrubber.test.tsx` — 42/42 πράσινα (2026-12-04).
⚠️ Δεν έχει γίνει ακόμη επαλήθευση στον browser.

**Επόμενα** (σχέδιο handoff-18): **Στάδιο 2** — ζώνες ασφαλείας (`safeZoneCoveredBoxes` + `VIDEO_PLATFORM_SPECS`) · επιλογή εξωφύλλου ·
εξαγωγή MP4 (`composeTimelineVideo` + πρόοδος + ακύρωση + `triggerExportDownload`). **Στάδιο 3** — λωρίδα μικρογραφιών ·
προσαρμοστική ανάλυση (χαμηλότερη **μόνο** όσο παίζει) · `prefers-reduced-motion` ⇒ χωρίς αυτόματη αναπαραγωγή.

### 3.15 Οθόνη προεπισκόπησης — Στάδιο 2, σημείο 8: εξαγωγή MP4 (2026-12-04, σχέδιο handoff-18/19 · μοιρασιά με §3.16)

Η εξαγωγή **δεν** προσθέτει μηχανή: καλεί το `composeTimelineVideo` (§3, Μ1) — τον ίδιο ζωγράφο με τον player (Δ20α) — και
δίνει το αρχείο στο `triggerExportDownload` (`src/lib/exports/trigger-export-download.ts`, SSoT των παραγόμενων αρχείων).

| Στρώμα | Αρχείο | Ευθύνη |
|---|---|---|
| δουλειά | `hooks/media/useTimelineExport.ts` | `start` / `cancel` / `state` (`idle` · `exporting{percent}` · `done{sizeBytes}` · `cancelled` · `error{code}`)· **ιδεμποτία**: δεύτερο `start` όσο τρέχει αγνοείται (ποτέ δύο κωδικοποιητές)· `AbortController` — ακύρωση και **unmount** σταματούν τον κωδικοποιητή· το `AbortError` γίνεται `cancelled`, **όχι** σφάλμα· πρόοδος = ένα render ανά αλλαγή **ακέραιου ποσοστού**· σφάλμα ⇒ `exportErrorCode` (κωδικός `TimelineCompositionError` ή `VideoEncodingError`, αλλιώς `unknown`) + log |
| οθόνη | `components/video-composer/TimelineExportPanel.tsx` | κουμπί «Εξαγωγή MP4» ↔ «Ακύρωση» · `Progress` + `role="status"` · μέγεθος αρχείου (`formatFileSize`) · σφάλμα από **ρητό** χάρτη κωδικός→κλειδί (`Record<TimelineExportErrorCode, …>`: νέος κωδικός χωρίς μετάφραση = σφάλμα τύπου) |
| player | `TimelinePreviewPlayer.tsx` — νέο prop `suspended` | όσο εξάγει, κάθε αναπαραγωγή σταματά (`usePauseWhileSuspended`) ώστε ο βρόχος rAF να μη μοιράζεται CPU με τον κωδικοποιητή· `aria-busy` |
| σελίδα | `VideoPreviewPageContent.tsx` — `ReadyPreview` | η δουλειά ζει στον γονέα ⇒ **μία** πηγή για «εξάγει;» (player + panel), καμία δεύτερη συγχρονιζόμενη κατάσταση |

i18n: `files-media:media.videoExport.*` (el/en). Όνομα αρχείου: `reference-reel.mp4` (σταθερό ASCII — όταν έρθουν οι οντότητες του
ADR-956, το όνομα το δίνει ο προσαρμογέας).

⚠️ **Δεν έχει επαληθευτεί ακόμη**: κανένα test γράφτηκε/έτρεξε για το hook, καμία δοκιμή στον browser (αναμένουν έγκριση Giorgio).

### 3.16 Οθόνη προεπισκόπησης — Στάδιο 2, σημεία 6+7: ζώνες ασφαλείας · εξώφυλλο (2026-12-04, Giorgio: «όπως οι μεγάλοι, και παραπάνω» · μοιρασιά με §3.15)

**Τι κάνουν οι μεγάλοι** (έρευνα 2026-12-04): **Adobe Express** — επιλογή **μίας** μορφής (Instagram reel, TikTok video…),
οδηγοί στον καμβά, μόνο στην επεξεργασία, δεν εξάγονται. **DaVinci Resolve** — μενού «Safe Area» με επικαλύψεις social, μία
κάθε φορά (πηγή τρίτων). **YouTube Shorts** — στο desktop **3 προτεινόμενα καρέ** εξωφύλλου, στο κινητό οποιοδήποτε καρέ, ή
ανέβασμα. **Αυτόματο thumbnail YouTube** (Google Research 2015) — μοντέλο ποιότητας βαθμολογεί καρέ και κρατά τα καλύτερα· η
επιλογή συσχετίζεται ισχυρά με την **καθαρότητα** (arXiv 1609.01388). Instagram/TikTok — scrub σε καρέ + προεπισκόπηση κοπής.

**Σημείο 6 — ζώνες ασφαλείας.** Πρότυπο Adobe/Resolve: διακόπτης + **μία** πλατφόρμα. **Παραπάνω**: (α) μετρητής προβλημάτων
ανά πλατφόρμα στον επιλογέα· (β) λίστα «“στρώμα” κάτω από τα κουμπιά, 0:04–0:06» με μετάβαση στο καρέ (= η προσβάσιμη μορφή
της επικάλυψης)· (γ) το στρώμα που εισβάλλει **σε αυτό το καρέ** πλαισιώνεται. Κανείς από τους μεγάλους δεν ξέρει *ποιο*
στοιχείο μπαίνει στη ζώνη — εμείς το ξέρουμε (§3.12).

**Σημείο 7 — εξώφυλλο.** Πρότυπο YouTube: **3 προτάσεις** + «Ορισμός τρέχοντος καρέ» από τον ίδιο τον player (ακρίβεια καρέ,
χωρίς δεύτερο scrubber). **Παραπάνω**: το YouTube έχει μόνο pixel και μαντεύει αν ένα καρέ είναι μισό fade· η μηχανή **ξέρει**.
Υποψήφιοι μόνο καρέ όπου **κάθε** ορατό στρώμα είναι σε ηρεμία (ίδιο `layerAppearanceAt` με τον αποδοτή), ένας ανά σκηνή: το
διάστημα με τα **περισσότερα** στρώματα (λεζάντα που δεν βγήκε ακόμη = λείπει περιεχόμενο), μετά το μακρύτερο, το μέσο του. Μετά
pixel: φωτεινά πριν από σκοτεινά (`isDarkFrame`, κανόνας του εξωφύλλου ανεβασμένου βίντεο), καθαρότερα πρώτα. Όλα σκοτεινά ⇒
προτείνονται (το βίντεο **είναι** σκοτεινό). Σκοτεινό επιλεγμένο εξώφυλλο ⇒ προειδοποίηση. Λήψη = WebP πλήρους μεγέθους.

| Στρώμα | Αρχείο | Ευθύνη |
|---|---|---|
| μετρική | `lib/media/image-quality-metrics.ts` — `laplacianVariance` | καθαρότητα = διακύμανση Laplacian 4 γειτόνων (Pech-Pacheco 2000), δίπλα στα PSNR/SSIM |
| εξώφυλλο ανεβάσματος | `lib/media/video-poster-frame.ts` — `VIDEO_POSTER_QUALITY` (εξάγεται) · `posterFrameSize(w, h, maxEdge?)` | **μία** μορφή/ποιότητα/ταβάνι για κάθε εξώφυλλο βίντεο |
| υποψήφιοι (καθαρό) | `video-composer/cover-frame-candidates.ts` | `coverCandidateFrames` (δομή) · `rankCoverCandidates` (pixel) |
| απόδοση | `video-composer/render-poster-frame.ts` | `scoreCoverFrame` (δείγμα 256 px) · `renderCoverFrame` (WebP) — με `createFrameCanvas` + **τον ένα** `renderTimelineFrame` |
| ζώνες τώρα | `video-composer/safe-zone-check.ts` — `safeZoneIntrusionsAt` | ποια στρώματα και πού, σε μία στιγμή· **ένας** κοινός βοηθός (`forEachIntrusion`) με το `safeZoneIssues` ⇒ οι δύο απαντήσεις δεν μπορούν να διαφωνήσουν |
| hooks | `hooks/media/useSafeZones.ts` · `usePosterFrame.ts` | πλατφόρμες που ισχύουν για την αναλογία (`safeZoneApplies`), θέματα ανά πλατφόρμα · προτάσεις με παραχώρηση στον browser ανά καρέ, εγκατάλειψη σε αλλαγή, ανάκληση κάθε object URL |
| οθόνη | `components/video-composer/SafeZoneOverlay.tsx` · `SafeZonePanel.tsx` · `PosterFramePicker.tsx` | SVG σε κλάσματα καρέ (`viewBox 0 0 1 1`), διαφάνεια ομάδας (καμία διπλή σκίαση στις γωνίες), `non-scaling-stroke`, `aria-hidden` · `Switch` + `SegmentedControl` + λίστα · `<figure>` + προτάσεις `aria-pressed` |
| player | `TimelinePreviewPlayer.tsx` — `renderOverlay(frame)` · `renderTools(session)` | επικάλυψη μέσα σε `relative inline-block` περιτύλιγμα του καμβά (ευθυγράμμιση χωρίς μέτρηση)· εργαλεία **μετά** την περιοχή του player, ώστε το πληκτρολόγιό του να μην παίρνει τα πλήκτρα τους |

🔑 **Η επικάλυψη δεν ζωγραφίζεται ποτέ στο καρέ** — ο μόνος ζωγράφος μένει το `renderTimelineFrame`, άρα το MP4 δεν μπορεί να
κουβαλήσει οδηγούς (κανόνας Adobe Express, εδώ δομικός). i18n: `files-media:media.safeZones.*` · `media.poster.*` (el/en).
Εξώφυλλο: `reference-reel-cover.webp`.

❌ **Εκτός (απόφαση Giorgio 2026-12-04)**: προεπισκόπηση κοπής εξωφύλλου (πλέγμα Instagram 3:4, ροή Facebook 1:1) — καμία
**επίσημη** πηγή για τους αριθμούς, και η αρχή του §3.12 δέχεται μόνο επίσημες. ⚠️ TikTok: η ζώνη αλλάζει με το μήκος της
λεζάντας (§3.12) — η επικάλυψη δείχνει την τυπική περίπτωση.

**Tests** (εγκεκριμένα): `image-quality-metrics.test.ts` (+3) · `safe-zone-intrusions.test.ts` · `cover-frame-candidates.test.ts`
→ **22/22** · `output-quality-and-platforms.test.ts` (υπάρχον, μετά την αναδιάρθρωση) → **13/13** (2026-12-04).
⚠️ Δεν έχει γίνει ακόμη επαλήθευση στον browser.

### 3.17 Οθόνη προεπισκόπησης — Στάδιο 3: λωρίδα μικρογραφιών · ανάλυση αναπαραγωγής · reduced motion (2026-12-04, Giorgio: «όπως οι μεγάλοι, και παραπάνω» · σχέδιο «ΕΓΚΡΙΝΩ»)

**Τι κάνουν οι μεγάλοι** (έρευνα 2026-12-04):
- **Λωρίδα**: τα Premiere, Final Cut και YouTube Studio δείχνουν **συνεχές filmstrip ευθυγραμμισμένο με τον χρόνο**. Ο Firefly Video Editor έχει τις μικρογραφίες ενεργές εξ ορισμού. Το YouTube δείχνει storyboard sprite όταν ο δείκτης περνά πάνω από τη γραμμή χρόνου. Στο Premiere τα ↑/↓ πηγαίνουν στο προηγούμενο/επόμενο σημείο κοπής.
- **Ανάλυση**: το Premiere έχει Playback Resolution Full/½/¼ και ξεχωριστή Paused Resolution. Το DaVinci Resolve έχει Timeline Proxy Resolution ½/¼ (στο πέταγμα, χωρίς αρχεία) και **Performance Mode = Automatic από προεπιλογή**. Γνωστό πρόβλημα στο Premiere: σε ½ οι μάσκες και τα εφέ μετατοπίζονται.
- **Reduced motion**: κατά το WCAG 2.2.2, κίνηση που ξεκινά μόνη της και κρατά πάνω από 5″ χρειάζεται ορατή παύση. Η αυτόματη αναπαραγωγή μπαίνει υπό τον όρο `prefers-reduced-motion: no-preference`. Το media query **δεν** αντικαθιστά το κουμπί παύσης.

**Παραπάνω από τους μεγάλους**:
- (α) Κάθε πλακίδιο δείχνει το **καρέ σε ηρεμία** που είναι πλησιέστερο στο κέντρο του, μέσα στο ίδιο διάστημα **και** στην ίδια σκηνή. Ο κανόνας είναι ο ίδιος με τους υποψηφίους εξωφύλλου (`settledLayerCount`, έγινε εξαγόμενος). Οι άλλοι έχουν μόνο pixel και δείχνουν μισά fade.
- (β) Κάθε αλλαγή σκηνής είναι **κενό** μέσα στη λωρίδα (`clearRect`). Φαίνεται το φόντο του θέματος, χωρίς χρώμα σκληρογραμμένο στον καμβά.
- (γ) Το hover δείχνει το **ακριβές** καρέ κάτω από τον δείκτη, από τον ίδιο ζωγράφο, μαζί με τον χρόνο του. Το YouTube δείχνει το πλησιέστερο sprite.
- (δ) Η ½ ανάλυση **δεν** μπορεί να μετατοπίσει τίποτα, γιατί ο `renderTimelineFrame` στήνει τη σύνθεση σε κλάσματα του καρέ.
- (ε) Η Αυτόματη ανάλυση **μετρά** τον χρόνο του ζωγράφου, δεν μαντεύει. Επιπλέον δεν ζωγραφίζει ποτέ περισσότερα pixel από όσα δείχνει η οθόνη (ύψος CSS × `devicePixelRatio`).
- (στ) Στην «Αυτόματη» η επιλογή δείχνει και το σκαλί που επέλεξε («Αυτόματη · ½»). Το Resolve το κρύβει.

| Στρώμα | Αρχείο | Ευθύνη |
|---|---|---|
| καρέ λωρίδας (καθαρό) | `video-composer/filmstrip-frames.ts` | `filmstripFrames(timeline, tileCount)`: ένα καρέ ανά ίσο διάστημα, αυτό σε ηρεμία που είναι πλησιέστερο στο κέντρο, μέσα στο διάστημα και στη σκηνή του· αλλιώς το κέντρο. `frameAtRatio`: καρέ κάτω από τον δείκτη |
| ανάλυση (καθαρό) | `video-composer/playback-resolution.ts` | `PLAYBACK_SCALES` 1/½/¼ · ρυθμίσεις `auto·full·half·quarter` · `nextAutoScale`: πέφτει όταν ο ζωγράφος ξεπερνά το 50% του διαστήματος καρέ και ανεβαίνει μόνο όταν η πρόβλεψη (κόστος ∝ κλίμακα²) δίνει κάτω από 30% (υστέρηση) · `displayScaleCap` · `effectivePlaybackScale`: σε παύση **πάντα 1** |
| hooks | `hooks/media/usePlaybackResolution.ts` · `useTimelineFramePainter.ts` · `useFilmstrip.ts` | κυλιόμενος μέσος **μόνο όσο παίζει**, νέα κατάσταση React μόνο όταν αλλάζει σκαλί · ο ορατός καμβάς **κρατά τις πλήρεις διαστάσεις** (ζωγραφίζει σε καμβά εκτός οθόνης και κάνει ένα `drawImage`), άρα το κουτί δεν πηδά και η επικάλυψη των ζωνών μένει ευθυγραμμισμένη · λωρίδα σε **έναν καμβά sprite**, χωρίς WebP και χωρίς object URLs, με παραχώρηση ανά πλακίδιο (`sleep(0)`, SSoT `lib/async-utils`) και εγκατάλειψη σε κάθε αλλαγή |
| οθόνη | `components/video-composer/TimelineFilmstrip.tsx` · `filmstrip-pointer.ts` · `PlaybackResolutionSelect.tsx` | λωρίδα `aria-hidden` κάτω από τον scrubber, με δικό της playhead. Hover και σύρσιμο **εκτός κατάστασης React** (μετακίνηση με transform, ζωγραφική ανά rAF μόνο όταν αλλάζει καρέ, pointer capture στο σύρσιμο) · `Select` (ADR-001) στη γραμμή ελέγχων |
| player | `TimelinePreviewPlayer.tsx` · `TimelinePlayerControls.tsx` · `timeline-player-shortcuts.ts` | `autoPlay?`: αποφασίζεται **μία** φορά στο mount, μόνο αν `!prefersReducedMotion()` (SSoT `lib/a11y/reduced-motion`) και ο player δεν είναι `suspended` · όσο `suspended`, τα play/toggle/shuttle είναι no-op και το κουμπί είναι απενεργοποιημένο (πριν ξεκινούσε ένα καρέ, §3.15) · ↑/↓ = `adjacentCutFrame` (η αρχή και το τέλος μετρούν ως σημεία κοπής, όπως στο Premiere) · νέο slot `trailing` στα controls |
| σύνθεση | ~~`components/video-composer/TimelineStudioPreview.tsx`~~ — **αποσύρθηκε 2026-12-04** (§3.20 (δ) μέρος 2), μαζί με τον compact `TimelinePreviewPlayer.tsx`· αντικαταστάθηκε από τον `editor/VideoEditorWorkspace` (engine `use-timeline-player-engine` · `PlayerStage` · `PlayerTransport` · καρτέλες `useVideoEditorTabs`), που τον καλούν και οι δύο ξενιστές | *(ιστορικό)* **ολόκληρο** το στούντιο προεπισκόπησης (player + εξαγωγή + ζώνες + εξώφυλλο + §3.17) σε **ένα** συστατικό με props `{timeline, assets, fileName, coverFileName, autoPlay?}`. Το καλούν η σελίδα admin (χωρίς autoPlay) και το Reel εταιρείας (ADR-956, `autoPlay`). Ήταν το ιδιωτικό `ReadyPreview` της σελίδας και εξήχθη ώστε η Β να μη γράψει κλώνο |

**Προσβασιμότητα**: η λωρίδα είναι βοήθημα δείκτη. Οι ίδιες θέσεις υπάρχουν σε προσβάσιμη μορφή στον scrubber (slider) και στα ↑/↓. i18n: `files-media:media.playback.*` (el/en) · `media.videoPreviewPage.shortcuts` (+ ↑/↓).

✅ **Tests (διορθώθηκε 2026-12-05 — η γραμμή έλεγε «δεν γράφτηκαν», ο κώδικας τα έχει)**: `video-composer/__tests__/filmstrip-frames.test.ts` · `playback-resolution.test.ts` · `components/video-composer/__tests__/timeline-player-shortcuts.test.ts` (`adjacentCutFrame`).
⚠️ **Μένει**: ο προϋπολογισμός 50%/30% της Αυτόματης ανάλυσης είναι πρώτη τιμή, **όχι μετρημένη**.

### 3.18 Φ3 / Γ1 — υπότιτλοι (εμφανίσεις · SRT/VTT) και ο ΕΝΑΣ προέλεγχος (2026-12-04, Giorgio: σχέδιο Γ «ΟΚ» · μεταφορά SSoT «ΝΑΙ» · αρχεία «όπως οι μεγάλοι»)

**Γιατί.** Το Δ37 ζητά συνοδευτικό αρχείο υποτίτλων και το Δ36 αυτόματο έλεγχο ποιότητας. Ο έλεγχος κώδικα (grep) βρήκε τη μισή
λογική **ήδη γραμμένη, αλλά κλειδωμένη στον προσαρμογέα εταιρείας** (`company-video-captions.ts`, ADR-956), μαζί με τους κανόνες
Netflix μέσα στο `COMPANY_VIDEO_TIMING`. Αν η μηχανή είχε δεύτερο αντίγραφο για τα αρχεία και τον έλεγχο, το «διαβάζεται;» θα
μπορούσε να απαντηθεί διαφορετικά από αυτόν που φτιάχνει τους υπότιτλους και από αυτόν που τους ελέγχει.

**Τι έγινε.**
1. **Κανόνες = ένα σημείο**: `VIDEO_CAPTION_RULES` στο `src/config/media-constants.ts`. Τιμές από τους οδηγούς του Netflix: ελληνικός οδηγός = 17 χαρακτήρες/δευτ. (ενήλικες) και 42 χαρακτήρες/γραμμή· γενικές απαιτήσεις = έως 2 γραμμές και ⅚″–7″ ανά εμφάνιση. Κενά και σημεία στίξης **μετρούν** (Netflix FAQ). Χαρακτήρες = code points της μορφής NFC (`captionCharCount`), ώστε το «ά» να μετρά 1 όπως κι αν πληκτρολογήθηκε.
2. **Πακετάρισμα σε εμφανίσεις → μηχανή**: `video-composer/captions/caption-chunks.ts` (`captionChunks` · `packSentences` · `fitsInFrame` · `readingDurationSec`), μεταφερμένο από την εταιρεία **χωρίς αλλαγή συμπεριφοράς**. Το `CaptionFrame` κουβαλά πλέον `lineHeight`, την **ίδια** τιμή που παίρνει το στρώμα, αντί για σταθερά της εταιρείας. Η μέτρηση = `TimelineTextMeasure` (`createCanvasTextMeasure`, ίδια γραμματοσειρά με τη ζωγραφική). Το `company-video-captions.ts` έμεινε λεπτό στρώμα που ξαναεξάγει (τα ονόματα που χρησιμοποιεί ο προσαρμογέας δεν άλλαξαν).
3. **Ποιο κείμενο είναι υπότιτλος**: νέο προαιρετικό `TimelineTextLayer.role?: 'caption'`, χωρίς αλλαγή έκδοσης σχήματος (ανεκτικός αναγνώστης). Υπότιτλος = μέρος του μηνύματος που διαβάζεται (αργότερα και ακούγεται, Δ24/Δ27). Χωρίς `role` = τίτλος (όνομα, τηλέφωνο, ιστοσελίδα): φαίνεται, αλλά δεν μπαίνει στα αρχεία. Ο προσαρμογέας εταιρείας σημαδεύει τις διαδοχικές εμφανίσεις (γάντζος · σώμα · κάρτα · λεζάντα φωτογραφίας).
4. **Εμφανίσεις = το παράθυρο της οθόνης**: `captions/caption-cues.ts` (`timelineCaptionCues`). Κάθε εμφάνιση είναι ένα στρώμα `caption` με **ακριβώς** το παράθυρό του (`layerWindow`, το ίδιο που χρησιμοποιεί η ζωγραφική), μετατοπισμένο σε χρόνο βίντεο. Το αρχείο και το κείμενο στην εικόνα **δεν μπορούν** να διαφωνήσουν ούτε σε λέξη ούτε σε χρόνο.
5. **SRT και VTT**: `captions/caption-files.ts` (`serializeSrt` · `serializeVtt` · `serializeCaptions` · `formatCaptionTimestamp` · `CAPTION_FILE_MIME`). Βγαίνουν και τα δύο, όπως στα μεγάλα εργαλεία: SRT από Premiere, Descript και Remotion, VTT για το YouTube και κάθε player στο web. Βγαίνουν από την **ίδια** λίστα εμφανίσεων. Οι γραμμές **ξανασπάνε για τον αναγνώστη του αρχείου** (≤ 42 χαρακτήρες, **ισορροπημένα** με το κοινό `wrapTextToLines`), αφού ο player της πλατφόρμας ζωγραφίζει με δική του γραμματοσειρά. Στο VTT γίνεται escape των `&` `<` `>`. Καμία βιβλιοθήκη (N.5).
6. **Ο ΕΝΑΣ προέλεγχος**: `preflight/video-preflight.ts` (`videoPreflight` · `captionPreflightIssues`). Μία λίστα με διακριτούς τύπους (`platform` · `safe-zone` · `caption-too-fast` · `caption-too-brief`) **πάνω** στους υπάρχοντες ελέγχους (`platformConstraintIssues` · `safeZoneIssues`), χωρίς να τους ξαναγράφει. Όλα είναι **προειδοποιήσεις** (Δ36). Εμφάνιση **μακρύτερη** από 7″ δεν αναφέρεται, γιατί η τελευταία εμφάνιση κάθε σκηνής μένει επίτηδες ως το κόψιμο και κείμενο που μένει περισσότερο δεν είναι ποτέ δυσανάγνωστο. Οι νέοι έλεγχοι (αντίθεση, ένταση ήχου — §3.19) μπαίνουν **εδώ** ως νέοι τύποι.

7. **Το πάνελ (2026-12-04)**: δύο καρτέλες του επεξεργαστή (§3.20). **«Υπότιτλοι»**: εμφάνιση στην **προεπισκόπηση** μόνο (όπως το «μάτι» κομματιού του Premiere): ο player παίρνει `withoutCaptions(timeline)`, ενώ MP4 και εξώφυλλο αποδίδονται από το πλήρες χρονολόγιο. Ίδιες διάρκειες ⇒ ίδιος αριθμός καρέ ⇒ ο player κρατά καρέ και αναπαραγωγή (το `useTimelinePlayback` απλώς περιορίζει στο νέο timing). Λήψη SRT/VTT από την **ίδια** λίστα εμφανίσεων, μέσα από τη μία πόρτα λήψης παραγόμενων αρχείων (`triggerExportDownload`, όπως εξώφυλλο και MP4· η §3.5 αφορά αρχείο στο Storage και δεν ταιριάζει σε blob του browser). Όνομα = το όνομα του MP4 με `.srt`/`.vtt`. **«Προέλεγχος»**: η ΜΙΑ λίστα του `videoPreflight` για τις πλατφόρμες του `useSafeZones` (οι δύο καρτέλες κρίνουν τις ίδιες), ομαδοποιημένη (όρια πλατφόρμας · ζώνες · υπότιτλοι · ήχος), όλα προειδοποιήσεις (Δ36). Κλικ ⇒ μετάβαση στο καρέ όταν το εύρημα έχει χρόνο (ζώνη: `fromSec` · υπότιτλος: `cue.startSec`). Οι καρτέλες ζουν σε **έναν καταχωρητή** (`ENGINE_TABS`).

8. **Αντίθεση κειμένου (2026-12-05, σχέδιο handoff-31/32 «ΕΓΚΡΙΝΕΤΑΙ» · κατώφλι μεγέθους (β) εγκεκριμένο από τον συντονιστή)**: νέο εύρημα `text-contrast` στον ΕΝΑ προέλεγχο, ομάδα **«Αναγνωσιμότητα»** ανάμεσα σε υπότιτλους και ήχο. Το εργαλείο ΞΕΡΕΙ τι είναι κείμενο και τι φόντο, άρα δεν μαντεύει από pixel.
   - **ΠΟΙΟ / ΠΟΤΕ / ΠΑΝΩ ΣΕ ΤΙ** (`preflight/text-contrast.ts`, καθαρό): ένα δείγμα ανά στρώμα κειμένου, στη μέση της **ηρεμίας** του (μετά την είσοδο, πριν την έξοδο· αλλιώς μέση του `layerWindow`), ευθυγραμμισμένο σε καρέ. Φόντο = το χρονολόγιο **χωρίς** το στρώμα και ό,τι είναι πάνω του (ό,τι είναι κάτω — σκίαση, φωτογραφία — μένει· ίδιες διάρκειες ⇒ ίδιο ρολόι, πρότυπο `withoutCaptions`). Κουτί = `animatedBox` (το ΕΝΑ «πού είναι τώρα;»), συντηρητικό: κουτί στρώματος, όχι σφιχτό κουτί μελανιού.
   - **ΠΙΞΕΛ** (`hooks/media/useTextContrastProbe.ts`): ο ΕΝΑΣ ζωγράφος εκτός οθόνης εξάγεται ως `sampleTimelineFrame` (`render-poster-frame.ts`, τον καταναλώνει και το `scoreCoverFrame`) — κανένας καμβάς στο hook. Δείγμα: μακριά πλευρά `TEXT_CONTRAST_SAMPLE_EDGE = 640` (reel ⇒ 360×640). Χρώμα κειμένου = γέμισμα 1×1 σε `createFrameCanvas` + `getImageData` (ο αναλυτής που ζωγραφίζει είναι ο αναλυτής που κρίνει· κανένας δεύτερος αναλυτής CSS). Παραχώρηση `sleep(0)` ανά στρώμα· μπαγιάτικη εκτέλεση ⇒ πετιέται· αποτυχία ⇒ `undefined` («δεν κρίθηκε»), ποτέ ψευδές εύρημα.
   - **ΠΟΣΟ**: ανά εικονοστοιχείο, το κείμενο με το άλφα του συντίθεται σε sRGB πάνω στο φόντο (όπως ο browser) και κρίνεται το **χειρότερο 5% των λόγων** (`worstPercentile`) — ο μέσος όρος κρύβει τη φωτεινή κηλίδα κάτω από μια λέξη. Το `secondaryText` του Reel (άλφα 0,82) μετρά όπως φαίνεται.
   - **ΜΕ ΠΟΙΟ ΚΑΤΩΦΛΙ**: WCAG 2.2 §1.4.3 — 3:1 για «μεγάλο» (≥ 18pt, ή ≥ 14pt με βάρος ≥ 700, `WCAG_LARGE_TEXT`), αλλιώς 4,5:1 (`videoTextSizeClass` · `textContrastLimit`). Ένα καρέ βίντεο δεν έχει CSS px, άρα χρειάζεται αναφορά: **μικρή πλευρά του καρέ = `VIDEO_TEXT_REFERENCE_CSS_PX` = 320** (`config/media-constants.ts`) — το πλάτος αναδίπλωσης του WCAG §1.4.10, δηλαδή το χειρότερο συνήθες κινητό: η **συντηρητική** επιλογή. Για το `REEL_TYPE_SCALE`: name 22,4px έντονο ⇒ 3:1 · body 16px · caption 12,2px · contact 14,4px ⇒ 4,5:1 (πίνακας-test + οριακές περιπτώσεις). ⚠️ **Αύξηση σε 360 (ή παραπάνω) κάνει ΠΙΟ ΕΥΚΟΛΟ ένα κείμενο να λογιστεί «μεγάλο» ⇒ κρίνεται με 3:1 αντί 4,5:1 ⇒ ΛΙΓΟΤΕΡΗ αυστηρότητα. Μην το «χαλαρώσεις» στα τυφλά.**
   - **SSoT αριθμητικής WCAG**: νέο `src/lib/color/wcag-contrast.ts` (`WCAG_CONTRAST` = το ΕΝΑ μητρώο κατωφλίων του src · `relativeLuminance` μέσω `srgbToLinearUnit` · `luminanceContrast` · `contrastRatio` · `compositeOver` · `contrastVerdict` · `worstPercentile`). Το `lib/landing/hero-legibility.ts` (ADR-881) έγινε λεπτό στρώμα πάνω του — ίδιες εξαγόμενες υπογραφές, ίδιοι αριθμοί (ίδιος δείκτης `⌊0,95·n⌋`· άγκυρα `hero-legibility.test.ts` πράσινη).
   - ⚖️ **ΖΕΥΓΟΣ node ↔ runtime (δηλωμένο)**: η ίδια αριθμητική ζει και στο `scripts/lib/contrast/wcag-contrast.js` (οι πύλες 3.38/3.40/3.45 τρέχουν με σκέτο node και δεν εισάγουν TS· ο κώδικας παραγωγής δεν εισάγει από `scripts/`). Εκτελεστική άγκυρα: `src/lib/color/__tests__/wcag-contrast-parity.test.ts` — ίδια `relativeLuminance`/`contrastRatio`/`compositeOver` σε πλέγμα, και τα όρια του `grade()` του script = `WCAG_CONTRAST`. Τα κυριολεκτικά `4.5` στα `theme-pairing.js`/`selection-control-role.js` μένουν (ανοιχτή πρόταση, εκτός σταδίου).

**Τι δεν έγινε ακόμη.**
- ~~Ο ήχος στον προέλεγχο~~ — **μπαγιάτικο, διορθώθηκε 2026-12-05**: ο επεξεργαστής περνά `audio` (`VideoEditorWorkspace` → `useVideoPreflight(…, audio.report, …)`).
- ~~Έλεγχος αντίθεσης κειμένου~~ — ✅ έγινε 2026-12-05 (σημείο 8).
- Αντίθεση: κουτί **μελανιού** (σφιχτό, αντί για κουτί στρώματος) και δείγμα σε **περισσότερα** καρέ για στρώματα πάνω σε κινούμενο φόντο (Ken Burns, Κ2) — όχι σε αυτό το στάδιο.
- Όνομα αρχείου για το Facebook (κωδικός γλώσσας στο όνομα): μόνο από πηγές τρίτων, θέλει επαλήθευση από επίσημη πηγή πριν μπει.

**Πηγές.** backlothelp.netflix.com/hc/en-us/articles/235511047 (ελληνικός οδηγός) · …/215758617 (γενικές απαιτήσεις) · …/115001352212 (μέτρηση ταχύτητας) · remotion.dev/docs/captions/exporting (SRT δίπλα στο βίντεο· στο YouTube ανέβασμα SRT) · dap.berkeley.edu/social-media/video-caption-support · support.rev.com/hc/en-us/articles/360034957151 (το Instagram δεν δέχεται αρχείο ⇒ υπότιτλοι στην εικόνα, Δ13/Δ28).

### 3.19 Φ3 / Γ2 — ήχος: μουσική + φωνή → μίξη offline → ένταση ITU BS.1770 → ΕΝΑ κομμάτι AAC στον ΙΔΙΟ κωδικοποιητή (2026-12-04, Giorgio: σχέδιο Γ «ΟΚ» · χωρίς AAC ⇒ βίντεο χωρίς ήχο · εγκρίσεις μέσω συντονιστή)

**Γιατί.** Το Δ24/Δ27 ζητά αφήγηση και μουσική, το Δ36 έλεγχο ποιότητας πριν από τη δημοσίευση, και οι πλατφόρμες (Instagram · Facebook)
ζητούν **AAC**. Ο ήχος πρέπει να είναι μέρος της **συνταγής** (Δ53): ίδιο χρονολόγιο ⇒ ίδιος ήχος, χωρίς ρολόι πραγματικού χρόνου.

**Ροή.** `timeline.audio` → σχέδιο μίξης (καθαρά δεδομένα) → `OfflineAudioContext` → μέτρηση ITU BS.1770 (LUFS με πύλες, true peak 4× — παράθυρο Hann αντί του πίνακα 48 συντελεστών του Παραρτήματος 2, εκτίμηση μέσα σε κλάσμα του dB) →
κανονικοποίηση σε −14 LUFS με όριο −1 dBTP (**ΕΝΑ** gain) → **ΕΝΑ** κομμάτι AAC 48 kHz / 2 κανάλια / 128 kbps → μίξη στο **ΙΔΙΟ**
`Output` του Mediabunny με την εικόνα, **interleaved** ανά 1″ (ο muxer βάζει σε ουρά ανά κομμάτι και εκδίδει με σειρά χρονοσφραγίδας·
όλος ο ήχος μαζί θα έμενε όλος στη μνήμη). Εικόνα και ήχος από την ίδια κλήση ⇒ **δεν μπορούν να αποσυγχρονιστούν**.

**Τι έγινε.**
1. **Σχήμα = μέρος του χρονολογίου**: `TimelineAudio` (`musicClips?: TimelineMusicClip[]` · `voice?: TimelineVoiceClip[]` · `ducking?`) και
   `VideoTimeline.audio?` στο `timeline-types.ts`, μαζί με `TimelineAudioAssets` (αποκωδικοποιημένα `AudioBuffer` ανά `assetId`). Προαιρετικό ⇒
   τα αποθηκευμένα χρονολόγια v1 μένουν έγκυρα (καμία αύξηση έκδοσης σχήματος). **ΕΝΑ σχήμα clip** (`TimelineAudioClip`: `id · assetId ·
   startSec · offsetSec? · durationSec? · gainDb?`, καθαρό JSON)· `TimelineMusicClip` = +`fadeInSec? · fadeOutSec? · loop?`·
   `TimelineVoiceClip` = το ίδιο σχήμα. Δύο δίαυλοι, όπως σε κάθε εργαλείο με ducking: **λωρίδα μουσικής** (τοποθετημένα clips χωρίς
   επικάλυψη — τα όρια τα κρατά ο κάτοχος της λωρίδας· κενό = σιωπή· επανάληψη αν η πηγή είναι μικρότερη) και φωνή (κλιπ στο ρολόι του
   βίντεο). Στάθμη + fades = του **clip**, ducking = του **διαύλου** (κονσόλα μίξης). Η ίδια η φωνή (TTS/κλώνος, Δ27/Ε15) είναι εκτός.
   ⏳ **Πάνω από τους μεγάλους** (2026-12-05, απόφαση ed: όχι τώρα): snap στα όρια σκηνών (`snapTargetsSec` του κελύφους λωρίδων) ·
   «ταίριαξε στη διάρκεια» τύπου Adobe Remix (helpx.adobe.com/premiere-elements/…/music-remix.html) · beats ως σημεία snap (Canva Beat
   Sync, CapCut «Auto mark beats») · ρητό crossfade μεταξύ γειτονικών clips (Final Cut Pro Option-T).
   ⏳ **Λωρίδα στην οθόνη** (κομμάτι 2: `AudioLane` + κυματομορφή): **Σ1 ✅** (καθαρή lib: `audio-peaks.ts` · `music-lane-edit.ts` ·
   `clipId`) · **Σ2 ✅** κατάσταση (`audio-edit.ts`: `TimelineAudioEdit` + ο ΕΝΑΣ reducer `applyAudioEdit`· ο editor κρατά `TimelineAudio` =
   η συνταγή αυτούσια, επιλεγμένο clip = μόνο UI· έτοιμο για το ΕΝΑ ιστορικό undo/redo της dd) · Σ3 UI (+4 σημεία API στο κέλυφος `lanes/` και ΕΝΑΣ τύπος αλλαγής κουτιού, γραμμένα από τη Γ2 με
   πρωτόκολλο προς dd)· **επιμονή** στη «συνταγή» (Κ5)· το μητρώο θα επεκταθεί (το μοντέλο δεν υποθέτει μέγεθος καταλόγου).
   **Κυματομορφή — απόφαση (ed, 2026-12-05):** peaks στον client από το **ΙΔΙΟ** `AudioBuffer` που μιξάρεται (ό,τι βλέπεις = ό,τι
   ακούς, κανένα δεύτερο παράγωγο στο μητρώο της 3.69), πυραμίδα τύπου BBC audiowaveform (min/max ανά 256 δείγματα, ×2 ανά επίπεδο)·
   κυματομορφή κλιμακωμένη με την ενεργή στάθμη + γραμμή «τι ακούγεται» από `planAudioMix`/`gainAt` (Final Cut). Κανένα πακέτο:
   `peaks.js` = LGPL-3.0 ⛔ (N.5)· `wavesurfer.js` = BSD-3 αλλά δεύτερη αρχή χρόνου↔θέσης δίπλα στο `timeline-lane-geometry` ⇒ όχι.
   ⏳ **Μέτρηση χρόνου πυραμίδας**: σε Node (υποκατάστατο, ίδια `buildPeakPyramid`, 290,85″ × 48 kHz × 2 κανάλια) **64–107 ms**
   (5 τρεξίματα) — πάνω από ~50 ms ⇒ **τεμαχισμός ή worker στο Σ3**· ανάγνωση `peaksForClip` 1200 στηλών 0,20 ms. Η μέτρηση **στο
   browser** μένει στη λίστα του Giorgio (απαιτεί ελεύθερη μνήμη).
   **Πηγές μουσικής — απόφαση Giorgio (2026-12-05):** (α) βιβλιοθήκη **ΜΟΝΟ CC0 / CC-BY**· CC-BY ⇒ πλήρες TASL στην αναφορά (Δ49 ·
   CHECK 3.69). (β) **Κλασική μουσική**: η σύνθεση είναι κοινό κτήμα, η **εκτέλεση όχι** ⇒ μόνο **ηχογραφήσεις** με CC0/CC-BY.
   (γ) Πηγές: Musopen, Wikimedia Commons. (δ) Τα κομμάτια **ΚΑΤΕΒΑΙΝΟΥΝ και φυλάσσονται στον δικό μας χώρο**, ποτέ απευθείας σύνδεσμος
   σε ξένο διακομιστή — λόγοι: CORS/διαθεσιμότητα την ώρα της εξαγωγής · απόδειξη της άδειας όπως ήταν τη μέρα λήψης · αμετάβλητο
   κομμάτι · ιδιωτικότητα (κανένα αίτημα του θεατή σε τρίτο) · προμέτρηση έντασης (LUFS) μία φορά. (ε) **Επιμελημένη συλλογή ~20–40**
   κομματιών, όχι ανοιχτός κατάλογος. (στ) Το βίντεο **εξάγεται και χωρίς μουσική**. (ζ) **ΚΑΜΙΑ προεπιλεγμένη μουσική.**
   (η) **Φύλαξη = `public/audio/music`, μέσα στο repo** (απόφαση συντονιστή, έρευνα κομματιού 2): η απόδειξη άδειας της CHECK 3.69
   δένεται στο sha256 των bytes **του ευρετηρίου git** (κλειδί μητρώου = διαδρομή στο repo) ⇒ κομμάτι στο Storage θα ήταν αόρατο στην
   πύλη (το τυφλό σημείο του ADR-805)· ίδιο origin ⇒ μηδέν CORS στην εξαγωγή· η μουσική είναι του προϊόντος, όχι χώρου (κανένα
   `companyId`). Κόστος = bytes για πάντα στο ιστορικό git ⇒ **όριο μεγέθους ανά κομμάτι + AAC ~128 kbps** μέσω του υπάρχοντος κρίκου
   `transcode` του μητρώου. Git LFS: **ΟΧΙ** (δεν είναι γνωστό αν το deploy του Netcup τραβά αντικείμενα LFS).
2. **Σταθερές = ΕΝΑ σημείο**: `AUDIO_ENCODING` · `AUDIO_MIX` στο `src/config/media-constants.ts`, δίπλα στο `VIDEO_ENCODING`.
   Ducking = προεπιλογές Audacity **Auto Duck** (το μόνο εργαλείο που τις δημοσιεύει, manual.audacityteam.org/man/auto_duck.html):
   −12 dB · fade κάτω/πάνω 0,5″ · κενά φωνής < 1″ μένουν χαμηλωμένα. Στόχος −14 LUFS / −1 dBTP: καμία κοινωνική πλατφόρμα δεν
   δημοσιεύει επίσημη τιμή ⇒ ο προέλεγχος **μόνο προειδοποιεί** (Δ36).
3. **Μηχανή** `video-composer/audio/`: `audio-mix-plan.ts` (`planAudioMix` · `duckIntervals` · `gainAt` · `dbToGain` — καθαρή αριθμητική
   που διαβάζει ένα test) · `render-audio-mix.ts` (`renderAudioMix`, OfflineAudioContext + κανονικοποίηση) · `loudness.ts`
   (`integratedLoudness` · `truePeak` · `normalizationGainDb` · `measureLoudness`) · `load-timeline-audio.ts` (`loadTimelineAudio` ·
   `collectTimelineAudioIds`) · `prepare-timeline-audio.ts` (`prepareTimelineAudio` · `TimelineAudioReport`). Το ducking
   **προγραμματίζεται** από τα γνωστά παράθυρα της φωνής, δεν ανιχνεύεται από το σήμα (Μ4: ντετερμινιστικό).
4. **Λήψη = ΕΝΑ fetch**: νέο κοινό `fetchTimelineAssetBody<T>` στο `load-timeline-assets.ts` για εικόνες **και** ήχο (ένα συμβόλαιο
   σφάλματος, ακύρωση ⇒ `signal.reason`)· διαφέρει μόνο η αποκωδικοποίηση.
5. **Κωδικοποιητής**: `video-encoding/audio-track.ts` (`canEncodeAudioTrack` · `createAudioFeeder`) = το **μόνο** σημείο Mediabunny για ήχο·
   `encodeCanvasVideo` δέχεται `audio?: EncodeAudioTrack` και τροφοδοτεί μέσα στο loop των καρέ. Το codec **ρωτιέται πριν** από τη μίξη.
   **Χωρίς AAC στον browser ⇒ βίντεο ΧΩΡΙΣ ήχο** και `ComposedVideo.audio = { status: 'dropped', reason: 'aac-unavailable' }`
   (απόφαση Giorgio) — ποτέ κομμάτι άλλου codec, ποτέ σιωπηλή έκπληξη. Απαντά το ❓ της §4.3 σχεδιαστικά· η μέτρηση στο Netcup μένει.
6. **Πλατφόρμες**: `PlatformAudioSpec` + `audio` για Instagram/Facebook στο `video-platform-specs.ts`, αυτολεξεί από τις σελίδες της Meta
   (διαβάστηκαν 2026-12-04). Το AAC-LC 48 kHz stereo 128 kbps ικανοποιεί **και τα δύο** ταυτόχρονα.
7. **Στον ΕΝΑ προέλεγχο (§3.18)**: `preflight/audio-preflight.ts` (`audioPreflightIssues` · `audioFormatViolations`)· οι τύποι
   `audio-dropped` · `audio-format` · `loudness-off-target` · `true-peak-over` μπαίνουν στην ένωση `VideoPreflightIssue` και το
   `videoPreflight({ …, audio?: TimelineAudioReport })` τους επιστρέφει μετά τους υπόλοιπους. Όλοι προειδοποιήσεις.
8. Εξαγωγή από `@/lib/media/video-composer` (`export * from './audio'`). Καμία νέα βιβλιοθήκη (N.5).

**Τι δεν έγινε ακόμη (σειρά συντονιστή).**
- ✅ **Δοκιμή browser με πραγματικό κομμάτι (2026-12-04, Chrome, dev)**: reel αναφοράς + Schubert → `composeTimelineVideo` → MP4 3.991.793 B.
  Το Mediabunny `Input` διάβασε **2 κομμάτια**: avc 1080×1920 16,600″ και **aac 48 kHz 2ch 16,619″** (Δ 0,019″ < 1 καρέ) · report `included` · 26″.
- ✅ **Ένταση: το ταβάνι true-peak κόβει την κανονικοποίηση** (ΛΥΘΗΚΕ από τον true-peak limiter του επόμενου σημείου· ζωντανά
  **−14,0 LUFS / −1,0 dBTP** για το ίδιο κομμάτι, από −17,27). Το αρχικό εύρημα: Μετρήθηκε −17,27 LUFS / −1,00 dBTP με gain +6,75 dB: το κομμάτι (πιάνο, μεγάλος
  crest factor) φτάνει το −1 dBTP πριν φτάσει το −14 LUFS. Άρα το `loudness-off-target` προειδοποιεί πάντα γι' αυτό το κομμάτι, και **λέει την
  αλήθεια**. Λύση των μεγάλων: **true-peak limiter με look-ahead** πριν από τον στόχο.
- ✅ **True-peak limiter (2026-12-04, απόφαση συντονιστή «Α+Β»)**, γραμμένο. Η σειρά είναι αυτή του FFmpeg `loudnorm`: πρώτα γραμμικό κέρδος,
  και limiter ΜΟΝΟ όταν το κέρδος μόνο του δεν φτάνει.
  - **Έρευνα.** Το Spotify Normal ανεβάζει ήσυχο κομμάτι μόνο όσο επιτρέπει η κορυφή του (−20 LUFS/−5 dBTP ⇒ −16). Ο limiter του έχει attack 5 ms και
    decay 100 ms, με κατώφλι σε **τιμή δείγματος**. Το loudnorm περνά από γραμμικό σε δυναμικό όταν το κέρδος θα έσπαγε το ταβάνι true-peak.
  - **Υλοποίηση.**
    - `audio/normalize-loudness.ts`: (1) μόνο κέρδος, όπως πριν, ακριβές. (2) Κέρδος έως `AUDIO_MIX.limiter.maxReductionDb` (6 dB) πάνω από το
      περιθώριο κορυφής, και μετά limiter, με **μία** διορθωτική επανάληψη αν λείπουν πάνω από `limiterCorrectionLu` (0,1 LU). (3) Αν ο στόχος είναι
      εκτός ορίου, επιστρέφει `limitedBy: 'true-peak'`.
    - `audio/true-peak-limiter.ts`: καθαρή συνάρτηση, χωρίς βιβλιοθήκη. Διαβάζει την περιβάλλουσα `truePeakEnvelope`, δηλαδή τον **ΙΔΙΟ** 4×
      interpolator με τη μέτρηση: το `loudness.ts` απέκτησε την περιβάλλουσα και το `truePeak` είναι πλέον το μέγιστό της. Ένα κέρδος για όλα τα
      κανάλια (stereo-link). Συρόμενο ελάχιστο με μονότονη ουρά O(n), look-ahead 5 ms συν το εύρος του interpolator, και ράμπα (μέσος όρος σε
      κουτί) πριν από την κορυφή. Release 100 ms, ένας πόλος, που μόνο καθυστερεί προς τα πάνω. Στοχεύει 0,0001 dB κάτω από το ταβάνι.
      Δίχτυ ασφαλείας: επαναμέτρηση και στατικό ψαλίδισμα του υπολοίπου.
    - Κάτω από το ταβάνι επιστρέφει τα **ίδια** δείγματα. Offline ⇒ καμία καθυστέρηση και καμία μετατόπιση: η εικόνα μένει συγχρονισμένη.
  - **Το ταβάνι μετριέται σε TRUE peak**, ενώ το Spotify μετρά τιμές δειγμάτων. Το όριο των 6 dB υπάρχει για να μην «αντλεί» το πιάνο.
  - **Σύνδεση.** Ο limiter καλείται μόνο από το `renderAudioMix`, άρα η προεπισκόπηση και η εξαγωγή ακούν το ίδιο. Το report `included` έχει
    `limiterReductionDb` και `limitedBy`. Το `loudness-off-target` παίρνει `limitedBy: 'true-peak'` **μόνο** όταν η μίξη είναι πιο ήσυχη από τον
    στόχο. Σημαίνει «πιο ήσυχο επίτηδες» και πρέπει να εμφανίζεται ως πληροφορία. Κείμενο: `media.preflight.issues.loudnessLimited` («… χαμηλότερα από τον στόχο, επίτηδες, για να μείνουν καθαρές οι κορυφές»), με test.
  - **Tests.** `audio-true-peak-limiter` 11 (ταβάνι μετρημένο με `truePeak` · no-op ίδια αναφορά · δεν γράφει την είσοδο · αιτιοκρατία ·
    καμία μετατόπιση · stereo-link · look-ahead + βήμα κέρδους < 0,005 · 4 κανονικοποίησης). Μετάλλαξη look-ahead = 0 ⇒ κόκκινο.
    `audio-loudness-mix-preflight` +1 για το `limitedBy`. Σύνολο σουιτών ήχου 66/66 · jscpd:diff 0. Η ΜΙΑ κλιμάκωση PCM: `audio/pcm-gain.ts` (`scaleChannels`).
  - ✅ **Ζωντανή επαλήθευση (2026-12-04, headless Playwright ως πελάτης του dev :3003, εξομοιωτές, Reel εταιρείας, Schubert)**: μίξη
    **−14,0 LUFS / −1,0 dBTP** (πριν από τον limiter −17,27 LUFS) ⇒ ο στόχος επιτεύχθηκε, `limitedBy` κενό, Προέλεγχος «Κανένα εύρημα» ·
    χωρίς μουσική **0** AudioContext, μετά το play **1** (μετρητής σε init script) · όσο μιξάρει: Εξαγωγή **disabled** με ορατό «Προετοιμασία ήχου…»,
    ενεργή όταν η μίξη είναι έτοιμη (6–10″) · επιλογές μουσικής = «Χωρίς μουσική» + 1 (μόνο το μητρώο) · εξαγωγή `company-reel-el.mp4`
    2.481.549 B: **avc 1080×1920 18,167″ + aac 48 kHz 2ch 18,176″** (Δ 0,009″ < 1 καρέ, Mediabunny `Input`) · 0 σφάλματα κονσόλας.
    Η διαδρομή `limitedBy: 'true-peak'` (κείμενο «επίτηδες») **ΔΕΝ ασκείται με τον Schubert**, γιατί αυτός φτάνει τον στόχο. Πέρα από το jest
    (`audio-true-peak-limiter` · `audio-loudness-mix-preflight` · `preflight-issue-text`), ασκήθηκε **ζωντανά με προσομοιωμένο υλικό** (επόμενο σημείο).
    ✅ **Ζωντανή δοκιμή `limitedBy: 'true-peak'` με ΠΡΟΣΟΜΟΙΩΜΕΝΟ υλικό (2026-12-06, Γ2)**: headless Chromium ως πελάτης του dev:emulator :3000,
    `/test-harness/video-editor-layout?aspect=9x16`, καρτέλα «Ήχος» → «Προσθήκη μουσικής…» → το κομμάτι του μητρώου. Το συνθετικό WAV (παρακάτω, 48 kHz
    stereo 16-bit, 30″) σερβιρίστηκε με `context.route` στη διεύθυνση του κομματιού. Ένδειξη **−26,6 LUFS / −1,0 dBTP**· προέλεγχος: για τον ήχο
    **ΜΟΝΟ** `loudness-off-target` με το κείμενο «…χαμηλότερα από τον στόχο των -14 LUFS, επίτηδες…», **κανένα** `true-peak-over`, 0 σφάλματα κονσόλας.
    Απόκλιση από την πρόβλεψη Node (−24,6 LUFS, μετρημένη στο ωμό WAV των 30″): η μίξη είναι clip στη διάρκεια του reel, με fades και στάθμη clip·
    **αιτία ανεπιβεβαίωτη**. Το ταβάνι −1,0 dBTP και ο κλάδος `limitedBy` συμφωνούν. Για όποιον το ξανατρέξει: (i) το middleware
    (`BLOCKED_BOT_PATTERNS`) απαντά **403** στο UA «HeadlessChrome» ⇒ κανονικό UA Chrome· (ii) το κομμάτι σερβίρεται με **hash περιεχομένου**
    (`/audio/music/schubert-d664-andante.<hash>.m4a`) ⇒ το route θέλει regex, όχι τη διαδρομή του μητρώου. Αλλαγή κώδικα ή μητρώου: καμία.
    Η αρχική προδιαγραφή (όχι πραγματικό κομμάτι): το Playwright σερβίρει, στη διεύθυνση του
    κομματιού του μητρώου, ένα συνθετικό WAV (ημίτονο 220 Hz στα −35 dBFS + ριπές 0,5 ms στα −3 dBFS ανά 0,5″). Μετρημένο στο Node με τις ΙΔΙΕΣ
    καθαρές συναρτήσεις (`normalizeLoudness` · `measureLoudness`): είσοδος −26,2 LUFS / −1,6 dBTP ⇒ κέρδος +6,6 dB · limiter −6,0 dB (το όριο
    `maxReductionDb`) ⇒ **−24,6 LUFS / −1,0 dBTP, `limitedBy: 'true-peak'`** ⇒ αναμένεται μόνο `loudness-off-target` με το κείμενο «επίτηδες»,
    χωρίς `true-peak-over`.
  - ✅ Εξαγωγή όσο ετοιμάζεται η μίξη: το `useTimelineExport` (`audioPending?`) δίνει `audio-pending`. Δεν ξεκινά κωδικοποιητής, δεν βγαίνει βουβό βίντεο,
    δεν εμφανίζεται το παραπλανητικό `missing-asset`. Είναι το δίχτυ ασφαλείας· ο κύριος δρόμος είναι το κουμπί Εξαγωγή, απενεργοποιημένο με ορατή αιτία.
- ✅ **Μουσική + πύλη (Β′, 2026-12-04)**: **ένα** κομμάτι, το Schubert D664 II. Andante, ερμηνεία Paul Pitman (Musopen, PD-author ·
  σύνθεση PD-old). Πηγή FLAC από το Commons, με sha1 που επαληθεύτηκε μέσω του API. Παράγωγο `public/audio/music/schubert-d664-andante.m4a`
  AAC-LC 128 kbps 44,1 kHz stereo μέσω **Windows Media Foundation** (`scripts/transcode-music-m4a.ps1`). Το ffmpeg δεν υπάρχει στο
  μηχάνημα, και η εγκατάστασή του είναι απόφαση του Giorgio. Η μετατροπή αποκωδικοποιήθηκε στον Chrome 158 (2 κανάλια · 290,85″ · 0 μη πεπερασμένα δείγματα).
  **4,78 MB, δεκτά**: το όριο των 4,5 MB ξεπεράστηκε λόγω του container (μέσος ~131,5 kbps), όχι επειδή επιλέχθηκε μεγαλύτερος ρυθμός· τα 96 kbps απορρίφθηκαν.
  Μητρώο = `src/config/music-assets.json` (απόδειξη 20 πεδίων, `PROOF_FIELDS` στο `scripts/lib/music-assets/assets.js`, καρφωμένη στα bytes
  πηγής **και** παραγώγου). Πύλη = **CHECK 3.69** με είδος `music` στη **μία** μηχανή `product-assets` (ADR-805), χωρίς δεύτερη πύλη.
- **Υποψήφια, όχι ακόμη**: Schumann «Träumerei» (Ogg, VRT 2008012110017088). Το Media Foundation μάλλον δεν διαβάζει Ogg, άρα θέλει ffmpeg.
  **Απορρίφθηκαν**: τα κομμάτια του FMA (το κατέβασμα θέλει σύνδεση και κάποια έχουν φωνητικά) και ο Satie (κίνδυνος Content ID).
  **Εναλλακτική**: ffmpeg (α), αν ο Giorgio αποφασίσει να εγκατασταθεί.
- Η **πρόσοψη TypeScript** του μητρώου (`src/config/music-assets.ts`) διαβάζει **μόνο** το JSON, χωρίς δεύτερο σχήμα. Μπαίνει **μαζί** με τον
  πρώτο καταναλωτή (καρτέλα «Ήχος»). Ακρόαση του κομματιού από τον Giorgio.
  **Η πρόσοψη περιμένει τον 1ο καταναλωτή (καρτέλα «Ήχος», Α)** (2026-12-04): μόνη της θα ήταν «unused file» για το CHECK 3.22, γιατί το
  `knip.json` εξαιρεί τα tests από το `project`. Το παλιό πρόχειρο (με ΑΛΛΟ σχήμα, `license.{spdx,url,attribution}`) έφυγε από το δέντρο.
- **Πάνελ ήχου (`AudioPanel`)**: **καρτέλα «Ήχος» του πάνελ ιδιοτήτων της §3.20** — όχι στην παλιά στοίβα. Μουσική από το μητρώο ·
  ένταση σε % στο UI / dB στη συνταγή (μετατροπή σε ΕΝΑ σημείο) · ducking ναι/όχι + ήπια/κανονική/έντονη (−6/−12/−18 dB, νέο
  `TimelineAudio.ducking?`) · fade 0–3″ · μέτρηση έντασης **αυτόματα** (debounce · ακύρωση · κερδίζει το τελευταίο) · ΕΝΑ στοιχείο
  ακρόασης · προειδοποιήσεις στην καρτέλα «Προέλεγχος» · i18n `files-media:media.audio.*`. Μετά: η προεπισκόπηση παίζει την ΙΔΙΑ μίξη.
  ✅ **Υλοποιήθηκε (2026-12-04)**, αυτόνομα, χωρίς ακόμη σύνδεση στον επεξεργαστή:
  1. **Πρόσοψη** `src/config/music-assets.ts`: τύπος `MusicAsset` + `MUSIC_ASSET_FIELDS`. Ο compiler τον δένει με τον τύπο (`satisfies`) και το
     jest με το `PROOF_FIELDS` της πύλης ⇒ **κανένα δεύτερο σχήμα**. Δίνει `MUSIC_ASSETS` = μόνο `curated: true`, `findMusicAsset` και
     `musicAssetUrl` (ο ΕΝΑΣ μεταφραστής id → URL, που βγαίνει από το κλειδί του μητρώου).
  2. **Ducking**: `TimelineAudio.ducking?: 'off'|'gentle'|'normal'|'strong'` (χωρίς αύξηση σχήματος). Οι τιμές είναι στο `AUDIO_MIX.duckLevelsDb`
     (−6/−12/−18)· `duckDepthDb`· με `off` η μουσική **δεν χαμηλώνει καθόλου**· απουσία ⇒ `AUDIO_MIX.duckDb`.
  3. `audio/audio-settings.ts`: **ΕΝΑ** σημείο % ↔ dB (λόγος πλάτους `20·log10`, 0 % = −60 dB), `DEFAULT_AUDIO_SETTINGS` από το `AUDIO_MIX`,
     `withAudioSettings(timeline, settings)` ⇒ το ΙΔΙΟ χρονολόγιο τροφοδοτεί player, μέτρηση και εξαγωγή.
  4. **Ο ΕΝΑΣ δρόμος συνταγή → μίξη**: `mixTimelineAudio`. Τον καλεί το `prepareTimelineAudio` (εξαγωγή) **και** η προεπισκόπηση ⇒ δεν υπάρχει
     δεύτερος μίκτης.
  5. `hooks/media/useTimelineAudioMix.ts`: αποκωδικοποίηση μία φορά ανά σύνολο κομματιών· νέα μίξη με debounce 300 ms· AbortController σε
     κάθε εκτέλεση, κερδίζει το τελευταίο. **Χωρίς μουσική ⇒ καμία λήψη και καμία αποκωδικοποίηση.**
  6. `hooks/media/useMixPlayback.ts`: **το ΙΔΙΟ buffer** με ένα `AudioBufferSourceNode`. Η εικόνα είναι το κύριο ρολόι: έναρξη στο `frame/fps`,
     επανεκκίνηση όταν αποκλίνουν > 3 καρέ (seek · loop), σιωπή σε κάθε ταχύτητα ≠ 1. Autoplay: AudioContext **μόνο** μετά από χειρονομία
     (`navigator.userActivation.hasBeenActive`). Χωρίς buffer ⇒ κανένα AudioContext. stop + disconnect σε παύση, seek, αλλαγή μίξης και unmount·
     `close` στο unmount.
  7. `useTimelineExport` + `audioAssets?` ⇒ η εξαγωγή **έπαψε να είναι πάντα βουβή**.
  8. `components/video-composer/AudioPanel.tsx`: ελεγχόμενο συστατικό. Select μουσικής (μητρώο + «χωρίς μουσική») · Slider έντασης % ·
     Select ducking · 2 Sliders fade 0–3″ · ένδειξη LUFS/dBTP της μίξης · **ΕΝΑ** `<audio preload="none">` για ακρόαση.
  9. ✅ **Σύνδεση στον επεξεργαστή (μετά το commit της Α `905c762b7e`)**: `useEditorAudio` στο `VideoEditorWorkspace` = ο ΕΝΑΣ δρόμος
     ήχου: ρυθμίσεις πάνελ → `withAudioSettings` → ΕΝΑ timeline για εξαγωγή · προέλεγχο · εξώφυλλο · υπότιτλους → `useTimelineAudioMix` →
     ένδειξη · `useMixPlayback` (σιωπή όσο εξάγει) · `audioAssets` στην εξαγωγή. Καρτέλα «Ήχος» = 1 γραμμή στο `ENGINE_TABS` + πεδίο `audio`
     (μεταξύ Υποτίτλων και Προελέγχου, άγκυρα στο `video-editor-tabs-registry`). `audioReportOf(mix)` → `useVideoPreflight(…, audio?)` → το ΕΝΑ
     `videoPreflight`. Όσο ετοιμάζεται η μίξη: `VideoEditorTopBar` `exportBlockedReason` ⇒ κουμπί απενεργοποιημένο με ΟΡΑΤΗ αιτία
     (`aria-describedby`, όχι `title=`) + δίχτυ `audio-pending`. i18n `media.audio.*` · `media.editor.tabs.audio` · `media.editor.audioPreparing` ·
     `media.videoExport.errors.audioPending` · `media.preflight.issues.loudnessLimited` (el/en).
  ✅ **Αναφορά δημιουργού (Δ49, 2026-12-04)**: `config/music-credit.ts` (TASL από το μητρώο) → `MusicCreditNote` στο πάνελ «Ήχος»
     («απαιτείται» με τη γραμμή + Αντιγραφή / «δεν απαιτείται από την άδεια ({license})») και στο πάνελ Εξαγωγής (μόνο όταν απαιτείται).
     **Κείμενο που συνοδεύει το βίντεο** (περιγραφή ανάρτησης), ποτέ μέσα στο καρέ. «Απαιτείται;» = εκτός του `unencumbered` της
     `.license-policy.json`, καρφωμένο με jest στο `LP.requiresAttribution` για ΚΑΘΕ άδεια της πολιτικής (άγνωστη ⇒ απαιτείται).
     Η πύλη 3.69 κρίνει τη μουσική με «πλήρες TASL» (`kind.attributed`), όχι με αρχείο (ADR-805 changelog).

**Tests.** `audio-loudness-mix-preflight.test.ts` (19, μαζί με τη σύνδεση στο `videoPreflight` · άγκυρα έντασης EBU Tech 3341: −23 dBFS ⇒ −23 LUFS) ·
`fetch-timeline-asset-body.test.ts` (5). Μεταλλάξεις: σχετική πύλη LUFS · ducking 0 dB · κλάδος ακύρωσης ⇒ κόκκινο.
Πάνελ (2026-12-04): `audio-settings-and-ducking.test.ts` (8, απόλυτες τιμές −6/−12/−18, `off`, % ↔ dB για κάθε ακέραιο %) ·
`config/__tests__/music-assets.test.ts` (3: πεδία = `PROOF_FIELDS`) · `useMixPlayback.test.tsx` (7: χωρίς buffer/χειρονομία ⇒ κανένα context ·
θέση · seek · αλλαγή μίξης · unmount). Μαζί με τα υπάρχοντα: **44/44**. Μετάλλαξη «`off` ⇒ normal» ⇒ 2 κόκκινα. `jscpd:diff` 0.

**Πηγές.** ITU-R BS.1770-4 · EBU Tech 3341 · manual.audacityteam.org/man/auto_duck.html · σελίδες προδιαγραφών βίντεο της Meta
(Instagram Graph API · Facebook Page Reels), διαβάστηκαν 2026-12-04. Αποσπάσματα (Adobe 403 ⇒ προεπιλογές Premiere ανεπιβεβαίωτες):
Premiere «Generate Keyframes» · Descript ducking ανά επίπεδο · Canva «Balance all» · CapCut αυτόματο μόνο στο κινητό.

### 3.20 Διάταξη επεξεργαστή: χώρος εργασίας ΧΩΡΙΣ κύλιση σελίδας, ΕΞΩ από το κέλυφος της εφαρμογής (2026-12-04, Giorgio: «η σελίδα είναι δύσκολη για επεξεργασία βίντεο, έχει μεγάλο scrolling· το εσωτερικό sidebar περιορίζει τον χώρο» + «όπως οι μεγάλοι, και παραπάνω»)

**Πρόβλημα (στιγμιότυπα Giorgio 2026-12-04, 1920×1080).** Η `/admin/video-preview` είναι **στοίβα εγγράφου** μέσα σε **δύο**
πλευρικές μπάρες (κύρια πλοήγηση εφαρμογής ~205 px + Admin Console ~230 px): μένουν ~1.000 px πλάτος για τη δουλειά, και
καμβάς 9:16 · μπάρα χρόνου · λωρίδα · έλεγχοι · ζώνες ασφαλείας · εξώφυλλο · εξαγωγή στοιβάζονται κάθετα ⇒ για να αλλάξεις
ζώνη ή εξώφυλλο **χάνεις από την οθόνη τον καμβά που κρίνεις**. Ο καμβάς και η κρίση πάνω του δεν είναι ποτέ ορατά μαζί.

**Τι κάνουν οι μεγάλοι (έρευνα 2026-12-04).**
- **Clipchamp (Microsoft)**: τέσσερα μέρη — εργαλειοθήκη αριστερά, **πάνελ ιδιοτήτων δεξιά** (καρτέλες ανάλογα με την επιλογή),
  **χρονολόγιο κάτω**, σκηνή στο κέντρο· τα πάνελ **κλείνουν** για να μεγαλώσει η σκηνή· πλήρης οθόνη προεπισκόπησης, Esc επιστρέφει·
  ορόσημα προσβασιμότητας: sidebar · timeline · property panel · header (Alt+2 ⇒ πάνελ ιδιοτήτων).
- **Canva**: πάνω μπάρα ρυθμίσεων έργου · αριστερή μπάρα στοιχείων · **χρονολόγιο κάτω** με αλλαγή ύψους · σκηνή από πάνω· πλήρης οθόνη.
- **Figma**: το αρχείο ανοίγει ως **χώρος εργασίας χωρίς την πλοήγηση της εφαρμογής** (επιστροφή = «Back to files»)· τα πάνελ
  ελαχιστοποιούνται (⌘⇧\) ή κρύβεται όλο το UI.
- Premiere / Descript / CapCut: ίδια σύμβαση (σκηνή · ιδιότητες δεξιά · χρονολόγιο κάτω), καμία κύλιση σελίδας.
⇒ **Σύμβαση της αγοράς**: ο επεξεργαστής είναι **εφαρμογή-στην-εφαρμογή**, όχι σελίδα· γεμίζει το παράθυρο, δεν κυλά ποτέ, και
κρατά τη σκηνή ορατή όσο αλλάζεις ιδιότητες.

**Απόφαση (✅ συντονιστής, με εξουσιοδότηση Giorgio).**
1. **Χώρος εργασίας εκτός κελύφους.** Ο επεξεργαστής ζει σε διαδρομή που **δεν** φορά την κύρια πλοήγηση ούτε το Admin Console
   (ομάδα διαδρομών χωρίς κέλυφος, δηλωμένη κατά CHECK 3.52/3.63 — ΜΕ ΛΟΓΟ, όχι με CSS που κρύβει μπάρες). Είσοδος από το Admin
   Console (εργαλείο παρόχου) και από τις οντότητες (Reel, ADR-961)· έξοδος με «← Πίσω» στην πάνω μπάρα (πρότυπο Figma).
2. **Διάταξη σε πλέγμα ύψους `100dvh`, μηδέν κύλιση σελίδας:**
   - **Πάνω μπάρα**: Πίσω · τίτλος/οντότητα · γλώσσα/εμφάνιση (Reel) · **«Εξαγωγή MP4» = κύρια ενέργεια πάνω δεξιά** (Canva/Clipchamp).
   - **Σκηνή (κέντρο)**: ο καμβάς **χωρά πάντα** στον διαθέσιμο χώρο κατά την αναλογία του (9:16 ή 16:9) — ποτέ σταθερό ύψος που σπρώχνει
     το υπόλοιπο έξω. Πάνω της οι επικαλύψεις (ζώνες ασφαλείας) όπως σήμερα.
   - **Πάνελ ιδιοτήτων (δεξιά, ~320–360 px, πτυσσόμενο)** με **καρτέλες**: Ζώνες ασφαλείας · Εξώφυλλο · Υπότιτλοι · Ήχος (§3.19) ·
     Προέλεγχος (ΕΝΑ πάνελ, §3.18) · Εξαγωγή (πρόοδος/λεπτομέρειες). Κάθε καρτέλα κυλά **μέσα της**, ποτέ η σελίδα.
   - **Κάτω ζώνη**: μεταφορά (play · καρέ · χρόνος · ανάλυση) + μπάρα χρόνου + λωρίδα μικρογραφιών (§3.17).
   - Τα σημερινά `SafeZonePanel` · `PosterFramePicker` · `TimelineExportPanel` **μετακομίζουν** σε καρτέλες — ΔΕΝ ξαναγράφονται.
3. **ΕΝΑ κέλυφος επεξεργαστή για όλους (SSoT).** Ένα στοιχείο διάταξης (σκηνή · πάνελ · κάτω ζώνη · πάνω μπάρα) που καταναλώνουν
   **και** η σελίδα παρόχου **και** το Reel της εταιρείας (ADR-961) **και** οι μελλοντικές οντότητες. Το σημερινό `Dialog` του Reel
   (`max-h-[90vh]` με κύλιση) έχει το **ίδιο** πρόβλημα ⇒ το Reel ανοίγει τον **ίδιο** χώρο εργασίας, όχι διάλογο.
4. **Πληκτρολόγιο/προσβασιμότητα**: ορόσημα `header` · `main` (σκηνή) · `aside` (ιδιότητες, `aria-label`) · `region` χρονολογίου·
   συντόμευση εστίασης στο πάνελ ιδιοτήτων· «F» ⇒ πλήρης οθόνη σκηνής, Esc επιστρέφει· «\\» ⇒ κρύβει/δείχνει τα πάνελ (Figma).
   Τα υπάρχοντα πλήκτρα του player (§3.14/§3.17) μένουν ως έχουν.
5. **Μνήμη κατάστασης**: πάνελ ανοιχτό/κλειστό + πλάτος — **ανά ΣΥΣΚΕΥΗ** (διόρθωση 2026-12-04, συντονιστής Q2· πριν
   έγραφε «ανά χρήστη»), μέσω του υπάρχοντος SSoT `@/lib/storage` (`STORAGE_KEYS.VIDEO_EDITOR_INSPECTOR_COLUMN`,
   `createColumnLayoutStore`). **Γιατί συσκευή**: το πλάτος ενός πάνελ είναι ιδιότητα της **οθόνης** (px), όχι του ανθρώπου —
   1366 px laptop και 2560 px οθόνη γραφείου θέλουν άλλο πλάτος για τον ίδιο άνθρωπο· έτσι κάνουν και τα Premiere/DaVinci
   workspaces και ο ίδιος ο επιθεωρητής ακινήτων του έργου (ADR-840 Σ3). Η ενεργή καρτέλα **δεν** θυμάται: ανοίγει πάντα στις
   «Ζώνες» (ή στην «Εξαγωγή» όταν την ζητά η πάνω μπάρα).
6. **Κινητό/στενό παράθυρο** (<1024 px): το πάνελ ιδιοτήτων γίνεται κάτω φύλλο· η σκηνή μένει πάνω. Ο επεξεργαστής είναι εργαλείο
   υπολογιστή (όπως Clipchamp/Premiere)· στο κινητό δουλεύει, δεν βελτιστοποιείται.

**Πού ξεπερνάμε τους μεγάλους.**
- **Μετρημένο «καμία κύλιση»**: δοκιμή browser (πρότυπο CHECK 3.94) που ελέγχει σε 1366×768 · 1440×900 · 1920×1080 ότι
  `document.scrollingElement.scrollHeight === innerHeight` **και** ότι η σκηνή είναι ολόκληρη μέσα στο παράθυρο, για 9:16 και 16:9.
  Οι μεγάλοι το υπόσχονται· εμείς το επαληθεύουμε σε κάθε αλλαγή.
- **Η κρίση εμφανίζεται ΠΑΝΩ στη σκηνή**: προειδοποιήσεις ζωνών/προελέγχου δένονται με τη στιγμή και την περιοχή στον καμβά και στη
  λωρίδα (σημάδια στη μπάρα χρόνου) — κλικ ⇒ πάει στο καρέ. Κανένα από τα εργαλεία της έρευνας δεν δείχνει προέλεγχο πλατφόρμας.

**Σειρά υλοποίησης (Στάδιο 4 της προεπισκόπησης).**
(α) SSoT audit (grep): υπάρχοντα κελύφη πλήρους οθόνης (π.χ. DXF viewer) · ομάδες διαδρομών χωρίς κέλυφος (`(bare)` κ.λπ.) ·
πτυσσόμενα πάνελ/`Tabs`/`Sheet` · αποθήκευση προτιμήσεων UI· (β) σχέδιο στον συντονιστή· (γ) κέλυφος + μετακόμιση των πάνελ·
(δ) Reel πάνω στο ίδιο κέλυφος (ADR-961)· (ε) δοκιμή «καμία κύλιση» + browser.
Ιδιοκτησία: **Α** (`VideoPreviewPageContent` · ~~`TimelineStudioPreview`~~ → `editor/VideoEditorWorkspace` · player). Το `AudioPanel` (§3.19) μπαίνει **κατευθείαν** ως καρτέλα.

**«Εκτός κελύφους» — τι σημαίνει ακριβώς (συντονιστής Q1, 2026-12-04).** Για τον **πάροχο** = διαδρομή σε ομάδα χωρίς κέλυφος
(`(studio)`, ίδια διεύθυνση `/admin/video-preview`). Για τις **οντότητες** (Reel, ADR-961) = **επιφάνεια πλήρους παραθύρου** πάνω από
την εφαρμογή (`FullscreenOverlay` / `useFullscreenSurface`), **όχι** νέα διαδρομή — ο άνθρωπος μένει στην καρτέλα της εταιρείας. Και
οι δύο αποδίδουν τον **ίδιο** `VideoEditorWorkspace`.

**Υλοποίηση — βήμα (γ) (2026-12-04).**
- **Ομάδα `src/app/(studio)/`**: `layout.tsx` = `AdminPageGate` + `TooltipProvider` · `admin/video-preview/{page,error}.tsx` (η παλιά
  `(app)/admin/video-preview/` σβήστηκε· η `AdminSidebar` δείχνει στην ίδια διεύθυνση· το `AdminRoutes.AdminVideoPreview` αφαιρέθηκε).
- **Providers — μετρημένοι (grep)**: ο composer καταναλώνει μόνο `I18nProvider` (ρίζα)· το `ShellUtilities` θέλει `AuthProvider` + stores
  ειδοποιήσεων (ρίζα)· το `ColumnToggleButton` θέλει `Tooltip` ⇒ **μόνο `TooltipProvider`** στην ομάδα. Κανένας από τους 11 του `(app)`
  (Workspace · WorkspaceIdentity · Floorplan · Cache · WebSocket · SharedProperties · Navigation · PhotoPreview · BuildingsNoUnits ·
  ActiveJob · Sidebar) δεν καλείται.
- **Φρουρά = ΜΙΑ**: `src/server/admin/admin-page-gate.tsx` (`AdminPageGate`) — εξαγωγή **αυτούσια** του try/`requireAdminForPage`/catch →
  `AIInboxUnauthorized` του `(app)/admin/layout.tsx`, που τώρα την καταναλώνει (ίδιο DOM: `AdminSidebar` + `main`). Ο έλεγχος τρέχει
  **μία** φορά και το context περνά στα παιδιά. ⚠️ **Παρατήρηση (δεν αγγίχθηκε)**: 4 σελίδες (`ai-inbox` · `audit-log` ·
  `bim-diagnostics` · `operator-inbox`) καλούν **και** μόνες τους `requireAdminForPage`, πάνω από τη φρουρά του layout — διπλός έλεγχος
  ανά αίτημα.
- **Player χωρίς αλλαγή συμπεριφοράς**: `use-timeline-player-engine.ts` (ρολόι · ζωγράφος · πληκτρολόγιο · `suspendPlayback`) ·
  `PlayerStage.tsx` (`fit: 'compact' | 'fill'` — compact = το σημερινό `max-h-[70vh]`, ίδιο DOM· fill = ο καμβάς χωρά στο κελί με
  μονάδες container `cqh`/`cqw`, γιατί ποσοστιαίο `max-height` πάνω σε auto γονέα δεν λύνεται) · `PlayerTransport.tsx` (scrubber ·
  λωρίδα · controls + ανάλυση). Το `TimelinePreviewPlayer` μένει compact για το Reel μέχρι το (δ). Το §3.15 «αγνοεί play/shuttle όσο
  `suspended`» υπήρχε ήδη (`6a177d7dae`)· τώρα είναι καθαρή συνάρτηση με δικό της jest.
- **Κέλυφος** `components/video-composer/editor/`: `VideoEditorWorkspace` (grid `h-dvh`: `header` · `main` με την περιοχή του player =
  σκηνή + transport · `aside` ιδιοτήτων, πτυσσόμενο/αλλαγή πλάτους κατά `ViewerInspectorSplit`) · `VideoEditorTopBar` (← Πίσω μέσω
  `@/lib/workspace/navigation` · τίτλος · Εξαγωγή MP4/Ακύρωση · slot καθολικών) · `VideoEditorInspector` (`StateTabs fillHeight`,
  καρτέλες **από δεδομένα**: Ζώνες · Εξώφυλλο · Εξαγωγή · Πλήκτρα — §3.18/§3.19 προσθέτουν γραμμή στο `useVideoEditorTabs`, όχι κενές
  καρτέλες στην οθόνη) · `useVideoEditorShortcuts` + `video-editor-shortcuts.ts` (F = «εστίαση σκηνής»: κρύβει μπάρα + πάνελ, Esc μέσω
  `escape-layers` · `\` πάνελ · Alt+1/Alt+2 περιοχές, με `code` για ελληνικό/macOS πληκτρολόγιο). Η ρίζα **δεν** έχει `overflow-hidden`.
- **Απόκλιση από το σχέδιο, με λόγο**: (1) η επιλογή ανάλυσης μένει στον transport (ίδιο σημείο με τον compact player — μηδέν αλλαγή
  συμπεριφοράς), όχι στην πάνω μπάρα· (2) το «F» είναι **εστίαση σκηνής μέσα στο παράθυρο**, όχι Fullscreen API του browser — το
  τελευταίο ζητά χειρονομία χρήστη και βγάζει τα πάνελ από τη ροή πληκτρολογίου· (3) ο transport κάθεται κάτω από τη σκηνή, όχι σε όλο
  το πλάτος κάτω από το πάνελ — το πάνελ κρατά όλο το ύψος για καρτέλες που κυλούν μέσα τους.
- ⏳ **Εκκρεμεί**: (6) «κάτω φύλλο» σε στενό παράθυρο — σήμερα κάτω από `md` το πάνελ **κρύβεται** (όπως ο επιθεωρητής ακινήτων)· το
  φύλλο έρχεται με το (δ).
- **Πύλη CHECK 3.119** («καμία κύλιση»): `(bare)/test-harness/video-editor-layout` + spec + project `video-editor-layout` + workflow
  `video-editor-layout-gate.yml` (tier 2) · `docs/gates/3.119.md` · `.gate-inventory.json` (μόνο CI). Δηλώσεις `(studio)`: CHECK 3.52
  (`.shell-boundary.json`) · 3.63 (`.shell-surface.json` `groupsWithoutFrame` + `groupsWithoutCorridor`)· 3.72: η σελίδα φτάνει το
  `ShellUtilities` ⇒ καμία δήλωση· 3.60: `/admin/*` ήδη εξαιρείται.

**Υλοποίηση — βήμα (δ) μέρος 1 (2026-12-04): ο χώρος εργασίας δέχεται δύο ξενιστές + κάτω φύλλο σε στενή οθόνη.**
Το μέρος 2 (το `CompanyReelDialog` πάνω στον ίδιο χώρο εργασίας, ADR-961) **δεν** είναι εδώ.
- **ΜΙΑ θέση του πάνελ ιδιοτήτων** (`editor/video-editor-placement.ts`, καθαρή): πλατύ ⇒ `panel` (το `PanelSplit` του (γ)), στενό ⇒
  `sheet` (κάτω `Sheet` `h-[70dvh]`, όπως CapCut / Instagram σε κινητό). Το υποδέντρο του πάνελ είναι **ή** στο ένα **ή** στο άλλο,
  ποτέ κρυμμένο με CSS στο ένα και ορατό στο άλλο: δύο αντίγραφα θα σήμαιναν δύο μπάρες καρτελών, δύο στόχους του Alt+2 και δύο πάνελ
  εξαγωγής πάνω σε μία δουλειά. Όριο = **`useIsMobile`** (`MOBILE_BREAKPOINT` 768 = Tailwind `md`), το ένα σημείο διαχωρισμού της
  εφαρμογής — καμία δεύτερη media query. Το `max-md` κρύψιμο του (γ) αφαιρέθηκε· το ⏳ (6) του (γ) κλείνει εδώ.
- **ΕΝΑΣ κάτοχος του «φαίνεται;»**: `useInspectorHost` στο νέο `editor/VideoEditorSplit.tsx` (θέση · στήλη · `sheetOpen` · `toggle`
  για το `\` · `reveal` για το «Εξαγωγή MP4»). Το `VIDEO_EDITOR_INSPECTOR_COLUMN` μετακόμισε εκεί. Στη στενή θέση ένα κουμπί
  `data-editor-control="open-inspector-sheet"` πάνω δεξιά στη σκηνή ανοίγει το φύλλο.
- **Η επιλεγμένη καρτέλα ζει πάνω από τις δύο θέσεις** (`useVideoEditorTabs` → `{tabs, value, setValue}`): αλλαγή πλάτους πάνω από το
  όριο μετακινεί το πάνελ, δεν μηδενίζει την καρτέλα. **Πρώτες καρτέλες** (`leadingTabs`) ανήκουν στον ξενιστή (Reel: γλώσσα + τρόπος)·
  η πρώτη τους είναι η προεπιλογή.
- **Δύο ξενιστές, ένας `VideoEditorWorkspace`**: props `exit` (αντί `backHref`) = `{kind:'link',href}` (σελίδα) |
  `{kind:'close',onClose}` (επιφάνεια) · `utilities?` (μόνο η σελίδα — `<nav>` μόνο όταν δοθούν) · `leadingTabs?` · `autoPlay?`.
  Καταναλωτής σήμερα: `VideoPreviewPageContent` (`exit` link προς `/admin/role-management`).
- **Esc και πλήκτρα με ανοιχτό φύλλο**: το Esc κλείνει **μόνο** το φύλλο (Radix + στοίβα `escape-layers`), το δεύτερο Esc την
  επιφάνεια. Το `isFromOtherSurface(root, target)` στο `video-editor-shortcuts.ts` αρνείται πλήκτρα που ανεβαίνουν μέσω portal
  (Sheet · Select · dialog) — το React τα φέρνει στον χειριστή του χώρου εργασίας μέσω του δέντρου συστατικών, όχι του DOM.
- ⚠️ **Γνωστό**: το `useIsMobile` δίνει `false` στο πρώτο render ⇒ σε κινητό φαίνεται για μια στιγμή η θέση `panel` πριν το `sheet`.
- **Πύλη CHECK 3.119 — επέκταση** (harness + spec, χωρίς νέα πύλη): `?surface=page|reel` — ο **ίδιος** χώρος εργασίας και μέσα σε
  `FullscreenOverlay` με `exit` close + μία πρώτη καρτέλα· στενό παράθυρο **390×844** για τους δύο ξενιστές: η περίπτωση **ανοίγει**
  πρώτα το φύλλο (κλειστό δεν υπάρχει πάνελ να μετρηθεί) και μετρά Κ1+Κ2· νέο **Κ3** = ακριβώς **ένα** `[data-editor-region="inspector"]`.
  Περιπτώσεις 6 → **11**. ⏳ Η e2e εκτέλεση και η μετάλλαξη του (δ) **δεν** έγιναν τοπικά — τρέχουν στο CI.
- Jest: `video-editor-shortcuts` (+2) · νέα `video-editor-placement` (3) · νέα `video-editor-sheet-escape` (Ε1 Esc#1 μόνο το φύλλο /
  Esc#2 η επιφάνεια · Ε2 το `\` μέσα στο φύλλο δεν φτάνει στον χώρο εργασίας).

**Υλοποίηση — βήμα (δ) μέρος 2 (2026-12-04): το Reel της εταιρείας πάνω στον ίδιο χώρο εργασίας.**
- `CompanyReelDialog`: `Dialog size="xl"` → **`FullscreenOverlay`** (`isFullscreen={open}` · `onToggle` = κλείσιμο · `ariaLabel` =
  τίτλος)· τα παιδιά αποδίδονται **μόνο** όταν `open` (κρατά το «τίποτα δεν τρέχει κλειστό» του ADR-961). Έτοιμο ⇒
  `VideoEditorWorkspace` με `exit` close · `autoPlay` · **πρώτη καρτέλα** = γλώσσα + τρόπος + συμβουλή θεμάτων (`useMemo`) · κλειδί
  `γλώσσα:τρόπος` (νέο χρονολόγιο ⇒ νέα εξαγωγή/εξώφυλλο). Χωρίς `utilities` (η επιφάνεια ζει μέσα στο κέλυφος της εφαρμογής).
- Καταστάσεις «όχι έτοιμο» (άχρηστη · κενά · φόρτωση · σφάλμα) = απλό πλαίσιο: κεφαλίδα (τίτλος · περιγραφή · κλείσιμο) + σώμα που
  κυλά — μόνο ο επεξεργαστής είναι «καμία κύλιση».
- Το κουμπί κλεισίματος είναι **ένα**: το `ExitButton` του `VideoEditorTopBar` εξάγεται ως `VideoEditorExitButton` και το
  καταναλώνει και το πλαίσιο του Reel.
- ⚠️ **Γνωστό**: σε κινητό η αλλαγή γλώσσας/τρόπου ξαναστήνει τον χώρο εργασίας (κλειδί) ⇒ το κάτω φύλλο κλείνει και η καρτέλα
  γυρίζει στις επιλογές — εκεί όπου ήταν ήδη ο άνθρωπος.
- `company-reel-surface-props.ts` αμετάβλητο. Το `TimelineStudioPreview` έμεινε **χωρίς καταναλωτή** ⇒ **αποσύρθηκε** (ΟΚ συντονιστή), μαζί με τον `TimelinePreviewPlayer` (μοναδικός εισαγωγέας του ήταν το TSP). Έλεγχος κάλυψης: εξαγωγή · ζώνες · εξώφυλλο · λωρίδα · ανάλυση · autoplay με `prefersReducedMotion` τα έχει ήδη ο χώρος εργασίας + ο κινητήρας — καμία απώλεια, κανένα δεύτερο αντίγραφο. Αλυσίδα ορφανών: κενή (0 tests · 0 barrel · τα 2 κλειδιά i18n του TPP τα χρησιμοποιεί ο χώρος εργασίας). Ο κλάδος `fit='compact'` του `PlayerStage` (μόνος χρήστης ο TPP) **αφαιρέθηκε** (τύπος + κλάσεις)· το prop `fit` μένει (`'fill'`), γιατί η πύλη 3.119 το διαβάζει από το `data-player-stage`.
- ⏳ Ζωντανή δοκιμή (πλατύ + κινητό) στους εξομοιωτές.

**Πηγές.** support.microsoft.com/…/Clipchamp/how-to-edit-a-video-in-clipchamp · clipchamp.com/blog/floating-toolbar-property-panel-clipchamp ·
support.microsoft.com/…/Clipchamp/how-to-preview-a-video-in-full-screen-mode · support.microsoft.com/…/use-a-screen-reader-to-explore-and-navigate-in-clipchamp-editor ·
canva.com/help/creating-and-editing-videos · help.figma.com/hc/en-us/articles/41414918021271 (Hide or minimize the UI) — διαβάστηκαν ως αποσπάσματα αναζήτησης 2026-12-04.

### 3.21 Κ1 — μεταβάσεις ΑΝΑΜΕΣΑ σε σκηνές: μοντέλο handles, κεντραρισμένες στο κόψιμο (2026-12-05, εγκρίσεις μέσω συντονιστή)

**Πρόβλημα.** Μια σκηνή άλλαζε στην επόμενη μόνο με απότομο κόψιμο. Οι μεταβάσεις υπήρχαν μόνο για **στρώματα** μέσα στη σκηνή
(`LayerTransition`: fade · slide-up · slide-left · scale). Κανένα σχήμα συνταγής δεν περιέγραφε πώς μια **ολόκληρη** σκηνή δίνει τη θέση της στην επόμενη.

**Απόφαση — μοντέλο handles, κεντραρισμένο στο κόψιμο** (Final Cut Pro · Premiere: προεπιλογή όταν υπάρχει περίσσευμα υλικού).
Οι σκηνές μας είναι **συνθετικές** (φόντο + στρώματα σε χρόνο σκηνής) ⇒ ζωγραφίζονται και πριν την αρχή και μετά το τέλος
τους, δηλαδή έχουν **απεριόριστα handles**. Μια μετάβαση `d″` τρέχει στο `[κόψιμο − d/2, κόψιμο + d/2)`:
- **η διάρκεια του βίντεο ΔΕΝ αλλάζει** ⇒ υπότιτλοι, μουσική/φωνή (§3.19), κεφάλαια YouTube και keyframes κοψίματος (§3.13) μένουν στη θέση τους·
- το `locateTimelineTime` και το `sceneCutFrames` **δεν άλλαξαν σημασία**: το κόψιμο (μέσο της μετάβασης) μένει το keyframe και η αρχή κεφαλαίου.

❌ **Απορρίφθηκε: επικάλυψη που μικραίνει το βίντεο** (`διάρκεια = Σσκηνών − Σμεταβάσεων`). Στους μεγάλους είναι η **εφεδρεία
όταν λείπει υλικό**, όχι ο κανόνας: το Final Cut Pro επικαλύπτει τα clips (ripple, μικρότερο έργο) μόνο όταν δεν υπάρχει
περίσσευμα· το iMovie (iPad) κρατά «τη διάρκεια του έργου ίδια», κόβοντας τα clips· το Premiere μικραίνει μόνο χωρίς handles.
Για το Clipchamp και το CapCut η επίσημη τεκμηρίωση δεν λέει τίποτα για τη διάρκεια. Εμείς δεν μένουμε ποτέ χωρίς υλικό
⇒ ο κλάδος της εφεδρείας δεν μας αφορά, και θα μετακινούσε ό,τι είναι δεμένο στο ρολόι.

**Σχήμα** (`timeline-types.ts`): `SceneTransitionKind = 'cut' | 'crossfade' | 'dip-black' | 'dip-white' | 'wipe' | 'slide' | 'zoom'`
— **ΧΩΡΙΣΤΟ** από το `LayerTransitionKind`· `SceneTransition { kind; durationSec; easing?: TimelineEasing }`·
`TimelineScene.transitionIn?`. Απουσία ή `cut` ⇒ απότομο κόψιμο. Στην πρώτη σκηνή αγνοείται· το τέλος της τελευταίας δεν έχει μετάβαση.
Καθαρό JSON, προαιρετικό ⇒ τα αποθηκευμένα χρονολόγια v1 μένουν έγκυρα και τα σημερινά Reel βγαίνουν ίδια.

**Η ΜΙΑ απάντηση** (`scene-transition.ts`, καθαρό): `frameCompositionAt(timeline, t)` → σκηνές στην οθόνη (1 ή 2, από κάτω προς τα πάνω),
η καθεμιά με `SceneLook { opacity, dx, dy, scale, clip }`, συν ένα προαιρετικό `FrameVeil` (βύθιση). Τη ρωτούν ο **renderer**,
ο έλεγχος **ζωνών ασφαλείας** και τα **υποψήφια εξωφύλλου** ⇒ ελέγχεται ό,τι ζωγραφίζεται.
- **Είδη**: crossfade = η εισερχόμενη έρχεται με alpha `p`· dip = η εξερχόμενη σκοτεινιάζει/ασπρίζει ως το μέσο και η εισερχόμενη
  βγαίνει από το πέπλο· wipe = αποκάλυψη από αριστερά (`clip`)· slide = σπρώχνει (`dx`)· zoom = η εξερχόμενη μεγαλώνει ×1,25 και η
  εισερχόμενη κατακάθεται από ×1,25 με alpha. Καμπύλη: `easing` ή `easeInOutCubic`, από τον ΕΝΑ πίνακα `TIMELINE_EASING` (`layer-animation.ts`).
- **«Πάγωμα» του άκρου**: μέσα στη μετάβαση κάθε στρώμα αξιολογείται στο `clamp(localSec, 0, διάρκεια)` (`heldLocalSec`).
  **Μετρήθηκε πριν** (`layer-appearance-outside-scene.test.ts`): το `layerAppearanceAt` επιστρέφει `null` έξω από τη σκηνή ⇒ ένα
  λογότυπο χωρίς έξοδο θα **χανόταν απότομα στο μέσο** της μετάβασης ενώ το φόντο του σβήνει ομαλά. Με το clamp σβήνει **μαζί με
  τη σκηνή του**· όσα έχουν έξοδο/είσοδο μένουν κρυφά· όσα τελειώνουν νωρίτερα μένουν κρυφά. Το ίδιο το `layerAppearanceAt` δεν άλλαξε.
- **Διάρκεια = ΕΝΑ όριο** (`effectiveTransitionSec`): `min(ζητούμενη, προηγούμενη σκηνή, τρέχουσα σκηνή)`· μη πεπερασμένη ⇒ 0.
  Κάθε σκηνή δίνει το πολύ το μισό της σε κάθε άκρο ⇒ δύο μεταβάσεις δεν συναντιούνται ποτέ μέσα στην ίδια σκηνή.
  **Κανένα νέο σφάλμα**: μια μακρύτερη μετάβαση κόβεται, όπως στο FCP/iMovie, όπου η διάρκεια περιορίζεται στο διαθέσιμο υλικό.
  ⚠️ **Όρος για το UI**: ο slider διάρκειας δείχνει την **ΠΡΑΓΜΑΤΙΚΗ** (κομμένη) τιμή — η περικοπή δεν κρύβεται.

**Ζωγραφική** (`render-timeline-frame.ts`, μόνο η `renderTimelineFrame`): `paintScene` ανά σκηνή της σύνθεσης. Η σκηνή με
`0 < opacity < 1` ζωγραφίζεται **αδιαφανής** στον **ΕΝΑ** βοηθητικό καμβά (`sceneScratchCanvas`, νέο `frame-canvas.ts`, ένας ανά
μέγεθος, επαναχρησιμοποιούμενος — καμία κατανομή ανά καρέ) και μπαίνει ολόκληρη με alpha. Ζωγραφισμένη απευθείας, κάθε στρώμα της
θα έπαιρνε το alpha χωριστά και η άλλη σκηνή θα φαινόταν μέσα από τα γράμματα. Χωρίς μετάβαση: **ίδιες ακριβώς κλήσεις καμβά** με
πριν (καμία μετατόπιση, κανένας βοηθητικός καμβάς — καρφωμένο σε test). Το `createFrameCanvas` μετακινήθηκε στο `frame-canvas.ts`
(ο renderer δεν μπορεί να εισάγει το `compose-timeline-video`, που εισάγει τον renderer). Το `compose-timeline-video` το επανεξάγει ⇒ οι καλούντες δεν άλλαξαν.

**Καταναλωτές.**
- **Ζώνες ασφαλείας**: ελέγχονται **και οι δύο** σκηνές· το κουτί του στρώματος περνά από το `sceneBoxOnFrame` (ίδια μαθηματικά με
  τα `translate/scale/clip` του renderer) ⇒ μια σκηνή που γλιστρά μετακινεί και τα στρώματά της.
- **Εξώφυλλο**: καρέ μέσα σε μετάβαση **δεν είναι ποτέ** υποψήφιο (δύο σκηνές στη μέση = άσχημο εξώφυλλο).
- **Υπότιτλοι · προέλεγχος αντίθεσης**: δεν αθροίζουν πια μόνοι τους διάρκειες· ρωτούν το νέο `timelineSceneSpans` (`timeline-timing.ts`),
  το ΕΝΑ σημείο όπου αθροίζονται οι αρχές των σκηνών.
- **Ήχος (Γ2)**: κανένα `startSec` δεν είναι δεμένο σε όρια σκηνών (επιβεβαίωση Γ2)· η διάρκεια δεν αλλάζει ⇒ καμία επίδραση.

**Κέλυφος λωρίδων** (`lanes/`, commit `774387c1a4`). Η **ΜΙΑ** αντιστοίχιση χρόνου↔θέσης (`timeline-lane-geometry.ts`:
`ratioAtClientX` · `laneSpan` · `secAtRatio`) και η καθαρή άλγεβρα επεξεργασίας (`applyLaneEdit` · `nudgeEdit` · `dragEdit` ·
`snapSec` · `laneBoundaries`: κλείδωμα στο `[0, διάρκεια]`, ελάχιστο ένα καρέ, πλέγμα καρέ, καμία επικάλυψη)· `use-lane-item-edit.ts`
(δείκτης με pointer capture + πληκτρολόγιο ← → · Shift · [ ] · Esc)· `TimelineLane` (κουτιά = `<button>` σε λίστα, θέση ΜΟΝΟ από
`laneSpan`, `aria-live`)· το `pointOn` του filmstrip καλεί το ίδιο `ratioAtClientX`. Το `TimelineLanes` (στοίβα) έμεινε έξω από εκείνο
το commit (CHECK 3.19, χωρίς καταναλωτή) και μπήκε με το Κ1β. Tests: geometry 18 + `TimelineLane` 6.

**Κ1β — UI μεταβάσεων** (2026-12-05).
- `scene-transition-settings.ts` (lib, καθαρό): οι μεταβάσεις του επεξεργαστή είναι **ρυθμίσεις πάνω στο χρονολόγιο-πηγή**, όπως
  ο ήχος (§3.19): `withSceneTransitions` (καμία ρύθμιση ⇒ το **ΙΔΙΟ** αντικείμενο) · `transitionForAll` (όλες εκτός από την πρώτη
  σκηνή) · `sceneTransitionMaxSec` = το όριο της μηχανής (`effectiveTransitionSec`), **όχι** νέος υπολογισμός ·
  `SCENE_TRANSITION_KINDS` · `SCENE_TRANSITION_DURATION` (0,1–2 s, βήμα 0,1, προεπιλογή 0,5).
- `transitions/use-scene-transitions.ts`: πηγή → μεταβάσεις → ήχος ⇒ **ΕΝΑ** χρονολόγιο για player, προέλεγχο και εξαγωγή.
- `transitions/SceneLane.tsx`: η **προσβάσιμη** λωρίδα σκηνών πάνω στο κέλυφος (όχι στο `aria-hidden` `TimelineFilmstrip`)· η σκηνή
  της οθόνης πατημένη· το πάτημα πάει στο πρώτο της καρέ· **μόνο ανάγνωση** διάρκειας.
- `transitions/SceneTransitionPopover.tsx`: ⧓ σε κάθε κόψιμο → είδος (Radix Select, ADR-001) · slider με την **ΠΡΑΓΜΑΤΙΚΗ** διάρκεια
  και μέγιστο το όριο του κοψίματος (ο όρος UI παραπάνω τηρήθηκε) · «Εφαρμογή σε όλες τις σκηνές».
- `lanes/TimelineLane.tsx`: τα δευτερόλεπτα με το SSoT `formatNumberIn` αντί για τοπικό `Intl.NumberFormat`.
- `index.ts`: `timelineSceneSpans` · `effectiveTransitionSec` · τα settings — όλα με καταναλωτή (CHECK 3.30). i18n `media.transitions.*` (el + en).
- ⚠️ **Ρίσκο CHECK 3.119 («καμία κύλιση»)**: νέα περιοχή `data-editor-region="lanes"` στη `<main>` του `VideoEditorWorkspace`,
  κάτω από το transport, **ΕΞΩ** από το `<section>` του player. Λόγος: το popover είναι portal ⇒ τα J/K/L μέσα του δεν πρέπει να
  φτάνουν στον player. Η λωρίδα προσθέτει ύψος στη στήλη του player· η πύλη 3.119 τρέχει **μόνο στο CI** και **ΔΕΝ** έχει τρέξει με
  τη νέα περιοχή. Αν κοκκινίσει (Κ1/Κ2 κουτί περιοχής), η λωρίδα παίρνει χώρο από τη σκηνή, όχι από τη σελίδα.
- **Tests.** `scene-transition-settings.test.ts` 6 · `SceneTransitionPopover.test.tsx` 4· μαζί με τα `lanes/` (18 + 6): 4 suites,
  34/34 πράσινα, χωρίς `-u`. Μετάλλαξη: το `.slice(1)` αφαιρέθηκε από το `transitionForAll` ⇒ 1 κόκκινο· επαναφέρθηκε.

⏳ **Εκκρεμεί**
- **Trim σκηνών** στη λωρίδα (το κέλυφος το υποστηρίζει ήδη· η `SceneLane` είναι μόνο ανάγνωση) — ξεχωριστή εργασία.
- **Αποθήκευση** των μεταβάσεων: σήμερα ζουν σε `useState` του επεξεργαστή (όπως οι ρυθμίσεις ήχου) ⇒ χάνονται με reload.
- **Απόφαση του Κ2 (Ken Burns)**: το «πάγωμα» παγώνει και το φόντο. Ένα **κινούμενο** φόντο πρέπει μάλλον να **συνεχίζει** την κίνησή
  του μέσα στη μετάβαση (αληθινά handles, όπως το FCP). Το αποφασίζει το Κ2.
- Ο προέλεγχος αντίθεσης δειγματίζει στο μέσο της ηρεμίας του στρώματος. Σε σκηνή όπου μια μετάβαση φτάνει ως το μέσο της, το δείγμα
  μπορεί να πέσει μέσα στη μετάβαση· σπάνιο, δεν αντιμετωπίστηκε.
- Δοκιμή σε browser: όχι ακόμη (το UI υπάρχει πλέον με το Κ1β· η ζωντανή δοκιμή δεν έχει γίνει).

**Tests.** `scene-transition.test.ts` 15 (σε όλα: διάρκεια/κοψίματα/κεφάλαια αμετάβλητα · παράθυρο · πρόοδος · πάγωμα · όριο
διάρκειας · πρώτη σκηνή · όριο κεφαλαίου · όψεις ανά είδος · `sceneBoxOnFrame` · renderer: ίδιες κλήσεις χωρίς μετάβαση, crossfade
μέσω βοηθητικού καμβά, πέπλο) · `layer-appearance-outside-scene.test.ts` 5 (η μέτρηση). Στοχευμένα: 13 suites, 109/109 πράσινα, χωρίς `-u`.
Μεταλλάξεις: το `min` αφαιρέθηκε από το `effectiveTransitionSec` ⇒ 1 κόκκινο· το alpha αφαιρέθηκε από την εισερχόμενη σκηνή ⇒ 1 κόκκινο. Επαναφέρθηκαν και οι δύο.

**Πηγές** (αποσπάσματα αναζήτησης, 2026-12-05): support.apple.com/guide/final-cut-pro/ver761c7150/mac ·
support.apple.com/en-ca/102038 (iMovie: «If you can't make a transition longer») · support.apple.com/en-bn/guide/imovie-ipad/kna89f0d4d40/ipados ·
support.microsoft.com/en-us/clipchamp/how-to-add-transitions-and-fades-to-videos · community.adobe.com (Premiere: transition shortens duration without handles).

### 3.24 Σχήμα του Reel οντότητας: 9:16 · 16:9 · 1:1 (2026-12-05, Giorgio: «στο YouTube έχουμε και οριζόντια» · έγκριση Φάσης Α μέσω συντονιστή)

**Πρόβλημα.** Το Reel εταιρείας και αγγελίας έβγαινε ΜΟΝΟ 9:16: οι builders δέχονταν ήδη `profile?`, αλλά τα hooks
(`useCompanyReel` · `useListingReel`) δεν το περνούσαν και δεν υπήρχε επιλογέας ούτε κείμενο.

**Έρευνα (2026-12-05).** Clipchamp: ένα έργο, η αναλογία αλλάζει οποτεδήποτε από κουμπί δίπλα στην εξαγωγή (fill/fit).
CapCut: «Canvas» → αναλογία + γέμισμα κενού. Premiere: «Auto Reframe Sequence» = διπλότυπη ακολουθία ανά αναλογία — με
γνωστή αδυναμία ότι τα χειροκίνητα γραφικά δεν μεταφέρονται. YouTube: 9:16 = Short, 16:9 = κανονικό βίντεο (καμία ζώνη UI).
Real estate: 16:9 για κύρια παρουσίαση/σελίδα αγγελίας, 9:16 για Reels, από το ίδιο υλικό. Zillow/Idealista: **δεν**
βρέθηκε επίσημη προδιαγραφή — δεν επικαλείται.

**Απόφαση — Φάση Α.**
- `features/video-studio/reel-kit/reel-aspect.ts` = SSoT: `REEL_ASPECT_CHOICES = ['reel','long','square']`
  (`satisfies VideoOutputProfileId[]`), `DEFAULT_REEL_ASPECT = 'reel'`, `reelAspectFileSuffix` (κενό για την
  προεπιλογή — τα υπάρχοντα ονόματα αρχείων μένουν ίδια — αλλιώς `-16x9` / `-1x1` από τη γεωμετρία του προφίλ).
  Ένα κουμπί ανά **σχήμα**, όχι ανά προφίλ: `short` = ίδια γεωμετρία με `reel` ⇒ δεν προσφέρεται.
- Και οι δύο builders διαβάζουν την προεπιλογή από το SSoT (όχι `'reel'` γραμμένο δύο φορές).
- Η διάταξη **δεν** αλλάζει: `reelSceneKit(profile)` ήδη υπολογίζει περιοχή κειμένου (τομή ζωνών πλατφορμών της
  αναλογίας + EBU R 95) και μέγεθος γραμμάτων στη μικρή πλευρά ⇒ ίδιο φυσικό μέγεθος σε κάθε σχήμα, καμία
  χειροκίνητη θέση που «φεύγει» (εκεί όπου σπάει το Auto Reframe).
- `components/video-studio/ReelAspectChoice.tsx`: ο ΕΝΑΣ `ChoiceField`, ετικέτα = προορισμός
  («Κάθετο 9:16 · Shorts, Reels, TikTok» · «Οριζόντιο 16:9 · YouTube» · «Τετράγωνο 1:1») + μία υπόδειξη.
  Μπαίνει στο `CompanyReelOptions` και στο `ListingReelDialog`, όπου η πρώτη καρτέλα γίνεται «Επιλογές βίντεο»
  (σχήμα + οι συμβουλές του κριτή, όταν υπάρχουν· πριν η καρτέλα υπήρχε μόνο με συμβουλές).
- Hooks: state `aspect`. Οι πηγές εικόνων βγαίνουν από τη βασική κατασκευή ⇒ η αλλαγή σχήματος ΔΕΝ ξαναφορτώνει εικόνες.
- Ζώνες/προέλεγχος: αμετάβλητα — `safeZoneApplies` κρατά μόνο ζώνες της αναλογίας· σε 16:9/1:1 δεν υπάρχει UI πλατφόρμας
  να καλύψει ⇒ καμία ψεύτικη ζώνη YouTube.
- Όνομα αρχείου λήψης: `company-reel-<γλώσσα>` / `listing-reel-<id>` + `reelAspectFileSuffix` (αμετάβλητο για 9:16).
- i18n `video-studio` el/en: `reelAspect.*` · `listingReel.options`· οι περιγραφές `companyReel/listingReel.description` δεν λένε πια «κάθετο».

**Tests.** `company-video-timeline.test.ts`: το υπάρχον snapshot 9:16 **byte-ταυτόσημο** (χωρίς `-u`) + προεπιλογή ≡ ρητό
`reel` · σχήμα στο χρονολόγιο, ίδιες πηγές · κείμενο/λογότυπο μέσα στο EBU 5% και εκτός κάθε ζώνης, σε κάθε σχήμα × τρόπο ·
ίδιο φυσικό μέγεθος ονόματος · snapshots `long`/`square` · κατάληξη αρχείου. `listing-video-timeline.test.ts`: πρώτο
snapshot της αγγελίας, 3 σχήματα × γραφείο/ιδιώτης. Jest 49/49 · 11 snapshots (3 υπάρχοντα 9:16 πέρασαν byte-ταυτόσημα
χωρίς `-u` · 8 νέα). ⚠️ **Μετάλλαξη ΔΕΝ μετρήθηκε· τα tests ήταν πράσινα από την αρχή, γιατί οι builders δέχονταν ήδη
`profile`· το κενό ήταν στα hooks/UI, που ΔΕΝ καλύπτονται από αυτά τα tests.** (Το script μετάλλαξης με επαναφορά μέσω
`trap` το αρνήθηκε ο ταξινομητής δικαιωμάτων της συνεδρίας· μετάλλαξη επί τόπου χωρίς επαναφορά στην ίδια κλήση
απαγορεύεται — απόφαση συντονιστή: commit με το κενό δηλωμένο.)

**⏳ Φάση Β (κατεύθυνση, όχι εγκεκριμένη υλοποίηση).** Κάθετη φωτογραφία σε 16:9: το `cover` κόβει ~58% του ύψους μιας 3:4.
Πρακτική CapCut/Clipchamp = χώρεμα + θολό φόντο από την ίδια εικόνα (`'contain-blur'`, αυτόματα πάνω από κατώφλι
απόκλισης). Μαζί: σημείο εστίασης `focal {x,y}` 0..1 ανά φωτογραφία (απόφαση Giorgio 2026-12-05), προεπιλογή κέντρο,
που σέβεται το `cover` σε κάθε σχήμα. Αγγίζουν `TimelineImageFit`/`paint-layers` ⇒ μετά το Κ1 και με συνεννόηση με την Α.
→ Υλοποιείται στην **§3.25**· το όνομα έγινε `'adaptive'`.
⏳ Πραγματικά καρέ 16:9/1:1 στον browser — στο τέλος, προς Giorgio.

**Πηγές.** helpx.adobe.com/premiere-pro/using/auto-reframe.html · support.microsoft.com/en-us/clipchamp/how-to-change-the-aspect-ratio-of-a-video ·
capcut.com/resource/change-video-aspect-ratio · homejab.com/maximizing-real-estate-video-impact-when-to-go-horizontal-vs-vertical/ ·
virtuance.com/social-media-video/ — αποσπάσματα αναζήτησης 2026-12-05.

### 3.25 Φάση Β — σημείο εστίασης + `fit: 'adaptive'` (2026-12-05, εγκρίσεις Β1/Β2 μέσω συντονιστή)

**Πρόβλημα.** Μετά την §3.24 η ίδια φωτογραφία μπαίνει σε 9:16, 16:9 και 1:1. Το `cover` κόβει πάντα **γύρω από το
κέντρο**: σε 16:9 μια κάθετη 3:4 χάνει ~58% του ύψους της, και ό,τι είναι το θέμα (πρόσοψη, σαλόνι) μπορεί να φύγει.

**SSoT που ΗΔΗ υπήρχε (ADR-880) — δεν φτιάχτηκε δεύτερο.** `lib/listings/photo-focal-point.ts`: `PhotoFocalPoint`
`{x,y}` 0..1 · `coverObjectPosition(image, frame, point)` (κεντράρει το σημείο, σφηνώνει στις άκρες — η ΙΔΙΑ γεωμετρία
με τις κάρτες web). Ο ζωγράφος του βίντεο τη ρωτά ⇒ το βίντεο και η κάρτα κρατούν **το ίδιο** κομμάτι της φωτογραφίας.

**Απόφαση — Β1 (μηχανή).**
- `timeline-types.ts`: `TimelineImageFit` += `'adaptive'`· προαιρετικό `focalPoint?: PhotoFocalPoint` στο background
  `image` και στο `TimelineImageLayer`. Απόν ⇒ κέντρο ⇒ **ίδια καρέ με πριν** (απόδειξη: το snapshot 9:16 της εταιρείας
  μένει αμετάβλητο χωρίς `-u`). Το σχήμα μένει απλά δεδομένα (συνταγή ADR-956 Δ53).
- `paint-layers.ts` `drawFittedImage(ctx, image, box, fit, focal?)`: `cover` = θέση από `coverObjectPosition` · `contain`
  αμετάβλητο · `adaptive` αποφασίζεται **στον ζωγράφο**, με τις πραγματικές διαστάσεις της φορτωμένης εικόνας:
  `coverKeptFraction` (το μερίδιο που κρατά το cover στον άξονα που κόβει) ≥ κατώφλι ⇒ cover με focal· αλλιώς θολό,
  σκιασμένο γέμισμα από την ίδια εικόνα + ολόκληρη η εικόνα `contain` από πάνω (πρακτική CapCut/Clipchamp/Instagram).
- Θόλωση = **σμίκρυνση** σε μικρό καμβά + **μεγέθυνση με smoothing** — **όχι** `ctx.filter` (δεν το υποστηρίζει κάθε
  καμβάς στον οποίο τρέχει η εξαγωγή). Ο μικρός καμβάς είναι **χωριστό** στιγμιότυπο, `frame-canvas.ts`
  `backdropScratchCanvas` (κοινός κατασκευαστής `reusableScratch` με το `sceneScratchCanvas`): μέσα σε μετάβαση η
  σκηνή ζωγραφίζεται ήδη στο scratch σκηνής, που δεν πρέπει να καθαριστεί.
- ⚠️ Όλα τα μεγέθη από το `box` — **ποτέ** από `ctx.canvas` (συμφωνία με την Α, §3.21: μέσα σε crossfade/zoom το `ctx`
  είναι ο βοηθητικός καμβάς της σκηνής).
- `media-constants.ts` `VIDEO_ADAPTIVE_FIT` = **ΕΝΑ** σημείο: `minCoverKeptFraction 0.7` · `blurLongSidePx 48` ·
  `shade rgba(0,0,0,0.35)`. ⚠️ **Κρίση πράκτορα, ΧΩΡΙΣ δημοσιευμένη πηγή**: CapCut/Clipchamp/Instagram δείχνουν το θολό
  γέμισμα αλλά δεν δημοσιεύουν κατώφλι. Το 0.7 αφήνει 4:3 να γεμίζει 16:9 και 1:1 (κρατά 75%) και στέλνει 3:4 σε 16:9
  (42%) ή 3:2 σε 9:16 (37,5%) στο θολό γέμισμα.
- `render-timeline-frame.ts` (μία γραμμή, με ενημέρωση της Α): το `paintBackground` περνά το `background.focalPoint`·
  το `paintImageLayer` περνά το `layer.focalPoint`.

**Tests Β1.** Νέο `__tests__/paint-layers.test.ts`: cover χωρίς focal = ακριβώς οι παλιές συντεταγμένες · ρητό κέντρο ≡
χωρίς focal · το focal μετακινεί το κόψιμο και σφηνώνει στις άκρες · `contain` αγνοεί το focal · `adaptive`: 4:3 σε
16:9 ⇒ cover χωρίς γέμισμα, 3:4 σε 16:9 ⇒ γέμισμα + contain με τη σωστή σειρά · μέγεθος γεμίσματος από το `box`.
Jest 5 suites (`paint-layers` · `render-timeline-frame` · `scene-transition` · `listing-video-timeline` ·
`company-video-timeline`), **77/77 · 11/11 snapshots χωρίς `-u`** — το 9:16 της εταιρείας byte-ταυτόσημο.
Μετάλλαξη 1/1 (με `trap`): focal αγνοείται (`position = CENTRED`) ⇒ 2 tests κόκκινα· επαναφορά επαληθευμένη με `cmp`.

**Απόφαση — Β2 (Reel αγγελίας και εταιρείας).**
- `reel-kit/reel-scenes.ts`: **ΕΝΑ** `photoBackground(assetId, focal)` για εισαγωγή και φωτογραφίες = `fit: 'adaptive'`
  + προαιρετικό σημείο (`IntroSceneInput.coverFocalPoint` · `PhotoSceneInput.focalPoint`, `PhotoFocalPoint | null`).
  Χωρίς σημείο ⇒ **κανένα** κλειδί `focalPoint` στη σκηνή (κέντρο). Η κάτοψη μένει `contain` σε λευκό.
- `listing/listing-video-timeline.ts`: κάθε φωτογραφία (και το εξώφυλλο) φέρνει το σημείο της **ΙΔΙΑΣ** φωτογραφίας
  μέσω του ΕΝΟΣ αναγνώστη `readPhotoFocalPoint` (ADR-880) — όπως οι κάρτες web· άκυρο σημείο ⇒ κέντρο, ποτέ ωμό πεδίο.
- Εταιρεία: ο κώδικάς της **δεν** αλλάζει· παίρνει `adaptive` με κέντρο από τις κοινές σκηνές — **συνειδητή** αλλαγή
  snapshot (απόφαση συντονιστή).
- ⚠️ **Απόκλιση από το handoff, με λόγο** (εγκρίθηκε από τον συντονιστή): το handoff πρότεινε προαιρετικό `fit` **και**
  `focalPoint` στις εισόδους. **Κανένα** `fit` στην είσοδο: εταιρεία και αγγελία παίρνουν **την ίδια** τιμή, άρα μια
  επιλογή θα είχε πάντα μία τιμή — δεύτερο σημείο απόφασης χωρίς λόγο ύπαρξης. Η απόφαση μένει μία, στο `reel-scenes`.

**Tests Β2.** `listing-video-timeline.test.ts`: εξώφυλλο + φωτογραφία κρατούν το ΔΙΚΟ τους σημείο · χωρίς ή με άκυρο
σημείο ⇒ `adaptive` χωρίς κλειδί. `company-video-timeline.test.ts:108` ⇒ `'adaptive'` (συνειδητή). Πρώτα **χωρίς** `-u`:
8 αποτυχίες, **όλες** snapshot (ταξινομημένες με `--json`). Μετά `-u` **μόνο** στα 2 αρχεία: 51/51 · 11 snapshots.
Diff των 2 `.snap`: οι 64 γραμμές που άλλαξαν είναι **ΟΛΕΣ** `"fit": "cover"` → `"fit": "adaptive"` — τίποτε άλλο.
Μετάλλαξη 1/1 (με `trap`): η αγγελία αγνοεί το σημείο (`focalPoint: null`) ⇒ 1 test κόκκινο· επαναφορά επαληθευμένη με `cmp`.
⏳ Πραγματικά καρέ (κάθετη σε 16:9 με θολό γέμισμα) στον browser — προς Giorgio.

**Β3 — σημείο εστίασης στις φωτογραφίες εταιρείας** (2026-12-05, έγκριση Giorgio μέσω συντονιστή). Νέο πεδίο
`CompanyPhoto.focalPoint` (ADR-956 (α)), μόνο δηλωμένο, διαβασμένο από το `readPhotoFocalPoint`· `null` = κέντρο. Το
`company-video-timeline` περνά `focalPoint` σε κάθε `photoScene` και `coverFocalPoint` στο `introScene` — καμία αλλαγή στη
μηχανή ή στο `reel-scenes`. UI: το ΕΝΑ χειριστήριο του ADR-880 με πολιτική `declared-only` και πλαίσια από το
`REEL_ASPECT_CHOICES`, προεπισκοπημένα με την **ίδια** απόφαση `adaptive` (`coverKeptFraction`) — ADR-880 §4.8.
Το χειριστήριο είναι **τεμπέλικη επιφάνεια** (`company-photo-surfaces.tsx`, ADR-744 §27.4): φορτώνεται μόνο όταν ανοίξει ο
διάλογος της φωτογραφίας, γιατί στατικά έφερνε `property-market` · `video-studio` σε κάθε φόρμα επαφής (CHECK 3.34).
Snapshots εταιρείας: οι σκηνές **αμετάβλητες** (χωρίς σημείο ⇒ κανένα κλειδί)· αλλάζει μόνο το `readiness.cover` (+`"focalPoint": null`,
το νέο πεδίο του μοντέλου). Μεταλλάξεις 3/3 πιάστηκαν (`trap` + `cmp`).
🔜 Β4 — αυτόματο σημείο στο **ανέβασμα** (server, ένας γραφέας): τότε η εταιρεία περνά σε `auto-fallback` (ADR-880 §4.8).

### 3.26 Γραμματοσειρά ανά στρώμα κειμένου + φόρτωση ΠΡΙΝ από το πρώτο καρέ (Φ1 της επεξεργασίας κειμένου, 2026-12-05, εγκρίσεις μέσω συντονιστή)

**Πρόβλημα.** Το `renderTimelineFrame` είναι σύγχρονο, και ένας καμβάς δεν περιμένει γραμματοσειρά: όψη που ακόμη
κατεβαίνει ζωγραφίζεται με την **εφεδρική**, σιωπηλά, μέσα στο MP4. Επιπλέον το κείμενο είχε **μία** οικογένεια για όλο
το timeline· η επεξεργασία κειμένου (Φ2) θέλει επιλογή ανά στρώμα.

**Απόφαση.**
- `config/video-fonts.ts` = **ΕΝΑ** μητρώο (δεδομένα): `VIDEO_FONTS` (`roboto` μεταβλητή, άξονας `wght` 100–900
  διαβασμένος από τον πίνακα `fvar` και των εννέα αρχείων · `liberation-sans` R/B/I/BI) με `displayName`, δική μας
  οικογένεια `Video Composer …` (ποτέ `Roboto` / `Roboto UI`: καθολικό όνομα θα το έπιανε κάθε `ctx.font`) και όψεις με
  `unicodeRange` **ίδιο και στην ίδια σειρά** με το `src/app/ui-font.css`. Μόνο αρχεία που ήδη στέλνουμε και είναι
  δηλωμένα στο `.font-assets.json` (CHECK 3.69)· ποτέ απομακρυσμένο URL. `isVideoFontId`.
- `timeline-types.ts`: προαιρετικό `TimelineTextLayer.fontId?`. Απόν ⇒ η οικογένεια του timeline ⇒ **ίδιο καρέ με
  πριν** (χωρίς αλλαγή έκδοσης σχήματος).
- `video-font-loading.ts`: `resolveLayerFontFamily(layer, timeline)` = η **ΜΙΑ** απάντηση «ποια οικογένεια;» για
  ζωγράφο, μετρητή και φορτωτή (άγνωστο id από παλιά συνταγή ⇒ οικογένεια timeline, ποτέ σπασμένο `font`).
  `loadTimelineFonts(timeline, signal)` → `TimelineFontReport`: καταχωρίζει κάθε όψη μία φορά και ζητά
  `FontFaceSet.load(font, text)` με **ακριβώς** τους χαρακτήρες του βίντεο ⇒ κατεβαίνουν μόνο τα υποσύνολα που
  χρειάζονται (το Remotion ζητά από τον καλούντα να τα απαριθμήσει με το χέρι). Ποτέ `throw` για γραμματοσειρά:
  αποτυχία ⇒ **αναφορά** + νέα προσπάθεια στην επόμενη κλήση. Χωρίς DOM ⇒ κενή αναφορά.
- Η εξαγωγή περιμένει τις γραμματοσειρές (`compose-timeline-video.ts`, `ComposedVideo.fonts`). Προέλεγχος:
  `font-unavailable` (ομάδα «Αναγνωσιμότητα», Δ36: προειδοποίηση, το βίντεο βγαίνει) — `preflight/video-preflight.ts` ·
  `preflight-issue-text.ts` · `files-media.json` el/en `media.preflight.issues.fontUnavailable`.
- Μέτρηση: `TimelineTextMeasure` με προαιρετικό 4ο όρισμα `fontFamily` (`canvas-text-measure.ts`)· `paint-layers.ts`
  `layoutTextLines(runWidth, …)` = η **ΜΙΑ** διάταξη γραμμών για ζωγράφο και αυτόματο ύψος (+ `textLayerMetrics` ·
  `fittingLineCount`).
- `layers-on-screen.ts` `sceneLayersOnScreen` = η **ΜΙΑ** απάντηση «ποια στρώματα φαίνονται πού τη στιγμή t»
  (βγήκε από το `safe-zone-check.ts`)· ο 2ος καταναλωτής (επεξεργαστής πλαισίου) έρχεται στο Φ2α.
- Cache: οι όψεις χρησιμοποιούν τα URL του `ui-font.css`, που σερβίρονται `revalidate` + ETag από το
  `config/static-asset-policy.json` (ADR-860 §Ε2) — **όχι** `immutable` (εκείνο θέλει όνομα με hash). Το σχόλιο
  κεφαλίδας του `ui-font.css`, που έλεγε ακόμη `immutable` / `next.config.js`, διορθώθηκε.

**Φύλακες (`scripts/__tests__/font-assets.test.js`, ομάδα Ρ).** Ρ8 ξαναγράφτηκε (έσπαγε από το `1184d2e299`): όνομα
αρχείου ⇔ έκδοση του δικού του name table, και το `/fonts` είναι `revalidate`. Ρ9: η Roboto του βίντεο δηλώνει ακριβώς
υποσύνολα, εύρη και σειρά του `ui-font.css`. Ρ9β: κάθε αρχείο του μητρώου είναι δηλωμένο και ο άξονας `wght` καλύπτει
το 100–900.

**Tests.** Νέο `video-font-loading.test.ts` (οικογένεια ανά στρώμα · αιτήματα ανά (όψη, βάρος) με τους διακριτούς
χαρακτήρες · καταχώριση μία φορά · αποτυχία = αναφορά + αντικατάσταση · SSR · ακύρωση · `font-unavailable` · χωρίς
`fontId` = ακριβώς το παλιό `font`). `preflight-issue-text.test.ts` +1. Jest (ένα-ένα, 2026-12-05): `preflight-issue-text` 8/8 ·
`video-font-loading` 11/11 · `captions-and-preflight` 13/13 · `font-assets` 48/48. Μετάλλαξη Ρ8 (`/fonts` → `immutable`)
⇒ Ρ8 κόκκινο (1 failed / 47 skipped)· επαναφορά επαληθευμένη με `cmp` (`trap`).

⏳ **Φ2α**: ο player δεν καλεί ακόμη το `loadTimelineFonts` (θα το καλεί μαζί με το `loadTimelineAssets`) και δεν
περνά `fonts` στο `videoPreflight`. ⚠️ Να μετρηθεί στο network panel ότι το ίδιο URL Roboto δεν κατεβαίνει δεύτερη
φορά για την οικογένεια του βίντεο (ίδιο URL, ίδιο CORS mode — αναμένεται από το HTTP cache, μη μετρημένο).

#### §3.26 — auto height ΜΟΝΟ όταν αλλάζουν οι γραμμές (2026-12-06, c0d, εγκρίσεις μέσω συντονιστή)
**Αντικαθιστά** τον κανόνα «επεξεργασμένο κείμενο = auto height». Εκείνος έκανε auto height σε **κάθε** edit κειμένου,
και στο σκέτο χρώμα. Με πηγή που έχει ύψος ≠ γραμμών, ένα χρώμα (α) άλλαζε το κουτί (πλαίσιο επιλογής, hit area, safe
zone), (β) **αποκάλυπτε** γραμμές που η πηγή έκοβε (`fittingLineCount`) και (γ) έβγαζε εφαρμοσμένη γεωμετρία ≠ πηγής,
οπότε έτρεχε τοποθέτηση από αλλαγή στυλ (η κλάση #3 του Δ5-Β).
**Κανόνας:** auto height ⇔ το edit ξαναστήνει τις γραμμές **σε σχέση με την πηγή** (`relaysLines`): ένα από τα
`LINE_LAYOUT_FIELDS` (text · fontId · fontSize · fontWeight · lineHeight) με **άλλη τιμή**, ή κουτί άλλου **μεγέθους**
(`w` **ή** `h`). Το `h` μετρά επειδή η πλαϊνή λαβή πάνω/κάτω στέλνει μόνο `box.h` (`frame-edit-session.ts`) και το ύψος
του κειμένου δεν γράφεται ποτέ (`LayerBoxFields`). Χρώμα · `align` · `verticalAlign` · μετακίνηση · γωνία ⇒ το κουτί
της πηγής, **ίδια bits**. Τιμή ίση με της πηγής ≠ αλλαγή (ο κανόνας του `applyVisibleLayerEdit`). Η σύγκριση γίνεται από
**ΕΝΑΝ** βοηθό `sameFieldValues` (`===` πεδίο-πεδίο), που εξήχθη από το `sameAppliedLayer` με την ίδια σημασιολογία.
**Έρευνα:** Figma `TextNode.textAutoResize`: `'NONE'` = σταθερό κουτί ανεξάρτητο από το περιεχόμενο · `'HEIGHT'` =
σταθερό πλάτος, ύψος από το περιεχόμενο (developers.figma.com/docs/plugins/api/properties/TextNode-textautoresize). Ο
τρόπος αλλάζει μόνο με ρητή ενέργεια, ποτέ από γέμισμα. Η πηγή μας είναι ουσιαστικά `NONE`, η αλλαγή διάταξης `HEIGHT`.

### 3.27 Επεξεργασία στρωμάτων πάνω στο καρέ — επιλογή · μετακίνηση · μέγεθος · κείμενο στη θέση του (Φ2α)

**Τι δίνει.** Κλικ σε στρώμα του καρέ ⇒ επιλογή με 8 λαβές· σύρσιμο ⇒ θέση· λαβή ⇒ μέγεθος (η γωνία κρατά αναλογία
και κλιμακώνει το μέγεθος γραμματοσειράς, Figma/Canva)· διπλό κλικ ή Enter σε κείμενο ⇒ πληκτρολόγηση στη θέση του.
Μία ιστορία αναίρεσης για ολόκληρο τον επεξεργαστή.

**Αρχές.**
1. **Ένα έγγραφο αλλαγών πάνω στην πηγή** (§3.26 `layer-edits`): `withLayerEdits(props.timeline, doc, measure)`
   κουμπώνει ΠΡΩΤΟ, πριν από μεταβάσεις και ήχο ⇒ ΕΝΑ timeline για player · preflight · export.
   `applyLayerEdit` επιστρέφει το **ίδιο** έγγραφο όταν τίποτα δεν αλλάζει ⇒ κανένα κενό βήμα αναίρεσης.
2. **Η ΜΙΑ ιστορία** (`lib/history/edit-history`, μεταφορά του `lib/spreadsheet/grid-history` — το spreadsheet το
   επανεξάγει). Βήμα = discriminated union ανά είδος (`editor-history`: `layer-edits` · `audio` ✅· μεταβάσεις στο #6) με handler ανά
   είδος (`applyEditorStep` — είδος χωρίς handler δεν μεταγλωττίζεται). **ΕΝΑΣ κάτοχος** σε επίπεδο editor
   (`editor/use-editor-history`): κάθε είδος γράφει βήματα με `record` και δηλώνει τον handler του (`useEditorStepHandler`)·
   ο κάτοχος δεν ξέρει τομέα. Είδος χωρίς δηλωμένο handler ⇒ η στοίβα ΔΕΝ κινείται. Η επαναφορά δεν γράφει ποτέ.
   Μία χειρονομία = ΕΝΑ βήμα: pointerup · τέλος πληκτρολόγησης · ένα πάτημα βέλους. Συνεχής χειρονομία (σύρσιμο clip
   στη λωρίδα · ρυθμιστικό) = προεπισκόπηση σε κάθε κίνηση (`onPreview`) + ΕΝΑ βήμα στο τέλος (`onCommit` ·
   `onItemChangeEnd` της λωρίδας (`lanes/use-lane-item-edit` · `TimelineLane`) · `onValueCommit` του Radix) — το δόγμα του `NumericField.onCommit` (ADR-706).
   Επιλογή (στρώματος ή clip) και πληκτρολόγηση = κατάσταση UI, ποτέ στην ιστορία.
3. **Η γεωμετρία είναι μία** (`layersOnScreenAt`): ό,τι πιάνει ο δείκτης είναι ακριβώς ό,τι ζωγραφίζει ο ζωγράφος και
   ελέγχει ο προέλεγχος. Ο δείκτης δουλεύει πάνω σε ό,τι ΦΑΙΝΕΤΑΙ (κίνηση στρώματος + look σκηνής)· η αλλαγή γράφεται
   στο ΔΙΚΟ του κουτί (`toBaseBox`, ακριβές αντίστροφο ευθυγραμμισμένης κλίμακας + μετατόπισης).
4. **Μόνο σε ακίνητο καρέ.** Πάτημα ενώ παίζει ⇒ παύση και επεξεργασία του καρέ που πατήθηκε. Μέσα σε μετάβαση
   σκηνής (`isInSceneTransition`) ⇒ άρνηση με ορατή εξήγηση (μια σάρωση μπορεί να κόβει το κουτί).
5. **Snap** στις άκρες/κέντρο καρέ, στις εσωτερικές άκρες των ζωνών UI πλατφόρμας και στα άλλα στρώματα·
   απόσταση 6 CSS px της προεπισκόπησης· Ctrl/Cmd αναστέλλει, Shift κλειδώνει άξονα, Alt = από το κέντρο. Γραμμές
   και κατώφλι μετρώνται ΜΙΑ φορά στο πάτημα.
6. **Κείμενο στη θέση του = πραγματικό `<textarea>`** (Excalidraw/Google Docs): IME, ορθογραφία, AT. Ίδια οικογένεια
   (`resolveLayerFontFamily`), μέγεθος, διάστιχο, στοίχιση, χρώμα· τοποθέτηση και τυπογραφία από ref (CSSOM, N.3).
   Κάθε πλήκτρο σταματά εκεί (`stopPropagation`). Δέσμευση ΜΙΑ φορά στην έξοδο (Esc **κρατά** · Ctrl/Cmd+Enter ·
   κλικ έξω)· ποτέ όσο `isComposing`. Enter = νέα γραμμή. Όσο γράφεις, ο καμβάς δεν ζωγραφίζει το ίδιο κείμενο
   (`withLayerTextHidden` — ΜΟΝΟ προεπισκόπηση, ποτέ εξαγωγή).
7. **Πληκτρολόγιο και προσβασιμότητα** (`frame-edit-keys`, καθαρό): το overlay είναι εστιάσιμη ομάδα μέσα στο region
   του player και καταναλώνει (με `preventDefault`) ΜΟΝΟ τα δικά του πλήκτρα — τα υπόλοιπα φτάνουν στον player, που
   σέβεται το `defaultPrevented`. Tab/Shift+Tab = επόμενο/προηγούμενο στρώμα (σειρά πάνελ στρωμάτων) και στο τέλος
   **φεύγει** (καμία παγίδα, WCAG 2.1.2) · βέλη = 1 px εξόδου (Shift ×10) · Enter = κείμενο · Esc = ακύρωση συρσίματος,
   αλλιώς αποεπιλογή.
   **Esc = ΕΝΑΣ ιδιοκτήτης, δύο στάδια** (`consumeFrameEditEscape`, το ΜΟΝΟ σημείο που ρωτά «είναι Escape;» — το
   καλούν το overlay ΚΑΙ το textarea· allowlist `escape-command-bus` με T1/T2/T3, όπως το `terrain-inspect-escape.ts`).
   Ακολουθεί το συμβόλαιο `escape-layers` (βαθμίδα 3, «ιδιοκτήτης στο στοιχείο»): τίποτα αν το πάτημα έχει ήδη
   ιδιοκτήτη (`defaultPrevented`), μέσα σε σύνθεση IME ή πίσω από modal. Καταναλώνει **μόνο** όταν κάτι έκλεισε
   (σύρσιμο · επιλογή · πληκτρολόγηση), και τότε `preventDefault` **+ `stopPropagation` + `claimEscape`**
   (`video-composer/frame-edit`). Χωρίς τίποτα ανοιχτό το Esc ανεβαίνει, και το επόμενο βγάζει από την εστίαση σκηνής
   (στρώση `escape-layers` του `useVideoEditorShortcuts`) — Figma · VS Code · Revit. Η επιλογή και η γεωμετρία της (px εξόδου) ανακοινώνονται σε polite live region. Κάθε σύρσιμο
   έχει εναλλακτική χωρίς σύρσιμο (βέλη· πεδία X/Y/Π/Υ στο Φ2β) — WCAG 2.5.7. Οι λαβές είναι στόχοι δείκτη μόνο.
8. **Γραμματοσειρές στον player** (`useTimelineFonts`): φόρτωση με ακύρωση, κλειδί = τα αιτήματα (μια μετακίνηση δεν
   ξαναφορτώνει), αναφορά ανήκει στο κλειδί της· `version` ⇒ `repaintKey` του `useTimelineFramePainter` (μέσω
   `use-timeline-player-engine`)· `report` ⇒ `useVideoPreflight(…, fonts)`.

**Απόκλιση από το σχέδιο.** Το overlay ζωγραφίζει κουτί/λαβές/οδηγούς ως HTML στοιχεία σε κλάσματα του καρέ
(`useFractionalPlacement`), όχι SVG με viewBox σε px καρέ: η λαβή μένει 8 CSS px σε κάθε μέγεθος χωρίς μέτρηση και
είναι πραγματικός στόχος δείκτη για το `usePointerDrag` (HTMLElement).

**Αρχεία.** `lib/history/edit-history.ts` · `lib/media/video-composer/{frame-edit-session,editor-history}.ts` ·
`layer-edits.ts` (+`withLayerTextHidden`, ίδιο έγγραφο χωρίς αλλαγή) · `frame-box-edit.ts` (εξάγει `layersOnScreenAt`) ·
`components/video-composer/frame-edit/{LayerEditOverlay,SelectionFrame,InlineTextEditor}.tsx` ·
`frame-edit/{frame-edit-keys,use-frame-edit-gesture}.ts` · `editor/use-layer-edits.ts` (+ `useEditedTimeline`: ο
μετρητής καμβά γεννιέται στην πρώτη μέτρηση, ποτέ στο SSR) · `editor/VideoEditorWorkspace.tsx` (σύνδεση · `FrameOverlays`:
ζώνες κάτω, επεξεργασία πάνω) · `editor/video-editor-shortcuts.ts` + `useVideoEditorShortcuts.ts` (Ctrl/Cmd+Z ·
Ctrl/Cmd+Shift+Z · Ctrl+Y με το ΦΥΣΙΚΟ πλήκτρο — σε ελληνική διάταξη το Ctrl+Z γράφει «ζ»· ποτέ από πεδίο κειμένου) ·
`hooks/media/useVideoPreflight.ts` (+`fonts`) · `hooks/media/useTimelineFonts.ts` ·
`hooks/media/useTimelineFramePainter.ts` + `use-timeline-player-engine.ts` (`repaintKey`) · i18n `media.frameEdit.*`.

**Εκτός Φ2α.** Αποθήκευση εγγράφου (Κ5) · πάνελ ιδιοτήτων (Φ2β) · περιστροφή (Φ3) · σετ OFL (Φ4).

### 3.28 Πάνελ ιδιοτήτων στρώματος — θέση/μέγεθος σε px εξόδου · τυπογραφία · επαναφορά (Φ2β)

**Τι δίνει.** Καρτέλα **«Στρώμα»** στο πάνελ ιδιοτήτων (`ENGINE_TABS`, `LAYER_TAB_ID = 'layer'`) για το στρώμα
που είναι επιλεγμένο στο καρέ (§3.27):
- **Θέση/μέγεθος (κάθε είδος)**: X · Y · Π · Υ σε **px εξόδου** — η εναλλακτική χωρίς σύρσιμο που υποσχέθηκε η
  §3.27 αρχή 7 (WCAG 2.5.7). Σε κείμενο το Υ **φαίνεται, δεν γράφεται**: το ύψος είναι αυτόματο (§3.26).
- **Τυπογραφία (μόνο κείμενο)**: γραμματοσειρά · πάχος · μέγεθος (px εξόδου) · διάστιχο · χρώμα · στοίχιση
  οριζόντια/κατακόρυφη (SegmentedControl με εικονίδια + `aria-label`).
- **«Επαναφορά στρώματος»** ⇒ `removeLayerEdit`, **ένα** βήμα αναίρεσης· ανενεργή όταν το στρώμα δεν έχει αλλαγή.
- Χωρίς επιλογή (ή με μπαγιάτικο κλειδί): **μία γραμμή** που λέει πώς επιλέγεις (κλικ ή Tab στο καρέ) — ποτέ άδειο
  πλαίσιο πεδίων.

**Αρχές.**
1. **Μία δέσμευση = ένα βήμα** (§3.27 αρχή 2), μέσα από τον ίδιο reducer (`use-layer-edits`, νέα ενέργεια `reset`
   μέσω `withDoc` ⇒ αλλαγή που δεν αλλάζει τίποτα δεν γράφει βήμα). Αριθμός = **`NumericField.onCommit`** (Enter ·
   blur · βέλος — νέο στο ADR-706): το `onValueChange` είναι ζωντανό ανά πλήκτρο και το «216»+Enter έγραφε **4**
   βήματα (το βρήκε το RTL Π2). Απλό `<Label>`, **όχι** η λαβή scrub · Select/Segmented = στην επιλογή ·
   **χρώμα = στο native `change`** του picker (`LayerColourField`, `addEventListener`): το React `onChange` είναι το
   DOM `input`, που πυροδοτείται σε κάθε κίνηση μέσα στον picker — εκεί κρατιέται μόνο τοπικό draft.
2. **Το στρώμα βρίσκεται κατά ΚΛΕΙΔΙ** (`layerByKey(timeline, 'sceneId/layerId')`) στο **επεξεργασμένο** timeline
   (αυτό που ζωγραφίζει ο player), ποτέ κατά χρόνο: το πάνελ δείχνει σωστά όταν η κεφαλή είναι έξω από το παράθυρο
   του στρώματος ή παίζει το βίντεο. Γράφει στο **δικό του** κουτί (βάσης), ποτέ στο κινούμενο. Γι' αυτό μένει
   **ενεργό** όσο παίζει ή μέσα σε μετάβαση (απόφαση Ε2) — δεν υπάρχει ο κίνδυνος του καρέ (§3.27 αρχή 4).
3. **px ↔ κλάσματα = ΜΙΑ μετατροπή** (`layer-properties`: `boxToOutputPixels`/`boxFromOutputPixels` ·
   `fontSizeToOutputPixels`/`FromOutputPixels`, μέγεθος = κλάσμα του **ύψους**). Την καλούν **και** τα πεδία **και** το
   live region του `LayerEditOverlay` (το ιδιωτικό `boxInPixels` διαγράφηκε): αριθμός που διαβάζεις = αριθμός που
   ξαναγράφεις (κυκλικό test).
4. **Μόνο πραγματικά πάχη** (`videoFontWeights`, από τα faces του `VIDEO_FONTS`): η Liberation Sans έχει 400/700, άρα
   το 600 θα το **ζωγράφιζε ψεύτικο** ο browser — το μενού δεν το προσφέρει. Αλλαγή γραμματοσειράς φέρνει στο **ίδιο**
   patch το πλησιέστερο πραγματικό πάχος (`fontChangePatch`, ισοπαλία ⇒ ελαφρύτερο). Χωρίς `fontId` (οικογένεια του
   timeline) ⇒ όλα τα πάχη.
5. **Χρώμα χωρίς μαντεψιά** (`toHexColour`): `#rgb` ⇒ `#rrggbb`· άλλη μορφή CSS (`rgba(…)`, όνομα) ⇒ `null` — ο picker
   δείχνει μαύρο αλλά **δεν γράφει τίποτα** μέχρι να διαλέξει ο άνθρωπος.
6. **Η καρτέλα δεν ανοίγει μόνη της** στην επιλογή (απόφαση Ε1, §3.20 δ): ο άνθρωπος μένει στην καρτέλα που διάλεξε.

**Εκτός Φ2β (καταγραφή).** Ζωντανή προεπισκόπηση χρώματος όσο σέρνεις στον picker (Ε3 — θέλει δεύτερο κανάλι
προσωρινής αλλαγής εκτός ιστορίας) · χρώματα εταιρείας / swatches (Ε4 — το timeline δεν κουβαλά παλέτα).

**Αρχεία.** `lib/media/video-composer/layer-properties.ts` (νέο, καθαρό) · `layer-edits.ts` (`TEXT_LAYER_FONT_WEIGHTS`
εξαγόμενο) · `index.ts` · `editor/use-layer-edits.ts` (`reset`) · `frame-edit/LayerPropertiesPanel.tsx` ·
`LayerBoxFields.tsx` · `TextStyleFields.tsx` · `LayerColourField.tsx` (νέα) · `frame-edit/LayerEditOverlay.tsx` ·
`ui/numeric-field/*` (`onCommit`, ADR-706) ·
`editor/useVideoEditorTabs.tsx` (`LAYER_TAB_ID`, ΠΡΩΤΗ στο `ENGINE_TABS` · πεδίο `layerEdits` του `EngineTabContext`) · `editor/VideoEditorWorkspace.tsx` (`layerEdits` στο `state` του `useVideoEditorState`· το `c.timeline` = το επεξεργασμένο timeline, άρα περιέχει τις layer-edits) · locales `files-media` (`media.editor.tabs.layer`
· `media.frameEdit.panel.*`).

**Tests.** `layer-properties` 13/13 (νέο) · `use-layer-edits` 11/11 (+3: reset = 1 βήμα · reset χωρίς αλλαγή = 0 ·
αναίρεση το ξαναφέρνει) · `LayerPropertiesPanel` 6/6 (νέο RTL: Π1 κενή κατάσταση · Π2 X σε Enter = 1 βήμα στο δικό
του κουτί · Π3 αυτόματο ύψος κειμένου · Π4 χρώμα `input` = 0 / `change` = 1 · Π5 πάχη Liberation = 400/700 ·
Π6 επαναφορά) · `LayerEditOverlay` 9/9 (αμετάβλητο, νέα πηγή του live region) · `NumericField` 39/39 (+6 `onCommit`, μεταλλάξεις 2/2) · `video-editor-tabs-registry` 5/5 · `useListingReel-late-listing` 2/2 (καταναλωτής του Workspace).

### 3.30 Περιστροφή στρώματος — πυρήνας (Φ3 Κ1–Κ4)

**Μοντέλο (Ε1).** `TimelineLayerBase.rotation?`: **μοίρες**, θετικό = **δεξιόστροφα** στην οθόνη (Lottie `r` · CSS
`rotate()`), εύρος **(−180, 180]** (όπως η Figma)· απούσα = 0. Το `box` μένει το **αγύριστο** κουτί, και η περιστροφή
εφαρμόζεται από πάνω του (ζωγράφος · hit test · ζώνες), δεν «ψήνεται» ποτέ στα x/y/w/h. Εσωτερικά ακτίνια, με μετατροπή **μόνο**
μέσω `degToRad` (`lib/geometry/angle`). Το `LayerEdit.rotation?` ακολουθεί το ίδιο σχήμα: ο reader κρατά μόνο πεπερασμένους
αριθμούς, και το `clampEdit` κανονικοποιεί με το **νέο** `normalizeAngleDegSigned` (`angle.ts`, δίπλα στο `normalizeAngleDeg`
που δίνει `[0, 360)`).

**Ένα σπίτι για τη στροφή: `rotated-box.ts`.** Όλα γίνονται σε **τετράγωνο χώρο** (x · `aspect`). Τα κλάσματα ενός
μη τετράγωνου καρέ δεν έχουν το ίδιο μήκος στους δύο άξονες, άρα μια στροφή πάνω τους θα έκανε το τετράγωνο ρόμβο.
`toLocalDelta` (μετακόμισε εδώ) · `toFrameDelta` (ο αντίστροφος) · `turnAboutAffine` (στροφή γύρω από σημείο) ·
`turnedBoxCorners` · `pointsBounds`. Ο πίνακας είναι το **νέο** `rotationAffine` του `lib/geometry/affine-2x3`, και
**κανένας** πίνακας δεν γράφεται με το χέρι.

**Κ1 — περιορισμός θέσης.** Ένα γυρισμένο κουτί κρατά το **ΚΕΝΤΡΟ** του μέσα στο καρέ `[0,1]²`, **όχι** το περιβάλλον
κουτί (AABB): το AABB σε κλάσματα εξαρτάται από το aspect του καρέ, που μια αλλαγή (`applyLayerEdit` ·
`readLayerEdits`) **δεν κουβαλά**. Το κέντρο είναι μέσα και στο κουτί και στο καρέ, άρα το στρώμα πιάνεται **πάντα**. Αγύριστο
κουτί ⇒ ο ίδιος `clampEditedBox` με πριν, bit-προς-bit (το φυλάει test χαρακτηρισμού). Αν χρειαστεί ποτέ περιορισμός με
AABB, ανήκει στο overlay, που ξέρει τις διαστάσεις του καρέ.
⚠️ **Αντικαταστάθηκε** από το **§3.30 — Δ5-Β** παρακάτω: ο περιορισμός θέσης μετακόμισε εκεί όπου το aspect είναι
γνωστό (`withLayerEdits`), και κρίνει ό,τι **φαίνεται**. Το `clampTurnedBox` διαγράφηκε.

**Ανακαθορισμός της άγκυρας.** Το `anchoredBox` κρατά την απέναντι γωνία/πλευρά **σταθερή στην οθόνη** και με γωνία ≠ 0:
κέντρο += `toFrameDelta(shift) − shift`. Στη γωνία 0 δίνει τα παλιά bit.

**Κ2 — ζωγράφος.** Το `paintLayer` κάνει **μία** κλήση `transformContext(turnAboutAffine(θ, κέντρο κουτιού σε px))`. Οι
ζωγράφοι κειμένου/εικόνας/ορθογωνίου μένουν αγύριστοι. Χωρίς γωνία ⇒ καμία κλήση, ίδια pixels. Το `transformContext`
δέχεται πλέον κάθε `CanvasTransform` (και τον `OffscreenCanvasRenderingContext2D` του Worker).

**Κ3 — στρώματα στην οθόνη.** Το `LayerOnScreen` απέκτησε `rotation` (ακτίνια) και `outline` (ό,τι καλύπτει: οι γωνίες,
γυρισμένες και κομμένες από το wipe με `clipPolygonByConvex2D`). Το `sceneLayersOnScreen(on, aspect)` παίρνει πλέον
aspect. Σε αγύριστο στρώμα το `box` είναι ίδιο με πριν (κομμένο από το wipe)· σε γυρισμένο είναι το **αγύριστο**
τοποθετημένο κουτί, αυτό που επεξεργάζεται η χειρονομία. Hit test γυρισμένου στρώματος = `pointInPolygon` στο outline
(πιάνει ό,τι **φαίνεται**). Οι γραμμές κουμπώματος των **άλλων** στρωμάτων = το AABB του outline (όπως η Figma).

**Κ4 — ζώνες ασφαλείας και αντίθεση.** Ένα γυρισμένο στρώμα κρίνεται με `polygonsOverlap` (outline ↔ ζώνη, **σε px**,
ανοχή `OVERLAP_EPSILON · min(W,H)`). Δεν γράφτηκε δεύτερο SAT. **Φόντο (Ε3)**: γυρισμένο στρώμα είναι φόντο όσο το
γυρισμένο σχήμα κρατά **και τις 4 γωνίες** του καρέ (`pointInPolygon`, ή απόσταση ≤ ε από το σύνορο). Μια
μεγεθυσμένη φωτογραφία γυρισμένη 5° μένει φόντο, ενώ στις 30° αφήνει γωνίες ακάλυπτες και αναφέρεται. Η αντίθεση κειμένου μετρά
**μόνο** τα εικονοστοιχεία με κέντρο μέσα στο γυρισμένο σχήμα (`TextContrastRegion.outline`)· ο `useTextContrastProbe` δεν
άλλαξε.

**Εκτός Κ1–Κ4:** το UI (χειρονομία, κούμπωμα, πεδίο, πλήκτρα, i18n, ένδειξη) έγινε στο δεύτερο commit ⇒ **§3.30 — UI
περιστροφής (Π5–Π7)** παρακάτω.
*(Μετονομασία 2026-12-06: ήταν «Κ5–Κ7», που συγκρουόταν με το «Κ5» = η συνταγή της §3.19/§3.27/§3.31.)*

#### §3.30 — UI περιστροφής (Π5–Π7) (2026-12-06, εγκρίσεις μέσω συντονιστή)

**Π6 — κούμπωμα γωνίας (απόφαση Ε5).** Πολιτική στο νέο `rotation-snap.ts` (`ROTATION_SNAP` · `rotationSnapMode` ·
`snapLayerRotationDeg` · `squareOffset` · `pointerTurnDeg`):
- **χωρίς πλήκτρο** ⇒ μαγνήτης στις 0 / 90 / 180 / 270. Η έλξη μετριέται σε **απόσταση πάνω στο τόξο** (το κατώφλι
  κουμπώματος του UI, σε τετράγωνο χώρο) διά την ακτίνα, όχι σε μοίρες: ένα μεγάλο στρώμα δεν «κολλά». Κοντά στο κέντρο
  η διαίρεση εκρήγνυται, οπότε η ανοχή έχει **όριο 22,5°** (ποτέ πέρα από τη μέση ως τις 45°)·
- **Shift** ⇒ βήματα 15° (Figma · Sketch)·
- **Ctrl/⌘** ⇒ ελεύθερα, και **υπερισχύει** του Shift («καθόλου κούμπωμα» είναι το ισχυρότερο αίτημα).
Το 45° χωρίς πλήκτρο του πρώτου handoff **απορρίφθηκε** υπέρ της Ε5.
Η αριθμητική (πλησιέστερο πολλαπλάσιο εντός ανοχής, αποτέλεσμα στο (−180, 180]) είναι το νέο γενικό `snapAngleDeg`
στο `lib/geometry/angle.ts` (SSoT). Το `AngleUtils.snapAngleToStep` του dxf-viewer κάνει την ίδια ερώτηση πίσω από το
σύνορο του subapp (CHECK 3.62) ⇒ **υποψήφιο για μελλοντική ενοποίηση, δεν αγγίχθηκε**.

**Χειρονομία `rotate` (`frame-edit-session.ts`).** Η γωνία είναι **σχετική με το πάτημα**: αποθηκευμένη γωνία +
πόσο γύρισε ο δείκτης γύρω από το κέντρο **από το πάτημα** (διαφορά δύο `atan2` στον τετράγωνο χώρο). Το πάτημα της
λαβής δεν κάνει ποτέ το στρώμα να πηδήξει. Το `GestureFrame` απέκτησε `rotation` (ακτίνια) και `turnDeg?` (η ένδειξη),
και το `GestureContext` απέκτησε `suspend?` (Ctrl/⌘). Πλήκτρα: `turnLayerEdit(target, stepDeg)` = αποθηκευμένη + βήμα,
με αναδίπλωση στο (−180, 180]. **Μία χειρονομία = ένα βήμα αναίρεσης**, όπως η μετακίνηση και η αλλαγή μεγέθους.

**Π5 — κούμπωμα γυρισμένου κουτιού (`frame-box-edit.ts`).** Ένα γυρισμένο κουτί κουμπώνει με το **AABB** του
(`turnedBoxBounds`, όπως η Figma). Μετακίνηση: το AABB κουμπώνει και το κουτί μετακινείται κατά την ίδια μετατόπιση.
Αλλαγή μεγέθους (`snapTurnedResize`): με σταθερή άγκυρα στην οθόνη και σταθερή γωνία, οι 4 ακμές του AABB είναι
**αφινικές** στην παράμετρο (κλίμακα για γωνία, μήκος πλευράς για πλευρά). Δύο αποτιμήσεις δίνουν την κλίση κάθε ακμής,
και η παράμετρος που βάζει την ακμή πάνω στη γραμμή λύνεται **ακριβώς**, όχι επαναληπτικά. Ακμές που δεν κινούνται δεν
κουμπώνουν. Γωνία 0 ⇒ ο παλιός κώδικας, ίδια bits. **Διόρθωση σφάλματος**: το resize δεν περνούσε το `rotation` στο
`resizeBox`, οπότε ένα γυρισμένο στρώμα άλλαζε μέγεθος σαν αγύριστο.

**Π7 — UI.**
- `SelectionFrame`: ομάδα `TurnedGroup` (κουτί + `rotateDeg`) που κρατά περίγραμμα, 8 λαβές και **στύλο περιστροφής
  πάνω** (τοπικά κλάσματα). Η ένδειξη γωνίας (`TurnReadout`) μένει **αγύριστη** στο κέντρο, ώστε να διαβάζεται πάντα.
- `useFractionalPlacement`: προαιρετικό `rotateDeg` ⇒ `transform: rotate()`. Χωρίς αυτό ⇒ `removeProperty('transform')`,
  δηλαδή καμία αλλαγή για τους 8 υπάρχοντες καταναλωτές.
- Πλήκτρα `[` / `]` ±1°, Shift ±15° (Figma), με το **φυσικό** πλήκτρο (`code` BracketLeft/Right, εφεδρεία `key`), ώστε να
  δουλεύουν σε κάθε διάταξη πληκτρολογίου. Μόνο με επιλογή, και όχι με Ctrl/Alt.
- Η γωνία εμφανίζεται σε hover, επιλογή και inline επεξεργασία (`media.frameEdit.angle` = «{deg}°», στρογγύλευση 0,1).
  Το inline πεδίο κειμένου (`InlineTextEditor`) **γυρίζει** μαζί με το στρώμα.
- `LayerBoxFields`: 5ο πεδίο «Περιστροφή (°)» (`media.frameEdit.panel.box.rotation`), χωρίς min/max. Το commit
  αναδιπλώνει με `normalizeAngleDegSigned` (270 ⇒ −90). Οι οδηγίες (`media.frameEdit.instructions`) αναφέρουν τη λαβή και τα `[ ]`.

**Ζωντανή προεπισκόπηση της χειρονομίας (σφάλμα που βρήκε ο Giorgio: «γυρίζει το πλαίσιο, όχι το κείμενο»).** Το περιεχόμενο
ακολουθεί ζωντανά κάθε χειρονομία στρώματος (μετακίνηση · αλλαγή μεγέθους · περιστροφή), όπως σε Figma και Canva. **Ρίζα**:
το `preview` της χειρονομίας το διάβαζε μόνο το overlay (πλαίσιο, λαβές, οδηγοί), ενώ ο καμβάς ζωγράφιζε το δεσμευμένο
έγγραφο, που αλλάζει μόνο στο pointerup. Ίσχυε από την §3.27 και για μετακίνηση και μέγεθος· στην περιστροφή απλώς φάνηκε.
Λύση: το `useLayerEdits` κρατά ένα παροδικό `draft` (`{ key, patch }`, **έξω** από τον reducer, **ποτέ** βήμα ιστορίας). Το
`useFrameEditGesture` το θέτει σε κάθε κίνηση (`onPreview`) και το καθαρίζει στο τέλος, όπως κι αν τελειώσει η χειρονομία
(pointerup · Esc · pointercancel · χαμένο capture · αποπροσάρτηση). Το καθαρίζει και κάθε αλλαγή επιλογής. Το draft
εφαρμόζεται **μόνο** στο `painted` του Workspace (`usePaintedTimeline` = draft + `withLayerTextHidden`, το ήδη υπάρχον σημείο
«μόνο εικόνα»), με την ίδια ροή `applyLayerEdit` → `withLayerEdits` με το commit, ώστε το άφημα να μην πηδά. Χωρίς draft ⇒
**το ίδιο αντικείμενο**. **Απορρίφθηκε** το `useEditedTimeline`: η έξοδός του είναι η πηγή μεταβάσεων, ήχου, εξαγωγής,
εξωφύλλου, αντίθεσης, υποτίτλων και προελέγχου, οπότε το draft θα διέρρεε παντού και η ανάλυση εικόνας θα ξανάτρεχε σε κάθε
pointermove. Το overlay (hit test · κουμπώματα) διαβάζει ακόμα το `displayTimeline`, ΟΧΙ το painted (test Η7 του ξενιστή).
Το draft περνά από τον **ΙΔΙΟ** δρόμο με το commit (`applyLayerEdit` πάνω στο αποθηκευμένο edit εκείνου του κλειδιού →
`withLayerEdits` πάνω στην **ΠΗΓΗ** με έγγραφο ενός κλειδιού → αντικατάσταση του στρώματος στο display κατά κλειδί), ώστε με
ακατέργαστη θέση στο έγγραφο (Δ5-Β) να μην διπλασιάζονται K7/clamp (tests Α/Β «draft ≡ commit» + μετάλλαξη «patch πάνω στο display»).

#### §3.30 — Δ5-Β: θέση γυρισμένου στρώματος και Κ7 auto-height (2026-12-06, c0, εγκρίσεις μέσω συντονιστή)

**Ρίζα.** Το `clampEdit` έκρινε τη θέση μέσα στο **έγγραφο**, όπου δεν είναι γνωστά ούτε το aspect του καρέ ούτε η γωνία
της **πηγής**. Ένα edit με μόνο `box` σε στρώμα που ήρθε γυρισμένο από την πηγή κρινόταν αγύριστα, και το «κέντρο μέσα
στο καρέ» (Κ1) άφηνε ορατό ένα κομμάτι που μπορούσε να είναι σχεδόν μηδενικό.

**(1) Πού κρίνεται.** Το έγγραφο κρατά πλέον **μόνο** τα όρια μεγέθους (w, h ∈ [`minBoxSide`, 1], fontSize, lineHeight) και
την **ακατέργαστη** θέση. Η θέση κρίνεται στο `editedLayer` του `withLayerEdits`, όπου είναι γνωστά το aspect (`ctx.frame`)
και η γωνία `edit.rotation ?? layer.rotation ?? 0`. **ΕΝΑΣ κανόνας για κάθε γωνία και κάθε kind** (review c3 #1–#3, έγκριση
συντονιστή): η τοποθέτηση τρέχει **μόνο** όταν η **εφαρμοσμένη** γεωμετρία (κουτί μετά το auto height / Κ7 + γωνία) διαφέρει
από τη γεωμετρία της **πηγής** (`sameBox` + ίδια κανονικοποιημένη γωνία). Μια αλλαγή μόνο **στυλ** (π.χ. χρώμα) που αφήνει το
κουτί ίδιο **δεν μετακινεί ποτέ** στρώμα, ακόμη και γυρισμένο που η πηγή το άφησε στην άκρη. Όταν αλλάζει η γεωμετρία, το
`clampPlacedBox` το κινεί **μόνο** αν φαίνεται λιγότερο από όσο πρέπει, και τότε **όσο λιγότερο γίνεται**. Ένα edit μόνο
κειμένου που αλλάζει το ύψος **τοποθετείται** σε κάθε γωνία, γιατί το auto height / Κ7 μπορεί να βγάλει το κουτί από το καρέ
(εύρημα review της 4f για το γυρισμένο· η ίδια κλάση έμενε ανοιχτή στο αγύριστο, review c3 #2).
**Έρευνα:** στο Figma το auto height «μεγαλώνει/μικραίνει το ύψος με το περιεχόμενο» και δεν μετακινεί τον κόμβο
([help](https://help.figma.com/hc/en-us/articles/27378154668951-Adjust-text-dimensions-and-resizing)). Στο Canva, κείμενο που ξεχειλίζει
τη σελίδα μένει εκεί και το τραβά ο χρήστης. Οι μεγάλοι **δεν** κινούν ποτέ με αλλαγή περιεχομένου, αλλά **δεν έχουν** και
αναλλοίωτο ορατότητας. Εμείς έχουμε (`LAYER_EDIT_LIMITS.minBoxSide`: «ώστε να πιάνεται»). Άρα η πλησιέστερη συμπεριφορά: έλεγχος
μόνο σε αλλαγή γεωμετρίας, ελάχιστη κίνηση μόνο όταν σπάει το αναλλοίωτο.
**Λύθηκε από το §3.26** (αρχικά δηλώθηκε εδώ ως ανοιχτό): edit μόνο χρώματος δεν ξαναστήνει γραμμές (`LINE_LAYOUT_FIELDS`) ⇒
κανένα auto height, καμία αλλαγή κουτιού, κανένας έλεγχος θέσης. Επειδή και η ζωντανή
προεπισκόπηση περνά από `applyLayerEdit` → `withLayerEdits`, το draft κόβεται ακριβώς όπως το commit. Κανένας αναγνώστης
προβολής δεν διαβάζει το ακατέργαστο box του εγγράφου (μόνο η συνταγή, που αποθηκεύει και δένει).

**Βήμα χωρίς ορατή αλλαγή (`applyVisibleLayerEdit`).** Ένα edit μπαίνει στην ιστορία μόνο αν αλλάζει το ΕΦΑΡΜΟΣΜΕΝΟ
στρώμα (`appliedLayer`: doc ενός key → `withLayerEdits` → `layerByKey`, ο ΙΔΙΟΣ δρόμος με το draft του `withLayerDraft`).
Αλλιώς μένει το ΙΔΙΟ έγγραφο: γωνία που ο μαγνήτης φέρνει πίσω στο 0, κουτί ήδη κρατημένο στην άκρη που σέρνεται πιο έξω
(το έγγραφο κρατά ακατέργαστη θέση), μετακίνηση που προσγειώνεται στο κουτί της πηγής. Η όψη (`LayerEditView`) διαβάζεται
τη στιγμή του συμβάντος και γράφεται στο commit (`useLayoutEffect`). **Αναλλοίωτο:** σε κάθε συμβάν είναι η πηγή στην οποία
είναι δεμένο το έγγραφο: η εγγραφή της όψης και το rebind του Δ3 (που δεν διαβάζει την όψη) κλείνουν και τα δύο στο ίδιο
commit, συγχρονισμένα, πριν το paint. Η σειρά των effects δεν παίζει ρόλο.
⚠️ **Όριο:** το «ref γραμμένο στο render αντί στο commit» ΔΕΝ ελέγχεται σε jsdom (χωρίς concurrent render). Το test 9 του
`use-editor-recipe` ελέγχει το αναλλοίωτο, όχι αυτή τη διαφορά. Μετρητής κειμένου: ο ίδιος ΚΩΔΙΚΑΣ (`lazyTextMeasure`),
ένα στιγμιότυπο ανά ταυτότητα πηγής για edited/painted/όψη, χωρίς παρατηρήσιμη αλλαγή: ο μόνος καλών (`autoHeightBox`,
`layer-edits.ts`) περνά πάντα ρητή γραμματοσειρά. Γι' αυτό η μετάλλαξη «ref κρατά τον πρώτο μετρητή» είναι ΙΣΟΔΥΝΑΜΗ (επιζεί).
Σύγκριση: το `sameAppliedLayer` κρίνει box/rotation κατ' αξία, τα υπόλοιπα πεδία με `===` ⇒ ένα αντικείμενο-πεδίο που
ξαναφτιάχνεται με ίδιο περιεχόμενο γράφει περιττό βήμα (ασφαλής πλευρά: ποτέ χαμένο βήμα, το πολύ ένα άδειο).

**(2) `clampPlacedBox(box, radians, aspect)`.** Γωνία 0 ⇒ μόνο θέση (`clampUnturnedPosition`, βλ. (3)). Με γωνία κρίνεται ό,τι **φαίνεται**:
το `turnedBoxCorners` κομμένο από το καρέ με `clipPolygonByConvex2D`, και η έκτασή του ανά άξονα με `pointsBounds`. Οι άξονες
δεν είναι ανεξάρτητοι όταν το κουτί είναι γυρισμένο, οπότε το κουτί κινείται **όσο λιγότερο γίνεται πάνω σε ΜΙΑ γραμμή**
(κέντρο κουτιού → κέντρο καρέ, παράμετρος t ∈ [0,1], διχοτόμηση 30 βημάτων). Κουτί που ήδη αρκεί ⇒ το **ίδιο** αντικείμενο.
**Ορισμός του απαιτούμενου** («όσο μπορεί να δείξει κεντραρισμένο»): ανά άξονα, `min(minBoxSide, ορατή έκταση στο t = 1)`.
Το «t = 1 εγγυημένα εντάξει» του σχεδίου **δεν ίσχυε**. Αντιπαράδειγμα: κουτί ύψους `minBoxSide`, γυρισμένο 90° σε 16:9,
φτάνει οριζόντια μόνο `minBoxSide / 1,78` σε **οποιαδήποτε** θέση. Με τον ορισμό αυτόν το t = 1 ικανοποιεί πάντα και η
διχοτόμηση είναι καλά ορισμένη.

**(3) ΜΙΑ σειρά για κάθε γωνία.** box → auto height / Κ7 → `clampPlacedBox` **τελευταίο**, γιατί το auto height αλλάζει
το κουτί και θα μπορούσε να το βγάλει από το καρέ **μετά** την τοποθέτηση. Αγύριστο: το `clampPlacedBox(·, 0)` κόβει **μόνο
τη θέση**, με απαιτούμενο ανά άξονα `min(minBoxSide, πλευρά)` (κοινό `clampUnturnedPosition`, που το χρησιμοποιεί και το
`clampEditedBox`). Για κουτί με πλευρές ≥ `minBoxSide` δίνει τα **ίδια bits** με το `clampEditedBox`. Auto height μικρότερο
από `minBoxSide` (μικρή γραμματοσειρά) **κρατά** το ύψος του: η τοποθέτηση μετακινεί, δεν αλλάζει ποτέ μέγεθος.
**Ίδια bits, ρητά:** μη-κείμενο αγύριστο ⇒ **αμετάβλητο** (χαρακτηρισμός (γ)). Αγύριστο κείμενο ⇒ ίδια bits όταν το τελικό
κουτί είναι εντός ορίων (όλα τα υπάρχοντα tests auto height αμετάβλητα, + test (α)). **Αλλάζει** μόνο με θέση εκτός ορίων, όπου
η παλιά σειρά ήταν **λάθος**. **Αντιπαράδειγμα:** top, y = −0,5, h 0,3 → μία γραμμή (0,025). Η παλιά σειρά έκανε clamp με το
**παλιό** ύψος (y = 0,02 − 0,3 = −0,28) και μετά μίκραινε από πάνω ⇒ κουτί [−0,28, −0,255], **εντελώς αόρατο**. Τώρα κρίνεται
στο **τελικό** ύψος ⇒ y = −0,005, ορατό 0,02.

**(4) Κ7 — auto height σε γυρισμένο κείμενο.** Η άγκυρα του `verticalAlign` μένει σταθερή στον **τοπικό** χώρο: με
`shift` = νέο κέντρο − παλιό, το κέντρο μετακινείται κατά `toFrameDelta(shift) − shift`, όπως στο `anchoredBox`. Με
στοίχιση top μένουν σταθερές **και οι δύο** πάνω γωνίες του γυρισμένου κουτιού· τα middle και bottom σέβονται τη στοίχισή
τους. Γωνία 0 ⇒ επιστρέφει πριν από όλα αυτά, με τις ίδιες εκφράσεις ⇒ ίδια bits.
**Figma (συμπέρασμα από το API, ΟΧΙ δηλωμένη συμπεριφορά του editor):** η περιστροφή ενός κόμβου είναι «with respect to the
top-left of the object» (developers.figma.com/docs/plugins/api/properties/nodes-rotation/). Το `textAutoResize: 'HEIGHT'`
κρατά σταθερό το πλάτος και προσαρμόζει το ύψος στο περιεχόμενο (developers.figma.com/docs/plugins/api/properties/TextNode-textautoresize/).
Άρα το ύψος μεγαλώνει από την τοπική πάνω-αριστερή γωνία, δηλαδή η πάνω ακμή μένει σταθερή στον τοπικό χώρο. *Διόρθωση
πηγών του σχεδίου:* το `transformOrigin` αφορά τους **3D** μετασχηματισμούς (beta, προεπιλογή 50%), όχι τη 2D περιστροφή.
Το άρθρο βοήθειας 27378154668951 δεν γράφει «Auto height». **Σημείωση:** αναφορά σφάλματος της Figma, όπου κείμενο γυρισμένο
90° χάνει το Fill/Hug (forum.figma.com, «text rotated 90 degrees no longer respects fill or hug dimensions»). Δείχνει ότι
και εκεί η αυτόματη διάσταση με περιστροφή είναι εύθραυστη. Εδώ το Κ7 το φυλάει test.

**Tests** (`layer-edits.test.ts`, 25/25): (β) σάρωση 15..345° ανά 15° × 8 θέσεις έξω (πλευρές + γωνίες) × 16:9 και 9:16.
Ελέγχει ότι ισχύει η μονοτονία σε 101 σημεία της γραμμής (**ίσχυε παντού**), ότι η ορατή έκταση ≥ απαιτούμενο και ότι το
t − 10⁻⁶ **δεν** αρκεί (ελάχιστη μετακίνηση). Επίσης: το αντιπαράδειγμα 90°/16:9 · ίδιο αντικείμενο όταν αρκεί · (γ)
αγύριστα, όπου το εφαρμοσμένο χρονολόγιο έχει τα ίδια bits με το `clampEditedBox` · γυρισμένη πηγή με edit μόνο box ⇒
κρίνεται γυρισμένα · Κ7 με τις δύο πάνω γωνίες σταθερές **και** το x να αλλάζει. Τα tests του εγγράφου (θέση) άλλαξαν
προσδοκία: το έγγραφο κρατά την ακατέργαστη θέση και ο περιορισμός ελέγχεται στο εφαρμοσμένο χρονολόγιο. Μεταλλάξεις 3/3
σκοτώθηκαν: clamp χωρίς τη γωνία της πηγής · Κ7 χωρίς `toFrameDelta` · Β χωρίς κόψιμο από το καρέ.

**Κέρσορες λαβών που γυρίζουν με το στρώμα + γωνία στο live region (4g).** Οι εγγενείς κέρσορες αλλαγής μεγέθους είναι
τέσσερις άξονες· σε στρώμα γυρισμένο 30° η «πάνω» λαβή σέρνεται υπό 30° και κανένας δεν το λέει. Το ΕΝΑ SSoT
`resizeCursorFor(handle, { rotationRad = 0 } = {})` (`lib/cursor/resize-cursor.ts` <!-- 4i-K1 --> — από την 4i Κ1· ως τότε ζούσε στο `hooks/useResizable.ts`, όπου κανείς από τον κόσμο του hook δεν το καλούσε): σε 0 rad η **ίδια** λέξη-κλειδί με πριν (Δ2), από τον **ΕΝΑ** ορισμό «γωνία → εγγενής»
(`nativeResizeCursorAt(COMPASS_HANDLE_DEG[handle])`, όχι δεύτερος πίνακας από τα γράμματα)· η λέξη της λαβής (`CompassHandle` = `CompassCorner | CompassEdge`), οι μοίρες της (`COMPASS_HANDLE_DEG`) και η ερώτηση «ποια πλευρά πιάνει;» (`compassHandleSign`, x δεξιά · y κάτω· overload: γωνία ⇒ και τα δύο πρόσημα ≠ 0 **από τον τύπο** · `isCompassCorner`) ζουν στο `lib/geometry/compass-handle.ts` — καθαρή γεωμετρία χωρίς DOM, όπου τη ρωτούν κέρσορας, dxf, listings και video· το `resize-cursor` τα **εισάγει**, χωρίς re-export, και τα `ResizeEdge` · `RectHandle` · `FootprintHandle` · `BoxHandle` είναι aliases (φρουρός: module `compass-handle` στο `.ssot-registry.json`)·
αλλιώς `resizeCursorAt` (ίδιο αρχείο) = διπλό βέλος σε **ΣΥΝΕΧΗ** γωνία (όπως το tldraw), **PNG** μέσω του
ενός ρασταροποιητή `raster-cursor` (ADR-549 Φ8: ο Chrome απορρίπτει SVG data-URL), με τον πλησιέστερο εγγενή ΠΑΝΤΑ στο τέλος
της τιμής ως εφεδρεία, **κανονικοποιημένο** και σε αρνητική γωνία (το Excalidraw, `resizeTest.ts`, κάνει
`(i + round(a/(π/4))) % 4` ⇒ δείκτης −1). Το δεύτερο όρισμα είναι αντικείμενο: ένα `.map(resizeCursorFor)` θα περνούσε τον
δείκτη ως γωνία. Ο κέρσορας μπαίνει μέσω ref (`hooks/layout/useElementCursor`, `style.setProperty` σε layout effect), ποτέ
inline style (N.3). Για αντικείμενο που φτάνει στην οθόνη μέσω **προβολής** (κατοπτρισμός · στρέβλωση · προοπτική — η όψη του ADR-929 Φ5.3β), όπου «λαβή + περιστροφή» δεν αρκεί: `resizeCursorAlong(direction)` (ίδιο αρχείο) παίρνει την κατεύθυνση της λαβής **στην οθόνη** (x δεξιά, y κάτω, `Vec2`)· ΕΝΑΣ κανόνας, η κβάντιση 1° του ίδιου του `resizeCursorAt` (`axisDeg`): κβαντισμένος άξονας σε πολλαπλάσιο των 45° ⇒ η εγγενής λέξη, αλλιώς `resizeCursorAt` — καμία δεύτερη ανοχή (μια ομογραφία δεν είναι ποτέ ΑΚΡΙΒΩΣ αξονική· με ανοχή 1e-12 η πραγματική όψη θα έπαιρνε πάντα PNG — εύρημα c0i). Το `resizeCursorFor` **δεν** άλλαξε. **Μέτρηση (Δ1):** Chrome, 200 δείγματα (+20 προθέρμανση), canvas 32² + διπλό βέλος + `toDataURL`, dpr 1:
median 0,20 ms · p95 0,40 ms · p99 1,40 ms · μία ακίδα 99,5 ms (μάλλον GC) · ~1,5 KB/εικόνα (σε σελίδα τρίτου, μόνο με τοπικό
JS) ⇒ 8 λαβές × p95 ≈ 3,2 ms/καρέ στη χειρονομία ⇒ **cache ανά άξονα 1° και dpr** (≤ 180 × ~1,5 KB ανά dpr).
**Γνωστό όριο:** η τιμή κλειδώνει στο dpr της ώρας του render· μετακίνηση σε οθόνη άλλου dpr **χωρίς** νέο render κρατά
το παλιό μέγεθος ως την επόμενη απόδοση της λαβής (η εφεδρεία δεν επηρεάζεται). Καταναλωτές:
`SelectionFrame` (λαβές του επεξεργαστή) και, Boy Scout, `CaptureSpotFootprintHandles` (ADR-897): το τοπικό `cursorOf` σε
βήματα 45° έγινε **συνεχής γωνία** (Δ3). Live region (`LayerEditOverlay`, polite): `media.frameEdit.turned` «Περιστροφή
{deg}°» **μόνο** όταν το δεσμευμένο στρώμα είναι γυρισμένο, από το `selected` και ΟΧΙ από την προεπισκόπηση ⇒ ανακοινώνεται
στο τέλος της κίνησης, ποτέ ανά καρέ.

### 3.31 Κ5 — η συνταγή του βίντεο: επεμβάσεις χωριστά από το παραγόμενο χρονολόγιο, δεμένες με την ΠΗΓΗ (Φ1 · καθαρή lib)

**Γιατί.** Τίποτα από όσα αλλάζει ο άνθρωπος στον επεξεργαστή δεν επιβίωνε. Το `ReelStudioOverlay` κάνει unmount στο κλείσιμο, και στο
Reel εταιρείας η αλλαγή γλώσσας/τρόπου αλλάζει το `key`, οπότε γίνεται remount. Το ADR-956 Δ53 υπόσχεται ότι «φυλάσσεται η συνταγή, όχι το βαρύ
αρχείο». Οδηγία Giorgio (2026-12-06): «όπως οι μεγάλοι παίκτες ή καλύτερα, καμία έκπτωση».

**Αποφάσεις Ε1–Ε5 της §3.31 (από την πρακτική των μεγάλων· άσχετες με τα Ε της §3.30).**
- Ε1: αυτόματη αποθήκευση (Figma · Canva · Google Docs · Resolve Live Save), με τοπικό buffer ως το ack (Figma) — Φ4. Το ADR-248 §2.5
  απαγορεύει την αυτόματη αποθήκευση σε επιφάνεια με Αποθήκευση/Ακύρωση. Ο επεξεργαστής δεν έχει τέτοια, και η συνταγή είναι δικό της έγγραφο.
- Ε2: μία συνταγή ανά αναλογία + γλώσσα/τρόπο (Canva Resize «Copy & resize» = ξεχωριστό σχέδιο ανά μορφή). Τα κουτιά είναι κλάσματα του
  καρέ, άρα ένα κουτί του 9:16 είναι λάθος στο 16:9.
- Ε3: μία κοινή συνταγή ανά αγγελία (Figma/Docs). Σε σύγκρουση: `_v` / 409, με επιλογή για τον άνθρωπο.
- Ε4: ιστορικό εκδόσεων ΔΙΚΟ της (Canva έως 1.000 εκδόσεις · Figma checkpoints), όχι `entity_audit_trail` — Φ6.
- Ε5: Plan Mode ανά φάση από τη Γ2, χωρίς orchestrator (τα κοινά αρχεία μοιράζονται με τους dd/94/cc).

**Το εύρημα που όρισε τη Φ1.** Οι builders γράφουν ΘΕΣΕΙΣ, όχι ταυτότητες: `photo-${i + 1}` (`company-video-timeline.ts:173` ·
`listing-video-timeline.ts:123`) · `card-${i}` · `facts-${i}`. Αν αλλάξει η σειρά της γκαλερί, το `photo-3` είναι άλλη φωτογραφία, οπότε μια
επέμβαση δεμένη με το id θα έπεφτε σιωπηλά σε άλλη εικόνα. Το `withLayerEdits` αγνοούσε σιωπηλά τα ορφανά.

**Τι έγινε (Φ1).** Νέος φάκελος `video-composer/recipe/`:
1. `recipe-basis.ts`: η **βάση** μιας επέμβασης είναι ό,τι ΗΤΑΝ η πηγή όταν έγινε. Για τη σκηνή: `img:<URL>` της φωτογραφίας φόντου από τον χάρτη
   `TimelineAssetSources` του ξενιστή (μόνιμο `CompanyPhoto.url` · κανονικό `ListingImage.url`), αλλιώς `id:<sceneId>`. Για το στρώμα:
   `txt:<κείμενο>` / `img:<URL>` / `rect:<fill>`. Κρατάμε την ίδια την πηγή, ΟΧΙ hash: το `lib/hash/fnv1a` δηλώνει ρητά ότι δεν είναι ταυτότητα
   περιεχομένου, και το `sha256` είναι ασύγχρονο. Η σύγκριση είναι ακριβής και το έγγραφο μικρό.
2. `bind-recipe.ts` `bindRecipeEdits`:
   - ίδια βάση στη θέση της ⇒ η επέμβαση μένει·
   - αλλιώς, αν ΜΙΑ σκηνή δείχνει τη βάση ⇒ η επέμβαση **ΑΚΟΛΟΥΘΕΙ** τη φωτογραφία·
   - καμία ή πολλές σκηνές ⇒ **μπαγιάτικη** (`scene-missing` · `scene-ambiguous`)·
   - άλλο κείμενο/εικόνα στο στρώμα ⇒ `source-changed`·
   - δύο επεμβάσεις προς τον ίδιο στόχο ⇒ `conflict`·
   - χωρίς βάση ⇒ `no-basis` (ποτέ εφαρμογή κατά θέση).

   Οι μπαγιάτικες **ΚΡΑΤΙΟΥΝΤΑΙ** με την αρχική τους βάση και ξαναεφαρμόζονται αν επιστρέψει η πηγή. Μόνο ο άνθρωπος τις σβήνει. Εδώ πάμε πάνω
   από τους μεγάλους: κανένας τους δεν ξαναπαράγει το έγγραφο από δεδομένα, άρα κανένας δεν λύνει αυτό το πρόβλημα.
3. `video-recipe.ts`: `VideoRecipe` v1 = `{ schemaVersion, layerEdits, transitions, audio, bases, poster?: { frame } }`. ΕΚΤΟΣ συνταγής μένουν οι ζώνες
   ασφαλείας και η ορατότητα των υποτίτλων στην προεπισκόπηση: είναι βοηθήματα προβολής και δεν αλλάζουν το εξαγόμενο βίντεο, όπως η Figma κρατά τις
   ρυθμίσεις προβολής έξω από το έγγραφο. Το `readVideoRecipe` δίνει `ok` · **`newer`** · `unreadable`. Μια συνταγή `newer` είναι γραμμένη από νεότερο
   κώδικα, άρα δεν αποθηκεύεται ΠΟΤΕ τίποτα από πάνω της (μάθημα Premiere 25.6). Η αλυσίδα μετάβασης ακολουθεί το `user-settings-migrations.ts` και
   μένει κενή όσο υπάρχει μόνο η v1. Το `composeVideoRecipe` συνθέτει την κατάσταση του editor, τις βάσεις του τώρα και τη μεταφορά των μπαγιάτικων.
4. `apply-video-recipe.ts` `applyVideoRecipe`: πρώτα bind και μετά η ΜΙΑ σειρά του editor (`useVideoEditorState`): `withLayerEdits` →
   `withSceneTransitions` → `withTimelineAudio`, **αμετάβλητοι**. Δεν υπάρχει δεύτερος εφαρμοστής. Είναι καθαρή, άρα ο ξενιστής την ξανακαλεί σε κάθε
   νέα πηγή (η αγγελία ξαναχτίζεται όταν έρθει το QR).
5. Ανεκτικοί αναγνώστες (σχήμα `readLayerEdits`: το άγνωστο πεδίο αγνοείται · η κακή τιμή γίνεται προεπιλογή · ποτέ throw):
   - `readTimelineAudio` (`audio/audio-edit.ts`). Η γεωμετρία της λωρίδας θέλει τις διάρκειες, άρα μένει στον κάτοχο· ο αναγνώστης μόνο ταξινομεί.
   - `readSceneTransitionOverrides` (`scene-transition-settings.ts`).
6. SSoT:
   - Το `layer-edits.ts` εισάγει το `isPlainRecord` από το `src/lib/type-guards.ts`, που είναι γράμμα προς γράμμα ίδιο με το ιδιωτικό αντίγραφο
     που διαγράφηκε. Το `isRecord` ΟΧΙ, γιατί δέχεται πίνακες.
   - Το ιδιωτικό `finite` έδωσε τη θέση του στο `isFiniteNumber` (type-guards, ADR-889 §11).
   - Εξαγωγή από τη δημόσια πόρτα (`export * from './recipe'`).

**Εκτός Φ1.**
- Φ2: ✅ βλ. «Φ2» παρακάτω.
- Φ3: server (`video_recipes`, ντετερμινιστικό id, `withAuth` + `withVersionCheck`, κανόνες).
- Φ4: ξενιστές (αυτόματη αποθήκευση + IndexedDB + `SaveStatus`).
- Φ6: ιστορικό εκδόσεων.
- «Φέρε τις αλλαγές από 9:16».

**Tests.**
- `recipe-bind.test.ts` 10/10 (διόρθωση καταμέτρησης 2026-12-06) και `recipe-readers.test.ts` 10/10. Παλινδρόμηση των υπαρχόντων 33/33. Οι μεταλλάξεις κοκκίνισαν και στις 2 περιπτώσεις (επαναφέρθηκαν).
- Μετά το `isFiniteNumber`: `layer-edits.test.ts` 20/20.
- `jscpd:diff` στα 8 αρχεία src: 0 κλώνοι.

#### Φ2 — ο editor ελέγχεται από τον ξενιστή (2026-12-06 · σχέδιο `HANDOFFS/2026-12-06_ADR-957_K5_F2_plan.md`, Δ1–Δ4 ΝΑΙ ed)

**Συμβόλαιο** (React «uncontrolled με αρχική τιμή», όπως το `defaultValue`). `VideoEditorWorkspace` prop `recipe?: { initial: VideoRecipe | null; sources: TimelineAssetSources; onChange(recipe) }`.
Χωρίς `recipe` ο editor δουλεύει όπως πριν το Κ5 (admin preview · harness). Το `initial` διαβάζεται **μόνο στο mount**: άλλη συνταγή (αναλογία · γλώσσα · τρόπος, Ε2) ⇒ ο ξενιστής κάνει remount με `key` (Φ4). Τα `newer` / `unreadable` τα χειρίζεται ο ξενιστής (Φ4: `newer` ⇒ χωρίς `onChange`).

**Τι έγινε.**
1. `components/video-composer/editor/use-editor-recipe.ts` (νέο, ΕΝΑΣ σύνδεσμος συνταγής ↔ editor):
   - `seedEditorRecipe`: bind της αποθηκευμένης συνταγής στην πηγή στο mount και δίνει κάθε κομμάτι στο ΔΙΚΟ του hook. Δεν υπάρχει δεύτερος εφαρμοστής: η αλυσίδα του editor (στρώματα → μεταβάσεις → ήχος) είναι η σειρά του `applyVideoRecipe` (άγκυρα 1).
   - `useRecipeEdits`: οι επεμβάσεις με κλειδί πηγής (στρώματα · μεταβάσεις · μπαγιάτικες) και η λαβή μέσω της οποίας τις ξαναδένει ο rebind.
   - `useEditorRecipe`: **ΕΝΑ** `onChange` ανά βήμα. Η συνταγή συντίθεται από ό,τι είναι settled (το doc αλλάζει μόνο στο commit της χειρονομίας· στον ήχο το `settled` δεν κινείται όσο τρέχει προεπισκόπηση) και αναφέρεται μόνο όταν διαφέρει (`dequal`) από την τελευταία που αναφέρθηκε ή έγινε seed. Το seed δεν αναφέρει τίποτα.
   - **Δ3 — rebind όταν η πηγή ξαναχτίζεται** (η αγγελία ξαναχτίζεται όταν έρθει το QR): πριν το paint (`useLayoutEffect`) ξαναδένονται οι επεμβάσεις **ΚΑΙ κάθε κατάσταση της ιστορίας αναίρεσης** (`rebaseRecipeEdits` · `rebaseEditorHistory`, καθαρά, `recipe/rebase-recipe.ts`). Για το ΕΝΑ render ανάμεσα στο ξαναχτίσιμο και το ξαναδέσιμο δεν συντίθεται συνταγή (`bound !== source`): παλιά κλειδιά με τις βάσεις της νέας πηγής θα ήταν ακριβώς η σιωπηλή μετατόπιση που απαγορεύει το Κ5. Ό,τι χάνεται στην ιστορία γίνεται μπαγιάτικο (`mergeStale`, χωρίς διπλά). Χωρίς `recipe` δεν γίνεται rebind (όπως πριν).
2. **Δ1 — οι μεταβάσεις στη ΜΙΑ ιστορία** (`editor-history.ts` `transitionsStep` · `use-scene-transitions.ts` `initial` · `restore`): το Ctrl+Z αναιρεί και τη μετάβαση (Premiere · CapCut). Πριν, η συνταγή θα φύλαγε αλλαγή που η αναίρεση δεν έπιανε.
3. **Δ2 — «Απόρριψη» μπαγιάτικης**: ενέργεια πάνω στο εύρημα του προελέγχου (`PreflightPanel`), ΕΝΑ αναιρέσιμο βήμα νέου είδους `recipe-stale` (`recipeStaleStep`), χωρίς διάλογο επιβεβαίωσης (Figma: αναιρούνται τα πάντα).
4. Προέλεγχος: νέο είδος `{ kind: 'recipe-stale'; stale }` στο ΕΝΑ `videoPreflight` (input `stale?`) · `preflightIssueView`: ομάδα `recipe`, τελευταία, χωρίς `atSec`. Λέει ΤΙ άλλαξε (μετάβαση · κείμενο σε εισαγωγικά, έως 40 χαρακτήρες · εικόνα · στρώμα) και ΓΙΑΤΙ (ένα κλειδί ανά `StaleReason`). Η βάση διαβάζεται με το `readBasis` του `recipe-basis.ts`, άρα καμία ετικέτα `txt:`/`img:` δεν ξαναγράφεται έξω από τον κάτοχό της.
5. Ήχος: `useAudioEdits(…, initialAudio)` + νέο `settled` (αλλάζει σε `onEdit` / `onCommit` / undo, ΟΧΙ σε `onPreview`). Αλλιώς θα είχαμε μία αποστολή ανά κίνηση.
6. Εξώφυλλο: `usePosterFrame` `initialFrame` (ΜΙΑ `choose` όταν τελειώσει το scoring) + `pickedFrame` (μόνο ό,τι διάλεξε ο άνθρωπος μπαίνει στη συνταγή).
7. Στρώματα: `use-layer-edits.ts` `restore` (αντικατάσταση χωρίς βήμα). Ιστορία: `use-editor-history.ts` `transform` (μετασχηματισμός ΟΛΗΣ της στοίβας για τον rebind).
8. SSoT (`recipe-basis.ts`): οι ετικέτες `img:` · `txt:` · `rect:` · `id:` σε ΕΝΑΝ πίνακα + `readBasis(basis)` → `{ kind, value }`. Οι αποθηκευμένες συμβολοσειρές μένουν ίδιες (⚠️ μορφή αποθήκευσης: μια ετικέτα δεν αλλάζει ποτέ, μόνο προστίθεται). Η `rebase-recipe` εξάγεται από το barrel του `recipe/`.
9. i18n `files-media.json` el/en: `media.preflight.groups.recipe` · `media.preflight.issues.recipeStale.*` · «Απόρριψη».

**Δ4.** Οι ζώνες ασφαλείας και οι υπότιτλοι της προεπισκόπησης μένουν ΕΚΤΟΣ συνταγής (απόφαση Φ1, βοηθήματα προβολής). Το «seed captions/zones» του σχεδίου Κ5 αποσύρθηκε.

**Tests.**
- `use-editor-recipe.test.ts` 8/8 (RTL, η πραγματική αλυσίδα του editor σε jsdom): 1 ισοδυναμία με το `applyVideoRecipe` · 2 ΕΝΑ `onChange` ανά βήμα (κουτί · κομμάτι · σύρσιμο κλιπ με πολλές προεπισκοπήσεις · undo) · 3 στρογγυλή διαδρομή · 4 αντεστραμμένη γκαλερί ⇒ η επέμβαση και η αναίρεση ακολουθούν τη ΦΩΤΟΓΡΑΦΙΑ · 5 μπαγιάτικη: κρατιέται, «Απόρριψη», Ctrl+Z · 6 εξώφυλλο · 7 χωρίς `recipe` = όπως πριν.
- `recipe-rebase.test.ts` 7/7 · `preflight-issue-text.test.ts` 9/9 · `recipe-bind.test.ts` 10/10 (πάνω στο κοινό `galleryReel`).
- Παλινδρόμηση: `use-audio-edits` 6/6 · `use-editor-history` 5/5 · `use-layer-edits` 11/11.
- Μεταλλάξεις (επαναφορά στην ίδια κλήση, `cmp`): (α) αναφορά του ζωντανού `audio` αντί του `settled` ⇒ κόκκινη ΜΟΝΟ η 2 · (β) rebind κατά θέση ⇒ κόκκινες οι 4 και 5 · (γ) σύνθεση χωρίς `stale` ⇒ κόκκινη ΜΟΝΟ η 5.
- `jscpd:diff` στα 22 src αρχεία: 0 κλώνοι.
- Fixtures: το `recipe-bind.test.ts` χτίζει το reel του από το κοινό `galleryReel(photos, layersOf)` (`__tests__/recipe-fixtures.ts`), όχι από δικό του δίδυμο.

**Επόμενα (ξεχωριστά βήματα).** ~~Το χειροκίνητο εξώφυλλο να κρατιέται σε αλλαγή χρονολογίου~~ → βλ. «Το εξώφυλλο κρατά το καρέ» παρακάτω · ~~διάσπαση `VideoEditorWorkspace()`~~ (μετρημένη 2026-12-06: 24 γραμμές, ήδη διασπασμένη· ακυρώθηκε) · Φ3 server · Φ4 ξενιστές · Φ6 ιστορικό.

#### Το εξώφυλλο κρατά το καρέ (2026-12-06 · σχέδιο c0, εγκρίσεις συντονιστή 87: Α–Δ, Δ1–Δ3 ΝΑΙ)

**Γιατί.** Στο `usePosterFrame`, κάθε νέο `picture` (επέμβαση σε στρώμα · μετάβαση · ξαναχτισμένη πηγή) ξανάβγαζε προτάσεις και
**άφηνε** το εξώφυλλο που διάλεξε ο άνθρωπος ⇒ `pickedFrame = null` ⇒ το ΕΝΑ `onChange` έσβηνε το `poster` από τη συνταγή. Μία
αλλαγή γραμματοσειράς έφτανε για να χαθεί το εξώφυλλο. Και ο σκέτος αριθμός καρέ είναι **θέση**: μετά από αναδιάταξη της
γκαλερί δείχνει άλλη φωτογραφία — η σιωπηλή μετατόπιση που απαγορεύει το Κ5.

**Το εύρημα που όρισε τη λύση.** Οι μεταβάσεις είναι κεντραρισμένες στην τομή (§3.21, `timelineSceneSpans`) και οι επεμβάσεις
στρωμάτων δεν αλλάζουν χρονισμό ⇒ **μέσα στην ίδια πηγή ο αριθμός καρέ δεν μετακινείται ποτέ**· μόνο η ξαναχτισμένη πηγή θέλει
επανατοποθέτηση.

**Τι έγινε.**
- **Α — ίδια πηγή** (`hooks/media/usePosterFrame.ts`): οι νέες προτάσεις ΔΕΝ αφήνουν πια το εξώφυλλο του ανθρώπου· η μικρογραφία
  του ξαναζωγραφίζεται από το νέο timeline (η εικόνα μπορεί να άλλαξε), μέσα στα όρια του βίντεο. Μόνο ο άνθρωπος (`choose`) ή ένα
  εξώφυλλο που έγινε μπαγιάτικο (`release`, νέο) το αλλάζουν (YouTube · CapCut). **Η τελευταία αίτηση κερδίζει** (`ticket` +
  `wanted`): απόδοση που επιστρέφει αργά δεν γράφει ποτέ πάνω σε νεότερη επιλογή — και η επαναζωγραφική των προτάσεων ζητά το καρέ
  που θέλει ο άνθρωπος ΤΩΡΑ, όχι αυτό που φαίνεται (ένα ξαναδεμένο εξώφυλλο που ακόμη αποδίδεται δεν προσπερνιέται από το παλιό).
- **Β — ξαναχτισμένη πηγή** (νέο `recipe/bind-poster.ts`): `VideoRecipePoster` = `{ frame, sceneId?, scene?, offsetFrames? }`
  (προσθετικό ⇒ μένει η v1· ο `readPoster` δέχεται την άγκυρα ανεκτικά). `anchorPoster` γράφει τη σκηνή (βάση = η φωτογραφία της)
  και τη θέση μέσα της· `placePoster` τη βρίσκει με τον **ΙΔΙΟ** κανόνα των επεμβάσεων (νέο `recipe/scene-index.ts`:
  `indexTimeline` + `resolveScene`, **μετακινημένα αυτούσια** από το `bind-recipe.ts`) και ξαναβάζει τη θέση (ίδια στρογγυλοποίηση
  και προς τις δύο μεριές ⇒ ακριβής στρογγυλή διαδρομή, περιορισμός μέσα στη σκηνή). Το `bindRecipeEdits` δένει και το εξώφυλλο
  (`RecipeBinding.posterFrame`)· άγνωστη/διπλή φωτογραφία ⇒ μπαγιάτικο `{ kind: 'poster' }` (`scene-missing` · `scene-ambiguous`)·
  εξώφυλλο **χωρίς άγκυρα** ⇒ `no-basis`, **ποτέ** τοποθέτηση κατά θέση. Το `composeVideoRecipe` γράφει το ζωντανό εξώφυλλο, αλλιώς
  κουβαλά το μπαγιάτικο αυτούσιο (όπως τις μπαγιάτικες επεμβάσεις) ⇒ επιστρέφει αν ξαναέρθει η φωτογραφία.
- Νέο `rebaseRecipe(from, to, edits, posterFrame)`: η ΙΔΙΑ στρογγυλή διαδρομή αποθήκευση → άνοιγμα για επεμβάσεις **και** εξώφυλλο.
  Το `rebaseRecipeEdits` μένει (ίδια ταυτότητα αντικειμένου σε ίδια πηγή) και το καλεί. `use-editor-recipe.ts`: input `poster`
  (`pickedFrame` · `choose` · `release`) αντί για `posterFrame`· στον rebind (ίδιο `useLayoutEffect`) το εξώφυλλο μετακινείται ή
  αφήνεται (`applyRebasedPoster`)· η σύνθεση γράφει την άγκυρα (`anchorPoster`). Το seed διαβάζει `binding.posterFrame`.
- **Δ1** — το μπαγιάτικο εξώφυλλο είναι εύρημα `recipe-stale` του προελέγχου με «Απόρριψη» (αναιρέσιμο βήμα, όπως οι άλλες):
  `preflight-issue-text.ts` στόχος `poster` · i18n `media.preflight.issues.recipeStale.targets.poster` (el/en). `mergeStale`:
  ταυτότητα `poster` (ένα εξώφυλλο).
- **Δ2** — εξώφυλλο που βρέθηκε μέσα σε μετάβαση (επειδή μάκρυνε) **μένει**, χωρίς προειδοποίηση: το διάλεξε ο άνθρωπος.
- **Δ3** — η επιλογή εξωφύλλου μένει **εκτός** ιστορίας αναίρεσης (όπως πριν).
- **Γ** — νέο `editor/use-editor-picture-checks.ts` `useEditorPictureChecks`: ζώνες · εξώφυλλο · υπότιτλοι · codec · αντίθεση ·
  γραμματοσειρές · προέλεγχος, **μετακινημένα αυτούσια** από το `useVideoEditorState` (ίδια hooks, ίδιες είσοδοι, ίδια σειρά). Ό,τι
  είναι μόνο ΕΙΚΟΝΑ διαβάζει ακόμη το `picture` (§3.19).
- i18n (μέσω συντονιστή, για την 44): `media.safeZones.layerKinds.mascot` (§3.32).

**Tests.** Νέο `recipe-poster-bind.test.ts` 6/6 (ίδια πηγή · αναδιάταξη ⇒ ακολουθεί · χαμένη ⇒ μπαγιάτικο και επιστροφή · διπλή ⇒
`scene-ambiguous` · χωρίς άγκυρα ⇒ `no-basis` · στρογγυλή διαδρομή μπαγιάτικου). `use-editor-recipe.test.ts`: 6 με άγκυρα + νέα 8
(επέμβαση ⇒ μένει · αναδιάταξη ⇒ ακολουθεί · φωτογραφία φεύγει ⇒ αφήνεται και μένει μπαγιάτικο). Παλινδρόμηση: `recipe-rebase` ·
`recipe-bind` · `recipe-readers` · `video-editor-workspace-host`. Νέο `usePosterFrame-keeps-pick.test.tsx` 2/2 (νέες προτάσεις
κρατούν την επιλογή · `release` · η τελευταία αίτηση κερδίζει· canvas/βαθμολόγηση/απόδοση = όριο). Σύνολο **49/49**. Μεταλλάξεις
(επαναφορά στην ίδια κλήση) **6/6 κόκκινες**: τοποθέτηση κατά θέση · χωρίς άγκυρα κατά θέση · μπαγιάτικο που δεν κουβαλιέται ·
προτάσεις που δεν κρατούν το καρέ · όχι «τελευταία κερδίζει» · rebind που δεν μετακινεί.

---

### 3.32 Στρώμα `mascot` + φόντο `drafting-paper` — η επίπεδη κουκουβάγια του Νέστωρ (2026-12-06, ADR-956 Ε5 · εγκρίσεις μέσω συντονιστή)

**Τι δίνει.** Παρουσιαστή ζωγραφισμένο **με κώδικα**, μέσα στη μηχανή: η επίπεδη κουκουβάγια του σκίτσου (γυαλιά · μαίανδρος ·
κλαδί ελιάς) γίνεται μέλος `TimelineMascotLayer` (`kind: 'mascot'`, `character: 'nestor-owl'`, `palette`, `speech?`) του
`TimelineLayer`. Το φόντο α2 «Χαρτί σχεδίου» γίνεται μέλος `{ kind: 'drafting-paper', tint }` του `TimelineBackground`.
Κανένα asset, καμία φόρτωση, κανένα πακέτο.

**Αρχές.**
1. **Ο ΕΝΑΣ ζωγράφος (Δ20α).** Ο `paintLayer`/`paintBackground` του `render-timeline-frame` διακλαδώνει στους νέους ζωγράφους ⇒
   ίδιο καρέ σε player, προέλεγχο και εξαγωγή. Το `paintLayer` δέχεται πλέον και τον χρόνο σκηνής (`sceneSec`), τον οποίο
   χρειάζεται μόνο η μασκότ.
2. **Η στάση είναι καθαρή συνάρτηση χρόνου** (`mascot/owl-pose.ts`, `owlPoseAt`): χωρίς ρολόι, χωρίς `Math.random`, χωρίς
   κατάσταση ανάμεσα σε καρέ ⇒ κάθε καρέ ζωγραφίζεται μόνο του (μετάβαση σε χρόνο, λωρίδα, εξώφυλλο). Φάση ανά στρώμα από το
   `fnv1a32(layer.id)`, ώστε δύο μασκότ να μη βλεφαρίζουν μαζί.
3. **Κινήσεις**: ανάσα (κλίμακα κορμού γύρω από τα πόδια) · βλεφάρισμα κάθε 3,6″ **πίσω από τα γυαλιά** · ματιά (μόνο η κόρη
   μετακινείται) · μικροκινήσεις κεφαλιού και νεύμα όταν μιλά · χαιρετισμός με τη δεξιά φτερούγα στο πρώτο 1,1″ **του στρώματος**.
   Ο χαιρετισμός ξεκινά και τελειώνει σε ηρεμία· το σκίτσο είχε άλμα ~12° στο τέλος του, που διορθώθηκε με περιβάλλουσα `sin(πu)`.
4. **Ράμφος = ρυθμός κειμένου, ΟΧΙ lip-sync.** Οι λέξεις κάθε `speech` μοιράζονται στο παράθυρό του ανάλογα με το μήκος τους
   (`wordSpans`), με «συλλαβές» ~0,16″. Δεν υπάρχει ακόμη φωνή (ADR-956 Δ27)· όταν υπάρξει, ο χρονισμός της αντικαθιστά τα `wordSpans`.
5. **Χρώμα = ρόλος, όχι τιμή** (`mascot/owl-rig.ts`): `primary` · `secondary` · `primary-shade` (80% του primary) από την παλέτα
   του στρώματος. Γυαλιά, ράμφος, πόδια και ελιά κρατούν δικά τους χρώματα. Ο ίδιος σκελετός φορά οποιαδήποτε παλέτα (ADR-956 Δ42β).
   `NESTOR_MASCOT_PALETTE` = `#1f4fbf` / `#f2b632`, τα χρώματα του σκίτσου (απόφαση Giorgio 2026-12-06).
6. **Χαρτί σχεδίου** (`paint-drafting-paper.ts`): το πλέγμα μετριέται από τη **μικρή** πλευρά του καρέ (1/360) ⇒ ίδια τετράγωνα σε
   9:16 · 16:9 · 1:1. Η απόχρωση μπαίνει με `globalAlpha` πάνω στο χαρτί, που είναι η μορφή καμβά του `color-mix(… , white)` του
   σκίτσου ⇒ δουλεύει κάθε χρώμα CSS.
7. **Συνταγή (§3.31)**: νέα ετικέτα βάσης `mascot:` + χαρακτήρας (`recipe-basis.ts`, **μόνο προσθήκη**· οι υπάρχουσες ετικέτες
   ανέγγιχτες). Η μασκότ αναγνωρίζεται από το **ποια είναι**, όχι από τη στάση ή την παλέτα της.

**Εύρος (μετρημένο πριν).** Από τα 9 αρχεία που διακλαδώνουν ανά `kind`, στη μεταγλώττιση έσπαγαν μόνο 2: το
`render-timeline-frame` (το `else` ζωγράφιζε ορθογώνιο) και το `recipe-basis` (`layer.fill`). Τα άλλα 7 ρωτούν `=== 'text'`/`'image'`
και αφήνουν τα υπόλοιπα να περάσουν. Το όνομα του είδους στις λίστες (`media.safeZones.layerKinds.mascot`, el «Μασκότ» / en
«Mascot») το πρόσθεσε η εργασία του επεξεργαστή στο `files-media.json`.

**Εκτός αυτού του βήματος.** Κανένας παραγωγός (reel · εταιρεία) δεν φτιάχνει ακόμη στρώμα μασκότ. Στον επεξεργαστή η μασκότ
μετακινείται/αλλάζει μέγεθος σαν κουτί (γενική γεωμετρία), χωρίς δικό της πάνελ ιδιοτήτων. Τα μεγέθη των κινήσεων είναι του
σκίτσου (`OWL_MOTION`)· δεν τα έχει δει ακόμη ο Giorgio σε βίντεο.

**Αρχεία.** Νέα: `mascot/owl-rig.ts` · `mascot/owl-pose.ts` · `mascot/paint-mascot-layer.ts` · `paint-drafting-paper.ts`. Αλλαγές:
`timeline-types.ts` · `render-timeline-frame.ts` · `recipe/recipe-basis.ts`. Tests: `__tests__/owl-pose.test.ts` ·
`__tests__/paint-mascot-layer.test.ts`.

**Σελίδα δοκιμής `/test-harness/mascot-owl` (2026-12-06, εγκρίσεις μέσω συντονιστή).** Για να δει ο Giorgio την κουκουβάγια
της ΜΗΧΑΝΗΣ δίπλα στο σκίτσο (artifact α2). Γυμνή σελίδα στο `(bare)/test-harness` (χωρίς κέλυφος, μόνο ο καμβάς στο κάδρο),
φρουρός `isTestHarnessRouteEnabled()` ⇒ **404 στην παραγωγή**. Ζωγραφίζει ΜΟΝΟ μέσω του `renderTimelineFrame` (Δ20α), ποτέ
απευθείας ο ζωγράφος της μασκότ. Μία σκηνή 8″ σε «Χαρτί σχεδίου», η κουκουβάγια λέει αυτούσια τη φράση του α2 («Κάτοψη, τιμές
και φωτογραφίες σε ένα βίντεο.», δεδομένο σύγκρισης, όχι κείμενο UI). Κουμπιά `9:16` · `16:9` · `1:1` (= προφίλ `reel` ·
`long` · `square`, ίδιο timeline), `play`/`pause` και ρυθμιστής χρόνου που σταματά σε οποιοδήποτε καρέ: η στάση είναι καθαρή
συνάρτηση του χρόνου, άρα το καρέ της παύσης είναι αυτό που θα έγραφε η εξαγωγή. Κανένα νέο κλειδί i18n (ορατό τεχνικό κείμενο,
όπως στο `keyframe-measurement`). Αρχεία (νέα, `src/app/(bare)/test-harness/mascot-owl/`): `page.tsx` ·
`MascotOwlHarness.tsx` · `mascot-owl-timeline.ts` · `mascot-owl.module.css` · `mascot-owl-timeline.test.ts`.

**Κοινός σκελετός χαρακτήρων (2026-12-06, ADR-956 Δ42(β) βήμα 1)** <!-- Δ42β-skeleton -->. Τα αρχεία της κουκουβάγιας χωρίστηκαν σε
**σκελετό** και **χαρακτήρα**: `mascot/owl-rig.ts` → `mascot/mascot-rig.ts` (μόνο τύποι `Mascot*`, το `view` μέσα στο
rig) + `mascot/characters/nestor-owl.ts` (σχήματα, `view`, παλέτα) · `mascot/owl-pose.ts` → `mascot/mascot-pose.ts`
(`mascotPoseAt` · `MASCOT_MOTION` · `MascotSpeechCue`· `beak*`→`mouth*`, `wing*`→`limb*`) · νέο
`mascot/mascot-characters.ts` = κλειστό λεξιλόγιο (`MASCOT_CHARACTERS` με `audience`, `CLIENT_MASCOT_CHARACTERS`
παράγεται). `TimelineMascotLayer.character: MascotCharacterId`. Ο ζωγράφος (`resolveMascotInk` · `mascotFitInBox(view, box)`)
διαβάζει το rig **από τη ρίζα**· άγνωστος χαρακτήρας ⇒ δεν ζωγραφίζει τίποτα. Η σημασιολογία της λίστας 1–5 παραπάνω μένει
ίδια· ισχύουν τα νέα ονόματα. **Bit-ίδιο**: φρουρός «παγωμένο σχέδιο» στο `paint-mascot-layer.test.ts` (1.656 κλήσεις
καμβά, fnv1a `1688099842`, μετρημένο πριν και μετά). Tests: `mascot-pose.test.ts` (ήταν `owl-pose.test.ts`) ·
`mascot-characters.test.ts` (νέο).

**Ο εργάτης — πρώτος χαρακτήρας πελάτη (2026-12-07, ADR-956 Δ42(β) 2α)** <!-- 44-worker -->. `mascot/characters/site-worker.ts` (`SITE_WORKER_RIG`): **21 σχήματα + 2 μάτια** του κοινού ζωγράφου, από το εγκεκριμένο φύλλο (Ε-1α Β στρογγυλεμένα · Ε-1β β λιγότερα σχήματα · Ε-1γ χάπι-σκιά · Ε-1δ δ1 χωρίς μαλλιά · Ε-2 ένας τόνος δέρματος). Ρόλοι: φόρμα `primary` · παντελόνι/μανίκια `primary-shade` · κράνος/γείσο `secondary`· δέρμα, μπότες, γάντια, λωρίδα σε δικά τους `fixed`. Ίδιες μονάδες με την κουκουβάγια (`view` 236 × 384)· μάτια `radius: 15`, που κλιμακώνουν μόνα τους μετατοπίσεις και βλέμμα (`MASCOT_EYE_REFERENCE_RADIUS`). Δηλώνει `limbsBehindBody: ['limbLeft']` (το αριστερό χέρι πίσω από τη φόρμα) και `join: 'round'` στον γιακά — οι δύο ιδιότητες του σκελετού του commit Γ. Καμία δική του κίνηση. Στο λεξιλόγιο: `'site-worker': { audience: 'client', rig: SITE_WORKER_RIG }` ⇒ `CLIENT_MASCOT_CHARACTERS` = `['site-worker']` (παράγεται)· ο επιλογέας του Reel τον δείχνει μόνος του. i18n `reelMascot.choices.site-worker` (el «Εργάτης» / en «Site worker»). Harness `/test-harness/mascot-owl`: ο εργάτης **δίπλα** στην κουκουβάγια, για οπτικό έλεγχο των pivots (λαιμός · σόλες · ώμοι) και του χαιρετισμού μέσα στο `view`. Barrel `index.ts` αμετάβλητο: ο εργάτης δεν εξάγεται από το barrel. Tests: jest **11 σουίτες / 170 tests πράσινα** (HEAD `96580fd85a`). Φρουρός κουκουβάγιας **αμετάβλητος 1656 / 1688099842**· φρουρός εργάτη (χαρακτηρισμός, πρώτο εγκεκριμένο τρέξιμο) **1588 κλήσεις / 1795969408**. Μεταλλάξεις: μία συντεταγμένη του `site-worker.ts` (`cx 180→181` στο κεφάλι) ⇒ κόκκινος **μόνο** ο φρουρός του εργάτη, πράσινη η κουκουβάγια· harness χωρίς `OWL_LAYER` ⇒ κόκκινο το «paints the owl in its palette» (3 αναλογίες). jscpd:diff **0 κλώνοι** σε 12 αρχεία.

---

### 3.33 Ο παρουσιαστής στο reel — η διάταξη ΚΡΑΤΑ θέση (2026-12-06, ADR-956 Δ42α · εγκρίσεις μέσω συντονιστή) <!-- Δ42α-presenter -->

**Τι είναι**: ο μηχανισμός που βάζει ένα στρώμα `mascot` (§3.32) σε reel οντότητας (αγγελία · εταιρεία). **Μόνο μηχανισμός +
tests** (ADR-956 Ε1 = γ): κανένας παραγωγικός καλών· το Δ42(α) κρατά την κουκουβάγια έξω από reels πελατών. Ζει στο
`features/video-studio/reel-kit/`, όχι στη μηχανή: η μηχανή ζωγραφίζει ό,τι της δοθεί, η **διάταξη** είναι του reel-kit.

**Η αρχή — όπως οι μεγάλοι**: το «bug» του broadcast και το watermark του YouTube έχουν **σταθερή** γωνία μέσα στο safe area, και
τα γραφικά **κρατούν** τη γωνία ελεύθερη. Άρα **η διάταξη κρατά θέση· ο παρουσιαστής δεν ψάχνει κενό**. (Η πρώτη εκδοχή,
«ψάξε ελεύθερη γωνία ανά σκηνή», **μετρήθηκε** και απορρίφθηκε: στα 16:9/1:1 η περιοχή κειμένου είναι όλο το πλαίσιο, οπότε
η κάρτα κειμένου και η φωτογραφία με σώμα+λεζάντα δεν άφηναν θέση ⇒ κανένας παρουσιαστής· και όπου υπήρχε, πηδούσε από σκηνή σε σκηνή.)

| Κομμάτι | Πού | Τι |
|---|---|---|
| Γωνία | `reel-frame.reelPresenterAnchor(profile)` | τετράγωνο 22% της μικρής πλευράς, **κάτω-δεξιά**, ακουμπά την ακμή της ασφαλούς περιοχής **χωρίς επιπλέον κενό** (title-safe 5% στα 16:9/1:1 · ακμή ζώνης πλατφόρμας στο 9:16) |
| Δέσμευση | `coveredAreasFor(profile, { presenter: true })` → `reelTextRegion` | η γωνία μπαίνει στο **ΙΔΙΟ** μοντέλο ζωνών· η περιοχή κειμένου την αφαιρεί. Χωρίς επιλογή ⇒ ταυτόσημο με πριν |
| Kit | `reelSceneKit(profile, measure, presenter?)` | ο kit κουβαλά τον παρουσιαστή και τη γωνία του |
| Ανά είδος | `REEL_PRESENTER_BY_SCENE_KIND` | intro · photo · textCard = ναι· **figureCard · closing = όχι** («πλήρη γραφικά»). Τον ρωτούν οι ίδιοι οι κατασκευαστές σκηνών |
| Τελικό πέρασμα | `finishReelPresenter(timeline)` | είσοδος (`scale` 0,6″) μόνο στην 1η εμφάνιση, έξοδος (`fade` 0,4″) μόνο στην τελευταία · ιδεμποτικό · δίχτυ «όλα ή τίποτα» |
| Προσαρμογείς | `build*VideoTimeline({ …, presenter? })` | απόν ⇒ βίντεο ταυτόσημο (11 snapshots αμετάβλητα) |

**Μετρημένα** (x y w h, κλάσματα καρέ): 9:16 `.502 .526 .220 .124` — η περιοχή κειμένου μένει **αμετάβλητη**, άρα το κείμενο είναι
bit-προς-bit ίδιο· 16:9 `.826 .730 .124 .220` · 1:1 `.730 .730 .220 .220` — περιοχή κειμένου `y .05–.73` σε όλο το πλάτος
(ύψος .68 αντί .90).

**SSoT της μηχανής που άνοιξε**: `safe-zone-check` εξάγει πλέον το `boxesOverlap` (η ΜΙΑ δοκιμή επικάλυψης κουτιών) και το
`isBackdropLayer` (το ΕΝΑ «είναι φόντο;», με τον κανόνα των γυρισμένων στρωμάτων §3.30 Ε3), μαζί με τον τύπο `FrameSize`. Ίδια
σημασιολογία, καμία αλλαγή στον προέλεγχο· τα ρωτούν ο reel-frame (γωνία) και ο reel-presenter (δίχτυ). Βαθιά εισαγωγή, όχι
από το barrel. Το ίδιο ισχύει για το `rotated-box`.

**Tests**: `reel-kit/__tests__/reel-presenter.test.ts` — πραγματικά reels (αγγελία με κάτοψη + κάρτες στοιχείων · εταιρεία
over-photos/cards/hook-only) × 3 σχήματα: φρουρός «χωρίς παρουσιαστή = ταυτόσημο» · η γωνία υπάρχει και η περιοχή την αφαιρεί ·
σταθερή θέση · κανένα στρώμα πρώτου πλάνου ή ζώνη πάνω του · εξαίρεση ανά είδος · άκρα εισόδου/εξόδου · κανένα `speech` ·
`safeZoneIssues` ίδια · ιδεμποτία · δίχτυ (κείμενο **και** εικόνα). Μεταλλάξεις Μ1–Μ6: 6/6 σκοτώθηκαν.

**Πρώτος παραγωγικός καλών — σκοτεινός (2026-12-07, ADR-956 Δ42β Β5)** <!-- 4k-2a -->: το Reel αγγελίας περνά
`presenter` στο `buildListingVideoTimeline` μέσω `reelPresenterFor` (`reel-kit/reel-mascot.ts`), πίσω από τον διακόπτη
`LISTING_REEL_MASCOT` (✅ ανοιχτός από 2026-12-07 <!-- 44-mascot-open -->, προεπιλογή «Καμία»). Κλειστός διακόπτης ή «Καμία» ⇒ `presenter` απόν ⇒ βίντεο ταυτόσημο (φρουρός:
`useListingReel-mascot.test.tsx` — ο διακόπτης ανοίγει και ξανακλείνει στη μέση της συνεδρίας ⇒ `build === base`). Από το 2α
(`c86df484c1`) το `CLIENT_MASCOT_CHARACTERS` = `['site-worker']` και ο διακόπτης είναι ανοιχτός ⇒ το Α3 παρακάτω ισχύει όταν επιλεγεί χαρακτήρας.

⏳ **Εκκρεμεί** (ADR-956 Δ42α Α3): kind «επικάλυψη παρουσιαστή» στο `video-preflight` (γενίκευση του `forEachIntrusion`), όταν
αποκτήσει παραγωγικό καλούντα.

### 3.34 Κ5 — ρόλος ή περιεχόμενο: η εισαγωγή είναι ΘΕΣΗ του προτύπου (2026-12-07, ADR-956 Δ59 · απόφαση Giorgio Β · εγκρίσεις συντονιστή 87) <!-- c0g-slot-identity -->

**Γιατί.** Ως τώρα η ταυτότητα κάθε σκηνής με φόντο εικόνα ήταν η φωτογραφία της (`img:<url>`, §3.31). Για τις σκηνές
της γκαλερί αυτό είναι το σωστό (αναδιάταξη ⇒ τα edits ακολουθούν τη φωτογραφία). Για την **εισαγωγή** όχι: το εξώφυλλο
αλλάζει (ADR-956 Δ59, «εξώφυλλο ΟΧΙ κλειδωμένο») ⇒ τα edits τίτλου/τιμής γίνονταν stale, και — χειρότερο — η φωτογραφία που
ανέβαινε πρώτη **έφερνε μαζί της** στην εισαγωγή τα edits της σκηνής της (π.χ. μετάβαση, που στην 1η σκηνή αγνοείται).

**Πρακτική.** Canva: τα frames είναι θέσεις εικόνας· «Replace image» αλλάζει ΜΟΝΟ την εικόνα, τα κείμενα ζουν σε δικά τους
πλαίσια και μένουν (canva.com/help/using-frames · /help/brand-templates-best-practices). CapCut: ο δημιουργός σημαδεύει
«replaceable material clips»· αντικαθίσταται ΜΟΝΟ το μέσο, η κοπή, τα εφέ και τα κείμενα του προτύπου μένουν
(capcut.com/help/how-to-set-replaceable-material-clips). ⇒ Η θέση κρατά κείμενα και στυλ· το μέσο είναι αντικαταστάσιμο περιεχόμενο.

**Απόφαση.** Νέο προαιρετικό πεδίο σκηνής `TimelineScene.identity?: SceneIdentity` (`'content' | 'slot'`,
`timeline-types.ts`). Απόν ⇒ `content` = η σημερινή συμπεριφορά, bit-ίδια. Το **ΕΝΑ** σημείο απόφασης, `sceneBasis`
(`recipe/recipe-basis.ts`), δίνει `id:<sceneId>` σε σκηνή `slot` ακόμα κι αν έχει φόντο εικόνα. Κανένα νέο tag στις
αποθηκευμένες συνταγές (`id:` υπάρχει ήδη) ⇒ κανένας αναγνώστης δεν αλλάζει· οι τρεις καταναλωτές (δέσιμο `scene-index`,
σύνθεση `video-recipe`, εξώφυλλο `bind-poster`) ακολουθούν αυτόματα. Το ορίζει ο κατασκευαστής που ξέρει τον ρόλο:
`reel-kit/reel-scenes.ts` → `introScene` (`identity: 'slot'`) ⇒ ισχύει για το Reel αγγελίας **και** εταιρείας (ίδιος
κατασκευαστής). Οι σκηνές φωτογραφιών μένουν `content`. Κλείσιμο/κάρτες: ήδη χρωματικό φόντο ⇒ `id:`, καμία αλλαγή.

**Συνέπειες.** Νέο εξώφυλλο ⇒ τα edits της εισαγωγής ΜΕΝΟΥΝ (μαζί και καρέ εξωφύλλου-poster μέσα στην εισαγωγή). Φωτογραφία
που γίνεται εξώφυλλο ⇒ τα edits της σκηνής της γίνονται stale (κρατιούνται, ξαναμπαίνουν αν επιστρέψει στη γκαλερί)· ποτέ
μέσα στην εισαγωγή. Αλλαγή **κειμένου** της εισαγωγής (π.χ. γλώσσα) ⇒ stale όπως πριν: η βάση στρώσης είναι `txt:` (§3.31).
Ίδια φωτογραφία ως εξώφυλλο **και** στη γκαλερί: πριν, δύο σκηνές με βάση `img:<url>` ⇒ `scene-ambiguous` για τα edits της
σκηνής της γκαλερί όταν μετακινηθεί· τώρα η εισαγωγή είναι `id:intro` ⇒ η φωτογραφία της γκαλερί είναι μοναδική.

⚠️ **ΔΗΛΩΜΕΝΟ ΟΡΙΟ — μετάβαση αποθηκευμένων συνταγών.** Η βάση της εισαγωγής άλλαξε από `img:<url>` σε `id:intro`. Σήμερα
**καμία** συνταγή βίντεο δεν αποθηκεύεται (grep 2026-12-07: `composeVideoRecipe`/`readVideoRecipe` εκτός μηχανής μόνο στο
`use-editor-recipe.ts`· ο μόνος οικοδεσπότης δίνει recipe συνεδρίας `initial: null`, `onChange` no-op· καμία συλλογή
Firestore, localStorage ή API) ⇒ τίποτα να μεταβεί. **Όταν προστεθεί αποθήκευση** (ADR-956 Δ59 (γ)), χρειάζεται
συμβατότητα στο `resolveScene`: σκηνή `slot` + αποθηκευμένη βάση = η βάση περιεχομένου του τρέχοντος φόντου της ⇒ μένει.
Αλλιώς μια συνταγή γραμμένη πριν από την §3.34 θα έβγαζε τα edits της εισαγωγής stale.
⚠️ Όριο: στρώμα **εικόνας** μέσα σε σκηνή `slot` κρατά βάση `img:` (στρώσης) ⇒ αν αλλάξει η εικόνα του, το edit του γίνεται
stale (σωστό· σήμερα η εισαγωγή δεν έχει τέτοιο στρώμα πέρα από το λογότυπο).

**Tests.** `recipe-bind.test.ts` +4 (slot: νέο εξώφυλλο ⇒ μένει · content: stale, φρουρός του σήμερα · φωτογραφία που γίνεται
εξώφυλλο ⇒ stale, όχι στην εισαγωγή · καρέ εξωφύλλου μέσα σε slot μένει) · `listing-reel-photo-rebase.test.ts`: το
«αλλαγή εξωφύλλου ⇒ stale» ΑΝΤΙΣΤΡΑΦΗΚΕ + «φωτογραφία που γίνεται εξώφυλλο» · snapshots αγγελίας/εταιρείας: +`identity`
μόνο στην εισαγωγή. Αποτελέσματα: βλ. changelog.

### 3.35 Πρότυπα Reel: `fontId` και `transitionIn` γράφονται στην ΠΗΓΗ — η μηχανή αγγίζεται ΜΟΝΟ με το `loadVideoFont` (2026-12-07, ADR-956 Δ60 · εγκρίσεις συντονιστή 87) <!-- f1b-reel-templates -->

**Τι άλλαξε στη μηχανή**: ΕΝΑ νέο export, `loadVideoFont(fontId, weights, text = '', signal?) → Promise<TimelineFontReport>` (`video-font-loading.ts`), πάνω στο ιδιωτικό `loadFontRequests` — τον ΕΝΑ δρόμο register → load → report που καλεί και το `loadTimelineFonts`. Ένα αίτημα ανά διακριτό βάρος, διακριτοί χαρακτήρες χωρίς `\n`· ίδιο συμβόλαιο: δεν πετά για γραμματοσειρά (η αναφορά λέει τι απέτυχε), απορρίπτει μόνο στην ακύρωση.

**Γιατί**: ο builder σπάει το κείμενο σε γραμμές **πριν** υπάρξει χρονολόγιο, με μέτρηση καμβά. Το `loadTimelineFonts` θέλει το χρονολόγιο που η μέτρηση πρόκειται να παραγάγει (κύκλος). Χωρίς φόρτωση πρώτα, ο καμβάς μετρά με την εφεδρική γραμματοσειρά και ο αποδότης ζωγραφίζει με άλλη ⇒ υπερχείλιση (Κ-μέτρησης). Απορρίφθηκε ο δεύτερος δρόμος (ψεύτικο χρονολόγιο για να δοθεί στο `loadTimelineFonts`).

**Τι ΔΕΝ άλλαξε**: καμία νέα συνάρτηση μέτρησης. Η μέτρηση ανά ρόλο είναι το **υπάρχον** 4ο όρισμα `fontFamily` του `TimelineTextMeasure` (§3.26), με την οικογένεια που ζητά ο ίδιος ο αποδότης (`resolveLayerFontFamily`) ⇒ μέτρηση και ζωγραφική αποφασίζουν το ίδιο, και σε αποτυχία πέφτουν στην ίδια εφεδρική. Ρόλος χωρίς γραμματοσειρά ⇒ η μέτρηση καλείται όπως πριν (χωρίς 4ο όρισμα).

**Μεταβάσεις**: το πρότυπο γράφει `transitionIn` στην πηγή, σε κάθε σκηνή **εκτός της πρώτης**· `null` ⇒ κανένα κλειδί (κόψιμο, όπως πριν). Ό,τι αλλάζει ο άνθρωπος στον επεξεργαστή μένει override (`withSceneTransitions`, υπάρχουσα προτεραιότητα). **Εύρημα για κάθε μελλοντικό πρότυπο 9:16**: ο έλεγχος ζωνών (§3.12) δειγματοληπτεί και μέσα στη μετάβαση με το `animatedBox` του αποδότη· `slide`/`zoom` (σκηνή) και `slide-up`/`slide-left` (στρώμα) ΜΕΤΑΤΟΠΙΖΟΥΝ κουτιά που ακουμπούν το όριο της περιοχής κειμένου ⇒ ζητήματα ζώνης. `crossfade`/`dip-*`/`wipe` και `fade`/`scale` (0,85→1 γύρω από το κέντρο) μένουν μέσα.

Tests: `video-font-loading.test.ts` (+5) · `reel-kit/__tests__/{reel-templates,reel-template-matrix}.test.ts` · `company/__tests__/useCompanyReel-template.test.tsx`.

## 4. Ευρήματα έρευνας (2026-12-01)

### 4.1 Ο muxer — ✅ ΑΠΟΦΑΣΙΣΤΗΚΕ: Mediabunny (Μ6, Giorgio 2026-12-01)

- Το **`mp4-muxer`** (που χρησιμοποιούμε, MIT κατά τα ευρετήρια πακέτων) είναι **αποσυρμένο**: ο συγγραφέας του γράφει ότι
  δεν θα πάρει νέες δυνατότητες ούτε διορθώσεις και ότι το αντικαθιστά πλήρως το **Mediabunny**.
- Το **Mediabunny** έχει άδεια **MPL-2.0**: ελεύθερο και για κλειστό εμπορικό λογισμικό· μόνο **τροποποιήσεις των δικών του
  αρχείων** που διανέμονται πρέπει να δημοσιεύονται. ⚠️ Η MPL-2.0 **δεν** είναι στη λίστα του N.5 (μόνο MIT/Apache/BSD) ⇒
  **δεν** αποφασίζει ο πράκτορας.
- Επιλογές: **(α)** μένουμε στο `mp4-muxer` (λειτουργεί, χωρίς διορθώσεις) · **(β)** εξαίρεση N.5 για Mediabunny χωρίς ποτέ
  τροποποίηση των αρχείων του · **(γ)** δικός μας muxer (υπάρχει ήδη αναγνώστης κουτιών `mp4-boxes.ts`, αλλά ο γραφέας είναι
  σημαντική δουλειά). Ο κοινός κωδικοποιητής (§3) κρύβει τον muxer πίσω από διεπαφή, άρα η αλλαγή αργότερα είναι τοπική.
- ✅ **Επιλέχθηκε το (β)**. Όροι της εξαίρεσης N.5:
  1. Ισχύει **μόνο** για το πακέτο `mediabunny`, όχι για την MPL-2.0 γενικά.
  2. **Ποτέ** τροποποίηση των αρχείων του (ούτε patch, ούτε fork, ούτε αντιγραφή αρχείων του μέσα στον κώδικά μας).
     Χρειάζεται αλλαγή ⇒ αίτημα στον συγγραφέα ή νέα απόφαση Giorgio.
  3. Εισάγεται **μόνο** από το κοινό στρώμα `src/lib/media/video-encoding/` (πίσω από τη διεπαφή του §3).
  4. Το κείμενο της άδειας και η πηγή του συνοδεύουν τη διανομή (CHECK 3.84, ADR-863).
  - **Αυθεντία των όρων**: η εξαίρεση `mediabunny-mpl` στο `.license-policy.json` (όχι πίνακας σε ADR). ⏳ Η εγγραφή
    μπαίνει **τη στιγμή της εγκατάστασης** του πακέτου, μαζί με τον όρο 5 (απόφαση Giorgio 2026-12-01). Εγγραφή πριν από την εγκατάσταση
    άλλαζε τις εισόδους του CHECK 3.84 για πακέτο που δεν διανέμεται και μπλόκαρε commits άλλων.
  5. Πριν από την εγκατάσταση: έλεγχος άδειας της **έκδοσης** και των εξαρτήσεών της (N.5).
- ⚠️ Η ερμηνεία της MPL-2.0 (υποχρέωση μόνο για τροποποιημένα αρχεία της) είναι από γνώση του πράκτορα· ξαναελέγχεται
  στο κείμενο της άδειας πριν από την εγκατάσταση.

### 4.2 Παραγωγή στον server (Δ38)

- Το **Chromium που φέρνει το Playwright** συχνά **δεν** έχει H.264 (κωδικοποιητές με πατέντες λείπουν από το ανοιχτό
  Chromium). Λύση που αναφέρεται: `channel: 'chrome'` (εγκατεστημένο Google Chrome, που τους έχει). Μία πηγή λέει ότι νεότερες
  εκδόσεις Playwright φέρνουν «Chrome for Testing» με H.264 — **ανεπιβεβαίωτο**.
- Πηγές διαφωνούν για το αν το `VideoEncoder` δουλεύει σε headless Linux· χωρίς κάρτα γραφικών γίνεται **κωδικοποίηση
  λογισμικού** (πιο αργή, λειτουργική).
- ⇒ **Η απάντηση βγαίνει μόνο με μέτρηση**: `VideoEncoder.isConfigSupported(H.264, 1080×1920)` στο **ίδιο** Chrome που θα
  τρέξει στο Netcup. Η δοκιμή γίνεται **μόνο με έγκριση Giorgio**. Εφεδρεία: VP9 (υπάρχει ήδη στο `MP4Exporter`).
- WebCodecs θέλει ασφαλές πλαίσιο (HTTPS ή `localhost`).

### 4.3 Ήχος

- ❓ Δεν ξέρω με βεβαιότητα αν το `AudioEncoder` του Chrome κωδικοποιεί **AAC** σε όλες τις πλατφόρμες (Linux χωρίς οθόνη)·
  το Instagram θέλει H.264 + AAC (ο `inspectMp4` μας ήδη απορρίπτει άλλους). Θέλει έρευνα/μέτρηση μαζί με το §4.2.
- ✅ Σχεδιαστική απάντηση (§3.19): το codec ρωτιέται πριν από τη μίξη· χωρίς AAC ⇒ βίντεο χωρίς ήχο + προειδοποίηση `audio-dropped`. Η μέτρηση μένει.

### 4.4 C2PA (Δ34)

- **c2pa-rs** (ο πυρήνας): **MIT και Apache-2.0** · υπογράφει MP4 (λειτουργία `bmff`). ⚠️ Κάποιες εξαρτήσεις έχουν άλλες
  άδειες — έλεγχος ανά εξάρτηση πριν από την εγκατάσταση.
- **`@contentauth/c2pa-node`** (Node.js, μέσα στο αποθετήριο `c2pa-js`, **MIT**): έτοιμα δυαδικά για Linux x86_64 · θέλει
  Node.js **22+**. Το παλιό πακέτο `c2pa-node` είναι **αποσυρμένο — όχι**. Παράδειγμα υπογραφής **MP4** δεν βρέθηκε (μόνο JPEG) ⇒
  επαλήθευση πριν από την υλοποίηση.
- Υπογραφή = **στον server**, μετά την παραγωγή του MP4 (το κλειδί υπογραφής δεν πάει ποτέ στον browser).
- ❓ Πιστοποιητικό υπογραφής: για να εμφανίζεται ως «έμπιστο» στις πλατφόρμες χρειάζεται πιστοποιητικό από αρχή της λίστας
  εμπιστοσύνης C2PA — **άγνωστο κόστος**, θέλει έρευνα.

### 4.5 Μεγάλα βίντεο 16:9 για το YouTube (ADR-956 Δ39–Δ41) — ✅ ΑΠΟΦΑΣΙΣΤΗΚΕ (Μ9, Giorgio 2026-12-01)

Τα reels είναι ~60–90″· τα μεγάλα βίντεο του YouTube είναι **πολλά λεπτά**. Η ίδια μηχανή (Δ35, Δ20α) πρέπει να τα
βγάζει, αλλά αλλάζουν μεγέθη που ως τώρα δεν μετρούσαν. Ενδεικτικά: 10′ × 30 fps = **18.000 καρέ**, έναντι ~2.700 ενός reel.

| Θέμα | Τι αλλάζει | Κατεύθυνση (🟡 πρόταση, όχι απόφαση) |
|---|---|---|
| **Χρόνος παραγωγής** | Η κωδικοποίηση κρατά πολλαπλάσια ώρα· στον browser ο χρήστης πρέπει να κρατά ανοιχτή την καρτέλα | Τα μεγάλα βίντεο πάνε **κατά κύριο λόγο στην ουρά του server** (Δ38)· ο ντετερμινισμός (§3 κανόνας 2) επιτρέπει **συνέχιση από διακοπή** |
| **Μνήμη** | Το MP4 δεν χωρά να κρατηθεί ολόκληρο στη μνήμη | Ο muxer γράφει **σταδιακά** (σε αρχείο/αποθήκευση), όχι σε έναν πίνακα στη μνήμη. ⚠️ Ότι το Mediabunny το υποστηρίζει είναι από γνώση του πράκτορα· επαληθεύεται |
| **Κεφάλαια** | Το YouTube τα θέλει ως χρονοσφραγίδες στην περιγραφή | Το χρονολόγιο φέρει **σημάδια κεφαλαίων** ⇒ από αυτά βγαίνει αυτόματα η λίστα για την περιγραφή (και προαιρετικά κεφάλαια μέσα στο MP4). ⚠️ Οι κανόνες του YouTube για τα κεφάλαια (πρώτο στο 00:00, ελάχιστος αριθμός και διάρκεια) είναι από γνώση· ξαναελέγχονται |
| **Προεπισκόπηση** | Μετακίνηση σε χρονολόγιο πολλών λεπτών | Ίδιος αποδοτής (Δ20α), πλοήγηση **ανά κεφάλαιο**, προεπισκόπηση σε χαμηλότερη ανάλυση |
| **Ήχος** | Μεγάλη αφήγηση (κλώνος φωνής, Δ27) και μουσική που πρέπει να επαναλαμβάνεται ή να αλλάζει | Η φωνή παράγεται **ανά κεφάλαιο** (λιγότερη δουλειά αν αλλάξει ένα κομμάτι)· μουσική σε βρόχο ή ανά κεφάλαιο, με ducking (Δ37) |
| **Μικρογραφία** | Οριζόντια, ανεβαίνει χωριστά | Από το `video-poster-frame.ts` ή ειδική σκηνή-εξώφυλλο 16:9 |
| **Ποιότητα** | Bitrate ανά ανάλυση/διάρκεια | Από το `media-constants.ts` (Μ3), ανά προφίλ εξόδου (reel · Short · μεγάλο 16:9) |

**Απόφαση Μ9 — ίδια μηχανή, παραγωγή ανά κεφάλαιο:**

1. **Κεφάλαια στο σχήμα του χρονολογίου από την αρχή** (Δ35). Ένα reel = χρονολόγιο με **ένα** κεφάλαιο. Μπαίνει ήδη
   στο Βήμα 1, ώστε να μη χρειαστεί αλλαγή σχήματος σε αποθηκευμένα βίντεο αργότερα.
2. **Τρία προφίλ εξόδου** στο `media-constants.ts` (Μ3): **Reel** και **Short** 1080×1920 · **Μεγάλο** 1920×1080. Από το
   προφίλ βγαίνουν διάσταση, bitrate, fps και μέγιστη διάρκεια — καμία σκληροκωδικοποιημένη τιμή.
3. **Παραγωγή ανά κεφάλαιο με επαναχρησιμοποίηση**: κάθε κεφάλαιο αποδίδεται και κωδικοποιείται χωριστά, με δικό του
   αποτύπωμα δεδομένων (επέκταση ADR-956 Δ32). Αλλαγή σε ένα κεφάλαιο ⇒ ξαναβγαίνει **μόνο** αυτό· στο τέλος ένωση σε ένα
   MP4. Τα κεφάλαια μπορούν να παράγονται παράλληλα. Η φωνή (Δ27) παράγεται και φυλάσσεται ανά κεφάλαιο.
   ⚠️ Η ένωση χωρίς ξανά κωδικοποίηση θέλει keyframe στην αρχή κάθε κεφαλαίου και ίδιες ρυθμίσεις κωδικοποιητή· η ένωση
   με το Mediabunny **επαληθεύεται** πριν από την υλοποίηση.
4. **Πού**: η προεπισκόπηση πάντα στον browser (πλοήγηση ανά κεφάλαιο)· εξαγωγή στον browser μόνο για μικρά (reels ·
   Shorts · έως ~3′)· τα μεγάλα **μόνο** στην ουρά του server (Δ38), με ειδοποίηση. Το MP4 γράφεται σταδιακά στην
   αποθήκευση, όχι ολόκληρο στη μνήμη.
5. **Κεφάλαια YouTube αυτόματα**: από τα σημάδια του χρονολογίου βγαίνει η λίστα χρονοσφραγίδων της περιγραφής, μαζί με
   τη λεζάντα στην προεπισκόπηση (ADR-956 §4.2).
6. **Σειρά**: το Βήμα 1 (reels εταιρείας) μένει ως έχει, χτισμένο με τα 1 και 2. Τα μεγάλα βίντεο υλοποιούνται **μετά** τη
   μέτρηση Μ7 στο Netcup, που δείχνει την ταχύτητα κωδικοποίησης χωρίς κάρτα γραφικών.

## 5. Αποφάσεις

| # | Απόφαση | Κατάσταση |
|---|---|---|
| Μ1 | Αρχιτεκτονική 3 στρωμάτων του §3 (κοινός κωδικοποιητής · μηχανή · οθόνη/server) | ✅ (Giorgio, 2026-12-01) |
| Μ2 | Το `MP4Exporter.ts` ξαναγράφεται **πάνω** στον κοινό κωδικοποιητή (όχι δεύτερος κωδικοποιητής) — ADR-366 + ADR-040 ενημερώνονται στο ίδιο commit | ✅ (Giorgio, 2026-12-01) |
| Μ3 | Bitrate/codec/fps σε `media-constants.ts`, ανίχνευση codec **ανά διάσταση** (όχι σταθερά 1920×1080) | ✅ (Giorgio, 2026-12-01) |
| Μ4 | Ντετερμινιστική απόδοση καρέ (§3 κανόνας 2) | ✅ (Giorgio, 2026-12-01) |
| Μ5 | `wrapTextToLines` + `cubicBezier` ανεβαίνουν σε `src/lib/` | ✅ (Giorgio, 2026-12-01) |
| Μ6 | Muxer = **Mediabunny** (MPL-2.0), με εξαίρεση N.5 υπό τους όρους του §4.1 (ποτέ τροποποίηση των αρχείων του). Αντικαθιστά το αποσυρμένο `mp4-muxer` | ✅ (Giorgio, 2026-12-01) |
| Μ7 | Μέτρηση H.264 + AAC στο Chrome του Netcup πριν από τον σχεδιασμό της ουράς (§4.2–4.3) | ✅ εγκρίθηκε η δοκιμή (Giorgio, 2026-12-01) — εκτελείται όταν στηθεί το περιβάλλον |
| Μ8 | C2PA με `@contentauth/c2pa-node` στον server, αφού επαληθευτεί υπογραφή MP4 και πιστοποιητικό (§4.4) | ✅ (Giorgio, 2026-12-01) |
| Μ9 | **Μεγάλα βίντεο 16:9** (ADR-956 Δ39): ίδια μηχανή · κεφάλαια στο σχήμα από την αρχή · 3 προφίλ εξόδου · παραγωγή και επαναχρησιμοποίηση **ανά κεφάλαιο** · μεγάλα μόνο στον server · αυτόματα κεφάλαια YouTube · υλοποίηση μετά τη Μ7 — §4.5 | ✅ (Giorgio, 2026-12-01) |
| Μ10 | **Εφεδρεία VP9 στην εξαγωγή 3D (ADR-366)** — κρατιέται **όπως σήμερα**: πρώτα H.264, αλλιώς VP9 **μέσα στο ίδιο `.mp4`** (`MP4Exporter.ts:18-21`, `detectSupportedCodec`). Όταν το 3D περάσει στον κοινό κωδικοποιητή (Μ2), η ανίχνευση γίνεται εκεί. Όταν βγαίνει VP9, ο χρήστης βλέπει σημείωση ότι το αρχείο ίσως δεν γίνει δεκτό από Instagram/Facebook και ότι για πλήρη συμβατότητα πρέπει να το φτιάξει σε Chrome/Edge. **Απορρίφθηκαν:** κατάργηση της εφεδρείας (ο χρήστης θα έμενε χωρίς αρχείο) και ξεχωριστό αρχείο `.webm` (τα social δεν το δέχονται, και θα ήταν τρίτος δρόμος για συντήρηση) | ✅ (Giorgio, 2026-12-01) |

## 6. Πηγές έρευνας

- §3.7 (όρια αρχείων): help.autodesk.com/cloudhelp/ENU/Docs-About-ACC/files/Product_Limitations.html · support.google.com/drive/answer/37603 · support.google.com/a/answer/172541 · dev.epicgames.com/documentation/twinmotion/export-settings-for-videos-in-twinmotion
- mp4-muxer → Mediabunny: github.com/Vanilagy/mp4-muxer · github.com/Vanilagy/mediabunny · vanilagy.github.io/mp4-muxer/MIGRATION-GUIDE.html
- Playwright/Chromium codecs: playwright.dev/docs/browsers · groups.google.com/a/chromium.org/g/media-dev/c/WzBq6R0s68Y · github.com/zhushen12580/webtape
- C2PA: docs.rs/crate/c2pa · opensource.contentauthenticity.org/docs/c2pa-node · opensource.contentauthenticity.org/docs/sdk-repos/c2pa-js/
- §3.9 (σημείωση VP9): help.maxon.net/c4d/2026/en-us/Content/html/43084.html · help.graphisoft.com/AC/27/INT/_AC27_Help/070_Documentation/070_Documentation-120.htm · help.autodesk.com/cloudhelp/2014/ENU/Revit/files/GUID-4C146013-B50C-484C-B547-DAC36CDCD392.htm · carbondesignsystem.com/patterns/notification-pattern · atlassian.design/components/section-message · polaris-react.shopify.com/components/feedback-indicators/banner · primer.style/components/banner · support.google.com/youtube/answer/57407 · support.google.com/youtube/answer/1722171 · developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media · support.google.com/drive/answer/2423694 · w3.org/TR/webcodecs-avc-codec-registration · developer.mozilla.org/docs/Web/API/VideoEncoder/isConfigSupported_static. **Ανεπιβεβαίωτα**: καταστάσεις ουράς του DaVinci Resolve · αν το Google Drive δείχνει codec · συμβατότητα VP9-σε-MP4 γενικά. · §3.9 Φ3 Β2: developers.google.com/drive/api/reference/rest/v3/files · developers.google.com/photos/library/reference/rest/v1/mediaItems · cloudinary.com/documentation/image_upload_api_reference · mux.com/docs/api-reference/video/assets/get-asset · developers.google.com/youtube/v3/docs/videos
- §3.11 (ουρά στο έργο · μίσθωση): firebase.googleblog.com/2019/06 (υποσυλλογή vs collection-group) · martinfowler.com/articles/patterns-of-distributed-systems/lease.html · martinfowler.com/articles/patterns-of-distributed-systems/time-bound-lease.html · hackernoon.com/building-distributed-leases-with-consensus-heartbeats-and-fencing-tokens · webdock.io/en/docs/how-guides/programming-guides/handling-worker-crashes-with-heartbeat-based-leases · forum.blackmagicdesign.com/viewtopic.php?p=665266 · community.adobe.com/bug-reports-510/ame-beta-crash-recovery-905074. **Ανεπιβεβαίωτα**: η ακριβής συμπεριφορά της ουράς του Resolve μετά από crash (μόνο φόρουμ) · το φρένο χρονομετρητών κρυφής καρτέλας του Chrome (1/λεπτό) είναι από γνώση του πράκτορα, όχι από πηγή αυτής της έρευνας.

## 7. Changelog

| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-12-07 | **§3.30 — η σειρά CompassHandle ΚΛΕΙΝΕΙ (Φ1–Φ6 + Φ7 κλείσιμο).** Η λέξη «μία από τις 8 λαβές ενός ορθογωνίου» ζει ΜΙΑ φορά (`lib/geometry/compass-handle.ts`)· 5 aliases τομέα: `ResizeEdge` (floating) · `RectHandle` (dxf) · `FootprintHandle` (listings) · `BoxHandle` (video) · `CropHandle` (bim-3d crop region)· «ποια πλευρά πιάνει;» μόνο από το `compassHandleSign`, κέρσορας μόνο από το `resizeCursorFor`. Baseline `compass-handle` = **0**. Grep audit κλεισίματος (όλο το `src/`, εκτός tests): 0 `includes` για πλευρά λαβής εκτός SSoT · 0 literal κέρσορες `*-resize` εκτός `resize-cursor` · οι 5 πίνακες σειράς (`RESIZE_EDGES` · `RECT_HANDLES` · `FOOTPRINT_HANDLES` · `BOX_HANDLES` · `CROP_HANDLES`) είναι τύπου `CompassHandle` και μένουν επίτηδες (η σειρά απόδοσης ανήκει στην επιφάνεια). **Φ7:** σβήνουν τα 4 νεκρά tokens `PANEL_LAYOUT.CURSOR.NS/EW/NESW/NWSE_RESIZE` (`dxf-viewer/config/panel-tokens.ts`· 0 αναγνώστες, στατικοί ή δυναμικοί — grep `[ ]` · spread · `Object.keys` · `PANEL_TOKENS.LAYOUT` · re-export· όχι στο `.deadcode-baseline.json`), που θα ήταν 2η πηγή «λαβή ⇒ κέρσορας». **Απόφαση: ΟΧΙ 2ο pattern φρουρού** για άλλο λεξιλόγιο (π.χ. `tl|tc|…`): το `'tl' | 'tr' | 'bl' | 'br'` το έχει νόμιμα το view-cube (γωνίες κύβου) ⇒ ψευδώς θετικό αμέσως· το τυφλό σημείο μένει δηλωμένο στη description του registry και το καλύπτει το grep audit. Εκτός σειράς (στον Giorgio): ζωντανή ματιά στον κέρσορα του crop region · N.3 inline `style` + ίδιο `aria-label` στις λαβές του crop · 9 ίδια `Vec2` (χωριστή εκστρατεία)· το σχόλιο του `pattern-proofs.js` (παράθυρο scripts). |
| 2026-12-07 | **§3.30 — οι λαβές του crop region του bim-3d ρωτούν τη ΜΙΑ πυξίδα (CompassHandle SSoT Φ6, ADR-366 §C.6.Q6).** 5ο λεξιλόγιο των ίδιων 8 λαβών (`HandleId` `tl|tc|…|br`, αόρατο στον φρουρό `compass-handle` γιατί έχει άλλα γράμματα — βρέθηκε με grep audit) ⇒ `CropHandle` = alias του `CompassHandle`· `compassHandleSign` στο `updateHandleDrag` και στη θέση των λαβών (`crop-handle-geometry.ts`)· κέρσορας από το `resizeCursorFor` μέσω `useElementCursor` (ήταν `cursor-pointer` = χέρι). Baseline αμετάβλητη (ο φάκελος δεν ήταν μέσα· μέτρηση `{}`)· registry: μόνο η description (alias `CropHandle` + δεύτερο τυφλό σημείο: άλλο λεξιλόγιο). Χρυσά + μεταλλάξεις: ADR-366 changelog. |
| 2026-12-07 | **§3.30 — οι λαβές του κουτιού στρώματος ρωτούν τη ΜΙΑ πυξίδα (CompassHandle SSoT Φ5).** `frame-box-edit.ts`: `BoxHandle` = alias του `CompassHandle` (η τελευταία literal ένωση των 8 λαβών)· σβήνουν τα `handleSigns` / `isCornerHandle` (exports χωρίς εξωτερικό καταναλωτή) ⇒ `compassHandleSign` (7 αναγνώσεις) / `isCompassCorner` (5). Ο `BOX_HANDLES` (σειρά) και το barrel μένουν. Baseline `compass-handle` **1 ⇒ 0** (σβήνει το κλειδί `frame-box-edit.ts` · totals 90/115 ⇒ 89/114, μετρημένα από τον πυρήνα `scripts/lib/ssot`)· registry: μόνο η description. Χρυσό Γ1 (8 λαβές × `handlePoint` · `resizeBox`) πράσινο **πριν** από την αλλαγή. Μετρημένα: 5 σουίτες 114/114· μεταλλάξεις MY 27 · MX 35 · MC 29 · MO 2 κόκκινα / 114· MG (ξανά η literal ένωση) ⇒ ο φρουρός μέτρησης αρνείται `{frame-box-edit:1}`· επαναφορά + `cmp`. |
| 2026-12-07 | **§3.30 — οι λαβές του αποτυπώματος ρωτούν τη ΜΙΑ πυξίδα (CompassHandle SSoT Φ4, ADR-897 §3.14).** `FootprintHandle` = alias του `CompassHandle`· ο χειρόγραφος πίνακας `FOOTPRINT_HANDLE_SIGN` σβήνει ⇒ `compassHandleSign` (`resizeFootprintFrom` · `CaptureSpotFootprintHandles`) και `isCompassCorner` αντί για τα δύο χειρόγραφα «γωνία;». Ο πίνακας σειράς `FOOTPRINT_HANDLES` μένει. Registry/baseline `compass-handle` αμετάβλητα (τα listings δεν είχαν literal ένωση· μένει μόνο το `frame-box-edit` ⇒ Φ5). Χρυσά πριν από την αλλαγή + μεταλλάξεις: ADR-897 changelog. |
| 2026-12-07 | **§3.33 — ο πρώτος παραγωγικός καλών του παρουσιαστή ΑΝΟΙΓΕΙ** (ADR-956 Δ42β Β5) <!-- 44-mascot-open -->: `LISTING_REEL_MASCOT` = `true`, προεπιλογή «Καμία» (opt-in, απόφαση Giorgio) ⇒ όποιος δεν επιλέξει παίρνει το ίδιο βίντεο· με «Εργάτης» ισχύει το Α3. Jest (lock 87): **5 σουίτες / 16 tests πράσινα** (`feature-flags` · `useListingReel-mascot` · `useListingReel-late-listing` · `useListingReel-photo-selection` · `reel-mascot`). Μετάλλαξη `true→false` ⇒ κόκκινο **ΜΟΝΟ** η άγκυρα του `feature-flags.test.ts` (1/16), επαναφορά + `cmp` OK. |
| 2026-12-07 | **§3.30 — η ΜΙΑ λαβή πυξίδας: `CompassHandle` → `lib/geometry/compass-handle.ts` (CompassHandle SSoT Φ1).** Η ίδια λέξη («μία από τις 8 λαβές ενός ορθογωνίου») και η ίδια ερώτηση («ποια πλευρά πιάνει;») γράφονταν χωριστά σε 4 περιοχές (cursor/hooks · dxf · listings · video), και η ένωση ζούσε σε αρχείο **κέρσορα**. Νέο `compass-handle.ts`: `CompassCorner` (`ne|se|sw|nw`) · `CompassEdge` (`n|e|s|w`) · `CompassHandle` = η ένωσή τους (διάκριση ως τύπος, όπως tldraw `SelectionCorner`/`SelectionEdge`· σύνολο και γράμματα όπως Excalidraw/CSS) · `COMPASS_HANDLE_DEG` (μετακόμισε από το `resize-cursor`: γεωμετρία, όχι κέρσορας· 0 = πάνω, δεξιόστροφα, όπως Konva) · `compassHandleSign` με overloads (`CompassCorner` ⇒ `CompassCornerSign`, x,y ∈ {−1,1}) · `isCompassCorner`. Το `resize-cursor` εισάγει, χωρίς re-export· οι εισαγωγείς του `CompassHandle` (`useResizable` · `plan-reading-view-edit` · `line-pattern-grip-geometry` · `resize-cursor.test`) άλλαξαν μόνο path· στο `useResizable` και το γράμμα του `has()` έγινε `CompassEdge` (η literal ένωση 4 μελών δεν μένει ούτε στο baseline). Φρουρός `.ssot-registry.json` `compass-handle` (+ proof στο `pattern-proofs.js`): literal ένωση ≥4 μελών πυξίδας σε μία γραμμή, **σε οποιαδήποτε σειρά** (όχι πίνακες σειράς, re-exports ή aliases)· allowlist = το SSoT + δύο ΑΛΛΕΣ λέξεις με τα ίδια γράμματα (`BoxAnchor`: σημείο έδρασης με `center` · `ColumnCornerLabel`: γωνίες διατομής)· baseline = `frame-box-edit` `BoxHandle` (⇒ Φ5) — μόνο μικραίνει. Tests: νέο `compass-handle.test.ts` (8 πρόσημα · 8 μοίρες · άγκυρα μοίρες↔πρόσημα x = sin, y = −cos · overload γωνίας · `isCompassCorner` ⇔ και οι δύο άξονες). Συμπεριφορά: καμία αλλαγή. |
| 2026-12-07 | **§3.30 — `resizeCursorAlong`: κέρσορας από κατεύθυνση στην οθόνη (4m, για ADR-929 Φ5.3β).** Νέο στο `lib/cursor/resize-cursor.ts`, δίπλα στο `resizeCursorFor` (που δεν άλλαξε ⇒ καμία αλλαγή σε SelectionFrame · CaptureSpot · LinePattern): γωνία πυξίδας `atan2(x, −y)`· κβαντισμένος άξονας (`axisDeg`, 1° — η κβάντιση του `resizeCursorAt`, όχι δεύτερη ανοχή) σε πολλαπλάσιο 45° ⇒ `nativeResizeCursorAt` (ίδια λέξη με το `resizeCursorFor` σε 0 rad), αλλιώς `resizeCursorAt`· «σχεδόν αξονικό» από ομογραφία (απόκλιση 1e-6) ⇒ εγγενής, όχι PNG (εύρημα c0i). Τύπος εισόδου = ο υπάρχων `Vec2` (`lib/geometry/zoom-pan-math`), όχι τρίτο ίδιο interface. Πρώτος καλών: οι λαβές της όψης του PlanReading. Tests στο `resize-cursor.test.ts` (6 εγγενείς · σχεδόν αξονικό ⇒ εγγενής · PNG στις 50°). |
| 2026-12-07 | **§3.32 — ο εργάτης, πρώτος χαρακτήρας πελάτη (ADR-956 Δ42β 2α).** `characters/site-worker.ts` + 1 εγγραφή στο λεξιλόγιο· δηλώνει `limbsBehindBody` και `join` του σκελετού (commit Γ). Φρουρός κουκουβάγιας αμετάβλητος · νέος φρουρός εργάτη (χαρακτηρισμός, δηλωμένος). Tests: jest **11 σουίτες / 170 tests πράσινα** (HEAD `96580fd85a`). Φρουρός κουκουβάγιας **αμετάβλητος 1656 / 1688099842**· φρουρός εργάτη (χαρακτηρισμός, πρώτο εγκεκριμένο τρέξιμο) **1588 κλήσεις / 1795969408**. Μεταλλάξεις: μία συντεταγμένη του `site-worker.ts` (`cx 180→181` στο κεφάλι) ⇒ κόκκινος **μόνο** ο φρουρός του εργάτη, πράσινη η κουκουβάγια· harness χωρίς `OWL_LAYER` ⇒ κόκκινο το «paints the owl in its palette» (3 αναλογίες). jscpd:diff **0 κλώνοι** σε 12 αρχεία. |
| 2026-12-07 | **§3.35 — πρότυπα Reel (ADR-956 Φ1-Β): `loadVideoFont`** (ένα αίτημα ανά βάρος, πάνω στο `loadFontRequests` του `loadTimelineFonts`) + γραμμή στο `index.ts`. Ο builder μετρά ανά ρόλο με το υπάρχον 4ο όρισμα του `TimelineTextMeasure` + `resolveLayerFontFamily`· `transitionIn` στην πηγή εκτός 1ης σκηνής. Εύρημα: μεταβάσεις/κινήσεις που μετατοπίζουν κουτί παραβιάζουν τις ζώνες του 9:16. |
| 2026-12-07 | **§3.33 — πρώτος παραγωγικός καλών του παρουσιαστή, πίσω από κλειστό διακόπτη** (ADR-956 Δ42β Β5, 2α′). Το Reel αγγελίας (`useListingReel`) περνά `presenter = reelPresenterFor(επιλογή, LISTING_REEL_MASCOT)`· κλειστός ⇒ βίντεο ταυτόσημο (ίδιο αντικείμενο). Το barrel εξάγει `CLIENT_MASCOT_CHARACTERS` + `ClientMascotCharacterId`. Tests: jest 6 σουίτες 21/21 (ΠΡΙΝ: `useListingReel-mascot` κόκκινο 2/2 — έλειπε το API) · Μ1 βραχυκύκλωση χωρίς παρουσιαστή · Μ2 `reelPresenterFor` αγνοεί τον διακόπτη · Μ3 επιλογές από `MASCOT_CHARACTER_IDS` ⇒ 3/3 σκοτώθηκαν · jscpd 0. |
| 2026-12-07 | **§3.32 — δύο ιδιότητες του σκελετού ως ΔΕΔΟΜΕΝΑ (Δ42β 2α, commit Γ, πριν τον εργάτη· Spine/Rive: η σειρά σχεδίασης ανήκει στον σκελετό, όχι στον ζωγράφο).** Στο `mascot/mascot-rig.ts`: `MascotLimb = 'limbLeft' | 'limbRight'` (η ΜΙΑ δήλωση των ονομάτων των άκρων, που τη χρησιμοποιούν το πεδίο και ο ζωγράφος) · `MascotRig.limbsBehindBody?: readonly MascotLimb[]` (ποια άκρα ζωγραφίζονται ΠΙΣΩ από τον κορμό) και `MascotStroke.join?: 'miter' | 'round' | 'bevel'` (το `lineJoin` του καμβά). Και τα δύο προαιρετικά· λείπει ⇒ σημερινή συμπεριφορά. Στο `paint-mascot-layer.ts`: βοηθός `paintLimb` (πίνακες `LIMBS` · `LIMB_ANGLE`, με `satisfies Record<MascotLimb, keyof MascotPose>`): πρώτα τα άκρα του `limbsBehindBody` (αριστερό → δεξί), μετά ο κορμός, μετά τα υπόλοιπα· χωρίς το πεδίο ⇒ ακριβώς η ίδια σειρά κλήσεων. Στο `paintShape`: `ctx.lineJoin = shape.stroke.join ?? 'miter'` μέσα στο `save`/`restore` του σχήματος ⇒ καμία διαρροή προς τα έξω ή προς τα μέσα. Κουκουβάγια bit-ίδια: φρουρός 1656 / 1688099842 αμετάβλητος. ⚠️ **Το `lineJoin` είναι αόρατο στον φρουρό** (ο καταγραφέας του γράφει μόνο `fillStyle` και κλήσεις) ⇒ αποδεικνύεται από το **Τ-J**. Νέα: `__tests__/mascot-painter-fixtures.ts` (`painterWithRig`, ο ΕΝΑΣ βοηθός doMock· το `painterWithEyes` του `paint-mascot-layer.test.ts` τον καλεί αντί για δικό του δίδυμο) · `__tests__/mascot-skeleton-order-join.test.ts` (Τ-Σ σειρά · Τ-J ένωση, με δικό του καταγραφέα που ξεκινά από μη προεπιλεγμένο `lineJoin`). Tests: 4 σουίτες (`paint-mascot-layer` · `mascot-skeleton-order-join` · `mascot-pose` · `mascot-owl-timeline`) 33/33. Μεταλλάξεις: (α) ο ζωγράφος αγνοεί το `limbsBehindBody` ⇒ κόκκινο μόνο το Τ-Σ «[limbLeft]», φρουρός πράσινος · (β) χωρίς ανάθεση `lineJoin` ⇒ κόκκινο μόνο το Τ-J «λείπει ⇒ miter» (το «round» μένει πράσινο, γιατί ο καταγραφέας ξεκινά από round). jscpd:diff 0 στα 5 αρχεία. Barrel αμετάβλητο. |
| 2026-12-07 | **§3.32 — το μάτι σε μονάδες του ίδιου του ματιού (Δ42β, πριν τον εργάτη· Live2D/Rive: κανονικοποιημένες παράμετροι).** `MASCOT_EYE_REFERENCE_RADIUS = 24` στο `mascot/mascot-rig.ts` (το μάτι της κουκουβάγιας)· στο `paint-mascot-layer.ts` οι 4 μετατοπίσεις κόρης/λάμψης και οι 2 ακτίνες σε ΕΝΑΝ πίνακα `EYE_GEOMETRY`, και το `paintEye` κλιμακώνει μετατοπίσεις + βλέμμα με `s = radius / 24` ⇒ μικρότερο μάτι κοιτάζει αναλογικά, όχι 1,6× πιο έντονα. Το `mascot-pose.ts` αλλάζει μόνο σε σχόλια (`gazeX` = μονάδες ματιού αναφοράς). Κουκουβάγια bit-ίδια: `s = 24/24 = 1` ακριβώς και ίδια σειρά πράξεων `(x + dx·s) + gaze·s` ⇒ φρουρός 1656 / 1688099842 αμετάβλητος. Νέο test: μάτι r12 ⇒ μετατοπίσεις ακριβώς ½· μετάλλαξη «χωρίς ·s» ⇒ κόκκινο μόνο το νέο test (ο φρουρός πράσινος). Tests: 3 σουίτες 29/29 · jscpd:diff 0. Barrel αμετάβλητο. |
| 2026-12-06 | **§3.30 — ο κέρσορας λαβής μετακόμισε στο `lib/cursor` (4i Κ1).** `resizeCursorFor` + `ResizeCursorOptions`: `hooks/useResizable.ts` → `lib/cursor/resize-cursor.ts`, ίδιο σώμα, χωρίς re-export. `SelectionFrame` · `CaptureSpotFootprintHandles` αλλάζουν μόνο import. Τα 3 tests του κέρσορα από το `useResizable-geometry.test.ts` στο `resize-cursor.test.ts` (ο γυρισμένος έλεγχος πλέον ισχυρίζεται και τη γωνία του μελανιού = λαβή + περιστροφή). 64/64 πριν = μετά · μεταλλάξεις 3/3. |
| 2026-12-07 | **§3.32 — οι βοηθοί γεωμετρίας της μασκότ σε ΕΝΑ σημείο (Κ1, πριν τον εργάτη του Δ42β 2α).** `mascotPath` · `mascotCircle` στο `mascot/mascot-rig.ts` (καθαρές συναρτήσεις)· το `characters/nestor-owl.ts` τους εισάγει αντί για τοπικά `path`/`circle`, ώστε ο δεύτερος χαρακτήρας να μην τους αντιγράψει (CHECK 3.28). Καμία αλλαγή συμπεριφοράς: φρουρός κουκουβάγιας 1656 / 1688099842 αμετάβλητος · `index.ts` αμετάβλητο · jscpd:diff 0. |
| 2026-12-07 | **§3.34 Κ5 — η εισαγωγή είναι ΘΕΣΗ (ADR-956 Δ59, Giorgio Β, c0g).** `TimelineScene.identity?: 'content' | 'slot'` · `sceneBasis` ⇒ `id:<sceneId>` για `slot` (κανένα νέο tag) · `introScene` = `slot` (αγγελία + εταιρεία). Νέο εξώφυλλο ⇒ τα edits τίτλου/τιμής μένουν· η φωτογραφία που γίνεται εξώφυλλο δεν φέρνει τα edits της στην εισαγωγή. Barrel αμετάβλητο. Tests: 7 σουίτες 215/215 (recipe-bind +4 · listing-reel-photo-rebase αντιστροφή +1) · 11 snapshots: μόνο +`identity` στην εισαγωγή (16 γραμμές) · μεταλλάξεις Μ1/Μ2 κόκκινες (5 · 10) · jscpd:diff 0. |
| 2026-12-06 | **§3.26 — νέα γραμματοσειρά βίντεο `'noto-serif'` (πρότυπα Reel Φ1-Α, ADR-805 §11).** Noto Serif 2.015, 6 υποσύνολα WOFF2 αναλλοίωτα, wght 100–900, scripts latin/greek/cyrillic (ελληνικά επιβεβαιωμένα από τον `cmap`)· εύρη = τομή του εύρους της Google με τον `cmap`. Εμφανίζεται αμέσως στον επιλογέα γραμματοσειράς (`TextStyleFields`). Μουσική (Satie/Debussy) σε ΣΤΟΠ: ο Media Foundation δεν αποκωδικοποιεί Ogg. |
| 2026-12-06 | **§3.32 — κοινός σκελετός χαρακτήρων (ADR-956 Δ42β βήμα 1).** `mascot-rig` (τύποι) + `characters/nestor-owl` (δεδομένα) · `mascot-pose` · `mascot-characters` (ρίζα με `audience`, `CLIENT_MASCOT_CHARACTERS` παράγεται) · `character: MascotCharacterId` · ζωγράφος από τη ρίζα, άγνωστος ⇒ τίποτα. Συμπεριφορά bit-ίδια (φρουρός fnv1a). Barrel: μόνο νέα διαδρομή της παλέτας. |
| 2026-12-06 | **§3.33 — ο παρουσιαστής στο reel: η διάταξη κρατά θέση** (ADR-956 Δ42α). Σταθερή γωνία κάτω-δεξιά ανά προφίλ (`reelPresenterAnchor`) μέσα στο `coveredAreasFor`· η περιοχή κειμένου την αφαιρεί μόνο με ενεργό παρουσιαστή· εξαίρεση ανά είδος σκηνής (κάρτα σχεδίου, κλείσιμο)· `finishReelPresenter`· `presenter?` στους δύο προσαρμογείς (απόν ⇒ ταυτόσημο). `safe-zone-check` εξάγει `boxesOverlap` · `isBackdropLayer` · `FrameSize` (ίδια σημασιολογία) — σβήστηκαν τα δίδυμα. jest 202/202 · 11 snapshots αμετάβλητα · Μ1–Μ6 6/6 · jscpd 0. |
| 2026-12-06 | **§3.30 — κέρσορες λαβών που γυρίζουν με το στρώμα + γωνία στο live region (4g).** Νέα: `lib/cursor/resize-cursor.ts` (`CompassHandle` · `COMPASS_HANDLE_DEG` · `nativeResizeCursorAt` κανονικοποιημένο · `resizeCursorAt` PNG συνεχούς γωνίας, cache ανά άξονα 1° και dpr) · `hooks/layout/useElementCursor.ts`. `resizeCursorFor(edge, { rotationRad })` (0 ⇒ ίδιες τιμές, μέσω `nativeResizeCursorAt` — ένας ορισμός) · γνωστό όριο: cache στο dpr του render · `ResizeEdge = CompassHandle`. `SelectionFrame`: το `HANDLE_CURSOR` σβήστηκε. Boy Scout `CaptureSpotFootprintHandles`: `cursorOf`/`RESIZE_CURSOR` → SSoT, από βήματα 45° σε συνεχή γωνία. `LayerEditOverlay`: `media.frameEdit.turned` (el/en) μόνο όταν το στρώμα είναι γυρισμένο, στο τέλος της κίνησης. Μέτρηση Δ1 και πηγές (tldraw · Excalidraw): βλ. §3.30. |
| 2026-12-06 | **§3.26 — auto height μόνο όταν αλλάζουν οι γραμμές (c0d).** `relaysLines` + `LINE_LAYOUT_FIELDS` · ένας βοηθός `sameFieldValues` (εξήχθη από το `sameAppliedLayer`) · χρώμα/στοίχιση/μετακίνηση/γωνία κρατούν το κουτί της πηγής · μέγεθος (w ή h) ή πεδίο διάταξης με άλλη τιμή ⇒ auto height. Tests Τ1–Τ5 + verticalAlign με 3 γραμμές· μεταλλάξεις Μ1–Μ4. |
| 2026-12-06 | **§3.30 — βήμα χωρίς ορατή αλλαγή (c0c).** `applyVisibleLayerEdit` + `appliedLayer` (ΕΝΑΣ δρόμος με το draft· Boy Scout `withLayerDraft`) · όψη γραμμένη στο commit, κρίση απέναντι στη δεμένη πηγή (Δ3, χωρίς καλωδίωση του `bound`) · `lazyTextMeasure` ένας ανά πηγή (χωρίς αλλαγή συμπεριφοράς) · `layerByKey` από `layer-edits` (η γέφυρα στο `layer-properties` σβήστηκε). |
| 2026-12-06 | **§3.30 — Δ5-Β: θέση γυρισμένου στρώματος + Κ7 auto-height (c0).** Το έγγραφο κρατά μόνο όρια μεγέθους και ακατέργαστη θέση. Η θέση κρίνεται στο `withLayerEdits` (`editedLayer`) με νέο `clampPlacedBox`: ό,τι **φαίνεται** (γυρισμένο σχήμα ∩ καρέ, `clipPolygonByConvex2D`) ≥ `min(minBoxSide, ορατή έκταση κεντραρισμένο)` ανά άξονα, με ελάχιστη μετακίνηση προς το κέντρο του καρέ (διχοτόμηση 30 βημάτων). Γωνία = `edit.rotation ?? layer.rotation ?? 0`, άρα κρίνεται και η γυρισμένη πηγή. Κ7: η άγκυρα του `verticalAlign` σε τοπικό χώρο (`toFrameDelta`, συμπέρασμα από το Figma API). Το `clampTurnedBox` (Κ1, «κέντρο μέσα») διαγράφηκε. **ΕΝΑΣ κανόνας για κάθε γωνία/kind** (review c3 #1–#4): μία σειρά box → auto height/Κ7 → τοποθέτηση, που τρέχει **μόνο** όταν αλλάζει η εφαρμοσμένη γεωμετρία έναντι της πηγής. Αλλαγή μόνο στυλ δεν μετακινεί ποτέ στρώμα. Αγύριστο = μόνο θέση (`clampUnturnedPosition`, ίδια bits με το `clampEditedBox` για πλευρές ≥ min). Bits αλλάζουν **μόνο** με θέση εκτός ορίων, όπου η παλιά σειρά ήταν λάθος (αντιπαράδειγμα στο (3): κουτί εντελώς αόρατο). Μόνο `layer-edits.ts` + test. Jest **31/31** · μονοτονία ✅ παντού · μεταλλάξεις 4/4 (Δ5-Β) + **4/4** (κανόνας: alwaysPlace · onlyEditBox · clampEditedEnd · oldOrder). |
| 2026-12-06 | **§3.30 — UI περιστροφής (Π5–Π7).** Λαβή-στύλος πάνω από το κουτί, γωνία **σχετική με το πάτημα** (το στρώμα δεν πηδά) · κούμπωμα Ε5 (μαγνήτης 0/90/180/270 με έλξη σε απόσταση πάνω στο τόξο, όριο 22,5° · Shift 15° · Ctrl/⌘ ελεύθερα, υπερισχύει) στο νέο `rotation-snap.ts`, πάνω στο γενικό `snapAngleDeg` (`lib/geometry/angle.ts`) · Π5: γυρισμένο κουτί κουμπώνει με το AABB του, και το resize λύνει ακριβώς την παράμετρο (αφινικές ακμές) · διόρθωση: το resize γυρισμένου δεν περνούσε το `rotation` · `[`/`]` ±1° (Shift ±15°) με το φυσικό `code` · 5ο πεδίο «Περιστροφή (°)» με αναδίπλωση · αγύριστη ένδειξη στο κέντρο · inline κείμενο που γυρίζει · `useFractionalPlacement` + `rotateDeg`. i18n: `media.frameEdit.angle` · `…panel.box.rotation` · `…instructions`. Το `AngleUtils.snapAngleToStep` (dxf-viewer) = υποψήφιο ενοποίησης, δεν αγγίχθηκε. **Το περιεχόμενο ακολουθεί ζωντανά κάθε χειρονομία στρώματος** (`draft` του `useLayerEdits` → `usePaintedTimeline`, μόνο στον καμβά του player, ποτέ βήμα· σφάλμα του Giorgio «γυρίζει το πλαίσιο, όχι το κείμενο»). |
| 2026-12-06 | **§3.32 — σελίδα δοκιμής `/test-harness/mascot-owl`.** Η κουκουβάγια της μηχανής μέσω του `renderTimelineFrame`, σε «Χαρτί σχεδίου», 9:16 · 16:9 · 1:1, `play`/`pause` + ρυθμιστής χρόνου, με τη φράση του α2 του σκίτσου για σύγκριση. Γυμνή σελίδα, 404 στην παραγωγή (`isTestHarnessRouteEnabled`), κανένα νέο κλειδί i18n. Test: `mascot-owl-timeline.test.ts`. |
| 2026-12-06 | **§3.31 — το εξώφυλλο κρατά το καρέ (c0).** Νέα: `recipe/bind-poster.ts` (`VideoRecipePoster` με άγκυρα σκηνής · `anchorPoster` · `placePoster`) · `recipe/scene-index.ts` (`indexTimeline` + `resolveScene` μετακινημένα αυτούσια από το `bind-recipe.ts`) · `editor/use-editor-picture-checks.ts` (μετακίνηση από το `useVideoEditorState`, ίδια σειρά). Αλλαγές: `usePosterFrame` (οι νέες προτάσεις κρατούν το εξώφυλλο του ανθρώπου και το ξαναζωγραφίζουν · `release` · η τελευταία αίτηση κερδίζει) · `bindRecipeEdits` (+ `posterFrame`, μπαγιάτικο `{ kind: 'poster' }`) · `video-recipe.ts` (`readPoster` με άγκυρα · σύνθεση: ζωντανό ή μπαγιάτικο εξώφυλλο) · `rebase-recipe.ts` (`rebaseRecipe` με εξώφυλλο· το `rebaseRecipeEdits` το καλεί · `staleId` `poster`) · `use-editor-recipe.ts` (input `poster`, rebind εξωφύλλου, σύνθεση με άγκυρα) · `VideoEditorWorkspace.tsx` · `preflight-issue-text.ts` (στόχος `poster`) · i18n el/en `recipeStale.targets.poster` + `safeZones.layerKinds.mascot` (για την §3.32). Δ1 μπαγιάτικο στον προέλεγχο με «Απόρριψη» · Δ2 μέσα σε μετάβαση μένει · Δ3 εκτός αναίρεσης. Η διάσπαση `VideoEditorWorkspace()` ακυρώθηκε (24 γραμμές). Tests: βλ. §3.31. |
| 2026-12-06 | **§3.32 — στρώμα `mascot` + φόντο `drafting-paper` (ADR-956 Ε5).** Η επίπεδη κουκουβάγια του Νέστωρ ζωγραφίζεται με κώδικα από τον ΕΝΑ ζωγράφο του καρέ. Η στάση είναι καθαρή συνάρτηση χρόνου (ανάσα · βλεφάρισμα · ματιά · χαιρετισμός · ράμφος στον ρυθμό του `speech`, όχι lip-sync). Χρώμα από ρόλους παλέτας. Χαρτί σχεδίου με πλέγμα από τη μικρή πλευρά. Ετικέτα συνταγής `mascot:` (μόνο προσθήκη). Χωρίς UI επεξεργαστή. Tests: δείτε §3.32. |
| 2026-12-06 | **§3.9 Φ3 Β4 — η αγγελία ξέρει την άρνηση codec πριν τη δημοσίευση: ένας κριτής codec, «exclude» με ονομαστική αιτία** (`21533d2e36`). Η `codecAcceptanceRefusal` (`mp4-boxes.ts`) είναι η μία κρίση οικογένειας codec για τον ψήστη (`requirePlayableH264`) και την αγγελία (`knownListingVideoRefusal` πάνω στο `videoFacts`). `LISTING_VIDEO_KNOWN_REFUSAL = 'exclude'` (Giorgio): το γνωστό απορριπτέο HEVC/VP9/AV1 μένει έξω από τη μία θέση βίντεο· χωρίς μέτρηση αποφασίζει ο ψήστης. `videoFacts` στους `ListingFileCandidate` + `AgencyMediaCandidate`. Προβολή Functions: `mp4-boxes` (3.93). Jest 4 σουίτες 64/64 (κόκκινο πρώτα: θέση βίντεο 4/7, άγκυρα 6) · μεταλλάξεις 7/7 σκοτώθηκαν. |
| 2026-12-06 | **§3.31 Κ5 Φ2 — ο editor με συνταγή (Γ2).** Νέα: `editor/use-editor-recipe.ts` (seed · ΕΝΑ `onChange` ανά βήμα με `dequal` · rebind πριν το paint, μαζί με ΟΛΗ την ιστορία· καμία σύνθεση στο ενδιάμεσο render) · `recipe/rebase-recipe.ts` (`rebaseRecipeEdits` · `rebaseEditorHistory` · `mergeStale`) · tests `use-editor-recipe` 8/8 · `recipe-rebase` 7/7 · `recipe-fixtures.ts`. Αλλαγές: μεταβάσεις στη ΜΙΑ ιστορία (Δ1) · «Απόρριψη» μπαγιάτικης = αναιρέσιμο βήμα `recipe-stale` (Δ2) · είδος προελέγχου `recipe-stale` (ομάδα `recipe`) · ήχος `initialAudio` + `settled` · εξώφυλλο `initialFrame` + `pickedFrame` · `use-layer-edits` `restore` · `use-editor-history` `transform` · `recipe-basis.ts`: ετικέτες σε ΕΝΑΝ πίνακα + `readBasis` (SSoT, ίδια αποθηκευμένη μορφή) · η `rebase-recipe` στο barrel του `recipe/` · `recipe-bind.test.ts` πάνω στο κοινό `galleryReel` · i18n el/en. Δ4: ζώνες/υπότιτλοι εκτός συνταγής. Tests 8/8 · 7/7 · 9/9 · παλινδρόμηση 6/6 · 5/5 · 11/11 · μεταλλάξεις 3/3 κόκκινες · jscpd:diff 0. |
| 2026-12-06 | **§3.31 Κ5 Φ1 — η συνταγή του βίντεο, δεμένη με την ΠΗΓΗ (Γ2).** Νέο `video-composer/recipe/`: βάση επέμβασης = URL φωτογραφίας / κείμενο (όχι hash) · `bindRecipeEdits` (μετακινημένη φωτογραφία ⇒ η επέμβαση την ακολουθεί· χαμένη/αλλαγμένη/διπλή ⇒ μπαγιάτικη, κρατιέται, δηλώνεται) · `VideoRecipe` v1 + `readVideoRecipe` (`newer` ⇒ ποτέ αποθήκευση από πάνω) + `composeVideoRecipe` · `applyVideoRecipe` = bind + οι 3 υπάρχοντες εφαρμοστές με τη σειρά του editor. Ανεκτικοί `readTimelineAudio` · `readSceneTransitionOverrides`. `layer-edits.ts` → `isPlainRecord` + `isFiniteNumber` (type-guards). Αποφάσεις Ε1–Ε5 από την πρακτική των μεγάλων (οδηγία Giorgio). §3.30: «Κ5–Κ7» → «Π5–Π7» (σύγκρουση ονομάτων). Tests 10/10 (διόρθωση καταμέτρησης 2026-12-06) · 10/10 · 33/33 · 20/20 · jscpd:diff 0. |
| 2026-12-06 | **§3.9 Φ3 Β2 — `FileRecord.videoFacts` από τον ΕΝΑ γραφέα** (+ Β3 κώδικας συμπλήρωσης). Ρητό συμβόλαιο `lib/media/video-facts.ts` (`codec · durationSec · width · height · fastStart`· απόν/`null`/αντικείμενο)· ο πυρήνας `stored-image-dimensions` μετρά MP4/QuickTime μέσω `describeMp4` (μόνο `ftyp`+`moov`, εύρη) με την ίδια κρίση ιδιοκτησίας· ο trigger `imageDimensions` διακλαδώνεται ανά `contentType` (όχι μετονομασία, όχι δεύτερος γραφέας)· η συμπλήρωση στο υπάρχον `image-dimensions-backfill`. `durationSec` χωρίς μετατροπή (η μία μονάδα του έργου)· `fastStart` μέσα αλλά δεν είναι κριτήριο αποδοχής (το bake αναδιατάσσει). WebM/MKV απόντα. Κανόνες: `videoFacts` στο `measuredKeys()`. Προβολή: `mp4-boxes` + `video-facts` (3.93). Jest 4 σουίτες 38/38 · μεταλλάξεις 4/4 σκοτώθηκαν + 1 ισοδύναμη (ο φρουρός `videoFacts !== undefined` της ετυμηγορίας μένει ως ρητή δήλωση). Σουίτες κανόνων στον emulator: δεν έτρεξαν. Deploy κανόνων/functions + εκτέλεση συμπλήρωσης: μόνο με Giorgio. |
| 2026-12-06 | **§3.19 ζωντανή δοκιμή `limitedBy: 'true-peak'` με ΠΡΟΣΟΜΟΙΩΜΕΝΟ υλικό ✅ (Γ2).** Headless Chromium → dev:emulator :3000, `/test-harness/video-editor-layout`, συνθετικό WAV με `context.route` στη διεύθυνση του κομματιού του μητρώου: **−26,6 LUFS / −1,0 dBTP**, προέλεγχος ΜΟΝΟ `loudness-off-target` «επίτηδες», κανένα `true-peak-over`, 0 σφάλματα. Απόκλιση από την πρόβλεψη Node (−24,6): αιτία ανεπιβεβαίωτη. Κώδικας: καμία αλλαγή. |
| 2026-12-06 | **§3.30 Φ3 Κ1–Κ4 — περιστροφή στρώματος, πυρήνας.** `rotation?` σε μοίρες (δεξιόστροφα, (−180,180]) στο στρώμα και στην αλλαγή · νέα `normalizeAngleDegSigned` (`angle.ts`) και `rotationAffine` (`affine-2x3.ts`) · νέο `rotated-box.ts` (το ΕΝΑ σπίτι της στροφής σε τετράγωνο χώρο) · `anchoredBox` με σταθερή άγκυρα **στην οθόνη** · ζωγράφος με ΕΝΑ `transformContext` · `LayerOnScreen.rotation/outline` (wipe = `clipPolygonByConvex2D`, hit = `pointInPolygon`) · ζώνες με `polygonsOverlap` σε px + φόντο κατά Ε3 · αντίθεση μόνο μέσα στο γυρισμένο σχήμα. Περιορισμός θέσης γυρισμένου: **κέντρο** στο [0,1]², όχι AABB (η αλλαγή δεν ξέρει το aspect). Γωνία 0 ⇒ ίδια bit/pixels παντού (tests χαρακτηρισμού). |
| 2026-12-06 | **§3.27 · §3.19 ο ήχος στην ΕΝΑ ιστορία αναίρεσης (Γ2).** Η στοίβα ζούσε ΜΕΣΑ στον reducer των στρωμάτων ⇒ το Ctrl+Z δεν μπορούσε να φτάσει σε ήχο. Νέο `editor/use-editor-history.ts`: ο ΕΝΑΣ κάτοχος (`record` · `undo` · `redo`)· κάθε είδος δηλώνει handler (`useEditorStepHandler`), ο κάτοχος δεν ξέρει τομέα, και αφού κανένα είδος δεν εξαρτάται από άλλο δεν υπάρχει κυκλική σύνδεση στο workspace. Είδος χωρίς handler ⇒ η στοίβα ΔΕΝ κινείται. `editor-history.ts`: είδος `audio` + `audioStep` (ίδιο αντικείμενο ⇒ `null`). `use-layer-edits.ts`: χωρίς δική του ιστορία· γράφει `layerEditsStep` στον κάτοχο, η αναίρεση επιστρέφει ως `restore` (δεν γράφει, κλείνει την πληκτρολόγηση)· χωρίς κάτοχο (tests) παίρνει δική του. Νέο `editor/use-audio-edits.ts` (βγήκε από το Workspace, 326→285 γρ.): `onEdit` = ΕΝΑ βήμα· `onPreview`…`onCommit` = ζωντανή προεπισκόπηση + ΕΝΑ βήμα από τη συνταγή πριν την πρώτη κίνηση ως μετά την τελευταία· αναίρεση μέσα σε χειρονομία την κλείνει. **Μετρημένο στον κώδικα**: το σύρσιμο clip καλούσε `onItemChange` σε ΚΑΘΕ κίνηση (`use-lane-item-edit`) και τα ρυθμιστικά έντασης/fade `onEdit` σε ΚΑΘΕ τικ (`onValueChange`) ⇒ θα γίνονταν δεκάδες βήματα. Λύση: `onItemChangeEnd` στη λωρίδα (απελευθέρωση/ακύρωση μετά από αλλαγή · αμέσως μετά από πάτημα πλήκτρου) και `onValueCommit` στο `AudioPanel`. Οι λαβές fade ήταν ήδη ΕΝΑ βήμα (`AudioFadeHandle.onEnd`). Ctrl+Z/Y → ο κάτοχος. Άγκυρες: `use-editor-history` (στρώματα + ήχος στην ΙΔΙΑ στοίβα, επαναφορά = καμία εγγραφή) · `use-audio-edits` (σύρσιμο / ρυθμιστικό = ΕΝΑ βήμα) · `AudioLane` Η2β/Η2γ. |
| 2026-12-06 | **§3.9 Φ3 Β1 — `describeMp4`: περιγραφή ≠ αποδοχή** στον αναγνώστη MP4. Ένα VP9/HEVC/AV1 πλέον **περιγράφεται** (codec · διάρκεια · διαστάσεις · fast start) αντί να μόνο απορρίπτεται· το `inspectMp4` αμετάβλητο στη συμπεριφορά (κοινά βήματα `requireFtyp`/`readMoov`/`videoTrackOf`). Ρίζα λεξιλογίου `VIDEO_CODEC_FAMILIES` (CHECK 3.73, `other` για άγνωστο). Άγκυρα `mp4-describe.test.ts` (κόκκινο πριν, πράσινο μετά, μετάλλαξη). Β2 (πεδίο `FileRecord`, κανόνες, trigger) και Β3 (συμπλήρωση) περιμένουν τον Giorgio. |
| 2026-12-06 | **§3.9 Φ2 — υπόδειξη codec ΠΡΙΝ την απόδοση 3D**, γραμμή στην καρτέλα Animation (επιλογή Α). Νέα: `render-codec-probe.ts` (το ΕΝΑ probe απόδοσης/υπόδειξης — το διπλό 1920×1080 του `animation-queue-processor.ts` και του `MP4Exporter.ts` έγινε `ANIMATION_RENDER_SIZE`), `useAnimationRenderCodec.ts`, `CodecCompatibilityNote.tsx` (η γραμμή του `RenderQueuePanel` εξήχθη, χρήση και στις δύο θέσεις). `useEncodableVideoCodecForProbe` = το κοινό hook (ο επεξεργαστής βίντεο αμετάβλητος στην υπογραφή). Η σειρά του §3.8 **δεν** άλλαξε: το Mediabunny απομνημονεύει το `canEncodeVideo`, άρα codec στο `RenderRun` δεν χρειάστηκε. Νέο κλειδί `animation.queue.codecNotice.vp9Limited.upcomingDetail` (bim3d el+en). Άγκυρα: `render-codec-hint.test.tsx`. |
| 2026-12-06 | **§3.19 ό,τι είναι μόνο ΕΙΚΟΝΑ διαβάζει το timeline χωρίς ήχο (Γ2).** Trace (dev:emulator): κάθε αλλαγή ήχου ξαναξεκινούσε `measureTextContrast` (`useTextContrastProbe`) 380–850 ms · `buildSuggestions` (`usePosterFrame`) ~370 ms · `useFilmstrip` έως 460 ms, γιατί έπαιρναν το timeline ΜΕ τον ήχο. `VideoEditorWorkspace` `useVideoEditorState`: `picture = transitions.timeline` (το `withTimelineAudio` αλλάζει ΜΟΝΟ το `.audio` ⇒ ίδια εικόνα, σταθερή ταυτότητα όσο αλλάζει μόνο ο ήχος) → `usePosterFrame` · `useTextContrastProbe` · `useCaptionTrack` (⇒ `captions.displayTimeline` → `painted` → engine: ούτε ο χρονοδρόμος του player ξαναχτίζεται σε αλλαγή ήχου) · `PlayerRegion` (stage + `PlayerTransport` → `TimelineFilmstrip`). Ελέγχθηκε: κανένα δεν διαβάζει `.audio`· το `timelineDurationSec` μετρά μόνο κεφάλαια· engine · painter · playback · overlays χωρίς `.audio` (ο ήχος παίζει από το `useMixPlayback`). Άγκυρα `useCaptionTrack-audio-free` 5/5: χωρίς ήχο · με ήχο · με άλλον ήχο ⇒ ίδια cues και ίδιο `displayTimeline` (ορατοί και κρυφοί υπότιτλοι) πλην του πεδίου `audio`. Εξαγωγή · preflight · ζώνες · γραμματοσειρές · codec μένουν στο πλήρες timeline. Ζωντανή μέτρηση (dev:emulator, `/test-harness/video-editor-layout`, κοπή τέλους κομματιού μουσικής με `]` + Shift+←, 8 s, LoAF + rAF): πριν, `measureTextContrast` 380–850 ms · `buildSuggestions` ~370 ms · `useFilmstrip` έως 460 ms ανά αλλαγή (4,6 fps). Μετά, σε δύο σταθερές κοπές: **κανένα** από τα τρία στα scripts των LoAF· keydown (React render) 105 ms · 24,5 και 30,6 fps (βάση χωρίς ενέργεια 24,4) · μέγιστο καρέ 133 και 67 ms. |
| 2026-12-06 | **§3.19 `truePeakEnvelope` ~1,8× ταχύτερο, bit-ίδιο (Γ2).** `loudness.ts` `channelPeakEnvelope`: ο έλεγχος ορίων ανά tap μένει ΜΟΝΟ όπου τα 12 taps βγαίνουν από το κανάλι (`TRUE_PEAK_SUPPORT_SAMPLES` δείγματα σε κάθε άκρη: `interpolatedClipped`)· στο εσωτερικό `interpolatedInside` αθροίζει τα ΙΔΙΑ γινόμενα με την ΙΔΙΑ σειρά, χωρίς έλεγχο. Μέτρηση (Node 22, stereo 48 kHz, 3 τρεξίματα): 30″ 811–1427 → 488–809 ms · 60″ 2455–2764 → 1318–1495 ms, bit-ίδιο σε όλα (και σε μήκη 0–13). Άγκυρα `audio-true-peak-envelope` 9/9: sha256 του envelope για μήκη 1·5·6·11·12·13·18·4096 (κάθε τρόπος που τα taps περνούν τη μία ή και τις δύο άκρες, και εσωτερικό), golden παραγμένο από τον ΠΑΛΙΟ κώδικα ΠΡΙΝ την αλλαγή, με ντετερμινιστικό ακέραιο LCG. Επανεκτέλεση: `audio-true-peak-limiter` 11/11 · `audio-loudness-mix-preflight` 20/20. |
| 2026-12-06 | **§3.19 κανονικοποίηση έντασης εκτός main thread (Γ2).** Μέτρηση (Node 22, ίδιος κώδικας, stereo 48 kHz): το `startRendering` τρέχει στο audio thread· το task ~1,5 s του trace ήταν το `normalizeLoudness` ΜΕΤΑ από αυτό. Μόνο gain: 0,9 s (30″) / 1,55 s (60″). Με limiter: 3,5 / 4,7 s, γιατί ο παρεμβολέας 4× τρέχει 5 φορές. Από αυτά ~80–90% είναι το `truePeakEnvelope`. Νέο `normalize-loudness-client.ts` (`normalizeLoudnessOffThread`) πάνω στο ΕΝΑ RPC (`lib/workers`): **ένας Worker ανά κλήση** ⇒ abort = `dispose` = `terminate` αμέσως (η πράξη είναι σύγχρονη μέσα στον Worker· ένα μήνυμα cancel θα διαβαζόταν ΜΕΤΑ το τέλος). Κανάλια με transfer πήγαινε-έλα (`channelBuffersOf` στο `pcm-gain.ts`: κάθε buffer μία φορά, αλλιώς `DataCloneError`). Δίχτυ = ΙΔΙΟ `normalizeLoudness` όπου δεν υπάρχει Worker. `normalize-loudness.worker.ts` (λεπτό, `serveWorkerRpc`) · `normalize-loudness-worker-spawn.ts` (ΜΟΝΟ σημείο `new Worker`). `render-audio-mix.ts`: ο Worker παίρνει ΑΝΤΙΓΡΑΦΑ· το rendered buffer κρατά τα δείγματα, οπότε αν ο Worker αποτύχει (όχι abort), τρέχει το ίδιο `normalizeLoudness` στο main από το ανέπαφο buffer, με `logger.warn`, και η μίξη δεν χάνεται ποτέ. Τεμάχια με `yieldToMain`: απορρίφθηκαν, γιατί τα ίδια δευτερόλεπτα θα έμεναν στο νήμα του βίντεο που παίζει. `useTimelineAudioMix`: καμία αλλαγή. Άγκυρα `audio-loudness-worker` 8/8 (FakeWorker + πραγματικό `serveWorkerRpc`): **bit-ίδιο** με το σύγχρονο σε gain-only ΚΑΙ limiter (επιβεβαιώνεται ότι ο limiter δούλεψε) · zero-copy · terminate σε κάθε κλήση · χωρίς Worker ⇒ ίδια bits · abort ⇒ `AbortError` + terminate · crash ⇒ reject. Ζωντανή μέτρηση (dev:emulator, `/test-harness/video-editor-layout`, κομμάτι μουσικής, κοπή τέλους με `]` + Shift+←, παράθυρο 8 s, LoAF + rAF): πριν (trace της ίδιας μέρας, `/admin/video-preview`) ένα task **~1,5 s** στο main μετά το debounce. Μετά: **ένας** Worker ανά κοπή, ζει **1.964 ms** και κάνει terminate· στο main **κανένα** LoAF πάνω από 77 ms (2 LoAF συνολικά 129 ms, μέγιστο καρέ 67 ms, 30,6 fps). Βάση χωρίς ενέργεια, στο ίδιο φορτωμένο μηχάνημα: 24,4 fps, LoAF χωρίς script έως 628 ms. |
| 2026-12-06 | **§3.28 Φ2β — πάνελ ιδιοτήτων στρώματος.** Καρτέλα «Στρώμα»: X/Y/Π/Υ σε px εξόδου (εναλλακτική χωρίς σύρσιμο, WCAG 2.5.7· Υ κειμένου μόνο ανάγνωση) · γραμματοσειρά · πάχος (μόνο τα πραγματικά της, `videoFontWeights`· αλλαγή γραμματοσειράς φέρνει το πλησιέστερο στο ΙΔΙΟ patch) · μέγεθος px · διάστιχο · χρώμα (δέσμευση στο native `change`, ποτέ στο `input`) · στοίχιση · «Επαναφορά στρώματος» (`reset` ⇒ `removeLayerEdit`, ΕΝΑ βήμα). Στρώμα κατά κλειδί στο επεξεργασμένο timeline, ενεργό και όσο παίζει. Νέο `layer-properties.ts` = η ΜΙΑ μετατροπή px ↔ κλάσματα, κοινή με το live region του `LayerEditOverlay` (ιδιωτικό `boxInPixels` διαγράφηκε). Τα αριθμητικά πεδία γράφουν μόνο μέσω του νέου `NumericField.onCommit` (ADR-706): το ζωντανό `onValueChange` έγραφε 4 βήματα για «216»+Enter (το βρήκε το RTL). Jest: `layer-properties` 13/13 · `use-layer-edits` 11/11 · `LayerPropertiesPanel` 6/6 (νέο RTL) · `LayerEditOverlay` 9/9 · `NumericField` 39/39 (+6, μεταλλάξεις 2/2). |
| 2026-12-06 | **§3.19 λωρίδα μουσικής Σ3 βήμα 3 — `AudioLane` στον επεξεργαστή (Γ2).** Νέα: `components/video-composer/audio/{AudioLane,AudioClipWaveform,AudioFadeHandle}.tsx` · `lib/…/audio/waveform-path.ts` (όλη η αριθμητική του SVG, `viewBox 0 0 στήλες 2`). `audio-mix-plan.ts`: `effectiveFadesSec`, η ΜΙΑ απάντηση «ποια fades ακούγονται», που τη ρωτούν ο μίκτης (`clipEnvelope`) και οι λαβές. Barrel `audio/index.ts` + `effectiveFadesSec` · `EffectiveFades` · `waveform-path`. Mount: στο `VideoEditorWorkspace`, κάτω από τη `SceneLane` στο ΙΔΙΟ `TimelineLanes`, με `playheadSec` + `durationSec` (ΕΝΑ playhead, Π3). Το `useEditorAudio` δίνει `lane` με τα ΙΔΙΑ `audio` · `ctx` · `decoded` (`ready` και `loading`) · επιλογή με το πάνελ. **Λαβές fade**: η ράμπα είναι `pointer-events-none`· σέρνεται μόνο τετράγωνο `size-2.5` στο `top-0`, ώστε οι λαβές κοπής (`data-lane-edge`) να μένουν πατήσιμες σε όλο το ύψος. Πριν, το `elementFromPoint` στις άκρες έδινε `fade:in/out`. Στον browser μετά τη διόρθωση: `elementFromPoint` στις δύο άκρες (5/10/50/90% ύψους) ⇒ `data-lane-edge` 8/8· κέντρο τετραγώνου ⇒ λαβή fade 2/2. **Μετρήσεις (dev:emulator, τίμια):** ταβάνι περιβάλλοντος ~24 fps (παύση, μηδέν script) ⇒ τα **60 fps ΔΕΝ αποδείχθηκαν**. Path 3.376 σημεία. Zoom-out με SVG 20,8 fps / script 30 ms έναντι χωρίς SVG 23,8 fps / 20 ms, κανένα long frame ⇒ κόστος main-thread **αμελητέο**. Raster GPU **δεν μετρήθηκε**. Το SVG μένει (ed). Κοπή με πληκτρολόγιο σε κάθε καρέ: 4,6 fps · 4,2 s script σε 5 s ⇒ αιτία **ΟΧΙ η λωρίδα** (render React ~30–35 ms/αλλαγή). Μέτρηση με Long Animation Frames + stack της `setTimeout` τη στιγμή του προγραμματισμού (όχι DevTools Performance panel: δεν ανοίγει από την επέκταση). Κάθε αλλαγή ήχου ξαναξεκινά hooks **μόνο εικόνας** που παίρνουν το timeline με τον ήχο: `measureTextContrast` (`useTextContrastProbe`) ~380–850 ms · `buildSuggestions` (`usePosterFrame`) ~360–390 ms · `useFilmstrip` έως ~460 ms, σε κομμάτια 50–190 ms. Μετά το debounce 300 ms, η μίξη (`OfflineAudioContext.startRendering.then`) μπλοκάρει **~1,5 s σε ΕΝΑ task**. Χωρίς πάτημα: μηδέν long frames. Διόρθωση: χωριστό βήμα (βλ. πρόταση στον ed). Tests: `AudioLane` 9/9 (Η9 κλειδώνει τη δομή των λαβών, γιατί στο jsdom δεν υπάρχει `elementFromPoint`) · `waveform-path` · `audio-effective-fades` (σύνολο 29/29). |
| 2026-12-06 | **Μ4: ένα `ready` ανήκει και στην ΕΚΤΕΛΕΣΗ του effect, τέλος στο `drawImage … detached`.** Όταν το effect του `useTimelineAssets` ξανατρέχει με **ίδιο** κλειδί (Fast Refresh · `<Activity>` της React 19), το cleanup κλείνει τα `ImageBitmap`. Το αποτέλεσμα όμως ταίριαζε ακόμη στο κλειδί (`sources` + προσπάθεια) ⇒ `ready` με κλεισμένες πηγές ⇒ ο ζωγράφος (`paint-layers.ts:85`) έριχνε τη σελίδα (το είδαμε στο dev, μετά από Fast Refresh, 2026-12-05 22:00Z). Θεραπεία στον **ΕΝΑ** hook: το `KeyedResult` κουβαλά `run` (μετρητής σε `useRef`)· το cleanup τον προχωρά ⇒ `loading` στο **ίδιο** render. Ο μετρητής αλλάζει μόνο στο commit, άρα η ανάγνωσή του στο render είναι σταθερή. Εμβέλεια: σήμερα **μόνο dev** (`reactStrictMode: false` · κανένα `<Activity>` στο `src`· το unmount πετά το state). Test: νέα περίπτωση στο `hooks/media/__tests__/useTimelineAssets.test.tsx`, με `<Activity>` hidden→visible σε δικό του component (το `rerender` του `renderHook` δεν δίνει props στο wrapper). Υπάρχει στενή τυπωμένη γέφυρα, γιατί το `@types/react` είναι 18.3. Πράσινο 6/6. Μετάλλαξη χωρίς τον έλεγχο `run`: κόκκινο 1/6, η νέα περίπτωση. |
| 2026-12-05 | **§3.25 — το κείμενο του διαλόγου σημείου εστίασης λέει την αλήθεια για την προσαρμογή.** Το `property-market:photoFocalPoint.descriptionVideo` (el+en) υποσχόταν κόψιμο σε «κάθε σχήμα», ενώ ο ζωγράφος δείχνει ολόκληρη τη φωτογραφία πάνω σε θολό φόντο όταν το κόψιμο κρατά λιγότερο από `VIDEO_ADAPTIVE_FIT.minCoverKeptFraction` (0,7). Το νέο κείμενο λέει ότι κόβουν γύρω από το σημείο μόνο τα σχήματα που κρατούν αρκετή εικόνα, και ότι τα υπόλοιπα δείχνουν ολόκληρη τη φωτογραφία. Ζωντανή δοκιμή με emulator: φωτογραφία 4:3 ⇒ αυτόματο σημείο 72/28 πάνω στο θέμα, κόψιμο στο 1:1 και στο 16:9, ολόκληρη στο 9:16· χειροκίνητο σημείο και «Αυτόματο» σωστά. Κανένα νέο κλειδί. |
| 2026-12-05 | **Μ4 — test καταναλωτή: το Reel αγγελίας τηρεί το συμβόλαιο του κλειδιού.** `features/video-studio/listing/__tests__/useListingReel-late-listing.test.tsx`: ίδια σύνθεση με το `ListingReelStudio` (αληθινός `useListingReel` + αληθινό `ReelAssetsGate`), αγγελία `null` στο άνοιγμα που φτάνει **μετά**. Σε **κάθε** render που φτάνει στον επεξεργαστή ρωτά τον ίδιο κριτή της μηχανής (`missingTimelineAssets`) και απαιτεί `[]`. Mock μόνο η φόρτωση, η μέτρηση κειμένου και ο `VideoEditorWorkspace`. Το `t` του mock είναι σταθερό, όπως στην εφαρμογή (νέο ανά render ⇒ ατέρμονη φόρτωση). Μετάλλαξη με το `useTimelineAssets.ts` του `7724ab76ec^`: κόκκινο με `photo-0`…`photo-3`· με το τρέχον: πράσινο 2/2. |
| 2026-12-05 | **§3.21 κέλυφος λωρίδων — Π1–Π4 για τη λωρίδα ήχου (§3.19 Σ3 βήμα 2, Γ2· συμφωνία dd).** Νέο `lanes/timeline-lane-layout.ts`: η ΜΙΑ διάταξη γραμμής (στήλη ετικέτας `7rem` + κενό `0.5rem` ζουν ΜΟΝΟ εδώ ⇒ grid λωρίδας και στήλη χρόνου του playhead από τις ίδιες τιμές) + `LANE_HEIGHT_CLASS` (`default` h-9 · `tall` h-14). `TimelineLane`: `renderBackdrop(item, span, laneWidthPx)` γεμίζει ΟΛΟ το κουτί πίσω από την ετικέτα · `size`. `use-lane-item-edit`: πάτημα σε `[data-lane-ignore]` μέσα στο κουτί (λαβή fade) ⇒ κανένα σύρσιμο ή capture (`instanceof Element`: ο στόχος μπορεί να είναι κόμβος κειμένου). `TimelineLanes`: `playheadSec` + `durationSec` ⇒ ΕΝΑ `aria-hidden` playhead σε όλη τη στοίβα, θέση από το `laneSpan` (η ίδια αντιστοίχιση με κάθε κουτί)· χωρίς δεύτερο ρολόι, γιατί το καρέ είναι ήδη state του player. `timeline-lane-geometry`: `LaneEdge` / `LaneItemChange` = aliases του ουδέτερου `TimelineSpanEdge` / `TimelineSpanEdit` (μηδέν αλλαγή συμπεριφοράς). Tests: `TimelineLane` 10/10 (νέα Λ8 φόντο · Λ9 data-lane-ignore · Λ10 ύψος) · `TimelineLanes` 4/4 (νέο: Σ1 θέση · Σ2 στη στήλη χρόνου · Σ3 απουσία · Σ4 ίδιες τιμές διάταξης). Locale: καμία αλλαγή. Η σύνδεση του playhead και το mount της λωρίδας ήχου μπαίνουν στο `VideoEditorWorkspace` μετά τη Φ2α. |
| 2026-12-05 | **§3.27 Φ2α.** επιλογή/μετακίνηση/μέγεθος στρώματος πάνω στο καρέ, κείμενο στη θέση του σε πραγματικό textarea, η ΜΙΑ ιστορία αναίρεσης του επεξεργαστή, γραμματοσειρές στον player με `repaintKey`. |
| 2026-12-05 | **§3.19 λωρίδα μουσικής Σ3 βήμα 1 — πυραμίδα peaks σε τεμάχια + ουδέτερος τύπος αλλαγής κουτιού (Γ2).** `audio-peaks.ts`: ΜΙΑ `fillBaseRange` για τη σύγχρονη και την τμηματική κατασκευή (δεν μπορούν να διαφωνήσουν σε τιμή)· `buildPeakPyramidAsync` σε τεμάχια 2^16 δειγμάτων, με παραχώρηση στο κύριο νήμα **μόνο** όταν περάσει η προθεσμία `PEAK_YIELD_DEADLINE_MS = 16` (web.dev «Optimize long tasks» προτείνει 50 ms· εδώ ένα καρέ 60 Hz, γιατί το βίντεο παίζει ταυτόχρονα)· `yieldToMain` = `scheduler.yield()`, αλλιώς `setTimeout(0)`· ακύρωση με `signal`· `peakPyramidOfAsync` + `knownPeakPyramid` στο ΙΔΙΟ `WeakMap` με το `peakPyramidOf`. Όχι worker: το αντίγραφο θα ήταν ~56 MB/κανάλι για 5′. Νέο `timeline-span-edit.ts` (`TimelineSpanEdge` / `TimelineSpanEdit` = ο ΕΝΑΣ τύπος «σύρθηκε κουτί»· το `MusicClipEdit` γίνεται alias). `useTimelineAudioMix`: `decoded` και στο `loading` και στο `ready` (η κυματομορφή δεν αναβοσβήνει σε re-mix). Νέο `hooks/media/usePeakPyramid.ts`: ακύρωση σε αλλαγή buffer και σε unmount, ποτέ η πυραμίδα παλιού buffer. Tests: `audio-peaks-async` 11/11 (async ≡ sync σε όλα τα επίπεδα · παραχώρηση στην προθεσμία, όχι ανά τεμάχιο · ακύρωση πριν/κατά · κοινό memo · scheduler.yield/setTimeout) · `usePeakPyramid` 4/4 · επανεκτέλεση υπαρχουσών: `audio-peaks` 10/10 · `music-lane-edit` 12/12 · `audio-edit` 7/7 · `useMixPlayback` 7/7. Κόστος ανά τεμάχιο: ΟΧΙ assertion (θόρυβος σε αδύναμο PC). Locale: καμία αλλαγή. |
| 2026-12-05 | **§3.25 Β4 — αυτόματο σημείο εστίασης στο ανέβασμα: γεγονός του asset, ένας κινητήρας, ο άνθρωπος υπερισχύει** (ADR-880 §4.2.1 · ADR-899 §3.7). Ανατροπή του ADR-880 §4.2: το ADR-899 έδωσε στον κάδο τα bytes κάθε ανεβάσματος. Κινητήρας → `lib/images/image-focal-point.ts`, αυτούσιος, προβαλλόμενος στα Functions με το `sharp` εγχεόμενο. Γραφέας: ο `image-dimensions-onfinalize` (+ η συμπλήρωση) γράφει το `FileRecord.imageFocalPoint` στην ίδια transaction και ιδεμποτία με τις διαστάσεις. Τρεις καταστάσεις: απόν = δεν ρωτήθηκε · `null` = κανένα σήμα · σημείο. `measuredKeys()` +`imageFocalPoint`· concurrency 4 → 2. Reel εταιρείας: `useDetectedFocalPoints` (get ανά `fileId`, ≤ 12) → `buildCompanyVideoTimelines({ detectedFocalPoints })` → `resolvePhotoFocalPoint(δήλωση, αυτόματο)`. Οι πηγές των εικόνων δεν εξαρτώνται από τα σημεία, άρα δεν ξαναφορτώνονται (Μ4). Η εταιρεία πέρασε σε `auto-fallback`, με νέο άξονα `surface` (`listing` · `video`) για τα κείμενα του διαλόγου. Tests: 8 σουίτες, 116/116 ✅. ⛔ Χωρίς deploy Functions/κανόνων και χωρίς εκτέλεση της συμπλήρωσης (Giorgio)· ως τότε το πεδίο λείπει και το Reel κόβει όπως πριν. |
| 2026-12-05 | **§3.21 · §3.27 — ΕΝΑ σύρσιμο δείκτη με capture (`usePointerDrag`).** Νέο `hooks/gestures/usePointerDrag.ts`: `begin(event, arg)` από το `onPointerDown` + `handlers` (move · up · cancel · lostpointercapture)· ο καταναλωτής κρίνει στο `onStart` (context ή `null` ⇒ κανένα capture)· μόνο κύριο κουμπί· διαφορά από το σημείο πατήματος· ξένο `pointerId` αγνοείται· τέλος = `commit` ή `cancel` (pointercancel · lostpointercapture χωρίς up · `cancel()`/Esc · αποπροσάρτηση) — κανένα σύρσιμο δεν μένει ανοιχτό. Το `useLaneDrag` (`lanes/use-lane-item-edit.ts`) μεταφέρθηκε πάνω του, μηδέν αλλαγή συμπεριφοράς· το ίδιο θα χρησιμοποιούν η λαβή fade της λωρίδας ήχου (Σ3) και τα πλαίσια στο καρέ (Φ2α). Διαφορετικό από το `useDraggable` (θέση πάνελ). Jest: `usePointerDrag` 5/5 (νέο) · `TimelineLane` 7/7 (+Λ7: σύρσιμο κουτιού και λαβής — πρώτο test συρσίματος λωρίδας)· μετάλλαξη 1/1 (`cmp`). |
| 2026-12-05 | **§3.21 · §3.27 — κοινό hook θέσης σε κλάσματα (`useFractionalPlacement`).** Το ιδιωτικό `usePlacement` του `lanes/TimelineLane.tsx` έγινε `hooks/layout/useFractionalPlacement.ts`, πριν αποκτήσει δεύτερο και τρίτο καταναλωτή (λωρίδα ήχου Σ3 · inline κείμενο στο καρέ, Φ2α): `{ start, width?, top?, height? }` σε κλάσματα του γονικού → `left/width/top/height` σε % μέσω CSSOM (καμία inline style στο JSX). Πεδίο που λείπει ⇒ `removeProperty` (κανένα μπαγιάτικο πλάτος)· μη πεπερασμένος ⇒ 0. `TimelineLane`: `LaneBox` → `span` · `LaneBoundary` → `{ start }` — μηδέν αλλαγή συμπεριφοράς. Jest: `useFractionalPlacement` 4/4 (νέο) · `TimelineLane` 6/6· μετάλλαξη (χωρίς καθαρισμό) ⇒ κόκκινο, `cmp`. |
| 2026-12-05 | **Μ4 — ένα `ready` ανήκει στο κλειδί του (`sources` + προσπάθεια): τέλος στο `missing-asset: photo-0`.** Σφάλμα παραγωγής στο Reel αγγελίας: οι πηγές αλλάζουν μετά το άνοιγμα (φτάνει η αγγελία ή ο QR), και στο render πριν από το effect το `useTimelineAssets` έδινε ακόμη το **παλιό** `ready`, που το `ReelAssetsGate` ζευγάρωνε με το **νέο** χρονολόγιο. Ίδια ρίζα στο `reload`: bitmaps που ήδη κλείνουν έφταναν σε render. Θεραπεία στον **ΕΝΑ** hook (4 καταναλωτές): το αποτέλεσμα αποθηκεύεται με το κλειδί του, και ξένο κλειδί ⇒ `loading` στο **ίδιο** render. Είναι το πρότυπο του κλειδιού ερωτήματος (TanStack Query · SWR). Δημόσιο API αμετάβλητο· η μηχανή κρατά το fail-fast `missing-asset`. Test (νέο, το πρώτο του hook): `hooks/media/__tests__/useTimelineAssets.test.tsx` καταγράφει **κάθε** render — κόκκινο 3/5 χωρίς τη διόρθωση, πράσινο 5/5 μετά. |
| 2026-12-05 | **§3.19 κομμάτι 2 / Σ2 — η κατάσταση ήχου του editor ως ΕΝΑΣ reducer (Γ2).** Νέο `audio/audio-edit.ts`: `TimelineAudioEdit` (καθαρό JSON: `add-music` · `remove-music` · `place-music` · `replace-track` · `music-volume` · `music-fades` · `ducking`) · `applyAudioEdit(audio, edit, ctx)` — κάθε αλλαγή ήχου (σύρσιμο λωρίδας, slider, προσθήκη/αφαίρεση/αλλαγή κομματιού, ducking) περνά ΜΟΝΟ από εδώ ⇒ καταγράφεται, αναιρείται και ξαναπαίζεται από το ΕΝΑ ιστορικό εντολών της dd χωρίς ξαναγράψιμο· no-op (άγνωστο clip, γεμάτη λωρίδα, ίδια τιμή) ⇒ **ΙΔΙΟ αντικείμενο** (τίποτα για re-render/re-mix/καταγραφή) · `nextMusicClipId` (ντετερμινιστικό `music-N`, το id ταξιδεύει ΜΕΣΑ στο edit ⇒ η επανάληψη δίνει το ίδιο clip) · `replace-track` πετά το `offsetSec` (ανήκε στην παλιά μουσική) · `EMPTY_TIMELINE_AUDIO` (καμία προεπιλεγμένη μουσική — Giorgio) · `withTimelineAudio` (κανένα clip σε κανένα bus ⇒ καμία `audio` στη συνταγή). **Διαγράφηκαν** από το `audio-settings.ts` τα `TimelineAudioSettings` · `DEFAULT_AUDIO_SETTINGS` · `timelineAudioOf` · `withAudioSettings` · `PANEL_MUSIC_CLIP_ID` (το «ένα clip 0→τέλος» του πάνελ)· μένουν οι μονάδες (`volumePercentToDb` · `dbToVolumePercent` · `clampFadeSec` · `AUDIO_FADE_RANGE_SEC` · `AUDIO_DUCKING_LEVELS`). `VideoEditorWorkspace`: `useAudioEdits` (`useState(EMPTY_TIMELINE_AUDIO)` + `onEdit` = `applyAudioEdit` με `laneContextOf(source)` — διάρκεια, μήκος κομματιού από το **μητρώο** (διαθέσιμο ΠΡΙΝ το decode), ένα καρέ ως ελάχιστο clip — διαβασμένο τη στιγμή του event από ref· `onAddMusic` στη θέση της κεφαλής μέσω getter (η μηχανή φτιάχνεται ΜΕΤΑ τον ήχο) και επιλογή του νέου clip). `AudioPanel`: props `{ audio, selectedClip, onEdit, onAddMusic, onSelectClip, mix }` — επιλογή clip της λωρίδας · επιλογέας κομματιού (επιλεγμένο ⇒ αλλαγή, κανένα ⇒ προσθήκη) · ένταση/fades/αφαίρεση του επιλεγμένου (απόντα ⇒ οι προεπιλογές `AUDIO_MIX`) · ducking + μέτρηση όταν υπάρχει clip · «δεν υπάρχει χώρος» όταν η προσθήκη είναι no-op. `scene-transition-settings.ts:3` σχόλιο → `withTimelineAudio`. Locale `files-media` el+en: `media.audio.clip` · `addMusic` · `clipOf` · `removeClip` · `laneFull`· διαγραφή του αχρησιμοποίητου `media.audio.noMusic` (grep: καμία χρήση, ούτε δυναμικό κλειδί). Tests: `audio-edit.test.ts` (νέο) · `audio-settings-and-ducking` (το μπλοκ «settings → recipe» → «fade bounds») — jest 6 σουίτες ένα-ένα **61/61** (`audio-edit` 7 · `audio-settings-and-ducking` 6 · `music-lane-edit` 12 · `music-lane-mix-plan` 10 · `scene-transition-settings` 6 · `audio-loudness-mix-preflight` 20), μεταλλάξεις `audio-edit` **13/13** (η επιζώσα «το isSilent αγνοεί τη φωνή» ⇒ +test «a voice alone is audible»). jscpd:diff (4 src) **καθαρό**. ⏳ Σ3: έκθεση `decoded` στο `useTimelineAudioMix` (κυματομορφή) + `AudioLane`. |
| 2026-12-05 | **§3.26 — γραμματοσειρά ανά στρώμα κειμένου + φόρτωση πριν από το πρώτο καρέ (Φ1 επεξεργασίας κειμένου).** Νέα: `config/video-fonts.ts` (`VIDEO_FONTS`: `roboto` μεταβλητή 100–900 · `liberation-sans` R/B/I/BI· οικογένειες `Video Composer …` (ιδιωτικό namespace, όχι όνομα προϊόντος — CHECK 3.81)· `unicodeRange` ίδια με το `ui-font.css`) · `video-composer/video-font-loading.ts` (`resolveLayerFontFamily` · `loadTimelineFonts` → `TimelineFontReport`, `FontFaceSet.load(font, text)`, ποτέ throw) · `video-composer/layers-on-screen.ts` (`sceneLayersOnScreen`, βγήκε από το `safe-zone-check`). Αλλαγές: `timeline-types.ts` (`TimelineTextLayer.fontId?`) · `paint-layers.ts` (`layoutTextLines` · `textLayerMetrics` · `fittingLineCount`) · `canvas-text-measure.ts` (4ο `fontFamily`) · `render-timeline-frame.ts` · `safe-zone-check.ts` · `compose-timeline-video.ts` (`ComposedVideo.fonts`) · `preflight/video-preflight.ts` (`font-unavailable`) · `components/video-composer/preflight-issue-text.ts` · `files-media.json` el/en `media.preflight.issues.fontUnavailable` · `src/app/ui-font.css` (σχόλιο: `revalidate`, όχι `immutable`). Φύλακες `font-assets.test.js`: Ρ8 ξαναγράφτηκε (έσπαγε από το `1184d2e299`) · Ρ9 · Ρ9β. Jest: `preflight-issue-text` 8/8 · `video-font-loading` 11/11 (νέο) · `captions-and-preflight` 13/13 · `font-assets` 48/48· μετάλλαξη Ρ8 1/1 (`cmp`). Χωρίς `fontId` = ίδιο καρέ. ⏳ Φ2α: ο player καλεί `loadTimelineFonts` + `fonts` στον προέλεγχο · μέτρηση cache στο network panel. |
| 2026-12-05 | **§3.25 Β3 — σημείο εστίασης για τις φωτογραφίες εταιρείας.** `CompanyPhoto.focalPoint` (ADR-956 (α)) → `company-video-timeline` (φωτογραφίες + εξώφυλλο). Επιλογέας ADR-880 με `policy: 'declared-only'` + `frames` του Reel (ADR-880 §4.8, νέο `focal-point-policy.ts` · `use-reel-focal-frames.ts`). Ιστορικό: υπο-πεδίο `focalPoint`. Jest 198/203 πριν το `-u` (τα 5 = `readiness.cover` +`focalPoint: null`) · μεταλλάξεις 3/3. |
| 2026-12-05 | **§3.19 κομμάτι 2 / Σ1 — καθαρή lib της λωρίδας μουσικής (Γ2).** Νέο `audio/audio-peaks.ts`: πυραμίδα peaks (`buildPeakPyramid`: min/max ανά `PEAK_BASE_SAMPLES` = 256 σε ΟΛΑ τα κανάλια, κάθε επίπεδο ÷2 ως ένα peak) · `peakPyramidOf` (μία φορά ανά `AudioBuffer`, `WeakMap`) · `levelFor` (το πιο αδρό επίπεδο που είναι ακόμη ≥ στήλη) · `peaksForClip` (στήλες ενός clip με `offsetSec`, αναδίπλωση loop σε **δείγματα**, σιωπή μετά το τέλος πηγής χωρίς loop· ανάγνωση ανά μπλοκ peak, ώστε στήλη που ξεκινά στη μέση μπλοκ να μη χάνει το επόμενο). Νέο `audio/music-lane-edit.ts`: `applyMusicClipEdit` (μετακίνηση/trim μέσα στους γείτονες — καμία επικάλυψη· trim κεφαλής = slip πηγής → `offsetSec`, με αναδίπλωση για loop και όριο αρχής πηγής χωρίς loop· trim ουράς ως το τέλος πηγής χωρίς loop· μετά από επεξεργασία το `durationSec` γίνεται ρητό· ίδιος πίνακας αν δεν αλλάζει τίποτα) · `addMusicClip` (πρώτο κενό από το playhead, όχι διπλό id) · `removeMusicClip` · `setMusicClipFades` (`clampFadeSec`) · `setMusicClipGain` (≤ 0 dB) · `musicLaneSpans`. `audio-mix-plan.ts`: `ScheduledAudioSource.clipId` (η λωρίδα βρίσκει «τι ακούγεται» για κάθε κουτί) · export `placedClipSpan` (πρώην ιδιωτικό `placedSpan` — η ΜΙΑ απάντηση στο «πού τελειώνει ένα clip» για μίκτη ΚΑΙ λωρίδα) · `musicClipLoops` (ο ΕΝΑΣ default `loop = true`) · `AudioPlacementInput`. Tests: `audio-peaks.test.ts` + `music-lane-edit.test.ts` (νέα) · `audio-loudness-mix-preflight` (+`clipId`) — jest 5 σουίτες 60/60, μεταλλάξεις 14/14 (η 1η γύρα βρήκε 2 τυφλά tests: στήλη ενός μπλοκ που ξεκινά στη μέση · αποθηκευμένο μήκος μετά από trim πέρα από την πηγή — ενισχύθηκαν). jscpd:diff καθαρό. Μέτρηση πυραμίδας σε Node 64–107 ms ⇒ ⏳ τεμαχισμός/worker (§3.19). ⏳ SSoT: το `MusicClipEdit` είναι δομικά ίδιο με το `LaneItemChange` του κελύφους ⇒ στο Σ3 ο τύπος ζει ΜΙΑ φορά στη lib και το `lanes/` τον εισάγει. Locale: καμία αλλαγή. |
| 2026-12-05 | **§3.25 Β2 — Reel αγγελίας και εταιρείας σε `fit: 'adaptive'`.** `reel-scenes.ts`: ένα `photoBackground` (adaptive + προαιρετικό focal) για εισαγωγή και φωτογραφίες. `listing-video-timeline.ts`: focal κάθε φωτογραφίας μέσω `readPhotoFocalPoint` (ADR-880). Εταιρεία: adaptive με κέντρο (συνειδητή αλλαγή snapshot). Απόκλιση από το handoff (κανένα `fit` στην είσοδο), με λόγο. Snapshots: 64 γραμμές, όλες `cover` → `adaptive`. Jest 51/51 · μετάλλαξη 1/1. |
| 2026-12-05 | **§3.21 κέλυφος λωρίδων + Κ1β — UI μεταβάσεων σκηνών.** Κέλυφος `lanes/` (commit `774387c1a4`): ΕΝΑ χρόνος↔θέση (`timeline-lane-geometry.ts`) · επεξεργασία με δείκτη και πληκτρολόγιο (`use-lane-item-edit.ts`) · `TimelineLane`. Κ1β: `scene-transition-settings.ts` (ρυθμίσεις πάνω στην πηγή, όριο = `effectiveTransitionSec`) · `transitions/{SceneLane,SceneTransitionPopover,use-scene-transitions}` · `TimelineLanes` (1ος καταναλωτής) · `TimelineLane` (`formatNumberIn`) · `VideoEditorWorkspace` · `index.ts` · i18n `media.transitions.*`. ⚠️ Ρίσκο CHECK 3.119: νέα περιοχή `data-editor-region="lanes"` έξω από τον player (portal popover ⇒ J/K/L όχι στον player)· η πύλη (μόνο CI) δεν έχει τρέξει. Tests 4 suites, 34/34· μετάλλαξη 1/1. ⏳ trim σκηνών · αποθήκευση μεταβάσεων · ζωντανή δοκιμή. |
| 2026-12-05 | **§3.25 Β1 — σημείο εστίασης + `fit: 'adaptive'` (μηχανή).** Το `cover` κόβει γύρω από το `PhotoFocalPoint` μέσω του ΕΝΟΣ `coverObjectPosition` (ADR-880)· το `adaptive` κρίνεται στον ζωγράφο (`coverKeptFraction` ≥ `VIDEO_ADAPTIVE_FIT.minCoverKeptFraction` ⇒ cover, αλλιώς θολό γέμισμα με σμίκρυνση/μεγέθυνση + `contain`). Αλλαγές: `timeline-types.ts` · `paint-layers.ts` · `frame-canvas.ts` (`backdropScratchCanvas`, κοινός `reusableScratch`) · `render-timeline-frame.ts` (μία γραμμή) · `media-constants.ts` (`VIDEO_ADAPTIVE_FIT`, κρίση πράκτορα). Νέο `paint-layers.test.ts`. Χωρίς focal = ίδια καρέ. |
| 2026-12-05 | **§3.21 Κ1α — μεταβάσεις σκηνών (μηχανή).** Μοντέλο handles κεντραρισμένο στο κόψιμο: η διάρκεια του βίντεο, οι υπότιτλοι, ο ήχος, τα κεφάλαια και τα keyframes δεν μετακινούνται. Απορρίφθηκε η επικάλυψη που μικραίνει το βίντεο (εφεδρεία FCP/iMovie όταν λείπει υλικό). Νέα: `scene-transition.ts` (`frameCompositionAt` · `effectiveTransitionSec` · `heldLocalSec` · `sceneBoxOnFrame` · `isInSceneTransition`) · `frame-canvas.ts` (`createFrameCanvas` εκεί + `sceneScratchCanvas`). Αλλαγές: `timeline-types.ts` (`SceneTransitionKind` · `SceneTransition` · `TimelineScene.transitionIn?`) · `timeline-timing.ts` (`timelineSceneSpans`) · `layer-animation.ts` (export `TIMELINE_EASING`) · `render-timeline-frame.ts` · `safe-zone-check.ts` · `cover-frame-candidates.ts` · `captions/caption-cues.ts` · `preflight/text-contrast.ts` · `compose-timeline-video.ts`. Χωρίς μετάβαση = ίδια καρέ. Tests 15 + 5 νέα· 13 suites, 109/109· μεταλλάξεις 2/2. Το UI (Κ1β) περιμένει το κέλυφος `lanes/`. |
| 2026-12-05 | **§3.24 Φάση Α — σχήμα του Reel οντότητας (9:16 · 16:9 · 1:1).** Νέα: `features/video-studio/reel-kit/reel-aspect.ts` (`REEL_ASPECT_CHOICES` · `DEFAULT_REEL_ASPECT` · `reelAspectFileSuffix`) · `components/video-studio/ReelAspectChoice.tsx` (ο ΕΝΑΣ `ChoiceField`, ετικέτα = προορισμός). Αλλαγές: `company-video-timeline` · `listing-video-timeline` (προεπιλογή από το SSoT) · `useCompanyReel` · `useListingReel` (state `aspect`· πηγές από τη βασική κατασκευή ⇒ καμία επαναφόρτωση εικόνων) · `CompanyReelOptions` · `CompanyReelDialog` · `ListingReelDialog` (καρτέλα «Επιλογές βίντεο») · `video-studio.json` el/en (`reelAspect.*` · `listingReel.options` · περιγραφές χωρίς «κάθετο»). Διάταξη αμετάβλητη: `reelSceneKit(profile)` ήδη υπολογίζει περιοχή + μέγεθος ανά σχήμα. Tests: jest 49/49 · snapshots 3 υπάρχοντα 9:16 byte-ταυτόσημα + 8 νέα. ⚠️ Μετάλλαξη ΔΕΝ μετρήθηκε· τα tests ήταν πράσινα από την αρχή, γιατί οι builders δέχονταν ήδη `profile`· το κενό ήταν στα hooks/UI, που ΔΕΝ καλύπτονται από αυτά τα tests. ⏳ καρέ στον browser · Φάση Β (`contain-blur` + σημείο εστίασης). |
| 2026-12-05 | **§3.19 κομμάτι 1 της λωρίδας μουσικής — μοντέλο + μίξη + εξαγωγή + Δ49 (Γ2).** Το `TimelineMusicBed` (ΕΝΑ κομμάτι, πάντα από το 0) αντικαταστάθηκε από `musicClips?: TimelineMusicClip[]`. Χωρίς shim: αποδείχθηκε με grep ότι κανένα αποθηκευμένο `TimelineAudio` δεν υπάρχει (μόνο `useState` + inline δεδομένα tests). Νέο κοινό σχήμα `TimelineAudioClip` (φωνή = το ίδιο). `audio-mix-plan`: ΕΝΑ `placedSpan` για μουσική και φωνή· στάθμη + fades στο `envelope` κάθε πηγής, ducking στο `musicEnvelope` του διαύλου (δύο γειτονικά clips δεν μοιράζονται σημείο καμπύλης). `render-audio-mix`: `envelope` ανά πηγή· το loop ξεκινά πια από το `offsetSec` (κομμένη αρχή). `collectTimelineMusicIds` ⇒ Δ49 για ΠΟΛΛΑ κομμάτια: `TimelineExportPanel.music` / `EngineTabContext.music` = `readonly MusicAsset[]`, ένα `MusicCreditNote` ανά κομμάτι, από το ΙΔΙΟ timeline που μιξάρεται (όχι από το πάνελ). Το πάνελ ήχου βγάζει ΕΝΑ clip [0, τέλος]· η επεξεργασία ανά clip = κομμάτι 2 (⏳, κέλυφος `lanes/` της Α). Tests: `music-lane-mix-plan.test.ts` (νέο: round-trip JSON · κενά · γειτονικά clips · όρια πηγής/loop/κομμένη αρχή · ids Δ49) + `audio-loudness-mix-preflight` · `audio-settings-and-ducking` στο νέο σχήμα. Locale: καμία αλλαγή. **Απόφαση Giorgio για τις πηγές μουσικής** (§3.19 σημ. 1): μόνο CC0/CC-BY (CC-BY ⇒ πλήρες TASL, CHECK 3.69) · κλασική = μόνο CC0/CC-BY **ηχογραφήσεις** (η εκτέλεση δεν είναι κοινό κτήμα) · Musopen/Wikimedia Commons · κατέβασμα και φύλαξη στον δικό μας χώρο (CORS/διαθεσιμότητα · απόδειξη άδειας · αμετάβλητο · ιδιωτικότητα · προμέτρηση έντασης) · επιμελημένη συλλογή ~20–40 · εξαγωγή και χωρίς μουσική · καμία προεπιλογή · φύλαξη στο `public/audio/music` (απόδειξη sha256 της 3.69 στο ευρετήριο git · ίδιο origin · χωρίς tenant) με όριο μεγέθους + AAC ~128 kbps μέσω `transcode`, όχι LFS. |
| 2026-12-05 | **§3.18 σημείο 8 — αντίθεση κειμένου στον ΕΝΑ προέλεγχο** (`text-contrast`, ομάδα «Αναγνωσιμότητα»). Νέα: `lib/color/wcag-contrast.ts` (SSoT αριθμητικής WCAG + `WCAG_LARGE_TEXT`) · `video-composer/preflight/text-contrast.ts` (στόχοι · κατώφλι μεγέθους · κρίση χειρότερου 5% ανά εικονοστοιχείο) · `hooks/media/useTextContrastProbe.ts` · tests `wcag-contrast-parity` · `text-contrast` · `useTextContrastProbe`. Αλλαγές: `render-poster-frame.ts` (εξάγει `sampleTimelineFrame`, ο ΕΝΑΣ ζωγράφος εκτός οθόνης) · `config/media-constants.ts` (`VIDEO_TEXT_REFERENCE_CSS_PX = 320`, WCAG 1.4.10· ⚠️ αύξηση = λιγότερη αυστηρότητα) · `preflight/video-preflight.ts` (input `contrast?`· εύρημα με τη διεύθυνση στρώματος, όπως το safe-zone) · `useVideoPreflight` (5η παράμετρος) · `VideoEditorWorkspace` · `preflight-issue-text.ts` (ομάδα `readability`, κλικ ⇒ καρέ) · `files-media.json` el/en · `lib/landing/hero-legibility.ts` (λεπτό στρώμα, ίδιοι αριθμοί — ADR-881). Δηλωμένο ζεύγος node↔runtime με `scripts/lib/contrast/wcag-contrast.js` + εκτελεστική άγκυρα (ADR-770). Μπαγιάτικα ⚠️ §3.17 (τα tests υπάρχουν) και §3.18 (ο ήχος περνά) διορθώθηκαν. Στοχευμένα jest πράσινα· ⚠️ **δεν** έγινε δοκιμή στον browser. |
| 2026-12-05 | **§3.19 πάνελ ήχου — αριθμοί στη γλώσσα του ανθρώπου.** Το `AudioPanel` τύπωνε `toFixed(1)` («-14.0 LUFS», «0.5″») ενώ ο προέλεγχος τυπώνει «-24,6» ⇒ δύο μορφές για τον ίδιο αριθμό στην ίδια οθόνη. Τώρα `formatNumberIn(i18n.language, …)` (`@/lib/intl-formatting`), ίδια πηγή γλώσσας με τον `PreflightPanel`, με **σταθερό** ένα δεκαδικό (`min=max=1`: ο μετρητής δεν πηδά από «-14,0» σε «-14»). Αφορά ένταση LUFS, κορυφή dBTP, fade in/out. Νέο: `components/video-composer/audio-readout-format.ts` (`formatAudioReadout`). Locale: καμία αλλαγή. Άγκυρα: `__tests__/audio-readout-format.test.ts` (el «-14,0» · en «-14.0» · -14 ⇒ «-14,0»)· μετάλλαξη `toFixed(1)` ⇒ 2/2 κόκκινα. |
| 2026-12-04 | **§3.19 audit των ⏳.** Το «ταβάνι true-peak κόβει την κανονικοποίηση» ⇒ ✅ (το έλυσε ο limiter, ζωντανά −14,0/−1,0). Το `limitedBy: 'true-peak'` μένει ⏳ ζωντανά: έτοιμη δοκιμή με **προσομοιωμένο** σήμα (`page.route` + συνθετικό WAV), με την αριθμητική μετρημένη στο Node (−24,6 LUFS / −1,0 dBTP, `limitedBy`). Αλλαγή κώδικα: καμία. |
| 2026-12-04 | **§3.18 — ο προέλεγχος κρίνει πλέον τον codec, πριν την εξαγωγή.** Το `videoPreflight` δεχόταν `codec?` (κανόνας `codec-not-accepted`, κείμενο στο `preflight-issue-text`), αλλά ο επεξεργαστής δεν τον έδινε ποτέ ⇒ το εύρημα ήταν νεκρό στο UI: browser χωρίς κωδικοποιητή H.264 (εφεδρεία VP9, Μ10) έβγαζε αρχείο που το Instagram δεν δέχεται, χωρίς καμία προειδοποίηση. Νέα: `timelineCodecProbe(timeline)` (`output-bitrate.ts`) = ο ΕΝΑΣ ορισμός του probe (γεωμετρία προφίλ + `outputBitrate`), που τον καλούν **και** το `composeTimelineVideo` **και** το νέο `hooks/media/useEncodableVideoCodec.ts` ⇒ ο προέλεγχος κρίνει τον codec που θα πάρει η εξαγωγή. Το hook ρωτά μία φορά ανά probe, πετά απάντηση γεωμετρίας που άλλαξε ή συνιστώσας που έκλεισε, και αποτυχία ⇒ `undefined` («δεν κρίθηκε», ποτέ ψευδές εύρημα). `useVideoPreflight(…, codec?)` · `VideoEditorWorkspace` τα συνδέει. Καμία νέα UI: το εύρημα εμφανίζεται στην καρτέλα «Προέλεγχος». Tests: `useEncodableVideoCodec.test.tsx` (6) · `captions-and-preflight` +1 (VP9 → Instagram ⇒ `codec-not-accepted`· H.264 / άγνωστος ⇒ τίποτα) · `output-quality-and-platforms` +1 (probe). Μετάλλαξη του φρουρού μπαγιάτικης απάντησης ⇒ 1 κόκκινο. Jest 185/185 (video-composer · video-encoding · useTimelineExport) · 84/84 μετά τη σύνδεση (components/video-composer). ⚠️ **Κενό, δηλωμένο**: η ΣΥΝΔΕΣΗ στο `VideoEditorWorkspace` (μία γραμμή) δεν έχει test — το Workspace δεν έχει καθόλου test· μετάλλαξη εκεί θα έμενε πράσινη. |
| 2026-12-04 | **§3.19 Δ49 — αναφορά δημιουργού μουσικής.** Νέα: `config/music-credit.ts` (+test, καρφίτσα στην πολιτική) · `components/video-composer/MusicCreditNote.tsx`. Αλλαγές: `AudioPanel` · `TimelineExportPanel` (`music?`) · `useVideoEditorTabs` (`EngineTabContext.music?`) · `VideoEditorWorkspace` (`useEditorAudio.track`) · `files-media.json` el/en `media.audio.credit.*`. Πύλη 3.69: `engine.js` `kind.attributed?` + `assets.js` `hasCompleteTasl` (Μ15–Μ18· το Μ15 ΚΟΚΚΙΝΟ πριν από τη διόρθωση). ADR-409 §E · ADR-805 · ADR-956 Δ49. Μεταλλάξεις 4/4. |
| 2026-12-04 | **§3.15 — η παύση σταματά το ρολόι ΣΥΓΧΡΟΝΑ (+1 καρέ μετά το «stop»).** Το `pause()` ζητούσε μόνο `rate = null`· το `cancelAnimationFrame` ερχόταν με το ΕΠΟΜΕΝΟ commit. Ένα rAF ήδη προγραμματισμένο ενδιάμεσα έβρισκε άγκυρα και έκανε `commitFrame` ⇒ η εικόνα προχωρούσε μετά την παύση (εξαγωγή που αναστέλλει player που παίζει · K · κουμπί · κρυμμένη καρτέλα). Το `suspendPlayback` (play/shuttle no-op όσο εξάγει) **ήταν ήδη σωστό** — η διαρροή ήταν κάτω από αυτό, στο `useTimelinePlayback`. Διόρθωση: `pause` μηδενίζει την άγκυρα πριν το `setRate(null)`· το `tick` χωρίς άγκυρα δεν κινεί τίποτα αλλά μένει ζωντανό (pause+play στην ίδια παρτίδα αφήνει `rate` αμετάβλητο ⇒ το effect δεν ξανατρέχει)· το `start` ξαναγκυρώνει αμέσως. Άγκυρα: `src/hooks/media/__tests__/useTimelinePlayback-pause.test.tsx` (χειροκίνητο rAF + ρολόι· κόκκινο πριν: 40→70, 15→45· 4/4 μετά). |
| 2026-12-04 | **§3.18 πάνελ — ζωντανή επαλήθευση στους εξομοιωτές** (headless Chromium, ξενιστής = Reel εταιρείας, ίδιες καρτέλες `ENGINE_TABS`): (α) διακόπτης υποτίτλων ✅ — φεύγουν από την προεπισκόπηση, ο καμβάς δεν ξαναστήνεται, η αναπαραγωγή συνεχίζει χωρίς επιστροφή στο 0 · (β) λήψη SRT/VTT ✅ (έγκυρα αρχεία, ελληνικό κείμενο) · (γ) «Προέλεγχος» ✅ (κενή κατάσταση «Κανένα εύρημα») · (δ) ομάδες + κλικ ευρήματος ⇒ καρέ ⏳ — το Reel εταιρείας δεν έχει ευρήματα, καλύπτεται μόνο από jest · `/admin/video-preview` ⏳ — απαιτεί MFA διαχειριστή. |
| 2026-12-04 | **§3.18 — το πάνελ του Γ1: καρτέλες «Υπότιτλοι» + «Προέλεγχος».** Νέα: `hooks/media/{useCaptionTrack,useVideoPreflight}.ts` · `components/video-composer/{CaptionsPanel,PreflightPanel}.tsx` · `preflight-issue-text.ts` (εξαντλητικό switch χωρίς default, και για τους 4 τύπους ήχου) · `timeline-layer-name.ts` (το ιδιωτικό `layerName` του `SafeZonePanel` → κοινό, μία διατύπωση). Αλλαγές: `captions/caption-cues.ts` (`isCaptionLayer` εξαγόμενο · νέο `withoutCaptions`) · `captions/index.ts` · `editor/useVideoEditorTabs.tsx` (**καταχωρητής `ENGINE_TABS`**: νέα καρτέλα = μία γραμμή + ένα πεδίο του `EngineTabContext`) · `editor/VideoEditorWorkspace.tsx` (`useVideoEditorState`· ο player ζωγραφίζει `captions.displayTimeline`) · `SafeZonePanel.tsx` · `files-media.json` el/en (`media.subtitles.*` · `media.preflight.*` · 2 καρτέλες) · `types/i18n.ts` (γεννήτορας). Tests: `captions-visibility` · `preflight-issue-text` · `video-editor-tabs-registry` · `useTimelinePlayback-retime` (νέο timing ίδιου μήκους ⇒ ίδιο καρέ, συνεχίζει να παίζει). |
| 2026-12-04 | **§3.20 (δ) μέρος 2 — το Reel στον ίδιο χώρο εργασίας.** `CompanyReelDialog`: `Dialog` → `FullscreenOverlay` + `VideoEditorWorkspace` (`exit` close · `autoPlay` · γλώσσα + τρόπος ως πρώτη καρτέλα · κλειδί γλώσσα:τρόπος)· καταστάσεις «όχι έτοιμο» σε απλό πλαίσιο με κεφαλίδα + κλείσιμο. `VideoEditorTopBar`: `VideoEditorExitButton` εξαγόμενο (ένα κουμπί κλεισίματος). ADR-961 Ρ3 · Ρ6. **Αποσύρθηκαν** `TimelineStudioPreview.tsx` + `TimelinePreviewPlayer.tsx` (0 καταναλωτές· αντικαταστάθηκαν από τον `VideoEditorWorkspace` + engine/`PlayerStage`/`PlayerTransport`). Ζωντανή δοκιμή ⏳. |
| 2026-12-04 | **§3.20 (δ) μέρος 1 — δύο ξενιστές + κάτω φύλλο.** Νέα: `editor/video-editor-placement.ts` (ΜΙΑ θέση πάνελ: `panel`/`sheet` από `useIsMobile`) · `editor/VideoEditorSplit.tsx` (`useInspectorHost` = ένας κάτοχος του «φαίνεται;» · `PanelSplit` χωρίς `max-md` κρύψιμο · κάτω `Sheet`). Αλλαγές: `VideoEditorWorkspace` (`exit` link/close αντί `backHref` · `utilities?` · `leadingTabs?` · `autoPlay?` · «Εξαγωγή MP4» ⇒ καρτέλα + `reveal`) · `VideoEditorTopBar` (`VideoEditorExit`) · `useVideoEditorTabs` (η καρτέλα ζει εδώ, επιβιώνει σε αλλαγή πλάτους) · `video-editor-shortcuts` + `useVideoEditorShortcuts` (`isFromOtherSurface`: κανένα πλήκτρο από portal) · `VideoPreviewPageContent`. Πύλη 3.119: `?surface=page\|reel` + στενό 390×844 με ανοιχτό φύλλο + Κ3 «ένα πάνελ» (6 → 11 περιπτώσεις· e2e στο CI). Jest: `video-editor-shortcuts` (+2) · `video-editor-placement` (3) · `video-editor-sheet-escape` (2). Το Reel (μέρος 2) εκκρεμεί. |
| 2026-12-04 | **§3.19 — true-peak limiter (Α+Β συντονιστή) + σύνδεση στον επεξεργαστή.** Νέα: `audio/true-peak-limiter.ts` · `audio/normalize-loudness.ts` · `audio/pcm-gain.ts` (`scaleChannels`, η ΜΙΑ κλιμάκωση PCM) · test `audio-true-peak-limiter` 11. Αλλαγές: `loudness.ts` (`truePeakEnvelope`, ο ΙΔΙΟΣ interpolator) · `render-audio-mix.ts` · `prepare-timeline-audio.ts` (report: `limiterReductionDb` · `limitedBy`) · `preflight/audio-preflight.ts` (`loudness-off-target.limitedBy?`) · `media-constants.ts` (`AUDIO_MIX.limiter` · `limiterCorrectionLu`) · `useTimelineExport` (`audioPending?` ⇒ `audio-pending`) · `TimelineExportPanel`. Σύνδεση: `useTimelineAudioMix` (`audioReportOf`) · `useVideoPreflight` (`audio?`) · `useVideoEditorTabs` (καρτέλα «Ήχος») · `VideoEditorWorkspace` (`useEditorAudio`) · `VideoEditorTopBar` (`exportBlockedReason`) · `preflight-issue-text` (`loudnessLimited`) · locales el/en. Μετάλλαξη look-ahead ⇒ κόκκινο · jest 68/68 · jscpd 0. Ζωντανά ✅ (:3003, Schubert): −14,0 LUFS / −1,0 dBTP · aac 48k 2ch 18,176″ vs avc 18,167″ · 0 AudioContext χωρίς μουσική · Εξαγωγή disabled με ορατή αιτία· το `limitedBy` μόνο jest. |
| 2026-12-04 | **§3.19 — πάνελ ήχου + αναπαραγωγή της ΙΔΙΑΣ μίξης + δοκιμή browser.** Δοκιμή: MP4 με κομμάτι aac 48 kHz 2ch, Δ διάρκειας 0,019″ ✅· εύρημα: ταβάνι true-peak −17,27 LUFS ⇒ ⏳ limiter (επόμενο βήμα). Νέα: `config/music-assets.ts` (πρόσοψη, χωρίς δεύτερο σχήμα) · `audio/audio-settings.ts` · `hooks/media/{useTimelineAudioMix,useMixPlayback}.ts` · `components/video-composer/AudioPanel.tsx` · tests `audio-settings-and-ducking` · `config/__tests__/music-assets` · `useMixPlayback`. Αλλαγές: `media-constants.ts` (`AUDIO_MIX.duckLevelsDb`) · `timeline-types.ts` (`TimelineDuckingLevel` · `TimelineAudio.ducking?`) · `audio-mix-plan.ts` (`duckDepthDb`, `off`) · `prepare-timeline-audio.ts` (`mixTimelineAudio` = ο ΕΝΑΣ δρόμος) · `audio/index.ts` · `useTimelineExport.ts` (`audioAssets?`). 44/44 · jscpd 0. Σύνδεση στον επεξεργαστή + i18n: μετά το commit της Α. |
| 2026-12-04 | **§3.19 Β′ — μουσική + πύλη.** Νέα: `public/audio/music/schubert-d664-andante.m4a` · `src/config/music-assets.json` · `scripts/lib/music-assets/assets.js` (`PROOF_FIELDS` 20) · `scripts/transcode-music-m4a.ps1` · test `music-assets.test.js` 57/57. Αλλαγές: `scripts/check-font-assets.js` (CHECK 3.69, είδη `font`+`music`, ένας φρουρός) · `docs/gates/3.69.md` · `package.json` (`test:font-assets` + music) · ADR-805 changelog. Η πρόσοψη `config/music-assets.ts` έρχεται με την καρτέλα «Ήχος». |
| 2026-12-04 | **§3.19 — Φ3/Γ2: ήχος (πυρήνας).** Νέα: `video-composer/audio/{audio-mix-plan,render-audio-mix,loudness,load-timeline-audio,prepare-timeline-audio,index}.ts` · `preflight/audio-preflight.ts` · `video-encoding/audio-track.ts`. Το μητρώο μουσικής (`config/music-assets.ts`) έρχεται με τη μουσική — κενό μητρώο χωρίς καταναλωτή = νεκρός κώδικας (CHECK 3.22). Αλλαγές: `media-constants.ts` (`AUDIO_ENCODING` · `AUDIO_MIX`) · `timeline-types.ts` (`TimelineAudio` · `VideoTimeline.audio?` · `TimelineAudioAssets`) · `preflight/video-preflight.ts` (4 τύποι ήχου · `audio?`) · `preflight/index.ts` · `video-composer/index.ts` (`export * from './audio'`) · `compose-timeline-video.ts` (`audioAssets?` · `ComposedVideo.audio` · `missingTimelineAudio`) · `load-timeline-assets.ts` (κοινό `fetchTimelineAssetBody`) · `encode-canvas-video.ts` · `video-encoding-types.ts` · `video-encoding/index.ts` · `video-platform-specs.ts` (`PlatformAudioSpec`). Οι προσωρινές θέσεις (`audio-constants.ts` · `timeline-audio-types.ts` · `TimelineWithAudio`) καταργήθηκαν. Καμία νέα βιβλιοθήκη. Tests: `audio-loudness-mix-preflight` 19 (+ η σύνδεση `videoPreflight({ audio })`, μετάλλαξη ⇒ κόκκινο) · `fetch-timeline-asset-body` 5 · σύνολο video-composer + video-encoding + useTimelineExport 158/158 · jscpd:diff 0. Η AudioPanel = καρτέλα της §3.20. Χωρίς δοκιμή browser — με το πάνελ. |
| 2026-12-04 | **§3.20 (γ) — κέλυφος επεξεργαστή υλοποιημένο.** Ομάδα `(studio)` (`AdminPageGate` + `TooltipProvider`, providers μετρημένοι) · κοινή φρουρά `server/admin/admin-page-gate.tsx` (το `(app)/admin/layout.tsx` καταναλωτής, ίδιο DOM) · player σε `use-timeline-player-engine` / `PlayerStage` / `PlayerTransport` χωρίς αλλαγή συμπεριφοράς · `editor/{VideoEditorWorkspace,VideoEditorTopBar,VideoEditorInspector,useVideoEditorTabs,useVideoEditorShortcuts,video-editor-shortcuts}` · `hooks/media/useReferenceReelTimeline` · `STORAGE_KEYS.VIDEO_EDITOR_INSPECTOR_COLUMN` (ανά συσκευή) · locales `media.editor.*` · πύλη **CHECK 3.119** «καμία κύλιση» (harness + spec + project + workflow + tier + `docs/gates/3.119.md`). Jest: `suspend-playback` · `video-editor-shortcuts` · `admin-page-gate`. |
| 2026-12-04 | **§3.20 — διάταξη επεξεργαστή (απόφαση, χωρίς κώδικα).** Εύρημα Giorgio: η `/admin/video-preview` είναι στοίβα με μεγάλη κύλιση μέσα σε δύο πλευρικές μπάρες. Απόφαση κατά Clipchamp · Canva · Figma: χώρος εργασίας `100dvh` χωρίς κύλιση σελίδας, εκτός κελύφους της εφαρμογής, σκηνή που χωρά · πάνελ ιδιοτήτων δεξιά με καρτέλες · μεταφορά + λωρίδα κάτω · Εξαγωγή πάνω δεξιά· ΕΝΑ κέλυφος και για το Reel (ADR-961, αντί για Dialog)· μετρημένο «καμία κύλιση» σε 3 αναλύσεις. Status: §3.17/§3.18 → commit `6a177d7dae`. |
| 2026-12-04 | **§3.18 — Φ3/Γ1: υπότιτλοι (εμφανίσεις · SRT/VTT) και ο ΕΝΑΣ προέλεγχος.** Νέα: `video-composer/captions/{caption-chunks,caption-cues,caption-files,index}.ts` · `video-composer/preflight/{video-preflight,index}.ts`. Αλλαγές: `media-constants.ts` (`VIDEO_CAPTION_RULES`) · `timeline-types.ts` (`TimelineTextLayer.role?: 'caption'`) · `video-composer/index.ts` (2 εξαγωγές) · ADR-956 προσαρμογέας εταιρείας: `company-video-captions.ts` → λεπτό στρώμα πάνω στη μηχανή · `company-video-frame.ts` (οι κανόνες ανάγνωσης έφυγαν από το `COMPANY_VIDEO_TIMING`) · `company-video-scenes.ts` (`lineHeight` στο `CaptionFrame`, `role: 'caption'` στις διαδοχικές εμφανίσεις). Καμία νέα βιβλιοθήκη. Tests (Giorgio «ΝΑΙ»): νέο `captions-and-preflight.test.ts` **12/12** · τα υπάρχοντα του προσαρμογέα εταιρείας **19/19** (η μεταφορά δεν άλλαξε συμπεριφορά) · μετάλλαξη «χωρίς το φίλτρο `role`» ⇒ κόκκινο. Χωρίς commit. |
| 2026-12-04 | **§3.17 — Στάδιο 3 της προεπισκόπησης: λωρίδα μικρογραφιών · ανάλυση αναπαραγωγής · reduced motion.** Νέα: `video-composer/{filmstrip-frames,playback-resolution}.ts` · `hooks/media/{useFilmstrip,usePlaybackResolution,useTimelineFramePainter}.ts` · `components/video-composer/{TimelineFilmstrip,PlaybackResolutionSelect,TimelineStudioPreview}.tsx` · `filmstrip-pointer.ts`. Αλλαγές: `cover-frame-candidates.ts` (εξαγόμενο `settledLayerCount`) · `index.ts` (2 εξαγωγές) · `TimelinePreviewPlayer.tsx` (`autoPlay` · αναστολή play/shuttle όσο `suspended` · λωρίδα · ανάλυση · ↑/↓) · `TimelinePlayerControls.tsx` (`playDisabled` · `trailing`) · `timeline-player-shortcuts.ts` (`cut` + `adjacentCutFrame`) · `usePosterFrame.ts` (τοπικό `yieldToBrowser` → `sleep(0)` του `lib/async-utils`) · `VideoPreviewPageContent.tsx` (`ReadyPreview` → `TimelineStudioPreview`) · `files-media.json` el/en (`media.playback.*` · `videoPreviewPage.shortcuts`). Χωρίς tests/browser ακόμη. Χωρίς commit. |
| 2026-12-04 | **§3.16 — ζώνες ασφαλείας + εξώφυλλο στην προεπισκόπηση (Στάδιο 2, σημεία 6+7).** Νέα: `video-composer/cover-frame-candidates.ts` · `render-poster-frame.ts` · `hooks/media/useSafeZones.ts` · `usePosterFrame.ts` · `components/video-composer/SafeZoneOverlay.tsx` · `SafeZonePanel.tsx` · `PosterFramePicker.tsx` · tests `safe-zone-intrusions` · `cover-frame-candidates`. Αλλαγές: `safe-zone-check.ts` (`safeZoneIntrusionsAt` + κοινός βοηθός `forEachIntrusion`) · `image-quality-metrics.ts` (`laplacianVariance`) · `video-poster-frame.ts` (`VIDEO_POSTER_QUALITY` εξάγεται · `posterFrameSize` με `maxEdge`) · `index.ts` · `TimelinePreviewPlayer.tsx` (`renderOverlay` · `renderTools`) · `VideoPreviewPageContent.tsx` (`ReadyPreview`) · `files-media.json` el/en · Status · §3.12 «Καταναλωτές». Tests 22/22 + 13/13. Εκτός: προεπισκόπηση κοπής (καμία επίσημη πηγή). Χωρίς commit. |
| 2026-12-04 | **§3.15 — εξαγωγή MP4 από την προεπισκόπηση (Στάδιο 2, σημείο 8).** Νέα: `hooks/media/useTimelineExport.ts` · `components/video-composer/TimelineExportPanel.tsx`. Αλλαγές: `TimelinePreviewPlayer.tsx` (prop `suspended`) · `VideoPreviewPageContent.tsx` (`ReadyPreview`) · `files-media.json` el/en (`media.videoExport.*`). Χωρίς tests/browser ακόμη. Τα σημεία 6–7 (ζώνες · εξώφυλλο) → §3.16, παράλληλη συνεδρία. |
| 2026-12-04 | **§3.14 — οθόνη προεπισκόπησης, Στάδιο 1.** Νέα: `video-composer/playback-clock.ts` · `load-timeline-assets.ts` · `reference-reel.ts` (εξάγονται από το `index.ts`) · `hooks/media/useTimelinePlayback.ts` · `useTimelineAssets.ts` · `components/video-composer/{TimelinePreviewPlayer,TimelinePlayerControls}.tsx` + `timeline-player-shortcuts.ts` · `components/admin/pages/VideoPreviewPageContent.tsx` · `app/(app)/admin/video-preview/{page,error}.tsx` · 2 tests. Αλλαγές: κωδικός `asset-unavailable` στο `timeline-errors.ts` · το harness του §3.13 χτίζει το χρονολόγιο και φορτώνει τα assets από το κοινό reel (ίδιο αποτέλεσμα) · `TimelineScrubber` → `components/ui/media/timeline-scrubber.tsx` (ADR-682) + `thumbAriaValueText` στο `slider.tsx` · `AdminRoutes.AdminVideoPreview` + στοιχείο πλευρικής μπάρας (super-admin) · locales `files-media` (`timelinePlayer` · `videoPreviewPage` · `referenceReel`) + `admin` (`sidebar.nav.videoPreview`) · ξαναπαράχθηκε το i18n shell slice. 42/42 tests πράσινα· όχι ακόμη στον browser. |
| 2026-12-03 | **§3.13 — σχέδιο keyframes στον κοινό κωδικοποιητή + keyframe σε κάθε αλλαγή σκηνής + όργανο μέτρησης.** Νέα: `video-encoding/key-frame-plan.ts` (+ test) · `video-encoding/read-encoded-video.ts` · `lib/media/image-quality-metrics.ts` (+ test) · `app/(bare)/test-harness/keyframe-measurement/*`. Αλλαγές: `encode-canvas-video.ts` (ρητό `keyFrame` ανά καρέ από το σχέδιο· `keyFrameIntervalSec` > 0) · `video-encoding-types.ts` (`requiredKeyFrames` · `keyFrameIntervalSec`) · `timeline-timing.ts` `sceneCutFrames` (+ tests) · `compose-timeline-video.ts` (αλλαγές σκηνής στον κωδικοποιητή · `measurementOverrides` · εξαγόμενο `createFrameCanvas`) · barrels. Το 3D (ADR-366) δεν περνά αλλαγές σκηνής ⇒ ίδιο πλέγμα 1″ με πριν. **Μέτρηση + απόφαση Giorgio: `keyFrameIntervalSec` 1 → 2** (`media-constants.ts`) — 2″ = ίδια ποιότητα με 1″ στο −17% μέγεθος· πίνακας στο §3.13. |
| 2026-12-03 | **§3.12 — bitrate από τον επίσημο πίνακα του YouTube · όρια και ζώνες ασφαλείας ανά πλατφόρμα, από τις ίδιες τις πλατφόρμες.** `VIDEO_BITRATE_LADDER` (`media-constants.ts`) + `outputBitrate()` — 1080p30 = 8 Mbps (ήταν 5), το `composeTimelineVideo` το περνά σε ανίχνευση και κωδικοποίηση και το επιστρέφει (`ComposedVideo.bitrate`). Νέο `src/config/video-platform-specs.ts` (YouTube Shorts · Instagram Reels · Facebook Reels · TikTok, με πηγή/απόδειξη/ημερομηνία ανά τιμή). Νέα `safe-zone-check.ts` (χρονικά διαστήματα εισβολής ανά στρώμα × πλατφόρμα, με την ίδια `animatedBox` του αποδοτή — έγινε εξαγόμενη) και `platform-constraints.ts`. Ζώνη TikTok μετρημένη από το επίσημο πρότυπο: **όχι ορθογώνιο**. Test: `output-quality-and-platforms.test.ts` — ⏳ **δεν έτρεξε** (περιμένει έγκριση Giorgio). |
| 2026-12-03 | **Φ2 (πυρήνας) — χρονολόγιο σκηνών και ντετερμινιστικός αποδοτής καρέ** (Δ35 · Μ4 · Μ5 · Μ9.1 · Μ9.2 · Μ9.5). **Μ5**: τα `text-wrap-lines.ts` + `line-break-opportunities.ts` + `text-fit.ts` μεταφέρθηκαν από το `dxf-viewer/bim/text/` στο `src/lib/text/`, και το `bezier-easing.ts` από το `dxf-viewer/bim-3d/viewport/` στο `src/lib/motion/`, μαζί με τα tests τους. Οι 7 εισαγωγείς του `dxf-viewer` άλλαξαν. Το `text-layout.ts` προβάλλεται στις Cloud Functions, άρα εισάγει με **σχετική** διαδρομή, γιατί το `@/` δεν λύνεται εκεί. Το `.functions-projection.json` δείχνει πλέον `lib/text/text-fit.ts` και ο γεννήτορας ξανάτρεξε (CHECK 3.93). **Νέο `src/lib/media/video-composer/`**: (α) `timeline-types.ts`: σχήμα v1, κεφάλαια από την αρχή, γεωμετρία σε κλάσματα του καρέ, στρώματα text/image/rect, μεταβάσεις fade/slide/scale· (β) `timeline-timing.ts`: διάρκεια, καρέ, «ποια σκηνή στο t», κεφάλαια YouTube `m:ss`· (γ) `layer-animation.ts`: καμπύλες μόνο από το `@/lib/motion/easing`· (δ) `paint-layers.ts` + `render-timeline-frame.ts`: **ίδια** συνάρτηση για προεπισκόπηση και εξαγωγή (Δ20α), αναδίπλωση με το κοινό `wrapTextToLines`, και ελλιπές asset = τυποποιημένο σφάλμα, ποτέ μισό καρέ· (ε) `compose-timeline-video.ts`: χρονολόγιο → MP4 πάνω στο **κοινό** `encodeCanvasVideo`, με ανίχνευση codec στη γεωμετρία του προφίλ· (στ) `timeline-errors.ts`. **Μ9.2**: `VIDEO_OUTPUT_PROFILES` στο `media-constants.ts` (reel/short 1080×1920 · long 1920×1080 · square 1080×1080 · 30 fps). ⏳ **Δεν αποφασίστηκαν** bitrate και μέγιστη διάρκεια ανά προφίλ: όλα κωδικοποιούν στο `defaultBitrate`. ⏳ Επίσης ανοιχτά: ζώνες ασφαλείας (Δ5/Δ36, τιμές προς απόφαση), ήχος/SRT (Φ3), προσαρμογέας εταιρείας (ADR-956, Λωρίδα Β). Tests (Giorgio «ναι σε όλα»): `timeline-timing` · `layer-animation` · `render-timeline-frame` + τα μετακομισμένα: **65/65** ✅· ολόκληρα τα `dxf-viewer/bim/{table,text}` · `ui/table-cell-editor` · `bim-3d/animation`: **249 suites, 4343/4343** ✅. Μητρώο: module `video-composer` (μόνο η πόρτα `@/lib/media/video-composer`) + απόδειξη στο `pattern-proofs.js` (`test:registry-golden` 384/384 ✅) + γραμμή στο `centralized-systems/README.md`. Changelog «μετακόμισε» στα ADR-366 · ADR-753 · SPEC-739-CHANGELOG (οι παλιές διαδρομές στις ιστορικές γραμμές μένουν ως έχουν). |
| 2026-12-03 | **§3.10 Φ1 — η στατική απόδοση έχει όνομα · ο σκοπός της καρτέλας δεν γράφεται ως ωμό κλειδί.** Η απόδοση ονομαζόταν «Φωτογραφίες purposes.photo»: χωρίς τίτλο ο builder έγραφε κατηγορία + σκοπό, και ο σκοπός της καρτέλας (`photo`) δεν έχει ετικέτα. **Κλάση, όχι δείγμα**: το ίδιο ίσχυε για κάθε φωτογραφία/βίντεο έργου χωρίς τίτλο και για τους σκοπούς `${prefix}-${purposeKey}` (`parking-photo` · `storage-video` · `dossier-document`). (α) `render-output-writer.ts`: `RenderOutputConfig.title` → `publishProjectRenderFile('still', …, title)` («Απόδοση 3D 1920×1080», `bim3d:render.output.title`). (β) `isRoutingPurpose()` στο `file-display-name-utils.ts`, **παραγόμενο** από τα `PHOTOS/VIDEOS/DOCUMENTS_MEDIA_CONFIG.purposeKey`: ο builder (`file-display-name-core.ts`) και το `useFileDisplayName` γράφουν μόνο την κατηγορία. (γ) `useFileDisplayName`: εγγραφή με `customTitle` δεν ξαναμεταφράζεται (το hook αντικαθιστούσε τον τίτλο του ανθρώπου με «κατηγορία + σκοπό»). Test: `file-display-name-routing-purpose.test.ts` με φρουρό κλειστού κόσμου (κανένας σκοπός με ετικέτα δεν είναι routing). ⚠️ Τα ήδη αποθηκευμένα `displayName` δεν ξαναγράφονται· η οθόνη τα διορθώνει μέσω του hook. |
| 2026-12-03 | **§3.11 — καθάρισμα SSoT διαδρομής δουλειάς.** Τα `createRenderJob` / `deleteRenderJob` του `bim-animations.service.ts` χρησιμοποιούν πλέον το `renderJobRef` (όπως όλες οι άλλες πράξεις της δουλειάς) αντί για δική τους κατασκευή της διαδρομής `bim_animations/{id}/render_jobs/{jobId}`. Καμία αλλαγή συμπεριφοράς. |
| 2026-12-02 | **§3.11 — η ουρά αποδόσεων ανήκει στο έργο και επιβιώνει το reload· κάθε δουλειά είναι μίσθωση.** Νέα: `render-job-lease.ts` (Web Locks για τον ίδιο browser + heartbeat για άλλη συσκευή, fencing token) · `render-queue-sync.ts` (`subscribeByProject` + `subscribeRenderJobs`, reaper, heartbeat) · `render-queue-reconcile.ts` (καθαρή συμφιλίωση) · `render-queue-commands.ts` (επανάληψη/αφαίρεση/καθαρισμός και στο Firestore). `RenderJobDoc`: `spec` · `leaseToken` · `leaseDevice` · `heartbeatAt`· `BimAnimationsService`: `getRenderJob` · `updateRenderJobFenced` · `requeueRenderJob` · `reapRenderJob` (το ΕΝΑ `renderJobUpdates`). `JobRecord.lease`· `hydrateFromFirestore(snapshot)`· ο processor πιάνει μόνο `queued`+`mine`, αποδίδει το στιγμιότυπο, γράφει κάθε τελική κατάσταση fenced (και την αποτυχία, που πριν δεν γραφόταν). 🔴 **Υπάρχον σφάλμα διορθώθηκε**: η «συνέχεια» έβγαζε βίντεο χωρίς αρχή ⇒ πάντα από το καρέ 0, ετικέτα «Διακόπηκε». `animationConfigOf` · `renderFrameCount` (SSoT, το `selectAnimationConfig` τα ζητά). `DXF_TIMING.persist.RENDER_LEASE_HEARTBEAT/TTL`. el+en `bim3d.json`. Κανόνες Firestore/Storage, `video-encoding/*`, `withActiveRenderJob`: ανέγγιχτα. |
| 2026-12-02 | **§3.10 Φ1 — η στατική απόδοση 3D γίνεται φωτογραφία του έργου.** Η «αποθήκευση στο έργο» δεν πέτυχε ποτέ (`bim_renders` χωρίς κανόνα Firestore ⇒ default-deny· 0 έγγραφα, 0 ορφανά στο Storage). `render-project-file.ts` γενικεύτηκε σε βίντεο+εικόνα (`PROJECT_RENDER_DESTINATIONS` · `projectRenderFileSpec` · `publishProjectRenderFile`, το API της κίνησης αμετάβλητο). `render-output-writer.ts` ξαναγράφτηκε πάνω στον αγωγό, με `RenderOutputResult`/`ProjectSaveState` και εφεδρεία λήψης. Νέο `render-output-notice.ts` + ειδοποίηση στο `use-bim3d-render-controls.ts` (el+en `render.completion.*`, `render.destination.project`· `src/types/i18n.ts` ξαναπαράχθηκε). `start-final-render.ts` · `ThreeJsSceneManager.ts`: τύποι `FinalRenderTarget`/`FinalRenderResult`. `RENDER_STILL.projectStillMaxBytes` (2 GiB) ⇔ `isProjectRenderStillUpload()` στο `storage.rules`. Αφαιρέθηκαν `BIM_RENDERS` · `bimrnd`/`generateBimRenderId` · `'bim_renders'` (mcp-server). Tests: 4 jest αρχεία (34/34 ✅) + Ζ1–Ζ6 στη σουίτα emulator (**δεν** έτρεξε τοπικά: δεν υπάρχει Firebase CLI — τρέχει στο CI). Έρευνα 7 προϊόντων. Φ2–Φ5 εγκρίθηκαν. |
| 2026-12-02 | **Φ1 — expand/contract της παλιάς διαδρομής ολοκληρώθηκε** (§3.7). Σβήστηκαν τα 5 δοκιμαστικά MP4 του `bim_animations/…/renders/` (`gcloud storage rm`, Giorgio) · αφαιρέθηκε το μπλοκ `bim_animation_renders` από το `storage.rules` και η γραμμή του από το `coverage-manifest.ts` ⇒ default-deny · η άγκυρα `project-video-storage-ceiling.test.ts` απαιτεί να μην ξαναεμφανιστεί. |
| 2026-12-02 | **Μ10 Φάση 1 — σημείωση συμβατότητας VP9 στη γραμμή της δουλειάς** (§3.9). Ο codec γίνεται πεδίο της δουλειάς (`RenderJobDoc.codec` · `JobRecord.codec` · `UpdateRenderJobInput.codec`) και γράφεται μαζί με το `done`· το hydrate τον φέρνει από το Firestore (⚠️ το hydrate δεν έχει ακόμη καλούντα στην παραγωγή — §3.9). Ζωντανή επαλήθευση: VP9 (προσομοίωση) ⇒ σημείωση + tooltip, `codec: "vp9"` στο Firestore· H.264 ⇒ καμία σημείωση. Νέο `render-codec-notice.ts` (SSoT «θέλει σημείωση;»). `RenderQueuePanel`: γραμμή προειδοποίησης με εικονίδιο + κείμενο + tooltip (el+en `bim3d.json` › `animation.queue.codecNotice`). Άγκυρες: `render-codec-notice.test.ts` + 6 περιπτώσεις στο `render-queue-store.test.ts`. Έρευνα 2 γύρων (§6). Φάσεις 2 (υπόδειξη πριν την απόδοση) και 3 (codec στο `FileRecord` μέσω `mp4-boxes`) εκκρεμούν. |
| 2026-12-02 | **Φ1 — η ενεργή δουλειά της ουράς είναι μίσθωση** (§3.8). Διορθώθηκε το σφάλμα που προϋπήρχε: οι πρόωρες έξοδοι του `processJob` (codec · `no-frames`) άφηναν κολλημένο το `activeJobId`, οπότε η ουρά σταματούσε και η σίγαση του §3.6 δεν έληγε. Νέο `withActiveRenderJob` στο `RenderQueueStore.ts`: πιάνει τη θέση, καταχωρίζει τον `AbortController` και απελευθερώνει και τα δύο στο `finally`, με compare-and-release. Το `processJob` έσπασε σε `preflightJob` · `runClaimedJob` · `renderBlob` · `createProgressReporter` · `completeJob`, καθένα ≤ 40 γραμμές. Η σκηνή διαβάζεται τη στιγμή της κωδικοποίησης (`viewport-missing` αντί για `unknown`). Άγκυρα: 5 περιπτώσεις στο `render-queue-store.test.ts`. |
| 2026-12-02 | **Φ1 — η απόδοση γίνεται αρχείο του έργου** (§3.7). Νέα: `bim-3d/animation/render-project-file.ts` (πάνω στο `uploadEntityFile`) · `lib/media/video-encoding/estimate-output-bytes.ts` · 4 tests (`render-project-file` · `estimate-output-bytes` · `project-video-storage-ceiling` + Ε1–Ε5 στη σουίτα emulator). `animation-queue-processor.ts`: έλεγχος μεγέθους πριν/μετά, `outputAssetId = fileId`, `userId`/`userName` στο πλαίσιο. `RenderQueueStore`: `blobUrl`/`storagePath` → `fileId`. `RenderQueuePanel`: λήψη μέσω `useFileDownload` (`?fileId=`). `render-failure.ts`: `output-too-large` · `upload-failed` · `RenderPublishError` · `renderFailureI18nParams` (el+en `bim3d.json`). `VIDEO_ENCODING`: `projectVideoMaxBytes` (2 GiB) · `containerOverhead`. `storage.rules`: σκέλος `isProjectVideoUpload()`· εγγραφή στο `bim_animation_renders` κλειστή. Αφαιρέθηκε το `buildBimAnimationRenderPath`. Έρευνα: Autodesk Docs/Drive 5 TB ανά αρχείο. |
| 2026-12-02 | **Φ1 — σιωπή μετρήσεων απόδοσης όσο τρέχει απόδοση βίντεο** (§3.6). Νέο `offline-render-probe.ts`· το `PerformanceCollector.tick` δεν τροφοδοτεί κανέναν καταναλωτή (ειδοποίηση FPS · baseline/παλινδρόμηση · τηλεμετρία) όσο `RenderQueueStore.activeJobId !== null`, και μηδενίζει τα παράθυρα. Tests 23/23 · επαληθευμένο στον browser (HUD σταθερό όσο αποδίδει). |
| 2026-12-02 | **Φ1 — η «Λήψη MP4» κατεβάζει, δεν πλοηγεί** (§3.5). `animation-queue-processor.ts`: το `uploadRenderBlob` γράφει `contentDisposition` (`attachmentDisposition`, SSoT `lib/http/content-disposition`) στα μεταδεδομένα του αντικειμένου. Απορρίφθηκε το `useFileDownload` (είσοδος `?url=` = κληρονομιά). |
| 2026-12-02 | **Φ1 — το έργο της εξαγωγής = το έργο του ανοιχτού εγγράφου** (§3.4). Νέα: `resolveActiveProjectScope` (`level-floor-resolution.ts`) · `hooks/useActiveProjectScope.ts` · `__tests__/render-failure.test.ts` · `bim-3d/comments/use-bim-comment-scope.ts` (κοινό πλαίσιο χρήστη/εταιρείας/έργου της λίστας και της καρτέλας σχολίων — το `jscpd:diff` έπιασε τα δύο ως δίδυμα)· tests του resolver στο `resolve-active-project-id.test.ts`. Μεταφέρθηκαν 8 καταναλωτές από τον διάλογο (`BimViewport3DInner` · `CommentListPanel` · `BimCommentsTab` · `PolygonMaterialPanel` · `PrintHost` · `UnifiedPerformanceHudLeaf` · `useSpecialTools-placement-tools` · `BimPropertiesShell`) και 11 από `saveContext`/αντίγραφα της αλυσίδας (`DxfViewerTopBar` · `DxfViewerContent` · `DxfViewerDialogs` · `dxf-special-actions` · `ImportedMeshImportDialog` · `TopoGeoReferenceSection` · `useMesh3dImport` · `useFrameProfileCatalog` · `useOpeningMaterialCatalog` · `opening-frame-profile-library-widget`). `render-failure.ts`: 3 κωδικοί αντί για `context-missing` (el+en `bim3d.json`, `src/types/i18n.ts` ξαναπαράχθηκε). Μητρώο: module `viewer-project-scope` + απόδειξη pattern. |
| 2026-12-02 | **Φ1 — ανθεκτικός κωδικοποιητής** (§3.1–§3.3). Νέα: `canvas-frame-readback.ts` · `encoder-step-guard.ts` · `video-encoding-errors.ts` + 2 tests. `encode-canvas-video.ts`: `CanvasSource` → `VideoSampleSource` με καρέ από ανάγνωση στη CPU, φρουρός σε κάθε βήμα, `cancel()` με προθεσμία, τυποποιημένα σφάλματα. `video-codec-detection.ts`: `VideoEncodingError` αντί για ωμό `Error` (τα `video-codec-detection.test.ts` και `mp4-exporter.test.ts` ελέγχουν πλέον `code`, όχι κείμενο). `VIDEO_ENCODING` + `hardwareAcceleration` · `stallTimeoutMs` · `cancelTimeoutMs`. Καταναλωτής 3D: η ουρά αποθηκεύει **κωδικό** αποτυχίας (`render-failure.ts`) και το panel και το toast τον μεταφράζουν (`animation.queue.error.*`, el+en) — ADR-366. Αιτία μετρημένη σε AMD HD 5450 (`HANDOFFS/2026-12-02_ADR-957_video-encoder_handoff-4.md` §1). Εκτός εμβέλειας: ανάκαμψη του 3D μετά από απώλεια WebGL (ξεχωριστή εργασία). |
| 2026-12-01 | **Φ1 — κοινός κωδικοποιητής MP4** (Μ1 · Μ2 · Μ3 · Μ6 · Μ10). Νέο `src/lib/media/video-encoding/` (`index` · `video-encoding-types` · `video-codec-detection` · `encode-canvas-video` + test). `VIDEO_ENCODING` στο `media-constants.ts`. Το 3D `MP4Exporter.ts` (ADR-366 C.1.c) ξαναγράφτηκε ως πηγή καρέ πάνω στο κοινό στρώμα, με αμετάβλητο δημόσιο API· ο `animation-queue-processor` ανιχνεύει codec στη διάσταση εξαγωγής. Μητρώο: module `video-encoding` (επιβάλλει τον όρο 3 του §4.1: `mediabunny`/`mp4-muxer` μόνο μέσα στον φάκελο) + απόδειξη pattern + γραμμή στο `centralized-systems/README.md`. **Ευρήματα από τον κώδικα του Mediabunny:** (α) `new Quality(n)` με σκέτο αριθμό = **ποιοτικό επίπεδο 0…1**, όχι bitrate ⇒ `new Quality({ bitrate })`· (β) το `canEncodeVideo` απομνημονεύει το αποτέλεσμα ανά ρύθμιση για όλη τη ζωή του module ⇒ τα tests φορτώνουν φρέσκο module (`jest.resetModules`)· (γ) το πακέτο έχει CJS `require` export ⇒ καμία αλλαγή στο `transformIgnorePatterns` του jest. Τα 3 προφίλ του Μ9 **δεν** μπήκαν (bitrate ανά προφίλ μη αποφασισμένο) → Φ2. Η σημείωση VP9 στον χρήστη (Μ10) → χωριστό βήμα. Το `mp4-muxer` αφαιρέθηκε (`pnpm remove -w`): `package.json` + `pnpm-lock.yaml` (μόνο οι γραμμές του `mp4-muxer` και της εξάρτησής του `@types/wicg-file-system-access`· μια παράπλευρη αλλαγή `link:`→`file:` του `@geo-alert/core` που έκανε το pnpm 9.14 **επαναφέρθηκε**, ελεγμένο με `pnpm install --frozen-lockfile`) + `public/third-party/*` (1088 → 1086 στοιχεία). Ο όρος 4 (κείμενο MPL στο NOTICES) ελέγχεται όταν το CI ξανασπείρει το `.third-party-surfaces.json`, τώρα που ο κώδικας εισάγει το πακέτο. |
| 2026-12-01 | **Εγκατάσταση** `mediabunny@1.66.5` (σταθερή, `pnpm add -w`) + εξάρτηση τύπων `@types/dom-webcodecs@0.1.13` (MIT) · εξαίρεση `mediabunny-mpl` στο `.license-policy.json` με τους 5 όρους του §4.1 · `public/third-party/*` ξαναπαράχθηκαν (commit `e512c9376d`). |
| 2026-12-01 | §4.1 (Giorgio): η εξαίρεση `mediabunny-mpl` **αφαιρέθηκε** από το `.license-policy.json` και μπαίνει στην εγκατάσταση. Πριν από αυτήν μπλόκαρε το CHECK 3.84 άλλων commits (NOTICES μπαγιάτικο). Η Μ6 μένει σε ισχύ. |
| 2026-12-01 | Μ10 ✅ (Giorgio): η εφεδρεία VP9-σε-MP4 της εξαγωγής 3D μένει, με σημείωση για τη συμβατότητα με τα social· απορρίφθηκαν η κατάργηση και το `.webm`. |
| 2026-12-01 | Μ9 ✅ (Giorgio): ίδια μηχανή, κεφάλαια στο σχήμα, 3 προφίλ, παραγωγή ανά κεφάλαιο, μεγάλα στον server, μετά τη Μ7 — §4.5. |
| 2026-12-01 | §4.5 + Μ9 (ανοιχτό): τι αλλάζει για τη μηχανή με τα μεγάλα βίντεο 16:9 του YouTube (ADR-956 Δ39–Δ41). |
| 2026-12-01 | Μ6 ✅ (Giorgio): muxer = Mediabunny (MPL-2.0) με εξαίρεση N.5 — όροι στο §4.1. |
| 2026-12-01 | Μ1–Μ5, Μ7, Μ8 ✅ (Giorgio). Μ6 (muxer) ανοιχτό. Το ADR μπήκε στο `adr-index.md` (γεννήτορας). |
| 2026-12-01 | Δημιουργία (θυγατρικό ADR-956 §10). SSoT audit (grep) υπαρχόντων · αρχιτεκτονική 3 στρωμάτων · έρευνα: `mp4-muxer` αποσυρμένο → Mediabunny MPL-2.0 (απόφαση N.5) · H.264 σε headless Chrome = μέτρηση · C2PA (c2pa-rs MIT/Apache, `@contentauth/c2pa-node` MIT). |
| 2026-12-02 | **Φ1 — η ανίχνευση codec ρωτά με το ΙΔΙΟ `hardwareAcceleration` της κωδικοποίησης** (§3.1 · Μ10). Το `video-codec-detection.ts` ρωτούσε τον browser χωρίς ρύθμιση επιτάχυνσης (no-preference), ενώ η κωδικοποίηση περνά `VIDEO_ENCODING.hardwareAcceleration` (`prefer-software`) ⇒ σε browser χωρίς software H.264 η ανίχνευση έλεγε «H.264» και η κωδικοποίηση αποτύγχανε αντί να πέσει σε VP9. Πλέον καλεί `canEncodeVideo` ανά codec της `codecPreference` με τη ρύθμιση του `VIDEO_ENCODING` (μία πηγή)· το `getFirstEncodableVideoCodec` την προωθεί στον χρόνο εκτέλεσης αλλά **δεν** τη δηλώνει στον τύπο του (Mediabunny 1.66.5), ενώ το `canEncodeVideo` τη δέχεται μέσω `VideoEncodingAdditionalOptions` και τη φτάνει ως το `VideoEncoder.isConfigSupported`. Άγκυρα: `video-codec-detection.test.ts` («probes with the SAME hardwareAcceleration…»). *(Γραμμή στο τέλος του πίνακα επίτηδες: εκκρεμής παράλληλη αλλαγή στην κορυφή.)* |
