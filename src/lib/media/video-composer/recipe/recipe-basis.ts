/**
 * ADR-957 Κ5 — the BASIS of an edit: what the edited thing WAS when the person edited it.
 *
 * 🔑 Why: the reel builders regenerate the timeline from the company / listing on every open, and their ids are
 *   POSITIONS (`photo-${i + 1}` · `card-${i}`, `company-video-timeline.ts` · `listing-video-timeline.ts`). Reorder the
 *   gallery and `photo-3` is another photo: an edit stored by id alone would land, silently, on the wrong picture.
 *   Non-destructive editors keep edits apart from the source (Lightroom XMP sidecar); here the edit also carries the
 *   identity of its source, so a moved photo is FOLLOWED and a changed or missing source is REPORTED — never guessed.
 * 🔑 The basis is the source itself (the photo's URL, the text), never a hash: `lib/hash/fnv1a` is explicitly not a
 *   content identity and `sha256` is async — an exact string compares exactly, and recipes stay small (texts are chunks).
 * 🔑 The photo's identity is its URL from the host's asset map (`TimelineAssetSources`, asset id → URL): permanent
 *   `https://` for company photos (`CompanyPhoto.url`) and the canonical derivative for listings (`ListingImage.url`).
 *
 * @module lib/media/video-composer/recipe/recipe-basis
 */

import { isPlainRecord } from '@/lib/type-guards';
import type { TimelineAssetSources } from '../load-timeline-assets';
import type { TimelineLayer, TimelineScene } from '../timeline-types';

/** What a scene is: its background photo, or its own id (a fixed card · closing · a template role, the intro). */
export type SceneBasis = string;
/** What a layer shows: an image's source, a text's words, a rect's fill. */
export type LayerBasis = string;

/** The basis of ONE layer edit: the scene it lived in and the layer it changed. */
export interface LayerEditBasis {
  readonly scene: SceneBasis;
  readonly layer: LayerBasis;
}

/** Bases of a recipe, by the keys of the edits they describe (layer key · scene id). */
export interface RecipeBases {
  readonly layers: Readonly<Record<string, LayerEditBasis>>;
  readonly scenes: Readonly<Record<string, SceneBasis>>;
}

export const EMPTY_RECIPE_BASES: RecipeBases = { layers: {}, scenes: {} };

/** What a basis names: a picture (its source) · a text (its words) · a fill · a scene without a photo (its id). */
export type BasisKind = 'image' | 'text' | 'fill' | 'scene' | 'mascot';

/**
 * §3.31 Φ2 — the tag each basis starts with: written ONLY by the builders below and read ONLY by `readBasis`, so no
 * reader re-spells `'txt:'`. ⚠️ Stored in recipes: a tag is never changed, only added.
 */
const BASIS_TAG: Readonly<Record<BasisKind, string>> = {
  image: 'img:', text: 'txt:', fill: 'rect:', scene: 'id:', mascot: 'mascot:',
};
const BASIS_KINDS: readonly BasisKind[] = ['image', 'text', 'fill', 'scene', 'mascot'];

/** A basis read back: its kind and what follows the tag (the URL · the text · the fill · the scene id). */
export interface BasisParts {
  readonly kind: BasisKind;
  readonly value: string;
}

/** The parts of a stored basis; `null` ⇒ a tag this build does not know (reported as a plain layer, never guessed). */
export function readBasis(basis: string): BasisParts | null {
  const kind = BASIS_KINDS.find((candidate) => basis.startsWith(BASIS_TAG[candidate]));
  return kind ? { kind, value: basis.slice(BASIS_TAG[kind].length) } : null;
}

const sourceOf = (assetId: string, sources: TimelineAssetSources): string => sources[assetId] ?? `asset:${assetId}`;

/**
 * The ONE answer to «what is this scene?» (Κ5): its photo — or its own id when it has none, or when it is a template
 * ROLE (`identity: 'slot'`, ADR-957 §3.34), whose photo is replaceable and must not carry the role's edits away.
 */
export function sceneBasis(scene: TimelineScene, sources: TimelineAssetSources): SceneBasis {
  return scene.background.kind === 'image' && scene.identity !== 'slot'
    ? `${BASIS_TAG.image}${sourceOf(scene.background.assetId, sources)}`
    : `${BASIS_TAG.scene}${scene.id}`;
}

export function layerBasis(layer: TimelineLayer, sources: TimelineAssetSources): LayerBasis {
  if (layer.kind === 'image') return `${BASIS_TAG.image}${sourceOf(layer.assetId, sources)}`;
  if (layer.kind === 'text') return `${BASIS_TAG.text}${layer.text}`;
  // ADR-957 §3.32 — a mascot is identified by WHO it is (its character), not by its pose or palette.
  if (layer.kind === 'mascot') return `${BASIS_TAG.mascot}${layer.character}`;
  return `${BASIS_TAG.fill}${layer.fill}`;
}

// ── Tolerant reader ──────────────────────────────────────────────────────────────────────────────────────────────────

function readStringMap(value: unknown): Record<string, string> {
  if (!isPlainRecord(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, basis] of Object.entries(value)) if (typeof basis === 'string') out[key] = basis;
  return out;
}

/** Stored bases → valid ones; an unreadable entry is dropped (its edit then reads as «no basis» ⇒ reported, not applied). */
export function readRecipeBases(value: unknown): RecipeBases {
  if (!isPlainRecord(value)) return EMPTY_RECIPE_BASES;
  const layers: Record<string, LayerEditBasis> = {};
  if (isPlainRecord(value.layers)) {
    for (const [key, basis] of Object.entries(value.layers)) {
      if (isPlainRecord(basis) && typeof basis.scene === 'string' && typeof basis.layer === 'string') {
        layers[key] = { scene: basis.scene, layer: basis.layer };
      }
    }
  }
  return { layers, scenes: readStringMap(value.scenes) };
}
