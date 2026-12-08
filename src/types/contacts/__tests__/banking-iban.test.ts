/**
 * ADR-963 §4.3 — επικύρωση IBAN: SWIFT IBAN Registry (όλες οι χώρες), mod 97, σφάλματα ως κωδικοί.
 */

import { validateIBAN, LENIENT_IBAN_ERROR_CODES } from '../banking';
import { IBAN_LENGTH_BY_COUNTRY } from '@/config/banking/iban-registry';

describe('validateIBAN (ADR-963)', () => {
  it.each([
    ['GR1601101250000000012300695', 'GR'],
    ['GR1201704900000012345678901', 'GR'],
    ['DE89370400440532013000', 'DE'],
    ['NO9386011117947', 'NO'],
    ['CY17002001280000001200527600', 'CY'],
  ])('δέχεται έγκυρο IBAN %s', (iban, country) => {
    const result = validateIBAN(iban);
    expect(result).toMatchObject({ valid: true, countryCode: country });
    expect(result.errorCode).toBeUndefined();
  });

  it('δέχεται κενά και πεζά', () => {
    expect(validateIBAN('gr16 0110 1250 0000 0001 2300 695').valid).toBe(true);
  });

  it('εξάγει τον κωδικό τράπεζας GR (θέσεις 5–7) και το BBAN — όχι «αριθμό λογαριασμού»', () => {
    const result = validateIBAN('GR1201704900000012345678901');
    expect(result.bankCode).toBe('017');
    expect(result.bban).toBe('01704900000012345678901');
    expect(result).not.toHaveProperty('accountNumber');
  });

  it('λάθος ψηφία ελέγχου ⇒ checksum', () => {
    expect(validateIBAN('GR1701101250000000012300695')).toMatchObject({ valid: false, errorCode: 'checksum' });
  });

  it('λάθος μήκος για τη χώρα ⇒ length με το αναμενόμενο μήκος', () => {
    expect(validateIBAN('GR160110125000000001230069')).toMatchObject({
      valid: false, errorCode: 'length', countryCode: 'GR', expectedLength: 27,
    });
  });

  it('χώρα εκτός μητρώου (δεν εκδίδει IBAN) ⇒ country — όχι «ανεκτικό 15–34»', () => {
    expect(validateIBAN('US64SVBKUS6S3300958879')).toMatchObject({ valid: false, errorCode: 'country' });
  });

  it.each([['', 'empty'], ['GR16-0110', 'characters'], ['1234567890123456', 'characters']])(
    '%j ⇒ %s', (iban, code) => {
      expect(validateIBAN(iban)).toMatchObject({ valid: false, errorCode: code });
    },
  );

  it('κανένα σφάλμα δεν είναι κείμενο (N.11): το αποτέλεσμα δεν έχει πεδίο `error`', () => {
    expect(validateIBAN('GR1701101250000000012300695')).not.toHaveProperty('error');
  });

  it('το AI-lenient μονοπάτι παρακάμπτει ΜΟΝΟ checksum/length', () => {
    expect([...LENIENT_IBAN_ERROR_CODES].sort()).toEqual(['checksum', 'length']);
  });

  it('μητρώο: μήκη μέσα στα όρια ISO 13616 (15–34), κωδικοί 2 γραμμάτων', () => {
    for (const [country, length] of Object.entries(IBAN_LENGTH_BY_COUNTRY)) {
      expect(country).toMatch(/^[A-Z]{2}$/);
      expect(length).toBeGreaterThanOrEqual(15);
      expect(length).toBeLessThanOrEqual(34);
    }
    expect(IBAN_LENGTH_BY_COUNTRY.GR).toBe(27);
  });
});
