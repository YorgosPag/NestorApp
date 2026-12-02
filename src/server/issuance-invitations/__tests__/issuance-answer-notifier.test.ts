/**
 * @jest-environment node
 *
 * ADR-915 §28 Η-Β10 · ADR-945 §8.4 Φ3α — **«Απάντησαν»: φωνή και προσγείωση ανά οικοδεσπότη**. Το γραφείο διαβάζει
 * «Λήξεις εγγράφων» και προσγειώνεται εκεί· ο ιδιώτης **ποτέ** δεν διαβάζει οθόνη γραφείου — «τα Έγγραφα του ακινήτου σας»,
 * με προσγείωση στη δική του καταχώρηση. Και για ΚΑΘΕ γεγονός: σώμα ιδιώτη που ονομάζει τις «Λήξεις εγγράφων» = κόκκινο.
 */

import { createBundleTranslate } from '@/i18n/bundle-translate';
import elShared from '@/i18n/locales/el/common-shared.json';
import enShared from '@/i18n/locales/en/common-shared.json';
import type { IssuanceQuote } from '@/lib/document-validity/issuance-quote';
import { formatCalendarDate } from '@/lib/intl-formatting';
import { formatMinorIn } from '@/lib/money/money';
import { dispatchNotification } from '@/server/notifications/notification-orchestrator';

import { announceIssuanceAnswer, type IssuanceAnswerNotice, type IssuanceLinkEvent } from '../issuance-answer-notifier';

jest.mock('server-only', () => ({}));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ warn: jest.fn(), error: jest.fn(), info: jest.fn() }) }));
jest.mock('@/server/notifications/notification-orchestrator', () => ({ dispatchNotification: jest.fn(async () => ({ skipped: false })) }));

const dispatch = dispatchNotification as jest.MockedFunction<typeof dispatchNotification>;

const EVENTS: readonly IssuanceLinkEvent[] = [
  'approve', 'reject', 'accept', 'decline', 'quote', 'code-locked', 'delivery-failed', 'space-entered', 'space-declined', 'space-pending',
];

/** Η οθόνη του γραφείου, όπως τη λέει το ίδιο το locale — όχι αντίγραφο της λέξης. */
const OFFICE_SCREEN = 'Λήξεις εγγράφων';

function notice(host: IssuanceAnswerNotice['host'], answer: IssuanceLinkEvent, respondentName: string | null): IssuanceAnswerNotice {
  return {
    host, answer, respondentName, assignmentId: 'diss_1', invitationId: 'diin_1', recipientUids: ['uid_owner', 'uid_owner'],
    propertyName: 'Μονοκατοικία',
  };
}

const OWNER = { kind: 'owner', userId: 'uid_owner', propertyId: 'ownp_1' } as const;
const OFFICE = { kind: 'office', companyId: 'comp_1' } as const;

beforeEach(() => jest.clearAllMocks());

describe('ADR-945 §8.4 Φ3α — announceIssuanceAnswer: φωνή ανά οικοδεσπότη', () => {
  it('ιδιώτης + προσφορά ⇒ μία ειδοποίηση, σώμα ιδιώτη, προσγείωση στα «Έγγραφα» της καταχώρησής του, προσωπικός χώρος', async () => {
    await announceIssuanceAnswer(notice(OWNER, 'quote', 'Ηλεκτρολόγος'));
    expect(dispatch).toHaveBeenCalledTimes(1);
    const [input] = dispatch.mock.calls[0];
    expect(input).toMatchObject({ recipientId: 'uid_owner', tenantId: 'uid_owner', bodyKey: 'documentIssuanceAnswered.ownerBody', bodyParams: { name: 'Ηλεκτρολόγος' } });
    expect(input.body).not.toContain(OFFICE_SCREEN);
    expect(JSON.stringify(input)).toContain('/offers/ownp_1');
  });

  it('γραφείο + προσφορά ⇒ σώμα γραφείου, όπως πριν', async () => {
    await announceIssuanceAnswer({ ...notice(OFFICE, 'quote', null), recipientUids: ['uid_a'] });
    const [input] = dispatch.mock.calls[0];
    expect(input).toMatchObject({ tenantId: 'comp_1', bodyKey: 'documentIssuanceAnswered.bodyUnnamed' });
    expect(input.body).toContain(OFFICE_SCREEN);
  });

  it.each(EVENTS)('ιδιώτης + «%s» ⇒ το σώμα (με και χωρίς όνομα) δεν ονομάζει ποτέ οθόνη γραφείου', async (event) => {
    await announceIssuanceAnswer(notice(OWNER, event, 'Ηλεκτρολόγος'));
    await announceIssuanceAnswer(notice(OWNER, event, null));
    for (const [input] of dispatch.mock.calls) {
      expect(input.body).not.toContain(OFFICE_SCREEN);
      expect(elShared.documentIssuanceAnswered).toHaveProperty(String(input.bodyKey).replace('documentIssuanceAnswered.', ''));
    }
  });
});

