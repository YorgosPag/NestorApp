/**
 * =============================================================================
 * SHOWCASE CORE — Snapshot Builder Factory (ADR-321)
 * =============================================================================
 *
 * Config-driven generic lifted from `property-showcase/snapshot-builder.ts`
 * (canonical baseline per ADR-321). Produces a showcase snapshot of shape
 * `{ [payloadKey]: TInfo, company }` for any entity type (property / project /
 * building / future surfaces) via a single orchestration.
 *
 * Responsibilities:
 *   1. Load the Firestore doc by id from the configured collection.
 *   2. Enforce tenant isolation — belt-and-suspenders alongside route-level
 *      withAuth. A foreign document is **indistinguishable** from a missing
 *      one: both throw the SAME `ShowcaseEntityNotFoundError`, from ONE throw
 *      site (ADR-742 §3.3/§7.1, ADR-951 §4.11.2). The attempt is still logged
 *      by `ownedOrNull` — concealment hides it from the caller, not from us.
 *   3. Optionally load entity-specific relations (property: linkedSpaces,
 *      storages, parking, floors; project/building: project-name lookup).
 *   4. Delegate per-field mapping to the config's `buildInfo` hook.
 *   5. Resolve company branding via `resolveShowcaseCompanyBranding` with the
 *      configured branding source (defaults to `'tenant'` — the developer
 *      brand, never the linked client's brand).
 *   6. Wrap output with the config's `wrapSnapshot` factory so the caller's
 *      snapshot shape stays byte-identical to its legacy payload.
 *
 * @module services/showcase-core/snapshot-builder-factory
 */

import type { Firestore } from 'firebase-admin/firestore';
import {
  resolveShowcaseCompanyBranding,
  type ShowcaseCompanyBranding,
} from '@/services/company/company-branding-resolver';
import type { EnumLocale } from '@/services/property-enum-labels/property-enum-labels.service';
import { ownedOrNull } from '@/lib/auth/tenant-ownership';

// =============================================================================
// Errors — exported at module level so consumers can subclass for legacy aliases
// =============================================================================

/**
 * The ONE «not found» of every showcase surface — thrown both for a missing
 * document AND for a document owned by another tenant (ADR-742 §3.3: the
 * caller can never legitimately learn that a foreign id exists, so the answer
 * must be byte-identical). Routes map it to `404` via
 * `api/showcase-not-found.ts`; never add a second «tenant mismatch» error —
 * that error class existed until 2026-11-29 and surfaced as `500` (ADR-951 §4.11.2).
 */
export class ShowcaseEntityNotFoundError extends Error {
  constructor(
    public readonly entityLabel: string,
    public readonly entityId: string,
  ) {
    super(`${entityLabel} not found: ${entityId}`);
    this.name = `${entityLabel}NotFoundError`;
  }
}

// =============================================================================
// Config + factory signatures
// =============================================================================

export interface BuildInfoParams<TRelations> {
  entityId: string;
  raw: Record<string, unknown>;
  relations: TRelations;
  locale: EnumLocale;
}

export interface BrandingResolutionParams {
  adminDb: Firestore;
  raw: Record<string, unknown>;
  companyId: string;
  /**
   * The entity's own id. Surfaces whose entity *is* the branding project
   * (project showcase) resolve branding from this rather than from a
   * `raw.projectId` foreign key, which such a doc does not carry (ADR-701).
   */
  entityId: string;
}

export interface ShowcaseSnapshotBuilderConfig<
  TInfo,
  TRelations,
  TSnapshot,
> {
  /** Firestore collection under `COLLECTIONS.*`. */
  collection: string;
  /** Human entity label for error messages (e.g. "Property", "Project", "Building"). */
  entityLabel: string;
  /**
   * Optional relation loader — property uses this for linkedSpaces +
   * storages/parking/floors; project/building use it for project-name lookup.
   * Must return a value of the closed shape `TRelations` (use `void` when
   * no relations are needed).
   */
  loadRelations?: (
    adminDb: Firestore,
    entityId: string,
    raw: Record<string, unknown>,
  ) => Promise<TRelations>;
  /** Pure per-field mapper — no I/O, no side effects. */
  buildInfo: (params: BuildInfoParams<TRelations>) => TInfo;
  /**
   * Optional branding resolution override. Defaults to
   * `resolveShowcaseCompanyBranding({ brandingSource: 'tenant' })` with
   * `propertyData: { projectId }` when the raw doc carries a projectId.
   */
  resolveBranding?: (
    params: BrandingResolutionParams,
  ) => Promise<ShowcaseCompanyBranding>;
  /**
   * Wraps the final snapshot. Different surfaces want different payload keys:
   * property → `{ property: info, company }`, project → `{ project: info,
   * company }`, building → `{ building: info, company }`. The factory stays
   * shape-agnostic; the wrapper owns the exact legacy payload contract.
   */
  wrapSnapshot: (info: TInfo, company: ShowcaseCompanyBranding) => TSnapshot;
}

export interface ShowcaseSnapshotBuilder<TSnapshot> {
  (
    entityId: string,
    locale: EnumLocale,
    adminDb: Firestore,
    companyId: string,
  ): Promise<TSnapshot>;
}

// =============================================================================
// Default branding resolver — matches project + building current behaviour
// =============================================================================

async function defaultBrandingResolver(
  params: BrandingResolutionParams,
): Promise<ShowcaseCompanyBranding> {
  const { adminDb, raw, companyId } = params;
  const projectId = typeof raw.projectId === 'string' ? raw.projectId : undefined;
  return resolveShowcaseCompanyBranding({
    adminDb,
    propertyData: projectId ? { projectId } : {},
    companyId,
    brandingSource: 'tenant',
  });
}

// =============================================================================
// Factory
// =============================================================================

export function createShowcaseSnapshotBuilder<TInfo, TRelations, TSnapshot>(
  config: ShowcaseSnapshotBuilderConfig<TInfo, TRelations, TSnapshot>,
): ShowcaseSnapshotBuilder<TSnapshot> {
  const resolveBranding = config.resolveBranding ?? defaultBrandingResolver;

  return async function buildShowcaseSnapshot(
    entityId: string,
    locale: EnumLocale,
    adminDb: Firestore,
    companyId: string,
  ): Promise<TSnapshot> {
    const entitySnap = await adminDb
      .collection(config.collection)
      .doc(entityId)
      .get();

    // ⚓ ADR-742 §7.1 — ONE throw site for «missing» and «foreign»: the two
    // cannot diverge in code, message or name without changing this line.
    const raw = ownedOrNull(entitySnap.exists ? entitySnap.data() ?? {} : null, companyId, {
      resource: config.entityLabel,
      resourceId: entityId,
      path: 'showcase',
    });
    if (raw === null) {
      throw new ShowcaseEntityNotFoundError(config.entityLabel, entityId);
    }

    const relations = config.loadRelations
      ? await config.loadRelations(adminDb, entityId, raw)
      : (undefined as unknown as TRelations);

    const info = config.buildInfo({ entityId, raw, relations, locale });

    const company = await resolveBranding({ adminDb, raw, companyId, entityId });

    return config.wrapSnapshot(info, company);
  };
}
