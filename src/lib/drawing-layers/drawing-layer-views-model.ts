/**
 * @fileoverview **Οι όψεις επιπέδων ενός σχεδίου για έναν άνθρωπο** — το σχήμα του εγγράφου `drawing_layer_views/{dlview_…}`
 *   και ο αμυντικός parser του (ADR-340). Τελευταία ορατότητα (`current`) + ονομασμένες όψεις (Bluebeam «Configurations»).
 * @related ./layer-visibility-state (`LayerRef`, ο κοινός πυρήνας με τον editor) · services/drawing-layer-views (μεταφορά) ·
 *   firestore.rules `isValidDrawingLayerViews` (ΙΔΙΑ όρια — αλλάζουν ΜΑΖΙ)
 * @module lib/drawing-layers/drawing-layer-views-model
 *
 * 🔑 **`current: null` = η κατάσταση του εγγράφου** (Acrobat «Reset to initial visibility»): δεν γράφεται «όλα ορατά» —
 *   δεν γράφεται τίποτα, και το ίδιο το αρχείο αποφασίζει (π.χ. ένα `/D /OFF` μένει κρυφό).
 * 🔑 **Ό,τι διαβάζεται, φιλτράρεται**: οι κανόνες δεν διατρέχουν χάρτη, άρα μια χαλασμένη όψη πετιέται εδώ, όχι στην οθόνη.
 */

import type { LayerRef } from './layer-visibility-state';

export const DRAWING_LAYER_VIEWS_SCHEMA_VERSION = 1;

/** Τα όρια — τα ΙΔΙΑ με το `isValidDrawingLayerViews` των κανόνων (25 όψεις · 2000 κρυφά). */
export const DRAWING_LAYER_VIEWS_LIMITS = {
  maxViews: 25,
  maxHidden: 2000,
  maxNameLength: 80,
} as const;

export interface DrawingLayerView {
  readonly id: string;
  readonly name: string;
  readonly hidden: readonly LayerRef[];
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface DrawingLayerViewsState {
  /** Η τελευταία ορατότητα του ανθρώπου — `null` = η κατάσταση του εγγράφου. */
  readonly current: readonly LayerRef[] | null;
  /** Οι ονομασμένες όψεις, κατά όνομα. */
  readonly views: readonly DrawingLayerView[];
}

export const EMPTY_DRAWING_LAYER_VIEWS: DrawingLayerViewsState = { current: null, views: [] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function parseRefs(raw: unknown): LayerRef[] | null {
  if (!Array.isArray(raw)) return null;
  const refs = raw.flatMap((item): LayerRef[] => (
    isRecord(item) && typeof item.layerId === 'string' && typeof item.layerName === 'string'
      ? [{ layerId: item.layerId, layerName: item.layerName }] : []
  ));
  return refs.slice(0, DRAWING_LAYER_VIEWS_LIMITS.maxHidden);
}

function parseView(id: string, raw: unknown): DrawingLayerView | null {
  if (!isRecord(raw) || typeof raw.name !== 'string' || raw.name.trim().length === 0) return null;
  const hidden = parseRefs(raw.hidden);
  if (!hidden) return null;
  const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  return { id, name: raw.name.trim(), hidden, createdAt: num(raw.createdAt), updatedAt: num(raw.updatedAt) };
}

/** Το έγγραφο → κατάσταση· ό,τι δεν ταιριάζει στο σχήμα πετιέται (ποτέ σφάλμα οθόνης). */
export function parseDrawingLayerViews(raw: unknown): DrawingLayerViewsState {
  if (!isRecord(raw)) return EMPTY_DRAWING_LAYER_VIEWS;
  const current = isRecord(raw.current) ? parseRefs(raw.current.hidden) : null;
  const collator = new Intl.Collator('el', { numeric: true, sensitivity: 'base' });
  const views = isRecord(raw.views)
    ? Object.entries(raw.views).flatMap(([id, view]) => parseView(id, view) ?? [])
      .sort((a, b) => collator.compare(a.name, b.name))
      .slice(0, DRAWING_LAYER_VIEWS_LIMITS.maxViews)
    : [];
  return { current, views };
}

/** Το όνομα μιας όψης όπως θα γραφτεί — `null` όταν είναι κενό. */
export function normalizeViewName(name: string): string | null {
  const trimmed = name.trim().slice(0, DRAWING_LAYER_VIEWS_LIMITS.maxNameLength);
  return trimmed.length > 0 ? trimmed : null;
}

/** Σταθερή υπογραφή μιας λίστας κρυφών (για εξαρτήσεις effects): ίδια επίπεδα ⇒ ίδιο κείμενο. */
export function layerRefsSignature(refs: readonly LayerRef[] | null): string | null {
  return refs === null ? null : refs.map((ref) => `${ref.layerId}\u0001${ref.layerName}`).sort().join('\u0000');
}
