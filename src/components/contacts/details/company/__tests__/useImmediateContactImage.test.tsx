/**
 * ADR-956 Φ1 — λογότυπο/εκπρόσωπος **από την προβολή**: επιλογή ⇒ ανέβασμα (η ΙΔΙΑ θέση, ανοιχτή) ⇒ «Αποθήκευση»
 * γράφει ΕΝΑ πεδίο από τον δρόμο καταχώρισης (`kind: 'image'`) ⇒ toast «Αναίρεση» που ξαναγράφει την προηγούμενη τιμή.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import type { ContactFormData } from '@/types/ContactFormTypes';
import type { RegisterFormData } from '@/components/contacts/details/contact-details/useEvidenceRegister';
import type { PhotoSlotViewBinding } from '@/components/ui/UnifiedPhotoManager';
import { useImmediateContactImage } from '../useImmediateContactImage';

const showUndo = jest.fn();
jest.mock('@/hooks/notifications/useUndoToasts', () => ({ useUndoToasts: () => showUndo }));
jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/ui/button', () => ({
  Button: ({ children, onClick, disabled }: { children?: React.ReactNode; onClick?: () => void; disabled?: boolean }) => (
    <button type="button" onClick={onClick} disabled={disabled}>{children}</button>
  ),
}));

const formData = { id: 'c1', logoURL: '' } as ContactFormData;
const file = new File(['x'], 'logo.png', { type: 'image/png' });

let binding: PhotoSlotViewBinding | undefined;
function Harness({ register }: { readonly register?: RegisterFormData }) {
  binding = useImmediateContactImage({ formData, field: 'logoURL', register });
  return <>{binding?.footer}</>;
}

function pickAndUpload() {
  act(() => binding?.uploadProps.onPickWhileDisabled?.(file));
  act(() => binding?.uploadProps.onUploadComplete?.({
    success: true, url: 'https://x/new.png', fileId: 'f1', fileName: 'logo.png', fileSize: 1, mimeType: 'image/png',
  }));
}

beforeEach(() => {
  jest.clearAllMocks();
  binding = undefined;
});

describe('useImmediateContactImage (ADR-956 Φ1)', () => {
  it('χωρίς δρόμο καταχώρισης ⇒ καμία σύνδεση (η θέση μένει όπως σήμερα)', () => {
    render(<Harness />);
    expect(binding).toBeUndefined();
  });

  it('επιλογή ⇒ η ΙΔΙΑ θέση ανοίγει με το αρχείο (αυτόματο ανέβασμα)', () => {
    render(<Harness register={jest.fn()} />);
    act(() => binding?.uploadProps.onPickWhileDisabled?.(file));
    expect(binding?.uploadProps.photoFile).toBe(file);
    expect(binding?.uploadProps.disabled).toBe(false);
  });

  it('«Αποθήκευση» γράφει ΕΝΑ πεδίο με kind image, και η «Αναίρεση» την προηγούμενη τιμή', async () => {
    const register = jest.fn<ReturnType<RegisterFormData>, Parameters<RegisterFormData>>(() => Promise.resolve());
    render(<Harness register={register} />);
    pickAndUpload();
    await act(async () => { fireEvent.click(screen.getByText('buttons.save')); });
    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0][1]).toEqual({ logoURL: 'https://x/new.png' });
    expect(register.mock.calls[0][2]).toEqual({ kind: 'image' });
    expect(showUndo).toHaveBeenCalledTimes(1);
    expect(showUndo.mock.calls[0][0]).toMatchObject({ key: 'logoURL', message: 'photoManager.viewImage.logoSaved' });
    await act(async () => { showUndo.mock.calls[0][0].onUndo(); });
    expect(register).toHaveBeenCalledTimes(2);
    expect(register.mock.calls[1][1]).toEqual({ logoURL: '' });
    expect(register.mock.calls[1][2]).toEqual({ kind: 'image' });
  });

  it('αποτυχία ⇒ κανένα toast, η επιλογή μένει (η παλιά τιμή δεν άλλαξε)', async () => {
    const register = jest.fn<ReturnType<RegisterFormData>, Parameters<RegisterFormData>>(() => Promise.reject(new Error('no')));
    render(<Harness register={register} />);
    pickAndUpload();
    await act(async () => { fireEvent.click(screen.getByText('buttons.save')); });
    expect(showUndo).not.toHaveBeenCalled();
    expect(binding?.uploadProps.photoFile).toBe(file);
    expect(screen.getByText('buttons.save')).toBeInTheDocument();
  });

  it('«Ακύρωση» ⇒ τίποτα δεν γράφεται, πίσω στην προβολή', () => {
    const register = jest.fn();
    render(<Harness register={register} />);
    pickAndUpload();
    fireEvent.click(screen.getByText('buttons.cancel'));
    expect(register).not.toHaveBeenCalled();
    expect(binding?.uploadProps.photoFile).toBeUndefined();
    expect(screen.queryByText('buttons.save')).toBeNull();
  });
});
