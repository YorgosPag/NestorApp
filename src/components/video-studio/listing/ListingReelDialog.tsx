'use client';

/**
 * @fileoverview **Το στούντιο «Reel αγγελίας»** πάνω από τη σελίδα της αγγελίας (ADR-956 Δ54 · Δ55 · Δ58(1) ·
 *   ADR-961 Φ2): πρώτα ο κριτής («τι λείπει;»), μετά ο ΙΔΙΟΣ επεξεργαστής της μηχανής.
 * @module components/video-studio/listing/ListingReelDialog
 *
 * 🔑 **Το ΙΔΙΟ κέλυφος με το Reel εταιρείας** (`ReelStudioOverlay`): επιφάνεια πλήρους παραθύρου, πλαίσιο «όχι έτοιμο»,
 *    `VideoEditorWorkspace`. Διαφέρουν μόνο ο κριτής και ο προσαρμογέας.
 * 🔑 **Η αγγελία από το σύνορο ανάγνωσης** (`usePublicListing` → `public-listing-from-document`, CHECK 3.74): ό,τι δεν
 *    είναι δημοσιευμένο δεν υπάρχει εδώ.
 * 🔑 **Γραφείο** (Δ55): κάρτα κλεισίματος από την επαφή του χώρου (`useContactById`) + λογότυπο του χώρου· χωρίς επαφή
 *    χώρου ⇒ ο λόγος, ποτέ κάρτα χωρίς όνομα. **Ιδιώτης**: καμία ανάγνωση εταιρείας — μόνο QR.
 * 🔑 **Πρώτη καρτέλα = επιλογές**: σχήμα (ADR-957 §3.24), ο παρουσιαστής (ADR-956 Δ42β Β5, μόνο όταν προσφέρεται), οι φωτογραφίες του βίντεο (ADR-956 Δ59: ποιες, με ποια σειρά)
 *    και, όταν υπάρχουν, οι συμβουλές του κριτή. Ο επεξεργαστής παίρνει τις σταθερές πηγές της συνεδρίας, ώστε τα edits
 *    να ακολουθούν τη φωτογραφία τους όταν αλλάζει η σειρά (ADR-957 Δ3).
 * 🔒 Δεν γράφει τίποτα· το κουμπί φαίνεται μόνο σε όποιον διαχειρίζεται την αγγελία (`canCreateListingReel`).
 */

import { SlidersHorizontal } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import type { VideoEditorTab } from '@/components/video-composer/editor/VideoEditorInspector';
import type { VideoEditorExit } from '@/components/video-composer/editor/VideoEditorTopBar';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { companyClosingCard } from '@/features/video-studio/company/company-video-timeline';
import { useListingReel, type ListingReelAgency, type ListingReelState } from '@/features/video-studio/listing/useListingReel';
import { reelAspectFileSuffix } from '@/features/video-studio/reel-kit/reel-aspect';
import type { ListingVideoAdvice } from '@/features/video-studio/listing/listing-video-readiness';
import { useContactById } from '@/hooks/useContactById';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { brandLogoPublicPath } from '@/lib/company/brand-logo-public-url';
import { usePublicListing } from '@/services/realtime/hooks/usePublicListings';
import { isCompanyContact } from '@/types/contacts/contracts';
import type { PublicListing } from '@/types/public-listing';
import { ReelAspectChoice } from '../ReelAspectChoice';
import { ReelMascotChoice } from '../ReelMascotChoice';
import { ReelAssetsGate, ReelEditor, ReelFrame, ReelStudioOverlay } from '../ReelStudioOverlay';
import type { ListingReelDialogProps } from './listing-reel-surface-props';
import { ListingReelAdvice, ListingReelGaps, ListingReelNoAgencyCard } from './ListingReelGaps';
import { ListingReelPhotoOrder } from './ListingReelPhotoOrder';

const K = 'listingReel';
const OPTIONS_TAB_ID = 'reel-options';
const NO_ADVICE: readonly ListingVideoAdvice[] = [];

export function ListingReelDialog({ open, onOpenChange, listingId, custody }: ListingReelDialogProps) {
  return (
    <ReelStudioOverlay prefix={K} open={open} onOpenChange={onOpenChange}>
      {(exit) => <ListingReelSurface exit={exit} listingId={listingId} custody={custody} />}
    </ReelStudioOverlay>
  );
}

type SurfaceProps = Omit<ListingReelDialogProps, 'open' | 'onOpenChange'> & { readonly exit: VideoEditorExit };

