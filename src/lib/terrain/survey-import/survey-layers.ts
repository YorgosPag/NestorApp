/**
 * @fileoverview **Ποια layers ενός DXF κρατούν υψόμετρα — απογραφή, πρόταση με αιτιολόγηση, επιλογή** (ADR-920 §14.15).
 * @related ./dxf-survey-points (`spots`: layer + πηγή κάθε σημείου) · ./survey-layer-config (οι ρίζες) ·
 *   ./survey-points (η επιλογή γίνεται σημεία) · ../plot-outline/plot-outline-ranking (`layerEvidence`, ίδιο μοτίβο)
 * @module lib/terrain/survey-import/survey-layers
 *
 * 🔴 **Γιατί υπάρχει**: ο αναγνώστης παίρνει ως υψόμετρο **κάθε αριθμητικό TEXT** (σωστά: δεν ξέρει τι σημαίνει). Ένα
 *   τοπογραφικό όμως γράφει και ΚΑΕΚ, κλίμακα, πεδία πινακίδας. Μετρημένο: ένα ΚΑΕΚ ⇒ z = 1,9e14 mm ⇒ απορρίφθηκε όλο το αρχείο.
 *
 * 🔑 **Όπως οι μεγάλοι, και ένα βήμα πιο πέρα**: σε Civil 3D, Carlson, TBC και Bentley ο άνθρωπος ορίζει το σύνολο (layer ή
 *   φίλτρο), και η **υποδιαστολή** είναι ο κλασικός δείκτης υψομέτρου («text decimal point»). Κανείς τους δεν προτείνει,
 *   κανείς δεν αιτιολογεί, κανείς δεν λέει τι έμεινε έξω. Εδώ: **μετρημένη πρόταση με λόγο ανά layer**, που ο άνθρωπος επιβεβαιώνει.
 *
 * Κανόνας πρότασης (ντετερμινιστικός, ένας):
 *   (α) υπάρχουν layers με όνομα υψομέτρων ή με μετρημένο Z (POINT) ⇒ **μόνο** αυτά·
 *   (β) αλλιώς: όλα, εκτός από όσα έχουν ξένο όνομα ή μόνο ακέραιες ετικέτες·
 *   (γ) layer με ξένο όνομα δεν προτείνεται **ποτέ** (υπερισχύει της (α)).
 *
 * 🔑 **Προθέματα ετικετών (μοτίβο Carlson «Prefix Filter»)**: μέσα στο ίδιο layer ο τοπογράφος γράφει οικογένειες
 *   (`Ηκρ.=` κράσπεδο · `Η=` έδαφος). Η απογραφή τις μετρά, ο άνθρωπος βγάζει όποια δεν θέλει. Προεπιλογή = **όλες μέσα**,
 *   όπως στο Carlson (κενό φίλτρο) και στο Civil 3D (κάθε επιλεγμένο κείμενο): όλες είναι μετρημένα υψόμετρα.
 *
 * Καθαρό: κανένα I/O, δεν πετά. Οι τιμές z είναι σε ΜΟΝΑΔΕΣ ΣΧΕΔΙΟΥ (η μονάδα είναι άλλη απόφαση, `survey-points`).
 */

import { normalizeForLabelMatch } from '@/utils/greek-text';

import type { TopoPoint } from '../terrain-types';
import type { DxfSurveyScan, DxfSurveySpot } from './dxf-survey-points';
import { surveyOutlierSpots } from './survey-elevation-outliers';
import { SURVEY_ELEVATION_LAYER_STEMS, SURVEY_FOREIGN_LAYER_STEMS } from './survey-layer-config';

/** Γιατί ένα layer προτείνεται ή μένει έξω — μία λέξη ανά λόγο που η οθόνη μεταφράζει. */
export type SurveyLayerEvidence = 'name-elevation' | 'name-foreign' | 'surveyed-z' | 'integer-labels';

