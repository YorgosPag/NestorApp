/**
 * ADR-366 §B.4 · ADR-453 — **η κάμερα μιας λήψης**: αντίγραφο της ζωντανής κάμερας, προσαρμοσμένο στην αναλογία
 * της εξόδου. Η ζωντανή κάμερα δεν αλλάζει ποτέ — ο χρήστης μπορεί να συνεχίσει να κινείται ενώ αποδίδεται η λήψη.
 *
 * Ήταν ιδιωτικό `prepareCamera` της εκτύπωσης (`print/capture/capture-3d.ts`)· η τελική απόδοση χρειάζεται το ίδιο,
 * άρα ζει σε ΕΝΑ σημείο.
 */

import type * as THREE from 'three';

/** Αντίγραφο της `source` με αναλογία `width/height` (μόνο προοπτική — η ορθογραφική κρατά το δικό της παράθυρο). */
export function cloneCameraForCapture(source: THREE.Camera, width: number, height: number): THREE.Camera {
  const camera = source.clone();
  const persp = camera as THREE.PerspectiveCamera;
  if (persp.isPerspectiveCamera) {
    persp.aspect = width / height;
    persp.updateProjectionMatrix();
    return persp;
  }
  const ortho = camera as THREE.OrthographicCamera;
  if (ortho.isOrthographicCamera) ortho.updateProjectionMatrix();
  return camera;
}
