/**
 * =============================================================================
 * ΚΑΘΑΡΙΣΜΟΣ — διπλά αντίγραφα ΠΚΑ σε φάκελο ακινήτου ⇒ ΚΑΔΟΣ (ADR-900 §3.8.3)
 * =============================================================================
 *
 * **Γιατί**: ως τις 2026-11-30 κάθε προσπάθεια επαλήθευσης ανέβαζε το ΠΚΑ με **νέα τυχαία** ταυτότητα, πριν κριθεί η
 * υποβολή ⇒ ίδια bytes, πολλά αρχεία (π.χ. 5 στο `pdos_f16d8eba…`). Πλέον η ταυτότητα βγαίνει από το περιεχόμενο
 * (`content-addressed-upload.ts`) και δεν γεννιούνται νέα. Αυτό το σενάριο μαζεύει τα **παλιά**.
 *
 * ┌─ ΣΥΜΒΟΛΑΙΟ ────────────────────────────────────────────────────────────────┐
 * │ 🔒 «Ίδιο» = ίδιο SHA-256 των BYTES — ποτέ το όνομα αρχείου.                 │
 * │ 🔒 Κρατά ΕΝΑ ανά ομάδα: το δεσμευμένο ως απόδειξη, αλλιώς το παλαιότερο.    │
 * │ 🔒 ΚΑΔΟΣ, όχι διαγραφή (30 μέρες, αναστρέψιμο) μέσω του ΕΝΟΣ γραφέα κάδου —  │
 * │    που αρνείται ήδη ό,τι είναι σε χρήση ως απόδειξη (`in-use-as-proof`).    │
 * │ 🔒 Τα bytes μόνο κατακερματίζονται· κανένα περιεχόμενο, κανένα όνομα αρχείου │
 * │    στο log (προσωπικά δεδομένα τρίτων).                                    │
 * │ ⛔ Τρέχει με --apply ΜΟΝΟ με ρητή εντολή Giorgio.                          │
 * └────────────────────────────────────────────────────────────────────────────┘
 *
 * USAGE:
 * ```bash
 * npm run cleanup:dossier-evidence-duplicates -- --dossier pdos_…            # ξηρό
 * npm run cleanup:dossier-evidence-duplicates -- --dossier pdos_… --apply    # κάδος
 * ```
 */

