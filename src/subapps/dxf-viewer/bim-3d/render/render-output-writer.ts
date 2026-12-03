/**
 * render-output-writer.ts — ADR-366 §B.4 Phase 6 · ADR-957 §3.10
 *
 * Γράφει την τελική απόδοση στον δίσκο (λήψη) ή/και στο ΕΡΓΟ — ως `FileRecord` στις «Φωτογραφίες» του έργου, μέσω
 * του ΕΝΟΣ αγωγού (`publishProjectRenderFile` → `uploadEntityFile`). Pure async module — no React imports.
 *
 * 🔴 Ως 2026-12-02 το «στο έργο» ήταν σκέτο `uploadBytes` + `setDoc` σε `bim_renders` — συλλογή **χωρίς** κανόνα
 * Firestore ⇒ default-deny ⇒ κάθε προσπάθεια κατέληγε σε λήψη, χωρίς ο χρήστης να το μάθει. Η συλλογή αφαιρέθηκε.
 *
 * 🔑 **Μια απόδοση δεν χάνεται ποτέ**: ό,τι δεν έγινε αρχείο του έργου (ταβάνι · δίκτυο · κανόνες) κατεβαίνει στον
 * δίσκο, και το αποτέλεσμα λέει **ποιος** λόγος — ο καλών το μεταφράζει, δεν το μαντεύει.
 */

import { RENDER_STILL } from '@/config/media-constants';
import { triggerExportDownload } from '@/lib/exports/trigger-export-download';
import { nowISO } from '@/lib/date-local';
import { createModuleLogger } from '@/lib/telemetry';
import { publishProjectRenderFile, type ProjectRenderTarget } from '../animation/render-project-file';
import type { RenderFormat } from '../stores/ViewMode3DStore';

const logger = createModuleLogger('render-output-writer');

export interface RenderOutputConfig {
  readonly format: RenderFormat;
  readonly destDisk: boolean;
  readonly destProject: boolean;
  readonly resolutionW: number;
  readonly resolutionH: number;
  /**
   * Ο τίτλος του αρχείου στο έργο. Χωρίς αυτόν ο αγωγός ονόμαζε το αρχείο από κατηγορία + σκοπό, και έβγαινε
   * «Φωτογραφίες purposes.photo» (ADR-366 §B.4, 2026-12-03) — η απόδοση ονομάζεται όπως το βίντεο: με δικό της τίτλο.
   */
  readonly title: string;
}

/**
 * **Τι έγινε με το «στο έργο»** — με όνομα, όχι `boolean`: η οθόνη λέει διαφορετικό πράγμα για κάθε αιτία.
 * `company-missing`: ο λογαριασμός δεν έχει εταιρεία ⇒ δεν υπάρχει κάτοχος για το αρχείο.
 */
export type ProjectSaveState = 'not-requested' | 'saved' | 'company-missing' | 'output-too-large' | 'upload-failed';

export type RenderOutputResult =
  | { readonly kind: 'written'; readonly savedDisk: boolean; readonly project: ProjectSaveState }
  /** Ο καμβάς δεν έδωσε εικόνα — δεν υπάρχει τίποτα να σωθεί, πουθενά. */
  | { readonly kind: 'export-failed' };

/** Το EXR δεν υπάρχει ακόμη στο three@0.170 — PNG στη θέση του (TODO Phase 7.x: OIDN-wasm EXR writer). */
function outputMime(format: RenderFormat): 'image/png' | 'image/jpeg' {
  return format === 'jpg' ? 'image/jpeg' : 'image/png';
}

function outputExt(format: RenderFormat): 'png' | 'jpg' {
  return format === 'jpg' ? 'jpg' : 'png';
}

const JPEG_QUALITY = 0.92;

function canvasToBlob(canvas: HTMLCanvasElement, format: RenderFormat): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas blob export failed'))),
      outputMime(format),
      format === 'jpg' ? JPEG_QUALITY : undefined,
    );
  });
}

function buildFilename(config: RenderOutputConfig): string {
  const ts = nowISO().replace(/[:.]/g, '-').slice(0, 19);
  return `render_${config.resolutionW}x${config.resolutionH}_${ts}.${outputExt(config.format)}`;
}

/** Το «στο έργο», χωρίς λήψη — η εφεδρεία στον δίσκο αποφασίζεται από τον καλούντα, σε ΕΝΑ σημείο. */
async function saveToProject(file: File, target: ProjectRenderTarget | null, title: string): Promise<ProjectSaveState> {
  if (target === null) return 'company-missing';
  if (file.size > RENDER_STILL.projectStillMaxBytes) return 'output-too-large';
  try {
    await publishProjectRenderFile('still', target, file, title);
    return 'saved';
  } catch (err) {
    logger.warn('Render still upload failed — falling back to disk', { error: String(err) });
    return 'upload-failed';
  }
}

/**
 * @param target σε ποιο έργο, από ποιον — `null` όταν ο λογαριασμός δεν έχει εταιρεία. Αδιάφορο αν `!destProject`.
 */
export async function writeRenderOutput(
  canvas: HTMLCanvasElement,
  config: RenderOutputConfig,
  target: ProjectRenderTarget | null,
): Promise<RenderOutputResult> {
  let blob: Blob;
  try {
    blob = await canvasToBlob(canvas, config.format);
  } catch (err) {
    logger.error('Render canvas export failed', { error: String(err) });
    return { kind: 'export-failed' };
  }
  const file = new File([blob], buildFilename(config), { type: outputMime(config.format) });

  const project: ProjectSaveState = config.destProject ? await saveToProject(file, target, config.title) : 'not-requested';

  // Belt-and-suspenders: ό,τι ζητήθηκε για το έργο και δεν έφτασε εκεί, κατεβαίνει — η απόδοση δεν χάνεται.
  const savedDisk = config.destDisk || (config.destProject && project !== 'saved');
  if (savedDisk) triggerExportDownload({ blob: file, filename: file.name });

  return { kind: 'written', savedDisk, project };
}
