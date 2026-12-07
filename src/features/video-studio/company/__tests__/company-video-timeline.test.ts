/**
 * Ο προσαρμογέας «εταιρεία → χρονολόγιο βίντεο» (ADR-956 Λωρίδα Β · Δ14 · Δ15 · Δ17 · Δ19 · Δ50).
 *
 * Η μέτρηση κειμένου είναι ντετερμινιστική (πλάτος ∝ χαρακτήρες × μέγεθος) — ό,τι κρίνεται εδώ είναι η ΔΟΜΗ και η
 * ΓΕΩΜΕΤΡΙΑ, όχι η γραμματοσειρά του browser.
 */

import type { CompanyBrandLogo } from '@/types/company-brand';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import { VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';
import { VIDEO_PLATFORM_IDS } from '@/config/video-platform-specs';
import { safeZoneIssues, type TimelineScene, type VideoTimeline } from '@/lib/media/video-composer';
import { COMPANY_VIDEO_MIN_PHOTOS } from '../company-video-readiness';
import { DEFAULT_REEL_ASPECT, REEL_ASPECT_CHOICES, reelAspectFileSuffix, type ReelAspect } from '../../reel-kit/reel-aspect';
import { fontSizeFor, reelTextRegion as companyVideoTextRegion } from '../../reel-kit/reel-frame';
import { REEL_TYPE_SCALE } from '../../reel-kit/reel-templates';
import {
  buildCompanyVideoTimelines,
  COMPANY_PRESENTATION_MODES,
  COMPANY_VIDEO_LOGO_ASSET,
  companyVideoPhotoAsset,
  type CompanyVideoBuild,
  type CompanyVideoTimelineInput,
} from '../company-video-timeline';

const CONTACT_ID = 'cont_self';
const PHOTO_COUNT = COMPANY_VIDEO_MIN_PHOTOS + 1;
const url = (n: number) => `https://firebasestorage.googleapis.com/v0/b/x/o/company_${n}.jpg`;
const LOGO = { fileId: 'file_logo', sizeBytes: 1, updatedAt: '2026-12-03T00:00:00.000Z' } as unknown as CompanyBrandLogo;
const measure: CompanyVideoTimelineInput['measure'] = (text, fontPx) => text.length * fontPx * 0.55;

const PRESENTATION = {
  el: 'Χτίζουμε κατοικίες από το 1990. Παραδίδουμε πάντα στην ώρα μας; Ναι, με γραπτή εγγύηση.',
  en: 'We have built homes since 1990. We always deliver on time, with a written warranty.',
};

function identity(overrides: Partial<WorkspaceIdentityResponse> = {}): WorkspaceIdentityResponse {
  return {
    companyId: 'comp_1',
    displayName: 'ΑΛΦΑ',
    selfContact: { contactId: CONTACT_ID, linkedAt: '2026-12-01T00:00:00.000Z', linkedBy: 'usr_1' },
    brandLogo: LOGO,
    canEdit: true,
    ...overrides,
  };
}

function company(overrides: Record<string, unknown> = {}): Contact {
  return {
    id: CONTACT_ID,
    type: 'company',
    status: 'active',
    companyName: 'ΑΛΦΑ Κατασκευαστική',
    companyPresentation: PRESENTATION,
    // Η δεύτερη φωτογραφία έχει λεζάντα ΜΟΝΟ στα ελληνικά.
    companyPhotos: Array.from({ length: PHOTO_COUNT }, (_, i) => ({
      url: url(i), fileId: `file_${i}`, subject: null, caption: i === 1 ? { el: 'Η πρόσοψη' } : {},
    })),
    photoURL: url(999),
    ...overrides,
  } as unknown as Contact;
}

function build(overrides: Partial<CompanyVideoTimelineInput> = {}): CompanyVideoBuild {
  return buildCompanyVideoTimelines({ identity: identity(), contact: company(), measure, ...overrides });
}

function built(overrides: Partial<CompanyVideoTimelineInput> = {}): Extract<CompanyVideoBuild, { kind: 'built' }> {
  const result = build(overrides);
  if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
  return result;
}

const scenesOf = (timeline: VideoTimeline): readonly TimelineScene[] => timeline.chapters.flatMap((c) => c.scenes);
const timelineOf = (result: ReturnType<typeof built>, language: string): VideoTimeline => {
  const version = result.versions.find((v) => v.language === language);
  if (!version) throw new Error(`καμία εκδοχή ${language}`);
  return version.timeline;
};
const layerIds = (scene: TimelineScene): string[] => scene.layers.map((l) => l.id);
const texts = (scenes: readonly TimelineScene[], prefix: string): string[] =>
  scenes.flatMap((s) => s.layers).flatMap((l) => (l.kind === 'text' && l.id.startsWith(prefix) ? [l.text] : []));

describe('buildCompanyVideoTimelines — πρώτα ο κριτής (Δ17)', () => {
  it('μη έτοιμη εταιρεία ⇒ η κατάσταση του κριτή αυτούσια, κανένα χρονολόγιο', () => {
    expect(build({ identity: identity({ brandLogo: null }) })).toEqual({
      kind: 'incomplete', contactId: CONTACT_ID, gaps: [{ requirement: 'logo' }],
    });
    expect(build({ contact: null })).toEqual({ kind: 'self-contact-unusable', reason: 'not-loaded' });
  });
});

describe('buildCompanyVideoTimelines — εικόνες και σειρά (Δ50)', () => {
  it('πηγές = λογότυπο του χώρου + οι φωτογραφίες της συλλογής με τη σειρά τους· ποτέ η φωτογραφία εκπροσώπου', () => {
    const { sources } = built();
    expect(Object.keys(sources)).toEqual([
      COMPANY_VIDEO_LOGO_ASSET, ...Array.from({ length: PHOTO_COUNT }, (_, i) => companyVideoPhotoAsset(i)),
    ]);
    Array.from({ length: PHOTO_COUNT }, (_, i) => expect(sources[companyVideoPhotoAsset(i)]).toBe(url(i)));
    expect(Object.values(sources)).not.toContain(url(999));
  });

  it('εισαγωγή με εξώφυλλο την ΠΡΩΤΗ φωτογραφία · μετά οι υπόλοιπες με τη σειρά · κλείσιμο στο τέλος', () => {
    const scenes = scenesOf(timelineOf(built(), 'el'));
    expect(scenes.map((s) => s.id)).toEqual([
      'intro', ...Array.from({ length: PHOTO_COUNT - 1 }, (_, i) => `photo-${i + 1}`), 'closing',
    ]);
    // ADR-957 §3.25 Β2 — `adaptive`· χωρίς δηλωμένο σημείο εστίασης ⇒ κανένα κλειδί `focalPoint` (κέντρο).
    expect(scenes[0].background).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(0), fit: 'adaptive' });
    expect(layerIds(scenes[0])).toEqual(expect.arrayContaining(['logo', 'name']));
    expect(layerIds(scenes[scenes.length - 1])).toEqual(expect.arrayContaining(['logo', 'name']));
  });
});

