#!/usr/bin/env tsx
/**
 * =============================================================================
 * ΜΕΤΑΒΑΣΗ — η κλίμακα των υποβάθρων ορόφου γίνεται κλίμακα του ΑΡΧΕΙΟΥ (ADR-340 §3.13 Β, Φάση 4)
 * =============================================================================
 *
 * **Γιατί**: από τη Φάση 3 η κλίμακα ενός σχεδίου διαβάζεται από το `FileRecord.measurementScale`. Τα υπόβαθρα που
 * βαθμονομήθηκαν **πριν** κρατούν την κλίμακα στο δικό τους έγγραφο (`calibration` / `scale`)· η συλλογή τη δείχνει
 * ακόμη ως εφεδρεία `legacy`. Αυτό το script τη μεταφέρει στο αρχείο, ώστε η Φάση 5 να σβήσει την εφεδρεία χωρίς απώλεια.
 *
 * ┌─ ΣΥΜΒΟΛΑΙΟ ────────────────────────────────────────────────────────────────┐
 * │ 🔒 Η απόφαση ΔΕΝ γράφεται εδώ: ο ΕΝΑΣ `planFileScaleMigration` (jest).     │
 * │ 🔒 Η γραφή περνά από τον ΕΝΑ γραφέα (`applyDrawingScale`): CAS στο        │
 * │    `revision`, γραμμή ιστορικού αρχείου, ίδια συναλλαγή με τα υπόβαθρα.    │
 * │ 🔒 Κανένα `transform` δεν αλλάζει: ελέγχεται πριν, και ξανά στο αποτέλεσμα. │
 * │ ⛔ Καμία μαντεψιά: διαφωνία ⇒ ΑΝΑΦΟΡΑ, ποτέ γραφή.                        │
 * │ 🔁 Ιδεμποτικό: δεύτερη εκτέλεση = 0 γραφές.                                │
 * │ ⛔ --apply ΜΟΝΟ με ρητή εντολή Giorgio.                                    │
 * └────────────────────────────────────────────────────────────────────────────┘
 *
 * USAGE (από το `C:\Nestor_Pagonis`, που έχει `.env.local`):
 * ```bash
 * npm run migrate:background-scale-to-file                # ξηρό: τι θα γραφτεί + τι δεν μεταφέρεται
 * npm run migrate:background-scale-to-file -- --verify    # exit 1 αν μένει κάτι προς γραφή
 * npm run migrate:background-scale-to-file -- --apply     # γραφή
 * ```
 *
 * @see src/server/files/background-scale-migration.ts · src/server/files/drawing-scale.server.ts
 */

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import type { BackgroundDoc, FileScaleMigrationPlan } from '@/server/files/background-scale-migration';

import { applyEnvLocal } from '../_shared/loadEnvLocal';

// ⚠️ ΠΡΙΝ από κάθε άλλη φόρτωση: τα ονόματα συλλογών και ο Admin SDK διαβάζουν `process.env` όταν φορτώνονται.
applyEnvLocal();

const ARGS = process.argv.slice(2);
const APPLY = ARGS.includes('--apply');
const VERIFY = ARGS.includes('--verify');

async function loadDeps() {
  const [collections, admin, planner, writer, bytes, pdf, scale] = await Promise.all([
    import('@/config/firestore-collections'),
    import('@/lib/firebaseAdmin'),
    import('@/server/files/background-scale-migration'),
    import('@/server/files/drawing-scale.server'),
    import('@/server/files/download-file-record-bytes'),
    import('@/services/floorplans/pdf-measure-facts.server'),
    import('@/lib/files/measurement-scale'),
  ]);
  return {
    COLLECTIONS: collections.COLLECTIONS,
    db: admin.getAdminFirestore() as AdminFirestore,
    planFileScaleMigration: planner.planFileScaleMigration,
    ACTOR: planner.BACKGROUND_SCALE_MIGRATION_ACTOR,
    applyDrawingScale: writer.applyDrawingScale,
    pageFactsOf: planner.pageFactsOf,
    downloadFileRecordBytes: bytes.downloadFileRecordBytes,
    readPdfMeasureFacts: pdf.readPdfMeasureFacts,
    measurableKindOf: scale.measurableKindOf,
  };
}

