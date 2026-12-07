/**
 * Firestore Rules — συλλογή `files_personal` (ADR-866 §5.2 · Φ0 βήμα 2β)
 *
 * Σχήμα κανόνα (firestore.rules):
 *   - get/list:  `resource.data.userId == request.auth.uid`
 *   - create:    κάτοχος = αιτών · χωρίς `companyId` · χωρίς πεδίο θεματοφυλακής CDE · `pending`
 *   - update:    κάτοχος · αμετάβλητα `id/userId/createdBy/storagePath` · `pending→ready|failed` ή
 *                `ready→ready` · `cdeCustodyUnchanged()` (η ΚΑΘΟΛΙΚΗ φρουρά, κοινή με `files`)
 *   - delete:    κάτοχος
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΙ ΦΡΟΥΡΕΙ ΑΥΤΗ Η ΣΟΥΙΤΑ ΠΟΥ Ο ΠΙΝΑΚΑΣ PERSONAS **ΔΕΝ ΜΠΟΡΕΙ** (άγκυρα ADR-866 §7 Α3)
 * ────────────────────────────────────────────────────────────────────────────
 *
 *   **Π1. Ο ΠΟΛΙΤΗΣ ΧΩΡΙΣ ΕΤΑΙΡΕΙΑ** — κάθε persona κουβαλά claim `companyId`· ο ιδιοκτήτης για
 *   τον οποίο υπάρχει αυτό το διαμέρισμα δεν έχει. Ανεβάζει, διαβάζει, σβήνει τα δικά του.
 *   **Π2. Rules are not filters** — αφιλτράριστη λίστα ⇒ άρνηση ΚΑΙ για τον κάτοχο.
 *   **Π3. ΟΥΤΕ admin εταιρείας ΟΥΤΕ super admin** (Google Drive «Ο Δίσκος μου» · Figma Drafts).
 *   **Π4. Καμία «ψευδο-εταιρεία» και καμία θεματοφυλακή CDE από πελάτη** (ADR-787 Ε-3 §3):
 *   γέννηση με `companyId` ή `cdeState` ⇒ άρνηση· γραφή `supersededByFileId` ⇒ άρνηση.
 *   **Π6. ΜΕΤΑ τη διαδοχή του γραφέα (Admin SDK, εκτός κανόνων)**: ο κάτοχος **εξακολουθεί να
 *   διαβάζει** προκάτοχο και διάδοχο, και το ερώτημα προκατόχων της στοίβας περνά — ενώ ο δεσμός
 *   διαδοχής **δεν ξηλώνεται** από τον πελάτη (ADR-866 βήμα 2β.3β · Ε-Φ0-1).
 *   **Π7. Η μετονομασία ΜΟΝΟ μαζί με τη γραμμή δραστηριότητάς της** — ίδια ατομική δέσμη, `lastActivityId`
 *   σε ΝΕΑ γραμμή (ADR-866 §2.6.11 Ε-Φ0-4)· περνά από το `commitPairedActivity`, όπως στον πραγματικό γραφέα.
 *   🗑️ **Κάδος · επαναφορά: ΚΛΕΙΣΤΑ στον πελάτη** (ADR-920 §14.11 Ζ3b, `personalTrashUnchanged`) — ούτε μόνα ούτε
 *   ζευγαρωμένα. Είναι πράξη διακομιστή (`POST /api/files/trash?custody=personal`), που ξαναπροβάλλει την αγγελία
 *   ιδιοκτήτη του φακέλου· ο browser δεν μπορεί, και ό,τι πεταγόταν από εδώ έμενε δημόσιο.
 *   **Π8. Η ΠΡΟΕΛΕΥΣΗ ΠΑΡΑΔΟΣΗΣ** (ADR-916 Φ-Γ1): το `handoverOrigin` («Από την κατασκευάστρια») ο κάτοχος **ούτε**
 *   το γεννά **ούτε** το αλλάζει **ούτε** το αφαιρεί — αλλά το αντίγραφο που του παρέδωσε ο διακομιστής το **διαβάζει**,
 *   το σχολιάζει και το σβήνει: είναι **δικό** του (Δ2 · Δ8).
 *   **Π9. Η ΘΕΜΑΤΟΦΥΛΑΚΗ ΔΗΜΟΣΙΕΥΣΗΣ** (ADR-845 §7.17 Α4α · ADR-920 Β4.6): `classification` και
 *   `publicationIdentity` ο κάτοχος **ούτε** τα γεννά **ούτε** τα αλλάζει **ούτε** τα αφαιρεί — η γραμμή ιδιοκτήτη
 *   δημοσιεύει **από** τον φάκελο, άρα «δημόσιο από κούνια» θα ήταν δημοσίευση που δεν έκρινε κανείς.
 *
 * @since 2026-09-17 (ADR-866 Φ0 βήμα 2β)
 */

import { initEmulator, teardownEmulator, resetData } from '../_harness/emulator';
import { getContext } from '../_harness/auth-contexts';
import { assertCell, type AssertTarget } from '../_harness/assertions';
import { personalFilePayload, seedPersonalFile } from '../_harness/seed-helpers';
import {
  RESTORE_UPDATES,
  TRASH_UPDATES,
  commitPairedActivity,
  seedPersonalActivity,
} from '../_harness/personal-activity';
import { FIRESTORE_RULES_COVERAGE } from '../_registry/coverage-manifest';
import { PERSONA_CLAIMS } from '../_registry/personas';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { COLLECTIONS } from '@/config/firestore-collections';
import { FILE_CLASSIFICATIONS } from '@/config/domain-constants';
import { floorplanPublicationIdentityKey } from '@/lib/listings/floorplan-publication-identity';
import { FILE_COLLECTION } from '@/lib/files/file-custody';
import {
  buildFinalizeFileRecordUpdate,
  buildPendingFileRecordData,
} from '@/services/file-record/file-record-core';
import { SERVER_FILE_LABELS } from '@/services/upload/utils/file-display-labels.server';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';

