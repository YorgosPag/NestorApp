/**
 * ADR-957 §3.9 Φ3 Β2 — **το συμβόλαιο `VideoFacts`** (Firestore · κανόνες · αναγνώστες) είναι ΡΗΤΟ, και ο αναγνώστης
 * ΣΥΜΜΟΡΦΩΝΕΤΑΙ σε αυτό — ποτέ το αντίστροφο.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Σ1: νέο πεδίο του `describeMp4` περνά σιωπηλά στη βάση (το σχήμα ήταν «ό,τι δίνει ο αναγνώστης»).
 * - Σ2: η λίστα τύπων βίντεο που μετριούνται αποκλίνει από το μητρώο υπογραφών (`content-signature`).
 */

import { CONTENT_SIGNATURE_FAMILIES } from '@/lib/files/content-signature';

import { describeMp4 } from '../mp4-boxes';
import { ISO_BMFF_VIDEO_CONTENT_TYPES, VIDEO_FACT_KEYS, isIsoBmffVideoContentType, videoFactsOf } from '../video-facts';
import { buildMp4, memorySource } from './mp4-fixture';

describe('VideoFacts — ρητό συμβόλαιο', () => {
  it('🔴 Σ1 η αποθήκευση κρατά ΑΚΡΙΒΩΣ τα δηλωμένα κλειδιά, ό,τι κι αν προσθέσει ο αναγνώστης', async () => {
    const result = await describeMp4(memorySource(buildMp4({ videoFormat: 'vp09', h264Profile: null })));
    if (!result.ok) throw new Error(result.refusal);
    const widened = { ...result.description, bitrate: 1 } as typeof result.description;
    expect(Object.keys(videoFactsOf(widened)).sort()).toEqual([...VIDEO_FACT_KEYS].sort());
    expect(VIDEO_FACT_KEYS).toEqual(['codec', 'durationSec', 'width', 'height', 'fastStart']);
  });

  it('🔴 Σ1 ο αναγνώστης δίνει σήμερα ΑΚΡΙΒΩΣ το συμβόλαιο (νέο πεδίο ⇒ ρητή απόφαση εδώ)', async () => {
    const result = await describeMp4(memorySource(buildMp4()));
    if (!result.ok) throw new Error(result.refusal);
    expect(Object.keys(result.description).sort()).toEqual([...VIDEO_FACT_KEYS].sort());
  });

  it('🔴 Σ2 μετριούνται τα ISO-BMFF του μητρώου υπογραφών — mp4 + mov, όχι WebM/MKV', () => {
    expect([...ISO_BMFF_VIDEO_CONTENT_TYPES].sort()).toEqual(
      [CONTENT_SIGNATURE_FAMILIES.mp4.videoMime, CONTENT_SIGNATURE_FAMILIES.mov.videoMime].sort(),
    );
    expect(isIsoBmffVideoContentType('Video/MP4; codecs="vp09"')).toBe(true);
    expect(isIsoBmffVideoContentType('video/quicktime')).toBe(true);
    for (const other of ['video/webm', 'video/x-matroska', 'image/jpeg', undefined, 42]) {
      expect(isIsoBmffVideoContentType(other)).toBe(false);
    }
  });
});