describe('buildCompanyVideoTimelines — σημείο εστίασης (ADR-957 §3.25 Β3)', () => {
  const withFocal = (points: Readonly<Record<number, unknown>>): Contact => company({
    companyPhotos: Array.from({ length: PHOTO_COUNT }, (_, i) => ({
      url: url(i), fileId: `file_${i}`, subject: null, caption: {}, ...(i in points ? { focalPoint: points[i] } : {}),
    })),
  });
  const backgrounds = (contact: Contact) =>
    new Map(scenesOf(timelineOf(built({ contact }), 'el')).map((scene) => [scene.id, scene.background]));

  it('το δηλωμένο σημείο φτάνει στο ΕΞΩΦΥΛΛΟ (εισαγωγή) και σε κάθε σκηνή φωτογραφίας', () => {
    const byId = backgrounds(withFocal({ 0: { x: 0.2, y: 0.8 }, 2: { x: 0.9, y: 0.1 } }));
    expect(byId.get('intro')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(0), fit: 'adaptive', focalPoint: { x: 0.2, y: 0.8 } });
    expect(byId.get('photo-2')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(2), fit: 'adaptive', focalPoint: { x: 0.9, y: 0.1 } });
    expect(byId.get('photo-1')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(1), fit: 'adaptive' });
  });

  it('άκυρο σημείο ⇒ κέντρο (κανένα κλειδί), όχι σκουπίδι στη μηχανή', () => {
    const byId = backgrounds(withFocal({ 0: { x: 7, y: 0 }, 1: 'center' }));
    expect(byId.get('intro')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(0), fit: 'adaptive' });
    expect(byId.get('photo-1')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(1), fit: 'adaptive' });
  });

  describe('αυτόματο σημείο του asset (Β4) — `resolvePhotoFocalPoint`: ο άνθρωπος υπερισχύει', () => {
    const AUTO = { x: 0.6, y: 0.3 };
    const backgroundsWith = (contact: Contact, detectedFocalPoints: ReadonlyMap<string, { x: number; y: number }>) =>
      new Map(scenesOf(timelineOf(built({ contact, detectedFocalPoints }), 'el')).map((scene) => [scene.id, scene.background]));

    it('🔴 χωρίς δήλωση ⇒ το αυτόματο του `fileId` · με δήλωση ⇒ ΠΑΝΤΑ η δήλωση', () => {
      const detected = new Map([['file_0', AUTO], ['file_1', AUTO], ['file_2', AUTO]]);
      const byId = backgroundsWith(withFocal({ 0: { x: 0.2, y: 0.8 } }), detected);
      expect(byId.get('intro')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(0), fit: 'adaptive', focalPoint: { x: 0.2, y: 0.8 } });
      expect(byId.get('photo-1')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(1), fit: 'adaptive', focalPoint: AUTO });
      expect(byId.get('photo-2')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(2), fit: 'adaptive', focalPoint: AUTO });
    });

    it('🔴 αυτόματο ΑΛΛΟΥ αρχείου / φωτογραφία χωρίς `fileId` ⇒ κέντρο (κανένα δανεικό σημείο)', () => {
      const contact = company({
        companyPhotos: Array.from({ length: PHOTO_COUNT }, (_, i) => ({ url: url(i), subject: null, caption: {} })),
      });
      const byId = backgroundsWith(contact, new Map([['file_other', AUTO]]));
      expect(byId.get('intro')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(0), fit: 'adaptive' });
      expect(byId.get('photo-1')).toEqual({ kind: 'image', assetId: companyVideoPhotoAsset(1), fit: 'adaptive' });
    });

    it('🔒 οι ΠΗΓΕΣ δεν εξαρτώνται από τα αυτόματα σημεία (η άφιξή τους δεν ξαναφορτώνει εικόνες)', () => {
      const contact = withFocal({});
      expect(built({ contact, detectedFocalPoints: new Map([['file_1', AUTO]]) }).sources).toEqual(built({ contact }).sources);
    });
  });
});

