'use client';

/**
 * ADR-957 §3.16 — the lifecycle of the object URLs a thumbnail hook hands out, and the size of a cover thumbnail.
 * Shared by the cover picker (`usePosterFrame`) and the Reel template cards (`useReelTemplatePreviews`), so neither
 * keeps a private copy of the revoke-on-unmount bookkeeping.
 *
 * @module hooks/media/use-object-urls
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';

/** Long edge of a picker thumbnail (CSS shows it at ~120 px; ×2 for high-density screens, with margin). */
export const COVER_THUMB_EDGE = 320;

/** Remembers every object URL it hands out, so they are all revoked when no longer shown. */
export function useObjectUrls() {
  const live = useRef(new Set<string>());
  useEffect(() => {
    const urls = live.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);
  const create = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    live.current.add(url);
    return url;
  }, []);
  const revoke = useCallback((url: string | undefined) => {
    if (url === undefined || !live.current.delete(url)) return;
    URL.revokeObjectURL(url);
  }, []);
  // Stable identity: effects depend on it and must not re-run on every render.
  return useMemo(() => ({ create, revoke }), [create, revoke]);
}

export type ObjectUrls = ReturnType<typeof useObjectUrls>;
