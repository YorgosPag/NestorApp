import 'server-only';

/**
 * @fileoverview **Προεπισκόπηση «τρέχον λογότυπο ↔ εικόνα της επαφής»** πριν τη σύνδεση (ADR-951 §4.4).
 * @module server/company/self-contact-logo-preview.server
 *
 * 🔑 Μόνο ανάγνωση. Οι κρίσεις είναι **οι ίδιες** με τη σύνδεση (`precheckLink` · `readContactImageBytes`): η οθόνη
 *    δεν προσφέρει «Ναι, γίνεται λογότυπο» για εικόνα που ο γραφέας θα αρνηθεί.
 * 🔑 Το τρέχον λογότυπο διαβάζεται με τον ΕΝΑ αναγνώστη bytes (`readPdfBrandImage`: καρφωμένη γενιά + sha256).
 * 🔑 Το «ίδια όψη» είναι **ένδειξη** (`compareAppearance`) — η απόφαση μένει στον άνθρωπο. Οποιαδήποτε αποτυχία
 *    δειγματοληψίας ⇒ `false`, ποτέ «ίδια» χωρίς απόδειξη.
 */

import { compareAppearance } from '@/lib/images/appearance-compare';
import { sampleAppearance } from '@/server/images/appearance-sample';
import type { CompanyBrandLogo } from '@/types/company-brand';
import type { SelfContactLogoPreview } from '@/types/company-self-contact';
import { readPdfBrandImage } from './brand-logo-image.server';
import { readCompanyBrandLogo } from './brand-logo-read.server';
import { readContactImageBytes } from './contact-image-bytes.server';
import { precheckLink, type SelfContactWriteOutcome } from './self-contact-store.server';

export type SelfContactLogoPreviewRead =
  | { readonly kind: 'preview'; readonly preview: SelfContactLogoPreview }
  /** Η ίδια άρνηση που θα έδινε η σύνδεση. */
  | { readonly kind: 'refused'; readonly outcome: Extract<SelfContactWriteOutcome, { readonly kind: 'refused' | 'absent' }> };

/** «Φαίνονται ίδια;» — `false` για ό,τι δεν δειγματίζεται. */
async function looksTheSame(contactBytes: Buffer, current: CompanyBrandLogo | null, companyId: string): Promise<boolean> {
  if (current === null) return false;
  const currentImage = await readPdfBrandImage(current, companyId);
  if (currentImage === null) return false;
  const [a, b] = await Promise.all([sampleAppearance(contactBytes), sampleAppearance(Buffer.from(currentImage.bytes))]);
  return a !== null && b !== null && compareAppearance(a, b).same;
}

export async function readSelfContactLogoPreview(companyId: string, contactId: string): Promise<SelfContactLogoPreviewRead> {
  const precheck = await precheckLink(companyId, contactId);
  if (!precheck.passed) {
    const { outcome } = precheck;
    if (outcome.kind === 'refused' || outcome.kind === 'absent') return { kind: 'refused', outcome };
    return { kind: 'refused', outcome: { kind: 'absent' } };
  }
  const imageUrl = typeof precheck.contact?.logoURL === 'string' ? precheck.contact.logoURL.trim() : '';
  const bytes = imageUrl === '' ? null : await readContactImageBytes(imageUrl, companyId);
  if (bytes === null) return { kind: 'refused', outcome: { kind: 'refused', refusal: 'contact-image-unavailable' } };
  const currentLogo = await readCompanyBrandLogo(companyId);
  const sameAppearance = await looksTheSame(bytes, currentLogo, companyId);
  return { kind: 'preview', preview: { contactImageUrl: imageUrl, currentLogo, sameAppearance } };
}
