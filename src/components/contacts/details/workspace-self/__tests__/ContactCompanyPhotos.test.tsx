/**
 * ADR-956 Φ1 · Φ3 — οι εικόνες επαφής-εταιρείας στην προβολή.
 * Φ1: λογότυπο και εκπρόσωπος επιλέγονται από την προβολή (μόνο με δρόμο καταχώρισης)· η επαφή του χώρου ΔΕΝ έχει θέση
 * λογοτύπου (δείχνει το λογότυπο του χώρου).
 * Φ3: στην επαφή του χώρου, ο σύνδεσμος «Ρυθμίσεις εταιρείας» μόνο για όποιον μπορεί (`identity.canEdit`)· οι άλλοι
 * διαβάζουν ότι το λογότυπο το αλλάζει διαχειριστής.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import type { ContactFormData } from '@/types/ContactFormTypes';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import { ContactCompanyPhotos } from '../ContactCompanyPhotos';

let identity: Pick<WorkspaceIdentityResponse, 'canEdit'> & { selfContactId: string } | null = null;

jest.mock('@/contexts/WorkspaceIdentityContext', () => ({ useWorkspaceIdentity: () => identity }));
jest.mock('@/lib/contacts/contact-identity-image', () => ({
  isWorkspaceSelfContactId: (id: string | undefined, current: { selfContactId: string } | null) => current?.selfContactId === id,
  workspaceBrandLogoUrl: () => undefined,
}));
jest.mock('@/components/ui/EnterprisePhotoUpload', () => ({
  EnterprisePhotoUpload: (props: { purpose: string; onPickWhileDisabled?: (file: File) => void }) => (
    <div data-testid={`slot-${props.purpose}`} data-pickable={String(props.onPickWhileDisabled !== undefined)} />
  ),
}));
jest.mock('@/components/ui/MultiplePhotosUpload', () => ({ MultiplePhotosUpload: () => null }));
jest.mock('@/components/contacts/details/company/CompanyPhotoGallery', () => ({ CompanyPhotoGallery: () => null }));
jest.mock('@/components/settings/company/brand/BrandLogoPaper', () => ({ BrandLogoPaper: () => <span data-testid="brand-logo" /> }));
jest.mock('@/lib/navigation/company-settings-urls', () => ({ getCompanySettingsUrl: () => '/settings/company' }));
jest.mock('@/lib/workspace/navigation', () => ({
  Link: ({ children, href }: { children?: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
jest.mock('@/core/modals/usePhotoPreviewModal', () => ({ openGalleryPhotoModal: jest.fn() }));
jest.mock('@/providers/PhotoPreviewProvider', () => ({ useGlobalPhotoPreview: () => ({}) }));
jest.mock('@/components/ui/card', () => ({
  Card: ({ children }: { children?: React.ReactNode }) => <section>{children}</section>,
  CardHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
  CardTitle: ({ children }: { children?: React.ReactNode }) => <h3>{children}</h3>,
  CardContent: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/components/ui/button', () => ({
  Button: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>{children}</button>
  ),
}));
jest.mock('@/hooks/notifications/useUndoToasts', () => ({ useUndoToasts: () => jest.fn() }));
jest.mock('@/hooks/useIconSizes', () => ({ useIconSizes: () => ({ sm: 'sm' }) }));
jest.mock('@/hooks/useCompanyId', () => ({ useCompanyId: () => ({ companyId: 'co-1' }) }));
jest.mock('@/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'u-1' } }) }));
jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/config/file-upload-config', () => ({ FILE_TYPE_CONFIG: { image: { maxSize: 5_000_000 } } }));
jest.mock('@/lib/design-system', () => ({}));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

const formData = { id: 'c1', logoURL: '', photoURL: '' } as ContactFormData;
const register = jest.fn(() => Promise.resolve());
const renderView = (withRegister = true) => render(
  <ContactCompanyPhotos
    formData={formData}
    handlers={{}}
    uploadHandlers={{}}
    disabled
    onRegisterImage={withRegister ? register : undefined}
  />,
);

beforeEach(() => { identity = null; });

describe('ContactCompanyPhotos — προβολή (ADR-956 Φ1 · Φ3)', () => {
  it('Φ1: λογότυπο και εκπρόσωπος επιλέγονται από την προβολή', () => {
    renderView();
    expect(screen.getByTestId('slot-logo')).toHaveAttribute('data-pickable', 'true');
    expect(screen.getByTestId('slot-representative')).toHaveAttribute('data-pickable', 'true');
  });

  it('Φ1: χωρίς δρόμο καταχώρισης (επεξεργασία · κάδος) ⇒ όπως σήμερα', () => {
    renderView(false);
    expect(screen.getByTestId('slot-logo')).toHaveAttribute('data-pickable', 'false');
    expect(screen.getByTestId('slot-representative')).toHaveAttribute('data-pickable', 'false');
  });

  it('επαφή του χώρου ⇒ καμία θέση λογοτύπου, ο εκπρόσωπος μένει', () => {
    identity = { selfContactId: 'c1', canEdit: true };
    renderView();
    expect(screen.queryByTestId('slot-logo')).toBeNull();
    expect(screen.getByTestId('brand-logo')).toBeInTheDocument();
    expect(screen.getByTestId('slot-representative')).toHaveAttribute('data-pickable', 'true');
  });

  it('Φ3: μη διαχειριστής ⇒ η πρόταση, κανένας σύνδεσμος', () => {
    identity = { selfContactId: 'c1', canEdit: false };
    renderView();
    expect(screen.getByText('header.workspaceSelf.logoManagedByAdmin')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('Φ3: διαχειριστής ⇒ το σημερινό κείμενο και ο σύνδεσμος', () => {
    identity = { selfContactId: 'c1', canEdit: true };
    renderView();
    expect(screen.getByText('header.workspaceSelf.logoManagedInSettings')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'header.workspaceSelf.openSettings' })).toBeInTheDocument();
  });
});
