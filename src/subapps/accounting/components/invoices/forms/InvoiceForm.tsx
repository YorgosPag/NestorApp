'use client';

import { useState, useCallback, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FormActions } from '@/components/ui/form/FormActions';
import { submitOnlyExplicitly } from '@/components/ui/form/form-keyboard';
import { useAuth } from '@/hooks/useAuth';
import { PaymentMethodSelector } from '../../shared/PaymentMethodSelector';
import { CustomerSelector } from './CustomerSelector';
import { LineItemsEditor } from './LineItemsEditor';
import { InvoicePreview } from './InvoicePreview';
import { useServicePresets } from '@/subapps/accounting/hooks';
import { useCompanySetup } from '@/subapps/accounting/hooks/useCompanySetup';
import { IssuerKadSelect } from './IssuerKadSelect';
import type {
  Invoice,
  InvoiceType,
  InvoiceLineItem,
  InvoiceCustomer,
  InvoiceIssuer,
  PaymentMethod,
} from '@/subapps/accounting/types';
import { nowISO } from '@/lib/date-local';
import { useTranslation as usePolicyTranslation } from '@/i18n/hooks/useTranslation';
import { POLICY_ERROR_NAMESPACES } from '@/lib/policy/policy-error-translator';
import { submitInvoice } from './invoice-submit';
import { newInvoiceLineItem } from './invoice-line-defaults';
import { useCompanyLineVatDefault } from './use-company-line-vat-default';
import { useCustomerVatSuggestion } from './use-customer-vat-suggestion';
import { CustomerVatSuggestionNotice } from './CustomerVatSuggestionNotice';
import { INVOICE_TYPES } from '@/subapps/accounting/types/invoice';
import { invoiceAmountsOf, lineNetAmount } from '@/subapps/accounting/utils/invoice-amounts';
import { INVOICE_FORM_FIELD_IDS } from './invoice-field-ids';
import { useInvoiceReview } from './use-invoice-review';
import { InvoiceReviewSummary } from './InvoiceReviewSummary';

interface InvoiceFormProps {
  onSuccess: (invoiceId: string) => void;
  onCancel: () => void;
  /** Edit mode — pre-fill form with existing invoice data */
  editMode?: boolean;
  /** Existing invoice to edit (required when editMode=true) */
  initialData?: Invoice;
}

// Configurable withholding rates — ADR-ACC-020
const WITHHOLDING_RATE_OPTIONS = [0, 1, 3, 20] as const;
type WithholdingRateOption = (typeof WITHHOLDING_RATE_OPTIONS)[number];

interface InvoiceFormState {
  type: InvoiceType;
  series: string;
  issueDate: string;
  dueDate: string;
  customer: InvoiceCustomer;
  lineItems: InvoiceLineItem[];
  paymentMethod: PaymentMethod;
  withholdingRate: WithholdingRateOption;
  notes: string;
  /** ADR-964 — ο ΚΑΔ του παραστατικού· `''` ⇒ ο κύριος της επαφής. */
  issuerKadCode: string;
}

const DEFAULT_CUSTOMER: InvoiceCustomer = {
  contactId: null,
  name: '',
  vatNumber: null,
  taxOffice: null,
  address: null,
  city: null,
  postalCode: null,
  country: 'GR',
  email: null,
};

/**
 * Build InvoiceIssuer snapshot from company profile (ADR-ACC-018) — **προεπισκόπηση**. Ο διακομιστής ξαναχτίζει
 * ολόκληρο τον εκδότη από την επαφή της εταιρείας (ADR-964)· από εδώ κρατά μόνο τον ζητούμενο κωδικό ΚΑΔ.
 */
