'use client';

// 🏢 ENTERPRISE ROUTE PRELOADING UTILITIES
// Database-driven route configuration με fallback support

import {
  PreloadableRoute,
  UserRole,
  routeConfigService,
  CRITICAL_ROUTES,
  ADMIN_ROUTES,
  IDLE_ROUTES
} from '@/services/routes/EnterpriseRouteConfigService';

import { createModuleLogger } from '@/lib/telemetry';
const logger = createModuleLogger('RoutePreload');

// Re-export types for backward compatibility
export type { PreloadableRoute, UserRole };

/**
 * 🔑 ADR-280 §11.8 Β4.3 — **ΤΑΥΤΟΤΗΤΑ, ΟΧΙ ΔΕΥΤΕΡΟ ΑΝΤΙΓΡΑΦΟ ΤΟΥ SPECIFIER.** Κάθε γραμμή καλεί το `preload()` της
 * εγγραφής του **μητρώου του τομέα** της: ο ΙΔΙΟΣ φορτωτής με το mount (κώδικας + κείμενα), όπως το React Router
 * `route.lazy` / Remix `prefetch="intent"` / Closure `prefetchModule`. Ποτέ `import()` του στόχου εδώ (κανόνας Ρ).
 *
 * 🔴 **ADR-954 — ΜΟΝΟ ΣΤΗΝ ΠΑΡΑΓΩΓΗ, ΚΑΙ Η ΣΥΝΘΗΚΗ ΓΡΑΦΕΤΑΙ ΚΥΡΙΟΛΕΚΤΙΚΑ.** Αυτό το αρχείο είναι στο κέλυφος
 * (`(app)/layout.tsx` → `useRoutePrefetch`, sidebar)· ο dev bundler μεταγλωττίζει **κάθε** προσβάσιμο `import()`
 * όταν μεταγλωττίζει τη σελίδα (γι' αυτό η Next 16.4 πρόσθεσε το `turbopackLazyDynamicImports`). Με τις ακμές εδώ,
 * **κάθε** σελίδα του `(app)` μεταγλώττιζε και τον DXF viewer (~6.400 αρχεία) ⇒ ο dev server έπεφτε από μνήμη.
 * Ίδια πολιτική με το `<Link prefetch>` της Next: προφόρτωση **μόνο** σε παραγωγή.
 * ⚠️ **ΜΗΝ** βγάλεις τη συνθήκη σε μεταβλητή ή βοηθητική συνάρτηση: ο bundler κόβει τον νεκρό κλάδο (και τις ακμές
 * `import()` του) **μόνο** όταν βλέπει το `process.env.NODE_ENV === 'production'` αυτούσιο (webpack ConstPlugin).
 */
const ROUTE_PRELOADERS: Readonly<Record<PreloadableRoute, () => Promise<void>>> | null =
  process.env.NODE_ENV === 'production'
    ? {
        'crm-dashboard': () => import('@/components/crm/crm-routes').then(({ CrmRoutes }) => CrmRoutes.CRMDashboard.preload()),
        'buildings': () => import('@/components/building-management/building-routes').then(({ BuildingRoutes }) => BuildingRoutes.Buildings.preload()),
        'contacts': () => import('@/components/contacts/contact-routes').then(({ ContactRoutes }) => ContactRoutes.Contacts.preload()),
        'properties': () => import('@/components/properties/property-routes').then(({ PropertyRoutes }) => PropertyRoutes.Properties.preload()),
        'dxf-viewer': () => import('@/utils/routes/dxf-viewer-routes').then(({ DxfViewerRoutes }) => DxfViewerRoutes.DXFViewer.preload()),
        'obligations-new': () => import('@/components/obligations/obligation-routes').then(({ ObligationRoutes }) => ObligationRoutes.ObligationsNew.preload()),
        'obligations-edit': () => import('@/components/obligations/obligation-routes').then(({ ObligationRoutes }) => ObligationRoutes.ObligationsEdit.preload()),
      }
    : null;

/**
 * ADR-954 §6 — **προφόρτωση στην ΠΡΟΘΕΣΗ** (hover/focus στο sidebar) για τους προορισμούς των τομέων που δεν είναι
 * `PreloadableRoute` (εκείνες οδηγούνται από τη βάση, για προφόρτωση σε αδράνεια). Πρακτική Remix `prefetch="intent"` /
 * React Router `route.lazy`: ο κώδικας **και** τα κείμενα της σελίδας ξεκινούν όταν ο άνθρωπος δείχνει ότι θα πάει εκεί,
 * όχι όταν φορτώνει το κέλυφος. Το `<Link prefetch>` της Next δεν φτάνει το chunk του `next/dynamic` — αυτό εδώ ναι.
 *
 * 🔴 Ίδιοι κανόνες με το `ROUTE_PRELOADERS`: **μόνο** στην παραγωγή, η συνθήκη **κυριολεκτικά** (αλλιώς ο dev bundler
 * μεταγλωττίζει κάθε προορισμό μαζί με το κέλυφος — ADR-954 §5.2), και κάθε γραμμή περνά από το μητρώο του τομέα
 * (κανόνας Ρ). Κλειδί = το `href` του καταλόγου πλοήγησης (`src/config/office-navigation/*`), χωρίς πρόθεμα χώρου.
 */
