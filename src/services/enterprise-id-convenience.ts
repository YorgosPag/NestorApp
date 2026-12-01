/**
 * ENTERPRISE ID — CONVENIENCE EXPORT FUNCTIONS
 * Quick-access named functions for common ID generation.
 * Extracted from enterprise-id.service.ts (ADR-065 SRP split).
 */

import { enterpriseIdService } from './enterprise-id-singleton';

// Core Business Entities
export const generateCompanyId = () => enterpriseIdService.generateCompanyId();
/** Idempotent σπορά: ίδιο seed ⇒ ίδιο companyId ⇒ επανεκτέλεση χωρίς διπλότυπα. ⚠️ Ποτέ για πραγματικό οργανισμό. */
export const generateDeterministicCompanyId = (seed: string) =>
  enterpriseIdService.generateDeterministicCompanyId(seed);
export const generateProjectId = () => enterpriseIdService.generateProjectId();
export const generateBuildingId = () => enterpriseIdService.generateBuildingId();
export const generatePropertyId = () => enterpriseIdService.generatePropertyId();
export const generateStorageId = () => enterpriseIdService.generateStorageId();
export const generateCommonSpaceId = () => enterpriseIdService.generateCommonSpaceId();
export const generateParkingId = () => enterpriseIdService.generateParkingId();
export const generateContactId = () => enterpriseIdService.generateContactId();
export const generateFloorId = () => enterpriseIdService.generateFloorId();
export const generateNavigationId = () => enterpriseIdService.generateNavigationId();
export const generateRouteConfigId = () => enterpriseIdService.generateRouteConfigId();
export const generateDocumentId = () => enterpriseIdService.generateDocumentId();
export const generateUserId = () => enterpriseIdService.generateUserId();
export const generateAssetId = () => enterpriseIdService.generateAssetId();
export const generateRelationshipId = () => enterpriseIdService.generateRelationshipId();
export const generateMemberId = () => enterpriseIdService.generateMemberId();
export const generateWorkspaceId = () => enterpriseIdService.generateWorkspaceId();
export const generateAddressId = () => enterpriseIdService.generateAddressId();
export const generateOpportunityId = () => enterpriseIdService.generateOpportunityId();
export const generateLandownerId = () => enterpriseIdService.generateLandownerId();
/** ADR-777 Α1 — id ΓΗΣ (`land_*`). 🔴 Διακομιστής μόνο (SPEC-777A §14.4). */
export const generatePublicLandId = () => enterpriseIdService.generatePublicLandId();
/** ADR-777 Α11 — id δημόσιου κτιρίου (`pbld_*`). 🔴 Διακομιστής μόνο. */
export const generatePublicBuildingId = () => enterpriseIdService.generatePublicBuildingId();
/** ADR-777 Α20 — id διάθεσης (`offr_*`). Μία φορά, στη γέννηση της διάθεσης. */
export const generatePropertyOfferId = () => enterpriseIdService.generatePropertyOfferId();
/** ADR-759 Φ2 — survey_records doc id (`srv_*`). */
export const generateSurveyRecordId = () => enterpriseIdService.generateSurveyRecordId();
/** ADR-759 Φ2β — repeating survey-record rows (`svact_*` / `svapr_*` / `svdeed_*`). */
export const generateSurveyActId = () => enterpriseIdService.generateSurveyActId();
export const generateSurveyApprovalId = () => enterpriseIdService.generateSurveyApprovalId();
export const generateSurveyTitleDeedId = () => enterpriseIdService.generateSurveyTitleDeedId();

// Legal Documents & Obligations
export const generateSectionId = () => enterpriseIdService.generateSectionId();
export const generateArticleId = () => enterpriseIdService.generateArticleId();
export const generateParagraphId = () => enterpriseIdService.generateParagraphId();
export const generateObligationId = () => enterpriseIdService.generateObligationId();
export const generateTransmittalId = () => enterpriseIdService.generateTransmittalId();

// OAuth 2.1 Authorization Server (ADR-738)
export const generateOAuthClientId = () => enterpriseIdService.generateOAuthClientId();
export const generateOAuthAuthRequestId = () => enterpriseIdService.generateOAuthAuthRequestId();
export const generateOAuthCodeId = () => enterpriseIdService.generateOAuthCodeId();
export const generateOAuthTokenId = () => enterpriseIdService.generateOAuthTokenId();
export const generateOAuthConsentId = () => enterpriseIdService.generateOAuthConsentId();

// Runtime & Ephemeral
export const generateSessionId = () => enterpriseIdService.generateSessionId();
export const generateTransactionId = () => enterpriseIdService.generateTransactionId();
export const generateNotificationId = () => enterpriseIdService.generateNotificationId();
/** Deterministic notification ID for idempotent writes — same inputs = same doc ID, no duplicates. */
export const generateNotificationDedupeId = (
  eventType: string,
  recipientId: string,
  eventId: string,
): string => `${eventType}:${recipientId}:${eventId}`;
export const generateTaskId = () => enterpriseIdService.generateTaskId();
export const generateEventId = () => enterpriseIdService.generateEventId();
export const generateRequestId = () => enterpriseIdService.generateRequestId();
export const generateMessageId = () => enterpriseIdService.generateMessageId();
export const generateJobId = () => enterpriseIdService.generateJobId();

