/**
 * @jest-environment node
 *
 * =============================================================================
 * 🔴 Η ΚΥΡΙΑ ΑΓΚΥΡΑ ΤΟΥ Β8 — **ΤΑ BYTES** (ADR-862 Φ0)
 * =============================================================================
 *
 * **Το ερώτημα**: *«Εκτελείται ο φρουρός ορατότητας **πριν** φύγει έστω ένα byte —
 * σε **κάθε** διαδρομή, και όχι επειδή κάποιος θυμήθηκε να τον καλέσει;»*
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🔑 ΤΙΠΟΤΑ ΔΕΝ ΕΙΝΑΙ MOCKED ΕΚΤΟΣ ΤΟΥ ΔΙΣΚΟΥ
 * ─────────────────────────────────────────────────────────────────────────────
 * Ο κριτής του Β5, ο καλών του Β7 και ο θεματοφύλακας του Β1 **εκτελούνται
 * αληθινά**. Πλαστό είναι **μόνο** ο δίσκος (`FakeFirestore`) και το bucket.
 *
 * ⚠️ Αν γινόταν mock ο φρουρός, η σουίτα θα απεδείκνυε ότι η αλυσίδα **καλεί** ό,τι
 * νομίζουμε — **όχι** ότι το «όχι» φτάνει πριν τα bytes. Είναι το μάθημα του Β6:
 * *η μέτρηση κλήσεων δεν είναι απόδειξη· η ανάγνωση είναι.*
 *
 * 🔴 **Η ΑΠΟΔΕΙΞΗ ΟΤΙ ΤΑ BYTES ΔΕΝ ΕΦΥΓΑΝ ΕΙΝΑΙ Ο ΜΕΤΡΗΤΗΣ `downloads`**: δεν
 * αρκεί να δούμε `refused` — πρέπει να δούμε ότι το bucket **δεν αγγίχθηκε καν**.
 * Ένας φρουρός που απαντά «όχι» **αφού** κατέβασε είναι ακριβώς η βλάβη που ο
 * κοινός βοηθός υπάρχει για να κάνει δομικά αδύνατη.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 📐 ΒΑΘΜΟΝΟΜΗΣΗ — ΖΩΝΤΑΝΗ ΒΑΣΗ, 2026-09-16
 * ─────────────────────────────────────────────────────────────────────────────
 * | μέτρηση | τιμή | τι σημαίνει εδώ |
 * |---|---|---|
 * | σύνολο `files` | **35** | ο παρονομαστής |
 * | `cdeState` = WIP·SHARED·PUBLISHED | **0·0·0** | καμία κατάσταση δεν είναι ζωντανή |
 * | αρχεία σε `pre-cde` | **35 / 35** | 🔴 **αν η ομάδα `Π` κοκκινίσει, η Φ0 έκρυψε ΟΛΗ την παραγωγή** |
 * | χωρίς `projectId` | **22 / 35** | δεν είναι δοχεία υπόθεσης — και πρέπει να κατεβαίνουν |
 *
 * @see app/api/files/_shared/owned-file-bytes — η αλυσίδα
 * @see lib/auth/container-visibility-guard — ο φρουρός ορατότητας
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';
import type { AuthContext } from '@/lib/auth';

// ⚠️ `let` και όχι `const`: το εργοστάσιο του `jest.mock` ανυψώνεται **πάνω** από
//    κάθε αρχικοποίηση, και οι συναρτήσεις διαβάζουν τη μεταβλητή σε **χρόνο κλήσης**.
let fake: FakeFirestore;
let adminAvailable = true;
/** 🔑 **Ο μετρητής που αποδεικνύει ότι τα bytes δεν έφυγαν.** */
let downloads: string[] = [];
/** ADR-895 — ο **δεύτερος** μετρητής: αποδεικνύει ότι μια `eu-originals` εγγραφή διαβάζεται
 * από τον ΔΙΚΟ της κάδο, ποτέ από τον κανονικό (και το αντίστροφο). */
let euDownloads: string[] = [];

jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminFirestore: (): AdminFirestore => fake as unknown as AdminFirestore,
  isFirebaseAdminAvailable: (): boolean => adminAvailable,
  getAdminBucket: () => ({
    name: 'bucket-under-test',
    file: (path: string) => ({
      download: async (): Promise<[Buffer]> => {
        downloads.push(path);
        return [Buffer.from('BYTES')];
      },
    }),
  }),
  getFilesEuBucket: () => ({
    name: 'files-eu-bucket-under-test',
    file: (path: string) => ({
      download: async (): Promise<[Buffer]> => {
        euDownloads.push(path);
        return [Buffer.from('EU-BYTES')];
      },
    }),
  }),
}));

import { loadOwnedFileBytes } from '../owned-file-bytes';

// =============================================================================
// ΤΟ ΕΛΑΧΙΣΤΟ ΣΥΜΠΑΝ
// =============================================================================

const COMPANY = 'comp_alpha';
const PROJECT = 'proj_tower';
const READER = 'uid_reader';
const AUTHOR = 'uid_author';
const OWN_TEAM = 'team_structural';
const OTHER_TEAM = 'team_architectural';
const FILE_ID = 'file_anchor';
const VIEW = 'dxf:files:view' as const;

/** Το **ελάχιστο έγκυρο** έγγραφο — ό,τι απαιτεί ο φρουρός σχήματος `isFileRecord`. */
const BASE_DOC: Record<string, unknown> = {
  id: FILE_ID,
  entityType: 'project',
  entityId: PROJECT,
  domain: 'construction',
  category: 'floorplans',
  storagePath: `companies/${COMPANY}/files/${FILE_ID}.pdf`,
  displayName: 'Κάτοψη Ισογείου',
  originalFilename: 'katopsi.pdf',
  ext: 'pdf',
  contentType: 'application/pdf',
  status: 'ready',
  createdBy: AUTHOR,
  companyId: COMPANY,
  revision: 3,
};

/** Ταυτότητα **ήδη επαληθευμένη**, με **ρητό** permission. */
const caller = (over: Partial<AuthContext> = {}): AuthContext => ({
  uid: READER,
  email: 'reader@example.test',
  companyId: COMPANY,
  globalRole: 'internal_user',
  mfaEnrolled: false,
  isAuthenticated: true,
  permissions: [VIEW],
  ...over,
});

function seedFile(fields: Record<string, unknown> = {}): void {
  fake.seed(COLLECTIONS.FILES, FILE_ID, { ...BASE_DOC, ...fields });
}

function seedMember(fields: Record<string, unknown> = {}): void {
  const path = [
    COLLECTIONS.COMPANIES,
    COMPANY,
    SUBCOLLECTIONS.COMPANY_PROJECTS,
    PROJECT,
    SUBCOLLECTIONS.PROJECT_MEMBERS,
  ].join('/');

  fake.seed(path, 'mbr_seeded', {
    uid: READER,
    companyId: COMPANY,
    projectId: PROJECT,
    roleId: 'engineer',
    effectivePermissions: [],
    addedBy: 'uid_admin',
    ...fields,
  });
}

const load = () =>
  loadOwnedFileBytes({
    fileId: FILE_ID,
    caller: { custody: 'company', ctx: caller() },
    action: 'download',
    capability: VIEW,
  });

beforeEach(() => {
  fake = new FakeFirestore();
  adminAvailable = true;
  downloads = [];
  euDownloads = [];
  jest.clearAllMocks();
});

// =============================================================================
// Κ0 — Ο ΠΑΡΟΝΟΜΑΣΤΗΣ
// =============================================================================

describe('Κ0 — η αλυσίδα εκτελείται πράγματι', () => {
  it('Κ0.1 — έγκυρο έγγραφο χωρίς έργο ⇒ bytes (αλλιώς κάθε άρνηση παρακάτω είναι κενή)', async () => {
    seedFile();

    const result = await load();

    expect(result.outcome).toBe('bytes');
    expect(downloads).toHaveLength(1);
  });
});

// =============================================================================
// Π — 🔴 Η ΠΑΡΑΓΩΓΗ: 35 ΑΠΟ 35 ΑΡΧΕΙΑ ΕΙΝΑΙ `pre-cde`
// =============================================================================