const INTENT_PRELOADERS: Readonly<Record<string, () => Promise<void>>> | null =
  process.env.NODE_ENV === 'production'
    ? {
        '/projects': () => import('@/components/projects/project-routes').then(({ ProjectRoutes }) => ProjectRoutes.Projects.preload()),
        '/files': () => import('@/components/file-manager/file-manager-routes').then(({ FileManagerRoutes }) => FileManagerRoutes.FileManager.preload()),
        '/procurement': () => import('@/components/procurement/procurement-routes').then(({ ProcurementRoutes }) => ProcurementRoutes.Procurement.preload()),
        '/spaces': () => import('@/components/spaces/space-routes').then(({ SpaceRoutes }) => SpaceRoutes.SpacesHub.preload()),
        '/spaces/common': () => import('@/components/spaces/space-routes').then(({ SpaceRoutes }) => SpaceRoutes.SpacesCommon.preload()),
        '/spaces/parking': () => import('@/components/spaces/space-routes').then(({ SpaceRoutes }) => SpaceRoutes.SpacesParking.preload()),
        '/spaces/storage': () => import('@/components/spaces/space-routes').then(({ SpaceRoutes }) => SpaceRoutes.SpacesStorage.preload()),
        '/sales': () => import('@/components/sales/sales-routes').then(({ SalesRoutes }) => SalesRoutes.SalesHub.preload()),
        '/sales/available-properties': () => import('@/components/sales/sales-routes').then(({ SalesRoutes }) => SalesRoutes.SalesAvailableProperties.preload()),
        '/sales/available-storage': () => import('@/components/sales/sales-routes').then(({ SalesRoutes }) => SalesRoutes.SalesAvailableStorage.preload()),
        '/sales/available-parking': () => import('@/components/sales/sales-routes').then(({ SalesRoutes }) => SalesRoutes.SalesAvailableParking.preload()),
        '/sales/sold': () => import('@/components/sales/sales-routes').then(({ SalesRoutes }) => SalesRoutes.SalesSold.preload()),
        '/sales/financial-intelligence': () => import('@/components/sales/sales-routes').then(({ SalesRoutes }) => SalesRoutes.FinancialIntelligence.preload()),
        '/reports': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsExecutive.preload()),
        '/reports/financial': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsFinancial.preload()),
        '/reports/projects': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsProjects.preload()),
        '/reports/sales': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsSales.preload()),
        '/reports/contacts': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsContacts.preload()),
        '/reports/crm': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsCrm.preload()),
        '/reports/spaces': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsSpaces.preload()),
        '/reports/construction': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsConstruction.preload()),
        '/reports/compliance': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsCompliance.preload()),
        '/reports/export': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsExport.preload()),
        '/reports/cash-flow': () => import('@/components/reports/report-routes').then(({ ReportRoutes }) => ReportRoutes.ReportsCashFlow.preload()),
        '/accounting': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingDashboard.preload()),
        '/accounting/invoices': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingInvoices.preload()),
        '/accounting/journal': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingJournal.preload()),
        '/accounting/vat': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingVAT.preload()),
        '/accounting/bank': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingBank.preload()),
        '/accounting/reconciliation': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingReconciliation.preload()),
        '/accounting/efka': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingEFKA.preload()),
        '/accounting/assets': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingAssets.preload()),
        '/accounting/documents': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingDocuments.preload()),
        '/accounting/apy-certificates': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingAPYCertificates.preload()),
        '/accounting/reports': () => import('@/subapps/accounting/accounting-routes').then(({ AccountingRoutes }) => AccountingRoutes.AccountingReports.preload()),
        '/settings/company': () => import('@/components/settings/settings-routes').then(({ SettingsRoutes }) => SettingsRoutes.CompanySettings.preload()),
        '/settings/shortcuts': () => import('@/components/settings/settings-routes').then(({ SettingsRoutes }) => SettingsRoutes.SettingsShortcuts.preload()),
        '/admin/setup': () => import('@/components/admin/admin-routes').then(({ AdminRoutes }) => AdminRoutes.AdminSetup.preload()),
        '/admin/backup': () => import('@/components/admin/admin-routes').then(({ AdminRoutes }) => AdminRoutes.AdminBackup.preload()),
      }
    : null;

// ============================================================================
// 🏢 ENTERPRISE: HREF TO PRELOADABLE ROUTE MAPPING
// ============================================================================
// Pattern: SAP Fiori, Salesforce Lightning - Centralized route mapping
// Single source of truth for href → PreloadableRoute conversion
// ============================================================================

/**
 * 🏢 ENTERPRISE: Mapping από navigation hrefs → PreloadableRoute types
 * Used by sidebar hover prefetching για type-safe route preloading
 */
