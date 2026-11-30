/** Intersection Snap Engine — query-time intersections among the pieces inside the cursor aperture (ADR-065 · ADR-728). */

import type { Point2D, EntityModel } from '../../rendering/types/Types';
import { ExtendedSnapType, type SnapCandidate, type Entity } from '../extended-types';
import type { SnapEngineContext, SnapEngineResult } from '../shared/BaseSnapEngine';
import { BaseSnapEngine } from '../shared/BaseSnapEngine';
// 🏢 ADR-378 visibility + locality to the cursor aperture (2026-11-30)
import { intersectionPiecesNear } from '../shared/intersection-locality';
import type { IntersectionResult } from '../shared/GeometricCalculations';
import { calculateDistance } from '../../rendering/entities/shared/geometry-rendering-utils';
// 🏢 ENTERPRISE: Intersection calculators (extracted per ADR-065)
import {
  lineLineIntersection,
  lineCircleIntersection,
  circleCircleIntersection,
  polylineLineIntersection,
  polylinePolylineIntersection,
  polylineCircleIntersection,
  rectangleLineIntersection,
  rectangleCircleIntersection,
  rectanglePolylineIntersection,
  rectangleRectangleIntersection,
  xlineLineIntersection,
  xlineCircleIntersection,
  xlineArcIntersection,
  xlineXlineIntersection,
  xlinePolylineIntersection,
  xlineEllipseIntersection,
  xlineRectangleIntersection,
  rayLineIntersection,
  rayCircleIntersection,
  rayArcIntersection,
  rayRayIntersection,
  rayXlineIntersection,
  rayPolylineIntersection,
  rayEllipseIntersection,
  rayRectangleIntersection,
} from './intersection-calculators';
import type { XLineEntity, LineEntity, CircleEntity, ArcEntity, EllipseEntity, RayEntity } from '../../types/entities';
// 🏢 ADR-149: Centralized Snap Engine Priorities
import { SNAP_ENGINE_PRIORITIES } from '../../config/tolerance-config';

/**
 * Πάνω από τόσα κομμάτια μέσα στο άνοιγμα, η τομή παραλείπεται σε αυτήν την κίνηση: συμβαίνει μόνο όταν το broad phase
 * αποτύχει ανοιχτά (fail-open ⇒ ΟΛΗ η σκηνή), ή σε εξαιρετικά πυκνή περιοχή. 256 κομμάτια = 32.640 ζεύγη — όριο ασφαλείας
 * ενάντια στο O(n²) της σκηνής, ΟΧΙ μετρημένος προϋπολογισμός καρέ.
 */
const MAX_LOCAL_PIECES = 256;

/**
 * 🏢 2026-11-30 (ADR-728 · ADR-340) — **τομές τη στιγμή του κέρσορα**, ανάμεσα ΜΟΝΟ στα κομμάτια που περνούν από το άνοιγμα.
 *
 * Μέχρι σήμερα το `initialize` υπολόγιζε ΟΛΑ τα ζεύγη της σκηνής (O(n²)): σε κάτοψη PDF με 5.530 διαδρομές = ~15 εκ. ζεύγη
 * πολυγραμμών — πάγωμα. Τώρα κάθε κίνηση βλέπει τις οντότητες του broad phase (`context.entities`, ADR-728) κομμένες στο
 * άνοιγμα (`intersectionPiecesNear`): δεκάδες ζεύγη, όπως το AutoCAD. Ίδιοι υπολογιστές τομών, ίδια απάντηση μέσα στην ακτίνα.
 */
export class IntersectionSnapEngine extends BaseSnapEngine {
  constructor() {
    super(ExtendedSnapType.INTERSECTION);
  }

  /** Καμία προετοιμασία: η τοπικότητα έρχεται από το broad phase του orchestrator, σε κάθε κίνηση. */
  initialize(_entities: EntityModel[]): void {
    // intentionally empty — query-time engine
  }

