'use client';

/**
 * @module chart-card/ChartCardDataTable
 * @enterprise ADR-710 — The text equivalent of the plot (WCAG 1.1.1).
 *
 * Derived entirely from the card's series description, so it cannot drift from what
 * is drawn: the same `key` feeds the mark and the column, and the same
 * `formatValue` feeds the axis tick and the cell.
 *
 * It is a native `<details>` disclosure rather than a visually-hidden block. Hiding it
 * would satisfy a screen reader and no one else; the measured palette (ADR-710 §4) has
 * two light-mode steps under 3:1 against the card surface, and that relief is owed to
 * sighted low-contrast readers too. Native `<details>` also means the toggle is
 * keyboard-operable with no JavaScript and no focus management of ours.
 */

import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { InfoTableHead } from '@/components/ui/InfoLabel';
import '@/lib/design-system';
import { readChartField, readChartNumber, useChartCard } from './chart-card-context';
import { seriesValueFormatter } from './chart-card-series';
import { chartTableRows } from './chart-card-table-rows';

/** What a cell shows when the series has no value at that category. */
const MISSING_VALUE = '—';

/**
 * The table scrolls inside its own box, header pinned, instead of pushing the page
 * down by a row per day (Highcharts "View data table", GA tables). The scroll box is
 * the Table's own wrapper, so the sticky header sticks to the box that scrolls.
 */
const SCROLL_BOX = 'mt-2 max-h-80 overflow-y-auto';
const STICKY_HEAD = 'sticky top-0 z-[1] bg-card';

export interface ChartCardDataTableProps {
  /** Sentence describing what the plot shows. Falls back to the generic caption. */
  readonly caption?: string;
  /**
   * Collapse consecutive rows that show the same values into one ranged row.
   * ⚠️ Only for an ORDERED category axis (days, weeks) — see `chart-card-table-rows.ts`.
   */
  readonly collapseRuns?: boolean;
}

export function ChartCardDataTable({ caption, collapseRuns = false }: ChartCardDataTableProps) {
  const { t } = useTranslation('common');
  const {
    series,
    data,
    categoryKey,
    categoryLabel,
    categoryDescription,
    formatValue,
    formatCategory,
  } = useChartCard();

  if (data.length === 0) return null;

  const rows = chartTableRows(
    data.map((datum) => readChartField(datum, categoryKey)),
    (index) =>
      series.map((entry) => {
        const datum = data[index];
        // A point the series does not have is not the same as a zero: the plot draws
        // nothing there, so the table says nothing there.
        return readChartField(datum, entry.key) == null
          ? MISSING_VALUE
          : seriesValueFormatter(entry, formatValue)(readChartNumber(datum, entry.key));
      }),
    collapseRuns,
  );

  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
        {t('chart.showDataTable')}
      </summary>
      <Table containerClassName={SCROLL_BOX}>
        <TableCaption>{caption ?? t('chart.dataTableCaption')}</TableCaption>
        <TableHeader className={STICKY_HEAD}>
          <TableRow>
            {/* The explanation travels with the series description, so the word
                "forward rate" means the same thing here as anywhere else the card
                names it. Without a description the header renders plain — the
                affordance appears only when there is something to say. */}
            <InfoTableHead label={categoryLabel} tooltip={categoryDescription} />
            {series.map((entry) => (
              <InfoTableHead
                key={entry.key}
                label={entry.label}
                tooltip={entry.description}
                className="text-right"
              />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableHead scope="row" className="font-normal">
                {row.to === null
                  ? formatCategory(row.from)
                  : t('chart.categoryRange', {
                      from: formatCategory(row.from),
                      to: formatCategory(row.to),
                    })}
              </TableHead>
              {row.cells.map((cell, index) => (
                <TableCell key={series[index]?.key ?? index} className="text-right tabular-nums">
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </details>
  );
}
