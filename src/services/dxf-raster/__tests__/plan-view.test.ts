/**
 * ADR-922 §3.15 B0 — η όψη κάτοψης του server: είσοδοι, κλειστή ταξινόμηση, αποτύπωμα.
 */

import {
  DEFAULT_PLAN_VIEW_DIGEST,
  PLAN_VIEW_SETTING_ROLE,
  planViewOf,
} from '../plan-view';
import { readPlanViewSources, type PlanViewFirestore } from '../plan-view-sources';
import { resolveBimSettings } from '../../../subapps/dxf-viewer/config/bim-render-settings-types';
import { PEN_TABLE_MM } from '../../../subapps/dxf-viewer/config/bim-pen-table';
import { penTableOverridesFromUnknown } from '../../../subapps/dxf-viewer/config/bim-pen-table-types';

const NONE = { levelSettings: null, penOverrides: null };

describe('planViewOf — ουδέτερη όψη', () => {
  it('χωρίς επίπεδο και χωρίς πένες ⇒ προεπιλογές + το ουδέτερο αποτύπωμα', () => {
    const view = planViewOf(NONE);
    expect(view.settings).toEqual(resolveBimSettings(null));
    expect(view.penTable).toBe(PEN_TABLE_MM);
    expect(view.digest).toBe(DEFAULT_PLAN_VIEW_DIGEST);
    expect(view.digest).toMatch(/^[0-9a-f]{16}$/);
  });

  it('κακοσχηματισμένες είσοδοι δεν πετούν — πέφτουν στην προεπιλογή', () => {
    expect(planViewOf({ levelSettings: 'σκουπίδι', penOverrides: 42 }).digest).toBe(DEFAULT_PLAN_VIEW_DIGEST);
  });
});

describe('planViewOf — αποτύπωμα', () => {
  it('«πεδίο απόν» και «πεδίο = προεπιλογή» ⇒ ΙΔΙΟ αποτύπωμα (κανονική μορφή πριν το hash)', () => {
    const explicit = planViewOf({ levelSettings: { drawingScale: resolveBimSettings(null).drawingScale }, penOverrides: null });
    expect(explicit.digest).toBe(DEFAULT_PLAN_VIEW_DIGEST);
  });

  it('ρύθμιση κάτοψης ⇒ άλλο αποτύπωμα', () => {
    expect(planViewOf({ levelSettings: { drawingScale: 200 }, penOverrides: null }).digest).not.toBe(DEFAULT_PLAN_VIEW_DIGEST);
    expect(planViewOf({ levelSettings: { showReinforcement: true }, penOverrides: null }).digest).not.toBe(DEFAULT_PLAN_VIEW_DIGEST);
  });

  it('ρύθμιση μόνο του viewport (φόντο · γυαλί) ⇒ ΙΔΙΟ αποτύπωμα — καμία άσκοπη απόδοση', () => {
    const viewportOnly = planViewOf({
      levelSettings: { backgroundMode: 'dark', glassQuality: 'accurate', meshWireWidthPx: 3 },
      penOverrides: null,
    });
    expect(viewportOnly.digest).toBe(DEFAULT_PLAN_VIEW_DIGEST);
  });

  it('πένα εταιρείας ⇒ άλλο αποτύπωμα, και ο πίνακας τη φέρει', () => {
    const current = PEN_TABLE_MM[0][3];
    const other = PEN_TABLE_MM[15][5] === current ? PEN_TABLE_MM[0][0] : PEN_TABLE_MM[15][5];
    const view = planViewOf({ levelSettings: null, penOverrides: { 1: { 3: other } } });
    expect(view.penTable[0][3]).toBe(other);
    expect(view.digest).not.toBe(DEFAULT_PLAN_VIEW_DIGEST);
  });

  it('ντετερμινιστικό: η σειρά των κλειδιών του εγγράφου δεν μετρά', () => {
    const a = planViewOf({ levelSettings: { drawingScale: 50, planLinesOnly: true }, penOverrides: null });
    const b = planViewOf({ levelSettings: { planLinesOnly: true, drawingScale: 50 }, penOverrides: null });
    expect(a.digest).toBe(b.digest);
  });
});

