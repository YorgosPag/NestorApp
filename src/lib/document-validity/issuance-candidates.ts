/**
 * @fileoverview ADR-915 §27 / ADR-945 Δ4β — **«Ανάθεση σε γνωστό»**: ποιους ξέρει ήδη ο κάτοχος για ένα έγγραφο, με
 *   σειρά και **γιατί**.
 * @related issuance-assignment.ts (τα γεγονότα · `qualifiesFor`) · issuance-rows.ts (ο καλών του γραφείου)
 * @module lib/document-validity/issuance-candidates
 *
 * Εξήχθη από το `issuance-assignment.ts` (§28): ο μειωτής μεγάλωσε με τους συνδέσμους, και η κατάταξη είναι άλλη ευθύνη —
 * διαβάζει το **ιστορικό** των αναθέσεων, δεν κρίνει μεταβάσεις.
 *
 * 🔑 **ΜΙΑ κατάταξη, κλειδί = `professionalKeyOf`** (Δ4β). Ποιο **είδος** επαγγελματία μετρά το λέει ο καλών (`accepts`):
 *    το γραφείο τις επαφές του βιβλίου του ({@link rankIssuanceCandidates}), ο ιδιώτης «τους επαγγελματίες μου» — και
 *    έτσι «στην επόμενη λήξη προτείνεται πρώτος» είναι **η ίδια** κρίση και για τους δύο (πρότυπο Thumbtack «Your Team»,
 *    αλλά και για επαγγελματίες **εκτός** πλατφόρμας). Βιτρίνα του `/pro` δεν προτείνεται από εδώ: ο κατάλογος έχει
 *    τη δική του σειρά.
 *
 * **Layering**: leaf — καθαρές συναρτήσεις, μηδέν I/O.
 */

import type { DocumentKind } from '@/config/document-validity/document-validity';
import { qualifiesFor, type IssuanceAssignmentRecord, type IssuanceCredential } from './issuance-assignment';
import { professionalContactIdOf, professionalKeyOf, type IssuanceProfessional } from './issuance-professional';

/** Μία ανάθεση του κατόχου στο παρελθόν ή τώρα — ό,τι χρειάζεται η κατάταξη. */
export interface IssuanceRosterEntry {
  readonly propertyId: string;
  readonly documentKind: DocumentKind;
  readonly record: IssuanceAssignmentRecord;
}

export type CandidateReason =
  | { readonly kind: 'same-property'; readonly documentKind: DocumentKind }
  | { readonly kind: 'previously-assigned'; readonly count: number; readonly lastAt: string };

/** Ο υποψήφιος **οποιουδήποτε** είδους — η ταυτότητα είναι η ένωση, ποτέ σκέτο id. */
export interface RankedProfessional {
  readonly professional: IssuanceProfessional;
  readonly reasons: readonly CandidateReason[];
  /** Το προσόν που **ήδη** δηλώθηκε και επαρκεί για αυτό το είδος — `null` ⇒ θέλει δήλωση. */
  readonly credential: IssuanceCredential | null;
}

/** Ο υποψήφιος του **γραφείου** — επαφή του βιβλίου του (§27, αμετάβλητο σχήμα για τους καλούντες του). */
export interface IssuanceCandidate {
  readonly contactId: string;
  readonly reasons: readonly CandidateReason[];
  /** Το προσόν που **ήδη** δήλωσε το γραφείο και επαρκεί για αυτό το είδος — `null` ⇒ θέλει δήλωση. */
  readonly credential: IssuanceCredential | null;
}

/** Πόσοι υποψήφιοι φτάνουν στην οθόνη — οι υπόλοιποι βρίσκονται με την αναζήτηση. */
export const ISSUANCE_CANDIDATES_SHOWN = 5;

export interface RankTarget {
  readonly kind: DocumentKind;
  readonly propertyId: string;
  /** Όποιος μόλις αρνήθηκε **αυτή** την ανάθεση — `null` = κανείς. */
  readonly exclude: IssuanceProfessional | null;
  /** Ποιο είδος επαγγελματία προτείνει **αυτός ο καλών**. */
  readonly accepts: (professional: IssuanceProfessional) => boolean;
}

/** Μόνο όσα ο ιδιοκτήτης **ενέκρινε** μετρούν ως «ξανά» — μια απορριφθείσα πρόταση δεν είναι εμπειρία. */
function wasApproved(record: IssuanceAssignmentRecord): boolean {
  return record.decision?.outcome === 'approved';
}

