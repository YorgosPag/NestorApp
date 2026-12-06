/**
 * ADR-957 Κ5 — a stored recipe on the timeline the builders produced NOW: bind (`bind-recipe.ts`), then the editor's
 * ONE order of application — layer edits → scene transitions → audio (`useVideoEditorState` in `VideoEditorWorkspace`).
 *
 * 🔑 No second applier: it only CALLS `withLayerEdits` · `withSceneTransitions` · `withTimelineAudio`, unchanged. The
 *   same recipe therefore gives the same frame in the editor, the export and a one-click remake (ADR-956 Δ53).
 * 🔑 Pure: the builders regenerate the timeline whenever their data arrives (a late listing, a QR), so the host calls
 *   this again on every new source — never a seed applied once.
 *
 * @module lib/media/video-composer/recipe/apply-video-recipe
 */

import { withTimelineAudio } from '../audio/audio-edit';
import type { TimelineTextMeasure } from '../canvas-text-measure';
import { withLayerEdits } from '../layer-edits';
import type { TimelineAssetSources } from '../load-timeline-assets';
import { withSceneTransitions } from '../scene-transition-settings';
import type { VideoTimeline } from '../timeline-types';
import { bindRecipeEdits, type RecipeBinding } from './bind-recipe';
import type { VideoRecipe } from './video-recipe';

export interface AppliedVideoRecipe {
  /** The source with every applicable edit of the recipe. */
  readonly timeline: VideoTimeline;
  /** What applied (re-keyed to the timeline as it is now) and what is stale. */
  readonly binding: RecipeBinding;
}

export function applyVideoRecipe(
  source: VideoTimeline,
  sources: TimelineAssetSources,
  recipe: VideoRecipe,
  measure: TimelineTextMeasure,
): AppliedVideoRecipe {
  const binding = bindRecipeEdits(source, sources, recipe);
  const edited = withLayerEdits(source, binding.layerEdits, measure);
  const timeline = withTimelineAudio(withSceneTransitions(edited, binding.transitions), recipe.audio);
  return { timeline, binding };
}
