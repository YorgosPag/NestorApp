/**
 * Firestore Rules — συλλογή `owner_professionals` (ADR-945 §8 Δ4β)
 *
 * Σχήμα κανόνα: `read: if false` · `write: if false` — **και οι δύο πλευρές** ανήκουν αποκλειστικά στη συναλλαγή της
 * απευθείας ανάθεσης του ιδιώτη (upsert → πρόταση → σύνδεσμος).
 *
 * 🔴 **Το κελί που έχει σημασία είναι του ΙΔΙΟΥ ιδιώτη.** Χωρίς σπαρμένη εγγραφή του **ίδιου** κατόχου, η μετάλλαξη
 * `allow write: if resource.data.ownerUid == request.auth.uid` — το «λογικό» χαλάρωμα — **δεν** θα κοκκίνιζε. Και εκείνη η
 * εγγραφή είναι ακριβώς η ζημιά: αλλαγμένο email ενός ήδη προσκεκλημένου επαγγελματία ⇒ ο επόμενος σύνδεσμος (υπενθύμιση,
 * επαναποστολή) φεύγει σε ξένο γραμματοκιβώτιο, χωρίς ίχνος.
 *
 * @since 2026-12-01 (ADR-945 §8 Δ4β)
 */

import { assertFails } from '@firebase/rules-unit-testing';

import { FIRESTORE_RULES_COVERAGE } from '../_registry/coverage-manifest';
import { PERSONA_CLAIMS } from '../_registry/personas';
import { defineDenyAllCell, useDenyAllEmulator } from '../_harness/deny-all-suite';
import { getContext, withSeedContext } from '../_harness/auth-contexts';

const COLLECTION = 'owner_professionals';
const DOC_ID = 'oprf_seed_0001';

export const COVERAGE = FIRESTORE_RULES_COVERAGE.find((c) => c.collection === 'owner_professionals')!;

/** Ο κάτοχος είναι ο ίδιος ο χρήστης της persona — το κελί που θα άνοιγε το χαλάρωμα `ownerUid == auth.uid`. */
const OWN_PROFESSIONAL = {
  id: DOC_ID,
  ownerUid: PERSONA_CLAIMS.same_tenant_user.uid,
  name: 'Μηχανικός Δοκιμής',
  email: 'engineer@example.com',
  phone: null,
  lastCredential: null,
  claimedCompanyId: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
};

describe('owner_professionals.rules — «οι επαγγελματίες μου» γράφονται ΜΟΝΟ από το API, ΚΑΙ ΣΤΙΣ ΔΥΟ ΠΛΕΥΡΕΣ', () => {
  const env = useDenyAllEmulator();

  for (const cell of COVERAGE.matrix) {
    defineDenyAllCell(env, cell, COVERAGE.collection);
  }

  describe('🔴 ούτε ο ΙΔΙΟΣ ο ιδιώτης', () => {
    beforeEach(async () => {
      await withSeedContext(env(), async (ctx) => {
        await ctx.firestore().collection(COLLECTION).doc(DOC_ID).set(OWN_PROFESSIONAL);
      });
    });

    it('ο ιδιώτης ΔΕΝ διαβάζει τον δικό του επαγγελματία απευθείας', async () => {
      const owner = getContext(env(), 'same_tenant_user');
      await assertFails(owner.firestore().collection(COLLECTION).doc(DOC_ID).get());
    });

    it('🔴 ούτε ΑΛΛΑΖΕΙ το email — αλλιώς ο επόμενος σύνδεσμος φεύγει σε ξένο γραμματοκιβώτιο', async () => {
      const owner = getContext(env(), 'same_tenant_user');
      await assertFails(owner.firestore().collection(COLLECTION).doc(DOC_ID).update({ email: 'attacker@example.com' }));
    });

    it('🔴 ούτε δηλώνει ότι ο επαγγελματίας «άνοιξε λογαριασμό» (ένωση Φ4)', async () => {
      const owner = getContext(env(), 'same_tenant_user');
      await assertFails(owner.firestore().collection(COLLECTION).doc(DOC_ID).update({ claimedCompanyId: 'comp_forged_0001' }));
    });

    it('ούτε σβήνει — η εγγραφή κρατά το ιστορικό των αναθέσεων', async () => {
      const owner = getContext(env(), 'same_tenant_user');
      await assertFails(owner.firestore().collection(COLLECTION).doc(DOC_ID).delete());
    });
  });
});
