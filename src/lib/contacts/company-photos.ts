/**
 * @fileoverview **Η ΣΥΛΛΟΓΗ ΦΩΤΟΓΡΑΦΙΩΝ ΤΗΣ ΕΤΑΙΡΕΙΑΣ** — γραφεία · εργοτάξια · ομάδα · μηχανήματα · έργα (ADR-956 (α)).
 * @module lib/contacts/company-photos
 * @related lib/listings/photo-caption (το αδελφό λεξιλόγιο των αγγελιών) · utils/contactForm/schema/company-field-schema
 *   (ο ΕΝΑΣ γραφέας/αναγνώστης) · features/video-studio/company/company-video-readiness (ο καταναλωτής)
 *
 * 🔑 **Διατεταγμένος πίνακας = σειρά· η πρώτη = εξώφυλλο.** Όπως το Google Business Profile (ένα `COVER`) και το Houzz
 *    (η πρώτη φωτογραφία ανοίγει το προφίλ). Ιδίωμα αλλαγής σειράς: **«να μπει πρώτη»** — το ίδιο με τις αγγελίες
 *    (ADR-841 Α14.7.4)· κανένα δεύτερο ιδίωμα σειράς στο προϊόν.
 * 🔑 **Ταυτότητα = `FileRecord.id`** (το δόγμα των δηλώσεων ανά φωτογραφία, `lib/listings/declared-file-map`): κάθε
 *    ανέβασμα επαφής γεννά ήδη `FileRecord` (ADR-031/292). `null` μόνο για παλιές διευθύνσεις χωρίς εγγραφή αρχείου —
 *    κρατιούνται, ώστε η πρώτη αποθήκευση να **μη** σβήσει ό,τι υπήρχε.
 * 🔑 **Είδος από κλειστό λεξιλόγιο** — το enum του Google Business Profile (`EXTERIOR · INTERIOR · AT_WORK · TEAMS ·
 *    PRODUCT`) προσαρμοσμένο σε κατασκευαστική (+ μηχανήματα, το «προϊόν» = ολοκληρωμένα έργα). ⛔ Χωρίς «Άλλο»:
 *    η απουσία είδους (`null`) **είναι** το «άλλο».
 * 🔑 **Λεζάντα πολύγλωσση** (`LocalizedText`) — ρητή απόκλιση από τη μονόγλωσση λεζάντα αγγελίας: το βίντεο εταιρείας
 *    βγαίνει **ανά γλώσσα** (ADR-956 Δ19), όπως η `companyPresentation`. Διπλή χρήση, όπως στο Houzz: κείμενο
 *    προσβασιμότητας (alt) **και** λεζάντα.
 * 🔑 **Σημείο εστίασης** (ADR-880 · ADR-957 §3.25 Β3) — «πού είναι το θέμα;», η ΙΔΙΑ έννοια και η ΙΔΙΑ ανάγνωση
 *    ({@link readPhotoFocalPoint}) με τις αγγελίες. Αποθηκεύεται **μόνο ό,τι δήλωσε ο άνθρωπος** (το αυτόματο είναι
 *    πρόταση στον διάλογο)· `null` ⇒ κέντρο. Το Reel εταιρείας κόβει γύρω του.
 * 🔑 `multiplePhotoURLs` = **παράγωγο** ({@link companyPhotoUrls}) για όσους το διαβάζουν ήδη (lightbox, παλιές οθόνες).
 *
 * ⚠️ **Καθαρό module** — κανένα React, κανένα Firestore.
 */

