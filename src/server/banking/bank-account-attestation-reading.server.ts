import 'server-only';

/**
 * @fileoverview Η **ανάγνωση** μιας βεβαίωσης τράπεζας — IBAN + δικαιούχος, βοήθημα και ΠΟΤΕ σήμα εμπιστοσύνης (ADR-963 §4.10 Βήμα 3)
 * @description Τι γράφει το χαρτί, απέναντι σε ό,τι κρατά ο λογαριασμός:
 *   1. **Ψηφιακό PDF** ⇒ το κείμενό του (`extractPdfText`), χωρίς OCR.
 *   2. **Σαρωμένο PDF** (κενό ή σπασμένο κείμενο — `hasReadableText`) ⇒ σελίδες σε εικόνα (`rasterizePdfPageImages`,
 *      300 DPI: η ανάλυση που προτείνει το Tesseract) ⇒ τοπικό OCR.
 *   3. **Εικόνα** (PNG/JPEG) ⇒ τοπικό OCR.
 *   Όλα **τοπικά, μέσα στην ΕΕ** (ADR-895 Ε1) — καμία τρίτη υπηρεσία.
 *
 *   🔑 **Η ανάγνωση δεν ρίχνει ποτέ το ανέβασμα**: κάθε αποτυχία (OCR, rasterization, χαλασμένο PDF) ⇒ `unreadable` και στα
 *     δύο. «Δεν διαβάστηκε» δεν είναι ποτέ «διαφέρει».
 *   🔑 `match` **δεν** κάνει τον λογαριασμό «επαληθευμένο» (`verificationStateOf`)· `mismatch` ⇒ σήμα προσοχής.
 *   🔑 Κανένα IBAN, όνομα ή κείμενο εγγράφου σε log.
 *
 * @module server/banking/bank-account-attestation-reading
 * @see ADR-963 §4.10 · lib/banking/iban-in-text · lib/banking/attestation-holder · server/ocr/ocr-engine
 */

import type { BankAccountAttestation } from '@/config/banking/bank-account-verification';
import { holderReadingOf, type ReadLine } from '@/lib/banking/attestation-holder';
import { ibanReadingOf } from '@/lib/banking/iban-in-text';
import { getErrorMessage } from '@/lib/error-utils';
import type { ContentSignature } from '@/lib/files/content-signature';
import { hasReadableText } from '@/lib/pdf/pdf-page-text';
import { createModuleLogger } from '@/lib/telemetry';
import { recognizeImageLines } from '@/server/ocr/ocr-engine.server';
import { extractPdfText, rasterizePdfPageImages } from '@/services/pdf/pdf-rasterize.service';

const logger = createModuleLogger('BankAccountAttestationReading');

/** Η ανάλυση που προτείνει το Tesseract για τυπωμένο κείμενο. */
const OCR_DPI = 300;

/** Μια βεβαίωση τράπεζας έχει 1–2 σελίδες· πέρα από αυτές δεν ψάχνουμε (χρόνος OCR). */
const MAX_PAGES = 3;

/** Βεβαιότητα γραμμής ψηφιακού κειμένου — δεν υπάρχει ανάγνωση, υπάρχει το ίδιο το κείμενο. */
const DIGITAL_TEXT_CONFIDENCE = 100;

/** Ό,τι κρατά ο λογαριασμός και κρίνεται απέναντι στο χαρτί. */
export interface AttestationExpectation {
  readonly iban: string;
  /** Ονόματα που μετρούν ως «ο δικαιούχος» (π.χ. `holderName` του λογαριασμού · όνομα της επαφής). Κενά αγνοούνται. */
  readonly holderNames: readonly string[];
}

export type AttestationReading = Pick<BankAccountAttestation, 'ibanReading' | 'holderReading'>;

const UNREADABLE: AttestationReading = { ibanReading: 'unreadable', holderReading: 'unreadable' };

/** Πώς διαβάστηκε — για το log (χωρίς περιεχόμενο). */
type ReadingSource = 'pdf-text' | 'pdf-ocr' | 'image-ocr';

const digitalLines = (pageTexts: readonly string[]): ReadLine[] =>
  pageTexts.join('\n').split('\n').map((text) => ({ text: text.trim(), confidence: DIGITAL_TEXT_CONFIDENCE }))
    .filter((line) => line.text !== '');

async function linesOfPdf(bytes: Uint8Array): Promise<{ readonly lines: ReadLine[]; readonly source: ReadingSource }> {
  const buffer = Buffer.from(bytes);
  const pageTexts = await extractPdfText(buffer, { maxPages: MAX_PAGES });
  if (hasReadableText(pageTexts)) return { lines: digitalLines(pageTexts), source: 'pdf-text' };
  const pages = await rasterizePdfPageImages(buffer, { dpi: OCR_DPI, maxPages: MAX_PAGES });
  return { lines: await recognizeImageLines(pages.map((page) => page.png)), source: 'pdf-ocr' };
}

async function linesOf(bytes: Uint8Array, signature: ContentSignature): Promise<{ readonly lines: ReadLine[]; readonly source: ReadingSource }> {
  if (signature.id === 'pdf') return linesOfPdf(bytes);
  return { lines: await recognizeImageLines([Buffer.from(bytes)]), source: 'image-ocr' };
}

/**
 * Διαβάζει τη βεβαίωση και κρίνει IBAN + δικαιούχο απέναντι στον λογαριασμό. **Δεν πετά ποτέ**: αποτυχία ⇒ `unreadable`.
 */
export async function readBankAttestation(
  bytes: Uint8Array, signature: ContentSignature, expected: AttestationExpectation,
): Promise<AttestationReading> {
  const startedAt = Date.now();
  try {
    const { lines, source } = await linesOf(bytes, signature);
    const text = lines.map((line) => line.text).join('\n');
    const reading: AttestationReading = {
      ibanReading: ibanReadingOf(text, expected.iban),
      holderReading: holderReadingOf(lines, expected.holderNames.filter((name) => name.trim() !== '')),
    };
    logger.info('Bank attestation read', { source, ...reading, ms: Date.now() - startedAt });
    return reading;
  } catch (error) {
    logger.warn('Bank attestation could not be read', { error: getErrorMessage(error), ms: Date.now() - startedAt });
    return UNREADABLE;
  }
}
