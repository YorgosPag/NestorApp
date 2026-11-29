/**
 * @module chart-card/chart-card-table-rows
 * @enterprise ADR-710 — The rows of the plot's text equivalent.
 *
 * A pure function, so the one decision it makes — "are these two rows saying the same
 * thing?" — is testable without rendering a chart.
 *
 * ## Why runs collapse, and why only when the caller says so
 *
 * A 90-day series of a new listing is 88 identical rows ("—" before counting started,
 * then 0). Read aloud, that is 88 times "zero": the table exists for screen-reader and
 * low-contrast readers, and for them the repetition is the opposite of an equivalent.
 * Collapsing consecutive equal rows into one ranged row ("1 Sep – 27 Nov · —") keeps
 * every value and drops only the repetition.
 *
 * ⚠️ It is valid **only on an ordered axis** (days, weeks). On a categorical axis
 * ("Property A, B, C") two neighbours are not a range, and "A – C · 0" would claim a
 * relation the data does not have. Hence opt-in, never inferred.
 */

/** One row of the data table: a category, or a range of consecutive categories. */
export interface ChartTableRow {
  /** Stable key: the first category of the row and its position. */
  readonly key: string;
  /** The (first) category of the row, as stored on the datum. */
  readonly from: unknown;
  /** The last category of a collapsed range; `null` for a single category. */
  readonly to: unknown;
  /** The displayed text of each series cell, in series order. */
  readonly cells: readonly string[];
}

/** Two rows say the same thing when every cell shows the same text. */
function sameCells(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((cell, index) => cell === b[index]);
}

/**
 * Builds the table rows from per-datum categories and cell texts.
 *
 * Equality is judged on the **displayed** text, not the raw value: the table promises
 * what the reader sees, and two values that print the same are the same to the reader.
 */
export function chartTableRows(
  categories: readonly unknown[],
  cellsOf: (index: number) => readonly string[],
  collapseRuns: boolean,
): ChartTableRow[] {
  const rows: ChartTableRow[] = [];
  categories.forEach((category, index) => {
    const cells = cellsOf(index);
    const previous = rows[rows.length - 1];
    if (collapseRuns && previous !== undefined && sameCells(previous.cells, cells)) {
      rows[rows.length - 1] = { ...previous, to: category };
      return;
    }
    rows.push({ key: `${String(category)}-${index}`, from: category, to: null, cells });
  });
  return rows;
}
