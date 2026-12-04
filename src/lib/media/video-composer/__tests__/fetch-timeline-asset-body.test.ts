/**
 * ADR-957 §3.19 — the ONE download of a timeline asset (`fetchTimelineAssetBody`), shared by the image and audio
 * loaders. Anchors its error contract: failure ⇒ `asset-unavailable` naming the asset · cancellation ⇒ `signal.reason`.
 */

import { fetchTimelineAssetBody } from '../load-timeline-assets';
import { TimelineCompositionError } from '../timeline-errors';

type FetchMock = jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit | undefined]>;

const originalFetch = globalThis.fetch;
let fetchMock: FetchMock;

function response(ok: boolean, body = 'bytes'): Response {
  return { ok, text: async () => body } as unknown as Response;
}

beforeEach(() => {
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

describe('fetchTimelineAssetBody', () => {
  it('returns what `read` makes of the body, fetched same-origin with the signal', async () => {
    fetchMock.mockResolvedValue(response(true, 'hello'));
    const controller = new AbortController();
    await expect(fetchTimelineAssetBody('a1', '/x', controller.signal, (r) => r.text())).resolves.toBe('hello');
    expect(fetchMock).toHaveBeenCalledWith('/x', { credentials: 'same-origin', signal: controller.signal });
  });

  it.each([
    ['an HTTP error', () => fetchMock.mockResolvedValue(response(false))],
    ['a network error', () => fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))],
  ])('%s ⇒ asset-unavailable naming the asset', async (_label, arrange) => {
    arrange();
    const error = await failure(fetchTimelineAssetBody('a1', '/x', undefined, (r) => r.text()));
    expect(error).toBeInstanceOf(TimelineCompositionError);
    expect(error).toMatchObject({ code: 'asset-unavailable', subject: 'a1' });
  });

  it('an unreadable body ⇒ asset-unavailable', async () => {
    fetchMock.mockResolvedValue(response(true));
    const error = await failure(
      fetchTimelineAssetBody('a2', '/x', undefined, async () => {
        throw new Error('corrupt');
      }),
    );
    expect(error).toMatchObject({ code: 'asset-unavailable', subject: 'a2' });
  });

  it('cancellation ⇒ the signal reason, NEVER asset-unavailable', async () => {
    const controller = new AbortController();
    const reason = new DOMException('stop', 'AbortError');
    fetchMock.mockImplementation(async () => {
      controller.abort(reason);
      throw reason;
    });
    const error = await failure(fetchTimelineAssetBody('a3', '/x', controller.signal, (r) => r.text()));
    expect(error).toBe(reason);
  });
});
