/**
 * @jest-environment node
 *
 * @fileoverview 🏆 **ΑΓΚΥΡΕΣ Α36 (ADR-864 §19) · Α47-Α48 (ADR-864 §21)** — ένας κριτής δέσμευσης αρχείου, και κάθε
 * διαδρομή οριστικής διαγραφής τον ρωτά.
 *
 * 🔴 Περιστατικό Α36 (μετρημένο 2026-09-17): το `gdpr-delete` έγραφε `data.hold.type !== 'none'` ενώ το `hold` είναι
 * **string** ⇒ κάθε αρχείο με ρητό `hold: 'none'` κρινόταν «σε δέσμευση» και **δεν σβηνόταν ποτέ**.
 *
 * | Άγκυρα | Μετάλλαξη που πιάνει |
 * |---|---|
 * | Α36 `none`/απουσία ⇒ όχι · `legal` ⇒ ναι · μελλοντική διατήρηση ⇒ ναι | επαναφορά `.hold.type` |
 * | Α47 άκυρη διατήρηση ⇒ **δεσμεύεται** (fail-closed) | `new Date(x) > now` |
 * | Α47 κανένα αρχείο δεν ξαναγράφει τον έλεγχο τοπικά | inline `data.hold` / `raw.hold` |
 * | Α48 άρνηση bytes από την πλατφόρμα ⇒ η εγγραφή **δεν** γίνεται `purged` | «non-blocking» αποτυχία bytes |
 * | Α48 σιωπηλή δέσμευση: ο κάδος **δεν** ρωτά τη δέσμευση · η διαγραφή οντότητας **φυλά** τα δεσμευμένα | `throw` στον κάδο · cascade χωρίς φύλαξη |
 * | Α49 `holdCustodyKeys()` του `firestore.rules` === `FILE_HOLD_FIELDS` · φρουρά σε κάθε σκέλος, και στα δύο διαμερίσματα | κλειδί που λείπει · σκέλος χωρίς φρουρά · «άρνηση κάδου» |
 */

import { readFileSync } from 'fs';
import { join } from 'path';

const update = jest.fn(async () => undefined);
const set = jest.fn(async () => undefined);
/** Ο κάδος `legacy-default` — ό,τι έβλεπαν όλες οι άγκυρες πριν το ADR-895. */
let deletion: () => Promise<void> = async () => undefined;
/** Ο κάδος `eu-originals` — ξεχωριστός δράστης, ώστε οι άγκυρες Α895 να αποδείξουν ΠΟΙΟΣ κάδος χτυπήθηκε. */
let euDeletion: () => Promise<void> = async () => undefined;
/** Η εγγραφή που «διαβάζει» το `purgeFileRecord` — μεταβλητή ώστε οι άγκυρες Α895 να δηλώνουν `storagePlacement`. */
let recordData: Record<string, unknown> = { companyId: 'c' };

// ADR-895: `deleteStorageObjectForPurge` ρωτά πλέον το `fileRecordBucket` — legacy ⇒ `getAdminBucket()`, `eu-originals` ⇒ `getFilesEuBucket()`.
jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminBucket: () => ({ file: () => ({ delete: () => deletion() }) }),
  getFilesEuBucket: () => ({ file: () => ({ delete: () => euDeletion() }) }),
  // `get`: ADR-866 §2.6.11 — η εκκαθάριση διαβάζει ΠΡΩΤΑ την εγγραφή (κάτοχος βιβλίου · ύπαρξη πριν τα bytes).
  getAdminFirestore: () => ({
    collection: () => ({
      doc: () => ({ update, set, get: async () => ({ exists: true, data: () => recordData }) }),
    }),
  }),
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const { isFileHeld, purgeFileRecord } = require('../file-purge-helpers') as typeof import('../file-purge-helpers');
const judge = require('@/lib/files/file-hold') as typeof import('@/lib/files/file-hold');
const { rulesKeyListOf } = require('../../../../scripts/_shared/firestore-rules-parser.js') as {
  rulesKeyListOf: (rulesText: string, functionName: string) => string[];
};
/* eslint-enable @typescript-eslint/no-require-imports */

