/**
 * @fileoverview ΑΓΚΥΡΑ — **ο δείκτης πληρότητας του ιδιώτη** (ADR-842 Φ5).
 * @related components/owner-property/OwnerListingCompletion.tsx · ADR-842 §6 #7
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΜΕ ΤΟΥΣ **ΠΡΑΓΜΑΤΙΚΟΥΣ** LOADERS ΚΑΙ ΤΟ **ΠΡΑΓΜΑΤΙΚΟ** ICU — ΤΟ ΜΑΘΗΜΑ ΤΗΣ Φ3
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ένα mock του `useTranslation` που επιστρέφει το κλειδί απαντά *«ποια ερωτήματα κάνει
 * η οθόνη;»* και είναι **τυφλό** στο *«τα βρίσκει ο runtime;»* — ανάμεσα στο κλειδί και
 * στο locale στέκονται το `Namespace` του `lazy-config`, το `case` του
 * `namespace-loaders` και το πρόθεμα `ns:` της κλήσης, και **κανένα δεν εκτελείται**.
 *
 * Η Φ5 κάνει ακριβώς την κίνηση που το γεννά: φέρνει το namespace **`properties`** σε
 * οθόνη που μέχρι σήμερα μιλούσε **μόνο** `property-market`. Άρα η άγκυρα **εκτελεί**
 * το wiring, όπως η `listing-attributes-runtime.test.tsx` της Φ3.
 *
 * 🔴 Και τα κείμενα ζητούν **ICU σε μονό άγκιστρο** (`{count}`): χωρίς το plugin, η
 * βαθμίδα θα ζωγραφιζόταν **ωμή**, και η άγκυρα θα ήταν πράσινη για κείμενο που ο
 * χρήστης δεν βλέπει ποτέ έτσι.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';

import { createRealI18n } from '@/test-utils/real-i18n';
import { UNASKED_LISTING_ATTRIBUTES, type PublicListing } from '@/types/public-listing';

import { OwnerListingCompletion, type CompletionSuggestionDestination } from '../OwnerListingCompletion';
import { IMPROVE_SECTION_IDS } from '../improve/improve-sections';
import { FIELD_KEYS, type FieldKey } from '@/constants/field-completion-weights';
import { UNDECLARED_LISTING_OBJECTIVE_VALUE } from '@/lib/objective-value/objective-value-declarations';
import { ownerCompletionEntryFor, ownerCompletionSubject } from '@/lib/owner-property/owner-completion-subject';
import { offerImproveSectionHref } from '@/lib/owner-property/owner-property-routes';
import type { PublicListingLookup } from '@/services/realtime/hooks/public-listings-source';

jest.mock('@/i18n/hooks/useTranslation', () => {
  const reactI18next = jest.requireActual('react-i18next');
  return {
    useTranslation: (ns: readonly string[]) => reactI18next.useTranslation(ns as string[]),
  };
});

const AT = '2026-09-02T00:00:00.000Z';
let instance: i18n;

function listing(over: Partial<PublicListing> = {}): PublicListing {
  return {
    id: 'ownp_φ5',
    commercialStatus: 'for-sale',
    commercial: { askingPrice: 170000, finalPrice: null, rentPrice: null, nightlyRate: null },
    stay: null,
    exchange: null,
    coverImage: null,
    gallery: [],
    floorplans: [],
    type: 'apartment',
    areaSqm: 95,
    areaKind: 'gross',
    offerKinds: ['sell'],
    // ADR-842 §7.7.8 — η βάση κάθε σεναρίου **έχει** θέση και περιήγηση, ώστε κάθε άγκυρα να κρίνει μόνο ό,τι
    // ονομάζει· η απουσία τους έχει τη δική της ομάδα (Δ7).
    position: { kind: 'known', provenance: 'manual', point: { lat: 40.64, lng: 22.94 }, locatedAt: AT },
    tour: { visibility: 'public' },
    place: null,
    adminArea: null,
    authorship: 'owner-declared',
    agencyName: null,
    agencyId: null,
    floor: 0,
    bedrooms: 3,
    ...UNASKED_LISTING_ATTRIBUTES,
    title: 'Διαμέρισμα 95 τ.μ.',
    legality: [],
    projectedAt: AT,
    listedAt: { kind: 'unknown', reason: 'predates-record' },
    priceReduction: null,
    objectiveValueDeclarations: UNDECLARED_LISTING_OBJECTIVE_VALUE,
    levelAreas: null,
    ...over,
  };
}

beforeAll(async () => {
  instance = await createRealI18n(['properties']);
});

/**
 * 🔑 **Το υποκείμενο περνά από την ΠΡΑΓΜΑΤΙΚΗ `ownerCompletionSubject`** (ADR-842 §7.7) — όχι
 * από χειρόγραφο σύνολο εξαιρέσεων: η άγκυρα κρίνει ό,τι βλέπει ο ιδιώτης στην οθόνη.
 * Προεπιλογή: η αγγελία είναι **δημοσιευμένη**, με τα μέσα του `over`.
 */
