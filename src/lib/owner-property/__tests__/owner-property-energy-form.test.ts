/**
 * ADR-777 §8.94.11 — **τι συγκρίνει η «Συμπλήρωση από ΠΕΑ»**: το ΠΕΑ και το εμβαδόν όπως είναι τώρα στη φόρμα.
 */

import { UNDECLARED_ENERGY_CERTIFICATE } from '@/lib/energy-certificate/energy-certificate';

import { energyImportSubjectOf } from '../owner-property-energy-form';
import { DECLARED_ENERGY_CERTIFICATE } from './owner-property-fixtures';

describe('Υ — energyImportSubjectOf', () => {
  it('Υ1 — το μπλοκ της φόρμας περνά αυτούσιο· το εμβαδόν ως αριθμός', () => {
    expect(energyImportSubjectOf({ energy: DECLARED_ENERGY_CERTIFICATE, areaSqm: 84 }))
      .toEqual({ current: DECLARED_ENERGY_CERTIFICATE, areaSqm: 84 });
  });

  it('Υ2 — το `<input type="number">` δίνει κείμενο: «84» ⇒ 84 (ίδιος κανονικοποιητής με την πληκτρολόγηση)', () => {
    expect(energyImportSubjectOf({ energy: DECLARED_ENERGY_CERTIFICATE, areaSqm: '84' }).areaSqm).toBe(84);
  });

  it.each([[''], [null], [undefined], [0], [-5], ['όχι αριθμός']])('Υ3 — εμβαδόν %j ⇒ `null`, ΠΟΤΕ 0', (areaSqm) => {
    expect(energyImportSubjectOf({ energy: DECLARED_ENERGY_CERTIFICATE, areaSqm }).areaSqm).toBeNull();
  });

  it('Υ4 — παλιό πρόχειρο χωρίς `energy` ⇒ «τίποτα δηλωμένο», όχι εξαίρεση', () => {
    expect(energyImportSubjectOf({ areaSqm: 84 }).current).toEqual(UNDECLARED_ENERGY_CERTIFICATE);
  });
});
