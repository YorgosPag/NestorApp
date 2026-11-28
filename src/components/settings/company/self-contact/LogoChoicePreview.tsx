'use client';

/**
 * @fileoverview **«Τρέχον ↔ της επαφής»** — οι δύο εικόνες δίπλα δίπλα, πάνω στο ίδιο χαρτί, πριν ο διαχειριστής
 *   απαντήσει «να γίνει η εικόνα της επαφής λογότυπο;» (ADR-951 §4.4).
 * @module components/settings/company/self-contact/LogoChoicePreview
 *
 * 🔑 Το «ίδια όψη» είναι **ένδειξη**, όχι απόφαση: λέει ότι η αντικατάσταση δεν θα αλλάξει τίποτα ορατό· η επιλογή μένει
 *    στον άνθρωπο (καμία σιωπηλή παράλειψη).
 */

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import { BrandLogoPaper } from '../brand/BrandLogoPaper';
import { SELF_CONTACT_REFUSAL_KEY } from './self-contact-refusals';
import type { LogoChoicePreviewState } from './useLogoChoicePreview';

export function LogoChoicePreview({ state }: { readonly state: LogoChoicePreviewState }) {
  const { t } = useTranslation('org-structure');
  if (state.kind === 'idle') return null;
  if (state.kind === 'loading') return <p className="text-sm text-muted-foreground">{t('orgStructure.selfContact.preview.loading')}</p>;
  if (state.kind === 'failed') return <p className="text-sm text-muted-foreground">{t('orgStructure.selfContact.preview.failed')}</p>;
  if (state.kind === 'refused') return <p role="alert" className="text-sm text-destructive">{t(SELF_CONTACT_REFUSAL_KEY[state.refusal])}</p>;

  const { currentLogo, contactImageUrl, sameAppearance } = state.preview;
  const currentUrl = currentLogo
    ? fileDisplayUrl({ storagePath: currentLogo.storagePath, contentType: currentLogo.contentType })
    : null;
  const currentLabel = t('orgStructure.selfContact.preview.current');
  const contactLabel = t('orgStructure.selfContact.preview.contactImage');
  return (
    <section className="space-y-2">
      <ul className="grid max-w-xl grid-cols-2 gap-3">
        <li>
          <figure className="space-y-1">
            <BrandLogoPaper src={currentUrl} alt={currentLabel} />
            <figcaption className="text-xs text-muted-foreground">
              {currentUrl ? currentLabel : t('orgStructure.selfContact.preview.noCurrent')}
            </figcaption>
          </figure>
        </li>
        <li>
          <figure className="space-y-1">
            <BrandLogoPaper src={contactImageUrl} alt={contactLabel} />
            <figcaption className="text-xs text-muted-foreground">{contactLabel}</figcaption>
          </figure>
        </li>
      </ul>
      {sameAppearance ? <p className="text-sm text-muted-foreground">{t('orgStructure.selfContact.preview.sameAppearance')}</p> : null}
    </section>
  );
}