const source = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8');

describe('🏆 Α36 — ο κριτής δέσμευσης', () => {
  it('🔴 `hold: none` ή χωρίς hold ⇒ ΔΕΝ δεσμεύεται (το περιστατικό του gdpr-delete)', () => {
    expect(isFileHeld({ hold: 'none' })).toBe(false);
    expect(isFileHeld({})).toBe(false);
  });

  it('🔑 παρονομαστής: νομική δέσμευση ή μελλοντική διατήρηση ⇒ δεσμεύεται', () => {
    expect(isFileHeld({ hold: 'legal' })).toBe(true);
    expect(isFileHeld({ retentionUntil: '2999-01-01T00:00:00.000Z' })).toBe(true);
    expect(isFileHeld({ retentionUntil: '2000-01-01T00:00:00.000Z' })).toBe(false);
  });

  it.each([
    'src/server/files/gdpr-erasure.server.ts',
    // ADR-866 §2.6.9 Β4 — το `api/files/purge` έγινε προσαρμογέας του job: ο κριτής ζει ΕΚΕΙ.
    'src/lib/cron/jobs/file-purge.job.ts',
  ])('🔴 %s ρωτά τον ΕΝΑ κριτή — κανένας τοπικός έλεγχος `data.hold`', (file) => {
    expect(source(file)).toContain('isFileHeld(data)');
    expect(source(file)).not.toMatch(/data\.hold\b/);
  });
});

describe('🏆 Α47 — ο καθαρός κριτής (ADR-864 §21)', () => {
  const NOW = Date.parse('2026-09-17T12:00:00.000Z');

  it('🔴 διατήρηση που ΔΕΝ διαβάζεται ⇒ δεσμεύεται (fail-closed)', () => {
    expect(judge.isHoldActive({ retentionUntil: 'not-a-date' }, NOW)).toBe(true);
  });

  it('🔑 το είδος και η αιτιολογία από το σύρμα', () => {
    expect(judge.isPlaceableHoldType('legal')).toBe(true);
    expect(judge.isPlaceableHoldType('none')).toBe(false);
    expect(judge.holdReasonOf('  αγωγή  ')).toBe('αγωγή');
    expect(judge.holdReasonOf('   ')).toBeNull();
    expect(judge.holdReasonOf('x'.repeat(judge.HOLD_REASON_MAX_LENGTH + 1))).toBeNull();
  });

  it.each([
    'src/services/file-record-lifecycle.ts',
    'src/app/api/contacts/[contactId]/route.ts',
    'src/lib/firestore/deletion-guard.ts',
  ])('🔴 %s — κανένας τοπικός έλεγχος `.hold`', (file) => {
    expect(source(file)).not.toMatch(/(?:data|raw)\.hold\b/);
  });

  it('🔴 ο client γραφέας hold ΔΕΝ υπάρχει — γράφει μόνο ο διακομιστής', () => {
    expect(source('src/services/file-record-lifecycle.ts')).not.toMatch(/export async function (?:placeHold|releaseHold)/);
    expect(source('src/services/file-record.service.ts')).not.toMatch(/\b(?:placeHold|releaseHold)\b/);
  });
});

