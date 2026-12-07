/**
 * @fileoverview **Τα πρότυπα των Reels οντοτήτων** (εταιρεία · αγγελία): ρυθμός, παλέτα, γράμματα, κίνηση και μετάβαση
 *   σκηνών — ό,τι ένα πρότυπο διαλέγει, σε ΕΝΑ σπίτι, χωριστά από τη γεωμετρία του καρέ (`reel-frame.ts`).
 *   (ADR-956 Δ5 · Δ36 · ADR-957 Μ9.2 · §3.21 · §3.26 — Φ1-Β των προτύπων Reel.)
 * @module features/video-studio/reel-kit/reel-templates
 *
 * 🔑 **Μόνο δεδομένα**: ο κατάλογος είναι JSON-ασφαλής· καμία ζωγραφική, καμία νέα μηχανή. Γράμματα από το ΕΝΑ
 *    μητρώο (`VIDEO_FONTS`, ανά ρόλο), μεταβάσεις από το λεξιλόγιο της μηχανής (`SceneTransition` · `LayerTransitionKind`).
 * 🔑 **`classic` = το βίντεο όπως ήταν**: οι σταθερές `REEL_TIMING` · `REEL_PALETTE` · `REEL_TYPE_SCALE` αυτούσιες,
 *    κανένα `fontId`, καμία μετάβαση ⇒ χρονολόγιο bit-ίδιο (φρουρός: τα snapshots).
 * 🔑 **Ταχύτητα ανάγνωσης = Netflix Greek Timed Text Style Guide**: ζει στο `VIDEO_CAPTION_RULES` (ADR-957 §3.18)·
 *    εδώ μόνο οι χρόνοι εμφάνισης/απόσυρσης. Η ανάγνωση υπερισχύει κάθε ρυθμού (`Math.max`, στο `reel-scenes.ts`)· τα
 *    `textEnterSec`/`textExitSec` ΔΕΝ αλλάζουν ανά πρότυπο (Κ3/Κ4 #2).
 * ⚠️ **Κρίση πράκτορα, όχι μέτρηση**: οι χρόνοι (classic 3″/3″/4″ · modern 2,5″/2″/3,5″), τα βάρη, οι σκιάσεις και οι
 *    μεταβάσεις των `minimal`/`modern` — σύνηθες εύρος slideshow reels· ρυθμίζονται μόνο εδώ. Η αντίθεση **δεν** είναι
 *    κρίση: τη φυλάει το test του καταλόγου (WCAG 4,5:1 κειμένου κάρτας).
 * ⚠️ **Παλέτα ουδέτερη** μέχρι να υπάρξουν εταιρικά χρώματα στην ταυτότητα του χώρου (Δ16): το λογότυπο και οι
 *    φωτογραφίες κουβαλούν την ταυτότητα.
 * ⛔ Κανένα πεδίο μουσικής (Ε8): η μουσική προτείνεται, δεν μπαίνει αυτόματα — όχι σε αυτή τη φάση.
 */

import type { VideoFontId } from '@/config/video-fonts';
import type { LayerTransitionKind, SceneTransition, TimelineTextLayer } from '@/lib/media/video-composer';

/** Χρόνοι του βίντεο εταιρείας, σε δευτερόλεπτα — ο ρυθμός του `classic`. */
export const REEL_TIMING = {
  /** Εναρκτήριο πλάνο (εξώφυλλο + λογότυπο + όνομα) χωρίς «γάντζο». */
  introSec: 3,
  /** Φωτογραφία χωρίς κείμενο. */
  photoDwellSec: 3,
  /** Κάρτα κλεισίματος (Δ15). */
  closingSec: 4,
  /** Εμφάνιση / απόσυρση κειμένου. (Ο ρυθμός ανάγνωσης ζει στο `VIDEO_CAPTION_RULES`, ADR-957 §3.18.) */
  textEnterSec: 0.4,
  textExitSec: 0.3,
} as const;