const HREF_TO_PRELOADABLE_ROUTE: Record<string, PreloadableRoute> = {
  // Critical routes
  '/buildings': 'buildings',
  '/contacts': 'contacts',
  '/properties': 'properties',

  // CRM routes
  '/crm/dashboard': 'crm-dashboard',
  '/crm': 'crm-dashboard', // Parent route also preloads dashboard

  // Tools routes
  '/dxf/viewer': 'dxf-viewer',

  // Form routes
  '/obligations': 'obligations-new',
  '/obligations/new': 'obligations-new',
  '/obligations/edit': 'obligations-edit',
};

/**
 * 🏢 ENTERPRISE: Get PreloadableRoute from navigation href
 * Returns undefined if href doesn't have a preloadable route
 *
 * @param href - Navigation href (e.g., '/buildings', '/crm/dashboard')
 * @returns PreloadableRoute or undefined
 *
 * @example
 * const route = getPreloadableRouteFromHref('/buildings'); // 'buildings'
 * const route = getPreloadableRouteFromHref('/settings');  // undefined
 */
export function getPreloadableRouteFromHref(href: string): PreloadableRoute | undefined {
  return HREF_TO_PRELOADABLE_ROUTE[href];
}

// Preload a specific route
export async function preloadRoute(route: PreloadableRoute): Promise<void> {
  try {
    const preload = ROUTE_PRELOADERS?.[route];
    if (preload) {
      await preload();
      logger.debug(`Preloaded route: ${route}`);
    }
  } catch (error) {
    logger.warn(`Failed to preload route ${route}`, { error });
  }
}

// Preload multiple routes
export async function preloadRoutes(routes: PreloadableRoute[]): Promise<void> {
  const preloadPromises = routes.map(route => preloadRoute(route));
  await Promise.allSettled(preloadPromises);
}

// 🏢 ENTERPRISE: Database-driven route preloading based on user context/role
export function preloadUserRoutes(userRole?: UserRole, tenantId?: string): void {
  // Use requestIdleCallback for non-blocking preloading
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(async () => {
      try {
        // Load routes από Firebase/Database based on user role
        const routes = await routeConfigService.getRoutesForRole(
          userRole || 'user',
          tenantId
        );

        await preloadRoutes(routes);

      } catch (error) {
        logger.warn('[RoutePreload] Database route loading failed, using fallback', { error });

        // Fallback to hardcoded routes if database fails
        const commonRoutes: PreloadableRoute[] = CRITICAL_ROUTES;

        if (userRole === 'admin') {
          await preloadRoutes([...commonRoutes, ...ADMIN_ROUTES]);
        } else if (userRole === 'agent') {
          await preloadRoutes([...commonRoutes, 'crm-dashboard']);
        } else {
          await preloadRoutes(commonRoutes);
        }
      }
    });
  } else {
    // Fallback for browsers without requestIdleCallback
    setTimeout(async () => {
      try {
        const routes = await routeConfigService.getRoutesForRole(userRole || 'user', tenantId);
        await preloadRoutes(routes.slice(0, 2)); // Limit για fallback
      } catch (error) {
        // Ultimate fallback
        const basicRoutes: PreloadableRoute[] = CRITICAL_ROUTES.slice(0, 2);
        await preloadRoutes(basicRoutes);
      }
    }, 2000);
  }
}

// Preload on link hover (for navigation optimization)
export function preloadOnHover(route: PreloadableRoute) {
  return {
    onMouseEnter: () => preloadRoute(route),
    onFocus: () => preloadRoute(route),
  };
}

/**
 * ADR-954 §6 — οι χειριστές πρόθεσης ενός συνδέσμου πλοήγησης: η ταυτότητα `PreloadableRoute` αν υπάρχει, αλλιώς ο
 * πίνακας πρόθεσης του τομέα. Κενό όταν ο προορισμός δεν προφορτώνεται (ή εκτός παραγωγής). Η προφόρτωση είναι
 * βέλτιστης προσπάθειας: αποτυχία εδώ μόνο καταγράφεται — το mount ξαναζητά και δείχνει το σφάλμα εκεί.
 */
export function intentPreloadHandlers(href: string) {
  const route = getPreloadableRouteFromHref(href);
  if (route) return preloadOnHover(route);
  const preload = INTENT_PRELOADERS?.[href];
  if (!preload) return {};
  const run = () => {
    preload().catch((error: unknown) => logger.warn(`Failed to preload ${href}`, { error }));
  };
  return { onMouseEnter: run, onFocus: run };
}

// ============================================================================
// 🏢 ENTERPRISE ROUTE CONFIGURATION
// ============================================================================

/**
 * ✅ These constants are now loaded from Firebase/Database!
 *
 * Configuration υπάρχει στο: COLLECTIONS.CONFIG
 * Management μέσω: EnterpriseRouteConfigService
 * Fallback: FALLBACK_ROUTE_CONFIG
 *
 * Features:
 * - Multi-tenant support
 * - Role-based access
 * - Environment-specific routes
 * - Performance optimization
 * - Real-time configuration updates
 */

// Re-exported from EnterpriseRouteConfigService (με fallback values)
export { CRITICAL_ROUTES, ADMIN_ROUTES, IDLE_ROUTES };

// ============================================================================
// 🔧 ENTERPRISE UTILITIES
// ============================================================================



