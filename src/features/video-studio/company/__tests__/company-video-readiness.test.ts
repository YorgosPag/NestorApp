/**
 * Ο έλεγχος πριν το βίντεο εταιρείας (ADR-956 Δ17 · Δ44 · Δ50 · (α)).
 */

import type { CompanyBrandLogo } from '@/types/company-brand';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import { bareCompanyPhoto, COMPANY_PHOTO_SUBJECTS } from '@/lib/contacts/company-photos';
import { COMPANY_VIDEO_MIN_PHOTOS, companyVideoReadiness } from '../company-video-readiness';

const CONTACT_ID = 'cont_self';
const url = (n: number) => `https://firebasestorage.googleapis.com/v0/b/x/o/company_${n}.jpg`;

const LOGO = { fileId: 'file_logo', sizeBytes: 1, updatedAt: '2026-12-03T00:00:00.000Z' } as unknown as CompanyBrandLogo;

function identity(overrides: Partial<WorkspaceIdentityResponse> = {}): WorkspaceIdentityResponse {
  return {
    companyId: 'comp_1',
    displayName: 'ΑΛΦΑ',
    selfContact: { contactId: CONTACT_ID, linkedAt: '2026-12-01T00:00:00.000Z', linkedBy: 'usr_1' },
    brandLogo: LOGO,
    canEdit: true,
    ...overrides,
  };
}

function company(photoCount: number, overrides: Record<string, unknown> = {}): Contact {
  return {
    id: CONTACT_ID,
    type: 'company',
    status: 'active',
    companyName: 'ΑΛΦΑ',
    companyPresentation: { el: 'Κατασκευάζουμε από το 1990.' },
    companyPhotos: Array.from({ length: photoCount }, (_, i) => bareCompanyPhoto(url(i), `file_${i}`)),
    // Η φωτογραφία εκπροσώπου ΔΕΝ μετρά ποτέ (Δ50).
    photoURL: url(999),
    ...overrides,
  } as unknown as Contact;
}

describe('companyVideoReadiness — φωτογραφίες από τη συλλογή εταιρείας', () => {
  it(`${COMPANY_VIDEO_MIN_PHOTOS - 1} φωτογραφίες ⇒ incomplete με «have/need»`, () => {
    const result = companyVideoReadiness({ identity: identity(), contact: company(COMPANY_VIDEO_MIN_PHOTOS - 1) });
    expect(result).toEqual({
      kind: 'incomplete',
      contactId: CONTACT_ID,
      gaps: [{ requirement: 'photos', have: COMPANY_VIDEO_MIN_PHOTOS - 1, need: COMPANY_VIDEO_MIN_PHOTOS }],
    });
  });

  it(`${COMPANY_VIDEO_MIN_PHOTOS} φωτογραφίες ⇒ ready, με εξώφυλλο την ΠΡΩΤΗ και συμβουλή για τα είδη`, () => {
    const result = companyVideoReadiness({ identity: identity(), contact: company(COMPANY_VIDEO_MIN_PHOTOS) });
    expect(result).toEqual({
      kind: 'ready',
      contactId: CONTACT_ID,
      photoCount: COMPANY_VIDEO_MIN_PHOTOS,
      cover: bareCompanyPhoto(url(0), 'file_0'),
      missingSubjects: [...COMPANY_PHOTO_SUBJECTS],
      presentationLanguages: ['el'],
    });
  });

  it('η φωτογραφία εκπροσώπου δεν μετρά: 0 στη συλλογή ⇒ have 0', () => {
    const result = companyVideoReadiness({ identity: identity(), contact: company(0) });
    expect(result.kind === 'incomplete' && result.gaps).toContainEqual({ requirement: 'photos', have: 0, need: COMPANY_VIDEO_MIN_PHOTOS });
  });

  it('παλιό έγγραφο χωρίς companyPhotos ⇒ μετρά τα παλιά multiplePhotoURLs (μόνιμα μόνο)', () => {
    const contact = company(0, { companyPhotos: undefined, multiplePhotoURLs: [url(1), url(2), 'blob:x', url(3)] });
    expect(companyVideoReadiness({ identity: identity(), contact })).toMatchObject({ kind: 'ready', photoCount: 3 });
  });

  it('χωρίς λογότυπο χώρου και χωρίς παρουσίαση ⇒ όλα τα κενά, με τη σειρά της οθόνης', () => {
    const contact = company(COMPANY_VIDEO_MIN_PHOTOS, { companyPresentation: {} });
    const result = companyVideoReadiness({ identity: identity({ brandLogo: null }), contact });
    expect(result).toEqual({
      kind: 'incomplete',
      contactId: CONTACT_ID,
      gaps: [{ requirement: 'logo' }, { requirement: 'presentation' }],
    });
  });
});

describe('companyVideoReadiness — ποια εταιρεία (Δ44)', () => {
  it('χωρίς δεσμό ⇒ no-self-contact με το δικαίωμα δήλωσης', () => {
    expect(companyVideoReadiness({ identity: identity({ selfContact: null, canEdit: false }), contact: null }))
      .toEqual({ kind: 'no-self-contact', mayDeclare: false });
  });

  it('δεσμός σε άλλη επαφή / μη-εταιρεία / ανενεργή ⇒ self-contact-unusable', () => {
    expect(companyVideoReadiness({ identity: identity(), contact: null }))
      .toEqual({ kind: 'self-contact-unusable', reason: 'not-loaded' });
    expect(companyVideoReadiness({ identity: identity(), contact: company(3, { type: 'individual' }) }))
      .toEqual({ kind: 'self-contact-unusable', reason: 'not-a-company' });
    expect(companyVideoReadiness({ identity: identity(), contact: company(3, { status: 'archived' }) }))
      .toEqual({ kind: 'self-contact-unusable', reason: 'inactive' });
  });
});
