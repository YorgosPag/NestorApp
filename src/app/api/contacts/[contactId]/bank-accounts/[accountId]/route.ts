import 'server-only';

/**
 * @fileoverview Bank Accounts API — PATCH (Update) & DELETE (Soft-Delete)
 * @route PATCH /api/contacts/[id]/bank-accounts/[accountId]
 * @route DELETE /api/contacts/[id]/bank-accounts/[accountId]
 * @security withAuth + withSensitiveRateLimit + tenant isolation
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { withSensitiveRateLimit } from '@/lib/middleware/with-rate-limit';
import { BankAccountsServerService } from '@/services/banking/bank-accounts-server.service';
import {
  deactivatedAccountChanges,
  recordBankAccountHistory,
  type BankAccountHistoryActor,
} from '@/server/banking/bank-account-history.server';
import { getErrorMessage } from '@/lib/error-utils';
import { isCurrencyCode, isAccountType } from '@/types/contacts/banking';
import type { BankAccount, BankAccountUpdate, AccountType, CurrencyCode } from '@/types/contacts/banking';
import { bankAccountServiceFailure } from '../bank-account-refusal-response';
import { createModuleLogger } from '@/lib/telemetry';
import { buildUpdateAuditChanges, getExistingAccount } from './bank-account-audit';
import { readObjectBody } from '../_request-body';

/** Ποιος έκανε την πράξη — για το Ιστορικό της επαφής (ADR-963 §4.7). */
function actorOf(ctx: AuthContext): BankAccountHistoryActor {
  return { companyId: ctx.companyId, performedBy: ctx.uid, performedByName: ctx.email };
}

const logger = createModuleLogger('BankAccountsPatchDeleteRoute');

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ contactId: string; accountId: string }> };

// ============================================================================
// SHARED SHELL — auth + target resolution + error envelope (PATCH & DELETE)
// ============================================================================

/** Ο λογαριασμός-στόχος της πράξης, ήδη ελεγμένος ότι ανήκει στον χώρο του καλούντα. */
interface AccountTarget {
  readonly contactId: string;
  readonly accountId: string;
  readonly existingAccount: BankAccount;
}

type AccountAction = (req: NextRequest, ctx: AuthContext, target: AccountTarget) => Promise<NextResponse>;

/** Λύνει τον στόχο από τη διαδρομή — ή την απάντηση 400/404 που τον αρνείται. */
async function resolveTarget(
  ctx: AuthContext,
  segmentData?: RouteContext,
): Promise<AccountTarget | NextResponse> {
  const { contactId, accountId } = await segmentData!.params;
  if (!contactId || !accountId) {
    return NextResponse.json(
      { success: false, error: 'Contact ID and Account ID are required' },
      { status: 400 },
    );
  }
  const existingAccount = await getExistingAccount(ctx.companyId, contactId, accountId);
  if (!existingAccount) {
    return NextResponse.json({ success: false, error: 'Bank account not found' }, { status: 404 });
  }
  return { contactId, accountId, existingAccount };
}

/** Το ΕΝΑ κέλυφος των PATCH/DELETE: withAuth → στόχος → πράξη, με κοινό φάκελο σφάλματος 500. */
function accountRoute(method: 'PATCH' | 'DELETE', failureMessage: string, action: AccountAction) {
  return async (request: NextRequest, segmentData?: RouteContext): Promise<NextResponse> => {
    const handler = withAuth(
      async (req: NextRequest, ctx: AuthContext, _cache: PermissionCache): Promise<NextResponse> => {
        try {
          const target = await resolveTarget(ctx, segmentData);
          if (target instanceof NextResponse) return target;
          return await action(req, ctx, target);
        } catch (error) {
          const msg = getErrorMessage(error, failureMessage);
          logger.error(`${method} /api/contacts/[id]/bank-accounts/[accountId] error`, { error: msg });
          return NextResponse.json({ success: false, error: msg }, { status: 500 });
        }
      },
    );
    return handler(request);
  };
}

// ============================================================================
// PATCH HANDLER — Update Bank Account
// ============================================================================