function renderMeter(
  over: Partial<PublicListing> = {},
  published: PublicListingLookup = { state: 'found', listing: listing(over) },
) {
  // Η προβολή του browser δεν ξέρει ΠΟΤΕ τα μέσα — τα γράφει κενά, όπως η `projectListingShape`.
  const projected = listing({ ...over, gallery: [], floorplans: [], tour: null });
  return render(
    <I18nextProvider i18n={instance}>
      <OwnerListingCompletion subject={ownerCompletionSubject(projected, published)} />
    </I18nextProvider>,
  );
}

// ============================================================================
// Δ1 — ΦΑΙΝΟΝΤΑΙ ΕΛΛΗΝΙΚΑ, ΟΧΙ ΩΜΑ ΚΛΕΙΔΙΑ
// ============================================================================

describe('Δ1 — η οθόνη μιλά ελληνικά (το wiring ΕΚΤΕΛΕΙΤΑΙ)', () => {
  it('τίτλος και ετικέτες πεδίων έρχονται από το locale', () => {
    renderMeter();
    expect(screen.getByText('Πληρότητα καταχώρησης')).toBeInTheDocument();
    expect(screen.getByText('Τι λείπει')).toBeInTheDocument();
  });

  it('🔴 κανένα ωμό κλειδί στην οθόνη', () => {
    const { container } = renderMeter();
    expect(container.textContent).not.toContain('completion.');
    expect(container.textContent).not.toContain('properties:');
    // Ωμό ICU σημαίνει «το plugin δεν φορτώθηκε» — και το κείμενο θα ήταν αδιάβαστο.
    expect(container.textContent).not.toContain('{count}');
  });

  it('η ενότητα έχει προσβάσιμη ονομασία', () => {
    renderMeter();
    expect(screen.getByRole('region', { name: 'Δείκτης πληρότητας ακινήτου' })).toBeInTheDocument();
  });
});

// ============================================================================
// Δ2 — 🔴 ΤΡΕΙΣ ΠΡΟΤΑΣΕΙΣ ΤΗ ΦΟΡΑ (ADR-842 §6 #7)
// ============================================================================

