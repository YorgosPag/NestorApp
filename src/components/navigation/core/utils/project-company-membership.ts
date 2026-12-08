/**
 * «Ανήκει αυτό το έργο σε αυτή την εταιρεία της πλοήγησης;» — η ΜΙΑ απάντηση.
 *
 * Οι εταιρείες της πλοήγησης είναι **χώροι** (companyMap του `/api/projects/bootstrap`,
 * `comp_*`), και το bootstrap μετρά έργα ανά `companyId`. Το `linkedCompanyId` δείχνει σε
 * **επαφή** εντολέα (ADR-232 · ADR-787 αρχή Α4) ή είναι `null` — άλλος χώρος αναγνωριστικών,
 * που δεν ταιριάζει ποτέ με εταιρεία της πλοήγησης. Η σύγκριση με αυτό έδινε «Έργα (0)».
 *
 * ⚠️ ΜΗΝ το γυρίσεις σε `linkedCompanyId`: η στήλη εταιρειών ΔΕΝ περιέχει επαφές.
 */

interface CompanyRef {
  readonly id: string;
}

interface ProjectTenantRef {
  readonly companyId?: string | null;
}

export function projectBelongsToCompany(
  project: ProjectTenantRef,
  company: CompanyRef | null | undefined,
): boolean {
  return !!company && !!project.companyId && project.companyId === company.id;
}
