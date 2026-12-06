/**
 * Ο παρουσιαστής του Reel (ADR-956 Δ42α, σχέδιο v3: «η διάταξη ΚΡΑΤΑ θέση») — πάνω σε ΠΡΑΓΜΑΤΙΚΑ χρονολόγια των δύο
 * προσαρμογέων (αγγελία με κάτοψη και κάρτες στοιχείων · εταιρεία σε όλους τους τρόπους), στα τρία σχήματα.
 * Η μέτρηση κειμένου είναι ντετερμινιστική (πλάτος ∝ χαρακτήρες × μέγεθος).
 */

import type { CompanyBrandLogo } from '@/types/company-brand';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import type { ListingImage, PublicListing } from '@/types/public-listing';
import { VIDEO_PLATFORM_IDS } from '@/config/video-platform-specs';
import {
  NESTOR_MASCOT_PALETTE,
  safeZoneIssues,
  timelineGeometry,
  type TimelineBox,
  type TimelineLayer,
  type TimelineScene,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { publicListingFixture } from '@/test-utils/public-listing-fixture';
import { buildCompanyVideoTimelines, type CompanyPresentationMode } from '../../company/company-video-timeline';
import { COMPANY_VIDEO_MIN_PHOTOS } from '../../company/company-video-readiness';
import { buildListingVideoTimeline } from '../../listing/listing-video-timeline';
import { REEL_ASPECT_CHOICES, type ReelAspect } from '../reel-aspect';
import { boxesOverlap } from '@/lib/media/video-composer/safe-zone-check';
import { coveredAreasFor, reelPresenterAnchor, reelTextRegion } from '../reel-frame';
import {
  finishReelPresenter,
  foregroundBoxes,
  REEL_PRESENTER_BY_SCENE_KIND,
  REEL_PRESENTER_LAYER_ID,
  type ReelPresenter,
} from '../reel-presenter';
import { reelSceneKit } from '../reel-scenes';

const OWL: ReelPresenter = { character: 'nestor-owl', palette: NESTOR_MASCOT_PALETTE };
const measure = (text: string, fontPx: number) => text.length * fontPx * 0.55;
const EPSILON = 1e-6;

// ── Είσοδοι: τα ΠΡΑΓΜΑΤΙΚΑ χρονολόγια των προσαρμογέων ─────────────────────────────────────────────────────────────

const image = (n: number): ListingImage => ({ url: `https://cdn.example/photo_${n}.jpg`, width: 1600, height: 1200 } as unknown as ListingImage);
const PLAN = { provenance: 'declared', value: image(9) } as unknown as PublicListing['floorplans'][number];

function listingTimeline(profile: ReelAspect, presenter?: ReelPresenter): VideoTimeline {
  const result = buildListingVideoTimeline({
    listing: publicListingFixture('lst_1', {
      title: 'Διαμέρισμα στο Παγκράτι', coverImage: image(0), gallery: [image(0), image(1), image(2), image(3)],
      areaSqm: 85, floorplans: [PLAN],
    }),
    custody: 'company', publicPageUrl: null, language: 'el',
    texts: { price: '250.000 €', facts: ['85 m²', '2 υπνοδωμάτια', '3ος όροφος'] },
    closing: { kind: 'agency', logoUrl: '/brand/logo.png', card: { name: 'ΑΛΦΑ Μεσιτική', phone: '2101234567', website: 'alfa.gr' } },
    measure, profile, ...(presenter ? { presenter } : {}),
  });
  if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
  return result.timeline;
}

const LOGO = { fileId: 'file_logo', sizeBytes: 1, updatedAt: '2026-12-03T00:00:00.000Z' } as unknown as CompanyBrandLogo;
const companyUrl = (n: number) => `https://firebasestorage.googleapis.com/v0/b/x/o/company_${n}.jpg`;
const IDENTITY: WorkspaceIdentityResponse = {
  companyId: 'comp_1', displayName: 'ΑΛΦΑ', brandLogo: LOGO, canEdit: true,
  selfContact: { contactId: 'cont_self', linkedAt: '2026-12-01T00:00:00.000Z', linkedBy: 'usr_1' },
};
const CONTACT = {
  id: 'cont_self', type: 'company', status: 'active', companyName: 'ΑΛΦΑ Κατασκευαστική',
  companyPresentation: { el: 'Χτίζουμε κατοικίες από το 1990. Παραδίδουμε πάντα στην ώρα μας, με γραπτή εγγύηση.' },
  companyPhotos: Array.from({ length: COMPANY_VIDEO_MIN_PHOTOS + 1 }, (_, i) => ({
    url: companyUrl(i), fileId: `file_${i}`, subject: null, caption: i === 1 ? { el: 'Η πρόσοψη' } : {},
  })),
  photoURL: companyUrl(999),
} as unknown as Contact;

const companyTimeline = (presentationMode: CompanyPresentationMode) => (profile: ReelAspect, presenter?: ReelPresenter): VideoTimeline => {
  const result = buildCompanyVideoTimelines({
    identity: IDENTITY, contact: CONTACT, measure, profile, presentationMode, ...(presenter ? { presenter } : {}),
  });
  if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
  return result.versions[0].timeline;
};

const SOURCES = [
  ['αγγελία', listingTimeline],
  ['εταιρεία over-photos', companyTimeline('over-photos')],
  ['εταιρεία cards', companyTimeline('cards')],
  ['εταιρεία hook-only', companyTimeline('hook-only')],
] as const;

const CASES = SOURCES.flatMap(([name, build]) => REEL_ASPECT_CHOICES.map((profile) => [`${name} · ${profile}`, build, profile] as const));

// ── Βοηθοί ────────────────────────────────────────────────────────────────────────────────────────────────────────

const allScenes = (timeline: VideoTimeline): readonly TimelineScene[] => timeline.chapters.flatMap((c) => c.scenes);
const presentersIn = (scene: TimelineScene): TimelineLayer[] => scene.layers.filter((l) => l.id === REEL_PRESENTER_LAYER_ID);
const hostScenes = (timeline: VideoTimeline) => allScenes(timeline).filter((s) => presentersIn(s).length > 0);
/** Οι σκηνές «πλήρους γραφικού» στα fixtures: κλείσιμο + κάρτα κάτοψης (ids του `closingScene` / του προσαρμογέα). */
const FULL_GRAPHIC_IDS = new Set(['closing', 'floorplan']);
const round = (box: TimelineBox) => [box.x, box.y, box.w, box.h].map((v) => v.toFixed(4)).join(' ');
const textLayersOf = (timeline: VideoTimeline) => allScenes(timeline).map((s) => s.layers.filter((l) => l.kind === 'text'));

/** Η μέτρηση: η γωνία ανά σχήμα και η περιοχή κειμένου χωρίς / με παρουσιαστή. */
const measured: Record<string, string> = {};
afterAll(() => {
  console.log(`[reel-presenter] μέτρηση:\n${JSON.stringify(measured, null, 2)}`);
});

// ── Tests ─────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('η διάταξη ΚΡΑΤΑ θέση — reel-frame', () => {
  it.each(REEL_ASPECT_CHOICES)('Τ10 %s: ΧΩΡΙΣ παρουσιαστή ⇒ ζώνες, περιοχή και kit ΤΑΥΤΟΣΗΜΑ με πριν', (profile) => {
    expect(coveredAreasFor(profile, {})).toEqual(coveredAreasFor(profile));
    expect(coveredAreasFor(profile, { presenter: false })).toEqual(coveredAreasFor(profile));
    expect(reelTextRegion(profile, { presenter: false })).toEqual(reelTextRegion(profile));
    const kit = reelSceneKit(profile, measure);
    expect(kit.region).toEqual(reelTextRegion(profile));
    expect(kit.presenter).toBeNull();
  });

  it.each(REEL_ASPECT_CHOICES)('Τ14 %s: η γωνία ΥΠΑΡΧΕΙ, μένει στην ασφαλή περιοχή, και η περιοχή κειμένου τη ΑΦΑΙΡΕΙ', (profile) => {
    const anchor = reelPresenterAnchor(profile);
    expect(anchor).not.toBeNull();
    if (anchor === null) return;
    for (const zone of coveredAreasFor(profile)) expect(boxesOverlap(anchor, zone)).toBe(false);
    const region = reelTextRegion(profile, { presenter: true });
    expect(boxesOverlap(region, anchor)).toBe(false);
    measured[`γωνία ${profile}`] = round(anchor);
    measured[`περιοχή ${profile} χωρίς`] = round(reelTextRegion(profile));
    measured[`περιοχή ${profile} με`] = round(region);
  });
});

