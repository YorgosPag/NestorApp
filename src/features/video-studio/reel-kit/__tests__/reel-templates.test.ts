/**
 * Τ1 — ο κατάλογος των προτύπων Reel (Φ1-Β · `reel-templates.ts`).
 *
 * 🔑 Το `classic` είναι **ακριβώς** οι τιμές πριν από τα πρότυπα — καρφωμένοι αριθμοί εδώ, όχι αναφορά στις σταθερές
 *    (αλλιώς μια αλλαγή της σταθεράς θα περνούσε από το ίδιο το test).
 * 🔑 Κάθε γραμματοσειρά ρόλου είναι γραμμένη στο ΕΝΑ μητρώο **με ελληνικά**: το βίντεο είναι πρώτα ελληνικό.
 * 🔑 Αντίθεση **κειμένου κάρτας** ≥ 4,5:1 (WCAG AA, `contrastRatio` της ΜΙΑΣ βιβλιοθήκης): η κάρτα είναι συμπαγές
 *    χρώμα, άρα κρίνεται εδώ. Το κείμενο πάνω σε ΦΩΤΟΓΡΑΦΙΑ το κρίνει ο προέλεγχος της μηχανής στα πραγματικά pixels.
 */

import { VIDEO_FONTS } from '@/config/video-fonts';
import { parseHex } from '@/lib/color/hex-parse';
import { contrastRatio, WCAG_CONTRAST } from '@/lib/color/wcag-contrast';
import {
  SCENE_TRANSITION_DURATION,
  SCENE_TRANSITION_KINDS,
  type LayerTransitionKind,
} from '@/lib/media/video-composer';
import {
  DEFAULT_REEL_TEMPLATE,
  REEL_TEMPLATE_IDS,
  REEL_TEMPLATES,
  reelTemplateFonts,
  resolveReelTemplate,
  type ReelTemplate,
  type ReelTextRole,
} from '../reel-templates';

/** Εξαντλητικό: νέο είδος στον τύπο της μηχανής χωρίς γραμμή εδώ ⇒ σφάλμα τύπου. */
const LAYER_TRANSITION_KINDS: Readonly<Record<LayerTransitionKind, true>> = {
  fade: true, 'slide-up': true, 'slide-left': true, scale: true,
};

const ROLES: readonly ReelTextRole[] = ['name', 'body', 'caption', 'contact'];
const entries = REEL_TEMPLATE_IDS.map((id) => [id, REEL_TEMPLATES[id]] as const);

function rgbOf(hex: string) {
  const rgb = parseHex(hex);
  if (rgb === null) throw new Error(`όχι #hex: ${hex}`);
  return rgb;
}

