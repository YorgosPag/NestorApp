/**
 * ADR-957 §3.19 · ADR-805 (CHECK 3.69) — the TYPED FAÇADE over the music registry the product distributes.
 *
 * 🔑 The authority is `src/config/music-assets.json` + `scripts/lib/music-assets/assets.js` (`PROOF_FIELDS`,
 *   judged by CHECK 3.69). This file adds NO second schema and NO second proof: it only types the record and
 *   exposes the tracks a human has CURATED. `MUSIC_ASSET_FIELDS` is pinned to `PROOF_FIELDS` by a jest test, and
 *   to `MusicAsset` by the compiler (`satisfies`), so the three can never drift apart.
 * ⛔ What is not in the registry does not exist for the composer (Δ49): no free URL, no upload, no "any mp3".
 *
 * @module config/music-assets
 */

import registry from '@/config/music-assets.json';

/** The derivation chain from the licensed source bytes to the distributed bytes; `null` ⇒ the source itself. */
export interface MusicAssetTranscode {
  readonly tool: string;
  readonly windowsBuild: string;
  readonly script: string;
  readonly args: readonly string[];
}

export interface MusicAsset {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly performer: string;
  readonly credit: string;
  readonly sourceUrl: string;
  readonly spdx: string;
  readonly licenseUrl: string;
  readonly licenseText: string;
  readonly licenseTextRendered: string;
  readonly checkedOn: string;
  readonly sourceSha256: string;
  readonly sourceBytes: number;
  readonly transcode: MusicAssetTranscode | null;
  readonly sha256: string;
  readonly bytes: number;
  readonly durationSec: number;
  readonly sampleRate: number;
  readonly contentIdRisk: 'none-known' | 'registered';
  readonly curated: boolean;
}

/** The proof fields, in the order of `PROOF_FIELDS` (jest-pinned). Exhaustive over `MusicAsset` (compiler-pinned). */
export const MUSIC_ASSET_FIELDS = Object.keys({
  id: true, title: true, artist: true, performer: true, credit: true, sourceUrl: true, spdx: true,
  licenseUrl: true, licenseText: true, licenseTextRendered: true, checkedOn: true, sourceSha256: true,
  sourceBytes: true, transcode: true, sha256: true, bytes: true, durationSec: true, sampleRate: true,
  contentIdRisk: true, curated: true,
} satisfies Record<keyof MusicAsset, true>) as readonly (keyof MusicAsset)[];

const PUBLIC_PREFIX = 'public/';

/** A registered track: the record plus the URL it is served from. */
export interface RegisteredMusic extends MusicAsset {
  /** Served URL (`/audio/music/….m4a`), derived from the registry key — never written twice. */
  readonly url: string;
}

function servedUrl(repoPath: string): string {
  return repoPath.startsWith(PUBLIC_PREFIX) ? `/${repoPath.slice(PUBLIC_PREFIX.length)}` : repoPath;
}

const ALL: readonly RegisteredMusic[] = Object.entries(registry.assets as Record<string, MusicAsset>).map(
  ([repoPath, asset]) => ({ ...asset, url: servedUrl(repoPath) }),
);

/** Only what a human has listened to and approved (`curated: true`) is offered to the composer. */
export const MUSIC_ASSETS: readonly RegisteredMusic[] = ALL.filter((asset) => asset.curated);

export function findMusicAsset(id: string): RegisteredMusic | undefined {
  return MUSIC_ASSETS.find((asset) => asset.id === id);
}

/** `assetId → URL` for `loadTimelineAudio` — the ONE resolver of a music id. Unknown id ⇒ `undefined`. */
export function musicAssetUrl(id: string): string | undefined {
  return findMusicAsset(id)?.url;
}