const handlePatch = accountRoute(
  'PATCH',
  'Failed to update bank account',
  async (req, ctx, { contactId, accountId, existingAccount }) => {
    const rawBody = await readObjectBody(req);
    if (rawBody instanceof NextResponse) return rawBody;

    const updates: BankAccountUpdate = {};

    if (rawBody.bankName !== undefined) {
      if (typeof rawBody.bankName !== 'string' || rawBody.bankName.trim().length === 0) {
        return NextResponse.json(
          { success: false, error: 'bankName must be a non-empty string' },
          { status: 400 },
        );
      }
      updates.bankName = rawBody.bankName;
    }

    if (rawBody.bankCode !== undefined) {
      updates.bankCode = typeof rawBody.bankCode === 'string' ? rawBody.bankCode : undefined;
    }

    if (rawBody.iban !== undefined) {
      if (typeof rawBody.iban !== 'string') {
        return NextResponse.json(
          { success: false, error: 'iban must be a string' },
          { status: 400 },
        );
      }
      updates.iban = rawBody.iban;
    }

    if (rawBody.accountNumber !== undefined) {
      updates.accountNumber = typeof rawBody.accountNumber === 'string'
        ? rawBody.accountNumber
        : undefined;
    }

    if (rawBody.branch !== undefined) {
      updates.branch = typeof rawBody.branch === 'string' ? rawBody.branch : undefined;
    }

    if (rawBody.accountType !== undefined) {
      if (typeof rawBody.accountType !== 'string' || !isAccountType(rawBody.accountType)) {
        return NextResponse.json(
          { success: false, error: 'Invalid accountType' },
          { status: 400 },
        );
      }
      updates.accountType = rawBody.accountType as AccountType;
    }

    if (rawBody.currency !== undefined) {
      if (typeof rawBody.currency !== 'string' || !isCurrencyCode(rawBody.currency)) {
        return NextResponse.json(
          { success: false, error: 'Invalid currency' },
          { status: 400 },
        );
      }
      updates.currency = rawBody.currency as CurrencyCode;
    }

    if (rawBody.isPrimary !== undefined) {
      updates.isPrimary = rawBody.isPrimary === true;
    }

    if (rawBody.holderName !== undefined) {
      updates.holderName = typeof rawBody.holderName === 'string'
        ? rawBody.holderName
        : undefined;
    }

    if (rawBody.notes !== undefined) {
      updates.notes = typeof rawBody.notes === 'string' ? rawBody.notes : undefined;
    }

    if (rawBody.isActive !== undefined) {
      updates.isActive = rawBody.isActive === true;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { success: false, error: 'No fields to update' },
        { status: 400 },
      );
    }

    const result = await BankAccountsServerService.updateAccount(
      contactId,
      accountId,
      updates,
      ctx.companyId,
    );

    const failure = bankAccountServiceFailure(result);
    if (failure) return failure;

    await recordBankAccountHistory(contactId, actorOf(ctx), buildUpdateAuditChanges(existingAccount, updates));

    logger.info('Bank account updated via API', { contactId, accountId, uid: ctx.uid });

    return NextResponse.json({ success: true });
  },
);

// ============================================================================
// DELETE HANDLER — Soft-Delete Bank Account
// ============================================================================

const handleDelete = accountRoute(
  'DELETE',
  'Failed to delete bank account',
  async (_req, ctx, { contactId, accountId, existingAccount }) => {
    const failure = bankAccountServiceFailure(
      await BankAccountsServerService.deleteAccount(contactId, accountId, ctx.companyId),
    );
    if (failure) return failure;

    await recordBankAccountHistory(contactId, actorOf(ctx), deactivatedAccountChanges(existingAccount, existingAccount.isActive));

    logger.info('Bank account soft-deleted via API', { contactId, accountId, uid: ctx.uid });

    return NextResponse.json({ success: true });
  },
);

export const PATCH = withSensitiveRateLimit(handlePatch);
export const DELETE = withSensitiveRateLimit(handleDelete);