/** Χρώματα — δεδομένα καμβά, όχι CSS. Η παλέτα του `classic`. */
export const REEL_PALETTE = {
  /** Κείμενο πάνω σε φωτογραφία (με σκίαση). */
  text: '#ffffff',
  secondaryText: 'rgba(255, 255, 255, 0.82)',
  /** Σκίαση πάνω στη φωτογραφία, μόνο όταν υπάρχει κείμενο — αναγνωσιμότητα χωρίς σκίαση γραμμάτων. */
  scrim: 'rgba(0, 0, 0, 0.42)',
  card: '#0f172a',
  /** Κείμενο πάνω στην κάρτα (κάρτα κειμένου · κλείσιμο) — χωριστό, ώστε ανοιχτή κάρτα να μη θέλει λευκά γράμματα. */
  cardText: '#ffffff',
  /** Χαρτί σχεδίου (κάτοψη): πάντα λευκό, όπως τυπώνεται (ADR-961 Φ2). */
  paper: '#ffffff',
} as const;

/** Ρόλοι κειμένου — μέγεθος σε κλάσμα της μικρής πλευράς (η μετατροπή: `fontSizeFor` του `reel-frame.ts`). */
export const REEL_TYPE_SCALE = {
  name: { shortSide: 0.07, weight: 800 },
  body: { shortSide: 0.05, weight: 700 },
  caption: { shortSide: 0.038, weight: 500 },
  contact: { shortSide: 0.045, weight: 600 },
} as const;

export type ReelTextRole = keyof typeof REEL_TYPE_SCALE;

/** Η ΡΙΖΑ του λεξιλογίου (CHECK 3.73) — η σειρά είναι η σειρά του επιλογέα. */
export const REEL_TEMPLATE_IDS = ['classic', 'minimal', 'modern'] as const;
export type ReelTemplateId = (typeof REEL_TEMPLATE_IDS)[number];

export type ReelPacing = { readonly [K in keyof typeof REEL_TIMING]: number };
export type ReelPalette = { readonly [K in keyof typeof REEL_PALETTE]: string };
export type ReelTypeScale = {
  readonly [R in ReelTextRole]: { readonly shortSide: number; readonly weight: TimelineTextLayer['fontWeight'] };
};

export interface ReelTemplate {
  readonly pacing: ReelPacing;
  readonly palette: ReelPalette;
  /** `fonts[ρόλος] = null` ⇒ η οικογένεια του χρονολογίου (`REEL_FONT_FAMILY`) ⇒ στρώμα χωρίς `fontId`. */
  readonly type: { readonly scale: ReelTypeScale; readonly fonts: { readonly [R in ReelTextRole]: VideoFontId | null } };
  /** Είσοδος κειμένου · είσοδος σήματος (λογότυπο/QR) και η διάρκειά της. Η απόσυρση κειμένου μένει `fade`. */
  readonly motion: { readonly text: LayerTransitionKind; readonly mark: LayerTransitionKind; readonly markSec: number };
  /** Η μετάβαση ΠΡΟΣ κάθε σκηνή εκτός της πρώτης· `null` ⇒ κόψιμο (όπως πριν). */
  readonly sceneTransition: SceneTransition | null;
}

const NO_FONTS = { name: null, body: null, caption: null, contact: null } as const;

