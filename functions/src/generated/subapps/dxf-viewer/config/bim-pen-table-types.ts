// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/config/bim-pen-table-types.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:004643ff1356e53aba0eb2ef9bd53f72143e8357c6be15053aa12babda803c6d

/**
 * ADR-375 Phase C.1 — BIM Pen Table override types.
 *
 * Sparse override map: only changed cells are stored.
 * `buildEffectivePenTable` merges overrides onto `PEN_TABLE_MM` defaults.
 */
import { LINEWEIGHT_ISO_VALUES, type ConcreteLineweightMm } from './lineweight-iso-catalog';
import { PEN_TABLE_MM, type PenIndex } from './bim-pen-table';

/**
 * Sparse overrides: penIndex (1-based) → scale column index (0-based) → mm value.
 * Only changed cells need to be stored — absent cells fall back to PEN_TABLE_MM.
 */
export type PenTableOverrides = Partial<Record<PenIndex, Partial<Record<number, ConcreteLineweightMm>>>>;

/** Full resolved 16×6 table — every cell has a concrete value. */
export type EffectivePenTable = ReadonlyArray<ReadonlyArray<ConcreteLineweightMm>>;

/** Returns true when mm is a valid ISO 128-20 lineweight value. */
export function isValidPenMm(mm: number): mm is ConcreteLineweightMm {
  return LINEWEIGHT_ISO_VALUES.some((v) => Math.abs(v - mm) < 0.005);
}

/**
 * ADR-922 §3.15 B0 — the stored `overrides` map as **untrusted input** (read by the server straight from
 * `dxf_viewer_pen_tables/{companyId}`). Keeps only well-formed cells: pen 1…16, scale column within the
 * table, value on the ISO 128-20 catalogue. A malformed cell falls back to its `PEN_TABLE_MM` default
 * instead of reaching the plot as `NaN` or a 40 mm stroke. `null` ⇒ nothing usable (= defaults).
 */
export function penTableOverridesFromUnknown(raw: unknown): PenTableOverrides | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const out: Partial<Record<PenIndex, Partial<Record<number, ConcreteLineweightMm>>>> = {};
  let kept = 0;
  for (const [penKey, cells] of Object.entries(raw as Record<string, unknown>)) {
    const pen = Number(penKey);
    if (!Number.isInteger(pen) || pen < 1 || pen > PEN_TABLE_MM.length) continue;
    if (typeof cells !== 'object' || cells === null) continue;
    const row: Partial<Record<number, ConcreteLineweightMm>> = {};
    for (const [colKey, mm] of Object.entries(cells as Record<string, unknown>)) {
      const col = Number(colKey);
      const width = PEN_TABLE_MM[pen - 1].length;
      if (!Number.isInteger(col) || col < 0 || col >= width) continue;
      if (typeof mm !== 'number' || !isValidPenMm(mm)) continue;
      row[col] = mm;
      kept += 1;
    }
    if (Object.keys(row).length > 0) out[pen as PenIndex] = row;
  }
  return kept > 0 ? out : null;
}

/** Merge sparse overrides onto PEN_TABLE_MM defaults → full 16×6 table. */
export function buildEffectivePenTable(overrides?: PenTableOverrides | null): EffectivePenTable {
  if (!overrides) return PEN_TABLE_MM;
  return PEN_TABLE_MM.map((row, i) => {
    const penIdx = (i + 1) as PenIndex;
    const penOverrides = overrides[penIdx];
    if (!penOverrides) return row;
    return row.map((val, colIdx) => penOverrides[colIdx] ?? val);
  }) as EffectivePenTable;
}

/** Check if any cell in the overrides for the given pen/col differs from default. */
export function isOverridden(
  overrides: PenTableOverrides | null,
  penIdx: PenIndex,
  colIdx: number,
): boolean {
  return overrides?.[penIdx]?.[colIdx] !== undefined;
}
