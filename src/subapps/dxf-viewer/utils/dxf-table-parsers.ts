/**
 * DXF Table Parsers — DIMSTYLE & LAYER
 *
 * State machine parsers for DXF TABLES section.
 * Extracted from DxfEntityParser class for SRP compliance (ADR-065 Phase 4).
 *
 * @module dxf-viewer/utils/dxf-table-parsers
 * @see dxf-entity-parser.ts - Main parser class
 */

import { getAciColor } from '../settings/standards/aci';
import { DXF_DEFAULT_LAYER } from '../config/layer-config';
import { isFrozenFlag, isLockedFlag } from './dxf-layer-flags';
import { dxfLayerTableEntries } from './dxf-layer-table-walk';
import { autocadLayerDescriptionOf } from './dxf-layer-description';
import type { DimStyleEntry, DimStyleMap, LayerColorEntry, LayerColorMap } from './dxf-parser-types';
import { DEFAULT_DIMSTYLE, STANDARD_DIMSTYLE_NAME } from './dxf-parser-types';

// ============================================================================
// DIMSTYLE TABLE PARSER
// ============================================================================

/**
 * Commit a partially-parsed LAYER entry into the colour map (N.18 — this ran
 * verbatim at both `ENDTAB` and the next `0/LAYER`). A negative ACI colour index
 * is AutoCAD's "layer off" encoding: magnitude is the colour, sign is visibility.
 * Το **πάγωμα** (group 70 bit 0) είναι ΞΕΧΩΡΙΣΤΟΣ μηχανισμός απόκρυψης — βλ. `dxf-layer-flags`.
 */
function flushLayerEntry(
  entry: Partial<LayerColorEntry>,
  into: LayerColorMap,
): void {
  if (!entry.name) return;
  const colorIndex = entry.colorIndex ?? 7;
  into[entry.name] = {
    name: entry.name,
    colorIndex: Math.abs(colorIndex),
    color: getAciColor(Math.abs(colorIndex)),
    // ΔΥΟ ανεξάρτητοι μηχανισμοί απόκρυψης — τα κρατάμε χωριστά, τα συνδυάζει ο
    // `isLayerRenderable` (config/layer-visibility). Folding τους σε ένα boolean θα έκρυβε
    // το layer αλλά θα εμφάνιζε λάθος εικονίδιο/κατάσταση στο panel και θα έσπαγε το LAYTHW.
    visible: colorIndex >= 0,
    frozen: entry.frozen ?? false,
    // Τρίτη, ανεξάρτητη ιδιότητα: **επεξεργασιμότητα**, όχι ορατότητα (group 70 bit 2).
    locked: entry.locked ?? false,
    ...(entry.description ? { description: entry.description } : {}),
  };
}

/** Apply DEFAULT_DIMSTYLE fallbacks to a partially-parsed style entry. */
function finalizeDimStyleEntry(s: Partial<DimStyleEntry>): DimStyleEntry {
  const d = DEFAULT_DIMSTYLE;
  return {
    name:              s.name ?? 'Standard',
    dimscale:          s.dimscale          ?? d.dimscale,
    dimasz:            s.dimasz            ?? d.dimasz,
    dimexo:            s.dimexo            ?? d.dimexo,
    dimdli:            s.dimdli            ?? d.dimdli,
    dimexe:            s.dimexe            ?? d.dimexe,
    dimrnd:            s.dimrnd            ?? d.dimrnd,
    dimtp:             s.dimtp             ?? d.dimtp,
    dimtm:             s.dimtm             ?? d.dimtm,
    dimtxt:            s.dimtxt            ?? d.dimtxt,
    dimcen:            s.dimcen            ?? d.dimcen,
    dimaltf:           s.dimaltf           ?? d.dimaltf,
    dimlfac:           s.dimlfac           ?? d.dimlfac,
    dimtfac:           s.dimtfac           ?? d.dimtfac,
    dimgap:            s.dimgap            ?? d.dimgap,
    dimaltrnd:         s.dimaltrnd         ?? d.dimaltrnd,
    dimtol:            s.dimtol            ?? d.dimtol,
    dimlim:            s.dimlim            ?? d.dimlim,
    dimtih:            s.dimtih            ?? d.dimtih,
    dimtoh:            s.dimtoh            ?? d.dimtoh,
    suppressExtLine1:  s.suppressExtLine1  ?? d.suppressExtLine1,
    suppressExtLine2:  s.suppressExtLine2  ?? d.suppressExtLine2,
    dimtad:            s.dimtad            ?? d.dimtad,
    dimzin:            s.dimzin            ?? d.dimzin,
    dimalt:            s.dimalt            ?? d.dimalt,
    dimaltd:           s.dimaltd           ?? d.dimaltd,
    dimtofl:           s.dimtofl           ?? d.dimtofl,
    dimtix:            s.dimtix            ?? d.dimtix,
    dimclrd:           s.dimclrd           ?? d.dimclrd,
    dimclre:           s.dimclre           ?? d.dimclre,
    dimclrt:           s.dimclrt           ?? d.dimclrt,
    dimadec:           s.dimadec           ?? d.dimadec,
    dimlunit:          s.dimlunit          ?? d.dimlunit,
    dimdec:            s.dimdec            ?? d.dimdec,
    dimtdec:           s.dimtdec           ?? d.dimtdec,
    dimaltu:           s.dimaltu           ?? d.dimaltu,
    dimaunit:          s.dimaunit          ?? d.dimaunit,
    dimdsep:           s.dimdsep           ?? d.dimdsep,
    dimtmove:          s.dimtmove          ?? d.dimtmove,
    suppressDimLine1:  s.suppressDimLine1  ?? d.suppressDimLine1,
    suppressDimLine2:  s.suppressDimLine2  ?? d.suppressDimLine2,
    dimtolj:           s.dimtolj           ?? d.dimtolj,
    dimatfit:          s.dimatfit          ?? d.dimatfit,
  };
}