describe('Δ2 — 🔴 coaching, όχι κατηγορητήριο', () => {
  /**
   * 🔴 **Ο ΚΑΝΟΝΑΣ ΠΟΥ ΤΟ ΞΕΧΩΡΙΖΕΙ ΑΠΟ ΤΟ `PropertyCompletionBreakdown`.** Πολλές
   * γραμμές «λείπει» διαβάζονται ως κατηγορητήριο, και το μετρήσιμο αποτέλεσμα είναι
   * ότι ο άνθρωπος δεν συμπληρώνει **καμία**. Εδώ λείπουν **πέντε** *(μέσα · εμβαδόν ·
   * υπνοδωμάτια · ΠΕΑ)* και φαίνονται τρεις.
   */
  it('🔴 δείχνει ΤΟ ΠΟΛΥ τρεις προτάσεις, όσα κι αν λείπουν', () => {
    renderMeter({ areaSqm: null, bedrooms: null });
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
  });

  it('🔑 και είναι τα ΒΑΡΥΤΕΡΑ — αυτά που μετακινούν περισσότερο τον δείκτη', () => {
    renderMeter();
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    // Η μηχανή ταξινομεί κατά βάρος· τα κρίσιμα βάρους 2 έρχονται πρώτα. Η ισοπαλία
    // τους λύνεται από τη σειρά ΠΡΟΤΑΣΗΣ (ADR-842 §7.7): μέσα πρώτα — ως 2026-11-28
    // λυνόταν από τη σειρά της φόρμας, και οι φωτογραφίες δεν εμφανίζονταν ΠΟΤΕ εδώ.
    expect(items).toEqual(['Πρόσθεσε: Φωτογραφίες', 'Πρόσθεσε: Κάτοψη', 'Πρόσθεσε: Ενεργειακή κλάση']);
  });

  it('🔴 όταν όλα είναι πλήρη, λέει ΟΤΙ είναι πλήρη — και δεν δείχνει λίστα', () => {
    renderMeter({
      type: 'storage',
      netAreaSqm: 20,
      securityFeatures: ['alarm'],
      condition: 'good',
      gallery: [
        { url: 'a', width: 1, height: 1, altKey: 'k', sources: [] },
        { url: 'b', width: 1, height: 1, altKey: 'k', sources: [] },
      ],
      floorplans: [{ provenance: 'declared', value: { url: 'fp', width: 1, height: 1, altKey: 'k', sources: [] }, at: AT }],
    });
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByText('Όλα τα πεδία έχουν συμπληρωθεί')).toBeInTheDocument();
  });

  it('χωρίς δημοσιευμένη κάτοψη, η μόνη πρόταση που μένει είναι η κάτοψη', () => {
    renderMeter({
      type: 'storage',
      netAreaSqm: 20,
      securityFeatures: ['alarm'],
      condition: 'good',
      gallery: [
        { url: 'a', width: 1, height: 1, altKey: 'k', sources: [] },
        { url: 'b', width: 1, height: 1, altKey: 'k', sources: [] },
        { url: 'c', width: 1, height: 1, altKey: 'k', sources: [] },
      ],
    });
    // ⚠️ Ως 2026-11-28 η κάτοψη έλειπε **πάντα** (§8 #2) και αυτό ήταν το ταβάνι της
    //    αποθήκης. Πλέον λείπει μόνο όσο το `floorplans` είναι κενό — όπως εδώ.
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Κάτοψη']);
  });
});

// ============================================================================
// Δ3 — Η ΒΑΘΜΙΔΑ ΜΕΤΡΑΕΙ ΤΟ ΣΩΣΤΟ ΠΡΑΓΜΑ
// ============================================================================

describe('Δ3 — κάθε χρώμα λέει το δικό του νούμερο', () => {
  it('κόκκινο ⇒ μετρά τα ΚΡΙΣΙΜΑ (εκεί είναι ο πόνος)', () => {
    renderMeter({ areaSqm: null, bedrooms: null });
    // Είδος + θέση + περιήγηση δηλωμένα: 4,5 από 14,5 ⇒ 31% (κόκκινο). Κρίσιμα που λείπουν = photos · floorplan ·
    // areaGross · bedrooms · energyClass. Η «κατάσταση διατήρησης» ΔΕΝ μετρά: ο ιδιώτης
    // δεν έχει πού να τη γράψει (§7.7). Το κείμενο λέει **αριθμό**, όχι «{count}».
    expect(screen.getByText(/κρίσιμα πεδία λείπουν/)).toBeInTheDocument();
    expect(screen.getByText(/^5 κρίσιμα/)).toBeInTheDocument();
  });

  it('🔴 το ποσοστό ζωγραφίζεται, και είναι αυτό της μηχανής', () => {
    renderMeter();
    // areaSqm 95 (2) + bedrooms 3 (2) + type (2) + θέση (2) + περιήγηση (0,5) = 8,5 από **14,5** ⇒ 59%. Ο
    // παρονομαστής είναι ό,τι ΜΠΟΡΕΙ να απαντήσει ο ιδιώτης (§7.7 · §7.7.8) — ήταν 23, και έδινε 26%.
    expect(screen.getByText('59%')).toBeInTheDocument();
  });

  it('πράσινο ⇒ κείμενο ΧΩΡΙΣ αριθμό (δεν μένει τίποτα να μετρηθεί)', () => {
    renderMeter({
      netAreaSqm: 85,
      bathrooms: 2,
      orientations: ['northeast'],
      condition: 'good',
      energyClass: 'B',
      heatingType: 'autonomous',
      coolingType: 'split-units',
      windowFrames: 'aluminium',
      glazing: 'double',
      flooring: ['tiles'],
      interiorFeatures: ['fireplace'],
      securityFeatures: ['alarm'],
      gallery: Array.from({ length: 8 }, (_, i) => ({
        url: `p${i}`,
        width: 1,
        height: 1,
        altKey: 'k',
        sources: [],
      })),
    });
    // 12,5 από 14,5 (λείπει μόνο η κάτοψη) ⇒ 86%.
    expect(screen.getByText('86%')).toBeInTheDocument();
    expect(screen.getByText('Εξαιρετική πληρότητα')).toBeInTheDocument();
  });
});