describe('🏆 Ζ70 — η ΔΙΑΤΗΡΗΣΗ της γενιάς-πηγής (ADR-916 Φ-Δ.7α · ADR-864 §21.11)', () => {
  it('🔴 μη κενό `preservedFor` ⇒ δεσμεύεται για ΚΑΘΕ οριστική διαγραφή — και πάνω από `hold: none`', () => {
    expect(judge.isPreserved({ preservedFor: ['phdl_1'] })).toBe(true);
    expect(isFileHeld({ hold: 'none', preservedFor: ['phdl_1'] })).toBe(true);
  });

  it('🔴 fail-closed: αλλοιωμένη τιμή ⇒ διατηρείται (σκέλος προς σκέλος με το `holdAllowsHardDelete()`)', () => {
    expect(judge.isPreserved({ preservedFor: 'phdl_1' })).toBe(true);
    expect(judge.isPreserved({ preservedFor: { phdl_1: true } })).toBe(true);
  });

  it('🔑 παρονομαστής: απουσία · `null` · κενός πίνακας ⇒ ΟΧΙ', () => {
    expect(judge.isPreserved({})).toBe(false);
    expect(judge.isPreserved({ preservedFor: null })).toBe(false);
    expect(isFileHeld({ preservedFor: [] })).toBe(false);
  });

  it('🔴 σιωπηλή: ο κριτής κάδου ΔΕΝ ρωτά τη διατήρηση (Vault · Purview — ο χρήστης βλέπει το αρχείο να φεύγει)', () => {
    expect(judge.fileTrashBlockOf({ preservedFor: ['phdl_1'], companyId: 'c' })).toBeNull();
  });

  it('🔴 ο κανόνας αρνείται τη διαγραφή εγγραφής υπό διατήρηση — κενός πίνακας ή απουσία μόνο', () => {
    const body = source('firestore.rules').split('function holdAllowsHardDelete() {')[1]?.split('\n    }')[0] ?? '';
    expect(body).toContain("resource.data.get('preservedFor', null) == null");
    expect(body).toContain("resource.data.get('preservedFor', null) == []");
  });
});

describe('🏆 Α49 — κώδικας και κανόνας φυλάνε τα ΙΔΙΑ κλειδιά (ADR-864 §21.7)', () => {
  const RULES = source('firestore.rules');
  const ruleKeys = rulesKeyListOf(RULES, 'holdCustodyKeys');
  /** Τα σώματα των δύο διαμερισμάτων αρχείων — ΜΕΧΡΙ το επόμενο καθολικό σχόλιο-ενότητα. */
  const blockOf = (matchLine: string): string => RULES.split(matchLine)[1]?.split('\n    // ====')[0] ?? '';

  it('🔴 `holdCustodyKeys()` του firestore.rules === `FILE_HOLD_FIELDS` (ούτε λιγότερα ούτε περισσότερα)', () => {
    expect(ruleKeys.length).toBeGreaterThan(0);
    expect([...ruleKeys].sort()).toEqual([...judge.FILE_HOLD_FIELDS].sort());
  });

  it.each([
    // ADR-845 §7.17 Α4β — οριστικοποίηση + σύνδεση. Ο κάδος/επαναφορά είναι πράξη διακομιστή.
    ['match /files/{fileId} {', 2],
    ['match /files_personal/{fileId} {', 1],
  ] as const)('🔴 %s — κάθε `allow update` φυλά τη δέσμευση · create γεννά χωρίς · delete ρωτά', (matchLine, updateLegs) => {
    const block = blockOf(matchLine);
    expect(block.match(/allow update:/g)).toHaveLength(updateLegs);
    expect(block.match(/&& holdCustodyUnchanged\(\)/g)).toHaveLength(updateLegs);
    expect(block).toMatch(/allow create:[\s\S]*?&& holdBornAbsent\(\)[\s\S]*?;/);
    // Χωρίς `;` αμέσως μετά: το ADR-281 (Στάδιο 3β) πρόσθεσε `&& parentPropertyIsLive(…)` πίσω του.
    // Η άγκυρα ρωτά «ρωτά η διαγραφή τη δέσμευση;», όχι «είναι η τελευταία ρήτρα;».
    expect(block).toMatch(/allow delete:[^;]*?&& holdAllowsHardDelete\(\)/);
  });

  it('🔴 Δ21.1 σιωπηλή δέσμευση: ΚΑΝΕΝΑ σκέλος update δεν ρωτά «είναι δεσμευμένο;»', () => {
    const updates = [blockOf('match /files/{fileId} {'), blockOf('match /files_personal/{fileId} {')]
      .flatMap((block) => block.split('allow ').filter((leg) => leg.startsWith('update:')));
    for (const leg of updates) expect(leg).not.toMatch(/holdAllowsHardDelete|\.hold\b|'hold'/);
  });
});

