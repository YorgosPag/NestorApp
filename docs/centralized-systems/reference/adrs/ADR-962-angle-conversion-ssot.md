# ADR-962 — ΕΝΑ SSoT μετατροπής μοιρών ↔ ακτινίων (`src/lib/geometry/angle.ts`)

| | |
|---|---|
| **Status** | 📝 **ΣΕ ΥΛΟΠΟΙΗΣΗ** (εκστρατεία τύπου LSC). Φ1·Π1 `src/lib` + `src/services` ✅ (σε αυτό το commit) · σκάλα `pitch` (ανοχή γωνίας) ⏳ · παρτίδες `dxf-viewer` ⏳ · Φ2 (μορφές Δ/Ε) ⏳ · πύλη `angle-conversion` ⏳ |
| **Ημερομηνία** | 2026-12-06 |
| **Σχετικά** | ADR-068 / ADR-077 / ADR-134 (κανονικοποίηση και σταθερές γωνίας στο ίδιο αρχείο) · ADR-188 §6.1.1 (`point-rotation`, ίδια μέθοδος golden) · ADR-929 Φ0 / ADR-340 (`affine-2x3`, `golden-bits`) · ADR-749 (μία μηχανή SSoT, registry-golden) · ADR-884 §4.8 (γιατί το `angle.ts` ζει στο `src/lib` χωρίς εισαγωγές) · ADR-874 / CHECK 3.93 (προβολή Cloud Functions) |
| **Αφορμή** | Εντολή Giorgio μέσω συντονιστή (2026-12-06). Σχέδιο: `HANDOFFS/2026-12-06_angle-conversion-ssot_plan.md` |

---

## 1. Το πρόβλημα

Η μετατροπή είχε **ένα** SSoT (`degToRad` · `radToDeg` · `DEGREES_TO_RADIANS` · `RADIANS_TO_DEGREES`) με 114 καταναλωτές. Ταυτόχρονα όμως **~215 αρχεία** την ξαναέγραφαν μόνα τους (grep 2026-12-06· εκτός tests):

| Μορφή | Πλήθος | Ίδιο bit με το SSoT; |
|---|---|---|
| Α: τοπική σταθερά `DEG_TO_RAD` / `RAD2DEG` / … `= π/180` | 68 δηλώσεις / ~61 αρχεία | ΝΑΙ |
| Β: άλλο όνομα (`DEG`, `WINDER_DEG2RAD`, …) | ~8 | ΝΑΙ |
| Γ: `x * (π/180)` | 33 | ΝΑΙ |
| Δ: `(x·π)/180` | ~120 γραμμές | ΟΧΙ: ≤1 ulp, άλλο bit στο ~26–28% των εισόδων |
| Ε: `(x·180)/π` | ~42 γραμμές | ΟΧΙ: ≤1 ulp, ~25% |

⚠️ Η εντολή μιλούσε για «65 αρχεία». Το 65 ήταν οι **εμφανίσεις** του κειμένου `Math.PI / 180`, όχι αρχεία.
⚠️ Τα σχόλια του `angle.ts` παραπέμπουν στο «ADR-067» για τη μετατροπή, αλλά το `ADR-067-filltext-offset-centralization.md` δεν αφορά γωνίες. Η αρχή της μετατροπής είναι **αυτό** το ADR.

## 2. Αποφάσεις

