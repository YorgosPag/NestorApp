/**
 * ADR-920 §14.15 — η οθόνη «Layers υψομέτρων»: πρόταση με λόγο, οικογένειες ετικετών (μοτίβο Carlson «Prefix Filter»),
 * ακραία δηλωμένα. Πάνω στην ΠΡΑΓΜΑΤΙΚΗ απογραφή (ψεύτικες μόνο οι λέξεις).
 */

import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';

import { scanDxfSurvey } from '@/lib/terrain/survey-import/dxf-survey-points';
import { proposedDxfSurveyChoice, surveyLayerCensusOf, type DxfSurveyChoice } from '@/lib/terrain/survey-import/survey-layers';

import { SurveyLayerPicker } from '../SurveyLayerPicker';

jest.mock('@/i18n/hooks/useTranslation', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}::${JSON.stringify(params)}` : key);
  return { useTranslation: () => ({ t, isNamespaceReady: true, i18n: { language: 'el' } }) };
});

const NS = 'terrain-survey:layers';
const text = (layer: string, x: number, label: string): string =>
  ['0', 'TEXT', '8', layer, '10', String(x), '20', '1', '1', label].join('\n');
const scanOf = (records: readonly string[]) =>
  scanDxfSurvey(['0', 'SECTION', '2', 'ENTITIES', ...records, '0', 'ENDSEC', '0', 'EOF'].join('\n'));

const TWO_FAMILIES = scanOf([
  text('ΥΨΟΜΕΤΡΑ', 1, 'Ηκρ.=95.78'), text('ΥΨΟΜΕΤΡΑ', 2, 'Ηκρ.=95.61'), text('ΥΨΟΜΕΤΡΑ', 3, 'Η=95.66'),
  text('ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ', 9, '190435307001'),
]);

function renderPicker(choice: DxfSurveyChoice, scan = TWO_FAMILIES) {
  const onLayer = jest.fn();
  const onPrefix = jest.fn();
  render(
    <SurveyLayerPicker census={surveyLayerCensusOf(scan)} choice={choice} onLayer={onLayer} onPrefix={onPrefix}
      onIncludeOutliers={jest.fn()} />,
  );
  return { onLayer, onPrefix };
}

describe('SurveyLayerPicker — label families', () => {
  it('offers every family of the chosen layers, with its count, ALL ticked by default', () => {
    renderPicker(proposedDxfSurveyChoice(TWO_FAMILIES));
    const curb = screen.getByLabelText(`${NS}.prefixes.item::${JSON.stringify({ prefix: 'Ηκρ.=', count: 2 })}`);
    const ground = screen.getByLabelText(`${NS}.prefixes.item::${JSON.stringify({ prefix: 'Η=', count: 1 })}`);
    expect(curb).toBeChecked();
    expect(ground).toBeChecked();
  });

  it('unticking a family reports it — the hook adds it to `excludedPrefixes`', () => {
    const { onPrefix } = renderPicker(proposedDxfSurveyChoice(TWO_FAMILIES));
    fireEvent.click(screen.getByLabelText(`${NS}.prefixes.item::${JSON.stringify({ prefix: 'Ηκρ.=', count: 2 })}`));
    expect(onPrefix).toHaveBeenCalledWith('Ηκρ.=', false);
  });

  it('an excluded family shows unticked', () => {
    renderPicker({ ...proposedDxfSurveyChoice(TWO_FAMILIES), excludedPrefixes: ['Η='] });
    expect(screen.getByLabelText(`${NS}.prefixes.item::${JSON.stringify({ prefix: 'Η=', count: 1 })}`)).not.toBeChecked();
  });

  it('names the bare-number family in words, never an empty label', () => {
    renderPicker({ layers: ['ΥΨΟΜΕΤΡΑ', 'ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ'], excludedPrefixes: [], includeOutliers: false });
    expect(screen.getByLabelText(`${NS}.prefixes.item::${JSON.stringify({ prefix: `${NS}.prefixes.bare`, count: 1 })}`))
      .toBeInTheDocument();
  });

  it('stays silent with a single family — nothing to choose', () => {
    const one = scanOf([text('ΥΨΟΜΕΤΡΑ', 1, 'Η=95.66'), text('ΥΨΟΜΕΤΡΑ', 2, 'Η=95.70')]);
    renderPicker(proposedDxfSurveyChoice(one), one);
    expect(screen.queryByText(`${NS}.prefixes.title`)).not.toBeInTheDocument();
  });
});

describe('SurveyLayerPicker — layers', () => {
  it('ticks only the proposed layer and reports a change', () => {
    const { onLayer } = renderPicker(proposedDxfSurveyChoice(TWO_FAMILIES));
    expect(screen.getByLabelText('ΥΨΟΜΕΤΡΑ')).toBeChecked();
    const kaek = screen.getByLabelText('ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ');
    expect(kaek).not.toBeChecked();
    fireEvent.click(kaek);
    expect(onLayer).toHaveBeenCalledWith('ΑΡΙΘΜΟΙ_ΟΙΚΟΠΕΔΩΝ', true);
  });

  it('says so when no layer is chosen', () => {
    renderPicker({ layers: [], excludedPrefixes: [], includeOutliers: false });
    expect(screen.getByRole('alert')).toHaveTextContent(`${NS}.noneSelected`);
  });
});
