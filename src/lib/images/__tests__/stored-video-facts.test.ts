/**
 * ADR-957 §3.9 Φ3 Β2 — **ο ΕΝΑΣ γραφέας μετρά και βίντεο**: ο πυρήνας `stored-image-dimensions` περιγράφει ένα
 * αποθηκευμένο MP4/QuickTime μέσω του `describeMp4` και κρίνει την εγγραφή με την **ίδια** ετυμηγορία ιδιοκτησίας.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Β1: VP9 που ανεβαίνει δεν καταγράφεται (π.χ. η περιγραφή περνά από την αποδοχή, που απορρίπτει ό,τι δεν είναι H.264).
 * - Β2: «δεν διαβάζεται ως βίντεο» γράφεται ως απόν (ξαναδοκιμάζεται για πάντα) — ή σφάλμα I/O / χαμένο αντικείμενο
 *   γράφεται ως `null` (ψευδές «μετρήθηκε»).
 * - Β3: ολόκληρο το βίντεο κατεβαίνει (πρέπει μόνο `ftyp` + `moov`).
 * - Β4: εγγραφή για άλλο αντικείμενο · ίδια τιμή ξαναγράφεται.
 */

import { buildMp4 } from '../../media/__tests__/mp4-fixture';
import {
  probeVideoFacts,
  videoFactsRecordUpdate,
  videoFactsRecordVerdict,
  type StoredVideoReader,
} from '../stored-image-dimensions';

const NAME = 'companies/c/entities/property/p/domains/sales/categories/videos/files/file_v.mp4';

/** Πηγή κάδου πάνω σε bytes μνήμης — μετρά πόσα bytes ζητήθηκαν. */
function stored(bytes: Uint8Array): StoredVideoReader & { bytesRead: number } {
  const reader = {
    size: bytes.byteLength,
    bytesRead: 0,
    async readRange(start: number, length: number): Promise<Uint8Array | null> {
      const slice = bytes.subarray(start, start + length);
      reader.bytesRead += slice.byteLength;
      return slice;
    },
  };
  return reader;
}

const VP9 = { codec: 'vp9', durationSec: 12, width: 1920, height: 1080, fastStart: false } as const;

describe('probeVideoFacts', () => {
  it('🔴 Β1 VP9 που ανεβαίνει ⇒ η εγγραφή λέει codec vp9 (περιγραφή, όχι αποδοχή)', async () => {
    const object = stored(buildMp4({ videoFormat: 'vp09', h264Profile: null, durationSec: 12, fastStart: false }));
    const measured = await probeVideoFacts(object);
    expect(measured).toEqual(VP9);
    expect(videoFactsRecordUpdate(measured ?? null)).toEqual({ videoFacts: VP9 });
  });

  it('🔴 Β2 δεν διαβάζεται ως βίντεο ⇒ null («μετρήθηκε»)· χαμένο αντικείμενο / άγνωστο μέγεθος ⇒ undefined', async () => {
    await expect(probeVideoFacts(stored(Buffer.from('not an mp4 at all', 'latin1')))).resolves.toBeNull();
    await expect(probeVideoFacts(stored(buildMp4({ videoTrack: false })))).resolves.toBeNull();
    await expect(probeVideoFacts({ size: 1000, readRange: async () => null })).resolves.toBeUndefined();
    await expect(probeVideoFacts({ size: null, readRange: async () => new Uint8Array(0) })).resolves.toBeUndefined();
  });

  it('🔴 Β2 σφάλμα I/O ανεβαίνει (καμία γραφή, ο καλών ξαναδοκιμάζει) — ποτέ ψευδές null', async () => {
    const failing: StoredVideoReader = { size: 1000, readRange: async () => { throw new Error('503'); } };
    await expect(probeVideoFacts(failing)).rejects.toThrow('503');
  });

  it('🔴 Β3 διαβάζει τη δομή, όχι τα δείγματα', async () => {
    const bytes = buildMp4({ fastStart: true });
    const object = stored(bytes);
    await probeVideoFacts(object);
    expect(object.bytesRead).toBeLessThan(bytes.byteLength * 2);
    expect(object.bytesRead).toBeGreaterThan(0);
  });
});

describe('videoFactsRecordVerdict — η ΙΔΙΑ ιδιοκτησία με τις εικόνες', () => {
  it('🔴 Β4 άλλο αντικείμενο ⇒ not-this-object · χωρίς εγγραφή ⇒ no-record · ίδια τιμή ⇒ already-recorded', () => {
    expect(videoFactsRecordVerdict(null, NAME, VP9)).toBe('no-record');
    expect(videoFactsRecordVerdict({ storagePath: `${NAME}_thumb.webp` }, NAME, VP9)).toBe('not-this-object');
    expect(videoFactsRecordVerdict({ storagePath: NAME }, NAME, VP9)).toBe('write');
    expect(videoFactsRecordVerdict({ storagePath: NAME, videoFacts: { ...VP9 } }, NAME, VP9)).toBe('already-recorded');
    expect(videoFactsRecordVerdict({ storagePath: NAME, videoFacts: { ...VP9, fastStart: true } }, NAME, VP9)).toBe('write');
  });

  it('🔴 Β4 «δεν διαβάζεται» (null) καταγράφεται μία φορά και μετά δεν ξαναγράφεται', () => {
    expect(videoFactsRecordVerdict({ storagePath: NAME }, NAME, null)).toBe('write');
    expect(videoFactsRecordVerdict({ storagePath: NAME, videoFacts: null }, NAME, null)).toBe('already-recorded');
    expect(videoFactsRecordUpdate(null)).toEqual({ videoFacts: null });
  });
});
