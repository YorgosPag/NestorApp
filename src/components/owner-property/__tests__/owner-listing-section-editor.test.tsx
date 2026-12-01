/**
 * @fileoverview 🧭 **Μία ενότητα, μία αποθήκευση — και στέλνεται ΜΟΝΟ ό,τι άλλαξε εδώ** (ADR-946 §3.4 · ADR-953).
 * @related components/owner-property/OwnerListingSectionEditor.tsx · form/useOwnerPropertyFormController.ts
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { useFormContext } from 'react-hook-form';

import { validOwnerProperty } from '@/lib/owner-property/__tests__/owner-property-fixtures';
import { hasUnsavedEdits, resetLeaveGuardForTests } from '@/lib/unsaved-edits/leave-guard';

jest.mock('@/lib/workspace/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn(), forward: jest.fn(), refresh: jest.fn() }),
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('@/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'user-1', email: 'maria@example.gr' } }) }));
jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest
    .requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock')
    .keyEchoTranslation();
  return { useTranslation: () => stable };
});
jest.mock('@/components/shared/PersonalCustodyNotice', () => ({ PersonalCustodyNotice: () => null }));
jest.mock('@/components/owner-property/form/OwnerListingConflictDialog', () => ({ OwnerListingConflictDialog: () => null }));

const updateOwnerListing = jest.fn();
jest.mock('@/services/owner-property/owner-property.service', () => ({
  ...jest.requireActual('@/services/owner-property/owner-property.service'),
  updateOwnerListing: (...args: unknown[]) => updateOwnerListing(...args),
}));

/** Τα πεδία της ενότητας: ένα πεδίο τιμής, στην ίδια φόρμα — η επιλογή και η αποθήκευση είναι το ερώτημα. */
function PriceStub(): React.ReactElement {
  const { register } = useFormContext();
  return <input aria-label="price-stub" {...register('askingPrice')} />;
}
jest.mock('@/components/owner-property/form/owner-listing-edit-sections', () => ({
  ...jest.requireActual('@/components/owner-property/form/owner-listing-edit-sections'),
  OwnerListingSectionFields: () => <PriceStub />,
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { OwnerListingSectionEditor } = require('../OwnerListingSectionEditor') as typeof import('../OwnerListingSectionEditor');

const SAVE = 'property-market:offer.form.save';
const DISCARD = 'property-market:offer.sectionEdit.discard';
const UNSAVED = 'property-market:offer.sectionEdit.unsaved';

function renderEditor() {
  return render(
    <OwnerListingSectionEditor
      sectionId="offers"
      property={validOwnerProperty()}
      publicListing={{ state: 'absent' }}
      sectionLabel={(id) => id}
      onOpenSection={jest.fn()}
    />,
  );
}

beforeEach(() => {
  updateOwnerListing.mockReset();
  updateOwnerListing.mockResolvedValue({ kind: 'saved', property: validOwnerProperty() });
});
afterEach(() => resetLeaveGuardForTests());

describe('ADR-946 §3.4 — επεξεργαστής ενότητας', () => {
  it('Ε1 — χωρίς αλλαγές τίποτα δεν πατιέται, και καμία δήλωση «έχω αλλαγές»', () => {
    renderEditor();
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled();
    expect(screen.getByRole('button', { name: DISCARD })).toBeDisabled();
    expect(hasUnsavedEdits()).toBe(false);
  });

  it('🔴 Ε2 — αλλαγή τιμής ⇒ «μη αποθηκευμένες» · αποθήκευση στέλνει ΜΟΝΟ τις διαθέσεις, πάνω στην έκδοση που φορτώθηκε', async () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText('price-stub'), { target: { value: '250000' } });

    expect(await screen.findByText(UNSAVED)).toBeInTheDocument();
    expect(hasUnsavedEdits()).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: SAVE }));
    await waitFor(() => expect(updateOwnerListing).toHaveBeenCalledTimes(1));
    const [id, , edit] = updateOwnerListing.mock.calls[0] as [string, unknown, { changed: readonly string[] }];
    expect(id).toBe(validOwnerProperty().id);
    expect(edit.changed).toEqual(['offers']);
  });

  it('Ε3 — μετά την αποθήκευση η φόρμα ΜΕΝΕΙ, καθαρή, και λέει «Αποθηκεύτηκε»', async () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText('price-stub'), { target: { value: '250000' } });
    fireEvent.click(screen.getByRole('button', { name: SAVE }));

    expect(await screen.findByText('property-market:offer.sectionEdit.saved')).toBeInTheDocument();
    expect(screen.getByLabelText('price-stub')).toHaveValue('250000');
    expect(hasUnsavedEdits()).toBe(false);
  });

  it('Ε4 — «Απόρριψη» ⇒ η αποθηκευμένη τιμή, καμία αποστολή', async () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText('price-stub'), { target: { value: '250000' } });
    fireEvent.click(await screen.findByRole('button', { name: DISCARD }));

    await waitFor(() => expect(screen.getByLabelText('price-stub')).toHaveValue('210000'));
    expect(updateOwnerListing).not.toHaveBeenCalled();
    expect(hasUnsavedEdits()).toBe(false);
  });
});
