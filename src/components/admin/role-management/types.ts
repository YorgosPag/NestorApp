/**
 * ADR-244: Role Management Admin Console — Shared Types
 *
 * Types used across the role management page, components, and API endpoints.
 */

import type { GlobalRole, AuditAction, AuditTargetType, AuditChangeValue, AuditMetadata } from '@/lib/auth/types';
// 🎫 ADR-853 Φ6 — η πρόσκληση είναι **αδελφή** οντότητα του χρήστη, ποτέ γραμμή του.
import type { WorkspaceInvitationState, WorkspaceInvitationView } from '@/types/workspace-invitation';
import type { WorkspaceAccessPauseView } from '@/types/workspace-membership';
// ADR-801 §2.13.2 — τα affordances ζουν δίπλα στις δηλώσεις των πορτών· εδώ μόνο τα αναφέρουμε.
import type {
  AuditLogCapabilities,
  ProjectMembersCapabilities,
  UsersConsoleCapabilities,
} from '@/lib/auth/role-management-route-policies';

// =============================================================================
// USER TYPES
// =============================================================================

export interface CompanyUser {
  uid: string;
  email: string;
  displayName: string | null;
  photoURL: string | null;
  globalRole: GlobalRole;
  /** Κατάσταση **μέλους** — `suspended` = «Παύση πρόσβασης» του γραφείου (ADR-892 Φ2β). */
  status: 'active' | 'suspended' | 'pending';
  /** Κατάσταση **λογαριασμού** (πλατφόρμας) — ΑΛΛΗ πράξη, άλλος κάτοχος (ADR-892 §12). */
  disabled: boolean;
  /** Ποιος/πότε/γιατί — μόνο σε παύση. */
  accessPause: WorkspaceAccessPauseView | null;
  mfaEnrolled: boolean;
  lastSignIn: string | null;
  projectCount: number;
  permissionSetIds: string[];
  projectMemberships: ProjectMembership[];
  companyId: string | null; // null for unassigned users
}

export interface ProjectMembership {
  projectId: string;
  projectName: string;
  roleId: string;
  permissionSetIds: string[];
}

// =============================================================================
// FILTER TYPES
// =============================================================================

export interface UserListFilters {
  search: string;
  globalRole: GlobalRole | 'all';
  status: 'all' | 'active' | 'suspended' | 'pending';
  sortBy: 'name' | 'email' | 'lastSignIn' | 'globalRole';
  sortOrder: 'asc' | 'desc';
}

// =============================================================================
// API RESPONSE TYPES
// =============================================================================

export interface UserListResponse {
  success: true;
  data: {
    users: CompanyUser[];
    total: number;
    assigned?: number; // Count of assigned users
    unassigned?: number; // Count of unassigned users
    /**
     * 🎫 **ADR-853 Φ6 — ΤΕΤΑΡΤΗ ΠΗΓΗ ΤΗΣ ΙΔΙΑΣ ΑΠΑΝΤΗΣΗΣ, ΣΕ ΑΔΕΛΦΟ ΠΕΔΙΟ.**
     *
     * Η οθόνη ρωτά **ένα** πράγμα — *«ποιοι είναι στον χώρο μου;»*. Δεύτερη κλήση
     * `GET /api/workspace-invitations` θα έδινε **δύο απαντήσεις σε ένα ερώτημα**, με δύο
     * στιγμές: μέλος που μόλις δέχτηκε **και** η πρόσκλησή του ως εκκρεμής (ADR-749).
     *
     * 🔴 **ΚΑΙ ΟΧΙ ΜΕΣΑ ΣΤΟ `users`, ΠΑΡΟΤΙ ΕΙΝΑΙ Η ΙΔΙΑ ΟΘΟΝΗ**: το {@link CompanyUser}
     * απαιτεί `uid`, και η πρόσκληση **δεν έχει uid** — φτάνει σε **email**. Αυτός ακριβώς
     * είναι ο λόγος που το §7.1 αρνήθηκε να την αποθηκεύσει ως μέλος με `status: 'invited'`.
     *
     * ⚠️ **Προαιρετικό στον τύπο επίτηδες**: ο καταναλωτής το διαβάζει με φρουρό πίνακα
     * (`Array.isArray(...)`), όπως ήδη κάνει για το `users` — μια απάντηση παλαιότερου
     * διακομιστή δεν επιτρέπεται να ρίξει την οθόνη.
     */
    invitations?: WorkspaceInvitationView[];
    invitationCount?: number;
    /** ADR-801 §2.13.2 — τι να δείξει η οθόνη. Η οθόνη το ΔΙΑΒΑΖΕΙ, δεν κρίνει ρόλο. */
    capabilities: UsersConsoleCapabilities;
  };
}