// DXF / CAD Viewer
export const generateOverlayId = () => enterpriseIdService.generateOverlayId();
export const generateLevelId = () => enterpriseIdService.generateLevelId();
/** ADR-375 Phase B.3 — BIM View Template (drawingScale + viewRange + objectStyles preset). */
export const generateViewTemplateId = () => enterpriseIdService.generateViewTemplateId();

// Floorplan Background System (ADR-340)
export const generateFloorplanBackgroundId = () => enterpriseIdService.generateFloorplanBackgroundId();

// UI & Visualization
export const generateLayerId = () => enterpriseIdService.generateLayerId();
export const generateElementId = () => enterpriseIdService.generateElementId();
export const generateHistoryId = () => enterpriseIdService.generateHistoryId();
export const generateAnnotationId = () => enterpriseIdService.generateAnnotationId();
export const generateControlPointId = () => enterpriseIdService.generateControlPointId();
export const generateEntityId = () => enterpriseIdService.generateEntityId();
export const generateCustomizationId = () => enterpriseIdService.generateCustomizationId();

// Observability & Monitoring
export const generateErrorId = () => enterpriseIdService.generateErrorId();
export const generateMetricId = () => enterpriseIdService.generateMetricId();
export const generateAlertId = () => enterpriseIdService.generateAlertId();
export const generateTraceId = () => enterpriseIdService.generateTraceId();
export const generateSpanId = () => enterpriseIdService.generateSpanId();
export const generateSearchId = () => enterpriseIdService.generateSearchId();
export const generateAuditId = () => enterpriseIdService.generateAuditId();

// DevOps & Operations
export const generateDeploymentId = () => enterpriseIdService.generateDeploymentId();
export const generateContainerId = () => enterpriseIdService.generateContainerId();
export const generatePipelineId = () => enterpriseIdService.generatePipelineId();
export const generateBackupId = () => enterpriseIdService.generateBackupId();
export const generateRestoreId = () => enterpriseIdService.generateRestoreId();
export const generateMigrationId = () => enterpriseIdService.generateMigrationId();
export const generateTemplateId = () => enterpriseIdService.generateTemplateId();
export const generateOperationId = () => enterpriseIdService.generateOperationId();

// BOQ / Quantity Surveying (ADR-175)
export const generateBoqItemId = () => enterpriseIdService.generateBoqItemId();
export const generateBoqCategoryId = () => enterpriseIdService.generateBoqCategoryId();
export const generateBoqTemplateId = () => enterpriseIdService.generateBoqTemplateId();

// Accounting (Subapp — ADR-ACC-001 through ADR-ACC-010)
export const generateJournalEntryId = () => enterpriseIdService.generateJournalEntryId();
export const generateInvoiceAccId = () => enterpriseIdService.generateInvoiceAccId();
export const generateBankTransactionId = () => enterpriseIdService.generateBankTransactionId();
export const generateFixedAssetId = () => enterpriseIdService.generateFixedAssetId();
export const generateDeterministicDepreciationRecordId = (companyId: string, assetId: string, fiscalYear: number) =>
  enterpriseIdService.generateDeterministicDepreciationRecordId(companyId, assetId, fiscalYear);
export const generateDeterministicDepreciationJournalEntryId = (depreciationRecordId: string, revision: number) =>
  enterpriseIdService.generateDeterministicDepreciationJournalEntryId(depreciationRecordId, revision);
export const generateEfkaPaymentId = () => enterpriseIdService.generateEfkaPaymentId();
export const generateImportBatchId = () => enterpriseIdService.generateImportBatchId();
export const generateMatchGroupId = () => enterpriseIdService.generateMatchGroupId();
export const generateMatchingRuleId = () => enterpriseIdService.generateMatchingRuleId();
export const generateExpenseDocId = () => enterpriseIdService.generateExpenseDocId();
export const generateApyCertificateId = () => enterpriseIdService.generateApyCertificateId();
export const generateServicePresetId = () => enterpriseIdService.generateServicePresetId();
export const generateCustomCategoryId = () => enterpriseIdService.generateCustomCategoryId();
export const generateCustomerBalanceId = () => enterpriseIdService.generateCustomerBalanceId();
export const generateDeterministicFiscalPeriodId = (companyId: string, periodKey: string) =>
  enterpriseIdService.generateDeterministicFiscalPeriodId(companyId, periodKey);
export const generateAccountingAuditLogId = () => enterpriseIdService.generateAccountingAuditLogId();

// AI Pipeline & Audit
export const generateFeedbackId = () => enterpriseIdService.generateFeedbackId();
export const generatePipelineAuditId = () => enterpriseIdService.generatePipelineAuditId();
export const generateEntityAuditId = () => enterpriseIdService.generateEntityAuditId();
export const generateContractId = () => enterpriseIdService.generateContractId();
export const generateConveyanceCaseId = () => enterpriseIdService.generateConveyanceCaseId();
export const generateEngagementId = () => enterpriseIdService.generateEngagementId();
export const generateEngagementInvitationId = () => enterpriseIdService.generateEngagementInvitationId();
export const generateConveyanceContributionId = () => enterpriseIdService.generateConveyanceContributionId();
export const generateDeterministicDocumentRequestId = (seed: string) =>
  enterpriseIdService.generateDeterministicDocumentRequestId(seed);
