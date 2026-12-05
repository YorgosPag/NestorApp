/**
 * ADR-860 §Ε2 · ADR-957 §3.19 — the TYPED FAÇADE over `static-asset-policy.json`.
 *
 * 🔑 The authority is the JSON (read untranspiled by `next.config.js` too). This file adds NO second table: it types
 *   the rows, names the three `Cache-Control` values ONCE, and owns the hashed-name rule that `immutable` demands.
 * ⛔ No `headers()` rule may match a prefix of this table (anchored in `static-asset-caching-contract.test.js`).
 *
 * @module config/static-asset-policy
 */

import policy from '@/config/static-asset-policy.json';

export type StaticAssetMode = 'immutable' | 'revalidate';

export interface StaticAssetPrefix {
  /** URL prefix as the browser asks for it (`/fonts`). */
  readonly prefix: string;
  /** Directory relative to the repo/app root (`public/fonts`). */
  readonly dir: string;
  readonly mode: StaticAssetMode;
}

/** `Cache-Control` per outcome — the ONLY place these strings live for `public/` assets. */
export const STATIC_ASSET_CACHE_CONTROL = {
  immutable: 'public, max-age=31536000, immutable',
  revalidate: 'public, max-age=0, must-revalidate',
  miss: 'no-store',
} as const satisfies Record<StaticAssetMode | 'miss', string>;

/** `<slug>.<sha256[0..12]>.<ext>` — group 1 = the hash. The pattern lives in the JSON (shared with gate 3.69). */
const HASHED_NAME = new RegExp(policy.hashedName.pattern);

/** The content hash carried by a hashed file name, or `null` if the name carries none. */
export function hashOfAssetName(fileName: string): string | null {
  return HASHED_NAME.exec(fileName)?.[1] ?? null;
}

function isMode(value: string): value is StaticAssetMode {
  return value === 'immutable' || value === 'revalidate';
}

export const STATIC_ASSET_PREFIXES: readonly StaticAssetPrefix[] = policy.prefixes.map((row) => {
  if (!isMode(row.mode)) throw new Error(`[static-asset-policy] unknown mode "${row.mode}" for ${row.prefix}`);
  return { prefix: row.prefix, dir: row.dir, mode: row.mode };
});

const CONTENT_TYPES: Readonly<Record<string, string>> = policy.contentTypes;

/** Content-Type by extension (`.m4a`); `null` ⇒ not servable from these folders. */
export function contentTypeOfAsset(extension: string): string | null {
  return CONTENT_TYPES[extension.toLowerCase()] ?? null;
}
