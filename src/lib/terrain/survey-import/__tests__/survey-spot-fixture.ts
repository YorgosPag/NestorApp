/**
 * Κοινό fixture του τεκμηρίου υψομέτρων (ADR-920 §14.15 · ADR-866 §2.15 Φ3): ένα DXF που **περνά τον κριτή της πόρτας**.
 * Από το `dxf 6` το τεκμήριο μετρά μόνο ό,τι θα δημοσιευόταν — άρα το fixture πρέπει να είναι επιφάνεια, όχι δύο σημεία.
 *   • `$INSUNITS 6` (μέτρα): η μονάδα δηλωμένη, καμία απόφαση του ανθρώπου.
 *   • 4 POINT με Z σε τετράγωνο 20 m × 20 m, layer `SPOT` (ρίζα υψομέτρων) ⇒ δύο τρίγωνα.
 * Καταναλωτές: `survey-spot-evidence.test.ts` · `services/floorplans/__tests__/publish-raster.service.test.ts`.
 */

const point = (x: number, y: number, z: number): string[] =>
  ['0', 'POINT', '8', 'SPOT', '10', String(x), '20', String(y), '30', String(z)];

const HEADER_METRES = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC'];

/** Ένα τοπογραφικό DXF με τα δοσμένα σημεία (μέτρα), ως κείμενο. */
export function surveyDxfText(points: readonly (readonly [number, number, number])[], extra: readonly string[] = []): string {
  return [
    ...HEADER_METRES,
    '0', 'SECTION', '2', 'ENTITIES',
    ...points.flatMap(([x, y, z]) => point(x, y, z)),
    ...extra,
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');
}

/** Επιφάνεια που ο κριτής δέχεται: 4 υψόμετρα, 100,00–101,20 m. */
export const SURVEY_SURFACE: readonly (readonly [number, number, number])[] = [
  [0, 0, 100], [20, 0, 100.4], [20, 20, 101.2], [0, 20, 100.8],
];

/** Δύο σημεία: υψόμετρα, αλλά ΟΧΙ επιφάνεια — ο κριτής αρνείται ⇒ τεκμήριο 0 (κανόνας `dxf 6`). */
export const SURVEY_TWO_POINTS: readonly (readonly [number, number, number])[] = [[1, 2, 10.5], [3, 4, 11.25]];
