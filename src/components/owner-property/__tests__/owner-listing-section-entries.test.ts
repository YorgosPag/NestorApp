/**
 * @fileoverview 🧭 **Η λίστα λέει τι έχει μέσα κάθε ενότητα της αγγελίας — και πού λείπει κάτι κρίσιμο** (ADR-946 §3.4).
 * @related components/owner-property/owner-listing-section-entries.ts
 */

import { PROPERTY_TYPE_I18N_KEYS } from '@/constants/property-types';
import { validOwnerProperty } from '@/lib/owner-property/__tests__/owner-property-fixtures';
import type { OfferFormTarget } from '@/lib/owner-property/owner-property-routes';
import { UNDECLARED_ENERGY_CERTIFICATE } from '@/lib/energy-certificate/energy-certificate';

jest.mock('../form/OwnerPropertyPlaceField', () => ({ OwnerPropertyPlaceField: () => null }));
jest.mock('../form/OwnerPropertyMediaField', () => ({ OwnerPropertyMediaField: () => null }));
jest.mock('../form/OwnerPropertyDossierField', () => ({ OwnerPropertyDossierField: () => null }));
jest.mock('@/lib/intl-formatting', () => ({ formatCurrency: (value: number) => `€${value}` }));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ownerListingSectionEntries, ownerListingSectionSummary } =
  require('../owner-listing-section-entries') as typeof import('../owner-listing-section-entries');

const t = (key: string, options?: Record<string, unknown>): string =>
  options === undefined ? key : `${key}|${Object.values(options).join(',')}`;

const K = 'property-market:offer';
const S = `${K}.sections`;

function entriesOf(criticalTargets: readonly OfferFormTarget[] = [], overrides = {}) {
  return ownerListingSectionEntries({ property: validOwnerProperty(overrides), criticalTargets: new Set(criticalTargets) }, t);
}

describe('ADR-946 §3.4 — συνόψεις ενοτήτων αγγελίας', () => {
  it('Σ1 — πέντε ενότητες στην ομάδα «Η αγγελία», με τις ετικέτες του μητρώου', () => {
    const entries = entriesOf();
    expect(entries.map((entry) => entry.id)).toEqual(['photos', 'basics', 'offers', 'energy', 'place']);
    expect(entries.every((entry) => entry.group === `${S}.groups.listing`)).toBe(true);
    expect(entries[0]?.label).toBe(`${S}.photos.title`);
  });

  it('🔴 Σ-ΠΕΑ — η ενότητα ΠΕΑ (ADR-777 §8.94.11): κλάση · εξαίρεση · «δεν δηλώθηκε» — και ΚΑΜΙΑ σε οικόπεδο', () => {
    const energyOf = (overrides = {}) => entriesOf([], overrides).find((entry) => entry.id === 'energy')?.summary;
    expect(energyOf()).toBe(`${S}.energy.class|properties-enums:energyClass.b`);
    expect(energyOf({ energy: { ...UNDECLARED_ENERGY_CERTIFICATE, absence: 'exempt' } })).toBe(
      'properties-enums:energyCertificate.absence.exempt',
    );
    expect(energyOf({ energy: UNDECLARED_ENERGY_CERTIFICATE })).toBe(`${S}.energy.undeclared`);
    expect(entriesOf([], { type: 'land' }).map((entry) => entry.id)).not.toContain('energy');
  });

  it('Σ2 — οι λέξεις της κάρτας: είδος · εμβαδόν · υπνοδωμάτια· θέση = η δηλωμένη ετικέτα', () => {
    const byId = Object.fromEntries(entriesOf().map((entry) => [entry.id, entry.summary]));
    expect(byId.basics).toBe(
      `properties-enums:${PROPERTY_TYPE_I18N_KEYS.apartment} · ${K}.card.area|92 · ${K}.card.bedrooms|2`,
    );
    expect(byId.place).toBe('Εγνατίας 147, Θεσσαλονίκη');
    expect(byId.photos).toBe(`${S}.photos.count|1`);
  });

  it('Σ3 — διάθεση με το ποσό του ΠΡΩΤΟΥ αριθμητικού πεδίου της· καμία διάθεση ⇒ «δεν δηλώθηκε»', () => {
    const offers = entriesOf().find((entry) => entry.id === 'offers');
    expect(offers?.summary).toBe(`${S}.offers.item|${K}.offerKind.sell,€210000`);
    expect(entriesOf([], { offers: [] }).find((entry) => entry.id === 'offers')?.summary).toBe(`${S}.offers.none`);
  });

  it('Σ4 — χωρίς δηλωμένη θέση ⇒ η λέξη της κάρτας, όχι κενό', () => {
    const place = entriesOf([], { place: { kind: 'declined' } }).find((entry) => entry.id === 'place');
    expect(place?.summary).toBe(`${K}.card.noPlace`);
  });

  it('🔴 Σ5 — «Λείπει» ΜΟΝΟ στην ενότητα του κρίσιμου στόχου (θέση ⇒ Τοποθεσία, όχι αλλού)', () => {
    const entries = entriesOf(['place']);
    expect(entries.filter((entry) => entry.attentionLabel !== undefined).map((entry) => entry.id)).toEqual(['place']);
    expect(entries.find((entry) => entry.id === 'place')?.attentionLabel).toBe(`${S}.missingCritical`);
    expect(entriesOf(['media', 'bedrooms']).filter((entry) => entry.attentionLabel).map((entry) => entry.id)).toEqual(['photos', 'basics']);
  });

  it('🔴 Σ6 — ADR-959 §4.2: το ΠΡΟΣΧΕΔΙΟ της φόρμας λέει τις ΙΔΙΕΣ λέξεις με την αποθηκευμένη αγγελία', () => {
    const property = validOwnerProperty();
    const stored = Object.fromEntries(entriesOf().map((entry) => [entry.id, entry.summary]));
    // Το προσχέδιο = μόνο τα πεδία του `OwnerPropertyDraft` (καμία ταυτότητα, καμία ημερομηνία).
    const { type, areaSqm, bedrooms, offers, place, media, title, floor, floorKind, unitNumber } = property;
    const draft = { type, areaSqm, bedrooms, offers, place, media, title, floor, floorKind, unitNumber };
    const hasDossier = property.dossierId !== undefined;
    for (const id of ['basics', 'offers', 'place', 'photos'] as const) {
      expect(ownerListingSectionSummary(id, { listing: draft, hasDossier }, t)).toBe(stored[id]);
    }
  });

  it('Σ7 — αρχεία: με φάκελο μετρούν τα δηλωμένα (`publishedFileIds`), χωρίς φάκελο το `media[]`', () => {
    const listing = { ...validOwnerProperty(), publishedFileIds: ['a', 'b', 'c'] };
    expect(ownerListingSectionSummary('photos', { listing, hasDossier: true }, t)).toBe(`${S}.photos.count|3`);
    expect(ownerListingSectionSummary('photos', { listing, hasDossier: false }, t)).toBe(
      `${S}.photos.count|${listing.media.length}`,
    );
  });
});