// ============================================================================
// Δ4 — 🔴 Ο ΔΕΙΚΤΗΣ ΔΕΝ ΛΕΕΙ ΨΕΜΑΤΑ (ADR-842 §7.7)
// ============================================================================

const EIGHT_PHOTOS = Array.from({ length: 8 }, (_, i) => ({
  url: `p${i}`,
  width: 1,
  height: 1,
  altKey: 'k',
  sources: [],
}));

describe('Δ4 — 🔴 ούτε «λείπει» ό,τι δεν έχει είσοδο, ούτε «λείπουν» μέσα που δεν ξέρουμε', () => {
  it('🔴 ΔΕΝ προτείνει πεδίο που ο ιδιώτης δεν έχει πού να συμπληρώσει', () => {
    // Με φωτογραφίες και κάτοψη δημοσιευμένες μένει ΜΟΝΟ το ΠΕΑ — ποτέ «Κατάσταση διατήρησης».
    renderMeter({
      gallery: EIGHT_PHOTOS,
      floorplans: [{ provenance: 'declared', value: { url: 'fp', width: 1, height: 1, altKey: 'k', sources: [] }, at: AT }],
    });
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ενεργειακή κλάση']);
    expect(screen.queryByText('Κατάσταση διατήρησης')).not.toBeInTheDocument();
  });

  it('🔴 τα μέσα έρχονται από τη ΔΗΜΟΣΙΕΥΜΕΝΗ αγγελία — δημοσιευμένες φωτογραφίες δεν «λείπουν»', () => {
    renderMeter({ energyClass: 'B', gallery: EIGHT_PHOTOS });
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Κάτοψη']);
  });

  it('🔑 χωρίς δημοσιευμένη αγγελία τα μέσα είναι ΑΓΝΩΣΤΑ — δεν προτείνονται και δεν χρεώνονται', () => {
    renderMeter({}, { state: 'absent' });
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ενεργειακή κλάση']);
    // type (2) + areaGross (2) + bedrooms (2) + θέση (2) = 8 από 10. Η περιήγηση είναι άγνωστη ⇒ εκτός.
    expect(screen.getByText('80%')).toBeInTheDocument();
  });

  it('όσο η δημοσιευμένη αγγελία διαβάζεται, ο δείκτης ΔΕΝ ζωγραφίζεται', () => {
    const { container } = renderMeter({}, { state: 'loading' });
    expect(container).toBeEmptyDOMElement();
  });
});

// ============================================================================
// Δ5 — Η ΓΡΑΜΜΗ ΦΩΤΟΓΡΑΦΙΩΝ ΛΕΕΙ ΠΟΣΕΣ ΛΕΙΠΟΥΝ (ADR-842 §7.7.6)
// ============================================================================

