/**
 * ⚓ ADR-190 §Display — ONE answer to "which identity image does this contact have?", for every screen.
 */

import { fileDisplayUrl } from '@/lib/files/file-display-url';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';

import {
  CONTACT_IMAGE_VERSION_PARAM,
  contactImageSourceUrl,
  isContactWorkspaceSelf,
  isWorkspaceSelfContactId,
  resolveContactIdentityImage,
} from '../contact-identity-image';

const FIREBASE_URL =
  'https://firebasestorage.googleapis.com/v0/b/demo.firebasestorage.app/o/companies%2Fc1%2Flogo.jpg?alt=media&token=6e9ece47-tok';

function contact(fields: Record<string, unknown>): Contact {
  return { id: 'cont_1', updatedAt: { seconds: 1791311079, nanoseconds: 0 }, ...fields } as unknown as Contact;
}

describe('resolveContactIdentityImage', () => {
  it('person → photoURL, drawn as a person', () => {
    const spec = resolveContactIdentityImage(contact({ type: 'individual', firstName: 'Γιώργος', lastName: 'Νέστωρος', photoURL: FIREBASE_URL }));
    expect(spec).toEqual({ name: 'Γιώργος Νέστωρος', seed: 'cont_1', imageUrl: FIREBASE_URL, kind: 'person' });
  });

  it.each(['company', 'service'])('%s → logoURL, drawn as an organization (never photoURL)', (type) => {
    const spec = resolveContactIdentityImage(contact({ type, companyName: 'ALFA', serviceName: 'ALFA', logoURL: FIREBASE_URL, photoURL: 'https://other/rep.jpg' }));
    expect(spec.imageUrl).toBe(FIREBASE_URL);
    expect(spec.kind).toBe('organization');
  });

  it('no image ⇒ imageUrl undefined (the avatar falls back to initials), blanks count as none', () => {
    expect(resolveContactIdentityImage(contact({ type: 'company', companyName: 'ALFA', logoURL: '   ' })).imageUrl).toBeUndefined();
    expect(resolveContactIdentityImage(contact({ type: 'individual', firstName: 'Α' })).imageUrl).toBeUndefined();
  });

  it('the seed is the id — stable across renames', () => {
    const a = resolveContactIdentityImage(contact({ type: 'individual', firstName: 'Α' }));
    const b = resolveContactIdentityImage(contact({ type: 'individual', firstName: 'Β' }));
    expect(a.seed).toBe(b.seed);
  });
});

