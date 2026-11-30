/**
 * ADR-405 · ADR-922 §3.14 — the AEC discipline TYPE, in a leaf with no imports.
 *
 * `bim-discipline.ts` (the taxonomy + its category map) imports the BIM object styles, whose type
 * closure reaches the whole entity union; `BaseEntity` only needs the union of names. Projected
 * into Cloud Functions (ADR-874) through `types/base-entity`. `bim-discipline.ts` re-exports both
 * names — one declaration, every consumer untouched.
 *
 * @module bim/discipline/discipline-type
 */

/**
 * AEC discipline — top-level classification (Revit/ArchiCAD/IFC "Discipline").
 * Values mirror the ADR-358 layer taxonomy exactly so `AecLayerCategory` can be
 * a pure alias of this type (ONE taxonomy, no duplication).
 */
export type Discipline =
  | 'architectural' | 'structural' | 'electrical' | 'mechanical'
  | 'plumbing' | 'fire' | 'civil' | 'telecom' | 'interior' | 'general';

/** Explicit sentinel for annotation/helper categories (not a model discipline). */
export type DisciplineOrAnnotation = Discipline | 'annotation';
