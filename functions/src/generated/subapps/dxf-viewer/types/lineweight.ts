// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/types/lineweight.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:43acf473ded49cc7ec760be47b084c80d7f02e59028ff25cdb4251d250dd8899

/**
 * ADR-922 §3.14 — the DXF lineweight TYPE, in a leaf with no imports.
 *
 * It lived in `scene-types.ts`, which imports the entity union and the enterprise-id service;
 * `BaseEntity` and the dimension types only need the 27 values. Projected into Cloud Functions
 * (ADR-874). `scene-types.ts` re-exports it — one declaration, every consumer untouched.
 *
 * @module types/lineweight
 */

/**
 * DXF group 370 lineweight catalog — 24 ISO values (mm) + 3 special enums.
 * Special: -3 = Default, -2 = ByLayer, -1 = ByBlock.
 */
export type LineweightMm =
  | 0 | 0.05 | 0.09 | 0.13 | 0.15 | 0.18 | 0.20 | 0.25
  | 0.30 | 0.35 | 0.40 | 0.50 | 0.53 | 0.60 | 0.70 | 0.80
  | 0.90 | 1.00 | 1.06 | 1.20 | 1.40 | 1.58 | 2.00 | 2.11
  | -3 | -2 | -1;
