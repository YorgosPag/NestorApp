/**
 * @fileoverview Άγκυρα της δίγραμμης γραμμής αρχείου (ADR-866 §2.13.3).
 *
 * Το jsdom **δεν έχει διάταξη**, άρα το «34px» δεν μετριέται εδώ (μετρήθηκε στον browser). Εδώ κλειδώνεται η **δομή**
 * που το αποκλείει: ο τίτλος ζει σε **άλλη** γραμμή από τις ενέργειες, και δηλώνει **βάση** (όχι `flex-1` = βάση 0,
 * η αιτία του περιστατικού).
 */

import React from 'react';
import { render, screen } from '@testing-library/react';

import { TooltipProvider } from '@/components/ui/tooltip';
import { OwnerPropertyFileRow } from '../OwnerPropertyFileRow';

function renderRow(): void {
  render(
    <TooltipProvider>
      <ul>
        <OwnerPropertyFileRow title="Φωτογραφία σαλονιού" thumbnail={<figure>thumb</figure>} meta={<span>meta</span>}>
          <button type="button">action</button>
        </OwnerPropertyFileRow>
      </ul>
    </TooltipProvider>,
  );
}

describe('OwnerPropertyFileRow — ο τίτλος δεν διαγωνίζεται με τις ενέργειες (ADR-866 §2.13.3)', () => {
  it('🔴 τίτλος + meta στην ΠΑΝΩ γραμμή, ενέργειες στην ΚΑΤΩ — ποτέ στην ίδια', () => {
    renderRow();
    const title = screen.getByText('Φωτογραφία σαλονιού');
    const header = title.closest('header');
    const footer = screen.getByRole('button', { name: 'action' }).closest('footer');

    expect(header).not.toBeNull();
    expect(footer).not.toBeNull();
    expect(header).toContainElement(screen.getByText('meta'));
    expect(header).not.toContainElement(screen.getByRole('button', { name: 'action' }));
    expect(footer).not.toContainElement(title);
  });

  it('🔴 ο τίτλος δηλώνει ΒΑΣΗ — το `flex-1` (βάση 0) είναι η αιτία του περιστατικού', () => {
    renderRow();
    const title = screen.getByText('Φωτογραφία σαλονιού');
    expect(title).toHaveClass('basis-48', 'grow', 'min-w-0', 'truncate');
    expect(title).not.toHaveClass('flex-1');
  });

  it('η μικρογραφία μένει έξω από το άρθρο — στήλη δίπλα και στις δύο γραμμές', () => {
    renderRow();
    const thumb = screen.getByText('thumb');
    expect(thumb.closest('article')).toBeNull();
    expect(thumb.closest('li')).not.toBeNull();
  });
});
