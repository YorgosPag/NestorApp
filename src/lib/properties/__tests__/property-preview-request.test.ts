import {
  PROPERTY_PREVIEW_MAX_IDS,
  propertyPreviewsPath,
  readPropertyPreviewPropertyIds,
} from '../property-preview-request';

const read = (query: string | URLSearchParams) =>
  readPropertyPreviewPropertyIds(typeof query === 'string' ? new URLSearchParams(query) : query);

describe('property-preview-request (μαζικό συμβόλαιο, ADR-958 §3.4)', () => {
  it('propertyPreviewsPath: επαναλαμβανόμενη παράμετρος, κωδικοποιημένη', () => {
    expect(propertyPreviewsPath(['prop_1', 'ownp_2'])).toBe('/api/property-preview?propertyId=prop_1&propertyId=ownp_2');
    const path = propertyPreviewsPath(['a b&c=d']);
    expect(path).not.toContain(' ');
    expect(path).not.toContain('&c=');
    expect(new URL(path, 'http://x.test').searchParams.getAll('propertyId')).toEqual(['a b&c=d']);
  });

  it('η διαδρομή του browser διαβάζεται πίσω ίδια από τον server (στρογγυλή διαδρομή)', () => {
    const ids = ['prop_1', 'ownp_2', 'a b&c=d'];
    expect(read(new URL(propertyPreviewsPath(ids), 'http://x.test').searchParams)).toEqual(ids);
  });

  it('δέχεται έγκυρες τιμές και όριο 128 χαρακτήρων ανά ταυτότητα', () => {
    expect(read('propertyId=prop_1')).toEqual(['prop_1']);
    const max = 'a'.repeat(128);
    expect(read(new URLSearchParams({ propertyId: max }))).toEqual([max]);
  });

  it('αφαιρεί διπλότυπα, κρατώντας τη σειρά πρώτης εμφάνισης', () => {
    expect(read('propertyId=b&propertyId=a&propertyId=b')).toEqual(['b', 'a']);
  });

  it(`δέχεται ακριβώς ${PROPERTY_PREVIEW_MAX_IDS} μοναδικές, απορρίπτει μία παραπάνω`, () => {
    const ids = Array.from({ length: PROPERTY_PREVIEW_MAX_IDS }, (_, i) => `p${i}`);
    expect(read(new URL(propertyPreviewsPath(ids), 'http://x.test').searchParams)).toEqual(ids);
    expect(read(new URL(propertyPreviewsPath([...ids, 'extra']), 'http://x.test').searchParams)).toBeNull();
  });

  it('διπλότυπα ΔΕΝ μετρούν στο όριο', () => {
    const ids = Array.from({ length: PROPERTY_PREVIEW_MAX_IDS }, (_, i) => `p${i}`);
    expect(read(new URL(propertyPreviewsPath([...ids, 'p0']), 'http://x.test').searchParams)).toEqual(ids);
  });

  it.each([
    ['λείπει', ''],
    ['κενή', 'propertyId='],
    ['κενά πριν', 'propertyId=%20abc'],
    ['κενά στο τέλος', 'propertyId=abc%20'],
    ['μόνο κενά', 'propertyId=%20%20'],
    ['μία άκυρη ανάμεσα σε έγκυρες', 'propertyId=ok&propertyId=%20bad'],
  ])('απορρίπτει ΟΛΟ το αίτημα: %s', (_label, query) => {
    expect(read(query)).toBeNull();
  });

  it('απορρίπτει >128 χαρακτήρες', () => {
    expect(read(new URLSearchParams({ propertyId: 'a'.repeat(129) }))).toBeNull();
  });
});
