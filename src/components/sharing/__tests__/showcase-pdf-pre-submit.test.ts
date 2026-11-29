/**
 * @fileoverview **Το PDF της βιτρίνας ζητιέται ΣΤΟΝ ΧΩΡΟ όπου βρίσκεσαι** — ADR-951 §4.11.1.
 *
 * 🔬 Μετρημένο στην παραγωγή 2026-11-29: «Κοινοποίηση Έργου» στον χώρο δοκιμής, με λογαριασμό άλλης εταιρείας
 * ⇒ `POST /api/projects/{id}/showcase/pdf` ⇒ **500 `Tenant isolation violation for project`**, κανένας σύνδεσμος.
 * Αιτία: ωμό `fetch` ⇒ καμία δήλωση χώρου ⇒ ο server κρίνει την εταιρεία του λογαριασμού ⇒ ο snapshot builder
 * βλέπει έργο «ξένης» εταιρείας. Ίδιο σχήμα με ADR-841 Α23.14 (προεπισκόπηση βιτρίνας).
 *
 * Δύο σκέλη: (α) **συμπεριφορά** — ο παραγωγός ρωτά μέσω `apiClient.post` χωρίς αυτόματη επανάληψη·
 * (β) **κανένας** κλήτης `…/showcase/pdf` του πελάτη δεν ξαναγυρίζει σε ωμό `fetch` ή σε δικό του αντίγραφο.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

import { createShowcasePdfPreSubmit } from '../showcase-pdf-pre-submit';

jest.mock('@/lib/api/enterprise-api-client', () => ({
  apiClient: { post: jest.fn() },
}));

const { apiClient: mockApiClient } = jest.requireMock<{ apiClient: { post: jest.Mock } }>(
  '@/lib/api/enterprise-api-client',
);

const ENDPOINT = '/api/projects/proj_x/showcase/pdf';

beforeEach(() => {
  mockApiClient.post.mockReset();
});

describe('§4.11.1 (α) — ο παραγωγός ρωτά ΜΕΣΩ apiClient (άρα με δήλωση χώρου)', () => {
  it('στέλνει endpoint + σώμα, χωρίς αυτόματη επανάληψη, και επιστρέφει το showcaseMeta', async () => {
    mockApiClient.post.mockResolvedValue({
      pdfStoragePath: ' companies/c/x.pdf ',
      pdfRegeneratedAt: '2026-11-29T10:00:00.000Z',
    });
    const result = await createShowcasePdfPreSubmit(ENDPOINT, { locale: 'el' })();
    expect(mockApiClient.post).toHaveBeenCalledWith(ENDPOINT, { locale: 'el' }, { retry: false });
    expect(result).toEqual({
      showcaseMeta: { pdfStoragePath: 'companies/c/x.pdf', pdfRegeneratedAt: '2026-11-29T10:00:00.000Z' },
    });
  });

  it('χωρίς διαδρομή αποθήκευσης ⇒ αποτυγχάνει, δεν φτιάχνει σύνδεσμο χωρίς PDF', async () => {
    mockApiClient.post.mockResolvedValue({ pdfStoragePath: '  ' });
    await expect(createShowcasePdfPreSubmit(ENDPOINT)()).rejects.toThrow('no storage path');
  });

  it('το σφάλμα του server ανεβαίνει ακέραιο (δεν καταπίνεται)', async () => {
    mockApiClient.post.mockRejectedValue(new Error('boom'));
    await expect(createShowcasePdfPreSubmit(ENDPOINT)()).rejects.toThrow('boom');
  });
});

/** Οι κλήτες του πελάτη που ζητούν PDF βιτρίνας — καθένας πρέπει να περνά από τον ΕΝΑ παραγωγό. */
const SRC = join(__dirname, '..', '..', '..');
const CLIENT_CALLERS = [
  'components/projects/project-details.tsx',
  'components/building-management/BuildingDetails.tsx',
  'features/property-detail-surface/usePropertyShowcase.ts',
] as const;

/** Κώδικας χωρίς σχόλια — ώστε μια αναφορά σε `fetch(` μέσα σε σχόλιο να μην κρίνεται. */
function codeOf(relative: string): string {
  const source = readFileSync(join(SRC, relative), 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('§4.11.1 (β) — κανένας κλήτης `…/showcase/pdf` με ωμό fetch', () => {
  it.each(CLIENT_CALLERS)('%s περνά από το createShowcasePdfPreSubmit', (file) => {
    const code = codeOf(file);
    expect(code).toMatch(/\bcreateShowcasePdfPreSubmit\s*\(/);
    // ⚠️ Όχι `[^)]*`: σταματά στο `)` του `encodeURIComponent(id)` και ΔΕΝ θα έπιανε το παλιό σφάλμα του ακινήτου.
    expect(code).not.toMatch(/\bfetch\s*\([\s\S]{0,200}?showcase\/pdf/);
  });

  it('ο ίδιος ο παραγωγός δεν καλεί ωμό fetch', () => {
    expect(codeOf('components/sharing/showcase-pdf-pre-submit.ts')).not.toMatch(/\bfetch\s*\(/);
  });
});
