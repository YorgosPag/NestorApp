/**
 * @fileoverview useCompanyBankAccounts — οι λογαριασμοί ΤΗΣ εταιρείας, ζωντανά (ADR-963 §4.2 · §4.8 · ADR-ACC-018 §15)
 * @description Η λίστα είναι **προβολή** (ταυτότητα στην επαφή του χώρου ⨝ ρόλος τιμολόγησης) που συνθέτει ΜΟΝΟ ο server
 *   (`GET /api/accounting/bank-accounts`). Ζωντανή: σήμα αλλαγής από τις δύο πηγές της
 *   (`subscribeToCompanyBankAccountChanges`) ⇒ επανανάγνωση — μια αλλαγή από τις Επαφές, το AI ή άλλη καρτέλα φαίνεται
 *   χωρίς ανανέωση σελίδας, και η σύνθεση μένει ΜΙΑ.
 *
 *   🔒 Καμία συνθήκη ανταγωνισμού: κάθε ανάγνωση παίρνει αύξοντα αριθμό και γράφει **μόνο αν είναι η τελευταία**
 *   (σήμα + επανανάγνωση μετά από εγγραφή μπορεί να τρέξουν μαζί· παλιά απάντηση δεν σκεπάζει νεότερη).
 *   Μετά από κάθε εγγραφή η λίστα ξαναδιαβάζεται άμεσα — μια αλλαγή προεπιλογής αγγίζει και **άλλους** λογαριασμούς·
 *   η οθόνη δείχνει πάντα ό,τι αποφάσισε ο διακομιστής, ποτέ δική της εικασία.
 *
 *   Σφάλμα ⇒ `BankAccountMutationError` (κωδικός HTTP **και** άρνηση του τομέα), ο ΕΝΑΣ τύπος για Επαφές και Λογιστικό.
 *   Ζητά και τους **ανενεργούς** (`?includeInactive=true`) — χωρίς αυτούς δεν υπάρχει επανενεργοποίηση.
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { apiClient } from '@/lib/api/enterprise-api-client';
import { API_ROUTES } from '@/config/domain-constants';
import { bankAccountMutationErrorOf } from '@/services/banking/bank-account-mutation-error';
import { subscribeToCompanyBankAccountChanges } from '@/services/banking/company-bank-account-change-signal';
import type { BankAccountRemovalPreview, BankAccountRemovalResult } from '@/config/banking/bank-account-removal';
import type { BankAccountConfig, CreateBankAccountInput, UpdateBankAccountInput } from '@/subapps/accounting/types';

async function mutation<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (cause) {
    throw bankAccountMutationErrorOf(cause);
  }
}

export interface UseCompanyBankAccountsReturn {
  accounts: BankAccountConfig[];
  loading: boolean;
  /** Η ανάγνωση απέτυχε (η λίστα ΔΕΝ είναι «κενή» — είναι άγνωστη) */
  loadFailed: boolean;
  refetch: () => Promise<void>;
  createAccount: (input: CreateBankAccountInput) => Promise<BankAccountConfig>;
  updateAccount: (accountId: string, updates: UpdateBankAccountInput) => Promise<BankAccountConfig>;
  deactivateAccount: (accountId: string) => Promise<BankAccountConfig>;
  reactivateAccount: (accountId: string) => Promise<BankAccountConfig>;
  /** Τι θα γινόταν αν διαγραφόταν — ο server κρίνει (ADR-963 §4.5.1). */
  previewRemoval: (accountId: string) => Promise<BankAccountRemovalPreview>;
  /** Διαγραφή (οριστική ή αρχειοθέτηση, το αποφασίζει ο server)· τα ψηφία ξαναελέγχονται εκεί. */
  removeAccount: (accountId: string, confirmationDigits: string) => Promise<BankAccountRemovalResult>;
}

export interface UseCompanyBankAccountsOptions {
  /** `false` ⇒ καμία ανάγνωση/συνδρομή (π.χ. επαφή που δεν είναι ο χώρος). Προεπιλογή `true`. */
  readonly enabled?: boolean;
}

const LIST_WITH_INACTIVE = `${API_ROUTES.ACCOUNTING.BANK_ACCOUNTS.LIST}?includeInactive=true`;

/** Ανάγνωση της προβολής όπου κερδίζει **μόνο** η τελευταία αίτηση. */
function useLatestProjection(enabled: boolean) {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<BankAccountConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const sequence = useRef(0);

  const refetch = useCallback(async () => {
    if (!user || !enabled) return;
    const ticket = ++sequence.current;
    setLoading(true);
    try {
      const next = await apiClient.get<BankAccountConfig[]>(LIST_WITH_INACTIVE);
      if (ticket !== sequence.current) return;
      setAccounts(next);
      setLoadFailed(false);
    } catch {
      if (ticket === sequence.current) setLoadFailed(true);
    } finally {
      if (ticket === sequence.current) setLoading(false);
    }
  }, [user, enabled]);

  return { accounts, loading, loadFailed, refetch };
}

export function useCompanyBankAccounts({ enabled = true }: UseCompanyBankAccountsOptions = {}): UseCompanyBankAccountsReturn {
  const { accounts, loading, loadFailed, refetch } = useLatestProjection(enabled);
  const selfContactId = useWorkspaceIdentity()?.selfContact?.contactId ?? null;

  useEffect(() => {
    void refetch();
  }, [refetch, selfContactId]);

  useEffect(() => {
    if (!enabled) return undefined;
    return subscribeToCompanyBankAccountChanges(selfContactId, () => { void refetch(); });
  }, [enabled, selfContactId, refetch]);

  const write = useCallback(async <T,>(request: () => Promise<T>): Promise<T> => {
    const saved = await mutation(request);
    await refetch();
    return saved;
  }, [refetch]);

  const routes = API_ROUTES.ACCOUNTING.BANK_ACCOUNTS;
  const createAccount = useCallback((input: CreateBankAccountInput) =>
    write(() => apiClient.post<BankAccountConfig>(routes.LIST, input)), [write, routes]);
  const updateAccount = useCallback((accountId: string, updates: UpdateBankAccountInput) =>
    write(() => apiClient.patch<BankAccountConfig>(routes.BY_ID(accountId), updates)), [write, routes]);
  const deactivateAccount = useCallback((accountId: string) =>
    write(() => apiClient.delete<BankAccountConfig>(routes.BY_ID(accountId))), [write, routes]);
  const reactivateAccount = useCallback((accountId: string) =>
    write(() => apiClient.post<BankAccountConfig>(routes.REACTIVATE(accountId), {})), [write, routes]);
  const previewRemoval = useCallback((accountId: string) =>
    mutation(() => apiClient.get<BankAccountRemovalPreview>(routes.REMOVAL(accountId))), [routes]);
  const removeAccount = useCallback((accountId: string, confirmationDigits: string) =>
    write(() => apiClient.post<BankAccountRemovalResult>(routes.REMOVAL(accountId), { confirmationDigits })), [write, routes]);

  return {
    accounts, loading, loadFailed, refetch, createAccount, updateAccount, deactivateAccount, reactivateAccount,
    previewRemoval, removeAccount,
  };
}