  findSnapCandidates(cursorPoint: Point2D, context: SnapEngineContext): SnapEngineResult {
    const candidates: SnapCandidate[] = [];
    const radius = context.worldRadiusForType(cursorPoint, ExtendedSnapType.INTERSECTION);
    if (!(radius > 0)) return { candidates };

    const pieces = intersectionPiecesNear(context.entities as Entity[], cursorPoint, radius, context.excludeEntityId);
    if (pieces.length < 2 || pieces.length > MAX_LOCAL_PIECES) return { candidates };

    // 🏢 ADR-149: Use centralized snap engine priorities
    const priority = SNAP_ENGINE_PRIORITIES.INTERSECTION;
    const seen = new Set<string>();
    for (let i = 0; i < pieces.length; i++) {
      for (let j = i + 1; j < pieces.length; j++) {
        // Κομμάτια της ΙΔΙΑΣ οντότητας δεν τέμνονται μεταξύ τους (όπως και πριν: καμία αυτοτομή).
        if (pieces[i].id === pieces[j].id) continue;
        for (const intersection of this.calculateIntersections(pieces[i], pieces[j])) {
          const distance = calculateDistance(cursorPoint, intersection.point);
          if (distance > radius) continue;
          const pointKey = `${intersection.point.x.toFixed(4)},${intersection.point.y.toFixed(4)}`;
          if (seen.has(pointKey)) continue;
          seen.add(pointKey);
          candidates.push(this.createCandidate(
            intersection.point, `Intersection (${intersection.type})`, distance, priority, pieces[i].id,
          ));
          if (candidates.length >= context.maxCandidates) return { candidates };
        }
      }
    }
    return { candidates };
  }

