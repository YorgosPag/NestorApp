/**
 * @jest-environment jsdom
 */

/**
 * ADR-884 §4.10 — το ΕΝΑ «ετικέτα + Radix Select» (`shared/forms/LabeledSelect`). Κρίνονται οι υποσχέσεις της κεφαλίδας:
 * - Λ1: η ετικέτα **ονομάζει** το trigger (`htmlFor` → `id` του `SelectTrigger`, όχι του περιέκτη).
 * - Λ2: `value: null` ⇒ φαίνεται το `placeholder` (καμία σιωπηλή προεπιλογή).
 * - Λ3: η επιλογή από τη λίστα φτάνει στο `onChange` ως η **δοσμένη** τιμή.
 * - Λ4: τιμή που **δεν** είναι στις επιλογές (π.χ. το `''` της επαναφοράς) **δεν** φτάνει ποτέ στο `onChange`.
 * - Λ5: `disabled` ⇒ το trigger είναι εγγενώς ανενεργό.
 * - Λ6: axe καθαρό, με τιμή και χωρίς.
 */

import * as React from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

type SelectModule = typeof import('@/components/ui/select');

/** Κρατά το `onValueChange` που δίνει το `LabeledSelect` στο πραγματικό Radix `Select`, για το Λ4. */
const mockSelectCapture: { onValueChange?: (value: string) => void } = {};

jest.mock('@/components/ui/select', () => {
  const actual = jest.requireActual<SelectModule>('@/components/ui/select');
  return {
    ...actual,
    Select: (props: React.ComponentProps<SelectModule['Select']>) => {
      mockSelectCapture.onValueChange = props.onValueChange;
      return <actual.Select {...props} />;
    },
  };
});

import { expectNoA11yViolations } from '@/test-utils/a11y';
import { installPointerEvents } from '@/test-utils/pointer-event';

import { LabeledSelect, type SelectOption } from '../LabeledSelect';

beforeAll(installPointerEvents);

type Floor = 'ground' | 'first';

const FLOORS: readonly SelectOption<Floor>[] = [
  { value: 'ground', label: 'Ισόγειο' },
  { value: 'first', label: 'Α΄ όροφος' },
];

function renderSelect(props: Partial<React.ComponentProps<typeof LabeledSelect<Floor>>> = {}) {
  const onChange = jest.fn<void, [Floor]>();
  const view = render(
    <LabeledSelect<Floor> id="floor" label="Όροφος" value="ground" options={FLOORS} onChange={onChange} {...props} />,
  );
  return { ...view, onChange };
}

describe('LabeledSelect', () => {
  it('Λ1: η ετικέτα ονομάζει το trigger, και το id ζει στο trigger', () => {
    renderSelect();
    const trigger = screen.getByRole('combobox', { name: 'Όροφος' });
    expect(trigger).toHaveAttribute('id', 'floor');
    expect(trigger).toHaveTextContent('Ισόγειο');
  });

  it('Λ2: value null ⇒ φαίνεται το placeholder', () => {
    renderSelect({ value: null, placeholder: 'Επιλέξτε όροφο' });
    expect(screen.getByRole('combobox', { name: 'Όροφος' })).toHaveTextContent('Επιλέξτε όροφο');
  });

  it('Λ3: η επιλογή από τη λίστα φτάνει στο onChange ως η δοσμένη τιμή', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { onChange } = renderSelect();
    await user.click(screen.getByRole('combobox', { name: 'Όροφος' }));
    await user.click(await screen.findByRole('option', { name: 'Α΄ όροφος' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('first');
  });

  it('Λ4: τιμή εκτός επιλογών (π.χ. το "" της επαναφοράς) δεν φτάνει ποτέ στο onChange', () => {
    const { onChange } = renderSelect();
    expect(mockSelectCapture.onValueChange).toBeDefined();
    act(() => {
      mockSelectCapture.onValueChange?.('');
      mockSelectCapture.onValueChange?.('basement');
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Λ5: disabled ⇒ το trigger είναι εγγενώς ανενεργό', () => {
    renderSelect({ disabled: true });
    expect(screen.getByRole('combobox', { name: 'Όροφος' })).toBeDisabled();
  });

  it.each([
    ['με τιμή', 'ground'],
    ['χωρίς τιμή', null],
  ] as const)('Λ6: axe καθαρό (%s)', async (_case, value) => {
    const { container } = renderSelect({ value, placeholder: 'Επιλέξτε όροφο' });
    await expectNoA11yViolations(container);
  });
});
