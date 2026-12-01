/**
 * ADR-955 Δ16 — η «Description» του AutoCAD (XDATA `AcAecLayerStandard`, 2ο `1000`) φτάνει από το αρχείο μέχρι τον
 * πίνακα «Επίπεδα» του gallery, και η αναζήτηση τη βρίσκει. Κενή περιγραφή (μετρημένη στο τοπογραφικό του έργου) = καμία.
 */

import { describe, it, expect } from '@jest/globals';
import { autocadLayerDescriptionOf } from '../dxf-layer-description';
import { parseLayerColors } from '../dxf-table-parsers';
import { parseLayerTable } from '../dxf-layer-table-parser';
import { DxfSceneBuilder } from '../dxf-scene-builder';
import { dxfLayerTree } from '@/lib/drawing-layers/dxf-scene-layers';
import { filterLayerTree } from '@/lib/drawing-layers/drawing-layer-model';
import { writeLayerTable } from '../dxf-layer-table-writer';
import { EXPORT_APPID_NAMES } from '../../export/core/dxf-ascii-tables-writer';

const DESC = 'Ισοϋψείς καμπύλες';

/** Η μορφή που γράφει το AutoCAD (όπως και το ezdxf `Layer.description`). */
const acadXdata = (description: string) => ['1001', 'AcAecLayerStandard', '1000', '', '1000', description];

function layerTable(...entries: string[][]): string[] {
  return [
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', String(entries.length),
    ...entries.flatMap(e => ['0', 'LAYER', ...e]),
    '0', 'ENDTAB', '0', 'ENDSEC',
  ];
}

const pairsOf = (flat: string[]) => {
  const out: { code: string; value: string }[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push({ code: flat[i], value: flat[i + 1] });
  return out;
};

describe('autocadLayerDescriptionOf', () => {
  it('διαβάζει το 2ο 1000 του AcAecLayerStandard', () => {
    expect(autocadLayerDescriptionOf(pairsOf(['2', 'ISO', ...acadXdata(DESC)]))).toBe(DESC);
  });
  it('κενή περιγραφή (σχήμα του πραγματικού τοπογραφικού) ⇒ undefined', () => {
    expect(autocadLayerDescriptionOf(pairsOf(['2', 'ISO', ...acadXdata('')]))).toBeUndefined();
  });
  it('1000 άλλης εφαρμογής δεν διαβάζεται ως περιγραφή', () => {
    expect(autocadLayerDescriptionOf(pairsOf(['1001', 'OtherApp', '1000', 'x', '1000', 'ΟΧΙ']))).toBeUndefined();
  });
});

describe('εισαγωγή ⇒ σκηνή ⇒ πίνακας', () => {
  it('parseLayerColors (η πόρτα της εισαγωγής) κρατά την περιγραφή', () => {
    expect(parseLayerColors(layerTable(['2', 'ISO', '62', '7', ...acadXdata(DESC)]))['ISO'].description).toBe(DESC);
  });

  it('parseLayerTable: εφεδρεία στο AcAec, προτεραιότητα στο NestorLayerMeta', () => {
    const [acad] = parseLayerTable(layerTable(['2', 'A', '62', '7', ...acadXdata(DESC)])).layers;
    expect(acad.description).toBe(DESC);
    const [ours] = parseLayerTable(layerTable(
      ['2', 'B', '62', '7', ...acadXdata(DESC), '1001', 'NestorLayerMeta', '1000', 'description=Δική μας'],
    )).layers;
    expect(ours.description).toBe('Δική μας');
  });

  it('η σκηνή του builder (και το layer «0») κουβαλά την περιγραφή μέχρι το δέντρο του gallery', () => {
    const content = [
      ...layerTable(['2', '0', '62', '7', ...acadXdata('Βασικό')], ['2', 'ISO_ON_OFF', '62', '7', ...acadXdata(DESC)]),
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LINE', '8', 'ISO_ON_OFF', '10', '0', '20', '0', '11', '10', '21', '10',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n');
    const scene = DxfSceneBuilder.buildScene(content, 'mm');
    const tree = dxfLayerTree(scene.layersById, null);
    expect(tree.find(n => n.name === 'ISO_ON_OFF')?.description).toBe(DESC);
    expect(tree.find(n => n.name === '0')?.description).toBe('Βασικό');
    expect(filterLayerTree(tree, 'ισοϋψεις').map(n => n.name)).toEqual(['ISO_ON_OFF']);
  });

  it('χωρίς περιγραφή ⇒ κανένα πεδίο στον κόμβο', () => {
    const scene = DxfSceneBuilder.buildScene([
      ...layerTable(['2', 'L', '62', '7']),
      '0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'L', '10', '0', '20', '0', '11', '1', '21', '1',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n'), 'mm');
    expect(dxfLayerTree(scene.layersById, null).find(n => n.name === 'L')).not.toHaveProperty('description');
  });
});

describe('εξαγωγή ⇒ AutoCAD', () => {
  const sceneLayer = () => {
    const scene = DxfSceneBuilder.buildScene([
      ...layerTable(['2', 'ISO', '62', '7', ...acadXdata(DESC)]),
      '0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'ISO', '10', '0', '20', '0', '11', '1', '21', '1',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n'), 'mm');
    return Object.values(scene.layersById).find(l => l.name === 'ISO')!;
  };

  it('ο writer γράφει το AcAecLayerStandard στη μορφή του AutoCAD (1000 "" · 1000 <περιγραφή>)', () => {
    const tokens = writeLayerTable({ layers: [sceneLayer()], customLinetypes: [] });
    expect(tokens.join('\n')).toContain(['1001', 'AcAecLayerStandard', '1000', '', '1000', DESC].join('\n'));
    expect(autocadLayerDescriptionOf(pairsOf(tokens))).toBe(DESC);
  });

  it('round-trip: η επανεισαγωγή δίνει την ίδια περιγραφή, και το APPID δηλώνεται', () => {
    const tokens = writeLayerTable({ layers: [sceneLayer()], customLinetypes: [] });
    expect(parseLayerTable(tokens).layers.find(l => l.name === 'ISO')?.description).toBe(DESC);
    expect(EXPORT_APPID_NAMES).toContain('AcAecLayerStandard');
  });

  it('χωρίς περιγραφή ⇒ κανένα AcAecLayerStandard', () => {
    const scene = DxfSceneBuilder.buildScene([
      ...layerTable(['2', 'L', '62', '7']),
      '0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'L', '10', '0', '20', '0', '11', '1', '21', '1',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n'), 'mm');
    const layer = Object.values(scene.layersById).find(l => l.name === 'L')!;
    expect(writeLayerTable({ layers: [layer], customLinetypes: [] })).not.toContain('AcAecLayerStandard');
  });
});
