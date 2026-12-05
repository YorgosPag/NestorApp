'use client';

/**
 * @fileoverview **Οι εικόνες μιας επαφής-εταιρείας στη φόρμα** — με τη μία εξαίρεση της επαφής του χώρου
 *   (ADR-951 §4.8, Β2).
 * @module components/contacts/details/workspace-self/ContactCompanyPhotos
 *
 * 🔑 Η επαφή του χώρου **δείχνει** το λογότυπο του χώρου (όψη, όχι αντίγραφο) ⇒ η φόρμα της **δεν** ανεβάζει δεύτερο
 *    `logoURL`. Στη θέση του ανεβάσματος: το λογότυπο του χώρου στο ίδιο «χαρτί» με τις Ρυθμίσεις και σύνδεσμος εκεί,
 *    όπου ζει ο ΕΝΑΣ γραφέας (κανονικοποίηση · αμετάβλητο asset · ιστορικό). Η φωτογραφία εκπροσώπου μένει ως έχει.
 * 🔑 ADR-956 Φ3: ο σύνδεσμος προς τις Ρυθμίσεις μόνο για όποιον **μπορεί** να αλλάξει το λογότυπο — η σημαία είναι το
 *    `identity.canEdit` του server (ίδιο ταβάνι ρόλων)· ο browser δεν κρίνει ρόλους. Οι άλλοι διαβάζουν ότι το αλλάζει
 *    διαχειριστής του χώρου.
 * 🔑 Κάθε άλλη επαφή: ακριβώς η σημερινή φόρμα — και, ADR-956 Φ1, λογότυπο/εκπρόσωπος επιλέγονται **από την προβολή**
 *    (`useImmediateContactImage`) όταν υπάρχει δρόμος καταχώρισης.
 * 🔑 ADR-956 (α): κάτω από λογότυπο/εκπρόσωπο, η **συλλογή φωτογραφιών εταιρείας** (`CompanyPhotoGallery`) — για **κάθε**
 *    εταιρεία· ποτέ μέσα στις θέσεις λογοτύπου/εκπροσώπου. Φ2: και από την προβολή, μέσω `onStartEdit`.
 */

import { CompanyPhotoGallery } from '@/components/contacts/details/company/CompanyPhotoGallery';
import { useImmediateContactImage } from '@/components/contacts/details/company/useImmediateContactImage';
import type { RegisterFormData } from '@/components/contacts/details/contact-details/useEvidenceRegister';
import { BrandLogoPaper } from '@/components/settings/company/brand/BrandLogoPaper';
import type { ContactFormData } from '@/types/ContactFormTypes';
import { UnifiedPhotoManager } from '@/components/ui/UnifiedPhotoManager';
import { useWorkspaceIdentity } from '@/contexts/WorkspaceIdentityContext';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { isWorkspaceSelfContactId, workspaceBrandLogoUrl } from '@/lib/contacts/contact-identity-image';
import { getCompanySettingsUrl } from '@/lib/navigation/company-settings-urls';
import { Link } from '@/lib/workspace/navigation';

type PhotoManagerProps = Omit<React.ComponentProps<typeof UnifiedPhotoManager>, 'contactType' | 'logoSlot' | 'viewSlots'> & {
  /** Ο setter της φόρμας — χωρίς αυτόν η συλλογή είναι μόνο προβολή. */
  readonly setFormData?: (data: ContactFormData) => void;
  /** ADR-956 Φ1 — ο δρόμος καταχώρισης της προβολής· απών (επεξεργασία · κάδος) ⇒ καμία εικόνα από την προβολή. */
  readonly onRegisterImage?: RegisterFormData;
  /** ADR-956 Φ2 — ανοίγει την επεξεργασία από την προβολή (συλλογή φωτογραφιών). */
  readonly onStartEdit?: () => void;
};

function WorkspaceLogoPanel({ logoUrl, canEdit }: { readonly logoUrl: string | undefined; readonly canEdit: boolean }) {
  const { t } = useTranslation('contacts-core');
  return (
    <figure className="space-y-2">
      <BrandLogoPaper src={logoUrl ?? null} alt={t('header.workspaceSelf.badge')} />
      <figcaption className="text-xs text-muted-foreground">
        {canEdit ? (
          <>
            {t('header.workspaceSelf.logoManagedInSettings')}{' '}
            <Link href={getCompanySettingsUrl()} className="underline underline-offset-2">
              {t('header.workspaceSelf.openSettings')}
            </Link>
          </>
        ) : t('header.workspaceSelf.logoManagedByAdmin')}
      </figcaption>
    </figure>
  );
}

export function ContactCompanyPhotos({ setFormData, onRegisterImage, onStartEdit, ...props }: PhotoManagerProps) {
  const identity = useWorkspaceIdentity();
  const isSelf = isWorkspaceSelfContactId(props.formData.id, identity);
  const logoSlot = isSelf
    ? <WorkspaceLogoPanel logoUrl={workspaceBrandLogoUrl(identity)} canEdit={identity?.canEdit === true} />
    : undefined;
  // Μόνο στην προβολή: σε ανοιχτή φόρμα οι θέσεις ακολουθούν τη ροή επεξεργασίας (εγγραφή με την «Αποθήκευση»).
  const viewRegister = props.disabled ? onRegisterImage : undefined;
  const logo = useImmediateContactImage({ formData: props.formData, field: 'logoURL', register: viewRegister });
  const representative = useImmediateContactImage({ formData: props.formData, field: 'photoURL', register: viewRegister });
  return (
    <>
      <UnifiedPhotoManager
        contactType="company"
        logoSlot={logoSlot}
        viewSlots={{ logo: isSelf ? undefined : logo, representative }}
        {...props}
      />
      <CompanyPhotoGallery
        formData={props.formData}
        setFormData={setFormData}
        disabled={props.disabled ?? false}
        onStartEdit={onStartEdit}
      />
    </>
  );
}
