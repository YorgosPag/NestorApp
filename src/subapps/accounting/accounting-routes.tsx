'use client';

/**
 * Μητρώο τεμπέλικων διαδρομών του τομέα «λογιστική» — ADR-954.
 *
 * Ο τομέας **κατέχει** τις σελίδες του (feature module, όπως το `loadChildren` του Angular / τα module
 * bundles του Odoo): η σελίδα εισάγει **μόνο** αυτό το αρχείο, άρα η μεταγλώττισή της δεν φτάνει σε
 * άλλον τομέα. Ένα κοινό μητρώο όλων των σελίδων έκανε κάθε σελίδα να μεταγλωττίζει **όλες** τις άλλες
 * (ADR-954 §1) — ⚠️ ΜΗΝ το ξαναφτιάξεις ενώνοντας μητρώα.
 *
 * ⚠️ Επίπεδο 2 (CHECK 3.80): εισάγει **μόνο** το factory. Το αρχείο είναι στο `lazyRouteRegistries`
 * (`scripts/lib/i18n-shell-slice/config.js`), ώστε το chunk να περιμένει τα κείμενά του (ADR-280 §11.8).
 *
 * @module subapps/accounting/accounting-routes
 * @enterprise ADR-954 · ADR-294 · ADR-280 §11.8
 */

import { defineLazyRoutes } from '@/utils/lazyRouteFactory';

export const AccountingRoutes = defineLazyRoutes({
  // 🏢 ENTERPRISE: Accounting Subapp (Phase 5A — Company Setup)
  AccountingSetup: {
    load: () => import('@/subapps/accounting/components/setup/SetupPageContent').then(mod => ({ default: mod.SetupPageContent })),
    loadingType: 'form', ssr: false,
  },

  // 🏢 ENTERPRISE: Accounting Subapp (Phase 4)
  AccountingDashboard: {
    load: () => import('@/subapps/accounting/components/dashboard/AccountingDashboard').then(mod => ({ default: mod.AccountingDashboard })),
    loadingType: 'dashboard', ssr: false,
  },

  AccountingInvoices: {
    load: () => import('@/subapps/accounting/components/invoices/InvoicesPageContent').then(mod => ({ default: mod.InvoicesPageContent })),
    loadingType: 'list', ssr: false,
  },

  AccountingNewInvoice: {
    load: () => import('@/subapps/accounting/components/invoices/NewInvoicePageContent').then(mod => ({ default: mod.NewInvoicePageContent })),
    loadingType: 'form', ssr: false,
  },

  AccountingEditInvoice: {
    load: () => import('@/subapps/accounting/components/invoices/EditInvoicePageContent').then(mod => ({ default: mod.EditInvoicePageContent })),
    loadingType: 'form', ssr: false,
  },

  AccountingJournal: {
    load: () => import('@/subapps/accounting/components/journal/JournalPageContent').then(mod => ({ default: mod.JournalPageContent })),
    loadingType: 'list', ssr: false,
  },

  AccountingVAT: {
    load: () => import('@/subapps/accounting/components/vat/VATPageContent').then(mod => ({ default: mod.VATPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  AccountingBank: {
    load: () => import('@/subapps/accounting/components/bank/BankPageContent').then(mod => ({ default: mod.BankPageContent })),
    loadingType: 'list', ssr: false,
  },

  AccountingReconciliation: {
    load: () => import('@/subapps/accounting/components/reconciliation/ReconciliationPageContent').then(mod => ({ default: mod.ReconciliationPageContent })),
    loadingType: 'list', ssr: false,
  },

  AccountingEFKA: {
    load: () => import('@/subapps/accounting/components/efka/EFKAPageContent').then(mod => ({ default: mod.EFKAPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  AccountingAssets: {
    load: () => import('@/subapps/accounting/components/assets/AssetsPageContent').then(mod => ({ default: mod.AssetsPageContent })),
    loadingType: 'list', ssr: false,
  },

  AccountingReports: {
    load: () => import('@/subapps/accounting/components/reports/ReportsPageContent').then(mod => ({ default: mod.ReportsPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  AccountingReportDetail: {
    load: () => import('@/subapps/accounting/components/reports/ReportDetailView').then(mod => ({ default: mod.ReportDetailView })),
    loadingType: 'dashboard', ssr: false,
  },

  // 🏢 ENTERPRISE: Accounting Subapp (Phase 5B — AI Document Processing)
  AccountingDocuments: {
    load: () => import('@/subapps/accounting/components/documents/DocumentsPageContent').then(mod => ({ default: mod.DocumentsPageContent })),
    loadingType: 'list', ssr: false,
  },

  // 🏢 ENTERPRISE: Accounting Subapp (ADR-ACC-020 — APY Certificates)
  AccountingAPYCertificates: {
    load: () => import('@/subapps/accounting/components/apy-certificates/APYCertificatesPageContent').then(mod => ({ default: mod.APYCertificatesPageContent })),
    loadingType: 'list', ssr: false,
  },
});
