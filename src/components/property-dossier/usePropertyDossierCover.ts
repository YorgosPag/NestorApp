'use client';

/**
 * @fileoverview **«Ορισμός ως εξώφυλλο» / «Επαναφορά αυτόματου»** — τι προσθέτει ο φάκελος σε κάθε αρχείο του.
 * @related ADR-866 §2.13.2 · property-dossier-cover.ts (η κρίση) · shared/files/file-item-actions (η υποδοχή του κελύφους) ·
 *          services/property-dossier/property-dossier.service (`setPropertyDossierCover`) · usePropertyDossierLifecycle (ίδιο ιδίωμα)
 * @module components/property-dossier/usePropertyDossierCover
 *
 * 🔑 **Δεν αποφασίζει τίποτα**: ποιο αρχείο **μπορεί** να γίνει εξώφυλλο το λέει ο ΕΝΑΣ κριτής (`dossierCoverKindOf` — ο ίδιος
 * που ρωτά ο γραφέας του server)· ποιο **είναι** τώρα το λέει το `dossierCoverOf` πάνω στα ζωντανά αρχεία. Έτσι το σήμα
 * «Εξώφυλλο» εδώ και η εικόνα στην κάρτα «Οι φάκελοί μου» **δεν μπορούν** να διαφωνήσουν.
 *
 * 🔑 **Το σήμα μπαίνει στο ΙΣΧΥΟΝ εξώφυλλο** — είτε το όρισε ο άνθρωπος είτε βγήκε αυτόματα (Airbnb: «φωτογραφία εξωφύλλου»).
 * Η «Επαναφορά αυτόματου» προσφέρεται **μόνο** στο αρχείο που όρισε ο άνθρωπος· το αυτόματο εξώφυλλο δεν έχει τι να επαναφέρει.
 *
 * 🔁 **Αναίρεση στο toast** (Gmail · ίδιο με την αρχειοθέτηση): ξαναγράφει την **προηγούμενη** τιμή, ό,τι κι αν ήταν.
 */

import { useCallback, useMemo, useState } from 'react';
import { ImageIcon, RotateCcw } from 'lucide-react';

import { useAuth } from '@/auth/hooks/useAuth';
import type { FileItemExtension, FileItemExtensionResolver } from '@/components/shared/files/file-item-actions';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useNotifications } from '@/providers/NotificationProvider';
import { setPropertyDossierCover } from '@/services/property-dossier/property-dossier.service';
import { useMyDossierFiles } from '@/services/realtime/hooks/useMyDossierFiles';
import type { FileRecord } from '@/types/file-record';
import type { PropertyDossier } from '@/types/property-dossier';

import { dossierChosenCoverOf, dossierCoverKindOf, dossierCoverOf } from './property-dossier-cover';

const NS = 'property-market';
const K = `${NS}:dossier.cover`;
const COVER_TOAST_PREFIX = 'dossier-cover-';

const NOTHING: FileItemExtension = { actions: [], badge: null };
const NO_FILES: readonly FileRecord[] = [];

/** Τα ζωντανά αρχεία **αυτού** του φακέλου — από την ίδια ανάγνωση που τροφοδοτεί την κάρτα της λίστας. */
function useDossierFiles(dossierId: string): readonly FileRecord[] {
  const { user } = useAuth();
  const state = useMyDossierFiles(user?.uid ?? null);
  return useMemo(
    () => (state.state === 'ready' ? state.items.filter((file) => file.entityId === dossierId) : NO_FILES),
    [state, dossierId],
  );
}

/** Η γραφή του εξωφύλλου, με toast και «Αναίρεση». */
function useCoverWriter(dossier: PropertyDossier) {
  const { t } = useTranslation([NS]);
  const notifications = useNotifications();
  const [busy, setBusy] = useState(false);
  const { id, coverFileId: current } = dossier;

  const write = useCallback(
    async (next: string | null, previous: string | null | undefined): Promise<void> => {
      setBusy(true);
      const result = await setPropertyDossierCover(id, next);
      setBusy(false);
      if (result.kind !== 'saved') {
        notifications.error(t(`${K}.failed`));
        return;
      }
      // `previous === undefined` ⇒ αυτό ΕΙΝΑΙ η αναίρεση: δεν προσφέρεται αναίρεση της αναίρεσης.
      notifications.success(t(next === null ? `${K}.resetToast` : `${K}.setToast`), {
        id: `${COVER_TOAST_PREFIX}${id}`,
        actions:
          previous === undefined
            ? undefined
            : [{ label: t(`${NS}:dossier.lifecycle.undo`), onClick: () => void write(previous, undefined) }],
      });
    },
    [id, notifications, t],
  );

  const setCover = useCallback((next: string | null) => write(next, current), [write, current]);
  return { busy, setCover };
}

/**
 * **Ο πάροχος της υποδοχής για τις καρτέλες αρχείων ενός φακέλου**: αρχείο ⇒ ενέργεια εξωφύλλου + σήμα.
 * Αρχείο που δεν γίνεται εξώφυλλο (έγγραφο · βίντεο · DXF χωρίς εικόνα) ⇒ τίποτα.
 */
export function usePropertyDossierCoverExtension(dossier: PropertyDossier): FileItemExtensionResolver {
  const { t } = useTranslation([NS]);
  const files = useDossierFiles(dossier.id);
  const { busy, setCover } = useCoverWriter(dossier);
  const effectiveId = useMemo(() => dossierCoverOf(dossier, files)?.file.id ?? null, [dossier, files]);
  const chosenId = useMemo(() => dossierChosenCoverOf(dossier, files)?.file.id ?? null, [dossier, files]);

  return useCallback<FileItemExtensionResolver>(
    (file) => {
      if (dossierCoverKindOf(dossier, file) === null) return NOTHING;
      const badge = file.id === effectiveId ? t(`${K}.badge`) : null;
      if (file.id === chosenId) {
        return {
          badge,
          actions: [{ label: t(`${K}.reset`), icon: RotateCcw, disabled: busy, onClick: () => void setCover(null) }],
        };
      }
      // Το αυτόματο εξώφυλλο είναι ήδη εξώφυλλο — δεν προσφέρεται ενέργεια που δεν θα άλλαζε ό,τι βλέπει ο άνθρωπος.
      if (file.id === effectiveId) return { badge, actions: [] };
      return {
        badge,
        actions: [{ label: t(`${K}.set`), icon: ImageIcon, disabled: busy, onClick: () => void setCover(file.id) }],
      };
    },
    [dossier, effectiveId, chosenId, busy, setCover, t],
  );
}
