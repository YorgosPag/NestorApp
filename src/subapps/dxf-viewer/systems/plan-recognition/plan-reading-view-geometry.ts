/**
 * ADR-929 Φ5.3β — η **γέφυρα** ανάμεσα στον χώρο της όψης (aligned px της ευθυγραμμισμένης εικόνας) και στη σκηνή, για
 * το φύλλο που επεξεργάζεται την όψη πάνω στον καμβά.
 *
 *   aligned px ──(ομογραφία Φ1: `alignedToOriginal`)──▶ raster px ──(`rasterPixelToScene`, Δ3)──▶ σκηνή
 *
 * Ένα ορθογώνιο της όψης είναι **τετράπλευρο** στη σκηνή (η εικόνα μπορεί να είναι στραβή ή με προοπτική): ο άνθρωπος
 * βλέπει το crop να ακολουθεί το σχέδιο, όχι τους άξονες της οθόνης. Καμία δεύτερη αντιστοίχιση: μόνο οι δύο SSoT.
 *
 * ΚΑΘΑΡΟ — zero React/DOM/store.
 */

import { compassHandleSign, type CompassSign } from '@/lib/geometry/compass-handle';
import { applyHomography, type Homography, type PlanePoint } from '@/lib/geometry/homography';
import type { Point2D } from '../../rendering/types/Types';
import type { AlignedRectPx, PlanAlignment } from '../../bim/plan-recognition/alignment/plan-alignment-types';
import type { RectHandle } from '../../bim/plan-recognition/reading/plan-reading-view-edit';
import {
  rasterPixelToScene,
  sceneToRasterPixel,
  type RasterPlacement,
} from '../../floorplan-background/geometry/raster-scene-mapping';

export type ViewGeometryAlignment = Pick<PlanAlignment, 'alignedToOriginal' | 'originalToAligned'>;

/** Τετράπλευρο σκηνής, γωνίες με τη σειρά πάνω-αριστερά · πάνω-δεξιά · κάτω-δεξιά · κάτω-αριστερά (της εικόνας). */
export type SceneQuad = readonly [Point2D, Point2D, Point2D, Point2D];

const toScene = (p: PlanePoint, h: Homography, placement: RasterPlacement): Point2D => {
  const raster = applyHomography(h, p.x, p.y);
  return rasterPixelToScene({ x: raster.x, y: raster.y }, placement);
};

export function alignedPointToScene(p: PlanePoint, alignment: ViewGeometryAlignment, placement: RasterPlacement): Point2D {
  return toScene(p, alignment.alignedToOriginal, placement);
}

/** Σημείο σκηνής (ο δείκτης) → aligned px· `null` όταν η τοποθέτηση είναι εκφυλισμένη. */
export function sceneToAlignedPoint(p: Point2D, alignment: ViewGeometryAlignment, placement: RasterPlacement): PlanePoint | null {
  const raster = sceneToRasterPixel(p, placement);
  return raster ? applyHomography(alignment.originalToAligned, raster.x, raster.y) : null;
}

export function alignedRectToSceneQuad(r: AlignedRectPx, alignment: ViewGeometryAlignment, placement: RasterPlacement): SceneQuad {
  const at = (x: number, y: number): Point2D => alignedPointToScene({ x, y }, alignment, placement);
  return [at(r.minX, r.minY), at(r.maxX, r.minY), at(r.maxX, r.maxY), at(r.minX, r.maxY)];
}

/** Σημείο του διαστήματος [lo, hi] που πιάνει μια λαβή με πρόσημο `sign` (`0` ⇒ το μέσο). */
const atSign = (sign: CompassSign, lo: number, hi: number): number => (sign === -1 ? lo : sign === 1 ? hi : (lo + hi) / 2);

/** Η θέση μιας λαβής πάνω στο ορθογώνιο, σε aligned px. */
export function rectHandlePoint(r: AlignedRectPx, handle: RectHandle): PlanePoint {
  const sign = compassHandleSign(handle);
  return { x: atSign(sign.x, r.minX, r.maxX), y: atSign(sign.y, r.minY, r.maxY) };
}

/** Μοναδιαίο διάνυσμα από `a` προς `b`· `null` όταν συμπίπτουν (ή δεν είναι πεπερασμένα). */
function unit(a: Point2D, b: Point2D): Point2D | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  return len > 0 && Number.isFinite(len) ? { x: dx / len, y: dy / len } : null;
}

/**
 * Προς τα πού «τραβά» μια λαβή **στην οθόνη**: η κατεύθυνση της πυξίδας της (`compassHandleSign`) γραμμένη στην τοπική βάση
 * της ΙΔΙΑΣ προβολής που ζωγραφίζει τη λαβή (`project`: aligned px → οθόνη). Η βάση μετριέται πάνω στο ίδιο το ορθογώνιο,
 * στη γραμμή και στη στήλη της λαβής ⇒ περιστροφή, κατοπτρισμός, στρέβλωση και προοπτική με έναν κανόνα, χωρίς να
 * μαντεύεται «γωνία». Όχι μοναδιαίο. `null` όταν εκφυλίζεται (μηδενική πλευρά, εκφυλισμένη τοποθέτηση).
 */
export function rectHandleScreenDirection(r: AlignedRectPx, handle: RectHandle, project: (p: PlanePoint) => Point2D): Point2D | null {
  const sign = compassHandleSign(handle);
  const at = rectHandlePoint(r, handle);
  const ex = unit(project({ x: r.minX, y: at.y }), project({ x: r.maxX, y: at.y }));
  const ey = unit(project({ x: at.x, y: r.minY }), project({ x: at.x, y: r.maxY }));
  if (!ex || !ey) return null;
  const direction = { x: sign.x * ex.x + sign.y * ey.x, y: sign.x * ex.y + sign.y * ey.y };
  return Math.hypot(direction.x, direction.y) > 0 ? direction : null;
}