export const generateDeterministicDocumentRequestProvisionId = (seed: string) =>
  enterpriseIdService.generateDeterministicDocumentRequestProvisionId(seed);
export const generateDeterministicConveyanceViewSignalId = (seed: string) =>
  enterpriseIdService.generateDeterministicConveyanceViewSignalId(seed);
export const generateDeterministicDocumentObligorDesignationId = (seed: string) =>
  enterpriseIdService.generateDeterministicDocumentObligorDesignationId(seed);
export const generateDeterministicDocumentIssuanceAssignmentId = (seed: string) =>
  enterpriseIdService.generateDeterministicDocumentIssuanceAssignmentId(seed);
export const generateDeterministicPropertyUpkeepDeclarationId = (seed: string) =>
  enterpriseIdService.generateDeterministicPropertyUpkeepDeclarationId(seed);
export const generateDeterministicDocumentIssuanceRequestId = (seed: string) =>
  enterpriseIdService.generateDeterministicDocumentIssuanceRequestId(seed);
export const generateDeterministicDocumentIssuanceBidId = (seed: string) =>
  enterpriseIdService.generateDeterministicDocumentIssuanceBidId(seed);
export const generateDeterministicOwnerProfessionalId = (seed: string) =>
  enterpriseIdService.generateDeterministicOwnerProfessionalId(seed);
export const generateDeterministicProjectBudgetLineId = (seed: string) =>
  enterpriseIdService.generateDeterministicProjectBudgetLineId(seed);
export const generateDeterministicExpenseJournalEntryId = (seed: string) =>
  enterpriseIdService.generateDeterministicExpenseJournalEntryId(seed);
export const generateDeterministicJournalReversalEntryId = (originalEntryId: string) =>
  enterpriseIdService.generateDeterministicJournalReversalEntryId(originalEntryId);
export const generateDeterministicInvoicePaymentId = (seed: string) =>
  enterpriseIdService.generateDeterministicInvoicePaymentId(seed);
export const generatePaymentCheckoutId = () => enterpriseIdService.generatePaymentCheckoutId();
export const generateDeterministicPaymentProviderEventId = (seed: string) =>
  enterpriseIdService.generateDeterministicPaymentProviderEventId(seed);
export const generateDeterministicPaymentPayeeId = (seed: string) =>
  enterpriseIdService.generateDeterministicPaymentPayeeId(seed);
export const generatePaymentTransferLeaseHolderId = () => enterpriseIdService.generatePaymentTransferLeaseHolderId();
export const generateDocumentIssuanceInvitationId = () => enterpriseIdService.generateDocumentIssuanceInvitationId();
export const generateDeterministicObjectiveValueSnapshotId = (seed: string) =>
  enterpriseIdService.generateDeterministicObjectiveValueSnapshotId(seed);
export const generatePipelineQueueId = () => enterpriseIdService.generatePipelineQueueId();
export const generateVoiceCommandId = () => enterpriseIdService.generateVoiceCommandId();
export const generateBrokerageId = () => enterpriseIdService.generateBrokerageId();
// ADR-827 §9.17 — ΤΟ ΑΙΤΗΜΑ ΑΝΑΘΕΣΗΣ. Η μέθοδος υπήρχε στην κλάση από τη Φάση Α·
// το facade δεν την εξήγαγε, οπότε η ΜΟΝΑΔΙΚΗ πηγή ταυτοτήτων (N.6) ήταν άφταστη
// από τον γραφέα και θα γεννιόταν χειρόγραφο id.
export const generateMandateRequestId = () => enterpriseIdService.generateMandateRequestId();
// ADR-864 Φ3 — γεγονός συναίνεσης κλειστής διάθεσης, εξαγόμενο μαζί με τη μέθοδο.
export const generatePrivateMarketingEventId = () => enterpriseIdService.generatePrivateMarketingEventId();
// ADR-864 §19 — παγωμένο αποδεικτικό βεβαίωσης, εξαγόμενο μαζί με τη μέθοδο.
export const generateMandateEvidenceId = () => enterpriseIdService.generateMandateEvidenceId();
// ADR-900 §3.8 — επαλήθευση κατοχής + οι δύο κλειδαριές μοναδικότητας. Μαζί με τις μεθόδους (το μάθημα του `mreq`).
export const generateOwnershipVerificationId = () => enterpriseIdService.generateOwnershipVerificationId();
export const generateDeterministicOwnershipKaekClaimId = (canonicalKaek: string) =>
  enterpriseIdService.generateDeterministicOwnershipKaekClaimId(canonicalKaek);
export const generateDeterministicTaxIdentityClaimId = (taxIdHmac: string) =>
  enterpriseIdService.generateDeterministicTaxIdentityClaimId(taxIdHmac);
// ADR-916 §5.2 — η παράδοση φακέλου από πώληση, εξαγόμενη μαζί με τη μέθοδο (το μάθημα του `mreq`).
export const generateDeterministicPropertyHandoverId = (seed: string) =>
  enterpriseIdService.generateDeterministicPropertyHandoverId(seed);
