/**
 * ADR-963 §4.4 — τι παγώνει: εκδότης ως έχει, RF όπως θα τυπωνόταν, μοναδικά `accountId` των λογαριασμών.
 */

import type { Invoice } from '../../../types/invoice';
import { frozenPaymentFieldsOf } from '../invoice-payment-freeze';
import { invoiceCreditorReference } from '../../engines/matching-reference';

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    series: 'A', number: 7,
    issuer: {
      name: 'Εκδότης ΑΕ',
      bankAccounts: [
        { bankName: 'Πειραιώς', iban: 'GR00TEST1', bic: 'PIRBGRAA', holderName: 'Εκδότης ΑΕ', accountId: 'bacc_1' },
        { bankName: 'Πειραιώς', iban: 'GR00TEST1', bic: 'PIRBGRAA', holderName: 'Εκδότης ΑΕ', accountId: 'bacc_1' },
        { bankName: 'Παλιό', iban: 'GR00TEST2' },
      ],
    },
    ...overrides,
  } as Invoice;
}

describe('frozenPaymentFieldsOf', () => {
  it('κρατά τον εκδότη ως έχει και τα ΜΟΝΑΔΙΚΑ accountId (τα παλιά χωρίς id παραλείπονται)', () => {
    const subject = invoice();
    const frozen = frozenPaymentFieldsOf(subject);
    expect(frozen.issuer).toBe(subject.issuer);
    expect(frozen.paymentAccountIds).toEqual(['bacc_1']);
  });

  it('RF = ό,τι παράγει σήμερα η σειρά + αριθμός (πρόχειρο)', () => {
    expect(frozenPaymentFieldsOf(invoice()).paymentReference).toBe(invoiceCreditorReference('A', 7));
  });

  it('ιδεμποτικό: ήδη παγωμένο RF κρατιέται — ποτέ ξαναπαραγωγή', () => {
    expect(frozenPaymentFieldsOf(invoice({ paymentReference: 'RF18TEST' })).paymentReference).toBe('RF18TEST');
    expect(frozenPaymentFieldsOf(invoice({ paymentReference: null })).paymentReference).toBeNull();
  });
});
