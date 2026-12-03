/**
 * @module server/energy-certificate/energy-certificate-import-http
 * @description **Το HTTP της εισαγωγής ΠΕΑ** (ADR-777 §8.96) — ΕΝΑ σημείο για τις δύο διαδρομές (ακίνητο γραφείου ·
 * φάκελος ιδιώτη), που διαφέρουν **μόνο** στο ποιος είναι ο κάτοχος, πού ζουν τα αρχεία του και τι κουβαλά το σώμα.
 *
 * 🔑 **Το σώμα το κρίνει το σχήμα της διαδρομής**, μία φορά: το ακίνητο του γραφείου στέλνει **μόνο** `fileId` (το
 *   τρέχον μπλοκ ζει στον server)· ο φάκελος του ιδιώτη στέλνει και το ΠΕΑ **της φόρμας** (ADR-777 §8.94.11 — η
 *   πρόταση συγκρίνεται με ό,τι βλέπει ο άνθρωπος, και η αγγελία ίσως δεν υπάρχει ακόμη). ⚠️ Δοχείο και κάτοχος
 *   **ποτέ** από το σώμα: τα ξέρει η ήδη εξουσιοδοτημένη διαδρομή.
 * 🔑 Άρνηση ⇒ 422 με όνομα (η επανάληψη δεν βοηθά) · βλάβη ⇒ 503 («ξαναδοκίμασε, μην αλλάξεις τίποτα»).
 */

import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { z } from 'zod';

import { createModuleLogger } from '@/lib/telemetry';
import type { PeaProposal } from '@/lib/energy-certificate/pea-proposal';
import type { PeaImportOutcome, PeaImportRefusal } from '@/lib/energy-certificate/pea-import-outcome';

const logger = createModuleLogger('energy-certificate-import');

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export type EnergyCertificateImportBody =
  | { readonly proposal: PeaProposal }
  | { readonly error: PeaImportRefusal | 'MALFORMED' | 'UNAVAILABLE' };

/** Το `fileId` — κοινό σε κάθε σώμα εισαγωγής. */
const peaImportFileIdSchema = z.string().trim().min(1);

/**
 * Το σώμα της διαδρομής που ξέρει ήδη το τρέχον μπλοκ (ακίνητο γραφείου): **μόνο** το αρχείο. Όποια διαδρομή χρειάζεται
 * περισσότερα το **επεκτείνει** (`.extend`), ώστε το `fileId` να κρίνεται πάντα με τον ΙΔΙΟ κανόνα.
 */
export const peaImportFileBodySchema = z.object({ fileId: peaImportFileIdSchema });

/** Κάθε σώμα εισαγωγής κουβαλά τουλάχιστον το `fileId`. */
export type PeaImportBodySchema<B extends { readonly fileId: string }> = z.ZodType<B, z.ZodTypeDef, unknown>;

/**
 * Το σώμα → η εισαγωγή → η απάντηση. Ο `run` είναι ό,τι διαφέρει ανά διαδρομή: ήδη ξέρει ακίνητο και κάτοχο.
 *
 * @param subjectId για το log μόνο — ποτέ στο σώμα της απάντησης
 */
export async function respondToEnergyCertificateImport<B extends { readonly fileId: string }>(
  request: NextRequest,
  subjectId: string,
  schema: PeaImportBodySchema<B>,
  run: (body: B) => Promise<PeaImportOutcome>,
): Promise<NextResponse<EnergyCertificateImportBody>> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'MALFORMED' }, { status: 400 });
  const { fileId } = parsed.data;
  try {
    const outcome = await run(parsed.data);
    if (outcome.kind === 'refused') return NextResponse.json({ error: outcome.reason }, { status: 422 });
    return NextResponse.json({ proposal: outcome.proposal }, { headers: NO_STORE });
  } catch (error) {
    logger.error('Η εισαγωγή ΠΕΑ απέτυχε', {
      data: { subjectId, fileId },
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ error: 'UNAVAILABLE' }, { status: 503 });
  }
}