// ADR-916 Φ-Β — η πρόσκληση του αγοραστή και ο φάκελός του (ντετερμινιστικός από την παράδοση).
export const generatePropertyHandoverInvitationId = () => enterpriseIdService.generatePropertyHandoverInvitationId();
// ADR-916 Φ-Γ1 — η γραμμή του καθολικού παράδοσης (ντετερμινιστική από παράδοση + αρχείο-πηγή).
export const generateDeterministicPropertyHandoverDeliveryId = (seed: string) =>
  enterpriseIdService.generateDeterministicPropertyHandoverDeliveryId(seed);
// ADR-916 Φ-Γ2 Σ4 — το Πρωτόκολλο παράδοσης (ντετερμινιστικό από παράδοση + αποτύπωμα καθολικού).
export const generateDeterministicPropertyHandoverProtocolId = (seed: string) =>
  enterpriseIdService.generateDeterministicPropertyHandoverProtocolId(seed);
export const generateDeterministicPropertyDossierId = (seed: string) =>
  enterpriseIdService.generateDeterministicPropertyDossierId(seed);
// ADR-900 §8 #2 (2β.4) — η δημόσια μονάδα, από σπόρο HMAC (ποτέ τον ΚΑΕΚ).
export const generateDeterministicPublicUnitId = (unitSeed: string) =>
  enterpriseIdService.generateDeterministicPublicUnitId(unitSeed);
// ADR-843 — Η ΠΡΑΞΗ ΤΗΣ ΠΡΩΤΗΣ ΕΠΑΦΗΣ. Εξάγεται **μαζί** με τη μέθοδο, όχι αργότερα:
// το `mreq` έμεινε άφταστο από το facade και η ΜΟΝΑΔΙΚΗ πηγή ταυτοτήτων (N.6) ήταν
// απρόσιτη για τον γραφέα — δηλαδή ο επόμενος θα έγραφε χειρόγραφο id. Δεύτερη φορά
// το ίδιο λάθος δεν χρειάζεται να συμβεί για να το μάθουμε.
export const generateFirstContactId = () => enterpriseIdService.generateFirstContactId();
// ADR-841 §7 Α21.16 — ΚΑΤΑΣΤΗΜΑ ΤΗΣ ΚΑΡΤΑΣ. Εξάγεται μαζί με τη μέθοδο (το μάθημα του `mreq`).
export const generateShowcaseLocationId = () => enterpriseIdService.generateShowcaseLocationId();
// ADR-841 §7 Α21.18 — ΑΙΤΗΜΑ ΕΠΙΒΕΒΑΙΩΣΗΣ EMAIL ΤΗΣ ΚΑΡΤΑΣ. Μαζί με τη μέθοδο (το μάθημα του `mreq`).
export const generateShowcaseEmailConfirmationId = () =>
  enterpriseIdService.generateShowcaseEmailConfirmationId();
// ADR-881 §4.2 — ΕΚΔΟΣΗ ΕΙΚΟΝΑΣ ΗΡΩΑ. Μαζί με τη μέθοδο (το μάθημα του `mreq`).
export const generateLandingHeroRevisionId = () =>
  enterpriseIdService.generateLandingHeroRevisionId();
// ADR-844 — Η ΠΡΟΣΚΛΗΣΗ. Εξάγεται **μαζί** με τη μέθοδο, για τον λόγο ακριβώς από
// πάνω: μια ταυτότητα άφταστη από το facade είναι μια ταυτότητα που ο επόμενος θα
// γράψει με το χέρι (N.6).
export const generateFirstContactInvitationId = () =>
  enterpriseIdService.generateFirstContactInvitationId();
// ADR-844 §13.8 · ADR-660 §6 — ντετερμινιστικές, και γι' αυτό περνούν τον v4 επικυρωτή.
export const generateDeterministicAuthReprovisionJournalId = (normalizedEmail: string) =>
  enterpriseIdService.generateDeterministicAuthReprovisionJournalId(normalizedEmail);
export const generateDeterministicWorkspaceAccessRequestId = (companyId: string, uid: string) =>
  enterpriseIdService.generateDeterministicWorkspaceAccessRequestId(companyId, uid);
// ADR-853 Ε3 Φάση 2 — ΤΟ ΣΥΝΟΡΟ ΙΔΕΜΠΟΤΙΑΣ: κλειδί του πελάτη + εγγραφή του διακομιστή.
export const generateIdempotencyKey = () => enterpriseIdService.generateIdempotencyKey();
export const generateDeterministicIdempotencyRecordId = (principal: string, method: string, path: string, key: string) =>
  enterpriseIdService.generateDeterministicIdempotencyRecordId(principal, method, path, key);
// ADR-841 §7 Α21.21 Φάση Β — Η ΕΡΩΤΗΣΗ ΑΡΓΙΩΝ, μία ανά (γραφείο, περίοδος). Μαζί με τη μέθοδο.
export const generateDeterministicHolidayHoursQuestionId = (companyId: string, seasonKey: string) =>
  enterpriseIdService.generateDeterministicHolidayHoursQuestionId(companyId, seasonKey);
// ADR-853 §7.1 — Η ΠΡΟΣΚΛΗΣΗ ΣΕ ΧΩΡΟ. Εξάγεται **μαζί** με τη μέθοδο, για τον λόγο που
// γράφουν οι από πάνω: ταυτότητα άφταστη από το facade είναι ταυτότητα που ο επόμενος θα
// γράψει **με το χέρι** (N.6). ⚠️ Χωρίς όρισμα — μη ντετερμινιστική, δες τη μέθοδο.
export const generateWorkspaceInvitationId = () =>
  enterpriseIdService.generateWorkspaceInvitationId();
