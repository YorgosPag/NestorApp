/**
 * @fileoverview **Τα affordances της κονσόλας ρόλων, σε ΕΝΑ σημείο** — ADR-801 §2.13.2 · ADR-244.
 * @module lib/auth/role-management-affordances
 *
 * Κάθε πόρος ανάγνωσης της κονσόλας λέει στην οθόνη **τι να δείξει** (πρότυπο Drive `files.capabilities`). Η τιμή
 * υπολογίζεται με τη **δήλωση της πόρτας** που κρίνει την ίδια πράξη (`affordanceOf`), ποτέ με αντίγραφο ταβανιού.
 *
 * ⚠️ **ΧΩΡΙΣΤΑ από το `role-management-route-policies.ts`**: εκείνο το διαβάζει και ο πελάτης, ενώ το `affordanceOf`
 *    φέρνει τον `checkPermission` του server. Οι τύποι μένουν εκεί, δίπλα στις δηλώσεις· ο υπολογισμός ζει εδώ.
 * ⚠️ Κρίνει **τον αιτούντα**, όχι το αίτημα: οι routes το καλούν πρώτο, πριν από την επικύρωση της εισόδου.
 */

import 'server-only';

import { grantableRoles, roleGranterOf } from './role-grant';
import {
  AUDIT_LOG_EXPORT,
  PLATFORM_ACCOUNT_WRITE,
  PROJECT_MEMBERS_WRITE,
  type AuditLogCapabilities,
  type ProjectMembersCapabilities,
  type UsersConsoleCapabilities,
} from './role-management-route-policies';
import { affordanceOf } from './route-policy';
import type { PermissionCache } from './permissions';
import type { AuthContext } from './types';

/** `GET users` — ρόλος · κατάσταση · σύνολα δικαιωμάτων, και οι ρόλοι που ο αιτών μπορεί να αναθέσει. */
export async function usersConsoleCapabilities(ctx: AuthContext, cache: PermissionCache): Promise<UsersConsoleCapabilities> {
  return {
    canEditPlatform: await affordanceOf(ctx, PLATFORM_ACCOUNT_WRITE, cache),
    grantableRoles: grantableRoles(roleGranterOf(ctx)),
  };
}

/** `GET audit-log` — εξαγωγή του ιστορικού. */
export async function auditLogCapabilities(ctx: AuthContext, cache: PermissionCache): Promise<AuditLogCapabilities> {
  return { canExport: await affordanceOf(ctx, AUDIT_LOG_EXPORT, cache) };
}

/** `GET project-members` — ανάθεση · αλλαγή · αφαίρεση μέλους έργου. */
export async function projectMembersCapabilities(
  ctx: AuthContext,
  cache: PermissionCache,
): Promise<ProjectMembersCapabilities> {
  return { canWrite: await affordanceOf(ctx, PROJECT_MEMBERS_WRITE, cache) };
}
