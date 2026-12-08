'use client';

/**
 * @fileoverview Ο ρόλος τιμολόγησης των λογαριασμών **της επαφής του χώρου** — για τα σήματα της καρτέλας Τραπεζικά
 * @description Μόνο όταν η επαφή ΕΙΝΑΙ ο χώρος (`isContactWorkspaceSelf`, ADR-951): οι λογαριασμοί της είναι οι
 *   λογαριασμοί της εταιρείας, και ο άνθρωπος πρέπει να βλέπει από εδώ ποιος τυπώνεται στα τιμολόγια και ποιος είναι
 *   η προεπιλογή (ADR-963 §4.8). Η πηγή είναι η ΙΔΙΑ προβολή με τη Ρύθμιση Λογιστικού (`useCompanyBankAccounts`,
 *   ζωντανή) — καμία δεύτερη ανάγνωση του ρόλου, καμία δεύτερη σύνθεση.
 *   Χρήστης χωρίς ανάγνωση Λογιστικού ⇒ ο server αρνείται ⇒ `roles: null` (κανένα σήμα, κανένας σύνδεσμος).
 * @module components/contacts/tabs/useWorkspaceInvoiceRoles
 */

import { useMemo } from 'react';

import type { BankAccountInvoiceRoleBadges } from '@/components/banking/BankAccountCard';
import { useWorkspaceIdentityView } from '@/contexts/WorkspaceIdentityContext';
import { isContactWorkspaceSelf } from '@/lib/contacts/contact-identity-image';
import { useCompanyBankAccounts } from '@/subapps/accounting/hooks/useCompanyBankAccounts';
import type { Contact } from '@/types/contacts';

export interface WorkspaceInvoiceRoles {
  /** Ρόλος ανά id λογαριασμού, ή `null` (όχι ο χώρος · χωρίς δικαίωμα · δεν φορτώθηκε ακόμη). */
  readonly roles: ReadonlyMap<string, BankAccountInvoiceRoleBadges> | null;
}

export function useWorkspaceInvoiceRoles(contact: Contact): WorkspaceInvoiceRoles {
  const isSelf = isContactWorkspaceSelf(contact, useWorkspaceIdentityView());
  const { accounts, loadFailed } = useCompanyBankAccounts({ enabled: isSelf });

  const roles = useMemo(() => {
    // Άδεια λίστα = «δεν απάντησε ακόμη» ή «κανένας λογαριασμός» — και στα δύο δεν υπάρχει τίποτα να δειχθεί, και έτσι
    // ο σύνδεσμος δεν αναβοσβήνει πριν ο server κρίνει το δικαίωμα.
    if (!isSelf || loadFailed || accounts.length === 0) return null;
    return new Map(accounts.map((account) => [account.accountId, {
      showOnInvoices: account.showOnInvoices === true,
      isDefaultForInvoices: account.isDefaultForInvoices === true,
    }]));
  }, [isSelf, loadFailed, accounts]);

  return { roles };
}
