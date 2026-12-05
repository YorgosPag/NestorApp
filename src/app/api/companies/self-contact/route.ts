/**
 * GET / PUT / POST / DELETE /api/companies/self-contact — **η επαφή του χώρου** (ADR-951).
 *
 * - `GET`: κάθε μέλος — ο δεσμός, ή (χωρίς δεσμό) η πρόταση από το ΑΦΜ του προφίλ, **και** `canEdit`.
 * - `PUT` `{ contactId, logoChoice }`: διαχειριστές — σύνδεση υπάρχουσας επαφής. `HEAVY`, όπως το PUT του
 *   λογοτύπου: με `use-contact-image` κάνει την ίδια κανονικοποίηση εικόνας. Με την **ήδη** συνδεδεμένη επαφή ⇒ μόνο
 *   η εικόνα της γίνεται λογότυπο του χώρου (ADR-951 §4.8).
 * - `POST` `{ confirmDuplicateTaxId? }`: διαχειριστές — δημιουργία επαφής από τα στοιχεία του χώρου + σύνδεση (μία
 *   συναλλαγή). Άλλη επαφή με το ίδιο ΑΦΜ ⇒ **409** `tax-id-taken` **με τους κατόχους**, εκτός αν επιβεβαιώθηκε ρητά.
 * - `DELETE`: διαχειριστές — αποσύνδεση (η επαφή μένει).
 *
 * Αρνήσεις ⇒ **409/422** με κατονομασμένο `refusal` που μεταφράζει ο browser. Βλάβη ανάγνωσης ⇒ **503**
 * `UNAVAILABLE` (μοτίβο του δέντρου), ποτέ άρνηση για δεδομένα που δεν διαβάστηκαν. Ιδεμποτία: το σύνορο του
 * `withAuth` (ADR-872) + ο γραφέας (σύνδεση με την ήδη συνδεδεμένη = τίποτα).
 *
 * @module api/companies/self-contact
 */

import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { withAuth } from '@/lib/auth';
import type { AuthContext, PermissionCache } from '@/lib/auth';
import { affordanceOf } from '@/lib/auth/route-policy';
import { WORKSPACE_IDENTITY_WRITE } from '@/lib/auth/workspace-route-policies';
import { userPerformer, type AuditPerformer } from '@/lib/audit/audit-performer';
import { withHeavyRateLimit, withSensitiveRateLimit, withStandardRateLimit } from '@/lib/middleware/with-rate-limit';
import { readSelfContactState } from '@/server/company/self-contact-read.server';
import { selfContactRefusalStatus } from '@/server/company/self-contact-refusal-status';
import {
  createSelfContactFromWorkspace,
  linkSelfContact,
  unlinkSelfContact,
  type SelfContactWriteOutcome,
} from '@/server/company/self-contact-store.server';
import {
  SELF_CONTACT_LOGO_CHOICES,
  type SelfContactRefusal,
  type SelfContactResponse,
  type SelfContactTaxIdHolder,
} from '@/types/company-self-contact';

type SelfContactError =
  | { readonly error: 'NOT_FOUND' | 'INVALID_BODY' | 'UNAVAILABLE' }
  | { readonly error: 'REFUSED'; readonly refusal: SelfContactRefusal }
  /** Άλλη επαφή έχει ήδη το ΑΦΜ — οι κάτοχοι, ώστε η οθόνη να προσφέρει σύνδεση ή ρητή επιβεβαίωση. */
  | { readonly error: 'REFUSED'; readonly refusal: 'tax-id-taken'; readonly holders: readonly SelfContactTaxIdHolder[] };

const LinkBodySchema = z.object({
  contactId: z.string().trim().min(1).max(200),
  logoChoice: z.enum(SELF_CONTACT_LOGO_CHOICES),
}).strict();

/** `POST` — κενό σώμα = χωρίς επιβεβαίωση (συμβατό με τον παλιό πελάτη που έστελνε `{}`). */
const CreateBodySchema = z.object({ confirmDuplicateTaxId: z.boolean().optional() }).strict();