describe('Δ5 — η γραμμή φωτογραφιών μετρά την απόσταση από το κατώφλι', () => {
  const photos = (n: number): PublicListing['gallery'] =>
    Array.from({ length: n }, (_, i) => ({ url: `p${i}`, width: 1, height: 1, altKey: 'k', sources: [] }));

  const items = () => screen.getAllByRole('listitem').map((li) => li.textContent);

  it('🔴 μερικές φωτογραφίες ⇒ «λείπουν N ακόμη», με το κατώφλι του ΕΙΔΟΥΣ (διαμέρισμα = 8)', () => {
    renderMeter({ gallery: photos(3) });
    expect(items()).toContain('Πρόσθεσε: Φωτογραφίες — λείπουν 5 ακόμη');
  });

  it('🔴 ενικός: μία πριν το κατώφλι ⇒ «λείπει 1 ακόμη», ποτέ «λείπουν 1»', () => {
    renderMeter({ gallery: photos(7) });
    expect(items()).toContain('Πρόσθεσε: Φωτογραφίες — λείπει 1 ακόμη');
  });

  it('άλλο είδος, άλλο κατώφλι: στούντιο (5) με 3 ⇒ λείπουν 2', () => {
    renderMeter({ type: 'studio', gallery: photos(3) });
    expect(items()).toContain('Πρόσθεσε: Φωτογραφίες — λείπουν 2 ακόμη');
  });

  it('καμία φωτογραφία ⇒ σκέτο «Φωτογραφίες» (δεν υπάρχει «ακόμη» πριν από την πρώτη)', () => {
    renderMeter();
    expect(items()).toContain('Πρόσθεσε: Φωτογραφίες');
  });

  it('στο κατώφλι ⇒ η γραμμή φεύγει, και κανένας αριθμός δεν μένει πίσω', () => {
    const { container } = renderMeter({ gallery: photos(8) });
    expect(container.textContent).not.toContain('Φωτογραφίες');
  });

  it('🔴 ο αριθμός δεν κολλά σε ΑΛΛΗ γραμμή', () => {
    renderMeter({ gallery: photos(3) });
    expect(items().filter((text) => /ακόμη/.test(text ?? ''))).toHaveLength(1);
  });
});

// ============================================================================
// Δ7 — ΘΕΣΗ ΣΤΟΝ ΧΑΡΤΗ ΚΑΙ ΠΕΡΙΗΓΗΣΗ 360° (ADR-842 §7.7.8)
// ============================================================================

