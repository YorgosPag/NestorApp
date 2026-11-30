/**
 * @fileoverview **ΠΟΙΟ ΑΡΧΕΙΟ ΕΙΝΑΙ ΤΟ ΕΞΩΦΥΛΛΟ ΕΝΟΣ ΦΑΚΕΛΟΥ** — η μία κρίση, καθαρή συνάρτηση.
 * @related ADR-866 §2.13 · lib/property-dossier/property-dossier-media (`propertyDossierFileTabOf`) ·
 *          components/listings/media-thumbnail/listing-media-subject (`dossierMediaView`)
 * @module components/property-dossier/property-dossier-cover
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΥΠΟΛΟΓΙΖΕΤΑΙ, ΔΕΝ ΑΠΟΘΗΚΕΥΕΤΑΙ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το εξώφυλλο είναι **συνάρτηση** των αρχείων που ήδη έχει ο φάκελος — όχι πεδίο του. Ένα αποθηκευμένο «αυτόματο
 * εξώφυλλο» θα ήθελε γραφέα σε κάθε ανέβασμα και κάθε κάδο (τα αρχεία γράφονται από τον πελάτη· trigger στο
 * `files_personal` απορρίφθηκε ήδη μία φορά, για το ίχνος — ADR-866 §2.6 Ζ(δ)) και θα μπορούσε να δείχνει αρχείο που δεν υπάρχει πια. Εδώ δεν υπάρχει
 * στιγμή όπου κάρτα και φάκελος διαφωνούν: ίδια αρχεία ⇒ ίδιο εξώφυλλο (Figma: «η πρώτη σελίδα», χωρίς αντίγραφο).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 Η ΣΕΙΡΑ: ΦΩΤΟΓΡΑΦΙΑ → ΣΧΕΔΙΟ → ΤΙΠΟΤΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * 0. ό,τι **όρισε ο άνθρωπος** (`coverFileId`, §2.13.2) — όσο το αρχείο ζει και απεικονίζεται·
 * 1. η **πρώτη φωτογραφία** που ανέβηκε (παλαιότερη — δεν «χορεύει» όταν προστίθενται νέες)·
 * 2. αλλιώς το **πρώτο σχέδιο** (κάτοψη · τοπογραφικό) που **έχει απεικόνιση** — για οικόπεδο είναι συχνά ό,τι πιο
 *    αναγνωρίσιμο υπάρχει·
 * 3. αλλιώς `null`: η κάρτα **λέει** την απουσία (ADR-777 §8.70 — «η απουσία δεν γεμίζει»), δεν βάζει εικονίδιο.
 *
 * ⚠️ **Σε ποια καρτέλα ανήκει ένα αρχείο το λέει ο ΕΝΑΣ κριτής** (`propertyDossierFileTabOf`), ο ίδιος με τη σελίδα
 * του φακέλου και τον γραφέα της βιτρίνας. Ένας κανόνας «κατηγορία `photos` ⇒ φωτογραφία» γραμμένος εδώ θα έχανε το
 * τοπογραφικό (`admin`/`documents`), όπως μετρήθηκε στο ADR-866 §2.11.
 *
 * ⚠️ **Καθαρό module** — κανένα React, κανένα I/O.
 */

import { isImageFile, isPdfFile } from '@/components/shared/files/utils/file-icons';
import { normalizeToISO } from '@/lib/date-local';
import type { TabReadFile } from '@/lib/files/upload-scope';
import { propertyDossierFileTabOf } from '@/lib/property-dossier/property-dossier-media';
import { publishRasterPathOf, type PublishRasterCandidate } from '@/services/floorplans/publish-raster';
import type { FileRecord } from '@/types/file-record';
import type { PropertyDossier } from '@/types/property-dossier';

/** Τι **είναι** το εξώφυλλο — αποφασίζει κόψιμο (`cover`) ⇄ ολόκληρο (`contain`) και το κείμενο του `alt`. */
export type DossierCoverKind = 'photo' | 'drawing';

