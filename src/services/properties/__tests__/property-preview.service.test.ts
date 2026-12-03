/**
 * @jest-environment node
 */
import type { Firestore } from 'firebase-admin/firestore';

import { readPropertyPreview, readPropertyPreviews } from '../property-preview.service';
import { lookupOwnedProjection, ownedListingShape } from '@/services/listings/owned-listing-projection';
import { listPropertyMedia } from '@/services/property-media/property-media.service';

jest.mock('@/services/listings/owned-listing-projection', () => ({
  lookupOwnedProjection: jest.fn(),
  ownedListingShape: jest.fn(),
}));
jest.mock('@/services/property-media/property-media.service', () => ({
  listPropertyMedia: jest.fn(),
}));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() }),
}));

const lookupMock = lookupOwnedProjection as jest.MockedFunction<typeof lookupOwnedProjection>;
const shapeMock = ownedListingShape as jest.MockedFunction<typeof ownedListingShape>;
const mediaMock = listPropertyMedia as jest.MockedFunction<typeof listPropertyMedia>;

const db = {} as Firestore;

/** Το πλήρες σχήμα αγγελίας με επιπλέον πεδία που ΔΕΝ πρέπει να διαρρεύσουν. */
const SHAPE = {
  title: 'Διαμέρισμα Α1',
  type: 'apartment',
  areaSqm: 80,
  areaKind: 'gross',
  netAreaSqm: 70,
  floor: 2,
  floorKind: 'normal',
  position: { lat: 1, lng: 2 },
  price: 123456,
  secret: 'x',
};

const FACTS = {
  title: SHAPE.title,
  type: SHAPE.type,
  areaSqm: SHAPE.areaSqm,
  areaKind: SHAPE.areaKind,
  netAreaSqm: SHAPE.netAreaSqm,
  floor: SHAPE.floor,
  floorKind: SHAPE.floorKind,
  position: SHAPE.position,
};

function photo(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, downloadUrl: `https://x.test/${id}.jpg`, ...extra };
}

function company(propertyExtra: Record<string, unknown> = {}): Awaited<ReturnType<typeof lookupOwnedProjection>> {
  return {
    kind: 'found',
    source: 'company-property',
    ownerProperty: null,
    property: { ...propertyExtra },
    place: {},
    at: 't',
  } as unknown as Awaited<ReturnType<typeof lookupOwnedProjection>>;
}

function owner(thumbnail: unknown): Awaited<ReturnType<typeof lookupOwnedProjection>> {
  return {
    kind: 'found',
    source: 'owner-property',
    ownerProperty: { publication: { thumbnail } },
    property: {},
    place: {},
    at: 't',
  } as unknown as Awaited<ReturnType<typeof lookupOwnedProjection>>;
}

beforeEach(() => {
  jest.resetAllMocks();
  shapeMock.mockReturnValue(SHAPE as unknown as ReturnType<typeof ownedListingShape>);
});

