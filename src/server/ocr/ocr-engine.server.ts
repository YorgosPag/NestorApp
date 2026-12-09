import 'server-only';

/**
 * @fileoverview **Η ΜΙΑ ΜΗΧΑΝΗ OCR του server** — τοπική ανάγνωση εικόνας, χωρίς τρίτους, μέσα στην ΕΕ (ADR-963 §4.10)
 * @description Έγγραφα που ζουν επίτηδες στην ΕΕ (ADR-895 Ε1: βεβαίωση τράπεζας με IBAN + όνομα) **δεν** στέλνονται
 *   σε εξωτερική υπηρεσία ανάγνωσης. Αυτό το αρχείο είναι το **μόνο** σημείο που φορτώνει το `tesseract.js` (Apache-2.0).
 *
 *   🔑 **Μοντέλα στο image, καρφωμένα με sha256** — ίδιο πρότυπο με τον ανιχνευτή προσώπων (ADR-884, `data/models`):
 *     η παραγωγή είναι `output: 'standalone'`, χωρίς `node_modules`, άρα δεδομένα που κανείς δεν εισάγει **δεν φτάνουν**
 *     από πακέτο npm. Έλεγχος sha256 πριν από κάθε χρήση ⇒ αλλαγμένο/ελλιπές αρχείο = άρνηση (fail-closed).
 *   🔑 **Καμία λήψη από δίκτυο, καμία cache** (`langPath` τοπικό · `cacheMethod: 'none'` — η προεπιλογή του Node γράφει
 *     `./*.traineddata` στον φάκελο εργασίας).
 *   🔑 **Όριο χρόνου + τερματισμός**: ο worker τερματίζεται **πάντα**, και στη λήξη χρόνου.
 *   🔑 **Σειριακά**: μία ανάγνωση τη φορά ανά διεργασία — ο worker κρατά δεκάδες MB, και οι βεβαιώσεις είναι σπάνιες.
 *
 *   Ο καλών αποφασίζει τι σημαίνει η αποτυχία (για τη βεβαίωση: «δεν διαβάστηκε», ποτέ «διαφέρει»).
 *
 * @module server/ocr/ocr-engine
 * @see ADR-963 §4.10 Βήμα 3 · ADR-895 §6 (Ε1) · data/models/ocr/README.md
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { createWorker, OEM, type Line, type RecognizeResult, type Worker } from 'tesseract.js';

import { sha256Hex } from '@/lib/hash/sha256';

/** Μια γραμμή που διάβασε η μηχανή, με τη βεβαιότητά της (0–100). */
export interface OcrLine {
  readonly text: string;
  readonly confidence: number;
}

/** Η μηχανή δεν μπόρεσε να διαβάσει (μοντέλο · worker · λήξη χρόνου). */
export class OcrUnavailableError extends Error {
  constructor(reason: string) {
    super(`Local OCR unavailable: ${reason}`);
    this.name = 'OcrUnavailableError';
  }
}

/**
 * Τα μοντέλα γλώσσας (`tessdata_best` σε ακέραια βάρη) και το καρφωμένο sha256 τους — βλ. `data/models/ocr/README.md`.
 * Το IBAN είναι λατινικό ⇒ `eng` μαζί με `ell`.
 *
 * ⚠️ **Η ΣΕΙΡΑ ΕΙΝΑΙ ΜΕΤΡΗΜΕΝΗ, ΟΧΙ ΑΙΣΘΗΤΙΚΗ** (2026-12-09, συνθετική βεβαίωση, tesseract.js 7.0.0): με `ell+eng` το
 * `eng` **δεν φορτώνεται** (`Failed loading language`, μόνο στο stderr — η αναγνώριση συνεχίζει) και το
 * «IBAN: GR54 …» διαβάζεται «ΙΒΑΝ: ΘΕΞ4 …», με λάθος ψηφίο μέσα στο BBAN· με `eng+ell` φορτώνονται και οι δύο και όλες
 * οι γραμμές διαβάζονται σωστά (βεβαιότητα 91–96). **Μην αλλάξεις τη σειρά.**
 */
export const OCR_LANGUAGE_MODELS = [
  { code: 'eng', sha256: '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91' },
  { code: 'ell', sha256: 'e8a293abb398ec479176c1575aef24e2bacb0611c713f3fa996f97f0cd996fb3' },
] as const;