/** Οι καρτέλες από τις οποίες βγαίνει εξώφυλλο, **με σειρά προτίμησης**. */
const COVER_TABS = ['photos', 'floorplan'] as const;

/** Ό,τι χρειάζεται η κρίση από ένα αρχείο — δομικό, το ικανοποιεί κάθε `FileRecord`. */
export type DossierCoverCandidate = TabReadFile &
  PublishRasterCandidate &
  Pick<FileRecord, 'id' | 'entityId' | 'createdAt' | 'contentType'>;

/**
 * Ο φάκελος όσο τον χρειάζεται η κρίση (ίδιο σχήμα με το `propertyDossierFileTabOf`) + η **παράκαμψη του ανθρώπου**.
 * Το `coverFileId` είναι προαιρετικό στον τύπο: όποιος ρωτά μόνο «είναι επιλέξιμο;» (ο γραφέας) δεν το έχει να το δώσει.
 */
export type DossierCoverOwner = Pick<PropertyDossier, 'id' | 'label' | 'userId' | 'type'> &
  Partial<Pick<PropertyDossier, 'coverFileId'>>;

export interface DossierCover<T extends DossierCoverCandidate> {
  readonly file: T;
  readonly kind: DossierCoverKind;
}

/**
 * **Έχει αυτό το σχέδιο απεικόνιση;** — εικόνα, PDF (σελίδα 1), ή σχέδιο με **έτοιμη** εικόνα δημοσίευσης (ADR-922).
 * Ένα DXF χωρίς έτοιμη εικόνα θα έδειχνε εικονίδιο αρχείου ⇒ δεν είναι εξώφυλλο.
 */
function isDepictedDrawing(file: DossierCoverCandidate): boolean {
  const { ext, contentType } = file;
  return isImageFile(ext, contentType) || isPdfFile(ext, contentType) || publishRasterPathOf(file) !== null;
}

/**
 * Το είδος εξωφύλλου που **μπορεί** να δώσει αυτό το αρχείο σε αυτόν τον φάκελο — ή `null` («δεν γίνεται εξώφυλλο»).
 *
 * 🔑 **Ο ΕΝΑΣ κριτής επιλεξιμότητας** (ADR-866 §2.13.2): τον ρωτούν η αυτόματη σειρά, το μενού «Ορισμός ως εξώφυλλο»
 * **και** ο γραφέας του server πριν αποθηκεύσει την επιλογή — ώστε ό,τι προσφέρει η οθόνη να είναι ό,τι δέχεται η πόρτα.
 */
export function dossierCoverKindOf(dossier: DossierCoverOwner, file: DossierCoverCandidate): DossierCoverKind | null {
  if (file.entityId !== dossier.id) return null;
  const tab = propertyDossierFileTabOf(dossier, file, COVER_TABS);
  if (tab === 'photos') return isImageFile(file.ext, file.contentType) ? 'photo' : null;
  if (tab === 'floorplan') return isDepictedDrawing(file) ? 'drawing' : null;
  return null;
}

/**
 * **Παλαιότερο πρώτα**, ισοπαλία κατά ταυτότητα — η σειρά δεν εξαρτάται από τη σειρά του στιγμιοτύπου.
 * Αρχείο χωρίς αναγνώσιμο χρόνο πηγαίνει **τελευταίο** (κενό string θα το έβαζε πρώτο, δηλαδή θα κέρδιζε το χαλασμένο).
 */
function byOldest(a: DossierCoverCandidate, b: DossierCoverCandidate): number {
  const at = normalizeToISO(a.createdAt);
  const bt = normalizeToISO(b.createdAt);
  if (at !== bt) {
    if (at === null) return 1;
    if (bt === null) return -1;
    return at < bt ? -1 : 1;
  }
  return a.id < b.id ? -1 : 1;
}

