/**
 * @fileoverview Άγκυρα της **απόφασης μετάπτωσης** «προέλευση ονόματος» (ADR-866 §2.11.8) — ο πίνακας του
 * `plan-dossier-label-source.ts`, γραμμή προς γραμμή. ⛔ Ποτέ μαντεψιά υπέρ της αλλαγής ονόματος.
 */

import { planDossierLabelSource } from '@/lib/property-dossier/plan-dossier-label-source';

const PLACEHOLDERS: ReadonlySet<string> = new Set(['Ακίνητο χωρίς όνομα', 'Untitled property']);

describe('planDossierLabelSource', () => {
  it('ήδη με `labelSource` ⇒ τίποτα (η μετάπτωση ξανατρέχει ακίνδυνα)', () => {
    expect(planDossierLabelSource({ label: 'Χ', labelSource: 'human' }, 'Τίτλος', PLACEHOLDERS)).toEqual({ kind: 'noop' });
  });

  it('🔴 ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ: placeholder + αγγελία με τίτλο ⇒ ο τίτλος + `listing`', () => {
    expect(planDossierLabelSource({ label: 'Ακίνητο χωρίς όνομα' }, ' Διαμέρισμα Καλαμαριάς ', PLACEHOLDERS)).toEqual({
      kind: 'write',
      fields: { labelSource: 'listing', label: 'Διαμέρισμα Καλαμαριάς' },
      why: 'placeholder-took-title',
    });
  });

  it('placeholder ΑΛΛΗΣ γλώσσας αναγνωρίζεται επίσης', () => {
    const plan = planDossierLabelSource({ label: 'Untitled property' }, 'Τίτλος', PLACEHOLDERS);
    expect(plan).toMatchObject({ kind: 'write', why: 'placeholder-took-title' });
  });

  it('placeholder χωρίς αγγελία ⇒ `placeholder`, όνομα αμετάβλητο', () => {
    expect(planDossierLabelSource({ label: 'Ακίνητο χωρίς όνομα' }, null, PLACEHOLDERS)).toEqual({
      kind: 'write',
      fields: { labelSource: 'placeholder' },
      why: 'placeholder-unlisted',
    });
  });

  it('placeholder + αγγελία με ΚΕΝΟ τίτλο ⇒ `placeholder` (ποτέ κενό όνομα)', () => {
    const plan = planDossierLabelSource({ label: 'Ακίνητο χωρίς όνομα' }, '   ', PLACEHOLDERS);
    expect(plan).toMatchObject({ kind: 'write', fields: { labelSource: 'placeholder' } });
  });

  it('όνομα = τίτλος της αγγελίας ⇒ `listing`, χωρίς επανεγγραφή ονόματος', () => {
    expect(planDossierLabelSource({ label: 'Διαμέρισμα' }, 'Διαμέρισμα', PLACEHOLDERS)).toEqual({
      kind: 'write',
      fields: { labelSource: 'listing' },
      why: 'named-by-listing',
    });
  });

  it('🔴 οτιδήποτε άλλο ⇒ `human` — το όνομα του ανθρώπου δεν αντικαθίσταται ποτέ', () => {
    expect(planDossierLabelSource({ label: 'Το σπίτι της γιαγιάς' }, 'Διαμέρισμα', PLACEHOLDERS)).toEqual({
      kind: 'write',
      fields: { labelSource: 'human' },
      why: 'named-by-human',
    });
  });

  it('άκυρη τιμή `labelSource` στο έγγραφο ⇒ αντιμετωπίζεται ως απούσα', () => {
    const plan = planDossierLabelSource({ label: 'Χ', labelSource: 'auto' }, null, PLACEHOLDERS);
    expect(plan).toMatchObject({ kind: 'write', fields: { labelSource: 'human' } });
  });
});