  private calculateIntersections(entity1: Entity, entity2: Entity): IntersectionResult[] {
    const type1 = entity1.type.toLowerCase();
    const type2 = entity2.type.toLowerCase();

    if (type1 === 'line' && type2 === 'line') return lineLineIntersection(entity1, entity2);
    if ((type1 === 'line' && type2 === 'circle') || (type1 === 'circle' && type2 === 'line')) {
      return lineCircleIntersection(type1 === 'line' ? entity1 : entity2, type1 === 'circle' ? entity1 : entity2);
    }
    if (type1 === 'circle' && type2 === 'circle') return circleCircleIntersection(entity1, entity2);

    if ((type1 === 'polyline' || type1 === 'lwpolyline') && type2 === 'line') return polylineLineIntersection(entity1, entity2);
    if (type1 === 'line' && (type2 === 'polyline' || type2 === 'lwpolyline')) return polylineLineIntersection(entity2, entity1);
    if ((type1 === 'polyline' || type1 === 'lwpolyline') && type2 === 'circle') return polylineCircleIntersection(entity1, entity2);
    if (type1 === 'circle' && (type2 === 'polyline' || type2 === 'lwpolyline')) return polylineCircleIntersection(entity2, entity1);
    if ((type1 === 'polyline' || type1 === 'lwpolyline') && (type2 === 'polyline' || type2 === 'lwpolyline')) return polylinePolylineIntersection(entity1, entity2);

    if (type1 === 'rectangle' && type2 === 'line') return rectangleLineIntersection(entity1, entity2);
    if (type1 === 'line' && type2 === 'rectangle') return rectangleLineIntersection(entity2, entity1);
    if (type1 === 'rectangle' && type2 === 'circle') return rectangleCircleIntersection(entity1, entity2);
    if (type1 === 'circle' && type2 === 'rectangle') return rectangleCircleIntersection(entity2, entity1);
    if ((type1 === 'rectangle' && (type2 === 'polyline' || type2 === 'lwpolyline')) ||
        ((type1 === 'polyline' || type1 === 'lwpolyline') && type2 === 'rectangle')) {
      return rectanglePolylineIntersection(type1 === 'rectangle' ? entity1 : entity2, type1 === 'rectangle' ? entity2 : entity1);
    }
    if (type1 === 'rectangle' && type2 === 'rectangle') return rectangleRectangleIntersection(entity1, entity2);

    if ((type1 === 'xline' && type2 === 'line') || (type1 === 'line' && type2 === 'xline')) {
      const [xl, ln] = type1 === 'xline' ? [entity1, entity2] : [entity2, entity1];
      return xlineLineIntersection(xl as XLineEntity, ln as LineEntity);
    }
    if ((type1 === 'xline' && type2 === 'circle') || (type1 === 'circle' && type2 === 'xline')) {
      const [xl, ci] = type1 === 'xline' ? [entity1, entity2] : [entity2, entity1];
      return xlineCircleIntersection(xl as XLineEntity, ci as CircleEntity);
    }
    if ((type1 === 'xline' && type2 === 'arc') || (type1 === 'arc' && type2 === 'xline')) {
      const [xl, ar] = type1 === 'xline' ? [entity1, entity2] : [entity2, entity1];
      return xlineArcIntersection(xl as XLineEntity, ar as ArcEntity);
    }
    if (type1 === 'xline' && type2 === 'xline') return xlineXlineIntersection(entity1 as XLineEntity, entity2 as XLineEntity);

    if ((type1 === 'xline' && (type2 === 'polyline' || type2 === 'lwpolyline')) ||
        ((type1 === 'polyline' || type1 === 'lwpolyline') && type2 === 'xline')) {
      const [xl, pl] = type1 === 'xline' ? [entity1, entity2] : [entity2, entity1];
      return xlinePolylineIntersection(xl as XLineEntity, pl);
    }
    if ((type1 === 'xline' && type2 === 'ellipse') || (type1 === 'ellipse' && type2 === 'xline')) {
      const [xl, el] = type1 === 'xline' ? [entity1, entity2] : [entity2, entity1];
      return xlineEllipseIntersection(xl as XLineEntity, el as EllipseEntity);
    }
    if ((type1 === 'xline' && type2 === 'rectangle') || (type1 === 'rectangle' && type2 === 'xline')) {
      const [xl, re] = type1 === 'xline' ? [entity1, entity2] : [entity2, entity1];
      return xlineRectangleIntersection(xl as XLineEntity, re);
    }

    if ((type1 === 'ray' && type2 === 'line') || (type1 === 'line' && type2 === 'ray')) {
      const [ra, ln] = type1 === 'ray' ? [entity1, entity2] : [entity2, entity1];
      return rayLineIntersection(ra as RayEntity, ln as LineEntity);
    }
    if ((type1 === 'ray' && type2 === 'circle') || (type1 === 'circle' && type2 === 'ray')) {
      const [ra, ci] = type1 === 'ray' ? [entity1, entity2] : [entity2, entity1];
      return rayCircleIntersection(ra as RayEntity, ci as CircleEntity);
    }
    if ((type1 === 'ray' && type2 === 'arc') || (type1 === 'arc' && type2 === 'ray')) {
      const [ra, ar] = type1 === 'ray' ? [entity1, entity2] : [entity2, entity1];
      return rayArcIntersection(ra as RayEntity, ar as ArcEntity);
    }
    if (type1 === 'ray' && type2 === 'ray') {
      return rayRayIntersection(entity1 as RayEntity, entity2 as RayEntity);
    }
    if ((type1 === 'ray' && type2 === 'xline') || (type1 === 'xline' && type2 === 'ray')) {
      const [ra, xl] = type1 === 'ray' ? [entity1, entity2] : [entity2, entity1];
      return rayXlineIntersection(ra as RayEntity, xl as XLineEntity);
    }
    if ((type1 === 'ray' && (type2 === 'polyline' || type2 === 'lwpolyline')) ||
        ((type1 === 'polyline' || type1 === 'lwpolyline') && type2 === 'ray')) {
      const [ra, pl] = type1 === 'ray' ? [entity1, entity2] : [entity2, entity1];
      return rayPolylineIntersection(ra as RayEntity, pl);
    }
    if ((type1 === 'ray' && type2 === 'ellipse') || (type1 === 'ellipse' && type2 === 'ray')) {
      const [ra, el] = type1 === 'ray' ? [entity1, entity2] : [entity2, entity1];
      return rayEllipseIntersection(ra as RayEntity, el as EllipseEntity);
    }
    if ((type1 === 'ray' && type2 === 'rectangle') || (type1 === 'rectangle' && type2 === 'ray')) {
      const [ra, re] = type1 === 'ray' ? [entity1, entity2] : [entity2, entity1];
      return rayRectangleIntersection(ra as RayEntity, re);
    }

    return [];
  }

  dispose(): void {
    // nothing held between queries
  }

  getStats(): { mode: 'query-time' } {
    return { mode: 'query-time' };
  }
}