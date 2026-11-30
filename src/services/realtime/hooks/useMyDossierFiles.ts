'use client';

/**
 * @fileoverview **Τα αρχεία ΟΛΩΝ των φακέλων μου** — μία ζωντανή ανάγνωση για όλη τη λίστα «Οι φάκελοί μου».
 * @related ADR-866 §2.13 · useOwnedDocuments.ts · useMyPropertyDossiers.ts · components/shared/files/hooks/useEntityFilesRealtime
 * @module services/realtime/hooks/useMyDossierFiles
 *
 * 🔑 **ΜΙΑ ανάγνωση, όχι μία ανά κάρτα.** Η λίστα δείχνει εξώφυλλο σε κάθε κάρτα· N κάρτες με δικό τους ακροατή θα
 * ήταν N συνδρομές για πληροφορία που βγαίνει από **ένα** ερώτημα (ίδιο δόγμα με τα στατιστικά της `OwnerPropertyCard`:
 * «N κάρτες δεν γίνονται ποτέ N κλήσεις»). Ο τέταρτος καταναλωτής της ίδιας μηχανής (`useOwnedList`), όχι νέα μηχανή.
 *
 * 🔑 **Το ερώτημα είναι του `useEntityFilesRealtime` ΧΩΡΙΣ το `entityId`**: ίδιοι όροι ισότητας (κάτοχος · είδος
 * οντότητας · `ready` · ζωντανό). Μόνο ισότητες ⇒ το Firestore το εξυπηρετεί με συγχώνευση δεικτών ενός πεδίου
 * (ADR-869 §5 · `docs/gates/3.15.md`), **κανένας** νέος σύνθετος δείκτης, κανένα deploy.
 *
 * ⚠️ **`where(FIELDS.USER_ID)` υποχρεωτικά** (CHECK 3.10 · 3.35) — και ο κανόνας `files_personal` δεν είναι φίλτρο:
 * χωρίς τον όρο το ερώτημα αποτυγχάνει **ολόκληρο**.
 *
 * ⚠️ **Τα αρχεία του κάδου δεν φτάνουν εδώ** (`activeOnlyConstraints`): ένα εξώφυλλο από σβησμένη φωτογραφία θα ήταν
 * εικόνα που ο άνθρωπος θεωρεί ότι δεν υπάρχει.
 */

import { collection, query, where } from 'firebase/firestore';

import { ENTITY_TYPES, FILE_STATUS } from '@/config/domain-constants';
import { COLLECTIONS } from '@/config/firestore-collections';
import { FIELDS } from '@/config/firestore-field-constants';
import { db } from '@/lib/firebase';
import { activeOnlyConstraints, toFileRecord } from '@/services/file-record-queries';
import type { FileRecord } from '@/types/file-record';

import { useOwnedList, type OwnedCollectionSpec, type OwnedListState } from './useOwnedDocuments';

/**
 * Το σύνορο ανάγνωσης — ο **ένας** κανονικοποιητής `FileRecord` (`toFileRecord`), με την ταυτότητα του εγγράφου να νικά.
 * `null` ⇒ «αυτό δεν είναι αρχείο» (η μηχανή το παραλείπει).
 */
function dossierFileFromDocument(raw: unknown, id: string): FileRecord | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  return toFileRecord({ ...raw, id });
}

/** Σταθερά επιπέδου module — οι αναφορές μπαίνουν σε εξαρτήσεις `useEffect` (βλ. `OwnedCollectionSpec`). */
const MY_DOSSIER_FILES: OwnedCollectionSpec<FileRecord> = {
  collectionName: COLLECTIONS.FILES_PERSONAL,
  buildQuery: (userId) =>
    query(
      collection(db, COLLECTIONS.FILES_PERSONAL),
      where(FIELDS.USER_ID, '==', userId),
      where(FIELDS.ENTITY_TYPE, '==', ENTITY_TYPES.PROPERTY_DOSSIER),
      where(FIELDS.STATUS, '==', FILE_STATUS.READY),
      ...activeOnlyConstraints(),
    ),
  label: 'τα αρχεία των φακέλων μου',
  fromDocument: dossierFileFromDocument,
};

/** **Τα έτοιμα, ζωντανά αρχεία όλων των φακέλων μου** — για ό,τι δείχνει η λίστα φακέλων (εξώφυλλο). */
export function useMyDossierFiles(userId: string | null): OwnedListState<FileRecord> {
  return useOwnedList<FileRecord>(MY_DOSSIER_FILES, userId);
}