describe('buildCompanyVideoTimelines — ένα χρονολόγιο ανά γλώσσα (Δ19)', () => {
  it('δύο γλώσσες παρουσίασης ⇒ δύο χρονολόγια, το καθένα με το ΔΙΚΟ του κείμενο', () => {
    const result = built();
    expect(result.versions.map((v) => v.language)).toEqual(['el', 'en']);
    expect(texts(scenesOf(timelineOf(result, 'el')), 'body-').join(' ')).toBe(PRESENTATION.el);
    expect(texts(scenesOf(timelineOf(result, 'en')), 'body-').join(' ')).toBe(PRESENTATION.en);
  });

  it('λεζάντα που λείπει στη γλώσσα του βίντεο ⇒ καμία επικάλυψη εκεί (όχι πτώση σε άλλη γλώσσα)', () => {
    const result = built();
    expect(texts(scenesOf(timelineOf(result, 'el')), 'caption-')).toEqual(['Η πρόσοψη']);
    expect(texts(scenesOf(timelineOf(result, 'en')), 'caption-')).toEqual([]);
  });
});

describe('buildCompanyVideoTimelines — οι τρεις τρόποι εμφάνισης της παρουσίασης', () => {
  it('over-photos (προεπιλογή): όλο το κείμενο πάνω στις φωτογραφίες, καμία κάρτα, κανένας γάντζος', () => {
    const result = built();
    const scenes = scenesOf(timelineOf(result, 'el'));
    expect(result.presentationMode).toBe('over-photos');
    expect(texts(scenes, 'hook-')).toEqual([]);
    expect(scenes.some((s) => s.id.startsWith('card-'))).toBe(false);
  });

  it('hook-only: ΟΛΟΚΛΗΡΗ η πρώτη πρόταση στην εισαγωγή, τίποτα άλλο από την παρουσίαση', () => {
    const scenes = scenesOf(timelineOf(built({ presentationMode: 'hook-only' }), 'el'));
    expect(texts([scenes[0]], 'hook-').join(' ')).toBe('Χτίζουμε κατοικίες από το 1990.');
    expect(texts(scenes, 'body-')).toEqual([]);
  });

  it('cards: κάρτες κειμένου ανάμεσα στις φωτογραφίες, με όλο το κείμενο', () => {
    const scenes = scenesOf(timelineOf(built({ presentationMode: 'cards' }), 'el'));
    expect(scenes[1].id).toBe('card-0');
    expect(scenes[1].background).toEqual(expect.objectContaining({ kind: 'color' }));
    expect(texts(scenes, 'card-').join(' ')).toBe(PRESENTATION.el);
    expect(texts(scenes, 'body-')).toEqual([]);
  });

  it.each(COMPANY_PRESENTATION_MODES)('%s: κανένα κείμενο μέσα σε ζώνη πλατφόρμας (ο κριτής της μηχανής)', (mode) => {
    for (const { timeline } of built({ presentationMode: mode }).versions) {
      expect(safeZoneIssues(timeline, VIDEO_PLATFORM_IDS)).toEqual([]);
    }
  });
});

