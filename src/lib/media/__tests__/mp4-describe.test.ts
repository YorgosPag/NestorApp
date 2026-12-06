/**
 * ADR-957 §3.9 Φ3 Β1 — **περιγραφή ≠ αποδοχή** στον αναγνώστη MP4.
 *
 * Π = το `describeMp4` λέει **τι είναι** ένα βίντεο, χωρίς να κρίνει αν το δεχόμαστε για αγγελία· ένα VP9 ή ένα HEVC
 * **περιγράφεται** (σήμερα το `inspectMp4` μόνο το απορρίπτει). Η αποδοχή (`inspectMp4`) μένει ως ήταν — την
 * φυλάνε τα `mp4-boxes.test.ts`.
 */

import { describeMp4, videoCodecFamilyOf, type Mp4DescribeResult } from '../mp4-boxes';
import { buildMp4, memorySource, type Mp4FixtureOptions } from './mp4-fixture';

const describeFixture = (options: Mp4FixtureOptions = {}): Promise<Mp4DescribeResult> =>
  describeMp4(memorySource(buildMp4(options)));

describe('describeMp4 — Π: τι είναι, χωρίς κρίση', () => {
  it('🔑 Π1 VP9 μέσα σε MP4 ⇒ περιγράφεται ως vp9, με διάρκεια και διαστάσεις', async () => {
    const result = await describeFixture({
      videoFormat: 'vp09', h264Profile: null, durationSec: 12, width: 1920, height: 1080, fastStart: true,
    });
    expect(result).toEqual({
      ok: true,
      description: { codec: 'vp9', durationSec: 12, width: 1920, height: 1080, fastStart: true },
    });
  });

  it('Π2 H.264 ⇒ h264', async () => {
    const result = await describeFixture();
    expect(result.ok && result.description.codec).toBe('h264');
  });

  it.each([
    ['hvc1', 'hevc'],
    ['hev1', 'hevc'],
    ['av01', 'av1'],
    ['mp4v', 'other'],
  ])('Π3 sample entry %s ⇒ %s (άγνωστο ⇒ other, ποτέ ωμό fourCC)', async (videoFormat, codec) => {
    const result = await describeFixture({ videoFormat, h264Profile: null });
    expect(result.ok && result.description.codec).toBe(codec);
  });

  it('Π4 δεν κρίνει όρια ή προφίλ: 10 λεπτά High 10 + ήχος που δεν είναι AAC περιγράφονται', async () => {
    const result = await describeFixture({ durationSec: 600, h264Profile: 110, audioFormat: 'Opus' });
    expect(result.ok).toBe(true);
  });

  it('Π5 ό,τι δεν διαβάζεται ως MP4 ⇒ άρνηση με όνομα, ποτέ εξαίρεση', async () => {
    await expect(describeMp4(memorySource(Buffer.from('not an mp4 at all', 'latin1')))).resolves.toEqual({
      ok: false,
      refusal: expect.stringMatching(/^(not-mp4|malformed)$/),
    });
    await expect(describeFixture({ videoTrack: false })).resolves.toEqual({ ok: false, refusal: 'no-video-track' });
  });
});

describe('videoCodecFamilyOf — η ΜΙΑ αντιστοίχιση sample entry → οικογένεια', () => {
  it.each([
    ['avc1', 'h264'],
    ['avc3', 'h264'],
    ['dvh1', 'hevc'],
    ['vp09', 'vp9'],
    ['xxxx', 'other'],
  ])('%s ⇒ %s', (entry, family) => {
    expect(videoCodecFamilyOf(entry)).toBe(family);
  });
});
