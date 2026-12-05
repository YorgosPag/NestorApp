/**
 * ADR-950 §9 · ADR-956 Φ1 — ο ΕΝΑΣ δρόμος καταχώρισης από την προβολή.
 * Η «Καταχώριση» στοιχείου εγγράφου μένει ως είχε· ο τρόπος `image` γράφει με `updateContactFromForm` (το παλιό αρχείο
 * ΜΕΝΕΙ για την αναίρεση), χωρίς μήνυμα επιτυχίας, και λέει στον καλούντα αν γράφτηκε.
 */
import { act, renderHook } from '@testing-library/react';

import type { Contact } from '@/types/contacts';
import type { ContactFormData } from '@/types/ContactFormTypes';
import { ContactsService } from '@/services/contacts.service';
import { useEvidenceRegister } from '../useEvidenceRegister';

jest.mock('@/services/contacts.service', () => ({
  ContactsService: {
    updateExistingContactFromForm: jest.fn(() => Promise.resolve()),
    updateContactFromForm: jest.fn(() => Promise.resolve()),
  },
}));
const notifications = { updateSuccess: jest.fn(), updateError: jest.fn(), validationReviewFieldsWithHint: jest.fn() };
jest.mock('@/hooks/notifications/useContactNotifications', () => ({ useContactNotifications: () => notifications }));
jest.mock('@/utils/contactForm/contact-validation', () => ({ validateContactField: () => undefined }));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

const contact = { id: 'c1', type: 'company' } as Contact;
const next = { id: 'c1', logoURL: 'https://x/l.png' } as ContactFormData;
const runSave = (action: () => Promise<void>) => action();
const passThrough = jest.fn(
  async (_m: ContactFormData, _d: Partial<ContactFormData>, _l: string, action?: () => Promise<void>) => {
    await action?.();
    return 'completed' as const;
  },
);
const onContactUpdated = jest.fn();

type Guard = Parameters<typeof useEvidenceRegister>[0]['runExistingContactPartialFormUpdate'];

function renderRegister(guard: Guard = passThrough) {
  return renderHook(() => useEvidenceRegister({
    contact, isEditing: false, runSave, runExistingContactPartialFormUpdate: guard, onContactUpdated,
  }));
}

beforeEach(() => jest.clearAllMocks());

describe('useEvidenceRegister', () => {
  it('καταχώριση στοιχείου: όπως πάντα — updateExistingContactFromForm + μήνυμα επιτυχίας', async () => {
    const { result } = renderRegister();
    await act(() => result.current.handleRegister!(next, { logoURL: 'https://x/l.png' }));
    expect(ContactsService.updateExistingContactFromForm).toHaveBeenCalledWith(contact, { logoURL: 'https://x/l.png' });
    expect(ContactsService.updateContactFromForm).not.toHaveBeenCalled();
    expect(notifications.updateSuccess).toHaveBeenCalledTimes(1);
    expect(onContactUpdated).toHaveBeenCalledTimes(1);
  });

  it('τρόπος image: updateContactFromForm (κανένας καθαρισμός αρχείων), χωρίς μήνυμα επιτυχίας', async () => {
    const { result } = renderRegister();
    await act(() => result.current.handleRegister!(next, { logoURL: 'https://x/l.png' }, { kind: 'image' }));
    expect(ContactsService.updateContactFromForm).toHaveBeenCalledWith('c1', { logoURL: 'https://x/l.png' });
    expect(ContactsService.updateExistingContactFromForm).not.toHaveBeenCalled();
    expect(notifications.updateSuccess).not.toHaveBeenCalled();
    expect(onContactUpdated).toHaveBeenCalledTimes(1);
    expect(result.current.registeredChanges).toEqual({ logoURL: 'https://x/l.png' });
  });

  it('τρόπος image: αποτυχία εγγραφής ⇒ απόρριψη προς τον καλούντα + μήνυμα σφάλματος', async () => {
    jest.mocked(ContactsService.updateContactFromForm).mockRejectedValueOnce(new Error('boom'));
    const { result } = renderRegister();
    await act(async () => {
      await expect(result.current.handleRegister!(next, { logoURL: 'x' }, { kind: 'image' })).rejects.toThrow();
    });
    expect(notifications.updateError).toHaveBeenCalledTimes(1);
  });

  it('τρόπος image: ο φρουρός ακύρωσε ⇒ απόρριψη (δεν γράφτηκε)', async () => {
    const cancelled = jest.fn(async () => 'cancelled' as const);
    const { result } = renderRegister(cancelled);
    await act(async () => {
      await expect(result.current.handleRegister!(next, { logoURL: 'x' }, { kind: 'image' })).rejects.toThrow();
    });
    expect(ContactsService.updateContactFromForm).not.toHaveBeenCalled();
  });

  it('καταχώριση στοιχείου: αποτυχία ⇒ καμία απόρριψη (όπως πριν)', async () => {
    jest.mocked(ContactsService.updateExistingContactFromForm).mockRejectedValueOnce(new Error('boom'));
    const { result } = renderRegister();
    await act(() => result.current.handleRegister!(next, { logoURL: 'x' }));
    expect(notifications.updateError).toHaveBeenCalledTimes(1);
  });
});