type Deps = Awaited<ReturnType<typeof loadDeps>>;

interface Tally {
  files: number;
  writes: number;
  agrees: number;
  keptFile: number;
  none: number;
  skipped: number;
  issues: number;
  failed: number;
}

/** Όλα τα υπόβαθρα, ομαδοποιημένα ανά αρχείο (κάθε μισθωτής — η μετάβαση είναι του συστήματος). */
async function backgroundsByFile(d: Deps): Promise<Map<string, BackgroundDoc[]>> {
  const snapshot = await d.db.collection(d.COLLECTIONS.FLOORPLAN_BACKGROUNDS).get();
  const byFile = new Map<string, BackgroundDoc[]>();
  for (const doc of snapshot.docs) {
    const fileId = doc.get('fileId');
    if (typeof fileId !== 'string' || fileId.length === 0) {
      console.log(`   ⚠️  υπόβαθρο ${doc.id}: χωρίς fileId — αγνοείται`);
      continue;
    }
    byFile.set(fileId, [...(byFile.get(fileId) ?? []), { id: doc.id, data: doc.data() }]);
  }
  console.log(`   υπόβαθρα: ${snapshot.size} · αρχεία: ${byFile.size}`);
  return byFile;
}

/** Ταβάνι για τα PDF που διαβάζονται εδώ — εφάπαξ εργασία συστήματος, όχι πόρτα του κοινού. */
const PDF_FACTS_MAX_BYTES = 64 * 1024 * 1024;

type FileData = FirebaseFirestore.DocumentData;

