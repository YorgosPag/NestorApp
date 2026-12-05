/* eslint-disable design-system/prefer-design-system-imports */
'use client';
import React from 'react';
import type { ContactFormData } from '@/types/ContactFormTypes';
import type { ContactType } from '@/types/contacts';
import type { PhotoSlot } from '@/components/ui/MultiplePhotosUpload';
import type { FileUploadResult } from '@/hooks/useEnterpriseFileUpload';
import { ContactCompanyPhotos } from '@/components/contacts/details/workspace-self/ContactCompanyPhotos';
import type { RegisterFormData } from '@/components/contacts/details/contact-details/useEvidenceRegister';
import { ContactRelationshipManager } from '@/components/contacts/relationships/ContactRelationshipManager';
import { RelationshipsSummary } from '@/components/contacts/relationships/RelationshipsSummary';
import { RelationshipProvider } from '@/components/contacts/relationships/context/RelationshipProvider';
import { DynamicContactArrays } from '@/components/contacts/dynamic/DynamicContactArrays';
import { EntityFilesManager } from '@/components/shared/files';
import { ContactBankingTab } from '@/components/contacts/tabs/ContactBankingTab';
import { ContactHistoryTab } from '@/components/contacts/tabs/ContactHistoryTab';
import { ContactOrgStructureTab } from '@/components/contacts/tabs/ContactOrgStructureTab';
import { ProjectParticipationSection } from '@/components/contacts/details/ProjectParticipationSection';
import { DoyPicker } from '@/components/ui/doy-picker';
import { VatNumberField } from '@/components/contacts/fields/VatNumberField';
import { ContactKadSection } from '@/components/contacts/dynamic/ContactKadSection';
import type { KadActivity } from '@/types/ContactFormTypes';
import { AddressesSectionWithFullscreen } from '@/components/contacts/dynamic/AddressesSectionWithFullscreen';
import { ProcurementContactTab } from '@/components/contacts/tabs/procurement/ProcurementContactTab';
import { getPhotoUploadHandlers, type CanonicalUploadContext } from './utils/PhotoUploadConfiguration';
import { createModuleLogger } from '@/lib/telemetry';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { addressSectionIdFor } from '@/config/contact-address-section';
import { ContactEvidenceProvider } from '@/components/contacts/document-evidence/ContactEvidenceContext';
import { ContactCompanyPresentation } from '@/components/contacts/details/company/ContactCompanyPresentation';
import { COMPANY_PRESENTATION_SECTION_ID } from '@/config/company-gemi/sections/presentation';

const logger = createModuleLogger('ContactRenderers');

/** Custom renderer field interface */
export interface CustomRendererField {
  /** Το `id` του descriptor — ίδιο με το `<Label htmlFor>` που αποδίδει ο renderer της φόρμας. */
  id: string;
  name: string;
  type?: string;
  label?: string;
  [key: string]: unknown;
}

/** Οι χειριστές πολλαπλών φωτογραφιών — μία δήλωση για section και renderers. */
export interface ContactPhotoHandlerProps {
  onPhotosChange?: (photos: PhotoSlot[]) => void;
  handleMultiplePhotosChange?: (photos: PhotoSlot[]) => void;
  handleMultiplePhotoUploadComplete?: (index: number, result: FileUploadResult) => void;
  handleProfilePhotoSelection?: (index: number) => void;
}

/** Ό,τι δίνει **μόνο** η καρτέλα υπάρχουσας επαφής (ADR-950 §9 · §11 · ADR-944 §9.8) — μία δήλωση για section και renderers. */
export interface ExistingContactRendererProps {
  /** ADR-950 §9 — «Καταχώριση» στοιχείου εγγράφου από την προβολή (μόνο η καρτέλα υπάρχουσας επαφής το δίνει). */
  /** ADR-956 Φ1: με `{ kind: 'image' }` γράφει εικόνα επαφής από την προβολή (ίδιος δρόμος, χωρίς καθαρισμό αρχείων). */
  onRegisterFormData?: RegisterFormData;
  isRegisteringFormData?: boolean;
  /** ADR-950 §11 — ανοίγει την επεξεργασία από την προβολή (η «Πρόταση διεύθυνσης» φτάνει στον editor έδρας με ένα πάτημα). */
  onStartEdit?: () => void;
  /** Το ΑΦΜ που έχει **ήδη** η επαφή — ίδιο ⇒ καμία υπόσχεση φραγμού/επιβεβαίωσης (ADR-944 §9.8). Χωρίς επαφή: `undefined`. */
  storedVatNumber?: string;
}

