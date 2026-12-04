/**
 * ADR-957 Δ49 — the app's «does this licence require a credit?» may not drift from the ONE policy (CHECK 3.69 / CHECK 3.84).
 */

import fs from 'node:fs';
import path from 'node:path';

import { MUSIC_ASSETS } from '@/config/music-assets';
import { ATTRIBUTION_FREE_SPDX, licenseLabel, musicAttributionRequired, musicCredit } from '@/config/music-credit';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- the policy engine is CommonJS (scripts/).
const LP = require('../../../scripts/lib/license-policy/policy.js') as {
  POLICY_FILE_NAME: string;
  compilePolicy: (raw: unknown) => { ok: true; policy: unknown } | { ok: false; error: string };
  requiresAttribution: (policy: unknown, spdx: string) => boolean;
};

interface PolicyRaw { readonly licenseCategories: Readonly<Record<string, readonly string[]>> }

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../../..', LP.POLICY_FILE_NAME), 'utf8')) as PolicyRaw;
const compiled = LP.compilePolicy(raw);
if (!compiled.ok) throw new Error(compiled.error);
const policy = compiled.policy;

describe('music credit — pinned to the licence policy', () => {
  it('the attribution-free set IS the policy\'s unencumbered category, exactly', () => {
    expect([...ATTRIBUTION_FREE_SPDX].sort()).toEqual([...raw.licenseCategories.unencumbered].sort());
  });

  it('agrees with LP.requiresAttribution for EVERY licence the policy classifies', () => {
    const every = Object.values(raw.licenseCategories).flat();
    expect(every.length).toBeGreaterThan(50); // the denominator is real, not an empty list
    for (const spdx of every) expect([spdx, musicAttributionRequired(spdx)]).toEqual([spdx, LP.requiresAttribution(policy, spdx)]);
  });

  it('an unknown licence requires a credit (fail-closed, like the policy)', () => {
    expect(musicAttributionRequired('LicenseRef-Never-Seen')).toBe(true);
    expect(LP.requiresAttribution(policy, 'LicenseRef-Never-Seen')).toBe(true);
  });

  it('public domain ⇒ no credit line; CC-BY ⇒ a full TASL line', () => {
    const [schubert] = MUSIC_ASSETS;
    expect(musicCredit(schubert)).toBeNull();
    expect(musicCredit({ ...schubert, spdx: 'CC-BY-4.0' })).toEqual({
      title: schubert.title, composer: schubert.artist, performer: schubert.performer, via: schubert.credit,
      sourceUrl: schubert.sourceUrl, license: 'CC BY 4.0', licenseUrl: schubert.licenseUrl,
    });
  });

  it('reads SPDX the way Creative Commons writes it, and leaves the rest alone', () => {
    expect(licenseLabel('CC-BY-4.0')).toBe('CC BY 4.0');
    expect(licenseLabel('CC-BY-SA-4.0')).toBe('CC BY-SA 4.0');
    expect(licenseLabel('CC-BY-NC-ND-4.0')).toBe('CC BY-NC-ND 4.0');
    expect(licenseLabel('MIT')).toBe('MIT');
  });
});
