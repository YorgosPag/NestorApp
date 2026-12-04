/**
 * ADR-957 Δ49 · ADR-409 §E · CHECK 3.69 — the creator credit a music track's licence asks for, as DATA (TASL: title · author ·
 * source · licence). The words live in i18n (`media.audio.credit.*`), the facts in the registry; this file only joins them.
 *
 * 🔑 «Does this licence require a credit?» has ONE authority: `.license-policy.json` via `LP.requiresAttribution`
 *   (scripts/, CommonJS, not shipped to the browser). The ONLY category with `attribution: none` is `unencumbered`, so the
 *   app needs just that list. `ATTRIBUTION_FREE_SPDX` is pinned to it by jest (both directions + every listed id), and
 *   unknown ⇒ required (fail-closed, like the policy).
 * ⛔ Text only: the credit travels WITH the video (post description · export panel), never burnt into the frame (Δ49).
 *
 * @module config/music-credit
 */

import type { MusicAsset } from '@/config/music-assets';

/** `licenseCategories.unencumbered` of `.license-policy.json` (jest-pinned). Everything else requires a credit. */
export const ATTRIBUTION_FREE_SPDX: ReadonlySet<string> = new Set(['CC0-1.0', 'Unlicense', '0BSD', 'LicenseRef-Public-Domain']);

export function musicAttributionRequired(spdx: string): boolean {
  return !ATTRIBUTION_FREE_SPDX.has(spdx);
}

/** The facts of one credit line; `null` from `musicCredit` ⇒ the licence asks for none. */
export interface MusicCredit {
  readonly title: string;
  readonly composer: string;
  readonly performer: string;
  readonly via: string;
  readonly sourceUrl: string;
  readonly license: string;
  readonly licenseUrl: string;
}

/**
 * SPDX → how a person reads it, by Creative Commons' own spelling: `CC-BY-4.0` ⇒ «CC BY 4.0», `CC-BY-SA-4.0` ⇒ «CC BY-SA 4.0»,
 * `CC-BY-NC-ND-4.0` ⇒ «CC BY-NC-ND 4.0». Only the dash after «CC» and the one before the version become spaces; anything else verbatim.
 */
export function licenseLabel(spdx: string): string {
  return spdx.replace(/^CC-/, 'CC ').replace(/-(\d)/, ' $1');
}

export function musicCredit(asset: MusicAsset): MusicCredit | null {
  if (!musicAttributionRequired(asset.spdx)) return null;
  return {
    title: asset.title,
    composer: asset.artist,
    performer: asset.performer,
    via: asset.credit,
    sourceUrl: asset.sourceUrl,
    license: licenseLabel(asset.spdx),
    licenseUrl: asset.licenseUrl,
  };
}
