/**
 * ADR-957 Κ5 — the recipe of a video: what the person changed, stored apart from the generated timeline.
 *
 * @module lib/media/video-composer/recipe
 */

export {
  EMPTY_RECIPE_BASES,
  layerBasis,
  readBasis,
  readRecipeBases,
  sceneBasis,
  type BasisKind,
  type BasisParts,
  type LayerBasis,
  type LayerEditBasis,
  type RecipeBases,
  type SceneBasis,
} from './recipe-basis';
export { bindRecipeEdits, type RecipeBinding, type StaleReason, type StaleRecipeEdit } from './bind-recipe';
// §3.31 — the cover picked by hand keeps its frame: stored with the scene it shows, it follows that photo.
export { anchorPoster, type VideoRecipePoster } from './bind-poster';
export {
  EMPTY_VIDEO_RECIPE,
  VIDEO_RECIPE_SCHEMA_VERSION,
  composeVideoRecipe,
  readVideoRecipe,
  type VideoRecipe,
  type VideoRecipeRead,
  type VideoRecipeState,
} from './video-recipe';
export { applyVideoRecipe, type AppliedVideoRecipe } from './apply-video-recipe';
// §3.31 Φ2 (Δ3) — a rebuilt source re-binds the edits AND every state of the undo history.
export {
  EMPTY_RECIPE_EDITS,
  mergeStale,
  rebaseEditorHistory,
  rebaseRecipe,
  rebaseRecipeEdits,
  type RebasedHistory,
  type RebasedRecipe,
  type RecipeEdits,
  type RecipeSource,
} from './rebase-recipe';
