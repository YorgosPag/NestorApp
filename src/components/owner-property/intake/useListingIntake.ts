'use client';

/**
 * @fileoverview **Η μηχανή της οθόνης πρότασης** (ADR-960 Φ3) — κείμενο/φωνή → υποψήφιες → πρόταση → αποδοχή.
 * @module components/owner-property/intake/useListingIntake
 * @related `lib/owner-property/listing-intake-merge.ts` (Φ1: πρόταση · αποδοχή · συνέπειες) ·
 *   `services/listing-intake/listing-intake-client.ts` (Φ2: η μία κλήση) · ADR-960 §4 Α1–Α8
 *
 * 🔑 **Κρατάμε ΥΠΟΨΗΦΙΕΣ, όχι πρόταση.** Η πρόταση παράγεται σε κάθε απόδοση από τη **ζωντανή** φόρμα
 * (`useWatch`) — αν ο άνθρωπος αλλάξει πεδίο αφού είδε την πρόταση, το «συμπληρώνει / ίδιο / διαφωνεί» δεν μένει ποτέ
 * μπαγιάτικο. Ο κριτής είναι ο ΕΝΑΣ της Φ1· εδώ δεν κρίνεται τίποτα.
 * 🔑 **Κουπόνι αιτήματος**: η απάντηση ενός παλαιότερου αιτήματος (διπλό πάτημα, αλλαγή κειμένου, έξοδος από την οθόνη)
 * αγνοείται — καμία αγωνία συνθηκών.
 * 🔑 **Η αποδοχή περνά από τον ΙΔΙΟ δρόμο με το χέρι** (`setValue`, Α2) και γίνεται δήλωση του ανθρώπου (Ε1).
 * 🔑 **Αναίρεση χωρίς ζημιά** (πρότυπο «Undo» του Gmail): επαναφέρει **μόνο** όσα πεδία κρατούν ακόμη την τιμή που
 * γράψαμε — ό,τι άλλαξε ο άνθρωπος μετά την εφαρμογή είναι δική του νεότερη δήλωση και **δεν** σβήνεται.
 */

import React from 'react';
import { useFormContext, useWatch, type UseFormReturn } from 'react-hook-form';

import {
  acceptedIntakePatchOf,
  intakeAcceptanceEffectsOf,
  listingIntakeProposalOf,
  type IntakeAcceptanceEffects,
} from '@/lib/owner-property/listing-intake-merge';
import type {
  IntakeCandidate,
  ListingIntakeField,
  ListingIntakeProposal,
} from '@/lib/owner-property/listing-intake-proposal';
import type { OwnerPropertyFormValues } from '@/lib/owner-property/owner-property-form-values';
import { requestListingIntake } from '@/services/listing-intake/listing-intake-client';
import type { ListingIntakeMedium, ListingIntakeRefusal } from '@/services/listing-intake/listing-intake-contract';

export type ListingIntakeState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'requesting' }
  /** `round` ⇒ κάθε νέα απάντηση είναι νέα πρόταση (η οθόνη ξεκινά τις επιλογές από την αρχή). */
  | { readonly kind: 'ready'; readonly candidates: readonly IntakeCandidate[]; readonly round: number }
  | { readonly kind: 'refused'; readonly reason: ListingIntakeRefusal }
  | { readonly kind: 'failed' };

type FormKey = keyof OwnerPropertyFormValues;
type FormValuesPatch = Partial<OwnerPropertyFormValues>;

/** Οι τιμές που γράφτηκαν, και τι υπήρχε πριν — για την αναίρεση. */
interface AppliedIntake {
  readonly written: FormValuesPatch;
  readonly before: FormValuesPatch;
}

export interface ListingIntake {
  readonly text: string;
  readonly medium: ListingIntakeMedium;
  readonly state: ListingIntakeState;
  /** `null` όσο δεν υπάρχουν υποψήφιες. */
  readonly proposal: ListingIntakeProposal | null;
  /** Ο άνθρωπος έγραψε ή είπε κάτι νέο μετά την τελευταία πρόταση. */
  readonly textChangedSinceProposal: boolean;
  readonly canUndo: boolean;
  readonly setText: (next: string) => void;
  readonly appendTranscript: (transcript: string) => void;
  readonly request: () => void;
  readonly apply: (fields: readonly ListingIntakeField[]) => void;
  readonly effectsOf: (fields: readonly ListingIntakeField[]) => IntakeAcceptanceEffects;
  readonly undo: () => void;
}

const WRITE_OPTIONS = { shouldDirty: true, shouldValidate: true, shouldTouch: true } as const;

/** Γράφει τιμές στη φόρμα, ένα πεδίο τη φορά — ο ίδιος δρόμος με το χέρι. */
function writeFormValues(form: UseFormReturn<OwnerPropertyFormValues>, values: FormValuesPatch): void {
  for (const [key, value] of Object.entries(values) as [FormKey, OwnerPropertyFormValues[FormKey]][]) {
    form.setValue(key, value, WRITE_OPTIONS);
  }
}

