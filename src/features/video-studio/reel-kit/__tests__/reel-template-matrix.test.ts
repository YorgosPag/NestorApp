/**
 * Τ2 · Τ3 · Τ4 — τα πρότυπα Reel μέσα από τον ΑΛΗΘΙΝΟ builder (εταιρεία), πρότυπο × σχήμα × τρόπος εμφάνισης.
 *
 * 🔑 Τ2: απόν πρότυπο ≡ ρητό `classic` (τα υπάρχοντα snapshots της εταιρείας/αγγελίας μένουν ο φρουρός bit προς bit).
 * 🔑 Τ3: ό,τι υπόσχεται η μηχανή σε κάθε συνδυασμό — ζώνες ασφαλείας, χρόνος ανάγνωσης, όρια πλατφορμών, καμία
 *    μετάβαση στην 1η σκηνή, και ο ρυθμός του προτύπου όντως διαβάζεται (`modern` συντομότερο).
 * 🔑 Τ4: ΙΔΙΟ σύνολο `(σκηνή, στρώμα)` σε κάθε πρότυπο ⇒ η αλλαγή προτύπου δεν κάνει μπαγιάτικη καμία επέμβαση.
 * 🔑 Μέτρηση ανά ρόλο: ο builder μετρά με την ΟΙΚΟΓΕΝΕΙΑ που θα ζωγραφίσει ο αποδότης (`resolveLayerFontFamily`).
 *
 * Η μέτρηση είναι ντετερμινιστική (πλάτος ∝ χαρακτήρες × μέγεθος), όπως στο test του builder.
 */

