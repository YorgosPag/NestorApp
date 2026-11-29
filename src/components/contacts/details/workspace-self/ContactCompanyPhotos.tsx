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
 */

import { BrandLogoPaper } from '@/components/settings/company/brand/BrandLogoPaper';
import { UnifiedPhotoManager } from '@/components/ui/UnifiedPhotoManager';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { isWorkspaceSelfContactId, workspaceBrandLogoUrl } from '@/lib/contacts/contact-identity-image';
import { getCompanySettingsUrl } from '@/lib/navigation/company-settings-urls';
import { Link } from '@/lib/workspace/navigation';

type PhotoManagerProps = Omit<React.ComponentProps<typeof UnifiedPhotoManager>, 'contactType' | 'logoSlot'>;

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

export function ContactCompanyPhotos(props: PhotoManagerProps) {
  const identity = useWorkspaceIdentity();
  const isSelf = isWorkspaceSelfContactId(props.formData.id, identity);
  const logoSlot = isSelf ? <WorkspaceLogoPanel logoUrl={workspaceBrandLogoUrl(identity)} /> : undefined;
  return <UnifiedPhotoManager contactType="company" logoSlot={logoSlot} {...props} />;
}
