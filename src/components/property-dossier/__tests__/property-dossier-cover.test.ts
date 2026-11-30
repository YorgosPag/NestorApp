/**
 * @fileoverview 🏆 **ΑΓΚΥΡΑ του ADR-866 §2.13** — ποιο αρχείο είναι το εξώφυλλο ενός φακέλου.
 * @related components/property-dossier/property-dossier-cover.ts
 *
 * | Μετάλλαξη | Αποτέλεσμα |
 * |---|---|
 * | σχέδιο πριν από φωτογραφία | «η φωτογραφία κερδίζει» ⇒ 🔴 |
 * | νεότερη φωτογραφία πρώτη | «η πρώτη που ανέβηκε» ⇒ 🔴 |
 * | αφαίρεση του ελέγχου `entityId` | «αρχείο άλλου φακέλου» ⇒ 🔴 |
 * | DXF χωρίς εικόνα δημοσίευσης γίνεται εξώφυλλο | «δεν γεμίζει με εικονίδιο» ⇒ 🔴 |
 * | κανόνας «κατηγορία floorplans» αντί του κριτή καρτέλας | «τοπογραφικό σε οικόπεδο» ⇒ 🔴 |
 * | η επιλογή του ανθρώπου αγνοείται | «το επιλεγμένο κερδίζει» ⇒ 🔴 |
 * | επιλεγμένο αρχείο που λείπει/δεν απεικονίζεται γίνεται εξώφυλλο | «σιωπηλή επιστροφή στο αυτόματο» ⇒ 🔴 |
 * | το επιλεγμένο εμφανίζεται ΔΥΟ φορές στη λίστα | «χωρίς διπλή εγγραφή» ⇒ 🔴 |
 * | η λίστα υποψηφίων κόβεται στον πρώτο | «όλοι οι υποψήφιοι, με σειρά» ⇒ 🔴 (η κάρτα δεν θα είχε επόμενο ⇒ βουβό πλαίσιο) |
 */

import {
  dossierChosenCoverOf,
  dossierCoverCandidatesOf,
  dossierCoverOf,
  dossierFilesById,
  type DossierCoverCandidate,
  type DossierCoverOwner,
} from '../property-dossier-cover';

const HOUSE: DossierCoverOwner = { id: 'pdos_a', label: 'Σπίτι', userId: 'user-1', type: 'detached_house' };
const LAND: DossierCoverOwner = { id: 'pdos_a', label: 'Οικόπεδο', userId: 'user-1', type: 'plot' };

function file(id: string, over: Partial<DossierCoverCandidate> = {}): DossierCoverCandidate {
  return {
    id,
    entityId: HOUSE.id,
    storagePath: `people/user-1/entities/property_dossier/pdos_a/files/${id}.jpg`,
    ext: 'jpg',
    contentType: 'image/jpeg',
    createdAt: '2026-09-22T10:00:00.000Z',
    domain: 'sales',
    category: 'photos',
    purpose: 'view',
    ...over,
  };
}

const PLAN_PDF: Partial<DossierCoverCandidate> = {
  domain: 'construction',
  category: 'floorplans',
  purpose: 'dossier-floorplan',
  ext: 'pdf',
  contentType: 'application/pdf',
};

