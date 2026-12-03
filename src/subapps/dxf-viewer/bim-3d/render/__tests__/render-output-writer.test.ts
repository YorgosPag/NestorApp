/**
 * ADR-957 §3.10 — η στατική απόδοση γίνεται αρχείο του έργου, και **δεν χάνεται ποτέ**.
 *
 * Μεταλλάξεις που πρέπει να πιάσει: επιστροφή σε σκέτο `uploadBytes`/δεύτερη συλλογή (ο αγωγός δεν καλείται) ·
 * αποτυχία χωρίς λήψη (η απόδοση χάνεται) · ανέβασμα πάνω από το ταβάνι (θα το έκοβαν οι κανόνες, χωρίς όνομα) ·
 * διπλή λήψη όταν ζητήθηκαν και τα δύο και το έργο απέτυχε · `company-missing` που φτάνει ως τον αγωγό.
 */

const publishProjectRenderFile = jest.fn();
jest.mock('../../animation/render-project-file', () => ({
  publishProjectRenderFile: (...args: unknown[]) => publishProjectRenderFile(...args),
}));

const triggerExportDownload = jest.fn();
jest.mock('@/lib/exports/trigger-export-download', () => ({
  triggerExportDownload: (...args: unknown[]) => triggerExportDownload(...args),
}));

import { RENDER_STILL } from '@/config/media-constants';
import { writeRenderOutput, type RenderOutputConfig } from '../render-output-writer';

const TARGET = { companyId: 'co_1', projectId: 'proj_1', uploader: { userId: 'uid_1' } } as const;

/** Καμβάς που δίνει blob του ζητούμενου τύπου — ή `null`, όπως ο πραγματικός όταν η εικόνα δεν χωρά στη μνήμη. */
function fakeCanvas(bytes: number | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.toBlob = (callback: BlobCallback, type?: string) => {
    callback(bytes === null ? null : new Blob([new Uint8Array(bytes)], { type }));
  };
  return canvas;
}

function config(overrides: Partial<RenderOutputConfig>): RenderOutputConfig {
  return { format: 'png', destDisk: false, destProject: true, resolutionW: 1920, resolutionH: 1080, title: 'Απόδοση 3D 1920×1080', ...overrides };
}

beforeEach(() => {
  publishProjectRenderFile.mockReset();
  triggerExportDownload.mockReset();
});

describe('writeRenderOutput — στο έργο', () => {
  it('🔑 ανεβαίνει ως εικόνα του έργου μέσω του ΕΝΟΣ αγωγού, χωρίς λήψη', async () => {
    publishProjectRenderFile.mockResolvedValue('file_1');

    await expect(writeRenderOutput(fakeCanvas(8), config({}), TARGET))
      .resolves.toEqual({ kind: 'written', savedDisk: false, project: 'saved' });

    const [kind, target, file, title] = publishProjectRenderFile.mock.calls[0] as [string, unknown, File, string];
    expect(kind).toBe('still');
    // ADR-366 §B.4 — χωρίς τίτλο το αρχείο έβγαινε «Φωτογραφίες purposes.photo».
    expect(title).toBe('Απόδοση 3D 1920×1080');
    expect(target).toBe(TARGET);
    expect(file.type).toBe('image/png');
    expect(file.name).toMatch(/^render_1920x1080_.+\.png$/);
    expect(triggerExportDownload).not.toHaveBeenCalled();
  });

  it('JPG ⇒ image/jpeg με κατάληξη .jpg· EXR ⇒ PNG (δεν υπάρχει ακόμη writer EXR)', async () => {
    publishProjectRenderFile.mockResolvedValue('file_1');
    await writeRenderOutput(fakeCanvas(8), config({ format: 'jpg' }), TARGET);
    await writeRenderOutput(fakeCanvas(8), config({ format: 'exr' }), TARGET);

    const [jpg, exr] = publishProjectRenderFile.mock.calls.map((call) => call[2] as File);
    expect([jpg.type, jpg.name.endsWith('.jpg')]).toEqual(['image/jpeg', true]);
    expect([exr.type, exr.name.endsWith('.png')]).toEqual(['image/png', true]);
  });

  it('🔑 αποτυχία ανεβάσματος ⇒ η εικόνα κατεβαίνει, με το όνομα της αιτίας', async () => {
    publishProjectRenderFile.mockRejectedValue(new Error('storage/unauthorized'));

    await expect(writeRenderOutput(fakeCanvas(8), config({}), TARGET))
      .resolves.toEqual({ kind: 'written', savedDisk: true, project: 'upload-failed' });
    expect(triggerExportDownload).toHaveBeenCalledTimes(1);
  });

  it('🔑 πάνω από το ταβάνι ⇒ κανένα ανέβασμα (θα το έκοβαν οι κανόνες), λήψη', async () => {
    const tooLarge = fakeCanvas(8);
    const originalFile = global.File;
    // Ένα αρχείο 2 GiB δεν χωρά σε test· το μέγεθος του `File` αναφέρεται, δεν δεσμεύεται.
    global.File = class extends originalFile {
      override get size(): number { return RENDER_STILL.projectStillMaxBytes + 1; }
    };
    try {
      await expect(writeRenderOutput(tooLarge, config({}), TARGET))
        .resolves.toEqual({ kind: 'written', savedDisk: true, project: 'output-too-large' });
    } finally {
      global.File = originalFile;
    }
    expect(publishProjectRenderFile).not.toHaveBeenCalled();
    expect(triggerExportDownload).toHaveBeenCalledTimes(1);
  });

  it('χωρίς εταιρεία ⇒ `company-missing`, κανένα ανέβασμα, λήψη', async () => {
    await expect(writeRenderOutput(fakeCanvas(8), config({}), null))
      .resolves.toEqual({ kind: 'written', savedDisk: true, project: 'company-missing' });
    expect(publishProjectRenderFile).not.toHaveBeenCalled();
    expect(triggerExportDownload).toHaveBeenCalledTimes(1);
  });

  it('δίσκος ΚΑΙ έργο, με αποτυχία στο έργο ⇒ ΜΙΑ λήψη, όχι δύο', async () => {
    publishProjectRenderFile.mockRejectedValue(new Error('network'));
    await writeRenderOutput(fakeCanvas(8), config({ destDisk: true }), TARGET);
    expect(triggerExportDownload).toHaveBeenCalledTimes(1);
  });
});

describe('writeRenderOutput — μόνο δίσκος · αποτυχία καμβά', () => {
  it('μόνο δίσκος ⇒ λήψη, το έργο δεν ζητήθηκε', async () => {
    await expect(writeRenderOutput(fakeCanvas(8), config({ destDisk: true, destProject: false }), TARGET))
      .resolves.toEqual({ kind: 'written', savedDisk: true, project: 'not-requested' });
    expect(publishProjectRenderFile).not.toHaveBeenCalled();
  });

  it('ο καμβάς δεν έδωσε εικόνα ⇒ `export-failed`, τίποτα δεν γράφεται', async () => {
    await expect(writeRenderOutput(fakeCanvas(null), config({ destDisk: true }), TARGET))
      .resolves.toEqual({ kind: 'export-failed' });
    expect(triggerExportDownload).not.toHaveBeenCalled();
    expect(publishProjectRenderFile).not.toHaveBeenCalled();
  });
});