export interface ChangeRoleResponse {
  success: true;
  data: {
    previousRole: GlobalRole;
    newRole: GlobalRole;
    requiresReLogin: true;
  };
}

export interface UpdatePermissionSetsResponse {
  success: true;
  data: {
    previousSets: string[];
    newSets: string[];
    added: string[];
    removed: string[];
  };
}

export interface BootstrapResponse {
  success: true;
  data: {
    created: number;
    skipped: number;
    total: number;
  };
}

// =============================================================================
// BADGE MAPPING
// =============================================================================

export type BadgeVariant = 'destructive' | 'default' | 'success' | 'secondary' | 'warning';

export const ROLE_BADGE_VARIANT: Record<GlobalRole, BadgeVariant> = {
  super_admin: 'destructive',
  company_admin: 'default',
  internal_user: 'success',
  external_user: 'secondary',
} as const;

export const STATUS_BADGE_VARIANT: Record<'active' | 'suspended' | 'pending', BadgeVariant> = {
  active: 'success',
  suspended: 'warning',
  pending: 'secondary',
} as const;

/**
 * 🎫 **ADR-853 Φ6** — η κατάσταση της **πρόσκλησης** σε χρώμα.
 *
 * ⚠️ **ΞΕΧΩΡΙΣΤΟΣ ΠΙΝΑΚΑΣ ΑΠΟ ΤΟ `STATUS_BADGE_VARIANT`, ΚΑΙ ΔΕΝ ΕΙΝΑΙ ΔΙΠΛΟΤΥΠΟ**: τα δύο
 * λεξιλόγια μοιράζονται **μόνο** τη λέξη `pending`, και εκεί σημαίνουν **άλλο πράγμα** —
 * στον χρήστη *«εκκρεμεί έγκριση από εμάς»*, στην πρόσκληση *«περιμένει τον άνθρωπο»*.
 * Ένας κοινός πίνακας θα ζητούσε από τα δύο σύνολα να μεγαλώνουν μαζί για πάντα.
 *
 * 🔑 `Record` πάνω στο **κλειστό** σύνολο: έκτη κατάσταση **δεν μεταγλωττίζεται** χωρίς χρώμα.
 */
export const INVITATION_STATE_BADGE_VARIANT: Readonly<Record<WorkspaceInvitationState, BadgeVariant>> = {
  pending: 'secondary',
  accepted: 'success',
  declined: 'warning',
  revoked: 'destructive',
  // ⚠️ Το `expired` είναι **παραγόμενο** (άγκυρα Λ2): κανείς δεν σκουπίζει τις ληγμένες,
  //    οπότε μια `pending` με περασμένη ώρα φτάνει εδώ ως `expired`. Χρώμα προειδοποίησης,
  //    όχι σφάλματος — δεν φταίει κανείς, απλώς ο σύνδεσμος δεν δουλεύει πια.
  expired: 'warning',
};

// =============================================================================
// DIALOG MODES
// =============================================================================

/** `remove` = ADR-892 αφαίρεση από το γραφείο (≠ `suspend`, που είναι αναστολή λογαριασμού πλατφόρμας). */
export type DialogMode =
  | 'role' | 'permissions' | 'detail' | 'suspend' | 'remove' | 'pause' | 'restore' | 'approve' | 'deny' | 'invite' | null;

// =============================================================================
// TAB TYPES
// =============================================================================

export type TabId = 'users' | 'roles' | 'audit' | 'projects';

// =============================================================================
// DEFAULT FILTERS
// =============================================================================