describe('Π — καμία υπάρχουσα λήψη δεν σπάει', () => {
  it('🔴 Π1 — `pre-cde` ΧΩΡΙΣ έργο ⇒ bytes (τα 22 από 35)', async () => {
    seedFile({ projectId: undefined });

    expect((await load()).outcome).toBe('bytes');
  });

  it('🔴 Π2 — `pre-cde` ΜΕ έργο, χωρίς έγγραφο μέλους ⇒ bytes («όπως σήμερα»)', async () => {
    // 🔑 Ο μη-μέλος μπροστά σε `pre-cde` παίρνει `visible-legacy-tenant`. Αν αυτό
    //    κοκκινίσει, η Φ0 έκρυψε αρχεία που σήμερα **φαίνονται**.
    seedFile({ projectId: PROJECT });

    expect((await load()).outcome).toBe('bytes');
  });

  it('Π3 — το όνομα παράγεται ΑΠΟ ΤΟ ΕΓΓΡΑΦΟ, ποτέ από το αίτημα', async () => {
    seedFile();

    const result = await load();

    if (result.outcome !== 'bytes') throw new Error('περίμενα bytes');
    expect(result.filename).toBe('Κάτοψη Ισογείου.pdf');
  });
});

// =============================================================================
// Ξ — 🔴 ΤΟ ΚΛΕΙΔΙ: ΞΕΝΟ WIP ⇒ ΚΑΝΕΝΑ BYTE
// =============================================================================

