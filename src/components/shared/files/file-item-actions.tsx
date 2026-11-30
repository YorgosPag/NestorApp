'use client';

/**
 * @fileoverview **Η ΥΠΟΔΟΧΗ «ενέργειες ανά αρχείο»** του κοινού κελύφους αρχείων — τι προσθέτει ο ΚΑΤΟΧΟΣ της οθόνης σε ένα αρχείο.
 * @related ADR-866 §2.13.2 («Ορισμός ως εξώφυλλο» — ο πρώτος καταναλωτής) · media/MediaCard.tsx · media/FloorplanGalleryToolbar.tsx ·
 *          core/entity-headers/EntityHeaderActions.tsx (`ActionOverflowMenu`, το ΕΝΑ μενού)
 * @module components/shared/files/file-item-actions
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΓΙΑΤΙ CONTEXT ΚΑΙ ΟΧΙ PROPS
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το κέλυφος (`EntityFilesManager` → `entity-files-manager-surface` → `EntityFilesContent` → γκαλερί) είναι **κοινό** για
 * φακέλους, θέσεις στάθμευσης, αποθήκες, έργα. Μια ενέργεια που ανήκει σε **έναν** από αυτούς («Ορισμός ως εξώφυλλο» του
 * φακέλου) δεν είναι ιδιότητα του κελύφους: αν περνούσε ως prop, τέσσερα ενδιάμεσα αρχεία θα μάθαιναν λέξη που δεν τα
 * αφορά, και κάθε επόμενη ενέργεια θα τα ξανάνοιγε. Εδώ ο κάτοχος **δηλώνει** (πάροχος γύρω από την καρτέλα του) και μόνο
 * τα φύλλα που ζωγραφίζουν ένα αρχείο **ρωτούν** — το πρότυπο των «contribution points» (VS Code) και των slots του Figma.
 *
 * 🔑 **Χωρίς πάροχο ⇒ τίποτα**: καμία ενέργεια, κανένα σήμα. Κάθε υπάρχουσα οθόνη μένει ακριβώς όπως ήταν.
 *
 * ⚠️ Ο πάροχος δίνει **συνάρτηση** `(αρχείο) ⇒ προσθήκες`. Κράτησέ τη σταθερή (`useCallback`): αλλάζει ⇒ ξαναζωγραφίζονται
 * όλα τα φύλλα.
 */

import React, { createContext, useContext } from 'react';

import { Badge } from '@/components/ui/badge';
import { ActionOverflowMenu } from '@/core/entity-headers/EntityHeaderActions';
import type { EntityHeaderAction } from '@/core/entity-headers/UnifiedEntityHeaderSystem';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { FileRecord } from '@/types/file-record';

/** Ό,τι προσθέτει ο κάτοχος της οθόνης σε **ένα** αρχείο. */
export interface FileItemExtension {
  /** Ενέργειες για το μενού του αρχείου — με τη σειρά που δηλώθηκαν. */
  readonly actions: readonly EntityHeaderAction[];
  /** Σύντομο σήμα πάνω στο αρχείο (π.χ. «Εξώφυλλο») — `null` = κανένα. */
  readonly badge: string | null;
}

export type FileItemExtensionResolver = (file: FileRecord) => FileItemExtension;

const NO_EXTENSION: FileItemExtension = { actions: [], badge: null };

const FileItemExtensionContext = createContext<FileItemExtensionResolver | null>(null);

interface FileItemActionsProviderProps {
  readonly resolve: FileItemExtensionResolver;
  readonly children: React.ReactNode;
}

/** Ο κάτοχος της οθόνης δηλώνει τι προσθέτει σε κάθε αρχείο που ζωγραφίζεται μέσα του. */
export function FileItemActionsProvider({ resolve, children }: FileItemActionsProviderProps): React.ReactElement {
  return <FileItemExtensionContext.Provider value={resolve}>{children}</FileItemExtensionContext.Provider>;
}

/** Οι προσθήκες για αυτό το αρχείο — κενές όταν δεν υπάρχει πάροχος ή αρχείο. */
export function useFileItemExtension(file: FileRecord | null): FileItemExtension {
  const resolve = useContext(FileItemExtensionContext);
  return resolve === null || file === null ? NO_EXTENSION : resolve(file);
}

const stop = (event: React.SyntheticEvent): void => event.stopPropagation();

interface FileItemOverlayProps {
  readonly file: FileRecord;
  /** Το όνομα όπως το βλέπει ο άνθρωπος — για να λέει το «⋮» **ποιανού** είναι (WCAG 2.4.6). */
  readonly fileName: string;
}

/**
 * **Το σήμα και το μενού ενός αρχείου, πάνω στην κάρτα του** (γωνία του πλαισίου της εικόνας). Τίποτα όταν ο κάτοχος δεν
 * πρόσθεσε τίποτα. Τα γεγονότα **σταματούν** εδώ: κλικ στο μενού δεν ανοίγει την προεπισκόπηση της κάρτας.
 */
export function FileItemOverlay({ file, fileName }: FileItemOverlayProps): React.ReactElement | null {
  const { t } = useTranslation('files');
  const { actions, badge } = useFileItemExtension(file);
  if (actions.length === 0 && badge === null) return null;
  return (
    <>
      {badge !== null && (
        <Badge variant="secondary" className="pointer-events-none absolute bottom-2 left-2 z-10">
          {badge}
        </Badge>
      )}
      {actions.length > 0 && (
        <nav
          className="absolute right-2 top-2 z-10 rounded-md bg-background/80"
          aria-label={t('list.fileActions')}
          onClick={stop}
          onKeyDown={stop}
        >
          <ActionOverflowMenu appearance="row" label={`${t('list.fileActions')}: ${fileName}`} actions={[...actions]} />
        </nav>
      )}
    </>
  );
}
