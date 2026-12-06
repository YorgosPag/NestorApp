/**
 * @fileoverview **Ο προσαρμογέας «αγγελία → χρονολόγιο βίντεο»** — η ΜΟΝΗ πόρτα από τη δημόσια αγγελία προς τη μηχανή
 *   σύνθεσης (ADR-956 Δ54 · Δ55 · ADR-961 Φ2).
 * @module features/video-studio/listing/listing-video-timeline
 *
 * Καθαρή συνάρτηση: καμία ανάγνωση, κανένα React, κανένα `t`. Ο καλών δίνει την αγγελία (από το σύνορο ανάγνωσης), τα
 * **ήδη μεταφρασμένα** κείμενα και την κάρτα κλεισίματος· παίρνει πίσω ένα χρονολόγιο έτοιμο για προεπισκόπηση/εξαγωγή.
 *
 * 🔑 **Πρώτα ο κριτής** (`listingVideoReadiness`): ό,τι δεν είναι `ready` επιστρέφεται αυτούσιο, ποτέ μισό βίντεο.
 * 🔑 **Σκηνές**: εξώφυλλο (τίτλος + τιμή) · η συλλογή με τη σειρά της αγγελίας · κάτοψη σε λευκό χαρτί (αν υπάρχει) ·
 *    κάρτα στοιχείων (ΜΟΝΟ από πεδία της `PublicListing` — ό,τι λείπει παραλείπεται) · κλείσιμο.
 * 🔑 **Κλείσιμο (Δ55)**: γραφείο ⇒ η κάρτα της εταιρείας (λογότυπο χώρου · όνομα · τηλέφωνο · ιστοσελίδα), χωρίς QR·
 *    ιδιώτης ⇒ ουδέτερη, **χωρίς** λογότυπο και **χωρίς** τηλέφωνο, μόνο QR προς τη δημόσια σελίδα + μία φράση.
 * 🔑 Οι σκηνές και η παλέτα είναι οι ΚΟΙΝΕΣ του `reel-kit` — καμία δεύτερη γεωμετρία.
 * 🔑 **Asset id = θέση στην ΑΓΓΕΛΙΑ, όχι στο βίντεο (ADR-956 Δ59)**: οι πηγές χαρτογραφούν ΟΛΕΣ τις φωτογραφίες της
 *    αγγελίας και οι σκηνές δείχνουν όποιες διάλεξε ο άνθρωπος. Αλλαγή επιλογής/σειράς ⇒ ίδιες πηγές ⇒ καμία νέα φόρτωση
 *    εικόνων, ο επεξεργαστής μένει ανοιχτός. Χωρίς επιλογή οι δύο θέσεις συμπίπτουν ⇒ χρονολόγιο bit-ίδιο.
 * 🔑 **Σημείο εστίασης (ADR-957 §3.25 · ADR-880)**: κάθε φωτογραφία φέρνει το `focalPoint` της αγγελίας μέσω του ΕΝΟΣ
 *    αναγνώστη `readPhotoFocalPoint` — ίδιο κάδρο με τις κάρτες web, σε κάθε σχήμα.
 */

