/**
 * ADR-900 §3.8.4 — άγκυρα του ταξινομητή μορφής ΠΚΑ. Κείμενα συνθετικά.
 */
import { classifyPkaDocument } from '../pka-document-form';

const READABLE = 'ΠΙΣΤΟΠΟΙΗΤΙΚΟ ΚΤΗΜΑΤΟΓΡΑΦΟΥΜΕΝΟΥ ΑΚΙΝΗΤΟΥ ΚΑΕΚ 050681726003/0/1 ΔΙΚΑΙΟΥΧΟΣ';

describe('classifyPkaDocument', () => {
  it('γνήσια σφραγίδα ⇒ sealed, ό,τι κι αν λέει το κείμενο', () => {
    expect(classifyPkaDocument({ sealValid: true, pageTexts: [''] })).toBe('sealed');
  });

  it('κείμενο που διαβάζεται, χωρίς σφραγίδα ⇒ native-unsigned', () => {
    expect(classifyPkaDocument({ sealValid: false, pageTexts: [READABLE] })).toBe('native-unsigned');
  });

  it('καμία στρώση κειμένου σε καμία σελίδα ⇒ scanned', () => {
    expect(classifyPkaDocument({ sealValid: false, pageTexts: ['', '  \n '] })).toBe('scanned');
  });

  it('🔑 σύμβολα (γραμματοσειρά χωρίς αντιστοίχιση) ⇒ unreadable, ΟΧΙ scanned', () => {
    expect(classifyPkaDocument({ sealValid: false, pageTexts: ['@#$% ^&*( )_+= 1234 5678 !!??'] })).toBe('unreadable');
  });

  it('ΠΚΑ χωρίς σελίδες ⇒ scanned (καμία στρώση κειμένου)', () => {
    expect(classifyPkaDocument({ sealValid: false, pageTexts: [] })).toBe('scanned');
  });
});