/** Γραφείο: όνομα · τηλέφωνο · ιστοσελίδα από την επαφή του χώρου, λογότυπο του χώρου. `undefined` = καμία επαφή χώρου. */
function useAgencyCard(enabled: boolean): ListingReelAgency | null | undefined {
  const identity = useWorkspaceIdentity();
  const contact = useContactById(enabled ? identity?.selfContact?.contactId ?? null : null);
  return useMemo(() => {
    if (!enabled || identity === null) return null;
    if (identity.selfContact === null) return undefined;
    if (contact === null || !isCompanyContact(contact)) return null;
    const logoUrl = identity.brandLogo !== null ? brandLogoPublicPath(identity.brandLogo.fileId) : null;
    return { card: companyClosingCard(contact), logoUrl };
  }, [enabled, identity, contact]);
}

function ListingReelSurface({ exit, listingId, custody }: SurfaceProps) {
  const lookup = usePublicListing(listingId);
  const agency = useAgencyCard(custody === 'company');
  const frame = (children: ReactNode) => <ReelFrame prefix={K} exit={exit}>{children}</ReelFrame>;
  if (lookup.state === 'loading') return frame(<ReelPending />);
  if (custody === 'company' && agency === undefined) return frame(<ListingReelNoAgencyCard />);
  const listing = lookup.state === 'found' ? lookup.listing : null;
  return <ListingReelStudio exit={exit} listingId={listingId} custody={custody} listing={listing} agency={agency ?? null} />;
}

interface StudioProps extends SurfaceProps {
  readonly listing: PublicListing | null;
  readonly agency: ListingReelAgency | null;
}

function ListingReelStudio({ exit, listingId, custody, listing, agency }: StudioProps) {
  const reel = useListingReel({ listingId, listing, custody, agency });
  const { build, aspect } = reel;
  const leadingTabs = useOptionsTabs(build.kind === 'built' ? build.readiness.advice : NO_ADVICE, reel);
  const frame = (children: ReactNode) => <ReelFrame prefix={K} exit={exit}>{children}</ReelFrame>;
  if (build.kind === 'incomplete') {
    return frame(
      <ListingReelGaps gaps={build.gaps} photoCount={build.photoCount} duplicateCount={build.duplicateCount}
        listingId={listingId} custody={custody} onLeave={exit.kind === 'close' ? exit.onClose : undefined} />,
    );
  }
  if (build.kind === 'pending') return frame(<ReelPending />);
  return (
    <ReelAssetsGate prefix={K} exit={exit} assets={reel.assets}>
      {(assets) => (
        <ReelEditor prefix={K} timeline={build.timeline} assets={assets}
          fileBase={`listing-reel-${listingId}${reelAspectFileSuffix(aspect)}`}
          exit={exit} leadingTabs={leadingTabs} sessionSources={reel.sources} />
      )}
    </ReelAssetsGate>
  );
}

function ReelPending() {
  const { t } = useTranslation('video-studio');
  return <p role="status" className="m-0 text-muted-foreground">{t(`${K}.loading`)}</p>;
}

type OptionsState = Pick<
  ListingReelState,
  'aspect' | 'setAspect' | 'photos' | 'photoSelection' | 'setPhotoSelection' | 'mascot' | 'setMascot' | 'mascotOffered'
>;

/** Η πρώτη καρτέλα του πάνελ: το σχήμα + ο παρουσιαστής (όταν προσφέρεται) + οι φωτογραφίες + η συμβουλή του κριτή. */
function useOptionsTabs(advice: readonly ListingVideoAdvice[], state: OptionsState): readonly VideoEditorTab[] {
  const { t } = useTranslation('video-studio');
  const { aspect, setAspect: onAspect, photos, photoSelection, setPhotoSelection, mascot, setMascot, mascotOffered } = state;
  return useMemo<readonly VideoEditorTab[]>(() => [{
    id: OPTIONS_TAB_ID,
    label: t(`${K}.options`),
    icon: SlidersHorizontal,
    content: (
      <section className="flex flex-col gap-4 p-4">
        <ReelAspectChoice value={aspect} onChange={onAspect} />
        {mascotOffered && <ReelMascotChoice value={mascot} onChange={setMascot} />}
        <ListingReelPhotoOrder photos={photos} selection={photoSelection} onChange={setPhotoSelection} />
        {advice.length > 0 && (
          <section aria-label={t(`${K}.advice.legend`)} className="flex flex-col gap-2">
            <h3 className="m-0 text-sm font-medium">{t(`${K}.advice.legend`)}</h3>
            <ListingReelAdvice advice={advice} />
          </section>
        )}
      </section>
    ),
  }], [t, advice, aspect, onAspect, photos, photoSelection, setPhotoSelection, mascot, setMascot, mascotOffered]);
}