describe('ο παρουσιαστής πάνω σε πραγματικά reels', () => {
  it('Α2: εξαίρεση ανά ΕΙΔΟΣ σκηνής — κλείσιμο και κάρτα σχεδίου χωρίς παρουσιαστή, όλα τα άλλα με', () => {
    expect(REEL_PRESENTER_BY_SCENE_KIND).toEqual({ intro: true, photo: true, textCard: true, figureCard: false, closing: false });
  });

  it.each(CASES)('Τ12 %s: ο παρουσιαστής ΥΠΑΡΧΕΙ σε κάθε σκηνή εκτός πλήρους γραφικού', (_name, build, profile) => {
    const scenes = allScenes(build(profile, OWL));
    expect(scenes.filter((s) => FULL_GRAPHIC_IDS.has(s.id)).length).toBeGreaterThan(0);
    for (const scene of scenes) expect(presentersIn(scene)).toHaveLength(FULL_GRAPHIC_IDS.has(scene.id) ? 0 : 1);
  });

  it.each(CASES)('Τ2 %s: ΕΝΑ mascot ανά σκηνή-οικοδεσπότη, ΤΕΛΕΥΤΑΙΟ στη σειρά', (_name, build, profile) => {
    for (const scene of hostScenes(build(profile, OWL))) {
      expect(scene.layers.filter((l) => l.kind === 'mascot')).toHaveLength(1);
      expect(scene.layers[scene.layers.length - 1].id).toBe(REEL_PRESENTER_LAYER_ID);
    }
  });

  it.each(CASES)('Τ11 %s: ΣΤΑΘΕΡΗ γωνία — το ίδιο κουτί σε κάθε σκηνή, η γωνία του προφίλ', (_name, build, profile) => {
    const boxes = hostScenes(build(profile, OWL)).map((s) => presentersIn(s)[0].box);
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) expect(box).toEqual(reelPresenterAnchor(profile));
  });

  it.each(CASES)('Τ13 %s: ΚΑΝΕΝΑ στρώμα πρώτου πλάνου (κείμενο · εικόνα) και καμία ζώνη πάνω στον παρουσιαστή', (_name, build, profile) => {
    const timeline = build(profile, OWL);
    const frame = timelineGeometry(timeline);
    for (const scene of hostScenes(timeline)) {
      const box = presentersIn(scene)[0].box;
      for (const other of [...coveredAreasFor(profile), ...foregroundBoxes(scene, frame)]) {
        expect(boxesOverlap(box, other)).toBe(false);
      }
    }
  });

  it.each(CASES)('Τ4 %s: είσοδος ΜΟΝΟ στην αρχή, έξοδος ΜΟΝΟ στο τέλος ΚΑΘΕ συνεχόμενης σειράς', (_name, build, profile) => {
    const scenes = allScenes(build(profile, OWL));
    const hosts = scenes.map((s) => presentersIn(s).length > 0);
    scenes.forEach((scene, i) => {
      if (!hosts[i]) return;
      const layer = presentersIn(scene)[0];
      expect(layer.enter !== undefined).toBe(!hosts[i - 1]);
      expect(layer.exit !== undefined).toBe(!hosts[i + 1]);
    });
  });

  it.each(REEL_ASPECT_CHOICES)('Τ15 αγγελία · %s: φωτογραφίες → κάτοψη → στοιχεία — έξοδος ΠΡΙΝ την κάτοψη, είσοδος ΜΕΤΑ', (profile) => {
    const scenes = allScenes(listingTimeline(profile, OWL));
    const plan = scenes.findIndex((s) => s.id === 'floorplan');
    const closing = scenes.findIndex((s) => s.id === 'closing');
    expect(plan).toBeGreaterThan(0);
    expect(closing).toBeGreaterThan(plan + 1);
    const at = (i: number) => presentersIn(scenes[i])[0];
    expect(presentersIn(scenes[plan])).toHaveLength(0);
    expect(at(plan - 1).exit).toBeDefined();
    expect(at(plan + 1).enter).toBeDefined();
    expect(at(closing - 1).exit).toBeDefined();
    expect(at(0).enter).toBeDefined();
    const runs = scenes.map((s) => presentersIn(s)[0]).filter((l) => l !== undefined);
    expect(runs.filter((l) => l.enter !== undefined)).toHaveLength(2);
    expect(runs.filter((l) => l.exit !== undefined)).toHaveLength(2);
  });

  it('Τ15β: συνθετικό [με · χωρίς · με · με] ⇒ είσοδος+έξοδος στο 0 · είσοδος στο 2 · έξοδος στο 3', () => {
    const timeline = listingTimeline('reel', OWL);
    const [chapter] = timeline.chapters;
    const host = chapter.scenes[0];
    const bare = { ...host, id: 'bare', layers: host.layers.filter((l) => l.id !== REEL_PRESENTER_LAYER_ID) };
    const strip = (s: TimelineScene): TimelineScene => ({
      ...s, layers: s.layers.map((l) => { const { enter: _e, exit: _x, ...rest } = l; return rest as TimelineLayer; }),
    });
    const scenes = [strip(host), bare, strip({ ...host, id: 'h2' }), strip({ ...host, id: 'h3' })];
    const out = allScenes(finishReelPresenter({ ...timeline, chapters: [{ ...chapter, scenes }] }));
    const flags = out.map((s) => presentersIn(s)[0]).map((l) => (l ? [l.enter !== undefined, l.exit !== undefined] : null));
    expect(flags).toEqual([[true, true], null, [true, false], [false, true]]);
  });

  it.each(CASES)('Τ6 %s: κανένα `speech` (σιωπηλός ως τη φωνή)', (_name, build, profile) => {
    for (const scene of hostScenes(build(profile, OWL))) expect(presentersIn(scene)[0]).not.toHaveProperty('speech');
  });

  it.each(CASES)('Τ7 %s: `safeZoneIssues` ίδια με το βίντεο χωρίς παρουσιαστή', (_name, build, profile) => {
    const issues = safeZoneIssues(build(profile, OWL), VIDEO_PLATFORM_IDS);
    expect(issues.filter((i) => i.layerId === REEL_PRESENTER_LAYER_ID)).toEqual([]);
    expect(issues).toEqual(safeZoneIssues(build(profile), VIDEO_PLATFORM_IDS));
  });

  it.each(SOURCES)('Τ10β %s · 9:16: το κείμενο μένει ΑΚΡΙΒΩΣ όπου ήταν (η γωνία είναι ήδη έξω από την περιοχή)', (_name, build) => {
    expect(textLayersOf(build('reel', OWL))).toEqual(textLayersOf(build('reel')));
  });

  it.each(CASES)('Τ1 + Τ8 %s: το τελικό πέρασμα δεν αλλάζει την είσοδο και είναι ιδεμποτικό', (_name, build, profile) => {
    const timeline = build(profile, OWL);
    const before: unknown = JSON.parse(JSON.stringify(timeline)); // jsdom: χωρίς structuredClone
    expect(finishReelPresenter(timeline)).toEqual(timeline);
    expect(timeline).toEqual(before);
  });

  it('Τ10γ: χωρίς παρουσιαστή το τελικό πέρασμα επιστρέφει την ΙΔΙΑ αναφορά', () => {
    const timeline = listingTimeline('long');
    expect(finishReelPresenter(timeline)).toBe(timeline);
  });
});