describe('Ξ — ο φρουρός ορατότητας κόβει ΠΡΙΝ τα bytes', () => {
  it('🔑 Ξ1 — ΞΕΝΟ WIP ⇒ refused, και το bucket ΔΕΝ ΑΓΓΙΧΤΗΚΕ ΚΑΝ', async () => {
    // 🔴 **Η ΜΕΤΑΛΛΑΞΗ**: αφαίρεσε την κλήση `containerVisibilityRefusal` από τον
    //    βοηθό ⇒ αυτό κοκκινίζει **δύο φορές** (και στο `outcome` και στον μετρητή).
    //    Ο μετρητής είναι που πιάνει τη **σειρά**: φρουρός που απαντά «όχι» αφού
    //    κατέβασε, απαντά σωστά και έχει ήδη διαρρεύσει.
    seedMember({ taskTeamId: OWN_TEAM, cdeAudience: 'design' });
    seedFile({ projectId: PROJECT, cdeState: 'WIP', cdeTeamId: OTHER_TEAM });

    const result = await load();

    expect(result.outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('Ξ2 — ΔΙΚΟ του WIP ⇒ bytes (ο παρονομαστής του Ξ1)', async () => {
    // ⚠️ Χωρίς αυτό, το Ξ1 θα ήταν πράσινο ακόμη κι αν ο φρουρός αρνιόταν **τα πάντα**.
    seedMember({ taskTeamId: OWN_TEAM, cdeAudience: 'design' });
    seedFile({ projectId: PROJECT, cdeState: 'WIP', cdeTeamId: OWN_TEAM });

    expect((await load()).outcome).toBe('bytes');
  });

  it('Ξ3 — ΣΥΝΕΡΓΕΙΟ μπροστά σε SHARED ⇒ refused, κανένα byte', async () => {
    seedMember({ taskTeamId: OWN_TEAM, cdeAudience: 'crew' });
    seedFile({
      projectId: PROJECT,
      cdeState: 'SHARED',
      cdeTeamId: OWN_TEAM,
      cdeShare: { by: AUTHOR, at: '2026-09-16T10:00:00.000Z', revision: 3 },
    });

    expect((await load()).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('🔴 Ξ4 — ΧΕΙΡΟΓΡΑΦΟ `PUBLISHED` χωρίς σφραγίδα ⇒ refused (η δεύτερη αλήθεια δεν πληρώνει)', async () => {
    seedMember({ taskTeamId: OWN_TEAM, cdeAudience: 'design' });
    seedFile({ projectId: PROJECT, cdeState: 'PUBLISHED', cdeTeamId: OWN_TEAM });

    expect((await load()).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });
});

// =============================================================================
// Α — ΟΙ ΑΠΟΥΣΙΕΣ, ΞΕΧΩΡΙΣΤΑ
// =============================================================================

describe('Α — τρεις εκβάσεις, ποτέ δύο', () => {
  it('Α1 — ΞΕΝΟΣ μισθωτής ⇒ refused, κανένα byte', async () => {
    seedFile({ companyId: 'comp_foreign' });

    expect((await load()).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('Α2 — ΑΝΥΠΑΡΚΤΟ έγγραφο ⇒ refused', async () => {
    expect((await load()).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('🔑 Α3 — η ΑΥΘΕΝΤΙΑ δεν απάντησε ⇒ unavailable, ΠΟΤΕ refused (N.12)', async () => {
    // 🔴 *Άγνωστο ≠ κενό*: ισοπέδωση εδώ θα έλεγε στον μηχανικό «δεν συμμετέχεις»
    //    επειδή **έπεσε το δίκτυο**, και θα τον έστελνε να ζητήσει δικαιώματα που έχει.
    seedFile({ projectId: PROJECT, cdeState: 'WIP', cdeTeamId: OWN_TEAM });
    adminAvailable = false;

    expect((await load()).outcome).toBe('unavailable');
    expect(downloads).toEqual([]);
  });

  it('Α4 — ΔΙΑΓΡΑΜΜΕΝΟ ⇒ refused, κανένα byte', async () => {
    seedFile({ isDeleted: true });

    expect((await load()).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('Α5 — ΧΩΡΙΣ `storagePath` ⇒ refused, ποτέ ρίψη', async () => {
    seedFile({ storagePath: '' });

    expect((await load()).outcome).toBe('refused');
  });
});

// =============================================================================
// Ι — 🔑 ΤΟ ΠΡΟΣΩΠΙΚΟ ΔΙΑΜΕΡΙΣΜΑ (ADR-866 §2.6.9)
// =============================================================================

describe('Ι — προσωπικό αρχείο: κάτοχος εγγράφου ΚΑΙ κάτοχος ρίζας Storage', () => {
  const OWNER = 'uid_owner';
  const STRANGER = 'uid_stranger';
  const PERSONAL_PATH = `people/${OWNER}/entities/property/prop_1/domains/legal/categories/deeds/files/${FILE_ID}.pdf`;

  /** Το ελάχιστο προσωπικό έγγραφο — **κανένα** `companyId`, κανένα πεδίο CDE (2β.2). */
  function seedPersonalFile(fields: Record<string, unknown> = {}): void {
    const { companyId: _omitted, ...personal } = BASE_DOC;
    fake.seed(COLLECTIONS.FILES_PERSONAL, FILE_ID, {
      ...personal,
      userId: OWNER,
      createdBy: OWNER,
      storagePath: PERSONAL_PATH,
      ...fields,
    });
  }

  const loadAs = (uid: string) =>
    loadOwnedFileBytes({ fileId: FILE_ID, caller: { custody: 'personal', uid }, action: 'download', capability: VIEW });

  it('Ι0 — ο κάτοχος κατεβάζει το δικό του αρχείο (ο παρονομαστής των αρνήσεων)', async () => {
    seedPersonalFile();

    const result = await loadAs(OWNER);

    expect(result.outcome).toBe('bytes');
    expect(downloads).toEqual([PERSONAL_PATH]);
  });

  it('🔴 Ι1 — ΞΕΝΟΣ άνθρωπος ⇒ refused, και το bucket ΔΕΝ αγγίχτηκε', async () => {
    // ΜΕΤΑΛΛΑΞΗ: `owner.userId === query.uid` → `true` στον προσωπικό κριτή ⇒ κόκκινο.
    seedPersonalFile();

    expect((await loadAs(STRANGER)).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('🔴 Ι2 — έγγραφο ΔΙΚΟ μου που δείχνει σε ΞΕΝΗ ρίζα ⇒ refused (δεύτερο τεκμήριο)', async () => {
    // ΜΕΤΑΛΛΑΞΗ: αφαίρεσε τον έλεγχο `storagePathCustody` ⇒ σερβίρονται bytes άλλου ανθρώπου.
    seedPersonalFile({ storagePath: `people/${STRANGER}/entities/property/p/domains/d/categories/c/files/x.pdf` });

    expect((await loadAs(OWNER)).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('Ι3 — έγγραφο δικό μου που δείχνει σε ΕΤΑΙΡΙΚΗ ρίζα ⇒ refused', async () => {
    seedPersonalFile({ storagePath: `companies/${COMPANY}/files/${FILE_ID}.pdf` });

    expect((await loadAs(OWNER)).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('Ι4 — έγγραφο με ΔΥΟ κατόχους (companyId + userId) ⇒ κανενός ⇒ refused', async () => {
    seedPersonalFile({ companyId: COMPANY });

    expect((await loadAs(OWNER)).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('🔴 Ι5 — εταιρικός καλών (ακόμη και super_admin) ΔΕΝ βρίσκει προσωπικό αρχείο', async () => {
    // Το διαμέρισμα **δεν** μαντεύεται: εταιρικό αίτημα ψάχνει μόνο στο `files`.
    seedPersonalFile();

    const result = await loadOwnedFileBytes({
      fileId: FILE_ID,
      caller: { custody: 'company', ctx: caller({ globalRole: 'super_admin', uid: OWNER }) },
      action: 'download',
      capability: VIEW,
    });

    expect(result.outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });

  it('Ι6 — ΔΙΑΓΡΑΜΜΕΝΟ προσωπικό ⇒ refused (η κοινή ουρά ισχύει και εδώ)', async () => {
    seedPersonalFile({ isDeleted: true });

    expect((await loadAs(OWNER)).outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });
});

// =============================================================================
// Δ — 🔴 ΔΟΜΙΚΑ: ΚΑΘΕ ΔΙΑΔΡΟΜΗ BYTES ΠΕΡΝΑ ΑΠΟ ΤΗΝ **ΙΔΙΑ** ΑΛΥΣΙΔΑ
// =============================================================================

describe('Δ — καμία διαδρομή δεν γράφει δική της αλυσίδα', () => {
  /** Οι διαδρομές που σερβίρουν bytes **από `fileId`** — το κλειστό σύνολο του Β8. */
  const ID_ROUTES: readonly string[] = [
    'src/app/api/files/[fileId]/download/route.ts',
    'src/app/api/files/batch-download/route.ts',
    'src/app/api/download/route.ts',
  ];

  const codeOf = (path: string): string =>
    readFileSync(join(process.cwd(), path), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .filter(line => !line.trim().startsWith('//'))
      .join('\n');

  it('🔑 Δ1 — ΜΕΤΑΛΛΑΞΗ: αφαίρεσε τον βοηθό από ΜΙΑ διαδρομή ⇒ ΚΟΚΚΙΝΟ, ονομαστικά', () => {
    const missing = ID_ROUTES.filter(route => !codeOf(route).includes('loadOwnedFileBytes'));

    expect(missing).toEqual([]);
  });

  it('🔑 Δ2 — καμία διαδρομή bytes δεν κατεβάζει ΜΟΝΗ της από το bucket', () => {
    // 🔴 Η **σειρά** είναι ο κίνδυνος, όχι οι γραμμές: αντίγραφο που κατεβάζει και
    //    ρωτά «το βλέπω;» μετά **δουλεύει** — απλώς έχει ήδη διαβάσει ξένα bytes.
    //    Ένα `getAdminBucket().file(...).download()` σε αρχείο διαδρομής **που
    //    δέχεται fileId** είναι ακριβώς αυτό.
    const offenders = ID_ROUTES.filter(route =>
      /getAdminBucket\(\)\s*\.\s*file\s*\(/.test(codeOf(route)),
    );

    expect(offenders).toEqual([]);
  });
});

// =============================================================================
// Ρ — ADR-895 Α2: Ο ΚΑΔΟΣ ΑΠΟΦΑΣΙΖΕΤΑΙ ΑΠΟ ΤΗΝ ΕΓΓΡΑΦΗ, ΠΟΤΕ ΣΙΩΠΗΛΑ
// =============================================================================

describe('Ρ — η θέση της εγγραφής αποφασίζει τον κάδο', () => {
  it('Ρ1 — `storagePlacement: "eu-originals"` ⇒ τα bytes έρχονται ΑΠΟ ΤΟΝ ΚΑΔΟ ΕΕ, ποτέ τον κανονικό', async () => {
    seedFile({ storagePlacement: 'eu-originals' });

    const result = await load();

    expect(result.outcome).toBe('bytes');
    expect(euDownloads).toHaveLength(1);
    expect(downloads).toEqual([]);
  });

  it('Ρ2 — απόν `storagePlacement` ⇒ legacy ⇒ ο κανονικός κάδος, ποτέ ο κάδος ΕΕ (Φ0: καμία αλλαγή συμπεριφοράς)', async () => {
    seedFile();

    const result = await load();

    expect(result.outcome).toBe('bytes');
    expect(downloads).toHaveLength(1);
    expect(euDownloads).toEqual([]);
  });

  it('🔴 Ρ3 — ΑΓΝΩΣΤΗ θέση ⇒ πετά (fail-closed), ΠΟΤΕ σιωπηλός κανονικός κάδος', async () => {
    seedFile({ storagePlacement: 'some-future-placement' });

    await expect(load()).rejects.toThrow();
    expect(downloads).toEqual([]);
    expect(euDownloads).toEqual([]);
  });
});

// =============================================================================
// Β — 🏦 ΤΑ BYTES «ΜΟΝΟ ΔΙΑΚΟΜΙΣΤΗΣ» ΔΕΝ ΦΕΥΓΟΥΝ ΑΠΟ ΤΗ ΓΕΝΙΚΗ ΠΟΡΤΑ (ADR-963 §4.10)
// =============================================================================

describe('Β — βεβαίωση τράπεζας: η γενική πόρτα κατά `fileId` αρνείται, και το bucket ΔΕΝ αγγίζεται', () => {
  const ATTESTATION_PATH = `companies/${COMPANY}/entities/bank_account/bacc_1/domains/financial/categories/documents/files/${FILE_ID}.pdf`;
  const PROJECT_ATTESTATION_PATH = `companies/${COMPANY}/projects/${PROJECT}/entities/bank_account/bacc_1/files/${FILE_ID}.pdf`;

  it.each([['εταιρική', ATTESTATION_PATH], ['έργου', PROJECT_ATTESTATION_PATH]])(
    '🔴 Β1 — διαδρομή %s `bank_account` ⇒ refused ΚΑΙ κανένα byte (μετάλλαξη: αφαίρεση του κριτή server-only από τον εταιρικό κλάδο)',
    async (_label, storagePath) => {
      seedFile({ entityType: 'bank_account', entityId: 'bacc_1', purpose: 'bank-attestation', storagePath });

      const result = await load();

      expect(result.outcome).toBe('refused');
      expect(downloads).toEqual([]);
      expect(euDownloads).toEqual([]);
    },
  );

  it('Β2 — παρονομαστής: το ΙΔΙΟ έγγραφο με συνηθισμένη εταιρική διαδρομή ⇒ bytes (αλλιώς το Β1 κρύβει «αρνούμαι τα πάντα»)', async () => {
    seedFile({ entityType: 'bank_account', entityId: 'bacc_1', purpose: 'bank-attestation' });

    expect((await load()).outcome).toBe('bytes');
    expect(downloads).toHaveLength(1);
  });

  it('Β3 — ΑΛΛΟΣ τύπος οντότητας στο ίδιο σχήμα διαδρομής ⇒ bytes (η άρνηση δεν είναι «οτιδήποτε με entities/»)', async () => {
    seedFile({ storagePath: `companies/${COMPANY}/entities/contact/c_1/domains/x/categories/y/files/${FILE_ID}.pdf` });

    expect((await load()).outcome).toBe('bytes');
  });

  it('Β4 — η ΕΓΓΡΑΦΗ χωρίς storagePath δεν περνά ως «κανονική» διαδρομή (μετάλλαξη: `?? \'\'` ⇒ server-only αγνοείται)', async () => {
    seedFile({ storagePath: undefined });

    const result = await load();

    expect(result.outcome).toBe('refused');
    expect(downloads).toEqual([]);
  });
});
