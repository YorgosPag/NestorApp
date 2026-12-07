/**
 * @jest-environment jsdom
 */

/**
 * ADR-923 §5.5.2 Β4 Δ1 — ο τιμοκατάλογος μιας παρτίδας PDF, πάνω στο ΕΝΑ `LabeledSelect`:
 * - Π1: η εστίαση που ζήτησε το popover (Β8 βήμα Β) φτάνει στο **trigger** (το `id` ζει εκεί), μία φορά.
 * - Π2: «Χωρίς τιμοκατάλογο» ⇒ `onChange(null)` — ποτέ η δηλωμένη τιμή `none` προς τα έξω.
 * - Π3: πρόχειρη έκδοση ⇒ `onChange(<id>)`.
 * - Π4: έκδοση που δεν είναι πια πρόχειρη μένει **ορατή** ως τρέχουσα επιλογή, ποτέ σιωπηλό κενό.
 * - Π5: χωρίς δικαίωμα τιμολόγησης ⇒ ούτε το πεδίο (ξένο ≡ ανύπαρκτο).
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ImportBatchWire } from '@/subapps/catalog/types/catalog-import-requests';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'el' } }),
}));

let mockAccess: 'granted' | 'denied' = 'granted';
jest.mock('../../shared/catalog-neutral-hooks', () => ({
  ...jest.requireActual<typeof import('../../shared/catalog-neutral-hooks')>('../../shared/catalog-neutral-hooks'),
  useCatalogAccess: () => mockAccess,
}));

jest.mock('../use-import-target', () => ({
  usePriceVersions: () => [{ value: 'v-draft', label: 'Χονδρική · 3' }],
}));

import { installPointerEvents } from '@/test-utils/pointer-event';

import { ImportPriceTarget } from '../ImportPriceTarget';

beforeAll(installPointerEvents);
beforeEach(() => { mockAccess = 'granted'; });

const FIELD = 'batch.priceTarget';

/**
 * Το στοιχείο διαβάζει ΜΟΝΟ `id` · `sourceKind` · `target` — το υπόλοιπο σχήμα της παρτίδας (δεκάδες πεδία ανάγνωσης) δεν
 * αφορά τον έλεγχο. Ο `satisfies` κρατά αυτά τα τρία τυπωμένα· το ΕΝΑ δηλωμένο cast ολοκληρώνει τον τύπο του prop.
 */
function batchWith(priceListVersionId: string | null): ImportBatchWire {
  const read = {
    id: 'batch-1',
    sourceKind: 'pdf',
    target: { purpose: 'attributes', familyId: 'fam-1', variantSchemeCode: null, categoryIds: [], priceListVersionId },
  } satisfies Pick<ImportBatchWire, 'id' | 'sourceKind' | 'target'>;
  return read as unknown as ImportBatchWire;
}

function renderTarget(priceListVersionId: string | null, extra: { focusRequested?: boolean; onFocusDone?: () => void } = {}) {
  const onChange = jest.fn<void, [string | null]>();
  render(<ImportPriceTarget batch={batchWith(priceListVersionId)} disabled={false} onChange={onChange} {...extra} />);
  return { onChange };
}

describe('ImportPriceTarget', () => {
  it('Π1: η ζητημένη εστίαση φτάνει στο trigger, μία φορά', () => {
    const onFocusDone = jest.fn();
    renderTarget(null, { focusRequested: true, onFocusDone });
    expect(screen.getByRole('combobox', { name: FIELD })).toHaveFocus();
    expect(onFocusDone).toHaveBeenCalledTimes(1);
  });

  it('Π2: «Χωρίς τιμοκατάλογο» ⇒ onChange(null)', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { onChange } = renderTarget('v-draft');
    await user.click(screen.getByRole('combobox', { name: FIELD }));
    await user.click(await screen.findByRole('option', { name: 'batch.priceTargetNone' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('Π3: πρόχειρη έκδοση ⇒ onChange(id)', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { onChange } = renderTarget(null);
    await user.click(screen.getByRole('combobox', { name: FIELD }));
    await user.click(await screen.findByRole('option', { name: 'Χονδρική · 3' }));
    expect(onChange).toHaveBeenCalledWith('v-draft');
  });

  it('Π4: μη πρόχειρη έκδοση μένει ορατή ως τρέχουσα επιλογή', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderTarget('v-published');
    const trigger = screen.getByRole('combobox', { name: FIELD });
    expect(trigger).toHaveTextContent('v-published');
    await user.click(trigger);
    expect(await screen.findByRole('option', { name: 'v-published' })).toBeInTheDocument();
  });

  it('Π5: χωρίς δικαίωμα τιμολόγησης ⇒ κανένα πεδίο', () => {
    mockAccess = 'denied';
    renderTarget(null);
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
