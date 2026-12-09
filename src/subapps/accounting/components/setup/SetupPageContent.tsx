'use client';

/**
 * @fileoverview Company Setup — Main Page Content
 * @description AccountingPageHeader + UnifiedDashboard toggle + company profile sections
 * @author Claude Code (Anthropic AI) + Γιώργος Παγώνης
 * @created 2026-02-09
 * @updated 2026-02-10 — Collapsible dashboard via AccountingPageHeader
 * @updated 2026-09-14 — ADR-841 §7 Α23: αριθμός ΓΕΜΗ και στην ατομική, έλεγχος μορφής
 * @updated 2026-12-09 — ADR-964: στοιχεία επιχείρησης + ΚΑΔ μόνο για ανάγνωση (ζουν στην επαφή της εταιρείας)·
 *   η φόρμα κρατά ΜΟΝΟ τον ρόλο του Λογιστικού.
 * @see ADR-ACC-000 §2 Company Data
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML
 */

import { useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  Save,
  Settings,
  ClipboardCheck,
  FileText,
  Layers,
  Shield,
} from 'lucide-react';
import { UnifiedDashboard } from '@/components/property-management/dashboard/UnifiedDashboard';
import type { DashboardStat } from '@/components/property-management/dashboard/UnifiedDashboard';
import { AccountingPageHeader } from '../shared/AccountingPageHeader';
import { useCompanySetup } from '../../hooks/useCompanySetup';
import type { CompanySetupInput, EntityType, Member, Shareholder } from '../../types';
import { setupInputOf } from '../../services/setup/company-profile-field-mask';
import { CompanyIdentitySummary } from './CompanyIdentitySummary';
import { CompanyKadSummary } from './CompanyKadSummary';
import { FiscalInfoSection } from './FiscalInfoSection';
import { InvoiceSeriesSection } from './InvoiceSeriesSection';
import { ServicePresetsSection } from './ServicePresetsSection';
import { EntityTypeSelector } from './EntityTypeSelector';
import { PartnerManagementSection } from './PartnerManagementSection';
import { MemberManagementSection } from './MemberManagementSection';
import { ShareholderManagementSection } from './ShareholderManagementSection';
import { CustomCategoriesSection } from './CustomCategoriesSection';
import { BankAccountsSection } from './BankAccountsSection';
import { FiscalPeriodsSection } from './FiscalPeriodsSection';

// ============================================================================
// DEFAULTS
// ============================================================================

/** Μόνο ο ρόλος του Λογιστικού — η ταυτότητα (επωνυμία, ΑΦΜ, ΚΑΔ …) ζει στην επαφή (ADR-964). */
function createDefaultData(): CompanySetupInput {
  return {
    entityType: 'sole_proprietor' as const,
    profession: '',
    bookCategory: 'simplified',
    vatRegime: 'normal',
    vatExemptionCategory: null,
    fiscalYearEnd: 12,
    currency: 'EUR',
    businessStart: null,
    efkaCategory: 1,
    invoiceSeries: [],
  };
}

// ============================================================================
// VALIDATION
// ============================================================================

/** Ίδια κρίση με τον διακομιστή (`validateSetupInput`): ο ρόλος απαιτεί μόνο επάγγελμα. */
function validateForm(data: CompanySetupInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!data.profession.trim()) {
    errors.profession = 'validation.professionRequired';
  }
  return errors;
}

// ============================================================================
// COMPONENT
// ============================================================================

