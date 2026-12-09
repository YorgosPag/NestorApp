'use client';

/**
 * @fileoverview **«Τα στοιχεία ζουν στην επαφή της εταιρείας →»** — ο ΕΝΑΣ σύνδεσμος της Ρύθμισης προς τον κάτοχο.
 * @module subapps/accounting/components/setup/CompanyContactLink
 *
 * Τραπεζικοί λογαριασμοί (ADR-963), βασικά στοιχεία και ΚΑΔ (ADR-964) ζουν στην επαφή της εταιρείας· η Ρύθμιση
 * τα **δείχνει**. Ένα κείμενο, ένας σύνδεσμος — όχι τρία αντίγραφα. Με `tab` ανοίγει κατευθείαν την καρτέλα
 * (π.χ. `activities` για τους ΚΑΔ).
 *
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, no inline styles, semantic HTML, i18n
 */

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { getEntityHref } from '@/lib/navigation/entity-href';
import { ENTITY_ROUTES } from '@/lib/routes/entityRoutes';
import { Link } from '@/lib/workspace/navigation';

interface CompanyContactLinkProps {
  readonly contactId: string;
  /** Το id της καρτέλας της επαφής (= id ενότητας) — χωρίς τιμή ανοίγει η τελευταία που είδε ο άνθρωπος. */
  readonly tab?: string;
}

export function CompanyContactLink({ contactId, tab }: CompanyContactLinkProps) {
  const { t } = useTranslation('banking');
  const href = tab === undefined ? getEntityHref('contact', contactId) : ENTITY_ROUTES.contacts.withTab(contactId, tab);
  return (
    <Link href={href} className="underline underline-offset-2">
      {t('invoicing.ownerContactLink')}
    </Link>
  );
}