import type { HumanLanguage } from '@/i18n/languages';
import { readPhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import {
  TIMELINE_SCHEMA_VERSION,
  type TimelineAssetSources,
  type TimelineScene,
  type VideoOutputProfileId,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import type { CompanyClosingCard } from '../company/company-video-timeline';
import { DEFAULT_REEL_ASPECT } from '../reel-kit/reel-aspect';
import { captionChunks, type ReelTextMeasure } from '../reel-kit/reel-captions';
import { REEL_FONT_FAMILY } from '../reel-kit/reel-frame';
import { finishReelPresenter, type ReelPresenter } from '../reel-kit/reel-presenter';
import {
  cardFrame,
  closingScene,
  figureCardScene,
  hookFrame,
  introScene,
  photoScene,
  reelSceneKit,
  textCardScene,
  type ReelSceneKit,
} from '../reel-kit/reel-scenes';
import {
  listingVideoPhotos,
  listingVideoReadiness,
  type ListingVideoReadiness,
  type ListingVideoReadinessInput,
} from './listing-video-readiness';

export const LISTING_VIDEO_LOGO_ASSET = 'logo';
export const LISTING_VIDEO_QR_ASSET = 'qr';
export const LISTING_VIDEO_FLOORPLAN_ASSET = 'floorplan';
export const listingVideoPhotoAsset = (index: number): string => `photo-${index}`;

/** Η κάρτα κλεισίματος, ανά θεματοφυλακή (Δ55). */
export type ListingReelClosing =
  | { readonly kind: 'agency'; readonly card: CompanyClosingCard; readonly logoUrl: string | null }
  | { readonly kind: 'personal'; readonly qrImage: string; readonly qrLabel: string };

/** Τα κείμενα του βίντεο, ήδη μεταφρασμένα στη γλώσσα του (καθαρή συνάρτηση: κανένα `t` εδώ). */
export interface ListingReelTexts {
  readonly price: string;
  /** Οι γραμμές της κάρτας στοιχείων (π.χ. «120 m²» · «3 υπνοδωμάτια»)· κενό ⇒ καμία κάρτα. */
  readonly facts: readonly string[];
}

export interface ListingVideoTimelineInput extends ListingVideoReadinessInput {
  readonly language: HumanLanguage;
  readonly texts: ListingReelTexts;
  /** `null` όσο το QR του ιδιώτη δεν έχει ακόμη αποδοθεί σε εικόνα. */
  readonly closing: ListingReelClosing | null;
  readonly measure: ReelTextMeasure;
  /** Απόν ⇒ `DEFAULT_REEL_ASPECT` (9:16, Δ5 · ADR-957 §3.24). */
  readonly profile?: VideoOutputProfileId;
  /** ADR-956 Δ42α — παρουσιαστής σε σταθερή γωνία· απόν ⇒ βίντεο ταυτόσημο. ⚠️ Δ42(α): ΟΧΙ η κουκουβάγια σε πελάτη. */
  readonly presenter?: ReelPresenter;
}

export type ListingVideoBuild =
  | Extract<ListingVideoReadiness, { kind: 'incomplete' }>
  | { readonly kind: 'pending' }
  | {
      readonly kind: 'built';
      readonly readiness: Extract<ListingVideoReadiness, { kind: 'ready' }>;
      readonly sources: TimelineAssetSources;
      readonly timeline: VideoTimeline;
    };

type Ready = Extract<ListingVideoReadiness, { kind: 'ready' }>;

/** Asset id ανά φωτογραφία (url → `photo-N`, N = θέση στην αγγελία) — ΣΤΑΘΕΡΟ σε κάθε επιλογή/σειρά (Δ59). */
type PhotoAssetOf = (url: string) => string;

function photoAssetIndex(listing: Ready['listing']): { readonly all: readonly string[]; readonly assetOf: PhotoAssetOf } {
  const all = listingVideoPhotos(listing).map((photo) => photo.url);
  const index = new Map(all.map((url, i) => [url, listingVideoPhotoAsset(i)]));
  return {
    all,
    assetOf: (url) => {
      const id = index.get(url);
      // Αναλλοίωτο: ο κριτής διαλέγει ΜΟΝΟ από τις ίδιες φωτογραφίες — ποτέ asset χωρίς πηγή.
      if (id === undefined) throw new Error(`listing reel: photo outside the listing (${url})`);
      return id;
    },
  };
}

function sourcesOf(ready: Ready, allPhotos: readonly string[], closing: ListingReelClosing): TimelineAssetSources {
  const out: Record<string, string> = {};
  allPhotos.forEach((url, i) => { out[listingVideoPhotoAsset(i)] = url; });
  if (ready.floorplan !== null) out[LISTING_VIDEO_FLOORPLAN_ASSET] = ready.floorplan.url;
  if (closing.kind === 'agency' && closing.logoUrl !== null) out[LISTING_VIDEO_LOGO_ASSET] = closing.logoUrl;
  if (closing.kind === 'personal') out[LISTING_VIDEO_QR_ASSET] = closing.qrImage;
  return out;
}

function closingOf(kit: ReelSceneKit, title: string, closing: ListingReelClosing): TimelineScene {
  if (closing.kind === 'agency') {
    const { card, logoUrl } = closing;
    return closingScene(kit, {
      logoAssetId: logoUrl !== null ? LISTING_VIDEO_LOGO_ASSET : null,
      companyName: card.name, phone: card.phone, website: card.website,
    });
  }
  return closingScene(kit, {
    logoAssetId: null, companyName: title, phone: null, website: null,
    qr: { assetId: LISTING_VIDEO_QR_ASSET, label: closing.qrLabel },
  });
}

function factCards(kit: ReelSceneKit, language: HumanLanguage, facts: readonly string[]): TimelineScene[] {
  if (facts.length === 0) return [];
  return captionChunks(facts.join(' · '), language, cardFrame(kit), kit.measure)
    .map((chunk, i) => textCardScene(kit, `facts-${i}`, chunk));
}

function scenesOf(
  kit: ReelSceneKit, ready: Ready, input: ListingVideoTimelineInput, closing: ListingReelClosing, assetOf: PhotoAssetOf,
): TimelineScene[] {
  const { listing, photos, floorplan } = ready;
  const logo = closing.kind === 'agency' && closing.logoUrl !== null ? LISTING_VIDEO_LOGO_ASSET : null;
  return [
    introScene(kit, {
      coverAssetId: assetOf(photos[0].url), coverFocalPoint: readPhotoFocalPoint(photos[0].focalPoint),
      logoAssetId: logo, companyName: listing.title,
      hookChunks: captionChunks(input.texts.price, input.language, hookFrame(kit), kit.measure),
    }),
    ...photos.slice(1).map((photo, i) => photoScene(kit, {
      id: `photo-${i + 1}`, assetId: assetOf(photo.url), focalPoint: readPhotoFocalPoint(photo.focalPoint),
      bodyChunks: [], captionChunks: [],
    })),
    ...(floorplan !== null ? [figureCardScene(kit, 'floorplan', LISTING_VIDEO_FLOORPLAN_ASSET)] : []),
    ...factCards(kit, input.language, input.texts.facts),
    closingOf(kit, listing.title, closing),
  ];
}

/** **Ο προσαρμογέας**: αγγελία → ένα χρονολόγιο στη γλώσσα του, ή η κατάσταση του κριτή αυτούσια. */
export function buildListingVideoTimeline(input: ListingVideoTimelineInput): ListingVideoBuild {
  const readiness = listingVideoReadiness(input);
  if (readiness.kind !== 'ready') return readiness;
  if (input.closing === null) return { kind: 'pending' };
  const kit = reelSceneKit(input.profile ?? DEFAULT_REEL_ASPECT, input.measure, input.presenter ?? null);
  const { all, assetOf } = photoAssetIndex(readiness.listing);
  const scenes = scenesOf(kit, readiness, input, input.closing, assetOf);
  const timeline: VideoTimeline = finishReelPresenter({
    schemaVersion: TIMELINE_SCHEMA_VERSION, profile: kit.profile, fontFamily: REEL_FONT_FAMILY,
    chapters: [{ id: 'listing', title: readiness.listing.title, scenes }],
  });
  return { kind: 'built', readiness, sources: sourcesOf(readiness, all, input.closing), timeline };
}
