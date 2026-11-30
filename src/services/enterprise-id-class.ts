/**
 * ENTERPRISE ID GENERATION — CORE CLASS
 *
 * Cryptographically secure, collision-resistant ID generation. Extracted from
 * `enterprise-id.service.ts` (2026-05-06) to break a circular import:
 *
 *   service.ts re-exports convenience.ts
 *     ↓
 *   convenience.ts imports the singleton from enterprise-id-singleton.ts
 *     ↓
 *   singleton.ts imports THIS class file (linear, no cycle)
 *
 * The class has a single dependency (`./enterprise-id-prefixes`), so this file
 * is a leaf in the import graph. The previous co-location of the class with
 * the convenience-helper re-exports created a webpack TDZ at runtime where
 * `const P = ENTERPRISE_ID_PREFIXES` was sometimes evaluated after a method
 * referenced it via the cycle.
 *
 * Public API exposed from `./enterprise-id.service` (facade) is unchanged —
 * consumers continue to import `EnterpriseIdService` / `enterpriseIdService` /
 * `generate*Id` from there.
 *
 * @module services/enterprise-id-class
 * @version 2.1.0 (2026-05-06 cycle-break)
 */

import { ENTERPRISE_ID_PREFIXES, type EnterpriseIdPrefix } from './enterprise-id-prefixes';
import type { EnterpriseId, IdGenerationConfig } from './enterprise-id-types';
import { deterministicUuid, deterministicV4Uuid } from './enterprise-id-deterministic';
import { SubcontractIdGenerators } from './enterprise-id-subcontract-generators';

// Alias for compact generator methods
const P = ENTERPRISE_ID_PREFIXES;

export class EnterpriseIdService extends SubcontractIdGenerators {
  private readonly config: IdGenerationConfig;
  private readonly generatedIds = new Set<string>();
  private readonly cache = new Map<string, EnterpriseId>();

  constructor(config: Partial<IdGenerationConfig> = {}) {
    super();
    this.config = {
      maxRetries: 3,
      // Opt-in only — see enterprise-id-singleton.ts. Default off to keep the dev
      // console clean (was firing console.debug on every id generation).
      enableLogging: process.env.NEXT_PUBLIC_DEBUG_ENTERPRISE_ID === 'true',
      enableCache: true,
      cacheSize: 1000,
      ...config,
    };
  }

  // --- Core Engine ---

  private generateSecureUuid(): string {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }

    const array = new Uint8Array(16);
    crypto.getRandomValues(array);
    array[6] = (array[6] & 0x0f) | 0x40;
    array[8] = (array[8] & 0x3f) | 0x80;

