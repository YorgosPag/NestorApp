/**
 * ADR-366 §B.4 (2026-12-03) — σκοπός-δρομολόγησης («σε ποια καρτέλα») vs περιγραφικός σκοπός («τι είναι»).
 *
 * Κάθε φωτογραφία έργου χωρίς τίτλο ονομαζόταν «Φωτογραφίες purposes.photo»: ο σκοπός της καρτέλας δεν έχει ετικέτα.
 * Μεταλλάξεις που πρέπει να πιάσει: σκοπός καρτέλας που ξαναγράφει ωμό κλειδί · περιγραφικός σκοπός (με ετικέτα)
 * που σιωπηλά χάνει τη λέξη του επειδή μοιάζει με σκοπό καρτέλας.
 */

import { lookupLocaleString } from '@/i18n/locale-key-lookup';
import elFiles from '@/i18n/locales/el/files.json';
import enFiles from '@/i18n/locales/en/files.json';
import { isRoutingPurpose } from '../file-display-name-utils';

describe('isRoutingPurpose', () => {
  it.each(['photo', 'video', 'parking-photo', 'storage-video', 'dossier-document'])('%s ⇒ σκοπός καρτέλας', (purpose) => {
    expect(isRoutingPurpose(purpose)).toBe(true);
  });

  it.each(['floorplan', 'exterior', 'profile', 'property-floorplan', 'stamp-signature'])('%s ⇒ περιγραφικός', (purpose) => {
    expect(isRoutingPurpose(purpose)).toBe(false);
  });

  it.each([
    ['el', elFiles],
    ['en', enFiles],
  ] as const)('🔑 %s: κανένας σκοπός με ετικέτα δεν θεωρείται σκοπός καρτέλας (η λέξη του δεν χάνεται ποτέ)', (_lng, bundle) => {
    const labelled = Object.keys(bundle.purposes).filter((purpose) => lookupLocaleString(bundle, `purposes.${purpose}`));
    expect(labelled.filter(isRoutingPurpose)).toEqual([]);
  });
});