export const DEFAULT_FILTERS: UserListFilters = {
  search: '',
  globalRole: 'all',
  status: 'all',
  sortBy: 'name',
  sortOrder: 'asc',
};

// =============================================================================
// AUDIT LOG TYPES (Phase B)
// =============================================================================

/**
 * Frontend representation of an audit log entry.
 * Fields are FLAT (actorId, targetId) matching the Firestore schema.
 * Display names are enriched separately from the users collection.
 */
export interface FrontendAuditEntry {
  id: string;
  action: AuditAction;
  actorId: string;
  actorDisplayName: string | null;
  targetId: string;
  targetDisplayName: string | null;
  targetType: AuditTargetType;
  previousValue: AuditChangeValue | null;
  newValue: AuditChangeValue | null;
  timestamp: string; // ISO string
  metadata: AuditMetadata;
}

export interface AuditLogFilters {
  dateFrom: string;
  dateTo: string;
  actorId: string;
  targetId: string;
  action: AuditAction | 'all';
}

export const DEFAULT_AUDIT_FILTERS: AuditLogFilters = {
  dateFrom: '',
  dateTo: '',
  actorId: '',
  targetId: '',
  action: 'all',
};

export interface AuditLogResponse {
  success: true;
  data: {
    entries: FrontendAuditEntry[];
    total: number;
    nextCursor: string | null;
    /** ADR-801 §2.13.2 — `canExport` από τη δήλωση της πόρτας εξαγωγής. */
    capabilities: AuditLogCapabilities;
  };
}

// =============================================================================
// PROJECT MEMBERS TYPES (Phase B)
// =============================================================================

export interface ProjectSummary {
  id: string;
  name: string;
  status: string;
}

export interface ProjectMemberEntry {
  uid: string;
  email: string;
  displayName: string | null;
  roleId: string;
  permissionSetIds: string[];
  addedAt: string | null;
  addedBy: string | null;
}

export interface ProjectMembersResponse {
  success: true;
  data: {
    members: ProjectMemberEntry[];
    total: number;
    /** ADR-801 §2.13.2 — `canWrite` από τη δήλωση της πόρτας εγγραφής (και με κενή λίστα). */
    capabilities: ProjectMembersCapabilities;
  };
}

// =============================================================================
// AUDIT ACTION DISPLAY CONFIG
// =============================================================================

export type AuditBadgeColor = 'default' | 'destructive' | 'success' | 'warning' | 'secondary';

export interface AuditActionConfig {
  label: string;
  color: AuditBadgeColor;
  icon: string;
}

export const AUDIT_ACTION_DISPLAY: Record<string, AuditActionConfig> = {
  role_changed: { label: 'Role Changed', color: 'warning', icon: '🔄' },
  permission_granted: { label: 'Permission Granted', color: 'success', icon: '✅' },
  permission_revoked: { label: 'Permission Revoked', color: 'destructive', icon: '❌' },
  user_suspended: { label: 'User Suspended', color: 'destructive', icon: '🚫' },
  user_activated: { label: 'User Activated', color: 'success', icon: '✅' },
  permission_set_granted: { label: 'Permission Set Granted', color: 'success', icon: '📋' },
  permission_set_revoked: { label: 'Permission Set Revoked', color: 'warning', icon: '📋' },
  member_added: { label: 'Member Added', color: 'success', icon: '➕' },
  member_removed: { label: 'Member Removed', color: 'destructive', icon: '➖' },
  member_updated: { label: 'Member Updated', color: 'warning', icon: '✏️' },
  workspace_member_removed: { label: 'Removed From Workspace', color: 'destructive', icon: '🚪' },
  workspace_member_left: { label: 'Left Workspace', color: 'secondary', icon: '🚪' },
  workspace_member_paused: { label: 'Access Paused', color: 'warning', icon: '⏸️' },
  workspace_member_restored: { label: 'Access Restored', color: 'success', icon: '▶️' },
  claims_updated: { label: 'Claims Updated', color: 'secondary', icon: '🔑' },
  system_bootstrap: { label: 'System Bootstrap', color: 'secondary', icon: '⚙️' },
};