function pickValues(values: OwnerPropertyFormValues, keys: readonly FormKey[]): FormValuesPatch {
  return Object.fromEntries(keys.map((key) => [key, values[key]])) as FormValuesPatch;
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Τα πεδία της αναίρεσης που ΔΕΝ άγγιξε ο άνθρωπος μετά την εφαρμογή. */
function undoableOf(applied: AppliedIntake, now: OwnerPropertyFormValues): FormValuesPatch {
  const keys = (Object.keys(applied.written) as FormKey[]).filter((key) => sameValue(now[key], applied.written[key]));
  return pickValues({ ...now, ...applied.before }, keys);
}

/** Η κλήση με κουπόνι: μόνο η απάντηση του ΤΕΛΕΥΤΑΙΟΥ αιτήματος γράφει κατάσταση. */
function useIntakeRequest(text: string, medium: ListingIntakeMedium) {
  const [state, setState] = React.useState<ListingIntakeState>({ kind: 'idle' });
  const [requestedText, setRequestedText] = React.useState<string | null>(null);
  const ticket = React.useRef(0);
  React.useEffect(() => () => {
    ticket.current += 1;
  }, []);

  const request = React.useCallback(() => {
    const trimmed = text.trim();
    if (trimmed === '') return;
    const mine = ++ticket.current;
    setState({ kind: 'requesting' });
    setRequestedText(text);
    requestListingIntake({ text: trimmed, medium })
      .then((response) => {
        if (mine !== ticket.current) return;
        setState(
          response.ok
            ? { kind: 'ready', candidates: response.candidates, round: mine }
            : { kind: 'refused', reason: response.reason },
        );
      })
      .catch(() => {
        if (mine === ticket.current) setState({ kind: 'failed' });
      });
  }, [text, medium]);

  return { state, request, requestedText };
}

/** Αποδοχή + αναίρεση — η μόνη θέση όπου η πρόταση γράφει στη φόρμα. */
function useIntakeApply(form: UseFormReturn<OwnerPropertyFormValues>, proposal: ListingIntakeProposal | null) {
  const [applied, setApplied] = React.useState<AppliedIntake | null>(null);

  const apply = React.useCallback(
    (fields: readonly ListingIntakeField[]) => {
      if (proposal === null) return;
      const current = form.getValues();
      const written = acceptedIntakePatchOf(proposal, fields, current) as FormValuesPatch;
      const keys = Object.keys(written) as FormKey[];
      if (keys.length === 0) return;
      setApplied({ written, before: pickValues(current, keys) });
      writeFormValues(form, written);
    },
    [form, proposal],
  );

  const undo = React.useCallback(() => {
    if (applied === null) return;
    writeFormValues(form, undoableOf(applied, form.getValues()));
    setApplied(null);
  }, [form, applied]);

  const effectsOf = React.useCallback(
    (fields: readonly ListingIntakeField[]): IntakeAcceptanceEffects =>
      proposal === null ? NO_EFFECTS : intakeAcceptanceEffectsOf(proposal, fields, form.getValues()),
    [form, proposal],
  );

  return { apply, undo, canUndo: applied !== null, effectsOf };
}

const NO_EFFECTS: IntakeAcceptanceEffects = { addedOfferKinds: [], clearsPlacePoint: false };

export function useListingIntake(): ListingIntake {
  const form = useFormContext<OwnerPropertyFormValues>();
  const values = useWatch({ control: form.control }) as OwnerPropertyFormValues;
  const [text, setTextState] = React.useState('');
  const [medium, setMedium] = React.useState<ListingIntakeMedium>('text');
  const { state, request, requestedText } = useIntakeRequest(text, medium);

  const proposal = React.useMemo(
    () => (state.kind === 'ready' ? listingIntakeProposalOf({ candidates: state.candidates, current: values, peaFileIds: [] }) : null),
    [state, values],
  );
  const { apply, undo, canUndo, effectsOf } = useIntakeApply(form, proposal);

  // Η φωνή μπαίνει ΟΡΑΤΗ και διορθώσιμη στο ίδιο πλαίσιο· το κείμενο που περιέχει φωνή είναι «φωνή» (Φ2).
  const appendTranscript = React.useCallback((transcript: string) => {
    const spoken = transcript.trim();
    if (spoken === '') return;
    setTextState((previous) => (previous.trim() === '' ? spoken : `${previous.trimEnd()} ${spoken}`));
    setMedium('voice');
  }, []);

  // Άδειο πλαίσιο ⇒ καμία φωνή μέσα του: το επόμενο κείμενο είναι πάλι γραμμένο.
  const setText = React.useCallback((next: string) => {
    setTextState(next);
    if (next.trim() === '') setMedium('text');
  }, []);

  return {
    text,
    medium,
    state,
    proposal,
    textChangedSinceProposal: requestedText !== null && requestedText !== text,
    canUndo,
    setText,
    appendTranscript,
    request,
    apply,
    effectsOf,
    undo,
  };
}