export interface SurveyLayerCensus {
  readonly layer: string;
  /** Όλα τα υψόμετρα του layer (POINT με Z + αριθμητικά TEXT). */
  readonly spots: number;
  /** POINT με γραμμένο Z — μετρημένο έδαφος, όχι ετικέτα. */
  readonly surveyedZ: number;
  readonly labels: number;
  /** Ετικέτες με υποδιαστολή (`.` ή `,` ανάμεσα σε ψηφία). */
  readonly decimalLabels: number;
  /** Οι οικογένειες ετικετών του layer, κατά πλήθος (κενό όταν δεν έχει ετικέτες). */
  readonly prefixes: readonly SurveyPrefixCount[];
  /** Εύρος z, ΜΟΝΑΔΕΣ ΣΧΕΔΙΟΥ. */
  readonly zMin: number;
  readonly zMax: number;
  /** Ακραία υψόμετρα του layer (`survey-elevation-outliers`), ΜΟΝΑΔΕΣ ΣΧΕΔΙΟΥ, με τη σειρά του αρχείου. */
  readonly outlierZ: readonly number[];
  readonly evidence: readonly SurveyLayerEvidence[];
  readonly proposed: boolean;
}

/**
 * **Η απόφαση του ανθρώπου για ένα DXF**: ποια layers, ποια προθέματα ετικετών μένουν έξω, και αν κρατά τα ακραία. Η πρόταση
 * ({@link proposedDxfSurveyChoice}) = τα προτεινόμενα layers, όλα τα προθέματα, ακραία **εκτός** — δηλωμένα, ποτέ σιωπηλά.
 */
export interface DxfSurveyChoice {
  readonly layers: readonly string[];
  /** Προθέματα ετικετών που ο άνθρωπος έβγαλε (`''` = οι γυμνοί αριθμοί). Αποκλεισμός, ώστε ό,τι νέο φέρει ένα αρχείο να μπαίνει. */
  readonly excludedPrefixes: readonly string[];
  readonly includeOutliers: boolean;
}

/** Μια οικογένεια ετικετών: το πρόθεμα όπως γράφτηκε και πόσα υψόμετρα το φέρουν. */
export interface SurveyPrefixCount {
  readonly prefix: string;
  readonly spots: number;
}

/** Υποδιαστολή ανάμεσα σε ψηφία — «12.47» ή «12,47»· όχι «12.» ή «.5». */
const DECIMAL_LABEL = /\d[.,]\d/;

const elevationKeys = SURVEY_ELEVATION_LAYER_STEMS.map(normalizeForLabelMatch);
const foreignKeys = SURVEY_FOREIGN_LAYER_STEMS.map(normalizeForLabelMatch);

function nameEvidence(layer: string): SurveyLayerEvidence | null {
  const key = normalizeForLabelMatch(layer);
  if (foreignKeys.some((stem) => key.includes(stem))) return 'name-foreign';
  return elevationKeys.some((stem) => key.includes(stem)) ? 'name-elevation' : null;
}

interface LayerTally {
  spots: number;
  surveyedZ: number;
  labels: number;
  decimalLabels: number;
  prefixes: Map<string, number>;
  zMin: number;
  zMax: number;
  outlierZ: number[];
}

function tally(spots: readonly DxfSurveySpot[], outliers: ReadonlySet<DxfSurveySpot>): Map<string, LayerTally> {
  const byLayer = new Map<string, LayerTally>();
  for (const spot of spots) {
    const entry = byLayer.get(spot.layer) ?? {
      spots: 0, surveyedZ: 0, labels: 0, decimalLabels: 0, prefixes: new Map<string, number>(), zMin: Infinity, zMax: -Infinity, outlierZ: [],
    };
    const z = spot.point.z ?? 0;
    entry.spots += 1;
    entry.zMin = Math.min(entry.zMin, z);
    entry.zMax = Math.max(entry.zMax, z);
    if (outliers.has(spot)) entry.outlierZ.push(z);
    if (spot.from === 'point') entry.surveyedZ += 1;
    else {
      entry.labels += 1;
      if (DECIMAL_LABEL.test(spot.label ?? '')) entry.decimalLabels += 1;
      const prefix = spot.prefix ?? '';
      entry.prefixes.set(prefix, (entry.prefixes.get(prefix) ?? 0) + 1);
    }
    byLayer.set(spot.layer, entry);
  }
  return byLayer;
}

/** Πλήθη → λίστα, κατά πλήθος και μετά κατά πρόθεμα (ντετερμινιστικό). */
function prefixCountsOf(counts: ReadonlyMap<string, number>): SurveyPrefixCount[] {
  return [...counts].map(([prefix, spots]) => ({ prefix, spots }))
    .sort((a, b) => b.spots - a.spots || a.prefix.localeCompare(b.prefix));
}