describe('🏆 ADR-866 §2.13 — `dossierCoverOf`', () => {
  it('φάκελος χωρίς αρχεία ⇒ `null` (η κάρτα λέει την απουσία)', () => {
    expect(dossierCoverOf(HOUSE, [])).toBeNull();
  });

  it('η φωτογραφία κερδίζει το σχέδιο, ακόμη κι αν το σχέδιο ανέβηκε πρώτο', () => {
    const plan = file('file_plan', { ...PLAN_PDF, createdAt: '2026-09-01T10:00:00.000Z' });
    const photo = file('file_photo', { createdAt: '2026-09-20T10:00:00.000Z' });

    expect(dossierCoverOf(HOUSE, [plan, photo])).toEqual({ file: photo, kind: 'photo' });
  });

  it('η ΠΡΩΤΗ φωτογραφία που ανέβηκε — δεν αλλάζει όταν προστίθενται νέες', () => {
    const first = file('file_b', { createdAt: '2026-09-01T10:00:00.000Z' });
    const later = file('file_a', { createdAt: '2026-09-30T10:00:00.000Z' });

    expect(dossierCoverOf(HOUSE, [later, first])?.file.id).toBe('file_b');
  });

  it('ίδια στιγμή ⇒ σταθερή σειρά κατά ταυτότητα (ανεξάρτητα από τη σειρά του στιγμιοτύπου)', () => {
    const a = file('file_a');
    const b = file('file_b');

    expect(dossierCoverOf(HOUSE, [b, a])?.file.id).toBe('file_a');
    expect(dossierCoverOf(HOUSE, [a, b])?.file.id).toBe('file_a');
  });

  it('χωρίς φωτογραφία ⇒ το σχέδιο (PDF: σελίδα 1)', () => {
    const plan = file('file_plan', PLAN_PDF);

    expect(dossierCoverOf(HOUSE, [plan])).toEqual({ file: plan, kind: 'drawing' });
  });

  it('DXF χωρίς έτοιμη εικόνα δημοσίευσης ΔΕΝ γίνεται εξώφυλλο — θα έδειχνε εικονίδιο αρχείου', () => {
    const dxf = file('file_dxf', { ...PLAN_PDF, ext: 'dxf', contentType: 'application/dxf' });

    expect(dossierCoverOf(HOUSE, [dxf])).toBeNull();
  });

  it('σε ΟΙΚΟΠΕΔΟ το τοπογραφικό είναι σχέδιο, παρότι ζει ως έγγραφο (`admin`/`documents`)', () => {
    const topo = file('file_topo', {
      domain: 'admin',
      category: 'documents',
      purpose: 'study-topographic',
      ext: 'pdf',
      contentType: 'application/pdf',
    });

    expect(dossierCoverOf(LAND, [topo])).toEqual({ file: topo, kind: 'drawing' });
  });

  it('έγγραφο (τίτλος) δεν γίνεται ποτέ εξώφυλλο', () => {
    const deed = file('file_deed', {
      domain: 'admin',
      category: 'documents',
      purpose: 'study-title-deed',
      ext: 'pdf',
      contentType: 'application/pdf',
    });

    expect(dossierCoverOf(HOUSE, [deed])).toBeNull();
  });

  it('αρχείο ΑΛΛΟΥ φακέλου αγνοείται', () => {
    expect(dossierCoverOf(HOUSE, [file('file_other', { entityId: 'pdos_b' })])).toBeNull();
  });

  it('δεν αλλάζει τη λίστα εισόδου (η ζωντανή κατάσταση του hook μένει ανέγγιχτη)', () => {
    const input = [file('file_b', { createdAt: '2026-09-30T10:00:00.000Z' }), file('file_a')];
    const snapshot = [...input];
    dossierCoverOf(HOUSE, input);

    expect(input).toEqual(snapshot);
  });
});

