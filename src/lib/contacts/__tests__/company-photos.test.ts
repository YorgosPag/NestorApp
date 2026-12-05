/**
 * Η συλλογή φωτογραφιών εταιρείας — καθαρό μοντέλο (ADR-956 (α)).
 */

import {
  COMPANY_PHOTO_CAPTION_MAX,
  COMPANY_PHOTO_SUBJECTS,
  COMPANY_PHOTOS_MAX,
  bareCompanyPhoto,
  companyPhotoUrls,
  formatCompanyPhotoCaption,
  formatCompanyPhotoFocalPoint,
  missingCompanyPhotoSubjects,
  moveCompanyPhotoFirst,
  readCompanyPhotos,
  withCompanyPhoto,
  withCompanyPhotoDetails,
  withoutCompanyPhoto,
  type CompanyPhoto,
} from '../company-photos';

const url = (n: number) => `https://firebasestorage.googleapis.com/v0/b/x/o/company_${n}.jpg`;
const photo = (n: number, extra: Partial<CompanyPhoto> = {}): CompanyPhoto => ({ ...bareCompanyPhoto(url(n), `file_${n}`), ...extra });

describe('readCompanyPhotos — η μία ανάγνωση, ποτέ δεν πετά', () => {
  it('διαβάζει έγκυρες εγγραφές με τη σειρά τους', () => {
    const raw = [
      { fileId: 'file_1', url: url(1), subject: 'team', caption: { el: 'Η ομάδα', en: 'The team' }, focalPoint: { x: 0.3, y: 0.6 } },
      { fileId: 'file_2', url: url(2), subject: null, caption: {} },
    ];
    expect(readCompanyPhotos(raw)).toEqual([
      { fileId: 'file_1', url: url(1), subject: 'team', caption: { el: 'Η ομάδα', en: 'The team' }, focalPoint: { x: 0.3, y: 0.6 } },
      { fileId: 'file_2', url: url(2), subject: null, caption: {}, focalPoint: null },
    ]);
  });

  it('η άκυρη γραμμή πέφτει ΜΟΝΗ της — blob:, data:, κενό, σκουπίδι', () => {
    const raw = [null, 'x', { url: 'blob:abc' }, { url: 'data:image/png;base64,AA' }, { url: '' }, { url: url(3) }];
    expect(companyPhotoUrls(readCompanyPhotos(raw))).toEqual([url(3)]);
  });

  it('άγνωστο είδος ⇒ null (ποτέ μαντεψιά)· κενό fileId ⇒ null', () => {
    const [read] = readCompanyPhotos([{ fileId: '  ', url: url(1), subject: 'kitchen' }]);
    expect(read).toEqual({ fileId: null, url: url(1), subject: null, caption: {}, focalPoint: null });
  });

  it('σημείο εστίασης (ADR-957 §3.25 Β3): άκυρο ⇒ null («κανείς δεν δήλωσε» = κέντρο), η φωτογραφία ΜΕΝΕΙ', () => {
    const raw = [
      { url: url(1), focalPoint: { x: 1.2, y: 0.5 } },
      { url: url(2), focalPoint: 'center' },
      { url: url(3), focalPoint: { x: 0.5, y: 0.5, extra: 1 } },
      { url: url(4), focalPoint: { x: 0, y: 1 } },
    ];
    expect(readCompanyPhotos(raw).map((read) => read.focalPoint)).toEqual([null, null, null, { x: 0, y: 1 }]);
  });

  it('λεζάντα: κενά φεύγουν, άγνωστη γλώσσα φεύγει, κόβεται στο όριο', () => {
    const long = 'α'.repeat(COMPANY_PHOTO_CAPTION_MAX + 30);
    const [read] = readCompanyPhotos([{ url: url(1), caption: { el: long, en: '   ', xx: 'nope' } }]);
    expect(read.caption).toEqual({ el: 'α'.repeat(COMPANY_PHOTO_CAPTION_MAX) });
  });

  it('διπλή διεύθυνση κρατιέται ΜΙΑ φορά· το πλήθος κόβεται στο ανώτατο', () => {
    const raw = [...Array.from({ length: COMPANY_PHOTOS_MAX + 3 }, (_, i) => ({ url: url(i) })), { url: url(0) }];
    const read = readCompanyPhotos(raw);
    expect(read).toHaveLength(COMPANY_PHOTOS_MAX);
    expect(new Set(companyPhotoUrls(read)).size).toBe(COMPANY_PHOTOS_MAX);
  });

  it('παλιό έγγραφο: χωρίς companyPhotos ⇒ οι παλιές διευθύνσεις ως γυμνές εγγραφές (μηδενική απώλεια)', () => {
    expect(readCompanyPhotos(undefined, [url(1), 'blob:x', url(2)])).toEqual([
      bareCompanyPhoto(url(1)), bareCompanyPhoto(url(2)),
    ]);
  });

  it('ΥΠΑΡΧΕΙ companyPhotos (ακόμη και κενό) ⇒ τα παλιά URLs αγνοούνται — η αυθεντία νικά το κάτοπτρο', () => {
    expect(readCompanyPhotos([], [url(1)])).toEqual([]);
  });
});

