/**
 * ADR-956 Φ2 — η συλλογή φωτογραφιών εταιρείας **από την προβολή** (πρότυπο Zillow): άδεια θέση ⇒ το αρχείο κρατιέται,
 * ανοίγει η επεξεργασία ΜΙΑ φορά, και η θέση της επεξεργασίας παίρνει το αρχείο ΜΙΑ φορά ⇒ ανέβασμα ⇒ φόρμα.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import type { ContactFormData } from '@/types/ContactFormTypes';
import { CompanyPhotoGallery } from '../CompanyPhotoGallery';

const picked = new File(['x'], 'a.png', { type: 'image/png' });

jest.mock('@/components/ui/EnterprisePhotoUpload', () => ({
  EnterprisePhotoUpload: (props: {
    photoFile?: File | null;
    disabled?: boolean;
    onPickWhileDisabled?: (file: File) => void;
    onUploadComplete?: (r: { success: boolean; url?: string; fileId?: string }) => void;
  }) => (
    <div data-testid="tile" data-disabled={String(props.disabled === true)} data-file={props.photoFile?.name ?? ''}>
      {props.onPickWhileDisabled && (
        <button type="button" onClick={() => props.onPickWhileDisabled?.(picked)}>pick</button>
      )}
      <button type="button" onClick={() => props.onUploadComplete?.({ success: true, url: 'https://x/p.png', fileId: 'f9' })}>
        complete
      </button>
    </div>
  ),
}));
jest.mock('@/components/contacts/details/company/CompanyPhotoDetailsDialog', () => ({ CompanyPhotoDetailsDialog: () => null }));
jest.mock('@/components/ui/badge', () => ({ Badge: ({ children }: { children?: React.ReactNode }) => <span>{children}</span> }));
jest.mock('@/components/ui/button', () => ({
  Button: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>{children}</button>
  ),
}));
jest.mock('@/features/video-studio/company/company-video-readiness', () => ({ COMPANY_VIDEO_MIN_PHOTOS: 5 }));
jest.mock('@/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'u-1' } }) }));
jest.mock('@/hooks/useCompanyId', () => ({ useCompanyId: () => ({ companyId: 'co-1' }) }));
jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'el' } }),
}));
jest.mock('@/lib/storage/storage-object-url', () => ({ storageObjectFromUrl: () => null }));

const photos = (count: number) => Array.from({ length: count }, (_, i) => ({ url: `https://x/${i}.png` }));
const form = (count = 0) => ({ id: 'c1', companyPhotos: photos(count) } as unknown as ContactFormData);

describe('CompanyPhotoGallery — από την προβολή (ADR-956 Φ2)', () => {
  it('(i) προβολή + onStartEdit ⇒ άδεια θέση ανεβάσματος', () => {
    render(<CompanyPhotoGallery formData={form()} disabled onStartEdit={jest.fn()} />);
    expect(screen.getByTestId('tile')).toHaveAttribute('data-disabled', 'true');
    expect(screen.getByText('pick')).toBeInTheDocument();
  });

  it('(ii) προβολή χωρίς onStartEdit (π.χ. κάδος) ⇒ καμία θέση', () => {
    render(<CompanyPhotoGallery formData={form()} disabled />);
    expect(screen.queryByTestId('tile')).toBeNull();
  });

  it('(iii) επιλογή ⇒ onStartEdit ×1, ακόμη και με δεύτερη επιλογή', () => {
    const onStartEdit = jest.fn();
    render(<CompanyPhotoGallery formData={form()} disabled onStartEdit={onStartEdit} />);
    fireEvent.click(screen.getByText('pick'));
    fireEvent.click(screen.getByText('pick'));
    expect(onStartEdit).toHaveBeenCalledTimes(1);
  });

  it('(iv) στην επεξεργασία η θέση παίρνει το αρχείο ⇒ ολοκλήρωση ⇒ setFormData με τη φωτογραφία', () => {
    const onStartEdit = jest.fn();
    const setFormData = jest.fn();
    const { rerender } = render(<CompanyPhotoGallery formData={form()} disabled onStartEdit={onStartEdit} />);
    fireEvent.click(screen.getByText('pick'));
    rerender(<CompanyPhotoGallery formData={form()} disabled={false} setFormData={setFormData} />);
    expect(screen.getByTestId('tile')).toHaveAttribute('data-file', 'a.png');
    fireEvent.click(screen.getByText('complete'));
    expect(setFormData).toHaveBeenCalledTimes(1);
    const written = setFormData.mock.calls[0][0] as ContactFormData;
    expect(written.companyPhotos?.map((photo) => photo.url)).toEqual(['https://x/p.png']);
  });

  it('(v) επεξεργασία όπως σήμερα: θέση χωρίς αρχείο, χωρίς επιλογή-στην-προβολή', () => {
    render(<CompanyPhotoGallery formData={form()} disabled={false} setFormData={jest.fn()} />);
    expect(screen.getByTestId('tile')).toHaveAttribute('data-file', '');
    expect(screen.queryByText('pick')).toBeNull();
  });

  it('(vi) 12 φωτογραφίες ⇒ καμία θέση', () => {
    render(<CompanyPhotoGallery formData={form(12)} disabled onStartEdit={jest.fn()} />);
    expect(screen.queryByTestId('tile')).toBeNull();
  });
});
