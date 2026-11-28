/**
 * ADR-920 Β2 — the knobs of the published terrain, in ONE place (data only, no logic).
 *
 * @module lib/terrain/publication/listing-terrain-config
 */

/**
 * Slope class upper bounds, percent: `<5` gentle · `5–15` moderate · `15–25` steep · `≥25` very steep.
 *
 * ⚠️ INDICATIVE, not an earthworks price. Jurisdictions disagree on where «steep» begins (Cupertino
 * calls 15–30 % «very significant», Washington County UT starts hillside rules at 20 %), so the bands
 * live here, the viewer labels them as indicative, and the snapshot carries the bands it was built with.
 */
export const LISTING_TERRAIN_SLOPE_BANDS_PCT: readonly number[] = [5, 15, 25];

/**
 * Contour interval candidates, metres — the cartographic ladder (1·2·2.5·5 × 10ⁿ). The builder takes
 * the FINEST one that keeps the minor contours under {@link LISTING_TERRAIN_MAX_MINOR_LEVELS}: a flat
 * plot gets 0.1 m contours, a hillside gets 2 m ones, both stay readable.
 */
export const LISTING_TERRAIN_CONTOUR_LADDER_M: readonly number[] = [
  0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50,
];

/** At most this many minor contour levels across the whole relief. */
export const LISTING_TERRAIN_MAX_MINOR_LEVELS = 30;

// ── Β6.8: contour density ON SCREEN (`terrain-contour-density.ts`) ─────────
// Cartographic rule (Ordnance Survey, Mackaness & Steven 2006 · USGS · swisstopo): ONE interval per map, chosen so the
// lines stay apart; where the ground is locally too steep for it, the INTERMEDIATE contours are dropped and the index
// contours stay. OS states 0.4 mm on paper; the screen values below are OURS (no published screen figure was found)
// and are calibrated on real surveys (ADR-920 §14.8).

/**
 * Width (css px) of the on-screen map the INTERVAL is chosen for — one number per plot, the same on every device, in
 * the stats, the legend, the 3D view and the PDF. Narrower screens are served by local thinning, not by another interval.
 */
export const LISTING_TERRAIN_CONTOUR_REFERENCE_WIDTH_PX = 480;

/**
 * Minimum on-screen gap (css px) between two adjacent contours, below which intermediates are «crowded». Calibrated
 * live 2026-11-22 (ADR-920 §14.8): 7.5 px on a phone still read as a «barcode»; 8 px thins there and keeps ≥ 480 px.
 */
export const LISTING_TERRAIN_CONTOUR_MIN_SPACING_PX = 8;

/**
 * Share of the plot (by plan AREA) the chosen interval must keep un-crowded at the reference width. The steepest rest
 * (a retaining wall, an embankment) does not coarsen the whole plot — local thinning handles it.
 */
export const LISTING_TERRAIN_CONTOUR_SLOPE_QUANTILE = 0.9;

/** Every N-th contour is an index contour; intervals of the 2.5 family index every 4th (whole metres). */
export const LISTING_TERRAIN_MAJOR_EVERY_DEFAULT = 5;
export const LISTING_TERRAIN_MAJOR_EVERY_QUARTER = 4;

/** A surveyed plot is hundreds to a few thousand triangles; past this the input is not survey-grade. */
export const LISTING_TERRAIN_MAX_TRIANGLES = 60_000;

/** Plan / elevation rounding of everything published: centimetres. */
export const LISTING_TERRAIN_DECIMALS = 2;

/**
 * ADR-920 §14.12 phase Α — rounding of the published georeference. 1e-7° is about a centimetre on the ground (the
 * survey's own precision, and the spelling the listing's `position` already uses); 1e-4° of convergence turns a 1 km
 * plot by less than two millimetres at its edge.
 */
export const LISTING_TERRAIN_GEOREFERENCE_DEGREE_DECIMALS = 7;
export const LISTING_TERRAIN_GEOREFERENCE_CONVERGENCE_DECIMALS = 4;

/**
 * ADR-920 §14.12 phase Α — the FLOOR of the cross-check between the survey's centre and the listing's public position
 * (decision Giorgio 2026-11-24). The tolerance is the position's own uncertainty (`LISTING_UNCERTAINTY_KM`, one table)
 * but never under this: a geocoder points at a door or a street and a human pin is not a survey, so a zero tolerance
 * would refuse true surveys. It equals the ring the map already draws around an address-level position.
 */
export const LISTING_TERRAIN_GEOREFERENCE_MIN_TOLERANCE_M = 250;

// ── §14.12 Β3: the elevation mosaic (`elevation-fusion/`) ─────────────────

/**
 * ADR-920 §14.12 decision Β-4 — width of the TRANSITION ZONE around the measured ground, in cells of the coarse
 * elevation model (its `nominal.groundSampleM`; one cell of Copernicus GLO-30 = 30 m). Counted in cells of the coarser
 * grid because a blend narrower than one of its samples cannot be smooth (Esri «blend width», in pixels of the mosaic).
 *
 * ⚠️ OUR value, not a published convention (none was found: Esri, GDAL, WhiteboxTools, Mapterhorn) — and not yet judged
 * by eye on a real survey (ADR-920 §14.12, open since Β0). Changing it moves heights AND the drawn zone together: both
 * read it through `terrainFusionTransitionM`.
 */