/** Context needed to build renderers */
export interface RendererContext extends ExistingContactRendererProps, ContactPhotoHandlerProps {
  formData: ContactFormData;
  setFormData?: (data: ContactFormData) => void;
  disabled: boolean;
  contactType: ContactType;
  handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  handleSelectChange: (name: string, value: string) => void;
  userId?: string;
  resolvedCompanyId?: string;
  companyDisplayName?: string;
  t: (key: string, optionsOrFallback?: string | Record<string, unknown>) => string;
  relationshipsMode: 'summary' | 'full';
  /** Αλλάζει την ενεργή καρτέλα της φόρμας (ελεγχόμενη μόνο στην προβολή επαφής) — π.χ. πρόταση έδρας ΓΕΜΗ. */
  onActiveTabChange?: (tabId: string) => void;
  canonicalUploadContext?: CanonicalUploadContext;
  handleLogoChange?: (file: File | null) => void;
  handleFileChange?: (file: File | null) => void;
  handleUploadedLogoURL?: (url: string) => void;
  handleUploadedPhotoURL?: (url: string) => void;
  /** True when the contact is in trash — shows amber banner + opens trash sub-tab in EntityFilesManager */
  isContactTrashed?: boolean;
}

export type RendererFn = (
  field: CustomRendererField,
  fieldFormData: Record<string, unknown>,
  fieldOnChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void,
  fieldOnSelectChange: (name: string, value: string) => void,
  fieldDisabled: boolean,
) => React.ReactNode;

/**
 * Προσαρμογέας για renderer που χρειάζεται **ΜΟΝΟ** το `fieldDisabled` και το `field.id`.
 *
 * Οι picker renderers (`communication` · `taxOffice` εδώ, `profession` · `employer` ·
 * `skills` · `name` · `supervisionMinistry` στο `contactRenderersTyped`) διαβάζουν το
 * `formData` από το closure τους και **αγνοούν τις τέσσερις πρώτες παραμέτρους** της
 * {@link RendererFn}. Καθένας ξανάγραφε ΟΛΟΚΛΗΡΗ την υπογραφή — που το CHECK 3.28
 * (jscpd, token-based) μετρούσε ως κλώνους του ίδιου μπλοκ. Ζούσε τοπικά στο
 * `contactRenderersTyped`· ανέβηκε εδώ ώστε να είναι **ένα** και για τα δύο αρχεία.
 *
 * 🔑 **Το `fieldId` είναι το ΟΝΟΜΑ του πεδίου** (ADR-598 G11): ο renderer της φόρμας
 * αποδίδει ήδη `<Label htmlFor={field.id}>`· ο picker που δεν δίνει `id={fieldId}` στο
 * χειριστήριό του αφήνει την ετικέτα **κρεμασμένη** και το combobox **ανώνυμο**.
 *
 * ⚠️ **ΜΗΝ το κάνεις γενικό «προσαρμογέα με options»**: οι μόνες παράμετροι που
 * καταναλώνονται πραγματικά είναι το `fieldDisabled` και το `field.id`. Ένας
 * προσαρμογέας που δέχεται και τις πέντε θα ήταν η **ίδια boilerplate με άλλο όνομα**.
 *
 * ⚠️ Οι παράμετροι **δεν** φέρουν ρητούς τύπους: τους δίνει το contextual typing
 * από το `: RendererFn` της επιστροφής.
 */
