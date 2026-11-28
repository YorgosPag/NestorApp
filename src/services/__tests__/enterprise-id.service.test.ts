import { EnterpriseIdService } from '../enterprise-id.service';
import { ENTERPRISE_ID_PREFIXES } from '../enterprise-id-prefixes';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('EnterpriseIdService', () => {
  let service: EnterpriseIdService;

  beforeEach(() => {
    service = new EnterpriseIdService({ enableLogging: false, enableCache: true, cacheSize: 100 });
  });

  // ===== ID GENERATION =====
  describe('ID generation', () => {
    it('generateCompanyId returns string with comp_ prefix', () => {
      const id = service.generateCompanyId();
      expect(id).toMatch(/^comp_/);
    });

    it('generateProjectId returns string with proj_ prefix', () => {
      const id = service.generateProjectId();
      expect(id).toMatch(/^proj_/);
    });

    it('generateBuildingId returns string with bldg_ prefix', () => {
      const id = service.generateBuildingId();
      expect(id).toMatch(/^bldg_/);
    });

    it('generated ID contains valid UUID v4', () => {
      const id = service.generateCompanyId();
      const uuid = id.replace(/^comp_/, '');
      expect(uuid).toMatch(UUID_V4_REGEX);
    });

    it('generateFloorplanBackgroundId returns string with rbg_ prefix (ADR-340)', () => {
      const id = service.generateFloorplanBackgroundId();
      expect(id).toMatch(/^rbg_/);
      const uuid = id.replace(/^rbg_/, '');
      expect(uuid).toMatch(UUID_V4_REGEX);
    });

    it('sample of entity types have correct prefixes', () => {
      const tests: [string, string][] = [
        [service.generateContactId(), ENTERPRISE_ID_PREFIXES.CONTACT],
        [service.generateFloorId(), ENTERPRISE_ID_PREFIXES.FLOOR],
        [service.generateWorkspaceId(), ENTERPRISE_ID_PREFIXES.WORKSPACE],
        [service.generateTaskId(), ENTERPRISE_ID_PREFIXES.TASK],
        [service.generateSessionId(), ENTERPRISE_ID_PREFIXES.SESSION],
        [service.generateErrorId(), ENTERPRISE_ID_PREFIXES.ERROR],
        [service.generateFloorplanBackgroundId(), ENTERPRISE_ID_PREFIXES.RASTER_BACKGROUND],
        // ADR-884 Γ3β — χώροι και νοητές γραμμές της περιήγησης.
        [service.generateTourSpaceId(), ENTERPRISE_ID_PREFIXES.TOUR_SPACE],
        [service.generateTourSeparationId(), ENTERPRISE_ID_PREFIXES.TOUR_SEPARATION],
      ];

      for (const [id, expectedPrefix] of tests) {
        expect(id.startsWith(`${expectedPrefix}_`)).toBe(true);
      }
    });
  });

  // ===== UNIQUENESS =====
  describe('uniqueness', () => {
    it('100 generated IDs are all unique', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 100; i++) {
        ids.add(service.generateCompanyId());
      }
      expect(ids.size).toBe(100);
    });

    it('IDs from different generators are unique', () => {
      const ids = new Set([
        service.generateCompanyId(),
        service.generateProjectId(),
        service.generateBuildingId(),
        service.generateContactId(),
        service.generateTaskId()
      ]);
      expect(ids.size).toBe(5);
    });
  });

  // ===== DETERMINISTIC COMPOSITES =====
  describe('deterministic composite keys', () => {
    it('generateAiUsageDocId is deterministic', () => {
      const id1 = service.generateAiUsageDocId('telegram', 'user123', '2026-04');
      const id2 = service.generateAiUsageDocId('telegram', 'user123', '2026-04');
      expect(id1).toBe(id2);
    });

    it('generateAiUsageDocId varies with params', () => {
      const id1 = service.generateAiUsageDocId('telegram', 'user123', '2026-04');
      const id2 = service.generateAiUsageDocId('telegram', 'user456', '2026-04');
      expect(id1).not.toBe(id2);
    });

    it('generateQueryStrategyDocId sorts filters', () => {
      const id1 = service.generateQueryStrategyDocId('contacts', ['status', 'name']);
      const id2 = service.generateQueryStrategyDocId('contacts', ['name', 'status']);
      expect(id1).toBe(id2);
    });

    it('generateChatHistoryDocId is deterministic', () => {
      const id1 = service.generateChatHistoryDocId('telegram', '12345');
      const id2 = service.generateChatHistoryDocId('telegram', '12345');
      expect(id1).toBe(id2);
    });
  });

  // ===== DETERMINISTIC ENTITY GENERATORS — Η ΚΛΑΣΗ, ΟΧΙ ΤΟ ΔΕΙΓΜΑ (ADR-841 Α9.7) =====
  //
  // 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ — ΜΕΤΡΗΜΕΝΟ 2026-09-02, ΖΩΝΤΑΝΟ ΣΦΑΛΜΑ:
  // ο `deterministicUuid` εκπέμπει nibble έκδοσης **5** (name-based), ενώ ο
  // επικυρωτής του ΙΔΙΟΥ έργου (`enterprise-id-parse.ts`, `UUID_V4`) δέχεται
  // **μόνο 4** ⇒ `isValidEnterpriseId('comp_<v5>')` → `false`. Το
  // `readsAsWorkspaceIdentity` απέρριπτε την ταυτότητα, ο `resolveAlias` έπεφτε
  // στο `workspace_aliases`, δεν έβρισκε, και το `/pro/<ταυτότητα>` έδειχνε
  // «Δεν υπάρχει βιτρίνα σε αυτή τη διεύθυνση» για βιτρίνα που ΥΠΗΡΧΕ και
  // φαινόταν στον κατάλογο.
  //
  // 🔑 ΓΙΑΤΙ ΑΠΑΡΙΘΜΗΣΗ ΚΑΙ ΟΧΙ ΛΙΣΤΑ: άγκυρα καρφωμένη στο `comp_` φυλάει το
  // ΔΕΙΓΜΑ. Το σφάλμα είναι της ΜΗΧΑΝΗΣ (`generateDeterministicId`), άρα ισχύει
  // για κάθε γεννήτορα — και για όποιον προστεθεί ΑΥΡΙΟ. Η σάρωση της αλυσίδας
  // πρωτοτύπων βάζει τον καινούργιο στον έλεγχο ΧΩΡΙΣ να το θυμηθεί κανείς.
  // (Το `CLAUDE.md` μετρά ΤΕΣΣΕΡΑ περιστατικά χειρόγραφων λιστών που πάλιωσαν.)
  describe('deterministic entity-id generators (enumerated class contract)', () => {
    type SeededGenerator = (seed: string) => string;
    type NullaryGenerator = () => string;

    /**
     * Κάθε `generateDeterministic<Οντότητα>Id` της αλυσίδας πρωτοτύπων.
     * Η ΜΗΧΑΝΗ `generateDeterministicId(prefix, seed)` δεν ταιριάζει σκόπιμα:
     * μετά το `Deterministic` απαιτείται όνομα οντότητας ΚΑΙ κατάληξη `Id`.
     */
    const DETERMINISTIC_GENERATORS: readonly string[] = (() => {
      const found = new Set<string>();
      for (
        let proto: object | null = EnterpriseIdService.prototype;
        proto && proto !== Object.prototype;
        proto = Object.getPrototypeOf(proto) as object | null
      ) {
        for (const key of Object.getOwnPropertyNames(proto)) {
          if (!/^generateDeterministic[A-Z][A-Za-z0-9]*Id$/.test(key)) continue;
          if (typeof (proto as Record<string, unknown>)[key] === 'function') found.add(key);
        }
      }
      return [...found].sort();
    })();

    const call = (name: string, seed: string): string => {
      const fn = (service as unknown as Record<string, unknown>)[name];
      if (typeof fn !== 'function') throw new Error(`${name} is not callable on the service`);
      return (fn as SeededGenerator).call(service, seed);
    };

    // 🔑 ΚΑΤΩΦΛΙ, ΟΧΙ ΑΠΟΓΡΑΦΗ: αν το μοτίβο ονομασίας αλλάξει, η σάρωση γυρίζει
    // κενή και κάθε έλεγχος παρακάτω παύει να εξετάζει οτιδήποτε. Ο αριθμός είναι
    // ΚΑΤΩ ΦΡΑΓΜΑ (5 τη στιγμή γραφής) και μόνο μεγαλώνει.
    //
    // ⚠️ ΜΕΤΡΗΜΕΝΟ, ΟΧΙ ΥΠΟΤΕΘΕΝ (μετάλλαξη Α2, 2026-09-02): με κενή σάρωση το Jest
    // ΔΕΝ σιωπά — μετατρέπει κάθε `it.each([])` σε ΑΠΟΤΥΧΙΑ με ωμό «%s» στο όνομα.
    // Άρα αυτός εδώ δεν είναι το μόνο δίχτυ· είναι ο έλεγχος που ΟΝΟΜΑΖΕΙ την αιτία
    // αντί να αφήσει πέντε ακατανόητα «%s» να την κρύψουν.
    it('the sweep actually finds generators — an empty sweep is a broken anchor, not a clean tree', () => {
      expect(DETERMINISTIC_GENERATORS.length).toBeGreaterThanOrEqual(5);
    });

    /**
     * 🔴 **Η ΑΓΚΥΡΑ ΜΕΤΡΗΣΕ ΤΗΝ ΚΛΑΣΗ ΚΑΙ ΒΡΗΚΕ ΤΕΣΣΕΡΑ ΑΚΟΜΗ ΣΠΑΣΙΜΕΝΑ.**
     *
     * Η Φ6-Β θεράπευσε **μόνο** τον `generateDeterministicCompanyId` — γιατί μόνο
     * αυτός είχε ζωντανή εκδήλωση *(η σελίδα βιτρίνας)*. Η απαρίθμηση έδειξε ότι
     * **κάθε άλλος** ντετερμινιστικός γεννήτορας παράγει id που ο επικυρωτής του
     * ίδιου έργου λέει **άκυρο**. Δεν ήταν άγνωστο· ήταν **αμέτρητο**.
     *
     * ⚠️ **ΓΙΑΤΙ ΔΕΝ ΘΕΡΑΠΕΥΟΝΤΑΙ ΕΔΩ**: η καθολική θεραπεία *(v4 nibble στον
     * `deterministicUuid`, ή διεύρυνση του `UUID_V4`)* αλλάζει **κοινό πυρήνα** —
     * ορφανεύει κάθε ντετερμινιστικό id που έχει ήδη γραφτεί *(αρχεία,
     * αναθεωρήσεις σχεδίων)* και ξαναγράφει τον ορισμό του *«τι είναι enterprise
     * id»*. Είναι **απόφαση του Giorgio**, δηλωμένο ανοιχτό #2 του handoff της
     * Φ6-Β — όχι απόφαση του πράκτορα που έγραψε την άγκυρα.
     *
     * 🔑 **ΓΙΑΤΙ ΚΑΡΑΝΤΙΝΑ ΚΑΙ ΟΧΙ ΣΙΩΠΗ**: η άγκυρα κάνει την απόφαση **ασφαλή**.
     * Ένας **έκτος** γεννήτορας που θα γεννηθεί σπασμένος αύριο **κοκκινίζει
     * αμέσως** — δεν προστίθεται σιωπηλά στο χρέος. Και η καραντίνα είναι
     * **διπλής κατεύθυνσης** *(δες τον έλεγχο της καραντίνας παρακάτω)*: αν κάποιος θεραπεύσει έναν από
     * τους τέσσερις, ο έλεγχος **κοκκινίζει** ζητώντας να φύγει η γραμμή. Ίδιο
     * πρότυπο με κάθε baseline του έργου — «οι παραβιάσεις μόνο μειώνονται».
     */
    const V5_QUARANTINE: readonly string[] = [
      'generateDeterministicDrawingRevisionId',
      'generateDeterministicFileId',
      'generateDeterministicRailingId',
      'generateDeterministicSlabOpeningId',
    ];

    /**
     * ⚠️ **ΚΑΝΕΝΑ ΠΡΑΣΙΝΟ TEST ΔΕΝ ΕΠΙΤΡΕΠΕΤΑΙ ΝΑ ΛΕΕΙ ΨΕΜΑΤΑ.** Οι δύο λίστες
     * είναι **χωριστές** ώστε ο σπασμένος γεννήτορας να **ονομάζεται** στην
     * έξοδο ως χρέος, αντί να περνά σιωπηλά μέσα από ένα `if (…) return`.
     */
    const HEALTHY = DETERMINISTIC_GENERATORS.filter((name) => !V5_QUARANTINE.includes(name));

    // 🔴 Η ΚΥΡΙΑ ΑΓΚΥΡΑ: γεννήτορας ⟷ επικυρωτής, δεμένοι.
    it.each(HEALTHY)('%s produces an id that the OWN validator of this project accepts', (name) => {
      expect(service.validateId(call(name, 'anchor-seed'))).toBe(true);
    });

    // 🔑 Η ΑΛΛΗ ΚΑΤΕΥΘΥΝΣΗ: ο πίνακας καραντίνας ΔΕΝ ΜΠΟΡΕΙ να παλιώσει. Χωρίς
    // αυτό, μια γραμμή θα επιβίωνε της θεραπείας της και το χρέος θα φαινόταν
    // μεγαλύτερο απ' όσο είναι — «λίστα που πάλιωσε», το σχήμα που το `CLAUDE.md`
    // μετρά τέσσερις φορές. Όταν λυθεί το ανοιχτό #2, ΑΥΤΟ κοκκινίζει και ζητά
    // να αδειάσει η λίστα.
    // ⚠️ ΕΝΑ test, ΟΧΙ `it.each` — ΚΑΙ Ο ΛΟΓΟΣ ΜΕΤΡΗΘΗΚΕ (μετάλλαξη Α2): το Jest
    // μετατρέπει το `it.each([])` σε **ΑΠΟΤΥΧΙΑ**. Τη μέρα που λύνεται το ανοιχτό #2
    // και η καραντίνα αδειάζει, ένα `it.each` θα κοκκίνιζε τη σουίτα **επειδή το
    // χρέος ΕΞΟΦΛΗΘΗΚΕ** — τιμωρία για τη διόρθωση. Εδώ, άδεια λίστα = πράσινο, και
    // τότε ο έλεγχος **σβήνεται μαζί με τη σταθερά**.
    it('every quarantined generator is STILL rejected — declared debt, ADR-841 Α9.7 open #2', () => {
      const healed = V5_QUARANTINE.filter((name) => service.validateId(call(name, 'anchor-seed')));
      expect(healed).toEqual([]);
    });

    it('the v5 quarantine names only generators that EXIST', () => {
      const ghosts = V5_QUARANTINE.filter((name) => !DETERMINISTIC_GENERATORS.includes(name));
      expect(ghosts).toEqual([]);
    });

    // 🔑 ΤΟ «ΣΩΣΤΟ ΠΡΟΘΕΜΑ» ΧΩΡΙΣ ΧΕΙΡΟΓΡΑΦΟ ΠΙΝΑΚΑ: ο ντετερμινιστικός
    // γεννήτορας οφείλει να κόβει την ΙΔΙΑ οντότητα με τον τυχαίο αδελφό του
    // (`generateDeterministicFooId` ⟷ `generateFooId`). Ο πίνακας θα πάλιωνε·
    // ο αδελφός ζει δίπλα στον γεννήτορα και δεν παλιώνει ποτέ.
    /**
     * 🔴 **ΟΧΙ ΚΑΘΕ ΝΤΕΤΕΡΜΙΝΙΣΤΙΚΟΣ ΕΧΕΙ ΤΥΧΑΙΟ ΔΙΔΥΜΟ — Η ΥΠΟΘΕΣΗ ΗΤΑΝ ΨΕΥΔΗΣ.**
     *
     * Ο έλεγχος από κάτω απαιτούσε για **κάθε** `generateDeterministicFooId` έναν αδελφό
     * `generateFooId`. Για δύο οντότητες αυτό **δεν μπορεί να ισχύει**, και δεν είναι
     * παράλειψη αλλά **ο ορισμός τους**:
     *
     * | Οντότητα | Γιατί ΜΟΝΟ ντετερμινιστική |
     * |---|---|
     * | `arj` (ADR-844 §13.8) | **ένα ημερολόγιο ανά email** — η συνέχιση μιας διακοπείσας διεκδίκησης ξέρει μόνο το email· τυχαίο id θα γεννούσε δεύτερο ημερολόγιο και θα ορφάνευε το πρώτο |
     * | `wacr` (ADR-660 §6) | **ένα αίτημα ανά (χώρος, πρόσωπο)** — δύο ταυτόχρονες συνδέσεις οφείλουν να συγκλίνουν στο **ίδιο** έγγραφο, χωρίς ερώτημα |
     * | `hhq` (ADR-841 §7 Α21.21 Φάση Β) | **μία ερώτηση ανά (γραφείο, εορταστική περίοδο)** — το ημερήσιο cron ξαναρωτά την ίδια περίοδο κάθε μέρα· τυχαίο id θα έστελνε **νέο email κάθε πρωί** |
     *
     * ⛔ **ΜΗΝ «διορθώσεις» το κόκκινο φτιάχνοντας τους αδελφούς.** Επαληθεύτηκε
     * (2026-09-12) ότι **δεν υπάρχουν πουθενά** στο δέντρο· γραμμένοι μόνο για να περάσει
     * ο έλεγχος θα ήταν **exports χωρίς κανέναν καλούντα** — ακριβώς ό,τι μπλοκάρει το
     * CHECK 3.22, και χειρότερα: θα **προσέφεραν** στον επόμενο έναν τυχαίο γεννήτορα για
     * οντότητα που η ιδεμποτησία της απαγορεύει να είναι τυχαία.
     */
    const DETERMINISTIC_ONLY: readonly string[] = [
      'generateDeterministicAuthReprovisionJournalId',
      'generateDeterministicHolidayHoursQuestionId',
      'generateDeterministicWorkspaceAccessRequestId',
      // ADR-853 Ε3 Φάση 2 — η εγγραφή ιδεμποτίας ΕΙΝΑΙ το κλείδωμα: δύο αιτήματα με το ίδιο κλειδί
      // ΟΦΕΙΛΟΥΝ να συγκρουστούν στο ίδιο έγγραφο. Τυχαίο id = δύο κλειδώματα = δύο εκτελέσεις.
      'generateDeterministicIdempotencyRecordId',
      // ADR-867 — κανένα νήμα/ομάδα/φραγή/απουσία δεν επιτρέπεται να γεννηθεί τυχαίο:
      // η ιδεμποτησία ΕΙΝΑΙ η εγγύηση «ένα νήμα ανά πράξη / ανά ζεύγος».
      'generateDeterministicNetworkActTeamId',
      'generateDeterministicNetworkActThreadId',
      'generateDeterministicNetworkAwayId',
      'generateDeterministicNetworkBlockId',
      'generateDeterministicNetworkRelationshipThreadId',
      // ADR-777 §8.72/§8.74 · ADR-835 §21/§22 — προστέθηκαν ΧΩΡΙΣ δήλωση και κοκκίνιζαν αυτή τη σουίτα
      // (βρέθηκε 2026-09-25, ADR-884 Κ1). Όλα «ένα ανά κλειδί»: στατιστικά/σημάδι/αλάτι/θραύσμα ανά
      // (αγγελία, ημέρα), αποθήκευση ανά (άνθρωπο, αγγελία), μήνας/εξωτερική φραγή ανά πηγή.
      'generateDeterministicListingStatsId',
      'generateDeterministicListingViewMarkId',
      'generateDeterministicListingViewSaltId',
      'generateDeterministicListingViewShardId',
      'generateDeterministicSavedListingId',
      'generateDeterministicStayCalendarMonthId',
      'generateDeterministicStayExternalBlockId',
      // ADR-884 Φ0.7 — ΜΙΑ περιήγηση ανά ρίζα αγγελίας, ΕΝΑ αίτημα θέασης ανά (περιήγηση, άνθρωπο).
      'generateDeterministicSpatialTourId',
      'generateDeterministicTourAccessRequestId',
      // ADR-890 §5.2 — ΜΙΑ σύνοψη ανά (περιοχή, ημέρα) και ΕΝΑ σημάδι ανά ημέρα: η επανεκτέλεση του cron
      // ξαναγράφει τα ίδια έγγραφα, και η σελίδα τα βρίσκει με `doc(id)` χωρίς ερώτημα.
      'generateDeterministicAreaMarketRunId',
      'generateDeterministicAreaMarketSnapshotId',
      // ADR-890 §13 — ΜΙΑ μηνιαία σειρά ανά περιοχή.
      'generateDeterministicAreaMarketSeriesId',
      // ADR-890 §14.4 — ΕΝΑΣ χάρτης τιμών ανά νύχτα.
      'generateDeterministicAreaMarketMapId',
      // ADR-900 §3.8 — οι κλειδαριές μοναδικότητας ΕΙΝΑΙ ο μηχανισμός: ίδιος ΚΑΕΚ / ίδιος ΑΦΜ ⇒ ΙΔΙΟ
      // έγγραφο μέσα στη συναλλαγή. Τυχαίο id = δύο κλειδαριές = δύο «επαληθευμένοι» ιδιοκτήτες.
      'generateDeterministicOwnershipKaekClaimId',
      'generateDeterministicTaxIdentityClaimId',
      // ADR-900 §8 #2 (2β.4) — η μονάδα ΕΙΝΑΙ ο ΚΑΕΚ της (κύκλος UPRN): ίδιος ΚΑΕΚ ⇒ ίδια μονάδα, και για τον
      // επόμενο κάτοχο. Τυχαίο id = δεύτερη δημόσια μονάδα για το ίδιο σπίτι.
      'generateDeterministicPublicUnitId',
      // ADR-901 Φ4.5 — ΕΝΑ αίτημα εγγράφου ανά (υπόθεση, γραμμή, αιτών, ημέρα): η ταυτότητα ΕΙΝΑΙ το anti-spam·
      // τυχαίο id = δεύτερη ειδοποίηση για το ίδιο πάτημα την ίδια μέρα.
      'generateDeterministicDocumentRequestId',
      // ADR-901 §14.8 — ΕΝΑ σήμα ανά όψη: ο listener του client ΥΠΟΛΟΓΙΖΕΙ το id (χωρίς ερώτημα)· τυχαίο id =
      // ο γραφέας και ο listener σε δύο διαφορετικά έγγραφα, δηλαδή καμία ζωντανή ενημέρωση.
      'generateDeterministicConveyanceViewSignalId',
      // ADR-915 §26 — ΕΝΑΣ ρητός υπεύθυνος ανά (γραφείο, ακίνητο): τυχαίο id = δεύτερος «υπεύθυνος» για το ίδιο
      // ακίνητο, και η επαναφορά (`delete`) θα έσβηνε μόνο τον έναν.
      'generateDeterministicDocumentObligorDesignationId',
      // ADR-915 §27 — ΜΙΑ ανάθεση έκδοσης ανά (γραφείο, ακίνητο, είδος): τυχαίο id = δεύτερη ανάθεση = δύο ΠΕΑ.
      'generateDeterministicDocumentIssuanceAssignmentId',
      // ADR-915 §35 — ΜΙΑ απόφαση μόνιμης υποχρέωσης ανά (γραφείο, ακίνητο, είδος): τυχαίο id = δεύτερη υποχρέωση.
      'generateDeterministicPropertyUpkeepDeclarationId',
      // ADR-945 §7.2 — ΕΝΑ αίτημα ανά (κάτοχος, ακίνητο, είδος), ΜΙΑ προσφορά ανά (αίτημα, κύκλος, επαγγελματίας): τυχαίο
      // id = δεύτερο αίτημα στο διπλό «Ζήτα προσφορές», ή δεύτερη προσφορά στον ίδιο επαγγελματία — και το όριο 3 σπάει.
      'generateDeterministicDocumentIssuanceRequestId',
      'generateDeterministicDocumentIssuanceBidId',
      // ADR-917 Ζ8 — ΜΙΑ γραμμή προϋπολογισμού ανά (εταιρεία, έργο, κωδικό): τυχαίο id = δεύτερη γραμμή στον ίδιο κωδικό =
      // διπλός προϋπολογισμός, και το CAS του γραφέα θα φύλαγε μόνο τη μία.
      'generateDeterministicProjectBudgetLineId',
      // ADR-916 §5.2 — ΜΙΑ παράδοση ανά (ακίνητο, επαφή αγοραστή): τυχαίο id = δεύτερη παράδοση = δεύτερος φάκελος
      // και διπλά αρχεία στον αγοραστή, όταν το PATCH και ο γραφέας του `legalPhase` συμφιλιώνουν ταυτόχρονα.
      'generateDeterministicPropertyHandoverId',
      // ADR-916 Φ-Γ2 Σ4 — ΕΝΑ πρωτόκολλο ανά (παράδοση, αποτύπωμα): τυχαίο id = δύο σφραγισμένα PDF για το ίδιο καθολικό
      // όταν το inline μετά το commit και το cron τελειώνουν ταυτόχρονα, και δύο «αναθεωρήσεις 1» στον αγοραστή.
      'generateDeterministicPropertyHandoverProtocolId',
      // ADR-916 Φ-Γ1 — ΜΙΑ γραμμή καθολικού ανά (παράδοση, αρχείο-πηγή): τυχαίο id = δύο αποδείξεις για ένα αρχείο
      // όταν η εκτέλεση συνεχίζει μετά από διακοπή. Δηλώνεται εδώ στη Σ4 — έλειπε από τη Φ-Γ1 και το test κοκκίνιζε.
      'generateDeterministicPropertyHandoverDeliveryId',
      // ADR-929 Δ11 — ΜΙΑ ανάγνωση κάτοψης ανά (εταιρεία, αρχείο, σελίδα, ευθυγράμμιση, μοντέλο, σχήμα): η ανάγνωση
      // ΕΙΝΑΙ η κρυφή μνήμη της. Τυχαίο id = δεύτερη πληρωμένη κλήση VLM για την ίδια εικόνα.
      'generateDeterministicPlanReadingId',
      // ADR-ACC-010 §2.1.1 Φ4 — ΜΙΑ απόσβεση ανά (μισθωτής, πάγιο, χρήση): η ταυτότητα ΕΙΝΑΙ η ιδεμποτία της
      // εκτέλεσης αποσβέσεων. Ο τυχαίος `generateDepreciationId` ΚΑΤΑΡΓΗΘΗΚΕ — τυχαίο id = διπλή απόσβεση.
      'generateDeterministicDepreciationRecordId',
      // ADR-ACC-010 §2.1.1 Φ5 — η εγγραφή Ε-Ε μιας αναθεώρησης απόσβεσης: τυχαίο id = διπλό έξοδο στην επανεκτέλεση.
      'generateDeterministicDepreciationJournalEntryId',
      // ADR-ACC-010 §2.1.1 Φ6 — ΜΙΑ περίοδος ανά (μισθωτής, κλειδί): η ταυτότητα ΕΙΝΑΙ η απομόνωση. Ο τυχαίος
      // `generateFiscalPeriodId` (χωρίς καλούντα) ΚΑΤΑΡΓΗΘΗΚΕ — τυχαίο id = δεύτερη «2026-12» που κανείς δεν κλειδώνει.
      'generateDeterministicFiscalPeriodId',
      // ADR-923 §5.9 — ΜΙΑ οντότητα σχήματος ανά (χώρος, κωδικός): η ταυτότητα ΕΙΝΑΙ η μοναδικότητα του κωδικού.
      // Τυχαίο id = δεύτερη ιδιότητα «cooling_h» στον ίδιο κατάλογο, που η εισαγωγή δεν θα ήξερε ποια να γεμίσει.
      'generateDeterministicCatalogAttributeId',
      'generateDeterministicCatalogAttributeGroupId',
      'generateDeterministicCatalogMeasurementFamilyId',
      'generateDeterministicCatalogCategoryId',
      'generateDeterministicCatalogFamilyId',
      // ADR-923 §5.10 Δ3 — μοντέλο / μέσο ανά (χώρος, κωδικός) · ρυθμίσεις ανά χώρο · κράτηση ανά (χώρος, ιδιότητα,
      // κλειδί). Τυχαίο αδελφό = δεύτερη κράτηση του «016-15-001» ⇒ ο διπλός κωδικός περνά. (Το SKU είναι τυχαίο
      // ΑΠΟ ΣΧΕΔΙΑΣΜΟ — `generateCatalogProductId` — και ΔΕΝ έχει ντετερμινιστικό αδελφό.)
      'generateDeterministicCatalogProductModelId',
      'generateDeterministicCatalogAssetId',
      'generateDeterministicCatalogSettingsId',
      'generateDeterministicCatalogSupplierProfileId',
      'generateDeterministicSupplierBrandClaimId',
      'generateDeterministicCatalogUniqueValueId',
      // ⚠️ Τα επόμενα 19 προστέθηκαν ΧΩΡΙΣ δήλωση (ADR-923 Φ3β–Φ6α, ADR-917) και κοκκίνιζαν αυτή τη σουίτα· βρέθηκαν
      // 2026-11-03 όταν η ADR-928 Φ0 πρόσθεσε τους δικούς της. Μετρημένο: ΚΑΝΕΝΑΣ δεν έχει τυχαίο αδελφό, όλοι από
      // φυσικό κλειδί, όπως δηλώνει το `enterprise-id-prefixes-catalog.ts`.
      // ADR-923 §5.11 — τιμοκατάλογοι: λίστα/ομάδα από κωδικό, έκδοση από (λίστα, αριθμό), γραμμή από (έκδοση, υποκείμενο),
      // ανάθεση από συμβαλλόμενο, υποδοχή = ευρετήριο γραφέα. Τυχαίο id = δεύτερη γραμμή για το ίδιο SKU στην ίδια έκδοση.
      'generateDeterministicCatalogPriceListId',
      'generateDeterministicCatalogPriceListVersionId',
      'generateDeterministicCatalogPriceListLineId',
      'generateDeterministicCatalogDiscountGroupId',
      'generateDeterministicCatalogCustomerGroupId',
      'generateDeterministicCatalogCustomerAssignmentId',
      'generateDeterministicCatalogPricingSlotId',
      // ADR-923 §5.6 / «3δ» / §5.13 — συνταγή από κωδικό, εκτέλεση από hash εισόδων, σήμα ΜΙΑΣ όψης, σημείωση outbox
      // ΜΙΑΣ προβολής. Τυχαίο id = δεύτερη εκτέλεση για τις ίδιες εισόδους / δεύτερο σήμα που ο listener δεν βλέπει.
      'generateDeterministicCatalogPublicationRecipeId',
      'generateDeterministicCatalogPublicationRunId',
      'generateDeterministicCatalogPricingViewSignalId',
      'generateDeterministicCatalogPublicOutboxId',
      // ADR-923 §5.5.1 — εισαγωγή: ίδια είσοδος ⇒ ίδιο έγγραφο, δομικά (επανάληψη παρτίδας = καμία διπλή πρόταση).
      'generateDeterministicCatalogImportProfileId',
      'generateDeterministicCatalogImportBatchId',
      'generateDeterministicCatalogImportProposalId',
      'generateDeterministicCatalogImportPageReadingId',
      // ADR-923 §5.5.2 Β5 — ΜΙΑ μνήμη ανά (προμηθευτής × οικογένεια × ετικέτα × μονάδα): τυχαίο id = δεύτερη μνήμη για
      // την ίδια ετικέτα στη δεύτερη έγκριση, και η ανάγνωση δεν θα ήξερε ποια ισχύει.
      'generateDeterministicCatalogImportLabelMemoryId',
      // ADR-934 §5.2.2 Μ-β3 — ΜΙΑ ταυτότητα ανά διεύθυνση μέσου, ΜΙΑ λήψη ανά (παρτίδα, διεύθυνση): τυχαίο id = δεύτερη
      // λήψη του ίδιου αρχείου στο διπλό «Ξαναδοκιμή», και η «νέα έκδοση» δεν θα ξεχώριζε ποτέ από το «νέο».
      'generateDeterministicCatalogMediaSourceId',
      'generateDeterministicCatalogImportAssetFetchId',
      // ADR-923 §5.12 — ΕΝΑΣ κανόνας ανά (αντικείμενο, κοινό), ΜΙΑ σχέση ανά (προμηθευτής, αγοραστής), ΕΝΑΣ σύνδεσμος ανά χώρο.
      'generateDeterministicCatalogVisibilityRuleId',
      'generateDeterministicSupplyRelationshipId',
      'generateDeterministicSupplyRequestLinkId',
      // ADR-923 §5.13 Ε6γ — ΜΙΑ επαφή προμηθευτή πλατφόρμας ανά (αγοραστής, προμηθευτής), πρόθεμα `cont_`. Ο τυχαίος
      // `generateContactId` είναι η ΑΛΛΗ επαφή (χειρόγραφη)· τυχαίο id εδώ = δεύτερη καρτέλα στο δεύτερο αίτημα προσφοράς.
      'generateDeterministicPlatformCompanyContactId',
      // ADR-917 — ΜΙΑ εγγραφή ημερολογίου ανά (εταιρεία, παραστατικό): διπλό «Επιβεβαίωση» = ίδιο έγγραφο, όχι διπλό έξοδο.
      'generateDeterministicExpenseJournalEntryId',
      // ADR-ACC-010 §2.1.1 Φ8 — ΕΝΑΣ αντιλογισμός ανά αρχική εγγραφή: τυχαίο id = δεύτερο storno στο διπλό κλικ.
      'generateDeterministicJournalReversalEntryId',
      // ADR-928 §5.1 — ρήτρα από (χώρος, clauseKey), έκδοση από (ρήτρα, αριθμό), πρότυπο από (χώρος, κωδικό), αναθεώρηση
      // από (συμφωνητικό, αριθμό). Τυχαίο id = δεύτερη «αναθεώρηση 2» όταν δύο «Έκδοση» φτάσουν μαζί. (Το ίδιο το
      // συμφωνητικό και η ανάθεση εργοταξίου είναι τυχαία ΑΠΟ ΣΧΕΔΙΑΣΜΟ και δεν έχουν ντετερμινιστικό αδελφό.)
      'generateDeterministicSubcontractClauseId',
      'generateDeterministicSubcontractClauseVersionId',
      'generateDeterministicSubcontractTradeTemplateId',
      'generateDeterministicSubcontractRevisionId',
      // ⚠️ Τα επόμενα 4 προστέθηκαν ΧΩΡΙΣ δήλωση και κοκκίνιζαν αυτή τη σουίτα· βρέθηκαν 2026-11-18 (ADR-945 Φ1β).
      // Μετρημένο: ΚΑΝΕΝΑΣ δεν έχει τυχαίο αδελφό στο `enterpriseIdService` — όλοι από φυσικό κλειδί, όπως δηλώνει το JSDoc τους.
      // ADR-942 Φ2 — ΕΝΑ δόσιμο ανά (υπόθεση, στοιχείο, αρχείο): τυχαίο id = δεύτερο δόσιμο του ίδιου αρχείου στο διπλό κλικ.
      'generateDeterministicDocumentRequestProvisionId',
      // ADR-ACC-030 — ΜΙΑ κίνηση πληρωμής ανά κίνηση παρόχου, ΕΝΑ συμβάν παρόχου μία φορά: τυχαίο id = το ίδιο webhook δύο
      // φορές (ή webhook + συμφιλίωση cron) γράφει ΔΥΟ εισπράξεις για μία πληρωμή.
      'generateDeterministicInvoicePaymentId',
      'generateDeterministicPaymentProviderEventId',
      // ADR-943 §5.7 — ΕΝΑΣ δικαιούχος marketplace ανά (πάροχος, χρήστης): τυχαίο id = δεύτερος πωλητής στον πάροχο για τον
      // ίδιο μηχανικό όταν δύο εγγραφές φτάσουν μαζί.
      'generateDeterministicPaymentPayeeId',
      // ADR-947 Δ3 — ΕΝΑ αμετάβλητο στιγμιότυπο ανά (εκδότης, περιεχόμενο): ο σπόρος ΕΙΝΑΙ το digest του κανονικού
      // περιεχομένου (content-addressed, όπως ένα Git object). Τυχαίος αδελφός = δεύτερο «ίδιο» στιγμιότυπο στη διπλή
      // οριστικοποίηση, και η απόδειξη «αυτό το περιεχόμενο εκδόθηκε μία φορά» χάνεται.
      'generateDeterministicObjectiveValueSnapshotId',
    ];

    const WITH_RANDOM_SIBLING = DETERMINISTIC_GENERATORS.filter(
      (name) => !DETERMINISTIC_ONLY.includes(name),
    );

    // 🔑 ΑΜΦΙΔΡΟΜΗ, όπως η καραντίνα v5: μια λίστα εξαιρέσεων που δεν ελέγχεται
    // **σαπίζει σιωπηλά**. Αν κάποιος δώσει αύριο τυχαίο αδελφό σε μία από τις δύο, ή
    // σβήσει τον γεννήτορα, ΑΥΤΟ κοκκινίζει και ζητά να φύγει η γραμμή.
    it('the deterministic-only list names only generators that EXIST', () => {
      const ghosts = DETERMINISTIC_ONLY.filter((name) => !DETERMINISTIC_GENERATORS.includes(name));
      expect(ghosts).toEqual([]);
    });

    it('no deterministic-only generator has secretly grown a random sibling', () => {
      const grown = DETERMINISTIC_ONLY.filter(
        (name) =>
          typeof (service as unknown as Record<string, unknown>)[name.replace('Deterministic', '')]
            === 'function',
      );
      expect(grown).toEqual([]);
    });

    it.each(WITH_RANDOM_SIBLING)('%s mints the same kind as its random sibling', (name) => {
      const siblingName = name.replace('Deterministic', '');
      const sibling = (service as unknown as Record<string, unknown>)[siblingName];
      expect(typeof sibling).toBe('function');
      const prefixOf = (id: string): string => id.split('_')[0];
      expect(prefixOf(call(name, 'anchor-seed'))).toBe(
        prefixOf((sibling as NullaryGenerator).call(service)),
      );
    });

    /**
     * 🔴 **ΓΙΑΤΙ ΧΡΥΣΟ ΔΕΙΓΜΑ ΚΑΙ ΟΧΙ «δύο κλήσεις, ίδιο αποτέλεσμα» — ΜΕΤΡΗΜΕΝΟ.**
     *
     * Η πρώτη γραφή αυτής της άγκυρας έλεγχε `call(seed) === call(seed)`. Η
     * μετάλλαξη `deterministicUuid(seed + Date.now())` την άφησε **ΠΡΑΣΙΝΗ**: δύο
     * κλήσεις στο **ίδιο χιλιοστό** δίνουν τον ίδιο χρόνο. Η ισότητα **μέσα** στην
     * εκτέλεση είναι τυφλή σε εξάρτηση από **χρόνο, μηχανή ή στιγμιότυπο** — και
     * ακριβώς αυτές οι εξαρτήσεις σπάνε τον seeder.
     *
     * 🔑 **Το χρυσό δείγμα δεν είναι απλώς αυστηρότερο — είναι το ΣΩΣΤΟ συμβόλαιο.**
     * Το id **ΕΙΝΑΙ η διεύθυνση του εγγράφου** στο Firestore. Αν η τιμή για δεδομένο
     * σπόρο αλλάξει, κάθε **ήδη γραμμένο** έγγραφο γίνεται **απρόσιτο**: δεν είναι
     * θέμα στυλ, είναι **απώλεια δεδομένων**. Ο έλεγχος «ίδιος σπόρος ⇒ ίδιο id»
     * οφείλει να ισχύει **ΔΙΑΧΡΟΝΙΚΑ**, όχι μέσα στο ίδιο τρέξιμο.
     *
     * ⚠️ Οι τιμές είναι **καταγεγραμμένες, όχι επιλεγμένες**: παρήχθησαν από τους
     * ίδιους τους γεννήτορες (2026-09-02). Το `5` στο τρίτο τμήμα των τεσσάρων
     * τελευταίων **είναι** το χρέος της καραντίνας, ορατό με γυμνό μάτι.
     */
    const GOLDEN_SEED = 'anchor-seed';
    const GOLDEN_IDS: Readonly<Record<string, string>> = {
      // ADR-844 §13.8 — v4 nibble (περνά τη μηχανή `mintDeterministicV4Id`), άρα ο
      // επικυρωτής τον δέχεται. Ίδιο uuid με το `comp_` παρακάτω: **ίδιος σπόρος, ίδιος
      // κατακερματισμός, άλλο πρόθεμα** — δεν είναι αντιγραφή, είναι η απόδειξη ότι η
      // μηχανή είναι μία.
      generateDeterministicAuthReprovisionJournalId: 'arj_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicOwnershipKaekClaimId: 'okcl_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicTaxIdentityClaimId: 'txic_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-900 §8 #2 (2β.4) — ο σπόρος είναι ήδη HMAC (`public-unit-seed.ts`)· εδώ μόνο η μηχανή.
      generateDeterministicPublicUnitId: 'punit_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicCompanyId: 'comp_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-901 Φ4.5 — ΕΝΑ αίτημα εγγράφου ανά (υπόθεση, γραμμή, αιτών, ημέρα).
      generateDeterministicDocumentRequestId: 'cdr_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-901 §14.8 — ΕΝΑ σήμα ανά όψη.
      generateDeterministicConveyanceViewSignalId: 'cvs_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicDocumentObligorDesignationId: 'dobd_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicDocumentIssuanceAssignmentId: 'dias_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicPropertyUpkeepDeclarationId: 'pupk_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-945 §7.2 — ένας σπόρος, η ίδια μηχανή: ίδιο uuid με το `dias_`/`pupk_`, μόνο το πρόθεμα διαφέρει.
      generateDeterministicDocumentIssuanceRequestId: 'disr_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicDocumentIssuanceBidId: 'dibd_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-917 Φ3β — ίδιο uuid με το `pupk_`: ίδιος σπόρος, ίδια μηχανή· μόνο το πρόθεμα διαφέρει.
      generateDeterministicProjectBudgetLineId: 'pbl_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicPropertyHandoverId: 'phov_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicPropertyHandoverProtocolId: 'phpr_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-916 Φ-Γ1 / Φ-Β — καταγεγραμμένα από τους ίδιους τους γεννήτορες στη Σ4 (2026-10-22): έλειπαν, και το
      //    «κάθε γεννήτορας έχει χρυσό δείγμα» κοκκίνιζε από τότε.
      generateDeterministicPropertyHandoverDeliveryId: 'phdl_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicPropertyDossierId: 'pdos_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-923 §5.9 — σχήμα καταλόγου, id από (χώρος, κωδικός)· δύο παράμετροι, ο `call()` δίνει μία ⇒ σπόρος
      //    `catalog:<είδος>:anchor-seed:undefined`. Η άγκυρα φυλά ότι ο ΙΔΙΟΣ κωδικός δίνει το ΙΔΙΟ id διαχρονικά —
      //    χωρίς αυτό, μια αλλαγή σπόρου θα έκανε κάθε υπάρχουσα ιδιότητα «άγνωστη» και θα επέτρεπε διπλότυπους κωδικούς.
      generateDeterministicCatalogAttributeId: 'cattr_f2bffd92-cded-418f-8713-1478d48cf67e',
      generateDeterministicCatalogAttributeGroupId: 'cagrp_f6b1f452-f0cb-44cb-83de-1e1fd5472454',
      generateDeterministicCatalogMeasurementFamilyId: 'cmfam_1131f2d3-7c7b-4f5d-8767-fa0953e989da',
      generateDeterministicCatalogCategoryId: 'ccat_83e0abf8-3a78-49c7-8bf0-fd35e5eace45',
      generateDeterministicCatalogFamilyId: 'cfam_bee28522-2567-4959-848b-d4e2cc9288bc',
      // ADR-923 §5.10 — ίδιο σκεπτικό (το `cset` έχει μία παράμετρο ⇒ σπόρος `catalog:settings:anchor-seed`· η
      //    κράτηση τρεις ⇒ `…:anchor-seed:undefined:undefined`). Καταγεγραμμένα από τους ίδιους τους γεννήτορες, 2026-10-25.
      generateDeterministicCatalogProductModelId: 'cpmod_c33dea45-c517-4453-8e33-081359d81c55',
      generateDeterministicCatalogAssetId: 'casst_5712c1d2-fd9a-4f12-8db9-2b91a8d1c876',
      generateDeterministicSupplierBrandClaimId: 'sbrnd_0b74798d-14d6-40ed-8c4d-cb7f4c157855',
      generateDeterministicCatalogSupplierProfileId: 'cspro_023c2373-06c6-4899-85e5-4f0aa52d464f',
      generateDeterministicCatalogSettingsId: 'cset_8aa8a3f5-50c0-451c-8df4-eacfa0828dd1',
      generateDeterministicCatalogUniqueValueId: 'cuval_063bceee-787f-4e5a-8fd9-87c43f424c3b',
      // ADR-853 Ε3 Φάση 2 — τέσσερις παράμετροι, ο `call()` δίνει μία (σπόρος `anchor-seed:undefined:…`,
      //    ίδιο σκεπτικό με το `wacr`): το συμβόλαιο είναι «ίδιος σπόρος ⇒ ίδιο id, διαχρονικά».
      generateDeterministicIdempotencyRecordId: 'idr_4ad60692-1f51-41af-8816-c25429d2e5f9',
      generateDeterministicDrawingRevisionId: 'drev_a387d0b1-9ad7-5af3-8db1-b8faf2f9bf16',
      generateDeterministicFileId: 'file_a387d0b1-9ad7-5af3-8db1-b8faf2f9bf16',
      generateDeterministicRailingId: 'ral_a387d0b1-9ad7-5af3-8db1-b8faf2f9bf16',
      generateDeterministicSlabOpeningId: 'slbopn_a387d0b1-9ad7-5af3-8db1-b8faf2f9bf16',
      // ⚠️ ADR-660 §6 — **ΔΥΟ παράμετροι** (`companyId`, `uid`), ενώ ο `call()` δίνει
      //    **έναν** σπόρο ⇒ ο πραγματικός σπόρος είναι `'anchor-seed:undefined'`. Είναι
      //    άσχημο και **επίτηδες καταγεγραμμένο έτσι**: η άγκυρα δεν ρωτά «είναι όμορφη η
      //    κλήση;» αλλά «**δίνει ο ίδιος σπόρος το ίδιο id, διαχρονικά;**» — και αυτό
      //    ισχύει ακέραιο. Μια «διόρθωση» του harness ώστε να περνά δύο ορίσματα θα
      //    ΑΛΛΑΖΕ την καταγεγραμμένη τιμή, δηλαδή θα έσπαγε ακριβώς την ιδιότητα που
      //    φυλάει — το id **ΕΙΝΑΙ η διεύθυνση του εγγράφου** στο Firestore.
      generateDeterministicWorkspaceAccessRequestId: 'wacr_aa044400-10b9-4583-865f-97901fb1d075',
      // ADR-841 §7 Α21.21 Φάση Β — δύο παράμετροι (`companyId`, `seasonKey`), ίδιο σχήμα με το `wacr` από πάνω: ο
      //    πραγματικός σπόρος είναι `'anchor-seed:undefined'`, γι' αυτό το uuid **ταυτίζεται** με του `wacr`.
      generateDeterministicHolidayHoursQuestionId: 'hhq_aa044400-10b9-4583-865f-97901fb1d075',
      // ADR-867 — ίδια μηχανή ⇒ ίδια uuid όπου ο σπόρος συμπίπτει (`nteam`/`naway` = σκέτος σπόρος,
      //    `nblk` = `'anchor-seed:undefined'`). Τα `nthr` διαφέρουν επειδή φέρουν πρόθημα θέματος
      //    (`act:` / `rel:`) — αυτό ακριβώς κρατά χωριστά νήμα πράξης και νήμα σχέσης.
      generateDeterministicNetworkActTeamId: 'nteam_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicNetworkActThreadId: 'nthr_57bd03ab-cf49-47c7-86f2-f56494788cde',
      generateDeterministicNetworkAwayId: 'naway_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicNetworkBlockId: 'nblk_aa044400-10b9-4583-865f-97901fb1d075',
      // ADR-867 Β7 — κλειδί ιδεμποτησίας αποστολής: σπόρος `msg:anchor-seed:undefined` (δύο παράμετροι, ένα όρισμα —
      //    ίδιο σχήμα με το `wacr`). Καταγεγραμμένο από τον ίδιο τον γεννήτορα, 2026-09-19.
      generateDeterministicNetworkMessageId: 'nmsg_4e71aa59-cb50-4751-803e-556f9c4a46d0',
      generateDeterministicNetworkRelationshipThreadId: 'nthr_6b688050-cdbb-459e-850d-70f955dfb818',
      // Καταγεγραμμένα από τους ίδιους τους γεννήτορες, 2026-09-25 (ADR-884 Κ1). Όπου ο γεννήτορας παίρνει
      //    δύο παραμέτρους, ο σπόρος είναι `'anchor-seed:undefined'` — ίδιο uuid με το `wacr` (βλ. πάνω).
      generateDeterministicListingStatsId: 'lsta_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicListingViewMarkId: 'lvmk_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicListingViewSaltId: 'lvsl_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicListingViewShardId: 'lvsh_e31c49a5-a538-4f0c-8e0c-016178fda0f3',
      generateDeterministicSavedListingId: 'svls_aa044400-10b9-4583-865f-97901fb1d075',
      generateDeterministicSpatialTourId: 'stour_aa044400-10b9-4583-865f-97901fb1d075',
      generateDeterministicStayCalendarMonthId: 'scmo_aa044400-10b9-4583-865f-97901fb1d075',
      generateDeterministicStayExternalBlockId: 'sblk_aa044400-10b9-4583-865f-97901fb1d075',
      generateDeterministicTourAccessRequestId: 'tacr_aa044400-10b9-4583-865f-97901fb1d075',
      // ADR-890 §5.2 — καταγεγραμμένα από τους ίδιους τους γεννήτορες, 2026-09-26. Το `amks` παίρνει δύο
      //    παραμέτρους με διαχωριστή `@` ⇒ σπόρος `'anchor-seed@undefined'`.
      generateDeterministicAreaMarketRunId: 'amkr_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicAreaMarketSnapshotId: 'amks_a3465a29-77be-4408-8a03-69ee02783a05',
      generateDeterministicAreaMarketSeriesId: 'amsr_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicAreaMarketMapId: 'ammp_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      // ADR-ACC-010 §2.1.1 Φ4 — τρεις παράμετροι, ένα όρισμα ⇒ σπόρος `'anchor-seed:undefined:undefined'` (ίδιο uuid
      //    με το `lvsh`). Καταγεγραμμένο από τη μηχανή `deterministicV4Uuid`, 2026-10-15.
      generateDeterministicDepreciationRecordId: 'depr_e31c49a5-a538-4f0c-8e0c-016178fda0f3',
      // ADR-ACC-010 §2.1.1 Φ5 — δύο παράμετροι, ένα όρισμα ⇒ σπόρος `'anchor-seed:undefined'`.
      generateDeterministicDepreciationJournalEntryId: 'je_aa044400-10b9-4583-865f-97901fb1d075',
      // ADR-ACC-010 §2.1.1 Φ6 — δύο παράμετροι, ένα όρισμα ⇒ σπόρος `'anchor-seed:undefined'` (ίδιο uuid με το `je_`).
      generateDeterministicFiscalPeriodId: 'fp_aa044400-10b9-4583-865f-97901fb1d075',
      // ADR-923 Φ3β–Φ6α · ADR-917 — καταγεγραμμένα από τους ίδιους τους γεννήτορες, 2026-11-03 (έλειπαν, η σουίτα κοκκίνιζε).
      generateDeterministicCatalogPriceListId: 'cprl_319df660-2458-4640-889c-d178261b3c03',
      generateDeterministicCatalogPriceListVersionId: 'cplv_5e737f48-5987-42cf-8f3c-6b6305015129',
      generateDeterministicCatalogPriceListLineId: 'cplln_87c24040-b15e-4a2f-858a-f6bb2e85c6ab',
      generateDeterministicCatalogDiscountGroupId: 'cdgrp_26b746bd-411c-4e99-8aba-966329d310ba',
      generateDeterministicCatalogCustomerGroupId: 'ccgrp_b8f66f77-b4cc-4aed-81b5-a4758de01a46',
      generateDeterministicCatalogCustomerAssignmentId: 'ccasg_124798cf-2bfa-4524-897d-9c3ae8da23d2',
      generateDeterministicCatalogPricingSlotId: 'cpslt_fc017d48-d886-4348-8386-489349760f64',
      generateDeterministicCatalogPublicationRecipeId: 'cpubr_f1a9bbaf-4768-4f52-8db9-6bd9ccefaf8f',
      generateDeterministicCatalogPublicationRunId: 'cpubx_5a5de9c4-c380-49b3-8d3f-743cf0a804fe',
      generateDeterministicCatalogPricingViewSignalId: 'cpvs_18fea526-e4f8-4f35-864e-8f109a93d831',
      generateDeterministicCatalogPublicOutboxId: 'cpobx_cf10f160-bdbe-4220-81b9-3c7278bc0d4f',
      generateDeterministicCatalogImportProfileId: 'ciprf_a769375f-579a-48a4-851d-db136b7c72aa',
      generateDeterministicCatalogImportBatchId: 'cibat_14ad05af-93df-425e-8a22-03ea7240b242',
      generateDeterministicCatalogImportProposalId: 'cipsl_d1413ee3-667e-4ec3-84b0-13fde3d67a0a',
      generateDeterministicCatalogImportPageReadingId: 'cipgr_58c5dfd7-f233-452c-86c1-408be1905c36',
      // ADR-923 §5.5.2 Β5.1 — καταγεγραμμένο από τον ίδιο τον γεννήτορα, 2026-11-09 (έλειπε από το `35d83ba2`).
      generateDeterministicCatalogImportLabelMemoryId: 'cilm_1ed05a43-d195-4539-8b14-abe46c3ec845',
      // ADR-934 §5.2.2 Μ-β3 — καταγεγραμμένα από τους ίδιους τους γεννήτορες, 2026-11-09.
      generateDeterministicCatalogMediaSourceId: 'cmsrc_55b1bd5a-2d6d-4c1f-81ea-66b420d0fbe1',
      generateDeterministicCatalogImportAssetFetchId: 'ciafx_53e07c03-72b9-4897-8f53-b11d13f47405',
      generateDeterministicCatalogVisibilityRuleId: 'cvrul_f3fba08c-d5f5-422b-802e-918b416a292c',
      generateDeterministicSupplyRelationshipId: 'srel_980a4c08-54cc-410f-896b-33f3ff28f694',
      generateDeterministicSupplyRequestLinkId: 'srql_757fa58c-b8fe-465c-8788-4cd319590e8d',
      // ADR-923 §5.13 Ε6γ — καταγεγραμμένο από τον ίδιο τον γεννήτορα, 2026-11-03 (σπόρος με κενό δεύτερο άκρο).
      generateDeterministicPlatformCompanyContactId: 'cont_e045a89d-3ccc-4357-8ead-661b5abd4866',
      generateDeterministicExpenseJournalEntryId: 'je_ad2bbfb9-4463-4ba7-81bf-a021f9cc8d4b',
      // ADR-ACC-010 §2.1.1 Φ8 — σπόρος `journal-reversal:anchor-seed`. Καταγεγραμμένο 2026-11-07.
      generateDeterministicJournalReversalEntryId: 'je_7db81e23-0ecb-4b8a-83f1-4663814b8d4e',
      // ADR-928 §5.1 — σπόρος `subcontract:<είδος>:anchor-seed:` (δύο παράμετροι, ένα όρισμα ⇒ το `undefined` γίνεται
      //    κενό από το `join`). Καταγεγραμμένα από τους ίδιους τους γεννήτορες, 2026-11-03.
      generateDeterministicSubcontractClauseId: 'sccl_aba0b598-6176-44f8-8635-7029dd94980f',
      generateDeterministicSubcontractClauseVersionId: 'sccv_2f5c2aea-3d1a-4a94-84cb-4e187ab2bf2d',
      generateDeterministicSubcontractTradeTemplateId: 'sctt_f9154670-cba9-44e4-8e08-db20e0a6efe0',
      generateDeterministicSubcontractRevisionId: 'scrv_968ca1e7-e8f8-46a9-8aa6-9ed001efdc55',
      // ADR-929 Δ11 — σπόρος `plan-reading:anchor-seed:undefined` (δύο παράμετροι, ένα όρισμα). Καταγεγραμμένο
      //    από τον ίδιο τον γεννήτορα, 2026-11-04.
      generateDeterministicPlanReadingId: 'plrd_c93cf899-99c5-4fc8-83aa-a5f9ec415e06',
      // ADR-942 Φ2 · ADR-ACC-030 · ADR-943 §5.7 — καταγεγραμμένα από τους ίδιους τους γεννήτορες, 2026-11-18 (έλειπαν, η
      //    σουίτα κοκκίνιζε). Το `cdp_` = σκέτος σπόρος ⇒ ίδιο uuid με το `dias_`/`pupk_`· οι άλλοι τρεις φέρουν πρόθημα σπόρου.
      generateDeterministicDocumentRequestProvisionId: 'cdp_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
      generateDeterministicInvoicePaymentId: 'ipay_5a088c3e-8da8-4886-83bb-1764c714b97d',
      generateDeterministicPaymentPayeeId: 'ppye_0d4908a2-a7e9-4023-8cfe-cea77feb5bfb',
      generateDeterministicPaymentProviderEventId: 'pevt_fa88e3df-f81e-4595-872d-0cb19e598dab',
      // ADR-947 Δ3 — σκέτος σπόρος ⇒ ίδιο uuid με το `cdp_`/`dibd_`. Καταγεγραμμένο από τον ίδιο τον γεννήτορα, 2026-11-29
      //    (έλειπε από το `72feb4c1`, η σουίτα κοκκίνιζε).
      generateDeterministicObjectiveValueSnapshotId: 'ovsn_a387d0b1-9ad7-4af3-8db1-b8faf2f9bf16',
    };

    // Ένας ΝΕΟΣ γεννήτορας δεν μπορεί να μπει σιωπηλά: οφείλει να δηλώσει το
    // συμβόλαιο διάρκειάς του, αλλιώς αυτό κοκκινίζει.
    it('every enumerated generator has a recorded golden id', () => {
      const undeclared = DETERMINISTIC_GENERATORS.filter((name) => !(name in GOLDEN_IDS));
      expect(undeclared).toEqual([]);
    });

    // 🔑 Η ΙΔΙΟΤΗΤΑ ΠΟΥ ΚΡΑΤΑ ΤΟΝ SEEDER IDEMPOTENT (N.7.2 #3) — αφύλακτη ως σήμερα.
    // Χωρίς αυτήν, κάθε επανεκτέλεση σποράς γεννά ΝΕΑ εταιρεία και ΝΕΑ βιτρίνα, και
    // ο κατάλογος γεμίζει διπλότυπα που κανείς δεν ξεχωρίζει από τα αληθινά.
    it.each(DETERMINISTIC_GENERATORS)('%s still mints its recorded id', (name) => {
      expect(call(name, GOLDEN_SEED)).toBe(GOLDEN_IDS[name]);
    });

    it.each(DETERMINISTIC_GENERATORS)('%s: a different seed yields a different id', (name) => {
      expect(call(name, 'seed-alpha')).not.toBe(call(name, 'seed-beta'));
    });
  });

  // ===== VALIDATION =====
  describe('validateId', () => {
    it('returns true for valid enterprise ID', () => {
      const id = service.generateCompanyId();
      expect(service.validateId(id)).toBe(true);
    });

    it('returns false for random string', () => {
      expect(service.validateId('random-string-here')).toBe(false);
    });

    it('returns false for empty string', () => {
      expect(service.validateId('')).toBe(false);
    });

    it('returns false for missing prefix', () => {
      expect(service.validateId('550e8400-e29b-41d4-a716-446655440000')).toBe(false);
    });
  });

  // ===== PARSING =====
  describe('parseId', () => {
    it('parses valid ID into components', () => {
      const id = service.generateCompanyId();
      const parsed = service.parseId(id);

      expect(parsed).not.toBeNull();
      expect(parsed!.prefix).toBe(ENTERPRISE_ID_PREFIXES.COMPANY);
      expect(parsed!.uuid).toMatch(UUID_V4_REGEX);
    });

    it('returns null for invalid ID', () => {
      expect(service.parseId('invalid')).toBeNull();
    });

    it('returns null for empty string', () => {
      expect(service.parseId('')).toBeNull();
    });
  });

  // ===== getIdType =====
  describe('getIdType', () => {
    it('returns prefix for valid ID', () => {
      const id = service.generateProjectId();
      expect(service.getIdType(id)).toBe(ENTERPRISE_ID_PREFIXES.PROJECT);
    });

    it('returns null for invalid ID', () => {
      expect(service.getIdType('not-an-id')).toBeNull();
    });
  });

  // ===== isLegacyId =====
  describe('isLegacyId', () => {
    it('enterprise ID is not legacy', () => {
      const id = service.generateCompanyId();
      expect(service.isLegacyId(id)).toBe(false);
    });

    it('random string is legacy', () => {
      expect(service.isLegacyId('old-format-id-12345')).toBe(true);
    });

    it('Date.now() style is legacy', () => {
      expect(service.isLegacyId('1700000000000')).toBe(true);
    });
  });

  // ===== STATS & CACHE =====
  describe('stats and cache', () => {
    it('getStats returns counters', () => {
      service.generateCompanyId();
      service.generateProjectId();
      const stats = service.getStats();

      expect(stats.totalGenerated).toBeGreaterThanOrEqual(2);
      expect(stats.config).toBeDefined();
    });

    it('clearCaches resets state', () => {
      service.generateCompanyId();
      service.clearCaches();
      const stats = service.getStats();
      expect(stats.cacheSize).toBe(0);
    });
  });
});
