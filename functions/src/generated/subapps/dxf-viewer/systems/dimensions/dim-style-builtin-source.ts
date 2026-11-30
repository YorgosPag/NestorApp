// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/systems/dimensions/dim-style-builtin-source.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:fed997f52ea604c500799cc8365ba0628bbedae673b6bc3b117b3302d0069b52

/**
 * ADR-922 §3.14 — the built-in DIMSTYLEs as a `DimStyleSource`, for the server raster.
 *
 * The browser's `DimStyleRegistry` is pre-populated with exactly `BUILTIN_DIM_STYLES` and starts
 * with `DEFAULT_ACTIVE_DIM_STYLE_ID` active (see its constructor); styles a user creates in a
 * session live only in that browser. A persisted scene therefore resolves on the server against
 * the SAME templates the registry boots with, and an unknown `styleId` falls back to the same
 * default active style — the identical answer `resolveDimStyle` gets from a fresh registry.
 *
 * Portable (projected into Cloud Functions, ADR-874): templates only — no enterprise-id, no store.
 *
 * @module systems/dimensions/dim-style-builtin-source
 */

import type { DimStyle } from '../../types/dimension';
import type { DimStyleSource } from './dim-style-resolver';
import { BUILTIN_DIM_STYLES, DEFAULT_ACTIVE_DIM_STYLE_ID } from './dim-style-templates';

const BY_ID: ReadonlyMap<string, DimStyle> = new Map(BUILTIN_DIM_STYLES.map((s) => [s.id, s]));

function defaultActiveStyle(): DimStyle {
  const style = BY_ID.get(DEFAULT_ACTIVE_DIM_STYLE_ID);
  if (!style) throw new Error('DIM_STYLE_REGISTRY_DEFAULT_MISSING');
  return style;
}

/** The built-in styles, with the registry's own default as the active fallback. */
export const BUILTIN_DIM_STYLE_SOURCE: DimStyleSource = {
  getStyle: (id: string) => BY_ID.get(id),
  getActiveStyle: defaultActiveStyle,
};