import { HUMAN_LANGUAGES } from '@/i18n/languages';
import { normalizeLocalizedText, type LocalizedText } from '@/i18n/localized-text';
import { readPhotoFocalPoint, type PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { storageObjectFromUrl } from '@/lib/storage/storage-object-url';

/** Τι δείχνει μια φωτογραφία εταιρείας — **η σειρά είναι η σειρά του επιλογέα**. */
export const COMPANY_PHOTO_SUBJECTS = ['exterior', 'interior', 'atWork', 'team', 'equipment', 'completedWork'] as const;

/** Δες {@link COMPANY_PHOTO_SUBJECTS}. **Κλειστή ένωση, ποτέ `string`.** */
export type CompanyPhotoSubject = (typeof COMPANY_PHOTO_SUBJECTS)[number];

/** Ανώτατο πλήθος: το Houzz χρησιμοποιεί 3–6 στο βίντεο εταιρείας, το Google προτείνει ≥3 ανά κατηγορία. */
export const COMPANY_PHOTOS_MAX = 12;

/** Όριο λεζάντας ανά γλώσσα — μία γραμμή κάτω από μικρογραφία (ίδιο με `PHOTO_CAPTION_TEXT_MAX` των αγγελιών). */
export const COMPANY_PHOTO_CAPTION_MAX = 120;

export interface CompanyPhoto {
  /** `FileRecord.id`· `null` = παλιά διεύθυνση χωρίς εγγραφή αρχείου. */
  readonly fileId: string | null;
  /** Μόνιμη διεύθυνση (`https://`) — ποτέ `blob:` ή `data:`. */
  readonly url: string;
  readonly subject: CompanyPhotoSubject | null;
  readonly caption: LocalizedText;
  /** Δηλωμένο σημείο εστίασης· `null` = κανείς δεν δήλωσε ⇒ κέντρο. */
  readonly focalPoint: PhotoFocalPoint | null;
}

function isSubject(value: unknown): value is CompanyPhotoSubject {
  return typeof value === 'string' && (COMPANY_PHOTO_SUBJECTS as readonly string[]).includes(value);
}

/**
 * Μόνιμη διεύθυνση; — `https://`, **ή** αντικείμενο του εξομοιωτή Storage κατά τον ΕΝΑ αναγνώστη URL αποθήκευσης
 * (σχήμα `firebase-emulator`, που υπάρχει μόνο όταν είναι ανοιχτή η σημαία του). Η παραγωγή μένει **ακριβώς** ίδια: το
 * `http://storage.googleapis.com/…` και το same-origin `/api/storage/file/…` απορρίπτονται όπως πριν. Οι προσωρινές
 * (`blob:`) και οι ενσωματωμένες (`data:`) δεν αποθηκεύονται **ποτέ**.
 *
 * ⚠️ Πριν (2026-12-04) δεχόταν μόνο `https://`: στους εξομοιωτές η ανεβασμένη φωτογραφία έπεφτε σιωπηλά κατά την
 *    ανάγνωση (0/12), οπότε ο κριτής του βίντεο δεν έφτανε ποτέ σε `ready`.
 */
export function isPersistentPhotoUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const url = value.trim();
  if (url.startsWith('blob:') || url.startsWith('data:')) return false;
  if (url.startsWith('https://')) return true;
  const ref = storageObjectFromUrl(url);
  return ref.outcome === 'object' && ref.scheme === 'firebase-emulator';
}

function captionOf(raw: unknown): LocalizedText {
  if (typeof raw !== 'object' || raw === null) return {};
  const normalized = normalizeLocalizedText(raw as Record<string, unknown>);
  const out: LocalizedText = {};
  for (const [language, text] of Object.entries(normalized) as [keyof LocalizedText, string][]) {
    out[language] = text.slice(0, COMPANY_PHOTO_CAPTION_MAX).trim();
  }
  return out;
}

function readOne(raw: unknown): CompanyPhoto | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (!isPersistentPhotoUrl(record.url)) return null;
  const fileId = typeof record.fileId === 'string' && record.fileId.trim() !== '' ? record.fileId.trim() : null;
  return {
    fileId,
    url: record.url.trim(),
    subject: isSubject(record.subject) ? record.subject : null,
    caption: captionOf(record.caption),
    focalPoint: readPhotoFocalPoint(record.focalPoint),
  };
}

/** Διεύθυνση χωρίς δηλώσεις — για παλιά έγγραφα και για ένα μόλις ανεβασμένο αρχείο. */
export function bareCompanyPhoto(url: string, fileId: string | null = null): CompanyPhoto {
  return { fileId, url: url.trim(), subject: null, caption: {}, focalPoint: null };
}

/**
 * **Η μία ανάγνωση** — ποτέ δεν πετά. Άκυρη γραμμή πέφτει **μόνη της**· διπλή διεύθυνση κρατιέται μία φορά· το
 * πλήθος κόβεται στο {@link COMPANY_PHOTOS_MAX}. Χωρίς `companyPhotos` ⇒ οι παλιές `legacyUrls` ως γυμνές εγγραφές.
 */
