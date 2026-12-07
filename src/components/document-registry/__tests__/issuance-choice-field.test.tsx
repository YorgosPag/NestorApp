/**
 * ⚓ ADR-957 — `ChoiceField` με το προαιρετικό `visualOf`.
 * (α) ΧΩΡΙΣ αυτό: ΑΚΡΙΒΩΣ το DOM που απέδιδε πάντα το πεδίο. Η αναφορά είναι η σήμανση πριν από την αλλαγή, γραμμένη
 *     εδώ αυτούσια, με τα ίδια primitives. Έτσι οι υπάρχοντες χρήστες δεν αλλάζουν ούτε ένα κόμβο.
 * (β) ΜΕ αυτό: κάρτες (`RadioGroupCard`), όνομα από την ετικέτα, εικόνα διακοσμητική, η ομάδα ονομάζεται από το legend.
 */

import React, { useId } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ChoiceField } from '../IssuanceChoiceField';

const OPTIONS = ['a', 'b', 'c'] as const;
type Opt = (typeof OPTIONS)[number];
const LABELS: Record<Opt, string> = { a: 'Άλφα', b: 'Βήτα', c: 'Γάμμα' };

/** Η σήμανση του `ChoiceField` ΠΡΙΝ από το `visualOf` — αυτούσια. */
function ReferenceBefore({ value, disabled = false }: { value: Opt | null; disabled?: boolean }) {
  const legendId = useId();
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0" aria-labelledby={legendId} disabled={disabled}>
      <legend id={legendId} className="mb-1 text-sm font-medium text-foreground">Επιλογή</legend>
      <RadioGroup value={value ?? ''} onValueChange={() => undefined}>
        {OPTIONS.map((option) => (
          <Label key={option} className="flex items-center gap-2 text-sm font-normal">
            <RadioGroupItem value={option} />
            <span>{LABELS[option]}</span>
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** Τα `useId` διαφέρουν ανά απόδοση (React 19.2: `_r_N_`)· όλα τα άλλα πρέπει να είναι ίδια. */
const normalizeIds = (html: string): string => html.replace(/_r_[0-9a-z]+_/g, '«id»');

describe('ChoiceField — χωρίς visualOf: ίδιο DOM', () => {
  it.each([
    ['επιλεγμένο', 'b' as Opt | null, false],
    ['κενό', null, false],
    ['ανενεργό', 'a' as Opt | null, true],
  ])('%s', (_name, value, disabled) => {
    const field = render(
      <ChoiceField legend="Επιλογή" options={OPTIONS} value={value} onChange={() => undefined} labelOf={(o) => LABELS[o]} disabled={disabled} />,
    );
    const reference = render(<ReferenceBefore value={value} disabled={disabled} />);
    expect(normalizeIds(field.container.innerHTML)).toBe(normalizeIds(reference.container.innerHTML));
  });
});

describe('ChoiceField — με visualOf: κάρτες', () => {
  const visualOf = (o: Opt) => <img alt="" src={`data:,${o}`} data-testid={`visual-${o}`} />;

  it('η ομάδα ονομάζεται από το legend· κάθε κάρτα από την ετικέτα της· η εικόνα μέσα στην κάρτα', () => {
    render(<ChoiceField legend="Επιλογή" options={OPTIONS} value="a" onChange={() => undefined} labelOf={(o) => LABELS[o]} visualOf={visualOf} />);
    const group = screen.getByRole('radiogroup');
    expect(group.closest('fieldset')?.getAttribute('aria-labelledby')).toBe(screen.getByText('Επιλογή').id);
    const beta = screen.getByRole('radio', { name: 'Βήτα' });
    expect(beta).toContainElement(screen.getByTestId('visual-b'));
    expect(screen.getByRole('radio', { name: 'Άλφα' })).toBeChecked();
  });

  it('τα βελάκια αλλάζουν την επιλογή και καλούν το onChange με τιμή του λεξιλογίου', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<ChoiceField legend="Επιλογή" options={OPTIONS} value="a" onChange={onChange} labelOf={(o) => LABELS[o]} visualOf={visualOf} />);
    await user.tab();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Άλφα' })).toHaveFocus());
    // Radix επιλέγει στο βελάκι μόνο όσο το πλήκτρο είναι πατημένο (η εστίαση μετακινείται σε `setTimeout`).
    await user.keyboard('{ArrowRight>}');
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('b'));
    await user.keyboard('{/ArrowRight}');
  });
});
