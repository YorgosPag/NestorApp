// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/utils/scalar-math.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:7822f434452e169c679a5518817c979fc2da49ec7540a69dc8148e0713eab016

/**
 * SCALAR MATH — επανεξαγωγή του SSoT `@/lib/geometry/scalar` (ADR-071 · ADR-884 Φ2στ-γ §4.14).
 *
 * Η οικογένεια `clamp` προωθήθηκε στο `src/lib/geometry/scalar.ts` ώστε να τη μοιράζονται και οι κώδικες έξω από το
 * subapp (ο δημόσιος θεατής περιήγησης δεν επιτρέπεται να εισάγει από εδώ — CHECK 3.62). Οι ~50 εισαγωγείς του subapp
 * μένουν αμετάβλητοι· η δήλωση είναι **μία**. Ίδιο πρότυπο με το `lib/geometry/angle.ts`.
 */

export { clamp, clamp01, clamp255 } from '../../../lib/geometry/scalar';