/**
 * **Το εξώφυλλο που ΟΡΙΣΕ ο άνθρωπος** — ή `null` όταν δεν όρισε, ή όταν το αρχείο δεν είναι πια ανάμεσα στα ζωντανά,
 * απεικονίσιμα αρχεία του φακέλου (κάδος · άλλαξε καρτέλα). Η οθόνη το ρωτά για να δείξει «Επαναφορά αυτόματου».
 */
export function dossierChosenCoverOf<T extends DossierCoverCandidate>(
  dossier: DossierCoverOwner,
  files: readonly T[],
): DossierCover<T> | null {
  const chosenId = dossier.coverFileId ?? null;
  if (chosenId === null) return null;
  const file = files.find((candidate) => candidate.id === chosenId);
  if (file === undefined) return null;
  const kind = dossierCoverKindOf(dossier, file);
  return kind === null ? null : { file, kind };
}

/**
 * **Οι υποψήφιοι για εξώφυλλο, με σειρά προτίμησης** — η επιλογή του ανθρώπου (αν ισχύει), μετά φωτογραφίες
 * (παλαιότερη πρώτη), μετά σχέδια με απεικόνιση.
 *
 * 🔑 **Λίστα, όχι ένα αρχείο** (ADR-866 §2.13, εύρημα 2026-12-01): όταν οι πηγές του πρώτου **εξαντληθούν** στην οθόνη
 * (τα bytes λείπουν, ο proxy δεν απάντησε), η κάρτα προχωρά στον επόμενο αντί να μείνει βουβό πλαίσιο. Η **κρίση** μένει
 * εδώ· η κάρτα μόνο περπατά τη λίστα.
 *
 * @param files — αρχεία **οποιωνδήποτε** φακέλων του ανθρώπου· όσα δεν είναι αυτού του φακέλου αγνοούνται.
 */
export function dossierCoverCandidatesOf<T extends DossierCoverCandidate>(
  dossier: DossierCoverOwner,
  files: readonly T[],
): readonly DossierCover<T>[] {
  const sorted = [...files].sort(byOldest);
  const covers: DossierCover<T>[] = [];
  // 🖼️ §2.13.2 — η επιλογή του ανθρώπου ΠΡΩΤΗ, εφόσον το αρχείο ζει ακόμη και απεικονίζεται· αλλιώς σιωπηλά το αυτόματο.
  const chosen = dossierChosenCoverOf(dossier, sorted);
  if (chosen !== null) covers.push(chosen);
  for (const wanted of ['photo', 'drawing'] as const) {
    for (const file of sorted) {
      if (file.id === chosen?.file.id) continue;
      if (dossierCoverKindOf(dossier, file) === wanted) covers.push({ file, kind: wanted });
    }
  }
  return covers;
}

/** **Το εξώφυλλο του φακέλου** — ο πρώτος υποψήφιος, ή `null` («δεν υπάρχει τίποτα να δειχθεί»). */
export function dossierCoverOf<T extends DossierCoverCandidate>(
  dossier: DossierCoverOwner,
  files: readonly T[],
): DossierCover<T> | null {
  return dossierCoverCandidatesOf(dossier, files)[0] ?? null;
}

/**
 * **Τα αρχεία ανά φάκελο** — μία διαμέριση για όλη τη λίστα, ώστε N κάρτες να μη σαρώνουν N φορές όλα τα αρχεία.
 * Φάκελος χωρίς αρχεία **δεν** έχει κλειδί: ο καλών διαβάζει «κενό».
 */
export function dossierFilesById<T extends Pick<FileRecord, 'entityId'>>(
  files: readonly T[],
): ReadonlyMap<string, readonly T[]> {
  const byDossier = new Map<string, T[]>();
  for (const file of files) {
    const bucket = byDossier.get(file.entityId);
    if (bucket === undefined) byDossier.set(file.entityId, [file]);
    else bucket.push(file);
  }
  return byDossier;
}