    const hex = Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }

  /**
   * ADR-632 Φ5 — deterministic id (`prefix_<seededUuid>`). Δεν περνά από το
   * uniqueness-retry loop του {@link generateId} (σκόπιμα επαναλήψιμο). Ο pure
   * seeded-hash ζει στο `./enterprise-id-deterministic` (SRP/N.7.1).
   */
  protected generateDeterministicId(prefix: EnterpriseIdPrefix, seed: string): string {
    return `${prefix}_${deterministicUuid(seed)}`;
  }

  protected generateId(prefix: EnterpriseIdPrefix): EnterpriseId {
    let attempts = 0;
    let id: string;
    let uuid: string;

    do {
      if (attempts >= this.config.maxRetries) {
        throw new Error(`Failed to generate unique ID after ${this.config.maxRetries} attempts`);
      }
      uuid = this.generateSecureUuid();
      id = `${prefix}_${uuid}`;
      attempts++;
    } while (this.generatedIds.has(id));

    this.generatedIds.add(id);

    if (this.config.enableCache && this.cache.size >= this.config.cacheSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }

    const enterpriseId: EnterpriseId = { id, prefix, uuid, timestamp: Date.now() };

    if (this.config.enableCache) this.cache.set(id, enterpriseId);
    if (this.config.enableLogging) console.debug(`Generated enterprise ID: ${id} (attempts: ${attempts})`);

    return enterpriseId;
  }

  // --- Entity-Specific Generators ---

  // Core Business Entities
  generateCompanyId(): string { return this.generateId(P.COMPANY).id; }
  /**
   * Σταθερή ταυτότητα εταιρείας από σταθερό `seed` — για οργανισμούς που
   * **ξαναδημιουργούνται idempotent** αντί να γεννιούνται μία φορά (σπορά
   * δοκιμαστικών δεδομένων· δες `config/demo-professionals.ts`).
   *
   * 🔴 **Ο ΛΟΓΟΣ ΕΙΝΑΙ Η ΕΠΑΝΕΚΤΕΛΕΣΗ, ΟΧΙ Η ΚΟΜΨΟΤΗΤΑ**: με τυχαίο id, κάθε
   * τρέξιμο του seeder θα γεννούσε **νέα** εταιρεία και **νέα** βιτρίνα, και ο
   * κατάλογος θα γέμιζε διπλότυπα που κανείς δεν μπορεί να ξεχωρίσει από τα
   * αληθινά — ούτε να διαγράψει, γιατί **κανείς δεν κρατά τη λίστα**. Με σταθερό
   * id, η δεύτερη εκτέλεση **ξαναγράφει το ίδιο έγγραφο** και η διαγραφή
   * ξαναϋπολογίζει ακριβώς τα ίδια κλειδιά (N.7.2 #3).
   *
   * ⚠️ **ΠΟΤΕ για πραγματικό οργανισμό**: το seed θα ήταν τότε *«το όνομα ορίζει
   * την ταυτότητα»*, και δύο εταιρείες με το ίδιο όνομα θα ήταν **μία**.
   */
  generateDeterministicCompanyId(seed: string): string {
    // 🔴 **ΓΙΑΤΙ ΔΕΝ ΚΑΛΕΙ ΣΚΕΤΟ ΤΟΝ `generateDeterministicId` — ΜΕΤΡΗΜΕΝΟ 2026-09-02**
    //
    // Ο {@link deterministicUuid} εκπέμπει nibble έκδοσης **`5`** *(name-based,
    // σημασιολογικά σωστό)*. Αλλά ο **επικυρωτής του ίδιου έργου** δέχεται
    // **μόνο v4**: `enterprise-id-parse.ts:24` ⇒ `isValidEnterpriseId('comp_<v5>')`
    // επιστρέφει **`false`**.
    //
    // Η συνέπεια δεν ήταν θεωρητική: το `readsAsWorkspaceIdentity` *(που είναι
    // `isValidEnterpriseId` + έλεγχος προθέματος)* απέρριπτε την ταυτότητα, ο
    // `resolveAlias` έπεφτε στο `workspace_aliases`, δεν έβρισκε, και το
    // `/pro/<ταυτότητα>` έδειχνε **«Δεν υπάρχει βιτρίνα σε αυτή τη διεύθυνση»**
    // για βιτρίνα που **υπήρχε και φαινόταν στον κατάλογο**.
    //
    // ⚠️ **ΤΟ ΥΠΟΚΕΙΜΕΝΟ ΣΦΑΛΜΑ ΕΙΝΑΙ ΕΥΡΥΤΕΡΟ ΚΑΙ ΔΕΝ ΘΕΡΑΠΕΥΕΤΑΙ ΕΔΩ**: το ίδιο
    // ισχύει για **κάθε** `generateDeterministic*Id` *(αρχείο, αναθεώρηση σχεδίου)*.
    // Η καθολική θεραπεία *(v4 nibble στον `deterministicUuid`, ή διεύρυνση του
    // `UUID_V4`)* αλλάζει **κοινό πυρήνα** και αξίζει δική της απόφαση — δες
    // ADR-841 Α9.6. Μετρήθηκε ότι **κανένα** v5 id δεν έχει γραφτεί στη βάση.
    //
    // 🔑 Ξαναγράφεται **μόνο το nibble**, όχι δεύτερος κατακερματισμός: ίδιος
    // σπόρος ⇒ ίδιο id, και μηδέν διπλότυπη μηχανή (N.18).
    return this.mintDeterministicV4Id(P.COMPANY, seed);
  }

  /**
   * **Ντετερμινιστικό id που ΠΕΡΝΑ τον επικυρωτή του έργου** (v4 nibble) — ο κανόνας
   * του {@link generateDeterministicCompanyId}, γραμμένος **μία** φορά (ADR-851).
   *
   * 🔴 Εξήχθη όταν χρειάστηκαν **δύο ακόμη** ντετερμινιστικές ταυτότητες που
   * **επικυρώνονται** (η διεκδίκηση λογαριασμού · το αίτημα ένταξης, που ταξιδεύει σε
   * διεύθυνση API). Με τον σκέτο {@link generateDeterministicId} θα ήταν v5 ⇒
   * `isValidEnterpriseId` **`false`** ⇒ η διαδρομή θα απέρριπτε **δική μας** ταυτότητα.
   *
   * ⛔ **ΛΕΓΕΤΑΙ `mint…`, ΟΧΙ `generateDeterministic…Id` — ΜΗΝ ΤΟ ΓΥΡΙΣΕΙΣ ΠΙΣΩ.** Η άγκυρα
   * (`enterprise-id.service.test.ts`) σαρώνει την αλυσίδα με
   * `/^generateDeterministic[A-Z][A-Za-z0-9]*Id$/` ώστε να πιάνει **κάθε** γεννήτορα
   * οντότητας, και όσους μπουν αύριο· αυτή είναι **η μηχανή**, με `(prefix, seed)`.
   * 🔴 **ΜΕΤΡΗΜΕΝΟ 2026-09-12**: με το παλιό όνομα η σάρωση της έδινε τον σπόρο **ως
   * πρόθεμα** ⇒ `TypeError`, **4 από 9** κόκκινες· το σχόλιο της άγκυρας *«η μηχανή δεν
   * ταιριάζει σκόπιμα»* ήταν **ψευδές από το `68230ba5`** (ADR-851). Θεραπεύτηκε το
   * **όνομα** — χαλάρωση της σάρωσης θα άνοιγε την πόρτα σε κάθε μελλοντική μηχανή.
   */
  protected mintDeterministicV4Id(prefix: EnterpriseIdPrefix, seed: string): string {
    // 🔑 Το σώμα μετακόμισε στο `./enterprise-id-deterministic` (ADR-873 Φ1 · S0.1) ώστε
    //    να είναι **φορητό**: το `functions/` το παίρνει με προβολή (ADR-874 / CHECK 3.93)
    //    αντί για δεύτερη μηχανή hash. Η μέθοδος μένει — είναι το όνομα που κρατά την
    //    άγκυρα των γεννητόρων μακριά από τη μηχανή (ADR-851).
    return `${prefix}_${deterministicV4Uuid(seed)}`;
  }

  // ⚠️ Οι ταυτότητες του **κύκλου ένταξης** (`arj` · `wacr` · `winv`) μετακόμισαν στο
  //    `./enterprise-id-access-generators` (N.7.1 — το αρχείο άγγιξε τις 500 γραμμές).
  //    Η **μηχανή** από πάνω έμεινε εδώ επίτηδες: δες την κεφαλίδα εκείνου του αρχείου.

  generateProjectId(): string { return this.generateId(P.PROJECT).id; }
  generateBuildingId(): string { return this.generateId(P.BUILDING).id; }
  generatePropertyId(): string { return this.generateId(P.PROPERTY).id; }
  generateStorageId(): string { return this.generateId(P.STORAGE).id; }
  /** ADR-931 — κοινόχρηστος χώρος κτιρίου. */
  generateCommonSpaceId(): string { return this.generateId(P.COMMON_SPACE).id; }
  generateParkingId(): string { return this.generateId(P.PARKING).id; }
  generateContactId(): string { return this.generateId(P.CONTACT).id; }
  generateFloorId(): string { return this.generateId(P.FLOOR).id; }
  generateNavigationId(): string { return this.generateId(P.NAVIGATION).id; }
  generateRouteConfigId(): string { return this.generateId(P.ROUTE_CONFIG).id; }
  generateDocumentId(): string { return this.generateId(P.DOCUMENT).id; }
  generateUserId(): string { return this.generateId(P.USER).id; }
  generateAssetId(): string { return this.generateId(P.ASSET).id; }
  generateRelationshipId(): string { return this.generateId(P.RELATIONSHIP).id; }
  generateMemberId(): string { return this.generateId(P.MEMBER).id; }
  generateWorkspaceId(): string { return this.generateId(P.WORKSPACE).id; }
  generateAddressId(): string { return this.generateId(P.ADDRESS).id; }
  generateOpportunityId(): string { return this.generateId(P.OPPORTUNITY).id; }
  generateLandownerId(): string { return this.generateId(P.LANDOWNER).id; }
  // ADR-777 Α1/Α11/Α20 — γη, δημόσιο κτίριο, διάθεση: ζουν στο
  // PublicRegistryIdGenerators (διακομιστής μόνο, SPEC-777A §14.4).
  /** ADR-759 Φ2 — survey_records doc id. */
  generateSurveyRecordId(): string { return this.generateId(P.SURVEY_RECORD).id; }
  /**
   * ADR-759 Φ2β — ids for the REPEATING ROWS of a survey record.
   *
   * 🔴 Call these ONCE, when the row is created, and never again. This is Revit's
   * `UniqueId` contract: assigned at creation, stable for the life of the element.
   * Calling one during render would mint a new id every frame and destroy row
   * identity — `survey-list-config.test.ts` guards it.
   */
  generateSurveyActId(): string { return this.generateId(P.SURVEY_ACT).id; }
  generateSurveyApprovalId(): string { return this.generateId(P.SURVEY_APPROVAL).id; }
  generateSurveyTitleDeedId(): string { return this.generateId(P.SURVEY_TITLE_DEED).id; }

  // Legal Documents & Obligations
  generateSectionId(): string { return this.generateId(P.SECTION).id; }
  generateArticleId(): string { return this.generateId(P.ARTICLE).id; }
  generateParagraphId(): string { return this.generateId(P.PARAGRAPH).id; }
  generateObligationId(): string { return this.generateId(P.OBLIGATION).id; }
  generateTransmittalId(): string { return this.generateId(P.TRANSMITTAL).id; }

  // OAuth 2.1 Authorization Server (ADR-738)
  generateOAuthClientId(): string { return this.generateId(P.OAUTH_CLIENT).id; }
  generateOAuthAuthRequestId(): string { return this.generateId(P.OAUTH_AUTH_REQUEST).id; }
  generateOAuthCodeId(): string { return this.generateId(P.OAUTH_CODE).id; }
  generateOAuthTokenId(): string { return this.generateId(P.OAUTH_TOKEN).id; }
  generateOAuthConsentId(): string { return this.generateId(P.OAUTH_CONSENT).id; }

  // Runtime & Ephemeral
  generateSessionId(): string { return this.generateId(P.SESSION).id; }
  generateTransactionId(): string { return this.generateId(P.TRANSACTION).id; }
  generateNotificationId(): string { return this.generateId(P.NOTIFICATION).id; }
  generateTaskId(): string { return this.generateId(P.TASK).id; }
  generateEventId(): string { return this.generateId(P.EVENT).id; }
  generateRequestId(): string { return this.generateId(P.REQUEST).id; }
  generateMessageId(): string { return this.generateId(P.MESSAGE).id; }
  generateJobId(): string { return this.generateId(P.JOB).id; }

  // DXF / CAD Viewer
  generateOverlayId(): string { return this.generateId(P.OVERLAY).id; }
  generateLevelId(): string { return this.generateId(P.LEVEL).id; }
  /** ADR-375 Phase B.3 — BIM View Template ID (prefix: vtmpl). */
  generateViewTemplateId(): string { return this.generateId(P.VIEW_TEMPLATE).id; }

  // Floorplan Background System (ADR-340)
  generateFloorplanBackgroundId(): string { return this.generateId(P.RASTER_BACKGROUND).id; }

  // UI & Visualization
  generateLayerId(): string { return this.generateId(P.LAYER).id; }
  generateElementId(): string { return this.generateId(P.ELEMENT).id; }
  generateHistoryId(): string { return this.generateId(P.HISTORY).id; }
  generateAnnotationId(): string { return this.generateId(P.ANNOTATION).id; }
  generateControlPointId(): string { return this.generateId(P.CONTROL_POINT).id; }
  generateEntityId(): string { return this.generateId(P.ENTITY).id; }
  generateCustomizationId(): string { return this.generateId(P.CUSTOMIZATION).id; }

  // Observability & Monitoring
  generateErrorId(): string { return this.generateId(P.ERROR).id; }
  generateMetricId(): string { return this.generateId(P.METRIC).id; }
  generateAlertId(): string { return this.generateId(P.ALERT).id; }
  generateTraceId(): string { return this.generateId(P.TRACE).id; }
  generateSpanId(): string { return this.generateId(P.SPAN).id; }
  generateSearchId(): string { return this.generateId(P.SEARCH).id; }
  generateAuditId(): string { return this.generateId(P.AUDIT).id; }

  // DevOps & Operations
  generateDeploymentId(): string { return this.generateId(P.DEPLOYMENT).id; }
  generateContainerId(): string { return this.generateId(P.CONTAINER).id; }
  generatePipelineId(): string { return this.generateId(P.PIPELINE).id; }
  generateBackupId(): string { return this.generateId(P.BACKUP).id; }
  generateRestoreId(): string { return this.generateId(P.RESTORE).id; }
  generateMigrationId(): string { return this.generateId(P.MIGRATION).id; }
  generateTemplateId(): string { return this.generateId(P.TEMPLATE).id; }
  generateOperationId(): string { return this.generateId(P.OPERATION).id; }

  // BOQ (ADR-175)
  generateBoqItemId(): string { return this.generateId(P.BOQ_ITEM).id; }
  generateBoqCategoryId(): string { return this.generateId(P.BOQ_CATEGORY).id; }
  generateBoqTemplateId(): string { return this.generateId(P.BOQ_TEMPLATE).id; }

  // Accounting (ADR-ACC)
  generateJournalEntryId(): string { return this.generateId(P.JOURNAL_ENTRY).id; }
  generateInvoiceAccId(): string { return this.generateId(P.INVOICE_ACC).id; }
  generateBankTransactionId(): string { return this.generateId(P.BANK_TRANSACTION).id; }
  generateApyCertificateId(): string { return this.generateId(P.APY_CERTIFICATE).id; }
  generateServicePresetId(): string { return this.generateId(P.SERVICE_PRESET).id; }
  generateCustomCategoryId(): string { return this.generateId(P.CUSTOM_CATEGORY).id; }
  generateCustomerBalanceId(): string { return this.generateId(P.CUSTOMER_BALANCE).id; }
  /** ADR-ACC-010 §2.1.1 Φ6 — Η ΜΙΑ περίοδος (μισθωτής, κλειδί `YYYY-MM`): ντετερμινιστικό ⇒ κλείσιμο/κλείδωμα ανά μισθωτή (SAP OB52 ανά company code). */
  generateDeterministicFiscalPeriodId(companyId: string, periodKey: string): string { return this.mintDeterministicV4Id(P.FISCAL_PERIOD, `${companyId}:${periodKey}`); }
  generateAccountingAuditLogId(): string { return this.generateId(P.ACCOUNTING_AUDIT_LOG).id; }
  generateFixedAssetId(): string { return this.generateId(P.FIXED_ASSET).id; }
  /** ADR-ACC-010 §2.1.1 Φ4 — Η ΜΙΑ απόσβεση (μισθωτής, πάγιο, χρήση): ντετερμινιστικό ⇒ η επανεκτέλεση δεν διπλασιάζει. */
  generateDeterministicDepreciationRecordId(companyId: string, assetId: string, fiscalYear: number): string { return this.mintDeterministicV4Id(P.DEPRECIATION, `${companyId}:${assetId}:${fiscalYear}`); }
  /** ADR-ACC-010 §2.1.1 Φ5 — Η εγγραφή Ε-Ε της αναθεώρησης `revision` μιας απόσβεσης: ντετερμινιστικό ⇒ η επανεκτέλεση δεν διπλασιάζει έξοδο. */
  generateDeterministicDepreciationJournalEntryId(depreciationRecordId: string, revision: number): string { return this.mintDeterministicV4Id(P.JOURNAL_ENTRY, `${depreciationRecordId}:${revision}`); }
  generateEfkaPaymentId(): string { return this.generateId(P.EFKA_PAYMENT).id; }
  generateImportBatchId(): string { return this.generateId(P.IMPORT_BATCH).id; }
  generateMatchGroupId(): string { return this.generateId(P.MATCH_GROUP).id; }
  generateMatchingRuleId(): string { return this.generateId(P.MATCHING_RULE).id; }
  generateExpenseDocId(): string { return this.generateId(P.EXPENSE_DOC).id; }
  generateChequeId(): string { return this.generateId(P.CHEQUE).id; }

  // Construction & Building
  generateMilestoneId(): string { return this.generateId(P.MILESTONE).id; }
  generateConstructionPhaseId(): string { return this.generateId(P.CONSTRUCTION_PHASE).id; }
  generateConstructionTaskId(): string { return this.generateId(P.CONSTRUCTION_TASK).id; }
  generateConstructionBaselineId(): string { return this.generateId(P.CONSTRUCTION_BASELINE).id; }
  generateConstructionResourceAssignmentId(): string { return this.generateId(P.CONSTRUCTION_RESOURCE_ASSIGNMENT).id; }
  generateConstructionAlertId(): string { return this.generateId(P.CONSTRUCTION_ALERT).id; }

  // Attendance (ADR-170)
  generateAttendanceQrTokenId(): string { return this.generateId(P.ATTENDANCE_QR_TOKEN).id; }
  generateAttendanceEventId(): string { return this.generateId(P.ATTENDANCE_EVENT).id; }

  // Address Corrections Telemetry (ADR-332 §3.7 Phase 9)
  generateAddressCorrectionLogId(): string { return this.generateId(P.ADDRESS_CORRECTION_LOG).id; }

  // HR & Employment
  generateEmploymentRecordId(): string { return this.generateId(P.EMPLOYMENT_RECORD).id; }
  generateAppointmentId(): string { return this.generateId(P.APPOINTMENT).id; }

  // Org Structure (ADR-326)
  generateOrgStructureId(): string { return this.generateId(P.ORG_STRUCTURE).id; }
  generateOrgDepartmentId(): string { return this.generateId(P.ORG_DEPARTMENT).id; }
  generateOrgMemberId(): string { return this.generateId(P.ORG_MEMBER).id; }

  // Integrations & AI
  generateWebhookId(): string { return this.generateId(P.WEBHOOK).id; }
  generateLearnedPatternId(): string { return this.generateId(P.LEARNED_PATTERN).id; }
  generateVoiceCommandId(): string { return this.generateId(P.VOICE_COMMAND).id; }

  // File & Media
  generatePhotoId(): string { return this.generateId(P.PHOTO).id; }
  generateAttachmentId(): string { return this.generateId(P.ATTACHMENT).id; }
  generateFileId(): string { return this.generateId(P.FILE).id; }
  /**
   * Σταθερό id ανά (εταιρεία, οντότητα, domain/category, ταυτότητα αρχείου):
   * δύο μεταφορτώσεις του ΙΔΙΟΥ αρχείου στην ίδια θέση ⇒ ΕΝΑ `files` doc και
   * ΕΝΑ Storage object (το path εμπεριέχει το fileId), αντί για δύο ορφανά.
   * Ίδιο σκεπτικό με το {@link generateDeterministicDrawingRevisionId} (ADR-651 Φ.Η).
   */
  generateDeterministicFileId(seed: string): string { return this.generateDeterministicId(P.FILE, seed); }
  generateShareId(): string { return this.generateId(P.SHARE).id; }
  generateDispatchId(): string { return this.generateId(P.DISPATCH).id; }
  generatePendingId(): string { return this.generateId(P.PENDING).id; }
  generateSubscriptionId(): string { return this.generateId(P.SUBSCRIPTION).id; }
  generateFolderId(): string { return this.generateId(P.FOLDER).id; }
  generateCommentId(): string { return this.generateId(P.COMMENT).id; }
  generateApprovalId(): string { return this.generateId(P.APPROVAL).id; }
  generateBankAccountId(): string { return this.generateId(P.BANK_ACCOUNT).id; }
  generateOptimisticId(): string { return this.generateId(P.OPTIMISTIC).id; }
  generateTempId(): string { return this.generateId(P.TEMP).id; }

  // AI Pipeline & Audit
  generateFeedbackId(): string { return this.generateId(P.FEEDBACK).id; }
  generatePipelineAuditId(): string { return this.generateId(P.PIPELINE_AUDIT).id; }
  generateEntityAuditId(): string { return this.generateId(P.ENTITY_AUDIT).id; }
  generateContractId(): string { return this.generateId(P.CONTRACT).id; }
  generateConveyanceCaseId(): string { return this.generateId(P.CONVEYANCE_CASE).id; }
  generateEngagementId(): string { return this.generateId(P.ENGAGEMENT).id; }
  generateEngagementInvitationId(): string { return this.generateId(P.ENGAGEMENT_INVITATION).id; }
  generateConveyanceContributionId(): string { return this.generateId(P.CONVEYANCE_CONTRIBUTION).id; }
  /** ADR-901 Φ4.5 — ΕΝΑ αίτημα εγγράφου ανά (υπόθεση, γραμμή, αιτών, ημέρα): το `create` του δεύτερου αποτυγχάνει (anti-spam). */
  generateDeterministicDocumentRequestId(seed: string): string { return this.mintDeterministicV4Id(P.DOCUMENT_REQUEST, seed); }
  /** ADR-942 Φ2 — ΕΝΑ δόσιμο ανά (υπόθεση, στοιχείο, αρχείο): δεύτερο δόσιμο του ίδιου αρχείου = ίδιο έγγραφο (ιδεμποτικό). */
  generateDeterministicDocumentRequestProvisionId(seed: string): string { return this.mintDeterministicV4Id(P.DOCUMENT_REQUEST_PROVISION, seed); }
  /** ADR-901 §14.8 — ΕΝΑ σήμα ανά όψη: ο γραφέας και ο listener βρίσκουν το ίδιο έγγραφο χωρίς ερώτημα. */
  generateDeterministicConveyanceViewSignalId(seed: string): string { return this.mintDeterministicV4Id(P.CONVEYANCE_VIEW_SIGNAL, seed); }
  generatePipelineQueueId(): string { return this.generateId(P.PIPELINE_QUEUE).id; }
  generateBrokerageId(): string { return this.generateId(P.BROKERAGE).id; }
  generateCommissionId(): string { return this.generateId(P.COMMISSION).id; }

  // Payment & Financial
  generatePaymentPlanId(): string { return this.generateId(P.PAYMENT_PLAN).id; }
  generatePlanGroupId(): string { return this.generateId(P.PLAN_GROUP).id; }
  generatePaymentRecordId(): string { return this.generateId(P.PAYMENT_RECORD).id; }
  generateLoanId(): string { return this.generateId(P.LOAN).id; }
  generateDebtMaturityId(): string { return this.generateId(P.DEBT_MATURITY).id; }
  generateBudgetVarianceId(): string { return this.generateId(P.BUDGET_VARIANCE).id; }

  // Procurement (ADR-267)
  generatePurchaseOrderId(): string { return this.generateId(P.PURCHASE_ORDER).id; }
  generatePOItemId(): string { return this.generateId(P.PO_ITEM).id; }
  generatePOAttachmentId(): string { return this.generateId(P.PO_ATTACHMENT).id; }

  // Quotes & RFQ (ADR-327)
  generateQuoteId(): string { return this.generateId(P.QUOTE).id; }
  generateRfqId(): string { return this.generateId(P.RFQ).id; }
  generateVendorInviteId(): string { return this.generateId(P.VENDOR_INVITE).id; }
  generateVendorInviteCredentialId(): string { return this.generateId(P.VENDOR_INVITE_CREDENTIAL).id; }
  generateTradeId(): string { return this.generateId(P.TRADE).id; }
  generateSourcingEventId(): string { return this.generateId(P.SOURCING_EVENT).id; }
  generateRfqLineId(): string { return this.generateId(P.RFQ_LINE).id; }
  generateQuoteLineId(): string { return this.generateId(P.QUOTE_LINE).id; }

  // Material Catalog (ADR-330 Phase 4)
  generateMaterialId(): string { return this.generateId(P.MATERIAL).id; }

  // Framework Agreements (ADR-330 Phase 5)
  generateFrameworkAgreementId(): string { return this.generateId(P.FRAMEWORK_AGREEMENT).id; }

  // Reports & Cash Flow (ADR-268)
  generateSavedReportId(): string { return this.generateId(P.SAVED_REPORT).id; }
  generateRecurringPaymentId(): string { return this.generateId(P.RECURRING_PAYMENT).id; }

  // DXF Text Engine (ADR-344)
  generateTextTemplateId(): string { return this.generateId(P.TEXT_TEMPLATE).id; }
  generateDrawingRevisionId(): string { return this.generateId(P.DRAWING_REVISION).id; }
  /** ADR-651 Φάση Η — σταθερό id ανά (έργο, αποτύπωμα σχεδίου): δύο κλικ «Νέα αναθεώρηση» ⇒ ΕΝΑ doc. */
  generateDeterministicDrawingRevisionId(seed: string): string { return this.generateDeterministicId(P.DRAWING_REVISION, seed); }
  generateCompanyFontId(): string { return this.generateId(P.COMPANY_FONT).id; }
  generateDictEntryId(): string { return this.generateId(P.DICT_ENTRY).id; }

  // DXF Stair Tool (ADR-358)
  generateStairId(): string { return this.generateId(P.STAIR).id; }
  generateStairPresetId(): string { return this.generateId(P.STAIR_PRESET).id; }

  // DXF Layer Filters Builder (ADR-358 §5.7.bis Q11 — Phase 11)
  generateLayerFilterGroupId(): string { return this.generateId(P.LAYER_FILTER_GROUP).id; }
  generateLayerFilterPropertyId(): string { return this.generateId(P.LAYER_FILTER_PROPERTY).id; }

  // DXF Layer States Manager (ADR-358 §5.9 Q12 — Phase 12)
  generateLayerStateId(): string { return this.generateId(P.LAYER_STATE).id; }

  // ADR-340 — μία ονομασμένη όψη επιπέδων του gallery (κλειδί μέσα στο `drawing_layer_views/{dlview_…}.views`)
  generateDrawingLayerViewId(): string { return this.generateId(P.DRAWING_LAYER_VIEW).id; }

  // DXF Layer State Templates (ADR-358 §5.9 Q12 — Phase 13B)
  generateLayerStateTemplateId(): string { return this.generateId(P.LAYER_STATE_TEMPLATE).id; }
  generateDxfTemplateCategoryId(): string { return this.generateId(P.DXF_TEMPLATE_CATEGORY).id; }

  // DXF Enterprise Dimension System (ADR-362)
  generateDimensionId(): string { return this.generateId(P.DIMENSION).id; }
  generateDimStyleId(): string { return this.generateId(P.DIM_STYLE).id; }
  generateLineStyleId(): string { return this.generateId(P.LINE_STYLE).id; } // ADR-570
  generateTableStyleId(): string { return this.generateId(P.TABLE_STYLE).id; } // ADR-739
  generateCenterMarkId(): string { return this.generateId(P.CENTER_MARK).id; }
  generateCenterLineId(): string { return this.generateId(P.CENTER_LINE).id; }

  // DXF 3D BIM Viewer — Performance Diagnostics (ADR-366 §B.5)
  generatePerformanceDiagnosticId(): string { return this.generateId(P.PERF_DIAG).id; }

  // DXF 3D BIM Viewer — Render Outputs (ADR-366 §B.4 / Phase 6)
  generateBimRenderId(): string { return this.generateId(P.BIM_RENDER).id; }

  // DXF 3D BIM Viewer — User Preferences (ADR-366 Phase 4.3)
  generateBim3DPrefId(userId: string): string {
    if (!userId) throw new Error('generateBim3DPrefId: userId is required');
    return `${P.BIM_3D_PREF}_${userId}`;
  }

  // DXF 3D BIM Viewer — Manual 3D Dimensions (ADR-366 Phase 9 / C.3)
  generateBim3DDimensionId(): string { return this.generateId(P.BIM_DIMENSION_3D).id; }

  // DXF 3D BIM Viewer — Comments / Markup (ADR-366 Phase 9 / C.2)
  generateBimCommentId(): string { return this.generateId(P.BIM_COMMENT).id; }
  generateBimCommentReplyId(): string { return this.generateId(P.BIM_COMMENT_REPLY).id; }

  // DXF 3D BIM Viewer — Anonymous Telemetry (ADR-366 §C.7.Q3)
  generateBimTelemetryId(): string { return this.generateId(P.PERFORMANCE_TELEMETRY).id; }

  // DXF 3D BIM Viewer — Animations (ADR-366 Phase 9 / C.1.a)
  generateBimAnimationId(): string { return this.generateId(P.BIM_ANIMATION).id; }
  generateBimRenderJobId(): string { return this.generateId(P.BIM_RENDER_JOB).id; }

  // DXF 3D BIM Viewer — Custom HDRI Environments (ADR-366 Group B)
  generateBimEnvironmentId(): string { return this.generateId(P.BIM_ENVIRONMENT).id; }

  // ISO 19650 Cost Log (ADR-373 P2.5)
  generateIso19650CostLogId(): string { return this.generateId(P.ISO19650_COST_LOG).id; }

  // DXF BIM Drawing Mode (ADR-363) + Opening Frame Presets (ADR-676) live in the
  // `BimEntityIdGenerators` base class (N.7.1 split) — same public surface.

  // Τα σύνθετα κλειδιά (`generateAiUsageDocId` κ.λπ.) ζουν στην
  // `CompositeKeyIdGenerators` (N.7.1 split) — ίδια δημόσια επιφάνεια.

  /**
   * Opaque, unprefixed UUID v4 for non-entity tokens (download tokens, nonces, etc).
   * Use this instead of inline `crypto.randomUUID()` to satisfy CLAUDE.md N.6 and
   * keep all randomness routed through the enterprise-id SSoT.
   */
  generateOpaqueToken(): string {
    return this.generateSecureUuid();
  }

  // --- Utility Methods ---

  // Οι καθαροί αναγνώστες (`parseId` · `validateId` · `getIdType` · `isLegacyId`) ζουν
  // στην `CompositeKeyIdGenerators` (N.7.1 split) — ίδια δημόσια επιφάνεια.

  getStats(): { totalGenerated: number; cacheSize: number; config: IdGenerationConfig } {
    return {
      totalGenerated: this.generatedIds.size,
      cacheSize: this.cache.size,
      config: this.config,
    };
  }

  clearCaches(): void {
    this.generatedIds.clear();
    this.cache.clear();
  }
}
