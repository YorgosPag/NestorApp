import { act, renderHook, waitFor } from '@testing-library/react';

import { apiClient } from '@/lib/api/enterprise-api-client';
import type { PropertyPreview } from '@/lib/properties/property-preview-request';

import { prefetchPropertyPreview, usePropertyPreview } from '../usePropertyPreview';

jest.mock('@/lib/api/enterprise-api-client', () => ({
  apiClient: { get: jest.fn() },
}));

const getMock = apiClient.get as jest.Mock;

const PREVIEW = {
  facts: { title: 'Α1' },
  cover: { kind: 'none' },
} as unknown as PropertyPreview;

/** Ο «διακομιστής»: επιστρέφει προεπισκόπηση για κάθε ζητούμενη ταυτότητα εκτός από όσες λέει το `absent`. */
function answerAll(absent: readonly string[] = []) {
  return async (path: string) => {
    const ids = new URL(path, 'http://x.test').searchParams.getAll('propertyId');
    return { previews: Object.fromEntries(ids.filter((id) => !absent.includes(id)).map((id) => [id, PREVIEW])) };
  };
}

beforeEach(() => {
  getMock.mockReset();
});

describe('usePropertyPreview', () => {
  it('loading → ready, μέσα από το μαζικό συμβόλαιο', async () => {
    getMock.mockImplementation(answerAll());
    const { result } = renderHook(() => usePropertyPreview('prop_ready'));
    expect(result.current.kind).toBe('loading');
    await waitFor(() => expect(result.current.kind).toBe('ready'));
    expect(result.current).toEqual({ kind: 'ready', preview: PREVIEW });
    expect(getMock).toHaveBeenCalledWith('/api/property-preview?propertyId=prop_ready');
  });

  it('πρόθεση + hook ταυτόχρονα ⇒ ΜΙΑ κλήση', async () => {
    let resolve: (value: { previews: Record<string, PropertyPreview> }) => void = () => undefined;
    getMock.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    act(() => prefetchPropertyPreview('prop_dedupe'));
    const { result } = renderHook(() => usePropertyPreview('prop_dedupe'));
    expect(result.current.kind).toBe('loading');
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));
    await act(async () => {
      resolve({ previews: { prop_dedupe: PREVIEW } });
    });
    await waitFor(() => expect(result.current.kind).toBe('ready'));
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('ADR-958 §3.4 — δύο ακίνητα στο ίδιο παράθυρο ⇒ ΕΝΑ αίτημα με τις δύο ταυτότητες', async () => {
    getMock.mockImplementation(answerAll());
    const a = renderHook(() => usePropertyPreview('prop_batch_a'));
    const b = renderHook(() => usePropertyPreview('prop_batch_b'));
    await waitFor(() => expect(a.result.current.kind).toBe('ready'));
    await waitFor(() => expect(b.result.current.kind).toBe('ready'));
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith('/api/property-preview?propertyId=prop_batch_a&propertyId=prop_batch_b');
  });

  it('ταυτότητα που λείπει από την απάντηση ⇒ failed ΜΟΝΟ εκείνη', async () => {
    getMock.mockImplementation(answerAll(['prop_gone']));
    const gone = renderHook(() => usePropertyPreview('prop_gone'));
    const kept = renderHook(() => usePropertyPreview('prop_kept'));
    await waitFor(() => expect(gone.result.current.kind).toBe('failed'));
    await waitFor(() => expect(kept.result.current.kind).toBe('ready'));
  });

  it('δεύτερο render μετά το ready: ξεκινά ready, 0 νέες κλήσεις', async () => {
    getMock.mockImplementation(answerAll());
    const first = renderHook(() => usePropertyPreview('prop_cached'));
    await waitFor(() => expect(first.result.current.kind).toBe('ready'));
    first.unmount();
    getMock.mockClear();
    const second = renderHook(() => usePropertyPreview('prop_cached'));
    expect(second.result.current.kind).toBe('ready');
    expect(getMock).not.toHaveBeenCalled();
  });

  it('αποτυχία της κλήσης ⇒ failed', async () => {
    getMock.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => usePropertyPreview('prop_fail'));
    await waitFor(() => expect(result.current.kind).toBe('failed'));
  });
});
