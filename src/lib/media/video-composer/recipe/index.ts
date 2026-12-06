/**
 * ADR-957 Κ5 — the recipe of a video: what the person changed, stored apart from the generated timeline.
 *
 * @module lib/media/video-composer/recipe
 */

export {
  EMPTY_RECIPE_BASES,
  layerBasis,
  readRecipeBases,
  sceneBasis,
  type LayerBasis,
  type LayerEditBasis,
  type RecipeBases,
  type SceneBasis,
} from './recipe-basis';
export { bindRecipeEdits, type RecipeBinding, type StaleReason, type StaleRecipeEdit } from './bind-recipe';
export {
  EMPTY_VIDEO_RECIPE,
  VIDEO_RECIPE_SCHEMA_VERSION,
  composeVideoRecipe,
  readVideoRecipe,
  type VideoRecipe,
  type VideoRecipePoster,
  type VideoRecipeRead,
  type VideoRecipeState,
} from './video-recipe';
export { applyVideoRecipe, type AppliedVideoRecipe } from './apply-video-recipe';
