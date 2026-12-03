'use client';

/**
 * @fileoverview **Ο ΦΑΚΕΛΟΣ ΜΕΣΑ ΣΤΗ ΦΟΡΜΑ ΤΗΣ ΑΓΓΕΛΙΑΣ** — γέννηση στο πρώτο ανέβασμα, ζωντανή λίστα (ADR-866 Φ1.3β).
 * @related ADR-866 §2.11 (Δ1 · Δ4) · §2.10.8 Β5 · services/property-dossier/dossier-media-publication
 * @module hooks/owner-property/useOwnerPropertyDossierFiles
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 Ο ΦΑΚΕΛΟΣ **ΕΙΝΑΙ** ΤΟ ΠΡΟΧΕΙΡΟ (§2.11.2 Δ1) — ΓΙ' ΑΥΤΟ ΔΕΝ ΥΠΑΡΧΟΥΝ ΟΡΦΑΝΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Airbnb («In progress»), Zillow Rental Manager (Drafts), Gmail (πρόχειρο με συνημμένα): το πρόχειρο είναι
 * **οντότητα διακομιστή με κάτοχο**. 🏆 **Παραπέρα**: εδώ η οντότητα **υπάρχει ήδη** — ο φάκελος του σπιτιού. Ο
 * άνθρωπος που εγκαταλείπει τη φόρμα **δεν χάνει** ό,τι ανέβασε: το βρίσκει στο «Οι φάκελοί μου», γιατί τα αρχεία
 * ανήκουν στο **σπίτι**, όχι στην αγγελία. **Μηδέν ορφανά, χωρίς εκκαθαριστή.**
 *
 * 🔑 **Η γέννηση είναι ΡΗΤΗ ΠΡΑΞΗ ΕΓΓΡΑΦΗΣ, ποτέ παρενέργεια ανάγνωσης** (N.7.2 #1) — και ζει σε **ένα** σημείο
 * ({@link usePropertyDossierBirth}), κοινό με το ΠΕΑ της φόρμας (ADR-777 §8.94.11).
 */

import React from 'react';

import { ENTITY_TYPES } from '@/config/domain-constants';
import { useEntityFiles } from '@/components/shared/files/hooks/useEntityFiles';
import { propertyDossierMediaBinding } from '@/lib/files/media-tabs/entity-media-binding';
import {
  mediaTabScopePolicy,
  mediaTabUploadDefaults,
} from '@/lib/files/media-tabs/media-tab-scope';
import type { MediaTabConfig } from '@/lib/files/media-tabs/media-tab-configs';
import type { ListingDrawingKind } from '@/lib/listings/listing-drawing-kind';
import { topographicEntryPoint } from '@/lib/listings/topographic-drawing-file-record';
import { propertyDossierMediaTab } from '@/lib/property-dossier/property-dossier-media';
import { resolveUploadScope, type FileScope } from '@/lib/files/upload-scope';
import type { UploadEntryPoint } from '@/config/upload-entry-points/types';
import { createModuleLogger } from '@/lib/telemetry';
import { validateCustodyUploadAuth } from '@/services/filesystem/file-mutation-gateway';
import { uploadEntityFile } from '@/services/filesystem/upload-entity-file';
import { useMyPropertyDossier } from '@/services/realtime/hooks/useMyPropertyDossiers';
import {
  PUBLISHABLE_TABS,
  type DossierMediaOwner,
  type PublishableDossierTab,
} from '@/services/property-dossier/dossier-media-publication';
import type { FileRecord } from '@/types/file-record';

import { usePropertyDossierBirth, type FormDossier } from './usePropertyDossierBirth';

export type { FormDossier } from './usePropertyDossierBirth';

const logger = createModuleLogger('useOwnerPropertyDossierFiles');

/**
 * Τι δείχνει η οθόνη όσο δουλεύει το ανέβασμα.
 *
 * ⚠️ **Καμία ποσοστιαία ένδειξη, και είναι δήλωση όχι παράλειψη**: ο κανονικός αγωγός ({@link uploadEntityFile})
 * δεν εκπέμπει πρόοδο. Ένα ψεύτικο ποσοστό θα ήταν χειρότερο από την απουσία του.
 */
export type DossierUploadState =
  | { readonly state: 'idle' }
  | { readonly state: 'uploading'; readonly fileName: string }
  | { readonly state: 'failed'; readonly fileName: string };