describe('Τ1 κατάλογος προτύπων Reel', () => {
  it('ρίζα ⇄ κατάλογος: κάθε id έχει εγγραφή και καμία εγγραφή δεν είναι εκτός ρίζας', () => {
    expect(Object.keys(REEL_TEMPLATES).sort()).toEqual([...REEL_TEMPLATE_IDS].sort());
    expect(REEL_TEMPLATE_IDS).toContain(DEFAULT_REEL_TEMPLATE);
  });

  it('🔒 classic = ΑΚΡΙΒΩΣ οι τιμές πριν από τα πρότυπα (καρφωμένες)', () => {
    expect(REEL_TEMPLATES.classic).toEqual({
      pacing: { introSec: 3, photoDwellSec: 3, closingSec: 4, textEnterSec: 0.4, textExitSec: 0.3 },
      palette: {
        text: '#ffffff', secondaryText: 'rgba(255, 255, 255, 0.82)', scrim: 'rgba(0, 0, 0, 0.42)',
        card: '#0f172a', cardText: '#ffffff', paper: '#ffffff',
      },
      type: {
        scale: {
          name: { shortSide: 0.07, weight: 800 }, body: { shortSide: 0.05, weight: 700 },
          caption: { shortSide: 0.038, weight: 500 }, contact: { shortSide: 0.045, weight: 600 },
        },
        fonts: { name: null, body: null, caption: null, contact: null },
      },
      motion: { text: 'fade', mark: 'scale', markSec: 0.6 },
      sceneTransition: null,
    });
    expect(reelTemplateFonts(REEL_TEMPLATES.classic)).toEqual([]);
  });

  it.each(entries)('%s: κάθε γραμματοσειρά ρόλου είναι στο VIDEO_FONTS και γράφει ελληνικά', (_id, template) => {
    for (const role of ROLES) {
      const fontId = template.type.fonts[role];
      if (fontId === null) continue;
      expect(Object.keys(VIDEO_FONTS)).toContain(fontId);
      expect(VIDEO_FONTS[fontId].scripts).toContain('greek');
    }
  });

  it('minimal: σερίφ τίτλος, Roboto αλλού · modern: Roboto παντού', () => {
    expect(REEL_TEMPLATES.minimal.type.fonts).toEqual({ name: 'noto-serif', body: 'roboto', caption: 'roboto', contact: 'roboto' });
    expect(REEL_TEMPLATES.modern.type.fonts).toEqual({ name: 'roboto', body: 'roboto', caption: 'roboto', contact: 'roboto' });
  });

  it.each(entries)('%s: μετάβαση από το λεξιλόγιο της μηχανής, μέσα στα όριά της', (_id, template) => {
    const transition = template.sceneTransition;
    if (transition === null) return;
    expect(SCENE_TRANSITION_KINDS).toContain(transition.kind);
    expect(transition.durationSec).toBeGreaterThanOrEqual(SCENE_TRANSITION_DURATION.minSec);
    expect(transition.durationSec).toBeLessThanOrEqual(SCENE_TRANSITION_DURATION.maxSec);
  });

  it.each(entries)('%s: κίνηση στρωμάτων από το λεξιλόγιο της μηχανής', (_id, template) => {
    expect(LAYER_TRANSITION_KINDS[template.motion.text]).toBe(true);
    expect(LAYER_TRANSITION_KINDS[template.motion.mark]).toBe(true);
    expect(template.motion.markSec).toBeGreaterThan(0);
  });

  it.each(entries)('%s: κείμενο κάρτας ≥ 4,5:1 πάνω στην κάρτα (WCAG AA)', (_id, template) => {
    const { cardText, card } = template.palette;
    expect(contrastRatio(rgbOf(cardText), rgbOf(card))).toBeGreaterThanOrEqual(WCAG_CONTRAST.normal);
  });

  it.each(entries)('%s: ρυθμός = η ανάγνωση ΔΕΝ αλλάζει ανά πρότυπο (Κ3/Κ4 #2)', (_id, template) => {
    expect(template.pacing.textEnterSec).toBe(0.4);
    expect(template.pacing.textExitSec).toBe(0.3);
  });

  it.each(entries)('%s: JSON round-trip χωρίς απώλεια (δεδομένα, όχι κώδικας)', (_id, template) => {
    expect(JSON.parse(JSON.stringify(template)) as ReelTemplate).toEqual(template);
  });

  it('resolveReelTemplate: γνωστό ⇒ το δικό του · άγνωστο / απόν / μη-κείμενο ⇒ classic, ποτέ σφάλμα', () => {
    expect(resolveReelTemplate('modern')).toBe(REEL_TEMPLATES.modern);
    for (const id of ['άγνωστο', undefined, null, 42, 'toString', '__proto__']) {
      expect(resolveReelTemplate(id)).toBe(REEL_TEMPLATES.classic);
    }
  });

  it('reelTemplateFonts: μία γραμματοσειρά μία φορά, με τα ΔΙΑΚΡΙΤΑ βάρη των ρόλων της', () => {
    const byId = (template: ReelTemplate) => Object.fromEntries(
      reelTemplateFonts(template).map(({ fontId, weights }) => [fontId, [...weights].sort()]),
    );
    expect(byId(REEL_TEMPLATES.minimal)).toEqual({ 'noto-serif': [600], roboto: [400, 500] });
    expect(byId(REEL_TEMPLATES.modern)).toEqual({ roboto: [600, 700, 800] });
  });
});
