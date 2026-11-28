'use client';

/**
 * Μητρώο τεμπέλικων διαδρομών του τομέα «πωλήσεις» — ADR-954.
 *
 * Ο τομέας **κατέχει** τις σελίδες του (feature module, όπως το `loadChildren` του Angular / τα module
 * bundles του Odoo): η σελίδα εισάγει **μόνο** αυτό το αρχείο, άρα η μεταγλώττισή της δεν φτάνει σε
 * άλλον τομέα. Ένα κοινό μητρώο όλων των σελίδων έκανε κάθε σελίδα να μεταγλωττίζει **όλες** τις άλλες
 * (ADR-954 §1) — ⚠️ ΜΗΝ το ξαναφτιάξεις ενώνοντας μητρώα.
 *
 * ⚠️ Επίπεδο 2 (CHECK 3.80): εισάγει **μόνο** το factory. Το αρχείο είναι στο `lazyRouteRegistries`
 * (`scripts/lib/i18n-shell-slice/config.js`), ώστε το chunk να περιμένει τα κείμενά του (ADR-280 §11.8).
 *
 * @module components/sales/sales-routes
 * @enterprise ADR-954 · ADR-294 · ADR-280 §11.8
 */

import { defineLazyRoutes } from '@/utils/lazyRouteFactory';

export const SalesRoutes = defineLazyRoutes({
  FinancialIntelligence: {
    load: () => import('@/components/sales/financial-intelligence/FinancialIntelligencePageContent').then(mod => ({ default: mod.FinancialIntelligencePageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  SalesHub: {
    load: () => import('@/components/sales/pages/SalesHubPageContent').then(mod => ({ default: mod.SalesHubPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  SalesAvailableProperties: {
    load: () => import('@/components/sales/pages/SalesAvailablePropertiesPageContent').then(mod => ({ default: mod.SalesAvailablePropertiesPageContent })),
    loadingType: 'list', ssr: false,
  },

  SalesAvailableParking: {
    load: () => import('@/components/sales/pages/SalesAvailableParkingPageContent').then(mod => ({ default: mod.SalesAvailableParkingPageContent })),
    loadingType: 'list', ssr: false,
  },

  SalesAvailableStorage: {
    load: () => import('@/components/sales/pages/SalesAvailableStoragePageContent').then(mod => ({ default: mod.SalesAvailableStoragePageContent })),
    loadingType: 'list', ssr: false,
  },

  SalesSold: {
    load: () => import('@/components/sales/pages/SalesSoldPageContent').then(mod => ({ default: mod.SalesSoldPageContent })),
    loadingType: 'dashboard', ssr: false,
  },
});
