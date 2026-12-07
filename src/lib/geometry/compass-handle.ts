/**
 * compass-handle — η ΜΙΑ λέξη «μία από τις 8 λαβές πυξίδας ενός ορθογωνίου» και οι δύο ερωτήσεις πάνω της:
 * «προς τα πού δείχνει;» (`COMPASS_HANDLE_DEG`) και «ποια πλευρά πιάνει;» (`compassHandleSign`) (ADR-957 §3.30).
 *
 * Καθαρή γεωμετρία, χωρίς DOM: ο κέρσορας (`lib/cursor/resize-cursor`), το dxf, τα listings και το video τη ρωτούν,
 * δεν την ξαναγράφουν. Σύνολο και γράμματα όπως Excalidraw / CSS (`n…nw`)· γωνία όπως Konva (0 = πάνω, δεξιόστροφα)·
 * διάκριση γωνίας/πλευράς ως τύπος όπως tldraw (`SelectionCorner` · `SelectionEdge`).
 *
 * Σύμβαση αξόνων: x δεξιά, y κάτω (οθόνη / εικόνα). `-1` = η ελάχιστη πλευρά (w · n), `1` = η μέγιστη (e · s),
 * `0` = η λαβή δεν πιάνει αυτόν τον άξονα.
 *
 * @module lib/geometry/compass-handle
 */

/** Οι 4 λαβές γωνίας: πιάνουν και τους δύο άξονες. */
export type CompassCorner = 'ne' | 'se' | 'sw' | 'nw';

/** Οι 4 λαβές πλευράς: πιάνουν έναν μόνο άξονα. */
export type CompassEdge = 'n' | 'e' | 's' | 'w';

/** Οι 8 λαβές πυξίδας. Τα ονόματα του κάθε τομέα (`ResizeEdge` · `RectHandle` · …) είναι aliases αυτής της ένωσης. */
export type CompassHandle = CompassCorner | CompassEdge;

/** Πρόσημο ανά άξονα. */
export type CompassSign = -1 | 0 | 1;

/** Τα πρόσημα μιας λαβής, ανά άξονα. */
export interface CompassHandleSign {
  readonly x: CompassSign;
  readonly y: CompassSign;
}

/** Τα πρόσημα μιας γωνίας: κανένα μηδενικό — το «πιάνει και τους δύο άξονες» είναι τύπος, όχι έλεγχος. */
export interface CompassCornerSign extends CompassHandleSign {
  readonly x: -1 | 1;
  readonly y: -1 | 1;
}

/** Η κατεύθυνση κάθε λαβής σε αγύριστο αντικείμενο (μοίρες, δεξιόστροφα από το «πάνω»). */
export const COMPASS_HANDLE_DEG: Readonly<Record<CompassHandle, number>> = {
  n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315,
};

/** Γωνία ή πλευρά; Οι γωνίες είναι ακριβώς οι λαβές δύο γραμμάτων (ένα ανά άξονα). */
export function isCompassCorner(handle: CompassHandle): handle is CompassCorner {
  return handle.length === 2;
}

/** Ποια πλευρά πιάνει η λαβή, ανά άξονα — ο ΕΝΑΣ τόπος της ερώτησης. */
export function compassHandleSign(handle: CompassCorner): CompassCornerSign;
export function compassHandleSign(handle: CompassHandle): CompassHandleSign;
export function compassHandleSign(handle: CompassHandle): CompassHandleSign {
  const x = handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0;
  const y = handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0;
  return { x, y };
}
