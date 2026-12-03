/**
 * @fileoverview **Πού ζει το ΠΕΑ ενός ακινήτου** — το ΕΝΑ δοχείο για εισαγωγή (ADR-777 §8.96) και για ανάγνωση των
 * γεγονότων του (ADR-915 Φ3β-2).
 * @related `app/api/properties/[id]/energy-certificate-import/route.ts` ·
 *   `app/api/property-dossiers/[dossierId]/energy-certificate-import/route.ts` · `app/api/properties/[id]/route.ts` ·
 *   `services/owner-property/owner-property-energy-certificate.service.ts`
 * @module server/energy-certificate/energy-certificate-file-scope
 *
 * 🔑 **Ένα σημείο, τέσσερις καταναλωτές**: ζούσε inline στις δύο διαδρομές εισαγωγής· οι δύο γραφείς του μπλοκ
 * χρειάζονται **το ίδιο** δοχείο για να διαβάσουν τα γεγονότα του `sourceFileId`. Δύο αντίγραφα θα μπορούσαν να
 * αποκλίνουν σιωπηλά — η εισαγωγή να δέχεται αρχείο που η αξίωση δεν βλέπει (ή το αντίθετο).
 * 🔑 **PDF**: το `sourceFileId` το βάζει **μόνο** η εισαγωγή (`peaPatchOf`), που δέχεται μόνο PDF.
 */

import 'server-only';

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { ENTITY_TYPES } from '@/config/domain-constants';
import { COLLECTIONS } from '@/config/firestore-collections';
import { energyStudySlot } from '@/config/upload-entry-points/energy-certificate-slot';
import type { DocumentFacts } from '@/lib/document-validity/document-facts';
import type { EnergyCertificate } from '@/lib/energy-certificate/energy-certificate';
import { judgeContainerFile } from '@/lib/files/container-file-verdict';
import { custodyOf } from '@/lib/owner-property/listing-custody';
import { readContainerDocumentFacts, type ContainerFileScope } from '@/server/files/document-facts-read';
import { PDF_CONTENT_TYPE } from '@/server/files/download-file-record-bytes';
import type { OwnerProperty } from '@/types/owner-property';

export const PEA_CONTENT_TYPE = PDF_CONTENT_TYPE;

/**
 * Ακίνητο του γραφείου: τα «Έγγραφα» του ακινήτου. Ο κάτοχος = η εταιρεία της **συνεδρίας**, ακριβώς όπως ανεβάζει
 * η καρτέλα «Έγγραφα» (`usePropertyFilesTab` → `custody: { companyId }`)· την εμβέλεια την κρίνει ο φρουρός μισθωτή.
 */
export function companyPeaFileScope(companyId: string, propertyId: string): ContainerFileScope {
  return {
    fileCollection: COLLECTIONS.FILES,
    container: {
      owner: { kind: 'company', companyId },
      entityType: ENTITY_TYPES.PROPERTY,
      entityId: propertyId,
      contentType: PEA_CONTENT_TYPE,
    },
  };
}

/**
 * **Ο φάκελος ακινήτου ενός ανθρώπου** (`property_dossier`, `files_personal`, ADR-866) — το ΕΝΑ δοχείο ΠΕΑ του ιδιώτη,
 * για την εισαγωγή (`api/property-dossiers/[dossierId]/energy-certificate-import`) **και** για τον γραφέα της αγγελίας.
 *
 * 🔒 Ο κάτοχος είναι **πάντα** ο καλών (`uid`): ξένο `dossierId` δεν δίνει τίποτα, γιατί κανένα αρχείο του δεν είναι
 *   δικό του (`judgeContainerFile` κρίνει `userId`). `dossierId: null` ⇒ κανένα αρχείο δεν ανήκει πουθενά.
 */
export function personalDossierPeaFileScope(uid: string, dossierId: string | null): ContainerFileScope {
  return {
    fileCollection: COLLECTIONS.FILES_PERSONAL,
    container: {
      owner: { kind: 'personal', userId: uid },
      entityType: ENTITY_TYPES.PROPERTY_DOSSIER,
      entityId: dossierId,
      contentType: PEA_CONTENT_TYPE,
    },
  };
}

/**
 * Αγγελία ιδιώτη: ο **φάκελος** του ακινήτου ({@link personalDossierPeaFileScope}). Αγγελία χωρίς φάκελο ή σε χώρο
 * γραφείου ⇒ κανένα αρχείο δεν της ανήκει.
 */
export function ownerPeaFileScope(uid: string, property: OwnerProperty): ContainerFileScope {
  const personal = custodyOf(property).kind === 'personal';
  return personalDossierPeaFileScope(uid, personal ? (property.dossierId ?? null) : null);
}

/**
 * **Πού ζει η ΜΕΑ ενός ακινήτου του γραφείου** (ADR-777 §8.102): στα «Έγγραφα» του **έργου** του, ως αρχείο του τύπου
 * `study-energy-mea` — η μελέτη συντάσσεται για το κτήριο με την άδεια δόμησης, όχι για τη μονάδα. Ακίνητο χωρίς έργο
 * ⇒ `entityId: null` ⇒ κανένα αρχείο δεν του ανήκει. Ο τύπος κρίνεται από το `purpose` του καταλόγου (`energyStudySlot`),
 * όχι από MIME: η μελέτη δεν διαβάζεται, μόνο παραπέμπεται.
 */
export function companyMeaFileScope(companyId: string, projectId: string | null): ContainerFileScope {
  const purpose = energyStudySlot()?.purpose ?? null;
  return {
    fileCollection: COLLECTIONS.FILES,
    container: {
      owner: { kind: 'company', companyId },
      entityType: ENTITY_TYPES.PROJECT,
      entityId: purpose === null ? null : projectId,
      contentType: (data) => data.purpose === purpose,
    },
  };
}

/**
 * **Παραπέμπει η εκτίμηση σε αρχείο που της ανήκει;** Χωρίς παραπομπή ⇒ `true` (η εκτίμηση στέκει και μόνη της, όπως
 * δηλώνεται). Με παραπομπή ⇒ μόνο αν το αρχείο περνά τον **ίδιο** κριτή δοχείου με το ΠΕΑ (`judgeContainerFile`).
 * `scope === null` = δεν υπάρχει δοχείο ΜΕΑ για αυτόν τον κάτοχο (ιδιώτης) ⇒ κάθε παραπομπή απορρίπτεται.
 */
export async function projectionSourceAccepted(
  db: AdminFirestore,
  scope: ContainerFileScope | null,
  certificate: EnergyCertificate,
): Promise<boolean> {
  const fileId = certificate.projection?.sourceFileId ?? null;
  if (fileId === null) return true;
  if (scope === null) return false;
  const snap = await db.collection(scope.fileCollection).doc(fileId).get();
  const data = snap.exists ? (snap.data() ?? null) : null;
  return judgeContainerFile(fileId, data, scope.container).kind === 'accepted';
}

/** Τα γεγονότα του ΠΕΑ από το οποίο ήρθε το μπλοκ — `null` όταν το μπλοκ δεν δηλώνει πηγή (καμία ανάγνωση). */
export function peaSourceFacts(
  db: AdminFirestore,
  scope: ContainerFileScope,
  certificate: EnergyCertificate,
): Promise<DocumentFacts | null> {
  if (certificate.sourceFileId === null) return Promise.resolve(null);
  return readContainerDocumentFacts(db, scope, certificate.sourceFileId);
}