/** Ο φάκελος μοντέλων (σχετικά με τη ρίζα της διεργασίας — `/app` στο image), ή το `OCR_MODEL_DIR`. */
const DEFAULT_OCR_MODEL_DIR = 'data/models/ocr';

/** Ανώτατος χρόνος μιας ανάγνωσης (φόρτωση worker + όλες οι εικόνες). */
const OCR_TIMEOUT_MS = 60_000;

/** Η διαδρομή των μοντέλων — ίδια λογική με τον ανιχνευτή προσώπων: env, αλλιώς σχετικά με το `cwd`. */
export function ocrModelDir(): string {
  return process.env.OCR_MODEL_DIR || path.join(process.cwd(), DEFAULT_OCR_MODEL_DIR);
}

/** Κάθε μοντέλο υπάρχει και είναι **αυτό** που καρφώθηκε· αλλιώς άρνηση. */
async function verifiedModelDir(): Promise<string> {
  const dir = ocrModelDir();
  for (const model of OCR_LANGUAGE_MODELS) {
    const bytes = await readFile(path.join(dir, `${model.code}.traineddata.gz`));
    if ((await sha256Hex(new Uint8Array(bytes))) !== model.sha256) {
      throw new OcrUnavailableError(`language model ${model.code} does not match its pinned sha256`);
    }
  }
  return dir;
}

let verifiedDir: Promise<string> | null = null;

/** Ο έλεγχος γίνεται μία φορά ανά διεργασία· αποτυχία δεν μένει στη μνήμη (η επόμενη κλήση ξαναδοκιμάζει). */
function modelDirOnce(): Promise<string> {
  verifiedDir ??= verifiedModelDir().catch((error: unknown) => {
    verifiedDir = null;
    throw error;
  });
  return verifiedDir;
}

/** Οι γραμμές του αποτελέσματος, από πάνω προς τα κάτω, χωρίς κενές. */
function linesOfResult(result: RecognizeResult): OcrLine[] {
  const lines: Line[] = (result.data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((p) => p.lines));
  return lines
    .map((line) => ({ text: line.text.trim(), confidence: line.confidence }))
    .filter((line) => line.text !== '');
}

async function readImages(worker: Worker, images: readonly Buffer[]): Promise<OcrLine[]> {
  const lines: OcrLine[] = [];
  for (const image of images) {
    lines.push(...linesOfResult(await worker.recognize(image, {}, { blocks: true })));
  }
  return lines;
}

/** Η δουλειά ή η λήξη χρόνου — όποιο έρθει πρώτο· η λήξη καλεί `onTimeout` (τερματισμός worker). */
function withTimeout<T>(work: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new OcrUnavailableError(`timed out after ${ms} ms`));
    }, ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

async function recognizeAll(images: readonly Buffer[]): Promise<OcrLine[]> {
  const langPath = await modelDirOnce();
  const pending = createWorker(OCR_LANGUAGE_MODELS.map((m) => m.code), OEM.LSTM_ONLY, {
    langPath, gzip: true, cacheMethod: 'none',
  });
  // Ό,τι κι αν γίνει (λήξη, σφάλμα), ο worker που τελικά γεννήθηκε τερματίζεται.
  const terminate = (): void => { void pending.then((worker) => worker.terminate()).catch(() => undefined); };
  const work = pending.then((worker) => readImages(worker, images));
  try {
    return await withTimeout(work, OCR_TIMEOUT_MS, terminate);
  } finally {
    terminate();
  }
}

let queue: Promise<unknown> = Promise.resolve();

const asOcrError = (error: unknown): OcrUnavailableError =>
  error instanceof OcrUnavailableError ? error : new OcrUnavailableError(error instanceof Error ? error.message : String(error));

/**
 * Διαβάζει εικόνες (PNG/JPEG) με τοπικό OCR, ελληνικά + λατινικά. Σειριακά ανά διεργασία, με όριο χρόνου.
 * Αποτυχία ⇒ `OcrUnavailableError` (ποτέ μισό αποτέλεσμα).
 */
export function recognizeImageLines(images: readonly Buffer[]): Promise<OcrLine[]> {
  const run = queue.then(() => recognizeAll(images));
  queue = run.catch(() => undefined);
  return run.catch((error: unknown) => {
    throw asOcrError(error);
  });
}