describe('🏆 Α48 — οριστική διαγραφή: ποτέ πάνω σε δεσμευμένα bytes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    deletion = async () => undefined;
    euDeletion = async () => undefined;
    recordData = { companyId: 'c' };
  });

  it('🔴 η πλατφόρμα αρνείται (hold) ⇒ ΚΑΜΙΑ εγγραφή `purged`, ΚΑΝΕΝΑ ίχνος διαγραφής', async () => {
    deletion = async () => { throw Object.assign(new Error('temporary hold'), { code: 403 }); };

    const result = await purgeFileRecord({ fileId: 'f1', storagePath: 'companies/c/files/f1.pdf', performedBy: 'system:purge', purgeReason: 'cron_trash' });

    expect(result).toEqual({ success: false, storageDeleted: false, error: 'storage-deletion-refused' });
    expect(update).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it('🔑 παρονομαστής: bytes που λείπουν ήδη (404) ⇒ η εγγραφή γίνεται `purged`', async () => {
    deletion = async () => { throw Object.assign(new Error('not found'), { code: 404 }); };

    const result = await purgeFileRecord({ fileId: 'f1', storagePath: 'p', performedBy: 'system:purge', purgeReason: 'cron_trash' });

    expect(result).toEqual({ success: true, storageDeleted: false });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ lifecycleState: 'purged' }));
  });

  it('🔴 σιωπηλή δέσμευση: ο κάδος ΔΕΝ αρνείται σε δέσμευση (Google Vault · Box)', () => {
    const trash = source('src/services/file-record-lifecycle.ts').split('export async function moveToTrash')[1]?.split('\nexport ')[0] ?? '';
    expect(trash).not.toMatch(/throw new Error\([^)]*hold/i);
  });

  it('🔴 η διαγραφή οντότητας φυλά τα δεσμευμένα αρχεία — κλειδωμένο στη ΣΥΛΛΟΓΗ', () => {
    expect(source('src/lib/firestore/deletion-guard.ts')).toMatch(/\[COLLECTIONS\.FILES\]:\s*\(data\)\s*=>\s*isFileHeld\(data\)/);
  });

  it.each([
    'src/app/api/files/purge/route.ts',
    'src/server/files/gdpr-erasure.server.ts',
  ])('🔴 %s — κανένα «non-blocking» σβήσιμο bytes δίπλα στον ΕΝΑ γραφέα', (file) => {
    expect(source(file)).not.toMatch(/\.file\([^)]*\)\.delete\(/);
  });
});

describe('🏆 ADR-895 — «τίμιο 404»: ο κάδος έρχεται ΑΠΟ την εγγραφή, ποτέ μαντεψιά', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    deletion = async () => undefined;
    euDeletion = async () => undefined;
    recordData = { companyId: 'c' };
  });

  it('🔴 εγγραφή `eu-originals` ⇒ διαγράφεται στον κάδο ΕΕ, ΠΟΤΕ στον κανονικό — και το 404 εκεί δεν σημαίνει τίποτα', async () => {
    recordData = { companyId: 'c', storagePlacement: 'eu-originals' };
    // Ο κανονικός κάδος θα απαντούσε «απόν» (404) — ΑΝ κάποιος τον ρωτούσε. Δεν πρέπει να τον ρωτήσει κανείς.
    deletion = async () => { throw Object.assign(new Error('not found — but wrong bucket'), { code: 404 }); };
    let euCalled = false;
    euDeletion = async () => { euCalled = true; };

    const result = await purgeFileRecord({ fileId: 'f1', custody: 'company', storagePath: 'p', performedBy: 'system:purge', purgeReason: 'cron_trash' });

    expect(euCalled).toBe(true);
    expect(result).toEqual({ success: true, storageDeleted: true });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ lifecycleState: 'purged' }));
  });

  it('🔴 άγνωστη `storagePlacement` ⇒ `refused` — ΠΟΤΕ ο κανονικός κάδος «για ασφάλεια», η εγγραφή ΔΕΝ γίνεται purged', async () => {
    recordData = { companyId: 'c', storagePlacement: 'mars-originals' };
    let legacyCalled = false;
    deletion = async () => { legacyCalled = true; };

    const result = await purgeFileRecord({ fileId: 'f1', custody: 'company', storagePath: 'p', performedBy: 'system:purge', purgeReason: 'cron_trash' });

    expect(legacyCalled).toBe(false);
    expect(result).toEqual({ success: false, storageDeleted: false, error: 'storage-deletion-refused' });
    expect(update).not.toHaveBeenCalled();
  });
});

