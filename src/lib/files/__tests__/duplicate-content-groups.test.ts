/**
 * @jest-environment node
 *
 * @fileoverview **Ο ΕΝΑΣ κριτής «ίδια bytes»** (ADR-899 §3.7.4 · ADR-841 Α14.7.6).
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Δ1: αρχεία χωρίς (έγκυρο) αποτύπωμα ομαδοποιούνται μαζί ⇒ ψευδές «Ίδια με».
 * - Δ2: «Ίδια με» δείχνει το ίδιο το αρχείο · ή όχι το ΠΑΛΑΙΟΤΕΡΟ άλλο μέλος.
 * - Δ3: ο μετρητής «διαφορετικά» μετρά τα άγνωστα ως ίδια.
 * - Δ4: η προειδοποίηση αγνοεί ήδη δημόσιο · προειδοποιεί για ήδη δημόσιο επιλεγμένο · μετρά δύο ίδια επιλεγμένα ως δύο
 *   συγκρούσεις · προειδοποιεί όταν δεν υπάρχει άλλο ίδιο.
 */

import {
  distinctContentCount,
  duplicateContentGroups,
  publishDuplicateConflicts,
  sameContentAs,
} from '../duplicate-content-groups';

const SHA_X = 'a'.repeat(64);
const SHA_Y = 'b'.repeat(64);

interface Subject {
  readonly id: string;
  readonly displayName: string;
  readonly contentSha256?: unknown;
  readonly createdAt?: unknown;
  readonly classification?: string;
}

const file = (id: string, sha: unknown, createdAt: string, classification?: string): Subject => ({
  id, displayName: `${id}.jpg`, contentSha256: sha, createdAt, classification,
});

const NEWER = file('newer', SHA_X, '2026-12-07T10:00:00Z');
const OLDER = file('older', SHA_X, '2026-12-01T10:00:00Z');
const OTHER = file('other', SHA_Y, '2026-12-02T10:00:00Z');
const UNKNOWN_1 = file('u1', undefined, '2026-12-03T10:00:00Z');
const UNKNOWN_2 = file('u2', 'NOT-A-SHA', '2026-12-04T10:00:00Z');

describe('duplicateContentGroups · sameContentAs', () => {
  const groups = duplicateContentGroups([NEWER, OTHER, OLDER, UNKNOWN_1, UNKNOWN_2]);

  it('μόνο ομάδες ≥ 2, ταξινομημένες από το παλαιότερο', () => {
    expect(groups.get('newer')?.map((f) => f.id)).toEqual(['older', 'newer']);
    expect(groups.has('other')).toBe(false);
  });

  it('🔴 Δ1 χωρίς έγκυρο αποτύπωμα ⇒ ΠΟΤΕ σε ομάδα', () => {
    expect(groups.has('u1')).toBe(false);
    expect(groups.has('u2')).toBe(false);
  });

  it('🔴 Δ2 «Ίδια με» = το παλαιότερο ΑΛΛΟ μέλος, ποτέ ο εαυτός', () => {
    expect(sameContentAs(groups, 'newer')?.id).toBe('older');
    expect(sameContentAs(groups, 'older')?.id).toBe('newer');
    expect(sameContentAs(groups, 'other')).toBeNull();
  });
});

describe('distinctContentCount', () => {
  it('ίδια bytes μετρούν μία φορά', () => {
    expect(distinctContentCount([NEWER, OLDER, OTHER])).toBe(2);
  });

  it('🔴 Δ3 άγνωστο αποτύπωμα = διαφορετικό (χωρίς απόδειξη, ποτέ ίδιο)', () => {
    expect(distinctContentCount([UNKNOWN_1, UNKNOWN_2, NEWER])).toBe(3);
  });
});

describe('publishDuplicateConflicts', () => {
  const isPublic = (s: Subject) => s.classification === 'public';
  const PUBLIC_OLDER = { ...OLDER, classification: 'public' };

  it('🔴 Δ4 επιλεγμένο ίδιο με ήδη δημόσιο ⇒ μία σύγκρουση με το δημόσιο', () => {
    const conflicts = publishDuplicateConflicts([NEWER, PUBLIC_OLDER, OTHER], new Set(['newer']), isPublic);
    expect(conflicts.map(({ file: f, sameAs }) => [f.id, sameAs.id])).toEqual([['newer', 'older']]);
  });

  it('🔴 Δ4 δύο ίδια επιλεγμένα, κανένα δημόσιο ⇒ ΜΙΑ σύγκρουση (το δεύτερο με το πρώτο)', () => {
    const conflicts = publishDuplicateConflicts([NEWER, OLDER], new Set(['newer', 'older']), isPublic);
    expect(conflicts).toHaveLength(1);
  });

  it('🔴 Δ4 ήδη δημόσιο επιλεγμένο δεν «ξαναδημοσιεύεται» · μοναδικό περιεχόμενο ⇒ καμία', () => {
    expect(publishDuplicateConflicts([PUBLIC_OLDER, NEWER], new Set(['older']), isPublic)).toEqual([]);
    expect(publishDuplicateConflicts([OTHER, PUBLIC_OLDER], new Set(['other']), isPublic)).toEqual([]);
  });

  it('ίδιο με ΜΗ δημόσιο, μη επιλεγμένο ⇒ καμία (δεν φεύγουν δύο)', () => {
    expect(publishDuplicateConflicts([NEWER, OLDER], new Set(['newer']), isPublic)).toEqual([]);
  });
});
