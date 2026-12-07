/**
 * @jest-environment jsdom
 */

/**
 * ADR-588 Φ3 — το `SpaceCoreFields` πάνω στο ΕΝΑ `LabeledSelect` (αντί του `OptionSelectField`). Κρίνονται:
 * - Σ1: η ετικέτα **ονομάζει** κάθε trigger (τύπος + λειτουργική κατάσταση) — πριν δεν είχε `htmlFor`.
 * - Σ2: κατάσταση `''` (αδήλωτη) ⇒ φαίνεται το placeholder, όχι κάποια επιλογή.
 * - Σ3: η επιλογή φτάνει στον setter ως η **δοσμένη** τιμή, και οι ετικέτες είναι τα μεταφρασμένα κλειδιά.
 * - Σ4: η λειτουργική κατάσταση φτάνει στον **δικό της** setter (όχι στου τύπου).
 */

import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { installPointerEvents } from '@/test-utils/pointer-event';
import type { OperationalStatusDraft } from '@/lib/spaces/space-operational-draft';

import { SpaceCoreFields } from '../SpaceCoreFields';

beforeAll(installPointerEvents);

type Kind = 'small' | 'large';

/**
 * Μεταφραστής που ΣΗΜΑΔΕΥΕΙ: η ετικέτα = `t(κλειδί)`. Ταυτοτικός `t` δεν ξεχωρίζει «μεταφράστηκε» από «μπήκε
 * ωμό το `labelKey`» (μετάλλαξη Μ5 επιβίωνε)· με το σημάδι το test βλέπει ΚΑΙ ποιο κλειδί ΚΑΙ ότι πέρασε από το `t`.
 */
const t = (key: string): string => `t(${key})`;

const KINDS = [
  { value: 'small', labelKey: 'general.types.small' },
  { value: 'large', labelKey: 'general.types.large' },
] as const;

function renderFields(status: OperationalStatusDraft = '') {
  const onType = jest.fn<void, [Kind]>();
  const onStatus = jest.fn<void, [OperationalStatusDraft]>();
  render(
    <SpaceCoreFields<Kind>
      t={t}
      type={{ value: 'small', options: KINDS, onChange: onType }}
      operationalStatus={{ value: status, onChange: onStatus }}
      area={{ value: '', onChange: jest.fn() }}
    />,
  );
  return { onType, onStatus };
}

describe('SpaceCoreFields', () => {
  it('Σ1: κάθε trigger παίρνει το όνομά του από την ετικέτα', () => {
    renderFields();
    expect(screen.getByRole('combobox', { name: 't(general.fields.type)' })).toHaveTextContent('t(general.types.small)');
    expect(screen.getByRole('combobox', { name: 't(properties-enums:unitStatus.operational)' })).toBeInTheDocument();
  });

  it("Σ2: κατάσταση '' ⇒ φαίνεται το placeholder", () => {
    renderFields('');
    expect(screen.getByRole('combobox', { name: 't(properties-enums:unitStatus.operational)' }))
      .toHaveTextContent('t(properties-enums:unitStatus.undeclared)');
  });

  it('Σ3: η επιλογή φτάνει στον setter ως η δοσμένη τιμή', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { onType } = renderFields();
    await user.click(screen.getByRole('combobox', { name: 't(general.fields.type)' }));
    await user.click(await screen.findByRole('option', { name: 't(general.types.large)' }));
    expect(onType).toHaveBeenCalledTimes(1);
    expect(onType).toHaveBeenCalledWith('large');
  });

  it('Σ4: η λειτουργική κατάσταση φτάνει στον ΔΙΚΟ της setter, με μεταφρασμένες ετικέτες', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { onType, onStatus } = renderFields('');
    await user.click(screen.getByRole('combobox', { name: 't(properties-enums:unitStatus.operational)' }));
    await user.click(await screen.findByRole('option', { name: 't(properties-enums:operationalStatus.ready)' }));
    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenCalledWith('ready');
    expect(onType).not.toHaveBeenCalled();
  });
});