describe('πράξεις — καθαρές, χωρίς μετάλλαξη', () => {
  const base = [photo(1), photo(2), photo(3)];

  it('withCompanyPhoto: στο τέλος· ίδια διεύθυνση ⇒ καμία δεύτερη εγγραφή (ιδεμποτία)', () => {
    expect(companyPhotoUrls(withCompanyPhoto(base, photo(4)))).toEqual([url(1), url(2), url(3), url(4)]);
    expect(withCompanyPhoto(base, photo(2))).toHaveLength(3);
    expect(base).toHaveLength(3);
  });

  it('withCompanyPhoto: γεμάτη συλλογή ⇒ αγνοείται', () => {
    const full = Array.from({ length: COMPANY_PHOTOS_MAX }, (_, i) => photo(i));
    expect(withCompanyPhoto(full, photo(99))).toHaveLength(COMPANY_PHOTOS_MAX);
  });

  it('moveCompanyPhotoFirst: γίνεται εξώφυλλο, οι άλλες κρατούν τη σειρά τους', () => {
    expect(companyPhotoUrls(moveCompanyPhotoFirst(base, url(3)))).toEqual([url(3), url(1), url(2)]);
    expect(companyPhotoUrls(moveCompanyPhotoFirst(base, url(9)))).toEqual([url(1), url(2), url(3)]);
  });

  it('withoutCompanyPhoto: αφαιρεί μόνο τη ζητούμενη', () => {
    expect(companyPhotoUrls(withoutCompanyPhoto(base, url(2)))).toEqual([url(1), url(3)]);
  });

  it('withCompanyPhotoDetails: αλλάζει είδος/λεζάντα/σημείο μόνο της ζητούμενης, κανονικοποιημένα', () => {
    const next = withCompanyPhotoDetails(base, url(2), {
      subject: 'equipment', caption: { el: '  Γερανός  ' }, focalPoint: { x: 0.25, y: 0.75 },
    });
    expect(next[1]).toEqual({ ...photo(2), subject: 'equipment', caption: { el: 'Γερανός' }, focalPoint: { x: 0.25, y: 0.75 } });
    expect(next[0]).toBe(base[0]);
  });

  it('withCompanyPhotoDetails: focalPoint null ⇒ η δήλωση ΦΕΥΓΕΙ (πίσω στο κέντρο)', () => {
    const declared = [photo(1, { focalPoint: { x: 0.1, y: 0.2 } })];
    const next = withCompanyPhotoDetails(declared, url(1), { subject: null, caption: {}, focalPoint: null });
    expect(next[0].focalPoint).toBeNull();
  });
});

describe('συμβουλή και ιστορικό', () => {
  it('missingCompanyPhotoSubjects: τα είδη που δεν καλύπτονται, με τη σειρά του λεξιλογίου', () => {
    const photos = [photo(1, { subject: 'team' }), photo(2, { subject: 'exterior' }), photo(3)];
    expect(missingCompanyPhotoSubjects(photos)).toEqual(
      COMPANY_PHOTO_SUBJECTS.filter((subject) => subject !== 'team' && subject !== 'exterior'),
    );
  });

  it('formatCompanyPhotoCaption: ταυτοτικό κείμενο ανά γλώσσα· χωρίς κείμενο ⇒ null', () => {
    expect(formatCompanyPhotoCaption({ caption: { en: 'Team', el: 'Ομάδα' } })).toBe('el: Ομάδα · en: Team');
    expect(formatCompanyPhotoCaption({ caption: { el: 'Ομάδα' } })).not.toBe(formatCompanyPhotoCaption({ caption: { en: 'Ομάδα' } }));
    expect(formatCompanyPhotoCaption({ caption: {} })).toBeNull();
    expect(formatCompanyPhotoCaption({})).toBeNull();
  });

  it('formatCompanyPhotoFocalPoint: ταυτοτικό κείμενο σε ποσοστά· χωρίς έγκυρο σημείο ⇒ null', () => {
    expect(formatCompanyPhotoFocalPoint({ focalPoint: { x: 0.3, y: 0.625 } })).toBe('x 30% · y 63%');
    expect(formatCompanyPhotoFocalPoint({ focalPoint: { x: 2, y: 0 } })).toBeNull();
    expect(formatCompanyPhotoFocalPoint({})).toBeNull();
  });
});