export const REEL_TEMPLATES = {
  classic: {
    pacing: REEL_TIMING,
    palette: REEL_PALETTE,
    type: { scale: REEL_TYPE_SCALE, fonts: NO_FONTS },
    motion: { text: 'fade', mark: 'scale', markSec: 0.6 },
    sceneTransition: null,
  },
  /** Ήσυχο: σερίφ τίτλος, λεπτά γράμματα, ελαφριά σκίαση, λευκή κάρτα με σκούρο κείμενο, απαλή διάλυση. */
  minimal: {
    pacing: REEL_TIMING,
    palette: {
      text: '#ffffff',
      secondaryText: 'rgba(255, 255, 255, 0.86)',
      scrim: 'rgba(0, 0, 0, 0.32)',
      card: '#ffffff',
      cardText: '#111827',
      paper: '#ffffff',
    },
    type: {
      scale: {
        name: { shortSide: 0.07, weight: 600 },
        body: { shortSide: 0.05, weight: 500 },
        caption: { shortSide: 0.038, weight: 400 },
        contact: { shortSide: 0.045, weight: 500 },
      },
      fonts: { name: 'noto-serif', body: 'roboto', caption: 'roboto', contact: 'roboto' },
    },
    motion: { text: 'fade', mark: 'fade', markSec: 0.6 },
    sceneTransition: { kind: 'crossfade', durationSec: 0.4 },
  },
  /**
   * Γρήγορο: συντομότερες σκηνές, βαριά γράμματα, κείμενο που «σκάει» (`scale`), μετάβαση σάρωσης.
   * ⚠️ **Καμία κίνηση που ΜΕΤΑΤΟΠΙΖΕΙ κουτί**: η περιοχή κειμένου του 9:16 ΕΙΝΑΙ ήδη η τομή των ζωνών ασφαλείας, άρα
   *    ό,τι ξεκινά μετατοπισμένο βγαίνει κάτω από το UI των πλατφορμών (μετρημένο με `safeZoneIssues`):
   *    - `slide` (μετάβαση): `dx = 1 − p` σε ΟΛΗ την εισερχόμενη σκηνή ⇒ λογότυπο στη δεξιά στήλη, 2–4 καρέ.
   *    - `slide-up` (κείμενο): `dy = 6%` προς τα κάτω ⇒ ιστοσελίδα στην κάτω ζώνη του TikTok, ~0,25″.
   *    Το `wipe` αποκαλύπτει τη σκηνή στη ΘΕΣΗ της· το `scale` (0,85→1 γύρω από το κέντρο) μένει μέσα στο κουτί.
   */
  modern: {
    pacing: { ...REEL_TIMING, introSec: 2.5, photoDwellSec: 2, closingSec: 3.5 },
    palette: { ...REEL_PALETTE, secondaryText: 'rgba(255, 255, 255, 0.88)', scrim: 'rgba(0, 0, 0, 0.48)' },
    type: {
      scale: {
        name: { shortSide: 0.07, weight: 800 },
        body: { shortSide: 0.05, weight: 800 },
        caption: { shortSide: 0.038, weight: 600 },
        contact: { shortSide: 0.045, weight: 700 },
      },
      fonts: { name: 'roboto', body: 'roboto', caption: 'roboto', contact: 'roboto' },
    },
    motion: { text: 'scale', mark: 'scale', markSec: 0.45 },
    sceneTransition: { kind: 'wipe', durationSec: 0.3 },
  },
} as const satisfies Record<ReelTemplateId, ReelTemplate>;

export const DEFAULT_REEL_TEMPLATE: ReelTemplateId = 'classic';

export function isReelTemplateId(value: unknown): value is ReelTemplateId {
  return typeof value === 'string' && (REEL_TEMPLATE_IDS as readonly string[]).includes(value);
}

/** Το πρότυπο του id· άγνωστο ή απόν (παλιά συνταγή, νέο id που δεν έφτασε εδώ) ⇒ `classic`, ποτέ σφάλμα. */
export function resolveReelTemplate(id: unknown): ReelTemplate {
  return REEL_TEMPLATES[isReelTemplateId(id) ? id : DEFAULT_REEL_TEMPLATE];
}

/** Μία γραμματοσειρά του προτύπου με τα βάρη των ρόλων της — ό,τι ζητά το `loadVideoFont` πριν από τη μέτρηση. */
export interface ReelTemplateFont {
  readonly fontId: VideoFontId;
  readonly weights: readonly TimelineTextLayer['fontWeight'][];
}

/** Οι γραμματοσειρές του προτύπου, μία φορά η καθεμία, με τα διακριτά βάρη της· `classic` ⇒ καμία. */
export function reelTemplateFonts(template: ReelTemplate): readonly ReelTemplateFont[] {
  const byFont = new Map<VideoFontId, Set<TimelineTextLayer['fontWeight']>>();
  for (const role of Object.keys(template.type.fonts) as ReelTextRole[]) {
    const fontId = template.type.fonts[role];
    if (fontId === null) continue;
    byFont.set(fontId, (byFont.get(fontId) ?? new Set()).add(template.type.scale[role].weight));
  }
  return [...byFont].map(([fontId, weights]) => ({ fontId, weights: [...weights] }));
}
