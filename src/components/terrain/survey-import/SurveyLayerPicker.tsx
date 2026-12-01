'use client';

/**
 * @fileoverview **Ποια layers του σχεδίου κρατούν υψόμετρα** — η πρόταση, με τον λόγο της, και η επιβεβαίωση του ανθρώπου
 *   (ADR-920 §14.15).
 * @related lib/terrain/survey-import/survey-layers (απογραφή + κανόνας πρότασης — η λογική) · hooks/listings/useTerrainSurveyImport
 *   (`layers` · `setLayer`) · ./SurveyColumnMapTable (η ίδια ερώτηση για τον δρόμο του πίνακα)
 * @module components/terrain/survey-import/SurveyLayerPicker
 *
 * 🔑 **Εκεί όπου οι μεγάλοι σιωπούν**: Civil 3D / Carlson / TBC αφήνουν τον άνθρωπο να διαλέξει, αλλά δεν λένε ποιο
 *   προτείνουν ούτε τι έμεινε έξω. Εδώ κάθε layer λέει **πόσα** υψόμετρα έχει, **σε ποιο εύρος** (ένα ΚΑΕΚ 190435307001
 *   φαίνεται αμέσως δίπλα σε υψόμετρα 120–135) και **γιατί** προτείνεται ή όχι.
 * 🔑 **Οικογένειες ετικετών** (`Ηκρ.=` · `Η=`): το Carlson τις φιλτράρει με «Prefix Filter» που ο άνθρωπος γράφει από μνήμης·
 *   εδώ μετρώνται και προσφέρονται με πλήθος — όλες μέσα, όπως το κενό φίλτρο του Carlson.
 * 🔑 **Μόνο παρουσίαση** — καμία κατάσταση· το εύρος σε μονάδες αρχείου (όπως γράφτηκαν), θεματικά tokens, κείμενο ≥ 12 px.
 */

import React from 'react';

import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatNumber } from '@/lib/intl-formatting';
import {
  surveyPrefixCensusOf, type DxfSurveyChoice, type SurveyLayerCensus, type SurveyPrefixCount,
} from '@/lib/terrain/survey-import/survey-layers';

const NS = 'terrain-survey:layers';

export interface SurveyLayerPickerProps {
  readonly census: readonly SurveyLayerCensus[];
  readonly choice: DxfSurveyChoice;
  readonly disabled?: boolean;
  readonly onLayer: (layer: string, included: boolean) => void;
  readonly onPrefix: (prefix: string, included: boolean) => void;
  readonly onIncludeOutliers: (included: boolean) => void;
}

/** Ο λόγος του layer σε μία φράση: η ισχυρότερη ένδειξη, ή «χωρίς ένδειξη». */
function ReasonText({ row }: { readonly row: SurveyLayerCensus }) {
  const { t } = useTranslation('terrain-survey');
  const reason = row.evidence[0] ?? 'none';
  return <>{t(`${NS}.evidence.${reason}`)}</>;
}

const Z_FORMAT = { maximumFractionDigits: 2 } as const;

function zRangeText(row: SurveyLayerCensus): string {
  return row.zMin === row.zMax
    ? formatNumber(row.zMin, Z_FORMAT)
    : `${formatNumber(row.zMin, Z_FORMAT)} – ${formatNumber(row.zMax, Z_FORMAT)}`;
}

/** Οι ακραίες τιμές ενός layer, όπως γράφτηκαν στο σχέδιο (λίγες: δείχνονται όλες). */
function outliersText(values: readonly number[]): string {
  return values.map((value) => formatNumber(value, Z_FORMAT)).join(', ');
}

function OutlierNote({ values }: { readonly values: readonly number[] }) {
  const { t } = useTranslation('terrain-survey');
  return (
    <span className="block text-muted-foreground">
      {t(`${NS}.outliers.inLayer`, { count: values.length, values: outliersText(values) })}
    </span>
  );
}

/**
 * Τα ακραία υψόμετρα των επιλεγμένων layers — δηλωμένα με αριθμό και τιμή, **εκτός** από προεπιλογή (μοιάζουν με λάθος
 * γραφής), με τον άνθρωπο να μπορεί να τα κρατήσει. Σιωπά όταν δεν υπάρχουν.
 */
function OutlierChoice({ census, choice, disabled, onIncludeOutliers }: {
  readonly census: readonly SurveyLayerCensus[];
  readonly choice: DxfSurveyChoice;
  readonly disabled: boolean;
  readonly onIncludeOutliers: SurveyLayerPickerProps['onIncludeOutliers'];
}) {
  const { t } = useTranslation('terrain-survey');
  const id = React.useId();
  const chosen = new Set(choice.layers);
  const count = census.filter((row) => chosen.has(row.layer)).reduce((sum, row) => sum + row.outlierZ.length, 0);
  if (count === 0) return null;
  return (
    <p className="m-0 flex items-center gap-2 text-sm text-foreground">
      <Checkbox id={id} checked={choice.includeOutliers} disabled={disabled}
        onCheckedChange={(state) => onIncludeOutliers(state === true)} />
      <label htmlFor={id}>{t(`${NS}.outliers.keep`, { count })}</label>
    </p>
  );
}