import { VIDEO_FONTS } from '@/config/video-fonts';
import { VIDEO_PLATFORM_IDS } from '@/config/video-platform-specs';
import {
  layerWindow,
  platformConstraintIssues,
  safeZoneIssues,
  timelineDurationSec,
  timelineVideoFacts,
  type TimelineScene,
  type TimelineTextLayer,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import type { CompanyBrandLogo } from '@/types/company-brand';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import {
  buildCompanyVideoTimelines,
  COMPANY_PRESENTATION_MODES,
  type CompanyPresentationMode,
  type CompanyVideoTimelineInput,
} from '../../company/company-video-timeline';
import { COMPANY_VIDEO_MIN_PHOTOS } from '../../company/company-video-readiness';
import { REEL_ASPECT_CHOICES, type ReelAspect } from '../reel-aspect';
import { readingDurationSec } from '../reel-captions';
import { REEL_TEMPLATE_IDS, REEL_TEMPLATES, type ReelTemplateId } from '../reel-templates';

const measure: CompanyVideoTimelineInput['measure'] = (text, fontPx) => text.length * fontPx * 0.55;
const LOGO = { fileId: 'file_logo', sizeBytes: 1, updatedAt: '2026-12-03T00:00:00.000Z' } as unknown as CompanyBrandLogo;

const IDENTITY: WorkspaceIdentityResponse = {
  companyId: 'comp_1', displayName: 'ΑΛΦΑ',
  selfContact: { contactId: 'cont_self', linkedAt: '2026-12-01T00:00:00.000Z', linkedBy: 'usr_1' },
  brandLogo: LOGO, canEdit: true,
};

const CONTACT = {
  id: 'cont_self', type: 'company', status: 'active',
  companyName: 'ΑΛΦΑ Κατασκευαστική',
  companyPresentation: {
    el: 'Χτίζουμε κατοικίες από το 1990. Παραδίδουμε πάντα στην ώρα μας; Ναι, με γραπτή εγγύηση.',
    en: 'We have built homes since 1990. We always deliver on time, with a written warranty.',
  },
  companyPhotos: Array.from({ length: COMPANY_VIDEO_MIN_PHOTOS + 1 }, (_, i) => ({
    url: `https://firebasestorage.googleapis.com/v0/b/x/o/company_${i}.jpg`, fileId: `file_${i}`, subject: null,
    caption: i === 1 ? { el: 'Η πρόσοψη' } : {},
  })),
  phones: [{ number: '2101234567', type: 'work', isPrimary: true }],
  websites: [{ url: 'https://alfa.gr/', type: 'company' }],
} as unknown as Contact;

function timelines(overrides: Partial<CompanyVideoTimelineInput> = {}): readonly VideoTimeline[] {
  const result = buildCompanyVideoTimelines({ identity: IDENTITY, contact: CONTACT, measure, ...overrides });
  if (result.kind !== 'built') throw new Error(`αναμενόταν built, ήρθε ${result.kind}`);
  return result.versions.map((version) => version.timeline);
}

const scenesOf = (timeline: VideoTimeline): readonly TimelineScene[] => timeline.chapters.flatMap((c) => c.scenes);
const textLayers = (scene: TimelineScene): TimelineTextLayer[] =>
  scene.layers.filter((layer): layer is TimelineTextLayer => layer.kind === 'text');

type Cell = readonly [ReelTemplateId, ReelAspect, CompanyPresentationMode];
const MATRIX: readonly Cell[] = REEL_TEMPLATE_IDS.flatMap((template) => REEL_ASPECT_CHOICES.flatMap((aspect) =>
  COMPANY_PRESENTATION_MODES.map((mode) => [template, aspect, mode] as const)));

describe('Τ2 — απόν πρότυπο ≡ ρητό classic', () => {
  it.each(REEL_ASPECT_CHOICES.flatMap((aspect) => COMPANY_PRESENTATION_MODES.map((mode) => [aspect, mode] as const)))(
    '%s · %s',
    (aspect, mode) => {
      const absent = buildCompanyVideoTimelines({ identity: IDENTITY, contact: CONTACT, measure, profile: aspect, presentationMode: mode });
      const explicit = buildCompanyVideoTimelines({
        identity: IDENTITY, contact: CONTACT, measure, profile: aspect, presentationMode: mode, template: 'classic',
      });
      expect(explicit).toEqual(absent);
    },
  );

  it('classic: κανένα στρώμα με `fontId`, καμία σκηνή με `transitionIn` (ούτε κλειδί)', () => {
    for (const timeline of timelines({ presentationMode: 'cards' })) {
      for (const scene of scenesOf(timeline)) {
        expect(Object.keys(scene)).not.toContain('transitionIn');
        for (const layer of textLayers(scene)) expect(Object.keys(layer)).not.toContain('fontId');
      }
    }
  });
});

describe('Τ3 — πίνακας πρότυπο × σχήμα × τρόπος', () => {
  it.each(MATRIX)('%s · %s · %s: ζώνες ασφαλείας · ανάγνωση · όρια πλατφορμών · 1η σκηνή χωρίς μετάβαση', (template, aspect, mode) => {
    const transition = REEL_TEMPLATES[template].sceneTransition;
    for (const timeline of timelines({ template, profile: aspect, presentationMode: mode })) {
      expect(safeZoneIssues(timeline, VIDEO_PLATFORM_IDS)).toEqual([]);
      expect(platformConstraintIssues(timelineVideoFacts(timeline), VIDEO_PLATFORM_IDS)).toEqual([]);
      const scenes = scenesOf(timeline);
      expect(scenes[0].transitionIn).toBeUndefined();
      for (const scene of scenes.slice(1)) expect(scene.transitionIn).toEqual(transition ?? undefined);
      for (const scene of scenes) {
        for (const layer of textLayers(scene).filter((l) => l.role === 'caption')) {
          const { start, end } = layerWindow(layer, scene.durationSec);
          expect(end - start).toBeGreaterThanOrEqual(readingDurationSec(layer.text) - 1e-9);
        }
      }
    }
  });

  it('ο ρυθμός του προτύπου διαβάζεται: modern < classic για τις ίδιες φωτογραφίες χωρίς κείμενο', () => {
    // hook-only + αγγλικά ⇒ καμία φωτογραφία με κείμενο (η μόνη λεζάντα είναι ελληνική).
    const english = (template: ReelTemplateId) => timelines({ template, presentationMode: 'hook-only' })
      .find((timeline) => timeline.chapters[0].scenes.every((s) => !textLayers(s).some((l) => l.id.startsWith('caption'))));
    const classic = english('classic');
    const modern = english('modern');
    if (!classic || !modern) throw new Error('καμία εκδοχή χωρίς λεζάντες');
    expect(timelineDurationSec(modern)).toBeLessThan(timelineDurationSec(classic));
  });

  it.each(REEL_TEMPLATE_IDS)('%s: φωτογραφία χωρίς κείμενο = ΑΚΡΙΒΩΣ η παραμονή του προτύπου · κλείσιμο = το δικό του', (template) => {
    const { photoDwellSec, closingSec } = REEL_TEMPLATES[template].pacing;
    const photos = timelines({ template, presentationMode: 'hook-only' }).flatMap(scenesOf)
      .filter((scene) => scene.id.startsWith('photo-') && textLayers(scene).length === 0);
    expect(photos.length).toBeGreaterThan(0);
    for (const scene of photos) expect(scene.durationSec).toBe(photoDwellSec);
    for (const timeline of timelines({ template })) {
      expect(scenesOf(timeline).find((scene) => scene.id === 'closing')?.durationSec).toBe(closingSec);
    }
  });

  it('το κείμενο φέρει τη γραμματοσειρά του ΡΟΛΟΥ του (minimal: σερίφ όνομα, Roboto σώμα)', () => {
    // 16:9: το όνομα χωρά στο μέγεθος ΟΝΟΜΑΤΟΣ (στο 9:16 πέφτει σε σώμα ⇒ Roboto, σωστά).
    const [timeline] = timelines({ template: 'minimal', presentationMode: 'hook-only', profile: 'long' });
    const intro = scenesOf(timeline)[0];
    expect(textLayers(intro).find((l) => l.id === 'name')?.fontId).toBe('noto-serif');
    expect(textLayers(intro).filter((l) => l.id.startsWith('hook-')).map((l) => l.fontId)).toEqual(
      expect.arrayContaining(['roboto']),
    );
  });
});

describe('Τ4 — σταθερή ταυτότητα στρωμάτων σε κάθε πρότυπο', () => {
  const keysOf = (timeline: VideoTimeline): string[] =>
    scenesOf(timeline).flatMap((scene) => scene.layers.map((layer) => `${scene.id}/${layer.id}`)).sort();

  it.each(COMPANY_PRESENTATION_MODES)('%s: ίδιο σύνολο (σκηνή, στρώμα) σε classic · minimal · modern', (mode) => {
    const [reference, ...others] = REEL_TEMPLATE_IDS.map((template) => timelines({ template, presentationMode: mode }).map(keysOf));
    for (const other of others) expect(other).toEqual(reference);
  });
});

describe('μέτρηση με την οικογένεια του ρόλου (Κ-μέτρησης · Μ7 · Μ10)', () => {
  const families = (template: ReelTemplateId): Set<string | undefined> => {
    const seen = new Set<string | undefined>();
    const spy: CompanyVideoTimelineInput['measure'] = (text, fontPx, _weight, family) => {
      seen.add(family);
      return text.length * fontPx * 0.55;
    };
    timelines({ template, measure: spy, presentationMode: 'hook-only' });
    return seen;
  };

  it('classic: η μέτρηση καλείται όπως πριν — ΧΩΡΙΣ οικογένεια (ίδια με του χρονολογίου)', () => {
    expect([...families('classic')]).toEqual([undefined]);
  });

  it('minimal: το όνομα μετριέται με Noto Serif, το σώμα με Roboto — ΠΟΤΕ με την οικογένεια βάσης', () => {
    const seen = [...families('minimal')];
    expect(seen).not.toContain(undefined);
    expect(seen.some((f) => f?.includes(VIDEO_FONTS['noto-serif'].family))).toBe(true);
    expect(seen.some((f) => f?.includes(VIDEO_FONTS.roboto.family))).toBe(true);
  });
});
