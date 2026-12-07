/**
 * @fileoverview **Ο προσαρμογέας «εταιρεία → χρονολόγιο βίντεο»** — η ΜΟΝΗ πόρτα από τα δεδομένα της εταιρείας του
 *   χώρου προς τη μηχανή σύνθεσης (ADR-956 Δ3 · Δ14 · Δ15 · Δ17 · Δ19 · Δ50 · ADR-957 Δ35).
 * @module features/video-studio/company/company-video-timeline
 *
 * Καθαρή συνάρτηση: καμία ανάγνωση, κανένα React. Το στούντιο της δίνει ό,τι ήδη φόρτωσε (ταυτότητα χώρου + επαφή)
 * και μια μέτρηση κειμένου από καμβά· παίρνει πίσω χρονολόγια **έτοιμα** για προεπισκόπηση και εξαγωγή.
 *
 * 🔑 **Πρώτα ο κριτής** (`companyVideoReadiness`): ό,τι δεν είναι `ready` επιστρέφεται **αυτούσιο** — κανένα
 *    χρονολόγιο, ποτέ μισό βίντεο (Δ17).
 * 🔑 **Ένα χρονολόγιο ανά γλώσσα παρουσίασης** (Δ19), με το **δικό της** κείμενο και μόνο: λεζάντα φωτογραφίας που
 *    λείπει σε αυτή τη γλώσσα ⇒ **καμία** επικάλυψη εκεί. Γι' αυτό **όχι** `resolveLocalizedText` — εκείνο πέφτει σε
 *    άλλη γλώσσα, και ελληνική λεζάντα σε αγγλικό βίντεο είναι μαντεψιά.
 * 🔑 **Εικόνες** (Δ50): εξώφυλλο = η πρώτη της συλλογής, μετά οι υπόλοιπες **με τη σειρά της συλλογής** · λογότυπο =
 *    **μόνο** του χώρου (`brandLogo`, δημόσια αμετάβλητη διαδρομή) · φωτογραφία εκπροσώπου **ποτέ** (δεν είναι μέρος
 *    της συλλογής, άρα δεν φτάνει καν εδώ).
 * 🔑 **Σημείο εστίασης** (ADR-957 §3.25 Β3 · Β4): κάθε φωτογραφία, και το εξώφυλλο, κόβεται γύρω από το
 *    `resolvePhotoFocalPoint(δήλωση, αυτόματο)` — ο ΕΝΑΣ κανόνας «ο άνθρωπος υπερισχύει». Δήλωση = το `focalPoint` που
 *    έβαλε ο άνθρωπος (`readCompanyPhotos`)· αυτόματο = το `FileRecord.imageFocalPoint` του `fileId` (γεγονός του asset,
 *    το φέρνει ο καλών)· κανένα ⇒ κέντρο.
 * 🔑 **Τρόπος εμφάνισης της παρουσίασης = επιλογή του χρήστη** (Giorgio 2026-12-03, «όλα τα παραπάνω»):
 *    `over-photos` (προτάσεις πάνω στις φωτογραφίες, σαν υπότιτλοι) · `hook-only` (μόνο η πρώτη πρόταση, ως «γάντζος»
 *    στο εναρκτήριο πλάνο, Δ14 — το υπόλοιπο μένει για την αφήγηση) · `cards` (κάρτες κειμένου ανάμεσα στις
 *    φωτογραφίες). Σε κανέναν τρόπο δεν χάνεται κείμενο που επιλέχθηκε να φανεί.
 * 🔑 `missingSubjects` = συμβουλή του κριτή, **ποτέ** φράχτης — περνά αυτούσιο στο αποτέλεσμα.
 * 🔑 Η διάρκεια **δεν** κόβεται εδώ: τα όρια πλατφορμών τα κρίνει ο ΕΝΑΣ έλεγχος `platformConstraintIssues` (Δ36).
 */

