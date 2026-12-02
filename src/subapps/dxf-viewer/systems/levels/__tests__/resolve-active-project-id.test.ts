/**
 * ADR-650 M10 (Εύρημα #2) — durable projectId resolution across sibling levels.
 */

import { resolveActiveProjectId, resolveActiveProjectScope } from '../level-floor-resolution';
import type { Level } from '../config';

// Minimal Level factory — only the fields the resolver reads.
const lvl = (over: Partial<Level>): Level => ({ id: 'lvl', name: 'L', ...over }) as Level;

describe('resolveActiveProjectId', () => {
  it('returns null for empty / nullish input', () => {
    expect(resolveActiveProjectId([])).toBeNull();
    expect(resolveActiveProjectId(null)).toBeNull();
    expect(resolveActiveProjectId(undefined)).toBeNull();
  });

  it('finds a sibling projectId even when the foundation level has none', () => {
    const levels = [
      lvl({ id: 'lvl_foundation', name: 'Θεμελίωση' }), // no projectId (wizard-less)
      lvl({ id: 'lvl_ground', name: 'Ισόγειο', projectId: 'proj_5a495bad' }),
    ];
    expect(resolveActiveProjectId(levels)).toBe('proj_5a495bad');
  });

  it('returns the first level projectId when present', () => {
    const levels = [
      lvl({ id: 'lvl_a', projectId: 'proj_a' }),
      lvl({ id: 'lvl_b', projectId: 'proj_b' }),
    ];
    expect(resolveActiveProjectId(levels)).toBe('proj_a');
  });

  it('returns null when no level carries a projectId', () => {
    expect(resolveActiveProjectId([lvl({ id: 'lvl_a' }), lvl({ id: 'lvl_b' })])).toBeNull();
  });
});

// ADR-957 §3.4 — το έργο του viewer = το έργο του ΑΝΟΙΧΤΟΥ εγγράφου, με προέλευση.
describe('resolveActiveProjectScope', () => {
  const LEVELS = [
    lvl({ id: 'lvl_foundation', name: 'Θεμελίωση' }),
    lvl({ id: 'lvl_ground', name: 'Ισόγειο', projectId: 'proj_ground' }),
    lvl({ id: 'lvl_first', name: 'Α΄', projectId: 'proj_first' }),
  ];

  it('1ο σκαλί: το saveContext του φορτωμένου αρχείου κερδίζει', () => {
    expect(resolveActiveProjectScope({
      saveContext: { projectId: 'proj_save' }, levels: LEVELS, currentLevelId: 'lvl_first',
    })).toEqual({ projectId: 'proj_save', source: 'save-context' });
  });

  it('2ο σκαλί: το ανοιχτό επίπεδο, όχι το πρώτο της λίστας', () => {
    expect(resolveActiveProjectScope({ saveContext: null, levels: LEVELS, currentLevelId: 'lvl_first' }))
      .toEqual({ projectId: 'proj_first', source: 'current-level' });
  });

  it('3ο σκαλί: η Θεμελίωση χωρίς δικό της projectId δανείζεται από αδελφό (ADR-650 M10)', () => {
    expect(resolveActiveProjectScope({ saveContext: {}, levels: LEVELS, currentLevelId: 'lvl_foundation' }))
      .toEqual({ projectId: 'proj_ground', source: 'sibling-level' });
  });

  it('κανένα έγγραφο ⇒ `none` (εκτός LevelsSystem, ADR-371)', () => {
    expect(resolveActiveProjectScope({})).toEqual({ projectId: null, source: 'none' });
    expect(resolveActiveProjectScope({ levels: [lvl({ id: 'a' })], currentLevelId: 'a' }))
      .toEqual({ projectId: null, source: 'none' });
  });

  it('δέχεται τον ίδιο τον level manager (σχήμα του useLevels)', () => {
    const manager = { saveContext: null, levels: LEVELS, currentLevelId: 'lvl_ground' };
    expect(resolveActiveProjectScope(manager).projectId).toBe('proj_ground');
  });
});