/** Το μέγεθος σελίδας από τα bytes — ΜΟΝΟ όταν είναι PDF και το manifest δεν το έχει. Αποτυχία ⇒ `null` (ανεπιβεβαίωτο). */
async function pdfFactsFromBytes(d: Deps, fileId: string, file: FileData | undefined) {
  if (file === undefined || typeof file.storagePath !== 'string') return null;
  const ext = typeof file.ext === 'string' ? file.ext : null;
  const contentType = typeof file.contentType === 'string' ? file.contentType : null;
  if (d.measurableKindOf({ ext, contentType }) !== 'pdf' || d.pageFactsOf(file, null) !== null) return null;
  try {
    const read = await d.downloadFileRecordBytes({ fileId, storagePath: file.storagePath, storagePlacement: file.storagePlacement }, PDF_FACTS_MAX_BYTES);
    if (read.kind === 'too-large') { console.log(`   ⚠️  ${fileId}: PDF πάνω από ${PDF_FACTS_MAX_BYTES} bytes — δεν διαβάστηκε`); return null; }
    return await d.readPdfMeasureFacts(new Uint8Array(read.bytes));
  } catch (error: unknown) {
    console.log(`   ⚠️  ${fileId}: ανάγνωση PDF απέτυχε — ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

async function planFor(d: Deps, fileId: string, backgrounds: readonly BackgroundDoc[]): Promise<FileScaleMigrationPlan> {
  const snap = await d.db.collection(d.COLLECTIONS.FILES).doc(fileId).get();
  const file = snap.exists ? snap.data() : undefined;
  return d.planFileScaleMigration(fileId, file, backgrounds, await pdfFactsFromBytes(d, fileId, file));
}

function report(plan: FileScaleMigrationPlan): void {
  const { fileId, decision } = plan;
  for (const issue of plan.issues) console.log(`   ⚠️  ${fileId} · υπόβαθρο ${issue.backgroundId}: ${issue.reason}`);
  if (decision.kind === 'write') {
    const { scale } = decision.command;
    console.log(`   ✍️  ${fileId}: ${decision.from.source} (υπόβαθρο ${decision.from.backgroundId}) → ${scale.space} · `
      + `${scale.metresPerSourceWidth.toFixed(4)} m/πλάτος · αναλογία ${scale.sourceAspect.toFixed(4)} · απόδειξη ${scale.evidence.kind}`);
  } else if (decision.kind === 'kept-file') {
    console.log(`   ⚖️  ${fileId}: το αρχείο έχει ήδη ${decision.file.metresPerSourceWidth.toFixed(4)} m/πλάτος — το υπόβαθρο `
      + `${decision.candidate.backgroundId} λέει ${decision.candidate.scale.metresPerSourceWidth.toFixed(4)} · ΚΡΑΤΙΕΤΑΙ του αρχείου`);
  } else if (decision.kind === 'skip') {
    console.log(`   ⛔ ${fileId}: ${decision.reason} — υπόβαθρα ${decision.backgroundIds.join(', ')}`);
  }
}

/** Γράφει μέσω του ΕΝΟΣ γραφέα και επαληθεύει: γραμμένο, καμία μετακίνηση, και η ίδια ερώτηση απαντά πλέον `agrees`. */
async function applyAndVerify(d: Deps, plan: FileScaleMigrationPlan, backgrounds: readonly BackgroundDoc[]): Promise<boolean> {
  if (plan.decision.kind !== 'write') return true;
  const outcome = await d.applyDrawingScale(d.db, { custody: 'company', fileId: plan.fileId, uid: d.ACTOR, command: plan.decision.command });
  if (outcome.kind !== 'written' || outcome.followed.backgrounds !== 0) {
    console.log(`   ❌ ${plan.fileId}: ${outcome.kind}${outcome.kind === 'written' ? ` — μετακινήθηκαν ${outcome.followed.backgrounds} υπόβαθρα` : ''}`);
    return false;
  }
  const after = await planFor(d, plan.fileId, backgrounds);
  if (after.decision.kind !== 'agrees') console.log(`   ❌ ${plan.fileId}: γράφτηκε αλλά ΔΕΝ ισορρόπησε (${after.decision.kind})`);
  return after.decision.kind === 'agrees';
}

const COUNTER: Readonly<Record<FileScaleMigrationPlan['decision']['kind'], keyof Tally>> = {
  write: 'writes', agrees: 'agrees', 'kept-file': 'keptFile', none: 'none', skip: 'skipped',
};

async function migrate(d: Deps, byFile: ReadonlyMap<string, BackgroundDoc[]>): Promise<Tally> {
  const tally: Tally = { files: byFile.size, writes: 0, agrees: 0, keptFile: 0, none: 0, skipped: 0, issues: 0, failed: 0 };
  for (const [fileId, backgrounds] of byFile) {
    const plan = await planFor(d, fileId, backgrounds);
    report(plan);
    tally[COUNTER[plan.decision.kind]] += 1;
    tally.issues += plan.issues.length;
    if (APPLY && !(await applyAndVerify(d, plan, backgrounds))) tally.failed += 1;
  }
  return tally;
}

async function main(): Promise<void> {
  const mode = APPLY ? '✍️  ΓΡΑΦΗ (--apply)' : VERIFY ? '🔎 ΕΛΕΓΧΟΣ ΑΠΟΚΛΙΣΗΣ (--verify)' : '👁️  ΞΗΡΟ ΤΡΕΞΙΜΟ';
  console.log(`\n📐 Κλίμακα υποβάθρου → κλίμακα αρχείου — ADR-340 §3.13 Β Φάση 4 · τρόπος: ${mode}`);
  const d = await loadDeps();
  const tally = await migrate(d, await backgroundsByFile(d));
  console.log(`\n   αρχεία ${tally.files} · προς γραφή ${tally.writes} · ήδη σύμφωνα ${tally.agrees} · κρατήθηκε του αρχείου `
    + `${tally.keptFile} · χωρίς κλίμακα ${tally.none} · δεν μεταφέρονται ${tally.skipped} · προειδοποιήσεις ${tally.issues}`
    + (APPLY ? ` · αποτυχίες ${tally.failed}` : ''));
  if (!APPLY) console.log('   (χωρίς γραφή — το --apply τρέχει ΜΟΝΟ με εντολή Giorgio)');
  process.exit(tally.failed > 0 || (VERIFY && tally.writes > 0) ? 1 : 0);
}

main().catch((error: unknown) => {
  console.error('\n❌ Η μετάβαση απέτυχε:', error instanceof Error ? error.message : error);
  process.exit(1);
});
