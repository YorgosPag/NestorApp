'use client';

/**
 * @fileoverview ADR-945 §8.4 Φ3α — **οι πράξεις του ιδιώτη στη δική του απευθείας ανάθεση**: ανάθεση (σύνδεσμος στον
 *   επαγγελματία) · απόφαση για την προσφορά · ακύρωση. Μία ανά είδος σε πτήση, και ανανέωση της ενότητας στο παρασκήνιο.
 * @related services/document-registry/document-registry.client.ts (`saveOwnerDirectIssuance`) ·
 *   components/document-registry/owner-direct-issuance-context.ts (ο καταναλωτής) · useIssuanceSend.ts (το ίδιο ιδίωμα
 *   «αποστολή με σύνδεσμο» του γραφείου)
 * @module hooks/document-registry/useOwnerDirectIssuance
 *
 * 🔑 **Όχι αισιόδοξα**: η ανάθεση **στέλνει email** — η οθόνη λέει «Αποστέλλεται…» και μετά ό,τι έγινε στ' αλήθεια
 *    (έφυγε · δεν έφυγε), όπως η αποστολή §28 του γραφείου. Ποτέ «στάλθηκε» πριν απαντήσει ο διακομιστής.
 * 🔑 **Αποτυχία ⇒ λέει γιατί ΚΑΙ ξαναδιαβάζει**: `STALE` σημαίνει «άλλαξε στο μεταξύ» — μόνο το ξαναδιάβασμα δείχνει τι.
 * 🔑 Η διπλή πράξη αποκλείεται **και** εδώ (ένα είδος σε πτήση) **και** στον διακομιστή (CAS + `Idempotency-Key`).
 */

import { useCallback, useMemo, useState } from 'react';

import { DELIVERY_REACHED } from '@/components/document-registry/issuance-labels';
import { REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import { OWNER_DIRECT_ERROR_KEYS, OWNER_DIRECT_KEYS } from '@/components/document-registry/owner-direct-labels';
import type { OwnerDirectActOutcome, OwnerDirectIssuanceActions } from '@/components/document-registry/owner-direct-issuance-context';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  ownerDirectRefusalOfCode,
  type OwnerDirectAssignmentInput,
  type OwnerDirectIssuanceReading,
} from '@/lib/document-validity/issuance-owner-direct-request';
import { useNotifications } from '@/providers/NotificationProvider';
import { saveOwnerDirectIssuance, type OwnerDirectSaved } from '@/services/document-registry/document-registry.client';

type Translate = ReturnType<typeof useTranslation>['t'];
type Notifications = ReturnType<typeof useNotifications>;

/**
 * Η επιτυχία στη φωνή του ανθρώπου — ανάθεση, απόφαση **και** ακύρωση λένε αν το email **έφτασε**, όχι απλώς ότι
 * «καταχωρίστηκε».
 * Απόφαση `unchanged` (επανάληψη) ⇒ κανένα νέο email, και το πρώτο είχε ήδη αναφερθεί ⇒ σκέτη επιτυχία.
 */
function announceSuccess(t: Translate, notifications: Notifications, body: OwnerDirectAssignmentInput, data: OwnerDirectSaved): void {
  const reached = data.delivery !== null && DELIVERY_REACHED[data.delivery.recipient];
  if (body.action === 'cancel') {
    if (reached || data.outcome === 'unchanged') notifications.success(t(OWNER_DIRECT_KEYS.cancelled));
    else notifications.warning(t(OWNER_DIRECT_KEYS.cancelledNotDelivered));
    return;
  }
  if (body.action === 'assign') {
    if (reached) notifications.success(t(OWNER_DIRECT_KEYS.sent));
    else notifications.warning(t(OWNER_DIRECT_KEYS.notDelivered));
    return;
  }
  if (reached || data.outcome === 'unchanged') notifications.success(t(body.outcome === 'approved' ? OWNER_DIRECT_KEYS.approved : OWNER_DIRECT_KEYS.rejected));
  else notifications.warning(t(OWNER_DIRECT_KEYS.decisionNotDelivered));
}

/**
 * Ο πάροχος — `null` όταν δεν υπάρχει απευθείας ανάθεση εδώ (`none`: βιβλίο γραφείου). `revalidate` = η ανανέωση της
 * ενότητας στο παρασκήνιο (`usePropertyUpkeep`), που φέρνει και το νέο στάδιο.
 */
export function useOwnerDirectIssuance(
  reading: OwnerDirectIssuanceReading | null, canAct: boolean, revalidate: () => Promise<void>,
): OwnerDirectIssuanceActions | null {
  const { t } = useTranslation([REGISTRY_NS]);
  const notifications = useNotifications();
  const [busy, setBusy] = useState<ReadonlySet<DocumentKind>>(() => new Set());
  const mark = useCallback((kind: DocumentKind, on: boolean) => setBusy((current) => {
    const next = new Set(current);
    if (on) next.add(kind);
    else next.delete(kind);
    return next;
  }), []);
  const act = useCallback(async (body: OwnerDirectAssignmentInput): Promise<OwnerDirectActOutcome> => {
    mark(body.documentKind, true);
    const result = await saveOwnerDirectIssuance(body);
    if (result.kind === 'ok') announceSuccess(t, notifications, body, result.data);
    else notifications.error(t(OWNER_DIRECT_ERROR_KEYS[ownerDirectRefusalOfCode(result.code) ?? 'failed']));
    await revalidate();
    mark(body.documentKind, false);
    // `typeof`, όχι `!== null`: απάντηση παλαιότερου διακομιστή (χωρίς πεδίο) δεν δείχνει «κωδικό» `undefined`.
    return result.kind === 'ok' ? { ok: true, accessCode: typeof result.data.accessCode === 'string' ? result.data.accessCode : null } : { ok: false };
  }, [mark, notifications, revalidate, t]);
  return useMemo(() => (reading === null || reading.kind === 'none' ? null : { reading, act, busy, canAct }), [reading, act, busy, canAct]);
}
