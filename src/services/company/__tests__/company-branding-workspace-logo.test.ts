/**
 * @jest-environment node
 *
 * @fileoverview **Το λογότυπο του ΧΩΡΟΥ στη βιτρίνα** (ADR-951 §4.11 — Β2β).
 * @related services/company/company-branding-resolver.ts · lib/company/brand-logo-public-url.ts
 *
 * 🔴 **Το σφάλμα**: ο resolver έδινε το `companies.logoURL` — διαδρομή του `/api/storage/file`, που θέλει σύνδεση ⇒
 * 403 στη βιτρίνα, λογότυπο Pagonis στο PDF κάθε χώρου, σπασμένη εικόνα στο email. Και η επαφή του χώρου έδειχνε το
 * **κρυφό** `logoURL` της.
 *
 * | # | Άγκυρα | Μετάλλαξη που τη ρίχνει |
 * |---|---|---|
 * | Λ1 | fallback χώρου ⇒ δημόσια διαδρομή του `brandLogo` + `logoFileId`, ποτέ το παράγωγο `logoURL` | ανάγνωση `tenant.logoURL` |
 * | Λ2 | επαφή του έργου = ο χώρος ⇒ στοιχεία επαφής, λογότυπο του χώρου | αφαίρεση του κλάδου «επαφή χώρου» |
 * | Λ3 | επαφή του χώρου, χώρος χωρίς λογότυπο ⇒ κανένα λογότυπο, ποτέ το κρυφό | `?? branding.logoUrl` |
 * | Λ4 | άλλη επαφή ⇒ το δικό της `logoURL`, κανένα `logoFileId` (Β2β (β)) | λογότυπο χώρου σε κάθε επαφή |
 * | Λ5 | χώρος χωρίς `brandLogo` ⇒ κανένα λογότυπο | εφεδρεία στο `logoURL` |
 */

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { resolveShowcaseCompanyBranding } from '@/services/company/company-branding-resolver';

const COMPANY = 'comp_ws';
const PROJECT = 'proj_1';
const SELF_CONTACT = 'cont_self';
const OTHER_CONTACT = 'cont_other';
const FILE_ID = 'file_f5cb444f-1111-4111-8111-111111111111';
const PUBLIC_PATH = `/api/public/brand-logo/${FILE_ID}`;
const PROXY_URL = '/api/storage/file/companies/comp_ws/old.png';

const BRAND_LOGO = {
  fileId: FILE_ID,
  storagePath: `companies/${COMPANY}/entities/company/${COMPANY}/photos/${FILE_ID}.png`,
  generation: '1600000000000001',
  sha256: 'a'.repeat(64),
  contentType: 'image/png',
  width: 512,
  height: 512,
  sizeBytes: 3,
  updatedAt: '2026-11-01T00:00:00.000Z',
};

const SELF_LINK = { contactId: SELF_CONTACT, linkedAt: '2026-11-01T00:00:00.000Z', linkedBy: 'u_admin' };

function seed(fake: FakeFirestore, tenant: Record<string, unknown>, linkedContactId?: string): void {
  fake.seed(COLLECTIONS.COMPANIES, COMPANY, { name: 'Χώρος ΑΕ', logoURL: PROXY_URL, ...tenant });
  fake.seed(COLLECTIONS.PROJECTS, PROJECT, linkedContactId ? { linkedCompanyId: linkedContactId } : {});
  fake.seed(COLLECTIONS.CONTACTS, SELF_CONTACT, { companyName: 'Χώρος ΑΕ', logoURL: 'https://cdn.example.com/hidden.png' });
  fake.seed(COLLECTIONS.CONTACTS, OTHER_CONTACT, { companyName: 'Πελάτης ΑΕ', logoURL: 'https://cdn.example.com/client.png' });
}

async function resolve(tenant: Record<string, unknown>, linkedContactId?: string) {
  const fake = new FakeFirestore();
  seed(fake, tenant, linkedContactId);
  return resolveShowcaseCompanyBranding({
    adminDb: fake as unknown as AdminFirestore,
    propertyData: { projectId: PROJECT },
    companyId: COMPANY,
  });
}

describe('το λογότυπο του χώρου στη βιτρίνα', () => {
  it('Λ1 fallback χώρου ⇒ δημόσια διαδρομή του brandLogo, ποτέ το παράγωγο logoURL', async () => {
    const branding = await resolve({ brandLogo: BRAND_LOGO, selfContact: SELF_LINK });
    expect(branding).toMatchObject({ source: 'tenant', logoUrl: PUBLIC_PATH, logoFileId: FILE_ID });
  });

  it('Λ2 η επαφή του έργου είναι ο χώρος ⇒ στοιχεία επαφής, λογότυπο του χώρου', async () => {
    const branding = await resolve({ brandLogo: BRAND_LOGO, selfContact: SELF_LINK }, SELF_CONTACT);
    expect(branding).toMatchObject({ source: 'contact', name: 'Χώρος ΑΕ', logoUrl: PUBLIC_PATH, logoFileId: FILE_ID });
  });

  it('Λ3 επαφή του χώρου, χώρος χωρίς λογότυπο ⇒ κανένα λογότυπο, ποτέ το κρυφό', async () => {
    const branding = await resolve({ selfContact: SELF_LINK }, SELF_CONTACT);
    expect(branding.source).toBe('contact');
    expect(branding.logoUrl).toBeUndefined();
    expect(branding.logoFileId).toBeUndefined();
  });

  it('Λ4 άλλη επαφή ⇒ το δικό της λογότυπο, κανένα logoFileId', async () => {
    const branding = await resolve({ brandLogo: BRAND_LOGO, selfContact: SELF_LINK }, OTHER_CONTACT);
    expect(branding).toMatchObject({ source: 'contact', name: 'Πελάτης ΑΕ', logoUrl: 'https://cdn.example.com/client.png' });
    expect(branding.logoFileId).toBeUndefined();
  });

  it('Λ5 χώρος χωρίς brandLogo ⇒ κανένα λογότυπο (η προεπιλογή της επιφάνειας)', async () => {
    const branding = await resolve({});
    expect(branding.source).toBe('tenant');
    expect(branding.logoUrl).toBeUndefined();
    expect(branding.logoFileId).toBeUndefined();
  });
});
