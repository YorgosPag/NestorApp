import 'server-only';

/**
 * @fileoverview **Κείμενο/φωνή → υποψήφιες τιμές** (ADR-960 Φ2) — ο εξαγωγέας της προσυμπλήρωσης.
 * @related ADR-960 §4 Α2/Α8 · `services/ai/structured-document-request.ts` (ο ΕΝΑΣ πελάτης) · ADR-259A (μέτρηση) ·
 *   `server/plan-recognition/openai-plan-reader.server.ts` (το πρότυπο εκτίμησης/μίας προσπάθειας)
 * @module server/listing-intake/listing-intake-extractor.server
 *
 * 🔑 **Κανένας δεύτερος πελάτης OpenAI** (§8 #5): `requestStructuredDocument` με strict schema.
 * 🔑 **Μία προσπάθεια** (`maxRetries: 0`): ένα timeout μπορεί να έχει ήδη χρεωθεί· η επανάληψη ανήκει στον πελάτη, με
 *   το **ίδιο** `Idempotency-Key`, που το σύνορο της διαδρομής απαντά από την αποθηκευμένη απάντηση.
 * 🔑 **Κάθε κλήση μετριέται** — και η σπασμένη, και αυτή που δεν γύρισε: πληρώνεται ή μπορεί να πληρώθηκε, και μετρά
 *   στο ημερήσιο όριο.
 * 🔑 **Μοντέλο με μέτρηση, όχι με γνώμη** (ADR-960 Φ2 Δ3, πρότυπο ADR-929 Δ13): ο νικητής του χρυσού συνόλου είναι η
 *   προεπιλογή· το `OPENAI_LISTING_INTAKE_MODEL` τον παρακάμπτει.
 * ⛔ Το κείμενο του χρήστη **δεν** αποθηκεύεται και **δεν** γράφεται στα logs — μόνο μήκη και πλήθη.
 */

import { tokenCostUsd } from '@/config/ai-analysis-config';
import type { IntakeCandidate, IntakeSource } from '@/lib/owner-property/listing-intake-proposal';
import { createModuleLogger } from '@/lib/telemetry/Logger';
import type { ResponsesRequestConfig, ResponsesUsage } from '@/services/ai/openai-responses';
import { readDocumentAnalyzerTransport, requestStructuredDocument } from '@/services/ai/structured-document-request';
import { recordUsage } from '@/services/ai-pipeline/ai-usage.service';
import { usageFromResponses } from '@/services/ai-pipeline/ai-usage-sdk';
import type { ListingIntakeMedium } from '@/services/listing-intake/listing-intake-contract';
import { groundedIntakeCandidatesOf } from '@/services/listing-intake/listing-intake-grounding';
import { LISTING_INTAKE_SYSTEM_PROMPT, listingIntakeUserText } from '@/services/listing-intake/listing-intake-prompt';
import {
  LISTING_INTAKE_SCHEMA_NAME,
  listingIntakeJsonSchema,
  parseListingIntakeAnswers,
  type ListingIntakeAnswer,
} from '@/services/listing-intake/listing-intake-wire';

import { LISTING_INTAKE_USAGE_CHANNEL } from './listing-intake-allowance.server';

const logger = createModuleLogger('LISTING_INTAKE');

/** Ανώτατη έξοδος που υπολογίζεται στην εκτίμηση: 11 πεδία × {τιμή, απόσπασμα, βάση} με περιθώριο. */
const OUTPUT_TOKEN_BUDGET = 1_500;
/** Χονδρική αντιστοιχία χαρακτήρων ⇒ tokens (ελληνικά: λιγότεροι χαρακτήρες ανά token από τα αγγλικά). */
const CHARS_PER_TOKEN = 2;
/** Το σχήμα ταξιδεύει μαζί με την ερώτηση και χρεώνεται ως είσοδος. */
const SCHEMA_CHARS = JSON.stringify(listingIntakeJsonSchema()).length;

/**
 * Ο νικητής της μέτρησης (ADR-960 §7 Φ2 Δ3, 2026-12-04): 28/28 χωρίς λάθος σε **δύο** διαδοχικές μετρήσεις, το
 * φθηνότερο ανά κλήση, και κανένα απόσπασμα που να πέφτει στην επαλήθευση. Αλλάζει **μόνο** με νέα μέτρηση.
 */
export const DEFAULT_LISTING_INTAKE_MODEL = 'gpt-6-luna';

export function listingIntakeModel(): string {
  return process.env.OPENAI_LISTING_INTAKE_MODEL?.trim() || DEFAULT_LISTING_INTAKE_MODEL;
}

/** Εκτίμηση **πριν** την κλήση. Μοντέλο χωρίς τιμή ⇒ `null` ⇒ η κλήση δεν γίνεται (κανένα κόστος δεν μαντεύεται). */
export function estimateListingIntakeCostUsd(model: string, text: string): number | null {
  const inputChars = LISTING_INTAKE_SYSTEM_PROMPT.length + listingIntakeUserText(text).length + SCHEMA_CHARS;
  return tokenCostUsd(model, Math.ceil(inputChars / CHARS_PER_TOKEN), OUTPUT_TOKEN_BUDGET);
}

export type ListingIntakeExtraction =
  | { readonly kind: 'extracted'; readonly candidates: readonly IntakeCandidate[] }
  | { readonly kind: 'unavailable' };

interface ModelAnswers {
  readonly answers: readonly ListingIntakeAnswer[] | null;
  readonly usage: ResponsesUsage | null;
}

async function requestAnswers(transport: ResponsesRequestConfig, model: string, text: string): Promise<ModelAnswers> {
  try {
    const outcome = await requestStructuredDocument(transport, {
      model,
      system: LISTING_INTAKE_SYSTEM_PROMPT,
      content: [{ type: 'input_text', text: listingIntakeUserText(text) }],
      schema: { name: LISTING_INTAKE_SCHEMA_NAME, strict: true, schema: listingIntakeJsonSchema() },
    });
    if (outcome.kind !== 'parsed') logger.warn('Model answer not usable', { model, outcome: outcome.kind });
    const answers = outcome.kind === 'parsed' ? parseListingIntakeAnswers(outcome.value) : null;
    return { answers, usage: outcome.usage };
  } catch (error) {
    logger.warn('Model call failed', { model, error: error instanceof Error ? error.message : 'unknown' });
    return { answers: null, usage: null };
  }
}

export interface ListingIntakeExtractionInput {
  readonly uid: string;
  readonly text: string;
  readonly medium: ListingIntakeMedium;
}

/** **Η εξαγωγή.** Ο καλών έχει ήδη ρωτήσει το όριο (`resolveListingIntakeAllowance`) με το ίδιο μοντέλο. */
export async function extractListingIntake(
  input: ListingIntakeExtractionInput,
  model: string = listingIntakeModel(),
): Promise<ListingIntakeExtraction> {
  const transport = readDocumentAnalyzerTransport();
  if (transport === null) {
    logger.error('OPENAI_API_KEY not configured');
    return { kind: 'unavailable' };
  }
  const { answers, usage } = await requestAnswers({ ...transport, maxRetries: 0 }, model, input.text);
  await recordUsage(input.uid, LISTING_INTAKE_USAGE_CHANNEL, model, usageFromResponses(usage));
  if (answers === null) return { kind: 'unavailable' };

  const source: IntakeSource = { kind: input.medium };
  const candidates = groundedIntakeCandidatesOf(answers, input.text, source);
  logger.info('Intake extracted', {
    model,
    textChars: input.text.length,
    answers: answers.length,
    grounded: candidates.length,
  });
  return { kind: 'extracted', candidates };
}
