/**
 * @jest-environment node
 *
 * ADR-915 §28 Η-Β10 · ADR-945 §8.4 Φ3α — **«Απάντησαν»: φωνή και προσγείωση ανά οικοδεσπότη**. Το γραφείο διαβάζει
 * «Λήξεις εγγράφων» και προσγειώνεται εκεί· ο ιδιώτης **ποτέ** δεν διαβάζει οθόνη γραφείου — «τα Έγγραφα του ακινήτου σας»,
 * με προσγείωση στη δική του καταχώρηση. Και για ΚΑΘΕ γεγονός: σώμα ιδιώτη που ονομάζει τις «Λήξεις εγγράφων» = κόκκινο.
 */

import elShared from '@/i18n/locales/el/common-shared.json';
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
