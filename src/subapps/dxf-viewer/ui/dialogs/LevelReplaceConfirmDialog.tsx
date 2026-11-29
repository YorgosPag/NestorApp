'use client';

/**
 * ADR-714 §2.9 — «Αντικατάσταση σχεδίου επιπέδου;» (self-subscribing, zero props).
 *
 * Εμφανίζεται όταν το «άνοιξε εδώ» (εισαγωγή στο ανοιχτό επίπεδο) θα άλλαζε επίπεδο που ήδη έχει
 * DXF γεωμετρία. Λέει ΤΙ αλλάζει με αριθμούς και ότι η τρέχουσα έκδοση **κρατιέται** (αρχειοθετείται,
 * ISO 19650) — η απάντηση «ναι» δεν καταστρέφει τίποτα.
 *
 * ⚠️ Χτίζεται πάνω στο SSoT `ConfirmDialog` (Radix AlertDialog, ADR-003) — ΟΧΙ σε δικό του portal.
 * Ο διάλογος ανοίγει **πάνω από** το modal εισαγωγής (Radix Dialog), που βάζει
 * `pointer-events: none` στο `<body>`. Μετρημένο ζωντανά 2026-11-29: ένα απλό portal στο `body`
 * κληρονομούσε το `none` ⇒ το «Άκυρο» δεν δεχόταν κλικ και το κλικ έπεφτε στο κουμπί μονάδων από
 * κάτω. Ένα δεύτερο Radix layer στοιβάζεται σωστά (pointer-events + focus scope).
 *
 * @see ../../systems/levels/level-replace-confirm-store.ts — το handshake store
 */

import React, { useSyncExternalStore } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useEscapeHandler } from '../../systems/escape-bus/useEscapeHandler';
import { ESC_PRIORITY } from '../../systems/escape-bus/escape-priority';
import {
  subscribeLevelReplace,
  getLevelReplaceState,
  resolveLevelReplace,
} from '../../systems/levels/level-replace-confirm-store';

export const LevelReplaceConfirmDialog: React.FC = () => {
  const { t } = useTranslation('dxf-viewer-shell');
  const state = useSyncExternalStore(subscribeLevelReplace, getLevelReplaceState, getLevelReplaceState);

  // ESC = Άκυρο (EscapeCommandBus, ADR-364): το bus καταναλώνει το πλήκτρο ώστε να μη φτάσει
  // σε άλλον DXF handler· inert όταν κλειστό. Το `resolve` είναι ιδεμποτικό (Radix κλείνει κι αυτό).
  useEscapeHandler({
    id: 'level-replace-confirm',
    priority: ESC_PRIORITY.MODAL_DIALOG,
    canHandle: () => state.open,
    handle: () => {
      resolveLevelReplace('cancel');
      return true;
    },
  });

  return (
    <ConfirmDialog
      open={state.open}
      // Κάθε κλείσιμο που δεν είναι «Αντικατάσταση» είναι ακύρωση. Μετά το «replace» το store έχει
      // ήδη κλείσει και το δεύτερο `resolve` δεν βρίσκει εκκρεμή απάντηση (no-op).
      onOpenChange={(open) => { if (!open) resolveLevelReplace('cancel'); }}
      title={t('levelReplace.title')}
      description={
        <>
          <p>{t('levelReplace.message', { level: state.levelName, count: state.entityCount, file: state.fileName })}</p>
          <p>{t('levelReplace.versionNote')}</p>
        </>
      }
      confirmText={t('levelReplace.replaceButton')}
      cancelText={t('levelReplace.cancel')}
      variant="warning"
      onConfirm={() => resolveLevelReplace('replace')}
    />
  );
};