describe('🏦 ADR-963 §4.10 — η βεβαίωση τράπεζας είναι ΟΡΑΤΗ απόδειξη (πρόθεμα `bacc_`)', () => {
  const ACCOUNT = 'bacc_test1';

  it('🔴 preservedFor [bacc_…] ⇒ visibleProofKindOf «bank-attestation» (μετάλλαξη: λείπει η γραμμή στο VISIBLE_PROOF_KINDS ⇒ σιωπηλή διατήρηση)', () => {
    expect(judge.visibleProofKindOf({ preservedFor: [ACCOUNT] })).toBe('bank-attestation');
  });

  it('🔴 ο κάδος αρνείται με λόγο «in-use-as-proof» — όχι σιωπηλά (και παραμένει διατηρημένο για κάθε οριστική διαγραφή)', () => {
    expect(judge.fileTrashBlockOf({ preservedFor: [ACCOUNT], companyId: 'c' })).toBe('in-use-as-proof');
    expect(isFileHeld({ preservedFor: [ACCOUNT] })).toBe(true);
    expect(isFileHeld({ hold: 'none', preservedFor: [ACCOUNT] })).toBe(true);
  });

  it('🔑 μαζί με άλλη (σιωπηλή) απόδειξη ⇒ πάλι «bank-attestation» (η σιωπηλή δεν επισκιάζει την ορατή)', () => {
    expect(judge.visibleProofKindOf({ preservedFor: ['phdl_1', ACCOUNT] })).toBe('bank-attestation');
    expect(judge.visibleProofKindOf({ preservedFor: [ACCOUNT, 'ownv_1'] })).toBe('bank-attestation');
  });

  it('🔑 η ΑΠΟΣΥΡΣΗ της απόδειξης (κενός πίνακας) ⇒ ο κάδος ξανανοίγει, καμία ορατή απόδειξη', () => {
    expect(judge.visibleProofKindOf({ preservedFor: [] })).toBeNull();
    expect(judge.fileTrashBlockOf({ preservedFor: [], companyId: 'c' })).toBeNull();
  });

  it('🔑 το record (μόνιμο) προηγείται της βεβαίωσης (παροδική) στον κριτή κάδου', () => {
    expect(judge.fileTrashBlockOf({ hold: 'record', preservedFor: [ACCOUNT], companyId: 'c' })).toBe('record');
  });

  it('ξένο πρόθεμα ή μη-string ⇒ ΟΧΙ bank-attestation (μετάλλαξη: includes(\'bacc\') αντί προθέματος id)', () => {
    expect(judge.visibleProofKindOf({ preservedFor: ['bank-account:bacc_x'] })).toBeNull();
    expect(judge.visibleProofKindOf({ preservedFor: ['xbacc_1', 7 as unknown as string] })).toBeNull();
  });

  it('φρουρός σύρματος: το είδος «bank-attestation» αναγνωρίζεται, το τυχαίο κείμενο όχι', () => {
    expect(judge.isVisibleProofKind('bank-attestation')).toBe(true);
    expect(judge.isVisibleProofKind('bank_account')).toBe(false);
  });
});
