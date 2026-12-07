/**
 * @fileoverview 🧭 **Κάθε στόχος, πεδίο, εμπόδιο και παραβίαση ανήκει σε ΑΚΡΙΒΩΣ ΜΙΑ ενότητα** (ADR-946 §3.4).
 * @related components/owner-property/form/owner-listing-edit-sections.tsx
 *
 * Ο τύπος (ολικό `Record`) εγγυάται ότι **υπάρχει** απάντηση· εδώ κρίνεται ότι η απάντηση είναι **σωστή** και ότι ένα
 * εμπόδιο εμφανίζεται στην ενότητα που μπορεί να το διορθώσει — αλλιώς η μπάρα αποθήκευσης θα έμενε ανενεργή χωρίς δρόμο.
 */

import { OFFER_FORM_TARGETS } from '@/lib/owner-property/owner-property-routes';
import { OWNER_PROPERTY_INVARIANTS } from '@/types/owner-property-invariants';

// Τα πεδία δεν είναι το ερώτημα — και φέρνουν χάρτες, ανεβάσματα, γεωκωδικοποίηση.
jest.mock('../OwnerPropertyFields', () => ({ OwnerIdentityFields: () => null, OwnerBasicsFields: () => null, OwnerOffersField: () => null }));
jest.mock('../OwnerPropertyPlaceField', () => ({ OwnerPropertyPlaceField: () => null }));
jest.mock('../OwnerPropertyMediaField', () => ({ OwnerPropertyMediaField: () => null }));
jest.mock('../OwnerPropertyDossierField', () => ({ OwnerPropertyDossierField: () => null }));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const sections = require('../owner-listing-edit-sections') as typeof import('../owner-listing-edit-sections');

const READY = { kind: 'ready', draft: {} } as const;

function incomplete(issues: { blockers?: string[]; violations?: string[]; malformed?: string[] }) {
  return { kind: 'incomplete', blockers: [], violations: [], malformed: [], ...issues } as const;
}

describe('ADR-946 §3.4 — μητρώο ενοτήτων αγγελίας', () => {
  it('Ε1 — η σελίδα: φωτογραφίες πρώτες· η δημιουργία: η σημερινή σειρά, με τις ΙΔΙΕΣ ενότητες', () => {
    expect(sections.OWNER_LISTING_EDIT_SECTION_IDS).toEqual(['photos', 'basics', 'offers', 'energy', 'place']);
    expect(sections.OWNER_LISTING_CREATION_ORDER).toEqual(['basics', 'offers', 'energy', 'place', 'photos']);
    expect([...sections.OWNER_LISTING_CREATION_ORDER].sort()).toEqual([...sections.OWNER_LISTING_EDIT_SECTION_IDS].sort());
  });

  it('Ε2 — κάθε στόχος βαθέος συνδέσμου ανοίγει ενότητα της αγγελίας, και η σωστή', () => {
    const of = Object.fromEntries(OFFER_FORM_TARGETS.map((target) => [target, sections.sectionOfTarget(target)]));
    expect(of).toEqual({ title: 'basics', type: 'basics', areaSqm: 'basics', bedrooms: 'basics', media: 'photos', place: 'place', energy: 'energy', offers: 'offers' });
  });

  it('Ε3 — έτοιμο προσχέδιο ⇒ καμία ενότητα δεν ζητά τίποτα', () => {
    expect(sections.sectionsWithIssues(READY)).toEqual([]);
  });

  it('🔴 Ε4 — κάθε παραβίαση πηγαίνει σε ενότητα· η σειρά είναι της σελίδας', () => {
    expect(sections.sectionsWithIssues(incomplete({ violations: [...OWNER_PROPERTY_INVARIANTS] }))).toEqual(['basics', 'offers', 'energy']);
    expect(sections.sectionsWithIssues(incomplete({ violations: ['offer-amount-missing'] }))).toEqual(['offers']);
    expect(sections.sectionsWithIssues(incomplete({ violations: ['title-missing'] }))).toEqual(['basics']);
  });

  it('Ε5 — εμπόδιο θέσης ⇒ Τοποθεσία· πεδίο που δεν διαβάζεται ⇒ η ενότητα του ΠΡΩΤΟΥ κομματιού του μονοπατιού', () => {
    expect(sections.sectionsWithIssues(incomplete({ blockers: ['place-unresolved'] }))).toEqual(['place']);
    expect(sections.sectionsWithIssues(incomplete({ malformed: ['media.0.url', 'askingPrice'] }))).toEqual(['photos', 'offers']);
  });

  it('Ε6 — εμπόδια του ΠΕΡΙΒΑΛΛΟΝΤΟΣ (εντολή · ταυτότητα) δεν αποδίδονται σε ενότητα αγγελίας', () => {
    expect(sections.sectionsWithIssues(incomplete({ blockers: ['identity-anonymous', 'mandate-client-missing'] }))).toEqual([]);
  });

  it('🔴 Ε7 — ADR-959 §4.3: κάθε έλλειψη οδηγεί στο ΠΕΔΙΟ της όπου υπάρχει, αλλιώς σε όλη την ενότητα', () => {
    expect(sections.issueLocation('title-missing')).toEqual({ section: 'basics', target: 'title' });
    expect(sections.issueLocation('type-missing')).toEqual({ section: 'basics', target: 'type' });
    expect(sections.issueLocation('area-not-positive')).toEqual({ section: 'basics', target: 'areaSqm' });
    expect(sections.issueLocation('bedrooms-negative')).toEqual({ section: 'basics', target: 'bedrooms' });
    expect(sections.issueLocation('place-unresolved')).toEqual({ section: 'place', target: 'place' });
    expect(sections.issueLocation('offer-amount-missing')).toEqual({ section: 'offers', target: null });
    expect(sections.issueLocation('media.0.url')).toEqual({ section: 'photos', target: 'media' });
    expect(sections.issueLocation('areaSqm')).toEqual({ section: 'basics', target: 'areaSqm' });
    expect(sections.issueLocation('askingPrice')).toEqual({ section: 'offers', target: null });
  });

  it('Ε8 — κάθε αντίφαση έχει θέση, και κάθε στόχος της είναι στόχος της ΙΔΙΑΣ ενότητας (καμία απόκλιση χαρτών)', () => {
    for (const invariant of OWNER_PROPERTY_INVARIANTS) {
      const location = sections.issueLocation(invariant);
      expect(location).not.toBeNull();
      if (location?.target != null) expect(sections.sectionOfTarget(location.target)).toBe(location.section);
    }
  });

  it('Ε9 — εμπόδια του περιβάλλοντος ⇒ καμία θέση (μένουν κείμενο στη λίστα)', () => {
    expect(sections.issueLocation('identity-anonymous')).toBeNull();
    expect(sections.issueLocation('mandate-client-unset')).toBeNull();
  });
});
