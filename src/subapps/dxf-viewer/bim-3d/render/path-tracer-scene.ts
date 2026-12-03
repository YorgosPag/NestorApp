/**
 * ADR-366 §B.4 — **η ΜΙΑ φόρτωση σκηνής στον path tracer**, κοινή για την προεπισκόπηση (`PathTracerRenderer`) και την
 * τελική απόδοση (`FinalRenderSession`).
 *
 * Το three-gpu-pathtracer κάνει importance sampling του `scene.environment` από pixels στη **CPU**
 * (`EquirectHdrInfoUniform.updateFrom` → `image.data`). Η σκηνή όμως κρατά PMREM, που ζει μόνο στη GPU (IBL του
 * rasteriser) ⇒ `TypeError: reading '0'` και καμία απόδοση δεν ξεκινούσε. Για τη διάρκεια της κλήσης δίνουμε την
 * equirect **πηγή** (`EnvmapGenerator.pathTraceEnvironment`) και μετά επαναφέρουμε το PMREM.
 */

import type * as THREE from 'three';
import type { WebGLPathTracer } from 'three-gpu-pathtracer';

/** Πετά ό,τι πετά το `setScene` — ο καλών αποφασίζει τι σημαίνει η αποτυχία (προεπισκόπηση ή τελική απόδοση). */
export function loadPathTracerScene(
  pathTracer: WebGLPathTracer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  pathTraceEnvironment: THREE.Texture | null,
): void {
  const rasterEnvironment = scene.environment;
  scene.environment = pathTraceEnvironment;
  try {
    pathTracer.setScene(scene, camera);
  } finally {
    scene.environment = rasterEnvironment;
  }
}
