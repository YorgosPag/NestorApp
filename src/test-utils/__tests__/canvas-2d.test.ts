/**
 * @fileoverview Συμβόλαιο του `stub2dContextForSuite` (ADR-799): (1) μόνο οι δηλωμένες μέθοδοι · (2) το ΙΔΙΟ context σε κάθε
 * καμβά · (2β) μόνο για το `'2d'` — `webgl` κ.λπ. ⇒ `null` · (3) μετά τη σουίτα επιστρέφει το εγγενές του jsdom (`null`) και ο getter
 * δεν δίνει μπαγιάτικο context.
 */

import { stub2dContextForSuite } from '@/test-utils/canvas-2d';

let suiteContext: () => unknown = () => undefined;

describe('stub2dContextForSuite — μέσα στη σουίτα', () => {
  const context = stub2dContextForSuite(['setTransform', 'clearRect']);
  suiteContext = context;

  it('δίνει ΑΚΡΙΒΩΣ τις δηλωμένες μεθόδους, καθεμία jest.fn', () => {
    const ctx = document.createElement('canvas').getContext('2d');

    expect(ctx).not.toBeNull();
    expect(Object.keys(ctx ?? {}).sort()).toEqual(['clearRect', 'setTransform']);
    expect(jest.isMockFunction(ctx?.setTransform)).toBe(true);
    expect(jest.isMockFunction(ctx?.clearRect)).toBe(true);
    expect('fillRect' in (ctx ?? {})).toBe(false);
  });

  it('δίνει το ΙΔΙΟ αντικείμενο σε κάθε καμβά — αυτό που επιστρέφει ο getter', () => {
    const a = document.createElement('canvas').getContext('2d');
    const b = document.createElement('canvas').getContext('2d');

    expect(a).toBe(b);
    expect(a).toBe(context());
  });

  it('ΜΟΝΟ το 2d: κάθε άλλο είδος context μένει «δεν υπάρχει» (null), όπως στο jsdom', () => {
    const canvas = document.createElement('canvas');

    expect(canvas.getContext('webgl')).toBeNull();
    expect(canvas.getContext('bitmaprenderer')).toBeNull();
    expect(canvas.getContext('2d')).toBe(context());
  });
});

describe('stub2dContextForSuite — μετά τη σουίτα', () => {
  it('επαναφέρει το εγγενές getContext του jsdom (χωρίς canvas ⇒ null)', () => {
    // Το jsdom αναφέρει «Not implemented» στο console.error· εδώ είναι το αναμενόμενο, όχι θόρυβος.
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(document.createElement('canvas').getContext('2d')).toBeNull();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('ο getter δεν δίνει μπαγιάτικο context έξω από τη σουίτα του', () => {
    expect(() => suiteContext()).toThrow('stub2dContextForSuite');
  });
});