export function SetupPageContent() {
  const { t } = useTranslation(['accounting', 'accounting-tax-offices']);
  const { profile, identity, loading, saving, error, saveSetup } = useCompanySetup();

  const [formData, setFormData] = useState<CompanySetupInput>(createDefaultData);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showDashboard, setShowDashboard] = useState(true);

  // Sync profile → formData when loaded
  useEffect(() => {
    // ADR-964: η φόρμα κρατά ΜΟΝΟ τον ρόλο — η ταυτότητα του προφίλ είναι για ανάγνωση.
    if (profile) setFormData(setupInputOf(profile));
  }, [profile]);

  const handleChange = useCallback((updates: Record<string, unknown>) => {
    setFormData((prev) => Object.assign({}, prev, updates) as CompanySetupInput);
    setValidationErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(updates)) {
        delete next[key];
      }
      return next;
    });
    setSaveSuccess(false);
  }, []);

  // Κοινοί χειριστές των ενοτήτων εταίρων/μελών/μετόχων (ίδιο πεδίο, ίδια γραφή).
  const handleProfessionChange = useCallback((profession: string) => handleChange({ profession }), [handleChange]);
  const handleShareCapitalChange = useCallback((shareCapital: number) => handleChange({ shareCapital }), [handleChange]);

  const handleEntityTypeChange = useCallback((newType: EntityType) => {
    setFormData((prev) => {

      const { entityType: _e, efkaCategory: _ef, partners: _p, members: _m, shareholders: _sh, shareCapital: _sc, ...common } =
        prev as Record<string, unknown>;

      if (newType === 'ae') {
        return {
          ...common,
          entityType: 'ae',
          bookCategory: 'double_entry', // Γ' Βιβλία ΥΠΟΧΡΕΩΤΙΚΑ
          shareholders: [],
          shareCapital: 25000,
        } as unknown as CompanySetupInput;
      }
      if (newType === 'epe') {
        return {
          ...common,
          entityType: 'epe',
          bookCategory: 'double_entry', // Γ' Βιβλία ΥΠΟΧΡΕΩΤΙΚΑ
          members: [],
          shareCapital: 0,
        } as unknown as CompanySetupInput;
      }
      if (newType === 'oe') {
        return { ...common, entityType: 'oe', partners: [] } as unknown as CompanySetupInput;
      }
      return { ...common, entityType: 'sole_proprietor', efkaCategory: 1 } as unknown as CompanySetupInput;
    });
    setSaveSuccess(false);
  }, []);

  const handleSave = useCallback(async () => {
    const errors = validateForm(formData);
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setValidationErrors({});
    const success = await saveSetup(formData);
    if (success) {
      setSaveSuccess(true);
      // Auto-dismiss success after 3 seconds
      setTimeout(() => setSaveSuccess(false), 3000);
    }
  }, [formData, saveSetup]);

  // Translate validation errors
  const translatedErrors: Record<string, string> = {};
  for (const [key, value] of Object.entries(validationErrors)) {
    translatedErrors[key] = t(`setup.${value}`);
  }

  // Compute dashboard stats from form data
  const dashboardStats: DashboardStat[] = useMemo(() => {
    // ADR-964: επωνυμία/ΑΦΜ/ΔΟΥ/κύριος ΚΑΔ από την επαφή (ταυτότητα) · επάγγελμα από τον ρόλο.
    const requiredTotal = 5;
    const filledRequired =
      (identity?.businessName.trim() ? 1 : 0) +
      (identity?.vatNumber.trim() ? 1 : 0) +
      (identity?.taxOffice.trim() ? 1 : 0) +
      (identity?.mainKad ? 1 : 0) +
      (formData.profession.trim() ? 1 : 0);

    const kadCount = (identity?.mainKad ? 1 : 0) + (identity?.secondaryKads.length ?? 0);

    const seriesCount = formData.invoiceSeries.length;

    return [
      {
        title: t('dashboard.requiredFields'),
        value: `${filledRequired}/${requiredTotal}`,
        icon: ClipboardCheck,
        color: (filledRequired === requiredTotal ? 'green' : 'orange') as 'green' | 'orange',
        loading,
      },
      {
        title: t('dashboard.kadCodes'),
        value: kadCount,
        icon: FileText,
        color: (kadCount > 0 ? 'blue' : 'gray') as 'blue' | 'gray',
        loading,
      },
      {
        title: t('dashboard.invoiceSeries'),
        value: seriesCount,
        icon: Layers,
        color: (seriesCount > 0 ? 'green' : 'gray') as 'green' | 'gray',
        loading,
      },
      {
        title: formData.entityType === 'sole_proprietor'
          ? t('dashboard.efkaCategoryDash')
          : t('dashboard.entityType'),
        value: formData.entityType === 'sole_proprietor'
          ? (formData as { efkaCategory: number }).efkaCategory
          : t(`setup.entityType.types.${formData.entityType}`),
        icon: Shield,
        color: 'blue' as const,
        loading,
      },
    ];
  }, [formData, identity, loading, t]);

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <AccountingPageHeader
        icon={Settings}
        titleKey="setup.title"
        descriptionKey="setup.description"
        showDashboard={showDashboard}
        onDashboardToggle={() => setShowDashboard(!showDashboard)}
        actions={[
          <Button key="save" onClick={handleSave} disabled={saving || loading}>
            {saving ? (
              <Spinner size="small" className="mr-2" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            {t('setup.save')}
          </Button>,
        ]}
      />

      {/* Stats Dashboard */}
      {showDashboard && <UnifiedDashboard stats={dashboardStats} columns={4} />}

      {/* Content */}
      <section className="p-6 space-y-6 max-w-4xl">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Spinner size="large" />
          </div>
        ) : (
          <>
            {/* Success message */}
            {saveSuccess && (
              <div
                role="status"
                className="rounded-md border border-[hsl(var(--text-success))] bg-[hsl(var(--bg-success))]/10 p-3 text-sm text-[hsl(var(--text-success))]"
              >
                {t('setup.saveSuccess')}
              </div>
            )}

            {/* Error message */}
            {error && (
              <div
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive"
              >
                {t('setup.saveError')}: {error}
              </div>
            )}

            {/* Entity Type Selector */}
            <EntityTypeSelector
              value={formData.entityType}
              onChange={handleEntityTypeChange}
            />

            {/* Sections */}
            <CompanyIdentitySummary
              identity={identity}
              profession={formData.profession}
              professionError={translatedErrors.profession}
              onProfessionChange={handleProfessionChange}
            />
            <FiscalInfoSection data={formData} onChange={handleChange} />

            {/* Partner Management (OE only) */}
            {formData.entityType === 'oe' && (
              <PartnerManagementSection
                partners={formData.partners}
                onPartnersChange={(partners) => handleChange({ partners } as Partial<CompanySetupInput>)}
              />
            )}

            {/* Member Management (EPE only) */}
            {formData.entityType === 'epe' && (
              <MemberManagementSection
                members={(formData as { members: Member[] }).members ?? []}
                shareCapital={(formData as { shareCapital: number }).shareCapital ?? 0}
                onMembersChange={(members) => handleChange({ members } as Partial<CompanySetupInput>)}
                onShareCapitalChange={handleShareCapitalChange}
              />
            )}

            {/* Shareholder Management (AE only) */}
            {formData.entityType === 'ae' && (
              <ShareholderManagementSection
                shareholders={(formData as { shareholders: Shareholder[] }).shareholders ?? []}
                shareCapital={(formData as { shareCapital: number }).shareCapital ?? 25000}
                onShareholdersChange={(shareholders) => handleChange({ shareholders } as Partial<CompanySetupInput>)}
                onShareCapitalChange={handleShareCapitalChange}
              />
            )}

            <CompanyKadSummary identity={identity} />
            <InvoiceSeriesSection data={formData} onChange={handleChange} />
            {/* Λογαριασμοί της εταιρείας — οδηγίες πληρωμής τιμολογίων (ADR-ACC-018 §15) */}
            <BankAccountsSection defaultHolderName={identity?.businessName ?? ''} />
            <ServicePresetsSection />
            <CustomCategoriesSection />
            {/* Λογιστικές χρήσεις — ADR-ACC-010 §2.1.1 Φ9-Β */}
            <FiscalPeriodsSection />

            {/* Footer Save Button */}
            <footer className="flex justify-end pt-4">
              <Button onClick={handleSave} disabled={saving || loading} size="lg">
                {saving ? (
                  <Spinner size="small" className="mr-2" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                {t('setup.save')}
              </Button>
            </footer>
          </>
        )}
      </section>
    </main>
  );
}