describe('PLAN_VIEW_SETTING_ROLE — κλειστός πίνακας', () => {
  it('ταξινομεί ΚΑΘΕ πεδίο των επιλυμένων ρυθμίσεων, ούτε ένα παραπάνω', () => {
    expect(Object.keys(PLAN_VIEW_SETTING_ROLE).sort()).toEqual(Object.keys(resolveBimSettings(null)).sort());
  });
});

describe('penTableOverridesFromUnknown — μη έμπιστη είσοδος', () => {
  const valid = PEN_TABLE_MM[2][1];

  it('κρατά μόνο καλοσχηματισμένα κελιά', () => {
    expect(penTableOverridesFromUnknown({
      3: { 1: valid, 99: valid, x: valid, 2: 40, 4: Number.NaN },
      0: { 0: valid },
      17: { 0: valid },
      abc: { 0: valid },
    })).toEqual({ 3: { 1: valid } });
  });

  it('τίποτα χρήσιμο ⇒ null', () => {
    expect(penTableOverridesFromUnknown(null)).toBeNull();
    expect(penTableOverridesFromUnknown({ 1: { 0: 40 } })).toBeNull();
    expect(penTableOverridesFromUnknown('x')).toBeNull();
  });
});

/** Ψεύτικο Admin Firestore: καταγράφει τα ερωτήματα, απαντά από πίνακα. */
function fakeDb(levels: Array<{ id: string; data: Record<string, unknown> }>, pens: Record<string, unknown> | null) {
  const queries: Array<Array<[string, string]>> = [];
  const db: PlanViewFirestore = {
    collection: (name) => {
      const filters: Array<[string, string]> = [];
      const query = {
        where: (field: string, _op: '==', value: string) => { filters.push([field, value]); return query; },
        get: async () => {
          queries.push([...filters]);
          const hits = levels.filter((l) => filters.every(([f, v]) => l.data[f] === v));
          return { docs: hits.map((l) => ({ id: l.id, exists: true, data: () => l.data })) };
        },
        doc: (id: string) => ({
          get: async () => ({
            id,
            exists: name === 'dxf_viewer_pen_tables' && pens !== null,
            data: () => pens ?? undefined,
          }),
        }),
      };
      return query;
    },
  };
  return { db, queries };
}

describe('readPlanViewSources', () => {
  it('το επίπεδο ζητείται ΠΑΝΤΑ με φράχτη μισθωτή — ξένο επίπεδο στο ίδιο αρχείο δεν δίνει ρυθμίσεις', async () => {
    const { db, queries } = fakeDb([
      { id: 'lvl_foreign', data: { companyId: 'comp_B', sceneFileId: 'file_1', order: 0, bimRenderSettings: { drawingScale: 500 } } },
    ], null);
    const sources = await readPlanViewSources(db, 'comp_A', 'file_1');
    expect(sources.levelSettings).toBeNull();
    expect(queries[0]).toEqual([['companyId', 'comp_A'], ['sceneFileId', 'file_1']]);
  });

  it('πολλά επίπεδα ⇒ το μικρότερο `order` (ίδιος κανόνας με τον viewer)', async () => {
    const { db } = fakeDb([
      { id: 'lvl_b', data: { companyId: 'c', sceneFileId: 'f', order: 2, bimRenderSettings: { drawingScale: 200 } } },
      { id: 'lvl_a', data: { companyId: 'c', sceneFileId: 'f', order: 1, bimRenderSettings: { drawingScale: 50 } } },
    ], { overrides: { 1: { 0: PEN_TABLE_MM[0][0] } } });
    const sources = await readPlanViewSources(db, 'c', 'f');
    expect(sources.levelSettings).toEqual({ drawingScale: 50 });
    expect(sources.penOverrides).toEqual({ 1: { 0: PEN_TABLE_MM[0][0] } });
  });

  it('χωρίς companyId ⇒ ουδέτερη όψη, ΚΑΜΙΑ ανάγνωση', async () => {
    const { db, queries } = fakeDb([], null);
    expect(await readPlanViewSources(db, null, 'f')).toEqual(NONE);
    expect(queries).toHaveLength(0);
  });
});
