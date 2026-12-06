/**
 * ADR-801 §2.15 — **ΑΓΚΥΡΑ** της πρόσβασης στο Spend Analytics (ADR-331 D10).
 *
 * Α. **Χαρακτηρισμός** του `canViewSpendAnalytics` (σελίδα): πίνακας **αναμενόμενων τιμών**, αντιγραμμένος από την
 *    παλιά `new Set(['super_admin', 'company_admin']).has(role)` — όχι σύγκριση με τον κριτή (μάθημα ADR-801 §2.12).
 * Β. **Ταυτότητα αναφοράς**: οι δύο πόρτες δηλώνουν στο `withAuth` ΤΗΝ ΙΔΙΑ σταθερά (`toBe`), ώστε σελίδα και πόρτα να
 *    ρωτούν την ίδια δήλωση. Αντίγραφο ίδιας τιμής θα συμφωνούσε σήμερα και θα απέκλινε σιωπηλά αύριο.
 */

import { GLOBAL_ROLES, type GlobalRole } from '@/lib/auth/types';
import { canViewSpendAnalytics, SPEND_ANALYTICS_READ } from '../spend-analytics';

const DECLARED = Symbol.for('declaredPolicy');

jest.mock('server-only', () => ({}));
jest.mock('@/lib/middleware/with-rate-limit', () => {
  const same = <T>(handler: T): T => handler;
  return { withSensitiveRateLimit: same, withHeavyRateLimit: same, withStandardRateLimit: same };
});
jest.mock('@/lib/auth', () => ({
  withAuth: (_handler: unknown, options: unknown) =>
    Object.assign(async () => undefined, { [Symbol.for('declaredPolicy')]: options }),
}));
// Το `defineRoute` περνά το `config.auth` αυτούσιο στο `withAuth` (define-route.ts)· εδώ το κρατάμε στον ίδιο φάκελο.
jest.mock('@/lib/api/define-route', () => ({
  defineRoute: (config: { auth?: unknown }) =>
    Object.assign(async () => undefined, { [Symbol.for('declaredPolicy')]: config.auth }),
  ok: jest.fn(),
}));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }) }));
// Εξαρτήσεις που χρησιμοποιούν ΜΟΝΟ οι handlers — καμία δεν εκτελείται εδώ.
jest.mock('@/services/procurement/aggregators/spendAnalyticsAggregator', () => ({}));
jest.mock('@/lib/export/analytics-csv', () => ({}));
jest.mock('@/lib/export/analytics-xlsx', () => ({}));

/** Η παλιά συμπεριφορά — ΔΕΝ πρέπει να αλλάξει. */
const EXPECTED: Readonly<Record<GlobalRole, boolean>> = {
  super_admin: true,
  company_admin: true,
  internal_user: false,
  external_user: false,
};

describe('Α — canViewSpendAnalytics: μηδενική αλλαγή ανά GLOBAL_ROLE', () => {
  it('ο πίνακας καλύπτει ΚΑΘΕ GLOBAL_ROLE', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...GLOBAL_ROLES].sort());
  });

  describe.each([true, false])('mfaEnrolled = %s', (mfa) => {
    it.each(GLOBAL_ROLES.map((role) => [role, EXPECTED[role]] as const))('%s → %s', (role, expected) => {
      expect(canViewSpendAnalytics(role, mfa)).toBe(expected);
    });
  });

  it.each(['', 'admin', 'agent'])('τιμή εκτός GLOBAL_ROLES «%s» → false (όπως το παλιό Set)', (role) => {
    expect(canViewSpendAnalytics(role)).toBe(false);
  });
});

describe('Β — οι πόρτες δηλώνουν ΤΗΝ ΙΔΙΑ σταθερά (ταυτότητα αναφοράς)', () => {
  type Door = Record<string, unknown>;
  const declaredBy = (door: Door): unknown => (door.GET as Record<symbol, unknown> | undefined)?.[DECLARED];

  it('GET /api/procurement/spend-analytics', () => {
    const door = jest.requireActual<Door>('@/app/api/procurement/spend-analytics/route');
    expect(declaredBy(door)).toBe(SPEND_ANALYTICS_READ);
  });

  it('GET /api/procurement/spend-analytics/export', () => {
    const door = jest.requireActual<Door>('@/app/api/procurement/spend-analytics/export/route');
    expect(declaredBy(door)).toBe(SPEND_ANALYTICS_READ);
  });
});