import type { HumanLanguage } from '@/i18n/languages';
import { brandLogoPublicPath } from '@/lib/company/brand-logo-public-url';
import {
  TIMELINE_SCHEMA_VERSION,
  type TimelineAssetSources,
  type TimelineScene,
  type VideoOutputProfileId,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import type { CompanyPhoto } from '@/lib/contacts/company-photos';
import { resolvePhotoFocalPoint, type PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { splitSentences } from '@/lib/text/sentence-segments';
import { resolveCompanyName } from '@/services/company/company-name-resolver';
import { isCompanyContact, type CompanyContact } from '@/types/contacts/contracts';
import { getPrimaryPhone } from '@/types/contacts/helpers';
import { DEFAULT_REEL_ASPECT } from '../reel-kit/reel-aspect';
import { captionChunks, type ReelTextMeasure } from '../reel-kit/reel-captions';
import { REEL_FONT_FAMILY } from '../reel-kit/reel-frame';
import { finishReelPresenter, type ReelPresenter } from '../reel-kit/reel-presenter';
import {
  closingScene,
  reelSceneKit,
  introScene,
  photoScene,
  textCardScene,
  cardFrame,
  hookFrame,
  photoCaptionFrame,
  presentationFrame,
  roleMeasure,
  type ReelSceneKit,
} from '../reel-kit/reel-scenes';
import { resolveReelTemplate, type ReelTemplateId } from '../reel-kit/reel-templates';
import {
  companyGalleryPhotos,
  companyVideoReadiness,
  type CompanyVideoReadiness,
  type CompanyVideoReadinessInput,
} from './company-video-readiness';

/** Πώς φαίνεται η «Παρουσίαση εταιρείας» στο βίντεο — η σειρά είναι η σειρά του επιλογέα. */
export const COMPANY_PRESENTATION_MODES = ['over-photos', 'hook-only', 'cards'] as const;
export type CompanyPresentationMode = (typeof COMPANY_PRESENTATION_MODES)[number];

/** Τα `assetId` του χρονολογίου — ίδια σε κάθε γλώσσα, άρα οι εικόνες φορτώνονται **μία** φορά. */
export const COMPANY_VIDEO_LOGO_ASSET = 'logo';
export const companyVideoPhotoAsset = (index: number): string => `photo-${index}`;

export interface CompanyVideoTimelineInput extends CompanyVideoReadinessInput {
  readonly measure: ReelTextMeasure;
  /** Απόν ⇒ `reel` (9:16, Δ5). */
  readonly profile?: VideoOutputProfileId;
  /** Απόν ⇒ `over-photos`. */
  readonly presentationMode?: CompanyPresentationMode;
  /** `fileId → αυτόματο σημείο` (ADR-957 §3.25 Β4). Απόν ⇒ μόνο οι δηλώσεις του ανθρώπου. */
  readonly detectedFocalPoints?: ReadonlyMap<string, PhotoFocalPoint>;
  /** ADR-956 Δ42α — παρουσιαστής σε σταθερή γωνία· απόν ⇒ βίντεο ταυτόσημο. ⚠️ Δ42(α): ΟΧΙ η κουκουβάγια σε πελάτη. */
  readonly presenter?: ReelPresenter;
  /** Το στυλ του βίντεο (`reel-templates.ts`)· απόν ⇒ `classic` ⇒ χρονολόγιο ταυτόσημο με πριν τα πρότυπα. */
  readonly template?: ReelTemplateId;
}

export interface CompanyVideoLanguageVersion {
  readonly language: HumanLanguage;
  readonly timeline: VideoTimeline;
}

type ReadyReadiness = Extract<CompanyVideoReadiness, { kind: 'ready' }>;

export type CompanyVideoBuild =
  | Exclude<CompanyVideoReadiness, { kind: 'ready' }>
  | {
      readonly kind: 'built';
      readonly readiness: ReadyReadiness;
      readonly presentationMode: CompanyPresentationMode;
      /** `assetId → URL` όλων των εικόνων — κοινό για όλες τις γλώσσες (`loadTimelineAssets`). */
      readonly sources: TimelineAssetSources;
      /** Ένα χρονολόγιο ανά γλώσσα παρουσίασης, με τη σειρά του `HUMAN_LANGUAGES`. */
      readonly versions: readonly CompanyVideoLanguageVersion[];
    };

interface CompanyData {
  readonly contact: CompanyContact;
  readonly photos: readonly CompanyPhoto[];
  readonly name: string;
  readonly phone: string | null;
  readonly website: string | null;
}

/** Η ιστοσελίδα όπως διαβάζεται στην οθόνη: χωρίς πρωτόκολλο και τελική κάθετο. */
function displayWebsite(url: string | undefined): string | null {
  const shown = (url ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return shown.length > 0 ? shown : null;
}

/** Τα στοιχεία της κάρτας κλεισίματος (Δ15) — κοινά για το Reel εταιρείας και το Reel αγγελίας γραφείου (ADR-961). */
export interface CompanyClosingCard {
  readonly name: string;
  readonly phone: string | null;
  readonly website: string | null;
}

export function companyClosingCard(contact: CompanyContact): CompanyClosingCard {
  const name = resolveCompanyName({
    companyName: contact.companyName, tradeName: contact.tradeName, legalName: contact.legalName, displayName: contact.displayName,
  }).displayName;
  return { name, phone: getPrimaryPhone(contact) ?? null, website: displayWebsite(contact.websites?.[0]?.url) };
}

/** Το σημείο που θα κόψει κάθε φωτογραφία: η δήλωση, αλλιώς το αυτόματο του asset (`resolvePhotoFocalPoint`). */
function withResolvedFocalPoints(
  photos: readonly CompanyPhoto[],
  detected: ReadonlyMap<string, PhotoFocalPoint> | undefined,
): CompanyPhoto[] {
  return photos.map((photo) => {
    const auto = photo.fileId === null ? null : detected?.get(photo.fileId) ?? null;
    return { ...photo, focalPoint: resolvePhotoFocalPoint(photo.focalPoint, auto) };
  });
}

function companyDataOf(contact: CompanyContact, detected?: ReadonlyMap<string, PhotoFocalPoint>): CompanyData {
  return { contact, photos: withResolvedFocalPoints(companyGalleryPhotos(contact), detected), ...companyClosingCard(contact) };
}

function sourcesOf(logoFileId: string, photos: readonly CompanyPhoto[]): TimelineAssetSources {
  const out: Record<string, string> = { [COMPANY_VIDEO_LOGO_ASSET]: brandLogoPublicPath(logoFileId) };
  photos.forEach((photo, i) => { out[companyVideoPhotoAsset(i)] = photo.url; });
  return out;
}

/** `k` κομμάτια σε `n` θέσεις, με τη σειρά τους· λιγότερα κομμάτια ⇒ απλώνονται, περισσότερα ⇒ ομαδοποιούνται. */
function distribute(chunks: readonly string[], slots: number): string[][] {
  const out: string[][] = Array.from({ length: slots }, () => []);
  chunks.forEach((chunk, i) => out[Math.floor((i * slots) / chunks.length)].push(chunk));
  return out;
}

interface LanguageContext {
  readonly kit: ReelSceneKit;
  readonly data: CompanyData;
  readonly language: HumanLanguage;
  readonly presentation: string;
}

function photoCaptions(ctx: LanguageContext, photo: CompanyPhoto): string[] {
  return captionChunks(photo.caption[ctx.language] ?? '', ctx.language, photoCaptionFrame(ctx.kit), roleMeasure(ctx.kit, 'caption'));
}

/** Οι φωτογραφίες μετά το εξώφυλλο, με τα κομμάτια σώματος που τους αναλογούν. */
function photoScenes(ctx: LanguageContext, bodyByPhoto: readonly (readonly string[])[]): TimelineScene[] {
  return ctx.data.photos.slice(1).map((photo, i) => photoScene(ctx.kit, {
    id: `photo-${i + 1}`, assetId: companyVideoPhotoAsset(i + 1),
    bodyChunks: bodyByPhoto[i] ?? [], captionChunks: photoCaptions(ctx, photo), focalPoint: photo.focalPoint,
  }));
}

function interleaveCards(ctx: LanguageContext): TimelineScene[] {
  const cards = captionChunks(ctx.presentation, ctx.language, cardFrame(ctx.kit), roleMeasure(ctx.kit, 'body'))
    .map((chunk, i) => textCardScene(ctx.kit, `card-${i}`, chunk));
  const photos = photoScenes(ctx, []);
  const out: TimelineScene[] = [];
  for (let i = 0; i < Math.max(cards.length, photos.length); i++) {
    if (cards[i]) out.push(cards[i]);
    if (photos[i]) out.push(photos[i]);
  }
  return out;
}

/** Οι σκηνές μεταξύ εισαγωγής και κλεισίματος, κατά τον τρόπο εμφάνισης. */
function middleScenes(ctx: LanguageContext, mode: CompanyPresentationMode): TimelineScene[] {
  if (mode === 'cards') return interleaveCards(ctx);
  if (mode === 'hook-only') return photoScenes(ctx, []);
  const body = captionChunks(ctx.presentation, ctx.language, presentationFrame(ctx.kit), roleMeasure(ctx.kit, 'body'));
  return photoScenes(ctx, distribute(body, Math.max(ctx.data.photos.length - 1, 1)));
}

/** Ο «γάντζος» (Δ14): ολόκληρη η πρώτη πρόταση — σπάει σε εμφανίσεις αν χρειαστεί, ποτέ δεν κόβεται. */
function hookChunks(ctx: LanguageContext): string[] {
  const first = splitSentences(ctx.presentation, ctx.language)[0] ?? '';
  return captionChunks(first, ctx.language, hookFrame(ctx.kit), roleMeasure(ctx.kit, 'body'));
}

function timelineFor(ctx: LanguageContext, mode: CompanyPresentationMode): VideoTimeline {
  const { data, kit } = ctx;
  const scenes: TimelineScene[] = [
    introScene(kit, {
      coverAssetId: companyVideoPhotoAsset(0), coverFocalPoint: data.photos[0]?.focalPoint,
      logoAssetId: COMPANY_VIDEO_LOGO_ASSET, companyName: data.name,
      hookChunks: mode === 'hook-only' ? hookChunks(ctx) : [],
    }),
    ...middleScenes(ctx, mode),
    closingScene(kit, { logoAssetId: COMPANY_VIDEO_LOGO_ASSET, companyName: data.name, phone: data.phone, website: data.website }),
  ];
  return {
    schemaVersion: TIMELINE_SCHEMA_VERSION, profile: kit.profile, fontFamily: REEL_FONT_FAMILY,
    chapters: [{ id: 'company', title: data.name, scenes }],
  };
}

/** **Ο προσαρμογέας**: εταιρεία του χώρου → ένα χρονολόγιο ανά γλώσσα, ή η κατάσταση του κριτή αυτούσια. */
export function buildCompanyVideoTimelines(input: CompanyVideoTimelineInput): CompanyVideoBuild {
  const readiness = companyVideoReadiness(input);
  if (readiness.kind !== 'ready') return readiness;
  const { contact, identity } = input;
  // Ο κριτής εγγυάται επαφή-εταιρεία και λογότυπο· ο φρουρός υπάρχει για τον τύπο, όχι για κλάδο που συμβαίνει.
  if (contact === null || !isCompanyContact(contact) || identity.brandLogo === null) {
    return { kind: 'self-contact-unusable', reason: 'not-loaded' };
  }
  const mode = input.presentationMode ?? 'over-photos';
  const kit = reelSceneKit(
    input.profile ?? DEFAULT_REEL_ASPECT, input.measure, input.presenter ?? null, resolveReelTemplate(input.template),
  );
  const data = companyDataOf(contact, input.detectedFocalPoints);
  const versions = readiness.presentationLanguages.map((language) => ({
    language,
    timeline: finishReelPresenter(
      timelineFor({ kit, data, language, presentation: contact.companyPresentation?.[language] ?? '' }, mode),
    ),
  }));
  return { kind: 'built', readiness, presentationMode: mode, sources: sourcesOf(identity.brandLogo.fileId, data.photos), versions };
}
