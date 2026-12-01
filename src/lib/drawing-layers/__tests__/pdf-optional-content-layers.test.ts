/**
 * ADR-955 — ο προσαρμογέας PDF (OCG): `/Order` → δέντρο, κατάσταση εγγράφου, εφαρμογή επιλογής, μετρητές σημαδιών.
 * Το `OptionalContentConfig` του pdf.js αναπαράγεται από ψεύτικο με την ίδια επιφάνεια (`PdfOptionalContentSource`).
 */

import {
  applyPdfHiddenLayers, isPdfContentVisible, pdfDocumentHiddenKeys, pdfLayerMarkCounts, pdfLayerTree,
  pdfOwnerLayerKey, withContentCounts, type PdfOptionalContentSource,
} from '../pdf-optional-content-layers';

type Order = ReturnType<PdfOptionalContentSource['getOrder']>;

function fakeSource(
  groups: Record<string, { name: string | null; visible: boolean }>, order: Order,
): PdfOptionalContentSource {
  const state = Object.fromEntries(Object.entries(groups).map(([id, g]) => [id, { ...g }]));
  return {
    getOrder: () => order,
    getGroups: () => state,
    isVisible: (tag) => (tag.type === 'OCG' && tag.id ? state[tag.id]?.visible ?? true : true),
    setVisibility: (id, visible) => { if (state[id]) state[id].visible = visible; },
    getHash: () => Object.entries(state).map(([id, g]) => `${id}:${g.visible ? 1 : 0}`).join('|'),
  };
}

const GROUPS = {
  '1R': { name: 'ΑΠΟΤ_ΚΤΙΡΙΟ', visible: true },
  '2R': { name: 'ΠΕΡΙΦΡΑΞΗ', visible: false },
  '3R': { name: 'Pinakas-Syntetagmenon', visible: true },
  '4R': { name: null, visible: true },
};

describe('pdf-optional-content-layers', () => {
  it('το `/Order` γίνεται δέντρο: ομάδα με παιδιά, φύλλα στη ρίζα, όνομα από το OCG (ή το id)', () => {
    const tree = pdfLayerTree(fakeSource(GROUPS, [{ name: 'ΚΤΙΡΙΟ', order: ['1R', '2R'] }, '3R', '4R']));
    expect(tree.map((n) => n.name)).toEqual(['ΚΤΙΡΙΟ', 'Pinakas-Syntetagmenon', '4R']);
    expect(tree[0].key).toBe('group:/0');
    expect(tree[0].children.map((c) => c.key)).toEqual(['1R', '2R']);
  });

  it('ομάδα `name: null` (OCG εκτός `/Order`) ⇒ τα παιδιά της στη ρίζα· άδεια ομάδα και άγνωστο id ⇒ τίποτα', () => {
    const tree = pdfLayerTree(fakeSource(GROUPS, [
      { name: null, order: ['1R'] }, { name: 'ΑΔΕΙΑ', order: ['9R'] }, '9R',
    ]));
    expect(tree.map((n) => n.key)).toEqual(['1R']);
  });

  it('χωρίς `/Order` ⇒ επίπεδη λίστα των groups· χωρίς groups ⇒ κενό', () => {
    expect(pdfLayerTree(fakeSource(GROUPS, null)).map((n) => n.key)).toEqual(['1R', '2R', '3R', '4R']);
    expect(pdfLayerTree({ ...fakeSource({}, null), getGroups: () => null })).toEqual([]);
  });

  it('κατάσταση εγγράφου = τα OCG που το ίδιο το PDF κρατά σβηστά', () => {
    expect([...pdfDocumentHiddenKeys(fakeSource(GROUPS, null))]).toEqual(['2R']);
  });

  it('εφαρμογή επιλογής: γράφει ΚΑΘΕ group και λέει αν άλλαξε η ορατότητα', () => {
    const source = fakeSource(GROUPS, null);
    expect(applyPdfHiddenLayers(source, new Set(['1R']))).toBe(true);
    expect([...pdfDocumentHiddenKeys(source)]).toEqual(['1R']);
    expect(applyPdfHiddenLayers(source, new Set(['1R']))).toBe(false);
  });

  it('ορατό = ΚΑΘΕ OCG της αλυσίδας ορατό· χωρίς αλυσίδα ⇒ ορατό', () => {
    const source = fakeSource(GROUPS, null);
    expect(isPdfContentVisible(source, null)).toBe(true);
    expect(isPdfContentVisible(source, [{ type: 'OCG', id: '1R' }, { type: 'OCG', id: '3R' }])).toBe(true);
    expect(isPdfContentVisible(source, [{ type: 'OCG', id: '1R' }, { type: 'OCG', id: '2R' }])).toBe(false);
  });

  it('κάτοχος = το ΕΣΩΤΕΡΙΚΟ OCG· OCMD ή κενό ⇒ κανένας', () => {
    expect(pdfOwnerLayerKey([{ type: 'OCG', id: '1R' }, { type: 'OCG', id: '3R' }])).toBe('3R');
    expect(pdfOwnerLayerKey([{ type: 'OCMD', ids: ['1R'] }])).toBeNull();
    expect(pdfOwnerLayerKey([])).toBeNull();
    expect(pdfOwnerLayerKey(undefined)).toBeNull();
  });

  it('μετρητές: σημάδια ανά κάτοχο, και η ομάδα αθροίζει τα παιδιά της', () => {
    const counts = pdfLayerMarkCounts([
      [{ type: 'OCG', id: '1R' }], [{ type: 'OCG', id: '1R' }], [{ type: 'OCMD' }], [],
    ]);
    expect([...counts.entries()]).toEqual([['1R', 2]]);
    const tree = withContentCounts(
      pdfLayerTree(fakeSource(GROUPS, [{ name: 'ΚΤΙΡΙΟ', order: ['1R', '2R'] }, '3R'])), counts,
    );
    expect(tree[0].contentCount).toBe(2);
    expect(tree[0].children.map((c) => c.contentCount)).toEqual([2, 0]);
    expect(tree[1].contentCount).toBe(0);
  });
});
