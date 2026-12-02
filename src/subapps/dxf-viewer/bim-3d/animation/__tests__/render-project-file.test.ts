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

import { publishRenderAsProjectFile, renderFileSpec } from '../render-project-file';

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
