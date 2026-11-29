// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/lib/color/hex-parse.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:230fd540fcaf11eb9976cc9bf13ad60ef775aac80d8402b58a661f613aa838b5

/**
 * @fileoverview **`#rgb` / `#rrggbb` → κανάλια 0..255** — ο ΕΝΑΣ αναλυτής hex, χωρίς καμία εξάρτηση.
 * @module lib/color/hex-parse
 *
 * Ζει χωριστά από το `color-math` (που τον ξαναεξάγει) ώστε να **προβάλλεται** αυτούσιος στα Cloud Functions
 * (ADR-874): ο κανόνας μελανιού του χαρτιού (`lib/color/paper-ink`) τον χρειάζεται και στη μικρογραφία DXF του server.
 * ⚠️ Φορητό: **καμία** εισαγωγή.
 */

/** Κανάλια χρώματος 0..255. */
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** `#rgb` ή `#rrggbb` (με ή χωρίς `#`) → κανάλια· οτιδήποτε άλλο ⇒ `null`. */
export function parseHex(hex: string): Rgb | null {
  const m = hex.trim().replace(/^#/, '');
  if (m.length === 3) {
    const r = parseInt(m[0] + m[0], 16);
    const g = parseInt(m[1] + m[1], 16);
    const b = parseInt(m[2] + m[2], 16);
    if ([r, g, b].some(Number.isNaN)) return null;
    return { r, g, b };
  }
  if (m.length === 6) {
    const r = parseInt(m.slice(0, 2), 16);
    const g = parseInt(m.slice(2, 4), 16);
    const b = parseInt(m.slice(4, 6), 16);
    if ([r, g, b].some(Number.isNaN)) return null;
    return { r, g, b };
  }
  return null;
}