function PrefixItem({ id, entry, included, disabled, onPrefix }: {
  readonly id: string;
  readonly entry: SurveyPrefixCount;
  readonly included: boolean;
  readonly disabled: boolean;
  readonly onPrefix: SurveyLayerPickerProps['onPrefix'];
}) {
  const { t } = useTranslation('terrain-survey');
  const name = entry.prefix === '' ? t(`${NS}.prefixes.bare`) : entry.prefix;
  return (
    <li className="flex items-center gap-2">
      <Checkbox id={id} checked={included} disabled={disabled} onCheckedChange={(state) => onPrefix(entry.prefix, state === true)} />
      <label htmlFor={id} className="break-all">{t(`${NS}.prefixes.item`, { prefix: name, count: entry.spots })}</label>
    </li>
  );
}

/**
 * Οι οικογένειες ετικετών των επιλεγμένων layers (`Ηκρ.=` κράσπεδο · `Η=` έδαφος) — μοτίβο Carlson «Prefix Filter», όλες
 * μέσα από προεπιλογή. Σιωπά όταν υπάρχει μόνο μία: τίποτα να διαλέξει ο άνθρωπος.
 */
function PrefixChoice({ census, choice, disabled, onPrefix }: {
  readonly census: readonly SurveyLayerCensus[];
  readonly choice: DxfSurveyChoice;
  readonly disabled: boolean;
  readonly onPrefix: SurveyLayerPickerProps['onPrefix'];
}) {
  const { t } = useTranslation('terrain-survey');
  const baseId = React.useId();
  const prefixes = surveyPrefixCensusOf(census, choice);
  if (prefixes.length < 2) return null;
  const excluded = new Set(choice.excludedPrefixes);
  return (
    <fieldset className="m-0 flex flex-col gap-1 border-0 p-0 text-sm text-foreground">
      <legend className="p-0 font-semibold">{t(`${NS}.prefixes.title`)}</legend>
      <p className="m-0 text-xs text-muted-foreground">{t(`${NS}.prefixes.hint`)}</p>
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
        {prefixes.map((entry, index) => (
          <PrefixItem key={entry.prefix} id={`${baseId}-prefix-${index}`} entry={entry}
            included={!excluded.has(entry.prefix)} disabled={disabled} onPrefix={onPrefix} />
        ))}
      </ul>
    </fieldset>
  );
}

function LayerRow({ id, row, included, disabled, onLayer }: {
  /** Ασφαλές id για το `label` — το όνομα layer μπορεί να έχει κενά. */
  readonly id: string;
  readonly row: SurveyLayerCensus;
  readonly included: boolean;
  readonly disabled: boolean;
  readonly onLayer: SurveyLayerPickerProps['onLayer'];
}) {
  return (
    <tr>
      <th scope="row" className="border-t border-border px-1.5 py-1 text-left font-normal">
        <span className="flex items-center gap-2">
          <Checkbox id={id} checked={included} disabled={disabled} onCheckedChange={(state) => onLayer(row.layer, state === true)} />
          <label htmlFor={id} className="break-all">{row.layer}</label>
        </span>
      </th>
      <td className="border-t border-border px-1.5 py-1 text-right tabular-nums">{formatNumber(row.spots)}</td>
      <td className="border-t border-border px-1.5 py-1 text-right tabular-nums">
        <span className="whitespace-nowrap">{zRangeText(row)}</span>
        {row.outlierZ.length > 0 && <OutlierNote values={row.outlierZ} />}
      </td>
      <td className="border-t border-border px-1.5 py-1 text-muted-foreground"><ReasonText row={row} /></td>
    </tr>
  );
}

export function SurveyLayerPicker({ census, choice, disabled = false, onLayer, onPrefix, onIncludeOutliers }: SurveyLayerPickerProps) {
  const { t } = useTranslation('terrain-survey');
  const baseId = React.useId();
  const headingId = `${baseId}-heading`;
  const chosen = new Set(choice.layers);
  return (
    <section className="flex flex-col gap-2" aria-labelledby={headingId}>
      <header className="flex flex-col gap-0.5">
        <h5 id={headingId} className="m-0 text-sm font-semibold">{t(`${NS}.title`)}</h5>
        <p className="m-0 text-xs text-muted-foreground">{t(`${NS}.hint`)}</p>
      </header>
      <section className="max-h-80 overflow-auto rounded border border-border" aria-label={t(`${NS}.caption`)}>
        <table className="w-full border-collapse text-xs">
          <caption className="sr-only">{t(`${NS}.caption`)}</caption>
          <thead>
            <tr className="bg-muted">
              <th scope="col" className="sticky top-0 bg-muted p-1.5 text-left font-semibold">{t(`${NS}.columns.layer`)}</th>
              <th scope="col" className="sticky top-0 bg-muted p-1.5 text-right font-semibold">{t(`${NS}.columns.spots`)}</th>
              <th scope="col" className="sticky top-0 bg-muted p-1.5 text-right font-semibold">{t(`${NS}.columns.range`)}</th>
              <th scope="col" className="sticky top-0 bg-muted p-1.5 text-left font-semibold">{t(`${NS}.columns.reason`)}</th>
            </tr>
          </thead>
          <tbody>
            {census.map((row, index) => (
              <LayerRow key={row.layer} id={`${baseId}-layer-${index}`} row={row} included={chosen.has(row.layer)} disabled={disabled} onLayer={onLayer} />
            ))}
          </tbody>
        </table>
      </section>
      <PrefixChoice census={census} choice={choice} disabled={disabled} onPrefix={onPrefix} />
      <OutlierChoice census={census} choice={choice} disabled={disabled} onIncludeOutliers={onIncludeOutliers} />
      {choice.layers.length === 0 && <p role="alert" className="m-0 text-sm text-foreground">{t(`${NS}.noneSelected`)}</p>}
    </section>
  );
}
