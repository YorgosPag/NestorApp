'use client';

/**
 * Μητρώο τεμπέλικων διαδρομών του τομέα «δημόσιοι σύνδεσμοι κοινοποίησης» — ADR-954.
 *
 * Ο τομέας **κατέχει** τις σελίδες του (feature module, όπως το `loadChildren` του Angular / τα module
 * bundles του Odoo): η σελίδα εισάγει **μόνο** αυτό το αρχείο, άρα η μεταγλώττισή της δεν φτάνει σε
 * άλλον τομέα. Ένα κοινό μητρώο όλων των σελίδων έκανε κάθε σελίδα να μεταγλωττίζει **όλες** τις άλλες
 * (ADR-954 §1) — ⚠️ ΜΗΝ το ξαναφτιάξεις ενώνοντας μητρώα.
 *
 * ⚠️ Επίπεδο 2 (CHECK 3.80): εισάγει **μόνο** το factory. Το αρχείο είναι στο `lazyRouteRegistries`
 * (`scripts/lib/i18n-shell-slice/config.js`), ώστε το chunk να περιμένει τα κείμενά του (ADR-280 §11.8).
 *
 * @module components/shared/pages/shared-link-routes
 * @enterprise ADR-954 · ADR-294 · ADR-280 §11.8
 */

import { defineLazyRoutes } from '@/utils/lazyRouteFactory';

export const SharedLinkRoutes = defineLazyRoutes({
  PublicPO: {
    load: () => import('@/components/shared/pages/PublicPOPageContent').then(mod => ({ default: mod.PublicPOPageContent })),
    loadingType: 'spinner', ssr: false,
  },

  SharedFile: {
    load: () => import('@/components/shared/pages/SharedFilePageContent').then(mod => ({ default: mod.SharedFilePageContent })),
    // ADR-884 §9.1 Α4 — η περιήγηση (`spatial_tour`) δεν ζωγραφίζει πριν φτάσει το namespace της·
    // ADR-280 §11.8 — το περιμένει πλέον η γραμμή του χάρτη (`awaitedNamespaces`).
    loadingType: 'spinner', ssr: false,
  },

  PhotoShare: {
    load: () => import('@/components/shared/pages/PhotoSharePageContent').then(mod => ({ default: mod.PhotoSharePageContent })),
    loadingType: 'spinner', ssr: false,
  },
});