import type { DocumentSnapshot, Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { isLiveFileRecord } from '@/lib/files/container-file-verdict';
import { isPreserved } from '@/lib/files/file-hold';
import { downloadFileRecordBytes } from '@/server/files/download-file-record-bytes';
import { writePersonalFileTrashState } from '@/services/file-record/file-trash.service';
// Το ΙΔΙΟ όριο με την υποβολή: ό,τι είναι μεγαλύτερο δεν κρίνεται ποτέ ως ΠΚΑ, άρα μένει ανέγγιχτο.
import { PKA_MAX_BYTES } from '@/services/ownership/ownership-verification-inputs';

import { applyEnvLocal } from '../_shared/loadEnvLocal';

// ⚠️ Το `initAdminApp` διαβάζει το `.env.local` ΜΟΝΟ για την αρχικοποίηση· ο αναγνώστης bytes (`getAdminBucket`) ζητά
// το `FIREBASE_STORAGE_BUCKET` από το `process.env` — χωρίς αυτό το ξηρό τρέξιμο σκάει πριν κρίνει τίποτα (μετρημένο).
applyEnvLocal();

// eslint-disable-next-line @typescript-eslint/no-var-requires
const admin = require('firebase-admin');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { initAdminApp } = require('../_shared/firebaseAdminOps');

const ARGS = process.argv.slice(2);
const APPLY = ARGS.includes('--apply');
const DOSSIER_ID = ARGS[ARGS.indexOf('--dossier') + 1] ?? '';

/** Η θέση του ΠΚΑ στον φάκελο — η ίδια με `useOwnershipVerification` (`CADASTRE_SLOT`). */
const CADASTRE_PURPOSE = 'study-cadastre';

interface Candidate {
  readonly snapshot: DocumentSnapshot;
  readonly digest: string;
  readonly preserved: boolean;
  readonly createdAt: string;
}

function createdAtOf(data: Record<string, unknown>): string {
  const raw = data.createdAt as { toDate?: () => Date } | string | undefined;
  if (typeof raw === 'string') return raw;
  return raw?.toDate?.().toISOString() ?? '';
}

async function candidatesOf(db: AdminFirestore, dossierId: string, userId: string): Promise<Candidate[]> {
  const snapshot = await db
    .collection(COLLECTIONS.FILES_PERSONAL)
    .where('userId', '==', userId)
    .where('entityType', '==', ENTITY_TYPES.PROPERTY_DOSSIER)
    .where('entityId', '==', dossierId)
    .get();
  const out: Candidate[] = [];
  for (const doc of snapshot.docs) {
    const data = doc.data();
    if (data.purpose !== CADASTRE_PURPOSE || !isLiveFileRecord(data) || typeof data.storagePath !== 'string') continue;
    const read = await downloadFileRecordBytes(
      { fileId: doc.id, storagePath: data.storagePath, storagePlacement: data.storagePlacement },
      PKA_MAX_BYTES,
    );
    if (read.kind !== 'read') continue;
    out.push({ snapshot: doc, digest: read.digest, preserved: isPreserved(data), createdAt: createdAtOf(data) });
  }
  return out;
}

/** Ποιο κρατιέται: το δεσμευμένο ως απόδειξη, αλλιώς το παλαιότερο (η πρώτη φορά που το ανέβασε ο άνθρωπος). */
function keeperOf(group: readonly Candidate[]): Candidate {
  return [...group].sort((a, b) => Number(b.preserved) - Number(a.preserved) || a.createdAt.localeCompare(b.createdAt))[0];
}

async function main(): Promise<void> {
  if (!DOSSIER_ID.startsWith('pdos_')) {
    console.error('❌ Δώσε --dossier pdos_…');
    process.exit(1);
  }
  const { db, projectId } = initAdminApp(admin) as { db: AdminFirestore; projectId: string };
  console.log(`\n🧹 Διπλά ΠΚΑ στον φάκελο — ADR-900 §3.8.3`);
  console.log(`   έργο: ${projectId} · φάκελος: ${DOSSIER_ID} · τρόπος: ${APPLY ? '✍️  ΚΑΔΟΣ (--apply)' : '👁️  ΞΗΡΟ ΤΡΕΞΙΜΟ'}`);

  const dossier = (await db.collection(COLLECTIONS.PROPERTY_DOSSIERS).doc(DOSSIER_ID).get()).data();
  if (dossier === undefined || typeof dossier.userId !== 'string') {
    console.error('❌ Ο φάκελος δεν βρέθηκε');
    process.exit(1);
  }
  const userId: string = dossier.userId;

  const groups = new Map<string, Candidate[]>();
  for (const candidate of await candidatesOf(db, DOSSIER_ID, userId)) {
    groups.set(candidate.digest, [...(groups.get(candidate.digest) ?? []), candidate]);
  }

  let trashed = 0;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keeper = keeperOf(group);
    console.log(`   ομάδα ${group.length} ίδιων · κρατιέται ${keeper.snapshot.id}${keeper.preserved ? ' (δεσμευμένο)' : ''}`);
    for (const extra of group.filter((c) => c !== keeper)) {
      console.log(`     → κάδος ${extra.snapshot.id}`);
      if (!APPLY) continue;
      const outcome = await writePersonalFileTrashState({
        fileId: extra.snapshot.id,
        ref: extra.snapshot.ref,
        data: extra.snapshot.data() ?? {},
        action: 'trash',
        uid: userId,
      });
      console.log(`       ${outcome.kind === 'changed' ? '✅ στον κάδο' : `⏭️  ${JSON.stringify(outcome)}`}`);
      if (outcome.kind === 'changed') trashed += 1;
    }
  }
  console.log(`   ομάδες: ${groups.size} · στον κάδο: ${APPLY ? trashed : 0}`);
  if (!APPLY) console.log('\n   (χωρίς γραφή — το --apply τρέχει ΜΟΝΟ με εντολή Giorgio)');
  process.exit(0);
}

void main();