/** Η προσφορά του ελέγχου browser 2026-12-02: 180 € καθαρά, ΦΠΑ 24% ⇒ 223,20 €, δεσμευτική, 5 εργάσιμες. */
const QUOTE: IssuanceQuote = {
  basis: 'firm', amountMinor: 18_000, vatRatePercent: 24, vatIncluded: false, validUntil: '2027-01-01', scope: ['issuance'], note: null,
  deliveryBusinessDays: 5, advance: null, revision: 1, at: '2026-12-02T12:16:00.000Z',
  submission: { by: 'professional-link', invitationId: 'diin_1' }, previous: null,
};

const enT = createBundleTranslate({ 'common-shared': enShared }, 'common-shared', 'en');

describe('ADR-945 §8.4 Φ3α — «Ήρθε προσφορά» με τη ΣΥΝΟΨΗ της (γραφείο και ιδιώτης)', () => {
  it.each([
    [OWNER, 'Ηλεκτρολόγος', 'documentIssuanceAnswered.ownerQuotedBody'],
    [OWNER, null, 'documentIssuanceAnswered.ownerQuotedBodyUnnamed'],
    [OFFICE, 'Ηλεκτρολόγος', 'documentIssuanceAnswered.quotedBody'],
    [OFFICE, null, 'documentIssuanceAnswered.quotedBodyUnnamed'],
  ] as const)('%o · όνομα %s ⇒ %s, με ουδέτερες γλώσσας παραμέτρους', async (host, name, bodyKey) => {
    await announceIssuanceAnswer({ ...notice(host, 'quote', name), recipientUids: ['uid_a'], quote: QUOTE });
    const [input] = dispatch.mock.calls[0];
    const total = formatMinorIn(22_320, 'el');
    // Ωμές τιμές: η ημέρα για τον αποδότη του συρταριού, το είδος για ICU `select` — καμία ελληνική λέξη στις παραμέτρους.
    expect(input).toMatchObject({ bodyKey, bodyParams: { total, basis: 'firm', validUntil: '2027-01-01', days: '5', ...(name === null ? {} : { name }) } });
    // Το αποθηκευμένο κείμενο (εφεδρεία · push): ελληνικό, με μορφοποιημένη ημέρα.
    expect(input.body).toContain(total);
    expect(input.body).toContain('δεσμευτική');
    // 🔴 ADR-945 §8.4 (2026-12-02): το email βγήκε με ωμό `{basis, select, …}` — και το `toContain('δεσμευτική')` ΠΕΡΝΟΥΣΕ,
    // γιατί η λέξη ζει ΚΑΙ μέσα στο ωμό ICU. Ο έλεγχος που κρίνει είναι: κανένα ανεπίλυτο σκέλος, κανένας ξένος κλάδος.
    expect(input.body).not.toMatch(/[{}]/);
    expect(input.body).not.toContain('ενδεικτική');
    expect(input.body).toContain(formatCalendarDate('2027-01-01', 'el'));
    expect(input.body).toContain('5 εργάσιμες');
    expect(input.body).not.toContain('2027-01-01');
    if (host.kind === 'owner') expect(input.body).not.toContain(OFFICE_SCREEN);
  });

  it('αγγλική επαναπόδοση από τα ΙΔΙΑ κλειδιά + παραμέτρους ⇒ καμία ελληνική λέξη από τις παραμέτρους', async () => {
    await announceIssuanceAnswer({ ...notice(OWNER, 'quote', null), recipientUids: ['uid_a'], quote: { ...QUOTE, basis: 'indicative', deliveryBusinessDays: 1 } });
    const [input] = dispatch.mock.calls[0];
    const english = enT(String(input.bodyKey), { ...input.bodyParams, validUntil: formatCalendarDate('2027-01-01', 'en') });
    expect(english).toContain('indicative');
    expect(english).toContain('1 business day');
    expect(english).not.toMatch(/ενδεικτική|δεσμευτική|εργάσιμ/);
    expect(english).not.toMatch(/[{}]/);
    expect(english).not.toContain('firm');
  });

  it('προσφορά πριν από τη Φ2 (χωρίς εργάσιμες) ή χωρίς προσφορά ⇒ το σημερινό σώμα, καμία χαμένη ειδοποίηση', async () => {
    await announceIssuanceAnswer({ ...notice(OWNER, 'quote', null), recipientUids: ['uid_a'], quote: { ...QUOTE, deliveryBusinessDays: null } });
    await announceIssuanceAnswer({ ...notice(OWNER, 'quote', null), recipientUids: ['uid_b'] });
    expect(dispatch.mock.calls.map(([input]) => input.bodyKey)).toEqual(['documentIssuanceAnswered.ownerBodyUnnamed', 'documentIssuanceAnswered.ownerBodyUnnamed']);
  });

  it('προσφορά σε ΑΛΛΟ γεγονός (π.χ. «approve») ⇒ αγνοείται: η σύνοψη είναι μόνο του «Ήρθε προσφορά»', async () => {
    await announceIssuanceAnswer({ ...notice(OFFICE, 'approve', null), recipientUids: ['uid_a'], quote: QUOTE });
    expect(dispatch.mock.calls[0][0].bodyKey).toBe('documentIssuanceAnswered.bodyUnnamed');
  });
});
