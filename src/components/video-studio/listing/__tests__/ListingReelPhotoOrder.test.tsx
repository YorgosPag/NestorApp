/**
 * ADR-956 Δ59 — Τ5: ο επιλογέας φωτογραφιών του Reel αγγελίας. Αληθινό `SortableList` (μόνο τα props του καταγράφονται,
 * ώστε η μετακίνηση να δοκιμάζεται χωρίς διάταξη jsdom) + αληθινός διακόπτης Radix + axe.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';

import type { SortableList as SortableListType } from '@/components/ui/sortable/SortableList';
import {
  EMPTY_LISTING_REEL_PHOTO_SELECTION,
  type ListingReelPhotoSelection,
} from '@/features/video-studio/listing/listing-video-readiness';
import { expectNoA11yViolations } from '@/test-utils/a11y';
import type { ListingImage } from '@/types/public-listing';

import { ListingReelPhotoOrder } from '../ListingReelPhotoOrder';

/** Κλειδί + παράμετροι, ώστε κάθε ετικέτα να είναι μοναδική και ελέγξιμη. */
jest.mock('@/i18n/hooks/useTranslation', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}|${JSON.stringify(params)}` : key);
  return { useTranslation: () => ({ t, i18n: { language: 'el' } }) };
});

type ListProps = ComponentProps<typeof SortableListType<unknown>>;
const captured: { props: ListProps | null } = { props: null };

jest.mock('@/components/ui/sortable/SortableList', () => {
  const actual = jest.requireActual<typeof import('@/components/ui/sortable/SortableList')>('@/components/ui/sortable/SortableList');
  return {
    ...actual,
    SortableList: (props: ListProps) => {
      captured.props = props;
      return actual.SortableList(props);
    },
  };
});

const image = (n: number): ListingImage =>
  ({ url: `https://cdn.example/photo_${n}.jpg`, width: 1600, height: 1200, sources: [] }) as unknown as ListingImage;
const url = (n: number) => image(n).url;
const PHOTOS = [image(0), image(1), image(2), image(3)];

function setup(selection: ListingReelPhotoSelection = EMPTY_LISTING_REEL_PHOTO_SELECTION) {
  const onChange = jest.fn<void, [ListingReelPhotoSelection]>();
  render(<ListingReelPhotoOrder photos={PHOTOS} selection={selection} onChange={onChange} />);
  return onChange;
}

const switches = () => screen.getAllByRole('switch');
const itemLabel = (n: number) => `listingReel.photos.item|${JSON.stringify({ number: n })}`;

describe('ListingReelPhotoOrder (ADR-956 Δ59 · Τ5)', () => {
  beforeEach(() => { captured.props = null; });

  it('όλες οι φωτογραφίες, με τη σειρά του Reel· η πρώτη επιλεγμένη = εξώφυλλο βίντεο', () => {
    setup({ order: [url(2)], excluded: [url(2)] });
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent ?? '');
    expect(rows.map((text) => text.includes(itemLabel(3)))).toEqual([true, false, false, false]);
    expect(rows[0]).not.toContain('listingReel.photos.cover');
    expect(rows[1]).toContain(itemLabel(1));
    expect(rows[1]).toContain('listingReel.photos.cover');
  });

  it('διακόπτης: βγάζει τη φωτογραφία από το βίντεο, χωρίς να αγγίξει τη σειρά', () => {
    const onChange = setup({ order: [url(3)], excluded: [] });
    fireEvent.click(switches()[1]);
    expect(onChange).toHaveBeenCalledWith({ order: [url(3)], excluded: [url(0)] });
  });

  it('φράχτης: στις 3 επιλεγμένες οι διακόπτες τους κλειδώνουν· η εξαιρεμένη ξαναμπαίνει', () => {
    const onChange = setup({ order: [], excluded: [url(1)] });
    const [first, second, third, fourth] = switches();
    expect(first).toBeDisabled();
    expect(second).toBeEnabled();
    expect(third).toBeDisabled();
    expect(fourth).toBeDisabled();
    fireEvent.click(second);
    expect(onChange).toHaveBeenCalledWith({ order: [], excluded: [] });
    expect(screen.getByText(/listingReel\.photos\.minimum/)).toBeInTheDocument();
  });

  it('μετακίνηση (ποντίκι ή πληκτρολόγιο, ίδιο `onMove`): νέα σειρά από ΟΛΕΣ, οι εξαιρέσεις μένουν', () => {
    const onChange = setup({ order: [], excluded: [url(1)] });
    captured.props?.onMove({ id: url(3), beforeId: null, afterId: url(0) });
    expect(onChange).toHaveBeenCalledWith({ order: [url(3), url(0), url(1), url(2)], excluded: [url(1)] });
  });

  it('κανένα εύρημα axe (λαβές, διακόπτες με ετικέτα, μικρογραφίες διακοσμητικές)', async () => {
    setup({ order: [], excluded: [url(1)] });
    await expectNoA11yViolations(document.body);
  });
});
