/**
 * @jest-environment node
 *
 * @fileoverview **Άγκυρα: το ταβάνι της στατικής απόδοσης έργου στους κανόνες Storage = `RENDER_STILL.projectStillMaxBytes`**
 * (ADR-957 §3.10 · ADR-366 C.1).
 *
 * Οι κανόνες δεν εισάγουν TypeScript ⇒ ο αριθμός ζει **δύο** φορές. Η άγκυρα τους κρατά ίσους και κλειδώνει τον τελεστή
 * (`<=`): ένα πραγματικό ανέβασμα 2 GiB + 1 στον emulator θα ήταν 4 GiB μεταφοράς ανά εκτέλεση.
 *
 * Μεταλλάξεις που πρέπει να πιάσει: άλλος αριθμός στη μία πλευρά · `<` αντί για `<=` · σκέλος που χάθηκε από το
 * `allow write` · σκέλος που ανοίγει και σε άλλη οντότητα/κατηγορία/τύπο · ταβάνι μικρότερο από τη μεγαλύτερη εικόνα
 * που ζητά ο διάλογος (16384² RGBA).
 */

import { readFileSync } from 'fs';
import { join } from 'path';

import { RENDER_STILL } from '@/config/media-constants';

const RULES = readFileSync(join(process.cwd(), 'storage.rules'), 'utf8');

/** Η μεγαλύτερη πλευρά που δέχεται ο διάλογος (`RenderFinalDialog`, πεδία πλάτους/ύψους). */
const DIALOG_MAX_SIDE_PX = 16384;
const RGBA_BYTES = 4;

function projectRenderStillLeg(): string {
  const match = /function isProjectRenderStillUpload\(\) \{([\s\S]*?)\n\s*\}/.exec(RULES);
  if (match === null) throw new Error('isProjectRenderStillUpload() δεν βρέθηκε στο storage.rules');
  return match[1];
}

describe('ταβάνι στατικής απόδοσης έργου — storage.rules ⇔ RENDER_STILL.projectStillMaxBytes', () => {
  it('🔑 το σκέλος συγκρίνει με `<=` ακριβώς το ταβάνι της σταθεράς', () => {
    const size = /request\.resource\.size\s*(<=?)\s*(\d+)\s*\*\s*1024\s*\*\s*1024/.exec(projectRenderStillLeg());
    expect(size).not.toBeNull();
    expect(size?.[1]).toBe('<=');
    expect(Number(size?.[2]) * 1024 * 1024).toBe(RENDER_STILL.projectStillMaxBytes);
  });

  it('το σκέλος δέχεται ΜΟΝΟ έργο · κατηγορία photos · PNG/JPEG', () => {
    const leg = projectRenderStillLeg();
    expect(leg).toMatch(/entityType == 'project'/);
    expect(leg).toMatch(/category == 'photos'/);
    expect(leg).toMatch(/request\.resource\.contentType\.matches\('image\/\(png\|jpeg\)'\)/);
  });

  it('το σκέλος είναι καλωδιωμένο στο `allow write` της κανονικής διαδρομής', () => {
    expect(RULES).toMatch(/allow write: if isAuthenticated\(\)[^;]*?\|\| isProjectRenderStillUpload\(\)\);/);
  });

  it('🔑 το ταβάνι χωρά τη μεγαλύτερη εικόνα που ζητά ο διάλογος, ακατέργαστη', () => {
    expect(RENDER_STILL.projectStillMaxBytes).toBeGreaterThan(DIALOG_MAX_SIDE_PX * DIALOG_MAX_SIDE_PX * RGBA_BYTES);
  });
});