// ADR-867 — ΤΟ ΔΙΚΤΥΟ ΣΥΝΕΡΓΑΤΩΝ. Εξάγονται μαζί με τις μεθόδους (το μάθημα του `mreq`).
export const generateDeterministicNetworkActThreadId = (actSeed: string) =>
  enterpriseIdService.generateDeterministicNetworkActThreadId(actSeed);
export const generateDeterministicNetworkRelationshipThreadId = (uidA: string, uidB: string) =>
  enterpriseIdService.generateDeterministicNetworkRelationshipThreadId(uidA, uidB);
export const generateDeterministicNetworkActTeamId = (actSeed: string) =>
  enterpriseIdService.generateDeterministicNetworkActTeamId(actSeed);
export const generateDeterministicNetworkBlockId = (blockerUid: string, blockedUid: string) =>
  enterpriseIdService.generateDeterministicNetworkBlockId(blockerUid, blockedUid);
export const generateDeterministicNetworkAwayId = (uid: string) =>
  enterpriseIdService.generateDeterministicNetworkAwayId(uid);
export const generateNetworkMessageId = () => enterpriseIdService.generateNetworkMessageId();
export const generateDeterministicNetworkMessageId = (senderUid: string, clientKey: string) =>
  enterpriseIdService.generateDeterministicNetworkMessageId(senderUid, clientKey);
export const generateNetworkMessageRevisionId = () => enterpriseIdService.generateNetworkMessageRevisionId();
export const generateCommissionId = () => enterpriseIdService.generateCommissionId();

// Payment Plan & Installments (ADR-234)
export const generatePaymentPlanId = () => enterpriseIdService.generatePaymentPlanId();
export const generatePlanGroupId = () => enterpriseIdService.generatePlanGroupId();
export const generatePaymentRecordId = () => enterpriseIdService.generatePaymentRecordId();
export const generateLoanId = () => enterpriseIdService.generateLoanId();
export const generateChequeId = () => enterpriseIdService.generateChequeId();

// File & Media Operations
export const generatePhotoId = () => enterpriseIdService.generatePhotoId();
export const generateAttachmentId = () => enterpriseIdService.generateAttachmentId();
export const generateFileId = () => enterpriseIdService.generateFileId();
/** Idempotent μεταφόρτωση: ίδιο (οντότητα, θέση, αρχείο) ⇒ ίδιο doc id ⇒ καμία διπλή εγγραφή. */
export const generateDeterministicFileId = (seed: string) =>
  enterpriseIdService.generateDeterministicFileId(seed);
export const generateShareId = () => enterpriseIdService.generateShareId();
export const generateDispatchId = () => enterpriseIdService.generateDispatchId();
export const generatePendingId = () => enterpriseIdService.generatePendingId();
export const generateSubscriptionId = () => enterpriseIdService.generateSubscriptionId();

// Construction & Misc
export const generateMilestoneId = () => enterpriseIdService.generateMilestoneId();
export const generateWebhookId = () => enterpriseIdService.generateWebhookId();
export const generateLearnedPatternId = () => enterpriseIdService.generateLearnedPatternId();
export const generateConstructionPhaseId = () => enterpriseIdService.generateConstructionPhaseId();
export const generateConstructionTaskId = () => enterpriseIdService.generateConstructionTaskId();
export const generateConstructionBaselineId = () => enterpriseIdService.generateConstructionBaselineId();
export const generateConstructionResourceAssignmentId = () => enterpriseIdService.generateConstructionResourceAssignmentId();
export const generateConstructionAlertId = () => enterpriseIdService.generateConstructionAlertId();
export const generateAttendanceQrTokenId = () => enterpriseIdService.generateAttendanceQrTokenId();
export const generateAttendanceEventId = () => enterpriseIdService.generateAttendanceEventId();
export const generateAddressCorrectionLogId = () => enterpriseIdService.generateAddressCorrectionLogId();
export const generateEmploymentRecordId = () => enterpriseIdService.generateEmploymentRecordId();
export const generateAppointmentId = () => enterpriseIdService.generateAppointmentId();
export const generateFolderId = () => enterpriseIdService.generateFolderId();
export const generateCommentId = () => enterpriseIdService.generateCommentId();
export const generateApprovalId = () => enterpriseIdService.generateApprovalId();
export const generateBankAccountId = () => enterpriseIdService.generateBankAccountId();

// Financial Intelligence (SPEC-242C)
export const generateDebtMaturityId = () => enterpriseIdService.generateDebtMaturityId();
export const generateBudgetVarianceId = () => enterpriseIdService.generateBudgetVarianceId();

// AI Deterministic Composite Keys
export const generateQueryStrategyDocId = (collection: string, failedFilters: string[]) =>
  enterpriseIdService.generateQueryStrategyDocId(collection, failedFilters);
export const generateChatHistoryDocId = (channel: string, senderId: string) =>
  enterpriseIdService.generateChatHistoryDocId(channel, senderId);

// Ownership Tables — Deterministic Composite Keys (ADR-235)
export const generateOwnershipTableId = (projectId: string) =>
  enterpriseIdService.generateOwnershipTableId(projectId);
