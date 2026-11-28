'use client';

/**
 * @fileoverview **Η προεπισκόπηση της ερώτησης «να γίνει η εικόνα της επαφής λογότυπο;»** (ADR-951 §4.4).
 * @module components/settings/company/self-contact/useLogoChoicePreview
 *
 * 🔑 Φορτώνει **μόνο** όταν ανοίξει η ερώτηση (ο server αποκωδικοποιεί δύο εικόνες — όχι για κάθε υποψήφια).
 * 🔑 Αποτυχία φόρτωσης **δεν** κλειδώνει την επιλογή: η προεπισκόπηση βοηθά, δεν φυλάει — φύλακας είναι ο γραφέας.
 *    Άρνηση του server (π.χ. η εικόνα δεν διαβάζεται) ⇒ η ίδια άρνηση που θα έδινε η σύνδεση, ώστε η οθόνη να μην
 *    προσφέρει το «Ναι» άδικα.
 */

import { useEffect, useState } from 'react';

import { API_ROUTES } from '@/config/domain-constants';
import { apiClient } from '@/lib/api/enterprise-api-client';
import { ApiClientError } from '@/lib/api/api-client-types';
import type { SelfContactLogoPreview } from '@/types/company-self-contact';
import { plainRefusalOf, type PlainSelfContactRefusal } from './self-contact-refusals';

export type LogoChoicePreviewState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly preview: SelfContactLogoPreview }
  | { readonly kind: 'refused'; readonly refusal: PlainSelfContactRefusal }
  | { readonly kind: 'failed' };

function failureOf(error: unknown): LogoChoicePreviewState {
  if (error instanceof ApiClientError && (error.statusCode === 409 || error.statusCode === 422)) {
    const refusal = plainRefusalOf(error.errorBody);
    if (refusal !== null) return { kind: 'refused', refusal };
  }
  return { kind: 'failed' };
}

export function useLogoChoicePreview(contactId: string, open: boolean): LogoChoicePreviewState {
  const [state, setState] = useState<LogoChoicePreviewState>({ kind: 'idle' });

  useEffect(() => {
    if (!open) {
      setState({ kind: 'idle' });
      return undefined;
    }
    let alive = true;
    setState({ kind: 'loading' });
    const url = `${API_ROUTES.COMPANY_SELF_CONTACT_LOGO_PREVIEW}?contactId=${encodeURIComponent(contactId)}`;
    apiClient
      .get<SelfContactLogoPreview>(url)
      .then((preview) => { if (alive) setState({ kind: 'ready', preview }); })
      .catch((error: unknown) => { if (alive) setState(failureOf(error)); });
    return () => { alive = false; };
  }, [contactId, open]);

  return state;
}