describe('companyVideoTextRegion — υπολογισμένη ζώνη κειμένου', () => {
  it('reel (9:16): η τομή των ζωνών όλων των πλατφορμών + περιθωρίου τίτλων', () => {
    const region = companyVideoTextRegion('reel');
    expect(region.x).toBeCloseTo(0.111, 3);
    expect(region.y).toBeCloseTo(0.15, 3);
    expect(region.x + region.w).toBeCloseTo(0.822, 3);
    expect(region.y + region.h).toBeCloseTo(0.4375, 3);
  });
});

// ADR-961 Φ2: οι σκηνές βγήκαν στο κοινό `reel-kit` και το κλείσιμο δέχεται πλέον QR / κανένα λογότυπο. Το βίντεο της
// εταιρείας πρέπει να μένει **ταυτόσημο** — το snapshot γράφτηκε με τον κώδικα ΠΡΙΝ την αλλαγή των σκηνών.
describe('ταυτότητα εξόδου μετά την εξαγωγή στο reel-kit (ADR-961 Φ2)', () => {
  it.each(COMPANY_PRESENTATION_MODES)('τρόπος %s ⇒ ίδιες σκηνές και στρώσεις με πριν', (mode) => {
    const withContact = company({
      phones: [{ number: '2101234567', type: 'work', isPrimary: true }],
      websites: [{ url: 'https://alfa.gr/', type: 'company' }],
    });
    expect(build({ contact: withContact, presentationMode: mode })).toMatchSnapshot();
  });
});

