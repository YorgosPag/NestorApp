/**
 * @fileoverview **Η συλλογή των μικρογραφιών: πλοήγηση στα διπλανά, ανά ομάδα, με τη σειρά της οθόνης** (ADR-866 §2.14).
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Σ1: η σειρά παίρνεται από τη δήλωση αντί για το DOM (το «επόμενο» διαφωνεί με ό,τι βλέπει ο άνθρωπος).
 * - Σ2: το βήμα δεν αλλάζει το αρχείο του θεατή (τίτλος/μετρητής μένουν).
 * - Σ3: οι ομάδες ανακατεύονται (μια κάτοψη μέσα στις φωτογραφίες).
 * - Σ4: στο κλείσιμο η εστίαση γυρίζει στη μικρογραφία που ΑΝΟΙΞΕ, όχι σε αυτή που φαινόταν τελευταία.
 * - Σ5: εκτός συλλογής η μικρογραφία παύει να ανοίγει.
 */

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ListingMediaGallery, galleryOrderOf, type ListingMediaGalleryEntry } from '../ListingMediaGallery';
import { ListingMediaThumbnail, type ListingMediaThumbnailKind } from '../ListingMediaThumbnail';
import type { ListingMediaSubject } from '../listing-media-subject';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && 'index' in params ? `${key}:${String(params.index)}/${String(params.total)}` : key,
  }),
}));

jest.mock('@/components/shared/files/FileThumbnail', () => ({
  FileThumbnail: function FileThumbnailStub() { return null; },
}));

/** Τα δύο όρια `next/dynamic` του θεατή: ο renderer ⇒ στέλεχος· τα κουμπιά ⇒ τα ΑΛΗΘΙΝΑ (ελέγχονται). */
jest.mock('next/dynamic', () => () =>
  function DynamicBoundary(props: Record<string, unknown>) {
    if ('onStep' in props) {
      const { LightboxStepControls } = jest.requireActual('@/components/shared/media/LightboxStepControls');
      return <LightboxStepControls {...props} />;
    }
    return <p data-testid="preview">{String(props.displayName)}</p>;
  });

const NEXT = 'listing-detail:media.capture.next';
const PREVIOUS = 'listing-detail:media.capture.previous';
const OPEN = 'property-market:offer.media.thumbnail.open';

const subjectOf = (name: string): ListingMediaSubject => ({ storagePath: `p/${name}.jpg`, ext: 'jpg', contentType: 'image/jpeg' });

interface Row { readonly name: string; readonly kind: ListingMediaThumbnailKind }

function List({ rows }: { readonly rows: readonly Row[] }) {
  return (
    <ul>
      {rows.map(({ name, kind }) => (
        <li key={name}>
          <ListingMediaThumbnail subject={subjectOf(name)} displayName={name} kind={kind} focalPoint={null} record={null} />
        </li>
      ))}
    </ul>
  );
}

const ROWS: Row[] = [
  { name: 'plan-a', kind: 'drawing' },
  { name: 'photo-1', kind: 'photo' },
  { name: 'photo-2', kind: 'photo' },
  { name: 'plan-b', kind: 'drawing' },
  { name: 'photo-3', kind: 'photo' },
];

const openButtons = () => screen.getAllByRole('button', { name: OPEN });
const counter = () => document.querySelector('output')?.textContent;
const shown = () => screen.getByTestId('preview').textContent;

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  } as unknown as typeof ResizeObserver;
});

describe('galleryOrderOf — η σειρά της ΟΘΟΝΗΣ', () => {
  it('🔴 Σ1 ταξινομεί κατά θέση στο DOM, όχι κατά σειρά δήλωσης', () => {
    const host = document.createElement('ul');
    const [first, second] = [document.createElement('button'), document.createElement('button')];
    host.append(first, second);
    const entry = (element: HTMLElement): ListingMediaGalleryEntry =>
      ({ group: 'photo', subject: subjectOf('x'), displayName: 'x', record: null, element });
    // Δηλωμένο ΠΡΩΤΟ το δεύτερο στην οθόνη.
    const entries = new Map([['b', entry(second)], ['a', entry(first)], ['d', { ...entry(first), group: 'drawing' as const }]]);

    expect(galleryOrderOf(entries, 'photo')).toEqual(['a', 'b']);
  });
});

describe('ListingMediaGallery — καρουζέλ', () => {
  it('🔴 Σ2+Σ3 βήμα μέσα στις φωτογραφίες μόνο, με μετρητή και στάση στο άκρο', () => {
    render(<ListingMediaGallery><List rows={ROWS} /></ListingMediaGallery>);

    fireEvent.click(openButtons()[2]); // photo-2
    expect(shown()).toBe('photo-2');
    expect(counter()).toBe('listing-detail:media.capture.counter:2/3');

    fireEvent.click(screen.getByRole('button', { name: NEXT }));
    expect(shown()).toBe('photo-3');
    expect(counter()).toBe('listing-detail:media.capture.counter:3/3');
    expect(screen.getByRole('button', { name: NEXT }).getAttribute('aria-disabled')).toBe('true');

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowRight' });
    expect(shown()).toBe('photo-3');

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' });
    expect(shown()).toBe('photo-1');
  });

  it('🔴 Σ3 οι κατόψεις έχουν δική τους πλοήγηση', () => {
    render(<ListingMediaGallery><List rows={ROWS} /></ListingMediaGallery>);

    fireEvent.click(openButtons()[0]); // plan-a
    expect(counter()).toBe('listing-detail:media.capture.counter:1/2');
    fireEvent.click(screen.getByRole('button', { name: NEXT }));
    expect(shown()).toBe('plan-b');
    expect(screen.getByRole('button', { name: PREVIOUS }).getAttribute('aria-disabled')).toBeNull();
  });

  it('🔴 Σ4 στο κλείσιμο η εστίαση πάει στη μικρογραφία του ΤΕΛΕΥΤΑΙΟΥ αρχείου', async () => {
    render(<ListingMediaGallery><List rows={ROWS} /></ListingMediaGallery>);
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;

    openButtons()[1].focus();
    fireEvent.click(openButtons()[1]); // photo-1
    fireEvent.click(screen.getByRole('button', { name: NEXT })); // photo-2
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(openButtons()[2]));
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('🔴 Σ5 εκτός συλλογής: ένα αρχείο, χωρίς πλοήγηση', () => {
    render(<List rows={ROWS} />);

    fireEvent.click(openButtons()[2]);
    expect(shown()).toBe('photo-2');
    expect(screen.queryByRole('button', { name: NEXT })).toBeNull();
  });
});
