'use client';

/**
 * @fileoverview «Αποθήκευση» / «Ακύρωση» κάτω από θέση εικόνας που άνοιξε **από την προβολή** (ADR-956 Φ1).
 * @module components/contacts/details/company/ImmediateImageConfirm
 *
 * Καθαρά παρουσίαση· η απόφαση και η εγγραφή ζουν στο `useImmediateContactImage`.
 */

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';

export interface ImmediateImageConfirmProps {
  /** Το ανέβασμα τελείωσε ⇒ υπάρχει τι να αποθηκευτεί. */
  readonly canSave: boolean;
  readonly saving: boolean;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

export function ImmediateImageConfirm({ canSave, saving, onSave, onCancel }: ImmediateImageConfirmProps) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  return (
    <menu className="mt-2 flex flex-wrap justify-end gap-2" aria-busy={saving}>
      <li>
        <Button size="sm" variant="outline" onClick={onCancel} disabled={saving}>{t('buttons.cancel')}</Button>
      </li>
      <li>
        <Button size="sm" onClick={onSave} disabled={!canSave || saving}>{t('buttons.save')}</Button>
      </li>
    </menu>
  );
}
