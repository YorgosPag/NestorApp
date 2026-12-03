/**
 * @fileoverview 🧭 **Η καταχώρηση σε βήματα** — ποια βήματα, ποια θέλουν προσοχή, ο έλεγχος, και η έλλειψη που
 * **οδηγεί** στο πεδίο της (ADR-959 §3 · §4.2 · §4.3).
 * @related components/owner-property/form/owner-listing-creation-steps.tsx
 */

import React from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';

import { validOwnerProperty } from '@/lib/owner-property/__tests__/owner-property-fixtures';

// Τα πεδία δεν είναι το ερώτημα — και φέρνουν χάρτες, ανεβάσματα, γεωκωδικοποίηση.
jest.mock('../OwnerPropertyFields', () => ({ OwnerIdentityFields: () => null, OwnerBasicsFields: () => null, OwnerOffersField: () => null }));
jest.mock('../OwnerPropertyPlaceField', () => ({ OwnerPropertyPlaceField: () => null }));
jest.mock('../OwnerPropertyMediaField', () => ({ OwnerPropertyMediaField: () => null }));
jest.mock('../OwnerPropertyDossierField', () => ({ OwnerPropertyDossierField: () => null }));
jest.mock('@/lib/intl-formatting', () => ({ formatCurrency: (value: number) => `€${value}` }));

const t = (key: string, options?: Record<string, unknown>): string =>
  options === undefined ? key : `${key}|${Object.values(options).join(',')}`;
jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t }) }));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { useOwnerListingCreationSteps } =
  require('../owner-listing-creation-steps') as typeof import('../owner-listing-creation-steps');

type Input = Parameters<typeof useOwnerListingCreationSteps>[0];

const K = 'property-market:offer.form.steps';
const READY = { kind: 'ready', draft: {} } as const;

function incomplete(issues: { blockers?: string[]; violations?: string[]; malformed?: string[] }) {
  return { kind: 'incomplete', blockers: [], violations: [], malformed: [], ...issues } as const;
}

function input(overrides: Partial<Input> = {}): Input {
  // ADR-777 §8.94.11 — διαμέρισμα προς πώληση ⇒ τίθεται η ερώτηση ΠΕΑ ⇒ υπάρχει βήμα «Ενεργειακό πιστοποιητικό».
  const sectionSubject = { type: 'apartment', offerKinds: ['sell'] };
  return { brokered: false, validation: READY, preview: null, hasDossier: false, mandateSummary: null, sectionSubject, ...overrides };
}

function setup(overrides: Partial<Input> = {}) {
  return renderHook((props: Input) => useOwnerListingCreationSteps(props), { initialProps: input(overrides) });
}

describe('ADR-959 — καταχώρηση σε βήματα', () => {
  it('Κ1 — ιδιώτης: οι ενότητες του μητρώου + Έλεγχος· γραφείο: προηγείται η Εντολή', () => {
    expect(setup().result.current.chrome.heading).toBe(`${K}.heading|1,6,property-market:offer.sections.basics.title`);
    const office = setup({ brokered: true }).result.current;
    expect(office.chrome.heading).toBe(`${K}.heading|1,7,${K}.mandate`);
    expect(office.isVisible('mandate')).toBe(true);
    expect(office.isVisible('basics')).toBe(false);
  });

  it('🔴 Κ2 — η έλλειψη ΟΔΗΓΕΙ: ανοίγει το βήμα της (εντολή · αντίφαση · πεδίο που δεν διαβάζεται)', () => {
    const validation = incomplete({ blockers: ['mandate-client-unset'], violations: ['offer-amount-missing'] });
    const { result } = setup({ brokered: true, validation });
    act(() => result.current.chrome.locateIssue?.('offer-amount-missing')?.());
    expect(result.current.isVisible('offers')).toBe(true);
    act(() => result.current.chrome.locateIssue?.('mandate-client-unset')?.());
    expect(result.current.isVisible('mandate')).toBe(true);
    act(() => result.current.chrome.locateIssue?.('media.0.url')?.());
    expect(result.current.isVisible('photos')).toBe(true);
  });

  it('Κ3 — έλλειψη χωρίς θέση στη φόρμα (π.χ. «συνδέσου») ⇒ κανένας σύνδεσμος, μένει κείμενο', () => {
    const { result } = setup({ validation: incomplete({ blockers: ['identity-anonymous'] }) });
    expect(result.current.chrome.locateIssue?.('identity-anonymous')).toBeNull();
  });

  it('🔴 Κ4 — η έλλειψη με ΠΕΔΙΟ το εστιάζει, ακόμη κι αν ζούσε σε κρυμμένο βήμα', async () => {
    const { result } = setup({ validation: incomplete({ violations: ['area-not-positive'] }) });
    const host = document.createElement('div');
    host.innerHTML = '<div data-offer-form-target="areaSqm" class="contents"><input aria-label="area" /></div>';
    document.body.append(host);
    result.current.fieldsRef.current = host;

    act(() => result.current.chrome.locateIssue?.('area-not-positive')?.());

    await waitFor(() => expect(document.activeElement).toBe(host.querySelector('input')));
    host.remove();
  });

  it('Κ5 — ⚠ μόνο στα βήματα που ο άνθρωπος ΑΦΗΣΕ με ελλείψεις· ✓ όσα άφησε καθαρά', () => {
    const { result } = setup({ validation: incomplete({ violations: ['title-missing'] }) });
    act(() => result.current.chrome.onNext());
    act(() => result.current.chrome.onNext());
    render(<>{result.current.chrome.rail}</>);
    expect(screen.getByText(`${K}.status.attention`)).toBeTruthy();
    expect(screen.getByText(`${K}.status.done`)).toBeTruthy();
  });

  it('🔴 Κ6 — ο Έλεγχος λέει ό,τι ΘΑ δει ο κόσμος: σύνοψη ανά βήμα (ίδια με τη σελίδα αγγελίας) + η εντολή', () => {
    const preview = validOwnerProperty();
    const { result } = setup({ brokered: true, preview, mandateSummary: 'Γιάννης · Απλή εντολή · έως 03/08/2027' });
    render(<>{result.current.review}</>);
    expect(screen.getByText('Γιάννης · Απλή εντολή · έως 03/08/2027')).toBeTruthy();
    expect(screen.getByText('Εγνατίας 147, Θεσσαλονίκη')).toBeTruthy();
    expect(screen.getAllByText(`${K}.reviewReady`)).toHaveLength(6);
  });

  it('🔴 Κ8 — το βήμα ΠΕΑ υπάρχει ΜΟΝΟ όπου ο νόμος το ζητά (ADR-777 §8.94.11): οικόπεδο ⇒ κανένα βήμα', () => {
    const dwelling = setup().result.current;
    expect(dwelling.chrome.heading).toBe(`${K}.heading|1,6,property-market:offer.sections.basics.title`);
    const land = setup({ sectionSubject: { type: 'land', offerKinds: ['sell'] } }).result.current;
    expect(land.chrome.heading).toBe(`${K}.heading|1,5,property-market:offer.sections.basics.title`);
    expect(land.isVisible('energy')).toBe(false);
  });

  it('Κ7 — προσχέδιο που δεν διαβάζεται ⇒ ο Έλεγχος δείχνει μόνο την κατάσταση, ποτέ σπασμένη σύνοψη', () => {
    const { result } = setup({ validation: incomplete({ malformed: ['areaSqm'] }) });
    render(<>{result.current.review}</>);
    expect(screen.getAllByText(`${K}.reviewAttention`)).toHaveLength(1);
    expect(screen.queryByText(/offer\.card/)).toBeNull();
  });
});