function buildIssuerSnapshot(profile: ReturnType<typeof useCompanySetup>['profile'], kadCode: string): InvoiceIssuer {
  const kad = kadCode === '' ? undefined : { code: kadCode, description: '' };
  if (!profile) {
    return {
      name: '',
      vatNumber: '',
      taxOffice: '',
      address: '',
      city: '',
      postalCode: '',
      phone: null,
      mobile: null,
      email: null,
      website: null,
      profession: '',
      bankAccounts: [],
      kad,
    };
  }

  return {
    name: profile.businessName,
    vatNumber: profile.vatNumber,
    taxOffice: profile.taxOffice,
    address: profile.address,
    city: profile.city,
    postalCode: profile.postalCode,
    phone: profile.phone ?? null,
    mobile: profile.mobile ?? null,
    email: profile.email ?? null,
    website: profile.website ?? null,
    profession: profile.profession,
    bankAccounts: [], // ADR-ACC-018 §15: τα γράφει ο διακομιστής από το μητρώο λογαριασμών — ό,τι σταλεί εδώ αγνοείται
    kad,
  };
}

/**
 * Build form state from existing invoice (edit mode pre-fill)
 */
function buildFormStateFromInvoice(invoice: Invoice): InvoiceFormState {
  return {
    type: invoice.type,
    series: invoice.series,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate ?? '',
    customer: { ...invoice.customer },
    lineItems: invoice.lineItems.map((li) => ({ ...li })),
    paymentMethod: invoice.paymentMethod,
    withholdingRate: (invoice.withholdingRate ?? 0) as WithholdingRateOption,
    notes: invoice.notes ?? '',
    issuerKadCode: invoice.issuer.kad?.code ?? '',
  };
}

