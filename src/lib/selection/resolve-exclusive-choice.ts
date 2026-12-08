/**
 * @fileoverview «Ακριβώς ένας επιλεγμένος» — ο ΕΝΑΣ λύτης αποκλειστικής σημαίας ανάμεσα σε υποψηφίους
 * @description Ίδια ερώτηση σε δύο πλαίσια, ίδια απάντηση (ADR-963 §4.2):
 *   - **Κύριος** λογαριασμός της επαφής (`isPrimary`, επιλέξιμος = ενεργός)·
 *   - **Προεπιλεγμένος** λογαριασμός τιμολογίων (`isDefaultForInvoices`, επιλέξιμος = ενεργός **και** τυπώνεται).
 *
 *   Κανόνας: ο ζητούμενος αν είναι επιλέξιμος· αλλιώς ο ήδη επιλεγμένος αν μένει επιλέξιμος· αλλιώς ο πρώτος
 *   επιλέξιμος — προτιμώντας όποιον **δεν** αποεπιλέχθηκε μόλις (`avoidId`), που ξαναγίνεται επιλεγμένος μόνο αν
 *   είναι ο μόνος. `null` όταν κανείς δεν είναι επιλέξιμος. Ποτέ δύο, ποτέ μηδέν όσο υπάρχει επιλέξιμος.
 *
 *   Καθαρή συνάρτηση, ισομορφική (client + server)· η **σειρά** των υποψηφίων είναι ευθύνη του καλούντα
 *   (ο καθένας έχει τη δική του ντετερμινιστική σειρά).
 *
 * @module lib/selection/resolve-exclusive-choice
 * @see ADR-963 §4.2 · ADR-ACC-018 §15
 */

/** Ένας υποψήφιος, ήδη στη σειρά προτίμησης του καλούντα. */
export interface ExclusiveChoiceCandidate {
  readonly id: string;
  /** Μπορεί να είναι ο επιλεγμένος (π.χ. ενεργός). */
  readonly eligible: boolean;
  /** Είναι σήμερα ο επιλεγμένος. */
  readonly chosen: boolean;
}

/** Ποιος είναι ο επιλεγμένος μετά την αλλαγή — `null` όταν κανείς δεν είναι επιλέξιμος. */
export function resolveExclusiveChoice(
  orderedCandidates: readonly ExclusiveChoiceCandidate[],
  requestedId: string | null,
  avoidId: string | null = null,
): string | null {
  const eligible = orderedCandidates.filter((candidate) => candidate.eligible);
  if (requestedId !== null && eligible.some((candidate) => candidate.id === requestedId)) return requestedId;
  const current = eligible.find((candidate) => candidate.chosen && candidate.id !== avoidId);
  if (current) return current.id;
  return (eligible.find((candidate) => candidate.id !== avoidId) ?? eligible[0])?.id ?? null;
}
