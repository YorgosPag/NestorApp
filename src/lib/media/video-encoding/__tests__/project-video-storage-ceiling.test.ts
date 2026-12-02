/**
 * @jest-environment node
 *
 * @fileoverview **Άγκυρα: το ταβάνι του βίντεο έργου στους κανόνες Storage = `VIDEO_ENCODING.projectVideoMaxBytes`** (ADR-957 §3.7).
 *
 * Οι κανόνες δεν εισάγουν TypeScript ⇒ ο αριθμός ζει **δύο** φορές. Η άγκυρα τους κρατά ίσους και κλειδώνει τον τελεστή
 * (`<=`): ένα πραγματικό ανέβασμα 2 GiB + 1 στον emulator θα ήταν 4 GiB μεταφοράς ανά εκτέλεση.
 *
 * Μεταλλάξεις που πρέπει να πιάσει: άλλος αριθμός στη μία πλευρά · `<` αντί για `<=` · σκέλος που χάθηκε από το
 * `allow write` · σκέλος που ανοίγει και σε άλλη οντότητα/κατηγορία/τύπο · ξανανοιγμένη εγγραφή στην παλιά διαδρομή.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

import { VIDEO_ENCODING } from '@/config/media-constants';

const RULES = readFileSync(join(process.cwd(), 'storage.rules'), 'utf8');

function projectVideoLeg(): string {
  const match = /function isProjectVideoUpload\(\) \{([\s\S]*?)\n\s*\}/.exec(RULES);
  if (match === null) throw new Error('isProjectVideoUpload() δεν βρέθηκε στο storage.rules');
  return match[1];
}

function legacyRenderBlock(): string {
  // `\S+`: η διαδρομή έχει δικές της αγκύλες (`{companyId}`) αλλά όχι κενά — το σώμα αρχίζει στο ` {`.
  const match = /@pathId: bim_animation_renders\s*\n\s*match \S+ \{([\s\S]*?)\n\s*\}/.exec(RULES);
  if (match === null) throw new Error('το μπλοκ bim_animation_renders δεν βρέθηκε στο storage.rules');
  return match[1];
}

describe('ταβάνι βίντεο έργου — storage.rules ⇔ VIDEO_ENCODING.projectVideoMaxBytes', () => {
  it('🔑 το σκέλος συγκρίνει με `<=` ακριβώς το ταβάνι της σταθεράς', () => {
    const size = /request\.resource\.size\s*(<=?)\s*(\d+)\s*\*\s*1024\s*\*\s*1024/.exec(projectVideoLeg());
    expect(size).not.toBeNull();
    expect(size?.[1]).toBe('<=');
    expect(Number(size?.[2]) * 1024 * 1024).toBe(VIDEO_ENCODING.projectVideoMaxBytes);
  });

  it('το σκέλος δέχεται ΜΟΝΟ έργο · κατηγορία videos · video/mp4', () => {
    const leg = projectVideoLeg();
    expect(leg).toMatch(/entityType == 'project'/);
    expect(leg).toMatch(/category == 'videos'/);
    expect(leg).toMatch(/request\.resource\.contentType == 'video\/mp4'/);
  });

  it('το σκέλος είναι καλωδιωμένο στο `allow write` της κανονικής διαδρομής', () => {
    expect(RULES).toMatch(/allow write: if isAuthenticated\(\)[\s\S]*?\|\| isProjectVideoUpload\(\)\);/);
  });

  it('η παλιά διαδρομή των αποδόσεων μένει ΚΛΕΙΣΤΗ για εγγραφή (expand/contract)', () => {
    expect(legacyRenderBlock()).toMatch(/allow write: if false;/);
  });
});
