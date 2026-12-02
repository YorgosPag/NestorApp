import 'server-only';

/**
 * @fileoverview ADR-945 §8.4 Φ2β · Φ3α — **οι ανοιχτές απευθείας αναθέσεις** του ιδιώτη για **ένα** ακίνητο (στάδιο + σε
 *   ποιον η μπάλα + τα γεγονότα της ανάθεσης + ο επαγγελματίας όπως τον δήλωσε), για την ενότητα «Μόνιμες υποχρεώσεις»
 *   (GET `upkeep-declarations`).
 * @related issuance-assignments.server.ts (`readLedgerIssuance`, ο ΕΝΑΣ αναγνώστης του βιβλίου) ·
 *   owner-property-documents.server.ts + lib/document-validity/issuance-rows.ts (ο ΕΝΑΣ κανόνας ολοκλήρωσης) ·
 *   lib/document-validity/issuance-request-view-model.ts (`ownerBallOf`)
 * @module services/document-registry/owner-direct-issuance.server
 *
 * 🔑 Το στάδιο κρίνεται με τον ΙΔΙΟ πυρήνα με τον γραφέα (`visibleIssuanceStage(issuanceStateOf(…))`): ανάθεση που το
 *    νεότερο έγγραφο ολοκλήρωσε ≡ καμία. Η μπάλα με τον ΙΔΙΟ ολικό πίνακα του ιδιώτη (`ownerBallOf`).
 * 🔑 Το νεότερο έγγραφο: ο κλάδος **ιδιώτη** του `subjectLatestIssuedOn` (ίδιοι αναγνώστες, ίδιος κανόνας), διαβασμένος
 *    **μία** φορά για όλα τα είδη. Όχι το ίδιο το `subjectLatestIssuedOn`: θα έφερνε το μητρώο γραφείου και κύκλο
 *    εισαγωγών `upkeep-subject → … → document-registry.service → upkeep-subject`.
 * 🔑 «Δεν ξέρω» ≠ «καμία»: αποτυχία ανάγνωσης ⇒ `unknown`, ποτέ σιωπηλά κενή λίστα.
 * 🔑 Ο επαγγελματίας από τον ΕΝΑ αναγνώστη «οι επαγγελματίες μου» (`readOwnerProfessional`, ίδιος κάτοχος) — μία ανάγνωση
 *    ανά **ανοιχτή** ανάθεση. Χαλασμένο ή ξένο έγγραφο ⇒ `professional: null` (η οθόνη το λέει), ποτέ μαντεμένο όνομα.
 */

import type { Firestore } from 'firebase-admin/firestore';

import type { DocumentKind } from '@/config/document-validity/document-validity';
import { issuanceKeyOf, issuanceStateOf, visibleIssuanceStage, type IssuanceAssignmentRecord } from '@/lib/document-validity/issuance-assignment';
import type {
  OwnerDirectIssuanceReading,
  OwnerDirectIssuanceView,
  OwnerDirectProfessionalView,
} from '@/lib/document-validity/issuance-owner-direct-request';
import { professionalInviteeIdOf } from '@/lib/document-validity/issuance-professional';
import { ownerBallOf } from '@/lib/document-validity/issuance-request-view-model';
import { latestIssuedOnOfDocuments } from '@/lib/document-validity/issuance-rows';
import { createModuleLogger } from '@/lib/telemetry';
import type { CustodyScope } from '@/lib/workspace/custody-scope';
import { readOwnerProfessional } from '@/server/owner-professionals/owner-professionals.server';
import { readLedgerIssuance } from './issuance-assignments.server';
import { ownedDirectLedger } from './issuance-ledger';
import { readOwnerPropertyDocuments } from './owner-property-documents.server';
import type { RegistryProperty } from './registry-properties.server';

const logger = createModuleLogger('owner-direct-issuance');

interface DirectSubject {
  readonly property: RegistryProperty;
  readonly owner: CustodyScope;
}

/** Ο επαγγελματίας της ανάθεσης όπως τον δήλωσε ο ίδιος ο κάτοχος — `null` αν δεν είναι δικός του ή δεν διαβάζεται. */
async function professionalViewOf(db: Firestore, userId: string, record: IssuanceAssignmentRecord): Promise<OwnerDirectProfessionalView | null> {
  const inviteeId = professionalInviteeIdOf(record.professional);
  if (inviteeId === null) return null;
  const stored = await readOwnerProfessional(db, userId, inviteeId);
  return stored === null ? null : { name: stored.name, email: stored.email, phone: stored.phone };
}

async function readViews(db: Firestore, subject: DirectSubject, userId: string, kinds: readonly DocumentKind[]): Promise<OwnerDirectIssuanceView[]> {
  const ledger = ownedDirectLedger(userId);
  const [latest, records] = await Promise.all([
    readOwnerPropertyDocuments(db, subject).then(latestIssuedOnOfDocuments),
    Promise.all(kinds.map((kind) => readLedgerIssuance(db, ledger, subject.property.id, kind))),
  ]);
  const open = kinds.flatMap((kind, index) => {
    const record = records[index] ?? null;
    const latestIssuedOn = latest.get(issuanceKeyOf(subject.property.id, kind)) ?? null;
    const stage = visibleIssuanceStage(issuanceStateOf(record, latestIssuedOn));
    return stage === null || record === null ? [] : [{ documentKind: kind, stage, record }];
  });
  const professionals = await Promise.all(open.map(({ record }) => professionalViewOf(db, userId, record)));
  return open.map((view, index) => ({ ...view, ballInCourt: ownerBallOf(view.stage), professional: professionals[index] ?? null }));
}

/** Οι ανοιχτές απευθείας αναθέσεις για τα είδη της ενότητας — μόνο σε βιβλίο ιδιώτη (`none` αλλιώς). */
export async function readOwnerDirectIssuance(db: Firestore, subject: DirectSubject, kinds: readonly DocumentKind[]): Promise<OwnerDirectIssuanceReading> {
  const { userId } = subject.owner;
  if (userId === undefined) return { kind: 'none' };
  try {
    return { kind: 'known', items: await readViews(db, subject, userId, [...new Set(kinds)]) };
  } catch (error) {
    logger.warn('Οι απευθείας αναθέσεις του ακινήτου δεν διαβάστηκαν', {
      propertyId: subject.property.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return { kind: 'unknown' };
  }
}