const performerOf = (ctx: AuthContext): AuditPerformer => userPerformer(ctx.uid, ctx.email);

const errorOf = (error: 'NOT_FOUND' | 'UNAVAILABLE') =>
  NextResponse.json<SelfContactError>({ error }, { status: error === 'NOT_FOUND' ? 404 : 503 });

/**
 * Η όψη του `GET` — η ΙΔΙΑ απάντηση για ανάγνωση και για κάθε επιτυχή πράξη. Το `canEdit` ρωτά την ΙΔΙΑ δήλωση με
 * τις εγγραφές (ADR-801 §2.12): η οθόνη δεν δείχνει ενέργεια που ο server θα αρνηθεί.
 */
async function viewResponse(ctx: AuthContext, cache: PermissionCache) {
  const read = await readSelfContactState(ctx.companyId);
  if (read.kind === 'absent') return errorOf('NOT_FOUND');
  if (read.kind === 'unavailable') return errorOf('UNAVAILABLE');
  const canEdit = await affordanceOf(ctx, WORKSPACE_IDENTITY_WRITE, cache);
  return NextResponse.json<SelfContactResponse>({ ...read.view, canEdit });
}

/** Κάθε επιτυχής πράξη απαντά με την ΙΔΙΑ όψη με το `GET` — ο browser δεν συνθέτει κατάσταση μόνος του. */
async function respond(ctx: AuthContext, cache: PermissionCache, outcome: SelfContactWriteOutcome) {
  if (outcome.kind === 'absent') return errorOf('NOT_FOUND');
  if (outcome.kind === 'unavailable') return errorOf('UNAVAILABLE');
  if (outcome.kind === 'tax-id-taken') {
    return NextResponse.json<SelfContactError>(
      { error: 'REFUSED', refusal: 'tax-id-taken', holders: outcome.holders }, { status: 409 },
    );
  }
  if (outcome.kind === 'refused') {
    return NextResponse.json<SelfContactError>(
      { error: 'REFUSED', refusal: outcome.refusal }, { status: selfContactRefusalStatus(outcome.refusal) },
    );
  }
  return viewResponse(ctx, cache);
}

async function handleGet(_req: NextRequest, ctx: AuthContext, cache: PermissionCache) {
  return viewResponse(ctx, cache);
}

async function handlePut(req: NextRequest, ctx: AuthContext, cache: PermissionCache) {
  const parsed = LinkBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json<SelfContactError>({ error: 'INVALID_BODY' }, { status: 400 });
  const { contactId, logoChoice } = parsed.data;
  return respond(ctx, cache, await linkSelfContact(ctx.companyId, contactId, logoChoice, performerOf(ctx)));
}

async function handlePost(req: NextRequest, ctx: AuthContext, cache: PermissionCache) {
  const raw: unknown = await req.json().catch(() => ({}));
  const parsed = CreateBodySchema.safeParse(raw ?? {});
  if (!parsed.success) return NextResponse.json<SelfContactError>({ error: 'INVALID_BODY' }, { status: 400 });
  const confirmed = parsed.data.confirmDuplicateTaxId === true;
  return respond(ctx, cache, await createSelfContactFromWorkspace(ctx.companyId, performerOf(ctx), confirmed));
}

async function handleDelete(_req: NextRequest, ctx: AuthContext, cache: PermissionCache) {
  return respond(ctx, cache, await unlinkSelfContact(ctx.companyId, performerOf(ctx)));
}

export const GET = withStandardRateLimit(withAuth(handleGet));
export const PUT = withHeavyRateLimit(withAuth(handlePut, WORKSPACE_IDENTITY_WRITE));
export const POST = withSensitiveRateLimit(withAuth(handlePost, WORKSPACE_IDENTITY_WRITE));
export const DELETE = withSensitiveRateLimit(withAuth(handleDelete, WORKSPACE_IDENTITY_WRITE));
