'use client';

/**
 * @fileoverview Bank Account Card Component
 * @description Display card for a single bank account
 * @author Claude Code (Anthropic AI) + Γιώργος Παγώνης
 * @created 2026-02-01
 * @version 1.0.0
 * @compliance CLAUDE.md Enterprise Standards
 */

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { ClampedText } from '@/components/shared/ClampedText';
import type { BankAccount } from '@/types/contacts/banking';
import { formatIBAN } from '@/types/contacts/banking';
import { getBankByCode } from '@/constants/greek-banks';
import {
  Star,
  StarOff,
  Pencil,
  Trash2,
  Building2,
  CreditCard,
  Copy,
  Check
} from 'lucide-react';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { colors as rawColors } from '@/styles/design-tokens';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';

// ============================================================================
// TYPES
// ============================================================================

interface BankAccountCardProps {
  /** The bank account to display */
  account: BankAccount;
  /** Whether the card is in edit mode (show actions) */
  editable?: boolean;
  /** Handler for edit action */
  onEdit?: (account: BankAccount) => void;
  /** Handler for delete action */
  onDelete?: (account: BankAccount) => void;
  /** Handler for set primary action */
  onSetPrimary?: (account: BankAccount) => void;
  /** Custom className */
  className?: string;
  /**
   * Ο ρόλος τιμολόγησης — ΜΟΝΟ στην επαφή του χώρου (ADR-963 §4.8). `undefined` ⇒ καμία ένδειξη (άλλη επαφή, ή
   * χρήστης χωρίς ανάγνωση Λογιστικού). Τα σήματα είναι διακριτά από το «Κύριος» της επαφής.
   */
  invoiceRole?: BankAccountInvoiceRoleBadges;
}

/** Ό,τι δείχνει η κάρτα για τον ρόλο τιμολόγησης (υποσύνολο της προβολής του Λογιστικού). */
export interface BankAccountInvoiceRoleBadges {
  readonly showOnInvoices: boolean;
  readonly isDefaultForInvoices: boolean;
}

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * Bank Account Card Component
 *
 * Displays a bank account with:
 * - Bank name and logo color
 * - Formatted IBAN with copy button
 * - Account type and currency badges
 * - Primary account indicator
 * - Edit/Delete actions (when editable)
 *
 * @example
 * ```tsx
 * <BankAccountCard
 *   account={account}
 *   editable
 *   onEdit={(acc) => openEditDialog(acc)}
 *   onDelete={(acc) => confirmDelete(acc)}
 *   onSetPrimary={(acc) => setPrimary(acc)}
 * />
 * ```
 */