export interface OwnerPropertyDossierFiles {
  /**
   * Τα **ζωντανά** αρχεία του φακέλου στις καρτέλες που μπορούν να δημοσιευτούν — από **ακροατή**, ποτέ εφάπαξ.
   *
   * 🔑 **Ολόκληρο `FileRecord`, όχι το `DossierMediaCandidate`**: ο επιλογέας θέλει **λιγότερα** (γι' αυτό είναι
   * `Pick`), αλλά η οθόνη θέλει και το **όνομα** που βλέπει ο άνθρωπος. Στένεμα εδώ θα ανάγκαζε τον καλούντα σε
   * δεύτερη ανάγνωση για το ίδιο έγγραφο.
   */
  readonly files: readonly FileRecord[];
  readonly upload: DossierUploadState;
  /**
   * Ανεβάζει **σειριακά** στην καρτέλα που ζήτησε ο άνθρωπος. Ποτέ δεν πετά — η αστοχία λέγεται στην οθόνη.
   * `drawing: 'plot-plan'` (ADR-920 §14.13 Φ3): το κουμπί «Προσθήκη τοπογραφικού» — ανεβαίνει με την είσοδο
   * «Τοπογραφικό Διάγραμμα», ώστε ο κριτής να ξέρει τι σχέδιο είναι. Χωρίς αυτό: οι προεπιλογές της καρτέλας, όπως πριν.
   */
  readonly uploadFiles: (chosen: readonly File[], tab: PublishableDossierTab, drawing?: ListingDrawingKind) => Promise<void>;
}

/**
 * **Οι εμβέλειες που διαβάζει η φόρμα** = η ένωση των καρτελών που **μπορούν να δημοσιευτούν**.
 *
 * 🔑 Οι **ίδιες** που παράγει το κέλυφος για τη σελίδα του φακέλου (`mediaTabScopePolicy`) ⇒ ό,τι βλέπει ο άνθρωπος
 * εκεί, το βλέπει κι εδώ. Και επειδή δίνονται εμβέλειες, η λίστα είναι **ζωντανή** (`fileListIsLive`, §2.10.8 Β5):
 * το αρχείο εμφανίζεται μόνο του, χωρίς «Ανανέωση» και χωρίς την κούρσα του «γράφω και ξαναρωτώ».
 */
function publishableReadScopes(dossier: DossierMediaOwner): readonly FileScope[] {
  const binding = propertyDossierMediaBinding(dossier);
  return PUBLISHABLE_TABS.flatMap(
    (tab) => mediaTabScopePolicy(binding, propertyDossierMediaTab(tab, dossier.type))?.readScopes ?? [],
  );
}

/** **Πού γράφει** ένα ανέβασμα αυτής της καρτέλας — από τον **ίδιο** επιλυτή με το κέλυφος, ποτέ χειρόγραφο ζεύγος. */
export function tabUploadScope(dossier: DossierMediaOwner, tab: PublishableDossierTab, drawing?: ListingDrawingKind): FileScope {
  const binding = propertyDossierMediaBinding(dossier);
  const media = propertyDossierMediaTab(tab, dossier.type);
  // ⚠️ Η φόρμα **δεν** ζητά από τον ιδιώτη να διαλέξει «Κάτοψη ορόφου» ή «Τομή» — το ποιο **κουμπί** πάτησε **είναι**
  //    η απάντηση (Α14: «δεν επιβάλλουμε στον χρήστη να γίνει ειδικός του κλάδου»). Το «Προσθήκη τοπογραφικού» είναι
  //    τέτοιο κουμπί: φέρνει την είσοδο του τοπογραφικού (ADR-920 §14.13 Φ3).
  return resolveUploadScope(drawing === 'plot-plan' ? offeredTopographicEntry(media, tab) : null,
    mediaTabUploadDefaults(binding, media));
}

/** Η είσοδος του τοπογραφικού — **μόνο** αν την προσφέρει η καρτέλα· αλλιώς σφάλμα προγραμματισμού, ποτέ σιωπηλή εκτροπή. */
function offeredTopographicEntry(media: MediaTabConfig, tab: PublishableDossierTab): UploadEntryPoint {
  const entry = topographicEntryPoint();
  if (!(media.entryPointScope?.offer ?? []).includes(entry.id)) {
    throw new Error(`Tab «${tab}» does not offer upload entry point «${entry.id}»`);
  }
  return entry;
}