export const generateOwnershipRevisionId = (version: number) =>
  enterpriseIdService.generateOwnershipRevisionId(version);

// UserSettings — Deterministic Composite Key (per-user-per-tenant SSoT)
export const generateUserPreferencesId = (userId: string, companyId: string) =>
  enterpriseIdService.generateUserPreferencesId(userId, companyId);

// ADR-882 Φάση 2 — το ιστορικό αναζητήσεων τόπου του λογαριασμού (ένα ανά άνθρωπο)
export const generateUserPlaceSearchesId = (userId: string) =>
  enterpriseIdService.generateUserPlaceSearchesId(userId);

// ADR-340 — οι όψεις επιπέδων ενός σχεδίου για έναν άνθρωπο (ένα έγγραφο ανά άνθρωπο × αρχείο)
export const generateDrawingLayerViewsId = (userId: string, fileId: string) =>
  enterpriseIdService.generateDrawingLayerViewsId(userId, fileId);

// Procurement (ADR-267)
export const generatePurchaseOrderId = () => enterpriseIdService.generatePurchaseOrderId();
export const generatePOItemId = () => enterpriseIdService.generatePOItemId();
export const generatePOAttachmentId = () => enterpriseIdService.generatePOAttachmentId();

// Quotes & RFQ (ADR-327)
export const generateQuoteId = () => enterpriseIdService.generateQuoteId();
export const generateRfqId = () => enterpriseIdService.generateRfqId();
export const generateVendorInviteId = () => enterpriseIdService.generateVendorInviteId();
export const generateVendorInviteCredentialId = () => enterpriseIdService.generateVendorInviteCredentialId();
export const generateTradeId = () => enterpriseIdService.generateTradeId();
export const generateVendorLogoFileId = (quoteId: string) =>
  enterpriseIdService.generateVendorLogoFileId(quoteId);

// Multi-Vendor extension (ADR-327 §17 Q28-Q31, 2026-04-29)
export const generateSourcingEventId = () => enterpriseIdService.generateSourcingEventId();
export const generateRfqLineId = () => enterpriseIdService.generateRfqLineId();
export const generateQuoteLineId = () => enterpriseIdService.generateQuoteLineId(); // ADR-327 §8.5

// Material Catalog (ADR-330 Phase 4)
export const generateMaterialId = () => enterpriseIdService.generateMaterialId();

// Framework Agreements (ADR-330 Phase 5)
export const generateFrameworkAgreementId = () => enterpriseIdService.generateFrameworkAgreementId();

// Reports & Cash Flow (ADR-268)
export const generateSavedReportId = () => enterpriseIdService.generateSavedReportId();
export const generateRecurringPaymentId = () => enterpriseIdService.generateRecurringPaymentId();

// Org Structure (ADR-326)
export const generateOrgStructureId = () => enterpriseIdService.generateOrgStructureId();
export const generateOrgDepartmentId = () => enterpriseIdService.generateOrgDepartmentId();
export const generateOrgMemberId = () => enterpriseIdService.generateOrgMemberId();

// DXF Text Engine (ADR-344)
export const generateTextTemplateId = () => enterpriseIdService.generateTextTemplateId();
export const generateDrawingRevisionId = () => enterpriseIdService.generateDrawingRevisionId();
/** ADR-651 Φάση Η — idempotent αναθεώρηση: ίδιο (έργο, αποτύπωμα) ⇒ ίδιο doc id ⇒ καμία διπλή εγγραφή. */
export const generateDeterministicDrawingRevisionId = (seed: string) =>
  enterpriseIdService.generateDeterministicDrawingRevisionId(seed);
export const generateCompanyFontId = () => enterpriseIdService.generateCompanyFontId();
export const generateDictEntryId = () => enterpriseIdService.generateDictEntryId();

// DXF Stair Tool (ADR-358)
export const generateStairId = () => enterpriseIdService.generateStairId();
export const generateStairPresetId = () => enterpriseIdService.generateStairPresetId();

// DXF Layer Filters Builder (ADR-358 §5.7.bis Q11 — Phase 11)
export const generateLayerFilterGroupId = () => enterpriseIdService.generateLayerFilterGroupId();
export const generateLayerFilterPropertyId = () => enterpriseIdService.generateLayerFilterPropertyId();

// DXF Layer States Manager (ADR-358 §5.9 Q12 — Phase 12)
export const generateLayerStateId = () => enterpriseIdService.generateLayerStateId();
export const generateDrawingLayerViewId = () => enterpriseIdService.generateDrawingLayerViewId();

// DXF Layer State Templates (ADR-358 §5.9 Q12 — Phase 13B)
export const generateLayerStateTemplateId = () => enterpriseIdService.generateLayerStateTemplateId();
export const generateDxfTemplateCategoryId = () => enterpriseIdService.generateDxfTemplateCategoryId();

// DXF Enterprise Dimension System (ADR-362)
export const generateDimensionId = () => enterpriseIdService.generateDimensionId();
export const generateDimStyleId = () => enterpriseIdService.generateDimStyleId();
export const generateLineStyleId = () => enterpriseIdService.generateLineStyleId(); // ADR-570
export const generateTableStyleId = () => enterpriseIdService.generateTableStyleId(); // ADR-739
export const generateCenterMarkId = () => enterpriseIdService.generateCenterMarkId();
export const generateCenterLineId = () => enterpriseIdService.generateCenterLineId();

