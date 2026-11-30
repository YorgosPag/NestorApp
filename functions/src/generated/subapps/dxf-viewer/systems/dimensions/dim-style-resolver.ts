// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/systems/dimensions/dim-style-resolver.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:0d2969661e5bac9a00551e0732b9101723ac20824b60c3aa0ccf5936698ca023

/**
 * ADR-362 Phase A2 — DIMSTYLE resolution chain.
 *
 * Render-time resolver. For a `DimensionEntity` returns the effective `DimStyle`
 * after applying overrides on top of the entity-referenced base style.
 *
 * Resolution order (last wins):
 *   1. Built-in default — ISO 129 (fallback if entity.styleId is missing)
 *   2. Entity-referenced style — `registry.getStyle(entity.styleId)`
 *   3. Per-entity overrides — `entity.overrides` (Partial<DimStyle>, D7)
 *
 * Pure functions — no side effects, easy to test in isolation.
 */

import type { DimensionEntity, DimStyle } from '../../types/dimension';
/**
 * ADR-922 §3.14 — the ONLY two questions the resolution chain asks a style store. The browser passes
 * the live `DimStyleRegistry` (structurally — no import, so this resolver stays portable); the server
 * raster passes the built-in templates
 * (`dim-style-builtin-source.ts`) — same chain, no second resolver.
 */
export interface DimStyleSource {
  getStyle(id: string): DimStyle | undefined;
  getActiveStyle(): DimStyle;
}

/** Full merged DIMSTYLE for an entity (built-in fallback → base → overrides). */
export function resolveDimStyle(
  entity: DimensionEntity,
  registry: DimStyleSource,
): DimStyle {
  const base = registry.getStyle(entity.styleId) ?? registry.getActiveStyle();
  if (!entity.overrides) return base;
  return { ...base, ...entity.overrides, id: base.id, isBuiltIn: base.isBuiltIn };
}

/**
 * Fast-path single-field lookup. Avoids the merged-object allocation when only
 * one DIMSTYLE variable is needed (hot rendering paths).
 */
export function resolveDimStyleField<K extends keyof DimStyle>(
  entity: DimensionEntity,
  registry: DimStyleSource,
  field: K,
): DimStyle[K] {
  const override = entity.overrides?.[field];
  if (override !== undefined) return override as DimStyle[K];
  const base = registry.getStyle(entity.styleId) ?? registry.getActiveStyle();
  return base[field];
}
