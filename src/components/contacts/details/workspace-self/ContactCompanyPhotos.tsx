'use client';

/**
 * @fileoverview **Οι εικόνες μιας επαφής-εταιρείας στη φόρμα** — με τη μία εξαίρεση της επαφής του χώρου
 *   (ADR-951 §4.8, Β2).
 * @module components/contacts/details/workspace-self/ContactCompanyPhotos
 *
 * 🔑 Η επαφή του χώρου **δείχνει** το λογότυπο του χώρου (όψη, όχι αντίγραφο) ⇒ η φόρμα της **δεν** ανεβάζει δεύτερο
 *    `logoURL`. Στη θέση του ανεβάσματος: το λογότυπο του χώρου στο ίδιο «χαρτί» με τις Ρυθμίσεις και σύνδεσμος εκεί,
 *    όπου ζει ο ΕΝΑΣ γραφέας (κανονικοποίηση · αμετάβλητο asset · ιστορικό). Η φωτογραφία εκπροσώπου μένει ως έχει.
 * 🔑 Κάθε άλλη επαφή: ακριβώς η σημερινή φόρμα.
 * 🔑 ADR-956 (α): κάτω από λογότυπο/εκπρόσωπο, η **συλλογή φωτογραφιών εταιρείας** (`CompanyPhotoGallery`) — για **κάθε**
 *    εταιρεία· ποτέ μέσα στις θέσεις λογοτύπου/εκπροσώπου.
 */

import { CompanyPhotoGallery } from '@/components/contacts/details/company/CompanyPhotoGallery';
import { BrandLogoPaper } from '@/components/settings/company/brand/BrandLogoPaper';
import type { ContactFormData } from '@/types/ContactFormTypes';
import { UnifiedPhotoManager } from '@/components/ui/UnifiedPhotoManager';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { isWorkspaceSelfContactId, workspaceBrandLogoUrl } from '@/lib/contacts/contact-identity-image';
import { getCompanySettingsUrl } from '@/lib/navigation/company-settings-urls';
import { Link } from '@/lib/workspace/navigation';

type PhotoManagerProps = Omit<React.ComponentProps<typeof UnifiedPhotoManager>, 'contactType' | 'logoSlot'> & {
  /** Ο setter της φόρμας — χωρίς αυτόν η συλλογή είναι μόνο προβολή. */
  readonly setFormData?: (data: ContactFormData) => void;
};

function WorkspaceLogoPanel({ logoUrl }: { readonly logoUrl: string | undefined }) {
  const { t } = useTranslation('contacts-core');
  return (
    <figure className="space-y-2">
      <BrandLogoPaper src={logoUrl ?? null} alt={t('header.workspaceSelf.badge')} />
      <figcaption className="text-xs text-muted-foreground">
        {t('header.workspaceSelf.logoManagedInSettings')}{' '}
        <Link href={getCompanySettingsUrl()} className="underline underline-offset-2">
          {t('header.workspaceSelf.openSettings')}
        </Link>
      </figcaption>
    </figure>
  );
}

export function ContactCompanyPhotos({ setFormData, ...props }: PhotoManagerProps) {
  const identity = useWorkspaceIdentity();
  const isSelf = isWorkspaceSelfContactId(props.formData.id, identity);
  const logoSlot = isSelf ? <WorkspaceLogoPanel logoUrl={workspaceBrandLogoUrl(identity)} /> : undefined;
  return (
    <>
      <UnifiedPhotoManager contactType="company" logoSlot={logoSlot} {...props} />
      <CompanyPhotoGallery formData={props.formData} setFormData={setFormData} disabled={props.disabled ?? false} />
    </>
  );
}