// DXF 3D BIM Viewer — Performance Diagnostics (ADR-366 §B.5)
export const generatePerformanceDiagnosticId = () => enterpriseIdService.generatePerformanceDiagnosticId();

// DXF 3D BIM Viewer — Render Outputs (ADR-366 §B.4 / Phase 6)
export const generateBimRenderId = () => enterpriseIdService.generateBimRenderId();

// DXF 3D BIM Viewer — User Preferences (ADR-366 Phase 4.3)
export const generateBim3DPrefId = (userId: string) => enterpriseIdService.generateBim3DPrefId(userId);

// DXF 3D BIM Viewer — Manual 3D Dimensions (ADR-366 Phase 9 / C.3)
export const generateBim3DDimensionId = () => enterpriseIdService.generateBim3DDimensionId();

// DXF 3D BIM Viewer — Comments / Markup (ADR-366 Phase 9 / C.2)
export const generateBimCommentId = () => enterpriseIdService.generateBimCommentId();
export const generateBimCommentReplyId = () => enterpriseIdService.generateBimCommentReplyId();

// DXF 3D BIM Viewer — Anonymous Telemetry (ADR-366 §C.7.Q3)
export const generateBimTelemetryId = () => enterpriseIdService.generateBimTelemetryId();

// DXF 3D BIM Viewer — Animations (ADR-366 Phase 9 / C.1.a)
export const generateBimAnimationId = () => enterpriseIdService.generateBimAnimationId();
export const generateBimRenderJobId = () => enterpriseIdService.generateBimRenderJobId();

// DXF 3D BIM Viewer — Custom HDRI Environments (ADR-366 Group B)
export const generateBimEnvironmentId = () => enterpriseIdService.generateBimEnvironmentId();

// ISO 19650 Cost Log (ADR-373 P2.5)
export const generateIso19650CostLogId = () => enterpriseIdService.generateIso19650CostLogId();

// DXF BIM Drawing Mode (ADR-363)
export const generateWallId = () => enterpriseIdService.generateWallId();
export const generateOpeningId = () => enterpriseIdService.generateOpeningId();
export const generateSlabId = () => enterpriseIdService.generateSlabId();
export const generateRoofId = () => enterpriseIdService.generateRoofId();
export const generateFloorFinishId = () => enterpriseIdService.generateFloorFinishId();
export const generateWallCoveringId = () => enterpriseIdService.generateWallCoveringId();
export const generateHatchId = () => enterpriseIdService.generateHatchId();
export const generateThermalSpaceId = () => enterpriseIdService.generateThermalSpaceId();
export const generateSpaceSeparatorId = () => enterpriseIdService.generateSpaceSeparatorId();
export const generateSlabOpeningId = () => enterpriseIdService.generateSlabOpeningId();
// ADR-632 Φ5 — deterministic slab-opening id (σταθερό ανά seed· auto stairwell opening).
export const generateDeterministicSlabOpeningId = (seed: string) =>
  enterpriseIdService.generateDeterministicSlabOpeningId(seed);
export const generateBimStackGroupId = () => enterpriseIdService.generateBimStackGroupId();
export const generateColumnId = () => enterpriseIdService.generateColumnId();
export const generateBeamId = () => enterpriseIdService.generateBeamId();
export const generateFoundationId = () => enterpriseIdService.generateFoundationId();
export const generateGridGuideDocId = () => enterpriseIdService.generateGridGuideDocId();
export const generateTopoSurfaceId = () => enterpriseIdService.generateTopoSurfaceId();
export const generateMepFixtureId = () => enterpriseIdService.generateMepFixtureId();
export const generateMepSystemId = () => enterpriseIdService.generateMepSystemId();
export const generateElectricalPanelId = () => enterpriseIdService.generateElectricalPanelId();
export const generateMepSegmentId = () => enterpriseIdService.generateMepSegmentId();
export const generateMepFittingId = () => enterpriseIdService.generateMepFittingId();
export const generateMepManifoldId = () => enterpriseIdService.generateMepManifoldId();
export const generateMepRadiatorId = () => enterpriseIdService.generateMepRadiatorId();
export const generateMepBoilerId = () => enterpriseIdService.generateMepBoilerId();
export const generateMepWaterHeaterId = () => enterpriseIdService.generateMepWaterHeaterId();
export const generateMepUnderfloorId = () => enterpriseIdService.generateMepUnderfloorId();
export const generateRailingId = () => enterpriseIdService.generateRailingId();
// ADR-407 Φ7 — deterministic railing id (σταθερό ανά seed· auto stair-hosted railing).
export const generateDeterministicRailingId = (seed: string) =>
  enterpriseIdService.generateDeterministicRailingId(seed);
export const generateFurnitureId = () => enterpriseIdService.generateFurnitureId();
export const generateImportedMeshId = () => enterpriseIdService.generateImportedMeshId();
export const generateGenericSolidId = () => enterpriseIdService.generateGenericSolidId();
export const generateFloorplanSymbolId = () => enterpriseIdService.generateFloorplanSymbolId();
export const generateBimPresetId = () => enterpriseIdService.generateBimPresetId();
export const generateBimMaterialId = () => enterpriseIdService.generateBimMaterialId();
export const generateBlockLibraryItemId = () => enterpriseIdService.generateBlockLibraryItemId();
export const generateBimSettingsId = () => enterpriseIdService.generateBimSettingsId();
export const generateBimFamilyTypeId = () => enterpriseIdService.generateBimFamilyTypeId();