export function BankAccountCard({
  account,
  editable = false,
  onEdit,
  onDelete,
  onSetPrimary,
  className,
  invoiceRole,
}: BankAccountCardProps) {
  const { t } = useTranslation('banking');
  const iconSizes = useIconSizes();
  const colors = useSemanticColors();
  const { copy, copied } = useCopyToClipboard();

  // Get bank info for color
  const bankInfo = account.bankCode ? getBankByCode(account.bankCode) : null;
  const brandColor = bankInfo?.brandColor || rawColors.gray['500'];

  // Format IBAN for display
  const formattedIban = formatIBAN(account.iban);

  // Copy IBAN to clipboard
  const handleCopyIban = async () => {
    await copy(account.iban);
  };

  return (
    <Card
      className={cn(
        'relative overflow-hidden transition-all hover:shadow-md',
        account.isPrimary && 'ring-2 ring-primary',
        !account.isActive && 'opacity-60',
        className
      )}
    >
      {/* Color accent bar */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1"
        style={{ backgroundColor: brandColor }}
        aria-hidden="true"
      />

      <CardContent className="pl-4 py-4">
        <div className="flex items-start justify-between gap-4">
          {/* Main content */}
          <div className="flex-1 min-w-0 space-y-3">
            {/* Bank name and primary badge */}
            <div className="flex items-center gap-2 flex-wrap">
              <Building2
                size={iconSizes.numeric.md}
                style={{ color: brandColor }}
                aria-hidden="true"
              />
              <span className="font-medium text-foreground truncate">
                {account.bankName}
              </span>
              {account.isPrimary && (
                <Badge variant="default" className="shrink-0">
                  <Star size={iconSizes.numeric.xs} className="mr-1" />
                  {t('account.primary')}
                </Badge>
              )}
              {!account.isActive && (
                <Badge variant="secondary" className="shrink-0">
                  {t('account.inactive')}
                </Badge>
              )}
              {invoiceRole?.showOnInvoices && (
                <Badge variant="outline" className="shrink-0">{t('invoicing.badgeOnInvoices')}</Badge>
              )}
              {invoiceRole?.isDefaultForInvoices && (
                <Badge variant="outline" className="shrink-0">{t('invoicing.badgeDefault')}</Badge>
              )}
            </div>

            {/* IBAN with copy button */}
            <div className="flex items-center gap-2">
              <CreditCard
                size={iconSizes.numeric.sm}
                className={cn(colors.text.muted, "shrink-0")}
                aria-hidden="true"
              />
              <code className="font-mono text-sm text-foreground bg-muted px-2 py-1 rounded">
                {formattedIban}
              </code>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={handleCopyIban}
                    aria-label={t('account.copyIban')}
                  >
                    {copied ? (
                      <Check size={iconSizes.numeric.sm} className="text-[hsl(var(--text-success))]" />
                    ) : (
                      <Copy size={iconSizes.numeric.sm} />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('account.copyIban')}</TooltipContent>
              </Tooltip>
            </div>

            {/* BIC/SWIFT code */}
            {account.bankCode && (
              <div className="flex items-center gap-2">
                <span className={cn("text-xs font-medium", colors.text.muted)}>BIC/SWIFT:</span>
                <code className="font-mono text-xs text-foreground bg-muted px-2 py-0.5 rounded">
                  {account.bankCode}
                </code>
              </div>
            )}

            {/* Account number and branch */}
            {(account.accountNumber || account.branch) && (
              <div className={cn("flex items-center gap-3 flex-wrap text-xs", colors.text.muted)}>
                {account.accountNumber && (
                  <span>
                    <span className="font-medium">{t('account.accountNumber')}:</span> {account.accountNumber}
                  </span>
                )}
                {account.branch && (
                  <span>
                    <span className="font-medium">{t('account.branch')}:</span> {account.branch}
                  </span>
                )}
              </div>
            )}

            {/* Account type and currency */}
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="outline">
                {t(`account.types.${account.accountType}`)}
              </Badge>
              <Badge variant="outline">
                {t(`account.currencies.${account.currency}`) || account.currency}
              </Badge>
              {account.holderName && (
                <span className={cn("text-sm", colors.text.muted)}>
                  {t('account.holder')}: {account.holderName}
                </span>
              )}
            </div>

            {/* IBAN checksum warning (AI-extracted, failed MOD97) */}
            {account.ibanChecksumWarning && (
              <p className={cn("text-sm", colors.text.warning)}>
                {t('account.ibanChecksumWarning')}
              </p>
            )}
            {/* Notes */}
            {account.notes && (
              <ClampedText text={account.notes} className={cn("text-sm", colors.text.muted)} />
            )}
          </div>

          {/* Actions */}
          {editable && (
            <div className="flex flex-col gap-1 shrink-0">
              {/* Set as primary */}
              {!account.isPrimary && onSetPrimary && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => onSetPrimary(account)}
                      aria-label={t('account.setPrimary')}
                    >
                      <StarOff size={iconSizes.numeric.sm} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('account.setPrimary')}</TooltipContent>
                </Tooltip>
              )}

              {/* Edit */}
              {onEdit && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => onEdit(account)}
                      aria-label={t('account.edit')}
                    >
                      <Pencil size={iconSizes.numeric.sm} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('account.edit')}</TooltipContent>
                </Tooltip>
              )}

              {/* Delete */}
              {onDelete && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => onDelete(account)}
                      aria-label={t('account.delete')}
                    >
                      <Trash2 size={iconSizes.numeric.sm} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('account.delete')}</TooltipContent>
                </Tooltip>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// EXPORTS
// ============================================================================

export default BankAccountCard;
