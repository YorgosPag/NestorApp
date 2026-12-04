'use client';

/**
 * Μητρώο τεμπέλικων διαδρομών του τομέα «διαχείριση (εργαλεία παρόχου)» — ADR-954.
 *
 * Ο τομέας **κατέχει** τις σελίδες του (feature module, όπως το `loadChildren` του Angular / τα module
 * bundles του Odoo): η σελίδα εισάγει **μόνο** αυτό το αρχείο, άρα η μεταγλώττισή της δεν φτάνει σε
 * άλλον τομέα. Ένα κοινό μητρώο όλων των σελίδων έκανε κάθε σελίδα να μεταγλωττίζει **όλες** τις άλλες
 * (ADR-954 §1) — ⚠️ ΜΗΝ το ξαναφτιάξεις ενώνοντας μητρώα.
 *
 * ⚠️ Επίπεδο 2 (CHECK 3.80): εισάγει **μόνο** το factory. Το αρχείο είναι στο `lazyRouteRegistries`
 * (`scripts/lib/i18n-shell-slice/config.js`), ώστε το chunk να περιμένει τα κείμενά του (ADR-280 §11.8).
 *
 * @module components/admin/admin-routes
 * @enterprise ADR-954 · ADR-294 · ADR-280 §11.8
 */

import { defineLazyRoutes } from '@/utils/lazyRouteFactory';

export const AdminRoutes = defineLazyRoutes({
  AdminRoleManagement: {
    load: () => import('@/components/admin/pages/RoleManagementPageContent').then(mod => ({ default: mod.RoleManagementPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  AdminSetup: {
    load: () => import('@/components/admin/pages/AdminSetupPageContent').then(mod => ({ default: mod.AdminSetupPageContent })),
    loadingType: 'form', ssr: false,
  },

  AdminPropertyStatusDemo: {
    load: () => import('@/components/admin/pages/PropertyStatusDemoPageContent').then(mod => ({ default: mod.PropertyStatusDemoPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  AdminClaimsRepair: {
    load: () => import('@/components/admin/pages/ClaimsRepairPageContent').then(mod => ({ default: mod.ClaimsRepairPageContent })),
    loadingType: 'form', ssr: false,
  },

  AdminSearchBackfill: {
    load: () => import('@/components/admin/pages/SearchBackfillPageContent').then(mod => ({ default: mod.SearchBackfillPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  // ADR-881 — εικόνες ήρωα των δημόσιων σελίδων (εργαλείο παρόχου).
  AdminLandingHeroes: {
    load: () => import('@/components/admin/pages/LandingHeroesPageContent').then(mod => ({ default: mod.LandingHeroesPageContent })),
    loadingType: 'form', ssr: false,
  },

  // ADR-957 — ο player του χρονολογίου βίντεο (εργαλείο παρόχου, μέχρι το στούντιο του ADR-956).
  AdminVideoPreview: {
    load: () => import('@/components/admin/pages/VideoPreviewPageContent').then(mod => ({ default: mod.VideoPreviewPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  // ADR-900 §3.8 — η ουρά ελέγχου επαληθεύσεων κατοχής (εργαλείο παρόχου, μόνο super_admin).
  // Οι καρτέλες βάφονται από το `property-market` στο πρώτο καρέ: μετρημένο ζωντανά 2026-10-05, ωμά κλειδιά
  // 560ms → 2.586ms. Το `admin` ταξιδεύει ολόκληρο στο κέλυφος — δεν δηλώνεται.
  // ADR-280 §11.8 — το `property-market` το περιμένει πλέον η γραμμή του χάρτη (`awaitedNamespaces`).
  AdminOwnershipVerifications: {
    load: () => import('@/components/admin/pages/OwnershipVerificationsPageContent').then(mod => ({ default: mod.OwnershipVerificationsPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  // ADR-923 §5.13 Ε1α — η ουρά ελέγχου προμηθευτών (εργαλείο παρόχου, μόνο super_admin).
  AdminSupplierVerifications: {
    load: () => import('@/components/admin/pages/SupplierVerificationsPageContent').then(mod => ({ default: mod.SupplierVerificationsPageContent })),
    loadingType: 'dashboard', ssr: false,
  },

  AdminBackup: {
    load: () => import('@/components/admin/pages/BackupPageContent').then(mod => ({ default: mod.BackupPageContent })),
    loadingType: 'dashboard', ssr: false,
  },
});