describe('Δ7 — 🗺️ η θέση είναι κρίσιμη, η περιήγηση προαιρετική', () => {
  const FLOORPLAN: PublicListing['floorplans'] = [
    { provenance: 'declared', value: { url: 'fp', width: 1, height: 1, altKey: 'k', sources: [] }, at: AT },
  ];
  const items = () => screen.getAllByRole('listitem').map((li) => li.textContent);

  it.each(['owner-declined', 'never-asked'] as const)(
    '🔴 θέση άγνωστη (%s) ⇒ «Θέση στον χάρτη» ανάμεσα στις προτάσεις, αμέσως μετά τα μέσα',
    (reason) => {
      renderMeter({ position: { kind: 'unknown', reason } });
      expect(items()).toEqual(['Πρόσθεσε: Φωτογραφίες', 'Πρόσθεσε: Κάτοψη', 'Πρόσθεσε: Θέση στον χάρτη']);
    },
  );

  it('🔴 η θέση που λείπει ΧΡΕΩΝΕΤΑΙ: ίδια αγγελία, 59% με σημάδι · 45% χωρίς', () => {
    renderMeter({ position: { kind: 'unknown', reason: 'owner-declined' } });
    // 6,5 από 14,5.
    expect(screen.getByText('45%')).toBeInTheDocument();
  });

  it('🔴 η θέση κρίνεται ΚΑΙ πριν τη δημοσίευση — η προβολή του browser την ξέρει', () => {
    renderMeter({ position: { kind: 'unknown', reason: 'owner-declined' } }, { state: 'absent' });
    expect(items()).toEqual(['Πρόσθεσε: Θέση στον χάρτη', 'Πρόσθεσε: Ενεργειακή κλάση']);
  });

  it('χωρίς περιήγηση ⇒ προτείνεται ΤΕΛΕΥΤΑΙΑ, ως «Περιήγηση 360°»', () => {
    renderMeter({ tour: null, energyClass: 'B', gallery: EIGHT_PHOTOS, floorplans: FLOORPLAN });
    expect(items()).toEqual(['Πρόσθεσε: Περιήγηση 360°']);
    // 14 από 14,5 ⇒ 97%: προαιρετικό, δεν ρίχνει τη βαθμίδα.
    expect(screen.getByText('97%')).toBeInTheDocument();
    expect(screen.getByText('Εξαιρετική πληρότητα')).toBeInTheDocument();
  });

  it('🔴 η περιήγηση διαβάζεται από τη ΔΗΜΟΣΙΕΥΜΕΝΗ αγγελία — η προβολή γράφει πάντα `null`', () => {
    // Το `renderMeter` δίνει στην προβολή `tour: null`· η δημοσιευμένη έχει περιήγηση ⇒ δεν «λείπει».
    renderMeter({ energyClass: 'B', gallery: EIGHT_PHOTOS, floorplans: FLOORPLAN });
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('🔑 χωρίς δημοσιευμένη αγγελία η περιήγηση είναι ΑΓΝΩΣΤΗ — ούτε προτείνεται ούτε χρεώνεται', () => {
    renderMeter({ tour: null, energyClass: 'B' }, { state: 'absent' });
    expect(screen.queryByText('Πρόσθεσε: Περιήγηση 360°')).not.toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('το μητρώο: θέση ⇒ σημείο `place` της φόρμας · περιήγηση ⇒ η σελίδα της', () => {
    expect(ownerCompletionEntryFor('location')).toEqual({ kind: 'form', target: 'place' });
    expect(ownerCompletionEntryFor('tour')).toEqual({ kind: 'tour' });
  });
});

// ============================================================================
// Δ6 — ΚΑΘΕ ΠΡΟΤΑΣΗ ΕΙΝΑΙ ΔΡΟΜΟΣ ΠΡΟΣ ΤΟ ΠΕΔΙΟ ΤΗΣ (ADR-842 §7.7.7)
// ============================================================================

describe('Δ6 — η πρόταση οδηγεί στο πεδίο της', () => {
  function renderWith(resolve: (fieldKey: FieldKey) => CompletionSuggestionDestination | null) {
    const subject = ownerCompletionSubject(listing(), { state: 'found', listing: listing() });
    return render(
      <I18nextProvider i18n={instance}>
        <OwnerListingCompletion subject={subject} resolveSuggestion={resolve} />
      </I18nextProvider>,
    );
  }

  it('χωρίς οικοδεσπότη που να δίνει δρόμο ⇒ σκέτο κείμενο, κανένα ψεύτικο κουμπί', () => {
    renderMeter();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('🔴 ενέργεια ⇒ κουμπί με το ΟΝΟΜΑ του πεδίου, που καλεί τον προορισμό ΤΟΥ πεδίου', () => {
    const opened: FieldKey[] = [];
    renderWith((fieldKey) => ({ kind: 'action', run: () => opened.push(fieldKey) }));
    fireEvent.click(screen.getByRole('button', { name: 'Πρόσθεσε: Κάτοψη' }));
    expect(opened).toEqual(['floorplan']);
  });

  it('🔴 σύνδεσμος ⇒ `<a>` με τη διεύθυνση του προορισμού', () => {
    renderWith((fieldKey) =>
      fieldKey === 'energyClass'
        ? { kind: 'link', href: offerImproveSectionHref('ownp_1', 'energyCertificate') }
        : null,
    );
    expect(screen.getByRole('link', { name: 'Πρόσθεσε: Ενεργειακή κλάση' })).toHaveAttribute(
      'href',
      expect.stringContaining('/offers/ownp_1/improve?section=energyCertificate'),
    );
    // Οι υπόλοιπες δύο προτάσεις δεν έχουν δρόμο ⇒ μένουν κείμενο.
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('🔴 ΑΓΚΥΡΑ: κάθε ενότητα «Βελτίωσε» του μητρώου προορισμών ΥΠΑΡΧΕΙ στον καταχωρητή ενοτήτων', () => {
    const sections = FIELD_KEYS.map((key) => ownerCompletionEntryFor(key)).flatMap((entry) =>
      entry?.kind === 'improve' ? [entry.section] : [],
    );
    // ⚠️ Σήμερα ΚΕΝΟ (ADR-777 §8.94.11): το ΠΕΑ —η μόνη ενότητα— έγινε ερώτηση της φόρμας. Η άγκυρα μένει για τις
    //    επόμενες οικογένειες της Φ4· ο παρονομαστής της είναι ότι το ΠΕΑ δείχνει πλέον στη φόρμα.
    for (const section of sections) expect(IMPROVE_SECTION_IDS).toContain(section);
    expect(ownerCompletionEntryFor('energyClass')).toEqual({ kind: 'form', target: 'energy' });
  });
});