interface CandidateTally {
  readonly professional: IssuanceProfessional;
  sameProperty: DocumentKind | null;
  count: number;
  lastAt: string;
  credential: IssuanceCredential | null;
}

function tallyOf(entries: readonly IssuanceRosterEntry[], target: RankTarget): Map<string, CandidateTally> {
  const tally = new Map<string, CandidateTally>();
  for (const { record, documentKind, propertyId: entryProperty } of entries) {
    if (!target.accepts(record.professional)) continue;
    const key = professionalKeyOf(record.professional);
    const fits = qualifiesFor(target.kind, record.credential.qualification) ? record.credential : null;
    const entry = tally.get(key) ?? { professional: record.professional, sameProperty: null, count: 0, lastAt: '', credential: null };
    if (entryProperty === target.propertyId && documentKind !== target.kind) entry.sameProperty = documentKind;
    if (documentKind === target.kind) {
      entry.count += 1;
      if (record.proposedAt > entry.lastAt) entry.lastAt = record.proposedAt;
    }
    entry.credential = entry.credential ?? fits;
    tally.set(key, entry);
  }
  return tally;
}

function reasonsOf(entry: CandidateTally): CandidateReason[] {
  const reasons: CandidateReason[] = [];
  if (entry.sameProperty !== null) reasons.push({ kind: 'same-property', documentKind: entry.sameProperty });
  if (entry.count > 0) reasons.push({ kind: 'previously-assigned', count: entry.count, lastAt: entry.lastAt });
  return reasons;
}

/**
 * **Ποιους ξέρει ήδη ο κάτοχος** για αυτό το έγγραφο, με τη σειρά που θα τους πρότεινε ένας έμπειρος συνεργάτης:
 * 1. όποιος βγάζει το **άλλο** έγγραφο του **ίδιου** ακινήτου (ένας μηχανικός για ΠΕΑ + ταυτότητα — §18.5)·
 * 2. όσοι έχουν ξαναπάρει **αυτό** το είδος με έγκριση ιδιοκτήτη (περισσότερες φορές, πιο πρόσφατα)·
 * και λέει **γιατί** τον καθένα. Εξαιρείται όποιος μόλις αρνήθηκε **αυτή** την ανάθεση.
 */
export function rankIssuanceProfessionals(roster: readonly IssuanceRosterEntry[], target: RankTarget): readonly RankedProfessional[] {
  const approved = roster.filter((entry) => wasApproved(entry.record));
  const excluded = target.exclude === null ? null : professionalKeyOf(target.exclude);
  return [...tallyOf(approved, target)]
    .filter(([key, entry]) => key !== excluded && (entry.sameProperty !== null || entry.count > 0))
    .sort(([, a], [, b]) => Number(b.sameProperty !== null) - Number(a.sameProperty !== null)
      || b.count - a.count
      || b.lastAt.localeCompare(a.lastAt))
    .slice(0, ISSUANCE_CANDIDATES_SHOWN)
    .map(([, entry]) => ({ professional: entry.professional, reasons: reasonsOf(entry), credential: entry.credential }));
}

/** Ο υποψήφιος του γραφείου είναι **επαφή** του βιβλίου του (ADR-945 Δ4). */
function isContact(professional: IssuanceProfessional): boolean {
  return professional.kind === 'contact';
}

/** §27 — η κατάταξη του **γραφείου**: μόνο επαφές του βιβλίου του, με το σχήμα που ήδη διαβάζουν οι καλούντες του. */
export function rankIssuanceCandidates(
  roster: readonly IssuanceRosterEntry[],
  target: { readonly kind: DocumentKind; readonly propertyId: string; readonly excludeContactId: string | null },
): readonly IssuanceCandidate[] {
  const exclude: IssuanceProfessional | null = target.excludeContactId === null ? null : { kind: 'contact', contactId: target.excludeContactId };
  return rankIssuanceProfessionals(roster, { kind: target.kind, propertyId: target.propertyId, exclude, accepts: isContact })
    .flatMap(({ professional, reasons, credential }) => {
      const contactId = professionalContactIdOf(professional);
      return contactId === null ? [] : [{ contactId, reasons, credential }];
    });
}
