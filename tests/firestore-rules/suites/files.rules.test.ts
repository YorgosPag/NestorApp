/**
 * Firestore Rules — `files` collection
 *
 * Pattern: tenant_direct. Files are the most-hit storage-backed collection;
 * tests exercise full CRUD with companyId-gated list queries.
 *
 * Migrated from `tests/firestore-rules/pr-1a-files.test.ts` (2026-01-29).
 * See ADR-298 §3.3.
 *
 * @since 2026-04-11 (ADR-298 Phase A)
 */

import {
  initEmulator,
  teardownEmulator,
  resetData,
} from '../_harness/emulator';
import { getContext, withSeedContext } from '../_harness/auth-contexts';
import {
  assertCell,
  expectAllow,
  expectDeny,
  type AssertTarget,
} from '../_harness/assertions';
import { seedFile, seedProperty } from '../_harness/seed-helpers';
import { FIRESTORE_RULES_COVERAGE } from '../_registry/coverage-manifest';
import {
  PERSONA_CLAIMS,
  SAME_TENANT_COMPANY_ID,
  isAuthenticatedPersona,
} from '../_registry/personas';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { FILE_HOLD_FIELDS } from '@/lib/files/file-hold';
import { LISTING_FILE_PUBLICATION_FIELDS } from '@/lib/listings/listing-file-publication-fields';
import { ARCHIVED_STATUS, TRASHED_STATUS } from '@/lib/firestore/trashed-status';

export const COVERAGE = FIRESTORE_RULES_COVERAGE.find(
  (c) => c.collection === 'files',
)!;

/**
 * Derive a plausible `createdBy` for a fresh-create test. The files create
 * rule requires `request.resource.data.createdBy == request.auth.uid`, so
 * each persona's payload must reference its own synthetic uid.
 *
 * `anonymous` is never used for allow-create cells, but return a sentinel
 * for completeness so the helper is total.
 */
function createdByFor(persona: (typeof COVERAGE.matrix)[number]['persona']): string {
  if (!isAuthenticatedPersona(persona)) {
    return 'anonymous-cannot-create';
  }
  return PERSONA_CLAIMS[persona].uid;
}

/**
 * Τα δύο σκέλη `update` της `files` — κάθε ένα με ΔΙΚΟ του έγγραφο και το ελάχιστο φορτίο που
 * το περνά. ΜΙΑ λίστα για κάθε «πάγωμα» παρακάτω (δέσμευση · διαστάσεις · δημοσίευση): πρώτα οι
 * αρνήσεις (το έγγραφο μένει άθικτο), ΤΕΛΕΥΤΑΙΟ το allow του παρονομαστή — αν το σκέτο φορτίο δεν
 * περνούσε, κάθε `expectDeny` θα ήταν πράσινο για λάθος λόγο.
 *
 * ℹ️ Ήταν τέσσερα: ο κάδος και η επαναφορά αφαιρέθηκαν από τους κανόνες (ADR-845 §7.17 Α4β) —
 * είναι πράξη διακομιστή. Ότι ο πελάτης ΑΡΝΕΙΤΑΙ το μετρά το μπλοκ «trash is a server act».
 */
/**
 * Τα κλειδιά του `measuredKeys()` — ένα ζεύγος (αποθηκευμένη · πλαστή) τιμή ανά κλειδί. Νέο μετρημένο κλειδί στους κανόνες
 * χωρίς γραμμή εδώ = κανείς δεν απέδειξε ότι ο πελάτης δεν το γράφει.
 */
const MEASURED_FIELD_CASES = [
  { key: 'imageDimensions', stored: { width: 3000, height: 4000 }, forged: { width: 9999, height: 1 } },
  {
    key: 'publishRaster',
    stored: { status: 'failed', failure: 'unreadable', failedAt: '2026-10-24T00:00:00.000Z' },
    forged: { status: 'ready', width: 3000, height: 2000, renderedAt: '2026-10-24T00:00:00.000Z' },
  },
  {
    key: 'imageColour',
    stored: { model: 'rgb', channels: 3, hasAlpha: false, bitsPerSample: 8, density: 72, profile: null },
    forged: { model: 'cmyk', channels: 4, hasAlpha: false, bitsPerSample: 8, density: 300, profile: { name: 'Coated FOGRA39' } },
  },
  {
    key: 'catalogRenditions',
    stored: { status: 'failed', recipe: 1, failure: 'undecodable', failedAt: '2026-10-26T00:00:00.000Z' },
    forged: { status: 'ready', recipe: 1, renderedAt: '2026-10-26T00:00:00.000Z' },
  },
  {
    // ADR-920 §14.11 Ζ3 — το επιβεβαιωμένο περίγραμμα: ο πελάτης δεν «μετακινεί» το οικόπεδο χωρίς τον έλεγχο της πόρτας.
    key: 'plotOutline',
    stored: { version: 1, ring: [{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 0, y: 10_000 }], showInListing: false },
    forged: { version: 1, ring: [{ x: 5e9, y: 0 }, { x: 5e9, y: 1e6 }, { x: 0, y: 1e6 }], showInListing: true },
  },
  // ADR-922 §3.10 — η σφραγίδα συνταγής της μικρογραφίας: ο πελάτης δεν δηλώνει «τρέχουσα» μια μπαγιάτικη μικρογραφία.
  { key: 'thumbnailMethod', stored: 1, forged: 99 },
  // ADR-922 §3.12 — η σφραγίδα έκδοσης περιεχομένου: ο πελάτης δεν δηλώνει «αποδόθηκε από την τελευταία σκηνή».
  { key: 'thumbnailSourceRevision', stored: 3, forged: 9_999 },
  // ADR-922 §3.15 — το αποτύπωμα όψης: ο πελάτης δεν δηλώνει «αποδόθηκε με τις σημερινές ρυθμίσεις/πένες».
  { key: 'thumbnailViewDigest', stored: '0123456789abcdef', forged: 'fedcba9876543210' },
  // ADR-957 §3.25 Β4 — το αυτόματο σημείο εστίασης: ο πελάτης δεν «μετακινεί» την περικοπή κάθε χρήσης του asset.
  { key: 'imageFocalPoint', stored: { x: 0.3, y: 0.6 }, forged: { x: 0, y: 0 } },
  // ADR-957 §3.9 Φ3 Β2 — τα γεγονότα βίντεο: ο πελάτης δεν «μετατρέπει» ένα HEVC σε H.264 (ψευδής υπόδειξη συμβατότητας).
  {
    key: 'videoFacts',
    stored: { codec: 'hevc', durationSec: 12.5, width: 1080, height: 1920, fastStart: false },
    forged: { codec: 'h264', durationSec: 12.5, width: 1080, height: 1920, fastStart: true },
  },
  // ADR-899 §3.7.4 — το αποτύπωμα περιεχομένου: ο πελάτης δεν «κάνει» δύο διαφορετικά αρχεία ίδια (ψευδές «Ίδια με»).
  { key: 'contentSha256', stored: 'a'.repeat(64), forged: 'b'.repeat(64) },
] as const;

const UPDATE_LEGS = [
  { leg: 'σύνδεση', seed: {}, base: { linkedTo: ['property:prop_1'] } },
  { leg: 'οριστικοποίηση', seed: { status: 'pending' }, base: { status: 'ready' } },
] as const;