const COLLECTION = 'files_personal';

export const COVERAGE = FIRESTORE_RULES_COVERAGE.find((c) => c.collection === 'files_personal')!;

/** Ο κάτοχος του σπαρμένου αρχείου — ίδια σύμβαση με το `entity-audit-trail-personal`. */
const OWNER_UID = PERSONA_CLAIMS.same_tenant_user.uid;
const DOC_ID = 'file-personal-1';

/** Άνθρωπος **χωρίς** claim εταιρείας — ο ιδιώτης ιδιοκτήτης (ADR-864 Ε-1). */
const CITIZEN_UID = 'citizen-without-company';

describe('files_personal.rules — το προσωπικό αρχείο το αγγίζει ΜΟΝΟ ο κάτοχος (ADR-866 §5.2)', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initEmulator();
  });

  afterAll(async () => {
    await teardownEmulator(env);
  });

  afterEach(async () => {
    await resetData(env);
  });

  for (const cell of COVERAGE.matrix) {
    describe(`${cell.persona} × ${cell.operation}`, () => {
      it(`should ${cell.outcome}${cell.reason ? ` (${cell.reason})` : ''}`, async () => {
        await seedPersonalFile(env, DOC_ID, OWNER_UID);

        const target: AssertTarget = {
          collection: COLLECTION,
          docId: DOC_ID,
          // ⚠️ ΟΧΙ `displayName`: η μετονομασία είναι δραστηριότητα και θέλει ζεύγος (Π7, ADR-866 §2.6.11).
          data: { description: 'Συμβόλαιο αγοράς' },
          createData: personalFilePayload(OWNER_UID, `${DOC_ID}-new`),
          // 🔑 Το φίλτρο ονομάζει το uid ΤΟΥ ΚΑΤΟΧΟΥ: «ξέρω ποιανού ζητάω» δεν αρκεί.
          listFilter: { field: 'userId', op: '==', value: OWNER_UID },
        };

        await assertCell(getContext(env, cell.persona), cell, target);
      });
    });
  }

  describe('🔴 Π1 — ο ΠΟΛΙΤΗΣ χωρίς εταιρεία', () => {
    it('ανεβάζει (pending), οριστικοποιεί, διαβάζει και σβήνει ΤΟ ΔΙΚΟ ΤΟΥ — τον κάδο τον ζητά από τον διακομιστή', async () => {
      const db = env.authenticatedContext(CITIZEN_UID, {}).firestore();
      const ref = db.collection(COLLECTION).doc('citizen-file');

      await assertSucceeds(ref.set(personalFilePayload(CITIZEN_UID, 'citizen-file')));
      await assertSucceeds(ref.update({ status: 'ready' }));
      await assertSucceeds(ref.get());
      const snap = await assertSucceeds(db.collection(COLLECTION).where('userId', '==', CITIZEN_UID).get());
      expect(snap.size).toBe(1);
      // 🗑️ ADR-920 §14.11 Ζ3b — ο κάδος ΔΕΝ γράφεται πια από πελάτη: ούτε ζευγαρωμένος, ούτε σκέτος (Π7).
      await assertFails(commitPairedActivity(db, {
        uid: CITIZEN_UID, fileId: 'citizen-file', action: 'delete', updates: TRASH_UPDATES,
      }));
      await assertFails(ref.update(TRASH_UPDATES));
      await assertSucceeds(ref.delete());
    });

    it('🔴 δεν γεννά αρχείο στο όνομα ΑΛΛΟΥ', async () => {
      const db = env.authenticatedContext(CITIZEN_UID, {}).firestore();
      await assertFails(db.collection(COLLECTION).doc('forged').set(personalFilePayload('another-citizen', 'forged')));
    });

    it('🔴 ξένος πολίτης δεν διαβάζει, δεν αλλάζει, δεν σβήνει', async () => {
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID);
      const ref = env.authenticatedContext('another-citizen', {}).firestore().collection(COLLECTION).doc(DOC_ID);
      await assertFails(ref.get());
      await assertFails(ref.update({ displayName: 'x' }));
      await assertFails(ref.delete());
    });

    it('🔴 ο κάτοχος δεν μεταβιβάζει το αρχείο αλλάζοντας `userId` ή `storagePath`', async () => {
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID);
      const ref = env.authenticatedContext(CITIZEN_UID, {}).firestore().collection(COLLECTION).doc(DOC_ID);
      await assertFails(ref.update({ userId: 'another-citizen' }));
      await assertFails(ref.update({ storagePath: 'people/another-citizen/x.pdf' }));
    });
  });

  describe('🔴 Π2 — rules are not filters', () => {
    it('αφιλτράριστη λίστα → deny ΚΑΙ για τον κάτοχο', async () => {
      await seedPersonalFile(env, DOC_ID, OWNER_UID);
      await assertFails(getContext(env, 'same_tenant_user').firestore().collection(COLLECTION).get());
    });

    it('🔑 το φιλτραρισμένο ερώτημα του κατόχου ΔΕΝ φέρνει αρχείο τρίτου', async () => {
      await seedPersonalFile(env, DOC_ID, OWNER_UID);
      await seedPersonalFile(env, 'file-of-someone-else', PERSONA_CLAIMS.cross_tenant_user.uid);
      const snap = await assertSucceeds(
        getContext(env, 'same_tenant_user').firestore().collection(COLLECTION).where('userId', '==', OWNER_UID).get(),
      );
      expect(snap.docs.map((d) => d.id)).toEqual([DOC_ID]);
    });
  });

  describe('🔴 Π3 — ΟΥΤΕ ο admin της εταιρείας ΟΥΤΕ ο super admin', () => {
    it('admin της ΙΔΙΑΣ εταιρείας με τον κάτοχο → deny', async () => {
      await seedPersonalFile(env, DOC_ID, OWNER_UID);
      await assertFails(getContext(env, 'same_tenant_admin').firestore().collection(COLLECTION).doc(DOC_ID).get());
    });

    it('super admin → deny σε get ΚΑΙ σε λίστα που ονομάζει τον κάτοχο', async () => {
      await seedPersonalFile(env, DOC_ID, OWNER_UID);
      const db = getContext(env, 'super_admin').firestore();
      await assertFails(db.collection(COLLECTION).doc(DOC_ID).get());
      await assertFails(db.collection(COLLECTION).where('userId', '==', OWNER_UID).get());
    });
  });

  describe('🔴 Π4 — καμία ψευδο-εταιρεία, καμία θεματοφυλακή CDE από πελάτη', () => {
    const citizen = () => env.authenticatedContext(CITIZEN_UID, {}).firestore();

    it('γέννηση με `companyId` → deny', async () => {
      await assertFails(
        citizen().collection(COLLECTION).doc('pseudo').set({ ...personalFilePayload(CITIZEN_UID, 'pseudo'), companyId: 'comp_x' }),
      );
    });

    it('γέννηση με `cdeState` ή `cdeReadReach` → deny', async () => {
      const base = personalFilePayload(CITIZEN_UID, 'cde');
      await assertFails(citizen().collection(COLLECTION).doc('cde-1').set({ ...base, cdeState: 'WIP' }));
      await assertFails(citizen().collection(COLLECTION).doc('cde-2').set({ ...base, cdeReadReach: 'tenant' }));
    });

    it('γέννηση απευθείας `ready` → deny', async () => {
      await assertFails(citizen().collection(COLLECTION).doc('ready').set(personalFilePayload(CITIZEN_UID, 'ready', 'ready')));
    });

    it('🔑 διαδοχή εκδόσεων ΜΟΝΟ από τον γραφέα: ο κάτοχος δεν γράφει `supersededByFileId`', async () => {
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID);
      const ref = citizen().collection(COLLECTION).doc(DOC_ID);
      await assertFails(ref.update({ supersededByFileId: 'file-personal-2' }));
      await assertFails(ref.update({ companyId: 'comp_x' }));
    });

    it('🔑 ό,τι σφράγισε ο γραφέας δεν αφαιρείται από τον πελάτη', async () => {
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, { supersededByFileId: 'file-personal-2', supersededAt: new Date() });
      const ref = citizen().collection(COLLECTION).doc(DOC_ID);
      // 📒 ADR-866 §2.6.11 — η μετονομασία είναι δραστηριότητα: ζευγαρωμένη (Π7).
      await assertSucceeds(commitPairedActivity(citizen(), {
        uid: CITIZEN_UID, fileId: DOC_ID, action: 'rename', updates: { displayName: 'παλιά έκδοση' },
      }));
      await assertFails(ref.update({ supersededAt: new Date() }));
    });

    // 🔒 ADR-864 §21 — ΙΔΙΑ λίστα δέσμευσης με το `match /files` (`holdCustodyKeys()`).
    it('🔑 ο κάτοχος δεν αυτο-δεσμεύει: γέννηση ή update με `hold` / `retentionUntil` → deny', async () => {
      await assertFails(citizen().collection(COLLECTION).doc('held').set({ ...personalFilePayload(CITIZEN_UID, 'held'), hold: 'legal' }));
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID);
      const ref = citizen().collection(COLLECTION).doc(DOC_ID);
      await assertFails(ref.update({ retentionUntil: '2999-01-01T00:00:00.000Z' }));
      // 🧷 ADR-916 Φ-Δ.7α — ούτε διατήρηση (ίδια λίστα `holdCustodyKeys()`).
      await assertFails(ref.update({ preservedFor: ['phdl_1'] }));
      await assertSucceeds(commitPairedActivity(citizen(), {
        uid: CITIZEN_UID, fileId: DOC_ID, action: 'rename', updates: { displayName: 'χωρίς δέσμευση' },
      }));
    });

    // 📐 ADR-899 §3.7 — ΙΔΙΑ λίστα μετρημένων πεδίων με το `match /files` (`measuredKeys()`).
    it('🔑 ο κάτοχος δεν γράφει διαστάσεις: γέννηση · οριστικοποίηση · αλλαγή μετρημένης → deny', async () => {
      const forged = { imageDimensions: { width: 9999, height: 1 } };
      await assertFails(citizen().collection(COLLECTION).doc('measured').set({ ...personalFilePayload(CITIZEN_UID, 'measured'), ...forged }));
      await seedPersonalFile(env, 'pending-measured', CITIZEN_UID, { status: 'pending' });
      await assertFails(citizen().collection(COLLECTION).doc('pending-measured').update({ status: 'ready', ...forged }));
      await assertSucceeds(citizen().collection(COLLECTION).doc('pending-measured').update({ status: 'ready' }));
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, { imageDimensions: { width: 3000, height: 4000 } });
      await assertFails(citizen().collection(COLLECTION).doc(DOC_ID).update(forged));
    });

    // 🖼️ ADR-922 — ΙΔΙΑ λίστα (`measuredKeys()`): ένα πλαστό `ready` θα έστελνε τη βιτρίνα σε PNG που δεν έφτιαξε κανείς.
    it('🔑 ο κάτοχος δεν γράφει την εικόνα δημοσίευσης DXF: γέννηση · οριστικοποίηση · αλλαγή → deny', async () => {
      const forged = { publishRaster: { status: 'ready', width: 3000, height: 2000, renderedAt: '2026-10-24T00:00:00.000Z' } };
      await assertFails(citizen().collection(COLLECTION).doc('raster').set({ ...personalFilePayload(CITIZEN_UID, 'raster'), ...forged }));
      await seedPersonalFile(env, 'pending-raster', CITIZEN_UID, { status: 'pending' });
      await assertFails(citizen().collection(COLLECTION).doc('pending-raster').update({ status: 'ready', ...forged }));
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, { publishRaster: { status: 'failed', failure: 'unreadable', failedAt: '2026-10-24T00:00:00.000Z' } });
      await assertFails(citizen().collection(COLLECTION).doc(DOC_ID).update(forged));
    });

    // 🎨 ADR-923 §5.10.3 — ΙΔΙΑ λίστα (`measuredKeys()`): χρώμα και αποδόσεις καταλόγου τα γράφει μόνο ο διακομιστής.
    it.each([
      ['imageColour', { model: 'cmyk', channels: 4, hasAlpha: false, bitsPerSample: 8, density: 300, profile: { name: 'Coated FOGRA39' } }],
      ['catalogRenditions', { status: 'ready', recipe: 1, renderedAt: '2026-10-26T00:00:00.000Z' }],
      // 🗺️ ADR-920 §14.11 Ζ3 — το επιβεβαιωμένο περίγραμμα το γράφει μόνο η πόρτα εδάφους (Admin SDK).
      ['plotOutline', { version: 1, ring: [{ x: 5e9, y: 0 }, { x: 5e9, y: 1e6 }, { x: 0, y: 1e6 }], showInListing: true }],
      // 🎯 ADR-957 §3.25 Β4 — το αυτόματο σημείο εστίασης το γράφει μόνο ο finalize trigger / η συμπλήρωση (Admin SDK).
      ['imageFocalPoint', { x: 0, y: 0 }],
      // 🎬 ADR-957 §3.9 Φ3 Β2 — τα γεγονότα βίντεο τα γράφει μόνο ο finalize trigger / η συμπλήρωση (Admin SDK).
      ['videoFacts', { codec: 'h264', durationSec: 12.5, width: 1080, height: 1920, fastStart: true }],
      // 🧬 ADR-899 §3.7.4 — το αποτύπωμα περιεχομένου το γράφει μόνο ο finalize trigger / η συμπλήρωση (Admin SDK).
      ['contentSha256', 'b'.repeat(64)],
    ] as const)('🔑 ο κάτοχος δεν γράφει `%s`: γέννηση · οριστικοποίηση · αλλαγή → deny', async (key, value) => {
      const forged = { [key]: value };
      await assertFails(citizen().collection(COLLECTION).doc(`born-${key}`).set({ ...personalFilePayload(CITIZEN_UID, `born-${key}`), ...forged }));
      await seedPersonalFile(env, `pending-${key}`, CITIZEN_UID, { status: 'pending' });
      await assertFails(citizen().collection(COLLECTION).doc(`pending-${key}`).update({ status: 'ready', ...forged }));
      await assertSucceeds(citizen().collection(COLLECTION).doc(`pending-${key}`).update({ status: 'ready' }));
    });

    // 📅 ADR-915 Φ3 — ΙΔΙΑ λίστα γεγονότων εγγράφου με το `match /files` (`documentFactsKeys()`).
    it('🔑 ο κάτοχος δεν «ανανεώνει» έγγραφο: γέννηση · οριστικοποίηση · αλλαγή γεγονότων → deny', async () => {
      const forged = { documentFacts: { kind: 'energy-certificate', issuedOn: '2099-01-01', printedValidUntil: null,
        source: { kind: 'attested', via: 'conveyance-review' }, recordedBy: CITIZEN_UID, recordedAt: '2026-10-14T00:00:00.000Z' } };
      await assertFails(citizen().collection(COLLECTION).doc('facts').set({ ...personalFilePayload(CITIZEN_UID, 'facts'), ...forged }));
      await seedPersonalFile(env, 'pending-facts', CITIZEN_UID, { status: 'pending' });
      await assertFails(citizen().collection(COLLECTION).doc('pending-facts').update({ status: 'ready', ...forged }));
      await assertSucceeds(citizen().collection(COLLECTION).doc('pending-facts').update({ status: 'ready' }));
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, { documentFacts: { ...forged.documentFacts, issuedOn: '2026-07-16' } });
      await assertFails(citizen().collection(COLLECTION).doc(DOC_ID).update(forged));
    });

    // ⚠️ Ο κάδος δεσμευμένου αρχείου (σιωπηλή δέσμευση Δ21.1) επιτρέπεται — αλλά τον κρίνει πλέον ο ΔΙΑΚΟΜΙΣΤΗΣ
    //    (`writePersonalFileTrashState` δεν ρωτά δέσμευση, ADR-920 §14.11 Ζ3b)· εδώ μένουν όσα ο πελάτης ΔΕΝ κάνει.
    it('🔑 Δ21.1 δεσμευμένο από τον διακομιστή: αποδέσμευση ✗ · οριστική διαγραφή ✗', async () => {
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, { hold: 'legal', holdPlacedBy: 'uid_legal_manager' });
      const ref = citizen().collection(COLLECTION).doc(DOC_ID);
      await assertFails(ref.update({ hold: 'none' }));
      await assertFails(ref.delete());
    });
  });

  // ==========================================================================
  // 🔴 Π5 — ΚΩΔΙΚΑΣ ΚΑΙ ΚΑΝΟΝΑΣ ΣΥΜΦΩΝΟΥΝ (ADR-866 §5.2 · βήμα 2β.2)
  // ==========================================================================
  // Τα Π1-Π4 στέλνουν το χειρόγραφο `personalFilePayload`. Εδώ το φορτίο βγαίνει από τον
  // ΠΡΑΓΜΑΤΙΚΟ builder και τη ΠΡΑΓΜΑΤΙΚΗ δήλωση διαμερίσματος (`FILE_COLLECTION`): αν ο κλάδος
  // ανθρώπου αποκτήσει ποτέ `companyId`/`cdeReadReach`, ή αν το διαμέρισμα αλλάξει όνομα, **αυτή**
  // η σουίτα κοκκινίζει — όχι η παραγωγή.
  describe('🔴 Π5 — το φορτίο του ΠΡΑΓΜΑΤΙΚΟΥ builder περνά τον κανόνα', () => {
    const personalCollection = COLLECTIONS[FILE_COLLECTION.personal];

    function birth(userId: string) {
      return buildPendingFileRecordData({
        labels: SERVER_FILE_LABELS,
        userId,
        createdBy: userId,
        entityType: 'property',
        entityId: 'prop-1',
        domain: 'legal',
        category: 'contracts',
        originalFilename: 'συμβόλαιο.pdf',
        contentType: 'application/pdf',
      });
    }

    it('γέννηση → οριστικοποίηση με τα σχήματα του κώδικα· κάδος/επαναφορά από πελάτη → deny (Ζ3b)', async () => {
      const { fileId, recordBase } = birth(CITIZEN_UID);
      const db = env.authenticatedContext(CITIZEN_UID, {}).firestore();
      const ref = db.collection(personalCollection).doc(fileId);

      await assertSucceeds(ref.set({ ...recordBase, createdAt: new Date() }));
      await assertSucceeds(ref.update({
        ...buildFinalizeFileRecordUpdate({ sizeBytes: 2048, downloadUrl: 'https://example.test/x.pdf' }),
        updatedAt: new Date(),
      }));
      // 🗑️ ADR-920 §14.11 Ζ3b — ΑΚΡΙΒΩΣ τα πεδία του γραφέα του διακομιστή, ζευγαρωμένα: ο πελάτης ΔΕΝ τα γράφει πια.
      await assertFails(commitPairedActivity(db, { uid: CITIZEN_UID, fileId, action: 'delete', updates: {
        lifecycleState: 'trashed', trashedAt: new Date(), trashedBy: CITIZEN_UID, purgeAt: new Date().toISOString(),
        isDeleted: true, deletedAt: new Date(), deletedBy: CITIZEN_UID, updatedAt: new Date(),
      } }));
      await assertFails(commitPairedActivity(db, { uid: CITIZEN_UID, fileId, action: 'restore', updates: {
        ...RESTORE_UPDATES, trashedBy: null, purgeAt: null,
        deletedAt: null, deletedBy: null, restoredAt: new Date(), restoredBy: CITIZEN_UID, updatedAt: new Date(),
      } }));
    });

    it('🔴 το ίδιο φορτίο στο ΕΤΑΙΡΙΚΟ διαμέρισμα → deny (κανένας κλάδος ανθρώπου στο `files`)', async () => {
      const { fileId, recordBase } = birth(CITIZEN_UID);
      const db = env.authenticatedContext(CITIZEN_UID, {}).firestore();
      await assertFails(db.collection(COLLECTIONS[FILE_COLLECTION.company]).doc(fileId).set({ ...recordBase, createdAt: new Date() }));
    });
  });

  // ==========================================================================
  // 🔴 Π6 — ΜΕΤΑ ΤΗ ΔΙΑΔΟΧΗ: Ο ΚΑΤΟΧΟΣ ΒΛΕΠΕΙ **ΚΑΙ ΤΙΣ ΔΥΟ** ΕΚΔΟΣΕΙΣ
  // ==========================================================================
  // ADR-866 βήμα 2β.3β · Ε-Φ0-1. Ο ΕΝΑΣ γραφέας τρέχει με **Admin SDK**, δηλαδή παρακάμπτει
  // τους κανόνες — άρα ό,τι γράφει είναι ακριβώς αυτό που πρέπει να **επαληθευτεί από τη μεριά
  // του πελάτη**. Η ερώτηση δεν είναι «γράφτηκε;» (το λέει η άγκυρα Α34) αλλά:
  //
  //   🔑 *«μετά την αρχειοθέτηση, ο άνθρωπος εξακολουθεί να ΔΙΑΒΑΖΕΙ την παλιά του έκδοση;»*
  //
  // 🔴 ΓΙΑΤΙ ΕΧΕΙ ΣΗΜΑΣΙΑ: στο εταιρικό διαμέρισμα η αρχειοθέτηση συνοδεύεται από `cdeState:
  // SUPERSEDED` και φράχτη ανάγνωσης. Αν το ίδιο συνέβαινε εδώ, ο κάτοχος θα **έχανε** το
  // ιστορικό του — ακριβώς το σφάλμα που το `versions-only` υπάρχει για να αποτρέψει (UK BIM
  // Part C §6.3 «Continuous Archiving»: το superseded **μένει αναγνώσιμο**).
  describe('🔴 Π6 — μετά τη διαδοχή του γραφέα, ο κάτοχος διαβάζει προκάτοχο ΚΑΙ διάδοχο', () => {
    const PREV = 'file-personal-prev';
    const NEXT = 'file-personal-next';

    /** Ό,τι γράφει ο γραφέας στον προκάτοχο — **μόνο** διαδοχή, κανένα `cde*`. */
    const SUCCESSION = {
      supersededByFileId: NEXT,
      supersededAt: new Date(),
      lifecycleState: 'archived',
      archivedAt: new Date(),
      archivedBy: CITIZEN_UID,
    } as const;

    beforeEach(async () => {
      await seedPersonalFile(env, PREV, CITIZEN_UID, { ...SUCCESSION });
      await seedPersonalFile(env, NEXT, CITIZEN_UID);
    });

    it('✅ διαβάζει **και τα δύο** έγγραφα, και η λίστα του τα φέρνει μαζί', async () => {
      const db = env.authenticatedContext(CITIZEN_UID, {}).firestore();

      await assertSucceeds(db.collection(COLLECTION).doc(PREV).get());
      await assertSucceeds(db.collection(COLLECTION).doc(NEXT).get());
      // Η στοίβα του διακομιστή ρωτά με **αυτό** το φίλτρο (`version-stack.predecessorQuery`):
      // αν ο κανόνας το απέρριπτε, ο κάτοχος δεν θα έβλεπε ΚΑΜΙΑ παλιά έκδοση.
      await assertSucceeds(
        db.collection(COLLECTION)
          .where('userId', '==', CITIZEN_UID)
          .where('supersededByFileId', '==', NEXT)
          .get(),
      );
    });

    it('🔴 ΞΕΝΟΣ δεν διαβάζει καμία από τις δύο', async () => {
      const stranger = env.authenticatedContext('some-other-citizen', {}).firestore();
      await assertFails(stranger.collection(COLLECTION).doc(PREV).get());
      await assertFails(stranger.collection(COLLECTION).doc(NEXT).get());
    });

    it('🔴 ό,τι σφράγισε ο γραφέας ΔΕΝ ξηλώνεται: ο κάτοχος δεν σπάει τον δεσμό διαδοχής', async () => {
      const ref = env.authenticatedContext(CITIZEN_UID, {}).firestore().collection(COLLECTION).doc(PREV);

      await assertFails(ref.update({ supersededByFileId: 'file-personal-other' }));
      await assertFails(ref.update({ supersededByFileId: null }));
      await assertFails(ref.update({ supersededAt: new Date() }));
      // ⚠️ Ό,τι **δεν** είναι θεματοφυλακή μένει δικό του: μετονομασία επιτρέπεται (ζευγαρωμένη, Π7).
      await assertSucceeds(commitPairedActivity(env.authenticatedContext(CITIZEN_UID, {}).firestore(), {
        uid: CITIZEN_UID, fileId: PREV, action: 'rename', updates: { displayName: 'έκδοση 1 (παλιά)' },
      }));
    });
  });

  // ==========================================================================
  // 🔴 Π8 — Η ΠΡΟΕΛΕΥΣΗ ΠΑΡΑΔΟΣΗΣ ΤΗ ΓΡΑΦΕΙ ΜΟΝΟ Ο ΔΙΑΚΟΜΙΣΤΗΣ (ADR-916 Φ-Γ1 · Π2)
  // ==========================================================================
  // Το σήμα «Από την κατασκευάστρια» είναι ο λόγος που ο αγοραστής ξεχωρίζει το επίσημο εγχειρίδιο από ένα δικό του
  // σκαναρισμένο χαρτί. Αν ο πελάτης μπορούσε να το γράψει, το σήμα δεν θα σήμαινε τίποτα.
  describe('🔴 Π8 — η προέλευση παράδοσης: ο κάτοχος τη ΔΙΑΒΑΖΕΙ, δεν τη ΓΡΑΦΕΙ', () => {
    const ORIGIN = {
      handoverId: 'phov_seed_0001', sourceFileId: 'file_company_0001', issuerCompanyId: 'comp_seed_0001',
      crc32c: 'AAAAAA==', size: 2048, revisionOfFileId: null,
    };
    const citizenDb = () => env.authenticatedContext(CITIZEN_UID, {}).firestore();

    it('⛔ γέννηση με προέλευση «από κούνια» ⇒ ΑΡΝΗΣΗ · ✅ χωρίς', async () => {
      await assertFails(citizenDb().collection(COLLECTION).doc('forged-origin').set({
        ...personalFilePayload(CITIZEN_UID, 'forged-origin'), handoverOrigin: ORIGIN,
      }));
      await assertSucceeds(citizenDb().collection(COLLECTION).doc('plain').set(personalFilePayload(CITIZEN_UID, 'plain')));
    });

    it('⛔ προσθήκη · αλλαγή · αφαίρεση της προέλευσης ⇒ ΑΡΝΗΣΗ — και στην οριστικοποίηση', async () => {
      await seedPersonalFile(env, 'mine', CITIZEN_UID);
      await assertFails(citizenDb().collection(COLLECTION).doc('mine').update({ handoverOrigin: ORIGIN }));
      await seedPersonalFile(env, 'pending-origin', CITIZEN_UID, { status: 'pending' });
      await assertFails(citizenDb().collection(COLLECTION).doc('pending-origin').update({ status: 'ready', handoverOrigin: ORIGIN }));
      await assertSucceeds(citizenDb().collection(COLLECTION).doc('pending-origin').update({ status: 'ready' }));
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, { handoverOrigin: ORIGIN });
      const ref = citizenDb().collection(COLLECTION).doc(DOC_ID);
      await assertFails(ref.update({ handoverOrigin: { ...ORIGIN, issuerCompanyId: 'comp_other' } }));
      await assertFails(ref.update({ handoverOrigin: null }));
    });

    // ADR-916 Φ-Γ2 Σ4 — το σημάδι του σφραγισμένου Πρωτοκόλλου: ίδιος φρουρός, ίδια απαγόρευση (πλαστό «επίσημο» PDF).
    it('⛔ το σημάδι Πρωτοκόλλου: γέννηση · προσθήκη · αφαίρεση ⇒ ΑΡΝΗΣΗ', async () => {
      const MARK = { protocolId: 'phpr_seed_0001', handoverId: 'phov_seed_0001', revision: 1 };
      await assertFails(citizenDb().collection(COLLECTION).doc('forged-mark').set({
        ...personalFilePayload(CITIZEN_UID, 'forged-mark'), handoverProtocolOf: MARK,
      }));
      await seedPersonalFile(env, 'mark-add', CITIZEN_UID);
      await assertFails(citizenDb().collection(COLLECTION).doc('mark-add').update({ handoverProtocolOf: MARK }));
      await seedPersonalFile(env, 'mark-held', CITIZEN_UID, { handoverProtocolOf: MARK });
      await assertFails(citizenDb().collection(COLLECTION).doc('mark-held').update({ handoverProtocolOf: null }));
      await assertSucceeds(citizenDb().collection(COLLECTION).doc('mark-held').update({ description: 'το πρωτόκολλο' }));
    });

    // ADR-916 Φ-Δ.6 (Ο14) — το record είναι ΜΟΝΟ το αντίτυπο της εταιρείας (`files`). Το αντίτυπο του αγοραστή κουβαλά το ίδιο
    // σημάδι αλλά είναι ΔΙΚΟ του: ο κανόνας του `files` δεν πρέπει να «διαρρεύσει» εδώ.
    it('✅ το αντίτυπο Πρωτοκόλλου του αγοραστή: το σβήνει ο ίδιος (το record είναι μόνο της εταιρείας)', async () => {
      const MARK = { protocolId: 'phpr_seed_0001', handoverId: 'phov_seed_0001', revision: 1 };
      await seedPersonalFile(env, 'mark-own-delete', CITIZEN_UID, { handoverProtocolOf: MARK });
      await assertSucceeds(citizenDb().collection(COLLECTION).doc('mark-own-delete').delete());
    });

    // ADR-916 §5.18 Φ-Δ.4 — η απόφαση παράδοσης του γραφείου: ζει στα αρχεία της εταιρείας, αλλά το κλειδί σημαίνει ένα
    // πράγμα παντού («το έγραψε ο γραφέας της απόφασης») — ίδιος φρουρός και στο προσωπικό διαμέρισμα.
    it('⛔ η απόφαση παράδοσης: γέννηση · προσθήκη · αφαίρεση ⇒ ΑΡΝΗΣΗ', async () => {
      const DECISION = { disposition: 'internal', reason: 'Κρατήθηκε από το γραφείο', decidedBy: 'u-office', decidedAt: '2026-10-23T10:00:00.000Z' };
      await assertFails(citizenDb().collection(COLLECTION).doc('forged-decision').set({
        ...personalFilePayload(CITIZEN_UID, 'forged-decision'), handoverDecision: DECISION,
      }));
      await seedPersonalFile(env, 'decision-add', CITIZEN_UID);
      await assertFails(citizenDb().collection(COLLECTION).doc('decision-add').update({ handoverDecision: DECISION }));
      await seedPersonalFile(env, 'decision-held', CITIZEN_UID, { handoverDecision: DECISION });
      await assertFails(citizenDb().collection(COLLECTION).doc('decision-held').update({ handoverDecision: null }));
      await assertSucceeds(citizenDb().collection(COLLECTION).doc('decision-held').update({ description: 'σημείωση' }));
    });

    it('✅ το παραδομένο αντίγραφο είναι ΔΙΚΟ του: το διαβάζει, το βρίσκει στη λίστα, γράφει σημείωση, το σβήνει', async () => {
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, { handoverOrigin: ORIGIN });
      const ref = citizenDb().collection(COLLECTION).doc(DOC_ID);
      await assertSucceeds(ref.get());
      await assertSucceeds(citizenDb().collection(COLLECTION).where('userId', '==', CITIZEN_UID).get());
      await assertSucceeds(ref.update({ description: 'το εγχειρίδιο του λέβητα' }));
      await assertSucceeds(ref.delete());
    });
  });

  // ==========================================================================
  // 🔴 Π9 — Η ΘΕΜΑΤΟΦΥΛΑΚΗ ΔΗΜΟΣΙΕΥΣΗΣ ΤΗ ΓΡΑΦΕΙ ΜΟΝΟ Ο ΔΙΑΚΟΜΙΣΤΗΣ (ADR-845 §7.17 Α4α · ADR-920 Β4.6)
  // ==========================================================================
  // Η αγγελία ιδιοκτήτη ΠΑΡΑΓΕΤΑΙ από τον φάκελο. Ο browser δεν έχει πώς να ξαναπροβάλει — άρα τα πεδία που
  // αποφασίζουν «φεύγει στο κοινό;» τα γράφει μόνο πράξη διακομιστή (Admin SDK), ίδια λίστα με το `match /files`.
  describe('🔴 Π9 — η θεματοφυλακή δημοσίευσης: ο κάτοχος τη ΔΙΑΒΑΖΕΙ, δεν τη ΓΡΑΦΕΙ', () => {
    const CUSTODY = {
      classification: FILE_CLASSIFICATIONS.PUBLIC,
      publicationIdentity: floorplanPublicationIdentityKey('lvl_seed_0001'),
    } as const;
    const citizenDb = () => env.authenticatedContext(CITIZEN_UID, {}).firestore();

    for (const [key, value] of Object.entries(CUSTODY)) {
      it(`⛔ \`${key}\`: γέννηση · προσθήκη · αλλαγή · αφαίρεση ⇒ ΑΡΝΗΣΗ — και στην οριστικοποίηση`, async () => {
        await assertFails(citizenDb().collection(COLLECTION).doc(`forged-${key}`).set({
          ...personalFilePayload(CITIZEN_UID, `forged-${key}`), [key]: value,
        }));
        await seedPersonalFile(env, 'add', CITIZEN_UID);
        await assertFails(citizenDb().collection(COLLECTION).doc('add').update({ [key]: value }));
        await seedPersonalFile(env, 'pending', CITIZEN_UID, { status: 'pending' });
        await assertFails(citizenDb().collection(COLLECTION).doc('pending').update({ status: 'ready', [key]: value }));
        await seedPersonalFile(env, 'held', CITIZEN_UID, { [key]: value });
        await assertFails(citizenDb().collection(COLLECTION).doc('held').update({ [key]: `${value}-other` }));
        await assertFails(citizenDb().collection(COLLECTION).doc('held').update({ [key]: null }));
      });
    }

    it('✅ χωρίς τα πεδία γεννιέται · με τα πεδία του διακομιστή: σημείωση, διαγραφή (ο κάδος είναι του διακομιστή, Ζ3b)', async () => {
      await assertSucceeds(citizenDb().collection(COLLECTION).doc('plain').set(personalFilePayload(CITIZEN_UID, 'plain')));
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID, CUSTODY);
      const db = citizenDb();
      await assertSucceeds(db.collection(COLLECTION).doc(DOC_ID).update({ description: 'τοπογραφικό οικοπέδου' }));
      await assertFails(commitPairedActivity(db, {
        uid: CITIZEN_UID, fileId: DOC_ID, action: 'delete', updates: TRASH_UPDATES,
      }));
      await assertSucceeds(db.collection(COLLECTION).doc(DOC_ID).delete());
    });
  });

  // ==========================================================================
  // 🔴 Π7 — Η ΜΕΤΟΝΟΜΑΣΙΑ ΜΟΝΟ ΜΑΖΙ ΜΕ ΤΗ ΓΡΑΜΜΗ ΤΗΣ (ADR-866 §2.6.11) · ΚΑΔΟΣ/ΕΠΑΝΑΦΟΡΑ ΚΑΘΟΛΟΥ (ADR-920 §14.11 Ζ3b)
  // ==========================================================================
  // Η πλευρά του ΑΡΧΕΙΟΥ στο ζευγάρωμα (η πλευρά της γραμμής: `file-audit-log-personal`). Στους
  // μεγάλους τη δραστηριότητα τη γράφει η υπηρεσία — ο χρήστης δεν την παραλείπει. Εδώ ο κανόνας
  // αρνείται την ΠΡΑΞΗ όταν λείπει η γραμμή της.
  describe('🔴 Π7 — η πράξη δεν γίνεται χωρίς τη γραμμή της', () => {
    beforeEach(async () => {
      await seedPersonalFile(env, DOC_ID, CITIZEN_UID);
    });

    const citizenDb = () => env.authenticatedContext(CITIZEN_UID, {}).firestore();
    const ref = () => citizenDb().collection(COLLECTION).doc(DOC_ID);

    it('κάδος ΧΩΡΙΣ γραμμή → deny — και με `lifecycleState` και με σκέτο `isDeleted`', async () => {
      await assertFails(ref().update({ ...TRASH_UPDATES }));
      await assertFails(ref().update({ isDeleted: true }));
    });

    // 🗑️ ADR-920 §14.11 Ζ3b — ΚΑΘΕ πεδίο του γραφέα κάδου/επαναφοράς, ΜΟΝΟ του: ούτε ένα δεν το γράφει ο πελάτης.
    //    (Η ισότητα της λίστας του κανόνα με τον γραφέα φυλάσσεται στην άγκυρα Α35.2.)
    for (const [key, value] of [
      ['lifecycleState', 'trashed'], ['isDeleted', true], ['trashedAt', new Date()], ['trashedBy', CITIZEN_UID],
      ['purgeAt', '2030-01-01T00:00:00.000Z'], ['deletedAt', new Date()], ['deletedBy', CITIZEN_UID],
      ['restoredAt', new Date()], ['restoredBy', CITIZEN_UID],
    ] as const) {
      it(`🔴 \`${key}\` από πελάτη → deny — ακόμη και ΖΕΥΓΑΡΩΜΕΝΟ με γραμμή`, async () => {
        await assertFails(ref().update({ [key]: value }));
        await assertFails(commitPairedActivity(citizenDb(), {
          uid: CITIZEN_UID, fileId: DOC_ID, action: 'rename', updates: { displayName: 'νέο', [key]: value },
        }));
      });
    }

    it('μετονομασία ΧΩΡΙΣ γραμμή → deny', async () => {
      await assertFails(ref().update({ displayName: 'άλλο όνομα' }));
    });

    it('🔑 δείκτης σε ΠΑΛΙΑ γραμμή (όχι της ίδιας δέσμης) → deny', async () => {
      await seedPersonalActivity(env, 'act-old', CITIZEN_UID, DOC_ID);
      await assertFails(ref().update({ displayName: 'άλλο όνομα', lastActivityId: 'act-old' }));
    });

    it('🔑 ο δείκτης δεν αλλάζει ΜΟΝΟΣ του — δείκτης χωρίς πράξη θα ήταν ψέμα', async () => {
      await assertFails(ref().update({ lastActivityId: 'act-anything' }));
    });

    it('✅ ζευγαρωμένα → allow· και ό,τι ΔΕΝ είναι δραστηριότητα (περιγραφή) μένει ελεύθερο', async () => {
      await assertSucceeds(commitPairedActivity(citizenDb(), {
        uid: CITIZEN_UID, fileId: DOC_ID, action: 'rename', updates: { displayName: 'νέο όνομα' },
      }));
      await assertSucceeds(ref().update({ description: 'σημείωση' }));
    });
  });
});
