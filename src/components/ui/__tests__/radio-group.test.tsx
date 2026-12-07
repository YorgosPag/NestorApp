/**
 * ⚓ ADR-777 §8.96.5 — το radio είναι **κύκλος**. Το `useBorderTokens().radius` δίνει **τιμές** CSS (`'9999px'`), όχι
 * κλάσεις· μπαίνοντας στο `className` δεν στρογγύλευαν τίποτα, και κάθε radio της εφαρμογής φαινόταν checkbox.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Label } from '../label';
import { RadioGroup, RadioGroupCard, RadioGroupItem } from '../radio-group';

describe('RadioGroupItem — σχήμα', () => {
  it('φέρει την κλάση στρογγύλευσης, ποτέ ωμή τιμή token', () => {
    render(
      <RadioGroup defaultValue="a" aria-label="σχήμα">
        <RadioGroupItem value="a" aria-label="α" />
      </RadioGroup>,
    );
    const item = screen.getByRole('radio', { name: 'α' });
    expect(item.className.split(/\s+/)).toContain('rounded-full');
    expect(item.className).not.toMatch(/(?:^|\s)\d[\d.]*(?:px|rem)(?:\s|$)/);
  });
});

/**
 * ⚓ ADR-928 §5.24.5 #8 — «radio χωρίς προσβάσιμο όνομα». Ο ζωντανός έλεγχος μέτρησε **χαρακτηριστικά**
 * (`aria-label`/`aria-labelledby`/`label[for]`), όχι το **υπολογισμένο** όνομα (accname). Το `<button role=radio>` είναι
 * labelable στοιχείο: το `<label>` που το τυλίγει το ονομάζει (HTML-AAM· στο Chrome μετρήθηκε `button.labels.length === 1`).
 * Τα δύο σχήματα του έργου κλειδώνονται εδώ — και η ομάδα ονομάζεται από το legend, γιατί το `radiogroup` ≠ `fieldset`.
 */
describe('RadioGroupItem — όνομα', () => {
  it('ονομάζεται και από τυλιγμένο <Label> και από ρητό htmlFor· η ομάδα από το legend', () => {
    render(
      <fieldset>
        <legend id="scope-legend">Εμβέλεια</legend>
        <RadioGroup defaultValue="master" aria-labelledby="scope-legend">
          <Label><RadioGroupItem value="project" />Συμφωνητικό έργου</Label>
          <RadioGroupItem id="scope-master" value="master" />
          <Label htmlFor="scope-master">Κύρια σύμβαση</Label>
        </RadioGroup>
      </fieldset>,
    );
    expect(screen.getByRole('radiogroup', { name: 'Εμβέλεια' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Συμφωνητικό έργου' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Κύρια σύμβαση' })).toBeChecked();
  });
});

/**
 * ⚓ ADR-957 — η ΚΑΡΤΑ είναι το ΙΔΙΟ Radix radio με άλλη όψη: ρόλοι, όνομα από το περιεχόμενο (η εικόνα `alt=""` δεν
 * προσθέτει τίποτα), ένα Tab-stop, βελάκια που αλλάζουν επιλογή, και επιλογή που φαίνεται ΚΑΙ με σχήμα (κουκκίδα).
 */
describe('RadioGroupCard — κάρτα επιλογής', () => {
  function Cards({ onChange }: { onChange?: (v: string) => void }) {
    return (
      <RadioGroup defaultValue="classic" aria-label="πρότυπο" onValueChange={onChange}>
        <RadioGroupCard value="classic"><img alt="" src="data:," />Κλασικό</RadioGroupCard>
        <RadioGroupCard value="modern"><img alt="" src="data:," />Σύγχρονο</RadioGroupCard>
        <RadioGroupCard value="minimal"><img alt="" src="data:," />Λιτό</RadioGroupCard>
      </RadioGroup>
    );
  }

  it('radiogroup με radios που ονομάζονται από το κείμενο της κάρτας· aria-checked μόνο στην επιλεγμένη', () => {
    render(<Cards />);
    expect(screen.getByRole('radiogroup', { name: 'πρότυπο' })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(screen.getByRole('radio', { name: 'Σύγχρονο' })).toBeInTheDocument();
  });

  // Radix: πριν την εστίαση το Tab-stop είναι η ΟΜΑΔΑ (`tabindex=0`, κάθε radio `-1`)· η εστίαση πάει στην επιλεγμένη.
  // Το βελάκι μετακινεί την εστίαση σε `setTimeout` και ΕΠΙΛΕΓΕΙ μόνο όσο το πλήκτρο είναι πατημένο ⇒ `{ArrowRight>}` + waitFor.
  it('ένα Tab-stop· τα βελάκια μετακινούν ΚΑΙ επιλέγουν (roving tabindex του Radix)', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<Cards onChange={onChange} />);
    expect(screen.getByRole('radiogroup').tabIndex).toBe(0);
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, -1, -1]);
    await user.tab();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Κλασικό' })).toHaveFocus());
    await user.keyboard('{ArrowRight>}');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Σύγχρονο' })).toBeChecked());
    await user.keyboard('{/ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Σύγχρονο' })).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith('modern');
  });

  it('επιλεγμένη = περίγραμμα του ρόλου χειριστηρίου (ποτέ primary) + κουκκίδα μόνο στην επιλεγμένη', () => {
    render(<Cards />);
    const [checked, other] = screen.getAllByRole('radio');
    expect(checked.className).toContain('data-[state=checked]:border-control-accent');
    expect(checked.className).not.toMatch(/(?:^|\s)\S*primary/);
    expect(checked.querySelector('svg')).not.toBeNull();
    expect(other.querySelector('svg')).toBeNull();
  });
});
