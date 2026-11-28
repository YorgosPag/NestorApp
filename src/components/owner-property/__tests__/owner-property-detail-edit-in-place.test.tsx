/**
 * @fileoverview 🔴 **Η ΣΕΛΙΔΑ ΤΟΥ ΑΚΙΝΗΤΟΥ ΚΛΕΙΝΕΙ ΤΗΝ ΕΠΕΞΕΡΓΑΣΙΑ ΠΟΥ ΑΝΟΙΞΕ.**
 * @related ADR-777 §8.60.21.7 · components/owner-property/OwnerPropertyDetailContent.tsx ·
 *   components/owner-property/__tests__/form-destination-by-workspace.test.tsx (ομάδα Ε)
 *
 * Μετρημένο ζωντανά 2026-09-22 (emulator, `ext.owner`): «Επεξεργασία» → «Αποθήκευση» ⇒ `PATCH 200`,
 * η εγγραφή και το ίχνος ελέγχου γράφτηκαν — και η φόρμα έμενε **για πάντα** «Αποθηκεύεται…».
 *
 * Η ομάδα Ε του `form-destination-by-workspace` αποδεικνύει ότι η φόρμα **καλεί** το `onClose`.
 * Αυτή η άγκυρα αποδεικνύει το άλλο μισό: ότι η σελίδα **της το δίνει** και ότι το κλείσιμο
 * ξαναδείχνει την αγγελία. Η φόρμα αντικαθίσταται από στέλεχος — εδώ ρωτάμε **μόνο** για τη
 * σύνδεση, όχι για ό,τι ήδη ελέγχει η ομάδα Ε.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { validOwnerProperty } from '@/lib/owner-property/__tests__/owner-property-fixtures';
import { installLeavePrompt, markUnsavedEdits, resetLeaveGuardForTests } from '@/lib/unsaved-edits/leave-guard';
import { mockViewport } from '@/test-utils/viewport';

jest.mock('@/lib/workspace/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn(), forward: jest.fn(), refresh: jest.fn() }),
  Link: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/auth/hooks/useAuth', () => ({
  useAuth: () => ({ user: { uid: 'user_maria', email: 'maria@example.gr' } }),
}));

jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest
    .requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock')
    .keyEchoTranslation();
  return { useTranslation: () => stable };
});

jest.mock('@/services/realtime/hooks/useMyOwnerProperties', () => {
  const found = {
    state: 'found',
    property: jest
      .requireActual<typeof import('@/lib/owner-property/__tests__/owner-property-fixtures')>(
        '@/lib/owner-property/__tests__/owner-property-fixtures',
      )
      .validOwnerProperty(),
  };
  return { useMyOwnerProperty: () => found };
});

jest.mock('@/hooks/demand/usePlaceInterest', () => ({ usePlaceInterest: () => ({ kind: 'idle' }) }));
// ADR-842 §7.7 — η σελίδα διαβάζει τη δημοσιευμένη αγγελία για τα μέσα του δείκτη· εδώ δεν είναι το ερώτημα.
jest.mock('@/services/realtime/hooks/usePublicListings', () => ({ usePublicListing: () => ({ state: 'absent' }) }));
jest.mock('@/hooks/owner-property/useOwnerPortfolioStats', () => ({
  useOwnerPortfolioStats: () => ({ state: 'loading' }),
  listingStatsStateOf: () => ({ state: 'loading' }),
}));

/** Τα παιδιά-πάνελ δεν είναι το ερώτημα — απομονώνονται. */
jest.mock('@/components/demand/PlaceInterestPanel', () => ({ PlaceInterestPanel: () => null }));
jest.mock('@/components/owner-property/OwnerListingCompletion', () => ({ OwnerListingCompletion: () => null }));
jest.mock('@/components/owner-property/OwnerMandatePanel', () => ({ OwnerMandatePanel: () => null }));
jest.mock('@/components/owner-property/OwnerPropertyCard', () => ({ OwnerPropertyCard: () => null }));
jest.mock('@/components/owner-property/OwnerPropertyHistory', () => ({ OwnerPropertyHistory: () => null }));
jest.mock('@/components/owner-property/OwnerPropertyStatsPanel', () => ({ OwnerPropertyStatsPanel: () => null }));
jest.mock('@/components/owner-property/PrivateMarketingOwnerSection', () => ({ PrivateMarketingOwnerSection: () => null }));
// 📋 ADR-915 §37 (Β2) — η ενότητα μόνιμων υποχρεώσεων έχει δικές της άγκυρες (`property-upkeep-section.test.tsx`)·
//    εδώ κρίνεται μόνο ότι η σελίδα του ιδιώτη τη δείχνει για ΤΟ δικό του ακίνητο.
const upkeepProps = jest.fn();
jest.mock('@/components/document-registry/PropertyUpkeepSection', () => ({
  PropertyUpkeepSection: (props: Record<string, unknown>) => {
    upkeepProps(props);
    return null;
  },
}));