export const LISTING_TERRAIN_FUSION_TRANSITION_COARSE_CELLS = 1;

/**
 * ADR-920 §14.12 Β3 — the outline of the transition zone is the iso-line «distance = width» of the mosaic's own
 * distance function, marched on a lattice with this many steps across the width. The lattice step bounds how far a
 * vertex of the outline may sit from the true line (`terrain-fusion-transition.ts`); the heights there are the coarse
 * ones to within a hair (the pull has faded to zero), so the picture and the ground cannot visibly disagree.
 */
export const LISTING_TERRAIN_FUSION_OUTLINE_STEPS_PER_WIDTH = 16;

/** Cap of that lattice per axis: a survey far larger than a plot gets a coarser outline, never an unbounded grid. */
export const LISTING_TERRAIN_FUSION_OUTLINE_MAX_CELLS = 1024;

/**
 * ADR-920 §14.12 Β3.1 — how far, in metres on the ground, the mosaic's cheap reading of «where does this point of the
 * earth fall in the survey's frame» may sit from the exact projection (`planar-map-lattice.ts` measures it, and refuses
 * a lattice that does not get there). A hundredth of a millimetre: the height it can move is the gradient of the fused
 * ground times that — on a 100 % slope a hundredth of a millimetre, 1/390 of the step a Terrarium pixel can express
 * (1/256 m). The tolerance costs nothing per pixel (a finer lattice reads as fast as a coarse one), only a few more
 * exact projections when the survey is first seen.
 *
 * ⚠️ It bounds the PICTURE only. The elevation shown as a number (Β6) asks the exact projection.
 */
export const LISTING_TERRAIN_FUSION_PROJECTION_TOLERANCE_M = 1e-5;

/**
 * ADR-920 §14.12 Β4 — memory the fusion protocol may hold for DECODED tiles of the coarse elevation archive, bytes. One
 * tile of 512² is 1 MiB of heights; a view asks for 9–34 output tiles (measured, Β0), most of them of different coarse
 * tiles at the shallow levels. Counted in bytes, not in tiles (maplibre-contour counts 100 tiles): ours are a megabyte
 * each, and a count would not say what it costs.
 */
export const LISTING_TERRAIN_FUSION_COARSE_CACHE_BYTES = 48 * 1024 * 1024;

/**
 * ADR-920 §14.12 Σ1 — memory for tiles of the coarse elevation archive AS STORED (the encoded image, not its heights).
 * They are what the map receives for a tile the survey cannot reach, and what the heights are decoded from — held so
 * that a tile needed both ways is fetched once.
 * ⚠️ OUR value: neither the size of an encoded tile of this archive nor how often a tile is needed both ways has been
 * measured.
 */
export const LISTING_TERRAIN_FUSION_ARCHIVE_BYTES_CACHE_BYTES = 16 * 1024 * 1024;

/**
 * ADR-920 §14.12 Β4 — memory for the bytes of mosaics already composed (1 MiB per 512² tile). The map cancels and asks
 * again as the camera moves; a mosaic that finished after its request was cancelled is answered from here next time.
 * ⚠️ OUR value: how often a tile is asked twice has not been measured.
 */
export const LISTING_TERRAIN_FUSION_TILE_CACHE_BYTES = 32 * 1024 * 1024;

/**
 * ADR-920 §14.12 Β4 — how long one tile of the coarse archive may take to arrive. It is our own static file server: a
 * tile arrives in tens to a few hundred milliseconds (Β0 measured 118–231 ms at worst), so ten seconds already means
 * «something is wrong». The value maplibre-contour ships with.
 */
export const LISTING_TERRAIN_FUSION_COARSE_TIMEOUT_MS = 10_000;

/** Below this mean gradient (percent) the ground has no meaningful downslope direction. */
export const LISTING_TERRAIN_FLAT_GRADIENT_PCT = 0.5;

// ── Β3: the survey source the door accepts ─────────────────────────────────

/**
 * Ceiling of the source file, bytes — the bound that actually caps the work (every count below is
 * implied by it). ~8 MB holds ≈ 250 000 numbers: an order of magnitude above a surveyed plot, so the
 * builder — not the size check — is what refuses an over-dense survey, by name (`too-dense`).
 */
export const LISTING_TERRAIN_SOURCE_MAX_BYTES = 8 * 1024 * 1024;

/** Sanity caps per collection: past them the file is not a plot survey, whatever its size. */
export const LISTING_TERRAIN_SOURCE_MAX_POINTS = 100_000;
export const LISTING_TERRAIN_SOURCE_MAX_BREAKLINES = 2_000;
export const LISTING_TERRAIN_SOURCE_MAX_RING_VERTICES = 5_000;

/**
 * Largest absolute plan / elevation coordinate accepted, WORLD mm (10 000 km). ΕΓΣΑ'87 northings are
 * ≈ 4.5·10⁹ mm; anything past this is a unit mistake (e.g. micrometres), not a place on Earth.
 */
