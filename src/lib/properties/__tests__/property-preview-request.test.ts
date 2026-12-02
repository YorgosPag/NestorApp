import { propertyPreviewPath, readPropertyPreviewPropertyId } from '../property-preview-request';

describe('property-preview-request', () => {
  it('propertyPreviewPath κωδικοποιεί την ταυτότητα', () => {
    expect(propertyPreviewPath('prop_1')).toBe('/api/property-preview?propertyId=prop_1');
    const path = propertyPreviewPath('a b&c=d');
    expect(path).not.toContain(' ');
    expect(path).not.toContain('&c=');
    expect(new URL(path, 'http://x.test').searchParams.get('propertyId')).toBe('a b&c=d');
  });

  it('readPropertyPreviewPropertyId δέχεται έγκυρη τιμή και όριο 128', () => {
    expect(readPropertyPreviewPropertyId(new URLSearchParams('propertyId=prop_1'))).toBe('prop_1');
    const max = 'a'.repeat(128);
    expect(readPropertyPreviewPropertyId(new URLSearchParams({ propertyId: max }))).toBe(max);
  });

  it.each([
    ['λείπει', ''],
    ['κενή', 'propertyId='],
    ['κενά πριν', 'propertyId=%20abc'],
    ['κενά στο τέλος', 'propertyId=abc%20'],
    ['μόνο κενά', 'propertyId=%20%20'],
  ])('απορρίπτει: %s', (_label, query) => {
    expect(readPropertyPreviewPropertyId(new URLSearchParams(query))).toBeNull();
  });

  it('απορρίπτει >128 χαρακτήρες', () => {
    expect(readPropertyPreviewPropertyId(new URLSearchParams({ propertyId: 'a'.repeat(129) }))).toBeNull();
  });
});
