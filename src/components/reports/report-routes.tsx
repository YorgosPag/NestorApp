'use client';

/**
 * Μητρώο τεμπέλικων διαδρομών του τομέα «αναφορές» — ADR-954.
 *
 * Ο τομέας **κατέχει** τις σελίδες του (feature module, όπως το `loadChildren` του Angular / τα module
 * bundles του Odoo): η σελίδα εισάγει **μόνο** αυτό το αρχείο, άρα η μεταγλώττισή της δεν φτάνει σε
 * άλλον τομέα. Ένα κοινό μητρώο όλων των σελίδων έκανε κάθε σελίδα να μεταγλωττίζει **όλες** τις άλλες
 * (ADR-954 §1) — ⚠️ ΜΗΝ το ξαναφτιάξεις ενώνοντας μητρώα.
 *
 * ⚠️ Επίπεδο 2 (CHECK 3.80): εισάγει **μόνο** το factory. Το αρχείο είναι στο `lazyRouteRegistries`
 * (`scripts/lib/i18n-shell-slice/config.js`), ώστε το chunk να περιμένει τα κείμενά του (ADR-280 §11.8).
 *
 * @module components/reports/report-routes
 * @enterprise ADR-954 · ADR-294 · ADR-280 §11.8
 */

import { defineLazyRoutes } from '@/utils/lazyRouteFactory';

export const ReportRoutes = defineLazyRoutes({
  ReportsExecutive: {
    load: () => import('@/components/reports/pages/ReportsExecutivePageContent').then(mod => ({ default: mod.ReportsExecutivePageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsFinancial: {
    load: () => import('@/components/reports/pages/ReportsFinancialPageContent').then(mod => ({ default: mod.ReportsFinancialPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsSales: {
    load: () => import('@/components/reports/pages/ReportsSalesPageContent').then(mod => ({ default: mod.ReportsSalesPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsConstruction: {
    load: () => import('@/components/reports/pages/ReportsConstructionPageContent').then(mod => ({ default: mod.ReportsConstructionPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsSpaces: {
    load: () => import('@/components/reports/pages/ReportsSpacesPageContent').then(mod => ({ default: mod.ReportsSpacesPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsContacts: {
    load: () => import('@/components/reports/pages/ReportsContactsPageContent').then(mod => ({ default: mod.ReportsContactsPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsCrm: {
    load: () => import('@/components/reports/pages/ReportsCrmPageContent').then(mod => ({ default: mod.ReportsCrmPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsCompliance: {
    load: () => import('@/components/reports/pages/ReportsCompliancePageContent').then(mod => ({ default: mod.ReportsCompliancePageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsProjects: {
    load: () => import('@/components/reports/pages/ReportsProjectsPageContent').then(mod => ({ default: mod.ReportsProjectsPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsExport: {
    load: () => import('@/components/reports/pages/ReportsExportPageContent').then(mod => ({ default: mod.ReportsExportPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  ReportsBuilder: {
    load: () => import('@/components/reports/pages/ReportsBuilderPageContent').then(mod => ({ default: mod.ReportsBuilderPageContent })),
    // ADR-884 §9.1 Α4 — ο builder καλεί το ωμό `react-i18next` hook, που ΔΕΝ φορτώνει namespace· ίδια αιτία με το cash-flow.
    // ADR-280 §11.8 — τα `report-builder*` τα περιμένει πλέον η γραμμή του χάρτη (`awaitedNamespaces`).
    loadingType: 'dashboard', ssr: false,
  },

  ReportsCashFlow: {
    load: () => import('@/components/reports/pages/ReportsCashFlowPageContent').then(mod => ({ default: mod.ReportsCashFlowPageContent })),
    // ADR-884 §9.1 Α4 — το `cash-flow` δεν είναι CRITICAL και η σελίδα καλεί το ωμό `react-i18next` hook, που ΔΕΝ
    // φορτώνει namespace: ζωγράφιζε ωμά κλειδιά (`kpi.currentBalance`) και αγγλικές ενσωματωμένες εφεδρείες.
    // ADR-280 §11.8 — το `cash-flow` το περιμένει πλέον η γραμμή του χάρτη (`awaitedNamespaces`).
    loadingType: 'dashboard', ssr: false,
  },
});