describe('🏆 ADR-866 §2.13 — `dossierCoverCandidatesOf` (η κάρτα περπατά τη λίστα όταν μια εικόνα δεν φορτώνει)', () => {
  it('όλοι οι υποψήφιοι, με σειρά: φωτογραφίες (παλαιότερη πρώτη), μετά σχέδια — ποτέ έγγραφο ή ξένο αρχείο', () => {
    const plan = file('file_plan', { ...PLAN_PDF, createdAt: '2026-09-01T10:00:00.000Z' });
    const later = file('file_later', { createdAt: '2026-09-30T10:00:00.000Z' });
    const first = file('file_first', { createdAt: '2026-09-10T10:00:00.000Z' });
    const foreign = file('file_other', { entityId: 'pdos_b' });
    const deed = file('file_deed', { domain: 'admin', category: 'documents', purpose: 'study-title-deed', ext: 'pdf', contentType: 'application/pdf' });

    const covers = dossierCoverCandidatesOf(HOUSE, [plan, later, foreign, deed, first]);

    expect(covers.map((cover) => [cover.file.id, cover.kind])).toEqual([
      ['file_first', 'photo'],
      ['file_later', 'photo'],
      ['file_plan', 'drawing'],
    ]);
  });

  it('το `dossierCoverOf` είναι ο ΠΡΩΤΟΣ της λίστας — μία κρίση, όχι δύο', () => {
    const files = [file('file_plan', PLAN_PDF), file('file_photo')];

    expect(dossierCoverOf(HOUSE, files)).toEqual(dossierCoverCandidatesOf(HOUSE, files)[0]);
    expect(dossierCoverCandidatesOf(HOUSE, [])).toEqual([]);
  });
});

describe('🏆 ADR-866 §2.13.2 — «Ορισμός ως εξώφυλλο»: η επιλογή του ανθρώπου', () => {
  const first = file('file_first', { createdAt: '2026-09-01T10:00:00.000Z' });
  const later = file('file_later', { createdAt: '2026-09-30T10:00:00.000Z' });
  const plan = file('file_plan', PLAN_PDF);

  it('το επιλεγμένο κερδίζει την αυτόματη σειρά — ακόμη και σχέδιο απέναντι σε φωτογραφία, χωρίς διπλή εγγραφή', () => {
    const covers = dossierCoverCandidatesOf({ ...HOUSE, coverFileId: 'file_plan' }, [first, later, plan]);

    expect(covers.map((cover) => cover.file.id)).toEqual(['file_plan', 'file_first', 'file_later']);
    expect(covers[0].kind).toBe('drawing');
  });

  it.each([
    ['το αρχείο δεν είναι πια στα ζωντανά αρχεία (κάδος)', 'file_gone'],
    ['το αρχείο δεν απεικονίζεται (έγγραφο)', 'file_deed'],
    ['το αρχείο είναι άλλου φακέλου', 'file_other'],
  ])('%s ⇒ σιωπηλή επιστροφή στο αυτόματο', (_case, coverFileId) => {
    const deed = file('file_deed', { domain: 'admin', category: 'documents', purpose: 'study-title-deed', ext: 'pdf', contentType: 'application/pdf' });
    const foreign = file('file_other', { entityId: 'pdos_b' });
    const owner = { ...HOUSE, coverFileId };

    expect(dossierChosenCoverOf(owner, [first, deed, foreign])).toBeNull();
    expect(dossierCoverOf(owner, [first, deed, foreign])?.file.id).toBe('file_first');
  });

  it('χωρίς επιλογή (`null` ή απόν) ⇒ κανένα «επιλεγμένο» — η οθόνη δεν δείχνει «Επαναφορά αυτόματου»', () => {
    expect(dossierChosenCoverOf({ ...HOUSE, coverFileId: null }, [first])).toBeNull();
    expect(dossierChosenCoverOf(HOUSE, [first])).toBeNull();
    expect(dossierChosenCoverOf({ ...HOUSE, coverFileId: 'file_first' }, [first])).toEqual({ file: first, kind: 'photo' });
  });
});

describe('🏆 ADR-866 §2.13 — `dossierFilesById`', () => {
  it('μία διαμέριση για όλη τη λίστα· φάκελος χωρίς αρχεία δεν έχει κλειδί', () => {
    const a1 = file('file_1');
    const a2 = file('file_2');
    const b1 = file('file_3', { entityId: 'pdos_b' });
    const index = dossierFilesById([a1, b1, a2]);

    expect(index.get('pdos_a')).toEqual([a1, a2]);
    expect(index.get('pdos_b')).toEqual([b1]);
    expect(index.has('pdos_c')).toBe(false);
  });
});