describe('ADR-951 §4.8 — η επαφή του χώρου ΔΕΙΧΝΕΙ το λογότυπο του χώρου (όψη, όχι αντίγραφο)', () => {
  const BRAND_LOGO = {
    storagePath: 'companies/comp_a/brand/logo.png', generation: '1', sha256: 'a'.repeat(64),
    contentType: 'image/png' as const, width: 600, height: 300, fileId: 'file_1', sizeBytes: 10, updatedAt: '2026-11-29T00:00:00.000Z',
  };
  const LINK = { contactId: 'cont_1', linkedAt: '2026-11-01T00:00:00.000Z', linkedBy: 'u_1' };
  const identity = (overrides: Partial<WorkspaceIdentityResponse> = {}): WorkspaceIdentityResponse =>
    ({ companyId: 'comp_a', displayName: 'ALFA', selfContact: LINK, brandLogo: BRAND_LOGO, canEdit: true, ...overrides });
  const self = () => contact({ type: 'company', companyName: 'ALFA', logoURL: FIREBASE_URL });

  it('η επαφή του χώρου ⇒ το λογότυπο του χώρου, όχι το δικό της logoURL', () => {
    const expected = fileDisplayUrl({ storagePath: BRAND_LOGO.storagePath, contentType: BRAND_LOGO.contentType });
    expect(expected).toBeTruthy();
    expect(resolveContactIdentityImage(self(), identity()).imageUrl).toBe(expected);
    expect(contactImageSourceUrl(self(), identity())).toBe(expected);
    expect(isContactWorkspaceSelf(self(), identity())).toBe(true);
  });

  it('χώρος ΧΩΡΙΣ λογότυπο ⇒ καμία εικόνα (αρχικά): το logoURL μένει κρυφό ιστορικό', () => {
    expect(resolveContactIdentityImage(self(), identity({ brandLogo: null })).imageUrl).toBeUndefined();
  });

  it('άλλη επαφή, ή χωρίς δεσμό, ή χωρίς ταυτότητα ⇒ η σημερινή συμπεριφορά, αμετάβλητη', () => {
    const other = contact({ id: 'cont_2', type: 'company', companyName: 'BETA', logoURL: FIREBASE_URL });
    expect(resolveContactIdentityImage(other, identity()).imageUrl).toBe(FIREBASE_URL);
    expect(resolveContactIdentityImage(self(), identity({ selfContact: null })).imageUrl).toBe(FIREBASE_URL);
    expect(resolveContactIdentityImage(self(), null).imageUrl).toBe(FIREBASE_URL);
    expect(resolveContactIdentityImage(self()).imageUrl).toBe(FIREBASE_URL);
  });

  it('το id-μόνο κρίνει ίδια με το Contact (μία κρίση, `isWorkspaceSelfContact`)', () => {
    expect(isWorkspaceSelfContactId('cont_1', identity())).toBe(true);
    expect(isWorkspaceSelfContactId('cont_2', identity())).toBe(false);
    expect(isWorkspaceSelfContactId(undefined, identity())).toBe(false);
  });

  it('🔴 όσο φορτώνει η ταυτότητα ⇒ η επαφή-εταιρεία ΔΕΝ δείχνει το κρυφό logoURL (αρχικά)', () => {
    expect(resolveContactIdentityImage(self(), 'loading').imageUrl).toBeUndefined();
    expect(contactImageSourceUrl(self(), 'loading')).toBeUndefined();
    expect(isContactWorkspaceSelf(self(), 'loading')).toBe(false);
  });

  it('όσο φορτώνει ⇒ πρόσωπα και υπηρεσίες αμετάβλητα (μόνο εταιρεία δένεται ως χώρος)', () => {
    const person = contact({ type: 'individual', firstName: 'Α', photoURL: FIREBASE_URL, multiplePhotoURLs: ['x'] });
    const service = contact({ type: 'service', serviceName: 'ΔΟΥ', logoURL: FIREBASE_URL });
    expect(resolveContactIdentityImage(person, 'loading').imageUrl).toBe(FIREBASE_URL);
    expect(resolveContactIdentityImage(service, 'loading').imageUrl).toBe(FIREBASE_URL);
  });
});

describe('cache version (the bug the header shipped)', () => {
  const versioned = () =>
    resolveContactIdentityImage(contact({ type: 'individual', firstName: 'Α', photoURL: FIREBASE_URL, multiplePhotoURLs: [] })).imageUrl ?? '';

  it('keeps the Firebase token INTACT — it used to become `token=…?v=…`', () => {
    const url = new URL(versioned());
    expect(url.searchParams.get('token')).toBe('6e9ece47-tok');
    expect(url.searchParams.get('alt')).toBe('media');
  });

  it('the version is the numeric updatedAt, never `[object Object]`', () => {
    expect(new URL(versioned()).searchParams.get(CONTACT_IMAGE_VERSION_PARAM)).toBe(String(1791311079 * 1000));
  });

  it('a photo with a gallery is not versioned; contactImageSourceUrl is always the raw URL', () => {
    const withGallery = contact({ type: 'individual', firstName: 'Α', photoURL: FIREBASE_URL, multiplePhotoURLs: [FIREBASE_URL] });
    expect(resolveContactIdentityImage(withGallery).imageUrl).toBe(FIREBASE_URL);
    expect(contactImageSourceUrl(contact({ type: 'individual', photoURL: FIREBASE_URL, multiplePhotoURLs: [] }))).toBe(FIREBASE_URL);
  });

  it('a data: URL (unsaved preview) is passed through untouched', () => {
    const data = 'data:image/png;base64,AAAA';
    expect(resolveContactIdentityImage(contact({ type: 'individual', photoURL: data, multiplePhotoURLs: [] })).imageUrl).toBe(data);
  });
});