export const LISTING_TERRAIN_SOURCE_MAX_ABS_MM = 1e10;

/** Longest surveyor name kept in the declaration (it travels in object metadata, ≤ 8 KB in total). */
export const LISTING_TERRAIN_SURVEYOR_NAME_MAX = 160;

// ── Β4.8: the 2D map (`terrain-map-model.ts`) ─────────────────────────────
// Sizes are FRACTIONS (of the length each knob names), so the picture reads the same at any plot size and any
// screen/PDF width (the SVG scales as a whole).

/** Margin around the surface (fraction of the SURFACE's longer side), for the north arrow and the scale bar. */
export const LISTING_TERRAIN_MAP_PADDING_FRACTION = 0.1;

/** The scale bar spans the 1-2-5 length nearest to this share of the map width (Esri / QGIS practice). */
export const LISTING_TERRAIN_MAP_SCALE_BAR_FRACTION = 0.25;

/** Height of the north arrow, as a fraction of the MARGIN (it lives in the margin, never over the ground). */
export const LISTING_TERRAIN_MAP_NORTH_ARROW_FRACTION = 0.5;

/** Height of a contour label (and of every map text), as a fraction of the view box's longer side. */
export const LISTING_TERRAIN_MAP_LABEL_FRACTION = 0.028;

/**
 * Width classes (css px) of an ON-SCREEN map (the owner's preview, §13.8 decision 4). The measured width is floored to a
 * class, so the model is rebuilt only when the class changes — never on every pixel of a resize — and a label sized for
 * the class is at least as large on the real, wider-or-equal screen. Below the first class the first one applies.
 */
export const LISTING_TERRAIN_MAP_WIDTH_CLASSES_PX: readonly number[] = [320, 480, 640, 960];

/**
 * Advance width of one label character, in ems. Labels are digits (+ a decimal point) set in tabular figures, whose
 * advance is ≈ 0.55–0.6 em in common UI faces; the upper value keeps a label from overrunning its straight stretch.
 * ⚠️ An ESTIMATE in the pure model (no layout exists here, CHECK 3.64) — it only sizes the window a label needs.
 */
export const LISTING_TERRAIN_MAP_DIGIT_EM = 0.6;

/**
 * «Sparse area»: a triangle whose longest edge exceeds this multiple of the MEDIAN edge of the surface spans ground
 * nobody measured — the surface there is interpolation, not survey. Civil 3D exposes the same idea as the surface
 * definition's «maximum triangle length»; we flag such triangles (hatched on the map) instead of deleting them.
 */
export const LISTING_TERRAIN_MAP_SPARSE_EDGE_FACTOR = 3;

/**
 * ADR-920 Β6.8 — local thinning works in RUNS, not segments: a kept or dropped stretch of an intermediate contour shorter
 * than this (css px) is absorbed by its neighbours, so the map never shows dashes or pinholes (cleaner than OS CSR).
 */
export const LISTING_TERRAIN_MAP_THINNING_MIN_RUN_PX = 16;

/**
 * ADR-920 Β6.8 — at most this many hypsometric bands. Their edges are always DRAWN contour levels (intermediate, then
 * index, then multiples of index — the finest set that fits), so colour never strobes line by line. Civil 3D exposes the
 * same idea as the analysis «number of ranges» (a style setting, no published default); 10 is our choice.
 */
export const LISTING_TERRAIN_MAP_MAX_ELEVATION_BANDS = 10;

/**
 * ADR-920 Β6.8 — narrowest on-screen elevation band (css px, measured like contour spacing: at the plot's
 * {@link LISTING_TERRAIN_CONTOUR_SLOPE_QUANTILE} gradient) for which the INTERMEDIATE levels may be band edges. Below it
 * the colour would change on every line — a striped «barcode» even when the lines themselves are legible (measured
 * live on a 100 % ridge: 10–13 px bands). A band is an area, not a line, so it is ≥ 3× the contour spacing; our value.
 */
export const LISTING_TERRAIN_MAP_MIN_BAND_WIDTH_PX = 24;

/**
 * ADR-920 Β6.4 — the vertical exaggerations the 3D viewer offers. `1` (true scale) is the default and the first
 * entry (Α5): a buyer must never read an exaggerated hill as the real one, so any other factor is shown on screen.
 * A closed set, not a range: the geometry refuses a factor outside it instead of clamping it silently.
 */
export const LISTING_TERRAIN_3D_EXAGGERATIONS = [1, 2, 3] as const;
export type ListingTerrain3dExaggeration = (typeof LISTING_TERRAIN_3D_EXAGGERATIONS)[number];

/**
 * ADR-920 Β6.4 — depth of the soil block under the lowest point, as a fraction of the larger plan dimension, with a
 * floor in metres. Independent of the exaggeration, so the base does not jump when the factor changes.
 */
export const LISTING_TERRAIN_3D_BASE_DEPTH_FRACTION = 0.05;
export const LISTING_TERRAIN_3D_BASE_DEPTH_MIN_M = 1;