describe('δίχτυ ασφαλείας: όλα ή τίποτα', () => {
  const blockWith = (layer: TimelineLayer): VideoTimeline => {
    const timeline = listingTimeline('reel', OWL);
    const [chapter] = timeline.chapters;
    const scenes = chapter.scenes.map((s, i) => (i === 1 ? { ...s, layers: [layer, ...s.layers] } : s));
    return { ...timeline, chapters: [{ ...chapter, scenes }] };
  };
  const anchor = reelPresenterAnchor('reel') ?? { x: 0, y: 0, w: 0, h: 0 };

  it('Τ9: ΚΕΙΜΕΝΟ πάνω στον παρουσιαστή σε ΜΙΑ σκηνή ⇒ ΚΑΝΕΝΑΣ παρουσιαστής σε ΟΛΟ το βίντεο', () => {
    const text: TimelineLayer = {
      id: 'blocker', kind: 'text', text: 'Χ', box: anchor, fontSize: 0.05, fontWeight: 700,
      color: '#fff', align: 'center', verticalAlign: 'middle',
    };
    expect(hostScenes(finishReelPresenter(blockWith(text)))).toHaveLength(0);
  });

  it('Τ9β: ΕΙΚΟΝΑ (π.χ. λογότυπο) πάνω στον παρουσιαστή ⇒ επίσης κανένας', () => {
    const logo: TimelineLayer = { id: 'blocker', kind: 'image', assetId: 'logo', fit: 'contain', box: anchor };
    expect(hostScenes(finishReelPresenter(blockWith(logo)))).toHaveLength(0);
  });
});
