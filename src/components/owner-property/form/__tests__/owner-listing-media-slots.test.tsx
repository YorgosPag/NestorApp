/**
 * ADR-866 §2.15 Φ2 — **οι θέσεις «Ανάγλυφο» και «Περιήγηση 360°» στα «Μέσα αγγελίας»**.
 *
 *   Μ1  ποιες θέσεις: οικόπεδο/μονοκατοικία ⇒ ανάγλυφο + περιήγηση · διαμέρισμα ⇒ μόνο περιήγηση (καταχωρητής Φ1)
 *   Μ2  κατάσταση: χωρίς δημοσιευμένη αγγελία ⇒ «δεν έχει δημοσιευτεί» (ΠΟΤΕ «δεν υπάρχει») · δημοσιευμένη χωρίς ⇒ «δεν υπάρχει»
 *   Μ3  η ροή ανάγλυφου είναι ο ΙΔΙΟΣ `TerrainImproveSection`, με τη ζωντανή ανάγνωση της σελίδας
 *   Μ4  όψη αγοραστή ΜΟΝΟ όταν δημοσιεύεται ανάγλυφο που φτάνει στον αγοραστή (Α7)
 *   Μ5  ο σύνδεσμος της περιήγησης = `offerTourHref` · καμία θέση μέσα σε `<form>`
 *   Μ6  το σώμα της θέσης «Ανάγλυφο» (ροή + όψη αγοραστή) περνά από την ΕΝΑ τεμπέλικη επιφάνεια, με τα ίδια props
 *   Μ7  Φ3: η θέση «Ανάγλυφο» δηλώνει παραλήπτη για τον φάκελό της (μόνο όπου ισχύει) και η ροή παραλαμβάνει από αυτόν
 */

