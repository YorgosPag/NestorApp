/**
 * @fileoverview **Εισαγωγή ΠΕΑ στον φάκελο του ιδιώτη** (ADR-777 §8.94.11 · §8.96) — `POST { fileId, current, areaSqm }`
 * → πρόταση για το μπλοκ της φόρμας αγγελίας.
 * @related services/energy-certificate/energy-certificate-import.service.ts ·
 *   server/energy-certificate/energy-certificate-import-http.ts (η αδελφή του γραφείου μοιράζεται το HTTP) ·
 *   hooks/energy-certificate/useEnergyCertificateImportPorts.ts (η θύρα της φόρμας)
 * @module app/api/property-dossiers/[dossierId]/energy-certificate-import/route
 *
 * 🔑 **Ο ΠΟΡΟΣ ΕΙΝΑΙ Ο ΦΑΚΕΛΟΣ, ΟΧΙ Η ΑΓΓΕΛΙΑ**: το ΠΕΑ ζει στον φάκελο του ακινήτου (`property_dossier`,
 *   `files_personal`, ADR-866), που υπάρχει **πριν** την αγγελία (γεννιέται με το πρώτο ανέβασμα). Άρα η «Συμπλήρωση από
 *   ΠΕΑ» δουλεύει **και κατά τη δημιουργία** — εκεί που ο νόμος τη ζητά (ν. 4122/2013 άρθ. 12 §4: κλάση σε κάθε αγγελία).
 *   Μία διαδρομή για δημιουργία **και** επεξεργασία: ένα συμβόλαιο, καμία απόκλιση.
 * 🔑 **Το «τρέχον» είναι το ΠΕΑ ΤΗΣ ΦΟΡΜΑΣ** (`current`, `areaSqm` στο σώμα): η φόρμα αποθηκεύει με «Αποθήκευση», άρα η
 *   πρόταση συγκρίνεται με ό,τι **βλέπει** ο άνθρωπος — όχι με το αποθηκευμένο, που ίσως άλλαξε ήδη στην οθόνη. Είναι
 *   **συμβουλή**, όχι εγγραφή: η εφαρμογή περνά από τον ΕΝΑ γραφέα (`judgeOwnerEnergy`), που ξαναδιαβάζει το αρχείο.
 * 🔒 **Ο κάτοχος = ο καλών, ποτέ από το σώμα**: η εμβέλεια (`personalDossierPeaFileScope`) δέχεται μόνο αρχείο **του
 *   ίδιου** (`userId === uid`) **σε αυτόν** τον φάκελο. Ξένος ή ανύπαρκτος φάκελος ⇒ κανένα αρχείο του δεν είναι δικό
 *   του ⇒ ίδια άρνηση με «λάθος αρχείο» — τίποτα δεν επιβεβαιώνει ότι υπάρχει.
 */

import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { withPersonalOrOrgAuth, type ApiActor } from '@/lib/auth/personal-scope-middleware';
import { utcDateOf } from '@/lib/date-local';
import { storedEnergyCertificateSchema } from '@/lib/energy-certificate/energy-certificate';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { withSensitiveRateLimit } from '@/lib/middleware/with-rate-limit';
import { propertyDossierIdFrom } from '@/lib/property-dossier/property-dossier-request-schema';
import { personalDossierPeaFileScope } from '@/server/energy-certificate/energy-certificate-file-scope';
import {
  peaImportFileBodySchema,
  respondToEnergyCertificateImport,
  type EnergyCertificateImportBody,
} from '@/server/energy-certificate/energy-certificate-import-http';
import { proposeEnergyCertificateImport } from '@/services/energy-certificate/energy-certificate-import.service';
import { extractPdfText } from '@/services/pdf/pdf-rasterize.service';

import { dossierNotFound, type PropertyDossierResponse } from '../../_shared/respond';

type RouteContext = { params: Promise<{ dossierId: string }> };

type Body = EnergyCertificateImportBody | PropertyDossierResponse;

/** Το σώμα: το αρχείο + ό,τι ξέρει **μόνο** η φόρμα (το μπλοκ περνά από τον ΕΝΑΝ αναγνώστη, όπως στον server). */
const dossierPeaImportBodySchema = peaImportFileBodySchema
  .extend({
    current: storedEnergyCertificateSchema,
    areaSqm: z.number().finite().positive().nullable(),
  })
  .strict();

async function handler(request: NextRequest, actor: ApiActor, context?: RouteContext): Promise<NextResponse<Body>> {
  const dossierId = propertyDossierIdFrom((await context?.params)?.dossierId ?? '');
  if (dossierId === null) return dossierNotFound();

  return respondToEnergyCertificateImport(request, dossierId, dossierPeaImportBodySchema, ({ fileId, current, areaSqm }) =>
    proposeEnergyCertificateImport(
      getAdminFirestore(),
      fileId,
      {
        // Το ΕΝΑ δοχείο του ΠΕΑ — ίδιο με αυτό από το οποίο ο γραφέας διαβάζει τα γεγονότα (ADR-915 Φ3β-2).
        ...personalDossierPeaFileScope(actor.ctx.uid, dossierId),
        current,
        propertyArea: areaSqm,
        today: utcDateOf(Date.now()) ?? '',
        actorUid: actor.ctx.uid,
      },
      { readPdfText: extractPdfText },
    ),
  );
}

export const POST = withSensitiveRateLimit(withPersonalOrOrgAuth<Body, RouteContext>(handler));
