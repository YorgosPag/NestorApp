/**
 * @fileoverview **Ένα εύρος bytes του HTTP** (RFC 9110 §14) — ο ΕΝΑΣ parser `Range`, ουδέτερος ως προς την πηγή.
 * @module lib/http/byte-range
 *
 * 🔑 Μετακινήθηκε από το `lib/storage/storage-object-stream` (ADR-860 §Ε2 · ADR-957 §3.19): τον χρειάζονται πλέον
 *    **δύο** πηγές — ο κάδος (μέσα περιήγησης, αρχεία) και ο δίσκος (`public/` με πολιτική κρυφής μνήμης,
 *    `server/static-assets`). Δεύτερος parser θα απέκλινε στις ακραίες περιπτώσεις (`bytes=-0`, `bytes=a-` πέρα από
 *    το τέλος), που είναι ακριβώς εκεί όπου ένα `416` γίνεται `200` ή το αντίστροφο.
 * ⚠️ **Ένα εύρος μόνο**: τα πολλαπλά (`multipart/byteranges`) αγνοούνται ⇒ `200` ολόκληρο — επιτρεπτό από το RFC.
 */

export interface ByteRange {
  readonly start: number;
  readonly end: number;
}

/** `bytes=a-b` · `bytes=a-` · `bytes=-n` — ένα εύρος μόνο· οτιδήποτε άλλο ⇒ `null` (αγνοείται, `200`). */
export function parseByteRange(header: string | null, totalSize: number): ByteRange | 'unsatisfiable' | null {
  const match = header === null ? null : /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (match === null) return null;
  const [, from, to] = match;
  if (from === '' && to === '') return null;
  if (from === '') {
    const suffix = Number(to);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(0, totalSize - suffix), end: totalSize - 1 };
  }
  const start = Number(from);
  const end = to === '' ? totalSize - 1 : Math.min(Number(to), totalSize - 1);
  return start >= totalSize || start > end ? 'unsatisfiable' : { start, end };
}

/** Η τιμή του `Content-Range` για ένα σερβιρισμένο εύρος (`206`). */
export function contentRangeHeader(range: ByteRange, totalSize: number): string {
  return `bytes ${range.start}-${range.end}/${totalSize}`;
}

/** Η τιμή του `Content-Range` για ανικανοποίητο εύρος (`416`). */
export function unsatisfiedRangeHeader(totalSize: number): string {
  return `bytes */${totalSize}`;
}