// Opening Component Library — Frame Presets (ADR-676)
export const generateOpeningFramePresetId = () => enterpriseIdService.generateOpeningFramePresetId();

// Κατάλογος προμηθευτή (ADR-923) — ζουν στο δικό τους αρχείο (N.7.1), επανεξάγονται εδώ για τους υπάρχοντες εισαγωγείς.
export {
  generateDeterministicCatalogAttributeId,
  generateDeterministicCatalogAttributeGroupId,
  generateDeterministicCatalogMeasurementFamilyId,
  generateDeterministicCatalogCategoryId,
  generateDeterministicCatalogFamilyId,
  generateDeterministicCatalogProductModelId,
  generateCatalogProductId,
  generateDeterministicCatalogAssetId,
  generateDeterministicCatalogSettingsId,
  generateDeterministicCatalogSupplierProfileId,
  generateCatalogPortfolioProjectId,
  generateDeterministicCatalogUniqueValueId,
  generateDeterministicCatalogPriceListId,
  generateDeterministicCatalogPriceListVersionId,
  generateDeterministicCatalogPriceListLineId,
  generateDeterministicCatalogDiscountGroupId,
  generateDeterministicCatalogCustomerGroupId,
  generateDeterministicCatalogCustomerAssignmentId,
  generateCatalogDiscountConditionId,
  generateDeterministicCatalogPublicationRecipeId,
  generateDeterministicCatalogPublicationRunId,
  generateCatalogEditionId,
  generateDeterministicCatalogPricingSlotId,
  generateDeterministicCatalogPricingViewSignalId,
  generateDeterministicCatalogPublicOutboxId,
  generateDeterministicCatalogImportProfileId,
  generateDeterministicCatalogImportBatchId,
  generateDeterministicCatalogImportProposalId,
  generateDeterministicCatalogImportPageReadingId,
  generateDeterministicCatalogImportLabelMemoryId,
  generateDeterministicCatalogMediaSourceId,
  generateDeterministicCatalogImportAssetFetchId,
  generateDeterministicCatalogVisibilityRuleId,
  generateDeterministicSupplyRelationshipId,
  generateSupplyInvitationId,
  generateDeterministicSupplyRequestLinkId,
  generateDeterministicSupplierBrandClaimId,
} from './enterprise-id-convenience-catalog';

// Συμφωνητικό υπεργολαβίας (ADR-928 §5.1) — ντετερμινιστικά από φυσικό κλειδί, εκτός συμφωνητικού/ανάθεσης
export const generateSubcontractAgreementId = () => enterpriseIdService.generateSubcontractAgreementId();
export const generateDeterministicSubcontractRevisionId = (agreementId: string, revisionNumber: number) =>
  enterpriseIdService.generateDeterministicSubcontractRevisionId(agreementId, revisionNumber);
export const generateSubcontractAssignmentId = () => enterpriseIdService.generateSubcontractAssignmentId();
export const generateSubcontractAgreementLineId = () => enterpriseIdService.generateSubcontractAgreementLineId();
export const generateDeterministicSubcontractClauseId = (companyId: string, clauseKey: string) =>
  enterpriseIdService.generateDeterministicSubcontractClauseId(companyId, clauseKey);
export const generateDeterministicSubcontractClauseVersionId = (clauseId: string, version: number) =>
  enterpriseIdService.generateDeterministicSubcontractClauseVersionId(clauseId, version);
export const generateDeterministicSubcontractTradeTemplateId = (companyId: string, templateCode: string) =>
  enterpriseIdService.generateDeterministicSubcontractTradeTemplateId(companyId, templateCode);

// Optimistic & Temporary
export const generateOptimisticId = () => enterpriseIdService.generateOptimisticId();
export const generateTempId = () => enterpriseIdService.generateTempId();

// IFC4 GlobalId (ADR-369 §9 Q8) — 22-char compressed UUID για BIM entities
export { generateIfcGuid, encodeIfcGuidFromBytes, IFC_GUID_ALPHABET } from './ifc-guid.service';

// Opaque tokens (Firebase download tokens, nonces, etc) — see CLAUDE.md N.6
export const generateOpaqueToken = () => enterpriseIdService.generateOpaqueToken();

// Validation & Utility
export const validateEnterpriseId = (id: string) => enterpriseIdService.validateId(id);
export const getIdType = (id: string) => enterpriseIdService.getIdType(id);
export const isLegacyId = (id: string) => enterpriseIdService.isLegacyId(id);

// Re-exported straight from the pure parser instead of being re-declared as a
// thin arrow over `enterpriseIdService.parseId`. That method is itself a
// one-line delegation to this exact function, so the old shape was a three-hop
// trip to the same code AND a second declaration of an exported name that
// already existed — flagged as a duplicate export by CHECK 3.18 (2026-07-28).
// Reading an id needs no instance state; see the header of ./enterprise-id-parse.
export { parseEnterpriseId } from './enterprise-id-parse';
