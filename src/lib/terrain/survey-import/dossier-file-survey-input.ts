/**
 * @fileoverview **Αρχείο του φακέλου → είσοδος του αναγνώστη τοπογραφικού** (ADR-866 §2.15 Φ3 · ADR-920 §14.14).
 * @related hooks/listings/useTerrainSurveyImport (`SurveyFileInput`, `loadFile`) · lib/files/gzip-unwrapped-blob ·
 *   components/terrain/survey-import/terrain-source-request (από πού έρχεται το αίτημα)
 * @module lib/terrain/survey-import/dossier-file-survey-input
 *
 * 🔑 **Προσαρμογέας, όχι δεύτερη ροή**: η θέση «Ανάγλυφο» δέχεται ήδη `{ name, arrayBuffer }` — ένα αρχείο του φακέλου
 *   γίνεται ακριβώς αυτό. Από εκεί και πέρα ίδια ανάγνωση, ίδια προεπισκόπηση, ίδια δήλωση, ίδια πόρτα (`POST …/terrain`).
 * 🔑 **Τα bytes μόνο από τον φρουρούμενο proxy του κατόχου** (το `url` το δίνει ο αποστολέας από `guardedMediaSubject`),
 *   ποτέ από τη μόνιμη άδεια `downloadUrl`.
 * 🔑 **Αποτυχία λήψης = άρνηση με όνομα**: ένα `arrayBuffer` που πετά γίνεται `refused: 'unreadable'` στον αναγνώστη
 *   (`readInput`) — η οθόνη λέει τι συνέβη, δεν κολλά σε «διαβάζεται».
 */

import { unwrappedBlob } from '@/lib/files/gzip-unwrapped-blob';

/** Ό,τι ζητά ο αναγνώστης — δομικά ίδιο με το `SurveyFileInput` (`Pick<File, 'name' | 'arrayBuffer'>`). */
export interface DossierFileSurveyInput {
  readonly name: string;
  readonly arrayBuffer: () => Promise<ArrayBuffer>;
}

export function dossierFileSurveyInput(fileName: string, url: string): DossierFileSurveyInput {
  return {
    name: fileName,
    arrayBuffer: async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await unwrappedBlob(await response.blob())).arrayBuffer();
    },
  };
}