/**
 * Τα ζεύγη (code, value) ενός DXF — **ένας** αναγνώστης, όχι δίδυμοι βρόχοι σε κάθε parser.
 *
 * Το DXF είναι ροή ζευγών «κωδικός ομάδας / τιμή» σε διαδοχικές γραμμές· ο τρόπος ανάγνωσης είναι
 * ίδιος για κάθε πίνακα (DIMSTYLE, LAYER, …) και δεν έχει λόγο να ξαναγράφεται. Το `break`/`continue`
 * του καταναλωτή δουλεύει ακριβώς όπως σε χειρόγραφο `for` (ADR-583 / N.18).
 */
function* dxfCodeValuePairs(lines: string[]): Generator<{ code: string; value: string }> {
  for (let i = 0; i < lines.length - 1; i += 2) {
    yield { code: lines[i].trim(), value: lines[i + 1]?.trim() || '' };
  }
}

/**
 * Parse DIMSTYLE table from TABLES section.
 *
 * Extracts DIMSTYLE variables for dimension rendering + roundtrip (ADR-362 H1).
 *
 * @param lines - All lines from DXF file
 * @returns Map of style names to their dimension properties
 */
export function parseDimStyles(lines: string[]): DimStyleMap {
  const dimStyles: DimStyleMap = {};

  let inTables = false;
  let inDimStyleTable = false;
  let inDimStyleEntry = false;
  let currentStyle: Partial<DimStyleEntry> = {};

  for (const { code, value } of dxfCodeValuePairs(lines)) {
    if (code === '2' && value === 'TABLES') {
      inTables = true;
      continue;
    }

    if (code === '0' && value === 'ENDSEC' && inTables) {
      break;
    }

    if (!inTables) continue;

    if (code === '2' && value === 'DIMSTYLE' && !inDimStyleTable) {
      inDimStyleTable = true;
      continue;
    }

    if (code === '0' && value === 'ENDTAB' && inDimStyleTable) {
      if (inDimStyleEntry && currentStyle.name) {
        dimStyles[currentStyle.name] = finalizeDimStyleEntry(currentStyle);
      }
      inDimStyleTable = false;
      inDimStyleEntry = false;
      continue;
    }

    if (!inDimStyleTable) continue;

    if (code === '0' && value === 'DIMSTYLE') {
      if (inDimStyleEntry && currentStyle.name) {
        dimStyles[currentStyle.name] = finalizeDimStyleEntry(currentStyle);
      }
      currentStyle = {};
      inDimStyleEntry = true;
      continue;
    }

    if (!inDimStyleEntry) continue;

    switch (code) {
      case '2':   currentStyle.name        = value; break;
      // Scale / geometry
      // ADR-362 R10: preserve 0 (annotative sentinel) — `||` was converting it
      // to the default (1), hiding the $DIMSCALE header value at import time.
      case '40':  { const _v = parseFloat(value); currentStyle.dimscale = Number.isFinite(_v) ? _v : DEFAULT_DIMSTYLE.dimscale; break; }
      case '41':  currentStyle.dimasz      = parseFloat(value) || DEFAULT_DIMSTYLE.dimasz; break;
      case '42':  currentStyle.dimexo      = parseFloat(value) || DEFAULT_DIMSTYLE.dimexo; break;
      case '43':  currentStyle.dimdli      = parseFloat(value) || DEFAULT_DIMSTYLE.dimdli; break;
      case '44':  currentStyle.dimexe      = parseFloat(value) || DEFAULT_DIMSTYLE.dimexe; break;
      case '45':  currentStyle.dimrnd      = parseFloat(value) || 0; break;
      case '47':  currentStyle.dimtp       = parseFloat(value) || 0; break;
      case '48':  currentStyle.dimtm       = -(parseFloat(value) || 0); break; // stored negative
      // Text
      case '140': currentStyle.dimtxt      = parseFloat(value) || DEFAULT_DIMSTYLE.dimtxt; break;
      case '141': currentStyle.dimcen      = parseFloat(value) || DEFAULT_DIMSTYLE.dimcen; break;
      case '143': currentStyle.dimaltf     = parseFloat(value) || DEFAULT_DIMSTYLE.dimaltf; break;
      case '144': currentStyle.dimlfac     = parseFloat(value) || DEFAULT_DIMSTYLE.dimlfac; break;
      case '146': currentStyle.dimtfac     = parseFloat(value) || DEFAULT_DIMSTYLE.dimtfac; break;
      case '147': currentStyle.dimgap      = parseFloat(value) || DEFAULT_DIMSTYLE.dimgap; break;
      case '148': currentStyle.dimaltrnd   = parseFloat(value) || 0; break;
      // Flags
      case '71':  currentStyle.dimtol      = value === '1'; break;
      case '72':  currentStyle.dimlim      = value === '1'; break;
      case '73':  currentStyle.dimtih      = value !== '0'; break;
      case '74':  currentStyle.dimtoh      = value !== '0'; break;
      case '75':  currentStyle.suppressExtLine1 = value === '1'; break;
      case '76':  currentStyle.suppressExtLine2 = value === '1'; break;
      case '77':  currentStyle.dimtad      = parseInt(value, 10) || 0; break;
      case '78':  currentStyle.dimzin      = parseInt(value, 10) || 0; break;
      // Alternate / color
      case '170': currentStyle.dimalt      = value === '1'; break;
      case '171': currentStyle.dimaltd     = parseInt(value, 10) || DEFAULT_DIMSTYLE.dimaltd; break;
      case '172': currentStyle.dimtofl     = value === '1'; break;
      case '174': currentStyle.dimtix      = value === '1'; break;
      case '176': currentStyle.dimclrd     = parseInt(value, 10) || 0; break;
      case '177': currentStyle.dimclre     = parseInt(value, 10) || 0; break;
      case '178': currentStyle.dimclrt     = parseInt(value, 10) || 0; break;
      case '179': currentStyle.dimadec     = parseInt(value, 10) || 0; break;
      // Units
      case '270': currentStyle.dimlunit    = parseInt(value, 10) || DEFAULT_DIMSTYLE.dimlunit; break;
      case '271': currentStyle.dimdec      = parseInt(value, 10) || DEFAULT_DIMSTYLE.dimdec; break;
      case '272': currentStyle.dimtdec     = parseInt(value, 10) || DEFAULT_DIMSTYLE.dimtdec; break;
      case '273': currentStyle.dimaltu     = parseInt(value, 10) || DEFAULT_DIMSTYLE.dimaltu; break;
      case '275': currentStyle.dimaunit    = parseInt(value, 10) || 0; break;
      case '278': currentStyle.dimdsep     = parseInt(value, 10) || 46; break;
      case '279': currentStyle.dimtmove    = parseInt(value, 10) || 0; break;
      case '281': currentStyle.suppressDimLine1 = value === '1'; break;
      case '282': currentStyle.suppressDimLine2 = value === '1'; break;
      case '283': { const n = parseInt(value, 10); currentStyle.dimtolj = Number.isNaN(n) ? undefined : n; break; }
      case '289': currentStyle.dimatfit    = parseInt(value, 10) || DEFAULT_DIMSTYLE.dimatfit; break;
    }
  }

  // ADR-362 — the synthetic default is a **no-DIMSTYLE-table fallback**, not a
  // baseline. Seeding it up-front made it survive under the key `'Standard'`
  // whenever the file wrote `STANDARD` (AutoCAD's casing), and `dim-style-importer`
  // then elected that 2.5 paper-mm phantom as the ACTIVE style — every imported
  // dimension rendered ~29× too large while the file's own DIMTXT sat unused.
  // A file that declares its own styles is authoritative; invent nothing.
  if (Object.keys(dimStyles).length === 0) {
    dimStyles[STANDARD_DIMSTYLE_NAME] = { ...DEFAULT_DIMSTYLE };
  }

  const styleCount = Object.keys(dimStyles).length;
  if (styleCount > 1) {
    console.debug('📏 DXF DIMSTYLES parsed:', {
      count: styleCount,
      styles: Object.entries(dimStyles).map(([name, style]) => ({
        name,
        dimtxt: style.dimtxt,
        dimscale: style.dimscale
      }))
    });
  }

  return dimStyles;
}