describe('files.rules — tenant_state_machine pattern', () => {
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
        const docId = 'file-same-tenant';
        // Seed uses a neutral `seed-system` creator so that no persona gets
        // ownership-leg access for free. Cross-tenant personas must fail the
        // rule on the company check, not on an accidentally-matching uid —
        // super admin still passes through `isSuperAdminOnly()`, and the
        // same-tenant admin passes through `isCompanyAdminOfCompany()`.
        const seedCreatedBy = 'seed-system';
        await seedFile(env, docId, {
          companyId: SAME_TENANT_COMPANY_ID,
          createdBy: seedCreatedBy,
        });

        const ctx = getContext(env, cell.persona);
        const target: AssertTarget = {
          collection: 'files',
          docId,
          // Update payload exercises the LINK leg (`linkedTo` on a ready,
          // non-deleted doc) — the only client update of a ready file since the
          // trash/restore legs left the rules (ADR-845 §7.17 Α4β). All immutable
          // fields are preserved verbatim from the seed.
          data: {
            id: docId,
            fileName: `seed-${docId}.pdf`,
            mimeType: 'application/pdf',
            size: 1024,
            status: 'ready',
            isDeleted: false,
            linkedTo: ['property:prop_1'],
            storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/${docId}`,
            createdBy: seedCreatedBy,
            companyId: SAME_TENANT_COMPANY_ID,
          },
          // Fresh-doc create payload — status MUST be 'pending', and
          // createdBy MUST match the acting persona's uid.
          createData: {
            fileName: 'created.pdf',
            mimeType: 'application/pdf',
            size: 2048,
            status: 'pending',
            isDeleted: false,
            storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/created.pdf`,
            createdBy: createdByFor(cell.persona),
            companyId: SAME_TENANT_COMPANY_ID,
            // ADR-862 Φ0 Β11 — ό,τι γράφει ο builder (`BIRTH_READ_REACH`).
            cdeReadReach: 'tenant',
          },
          // ADR-862 Φ0 Β11 — η λίστα όπως τη συνθέτει το `firestoreQueryService`: μισθωτής
          // ΚΑΙ φράχτης γραφείου. Η μήτρα ρωτά «ποιο πρόσωπο», όχι «ποιο φίλτρο» — το
          // φίλτρο το ρωτά το μπλοκ `cde read` παρακάτω.
          listFilter: [
            { field: 'companyId', op: '==', value: SAME_TENANT_COMPANY_ID },
            { field: 'cdeReadReach', op: '==', value: 'tenant' },
          ],
        };

        await assertCell(ctx, cell, target);
      });
    });
  }

  // --- ADR-862 Φ0 (Β4) — το πάγωμα της κατάστασης CDE ----------------------
  //
  // 🔑 ΓΙΑΤΙ ΕΞΩ ΑΠΟ ΤΗ ΜΗΤΡΑ: η μήτρα ρωτά «ποιο ΠΡΟΣΩΠΟ επιτρέπεται σε ποια
  // ΠΡΑΞΗ» — 7 πρόσωπα × 5 πράξεις = 35 κελιά, κλειστό σύνολο που φρουρεί η
  // CHECK 3.16 (Validation G). Το ερώτημα εδώ είναι άλλο: «ποιο ΠΕΔΙΟ
  // επιτρέπεται να αλλάξει», και η απάντηση είναι **ίδια για κάθε πρόσωπο**.
  // Έκφρασή του ως κελιά θα απαιτούσε όγδοη `Persona` και θα υποχρέωνε **κάθε**
  // μήτρα του μητρώου να τη δηλώσει. Πρότυπο: το `crossdoc` μπλοκ του
  // `attendance-events.rules.test.ts:119`. Η μήτρα μένει **αμετάβλητη**.
  //
  // 🔴 ΤΟ ΠΡΟΣΩΠΟ ΕΙΝΑΙ ΕΠΙΛΟΓΗ, ΟΧΙ ΤΥΧΑΙΟ: ο `same_tenant_admin` περνά **όλα**
  // τα άλλα σκέλη (companyId + ρόλος μέσω `isCompanyAdminOfCompany`). Άρα κάθε
  // `expectDeny` παρακάτω αποδίδεται **μόνο** στη ρήτρα του CDE. Με
  // `cross_tenant_*` τα ίδια tests θα ήταν πράσινα για **λάθος λόγο** — θα
  // μετρούσαν απομόνωση μισθωτή, που ήδη μετρά η μήτρα από πάνω.
  describe('cde freeze — η κατάσταση δεν γράφεται από πελάτη (ADR-862 Φ0)', () => {
    const ADMIN_UID = PERSONA_CLAIMS.same_tenant_admin.uid;

    /**
     * Το **ελάχιστο** φορτίο που περνά το σκέλος σύνδεσης. Κάθε
     * `expectDeny` παρακάτω προσθέτει σε ΑΥΤΟ ένα πεδίο CDE — ώστε η διαφορά
     * ανάμεσα στο allow και στο deny να είναι **ακριβώς** η ρήτρα που
     * δοκιμάζεται, και τίποτε άλλο. Χωρίς αυτή την πειθαρχία, ένα `expectDeny`
     * μπορεί να είναι πράσινο επειδή το φορτίο ήταν ούτως ή άλλως άκυρο.
     * (Ως την Α4β του ADR-845 §7.17 ήταν το `{ isDeleted: true }` του σκέλους κάδου, που αφαιρέθηκε.)
     */
    const LINK_UPDATE: Record<string, unknown> = { linkedTo: ['property:prop_1'] };

    /** Μια πράξη όπως τη γράφει ο διακομιστής — ADR-862 §5.4.1.γ. */
    const ACT = { by: ADMIN_UID, at: new Date('2026-09-01'), revision: 1 };

    /** Έγκυρο φορτίο γέννησης· το `status` είναι ΠΑΝΤΑ 'pending' (rule:611). */
    function createPayload(extra: Record<string, unknown> = {}): Record<string, unknown> {
      return {
        fileName: 'cde-freeze.pdf',
        mimeType: 'application/pdf',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/cde-freeze.pdf`,
        createdBy: ADMIN_UID,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        ...extra,
      };
    }

    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    it('⛔ δηλωμένο WIP → PUBLISHED από πελάτη: ΑΡΝΗΣΗ', async () => {
      const docId = 'cde-declared-wip';
      await seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { cdeState: 'WIP', cdeTeamId: 'team-structural' },
      });

      await expectDeny(fileDoc(docId).update({ ...LINK_UPDATE, cdeState: 'PUBLISHED' }));
    });

    it('⛔ αδήλωτο → ΠΡΟΣΘΗΚΗ `cdeState`: ΑΡΝΗΣΗ (η προσθήκη ΕΙΝΑΙ γραφή)', async () => {
      const docId = 'cde-absent-then-added';
      await seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID });

      await expectDeny(fileDoc(docId).update({ ...LINK_UPDATE, cdeState: 'WIP' }));
    });

    it('✅ αδήλωτο + κανονικό update: ΕΠΙΤΡΕΠΕΤΑΙ — η ρήτρα του απόντος', async () => {
      const docId = 'cde-absent-normal-update';
      await seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID });

      // 🔑 ΜΕΤΡΗΜΕΝΟ, ΟΧΙ ΣΥΜΠΕΡΑΣΜΕΝΟ: ο σπορέας ΔΕΝ γράφει `cdeState`. Αν
      // κάποτε αρχίσει, αυτή η γραμμή κοκκινίζει **πριν** το `expectAllow`
      // προλάβει να γίνει πράσινο για λάθος λόγο — και τα 35 κελιά της μήτρας
      // από πάνω σπέρνονται από τον ΙΔΙΟ σπορέα.
      await withSeedContext(env, async (seedCtx) => {
        const snap = await seedCtx.firestore().collection('files').doc(docId).get();
        expect(snap.data()).not.toHaveProperty('cdeState');
      });

      await expectAllow(fileDoc(docId).update(LINK_UPDATE));
    });

    it('⛔ μετακίνηση σε άλλη ομάδα (`cdeTeamId`) από πελάτη: ΑΡΝΗΣΗ', async () => {
      const docId = 'cde-team-move';
      await seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { cdeState: 'WIP', cdeTeamId: 'team-structural' },
      });

      await expectDeny(fileDoc(docId).update({ ...LINK_UPDATE, cdeTeamId: 'team-mep' }));
    });

    it('⛔ αλλοίωση υπάρχουσας σφραγίδας: ΑΡΝΗΣΗ — φρουρούνται ΚΑΙ ΤΑ ΕΞΙ πεδία', async () => {
      const docId = 'cde-seal-tamper';
      await seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { cdeState: 'SHARED', cdeSeal: ACT },
      });

      await expectDeny(
        fileDoc(docId).update({
          ...LINK_UPDATE,
          cdeSeal: { by: ADMIN_UID, at: new Date('2026-09-15'), revision: 99 },
        }),
      );
    });

    it('⛔ και οι υπόλοιπες πράξεις (share · release · withdrawal · supersession)', async () => {
      // Σε έναν βρόχο, όχι σε τρία σχεδόν ταυτόσημα tests: ο φρουρός είναι **μία**
      // λίστα σε **έναν** βοηθό, άρα τρεις αντιγραφές θα ήταν κλώνος (N.18) χωρίς
      // να προσθέτουν καμία νέα ερώτηση. Ό,τι λείπει από τη λίστα, λείπει για όλα.
      const docId = 'cde-acts-frozen';
      await seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { cdeState: 'WIP' },
      });

      for (const act of ['cdeShare', 'cdeRelease', 'cdeWithdrawal', 'cdeSupersession'] as const) {
        await expectDeny(fileDoc(docId).update({ ...LINK_UPDATE, [act]: ACT }));
      }
    });

    it('⛔ γέννηση με `cdeState: PUBLISHED`: ΑΡΝΗΣΗ', async () => {
      await expectDeny(
        fileDoc('cde-born-published').set(createPayload({ cdeState: 'PUBLISHED' })),
      );
    });

    it('⛔ γέννηση με σφραγίδα «από κούνια»: ΑΡΝΗΣΗ', async () => {
      // Χωρίς αυτό, ένα αρχείο θα γεννιόταν με σφραγίδα δημιουργού ήδη μέσα —
      // παρακάμπτοντας **και τα δύο** σκαλοπάτια του PUBLISHED (ADR-862 Ε-12).
      await expectDeny(fileDoc('cde-born-sealed').set(createPayload({ cdeSeal: ACT })));
    });

    it('✅ γέννηση χωρίς δήλωση κατάστασης: ΕΠΙΤΡΕΠΕΤΑΙ — «όπως σήμερα»', async () => {
      await expectAllow(fileDoc('cde-born-plain').set(createPayload()));
    });

    it('✅ γέννηση με ρητό `WIP`: ΕΠΙΤΡΕΠΕΤΑΙ — η κατάσταση γέννησης', async () => {
      await expectAllow(
        fileDoc('cde-born-wip').set(
          createPayload({ cdeState: 'WIP', cdeTeamId: 'team-mep', cdeReadReach: 'author' }),
        ),
      );
    });

    // 🔴 ADR-862 Φ0 Β10 — ΤΟ ΣΦΑΛΜΑ ΠΟΥ ΑΠΟΔΕΙΧΘΗΚΕ (2026-09-17): ο παλιός `moveToTrash` έστελνε
    //    πεδία διαδοχής μαζί με τον κάδο σε κάθε αντικατάσταση, και απορριπτόταν ολόκληρο, σιωπηλά.
    //    Ο κάδος δεν είναι πια πράξη πελάτη (ADR-845 §7.17 Α4β) — το ερώτημα «γράφει ο πελάτης
    //    διαδοχή;» μένει, πάνω στο ελάχιστο φορτίο που αλλιώς περνά (`LINK_UPDATE`), ώστε η άρνηση
    //    να αποδίδεται στη διαδοχή και όχι στον κάδο που έφυγε.
    it('⛔ διαδοχή που γράφει `cdeState` από πελάτη: ΑΡΝΗΣΗ — ΟΛΗ η εγγραφή', async () => {
      const docId = 'cde-production-supersede';
      await seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID });

      await expectDeny(
        fileDoc(docId).update({
          ...LINK_UPDATE,
          supersededByFileId: 'file_successor',
          supersededAt: new Date('2026-09-17'),
          cdeState: 'SUPERSEDED',
        }),
      );
      await expectAllow(fileDoc(docId).update(LINK_UPDATE));
    });

    it('⛔ ισχυρισμός διαδοχής ΧΩΡΙΣ `cdeState` από πελάτη: ΑΡΝΗΣΗ — η απόδειξη είναι του διακομιστή', async () => {
      // Χωρίς αυτή τη γραμμή, ο πελάτης θα έγραφε `supersededByFileId` και ο θεματοφύλακας
      // (κληρονομιά του Μ1) θα το δεχόταν ως **απόδειξη** διαδοχής που κανείς δεν έκρινε.
      const docId = 'cde-client-succession-claim';
      await seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID });

      for (const claim of [{ supersededByFileId: 'file_successor' }, { supersededAt: new Date('2026-09-17') }]) {
        await expectDeny(fileDoc(docId).update({ ...LINK_UPDATE, ...claim }));
      }
      await expectAllow(fileDoc(docId).update(LINK_UPDATE));
    });

    it('⛔ άνοιγμα του φράχτη ανάγνωσης (`cdeReadReach`) από πελάτη: ΑΡΝΗΣΗ', async () => {
      const docId = 'cde-reach-open';
      await seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { cdeState: 'WIP', cdeReadReach: 'author' },
      });

      await expectDeny(fileDoc(docId).update({ ...LINK_UPDATE, cdeReadReach: 'tenant' }));
    });

    it('⛔ γέννηση ΧΩΡΙΣ φράχτη, ή με φράχτη που δεν ταιριάζει στη φάση: ΑΡΝΗΣΗ', async () => {
      const { cdeReadReach: _omitted, ...withoutReach } = createPayload();
      await expectDeny(fileDoc('cde-born-no-reach').set(withoutReach));
      await expectDeny(fileDoc('cde-born-author').set(createPayload({ cdeReadReach: 'author' })));
      await expectDeny(
        fileDoc('cde-born-wip-open').set(createPayload({ cdeState: 'WIP', cdeReadReach: 'tenant' })),
      );
    });
  });

  // --- ADR-864 §21 — ΣΙΩΠΗΛΗ ΔΕΣΜΕΥΣΗ: η δέσμευση δεν γράφεται από πελάτη ---
  //
  // 🔑 Εκτός μήτρας για τον ίδιο λόγο με το `cde freeze`: ρωτά «ποιο ΠΕΔΙΟ», όχι
  // «ποιο πρόσωπο». Πρόσωπο `same_tenant_admin`: περνά ΚΑΘΕ άλλο σκέλος (και το
  // hard delete), άρα κάθε `expectDeny` αποδίδεται ΜΟΝΟ στη δέσμευση.
  //
  // 🔴 Ο ΠΑΡΟΝΟΜΑΣΤΗΣ (Δ21.1): ο φρουρός ρωτά «άγγιξες τη δέσμευση;», ΠΟΤΕ «είναι
  // δεσμευμένο;» — Google Vault · Box «silent legal hold». Χωρίς το allow πάνω σε
  // δεσμευμένο αρχείο, ένα λάθος «άρνηση σε ό,τι είναι δεσμευμένο» θα περνούσε πράσινο.
  // ℹ️ Ο ΚΑΔΟΣ δεσμευμένου εταιρικού αρχείου κρίνεται πλέον στον διακομιστή (ADR-845 §7.17
  //    Α4β)· η άγκυρά του είναι η Κ17 του `api/files/trash/__tests__/trash-route.test.ts`.
  describe('hold freeze — η δέσμευση δεν γράφεται από πελάτη (ADR-864 §21)', () => {
    const ADMIN_UID = PERSONA_CLAIMS.same_tenant_admin.uid;
    const HELD = {
      hold: 'legal',
      holdPlacedBy: 'uid_legal_manager',
      holdPlacedAt: '2026-09-17T09:00:00.000Z',
      holdReason: 'Δικαστική διαφορά 123/2026',
    } as const;

    /** Μία τιμή ανά κλειδί δέσμευσης — ΑΚΡΙΒΩΣ το `FILE_HOLD_FIELDS` (αναλογία ελέγχεται παρακάτω). */
    const HOLD_WRITES: Record<(typeof FILE_HOLD_FIELDS)[number], unknown> = {
      hold: 'none',
      holdPlacedBy: ADMIN_UID,
      holdPlacedAt: '2026-09-18T00:00:00.000Z',
      holdReason: 'αλλοίωση',
      holdReleasedBy: ADMIN_UID,
      holdReleasedAt: '2026-09-18T00:00:00.000Z',
      retentionUntil: '2000-01-01T00:00:00.000Z',
      // 🧷 ADR-916 Φ-Δ.7α — ο πελάτης ούτε βάζει ούτε αφαιρεί διατήρηση.
      preservedFor: [],
    };

    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    const seedHeld = (docId: string, overrides: Record<string, unknown> = {}) =>
      seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...HELD, ...overrides } });

    it('η λίστα του τεστ = `FILE_HOLD_FIELDS` (αλλιώς ο βρόχος θα παρέλειπε κλειδί)', () => {
      expect(Object.keys(HOLD_WRITES).sort()).toEqual([...FILE_HOLD_FIELDS].sort());
    });

    it.each(UPDATE_LEGS)('⛔ σκέλος $leg: κάθε κλειδί δέσμευσης από πελάτη ⇒ ΑΡΝΗΣΗ · το σκέτο φορτίο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async ({ leg, seed, base }) => {
      const docId = `hold-leg-${UPDATE_LEGS.findIndex((l) => l.leg === leg)}`;
      await seedHeld(docId, seed);

      for (const [key, value] of Object.entries(HOLD_WRITES)) {
        await expectDeny(fileDoc(docId).update({ ...base, [key]: value }));
      }
      await expectAllow(fileDoc(docId).update(base));
    });

    it('⛔ ΑΦΑΙΡΕΣΗ της δέσμευσης (ολόκληρο `set` χωρίς το κλειδί): ΑΡΝΗΣΗ — η αφαίρεση ΕΙΝΑΙ γραφή', async () => {
      await seedHeld('hold-removed');
      let stored: Record<string, unknown> = {};
      await withSeedContext(env, async (seedCtx) => {
        stored = (await seedCtx.firestore().collection('files').doc('hold-removed').get()).data() ?? {};
      });
      const { hold: _released, ...withoutHold } = stored;

      await expectDeny(fileDoc('hold-removed').set({ ...withoutHold, linkedTo: ['property:prop_1'] }));
      await expectAllow(fileDoc('hold-removed').set({ ...stored, linkedTo: ['property:prop_1'] }));
    });

    it('✅ Δ21.1 γραφή σε ΔΕΣΜΕΥΜΕΝΟ αρχείο που ΔΕΝ αγγίζει τη δέσμευση: ΕΠΙΤΡΕΠΕΤΑΙ — σιωπηλή δέσμευση', async () => {
      await seedHeld('hold-silent-write');
      await expectAllow(fileDoc('hold-silent-write').update({ linkedTo: ['property:prop_1'] }));
    });

    it('⛔ οριστική διαγραφή δεσμευμένου ή υπό διατήρηση αρχείου: ΑΡΝΗΣΗ', async () => {
      await seedHeld('hold-hard-delete');
      await seedFile(env, 'retention-hard-delete', {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { retentionUntil: '2999-01-01T00:00:00.000Z' },
      });
      await expectDeny(fileDoc('hold-hard-delete').delete());
      await expectDeny(fileDoc('retention-hard-delete').delete());
    });

    // 🧷 ADR-916 Φ-Δ.7α (Ζ70) — η γενιά-πηγή μιας γραμμής παράδοσης χωρίς sha256: η εγγραφή που ξέρει ΠΟΥ ζουν τα bytes
    //    της δεν σβήνεται από πελάτη. Fail-closed: και αλλοιωμένη τιμή αρνείται.
    it('⛔ οριστική διαγραφή αρχείου υπό ΔΙΑΤΗΡΗΣΗ (`preservedFor` μη κενό ή αλλοιωμένο): ΑΡΝΗΣΗ · ✅ κενό', async () => {
      const seedPreserved = (docId: string, preservedFor: unknown) =>
        seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID, overrides: { preservedFor } });
      await seedPreserved('preserved-hard-delete', ['phdl_1']);
      await seedPreserved('preserved-forged', 'phdl_1');
      await seedPreserved('preserved-released', []);
      await expectDeny(fileDoc('preserved-hard-delete').delete());
      await expectDeny(fileDoc('preserved-forged').delete());
      await expectAllow(fileDoc('preserved-released').delete());
    });

    it('✅ παρονομαστής: οριστική διαγραφή με `hold: none` / `null` / χωρίς δέσμευση: ΕΠΙΤΡΕΠΕΤΑΙ', async () => {
      await seedFile(env, 'released-hard-delete', {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { hold: 'none', holdReleasedBy: 'uid_legal_manager', retentionUntil: null },
      });
      await seedFile(env, 'plain-hard-delete', { companyId: SAME_TENANT_COMPANY_ID });
      await expectAllow(fileDoc('released-hard-delete').delete());
      await expectAllow(fileDoc('plain-hard-delete').delete());
    });

    it('⛔ γέννηση με δέσμευση ή διατήρηση «από κούνια»: ΑΡΝΗΣΗ · ✅ ρητό `hold: none`', async () => {
      const born = (docId: string, extra: Record<string, unknown>) => fileDoc(docId).set({
        fileName: `${docId}.pdf`,
        mimeType: 'application/pdf',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/${docId}.pdf`,
        createdBy: ADMIN_UID,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        ...extra,
      });
      await expectDeny(born('born-legal', { hold: 'legal' }));
      await expectDeny(born('born-retained', { retentionUntil: '2999-01-01T00:00:00.000Z' }));
      await expectDeny(born('born-preserved', { preservedFor: ['phdl_1'] }));
      await expectDeny(born('born-none-with-trace', { hold: 'none', holdPlacedBy: ADMIN_UID }));
      await expectAllow(born('born-none', { hold: 'none' }));
    });
  });

  // --- ADR-899 §3.7 — οι ΜΕΤΡΗΜΕΝΕΣ διαστάσεις δεν γράφονται από πελάτη ------
  //
  // Ίδιο ιδίωμα και ίδιο πρόσωπο (`same_tenant_admin`) με το πάγωμα της δέσμευσης: κάθε `expectDeny` αποδίδεται
  // ΜΟΝΟ στη ρήτρα `measuredUnchanged`/`measuredBornAbsent`. 🔴 Η οριστικοποίηση (pending → ready) ήταν η ανοιχτή
  // πόρτα: χωρίς allowlist κλειδιών, ο πελάτης έγραφε ό,τι ήθελε μαζί με το `status`.
  // 🎨 ADR-923 §5.10.3 — ΙΔΙΑ λίστα για ΚΑΘΕ μετρημένο κλειδί (`measuredKeys()`): ο πίνακας τρέχει όλη τη σουίτα ανά κλειδί,
  // ώστε ένα κλειδί που λείπει από τους κανόνες να κοκκινίζει ΟΝΟΜΑΣΤΙΚΑ.
  describe.each(MEASURED_FIELD_CASES)('measured freeze — $key (ADR-899 §3.7 · ADR-922 · ADR-923 §5.10.3)', ({ key, stored: storedValue, forged }) => {
    const ADMIN_UID = PERSONA_CLAIMS.same_tenant_admin.uid;
    const MEASURED = { [key]: storedValue };
    const FORGED = { [key]: forged };
    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    it.each(UPDATE_LEGS)('⛔ σκέλος $leg: γραφή/αλλαγή διαστάσεων ⇒ ΑΡΝΗΣΗ · το σκέτο φορτίο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async ({ leg, seed, base }) => {
      const index = UPDATE_LEGS.findIndex((l) => l.leg === leg);
      await seedFile(env, `measured-add-${key}-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed } });
      await seedFile(env, `measured-change-${key}-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed, ...MEASURED } });
      await expectDeny(fileDoc(`measured-add-${key}-${index}`).update({ ...base, ...FORGED }));
      await expectDeny(fileDoc(`measured-change-${key}-${index}`).update({ ...base, ...FORGED }));
      await expectAllow(fileDoc(`measured-change-${key}-${index}`).update(base));
    });

    it('⛔ ΑΦΑΙΡΕΣΗ των διαστάσεων (ολόκληρο `set` χωρίς το κλειδί): ΑΡΝΗΣΗ', async () => {
      await seedFile(env, `measured-removed-${key}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...MEASURED } });
      let stored: Record<string, unknown> = {};
      await withSeedContext(env, async (seedCtx) => {
        stored = (await seedCtx.firestore().collection('files').doc(`measured-removed-${key}`).get()).data() ?? {};
      });
      const withoutMeasured = Object.fromEntries(Object.entries(stored).filter(([field]) => field !== key));
      await expectDeny(fileDoc(`measured-removed-${key}`).set({ ...withoutMeasured, linkedTo: ['property:prop_1'] }));
      await expectAllow(fileDoc(`measured-removed-${key}`).set({ ...stored, linkedTo: ['property:prop_1'] }));
    });

    it('⛔ γέννηση με διαστάσεις «από κούνια»: ΑΡΝΗΣΗ · ✅ χωρίς', async () => {
      const born = (docId: string, extra: Record<string, unknown>) => fileDoc(docId).set({
        fileName: `${docId}.jpg`,
        mimeType: 'image/jpeg',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/${docId}.jpg`,
        createdBy: ADMIN_UID,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        ...extra,
      });
      await expectDeny(born(`born-measured-${key}`, { ...FORGED }));
      await expectAllow(born(`born-plain-${key}`, {}));
    });
  });

  // --- ADR-915 Φ3 — τα ΓΕΓΟΝΟΤΑ ΕΓΓΡΑΦΟΥ δεν γράφονται από πελάτη ---------------
  //
  // Ίδιο ιδίωμα και ίδιο πρόσωπο με το «measured freeze»: κάθε `expectDeny` αποδίδεται ΜΟΝΟ στη ρήτρα
  // `documentFactsUnchanged`/`documentFactsBornAbsent`. 🔴 Από την έκδοση υπολογίζεται αν το ΠΕΑ ισχύει την ημέρα της
  // υπογραφής — ένα `issuedOn` γραμμένο από πελάτη θα «ανανέωνε» ληγμένο έγγραφο με ένα κλικ.
  // --- ADR-916 Φ-Γ1 — η ΠΡΟΕΛΕΥΣΗ ΠΑΡΑΔΟΣΗΣ δεν γράφεται από πελάτη ---------------
  //
  // Τα αντίγραφα παράδοσης ζουν στο προσωπικό διαμέρισμα· εδώ κλείνει η ΙΔΙΑ κλάση στο εταιρικό, ώστε το κλειδί να
  // σημαίνει ένα πράγμα παντού: «το έγραψε ο εκτελεστής της παράδοσης». Ίδιο ιδίωμα με τα γεγονότα εγγράφου.
  describe('handover origin freeze — η προέλευση παράδοσης τη γράφει μόνο ο διακομιστής (ADR-916 Φ-Γ1)', () => {
    const ORIGIN = {
      handoverOrigin: {
        handoverId: 'phov_seed_0001', sourceFileId: 'file_company_0001', issuerCompanyId: SAME_TENANT_COMPANY_ID,
        crc32c: 'AAAAAA==', size: 2048, revisionOfFileId: null,
      },
    };
    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    it.each(UPDATE_LEGS)('⛔ σκέλος $leg: προσθήκη/αφαίρεση προέλευσης ⇒ ΑΡΝΗΣΗ · το σκέτο φορτίο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async ({ leg, seed, base }) => {
      const index = UPDATE_LEGS.findIndex((l) => l.leg === leg);
      await seedFile(env, `origin-add-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed } });
      await seedFile(env, `origin-change-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed, ...ORIGIN } });
      await expectDeny(fileDoc(`origin-add-${index}`).update({ ...base, ...ORIGIN }));
      await expectDeny(fileDoc(`origin-change-${index}`).update({ ...base, handoverOrigin: null }));
      await expectAllow(fileDoc(`origin-change-${index}`).update(base));
    });

    it('⛔ γέννηση με προέλευση: ΑΡΝΗΣΗ · ✅ χωρίς', async () => {
      const born = (docId: string, extra: Record<string, unknown>) => fileDoc(docId).set({
        fileName: `${docId}.pdf`,
        mimeType: 'application/pdf',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/${docId}.pdf`,
        createdBy: PERSONA_CLAIMS.same_tenant_admin.uid,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        ...extra,
      });
      await expectDeny(born('born-origin', { ...ORIGIN }));
      await expectAllow(born('born-no-origin', {}));
    });
  });

  // --- ADR-916 Φ-Γ2 Σ4 — το ΣΗΜΑΔΙ ΠΡΩΤΟΚΟΛΛΟΥ δεν γράφεται από πελάτη -----------------------------------------------
  //
  // Ίδιος φρουρός (`handoverOriginKeys`), δεύτερο κλειδί. 🔴 Δύο κατευθύνσεις κινδύνου: πελάτης που το ΠΡΟΣΘΕΤΕΙ κάνει δικό
  // του PDF να μοιάζει με σφραγισμένο Πρωτόκολλο· πελάτης που το ΑΦΑΙΡΕΙ από το γνήσιο το κάνει παραδοτέο ⇒ μπαίνει στο
  // καθολικό ⇒ νέο αποτύπωμα ⇒ νέα αναθεώρηση ⇒ βρόχος αναθεωρήσεων.
  describe('handover protocol mark freeze — το σημάδι Πρωτοκόλλου το γράφει μόνο ο διακομιστής (ADR-916 Φ-Γ2 Σ4)', () => {
    const MARK = { handoverProtocolOf: { protocolId: 'phpr_seed_0001', handoverId: 'phov_seed_0001', revision: 1 } };
    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    it.each(UPDATE_LEGS)('⛔ σκέλος $leg: προσθήκη/αφαίρεση σημαδιού ⇒ ΑΡΝΗΣΗ · το σκέτο φορτίο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async ({ leg, seed, base }) => {
      const index = UPDATE_LEGS.findIndex((l) => l.leg === leg);
      await seedFile(env, `mark-add-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed } });
      await seedFile(env, `mark-change-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed, ...MARK } });
      await expectDeny(fileDoc(`mark-add-${index}`).update({ ...base, ...MARK }));
      await expectDeny(fileDoc(`mark-change-${index}`).update({ ...base, handoverProtocolOf: null }));
      await expectAllow(fileDoc(`mark-change-${index}`).update(base));
    });
  });

  // --- ADR-916 Φ-Δ.6 (Ο14) — το αντίτυπο Πρωτοκόλλου της ΕΤΑΙΡΕΙΑΣ είναι RECORD: οριστική διαγραφή ΠΟΤΕ -----------------------
  //
  // `fileIsNotDeclaredRecord()`: ΔΥΟ ανεξάρτητα κλειδιά (δέσμευση `record` · σημάδι `handoverProtocolOf`) — καθένα ΜΟΝΟ ΤΟΥ
  // αρκεί για άρνηση. Ο διαχειριστής εταιρείας (ο πλουσιότερος ρόλος που διαγράφει) ⇒ η άρνηση αποδίδεται στο record, όχι στον
  // ρόλο· ο παρονομαστής «σκέτο αρχείο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ» ζει στο μπλοκ δέσμευσης παραπάνω.
  describe('record — το αντίτυπο Πρωτοκόλλου της εταιρείας δεν διαγράφεται ποτέ (ADR-916 Φ-Δ.6 · Ο14)', () => {
    const MARK = { handoverProtocolOf: { protocolId: 'phpr_seed_0001', handoverId: 'phov_seed_0001', revision: 1 } };
    const RECORD_HOLD = { hold: 'record', holdPlacedBy: 'system:property-handover-protocol', holdPlacedAt: '2026-10-24T10:00:00.000Z' };
    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    it.each([
      ['μόνο το σημάδι', MARK],
      ['μόνο η δέσμευση record', RECORD_HOLD],
      ['σημάδι + δέσμευση (η γέννηση)', { ...MARK, ...RECORD_HOLD }],
    ])('⛔ %s ⇒ οριστική διαγραφή ΑΡΝΗΣΗ (και από διαχειριστή εταιρείας)', async (_label, overrides) => {
      const docId = `record-${Object.keys(overrides).length}`;
      await seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID, overrides });
      await expectDeny(fileDoc(docId).delete());
    });
  });

  // --- ADR-916 §5.18 Φ-Δ.4 — η ΑΠΟΦΑΣΗ ΠΑΡΑΔΟΣΗΣ του γραφείου δεν γράφεται από πελάτη ----------------------------------
  //
  // Δικός της φρουρός (`handoverDecisionKeys`). 🔴 Δύο κατευθύνσεις κινδύνου: πελάτης που την ΠΡΟΣΘΕΤΕΙ στέλνει στον αγοραστή
  // εμπιστευτικό αρχείο χωρίς επιβεβαίωση, αιτιολογία ή ίχνος· πελάτης που την ΑΦΑΙΡΕΙ ξαναστέλνει ό,τι το γραφείο κράτησε.
  // Η πόρτα σύνδεσης/αποσύνδεσης είναι ανοιχτή σε κάθε μέλος — εκεί ακριβώς χρειάζεται ο φρουρός.
  describe('handover decision freeze — την απόφαση παράδοσης τη γράφει μόνο ο διακομιστής (ADR-916 Φ-Δ.4)', () => {
    const DECISION = {
      handoverDecision: {
        disposition: 'deliver', reason: 'Εγκεκριμένο από τον νομικό', decidedBy: 'u-office', decidedAt: '2026-10-23T10:00:00.000Z',
      },
    };
    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    it.each(UPDATE_LEGS)('⛔ σκέλος $leg: προσθήκη/αφαίρεση απόφασης ⇒ ΑΡΝΗΣΗ · το σκέτο φορτίο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async ({ leg, seed, base }) => {
      const index = UPDATE_LEGS.findIndex((l) => l.leg === leg);
      await seedFile(env, `decision-add-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed } });
      await seedFile(env, `decision-change-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed, ...DECISION } });
      await expectDeny(fileDoc(`decision-add-${index}`).update({ ...base, ...DECISION }));
      await expectDeny(fileDoc(`decision-change-${index}`).update({ ...base, handoverDecision: null }));
      await expectAllow(fileDoc(`decision-change-${index}`).update(base));
    });

    it('⛔ γέννηση με απόφαση: ΑΡΝΗΣΗ · ✅ χωρίς', async () => {
      const born = (docId: string, extra: Record<string, unknown>) => fileDoc(docId).set({
        fileName: `${docId}.pdf`,
        mimeType: 'application/pdf',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/${docId}.pdf`,
        createdBy: PERSONA_CLAIMS.same_tenant_admin.uid,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        ...extra,
      });
      await expectDeny(born('born-decision', { ...DECISION }));
      await expectAllow(born('born-no-decision', {}));
    });
  });

  describe('document facts freeze — τα γεγονότα εγγράφου τα γράφει μόνο ο γραφέας του διακομιστή (ADR-915 Φ3)', () => {
    const ADMIN_UID = PERSONA_CLAIMS.same_tenant_admin.uid;
    const facts = (issuedOn: string) => ({
      documentFacts: {
        kind: 'energy-certificate', issuedOn, printedValidUntil: null,
        source: { kind: 'document-text', reader: 'pea-text' }, recordedBy: ADMIN_UID, recordedAt: '2026-10-14T00:00:00.000Z',
      },
    });
    const RECORDED = facts('2016-07-16');
    const FORGED = facts('2099-01-01');
    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    it.each(UPDATE_LEGS)('⛔ σκέλος $leg: γραφή/αλλαγή γεγονότων ⇒ ΑΡΝΗΣΗ · το σκέτο φορτίο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async ({ leg, seed, base }) => {
      const index = UPDATE_LEGS.findIndex((l) => l.leg === leg);
      await seedFile(env, `facts-add-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed } });
      await seedFile(env, `facts-change-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed, ...RECORDED } });
      await expectDeny(fileDoc(`facts-add-${index}`).update({ ...base, ...FORGED }));
      await expectDeny(fileDoc(`facts-change-${index}`).update({ ...base, ...FORGED }));
      await expectAllow(fileDoc(`facts-change-${index}`).update(base));
    });

    it('⛔ ΑΦΑΙΡΕΣΗ των γεγονότων (ολόκληρο `set` χωρίς το κλειδί): ΑΡΝΗΣΗ', async () => {
      await seedFile(env, 'facts-removed', { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...RECORDED } });
      let stored: Record<string, unknown> = {};
      await withSeedContext(env, async (seedCtx) => {
        stored = (await seedCtx.firestore().collection('files').doc('facts-removed').get()).data() ?? {};
      });
      const { documentFacts: _dropped, ...withoutFacts } = stored;
      await expectDeny(fileDoc('facts-removed').set({ ...withoutFacts, linkedTo: ['property:prop_1'] }));
      await expectAllow(fileDoc('facts-removed').set({ ...stored, linkedTo: ['property:prop_1'] }));
    });

    it('⛔ γέννηση με γεγονότα «από κούνια»: ΑΡΝΗΣΗ · ✅ χωρίς', async () => {
      const born = (docId: string, extra: Record<string, unknown>) => fileDoc(docId).set({
        fileName: `${docId}.pdf`,
        mimeType: 'application/pdf',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/${docId}.pdf`,
        createdBy: ADMIN_UID,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        ...extra,
      });
      await expectDeny(born('born-facts', { ...FORGED }));
      await expectAllow(born('born-no-facts', {}));
    });
  });

  // --- ADR-845 §7.17 (Α4α) — τα πεδία ΔΗΜΟΣΙΕΥΣΗΣ δεν γράφονται από πελάτη ----
  //
  // Ίδιο ιδίωμα και ίδιο πρόσωπο (`same_tenant_admin`) με τα τρία παγώματα από πάνω: κάθε `expectDeny`
  // αποδίδεται ΜΟΝΟ στη ρήτρα `publication…`. 🔴 Το σκέλος σύνδεσης ήταν η ανοιχτή πόρτα: κάθε μέλος
  // της εταιρείας, χωρίς allowlist κλειδιών ⇒ `classification: 'public'` μαζί με ένα `linkedTo`.
  describe('publication freeze — ό,τι βλέπει το κοινό το αλλάζει μόνο πράξη διακομιστή (ADR-845 §7.17)', () => {
    const ADMIN_UID = PERSONA_CLAIMS.same_tenant_admin.uid;
    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    /** Ό,τι έχει ένα αρχείο που ήδη συμμετέχει στην αγγελία — ώστε να δοκιμαστεί ΑΛΛΑΓΗ, όχι μόνο προσθήκη. */
    const PUBLISHED = {
      classification: 'public',
      publicationIdentity: 'property-model:prop_1:as-built',
      entityType: 'property',
      entityId: 'prop_live_publication',
      category: 'photos',
      lifecycleState: 'active',
      contentType: 'image/jpeg',
      storagePlacement: { bucket: 'legacy-default' },
      purpose: 'gallery',
    } as const;

    const CUSTODY_WRITES = {
      classification: 'internal',
      publicationIdentity: 'property-model:prop_1:proposal',
    } as const;

    /**
     * Μία ψεύτικη τιμή ανά πεδίο του κατηγορήματος — ΑΚΡΙΒΩΣ το `LISTING_FILE_PUBLICATION_FIELDS`
     * (ο τύπος το επιβάλλει, και η αναλογία ελέγχεται παρακάτω).
     */
    const PREDICATE_WRITES: Record<(typeof LISTING_FILE_PUBLICATION_FIELDS)[number], unknown> = {
      companyId: 'company-forged',
      entityType: 'building',
      entityId: 'prop_other',
      category: 'floorplans',
      classification: 'internal',
      status: 'failed',
      isDeleted: true,
      lifecycleState: 'archived',
      storagePath: 'companies/forged/files/x',
      storagePlacement: { bucket: 'eu-originals' },
      contentType: 'application/pdf',
      publicationIdentity: 'property-model:prop_1:proposal',
      createdAt: '2000-01-01T00:00:00.000Z',
    };

    it('η λίστα του τεστ = `LISTING_FILE_PUBLICATION_FIELDS` (αλλιώς ο βρόχος θα παρέλειπε κλειδί)', () => {
      expect(Object.keys(PREDICATE_WRITES).sort()).toEqual([...LISTING_FILE_PUBLICATION_FIELDS].sort());
    });

    it.each(UPDATE_LEGS)('⛔ σκέλος $leg: διαβάθμιση/ταυτότητα δημοσίευσης από πελάτη ⇒ ΑΡΝΗΣΗ · το σκέτο φορτίο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async ({ leg, seed, base }) => {
      const index = UPDATE_LEGS.findIndex((l) => l.leg === leg);
      await seedFile(env, `publication-add-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...seed } });
      await seedFile(env, `publication-change-${index}`, { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...PUBLISHED, ...seed } });

      for (const [key, value] of Object.entries(CUSTODY_WRITES)) {
        await expectDeny(fileDoc(`publication-add-${index}`).update({ ...base, [key]: value }));
        await expectDeny(fileDoc(`publication-change-${index}`).update({ ...base, [key]: value }));
      }
      await expectAllow(fileDoc(`publication-change-${index}`).update(base));
    });

    it('⛔ σκέλος σύνδεσης: ΚΑΘΕ πεδίο του κατηγορήματος + `purpose` ⇒ ΑΡΝΗΣΗ · το σκέτο `linkedTo` ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async () => {
      await seedFile(env, 'publication-link', { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...PUBLISHED } });
      const link = { linkedTo: ['property:prop_1'] };

      // Και τα ΔΕΚΑΤΡΙΑ, χωρίς εξαίρεση. (Ως την Α4β το `isDeleted` περνούσε από το σκέλος κάδου.)
      for (const [key, value] of Object.entries(PREDICATE_WRITES)) {
        await expectDeny(fileDoc('publication-link').update({ ...link, [key]: value }));
      }
      await expectDeny(fileDoc('publication-link').update({ ...link, purpose: 'floorplan' }));
      await expectAllow(fileDoc('publication-link').update(link));
    });

    it('⛔ ΑΦΑΙΡΕΣΗ της διαβάθμισης (ολόκληρο `set` χωρίς το κλειδί): ΑΡΝΗΣΗ — η αφαίρεση ΕΙΝΑΙ γραφή', async () => {
      await seedFile(env, 'publication-removed', { companyId: SAME_TENANT_COMPANY_ID, overrides: { ...PUBLISHED } });
      let stored: Record<string, unknown> = {};
      await withSeedContext(env, async (seedCtx) => {
        stored = (await seedCtx.firestore().collection('files').doc('publication-removed').get()).data() ?? {};
      });
      const { classification: _dropped, ...withoutClassification } = stored;

      await expectDeny(fileDoc('publication-removed').set({ ...withoutClassification, linkedTo: ['property:prop_1'] }));
      await expectAllow(fileDoc('publication-removed').set({ ...stored, linkedTo: ['property:prop_1'] }));
    });

    it('⛔ γέννηση με διαβάθμιση ή ταυτότητα δημοσίευσης «από κούνια»: ΑΡΝΗΣΗ · ✅ χωρίς', async () => {
      const born = (docId: string, extra: Record<string, unknown>) => fileDoc(docId).set({
        fileName: `${docId}.jpg`,
        mimeType: 'image/jpeg',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        lifecycleState: 'active',
        category: 'photos',
        contentType: 'image/jpeg',
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/${docId}.jpg`,
        createdBy: ADMIN_UID,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        ...extra,
      });
      await expectDeny(born('born-public', { classification: 'public' }));
      await expectDeny(born('born-internal', { classification: 'internal' }));
      await expectDeny(born('born-identity', { publicationIdentity: PUBLISHED.publicationIdentity }));
      await expectAllow(born('born-unclassified', {}));
    });
  });

  // --- ADR-845 §7.17 (Α4β) — Ο ΚΑΔΟΣ ΔΕΝ ΕΙΝΑΙ ΠΡΑΞΗ ΠΕΛΑΤΗ ------------------
  //
  // Τα σκέλη «ready → trashed» και «trashed → ready» αφαιρέθηκαν από τους κανόνες: ο κάδος εταιρικού
  // αρχείου είναι πράξη διακομιστή (`POST /api/files/trash`), που κρίνει, αφήνει ίχνος και ξαναπροβάλλει
  // τη δημόσια αγγελία. Εδώ μετριέται ότι ο πελάτης ΑΡΝΕΙΤΑΙ — για ΚΑΘΕ πρόσωπο που το παλιό σκέλος
  // άφηνε να περάσει (δημιουργός · διαχειριστής εταιρείας · super_admin).
  //
  // 🔑 Ο ΠΑΡΟΝΟΜΑΣΤΗΣ: το ΙΔΙΟ πρόσωπο, στο ΙΔΙΟ έγγραφο, περνά με `linkedTo`. Άρα κάθε άρνηση
  // αποδίδεται στο φορτίο του κάδου, όχι σε μισθωτή/ρόλο/κατάσταση εγγράφου.
  describe('trash is a server act — ο κάδος δεν είναι πράξη πελάτη (ADR-845 §7.17 Α4β)', () => {
    const TRASHERS = ['same_tenant_user', 'same_tenant_admin', 'super_admin'] as const;
    const LINK = { linkedTo: ['property:prop_1'] } as const;

    /** Το ΑΚΡΙΒΕΣ φορτίο που έστελνε ο παλιός `moveToTrash` του πελάτη — όχι μόνο το ελάχιστο. */
    function legacyTrashPayload(uid: string): Record<string, unknown> {
      const at = new Date('2026-09-17');
      return {
        lifecycleState: 'trashed',
        trashedAt: at,
        trashedBy: uid,
        purgeAt: '2026-10-17T00:00:00.000Z',
        isDeleted: true,
        deletedAt: at,
        deletedBy: uid,
        updatedAt: at,
      };
    }

    it.each(TRASHERS)('⛔ %s (και ως ΔΗΜΙΟΥΡΓΟΣ): κάδος ⇒ ΑΡΝΗΣΗ · ✅ `linkedTo` στο ίδιο έγγραφο ⇒ ΕΠΙΤΡΕΠΕΤΑΙ', async (persona) => {
      const uid = PERSONA_CLAIMS[persona].uid;
      const docId = `client-trash-${persona}`;
      await seedFile(env, docId, { companyId: SAME_TENANT_COMPANY_ID, createdBy: uid });
      const fileDoc = getContext(env, persona).firestore().collection('files').doc(docId);

      await expectDeny(fileDoc.update({ isDeleted: true }));
      await expectDeny(fileDoc.update(legacyTrashPayload(uid)));
      await expectDeny(fileDoc.update({ ...LINK, isDeleted: true }));
      await expectAllow(fileDoc.update(LINK));
    });

    it.each(TRASHERS)('⛔ %s (και ως ΔΗΜΙΟΥΡΓΟΣ): επαναφορά από τον κάδο ⇒ ΑΡΝΗΣΗ', async (persona) => {
      const uid = PERSONA_CLAIMS[persona].uid;
      const docId = `client-restore-${persona}`;
      await seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        createdBy: uid,
        overrides: { isDeleted: true, lifecycleState: 'trashed' },
      });
      const fileDoc = getContext(env, persona).firestore().collection('files').doc(docId);

      await expectDeny(fileDoc.update({ isDeleted: false }));
      await expectDeny(fileDoc.update({ isDeleted: false, lifecycleState: 'active', trashedAt: null, purgeAt: null }));
    });

    // Το κελί `same_tenant_user × update` της μήτρας είναι «ανά συλλογή», αμέτρητο. Εδώ μετριέται:
    // το σκέλος σύνδεσης δέχεται ΚΑΘΕ μέλος της εταιρείας, όχι μόνο δημιουργό/διαχειριστή.
    it('✅ μέλος της εταιρείας που ΔΕΝ είναι δημιουργός: `linkedTo` ⇒ ΕΠΙΤΡΕΠΕΤΑΙ · κάδος ⇒ ΑΡΝΗΣΗ', async () => {
      await seedFile(env, 'client-trash-non-creator', { companyId: SAME_TENANT_COMPANY_ID, createdBy: 'seed-system' });
      const fileDoc = getContext(env, 'same_tenant_user').firestore().collection('files').doc('client-trash-non-creator');

      await expectDeny(fileDoc.update({ isDeleted: true }));
      await expectAllow(fileDoc.update(LINK));
    });
  });

  // --- ADR-862 Φ0 (Β11) — Η ΑΝΑΓΝΩΣΗ ΑΚΟΛΟΥΘΕΙ ΤΗΝ ΚΑΤΑΣΤΑΣΗ -----------------
  //
  // 🔑 Εκτός μήτρας για τον ίδιο λόγο με το πάγωμα: ρωτά «ποιο ΦΙΛΤΡΟ / ποια ΦΑΣΗ»,
  // όχι «ποιο πρόσωπο». Πρόσωπο: `same_tenant_user` — περνά μισθωτή και ανάγνωση, δεν
  // είναι δημιουργός, δεν έχει παράκαμψη. Κάθε άρνηση αποδίδεται ΜΟΝΟ στον φράχτη.
  describe('cde read — η ανάγνωση ακολουθεί την κατάσταση (ADR-862 Φ0 Β11)', () => {
    const USER_UID = PERSONA_CLAIMS.same_tenant_user.uid;
    const files = () => getContext(env, 'same_tenant_user').firestore().collection('files');

    async function seedForeignWip(docId: string): Promise<void> {
      await seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { createdBy: 'u-colleague', cdeState: 'WIP', cdeReadReach: 'author' },
      });
    }

    it('✅ λίστα με φράχτη γραφείου: ΕΠΙΤΡΕΠΕΤΑΙ', async () => {
      await seedFile(env, 'cde-read-tenant', { companyId: SAME_TENANT_COMPANY_ID });
      await expectAllow(
        files()
          .where('companyId', '==', SAME_TENANT_COMPANY_ID)
          .where('cdeReadReach', '==', 'tenant')
          .get(),
      );
    });

    it('🔴 λίστα ΧΩΡΙΣ φίλτρο φράχτη: ΑΡΝΗΣΗ — «rules are not filters», ακόμη και χωρίς κανένα WIP', async () => {
      await seedFile(env, 'cde-read-unfiltered', { companyId: SAME_TENANT_COMPANY_ID });
      await expectDeny(files().where('companyId', '==', SAME_TENANT_COMPANY_ID).get());
    });

    it('⛔ λίστα που ζητά τα `author` όλου του γραφείου: ΑΡΝΗΣΗ', async () => {
      await seedForeignWip('cde-read-author-list');
      await expectDeny(
        files()
          .where('companyId', '==', SAME_TENANT_COMPANY_ID)
          .where('cdeReadReach', '==', 'author')
          .get(),
      );
    });

    it('✅ λίστα «τα δικά μου» (`createdBy == uid`): ΕΠΙΤΡΕΠΕΤΑΙ — φέρνει και το WIP μου', async () => {
      await seedFile(env, 'cde-read-own-wip', {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { createdBy: USER_UID, cdeState: 'WIP', cdeReadReach: 'author' },
      });
      await expectAllow(
        files()
          .where('companyId', '==', SAME_TENANT_COMPANY_ID)
          .where('createdBy', '==', USER_UID)
          .get(),
      );
    });

    it('⛔ get ΞΕΝΟΥ WIP με γνωστό id: ΑΡΝΗΣΗ — το όριο του ADR-373 κλείνει', async () => {
      await seedForeignWip('cde-read-foreign-wip');
      await expectDeny(files().doc('cde-read-foreign-wip').get());
    });

    it('✅ get ΔΙΚΟΥ WIP: ΕΠΙΤΡΕΠΕΤΑΙ', async () => {
      await seedFile(env, 'cde-read-get-own-wip', {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { createdBy: USER_UID, cdeState: 'WIP', cdeReadReach: 'author' },
      });
      await expectAllow(files().doc('cde-read-get-own-wip').get());
    });

    it('✅ get εγγράφου ΠΡΙΝ τη μετανάστευση (χωρίς φράχτη): ΕΠΙΤΡΕΠΕΤΑΙ — «όπως σήμερα»', async () => {
      // Γραμμένο απευθείας, όχι με τον σπορέα: ο σπορέας βάζει πλέον φράχτη σε κάθε έγγραφο.
      await withSeedContext(env, async (seedCtx) => {
        await seedCtx.firestore().collection('files').doc('cde-read-legacy').set({
          id: 'cde-read-legacy',
          companyId: SAME_TENANT_COMPANY_ID,
          createdBy: 'u-colleague',
          status: 'ready',
        });
      });
      await expectAllow(files().doc('cde-read-legacy').get());
    });
  });
  // --- ADR-281 · ADR-329 §3.9 (Στάδιο 3β) — το αρχείο ακολουθεί το ακίνητό του -----------
  //
  // 🔑 ΓΙΑΤΙ ΕΞΩ ΑΠΟ ΤΗ ΜΗΤΡΑ: ίδιος λόγος με το `cde freeze` — η ερώτηση δεν είναι «ποιο
  // ΠΡΟΣΩΠΟ», είναι «σε ποια ΚΑΤΑΣΤΑΣΗ είναι ο γονέας», και η απάντηση είναι ίδια για όλους.
  //
  // 🔴 ΤΟ ΠΡΟΣΩΠΟ ΕΙΝΑΙ ΕΠΙΛΟΓΗ: ο `same_tenant_admin` περνά κάθε άλλο σκέλος, άρα κάθε
  // `expectDeny` αποδίδεται ΜΟΝΟ στον γονέα. Και κάθε άρνηση έχει δίπλα της το ΙΔΙΟ φορτίο
  // πάνω σε ζωντανό ακίνητο που ΠΕΡΝΑ — αλλιώς θα ήταν πράσινη επειδή το φορτίο ήταν άκυρο.
  //
  // 🔑 Οι δύο καταστάσεις διαβάζονται από το `trashed-status.ts` (ό,τι γράφει ο διακομιστής),
  // ΟΧΙ αντιγραμμένες: αν αλλάξει η τιμή εκεί και όχι στον κανόνα, αυτό το μπλοκ κοκκινίζει.
  describe('retired parent — το αρχείο αποσυρμένου ακινήτου είναι κλειδωμένο (ADR-329 §3.9)', () => {
    const ADMIN_UID = PERSONA_CLAIMS.same_tenant_admin.uid;
    const PROPERTY_ID = 'prop-parent';
    const OTHER_PROPERTY_ID = 'prop-other-live';

    const fileDoc = (docId: string) =>
      getContext(env, 'same_tenant_admin').firestore().collection('files').doc(docId);

    const seedParent = (status: string, propertyId: string = PROPERTY_ID) =>
      seedProperty(env, propertyId, 'proj-1', {
        overrides: { companyId: SAME_TENANT_COMPANY_ID, status },
      });

    const seedChild = (docId: string, overrides: Record<string, unknown> = {}) =>
      seedFile(env, docId, {
        companyId: SAME_TENANT_COMPANY_ID,
        overrides: { entityType: 'property', entityId: PROPERTY_ID, ...overrides },
      });

    function createPayload(extra: Record<string, unknown> = {}): Record<string, unknown> {
      return {
        fileName: 'retired-parent.pdf',
        mimeType: 'application/pdf',
        size: 2048,
        status: 'pending',
        isDeleted: false,
        storagePath: `companies/${SAME_TENANT_COMPANY_ID}/files/retired-parent.pdf`,
        createdBy: ADMIN_UID,
        companyId: SAME_TENANT_COMPANY_ID,
        cdeReadReach: 'tenant',
        entityType: 'property',
        entityId: PROPERTY_ID,
        ...extra,
      };
    }

    const RETIRED = [
      ['αρχείο', ARCHIVED_STATUS],
      ['κάδος', TRASHED_STATUS],
    ] as const;

    describe.each(RETIRED)('ακίνητο στο %s', (_place, status) => {
      it('⛔ νέο αρχείο (εκκρεμής εγγραφή): ΑΡΝΗΣΗ', async () => {
        await seedParent(status);
        await expectDeny(fileDoc('retired-create').set(createPayload()));
      });

      it('⛔ οριστικοποίηση pending → ready: ΑΡΝΗΣΗ', async () => {
        await seedParent(status);
        await seedChild('retired-finalize', { status: 'pending' });
        await expectDeny(fileDoc('retired-finalize').update({ status: 'ready' }));
      });

      // ℹ️ Κάδος/επαναφορά αρχείου αποσυρμένου ακινήτου: δεν είναι πια πράξη πελάτη για ΚΑΝΕΝΑ
      //    ακίνητο (ADR-845 §7.17 Α4β). Ο γονέας κρίνεται στον διακομιστή — άγκυρα Κ15 του
      //    `api/files/trash/__tests__/trash-route.test.ts`.

      it('⛔ σύνδεση / αποσύνδεση (`linkedTo`): ΑΡΝΗΣΗ', async () => {
        await seedParent(status);
        await seedChild('retired-link');
        await expectDeny(fileDoc('retired-link').update({ linkedTo: ['building:b1'] }));
      });

      it('⛔ οριστική διαγραφή: ΑΡΝΗΣΗ — το αρχείο υπάρχει για να ΔΙΑΤΗΡΕΙ', async () => {
        await seedParent(status);
        await seedChild('retired-delete');
        await expectDeny(fileDoc('retired-delete').delete());
      });

      it('⛔ αρχείο ΖΩΝΤΑΝΟΥ ακινήτου δεν μετακομίζει κάτω από το αποσυρμένο: ΑΡΝΗΣΗ', async () => {
        await seedParent(status);
        await seedParent('for-sale', OTHER_PROPERTY_ID);
        // Η οριστικοποίηση είναι το μόνο σκέλος πελάτη που αφήνει ακόμη το `entityId` να αλλάξει
        // (η σύνδεση το παγώνει — ADR-845 §7.17 Α4α). Ο παρονομαστής της ζει στο «ζωντανό ακίνητο».
        await seedChild('retired-move-in', { entityId: OTHER_PROPERTY_ID, status: 'pending' });
        await expectDeny(fileDoc('retired-move-in').update({ status: 'ready', entityId: PROPERTY_ID }));
      });

      it('✅ η ΑΝΑΓΝΩΣΗ μένει: το πλαίσιο πρέπει να μπορεί να δείξει τα αρχεία του', async () => {
        await seedParent(status);
        await seedChild('retired-read');
        await expectAllow(fileDoc('retired-read').get());
      });
    });

    describe('ζωντανό ακίνητο — τα ΙΔΙΑ φορτία περνούν', () => {
      it('✅ νέο αρχείο', async () => {
        await seedParent('for-sale');
        await expectAllow(fileDoc('live-create').set(createPayload()));
      });

      it('✅ οριστικοποίηση pending → ready', async () => {
        await seedParent('for-sale');
        await seedChild('live-finalize', { status: 'pending' });
        await expectAllow(fileDoc('live-finalize').update({ status: 'ready' }));
      });

      it('✅ οριστικοποίηση που μετακομίζει το αρχείο σε ΑΛΛΟ ζωντανό ακίνητο (ο παρονομαστής του «δεν μετακομίζει»)', async () => {
        await seedParent('for-sale');
        await seedParent('for-sale', OTHER_PROPERTY_ID);
        await seedChild('live-move-in', { entityId: OTHER_PROPERTY_ID, status: 'pending' });
        await expectAllow(fileDoc('live-move-in').update({ status: 'ready', entityId: PROPERTY_ID }));
      });

      it('✅ σύνδεση / αποσύνδεση', async () => {
        await seedParent('for-sale');
        await seedChild('live-link');
        await expectAllow(fileDoc('live-link').update({ linkedTo: ['building:b1'] }));
      });

      it('✅ οριστική διαγραφή', async () => {
        await seedParent('for-sale');
        await seedChild('live-delete');
        await expectAllow(fileDoc('live-delete').delete());
      });
    });

    describe('ό,τι ΔΕΝ είναι αρχείο αποσυρμένου ακινήτου — ο φρουρός δεν το αγγίζει', () => {
      it('✅ ακίνητο που δεν υπάρχει (ακόμη): το ανύπαρκτο δεν είναι αποσυρμένο', async () => {
        await expectAllow(fileDoc('orphan-create').set(createPayload({ entityId: 'prop-not-yet' })));
      });

      it('✅ αρχείο ΑΛΛΗΣ οντότητας με το ίδιο id: ο φρουρός κρίνει μόνο `entityType == property`', async () => {
        await seedParent(ARCHIVED_STATUS);
        await expectAllow(fileDoc('other-entity').set(createPayload({ entityType: 'building' })));
      });
    });
  });
});
