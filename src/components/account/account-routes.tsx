'use client';

/**
 * Μητρώο τεμπέλικων διαδρομών του τομέα «λογαριασμός χρήστη» — ADR-954.
 *
 * Ο τομέας **κατέχει** τις σελίδες του (feature module, όπως το `loadChildren` του Angular / τα module
 * bundles του Odoo): η σελίδα εισάγει **μόνο** αυτό το αρχείο, άρα η μεταγλώττισή της δεν φτάνει σε
 * άλλον τομέα. Ένα κοινό μητρώο όλων των σελίδων έκανε κάθε σελίδα να μεταγλωττίζει **όλες** τις άλλες
 * (ADR-954 §1) — ⚠️ ΜΗΝ το ξαναφτιάξεις ενώνοντας μητρώα.
 *
 * ⚠️ Επίπεδο 2 (CHECK 3.80): εισάγει **μόνο** το factory. Το αρχείο είναι στο `lazyRouteRegistries`
 * (`scripts/lib/i18n-shell-slice/config.js`), ώστε το chunk να περιμένει τα κείμενά του (ADR-280 §11.8).
 *
 * @module components/account/account-routes
 * @enterprise ADR-954 · ADR-294 · ADR-280 §11.8
 */

import { defineLazyRoutes } from '@/utils/lazyRouteFactory';

export const AccountRoutes = defineLazyRoutes({
  AccountProfile: {
    load: () => import('@/components/account/pages/ProfilePageContent').then(mod => ({ default: mod.ProfilePageContent })),
    loadingType: 'form', ssr: false,
  },

  AccountPreferences: {
    load: () => import('@/components/account/pages/PreferencesPageContent').then(mod => ({ default: mod.PreferencesPageContent })),
    loadingType: 'form', ssr: false,
  },

  AccountPrivacy: {
    load: () => import('@/components/account/pages/PrivacyPageContent').then(mod => ({ default: mod.PrivacyPageContent })),
    loadingType: 'list', ssr: false,
  },

  AccountSecurity: {
    load: () => import('@/components/account/pages/SecurityPageContent').then(mod => ({ default: mod.SecurityPageContent })),
    loadingType: 'form', ssr: false,
  },

  AccountNotifications: {
    load: () => import('@/components/account/pages/NotificationsPageContent').then(mod => ({ default: mod.NotificationsPageContent })),
    loadingType: 'list', ssr: false,
  },
});
