/**
 * Collection-level Access Control
 *
 * - READ: All collections (full visibility for Claude)
 * - WRITE: Allowlisted business collections only
 * - BLOCKED: System/security collections — no write/delete
 * - DELETE: Requires MCP_ALLOW_DELETE=true env var
 */

import type { OperationType, AccessDecision } from '../types.js';

// ============================================================================
// BLOCKED COLLECTIONS (no write/delete under any circumstance)
// ============================================================================

const BLOCKED_COLLECTIONS = new Set([
  'system',
  'config',
  'settings',
  'users',
  'roles',
  'permissions',
  'tokens',
  'security_roles',
  'counters',
  'sessions',
  'email_domain_policies',
  'country_security_policies',
  'user_2fa_settings',
]);

// ============================================================================
// WRITE ALLOWLIST (collections Claude can create/update documents in)
// ============================================================================

const WRITE_ALLOWED_COLLECTIONS = new Set([
  'contacts',
  'projects',
  'buildings',
  'properties',
  // 🔒 `floors` is deliberately NOT writable here. Floor uniqueness per building is enforced by
  // one transactional boundary in the app (`src/app/api/floors/floor-stack-authority.ts`); a
  // direct write bypasses it. Incident 2026-10-10: a building held two «Ισόγειο» documents with
  // no `createdAt` and no audit row — written straight to the database. Create floors through
  // the application (`POST /api/floors`). Gate: CHECK 3.102.
  'tasks',
  'leads',
  // 🔒 `opportunities` is deliberately NOT writable here (ADR-930). The stage and everything derived from it
  // (status, closing data, reopen count) have ONE writer: `POST /api/opportunities/[id]/stage` — conflict check,
  // required closing data, audit row. A direct write would move a deal with none of those. Gate: CHECK 3.114.
  'activities',
  'documents',
  'files',
  'obligations',
  'obligation_transmittals',
  'appointments',
  'communications',
  'messages',
  'conversations',
  'contact_links',
  'file_links',
  'construction_phases',
  'construction_tasks',
  'construction_alerts',
  'building_milestones',
  'invoices',
  'payments',
  'transactions',
  'employment_records',
  'attendance_events',
  'parking_spots',
  'boq_items',
  'boq_categories',
  'boq_templates',
  'cheques',
  'legal_contracts',
  'brokerage_agreements',
  'commission_records',
  'ownership_tables',
  'accounting_invoices',
  'accounting_journal_entries',
  'accounting_bank_transactions',
  // 🔒 `accounting_bank_accounts` is deliberately NOT writable here (ADR-963). A bank account has ONE identity writer
  // (the workspace contact, `src/server/banking/bank-account-writer.server.ts`) and ONE invoice-role writer
  // (`bank-account-invoice-role.server.ts`): IBAN uniqueness, primary/default resolution, audit row — all in one
  // transaction. A direct write would bypass every one of them. Use the application. Gate: CHECK 3.121.
  'accounting_fixed_assets',
  'accounting_efka_payments',
  'accounting_expense_documents',
  'accounting_tax_installments',
  'accounting_apy_certificates',
  'file_audit_log',
  'file_shares',
  'file_comments',
  'file_folders',
  'file_approvals',
  'entity_audit_trail',
  'notifications',
  'ai_chat_history',
  'ai_agent_feedback',
  'ai_pipeline_audit',
  'ai_pipeline_queue',
  'ai_usage',
  'external_identities',
  'contact_relationships',
  'search_documents',

  // ── DXF Viewer / BIM (ADR-363, ADR-358, ADR-375, ADR-390) ──
  // Canonical SSoT names: src/config/firestore-collections.ts
  // Required for Bug B verification (ghost render) + ADR-390 symmetric delete/undo tests.
  // BIM entity SSoT (7 types — companyId+projectId scoped, ADR-363/358):
  'floorplan_walls',
  'floorplan_openings',
  'floorplan_slabs',
  'floorplan_slab_openings',
  'floorplan_columns',
  'floorplan_beams',
  'floorplan_stairs',
  // DXF storage layers (companyId-scoped):
  'floorplan_backgrounds',
  'floorplan_overlays',
  // BIM config/presets/library (companyId-scoped, ADR-330/375):
  'bim_presets',
  'bim_materials',
  'bim_settings',
  'bim_3d_preferences',
  'bim_dimensions_3d',
  'bim_comments',
  'bim_performance_telemetry',
  'bim_animations',
  'stair_presets',
  // DXF Viewer state (companyId-scoped):
  'dxf_overlay_levels',
  'dxf_viewer_levels',
  'dxf_viewer_view_templates',
  'dxf_viewer_pen_tables',
  'dxf_layer_state_templates',
  'dxf_template_categories',
]);

// ============================================================================
// ACCESS CHECK
// ============================================================================

export function checkAccess(collection: string, operation: OperationType): AccessDecision {
  // READ: always allowed
  if (operation === 'read') {
    return { allowed: true, reason: 'Read access granted' };
  }

  // BLOCKED collections
  if (BLOCKED_COLLECTIONS.has(collection)) {
    return {
      allowed: false,
      reason: `Collection "${collection}" is blocked for ${operation} operations (system/security collection)`,
    };
  }

  // DELETE: requires env var opt-in
  if (operation === 'delete') {
    if (process.env.MCP_ALLOW_DELETE !== 'true') {
      return {
        allowed: false,
        reason: 'Delete operations are disabled. Set MCP_ALLOW_DELETE=true to enable.',
      };
    }
    if (!WRITE_ALLOWED_COLLECTIONS.has(collection)) {
      return {
        allowed: false,
        reason: `Collection "${collection}" is not in the write allowlist`,
      };
    }
    return { allowed: true, reason: 'Delete access granted (opt-in enabled)' };
  }

  // WRITE: must be in allowlist
  if (!WRITE_ALLOWED_COLLECTIONS.has(collection)) {
    return {
      allowed: false,
      reason: `Collection "${collection}" is not in the write allowlist. Allowed: ${[...WRITE_ALLOWED_COLLECTIONS].slice(0, 10).join(', ')}...`,
    };
  }

  return { allowed: true, reason: 'Write access granted' };
}
