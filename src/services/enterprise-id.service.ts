/**
 * ENTERPRISE ID GENERATION SERVICE — PUBLIC FACADE
 *
 * Cryptographically secure, collision-resistant ID generation. This file is a
 * pure re-export facade over the SRP-split internal modules:
 *
 *   - `./enterprise-id-prefixes`  — prefix constants + derived prefix type (leaf module)
 *   - `./enterprise-id-types`     — `EnterpriseId` / `IdGenerationConfig` shapes
 *   - `./enterprise-id-class`     — `EnterpriseIdService` class definition
 *   - `./enterprise-id-singleton` — canonical `enterpriseIdService` instance
 *   - `./enterprise-id-convenience` — quick-access named generator functions
 *
 * 2026-05-06 cycle-break:
 *   The previous shape co-located the class, the singleton, AND a re-export
 *   of `./enterprise-id-convenience` in this single file. Because convenience
 *   imports the singleton from here, webpack saw a tight cycle that
 *   sometimes evaluated `const P = ENTERPRISE_ID_PREFIXES` after a generator
 *   method tried to read `P` — surfacing as a runtime
 *   `Cannot access 'P' before initialization` TDZ on `/contacts`.
 *   Class + singleton now live in dedicated leaf modules, so this facade no
 *   longer participates in any cycle. Public API is unchanged.
 *
 * @module services/enterprise-id.service
 * @version 2.1.0 (2026-05-06 cycle-break)
 */

export { ENTERPRISE_ID_PREFIXES, type EnterpriseIdPrefix } from './enterprise-id-prefixes';
export type { EnterpriseId, IdGenerationConfig } from './enterprise-id-types';

export { EnterpriseIdService } from './enterprise-id-class';

export { enterpriseIdService } from './enterprise-id-singleton';

