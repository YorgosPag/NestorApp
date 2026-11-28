/**
 * @fileoverview Ο βαθύς σύνδεσμος της φόρμας αγγελίας: μητρώο → διεύθυνση → άνοιγμα → εστίαση (ADR-842 §7.7.7).
 */

import React from 'react';
import { act, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { FIELD_KEYS } from '@/constants/field-completion-weights';
import {
  OWNER_UNANSWERABLE_COMPLETION_FIELDS,
  ownerCompletionEntryFor,
} from '@/lib/owner-property/owner-completion-subject';
import {
  OFFER_EDIT_PARAM,
  OFFER_FORM_TARGETS,
  offerEditHref,
  parseOfferFormTarget,
  type OfferFormTarget,
} from '@/lib/owner-property/owner-property-routes';

import { offerFormTargetProps } from '../offer-form-target-focus';
import { useOfferFormDeepLink } from '../use-offer-form-deep-link';

describe('το μητρώο προορισμών — μία γραμμή για εξαίρεση ΚΑΙ σύνδεσμο', () => {
  it('🔴 πεδίο χωρίς προορισμό ⇔ εξαιρείται από τον δείκτη', () => {
    for (const key of FIELD_KEYS) {
      expect(ownerCompletionEntryFor(key) === null).toBe(OWNER_UNANSWERABLE_COMPLETION_FIELDS.has(key));
    }
  });

  it('τα έξι πεδία με είσοδο, και πού οδηγεί το καθένα', () => {
    expect(FIELD_KEYS.filter((key) => ownerCompletionEntryFor(key) !== null).sort()).toEqual(
      ['areaGross', 'bedrooms', 'energyClass', 'floorplan', 'photos', 'type'],
    );
    expect(ownerCompletionEntryFor('photos')).toEqual({ kind: 'form', target: 'media' });
    expect(ownerCompletionEntryFor('floorplan')).toEqual({ kind: 'form', target: 'media' });
    expect(ownerCompletionEntryFor('areaGross')).toEqual({ kind: 'form', target: 'areaSqm' });
    expect(ownerCompletionEntryFor('energyClass')).toEqual({ kind: 'improve', section: 'energyCertificate' });
  });
});

describe('η διεύθυνση', () => {
  it('γράφει και διαβάζει το ίδιο σημείο, για ΚΑΘΕ στόχο', () => {
    for (const target of OFFER_FORM_TARGETS) {
      const query = String(offerEditHref('ownp_1', target)).split('?')[1] ?? '';
      expect(parseOfferFormTarget(new URLSearchParams(query).get(OFFER_EDIT_PARAM))).toBe(target);
    }
  });

  it('άγνωστη ή απούσα τιμή ⇒ null', () => {
    expect(parseOfferFormTarget(null)).toBeNull();
    expect(parseOfferFormTarget('κάτι-άλλο')).toBeNull();
    expect(parseOfferFormTarget('')).toBeNull();
  });
});

// ── Το άνοιγμα και η εστίαση, με αληθινό DOM ────────────────────────────────

function Page(): React.ReactElement {
  const [editing, setEditing] = React.useState(false);
  const { formRef, openFormAt } = useOfferFormDeepLink(() => setEditing(true));
  return (
    <>
      <button type="button" onClick={() => openFormAt('bedrooms')}>πρόταση</button>
      {editing && (
        <div ref={formRef} className="contents">
          <input aria-label="τίτλος" />
          <div {...offerFormTargetProps('bedrooms')}>
            <input aria-label="υπνοδωμάτια" />
          </div>
          <div {...offerFormTargetProps('media')}>
            <button type="button">ανέβασμα</button>
          </div>
        </div>
      )}
    </>
  );
}

/** Το `requestAnimationFrame` του jsdom τρέχει με χρονόμετρο — το προχωράμε ρητά. */
async function nextFrame(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

function setUrl(search: string): void {
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}`);
}

describe('useOfferFormDeepLink', () => {
  afterEach(() => setUrl(''));

  it('χωρίς αίτημα ⇒ η φόρμα μένει κλειστή', () => {
    render(<Page />);
    expect(screen.queryByLabelText('τίτλος')).toBeNull();
  });

  it('🔴 πρόταση της ίδιας σελίδας ⇒ ανοίγει η φόρμα ΚΑΙ εστιάζει στο πεδίο της (όχι στο πρώτο)', async () => {
    render(<Page />);
    act(() => screen.getByRole('button', { name: 'πρόταση' }).click());
    await nextFrame();
    expect(screen.getByLabelText('υπνοδωμάτια')).toHaveFocus();
  });

  it('🔴 διεύθυνση `?edit=media` ⇒ ανοίγει, εστιάζει στο ανέβασμα, και η παράμετρος ΚΑΤΑΝΑΛΩΝΕΤΑΙ', async () => {
    const target: OfferFormTarget = 'media';
    setUrl(`?${OFFER_EDIT_PARAM}=${target}&keep=1`);
    render(<Page />);
    await nextFrame();
    expect(screen.getByRole('button', { name: 'ανέβασμα' })).toHaveFocus();
    const params = new URLSearchParams(window.location.search);
    expect(params.has(OFFER_EDIT_PARAM)).toBe(false);
    // Τα ξένα κλειδιά της διεύθυνσης δεν χάνονται.
    expect(params.get('keep')).toBe('1');
  });

  it('άγνωστος στόχος στη διεύθυνση ⇒ η φόρμα ΔΕΝ ανοίγει, και η παράμετρος καθαρίζεται', async () => {
    setUrl(`?${OFFER_EDIT_PARAM}=κάτι-άλλο`);
    render(<Page />);
    await nextFrame();
    expect(screen.queryByLabelText('τίτλος')).toBeNull();
    expect(new URLSearchParams(window.location.search).has(OFFER_EDIT_PARAM)).toBe(false);
  });

  it('στόχος που δεν υπάρχει στη φόρμα ⇒ ανοίγει χωρίς να εστιάσει σε «κάτι κοντινό»', async () => {
    setUrl(`?${OFFER_EDIT_PARAM}=type`);
    render(<Page />);
    await nextFrame();
    expect(screen.getByLabelText('τίτλος')).toBeInTheDocument();
    expect(screen.getByLabelText('τίτλος')).not.toHaveFocus();
    expect(screen.getByLabelText('υπνοδωμάτια')).not.toHaveFocus();
  });
});
