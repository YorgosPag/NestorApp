/**
 * ADR-957 §3.19 · ADR-805 — the TS façade over the music registry may not drift from the gate's proof contract.
 * `MUSIC_ASSET_FIELDS` is compiler-pinned to `MusicAsset` (`satisfies`); THIS test pins it to `PROOF_FIELDS` of
 * the CHECK 3.69 engine. Together: TS type = gate contract, with no hand-kept second list.
 */

import registry from '@/config/music-assets.json';
import { findMusicAsset, MUSIC_ASSET_FIELDS, MUSIC_ASSETS, musicAssetUrl } from '@/config/music-assets';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- the gate engine is CommonJS (scripts/).
const { PROOF_FIELDS } = require('../../../scripts/lib/music-assets/assets.js') as { PROOF_FIELDS: object };

describe('music-assets façade', () => {
  it('declares exactly the proof fields of the gate, in the same order', () => {
    expect([...MUSIC_ASSET_FIELDS]).toEqual(Object.keys(PROOF_FIELDS));
  });

  it('offers only curated tracks, each with every proof field', () => {
    const curated = Object.values(registry.assets).filter((asset) => asset.curated);
    expect(MUSIC_ASSETS).toHaveLength(curated.length);
    for (const asset of MUSIC_ASSETS) {
      expect(asset.curated).toBe(true);
      for (const field of MUSIC_ASSET_FIELDS) expect(asset).toHaveProperty(field);
    }
  });

  it('serves a registered track from its public path, and resolves nothing else', () => {
    expect(musicAssetUrl('schubert-d664-andante')).toBe('/audio/music/schubert-d664-andante.6ac5952d7bae.m4a');
    expect(findMusicAsset('schubert-d664-andante')?.performer).toBe('Paul Pitman');
    expect(musicAssetUrl('not-in-registry')).toBeUndefined();
  });
});
