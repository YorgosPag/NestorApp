'use client';

/**
 * @fileoverview **«Ο χώρος σας» μέσα στην κεφαλίδα μιας επαφής-εταιρείας** (ADR-951 §4.8, Β2): το σήμα δίπλα στον
 *   τίτλο όταν η επαφή ΕΙΝΑΙ ο χώρος, και η ρητή ενέργεια στη μπάρα ενεργειών όταν επιτρέπεται.
 * @module components/contacts/details/workspace-self/useWorkspaceSelfContactHeader
 *
 * 🔴 **Γιατί όχι δική του γραμμή** (μετρημένο ζωντανά 2026-11-29): η ταυτότητα του χώρου φτάνει **μετά** την πρώτη
 *    απόδοση, και μια γραμμή κάτω από την κεφαλίδα που εμφανίζεται τότε **σπρώχνει τις καρτέλες** (layout shift).
 *    Δεν ξέρουμε από πριν ποια εταιρεία είναι ο χώρος, άρα μια κρατημένη θέση θα κατέρρεε στις υπόλοιπες.
 *    Πρακτική Google web.dev (CLS) · Google Contacts («Εγώ» ως chip δίπλα στο όνομα) · Linear/Gmail (`titleAdornment`):
 *    ό,τι φτάνει αργά μπαίνει **σε υπάρχουσα γραμμή**, ποτέ σε νέα. Το σήμα → δίπλα στον τίτλο· η ενέργεια → στη
 *    μπάρα ενεργειών. Το μήνυμα αποτυχίας εμφανίζεται μόνο **μετά από κλικ** (μετατόπιση από ενέργεια του χρήστη).
 * 🔑 Τι φαίνεται το κρίνει η ταυτότητα από τον server (`canEdit` · δεσμός · λογότυπο)· ο browser δεν κρίνει ρόλους.
 *    Χωρίς ταυτότητα (φορτώνει / βλάβη) ⇒ τίποτα — ποτέ κουμπί που ο server θα αρνηθεί.
 */

import { Building2, ImageUp, Link2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { EntityHeaderAction } from '@/core/entity-headers';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { isContactWorkspaceSelf } from '@/lib/contacts/contact-identity-image';
import { isNonEmptyString } from '@/lib/type-guards';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import { isIndividualContact } from '@/types/contacts';
import {
  useWorkspaceSelfContactActions,
  type WorkspaceSelfAction,
  type WorkspaceSelfProblem,
} from './useWorkspaceSelfContactActions';

interface Offer {
  readonly isSelf: boolean;
  readonly action: WorkspaceSelfAction | null;
}

const NO_OFFER: Offer = { isSelf: false, action: null };

/** Ποια ενέργεια προσφέρεται — η μία κρίση, καθαρή. */
function offerOf(contact: Contact, identity: WorkspaceIdentityResponse | null): Offer {
  if (contact.type !== 'company' || identity === null) return NO_OFFER;
  const isSelf = isContactWorkspaceSelf(contact, identity);
  if (!identity.canEdit) return { isSelf, action: null };
  if (!isSelf) return { isSelf, action: identity.selfContact === null ? 'mark' : null };
  const ownImage = isIndividualContact(contact) ? undefined : contact.logoURL;
  return { isSelf, action: identity.brandLogo === null && isNonEmptyString(ownImage?.trim()) ? 'use-image' : null };
}

const LABEL: Readonly<Record<WorkspaceSelfAction, { readonly idle: string; readonly busy: string }>> = {
  mark: { idle: 'contacts-core:header.workspaceSelf.markAsWorkspace', busy: 'contacts-core:header.workspaceSelf.linking' },
  'use-image': {
    idle: 'contacts-core:header.workspaceSelf.useAsWorkspaceLogo',
    busy: 'contacts-core:header.workspaceSelf.applyingLogo',
  },
};

const ICON: Readonly<Record<WorkspaceSelfAction, EntityHeaderAction['icon']>> = { mark: Link2, 'use-image': ImageUp };

/** Το σήμα δίπλα στον τίτλο· η εξήγηση σε tooltip (όχι `title=`, CHECK 3.23). */
function WorkspaceSelfBadge() {
  const { t } = useTranslation('contacts-core');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="secondary" tabIndex={0}>
          <Building2 className="mr-1 h-3 w-3" aria-hidden />
          {t('header.workspaceSelf.badge')}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{t('header.workspaceSelf.badgeHint')}</TooltipContent>
    </Tooltip>
  );
}

export interface WorkspaceSelfContactHeader {
  /** Η επαφή ΕΙΝΑΙ η εταιρεία του χώρου (`selfContact`) — η ΜΙΑ κρίση· π.χ. το κουμπί Reel (ADR-956 Δ11 · Δ58). */
  readonly isSelf: boolean;
  /** Για το `titleAdornment` της κεφαλίδας — `null` όταν η επαφή δεν είναι ο χώρος. */
  readonly badge: ReactNode;
  /** Για τη μπάρα ενεργειών — `null` όταν δεν προσφέρεται. */
  readonly action: EntityHeaderAction | null;
  /** Η αποτυχία της τελευταίας ενέργειας (κλειδί i18n), για μήνυμα κάτω από την κεφαλίδα. */
  readonly problem: WorkspaceSelfProblem | null;
}

export function useWorkspaceSelfContactHeader(contact: Contact): WorkspaceSelfContactHeader {
  const { t } = useTranslation(['contacts-core', 'org-structure']);
  const identity = useWorkspaceIdentity();
  const { pending, problem, run } = useWorkspaceSelfContactActions(contact.id ?? '');
  const { isSelf, action } = offerOf(contact, identity);

  return {
    isSelf,
    badge: isSelf ? <WorkspaceSelfBadge /> : null,
    action: action === null ? null : {
      label: t(LABEL[action].idle),
      icon: ICON[action],
      emphasis: 'secondary',
      onClick: () => { void run(action); },
      disabled: pending !== null,
      pending: pending === action,
      pendingLabel: t(LABEL[action].busy),
    },
    problem,
  };
}