// ============================================================================
// LAYER TABLE PARSER
// ============================================================================

/**
 * Parse LAYER table from TABLES section — LEGACY 2-field reader.
 *
 * @deprecated ADR-358 Phase 3 — superseded by `parseLayerTable()` in
 * `dxf-layer-table-parser.ts`, which emits full `SceneLayer[]` with the 11
 * DXF layer fields + scaffold round-trip. This wrapper is kept for the
 * `dxf-scene-builder.ts` legacy consumer until Phase 4 migrates the renderer
 * pipeline to consume `SceneLayer` directly.
 *
 * @param lines - All lines from DXF file
 * @returns Map of layer names to their color properties
 */
export function parseLayerColors(lines: string[]): LayerColorMap {
  const layerColors: LayerColorMap = {};

  layerColors[DXF_DEFAULT_LAYER] = {
    name: DXF_DEFAULT_LAYER,
    colorIndex: 7,
    color: getAciColor(7),
    visible: true,
    frozen: false,
    locked: false,
  };

  // Η ΔΙΑΣΧΙΣΗ ζει στο `dxf-layer-table-walk` (SSoT) — εδώ μένει μόνο η **ερμηνεία** των
  // ζευγών. Πριν, η ίδια μηχανή καταστάσεων ήταν αντιγραμμένη εδώ και στον πλήρη parser,
  // και είχε ήδη αποκλίνει (ο legacy έχανε την τελευταία εγγραφή σε αρχείο χωρίς `ENDTAB`).
  for (const pairs of dxfLayerTableEntries(lines)) {
    const currentLayer: Partial<LayerColorEntry> = {};
    for (const { code, value } of pairs) {
      switch (code) {
        case '2':
          currentLayer.name = value;
          break;
        case '62':
          currentLayer.colorIndex = parseInt(value, 10) || 7;
          break;
        // 🔴 Ο ΔΕΥΤΕΡΟΣ ΜΗΧΑΝΙΣΜΟΣ ΑΠΟΚΡΥΨΗΣ (2026-07-29). Ο reader διάβαζε **μόνο** `2` και
        // `62`, οπότε κάθε **παγωμένο** layer περνούσε ως ορατό. Μετρημένο στο
        // `47_ergasia.dxf`: 8 παγωμένα layers / ~700 οντότητες που το AutoCAD **δεν δείχνει**
        // — μεταξύ τους το `pl` (60 οντότητες), frozen αλλά με **θετικό** χρώμα, οπότε ο
        // έλεγχος προσήμου του 62 δεν το έπιανε ποτέ.
        // Το ΙΔΙΟ group 70 κουβαλά ΚΑΙ το κλείδωμα (bit 2) — άλλη ερώτηση, άλλο bit: το πάγωμα
        // αφορά **ορατότητα**, το κλείδωμα **επεξεργασιμότητα**. Ο πλήρης parser
        // (`dxf-layer-table-parser`) ρωτούσε ήδη και τα δύο· εδώ ρωτιόταν μόνο το πρώτο, οπότε
        // το `registerLayer` κατέληγε να γράφει καρφωτά `locked: false` — και το κλείδωμα του
        // αρχείου χανόταν, ακόμα και στο round-trip (ο writer ξέρει να το γράψει, απλώς δεν
        // υπήρχε τι να γράψει). Ίδιο σχήμα με το `frozen`: η μηχανή υπήρχε, ο writer έλειπε.
        case '70': {
          const flag = parseInt(value, 10);
          currentLayer.frozen = isFrozenFlag(flag);
          currentLayer.locked = isLockedFlag(flag);
          break;
        }
      }
    }
    // ADR-955 Δ16 — η «Description» του AutoCAD (XDATA), από τον ΕΝΑ αναγνώστη.
    currentLayer.description = autocadLayerDescriptionOf(pairs);
    flushLayerEntry(currentLayer, layerColors);
  }

  const layerCount = Object.keys(layerColors).length;
  if (layerCount > 0) {
    console.debug('🎨 DXF LAYER COLORS parsed:', {
      count: layerCount,
      layers: Object.entries(layerColors).map(([name, layer]) => ({
        name,
        colorIndex: layer.colorIndex,
        color: layer.color,
        visible: layer.visible,
        frozen: layer.frozen,
        locked: layer.locked,
      })),
    });
  }

  return layerColors;
}
