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

beforeEach(() => {
  getMock.mockReset();
});

describe('usePropertyPreview', () => {
  it('loading → ready', async () => {
    getMock.mockResolvedValue({ preview: PREVIEW });
    const { result } = renderHook(() => usePropertyPreview('prop_ready'));
    expect(result.current.kind).toBe('loading');
    await waitFor(() => expect(result.current.kind).toBe('ready'));
    expect(result.current).toEqual({ kind: 'ready', preview: PREVIEW });
    expect(getMock).toHaveBeenCalledWith('/api/property-preview?propertyId=prop_ready');
  });

  it('πρόθεση + hook ταυτόχρονα ⇒ ΜΙΑ κλήση', async () => {
    let resolve: (value: { preview: PropertyPreview }) => void = () => undefined;
    getMock.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    act(() => prefetchPropertyPreview('prop_dedupe'));
    const { result } = renderHook(() => usePropertyPreview('prop_dedupe'));
    expect(result.current.kind).toBe('loading');
    await act(async () => {
      resolve({ preview: PREVIEW });
    });
    await waitFor(() => expect(result.current.kind).toBe('ready'));
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('δεύτερο render μετά το ready: ξεκινά ready, 0 νέες κλήσεις', async () => {
    getMock.mockResolvedValue({ preview: PREVIEW });
    const first = renderHook(() => usePropertyPreview('prop_cached'));
    await waitFor(() => expect(first.result.current.kind).toBe('ready'));
    first.unmount();
    getMock.mockClear();
    const second = renderHook(() => usePropertyPreview('prop_cached'));
    expect(second.result.current.kind).toBe('ready');
    expect(getMock).not.toHaveBeenCalled();
  });

  it('αποτυχία ⇒ failed', async () => {
    getMock.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => usePropertyPreview('prop_fail'));
    await waitFor(() => expect(result.current.kind).toBe('failed'));
  });
});
