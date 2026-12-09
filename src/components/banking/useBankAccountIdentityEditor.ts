'use client';

/**
 * @fileoverview Ο ΕΝΑΣ επεξεργαστής ταυτότητας τραπεζικού λογαριασμού — Επαφές και Λογιστικό (ADR-963 §4.8)
 * @description Κατάσταση φόρμας + σφάλματα πεδίων + άρνηση του server, ως **καθαρός reducer**. Πριν (εύρημα Β,
 *   2026-12-08) οι δύο φόρμες κρατούσαν δύο αντίγραφα του ίδιου `useState` και καθάριζαν τα σφάλματα **μόνο** στην
 *   υποβολή ⇒ το «BIC άλλης τράπεζας» και το 409 «υπάρχει ήδη» έμεναν στην οθόνη αφού ο άνθρωπος τα διόρθωνε.
 *   - πεδίο που αλλάζει ⇒ ξανακρίνεται (`reconcileIdentityErrors`· ζωντανά μόνο μετά την πρώτη υποβολή)·
 *   - η άρνηση του server αφορά την **υποβολή** ⇒ σβήνει με την πρώτη αλλαγή της ταυτότητας (ο άνθρωπος αντέδρασε)·
 *   - αλλάζουν οι κανόνες (π.χ. «τυπώνεται στα τιμολόγια» ⇒ υποχρεωτικός δικαιούχος) ⇒ ξανακρίνονται όλα, μετά την υποβολή.
 * @module components/banking/useBankAccountIdentityEditor
 * @see ADR-963 §4.8
 */

import { useCallback, useEffect, useReducer } from 'react';

import {
  bankAccountIdentityErrors, hasIdentityErrors, reconcileIdentityErrors,
  type BankAccountIdentityErrors, type BankAccountIdentityRules, type BankAccountIdentityState,
} from './bank-account-identity-state';

interface EditorState {
  readonly identity: BankAccountIdentityState;
  readonly errors: BankAccountIdentityErrors;
  /** Κλειδί i18n της άρνησης του server (`banking:*`), ή `null`. */
  readonly submitError: string | null;
  /** Έγινε έστω μία υποβολή ⇒ ο έλεγχος είναι πλέον ζωντανός. */
  readonly submitted: boolean;
}

type EditorAction =
  | { readonly type: 'patch'; readonly changes: Partial<BankAccountIdentityState>; readonly rules: BankAccountIdentityRules }
  | { readonly type: 'validate'; readonly errors: BankAccountIdentityErrors }
  | { readonly type: 'rules'; readonly rules: BankAccountIdentityRules }
  | { readonly type: 'refused'; readonly key: string }
  | { readonly type: 'reset'; readonly identity: BankAccountIdentityState };

function freshState(identity: BankAccountIdentityState): EditorState {
  return { identity, errors: {}, submitError: null, submitted: false };
}

function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'patch': {
      const identity = { ...state.identity, ...action.changes };
      const errors = reconcileIdentityErrors(state.errors, state.identity, identity, state.submitted ? action.rules : null);
      return { ...state, identity, errors, submitError: null };
    }
    case 'validate':
      return { ...state, errors: action.errors, submitError: null, submitted: true };
    case 'rules':
      return state.submitted ? { ...state, errors: bankAccountIdentityErrors(state.identity, action.rules) } : state;
    case 'refused':
      return { ...state, submitError: action.key };
    case 'reset':
      return freshState(action.identity);
  }
}

export interface BankAccountIdentityEditor {
  readonly identity: BankAccountIdentityState;
  readonly errors: BankAccountIdentityErrors;
  readonly submitError: string | null;
  readonly patch: (changes: Partial<BankAccountIdentityState>) => void;
  /** Κρίνει όλα τα πεδία· `true` ⇒ μπορεί να σταλεί. */
  readonly validate: () => boolean;
  readonly refuse: (key: string) => void;
  readonly reset: (identity: BankAccountIdentityState) => void;
}

export function useBankAccountIdentityEditor(
  initial: () => BankAccountIdentityState,
  rules: BankAccountIdentityRules,
): BankAccountIdentityEditor {
  const [state, dispatch] = useReducer(editorReducer, undefined, () => freshState(initial()));
  const { isCreate, holderRequired } = rules;

  useEffect(() => {
    dispatch({ type: 'rules', rules: { isCreate, holderRequired } });
  }, [isCreate, holderRequired]);

  const patch = useCallback((changes: Partial<BankAccountIdentityState>) => {
    dispatch({ type: 'patch', changes, rules: { isCreate, holderRequired } });
  }, [isCreate, holderRequired]);

  const validate = useCallback(() => {
    const errors = bankAccountIdentityErrors(state.identity, { isCreate, holderRequired });
    dispatch({ type: 'validate', errors });
    return !hasIdentityErrors(errors);
  }, [state.identity, isCreate, holderRequired]);

  const refuse = useCallback((key: string) => dispatch({ type: 'refused', key }), []);
  const reset = useCallback((identity: BankAccountIdentityState) => dispatch({ type: 'reset', identity }), []);

  return { identity: state.identity, errors: state.errors, submitError: state.submitError, patch, validate, refuse, reset };
}
