/**
 * ADR-801 §2.13 — **Ο ΕΝΑΣ ΚΡΙΤΗΣ ΤΗΣ ΑΝΑΘΕΣΗΣ ΡΟΛΟΥ**: *«επιτρέπεται σε αυτόν να δώσει
 * ΑΥΤΟΝ τον ρόλο, με ΑΥΤΑ τα permissions, σε ΑΥΤΟΝ τον χρήστη;»*
 *
 * Καθαρός (χωρίς `server-only`): τον καλούν η πόρτα `set-user-claims` **και** η οθόνη που
 * διαλέγει ρόλο, ώστε να λένε το ΙΔΙΟ — όχι δύο παρόμοια.
 *
 * Το ταβάνι **παράγεται από τον κατάλογο**, ποτέ από λίστα ονομάτων (ADR-703):
 *   1. ρόλος πλατφόρμας (`isBypass`) ανατίθεται ΜΟΝΟ από ρόλο πλατφόρμας·
 *   2. αλλιώς, μόνο ρόλος **αυστηρά κάτω** από τον εγκρίνοντα: τα permissions του ρόλου-στόχου
 *      είναι **γνήσιο υποσύνολο** των δικών του (ποτέ ίσος — Google Workspace: ο περιορισμένος
 *      διαχειριστής δεν αναθέτει δικαιώματα διαχειριστή)·
 *   3. ρητά permissions ⊆ όσα έχει ο ίδιος ο εγκρίνων·
 *   4. ο στόχος μένει στον χώρο του εγκρίνοντα, και **δεν** ανήκει ήδη σε άλλον χώρο.
 *
 * ⚠️ Ρητή ετυμηγορία, ποτέ boolean (ADR-801 §4.1): η οθόνη και το log πρέπει να μπορούν να
 * πουν **ποιο** όριο χτυπήθηκε.
 *
 * @module lib/auth/role-grant
 */

import { getRolePermissions, isRoleBypass } from './roles';
import { isPayloadOwnedByCompany } from './tenant-ownership';
import { GLOBAL_ROLES, type GlobalRole, type PermissionId } from './types';

export interface RoleGranter {
  readonly globalRole: string;
  readonly companyId: string;
  /** Ρητά permissions του claim του εγκρίνοντα, πέρα από όσα δίνει ο ρόλος του. */
  readonly permissions?: readonly PermissionId[];
}

export interface RoleGrantRequest {
  readonly role: GlobalRole;
  readonly companyId: string;
  readonly permissions?: readonly PermissionId[];
  /** Ο χώρος στον οποίο ανήκει ΣΗΜΕΡΑ ο στόχος (`null`/`undefined` = εκκρεμής, χωρίς χώρο). */
  readonly targetCurrentCompanyId?: string | null;
}

export type RoleGrantVerdict =
  | { readonly kind: 'granted' }
  | { readonly kind: 'denied-platform-role'; readonly role: GlobalRole }
  | { readonly kind: 'denied-role-ceiling'; readonly role: GlobalRole }
  | { readonly kind: 'denied-permission-ceiling'; readonly permissions: readonly PermissionId[] }
  | { readonly kind: 'denied-foreign-workspace'; readonly companyId: string }
  | { readonly kind: 'denied-foreign-target'; readonly targetCompanyId: string };

/**
 * Ο εγκρίνων **όπως τον βλέπει ο κριτής**, από το context του αιτήματος — ΕΝΑ σημείο για την πόρτα
 * (`set-user-claims`) και για την οθόνη (`grantableRoles` στο GET users), ώστε να ρωτούν τον κριτή για τον ΙΔΙΟ άνθρωπο.
 */
export function roleGranterOf(ctx: { readonly globalRole: string; readonly companyId: string }): RoleGranter {
  return { globalRole: ctx.globalRole, companyId: ctx.companyId };
}

function heldBy(granter: RoleGranter): ReadonlySet<PermissionId> {
  return new Set([...getRolePermissions(granter.globalRole), ...(granter.permissions ?? [])]);
}

/** Γνήσιο υποσύνολο: κάθε permission του ρόλου το έχει ο εγκρίνων, και ο εγκρίνων έχει κι άλλα. */
function isStrictlyBelow(role: GlobalRole, held: ReadonlySet<PermissionId>): boolean {
  const own = new Set(getRolePermissions(role));
  return [...own].every((p) => held.has(p)) && held.size > own.size;
}

/**
 * «Ανήκει στον χώρο του εγκρίνοντα;» — ρωτά το SSoT `isPayloadOwnedByCompany` (ADR-742), ποτέ
 * χειρόγραφη σύγκριση. ⚠️ Εκεί το κενό `companyId` σημαίνει ΑΠΟΥΣΙΑ χώρου, ποτέ ταίριασμα: ένα
 * σώμα με `companyId: ''` απορρίπτεται, ενώ ο εκκρεμής στόχος (χωρίς claim χώρου) περνά.
 */
function workspaceVerdict(granter: RoleGranter, request: RoleGrantRequest): RoleGrantVerdict | null {
  if (!isPayloadOwnedByCompany({ companyId: request.companyId }, granter.companyId)) {
    return { kind: 'denied-foreign-workspace', companyId: request.companyId };
  }
  const current = request.targetCurrentCompanyId;
  if (typeof current === 'string' && current.length > 0
      && !isPayloadOwnedByCompany({ companyId: current }, granter.companyId)) {
    return { kind: 'denied-foreign-target', targetCompanyId: current };
  }
  return null;
}

export function decideRoleGrant(granter: RoleGranter, request: RoleGrantRequest): RoleGrantVerdict {
  if (isRoleBypass(granter.globalRole)) return { kind: 'granted' };

  const workspace = workspaceVerdict(granter, request);
  if (workspace !== null) return workspace;

  if (isRoleBypass(request.role)) return { kind: 'denied-platform-role', role: request.role };

  const held = heldBy(granter);
  if (!isStrictlyBelow(request.role, held)) return { kind: 'denied-role-ceiling', role: request.role };

  const beyond = (request.permissions ?? []).filter((p) => !held.has(p));
  if (beyond.length > 0) return { kind: 'denied-permission-ceiling', permissions: beyond };

  return { kind: 'granted' };
}

/** Οι ρόλοι που ΜΠΟΡΕΙ να αναθέσει αυτός ο εγκρίνων — για τη λίστα της οθόνης (ίδιος κριτής). */
export function grantableRoles(granter: RoleGranter): readonly GlobalRole[] {
  return (GLOBAL_ROLES as readonly GlobalRole[]).filter((role) =>
    decideRoleGrant(granter, { role, companyId: granter.companyId }).kind === 'granted');
}
