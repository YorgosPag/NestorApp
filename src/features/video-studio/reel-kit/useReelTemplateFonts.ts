'use client';

/**
 * @fileoverview **Πρώτα οι γραμματοσειρές του προτύπου, μετά η μέτρηση** — ποιο πρότυπο μπορεί να μετρηθεί ΤΩΡΑ
 *   σωστά (ADR-957 §3.26 · Φ1-Β των προτύπων Reel). Κοινό για τα Reels εταιρείας και αγγελίας.
 * @module features/video-studio/reel-kit/useReelTemplateFonts
 *
 * 🔑 **Γιατί υπάρχει**: ο builder σπάει το κείμενο σε γραμμές ΠΡΙΝ υπάρξει χρονολόγιο, με μέτρηση καμβά. Αν η
 *    γραμματοσειρά του ρόλου δεν είναι ακόμη στο font set, ο καμβάς μετρά με την εφεδρική και οι γραμμές σπάνε με
 *    άλλες μετρικές από αυτές που θα ζωγραφίσει ο αποδότης (υπερχείλιση). Άρα: `loadVideoFont` (η ΜΙΑ πόρτα της
 *    μηχανής) για κάθε γραμματοσειρά του προτύπου, με τους χαρακτήρες που θα μετρηθούν — και ΜΕΤΑ το πρότυπο.
 * 🔑 Όσο φορτώνει: το τελευταίο πρότυπο που φορτώθηκε για το ΙΔΙΟ κείμενο, αλλιώς `classic` (κανένα `fontId` ⇒ πάντα
 *    μετρήσιμο). Ποτέ μέτρηση με γραμματοσειρά που δεν έφτασε.
 * 🔑 Αποτυχία γραμματοσειράς ⇒ το πρότυπο ισχύει: μέτρηση ΚΑΙ ζωγραφική πέφτουν στην ίδια εφεδρική οικογένεια
 *    (`resolveLayerFontFamily`), και ο προέλεγχος `font-unavailable` το αναφέρει. Ακύρωση στην αλλαγή/αποπροσάρτηση.
 */

import { useEffect, useMemo, useState } from 'react';

import { loadVideoFont } from '@/lib/media/video-composer';
import { DEFAULT_REEL_TEMPLATE, REEL_TEMPLATES, reelTemplateFonts, type ReelTemplateId } from './reel-templates';

export interface ReelTemplateFontsState {
  /** Το πρότυπο με το οποίο χτίζεται το χρονολόγιο τώρα. */
  readonly template: ReelTemplateId;
  /** Το επιλεγμένο πρότυπο περιμένει ακόμη τις γραμματοσειρές του. */
  readonly loading: boolean;
}

interface LoadedFonts {
  readonly template: ReelTemplateId;
  readonly text: string;
}

const needsFonts = (template: ReelTemplateId): boolean => reelTemplateFonts(REEL_TEMPLATES[template]).length > 0;

/** `text` = οι χαρακτήρες που θα μετρηθούν (για να φορτωθούν τα σωστά υποσύνολα `unicode-range`). */
export function useReelTemplateFonts(chosen: ReelTemplateId, text: string): ReelTemplateFontsState {
  const [loaded, setLoaded] = useState<LoadedFonts | null>(null);

  useEffect(() => {
    const fonts = reelTemplateFonts(REEL_TEMPLATES[chosen]);
    if (fonts.length === 0) return undefined;
    const controller = new AbortController();
    Promise.all(fonts.map((font) => loadVideoFont(font.fontId, font.weights, text, controller.signal))).then(
      () => { if (!controller.signal.aborted) setLoaded({ template: chosen, text }); },
      // `loadVideoFont` απορρίπτει ΜΟΝΟ στην ακύρωση — η επόμενη εκτέλεση έχει ήδη αναλάβει.
      () => undefined,
    );
    return () => controller.abort();
  }, [chosen, text]);

  const ready = !needsFonts(chosen) || (loaded?.template === chosen && loaded.text === text);
  const fallback = loaded !== null && loaded.text === text ? loaded.template : DEFAULT_REEL_TEMPLATE;
  const template = ready ? chosen : fallback;
  return useMemo(() => ({ template, loading: !ready }), [template, ready]);
}
