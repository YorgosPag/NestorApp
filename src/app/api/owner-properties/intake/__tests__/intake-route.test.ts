/**
 * @jest-environment node
 *
 * @fileoverview 🏆 **Η πόρτα της προσυμπλήρωσης** (ADR-960 Φ2) — σώμα → όριο → μοντέλο → επαλήθευση → HTTP.
 * @related app/api/owner-properties/intake/route.ts · server/listing-intake/* · services/listing-intake/*
 *
 * Όριο, εξαγωγέας και επαλήθευση **ΔΕΝ** γίνονται mock. Mock μόνο: ο δρων (σύνορο), το όριο ρυθμού, η ανάγνωση/εγγραφή
 * της μέτρησης (`ai_usage`) και η **μία** κλήση προς το μοντέλο.
 *
 * | Μετάλλαξη | Άγκυρα που κοκκινίζει |
 * |---|---|
 * | το όριο γίνεται fail-open (αποτυχία ανάγνωσης ⇒ επιτρέπεται) | Ο2 |
 * | ο έλεγχος ημερήσιου ορίου αφαιρείται | Ο1 |
 * | το πλαφόν κόστους αφαιρείται / άγνωστη τιμή ⇒ κλήση | Ο3 · Ο4 |
 * | η αποτυχημένη κλήση δεν μετριέται | Μ2 |
 * | επινοημένη τιμή περνά (χωρίς επαλήθευση) | Π1 |
 * | άρνηση ως σφάλμα HTTP αντί `200 { ok: false }` | Ο1 · Μ1 |
 * | μέγιστο μήκος κειμένου αφαιρείται | Σ2 |
 */

import type { ResponsesUsage } from '@/services/ai/openai-responses';

const ME = 'u-owner';
const SOURCE_TEXT = 'Πουλάω τριάρι 95 τ.μ. στους Αμπελόκηπους, 2ος όροφος, ζητώ 280 χιλ.';
const USAGE: ResponsesUsage = { inputTokens: 900, outputTokens: 300 };

type Outcome = { kind: 'parsed'; value: unknown } | { kind: 'unparseable' };
let modelOutcome: Outcome | Error = { kind: 'parsed', value: {} };
const requestStructuredDocument = jest.fn(async () => {
  if (modelOutcome instanceof Error) throw modelOutcome;
  return { ...modelOutcome, usage: USAGE, text: null };
});
let transportConfigured = true;
jest.mock('@/services/ai/structured-document-request', () => ({
  readDocumentAnalyzerTransport: () => (transportConfigured ? { apiKey: 'sk-test', baseUrl: 'https://example.invalid' } : null),
  requestStructuredDocument: (...args: unknown[]) => requestStructuredDocument(...(args as [])),
}));

let dailyCalls: number | Error = 0;
const recordUsage = jest.fn(async (..._args: unknown[]) => undefined);
jest.mock('@/services/ai-pipeline/ai-usage.service', () => ({
  readDailyCallCount: async () => {
    if (dailyCalls instanceof Error) throw dailyCalls;
    return dailyCalls;
  },
  recordUsage: (...args: unknown[]) => recordUsage(...args),
}));

jest.mock('next/server', () => {
  class MockNextResponse {
    readonly status: number;
    private readonly body: unknown;
    constructor(body: unknown, init?: { status?: number }) {
      this.body = body;
      this.status = init?.status ?? 200;
    }
    async json(): Promise<unknown> { return this.body; }
    static json(body: unknown, init?: { status?: number }): MockNextResponse {
      return new MockNextResponse(body, init);
    }
  }
  return { NextResponse: MockNextResponse, NextRequest: class {} };
});

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withHeavyRateLimit: <T>(h: T) => h }));

jest.mock('@/lib/auth/personal-scope-middleware', () => ({
  withPersonalOrOrgAuth:
    (callback: (...args: unknown[]) => Promise<unknown>) =>
    async (request: unknown) =>
      callback(request, { scope: 'personal', ctx: { uid: ME } }),
}));

const route = require('../route') as typeof import('../route');
const { AI_COST_CONFIG } = require('@/config/ai-analysis-config') as typeof import('@/config/ai-analysis-config');

type Reply = { status: number; json: () => Promise<{ success: boolean; data: Record<string, unknown> }> };
type Handler = (request: unknown) => Promise<Reply>;

const post = (body: unknown) =>
  (route.POST as unknown as Handler)({ json: async () => (body instanceof Error ? Promise.reject(body) : body) });
const dataOf = async (body: unknown) => (await (await post(body)).json()).data;

const GROUNDED_ANSWERS = {
  areaSqm: { value: 95, quote: '95 τ.μ.', basis: 'stated' },
  askingPrice: { value: 280000, quote: '280 χιλ.', basis: 'stated' },
  rentPrice: { value: 1200, quote: 'ενοίκιο 1200', basis: 'stated' },
};

const ORIGINAL_MODEL_ENV = process.env.OPENAI_LISTING_INTAKE_MODEL;

beforeEach(() => {
  modelOutcome = { kind: 'parsed', value: GROUNDED_ANSWERS };
  dailyCalls = 0;
  transportConfigured = true;
  requestStructuredDocument.mockClear();
  recordUsage.mockClear();
  delete process.env.OPENAI_LISTING_INTAKE_MODEL;
});

afterAll(() => {
  if (ORIGINAL_MODEL_ENV === undefined) delete process.env.OPENAI_LISTING_INTAKE_MODEL;
  else process.env.OPENAI_LISTING_INTAKE_MODEL = ORIGINAL_MODEL_ENV;
});

