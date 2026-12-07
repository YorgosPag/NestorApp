/**
 * @fileoverview 🧬 **ΠΟΙΑ ΑΡΧΕΙΑ ΕΙΝΑΙ ΤΑ ΙΔΙΑ BYTES;** — ο ΕΝΑΣ κριτής «ίδιο περιεχόμενο» πάνω σε εγγραφές (ADR-899 §3.7.4 ·
 *   ADR-841 Α14.7.6).
 * @module lib/files/duplicate-content-groups
 * @related lib/files/stored-content-sha256 (`contentSha256Of` — ο ΕΝΑΣ αναγνώστης του αποτυπώματος) ·
 *          components/shared/files/media/MediaGallery (σήμα «Ίδια με») · components/shared/files/hooks/useBatchFileOperations
 *          (προειδοποίηση δημοσίευσης) · components/listings/ListingMediaOrderPanel (μετρητής «διαφορετικά»)
 *
 * 🏆 **Πρότυπο Apple Photos «Exact Copies» / Google Photos «already backed up»**: «ίδιο» = **ίδια bytes**, μετρημένα στον
 *   server — ποτέ ίδιο όνομα, ίδιο μέγεθος ή ίδια ημερομηνία (δύο διαφορετικές φωτογραφίες μπορούν να τα έχουν όλα ίδια).
 * 🔒 **Χωρίς έγκυρο αποτύπωμα ⇒ ΠΟΤΕ «ίδιο»** (δεν μετρήθηκε ακόμη · άκυρο σχήμα): ψευδές «ίδιο» θα έκρυβε αρχείο από
 *   τον άνθρωπο· ψευδές «διαφορετικό» απλώς δεν προειδοποιεί — η ασφαλής πλευρά.
 * ⚠️ Ίδια bytes **πρωτοτύπου**: πρωτότυπα που διαφέρουν μόνο σε EXIF δεν είναι «ίδια» εδώ (Φάση 5 — «παρόμοια»).
 * ⛔ **Καθαρό** — κανένα I/O, κανένα React. Το «δημόσιο» **εγχέεται** (`isPubliclyClassified`): ο κριτής δεν ορίζει δημοσίευση.
 */

import { normalizeToDate } from '@/lib/date-local';
import { contentSha256Of } from '@/lib/files/stored-content-sha256';

/** Ό,τι χρειάζεται ο κριτής από μια εγγραφή — δομικό (`FileRecord` το ικανοποιεί). */
export interface DuplicateContentSubject {
  readonly id: string;
  readonly displayName: string;
  readonly contentSha256?: unknown;
  readonly createdAt?: unknown;
}

/** Πόσο παλιό είναι — άγνωστο ⇒ στο τέλος (ποτέ «το πρώτο» χωρίς απόδειξη). */
function ageKey(subject: DuplicateContentSubject): number {
  return normalizeToDate(subject.createdAt)?.getTime() ?? Number.POSITIVE_INFINITY;
}

/**
 * **Οι ομάδες ίδιου περιεχομένου** — μόνο ομάδες με ≥ 2 μέλη, κάθε ομάδα από το παλαιότερο στο νεότερο (ισοπαλία: σειρά
 * εισόδου). Κλειδί του χάρτη: **κάθε** `fileId` μέλους ⇒ η ομάδα του.
 */
export function duplicateContentGroups<T extends DuplicateContentSubject>(
  subjects: readonly T[],
): ReadonlyMap<string, readonly T[]> {
  const bySha = new Map<string, T[]>();
  for (const subject of subjects) {
    const sha = contentSha256Of(subject);
    if (sha === null) continue;
    const group = bySha.get(sha);
    if (group === undefined) bySha.set(sha, [subject]);
    else group.push(subject);
  }
  const byId = new Map<string, readonly T[]>();
  for (const group of bySha.values()) {
    if (group.length < 2) continue;
    const ordered = [...group].sort((a, b) => ageKey(a) - ageKey(b));
    for (const member of ordered) byId.set(member.id, ordered);
  }
  return byId;
}

/** **«Ίδια με»**: το παλαιότερο **άλλο** μέλος της ομάδας του αρχείου — ή `null` (μοναδικό · άγνωστο αποτύπωμα). */
export function sameContentAs<T extends DuplicateContentSubject>(
  groups: ReadonlyMap<string, readonly T[]>,
  fileId: string,
): T | null {
  return groups.get(fileId)?.find((member) => member.id !== fileId) ?? null;
}

/**
 * **Πόσα διαφορετικά περιεχόμενα** — κάθε αποτύπωμα μετρά μία φορά· αρχείο **χωρίς** αποτύπωμα μετρά ως διαφορετικό
 * (χωρίς απόδειξη ταυτότητας, ποτέ «ίδιο»). Ίσο με το πλήθος ⇒ κανένα διπλότυπο.
 */
export function distinctContentCount(subjects: readonly DuplicateContentSubject[]): number {
  const seen = new Set<string>();
  let unknown = 0;
  for (const subject of subjects) {
    const sha = contentSha256Of(subject);
    if (sha === null) unknown += 1;
    else seen.add(sha);
  }
  return seen.size + unknown;
}

/** Μία σύγκρουση δημοσίευσης: το αρχείο που πάει να δημοσιευτεί, και το ίδιο-σε-bytes που **ήδη** είναι (ή θα γίνει) δημόσιο. */
export interface PublishDuplicateConflict<T extends DuplicateContentSubject> {
  readonly file: T;
  readonly sameAs: T;
}

/**
 * **Θα δημοσιευτούν ίδια bytes δύο φορές;** — για κάθε επιλεγμένο αρχείο που **δεν** είναι ήδη δημόσιο: το πρώτο μέλος της
 * ομάδας του που είναι **ήδη δημόσιο**, ή **προηγείται** στην ίδια επιλογή (δύο ίδια επιλεγμένα = μία σύγκρουση, όχι δύο).
 * Προειδοποίηση, όχι φραγμός: ο άνθρωπος αποφασίζει.
 */
export function publishDuplicateConflicts<T extends DuplicateContentSubject>(
  subjects: readonly T[],
  selectedIds: ReadonlySet<string>,
  isPublic: (subject: T) => boolean,
): readonly PublishDuplicateConflict<T>[] {
  const groups = duplicateContentGroups(subjects);
  const goingPublic = new Set<string>();
  const conflicts: PublishDuplicateConflict<T>[] = [];
  for (const file of subjects) {
    if (!selectedIds.has(file.id) || isPublic(file)) continue;
    const sameAs = groups.get(file.id)?.find(
      (member) => member.id !== file.id && (isPublic(member) || goingPublic.has(member.id)),
    );
    if (sameAs !== undefined) conflicts.push({ file, sameAs });
    goingPublic.add(file.id);
  }
  return conflicts;
}
