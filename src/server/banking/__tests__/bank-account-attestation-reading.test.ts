/**
 * @jest-environment node
 *
 * ADR-963 §4.10 Βήμα 3 — η ανάγνωση μιας βεβαίωσης τράπεζας: ψηφιακό PDF χωρίς OCR · σαρωμένο PDF ⇒ OCR · εικόνα ⇒ OCR ·
 * κάθε αποτυχία ⇒ `unreadable` και στα δύο, ΧΩΡΙΣ να πετάξει. Πλαστά: εξαγωγή κειμένου PDF, rasterization, μηχανή OCR.
 * Συνθετικά στοιχεία.
 */

jest.mock('server-only', () => ({}));

const extractPdfText = jest.fn();
const rasterizePdfPageImages = jest.fn();
const recognizeImageLines = jest.fn();
const logWarn = jest.fn();
const logInfo = jest.fn();

jest.mock('@/services/pdf/pdf-rasterize.service', () => ({
  extractPdfText: (...args: unknown[]) => extractPdfText(...args),
  rasterizePdfPageImages: (...args: unknown[]) => rasterizePdfPageImages(...args),
}));
jest.mock('@/server/ocr/ocr-engine.server', () => ({ recognizeImageLines: (...args: unknown[]) => recognizeImageLines(...args) }));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({
    info: (...args: unknown[]) => logInfo(...args), warn: (...args: unknown[]) => logWarn(...args), error: jest.fn(),
  }),
}));

import type { ContentSignature } from '@/lib/files/content-signature';
import { readBankAttestation, type AttestationExpectation } from '../bank-account-attestation-reading.server';

const IBAN = 'GR1601101250000000012300695';
const PDF_SIG: ContentSignature = { id: 'pdf', ext: 'pdf', contentType: 'application/pdf' };
const PNG_SIG: ContentSignature = { id: 'png', ext: 'png', contentType: 'image/png' };
const BYTES = new Uint8Array([1, 2, 3]);
const EXPECTED: AttestationExpectation = { iban: IBAN, holderNames: ['', 'Γεώργιος Παπαδόπουλος'] };

const DIGITAL_PAGE = [
  'ΒΕΒΑΙΩΣΗ ΤΡΑΠΕΖΙΚΟΥ ΛΟΓΑΡΙΑΣΜΟΥ',
  'Δικαιούχος: ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ',
  'IBAN: GR16 0110 1250 0000 0001 2300 695',
].join('\n');

const OCR_LINES = [
  { text: 'Δικαιούχος: ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ', confidence: 92 },
  { text: 'IBAN: GR12 0170 4900 0000 1234 5678 901', confidence: 90 },
];

beforeEach(() => {
  jest.clearAllMocks();
  rasterizePdfPageImages.mockResolvedValue([{ png: Buffer.from('page-1') }, { png: Buffer.from('page-2') }]);
  recognizeImageLines.mockResolvedValue(OCR_LINES);
});

describe('readBankAttestation — από πού διαβάζεται', () => {
  it('ψηφιακό PDF ⇒ το κείμενό του, ΧΩΡΙΣ rasterization και OCR', async () => {
    extractPdfText.mockResolvedValue([DIGITAL_PAGE]);
    await expect(readBankAttestation(BYTES, PDF_SIG, EXPECTED)).resolves.toEqual({ ibanReading: 'match', holderReading: 'match' });
    expect(rasterizePdfPageImages).not.toHaveBeenCalled();
    expect(recognizeImageLines).not.toHaveBeenCalled();
  });

  it('σαρωμένο PDF (χωρίς κείμενο) ⇒ σελίδες σε εικόνα ⇒ OCR όλων των σελίδων', async () => {
    extractPdfText.mockResolvedValue(['', '  ']);
    await expect(readBankAttestation(BYTES, PDF_SIG, EXPECTED)).resolves.toEqual({ ibanReading: 'mismatch', holderReading: 'mismatch' });
    expect(rasterizePdfPageImages).toHaveBeenCalledWith(expect.any(Buffer), expect.objectContaining({ dpi: 300 }));
    expect(recognizeImageLines).toHaveBeenCalledWith([Buffer.from('page-1'), Buffer.from('page-2')]);
  });

  it('PDF με σπασμένο κείμενο (σύμβολα χωρίς αντιστοίχιση) ⇒ OCR', async () => {
    extractPdfText.mockResolvedValue(['\u0001\u0002\u0003 ### ... ||| 123 456 789 000 111 222 333']);
    await readBankAttestation(BYTES, PDF_SIG, EXPECTED);
    expect(recognizeImageLines).toHaveBeenCalledTimes(1);
  });

  it('εικόνα ⇒ OCR κατευθείαν στα bytes, χωρίς PDF', async () => {
    await expect(readBankAttestation(BYTES, PNG_SIG, EXPECTED)).resolves.toEqual({ ibanReading: 'mismatch', holderReading: 'mismatch' });
    expect(extractPdfText).not.toHaveBeenCalled();
    expect(recognizeImageLines).toHaveBeenCalledWith([Buffer.from(BYTES)]);
  });
});

describe('readBankAttestation — δεν πετά ΠΟΤΕ', () => {
  it.each([
    ['η εξαγωγή κειμένου PDF', () => extractPdfText.mockRejectedValue(new Error('corrupt pdf'))],
    ['η rasterization', () => { extractPdfText.mockResolvedValue(['']); rasterizePdfPageImages.mockRejectedValue(new Error('canvas down')); }],
    ['η μηχανή OCR', () => { extractPdfText.mockResolvedValue(['']); recognizeImageLines.mockRejectedValue(new Error('ocr unavailable')); }],
  ])('αποτυχία σε %s ⇒ unreadable/unreadable + προειδοποίηση στο log', async (_label, arrange) => {
    arrange();
    await expect(readBankAttestation(BYTES, PDF_SIG, EXPECTED)).resolves.toEqual({ ibanReading: 'unreadable', holderReading: 'unreadable' });
    expect(logWarn).toHaveBeenCalledTimes(1);
  });

  it('αποτυχία OCR εικόνας ⇒ unreadable/unreadable', async () => {
    recognizeImageLines.mockRejectedValue(new Error('timeout'));
    await expect(readBankAttestation(BYTES, PNG_SIG, EXPECTED)).resolves.toEqual({ ibanReading: 'unreadable', holderReading: 'unreadable' });
  });

  it('κανένα IBAN ή όνομα από το έγγραφο στο log', async () => {
    extractPdfText.mockResolvedValue([DIGITAL_PAGE]);
    await readBankAttestation(BYTES, PDF_SIG, EXPECTED);
    const logged = JSON.stringify([...logInfo.mock.calls, ...logWarn.mock.calls]);
    expect(logged).not.toContain('GR16');
    expect(logged).not.toContain('ΠΑΠΑΔΟΠΟΥΛΟΣ');
  });
});