export function useOwnerPropertyDossierFiles(dossier: FormDossier): OwnerPropertyDossierFiles {
  const [upload, setUpload] = React.useState<DossierUploadState>({ state: 'idle' });

  /**
   * ⚠️ **ΧΩΡΙΣ `useMemo`, ΕΠΙΤΗΔΕΣ.** Ο τίτλος αλλάζει σε κάθε πληκτρολόγηση, άρα αυτό ξαναχτίζεται συνεχώς — και
   * **δεν πειράζει**: το `useEntityFiles` περνά και τα δύο από τους σταθεροποιητές που φτιάχτηκαν γι' αυτόν ακριβώς
   * τον λόγο ({@link internFileScopes} · `useStableFileCustody`), οπότε **ίδιο περιεχόμενο ⇒ ίδιο αντικείμενο**.
   * Ένα δικό μας `useMemo` θα ήταν **δεύτερος** σταθεροποιητής, με δική του λίστα εξαρτήσεων να ξεχαστεί.
   */
  const { files } = useEntityFiles({
    entityType: ENTITY_TYPES.PROPERTY_DOSSIER,
    entityId: dossier.id,
    custody: { userId: dossier.userId },
    scopes: publishableReadScopes(dossier),
    realtime: true,
  });

  /** 🔴 Η γέννηση **και** το τρέχον πρόσωπο του φακέλου (getter, ποτέ snapshot) — από το ΕΝΑ σημείο. */
  const birth = usePropertyDossierBirth(dossier);

  /**
   * 🔑 **Το `entityLabel` κάθε αρχείου = το όνομα του ΦΑΚΕΛΟΥ** (ADR-866 §2.11.8 Α6 · Ε-Φ1.3β-2), ζωντανά από τον
   * διακομιστή — όχι ο τίτλος της φόρμας εκείνης της στιγμής, που έγραφε μισοπληκτρολογημένα ονόματα στα αρχεία.
   * Πριν γεννηθεί ο φάκελος, το όνομα της γέννησης (ο ίδιος ο φάκελος θα το πάρει).
   */
  // Μόνο για φάκελο που ΥΠΑΡΧΕΙ (επεξεργασία): ανάγνωση ανύπαρκτου = άρνηση κανόνα και νεκρός ακροατής. Στη δημιουργία
  // το όνομα της φόρμας ΕΙΝΑΙ αυτό που θα πάρει ο φάκελος στην αποθήκευση (ακολουθεί τον τίτλο).
  const live = useMyPropertyDossier(dossier.existsOnServer ? dossier.id : '', dossier.userId);
  const liveLabelRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    liveLabelRef.current = live.state === 'found' ? live.item.label : null;
  }, [live]);

  const uploadFiles = React.useCallback(
    async (chosen: readonly File[], tab: PublishableDossierTab, drawing?: ListingDrawingKind): Promise<void> => {
      // ⚠️ **Σειριακά, όχι `Promise.all`**: η κατάσταση ανεβάσματος είναι **μία** και δείχνει ένα όνομα αρχείου —
      //    ίδιο ιδίωμα με το `OwnerPropertyMediaField`, ώστε ο άνθρωπος να μη βλέπει ονόματα να πηδάνε.
      for (const file of chosen) {
        setUpload({ state: 'uploading', fileName: file.name });
        try {
          const custodyScope = { userId: birth.current().userId } as const;
          // 🔑 **Ο ΕΝΑΣ κριτής «επιτρέπεται να ανεβάσεις εδώ;» για κάτοχο-άνθρωπο** (§5.2 σημείο 7) — ποτέ ο
          //    εταιρικός `validateUploadAuth`: ο ιδιώτης **δεν έχει** claim εταιρείας και δεν αποκτά.
          await validateCustodyUploadAuth(custodyScope);
          if (!(await birth.ensure())) throw new Error('DOSSIER_BIRTH_FAILED');

          const current = birth.current();
          const scope = tabUploadScope(current, tab, drawing);
          await uploadEntityFile(
            {
              custody: custodyScope,
              entityType: ENTITY_TYPES.PROPERTY_DOSSIER,
              entityId: current.id,
              entityLabel: liveLabelRef.current ?? current.label,
              domain: scope.domain,
              category: scope.category,
              purpose: scope.purpose,
              createdBy: current.userId,
            },
            file,
          );
          setUpload({ state: 'idle' });
        } catch (cause) {
          logger.warn('Το αρχείο δεν ανέβηκε στον φάκελο', {
            dossierId: birth.current().id,
            tab,
            error: cause instanceof Error ? cause.message : String(cause),
          });
          // ⚠️ **Σταματά στο πρώτο σφάλμα**: αν λείπει ο φάκελος ή το δικαίωμα, τα επόμενα αρχεία θα αποτύχουν
          //    **όλα** με το ίδιο αίτιο — και η οθόνη θα έδειχνε το τελευταίο όνομα αντί για το πρώτο πρόβλημα.
          setUpload({ state: 'failed', fileName: file.name });
          return;
        }
      }
    },
    [birth],
  );

  return { files, upload, uploadFiles };
}
