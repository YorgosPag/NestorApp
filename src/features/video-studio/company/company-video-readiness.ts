/**
 * @fileoverview **Έλεγχος πριν την παραγωγή του βίντεο εταιρείας** — «τι λείπει;» αντί για μισό βίντεο
 *   (ADR-956 Δ17 · Δ44 · Δ50 · Δ11).
 * @module features/video-studio/company/company-video-readiness
 *
 * Καθαρή συνάρτηση: καμία ανάγνωση, κανένα React. Την καλεί το στούντιο (Δ3) **πριν** ξεκινήσει ο προσαρμογέας
 * εταιρεία → χρονολόγιο, και την ξανακαλεί σε κάθε αλλαγή των δεδομένων.
 *
 * 🔑 **Ποια εταιρεία** (Δ11 · Δ44): **μόνο** η επαφή του χώρου (`selfContact`, ADR-951), κριμένη με τον ΕΝΑ κριτή
 *    `isWorkspaceSelfContact`. Χωρίς δεσμό ⇒ `no-self-contact` — η εφαρμογή **δεν μαντεύει**· το `mayDeclare` (το
 *    `canEdit` που έκρινε ο server) λέει αν η οθόνη δείχνει «Δηλώστε την εταιρεία σας» ή «ζητήστε το από τον διαχειριστή».
 * 🔑 **Τι μετράει** (Δ17 · Δ50):
 *    - λογότυπο = **μόνο** `companies.brandLogo` (ADR-951 §4.11) — ποτέ το κρυφό `logoURL` της επαφής·
 *    - φωτογραφίες = **μόνο** η συλλογή της εταιρείας (`companyPhotos`, ADR-956 (α) — παλιά έγγραφα: `multiplePhotoURLs`) — **ποτέ** η φωτογραφία του εκπροσώπου
 *      (`photoURL` / `representativePhotoURL`): το πρόσωπο ανήκει στον άνθρωπο, όχι στην εταιρεία·
 *    - παρουσίαση = `companyPresentation`, σε **τουλάχιστον μία** γλώσσα.
 * 🔑 **Κατώφλι φωτογραφιών = 3**: όσες ζητά το Houzz Pro για το «Company Highlight Video» (το ίδιο προϊόν με το δικό μας).
 * 🔑 Πέρα από τους μεγάλους: επιστρέφει **σε ποιες γλώσσες** υπάρχει η παρουσίαση, ώστε το στούντιο να προσφέρει μόνο
 *    τις εκδοχές γλώσσας που μπορούν να βγουν (Δ19), αντί να το ανακαλύψει ο χρήστης στη μέση της παραγωγής.
 */

import { HUMAN_LANGUAGES, type HumanLanguage } from '@/i18n/languages';
import type { LocalizedText } from '@/i18n/localized-text';
import {
  missingCompanyPhotoSubjects,
  readCompanyPhotos,
  type CompanyPhoto,
  type CompanyPhotoSubject,
} from '@/lib/contacts/company-photos';
import { isWorkspaceSelfContact } from '@/lib/company/self-contact-ref';
import type { WorkspaceIdentityResponse, WorkspaceSelfContact } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';

/** Ελάχιστες φωτογραφίες εταιρείας για βίντεο (Houzz Pro: τουλάχιστον 3 για το «Company Highlight Video»). */
export const COMPANY_VIDEO_MIN_PHOTOS = 3;

/** Τα στοιχεία χωρίς τα οποία **δεν** ξεκινά η παραγωγή — με τη σειρά που τα δείχνει η οθόνη. */
export const COMPANY_VIDEO_REQUIREMENTS = ['logo', 'photos', 'presentation'] as const;

export type CompanyVideoRequirement = (typeof COMPANY_VIDEO_REQUIREMENTS)[number];

/** Ένα στοιχείο που λείπει — οι φωτογραφίες λένε και **πόσες** (η οθόνη γράφει «2 από 3»). */
export type CompanyVideoGap =
  | { readonly requirement: 'logo' }
  | { readonly requirement: 'photos'; readonly have: number; readonly need: number }
  | { readonly requirement: 'presentation' };

/** Γιατί η δηλωμένη επαφή του χώρου δεν μπορεί να γίνει βίντεο. */
export type SelfContactUnusableReason =
  /** Δεν φορτώθηκε (διαγράφηκε, ξένος χώρος) ή δεν είναι αυτή που δείχνει ο δεσμός. */
  | 'not-loaded'
  /** Ο δεσμός δείχνει επαφή που δεν είναι νομικό πρόσωπο. */
  | 'not-a-company'
  /** Αρχειοθετημένη / στον κάδο. */
  | 'inactive';