/** Στέλεχος επεξεργαστή ενότητας (ADR-946 §3.4): λέει ποια ενότητα του ζητήθηκε — η φόρμα έχει δικές της άγκυρες. */
jest.mock('@/components/owner-property/OwnerListingSectionEditor', () => ({
  OwnerListingSectionEditor: ({ sectionId }: { sectionId: string }) => <p>{`editor-stub:${sectionId}`}</p>,
}));

// 🧭 ADR-946 — η σελίδα είναι list-detail: ενέργειες στο πλαϊνό (`RecordActionLead` ⇒ ρωτά το πλάτος). Φαρδιά οθόνη ⇒
//    όλα επιτόπου. Η ενότητα ζει στη διεύθυνση ⇒ κάθε test ξεκινά από καθαρό URL.
beforeEach(() => {
  mockViewport(false);
  window.history.replaceState(null, '', '/');
});

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { OwnerPropertyDetailContent } =
  require('@/components/owner-property/OwnerPropertyDetailContent') as typeof import('@/components/owner-property/OwnerPropertyDetailContent');

const EDIT = 'property-market:offer.detail.edit';
const S = 'property-market:offer.sections';

afterEach(() => resetLeaveGuardForTests());

/** Το στοιχείο της λίστας ενοτήτων με αυτή την ετικέτα (το κουμπί περιέχει και τη σύνοψη). */
function sectionButton(titleKey: string): Element {
  const button = screen.getByText(titleKey).closest('button');
  if (button === null) throw new Error(`no section button for ${titleKey}`);
  return button;
}

describe('🔴 Σ — ADR-946 §3.4: οι ενότητες της αγγελίας ΕΙΝΑΙ ο επεξεργαστής', () => {
  it('Σ0 — καμία «λειτουργία επεξεργασίας»: χωρίς κουμπί «Επεξεργασία», με τις τέσσερις ενότητες της αγγελίας', () => {
    render(<OwnerPropertyDetailContent ownerPropertyId={validOwnerProperty().id} />);

    expect(screen.queryByRole('button', { name: EDIT })).toBeNull();
    for (const id of ['photos', 'basics', 'offers', 'place']) expect(screen.getByText(`${S}.${id}.title`)).toBeInTheDocument();
    expect(screen.getByText(`${S}.groups.listing`)).toBeInTheDocument();
    expect(screen.getByText(`${S}.groups.manage`)).toBeInTheDocument();
  });

  it('🔴 Σ1 — επιλογή ενότητας αγγελίας ⇒ ο επεξεργαστής ΑΥΤΗΣ της ενότητας, στη θέση της', async () => {
    render(<OwnerPropertyDetailContent ownerPropertyId={validOwnerProperty().id} />);
    fireEvent.click(sectionButton(`${S}.offers.title`));

    await waitFor(() => expect(screen.getByText('editor-stub:offers')).toBeInTheDocument());
  });

  it('🔴 Σ2 — αλλαγές που δεν αποθηκεύτηκαν ⇒ η αλλαγή ενότητας ΡΩΤΑ, και «μένω» κρατά την ενότητα', async () => {
    window.history.replaceState(null, '', '/?section=offers');
    const prompt = jest.fn().mockResolvedValue('stay');
    installLeavePrompt(prompt);
    render(<OwnerPropertyDetailContent ownerPropertyId={validOwnerProperty().id} />);
    await waitFor(() => expect(screen.getByText('editor-stub:offers')).toBeInTheDocument());

    markUnsavedEdits('form-under-test');
    fireEvent.click(sectionButton(`${S}.place.title`));

    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    expect(screen.getByText('editor-stub:offers')).toBeInTheDocument();
    expect(screen.queryByText('editor-stub:place')).toBeNull();
  });

  it('§37 — «Μόνιμες υποχρεώσεις»: ο ιδιώτης χωρίς μεσίτη τις βλέπει για ΤΟ ακίνητο της σελίδας', async () => {
    // ADR-946 — ζουν στην ενότητα «Έγγραφα & υποχρεώσεις» ⇒ βαθύς σύνδεσμος σε αυτήν.
    window.history.replaceState(null, '', '/?section=documents');
    render(<OwnerPropertyDetailContent ownerPropertyId={validOwnerProperty().id} />);
    await waitFor(() => expect(upkeepProps).toHaveBeenCalled());
    expect(upkeepProps).toHaveBeenLastCalledWith({ propertyId: validOwnerProperty().id });
  });
});