describe('Π — ο ιδιώτης παίρνει ΥΠΟΨΗΦΙΕΣ, μόνο με τεκμήριο', () => {
  it('Π1 — επαληθευμένες περνούν, η επινοημένη (απόσπασμα που δεν ειπώθηκε) πέφτει', async () => {
    const data = await dataOf({ text: SOURCE_TEXT, medium: 'voice' });
    expect(data.ok).toBe(true);
    const candidates = data.candidates as Array<Record<string, unknown>>;
    expect(candidates.map((c) => c.field)).toEqual(['areaSqm', 'askingPrice']);
    expect(candidates[0]).toMatchObject({ source: { kind: 'voice' }, evidence: '95 τ.μ.' });
  });

  it('Π2 — μία προσπάθεια (maxRetries: 0) και strict schema προς τον ΕΝΑ πελάτη', async () => {
    await post({ text: SOURCE_TEXT, medium: 'text' });
    expect(requestStructuredDocument).toHaveBeenCalledTimes(1);
    const [transport, request] = requestStructuredDocument.mock.calls[0] as unknown as [
      { maxRetries: number },
      { schema: { strict: boolean } },
    ];
    expect(transport.maxRetries).toBe(0);
    expect(request.schema.strict).toBe(true);
  });
});

describe('Ο — το όριο: fail-closed, και η άρνηση ΔΕΝ είναι σφάλμα', () => {
  it('Ο1 — στο ημερήσιο όριο ⇒ 200 { ok: false, daily-limit }, καμία κλήση', async () => {
    dailyCalls = AI_COST_CONFIG.LIMITS.LISTING_INTAKE_USER_DAILY_CALLS;
    const reply = await post({ text: SOURCE_TEXT, medium: 'text' });
    expect(reply.status).toBe(200);
    expect((await reply.json()).data).toEqual({ ok: false, reason: 'daily-limit' });
    expect(requestStructuredDocument).not.toHaveBeenCalled();
  });

  it('Ο2 — το όριο δεν διαβάζεται ⇒ ΑΡΝΗΣΗ (allowance-unverifiable), όχι κλήση', async () => {
    dailyCalls = new Error('firestore down');
    expect(await dataOf({ text: SOURCE_TEXT, medium: 'text' })).toEqual({ ok: false, reason: 'allowance-unverifiable' });
    expect(requestStructuredDocument).not.toHaveBeenCalled();
  });

  it('Ο3 — μοντέλο χωρίς τιμή ⇒ cost-unknown (κανένα κόστος δεν μαντεύεται)', async () => {
    process.env.OPENAI_LISTING_INTAKE_MODEL = 'model-without-price';
    expect(await dataOf({ text: SOURCE_TEXT, medium: 'text' })).toEqual({ ok: false, reason: 'cost-unknown' });
    expect(requestStructuredDocument).not.toHaveBeenCalled();
  });

  it('Ο4 — η εκτίμηση της κλήσης μένει κάτω από το πλαφόν για το μέγιστο κείμενο (αλλιώς η λειτουργία είναι νεκρή)', async () => {
    const longest = 'α'.repeat(AI_COST_CONFIG.LIMITS.LISTING_INTAKE_MAX_TEXT_CHARS);
    expect((await dataOf({ text: longest, medium: 'text' })).ok).toBe(true);
  });
});

describe('Μ — κάθε κλήση μετριέται, και η αστοχία δεν μπλοκάρει τη φόρμα', () => {
  it('Μ1 — σπασμένη απάντηση ⇒ 200 { ok: false, unavailable } ΚΑΙ μετρημένη χρήση', async () => {
    modelOutcome = { kind: 'unparseable' };
    expect(await dataOf({ text: SOURCE_TEXT, medium: 'text' })).toEqual({ ok: false, reason: 'unavailable' });
    expect(recordUsage).toHaveBeenCalledTimes(1);
    expect(recordUsage.mock.calls[0]?.[0]).toBe(ME);
    expect(recordUsage.mock.calls[0]?.[1]).toBe('listing-intake');
  });

  it('Μ2 — η κλήση ρίχνει ⇒ unavailable, και μετριέται πάλι (μπορεί να χρεώθηκε)', async () => {
    modelOutcome = new Error('timeout');
    expect(await dataOf({ text: SOURCE_TEXT, medium: 'text' })).toEqual({ ok: false, reason: 'unavailable' });
    expect(recordUsage).toHaveBeenCalledTimes(1);
  });

  it('Μ3 — χωρίς κλειδί ⇒ unavailable, καμία κλήση', async () => {
    transportConfigured = false;
    expect(await dataOf({ text: SOURCE_TEXT, medium: 'text' })).toEqual({ ok: false, reason: 'unavailable' });
    expect(requestStructuredDocument).not.toHaveBeenCalled();
  });
});

describe('Σ — σώμα που δεν είναι αίτημα ⇒ 400 (το μόνο σφάλμα)', () => {
  it.each([
    ['άκυρο JSON', new Error('bad json')],
    ['κενό κείμενο', { text: '   ', medium: 'text' }],
    ['άγνωστο μέσο', { text: SOURCE_TEXT, medium: 'photo' }],
  ])('Σ1 — %s', async (_label, body) => {
    await expect(post(body)).rejects.toMatchObject({ statusCode: 400 });
    expect(requestStructuredDocument).not.toHaveBeenCalled();
  });

  it('Σ2 — κείμενο πάνω από το μέγιστο μήκος ⇒ 400, καμία κλήση', async () => {
    const tooLong = 'α'.repeat(AI_COST_CONFIG.LIMITS.LISTING_INTAKE_MAX_TEXT_CHARS + 1);
    await expect(post({ text: tooLong, medium: 'text' })).rejects.toMatchObject({ statusCode: 400 });
    expect(requestStructuredDocument).not.toHaveBeenCalled();
  });
});