export const pickerRenderer =
  (render: (fieldDisabled: boolean, fieldId: string) => React.ReactNode): RendererFn =>
  (field, _fieldFormData, _onChange, _onSelectChange, fieldDisabled) =>
    render(fieldDisabled, field.id);

/**
 * Build core custom renderers shared across all contact types.
 * Returns a Record to be spread into customRenderers.
 */
export function buildCoreRenderers(ctx: RendererContext): Record<string, RendererFn | (() => React.ReactNode)> {
  const { formData, setFormData, disabled, contactType, handleChange, handleSelectChange, t } = ctx;

  // ONE renderer for both address keys (see 'addresses' / 'address' below)
  const renderAddresses = () => (
    <AddressesSectionWithFullscreen
      formData={formData}
      setFormData={setFormData ? (value) => {
        const newData = typeof value === 'function' ? value(formData) : value;
        setFormData(newData);
      } : undefined}
      disabled={disabled}
    />
  );

  return {
    // ── Communication ──────────────────────────────────────────
    communication: pickerRenderer((fieldDisabled) => (
      <div className="w-full max-w-none min-w-full col-span-full">
        <DynamicContactArrays
          phones={formData.phones || []}
          emails={formData.emails || []}
          websites={Array.isArray(formData.websites) ? formData.websites : []}
          socialMedia={formData.socialMediaArray || []}
          disabled={fieldDisabled ?? disabled}
          contactType={contactType}
          contactId={formData.id}
          onPhonesChange={(phones) => setFormData ? setFormData({ ...formData, phones }) : handleChange({ target: { name: 'phones', value: JSON.stringify(phones) } } as React.ChangeEvent<HTMLInputElement>)}
          onEmailsChange={(emails) => setFormData ? setFormData({ ...formData, emails }) : handleChange({ target: { name: 'emails', value: JSON.stringify(emails) } } as React.ChangeEvent<HTMLInputElement>)}
          onWebsitesChange={(websites) => setFormData ? setFormData({ ...formData, websites }) : handleChange({ target: { name: 'websites', value: JSON.stringify(websites) } } as React.ChangeEvent<HTMLInputElement>)}
          onSocialMediaChange={(socialMedia) => setFormData ? setFormData({ ...formData, socialMediaArray: socialMedia }) : handleChange({ target: { name: 'socialMediaArray', value: JSON.stringify(socialMedia) } } as React.ChangeEvent<HTMLInputElement>)}
        />
      </div>
    )),

    // ── VAT Number ─────────────────────────────────────────────
    vatNumber: (
      field: CustomRendererField, fieldFormData: Record<string, unknown>,
      fieldOnChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void,
      _onSelect: (n: string, v: string) => void, fieldDisabled: boolean,
    ) => (
      <VatNumberField
        field={field as unknown as import('@/config/individual-config').IndividualFieldConfig}
        value={String(fieldFormData[field.name ?? 'vatNumber'] ?? fieldFormData['vatNumber'] ?? '')}
        onChange={fieldOnChange}
        disabled={fieldDisabled ?? disabled}
        excludeContactId={formData.id}
        contactType={contactType}
        storedVatNumber={ctx.storedVatNumber}
      />
    ),

    // ── Tax Office (DOY) ───────────────────────────────────────
    taxOffice: pickerRenderer((fieldDisabled, fieldId) => (
      <DoyPicker
        id={fieldId}
        value={formData.taxOffice ?? ''}
        onValueChange={(value) => handleSelectChange('taxOffice', value)}
        disabled={fieldDisabled ?? disabled}
      />
    )),

    // ── Relationships ──────────────────────────────────────────
    relationships: () => {
      const contactId = formData.id || 'new-contact';
      return (
        <RelationshipProvider
          contactId={contactId}
          contactType={contactType}
          onRelationshipsChange={(rels) => logger.info('Relationships updated:', { count: rels.length })}
        >
          {ctx.relationshipsMode === 'summary' ? (
            <RelationshipsSummary contactId={contactId} contactType={contactType} readonly={disabled} className="mt-4" onManageRelationships={undefined} />
          ) : (
            <ContactRelationshipManager contactId={contactId} contactType={contactType} readonly={disabled} className="mt-4" onRelationshipsChange={(rels) => logger.info('Relationships updated:', { count: rels.length })} />
          )}
        </RelationshipProvider>
      );
    },

    // ── Files ──────────────────────────────────────────────────
    files: () => {
      const contactId = formData.id;
      if (!contactId || !ctx.userId || !ctx.resolvedCompanyId) {
        return <div className="p-8 text-center text-muted-foreground"><p>{t('individual.sections.files.description')}</p></div>;
      }
      let entityLabel = '';
      if (contactType === 'individual') entityLabel = `${(formData.firstName as string) || ''} ${(formData.lastName as string) || ''}`.trim();
      else if (contactType === 'company') entityLabel = (formData.companyName as string) || (formData.tradeName as string) || '';
      else if (contactType === 'service') entityLabel = (formData.serviceName as string) || (formData.name as string) || '';
      return (
        <>
          {ctx.isContactTrashed && (
            <div className="rounded-md border border-border bg-[hsl(var(--bg-warning))]/40 px-4 py-3 mb-3 flex items-center gap-2 text-sm text-[hsl(var(--text-warning))]">
              <span aria-hidden="true">🗑️</span>
              <span>{ctx.t('contacts-lifecycle:trash.filesInTrashWithContact')}</span>
            </div>
          )}
          {/* ADR-950 — η φόρμα γίνεται ορατή στη λίστα αρχείων (σήμα + πίνακας «Το έγγραφο λέει / Η επαφή λέει»).
              Η καρτέλα διευθύνσεων λύνεται ΑΝΑ ΕΙΔΟΣ επαφής (`addressSectionIdFor`, ADR-950 §8.9). */}
          <ContactEvidenceProvider
            contactId={contactId}
            contactType={contactType}
            storedVatNumber={ctx.storedVatNumber}
            formData={formData}
            setFormData={ctx.setFormData}
            canEdit={!ctx.disabled && ctx.setFormData !== undefined}
            onOpenAddresses={ctx.onActiveTabChange ? () => ctx.onActiveTabChange?.(addressSectionIdFor(contactType)) : undefined}
            onRegister={ctx.isContactTrashed ? undefined : ctx.onRegisterFormData}
            isRegistering={ctx.isRegisteringFormData}
            onStartEdit={ctx.isContactTrashed || !ctx.disabled ? undefined : ctx.onStartEdit}
          >
          <EntityFilesManager
            entityType={ENTITY_TYPES.CONTACT}
            entityId={contactId}
            custody={{ companyId: ctx.resolvedCompanyId }}
            domain="admin"
            category="documents"
            currentUserId={ctx.userId}
            entityLabel={entityLabel}
            companyName={ctx.companyDisplayName}
            contactType={contactType}
            activePersonas={formData.activePersonas}
            fetchAllDomains
            entryPointExcludeCategories={['photos', 'videos', 'floorplans']}
            listGroupingMode="domainCategory"
            defaultActiveTab={ctx.isContactTrashed ? 'trash' : undefined}
          />
          </ContactEvidenceProvider>
        </>
      );
    },

    // ── Project Participation (ADR-282: read-only derived section) ──
    projectParticipation: () => (
      <ProjectParticipationSection contactId={formData.id} />
    ),

    // ── Banking ────────────────────────────────────────────────
    banking: () => (
      <ContactBankingTab
        data={{ id: formData.id || '', type: contactType, ...(formData as unknown as Record<string, unknown>) } as Parameters<typeof ContactBankingTab>[0]['data']}
        additionalData={{ disabled: false }}
      />
    ),

    // ── History (Unified: Audit Trail + Photo Share in one timeline) ──
    history: () => {
      const contactId = formData.id;
      if (!contactId) return <div className="p-8 text-center text-muted-foreground"><p>{t('individual.sections.history.description')}</p></div>;
      return <ContactHistoryTab contactId={contactId} />;
    },

    // ── Addresses (ADR-318 SSoT: shared by individual/company/service) ──
    // Individual schema uses sectionId 'address' (singular); company/service use 'addresses' (plural).
    // Same component registered under both keys — schema files untouched.
    addresses: renderAddresses,
    address: renderAddresses,

    // ── Procurement Tab — ADR-327 §18 ──────────────────────────
    procurement: () => {
      if (!shouldShowProcurementTab(ctx)) return null;
      const contactId = formData.id;
      if (!contactId) return null;
      return (
        <ProcurementContactTab
          contactId={contactId}
          contactType={contactType as 'individual' | 'company'}
          archived={Boolean(ctx.isContactTrashed)}
        />
      );
    },
  };
}

