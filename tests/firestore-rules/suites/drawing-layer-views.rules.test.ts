/**
 * Firestore Rules — `drawing_layer_views` collection (ADR-340, επίπεδα σχεδίου στο gallery)
 *
 * Pattern: prefixed ownership — docId == 'dlview_' + auth.uid + '_' + fileId — plus the document's own `userId`, plus
 * shape validation (`isValidDrawingLayerViews`: hasOnly · userId == uid · bounded `current.hidden` / `views`).
 *
 * Seed doc: docId = 'dlview_' + PERSONA_CLAIMS.same_tenant_user.uid + '_' + FILE_ID.
 *   - same_tenant_user × get/update/delete → allow
 *   - all others × all ops → deny (docId / userId mismatch or not authenticated)
 *   - list → deny for all (`allow list: if false`)
 *   - create → deny for all (harness fresh docId != any dlview_<uid>_<fileId>)
 *
 * The regression block exercises what the matrix cannot: the real first write (a `merge` set on the owner's own doc id),
 * the «reset to document state» write, and the shape / identity refusals.
 */

import { initEmulator, teardownEmulator, resetData } from '../_harness/emulator';
import { getContext } from '../_harness/auth-contexts';
import { assertCell, expectAllow, expectDeny, type AssertTarget } from '../_harness/assertions';
import { seedDrawingLayerViews } from '../_harness/seed-helpers-users';
import { FIRESTORE_RULES_COVERAGE } from '../_registry/coverage-manifest';
import { PERSONA_CLAIMS } from '../_registry/personas';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';

export const COVERAGE = FIRESTORE_RULES_COVERAGE.find(
  (c) => c.collection === 'drawing_layer_views',
)!;

const OWNER_UID = PERSONA_CLAIMS.same_tenant_user.uid;
const FILE_ID = 'file_ad5ed471-4a3e-410e-987a-8a13c8d82327';
const OWN_DOC_ID = `dlview_${OWNER_UID}_${FILE_ID}`;
const HIDDEN = [{ layerId: '19R', layerName: 'Pinakas-Syntetagmenon' }];

function hiddenRefs(count: number): { layerId: string; layerName: string }[] {
  return Array.from({ length: count }, (_, i) => ({ layerId: `${i}R`, layerName: `Layer ${i}` }));
}

describe('drawing_layer_views.rules — prefixed ownership (ownerOnlyMatrix)', () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => { env = await initEmulator(); });
  afterAll(async () => { await teardownEmulator(env); });
  afterEach(async () => { await resetData(env); });

  for (const cell of COVERAGE.matrix) {
    describe(`${cell.persona} × ${cell.operation}`, () => {
      it(`should ${cell.outcome}${cell.reason ? ` (${cell.reason})` : ''}`, async () => {
        await seedDrawingLayerViews(env, OWN_DOC_ID, OWNER_UID, FILE_ID);
        const ctx = getContext(env, cell.persona);
        const target: AssertTarget = {
          collection: 'drawing_layer_views',
          docId: OWN_DOC_ID,
          data: { current: { hidden: HIDDEN, updatedAt: 2 }, updatedAt: new Date() },
          createData: { userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1 },
        };
        await assertCell(ctx, cell, target);
      });
    });
  }

  describe('own-doc regression (the real client path)', () => {
    function refOf(docId: string) {
      return getContext(env, 'same_tenant_user').firestore().collection('drawing_layer_views').doc(docId);
    }

    it('first write = merge set on dlview_<own uid>_<file> → allow', async () => {
      await expectAllow(refOf(OWN_DOC_ID).set(
        { userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1, current: { hidden: HIDDEN, updatedAt: 1 } },
        { merge: true },
      ));
    });

    it('named view as a map leaf → allow', async () => {
      await expectAllow(refOf(OWN_DOC_ID).set(
        {
          userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1,
          views: { dlv_1: { name: 'Μόνο κτίριο', hidden: HIDDEN, createdAt: 1, updatedAt: 1 } },
        },
        { merge: true },
      ));
    });

    it('reset to document state (no `current`) on the seeded doc → allow', async () => {
      await seedDrawingLayerViews(env, OWN_DOC_ID, OWNER_UID, FILE_ID);
      await expectAllow(refOf(OWN_DOC_ID).set({ userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1, views: {} }));
    });

    it('doc id of another file than the payload says → deny', async () => {
      await expectDeny(refOf(`dlview_${OWNER_UID}_file_other`).set(
        { userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1 },
      ));
    });

    it('raw uid + file as doc id (no prefix) → deny', async () => {
      await expectDeny(refOf(`${OWNER_UID}_${FILE_ID}`).set({ userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1 }));
    });

    it('userId of another person → deny', async () => {
      await expectDeny(refOf(OWN_DOC_ID).set({ userId: 'someone-else', fileId: FILE_ID, schemaVersion: 1 }));
    });

    it('unknown top-level field → deny', async () => {
      await expectDeny(refOf(OWN_DOC_ID).set({ userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1, tracking: true }));
    });

    it('current.hidden beyond the 2000 bound → deny', async () => {
      await expectDeny(refOf(OWN_DOC_ID).set({
        userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1, current: { hidden: hiddenRefs(2001), updatedAt: 1 },
      }));
    });

    it('views beyond the 25 bound → deny', async () => {
      const views = Object.fromEntries(Array.from({ length: 26 }, (_, i) => [
        `dlv_${i}`, { name: `Όψη ${i}`, hidden: HIDDEN, createdAt: 1, updatedAt: 1 },
      ]));
      await expectDeny(refOf(OWN_DOC_ID).set({ userId: OWNER_UID, fileId: FILE_ID, schemaVersion: 1, views }));
    });
  });
});