describe('readPropertyPreview', () => {
  it('απούσα ⇒ null, χωρίς ανάγνωση μέσων', async () => {
    lookupMock.mockResolvedValue({ kind: 'absent' });
    await expect(readPropertyPreview(db, 'p1', 'u1', 'c1')).resolves.toBeNull();
    expect(mediaMock).not.toHaveBeenCalled();
  });

  it('ακίνητο γραφείου: μόνο τα πεδία της κάρτας + εξώφυλλο κατά τη δηλωμένη σειρά', async () => {
    lookupMock.mockResolvedValue(company({ publishedMediaOrder: ['f2', 'f1'] }));
    mediaMock.mockResolvedValue([photo('f1'), photo('f2')] as never);
    const result = await readPropertyPreview(db, 'p1', 'u1', 'c1');
    expect(result?.facts).toEqual(FACTS);
    expect(result?.facts).not.toHaveProperty('price');
    expect(result?.cover).toEqual({
      kind: 'photo',
      src: 'https://x.test/f2.jpg',
      srcSet: null,
      width: null,
      height: null,
      focalPoint: null,
    });
    expect(mediaMock).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'c1', propertyId: 'p1', limit: 30 }));
  });

  it('χωρίς δήλωση: μένει η σειρά ανάγνωσης', async () => {
    lookupMock.mockResolvedValue(company());
    mediaMock.mockResolvedValue([photo('f1'), photo('f2')] as never);
    const result = await readPropertyPreview(db, 'p1', 'u1', 'c1');
    expect(result?.cover).toMatchObject({ kind: 'photo', src: 'https://x.test/f1.jpg' });
  });

  it('χρησιμοποιεί preview src/srcSet όταν υπάρχει', async () => {
    lookupMock.mockResolvedValue(company());
    mediaMock.mockResolvedValue([
      photo('f1', {
        storagePath: 'companies/c1/entities/property/p1/domains/sales/categories/photos/files/file_1.jpg',
        contentType: 'image/jpeg',
        imageDimensions: { width: 4000, height: 3000 },
      }),
    ] as never);
    const result = await readPropertyPreview(db, 'p1', 'u1', 'c1');
    if (result?.cover.kind !== 'photo') throw new Error('expected photo cover');
    expect(result.cover.src).not.toBe('https://x.test/f1.jpg');
    expect(result.cover.srcSet).toEqual(expect.stringContaining('w'));
    expect(result.cover.width).toBe(4000);
    expect(result.cover.height).toBe(3000);
  });

  it('ακίνητο γραφείου χωρίς φωτογραφίες ⇒ none', async () => {
    lookupMock.mockResolvedValue(company());
    mediaMock.mockResolvedValue([] as never);
    const result = await readPropertyPreview(db, 'p1', 'u1', 'c1');
    expect(result).toEqual({ facts: FACTS, cover: { kind: 'none' } });
  });

  it('ακίνητο ιδιώτη με thumbnail ⇒ φωτογραφία με srcSet, χωρίς listPropertyMedia', async () => {
    lookupMock.mockResolvedValue(
      owner({
        url: 'https://x.test/t.jpg',
        width: 800,
        height: 600,
        sources: [
          { url: 'https://x.test/t-400.jpg', width: 400 },
          { url: 'https://x.test/t-800.jpg', width: 800 },
        ],
      }),
    );
    const result = await readPropertyPreview(db, 'ownp_1', 'u1', 'c1');
    expect(result?.cover).toEqual({
      kind: 'photo',
      src: 'https://x.test/t.jpg',
      srcSet: 'https://x.test/t-400.jpg 400w, https://x.test/t-800.jpg 800w',
      width: 800,
      height: 600,
      focalPoint: null,
    });
    expect(mediaMock).not.toHaveBeenCalled();
  });

  it('ακίνητο ιδιώτη χωρίς thumbnail ⇒ none, χωρίς listPropertyMedia', async () => {
    lookupMock.mockResolvedValue(owner(undefined));
    const result = await readPropertyPreview(db, 'ownp_1', 'u1', 'c1');
    expect(result?.cover).toEqual({ kind: 'none' });
    expect(mediaMock).not.toHaveBeenCalled();
  });
});

describe('readPropertyPreviews (ADR-958 §3.4)', () => {
  it('απούσα/ξένη ⇒ ΛΕΙΠΕΙ από το αποτέλεσμα· οι υπόλοιπες με τη δική τους ταυτότητα', async () => {
    lookupMock.mockImplementation(async (_db, id) =>
      id === 'ownp_x' ? ({ kind: 'absent' } as Awaited<ReturnType<typeof lookupOwnedProjection>>) : owner(undefined));
    const result = await readPropertyPreviews(db, ['ownp_1', 'ownp_x', 'ownp_2'], 'u1', 'c1');
    expect(Object.keys(result).sort()).toEqual(['ownp_1', 'ownp_2']);
    expect(result.ownp_1.facts).toEqual(FACTS);
  });

  it('αποτυχία ενός ακινήτου ΔΕΝ ρίχνει τα υπόλοιπα', async () => {
    lookupMock.mockImplementation(async (_db, id) => {
      if (id === 'ownp_bad') throw new Error('boom');
      return owner(undefined);
    });
    const result = await readPropertyPreviews(db, ['ownp_bad', 'ownp_ok'], 'u1', 'c1');
    expect(Object.keys(result)).toEqual(['ownp_ok']);
  });

  it('κάθε ταυτότητα από τον ΙΔΙΟ κριτή κηδεμονίας (uid + companyId του αιτούντος)', async () => {
    lookupMock.mockResolvedValue(owner(undefined));
    await readPropertyPreviews(db, ['ownp_1', 'ownp_2'], 'u9', 'c9');
    expect(lookupMock).toHaveBeenCalledWith(db, 'ownp_1', 'u9', 'c9');
    expect(lookupMock).toHaveBeenCalledWith(db, 'ownp_2', 'u9', 'c9');
  });
});
