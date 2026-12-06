/**
 * @fileoverview **Η εμβέλεια μιας καρφίτσας πλοήγησης** (`navigation_companies`): ποιανού ΚΑΤΑΛΟΓΟΥ είναι —
 *   της πλατφόρμας ή ενός χώρου (ADR-801 §2.22 · ADR-356).
 * @module lib/navigation/navigation-company-scope
 *
 * Πρότυπο Odoo multi-company: κάθε εγγραφή δηλώνει **ρητά** αν είναι κοινόχρηστη (πλατφόρμα) ή περιορισμένη (ένας
 * χώρος). Ο διακριτής **δεν** συμπεραίνεται από τον ρόλο του αναγνώστη: τον γράφει ο ΕΝΑΣ γραφέας
 * (`server/navigation/navigation-company-writer.ts`) από τον κριτή εμβέλειας.
 *
 * Καθαρό module (χωρίς Firebase): το διαβάζουν και ο server και ο πελάτης — μία απάντηση στο «ποιανού είναι».
 */

/** Το όνομα του πεδίου-διακριτή στο έγγραφο. */
export const NAVIGATION_SCOPE_FIELD = 'scope';

export type NavigationCompanyScopeKind = 'platform' | 'tenant';

/** Ποιανού καταλόγου είναι μια καρφίτσα. `tenant` ⇒ υποχρεωτικός ο χώρος-κάτοχος. */
export type NavigationCompanyScope =
  | { readonly kind: 'platform' }
  | { readonly kind: 'tenant'; readonly companyId: string };

/** Το σχήμα του εγγράφου όπως το γράφει ο γραφέας. */
export interface NavigationCompanyEntry {
  readonly contactId: string;
  readonly scope: NavigationCompanyScopeKind;
  /** Ο χώρος-κάτοχος όταν `scope === 'tenant'` · `null` όταν `'platform'`. */
  readonly companyId: string | null;
  readonly addedBy: string;
  readonly source: NavigationCompanySource;
}

/** Από πού γεννήθηκε η καρφίτσα. */
export type NavigationCompanySource = 'manual' | 'auto_project_create';

/** Ό,τι μπορεί να βρεθεί σε αποθηκευμένο έγγραφο — και παλιό, πριν από το πεδίο `scope`. */
export interface StoredNavigationCompanyFields {
  readonly scope?: unknown;
  readonly companyId?: unknown;
}

const nonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/**
 * **Η εμβέλεια ενός αποθηκευμένου εγγράφου — με τη ΣΥΜΒΑΤΟΤΗΤΑ του ADR-801 §2.22 Ε1(α)** για έγγραφα πριν από το
 * backfill: χωρίς `scope` ⇒ `platform` αν δεν έχει `companyId`, αλλιώς `tenant` του `companyId`.
 *
 * ⚠️ Ο **καθολικός** αναγνώστης (`fetchCompaniesAdmin`) ΔΕΝ ρωτά αυτή τη συνάρτηση: εκεί η απόφαση είναι fail-closed
 *    (`scope == 'platform'` στο ερώτημα, Ε1(β)), ώστε καρφίτσα μισθωτή χωρίς διακριτή να μη γίνεται ποτέ πλατφόρμα.
 *
 * Έγγραφο με `scope: 'tenant'` χωρίς χώρο είναι **άκυρο** ⇒ `null` (ανήκει σε κανέναν, δεν το βλέπει κανείς).
 */
export function storedNavigationScope(fields: StoredNavigationCompanyFields): NavigationCompanyScope | null {
  if (fields.scope === 'platform') return { kind: 'platform' };
  if (fields.scope === 'tenant') {
    return nonEmptyString(fields.companyId) ? { kind: 'tenant', companyId: fields.companyId } : null;
  }
  if (fields.scope !== undefined) return null;
  return nonEmptyString(fields.companyId) ? { kind: 'tenant', companyId: fields.companyId } : { kind: 'platform' };
}

/** Ανήκουν δύο εμβέλειες στον ΙΔΙΟ κατάλογο; */
export function sameNavigationScope(a: NavigationCompanyScope | null, b: NavigationCompanyScope): boolean {
  if (a === null || a.kind !== b.kind) return false;
  return a.kind === 'platform' || (b.kind === 'tenant' && a.companyId === b.companyId);
}

/** Τα πεδία εμβέλειας που γράφει ο γραφέας: `{ scope, companyId }`. */
export function navigationScopeFields(scope: NavigationCompanyScope): Pick<NavigationCompanyEntry, 'scope' | 'companyId'> {
  return scope.kind === 'platform'
    ? { scope: 'platform', companyId: null }
    : { scope: 'tenant', companyId: scope.companyId };
}
