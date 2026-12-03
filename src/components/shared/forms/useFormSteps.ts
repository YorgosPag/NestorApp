'use client';

/**
 * @fileoverview **ΤΑ ΒΗΜΑΤΑ ΜΙΑΣ ΜΕΓΑΛΗΣ ΦΟΡΜΑΣ** — ποιο βήμα φαίνεται, ποια έχει ήδη δει ο άνθρωπος.
 * @related ADR-959 · components/ui/step-rail.tsx · components/shared/forms/DraftFormShell.tsx
 * @module components/shared/forms/useFormSteps
 *
 * 🔑 **Μη γραμμική πλοήγηση** (NN/g «Wizards» · Material stepper non-linear): ο άνθρωπος πηγαίνει σε **όποιο** βήμα
 * θέλει, όποτε θέλει. Ο μεσίτης που καταχωρεί κάθε μέρα δεν κλειδώνεται σε σειρά· ο ιδιώτης ακολουθεί το «Επόμενο».
 *
 * 🔑 **«Επισκέφθηκε» = το άφησε**, όχι «το άνοιξε». Το βήμα κρίνεται (ολοκληρώθηκε / θέλει προσοχή) **αφού** ο
 * άνθρωπος φύγει από αυτό — ποτέ ενώ ακόμη γράφει (GOV.UK «Validation»: έλεγχος στο «Συνέχεια», όχι στην πληκτρολόγηση).
 *
 * ⚠️ **Μία κατάσταση, ένα αντικείμενο**: το τρέχον και τα επισκεφθέντα αλλάζουν **μαζί** σε έναν updater, ώστε
 * καμία απόδοση να μη δει «νέο βήμα, παλιά λίστα».
 */

import { useCallback, useState } from 'react';

interface FormStepsState<TId extends string> {
  readonly current: TId;
  readonly visited: ReadonlySet<TId>;
}

export interface FormSteps<TId extends string> {
  readonly ids: readonly TId[];
  readonly current: TId;
  readonly index: number;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  /** Το βήμα έχει ήδη αφεθεί τουλάχιστον μία φορά. */
  readonly hasVisited: (id: TId) => boolean;
  readonly goTo: (id: TId) => void;
  readonly next: () => void;
  readonly prev: () => void;
}

/**
 * @param ids — τα βήματα με τη σειρά τους.
 * @param first — το βήμα που ανοίγει· ρητό, ώστε ο τύπος να μη χρειάζεται «ίσως κενή λίστα».
 */
export function useFormSteps<TId extends string>(ids: readonly TId[], first: TId): FormSteps<TId> {
  const [state, setState] = useState<FormStepsState<TId>>(() => ({ current: first, visited: new Set<TId>() }));

  const goTo = useCallback((id: TId) => {
    setState((prev) => {
      if (prev.current === id) return prev;
      const visited = prev.visited.has(prev.current) ? prev.visited : new Set([...prev.visited, prev.current]);
      return { current: id, visited };
    });
  }, []);

  const index = Math.max(0, ids.indexOf(state.current));
  const nextId = ids[index + 1];
  const prevId = ids[index - 1];

  return {
    ids,
    current: state.current,
    index,
    isFirst: prevId === undefined,
    isLast: nextId === undefined,
    hasVisited: (id) => state.visited.has(id),
    goTo,
    next: () => {
      if (nextId !== undefined) goTo(nextId);
    },
    prev: () => {
      if (prevId !== undefined) goTo(prevId);
    },
  };
}