import { render, renderHook, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';

import { validOwnerProperty } from '@/lib/owner-property/__tests__/owner-property-fixtures';
import { offerTourHref } from '@/lib/owner-property/owner-property-routes';
import { useHasTerrainReceiver } from '@/components/terrain/survey-import/terrain-source-request';
import type { PublicListingLookup } from '@/services/realtime/hooks/public-listings-source';

jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key, isNamespaceReady: true }) }));
jest.mock('@/lib/workspace/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const sectionLookups: PublicListingLookup[] = [];
const sectionSourceKeys: (string | null | undefined)[] = [];
jest.mock('@/components/owner-property/improve/TerrainImproveSection', () => ({
  TerrainImproveSection: ({ lookup, sourceRequestKey }: { lookup: PublicListingLookup; sourceRequestKey?: string | null }) => {
    sectionLookups.push(lookup);
    sectionSourceKeys.push(sourceRequestKey);
    return <p>terrain-flow</p>;
  },
}));
jest.mock('@/components/listing-detail/terrain/ListingTerrainPanel', () => ({
  ListingTerrainPanel: () => <p>buyer-view</p>,
}));
// Η επιφάνεια (τεμπέλικη στην εφαρμογή) αποδίδει εδώ το ΠΡΑΓΜΑΤΙΚΟ σώμα, συγχρονισμένα — ίδια props, καμία αντικατάσταση.
const surfaceProps: object[] = [];
jest.mock('@/components/owner-property/form/owner-media-slot-surfaces', () => ({
  LazyOwnerTerrainMediaSlot: (props: object) => {
    surfaceProps.push(props);
    const { OwnerTerrainMediaSlotBody } = jest.requireActual('../OwnerTerrainMediaSlotBody');
    return <OwnerTerrainMediaSlotBody {...props} />;
  },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { OwnerListingMediaSlots } = require('../OwnerListingMediaSlots') as typeof import('../OwnerListingMediaSlots');

const K = 'property-market:offer.mediaSlots';
const AT = '2026-12-01T00:00:00.000Z';
const lookupOf = (value: object): PublicListingLookup => value as unknown as PublicListingLookup;
const listingWith = (fields: object) => lookupOf({ state: 'found', listing: { gallery: [], floorplans: [], tour: null, terrain: null, ...fields } });

function renderSlots(type: string, publicListing: PublicListingLookup) {
  return render(<OwnerListingMediaSlots property={validOwnerProperty({ type, dossierId: 'dos_1' })} publicListing={publicListing} />);
}

const slot = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-media-slot="${id}"]`);

describe('OwnerListingMediaSlots', () => {
  it.each([
    ['plot', true],
    ['detached_house', true],
    ['apartment', false],
  ] as const)('Μ1 %s ⇒ ανάγλυφο: %s · περιήγηση πάντα', (type, terrain) => {
    const { container } = renderSlots(type, { state: 'absent' });
    expect(slot(container, 'terrain') !== null).toBe(terrain);
    expect(slot(container, 'tour360')).not.toBeNull();
  });

  it('Μ2 χωρίς δημοσιευμένη αγγελία ⇒ «δεν έχει δημοσιευτεί», ποτέ «δεν υπάρχει»', () => {
    const { container } = renderSlots('plot', { state: 'absent' });
    for (const id of ['terrain', 'tour360']) {
      expect(within(slot(container, id)!).getByRole('status')).toHaveTextContent(`${K}.status.unpublished`);
    }
  });

  it('Μ2 δημοσιευμένη χωρίς ανάγλυφο/περιήγηση ⇒ «δεν υπάρχει» · με περιήγηση ⇒ «δημοσιεύεται»', () => {
    const { container } = renderSlots('plot', listingWith({ tour: { visibility: 'public' } }));
    expect(within(slot(container, 'terrain')!).getByRole('status')).toHaveTextContent(`${K}.status.empty`);
    expect(within(slot(container, 'tour360')!).getByRole('status')).toHaveTextContent(`${K}.status.published`);
  });

  it('Μ3 η ροή ανάγλυφου παίρνει την ΙΔΙΑ ζωντανή ανάγνωση της σελίδας', () => {
    sectionLookups.length = 0;
    const lookup = listingWith({});
    renderSlots('plot', lookup);
    expect(screen.getByText('terrain-flow')).toBeInTheDocument();
    expect(sectionLookups.at(-1)).toBe(lookup);
  });

  it('Μ6 το σώμα της θέσης «Ανάγλυφο» περνά ΜΟΝΟ από την επιφάνεια, με τον ίδιο ιδιοκτήτη και την ίδια ανάγνωση', () => {
    surfaceProps.length = 0;
    const property = validOwnerProperty({ type: 'plot', dossierId: 'dos_1' });
    const lookup = listingWith({});
    render(<OwnerListingMediaSlots property={property} publicListing={lookup} />);
    expect(surfaceProps).toHaveLength(1);
    expect(surfaceProps[0]).toEqual({ property, publicListing: lookup, buyerViewLabel: `${K}.buyerView` });
  });

  it('Μ4 όψη αγοραστή μόνο για ανάγλυφο που φτάνει στον αγοραστή (Α7)', () => {
    const declared = listingWith({ terrain: { provenance: 'declared', value: {}, at: AT } });
    const guessed = listingWith({ terrain: { provenance: 'inferred', value: {}, at: AT, confirmedAt: null } });
    const first = renderSlots('plot', declared);
    expect(screen.getByText('buyer-view')).toBeInTheDocument();
    first.unmount();
    renderSlots('plot', guessed);
    expect(screen.queryByText('buyer-view')).toBeNull();
  });

  it('Μ5 σύνδεσμος περιήγησης = offerTourHref · καμία θέση μέσα σε <form>', () => {
    const property = validOwnerProperty({ type: 'plot', dossierId: 'dos_1' });
    const { container } = render(<OwnerListingMediaSlots property={property} publicListing={{ state: 'absent' }} />);
    expect(screen.getByRole('link', { name: `${K}.tour.manage` })).toHaveAttribute('href', offerTourHref(property.id));
    expect(container.querySelector('form')).toBeNull();
  });
});

describe('Μ7 — Φ3: παραλήπτης «Δημιούργησε ανάγλυφο από αυτό»', () => {
  it('μονοκατοικία ⇒ η θέση δηλώνει παραλήπτη για ΤΟΝ φάκελό της και η ροή παραλαμβάνει από αυτόν', () => {
    const has = renderHook(() => useHasTerrainReceiver('dos_1'));
    const view = renderSlots('detached_house', { state: 'absent' });
    expect(has.result.current).toBe(true);
    expect(sectionSourceKeys.at(-1)).toBe('dos_1');
    view.unmount();
    expect(has.result.current).toBe(false);
  });

  it('διαμέρισμα ⇒ καμία θέση «Ανάγλυφο», κανένας παραλήπτης (άρα κανένα κουμπί στη γραμμή)', () => {
    const has = renderHook(() => useHasTerrainReceiver('dos_1'));
    renderSlots('apartment', { state: 'absent' });
    expect(has.result.current).toBe(false);
  });
});