export function readCompanyPhotos(raw: unknown, legacyUrls?: unknown): CompanyPhoto[] {
  const source: CompanyPhoto[] = Array.isArray(raw)
    ? raw.map(readOne).filter((photo): photo is CompanyPhoto => photo !== null)
    : (Array.isArray(legacyUrls) ? legacyUrls : []).filter(isPersistentPhotoUrl).map((url) => bareCompanyPhoto(url));
  const seen = new Set<string>();
  return source.filter((photo) => !seen.has(photo.url) && seen.add(photo.url)).slice(0, COMPANY_PHOTOS_MAX);
}

/** Το παράγωγο `multiplePhotoURLs` — με τη σειρά της συλλογής. */
export function companyPhotoUrls(photos: readonly CompanyPhoto[]): string[] {
  return photos.map((photo) => photo.url);
}

/** Νέα φωτογραφία στο **τέλος** — αγνοείται αν η διεύθυνση υπάρχει ήδη ή αν γέμισε η συλλογή. */
export function withCompanyPhoto(photos: readonly CompanyPhoto[], photo: CompanyPhoto): CompanyPhoto[] {
  if (photos.length >= COMPANY_PHOTOS_MAX || photos.some((existing) => existing.url === photo.url)) return [...photos];
  return [...photos, photo];
}

/** Αφαίρεση κατά διεύθυνση (η διεύθυνση υπάρχει πάντα· το `fileId` όχι). */
export function withoutCompanyPhoto(photos: readonly CompanyPhoto[], url: string): CompanyPhoto[] {
  return photos.filter((photo) => photo.url !== url);
}

/** «Να μπει πρώτη» — γίνεται εξώφυλλο· οι υπόλοιπες κρατούν τη σχετική τους σειρά. */
export function moveCompanyPhotoFirst(photos: readonly CompanyPhoto[], url: string): CompanyPhoto[] {
  const target = photos.find((photo) => photo.url === url);
  return target === undefined ? [...photos] : [target, ...photos.filter((photo) => photo.url !== url)];
}

/** Οι δηλώσεις μιας φωτογραφίας που αλλάζει ο άνθρωπος στον διάλογο. */
export type CompanyPhotoDetails = Pick<CompanyPhoto, 'subject' | 'caption' | 'focalPoint'>;

/** Αλλαγή δηλώσεων (είδος / λεζάντα / σημείο εστίασης) μίας φωτογραφίας. */
export function withCompanyPhotoDetails(
  photos: readonly CompanyPhoto[],
  url: string,
  details: CompanyPhotoDetails,
): CompanyPhoto[] {
  return photos.map((photo) =>
    photo.url === url
      ? {
        ...photo,
        subject: details.subject,
        caption: captionOf(details.caption),
        focalPoint: readPhotoFocalPoint(details.focalPoint),
      }
      : photo,
  );
}

/** Τα είδη που **δεν** καλύπτει η συλλογή — συμβουλή (όχι φράχτης) για πληρέστερο βίντεο. */
export function missingCompanyPhotoSubjects(photos: readonly CompanyPhoto[]): CompanyPhotoSubject[] {
  const present = new Set(photos.map((photo) => photo.subject));
  return COMPANY_PHOTO_SUBJECTS.filter((subject) => !present.has(subject));
}

/**
 * Η λεζάντα μιας αποθηκευμένης φωτογραφίας ως **ταυτοτικό** κείμενο για το Ιστορικό (`el: … · en: …`, σειρά
 * `HUMAN_LANGUAGES`) — αντί για ωμό JSON. Χωρίς κείμενο ⇒ `null` («δεν υπάρχει»).
 */
export function formatCompanyPhotoCaption(item: Readonly<Record<string, unknown>>): string | null {
  const caption = captionOf(item.caption);
  const parts = HUMAN_LANGUAGES.filter((language) => caption[language] !== undefined)
    .map((language) => `${language}: ${caption[language]}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/**
 * Το σημείο εστίασης μιας αποθηκευμένης φωτογραφίας ως **ταυτοτικό** κείμενο για το Ιστορικό (`x 30% · y 60%`) —
 * αντί για ωμό JSON. Χωρίς δήλωση ⇒ `null` («δεν υπάρχει»).
 */
export function formatCompanyPhotoFocalPoint(item: Readonly<Record<string, unknown>>): string | null {
  const point = readPhotoFocalPoint(item.focalPoint);
  return point === null ? null : `x ${Math.round(point.x * 100)}% · y ${Math.round(point.y * 100)}%`;
}