export function InvoiceForm({ onSuccess, onCancel, editMode, initialData }: InvoiceFormProps) {
  const { t } = useTranslation(['accounting', 'accounting-tax-offices']);
  const formId = useId();
  const { t: tPolicy } = usePolicyTranslation([...POLICY_ERROR_NAMESPACES]);
  const { user } = useAuth();
  const { presets } = useServicePresets();
  const { profile: companyProfile, identity: companyIdentity } = useCompanySetup();


  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<InvoiceFormState>(() =>
    editMode && initialData
      ? buildFormStateFromInvoice(initialData)
      : {
          type: 'service_invoice',
          series: 'A',
          issueDate: nowISO().split('T')[0],
          dueDate: '',
          customer: { ...DEFAULT_CUSTOMER },
          lineItems: [newInvoiceLineItem(1)],
          paymentMethod: 'bank_transfer',
          withholdingRate: 0,
          notes: '',
          issuerKadCode: '',
        }
  );

  // ADR-ACC-003 §22.4: ΦΠΑ νέας γραμμής από το καθεστώς της επιχείρησης· το προφίλ φτάνει ΜΕΤΑ τη φόρμα.
  const companyVatDefault = useCompanyLineVatDefault(companyProfile, editMode === true, setForm);
  // ADR-ACC-003 §22.5: πρόταση από τον πελάτη — ΠΟΤΕ σιωπηλά· η αποδεκτή γίνεται αφετηρία των νέων γραμμών.
  const customerVat = useCustomerVatSuggestion(form, setForm);
  const lineVatDefault = customerVat.acceptedLineVatDefault ?? companyVatDefault;

  const updateField = useCallback(<K extends keyof InvoiceFormState>(
    key: K,
    value: InvoiceFormState[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleLineItemsChange = useCallback((items: InvoiceLineItem[]) => {
    setForm((prev) => ({ ...prev, lineItems: items }));
  }, []);

  const handleCustomerChange = useCallback((customer: InvoiceCustomer) => {
    setForm((prev) => ({ ...prev, customer }));
  }, []);

  // ADR-ACC-003 §22.2: ο ΕΝΑΣ υπολογισμός ποσών — ο διακομιστής τον ξανατρέχει και απορρίπτει απόκλιση.
  const totals = invoiceAmountsOf(form.lineItems);
  // ADR-ACC-003 §22.8: ο έλεγχος πριν την έκδοση — ζωντανά, οι ίδιοι κανόνες με τη διαβίβαση.
  const findings = useInvoiceReview(form, totals, companyProfile?.vatNumber ?? null);

  const handleSubmit = useCallback(async () => {
    if (!user) return;
    if (!form.customer.name) {
      setError(t('forms.validation.required'));
      return;
    }
    if (form.lineItems.length === 0) {
      setError(t('forms.validation.minOneLineItem'));
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const today = nowISO().split('T')[0];
      const currentYear = new Date().getFullYear();
      const currentMonth = new Date().getMonth() + 1;
      const quarter = currentMonth <= 3 ? 1 : currentMonth <= 6 ? 2 : currentMonth <= 9 ? 3 : 4;

      // Καθαρό ανά γραμμή από τον ΙΔΙΟ υπολογισμό με τα σύνολα (ο διακομιστής ελέγχει ότι συμφωνούν).
      const processedLineItems = form.lineItems.map((item, idx) => ({
        ...item,
        lineNumber: idx + 1,
        netAmount: lineNetAmount(item.quantity, item.unitPrice),
      }));

      const body = {
        type: form.type,
        series: form.series,
        issueDate: form.issueDate || today,
        dueDate: form.dueDate || null,
        issuer: buildIssuerSnapshot(companyProfile, form.issuerKadCode),
        customer: form.customer,
        lineItems: processedLineItems,
        currency: 'EUR',
        totalNetAmount: totals.totalNetAmount,
        totalVatAmount: totals.totalVatAmount,
        totalGrossAmount: totals.totalGrossAmount,
        vatBreakdown: totals.vatBreakdown,
        paymentMethod: form.paymentMethod,
        paymentStatus: 'unpaid' as const,
        payments: [],
        totalPaid: 0,
        balanceDue: totals.totalGrossAmount,
        mydata: {
          status: 'draft' as const,
          mark: null,
          uid: null,
          authCode: null,
          submittedAt: null,
          respondedAt: null,
          errorMessage: null,
        },
        projectId: null,
        relatedInvoiceId: null,
        journalEntryId: null,
        withholdingRate: form.withholdingRate > 0 ? form.withholdingRate : null,
        withholdingAmount:
          form.withholdingRate > 0
            ? Math.round(totals.totalNetAmount * (form.withholdingRate / 100) * 100) / 100
            : null,
        notes: form.notes || null,
        fiscalYear: currentYear,
      };

      // ADR-ACC-003 §22.10: ο ΕΝΑΣ μεταφορέας + το ΕΝΑ συμβόλαιο απάντησης (`InvoiceCreatedResponse`).
      const editInvoiceId = editMode && initialData ? initialData.invoiceId : null;
      onSuccess(await submitInvoice(body, editInvoiceId, { policy: tPolicy, accounting: t }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setSubmitting(false);
    }
  }, [user, form, totals, t, tPolicy, onSuccess, editMode, initialData, companyProfile]);

  return (
    <form id={formId} className="space-y-6"
      onKeyDown={submitOnlyExplicitly}
      onSubmit={(event) => { event.preventDefault(); void handleSubmit(); }}
    >
      {/* Invoice Type & Series */}
      <Card>
        <CardHeader>
          <CardTitle>{t('invoices.type')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <fieldset>
              <Label htmlFor={INVOICE_FORM_FIELD_IDS.type}>{t('invoices.type')}</Label>
              <Select
                value={form.type}
                onValueChange={(v) => updateField('type', v as InvoiceType)}
              >
                <SelectTrigger id={INVOICE_FORM_FIELD_IDS.type}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INVOICE_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>{t(`invoices.types.${type}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </fieldset>

            <fieldset>
              <Label htmlFor="series">{t('invoices.series')}</Label>
              <Input
                id="series"
                value={form.series}
                onChange={(e) => updateField('series', e.target.value)}
                maxLength={5}
              />
            </fieldset>

            <fieldset>
              <Label htmlFor="issueDate">{t('invoices.issueDate')}</Label>
              <Input
                id="issueDate"
                type="date"
                value={form.issueDate}
                onChange={(e) => updateField('issueDate', e.target.value)}
              />
            </fieldset>

            <IssuerKadSelect
              identity={companyIdentity}
              value={form.issuerKadCode}
              onChange={(code) => updateField('issuerKadCode', code)}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
            <fieldset>
              <Label htmlFor="dueDate">{t('invoices.dueDate')}</Label>
              <Input
                id="dueDate"
                type="date"
                value={form.dueDate}
                onChange={(e) => updateField('dueDate', e.target.value)}
              />
            </fieldset>

            <fieldset>
              <Label htmlFor={INVOICE_FORM_FIELD_IDS.paymentMethod}>{t('invoices.paymentMethod')}</Label>
              <PaymentMethodSelector
                id={INVOICE_FORM_FIELD_IDS.paymentMethod}
                value={form.paymentMethod}
                onValueChange={(v) => updateField('paymentMethod', v)}
              />
            </fieldset>
          </div>
        </CardContent>
      </Card>

      {/* Customer */}
      <Card>
        <CardHeader>
          <CardTitle>{t('invoices.customer')}</CardTitle>
        </CardHeader>
        <CardContent>
          <CustomerSelector
            customer={form.customer}
            onCustomerChange={handleCustomerChange}
          />
          <CustomerVatSuggestionNotice controls={customerVat} issueDate={form.issueDate} />
        </CardContent>
      </Card>

      {/* Line Items */}
      <Card>
        <CardHeader>
          <CardTitle>{t('forms.addLineItem')}</CardTitle>
        </CardHeader>
        <CardContent>
          <LineItemsEditor
            lineItems={form.lineItems}
            onLineItemsChange={handleLineItemsChange}
            presets={presets}
            issueDate={form.issueDate}
            lineVatDefault={lineVatDefault}
            fieldIdPrefix={formId}
            findings={findings}
          />
        </CardContent>
      </Card>

      {/* Preview & Totals */}
      <InvoicePreview totals={totals} />

      {/* Withholding Tax — ADR-ACC-020 */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-6">
            <div className="w-52">
              <Label htmlFor={INVOICE_FORM_FIELD_IDS.withholdingRate}>{t('accounting:withholdingRate')}</Label>
              <Select
                value={String(form.withholdingRate)}
                onValueChange={(v) =>
                  updateField('withholdingRate', parseInt(v, 10) as WithholdingRateOption)
                }
              >
                <SelectTrigger id={INVOICE_FORM_FIELD_IDS.withholdingRate} className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WITHHOLDING_RATE_OPTIONS.map((rate) => (
                    <SelectItem key={rate} value={String(rate)}>
                      {rate === 0 ? 'Χωρίς παρακράτηση' : `${rate}%`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {form.withholdingRate > 0 && (
              <div className="text-sm text-foreground mt-5">
                Ποσό παρακράτησης:{' '}
                <strong className="text-primary">
                  {(
                    Math.round(totals.totalNetAmount * (form.withholdingRate / 100) * 100) / 100
                  ).toLocaleString('el-GR', { style: 'currency', currency: 'EUR' })}
                </strong>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Notes */}
      <Card>
        <CardContent className="pt-6">
          <Label htmlFor="notes">{t('forms.notes')}</Label>
          <Textarea
            id="notes"
            value={form.notes}
            onChange={(e) => updateField('notes', e.target.value)}
            rows={3}
            className="mt-1"
          />
        </CardContent>
      </Card>

      <InvoiceReviewSummary findings={findings} fieldIdPrefix={formId} />

      <FormActions
        formId={formId}
        submitLabel={editMode ? t('invoices.updateInvoice') : t('forms.create')}
        cancelLabel={t('forms.cancel')}
        onCancel={onCancel}
        submitting={submitting}
        error={error}
      />
    </form>
  );
}