// ADR-957 §3.24: ο άνθρωπος διαλέγει σχήμα. Η προεπιλογή μένει ΤΑΥΤΟΣΗΜΗ με το 9:16 πριν τον επιλογέα (snapshot
// παραπάνω, αμετάβλητο)· τα άλλα δύο σχήματα έχουν δικό τους snapshot.
describe('σχήμα βίντεο — REEL_ASPECT_CHOICES (ADR-957 §3.24)', () => {
  const insideTitleSafe = (timeline: VideoTimeline): boolean => scenesOf(timeline)
    .flatMap((s) => s.layers)
    .filter((l) => l.kind === 'text' || l.id === 'logo' || l.id === 'qr')
    .every(({ box }) => box.x >= 0.05 - 1e-9 && box.y >= 0.05 - 1e-9
      && box.x + box.w <= 0.95 + 1e-9 && box.y + box.h <= 0.95 + 1e-9);

  it('χωρίς σχήμα ⇒ η προεπιλογή, ίδια με το ρητό `reel`', () => {
    expect(DEFAULT_REEL_ASPECT).toBe('reel');
    expect(build()).toEqual(build({ profile: 'reel' }));
  });

  it.each(REEL_ASPECT_CHOICES)('%s: το χρονολόγιο φέρει το σχήμα, οι εικόνες είναι οι ΙΔΙΕΣ (καμία νέα φόρτωση)', (aspect) => {
    const result = built({ profile: aspect });
    expect(result.versions.map((v) => v.timeline.profile)).toEqual(result.versions.map(() => aspect));
    expect(result.sources).toEqual(built().sources);
  });

  it.each(REEL_ASPECT_CHOICES)('%s: κείμενο και λογότυπο μέσα στο περιθώριο τίτλων EBU R 95 και έξω από κάθε ζώνη', (aspect) => {
    for (const mode of COMPANY_PRESENTATION_MODES) {
      for (const { timeline } of built({ profile: aspect, presentationMode: mode }).versions) {
        expect(insideTitleSafe(timeline)).toBe(true);
        expect(safeZoneIssues(timeline, VIDEO_PLATFORM_IDS)).toEqual([]);
      }
    }
  });

  it('κάθε ρόλος έχει το ΙΔΙΟ φυσικό μέγεθος σε κάθε σχήμα (μετρημένο στη μικρή πλευρά)', () => {
    const px = (aspect: ReelAspect, role: keyof typeof REEL_TYPE_SCALE): number =>
      fontSizeFor(aspect, REEL_TYPE_SCALE[role].shortSide) * VIDEO_OUTPUT_PROFILES[aspect].height;
    for (const role of Object.keys(REEL_TYPE_SCALE) as (keyof typeof REEL_TYPE_SCALE)[]) {
      expect(px('long', role)).toBeCloseTo(px('reel', role), 6);
      expect(px('square', role)).toBeCloseTo(px('reel', role), 6);
    }
  });

  it('το όνομα παίρνει μέγεθος ρόλου, και ποτέ μικρότερο σε φαρδύτερο καρέ (χωρά ολόκληρο, Δ36)', () => {
    const nameSizePx = (aspect: ReelAspect): number => {
      const name = scenesOf(timelineOf(built({ profile: aspect }), 'el'))[0].layers.find((l) => l.id === 'name');
      if (name?.kind !== 'text') throw new Error('καμία στρώση ονόματος');
      return name.fontSize * VIDEO_OUTPUT_PROFILES[aspect].height;
    };
    // «ΑΛΦΑ Κατασκευαστική»: στο στενό 9:16 δεν χωρά στο μέγεθος ονόματος ⇒ πέφτει στο σώμα· στο 16:9 χωρά.
    expect(nameSizePx('reel')).toBeCloseTo(fontSizeFor('reel', REEL_TYPE_SCALE.body.shortSide) * 1920, 6);
    expect(nameSizePx('long')).toBeCloseTo(fontSizeFor('long', REEL_TYPE_SCALE.name.shortSide) * 1080, 6);
    expect(nameSizePx('long')).toBeGreaterThanOrEqual(nameSizePx('reel'));
  });

  it.each(['long', 'square'] as const)('%s: snapshot σκηνών και στρώσεων', (aspect) => {
    const withContact = company({
      phones: [{ number: '2101234567', type: 'work', isPrimary: true }],
      websites: [{ url: 'https://alfa.gr/', type: 'company' }],
    });
    expect(build({ contact: withContact, profile: aspect })).toMatchSnapshot();
  });

  it('κατάληξη αρχείου: κενή για την προεπιλογή, αλλιώς η αναλογία της γεωμετρίας', () => {
    expect(REEL_ASPECT_CHOICES.map(reelAspectFileSuffix)).toEqual(['', '-16x9', '-1x1']);
  });
});
