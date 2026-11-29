/**
 * ADR-920 Β3 — the wire contract of «Publish terrain to the listing»: what the door AND every client
 * (owner form Β4, DXF Viewer Β5) must agree on. Sibling of `floorplan-publication-contract` (ADR-909).
 *
 * | what | written by | read by |
 * |---|---|---|
 * | the multipart fields | the client | the door |
 * | content type + byte ceiling | — | both (the client refuses before uploading 8 MB) |
 * | the refusal codes | the door | the UI, which owes a human message for EACH one |
 *
 * 🔑 **Closed list of codes.** A code born in the door without a row here would reach the screen as
 * «something went wrong»; the anchor `terrain-publication-contract.test` reads the door's SOURCE and
 * catches it.
 *
 * Pure: no I/O, importable by the browser.
 *
 * @module lib/terrain/publication/terrain-publication-contract
 */

import {
  LISTING_TERRAIN_MAX_TRIANGLES,
  LISTING_TERRAIN_SOURCE_MAX_BYTES,
  LISTING_TERRAIN_SOURCE_MAX_POINTS,
} from './listing-terrain-config';
import { PLOT_DRAWING_MAX_BYTES } from '../plot-outline/plot-outline-config';
import type { ListingTerrainRejection } from './listing-terrain-types';

/** Multipart field names. The browser sends nothing else. */
export const TERRAIN_UPLOAD_FIELDS = {
  /** The canonical survey source (`ListingTerrainSource`) as an `application/json` blob. */
  source: 'source',
  /** The Δ2 declaration (`TerrainSurveyDeclaration`) as a JSON string. */
  declaration: 'declaration',
  /** Optional: JSON array of the scene file ids the survey came from (DXF Viewer door) — provenance only. */
  sceneFileIds: 'sceneFileIds',
} as const;

/**
 * ADR-920 §14.11 Ζ3 — the multipart fields of «Confirm the plot outline» (`PUT` on the owner's terrain door).
 * 🔑 The browser names a CANDIDATE, never a ring: the server re-reads the drawing with the SAME Ζ1 core and takes the ring
 * from its own reading. A ring sent by a browser is a claim; a candidate the server found in the bytes is evidence.
 */
export const PLOT_OUTLINE_CONFIRM_FIELDS = {
  /** The surveyor's drawing (DXF or PDF) as uploaded — kept in the dossier as the human's document (Π3). */
  drawing: 'drawing',
  /** JSON `{ candidateId, showInListing }` — the candidate the human confirmed (Π4) and the public choice (Π9). */
  choice: 'plotOutline',
  /** Only for a DXF that declares no `$INSUNITS`: the unit the human confirmed (`m` | `mm` | `ft`), as for the points. */
  drawingUnit: 'drawingUnit',
} as const;

/**
 * The values the refusal messages interpolate (`terrain-survey:publish.refusals`) — DERIVED from the config, so the copy
 * never restates a number that could drift. Every screen that names a refusal passes exactly these (ADR-920 Β4.9).
 */
export const TERRAIN_REFUSAL_MESSAGE_LIMITS = {
  maxMegabytes: LISTING_TERRAIN_SOURCE_MAX_BYTES / (1024 * 1024),
  maxPoints: LISTING_TERRAIN_SOURCE_MAX_POINTS,
  maxTriangles: LISTING_TERRAIN_MAX_TRIANGLES,
  dxfMaxMegabytes: PLOT_DRAWING_MAX_BYTES.dxf / (1024 * 1024),
  pdfMaxMegabytes: PLOT_DRAWING_MAX_BYTES.pdf / (1024 * 1024),
} as const;

/** The only content type the door accepts for the source. */
export const TERRAIN_SOURCE_CONTENT_TYPE = 'application/json';