/**
 * Visibility rule for the Vendor 360° procurement tab (ADR-327 §18).
 * - service contacts → never (public services aren't vendors)
 * - individual contacts → only with `supplier` persona active (ADR-121)
 * - company contacts → always (empty state shown when zero data)
 */
function shouldShowProcurementTab(ctx: RendererContext): boolean {
  if (ctx.contactType === 'service') return false;
  if (ctx.contactType === 'individual') {
    const personas = ctx.formData.activePersonas ?? [];
    return personas.includes('supplier');
  }
  return ctx.contactType === 'company';
}

/**
 * Build company-specific renderers.
 */
export function buildCompanyRenderers(ctx: RendererContext): Record<string, RendererFn | (() => React.ReactNode)> {
  if (ctx.contactType !== 'company') return {};

  const { formData, setFormData, disabled } = ctx;

  return {
    // ADR-956 Δ10 — «Παρουσίαση εταιρείας», πολύγλωσσο δημόσιο κείμενο (κοινός πυρήνας `LocalizedTextInputs`).
    [COMPANY_PRESENTATION_SECTION_ID]: () => (
      <ContactCompanyPresentation formData={formData} setFormData={setFormData} disabled={disabled} />
    ),

    // ADR-951 §4.8 — η επαφή του χώρου δείχνει εδώ το λογότυπο του χώρου αντί για ανέβασμα (δεύτερο `logoURL`).
    companyPhotos: () => (
      <ContactCompanyPhotos
        formData={formData}
        setFormData={setFormData}
        handlers={{ handleLogoChange: ctx.handleLogoChange, handleFileChange: ctx.handleFileChange, handleUploadedLogoURL: ctx.handleUploadedLogoURL, handleUploadedPhotoURL: ctx.handleUploadedPhotoURL }}
        uploadHandlers={getPhotoUploadHandlers(formData, ctx.canonicalUploadContext)}
        disabled={disabled}
        className="mt-4"
        // ADR-956 Φ1/Φ2 — εικόνες από την προβολή· στον κάδο τίποτα (ούτε εγγραφή ούτε άνοιγμα επεξεργασίας).
        onRegisterImage={ctx.isContactTrashed ? undefined : ctx.onRegisterFormData}
        onStartEdit={ctx.isContactTrashed ? undefined : ctx.onStartEdit}
      />
    ),

    // ── ADR-326 Phase 5: L2 Org Structure (CompanyContact-embedded) ──
    orgStructure: () => (
      <ContactOrgStructureTab
        formData={formData}
        setFormData={setFormData}
        disabled={disabled}
        userId={ctx.userId}
      />
    ),

    activities: () => {
      const currentActivities: KadActivity[] = formData.activities ?? [];
      const effectiveActivities: KadActivity[] = currentActivities.length > 0
        ? currentActivities
        : formData.activityCodeKAD ? [{ code: formData.activityCodeKAD, description: formData.activityDescription ?? '', type: 'primary' as const }] : [];
      return (
        <ContactKadSection
          activities={effectiveActivities} chamber={formData.chamber ?? ''} disabled={disabled}
          onChange={({ activities: newActs, chamber }) => {
            if (!setFormData) return;
            const primary = newActs.find(a => a.type === 'primary');
            setFormData({ ...formData, activities: newActs, chamber, activityCodeKAD: primary?.code ?? '', activityDescription: primary?.description ?? '', activityType: 'main' });
          }}
        />
      );
    },

  };
}