| # | Απόφαση |
|---|---|
| Δ1 | **Μία μορφή γραφής**: κλήση `degToRad(x)` / `radToDeg(x)`, όπως `glm::radians` και `THREE.MathUtils.degToRad`. Η σταθερά `DEGREES_TO_RADIANS` / `RADIANS_TO_DEGREES` γράφεται μόνο όπου **είναι μέρος τύπου**, π.χ. `DEGREES_TO_RADIANS * EARTH_RADIUS_METERS` (μέτρα ανά μοίρα). |
| Δ2 | **Η διαίρεση μένει διαίρεση**: το `rad / DEG` γίνεται `rad / DEGREES_TO_RADIANS` και **όχι** `radToDeg(rad)`, γιατί `x / (π/180)` ≠ `x · (180/π)` στο τελευταίο bit. Μία μορφή γραφής, μηδέν αλλαγή αριθμού. |
| Δ3 | **Η μορφή του κλάδου επαληθεύτηκε στις πηγές** (2026-12-06): three.js `MathUtils.js`, Blender `BLI_math_rotation.h` (v3.6.0), Skia `SkScalar.h`, GLM `func_trigonometric.inl`. Όλοι γράφουν `x * K` με προϋπολογισμένο `K = π/180`, κανείς `(x·π)/180`. Το `degToRad` του `angle.ts` έχει ήδη αυτή τη μορφή. |
| Δ4 | **Φάσεις LSC**. Φ1: μορφές Α+Β+Γ ανά τομέα, με **ίδια bits**. Golden ανά bit καταγεγραμμένο ΠΡΙΝ από την αλλαγή (hex IEEE-754, `−0`→`+0`, `src/test-utils/golden-bits.ts`) και μεταλλάξεις 1 ulp κόκκινες. Φ2: μορφές Δ+Ε με ανοχή ≤1 ulp, **μόνο** όπου οι καταναλωτές βγήκαν καθαροί (κατώφλια χωρίς ρεαλιστικό όριο, αποθηκευμένες περιστροφές χωρίς έλεγχο ισότητας). |
| Δ5 | **Εκτός, δηλωμένα στην πύλη με λόγο**: tests (ο τοπικός συντελεστής είναι ανεξάρτητο oracle) · `THREE.MathUtils.degToRad` (κλήση βιβλιοθήκης, όχι επανυλοποίηση) · «σημασιολογικό 1°» (`MIN_CORNER_MITER_ANGLE_RAD`, `ANGLE_BIN_RAD`: ανοχή, όχι μετατροπή) · άκρα τόξων (`parametric-line-intersection-core:180`, `EntityMergeService:299`) και `facade-sun-exposure:50` (κλειστό διάστημα / πρόσημο σε ακριβές όριο). |
| Δ6 | **Σκάλα `pitch`** (απόφαση Giorgio 2026-12-06, «όπως οι μεγάλοι»): η ακριβής ισότητα σε παραγόμενο double (`stair-floor-link:158`) γίνεται σύγκριση με **δηλωμένη γωνιακή ανοχή**, ΕΝΑ σύμβολο σε SSoT, και οι παραγωγοί περνούν στο `radToDeg`. ✅ Υλοποιήθηκε (2026-12-06). **Γωνία**: `ANGULAR_TOLERANCE_RAD = 1e-12` + `anglesEqualDeg(a, b)` στο `src/lib/geometry/angle.ts`, από το OCCT `Precision::Angular() { return 1.e-12; }` ([Precision.hxx V7_8_0](https://raw.githubusercontent.com/Open-Cascade-SAS/OCCT/V7_8_0/src/Precision/Precision.hxx)). **Μήκος**: `LENGTH_EQUALITY_TOLERANCE_MM = 1e-7` στο `dxf-viewer/config/tolerance-config.ts`, από το OCCT `Precision::Confusion() { return 1.e-7; }` (ίδιο αρχείο). Το OCCT τη δηλώνει σε μονάδες χρήστη, «tuned … on the basis of the millimeter», γι' αυτό η διαφορά κρίνεται σε **mm** μέσω `mmPerSceneUnit` και η κρίση δεν εξαρτάται από τη μονάδα της σκηνής. Είναι **νέα** σταθερά και όχι το `GEOMETRY_PRECISION.VERTEX_DUPLICATE`, που δεν έχει μονάδα και έχει άλλη σημασία: αν το μοιράζονταν, μια αλλαγή για τις κορυφές θα άλλαζε σιωπηλά και τη σκάλα (απόφαση ed). `stair-floor-link:152` και `stair-param-helpers:484` → `radToDeg`. Οι τρεις συγκρίσεις `===` της `reconcileLinkedStair` (totalRise · totalRun · pitch) → ανοχή. Το fixture `stair-floor-link.test.ts:51` μένει στον παλιό τύπο ως oracle. Οι σκάλες που είναι ήδη αποθηκευμένες με το παλιό bit **δεν** ξαναγράφονται. |
| Δ7 | **Πύλη**: module `angle-conversion` στο `.ssot-registry.json` (ratchet, ECMAScript, «απόδειξη ζωής» και «ΔΕΝ πιάνει» στο registry-golden). Η baseline κλειδώνει στο τέλος κάθε παρτίδας. ⏳ |
| Δ8 | **Προβολή functions**: κάθε αρχείο της λίστας του `.functions-projection.json` που αλλάζει ξαναγεννιέται **αμέσως** (`npm run generate:functions-projection`). Αλλιώς μπλοκάρει κάθε ξένο commit στο CHECK 3.93 (μετρήθηκε δύο φορές στις 2026-12-06). |

## 3. Φ1·Π1: `src/lib` + `src/services` (12 αρχεία)

| Αρχείο | Πριν | Μετά |
|---|---|---|
| `lib/geo/egsa87-projection.ts` | `DEG = π/180` · `x*DEG` · `r/DEG` | `degToRad(x)` · `r / DEGREES_TO_RADIANS` |
| `lib/geo/ggrs87-datum.ts` | ίδιο | ίδιο |
| `lib/geo/project-geo-frame.ts` | `DEG_TO_RAD` | `degToRad`. Το φύλλο έχει πλέον μία εισαγωγή, το `angle.ts`, που κι αυτό δεν εισάγει τίποτα. |
| `lib/geo/geo-area.ts` · `geo-local-frame.ts` | `(π/180) * R` | `DEGREES_TO_RADIANS * R` |
| `lib/geometry/polygon-azimuth.ts` · `polyline-bulge.ts` | `RAD_TO_DEG` · `x*(180/π)` | `radToDeg` |
| `lib/solar/solar-position.ts` | `DEG` | `degToRad` · `/ DEGREES_TO_RADIANS` |
| `lib/terrain/inspect/terrain-point-reading.ts` | `DEG = 180/π` | `radToDeg` |
| `services/building-code/engines/gate-stair-checker.ts` | `WINDER_DEG2RAD` | `degToRad` |
| `services/dxf-raster/scene-entity-ink.ts` | `RAD_TO_DEG` · `deg / RAD_TO_DEG` | `radToDeg` · `deg / RADIANS_TO_DEGREES` |
| `services/dxf-raster/svg-ink-elements.ts` | `DEG` | `degToRad` |

Μένουν εκτός: `geo-area.toRadians` (μορφή Δ ⇒ Φ2) · `registration-null-model.ANGLE_BIN_RAD` (σημασιολογικό 1°).

**Απόδειξη**: `src/lib/geometry/__tests__/angle-conversion-lib-services-golden.test.ts` (7 ομάδες: γεωδαισία · ηλιακή θέση · έδαφος · σκάλα winder, όπου καταγράφεται το όρισμα του `computeBalancedBandPlan` γιατί η έξοδος είναι μόνο κλειδιά i18n · μελάνι διαστάσεων · 64 διαστάσεις υπό γωνία · τόξα SVG). Golden 9/9 πριν και μετά (+1 ομάδα: 64 διαστάσεις υπό γωνία, sha256 των bits ανά διάσταση). Μεταλλάξεις 1 ulp (μορφή Δ/Ε) κόκκινες **11/11**. jscpd 0. ⚠️ **CHECK 3.62**: η ομάδα «σκάλα winder» χρειάζεται σύμβολα του `dxf-viewer` που δεν είναι δημόσια επιφάνεια (`buildDefaultStairParams`, `stair-winder-balanced-band`). Γι' αυτό ζει σε **δικό της** golden μέσα στο subapp (`dxf-viewer/bim/geometry/stairs/__tests__/angle-conversion-gate-stair-golden.test.ts`), με το JSON μεταφερμένο **αυτούσιο** από την καταγραφή πριν από την αλλαγή. Η επιφάνεια **δεν** διευρύνθηκε για χάρη ενός test (απόφαση ed). Η αναδρομική μετατροπή σε bits έγινε SSoT: `deepFloat64Bits` + `DeepBits` στο `golden-bits.ts`.
🔑 **Μάθημα μετάλλαξης**: με αραιές εισόδους, 3 μεταλλάξεις έμειναν αρχικά πράσινες, γιατί η διαφορά 1 ulp εμφανίζεται μόνο στο ~25% των εισόδων. Στο `polyline-bulge` φαίνεται **μόνο** όταν το `sweepDeg` πέφτει σε ακέραιο κάτω από `ceil` (150° · 210° · 300°). Το golden πυκνώθηκε πάνω στον ΠΑΛΙΟ κώδικα, χωρίς να ξαναγραφτεί για να περάσει. Η γωνία κειμένου διάστασης (`scene-entity-ink` `rotationDeg`) **δεν** είναι ισοδύναμη μετάλλαξη: σε probe 2000 γωνιών, 504 είχαν άλλο bit και 428 (85%) άλλο μελάνι μετά το `degToRad`→cos/sin. Οι 16 αρχικές διαστάσεις απλώς είχαν μόνο μία γωνία με άλλο bit.

## 4. Changelog

| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-12-06 | Δημιουργία. Φ1·Π1 (12 αρχεία `src/lib` + `src/services`, ίδια bits). Απόφαση Δ6 για τη σκάλα `pitch` (υλοποίηση σε επόμενο commit). |
| 2026-12-06 | Δ6 υλοποιήθηκε (σκάλα `pitch`, Γ): `ANGULAR_TOLERANCE_RAD` + `anglesEqualDeg` (OCCT Angular 1e-12) · `LENGTH_EQUALITY_TOLERANCE_MM` (OCCT Confusion 1e-7, σε mm) · `stair-floor-link` + `stair-param-helpers` → `radToDeg` + ανοχή. Άγκυρες: `angle-tolerance.test.ts` (νέο) + 3 περιπτώσεις στο `stair-floor-link.test.ts`. |