export type CompanyVideoReadiness =
  /** Δ44 — ο χώρος δεν έχει δηλώσει «εταιρεία μας». */
  | { readonly kind: 'no-self-contact'; readonly mayDeclare: boolean }
  | { readonly kind: 'self-contact-unusable'; readonly reason: SelfContactUnusableReason }
  /** Δ17 — λείπουν στοιχεία· η παραγωγή δεν ξεκινά. */
  | { readonly kind: 'incomplete'; readonly contactId: string; readonly gaps: readonly CompanyVideoGap[] }
  | {
      readonly kind: 'ready';
      readonly contactId: string;
      readonly photoCount: number;
      /** Η πρώτη φωτογραφία της συλλογής — το εναρκτήριο πλάνο (Google Business Profile `COVER`). */
      readonly cover: CompanyPhoto;
      /** Συμβουλή, **όχι** φράχτης: είδη που δεν καλύπτει η συλλογή (π.χ. «καμία φωτογραφία ομάδας»). */
      readonly missingSubjects: readonly CompanyPhotoSubject[];
      /** Οι γλώσσες στις οποίες υπάρχει παρουσίαση — οι εκδοχές βίντεο που μπορούν να βγουν (Δ19). */
      readonly presentationLanguages: readonly HumanLanguage[];
    };

export interface CompanyVideoReadinessInput {
  /** Η ταυτότητα του χώρου (`GET /api/companies/identity`, ADR-951 §4.8). */
  readonly identity: WorkspaceIdentityResponse;
  /** Η επαφή που δείχνει ο δεσμός, όπως φορτώθηκε — `null` αν δεν βρέθηκε. */
  readonly contact: Contact | null;
}

/** Η συλλογή της εταιρείας από τον ΕΝΑ αναγνώστη (μόνιμες διευθύνσεις μόνο)· μη-εταιρεία ⇒ κενή. */
export function companyGalleryPhotos(contact: Contact): CompanyPhoto[] {
  return contact.type === 'company' ? readCompanyPhotos(contact.companyPhotos, contact.multiplePhotoURLs) : [];
}

/** Οι γλώσσες με μη κενό κείμενο, με τη σειρά του `HUMAN_LANGUAGES`. */
export function presentationLanguagesOf(text: LocalizedText | undefined): HumanLanguage[] {
  return HUMAN_LANGUAGES.filter((language) => (text?.[language] ?? '').trim().length > 0);
}

function unusableReason(contact: Contact | null, link: WorkspaceSelfContact): SelfContactUnusableReason | null {
  if (contact === null || !isWorkspaceSelfContact(contact.id ?? '', link)) return 'not-loaded';
  if (contact.type !== 'company') return 'not-a-company';
  return contact.status === 'active' ? null : 'inactive';
}

function gapsOf(identity: WorkspaceIdentityResponse, photoCount: number, languages: readonly HumanLanguage[]): CompanyVideoGap[] {
  const gaps: CompanyVideoGap[] = [];
  if (identity.brandLogo === null) gaps.push({ requirement: 'logo' });
  if (photoCount < COMPANY_VIDEO_MIN_PHOTOS) gaps.push({ requirement: 'photos', have: photoCount, need: COMPANY_VIDEO_MIN_PHOTOS });
  if (languages.length === 0) gaps.push({ requirement: 'presentation' });
  return gaps;
}

/** **Ο ένας κριτής** «μπορεί να ξεκινήσει το βίντεο εταιρείας;». */
export function companyVideoReadiness({ identity, contact }: CompanyVideoReadinessInput): CompanyVideoReadiness {
  const link = identity.selfContact;
  if (link === null) return { kind: 'no-self-contact', mayDeclare: identity.canEdit };
  const contactId = link.contactId;
  const reason = unusableReason(contact, link);
  if (reason !== null || contact === null) return { kind: 'self-contact-unusable', reason: reason ?? 'not-loaded' };
  const photos = companyGalleryPhotos(contact);
  const photoCount = photos.length;
  const presentation = contact.type === 'company' ? contact.companyPresentation : undefined;
  const languages = presentationLanguagesOf(presentation);
  const gaps = gapsOf(identity, photoCount, languages);
  if (gaps.length > 0 || photos[0] === undefined) return { kind: 'incomplete', contactId, gaps };
  return {
    kind: 'ready', contactId, photoCount, cover: photos[0],
    missingSubjects: missingCompanyPhotoSubjects(photos), presentationLanguages: languages,
  };
}
