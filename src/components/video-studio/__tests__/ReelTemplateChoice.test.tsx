/**
 * ⚓ Τ6 — ο επιλογέας προτύπου του Reel ως ΚΑΡΤΕΣ (ADR-956 Ε10 · Φ1-Β των προτύπων Reel).
 * Ρόλοι και πληκτρολόγιο από το Radix: μία ομάδα με όνομα (legend), ένα `radio` ανά πρότυπο με όνομα = ετικέτα,
 * `aria-checked`, βελάκια που αλλάζουν επιλογή. Η μικρογραφία είναι διακοσμητική (`alt=""`): δεν δίνει όνομα.
 * Όσο αποδίδεται ή όταν αποτύχει, η κάρτα μένει επιλέξιμη. Το hint είναι του ΕΠΙΛΕΓΜΕΝΟΥ, ή «φορτώνει».
 */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { REEL_TEMPLATE_IDS } from '@/features/video-studio/reel-kit/reel-templates';
import type { ReelTemplatePreviews } from '@/features/video-studio/reel-kit/useReelTemplatePreviews';
import { expectNoA11yViolations } from '@/test-utils/a11y';
import { ReelTemplateChoice } from '../ReelTemplateChoice';

jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation();
  return { useTranslation: () => stable };
});

const READY: ReelTemplatePreviews = {
  classic: { status: 'ready', url: 'blob:test/classic' },
  minimal: { status: 'ready', url: 'blob:test/minimal' },
  modern: { status: 'ready', url: 'blob:test/modern' },
};
const MIXED: ReelTemplatePreviews = {
  classic: { status: 'ready', url: 'blob:test/classic' },
  minimal: { status: 'loading' },
  modern: { status: 'failed' },
};

describe('Τ6 — ReelTemplateChoice', () => {
  it('ομάδα με όνομα, ένα radio ανά πρότυπο με όνομα από i18n, aria-checked, εικόνα διακοσμητική · axe', async () => {
    const { container } = render(
      <ReelTemplateChoice value="minimal" onChange={jest.fn()} previews={READY} aspect="reel" />,
    );
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((radio) => radio.textContent)).toEqual(
      REEL_TEMPLATE_IDS.map((id) => `reelTemplate.choices.${id}.label`),
    );
    expect(screen.getByRole('radio', { name: 'reelTemplate.choices.minimal.label' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'reelTemplate.choices.classic.label' })).toHaveAttribute('aria-checked', 'false');
    const images = container.querySelectorAll('img');
    expect([...images].map((img) => [img.getAttribute('src'), img.getAttribute('alt')])).toEqual(
      REEL_TEMPLATE_IDS.map((id) => [`blob:test/${id}`, '']),
    );
    expect(screen.getByText('reelTemplate.choices.minimal.hint')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('βελάκι ⇒ επιλέγει το επόμενο πρότυπο (Radix, roving tabindex)', async () => {
    const onChange = jest.fn();
    const user = userEvent.setup();
    render(<ReelTemplateChoice value="classic" onChange={onChange} previews={READY} aspect="reel" />);
    await user.tab();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'reelTemplate.choices.classic.label' })).toHaveFocus());
    // Radix επιλέγει στο βελάκι μόνο όσο το πλήκτρο είναι πατημένο (η εστίαση μετακινείται σε `setTimeout`).
    await user.keyboard('{ArrowRight>}');
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('minimal'));
    await user.keyboard('{/ArrowRight}');
  });

  it('φόρτωση / αποτυχία: καμία εικόνα για αυτές, η κάρτα επιλέγεται κανονικά · axe', async () => {
    const onChange = jest.fn();
    const user = userEvent.setup();
    const { container } = render(
      <ReelTemplateChoice value="classic" onChange={onChange} previews={MIXED} aspect="long" />,
    );
    expect([...container.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(['blob:test/classic']);
    await user.click(screen.getByRole('radio', { name: 'reelTemplate.choices.modern.label' }));
    expect(onChange).toHaveBeenLastCalledWith('modern');
    await expectNoA11yViolations(container);
  });

  it('η αναλογία της μικρογραφίας ακολουθεί το σχήμα', () => {
    const { container, rerender } = render(
      <ReelTemplateChoice value="classic" onChange={jest.fn()} previews={READY} aspect="reel" />,
    );
    expect(container.querySelector('img')).toHaveClass('aspect-[9/16]');
    rerender(<ReelTemplateChoice value="classic" onChange={jest.fn()} previews={READY} aspect="square" />);
    expect(container.querySelector('img')).toHaveClass('aspect-square');
  });

  it('όσο φορτώνουν οι γραμματοσειρές του επιλεγμένου: hint «φορτώνει» αντί της εξήγησης', () => {
    render(<ReelTemplateChoice value="minimal" onChange={jest.fn()} previews={READY} aspect="reel" loading />);
    expect(screen.getByText('reelTemplate.loading')).toBeInTheDocument();
    expect(screen.queryByText('reelTemplate.choices.minimal.hint')).not.toBeInTheDocument();
  });
});
