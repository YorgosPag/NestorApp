/**
 * 🏗️ PROJECT CUSTOMERS ENDPOINT
 *
 * Returns customers who have purchased units in a specific project.
 * Multi-level query: Project → Buildings → Units → Contacts
 *
 * @module api/projects/[projectId]/customers
 * @version 2.0.0
 * @updated 2026-01-15 - AUTHZ PHASE 2: Added RBAC protection
 *
 * 🔒 SECURITY:
 * - Permission: projects:projects:view
 * - Tenant isolation: Verifies project ownership before querying
 * - Multi-level tenant checks: Buildings, Units, Contacts
 *
 * @rateLimit STANDARD (60 req/min) - Customer list με multi-collection queries
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { withAuth, logAuditEvent, requireProjectInTenant, TenantIsolationError } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { resolveSuperAdminProjectScope } from '@/lib/auth/super-admin-scope';
import { projectScopedChildren } from '../../_shared/project-scoped-children';
import { isPayloadOwnedByCompany } from '@/lib/auth/tenant-ownership';
import { getContactDisplayName, getPrimaryPhone, getPrimaryEmail } from '@/types/contacts';
import type { Contact } from '@/types/contacts';
import { COLLECTIONS, FIRESTORE_LIMITS } from '@/config/firestore-collections';
import { FIELDS } from '@/config/firestore-field-constants';
import { withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { createModuleLogger } from '@/lib/telemetry';
import { normalizeProjectIdForQuery } from '@/utils/firestore-helpers';
import { getErrorMessage } from '@/lib/error-utils';
import { nowISO } from '@/lib/date-local';
import { countSoldPropertiesPerBuyer } from '@/lib/ownership/owner-utils';

const logger = createModuleLogger('ProjectCustomersRoute');

export const GET = withStandardRateLimit(async function GET(
  request: NextRequest,
  segmentData?: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await segmentData!.params;

  const handler = withAuth(
    async (_req: NextRequest, ctx: AuthContext, _cache: PermissionCache) => {
      try {
        if (!getAdminFirestore()) {
          return NextResponse.json({
            success: false,
            error: 'Database connection not available',
            customers: [],
            projectId,
            summary: { customersCount: 0, soldPropertiesCount: 0 }
          }, { status: 503 });
        }

        // ============================================================================
        // STEP 1: VERIFY PROJECT OWNERSHIP (Centralized Tenant Isolation)
        // ============================================================================

        try {
          await requireProjectInTenant({
            ctx,
            projectId,
            path: `/api/projects/${projectId}/customers`
          });
        } catch (error) {
          // Enterprise: Typed error with explicit status (NO string parsing)
          if (error instanceof TenantIsolationError) {
            return NextResponse.json({
              success: false,
              error: error.message,
              customers: [],
              projectId,
              summary: { customersCount: 0, soldPropertiesCount: 0 }
            }, { status: error.status });
          }
          throw error; // Re-throw unexpected errors
        }

        // ============================================================================
        // STEP 2: GET BUILDINGS FOR THIS PROJECT (Admin SDK + Tenant Filter)
        // 🔒 ADR-702 §10.6 — η εμβέλεια από το SSoT του ADR-356, όχι από `isRoleBypass`: ο super_admin
        //    μέσα σε `/o/<εταιρεία>` φιλτράρει εκείνη· χωρίς χώρο καμία εταιρεία, αλλά πάντα ΕΝΑ έργο.
        // ============================================================================

        const projectScope = resolveSuperAdminProjectScope(ctx);
        const { filterCompanyId } = projectScope;
        logger.info('Fetching buildings for project', { scope: projectScope.mode });

        // 🏢 ADR-209: Single query with normalized projectId (handles string/number mismatch)
        const buildingsSnapshot = await projectScopedChildren(
          COLLECTIONS.BUILDINGS, FIELDS.PROJECT_ID, normalizeProjectIdForQuery(projectId), projectScope,
        ).get();

        if (buildingsSnapshot.docs.length === 0) {
          logger.info('No buildings found for project');
          return NextResponse.json({
            success: true,
            customers: [],
            projectId,
            summary: { customersCount: 0, soldPropertiesCount: 0 },
            message: 'No buildings found for this project'
          }, { status: 200 });
        }

        logger.info('Found buildings', { count: buildingsSnapshot.docs.length });

        // ============================================================================
        // STEP 3: GET ALL UNITS FROM ALL BUILDINGS (Admin SDK + Tenant Filter)
        // ============================================================================

        const buildingIds = buildingsSnapshot.docs.map(doc => doc.id);
        const allProperties: Record<string, unknown>[] = [];

        for (const buildingId of buildingIds) {
          const propertiesSnapshot = await projectScopedChildren(
            COLLECTIONS.PROPERTIES, FIELDS.BUILDING_ID, buildingId, projectScope,
          ).get();

          allProperties.push(...propertiesSnapshot.docs.map(propertyDoc => propertyDoc.data()));
        }

        logger.info('Total properties found', { count: allProperties.length });

        // ============================================================================
        // STEP 4+5: SOLD PROPERTIES → BUYERS (ADR-244 SSoT: commercial.owners, legacy soldTo fallback)
        // ============================================================================

        const { soldPropertiesCount, propertiesPerBuyer: customerPropertyCount } =
          countSoldPropertiesPerBuyer(allProperties);
        logger.info('Sold properties', { count: soldPropertiesCount });

        if (soldPropertiesCount === 0) {
          logger.info('No sold properties found');
          return NextResponse.json({
            success: true,
            customers: [],
            projectId,
            summary: { customersCount: 0, soldPropertiesCount: 0 },
            message: 'No sold properties found for this project'
          }, { status: 200 });
        }

        const customerIds = Object.keys(customerPropertyCount);
        logger.info('Unique customers', { count: customerIds.length });

        if (customerIds.length === 0) {
          return NextResponse.json({
            success: true,
            customers: [],
            projectId,
            summary: { customersCount: 0, soldPropertiesCount: 0 },
            message: 'No customer IDs found in sold properties'
          }, { status: 200 });
        }

        // ============================================================================
        // STEP 6: GET CONTACT DETAILS (Admin SDK + Tenant Filter)
        // ============================================================================

        logger.info('Fetching contact details');

        // Use centralized Firestore IN limit constant
        const limitedCustomerIds = customerIds.slice(0, FIRESTORE_LIMITS.IN_QUERY_MAX_ITEMS);

        const contactsSnapshot = await getAdminFirestore()
          .collection(COLLECTIONS.CONTACTS)
          .where('__name__', 'in', limitedCustomerIds)
          .get();

        // Filter contacts to ensure tenant isolation (extra safety) — ίδια εμβέλεια με τα ερωτήματα πάνω:
        // καμία μόνο για super_admin χωρίς χώρο (ADR-702 §10.6).
        const tenantContacts = filterCompanyId
          // ADR-742 §4 — σκέτο `===`: επαφή με κενό `companyId` και καλών με
          // χαλασμένο token «ταίριαζαν». Φίλτρο λίστας, άρα **σιωπηλό** (§7ter.1).
          ? contactsSnapshot.docs.filter(doc => isPayloadOwnedByCompany(doc.data(), filterCompanyId))
          : contactsSnapshot.docs;

        logger.info('Contacts found', { count: tenantContacts.length });

        if (tenantContacts.length < contactsSnapshot.docs.length) {
          logger.warn('Filtered out cross-tenant contacts', { filteredCount: contactsSnapshot.docs.length - tenantContacts.length });
        }

        // ============================================================================
        // STEP 7: BUILD CUSTOMERS ARRAY
        // ============================================================================

        const customers = tenantContacts.map(contactDoc => {
          // Firestore DocumentData → Contact (ADR-172: proper typing, no double assertion)
          const contactData = { id: contactDoc.id, ...contactDoc.data() } as Contact & { id: string };

          return {
            contactId: contactData.id,
            name: getContactDisplayName(contactData),
            phone: getPrimaryPhone(contactData) || null,
            email: getPrimaryEmail(contactData) || null,
            propertiesCount: customerPropertyCount[contactData.id] || 0,
          };
        });

        logger.info('[Projects/Customers] Complete', { customersCount: customers.length, soldPropertiesCount });

        // Audit successful access
        // ADR-438: dedupable — idempotent listing ανά έργο. Το `targetId` (projectId)
        // ΕΙΝΑΙ μέσα στο dedup key ⇒ διαφορετικά έργα δεν αλληλοκαλύπτονται· μόνο το
        // επαναληπτικό άνοιγμα του ΙΔΙΟΥ έργου συμπτύσσεται.
        await logAuditEvent(ctx, 'data_accessed', projectId, 'project', {
          dedupable: true,
          metadata: {
            path: `/api/projects/${projectId}/customers`,
            reason: `Project customers accessed (${customers.length} customers, ${soldPropertiesCount} properties)`
          }
        });

        return NextResponse.json({
          success: true,
          customers,
          projectId,
          summary: {
            customersCount: customers.length,
            soldPropertiesCount
          }
        }, { status: 200 });

      } catch (error) {
        logger.error('[Projects/Customers] Error', {
          errorType: error instanceof Error ? error.constructor.name : typeof error,
          errorMessage: getErrorMessage(error),
          errorStack: error instanceof Error ? error.stack : 'No stack trace'
        });

        return NextResponse.json({
          success: false,
          error: getErrorMessage(error, 'Failed to load project customers'),
          customers: [],
          projectId,
          summary: { customersCount: 0, soldPropertiesCount: 0 },
          timestamp: nowISO()
        }, { status: 500 });
      }
    },
    { permissions: 'projects:projects:view' }
  );

  return handler(request);
});
