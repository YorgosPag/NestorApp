/**
 * ADR-957 §3.7 — η απόδοση κίνησης γίνεται `FileRecord` του έργου, στη ΘΕΣΗ της καρτέλας «Βίντεο».
 *
 * Μετάλλαξη που πρέπει να πιάσει: δικός σκοπός (π.χ. `bim-animation-render`) — η καρτέλα φιλτράρει με
 * `buildPurposeFilter('video')` και το αρχείο θα γινόταν αόρατο· άλλη οντότητα/κατηγορία/τομέας· κάτοχος που δεν είναι η εταιρεία.
 */

import { buildPurposeFilter } from '@/lib/files/file-purpose-filter';

const uploadEntityFile = jest.fn();
jest.mock('@/services/filesystem/upload-entity-file', () => ({
  uploadEntityFile: (...args: unknown[]) => uploadEntityFile(...args),
}));

import { projectRenderFileSpec, publishProjectRenderFile, publishRenderAsProjectFile, renderFileSpec } from '../render-project-file';

const INPUT = {
  companyId: 'co_1',
  projectId: 'proj_1',
  uploader: { userId: 'uid_1', displayName: 'Giorgio' },
  animationName: 'Περιήγηση ισογείου',
} as const;

describe('renderFileSpec — η θέση του αρχείου', () => {
  it('🔑 έργο · κατασκευή · βίντεο · σκοπός της καρτέλας · κάτοχος η εταιρεία', () => {
    expect(renderFileSpec(INPUT)).toEqual({
      custody: { companyId: 'co_1' },
      projectId: 'proj_1',
      entityType: 'project',
      entityId: 'proj_1',
      domain: 'construction',
      category: 'videos',
      purpose: 'video',
      createdBy: 'uid_1',
      uploaderName: 'Giorgio',
      customTitle: 'Περιήγηση ισογείου',
    });
  });

  it('🔑 το αρχείο ΦΑΙΝΕΤΑΙ στην καρτέλα «Βίντεο» (ίδιο φίλτρο σκοπού με την καρτέλα)', () => {
    const tabFilter = buildPurposeFilter('video');
    expect(tabFilter({ purpose: renderFileSpec(INPUT).purpose })).toBe(true);
    // Η μετάλλαξη που απορρίφθηκε: δικός σκοπός ⇒ αόρατο.
    expect(tabFilter({ purpose: 'bim-animation-render' })).toBe(false);
  });
});

describe('publishRenderAsProjectFile', () => {
  beforeEach(() => uploadEntityFile.mockReset());

  it('ανεβάζει MP4 με το όνομα της κίνησης μέσω του ΕΝΟΣ αγωγού και επιστρέφει το fileId', async () => {
    uploadEntityFile.mockResolvedValue({ fileId: 'file_render_1', displayName: 'x' });
    const blob = new Blob([new Uint8Array([0, 0, 0, 24])], { type: 'video/mp4' });

    await expect(publishRenderAsProjectFile({ ...INPUT, blob })).resolves.toBe('file_render_1');

    expect(uploadEntityFile).toHaveBeenCalledTimes(1);
    const [spec, file] = uploadEntityFile.mock.calls[0] as [unknown, File];
    expect(spec).toEqual(renderFileSpec(INPUT));
    expect(file.name).toBe('Περιήγηση ισογείου.mp4');
    expect(file.type).toBe('video/mp4');
    expect(file.size).toBe(4);
  });

  it('η αποτυχία του αγωγού φτάνει στον καλούντα (εκείνος τη μεταφράζει σε `upload-failed`)', async () => {
    uploadEntityFile.mockRejectedValue(new Error('storage/unauthorized'));
    await expect(publishRenderAsProjectFile({ ...INPUT, blob: new Blob([]) })).rejects.toThrow('storage/unauthorized');
  });
});

// ADR-957 §3.10 — η στατική απόδοση: ΙΔΙΟΣ πυρήνας, θέση της καρτέλας «Φωτογραφίες».
// Μετάλλαξη που πρέπει να πιάσει: δικός σκοπός (`bim-render`) ⇒ αόρατη στην καρτέλα· κατηγορία videos για εικόνα.
describe('projectRenderFileSpec — η στατική απόδοση', () => {
  const TARGET = { companyId: 'co_1', projectId: 'proj_1', uploader: { userId: 'uid_1', displayName: 'Giorgio' } } as const;

  it('🔑 έργο · κατασκευή · φωτογραφίες · σκοπός της καρτέλας · χωρίς τίτλο (το όνομα το δίνει ο builder)', () => {
    expect(projectRenderFileSpec('still', TARGET)).toEqual({
      custody: { companyId: 'co_1' },
      projectId: 'proj_1',
      entityType: 'project',
      entityId: 'proj_1',
      domain: 'construction',
      category: 'photos',
      purpose: 'photo',
      createdBy: 'uid_1',
      uploaderName: 'Giorgio',
    });
  });

  it('🔑 η εικόνα ΦΑΙΝΕΤΑΙ στην καρτέλα «Φωτογραφίες» — εκεί κρίνει η ΚΑΤΗΓΟΡΙΑ, όχι ο σκοπός', () => {
    // `'photo'` είναι μετα-σκοπός (`META_TAB_PURPOSES`): η καρτέλα δέχεται κάθε σκοπό μέσα στην κατηγορία `photos`.
    // Άρα η μετάλλαξη που κρύβει την εικόνα είναι η ΚΑΤΗΓΟΡΙΑ (`category={kind}` στο `ProjectMediaTab`).
    const spec = projectRenderFileSpec('still', TARGET);
    expect(buildPurposeFilter('photo')({ purpose: spec.purpose })).toBe(true);
    expect(spec.category).toBe('photos');
  });

  it('το βίντεο της κίνησης είναι το ΙΔΙΟ spec με τίτλο το όνομα της κίνησης', () => {
    expect(renderFileSpec(INPUT)).toEqual(projectRenderFileSpec('video', INPUT, INPUT.animationName));
  });

  it('publishProjectRenderFile ανεβάζει το αρχείο ως έχει μέσω του ΕΝΟΣ αγωγού', async () => {
    uploadEntityFile.mockReset();
    uploadEntityFile.mockResolvedValue({ fileId: 'file_still_1', displayName: 'x' });
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'render_1920x1080.png', { type: 'image/png' });

    await expect(publishProjectRenderFile('still', TARGET, file)).resolves.toBe('file_still_1');
    expect(uploadEntityFile).toHaveBeenCalledWith(projectRenderFileSpec('still', TARGET), file);
  });
});