function evidenceOf(layer: string, entry: LayerTally): SurveyLayerEvidence[] {
  const evidence: SurveyLayerEvidence[] = [];
  const name = nameEvidence(layer);
  if (name !== null) evidence.push(name);
  if (entry.surveyedZ > 0) evidence.push('surveyed-z');
  if (entry.labels > 0 && entry.decimalLabels === 0) evidence.push('integer-labels');
  return evidence;
}

const isForeign = (evidence: readonly SurveyLayerEvidence[]): boolean => evidence.includes('name-foreign');
const isStrong = (evidence: readonly SurveyLayerEvidence[]): boolean =>
  !isForeign(evidence) && (evidence.includes('name-elevation') || evidence.includes('surveyed-z'));

/** Ο ΕΝΑΣ κανόνας πρότασης (α · β · γ της κεφαλίδας). */
function proposedLayers(rows: readonly { layer: string; evidence: readonly SurveyLayerEvidence[] }[]): Set<string> {
  const strong = rows.filter((row) => isStrong(row.evidence));
  if (strong.length > 0) return new Set(strong.map((row) => row.layer));
  return new Set(rows.filter((row) => !isForeign(row.evidence) && !row.evidence.includes('integer-labels')).map((row) => row.layer));
}

/**
 * **Η απογραφή των layers, με την πρόταση.** Σειρά: πρώτα τα προτεινόμενα, μετά κατά πλήθος υψομέτρων, μετά κατά όνομα —
 * ο άνθρωπος βλέπει πρώτα ό,τι θα δημοσιευτεί.
 */
export function surveyLayerCensusOf(scan: DxfSurveyScan): SurveyLayerCensus[] {
  const rows = [...tally(scan.spots, surveyOutlierSpots(scan))].map(([layer, entry]) => ({ layer, entry, evidence: evidenceOf(layer, entry) }));
  const proposed = proposedLayers(rows);
  return rows
    .map(({ layer, entry, evidence }) => ({
      layer, ...entry, prefixes: prefixCountsOf(entry.prefixes), evidence, proposed: proposed.has(layer),
    }))
    .sort((a, b) => Number(b.proposed) - Number(a.proposed) || b.spots - a.spots || a.layer.localeCompare(b.layer));
}

/** Τα προτεινόμενα layers — η αρχική επιλογή της φόρμας ΚΑΙ ό,τι μετρά ο διακομιστής (ένας κανόνας, δύο αναγνώστες). */
export function proposedSurveyLayers(scan: DxfSurveyScan): readonly string[] {
  return surveyLayerCensusOf(scan).filter((row) => row.proposed).map((row) => row.layer);
}

/** Η αρχική απόφαση της φόρμας ΚΑΙ ό,τι μετρά ο διακομιστής: προτεινόμενα layers, όλα τα προθέματα, ακραία εκτός. */
export function proposedDxfSurveyChoice(scan: DxfSurveyScan): DxfSurveyChoice {
  return { layers: proposedSurveyLayers(scan), excludedPrefixes: [], includeOutliers: false };
}

/**
 * Οι οικογένειες ετικετών των **επιλεγμένων** layers, ενωμένες — ό,τι η φόρμα δίνει να διαλέξει ο άνθρωπος. Μία μόνο
 * οικογένεια ⇒ τίποτα να διαλέξει (η οθόνη σιωπά).
 */
export function surveyPrefixCensusOf(census: readonly SurveyLayerCensus[], choice: DxfSurveyChoice): SurveyPrefixCount[] {
  const chosen = new Set(choice.layers);
  const totals = new Map<string, number>();
  for (const row of census) {
    if (!chosen.has(row.layer)) continue;
    for (const { prefix, spots } of row.prefixes) totals.set(prefix, (totals.get(prefix) ?? 0) + spots);
  }
  return prefixCountsOf(totals);
}

/** Τα σημεία της απόφασης, ΜΟΝΑΔΕΣ ΣΧΕΔΙΟΥ, με τη σειρά του αρχείου. */
export function surveyPointsOfChoice(scan: DxfSurveyScan, choice: DxfSurveyChoice): TopoPoint[] {
  const chosen = new Set(choice.layers);
  const excluded = new Set(choice.excludedPrefixes);
  const outliers = choice.includeOutliers ? new Set<DxfSurveySpot>() : surveyOutlierSpots(scan);
  return scan.spots
    .filter((spot) => chosen.has(spot.layer) && !(spot.prefix !== undefined && excluded.has(spot.prefix)) && !outliers.has(spot))
    .map((spot) => spot.point);
}