export {
  generateCompanyId, generateProjectId, generateBuildingId, generatePropertyId,
  generateStorageId, generateCommonSpaceId, generateParkingId, generateContactId, generateFloorId,
  generateNavigationId, generateRouteConfigId, generateDocumentId, generateUserId,
  generateAssetId, generateRelationshipId, generateMemberId, generateWorkspaceId,
  generateAddressId, generateOpportunityId, generateLandownerId, generatePropertyOfferId,
  generateSurveyRecordId,
  generateSurveyActId, generateSurveyApprovalId, generateSurveyTitleDeedId,
  generateSectionId, generateArticleId, generateParagraphId, generateObligationId,
  generateTransmittalId, generateSessionId, generateTransactionId,
  generateOAuthClientId, generateOAuthAuthRequestId, generateOAuthCodeId,
  generateOAuthTokenId, generateOAuthConsentId,
  generateNotificationId, generateTaskId, generateEventId, generateRequestId,
  generateMessageId, generateJobId, generateOverlayId, generateLevelId, generateViewTemplateId,
  generateLayerId, generateElementId, generateHistoryId, generateAnnotationId,
  generateControlPointId, generateEntityId, generateCustomizationId,
  generateErrorId, generateMetricId, generateAlertId, generateTraceId,
  generateSpanId, generateSearchId, generateAuditId, generateDeploymentId,
  generateContainerId, generatePipelineId, generateBackupId, generateRestoreId, generateMigrationId,
  generateTemplateId, generateOperationId, generateBoqItemId, generateBoqCategoryId,
  generateBoqTemplateId, generateJournalEntryId,
  generateInvoiceAccId, generateBankTransactionId, generateFixedAssetId,
  generateDeterministicDepreciationRecordId, generateDeterministicDepreciationJournalEntryId, generateEfkaPaymentId, generateImportBatchId,
  generateMatchGroupId, generateMatchingRuleId, generateExpenseDocId,
  generateApyCertificateId, generateServicePresetId, generateCustomCategoryId, generateCustomerBalanceId,
  generateDeterministicFiscalPeriodId, generateAccountingAuditLogId, generateFeedbackId,
  generatePipelineAuditId, generateEntityAuditId, generateContractId, generateConveyanceCaseId, generateEngagementId, generateEngagementInvitationId,
  generateConveyanceContributionId,
  generateDeterministicDocumentRequestId,
  generateDeterministicDocumentRequestProvisionId,
  generateDeterministicConveyanceViewSignalId,
  generateDeterministicDocumentObligorDesignationId,
  generateDeterministicDocumentIssuanceAssignmentId,
  generateDeterministicPropertyUpkeepDeclarationId,
  generateDeterministicDocumentIssuanceRequestId,
  generateDeterministicDocumentIssuanceBidId,
  generateDeterministicOwnerProfessionalId,
  generateDeterministicProjectBudgetLineId,
  generateDeterministicExpenseJournalEntryId,
  generateDeterministicJournalReversalEntryId,
  generateDeterministicInvoicePaymentId,
  generatePaymentCheckoutId,
  generateDeterministicPaymentProviderEventId,
  generateDeterministicPaymentPayeeId,
  generatePaymentTransferLeaseHolderId,
  generateDocumentIssuanceInvitationId,
  generateDeterministicObjectiveValueSnapshotId,
  generatePipelineQueueId, generateVoiceCommandId, generateBrokerageId, generateMandateRequestId,
  generatePrivateMarketingEventId,
  generateMandateEvidenceId,
  generateOwnershipVerificationId,
  generateDeterministicOwnershipKaekClaimId,
  generateDeterministicTaxIdentityClaimId,
  generateDeterministicPropertyHandoverId,
  generatePropertyHandoverInvitationId,
  generateDeterministicPropertyHandoverDeliveryId,
  generateDeterministicPropertyHandoverProtocolId,
  generateDeterministicPropertyDossierId,
  generateDeterministicPublicUnitId,
  generateFirstContactId,
  generateFirstContactInvitationId,
  generateShowcaseEmailConfirmationId,
  generateLandingHeroRevisionId,
  generateDeterministicAuthReprovisionJournalId,
  generateDeterministicWorkspaceAccessRequestId,
  generateIdempotencyKey, generateDeterministicIdempotencyRecordId,
  generateDeterministicHolidayHoursQuestionId,
  generateWorkspaceInvitationId,
  generateDeterministicNetworkActThreadId, generateDeterministicNetworkRelationshipThreadId,
  generateDeterministicNetworkActTeamId, generateDeterministicNetworkBlockId,
  generateDeterministicNetworkAwayId, generateNetworkMessageId, generateNetworkMessageRevisionId,
  generateDeterministicNetworkMessageId,
  generateDeterministicCatalogAttributeId, generateDeterministicCatalogAttributeGroupId, generateDeterministicCatalogMeasurementFamilyId,
  generateDeterministicCatalogCategoryId, generateDeterministicCatalogFamilyId,
  generateDeterministicCatalogProductModelId, generateCatalogProductId, generateDeterministicCatalogAssetId,
  generateDeterministicCatalogSettingsId, generateDeterministicCatalogUniqueValueId,
  generateDeterministicCatalogSupplierProfileId, generateCatalogPortfolioProjectId,
  generateDeterministicCatalogPriceListId, generateDeterministicCatalogPriceListVersionId,
  generateDeterministicCatalogPriceListLineId, generateDeterministicCatalogDiscountGroupId,
  generateDeterministicCatalogCustomerGroupId, generateDeterministicCatalogCustomerAssignmentId,
  generateCatalogDiscountConditionId, generateDeterministicCatalogPricingSlotId,
  generateDeterministicCatalogPublicationRecipeId, generateDeterministicCatalogPublicationRunId, generateCatalogEditionId,
  generateDeterministicCatalogPricingViewSignalId, generateDeterministicCatalogVisibilityRuleId,
  generateDeterministicCatalogPublicOutboxId,
  generateDeterministicCatalogImportProfileId, generateDeterministicCatalogImportBatchId, generateDeterministicCatalogImportProposalId,
  generateDeterministicCatalogImportPageReadingId, generateDeterministicCatalogImportLabelMemoryId,
  generateDeterministicCatalogMediaSourceId, generateDeterministicCatalogImportAssetFetchId,
  generateDeterministicSupplyRelationshipId, generateSupplyInvitationId, generateDeterministicSupplyRequestLinkId,
  generateDeterministicSupplierBrandClaimId,
  generateSubcontractAgreementId, generateDeterministicSubcontractRevisionId, generateSubcontractAssignmentId,
  generateSubcontractAgreementLineId,
  generateDeterministicSubcontractClauseId, generateDeterministicSubcontractClauseVersionId,
  generateDeterministicSubcontractTradeTemplateId,
  generateCommissionId, generatePaymentPlanId, generatePlanGroupId,
  generatePaymentRecordId, generateLoanId, generateChequeId, generatePhotoId,
  generateAttachmentId, generateFileId, generateDeterministicFileId, generateShareId, generateDispatchId, generatePendingId,
  generateSubscriptionId, generateMilestoneId, generateWebhookId,
  generateLearnedPatternId, generateConstructionPhaseId, generateConstructionTaskId,
  generateConstructionBaselineId, generateConstructionResourceAssignmentId,
  generateConstructionAlertId,
  generateAttendanceQrTokenId, generateAttendanceEventId,
  generateAddressCorrectionLogId,
  generateEmploymentRecordId, generateAppointmentId,
  generateOrgStructureId, generateOrgDepartmentId, generateOrgMemberId,
  generateFloorplanBackgroundId,
  generateFolderId,
  generateCommentId, generateApprovalId, generateBankAccountId,
  generateDebtMaturityId, generateBudgetVarianceId, generateQueryStrategyDocId,
  generateChatHistoryDocId, generateOwnershipTableId, generateOwnershipRevisionId,
  generateUserPreferencesId, generateUserPlaceSearchesId, generateDrawingLayerViewsId,
  generatePurchaseOrderId, generatePOItemId,
  generatePOAttachmentId, generateSavedReportId, generateRecurringPaymentId,
  generateQuoteId, generateRfqId, generateVendorInviteId, generateTradeId,
  generateVendorInviteCredentialId,
  generateVendorLogoFileId,
  generateSourcingEventId, generateRfqLineId, generateQuoteLineId,
  generateMaterialId,
  generateFrameworkAgreementId,
  generateTextTemplateId, generateDrawingRevisionId, generateDeterministicDrawingRevisionId,
  generateCompanyFontId, generateDictEntryId,
  generateStairId, generateStairPresetId,
  generateLayerFilterGroupId, generateLayerFilterPropertyId,
  generateLayerStateId, generateDrawingLayerViewId,
  generateLayerStateTemplateId, generateDxfTemplateCategoryId,
  generateDimensionId, generateDimStyleId, generateLineStyleId, generateTableStyleId, generateCenterMarkId, generateCenterLineId,
  generatePerformanceDiagnosticId,
  generateWallId, generateOpeningId, generateSlabId, generateSlabOpeningId,
  generateColumnId, generateBeamId, generateFoundationId, generateMepFixtureId, generateMepSystemId, generateElectricalPanelId, generateMepSegmentId, generateMepManifoldId, generateRailingId, generateFurnitureId, generateImportedMeshId, generateGenericSolidId, generateBimPresetId, generateBimMaterialId, generateBlockLibraryItemId, generateBimSettingsId, generateBimFamilyTypeId,
  generateOpeningFramePresetId,
  generateMepBoilerId, generateMepWaterHeaterId, generateMepUnderfloorId, generateThermalSpaceId, generateSpaceSeparatorId,
  generateBim3DPrefId, generateBim3DDimensionId,
  generateBimCommentId, generateBimCommentReplyId,
  generateBimTelemetryId,
  generateBimAnimationId, generateBimRenderJobId, generateBimEnvironmentId,
  generateIso19650CostLogId,
  generateOptimisticId, generateTempId, generateOpaqueToken, validateEnterpriseId, parseEnterpriseId,
  getIdType, isLegacyId, generateNotificationDedupeId,
} from './enterprise-id-convenience';

import { enterpriseIdService } from './enterprise-id-singleton';

export default enterpriseIdService;