/** Every reason the door refuses — by name, never «something went wrong». */
export const TERRAIN_REFUSAL_CODES = [
  // The request body.
  'TERRAIN_SOURCE_REQUIRED',
  'TERRAIN_TYPE_UNSUPPORTED',
  'TERRAIN_SOURCE_EMPTY',
  'TERRAIN_SOURCE_TOO_LARGE',
  'TERRAIN_SOURCE_MALFORMED',
  // The Δ2 declaration.
  'TERRAIN_DECLARATION_INVALID',
  'TERRAIN_SURVEY_DATE_IN_FUTURE',
  // The property and the survey itself.
  // ADR-920 §14.13: το έδαφος θέλει ακίνητο που κατέχει το οικόπεδό του · ο όγκος θέλει γη.
  'TERRAIN_NO_OWN_GROUND',
  'TERRAIN_ENVELOPE_LAND_ONLY',
  'TERRAIN_INSUFFICIENT_SURFACE',
  'TERRAIN_EMPTY_AFTER_CLIP',
  'TERRAIN_TOO_DENSE',
  // The publication.
  'TERRAIN_PUBLICATION_NOT_CAPABLE',
  'TERRAIN_NO_DOSSIER',
  'TERRAIN_UPLOAD_FAILED',
  // The plot outline (ADR-920 §14.11 Ζ3): the drawing, the choice, and the confirmed outline of the dossier.
  'TERRAIN_DRAWING_REQUIRED',
  'TERRAIN_DRAWING_EMPTY',
  'TERRAIN_DRAWING_TYPE_UNSUPPORTED',
  'TERRAIN_DRAWING_DWG',
  'TERRAIN_DRAWING_TOO_LARGE',
  'TERRAIN_DRAWING_UNIT_REQUIRED',
  'TERRAIN_DRAWING_UNREADABLE',
  'TERRAIN_PLOT_OUTLINE_INVALID',
  'TERRAIN_PLOT_OUTLINE_NOT_IN_DRAWING',
  'TERRAIN_PLOT_OUTLINE_DISJOINT',
  'TERRAIN_PLOT_OUTLINE_UNREADABLE',
  'TERRAIN_CURRENT_SOURCE_UNREADABLE',
  // Changing the outline WITHOUT a new drawing (ADR-920 §14.11 Ζ3c — Π9 visibility · explicit removal).
  'TERRAIN_PLOT_OUTLINE_AMENDMENT_INVALID',
  'TERRAIN_PLOT_OUTLINE_NO_RELIEF',
  'TERRAIN_PLOT_OUTLINE_NONE',
  // The georeference (ADR-920 §14.12 phase Α): the declared coordinate system and the location consent.
  'TERRAIN_GEOREFERENCE_NO_RELIEF',
  'TERRAIN_GEOREFERENCE_OUTSIDE_AREA_OF_USE',
  'TERRAIN_GEOREFERENCE_FAR_FROM_LISTING',
  'TERRAIN_GEOREFERENCE_LISTING_POSITION_UNKNOWN',
  'TERRAIN_GEOREFERENCE_NOT_DECLARED',
] as const;

export type TerrainRefusalCode = (typeof TERRAIN_REFUSAL_CODES)[number];

const REFUSAL_CODES: ReadonlySet<string> = new Set(TERRAIN_REFUSAL_CODES);

/** Is what the server sent one of OUR refusal codes? */
export function isTerrainRefusalCode(value: unknown): value is TerrainRefusalCode {
  return typeof value === 'string' && REFUSAL_CODES.has(value);
}

/**
 * The builder's named rejection → the door's refusal code. Exhaustive: a new rejection in
 * `ListingTerrainRejection` breaks compilation here until it gets a code (and a human message).
 */
export function refusalOfTerrainRejection(reason: ListingTerrainRejection): TerrainRefusalCode {
  switch (reason) {
    case 'insufficient-surface':
      return 'TERRAIN_INSUFFICIENT_SURFACE';
    case 'empty-after-clip':
      return 'TERRAIN_EMPTY_AFTER_CLIP';
    case 'too-dense':
      return 'TERRAIN_TOO_DENSE';
  }
}
