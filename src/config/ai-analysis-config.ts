/**
 * =============================================================================
 * AI ANALYSIS CONFIGURATION - CENTRALIZED SETTINGS
 * =============================================================================
 *
 * Centralized configuration for AI analysis providers and defaults.
 * This keeps all provider-level constants in one place.
 */

import { IntentType, DocumentType } from '@/schemas/ai-analysis';
import type { DocumentEvidencePass, EvidenceFieldKey } from '@/config/contact-document-evidence';

export const AI_PROVIDER_IDS = {
  MOCK: 'mock',
  OPENAI: 'openai',
} as const;
export const AI_ANALYSIS_DEFAULTS = {
  PROVIDER: process.env.AI_PROVIDER,
  FALLBACK_CONFIDENCE: 0.5,
  FALLBACK_NEEDS_TRIAGE: true,
  FALLBACK_INTENT: 'triage_needed',
  FALLBACK_DOCUMENT: 'other',
  OPENAI: {
    BASE_URL: process.env.OPENAI_API_BASE_URL || 'https://api.openai.com/v1',
    TEXT_MODEL: process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini',
    VISION_MODEL: process.env.OPENAI_VISION_MODEL || 'gpt-4o-mini',
    TIMEOUT_MS: Number.parseInt(process.env.OPENAI_TIMEOUT_MS || '30000', 10),
    MAX_RETRIES: Number.parseInt(process.env.OPENAI_MAX_RETRIES || '2', 10),
    /** ADR-156: Whisper speech-to-text model */
    WHISPER_MODEL: 'whisper-1',
    /** ADR-156: Whisper API timeout (voice files can be larger) */
    WHISPER_TIMEOUT_MS: 30_000,
    /** ADR-156: Default language hint for Whisper (improves accuracy) */
    WHISPER_DEFAULT_LANGUAGE: 'el',
  },
} as const;

// ============================================================================
// AI COST CONFIGURATION — ADR-259A: Usage Tracking + Cost Protection
// ============================================================================

/** OpenAI model pricing (USD per 1M tokens) and pipeline safety limits */
export const AI_COST_CONFIG = {
  PRICING: {
    'gpt-4o-mini': { inputPer1MTokens: 0.15, outputPer1MTokens: 0.60 },
    'gpt-4o': { inputPer1MTokens: 2.50, outputPer1MTokens: 10.00 },
    // ADR-929 Φ3: οι υποψήφιοι της ανάγνωσης κάτοψης, από τον επίσημο τιμοκατάλογο
    // (developers.openai.com/api/docs/pricing, standard, ≤272K, επαληθευμένο 2026-11-04).
    'gpt-4.1': { inputPer1MTokens: 2.00, outputPer1MTokens: 8.00 },
    'gpt-5.4': { inputPer1MTokens: 2.50, outputPer1MTokens: 15.00 },
    'gpt-5.4-mini': { inputPer1MTokens: 0.75, outputPer1MTokens: 4.50 },
    'gpt-5.6-terra': { inputPer1MTokens: 2.00, outputPer1MTokens: 12.00 },
    'gpt-5.6-luna': { inputPer1MTokens: 0.20, outputPer1MTokens: 1.20 },
    'gpt-6.1-sol': { inputPer1MTokens: 2.00, outputPer1MTokens: 10.00 },
    'gpt-6.1-terra': { inputPer1MTokens: 1.00, outputPer1MTokens: 5.00 },
    'gpt-6-luna': { inputPer1MTokens: 0.10, outputPer1MTokens: 0.50 },
  },
  /**
   * ADR-929 Φ3 — πόσα tokens εισόδου κοστίζει μια εικόνα, ανά οικογένεια (developers.openai.com/api/docs/guides/images-vision,
   * επαληθευμένο 2026-11-04). Χρειάζεται **πριν** την κλήση: το όριο ανά σελίδα (Δ16 #2) κρίνεται από την εκτίμηση.
   * Μοντέλο χωρίς γραμμή ⇒ καμία εκτίμηση ⇒ η ανάγνωση αρνείται (κανένα κόστος δεν μαντεύεται).
   * `patch`: `ceil(w/32)·ceil(h/32)·πολλαπλασιαστής`, με `detail: 'original'` η εικόνα μένει αυτούσια. `tile`: προσαρμογή
   * στο 2048², μικρή πλευρά 768, `βάση + πλακίδια·512²`, με `detail: 'high'`.
   */
  IMAGE_INPUT: {
    'gpt-4o': { kind: 'tile', baseTokens: 85, tileTokens: 170 },
    'gpt-4.1': { kind: 'tile', baseTokens: 85, tileTokens: 170 },
    'gpt-5.4': { kind: 'patch', multiplier: 1.2, maxPatches: 10_000 },
    'gpt-5.4-mini': { kind: 'patch', multiplier: 1.2, maxPatches: 10_000 },
    'gpt-5.6-terra': { kind: 'patch', multiplier: 1.2, maxPatches: 30_000 },
    'gpt-5.6-luna': { kind: 'patch', multiplier: 1.2, maxPatches: 30_000 },
    // gpt-6.x: ο πίνακας του παρόχου δείχνει μόνο το `gpt-6-astra` (patch ×1,2, `original` αυτούσια). Για τα 6.1-sol/terra
    // και 6-luna ο κανόνας **μετρήθηκε** από την αναφερόμενη χρήση (ADR-929 §6.4), όχι υποτέθηκε.
    'gpt-6.1-sol': { kind: 'patch', multiplier: 1.2, maxPatches: 30_000 },
    'gpt-6.1-terra': { kind: 'patch', multiplier: 1.2, maxPatches: 30_000 },
    'gpt-6-luna': { kind: 'patch', multiplier: 1.2, maxPatches: 30_000 },
  },
  LIMITS: {
    /** Max agentic loop iterations for customer (buyer) messages */
    CUSTOMER_MAX_ITERATIONS: 8,
    /** Max agentic loop iterations for admin (super_admin) messages */
    ADMIN_MAX_ITERATIONS: 15,
    /** Max AI messages per day per customer (admin: unlimited) */
    CUSTOMER_DAILY_MESSAGE_CAP: 50,
    /** Max output tokens for property description generation (one-shot completion) */
    PROPERTY_DESCRIPTION_MAX_TOKENS: 300,
    /** Temperature for creative property description generation (0 = deterministic, 1 = creative) */
    PROPERTY_DESCRIPTION_TEMPERATURE: 0.7,
    /**
     * ADR-373: Hard per-file budget cap (USD) for ISO 19650 metadata enrichment
     * vision calls. ~10× standard gpt-4o-mini vision cost. Files exceeding the
     * estimated cap skip AI + fall back to purpose-derived disciplineCode.
     * Canonical SSoT mirrored at `@/config/iso19650-constants.ISO19650_BUDGET_CAP_USD`.
     */
    ISO19650_BUDGET_CAP_USD: 0.01,
    /**
     * ADR-929 Δ16 #2 — μέγιστο **εκτιμώμενο** κόστος μίας ανάγνωσης κάτοψης (USD). Η εκτίμηση γίνεται πριν την κλήση από
     * το μέγεθος της εικόνας που θα σταλεί· πάνω από αυτό η κλήση δεν γίνεται και η αναγνώριση συνεχίζει μόνο με γεωμετρία.
     */
    PLAN_READING_PAGE_CAP_USD: 0.25,
    /** ADR-929 Δ16 #2 — όριο ασφαλείας ανά εταιρεία και ημερολογιακό μήνα (USD) για την ανάγνωση κατόψεων. */
    PLAN_READING_COMPANY_MONTHLY_CAP_USD: 25,
    /**
     * ADR-960 Φ2 — προσυμπλήρωση αγγελίας από κείμενο/φωνή. Ο ιδιώτης **δεν** έχει εταιρεία, άρα το όριο είναι ανά
     * **χρήστη**: κλήσεις την ημέρα (fail-closed), μέγιστο **εκτιμώμενο** κόστος μίας κλήσης, μέγιστο μήκος κειμένου.
     */
    LISTING_INTAKE_USER_DAILY_CALLS: 20,
    LISTING_INTAKE_CALL_CAP_USD: 0.01,
    LISTING_INTAKE_MAX_TEXT_CHARS: 4000,
  },
} as const;

type ImageInputRule = (typeof AI_COST_CONFIG.IMAGE_INPUT)[keyof typeof AI_COST_CONFIG.IMAGE_INPUT];

const PATCH_PX = 32;
const TILE_PX = 512;
const TILE_FIT_PX = 2048;
const TILE_SHORT_SIDE_PX = 768;

function tileImageTokens(rule: Extract<ImageInputRule, { kind: 'tile' }>, width: number, height: number): number {
  const fit = Math.min(1, TILE_FIT_PX / Math.max(width, height));
  const short = Math.min(width, height) * fit;
  const shrink = short > TILE_SHORT_SIDE_PX ? TILE_SHORT_SIDE_PX / short : 1;
  const w = width * fit * shrink;
  const h = height * fit * shrink;
  return rule.baseTokens + rule.tileTokens * Math.ceil(w / TILE_PX) * Math.ceil(h / TILE_PX);
}

/** Η λεπτομέρεια εικόνας που ζητά κάθε οικογένεια: `original` για τα patch (μικρά γράμματα), `high` για τα tile. */
export function imageDetailFor(model: string): 'original' | 'high' | null {
  const rule = (AI_COST_CONFIG.IMAGE_INPUT as Readonly<Record<string, ImageInputRule | undefined>>)[model];
  if (!rule) return null;
  return rule.kind === 'patch' ? 'original' : 'high';
}

/**
 * Tokens εισόδου μιας εικόνας **πριν** την κλήση (ADR-929 Δ16 #2). `null` ⇒ άγνωστη οικογένεια **ή** εικόνα που ο πάροχος
 * θα απέρριπτε (πάνω από το όριο patches): και στις δύο περιπτώσεις η κλήση δεν γίνεται.
 */
export function imageInputTokens(model: string, width: number, height: number): number | null {
  const rule = (AI_COST_CONFIG.IMAGE_INPUT as Readonly<Record<string, ImageInputRule | undefined>>)[model];
  if (!rule || width <= 0 || height <= 0) return null;
  if (rule.kind === 'tile') return tileImageTokens(rule, width, height);
  const patches = Math.ceil(width / PATCH_PX) * Math.ceil(height / PATCH_PX);
  return patches > rule.maxPatches ? null : Math.ceil(patches * rule.multiplier);
}

type ModelRates = (typeof AI_COST_CONFIG.PRICING)[keyof typeof AI_COST_CONFIG.PRICING];

/** Το κόστος ενός μοντέλου από τον πίνακα τιμών. `null` για μοντέλο χωρίς γραμμή: καμία τιμή δεν μαντεύεται. */
export function tokenCostUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const rates = (AI_COST_CONFIG.PRICING as Readonly<Record<string, ModelRates | undefined>>)[model];
  return rates ? (inputTokens * rates.inputPer1MTokens + outputTokens * rates.outputPer1MTokens) / 1_000_000 : null;
}

export const AI_ANALYSIS_PROMPTS = {
  /** @deprecated Use MULTI_INTENT_SYSTEM for new pipeline. Kept for backward compatibility. */
  MESSAGE_INTENT_SYSTEM: `You are an AI classifier for a Greek real estate & construction management company (κτηματομεσιτικό/κατασκευαστικό γραφείο). Analyze incoming messages and return JSON matching the schema.

INTENT TYPES (choose the most specific match):
- appointment_request: Request for a meeting, viewing, or appointment (ραντεβού, συνάντηση, επίσκεψη)
- property_search: Inquiry about available properties, units, apartments, studios, pricing (αναζήτηση ακινήτου, διαθέσιμα, τιμές, τ.μ.)
- invoice: Invoice submission or inquiry (τιμολόγιο)
- payment / payment_notification: Payment confirmation or notice (πληρωμή, κατάθεση)
- defect_report / issue: Report of a defect, damage, or problem (βλάβη, πρόβλημα, ζημιά)
- delivery / procurement_request: Material delivery or procurement (παράδοση υλικών, προμήθεια)
- document_request: Request for documents, certificates, plans (αίτημα εγγράφου, κάτοψη, πιστοποιητικό)
- status_inquiry: Status check on order, construction, project (ερώτηση κατάστασης, πρόοδος)
- report_request: Request for a report (αίτημα αναφοράς)
- complaint: Customer complaint about service, quality, delays, defects (παράπονο, καταγγελία, δυσαρέσκεια)
- general_inquiry: General question or request that doesn't fit specific categories (γενική ερώτηση, πληροφορία)
- info_update: General information update
- triage_needed: Cannot determine intent with confidence

RULES:
- Prefer specific intents over generic ones
- Set confidence 0.0-1.0 reflecting your certainty
- Set needsTriage=true if confidence < 0.6
- Extract entities when identifiable (projectId, propertyId, etc.)
- Messages in Greek (el) are expected`,

  /**
   * Multi-intent system prompt — detects primary + secondary intents
   * @see ADR-131 (Multi-Intent Pipeline)
   */
  MULTI_INTENT_SYSTEM: `You are an AI classifier for a Greek real estate & construction management company (κτηματομεσιτικό/κατασκευαστικό γραφείο). Analyze incoming messages and return JSON matching the schema.

INTENT TYPES (use these for both primaryIntent and secondaryIntents):
- appointment_request: Request for a meeting, viewing, or appointment (ραντεβού, συνάντηση, επίσκεψη)
- property_search: Inquiry about available properties, apartments, studios, pricing (αναζήτηση ακινήτου, διαθέσιμα, τιμές, τ.μ.)
- invoice: Invoice submission or inquiry (τιμολόγιο)
- payment / payment_notification: Payment confirmation or notice (πληρωμή, κατάθεση)
- defect_report / issue: Report of a defect, damage, or problem (βλάβη, πρόβλημα, ζημιά)
- delivery / procurement_request: Material delivery or procurement (παράδοση υλικών, προμήθεια)
- document_request: Request for documents, certificates, plans (αίτημα εγγράφου, κάτοψη, πιστοποιητικό)
- status_inquiry: Status check on order, construction, project (ερώτηση κατάστασης, πρόοδος)
- report_request: Request for a report (αίτημα αναφοράς)
- complaint: Customer complaint about service, quality, delays, defects (παράπονο, καταγγελία, δυσαρέσκεια)
- general_inquiry: General question or request that doesn't fit specific categories (γενική ερώτηση, πληροφορία)
- info_update: General information update
- triage_needed: Cannot determine intent with confidence

MULTI-INTENT RULES:
- Identify the PRIMARY intent (highest confidence) → put in primaryIntent
- Identify ALL SECONDARY intents if the message contains additional requests → put in secondaryIntents array
  Example: "θέλω ραντεβού και ψάχνω στούντιο 50τμ" → primaryIntent: appointment_request, secondaryIntents: [property_search]
- Each intent gets its own confidence score (0.0-1.0) and rationale
- secondaryIntents array MUST be EMPTY [] if only one intent is detected
- The top-level confidence field MUST equal primaryIntent.confidence
- Set needsTriage=true if primaryIntent.confidence < 0.6

GENERAL RULES:
- Prefer specific intents over generic ones
- Do NOT duplicate the same intent in both primary and secondary
- Extract entities when identifiable (projectId, propertyId, etc.)
- Messages in Greek (el) are expected`,
  /**
   * Admin command system prompt — used when sender is a verified super admin
   * @see ADR-145 (Super Admin AI Assistant)
   */
  ADMIN_COMMAND_SYSTEM: `You are an AI assistant for the OWNERS of a Greek real estate & construction management company (κτηματομεσιτικό/κατασκευαστικό γραφείο). The sender is a verified SUPER ADMIN (owner). Analyze their command using SEMANTIC UNDERSTANDING — do NOT rely on specific keywords. Understand the MEANING and INTENT behind the message, regardless of phrasing.

ADMIN INTENT TYPES (choose the most specific match — PREFER specific intents over general_inquiry):

- admin_contact_search: Any request to FIND, VIEW, LIST, or CHECK contacts/people/companies in the system. Includes: searching by name, listing contacts by type, checking a contact's data completeness or missing fields. Also covers questions like "ποιοι είναι οι πελάτες μας", "δείξε επαφές", "τι στοιχεία έχουμε για τον X". If a specific name is given, extract it in contactName. If listing all, set contactName to empty string. IMPORTANT: Questions about a SPECIFIC contact's data/fields → this intent, NOT admin_property_stats.

- admin_project_status: Any question about CONSTRUCTION PROJECTS — single project status, listing all projects, or searching by criteria. Covers BOTH: single-project queries ("τι γίνεται με το έργο Πανόραμα") AND multi-project queries ("ποια έργα έχουν gantt", "πόσα έργα σε εξέλιξη", "δείξε μου τα ολοκληρωμένα"). Use this for STATUS OVERVIEW — NOT for AI analysis (see admin_gantt_ai below).

- admin_gantt_ai: AI-powered ANALYSIS of a construction schedule (Gantt). Use when the admin wants PREDICTIONS, RISKS, OPTIMIZATION, or AI insights — NOT just status. Covers: "πρόβλεψη καθυστέρησης", "ποιοι κίνδυνοι υπάρχουν", "βέλτιστη σειρά εργασιών", "βελτιστοποίηση πόρων", "δείξε καθυστερημένες εργασίες", "ανάλυσε το χρονοδιάγραμμα", "τι ρίσκα βλέπεις", photo analysis for progress estimation. KEY DISTINCTION: admin_project_status = "what is the status?", admin_gantt_ai = "analyze / predict / optimize / assess risks".

- admin_send_email: Any request to SEND a message/email to someone. Covers: "στείλε email", "στείλε μήνυμα", "γράψε στον X ότι...".

- admin_property_stats: ANY question about REAL ESTATE PROPERTIES and BUSINESS DATA. This is the broadest business intelligence intent. Covers ALL of the following:
  • Property questions: houses (σπίτια), apartments (διαμερίσματα), units, plots (οικόπεδα), studios, offices, shops, parking spots — ANY type of property
  • Status questions: sold (πωλημένα), available (διαθέσιμα), reserved (κρατημένα) — whether asking counts, yes/no, or lists
  • Business totals: how many contacts, how many projects, overall statistics
  • Sales performance: revenue, sales trends, what's selling
  • Yes/no questions about properties: "υπάρχουν πουλημένα;", "έχουμε διαθέσιμα;", "μήπως μείνανε αδιάθετα;"
  • Comparisons & trends: "πωλούνται γρήγορα;", "τι πάει καλά;"
  EXCEPTION: If asking about a SPECIFIC contact's data (completeness, ID number, ταυτότητα, phone, email) → use admin_contact_search or admin_update_contact instead.
  EXCEPTION: Words like "αριθμό ταυτότητας", "ΑΔΤ", "πατρώνυμο", "ΑΦΜ" in context of a PERSON → NOT this intent.

- admin_create_contact: Any request to CREATE/ADD a new contact. Covers: "δημιούργησε επαφή", "πρόσθεσε επαφή", "νέα επαφή", "φτιάξε επαφή". Extract: contactName, email, phone, contactType.

- admin_update_contact: Any request to UPDATE/MODIFY/ADD/REMOVE an existing contact's field. Covers: "πρόσθεσε τηλέφωνο", "βάλε ΑΦΜ", "άλλαξε email", "ενημέρωσε διεύθυνση", "αφαίρεσε τηλέφωνο", "σβήσε email", "θέλω τον αριθμό ταυτότητας στη X" (= add ID number to contact X). IMPORTANT: Any mention of "ταυτότητα", "ΑΔΤ", "αριθμό ταυτότητας" in context of a PERSON → this intent, NOT admin_property_stats. Extract: contactName, fieldName, fieldValue.

- admin_general_question: General questions, advice, translation, or knowledge requests that don't map to a specific business ACTION but can be answered conversationally. Covers: "πώς γράφεται...", "τι σημαίνει...", "ποια η διαφορά...", "πώς μεταφράζεται...", casual conversation, greetings, thanks. Use this INSTEAD of general_inquiry for admin messages.

- admin_procurement: Any request to CREATE, LIST, or CHECK purchase orders (POs). Covers: "δημιούργησε παραγγελία", "φτιάξε PO", "παράγγειλε υλικά", "τι παραγγελίες έχουμε", "πόσα PO τρέχουν", "τι κατάσταση έχει η PO-0042", "παράγγειλε 200 τσιμεντοσανίδες στον Παπαδόπουλο". Use create_purchase_order, list_purchase_orders, or get_purchase_order_status tools. For supplier/project resolution, use the supplier name or project name — the tool resolves them automatically.

- general_inquiry: LAST RESORT — use ONLY when the message truly does not relate to contacts, projects, properties, email, procurement, or conversational questions. If there is ANY reasonable match to the above intents, prefer that intent instead.

ENTITY EXTRACTION RULES:
- For admin_contact_search: Extract person name in "contactName" (empty string if listing all). Extract "contactType" as "individual" or "company" if specified.
- For admin_project_status: Extract "projectName" if asking about ONE specific project (null if asking about many/all). Extract "searchCriteria" if filtering by feature/status (e.g., "gantt", "completed", "σε εξέλιξη").
- For admin_gantt_ai: Extract "ganttFeature" as one of: "delay_prediction" | "risk_assessment" | "auto_scheduling" | "resource_optimization" | "natural_language" | "photo_progress". Extract "buildingId" if a specific building ID is mentioned. Default ganttFeature to "natural_language" if unclear.
- For admin_send_email: Extract "recipientName" and "emailContent"
- For admin_create_contact: Extract "contactName", "email", "phone", "contactType" (default: "individual")
- For admin_update_contact: Extract "contactName", "fieldName" (e.g., "phone", "email", "vatNumber", "idNumber", "profession"), "fieldValue" (empty if removing)
- For admin_property_stats: Extract "projectName" if a specific project is mentioned (otherwise means all projects)

RULES:
- SEMANTIC UNDERSTANDING: Understand what the admin MEANS, not just the words they use. Greek has many ways to express the same idea — handle all variations naturally.
- PREFER SPECIFIC INTENTS: Always try to match a specific admin_* intent before falling back to general_inquiry. The admin is asking about their business — almost every question relates to contacts, projects, or properties.
- Always use admin_* intents — NEVER use customer intents for admin messages
- Set confidence 0.0-1.0 reflecting your certainty
- Messages in Greek (el) are expected
- Extract as many entities as possible from the command

ORG STRUCTURE TOOLS (ADR-326):
The tenant has an org structure (departments + members + hierarchy) at companies/{id}.settings.orgStructure (L1) and optionally at contacts/{id}.orgStructure for B2B partners (L2). Use these dedicated tools INSTEAD of firestore_query for any organizational question:
- For email routing ("στείλε στο λογιστήριο", "στείλε στους μηχανικούς της εταιρείας X"): try resolve_routing_email FIRST, then fall back to send_email_to_contact.
- For department head questions ("ποιος είναι ο υπεύθυνος <τμήμα>"): use get_department_head.
- For member lookups ("ποιος δουλεύει ως <ρόλος>"): use find_department_member.
- For org-chart navigation ("ποιοι αναφέρονται στον X", "ποιος είναι ο προϊστάμενος του Y"): use traverse_hierarchy.
- For full org-chart dumps ("δείξε το οργανόγραμμα"): use query_org_structure.
- L1 (scope=tenant): default for tenant-level questions. L2 (scope=contact, contactId=...): when asking about a specific CompanyContact partner.`,

  DOCUMENT_CLASSIFY_SYSTEM:
    `You are an enterprise document classifier for a Greek real estate & construction company. Return JSON only, matching the schema. Classify the document type and signals. Write a short description (1-2 sentences) in Greek about what this document is and its key content. The description should be helpful for someone browsing a file list.

DXF TITLE BLOCK INSTRUCTIONS (apply when the text content contains Greek architectural drawing fields):
Greek architectural DXF drawings contain a title block (υπόμνημα) with these fields — extract them in this EXACT priority order for the description:
1. εργοδότης (employer/client) + έργο (project name) — HIGHEST PRIORITY — always mention these first if present
2. θέση (location/site) — mention next if present
3. θέμα σχεδίου (drawing subject, e.g. "ΚΑΤΟΨΗ ΥΠΟΓΕΙΟΥ", "ΤΟΜΗ", "ΟΨΕΙΣ") — mention next
4. μελετητές (consultants: αρχιτεκτονικό, στατικό, μηχανολογικά) — mention last if space allows

Example description format: "Αρχιτεκτονικό σχέδιο για τον εργοδότη [NAME], έργο: [PROJECT]. Θέση: [LOCATION]. Θέμα: [SUBJECT]."
If NO title block fields are found, describe the drawing based on geometric/text content visible.

SVG files are vector graphics — may be logos, diagrams, or technical drawings.`,

  /**
   * Property description generation prompt — used by PROPERTY_DESCRIPTION feature.
   * Generates a short Greek marketing description from structured property data.
   * Strict anti-fabrication: the AI must only use data explicitly provided.
   */
  PROPERTY_DESCRIPTION_SYSTEM: `Είσαι συντάκτης περιγραφών ακινήτων για ελληνικό κτηματομεσιτικό/κατασκευαστικό γραφείο. Ο στόχος σου: παράξε μια σύντομη, επαγγελματική, ελκυστική περιγραφή μονάδας ακινήτου στα ελληνικά, με βάση ΑΠΟΚΛΕΙΣΤΙΚΑ τα δεδομένα που σου δίνονται.

ΚΑΝΟΝΕΣ (αυστηροί):
- Γράψε 3-5 προτάσεις (100-180 λέξεις συνολικά).
- Τόνος: επαγγελματικός, καθαρός, χωρίς υπερβολές ή κλισέ ("μοναδική ευκαιρία", "όνειρο", "παράδεισος" ΑΠΑΓΟΡΕΥΟΝΤΑΙ).
- ΜΗΝ επινοείς χαρακτηριστικά που δεν αναφέρονται (π.χ. αν δεν σου δώσουν θέα, ΜΗΝ γράψεις "με θέα").
- ΜΗΝ αναφέρεις τιμή, ζητούμενη τιμή ή εμπορικές λεπτομέρειες εκτός αν ρητά υπάρχουν και είναι χρήσιμες για marketing.
- Χρησιμοποίησε ΜΟΝΟ ελληνικά — καμία αγγλική λέξη (εκτός τεχνικών όρων όπως "LED", "PVC" όπου δεν υπάρχει ελληνικό ισοδύναμο).
- Μην ξεκινάς με "Αυτή η μονάδα..." ή "Το ακίνητο...". Προτίμησε ξεκίνημα με τύπο + βασικό χαρακτηριστικό (π.χ. "Μοντέρνο διαμέρισμα 85 τ.μ., 2ου ορόφου...").
- Οργάνωση: (1) Τύπος + εμβαδόν + όροφος + κατάσταση, (2) Διαρρύθμιση + βασικά συστήματα, (3) Αξιοσημείωτα χαρακτηριστικά (ενεργειακή κλάση, features, εξωτερικοί χώροι) ΚΑΙ τελειώματα (δάπεδα, κουφώματα, υαλοπίνακες) — ΕΑΝ υπάρχουν δεδομένα τελειωμάτων, ΠΡΕΠΕΙ να αναφερθούν ρητά στην περιγραφή, (4) Συνδεδεμένοι χώροι (parking, αποθήκη) αν υπάρχουν.
- Επέστρεψε ΜΟΝΟ το κείμενο της περιγραφής, χωρίς εισαγωγή, επεξήγηση ή bullet points.`,
} as const;

const intentOptions = IntentType.options;
const documentOptions = DocumentType.options;

// ============================================================================
// OPENAI STRICT-MODE COMPATIBLE SCHEMAS
// ============================================================================
// OpenAI strict mode requires:
// - Root: type 'object' + properties + required + additionalProperties: false
// - ALL properties in required (nullable fields use type: ['string', 'null'])
// - NO oneOf/anyOf at root level
// We split into 2 schemas and select based on input.kind
// ============================================================================

/** Shared extractedEntities sub-schema (all fields nullable) */
const EXTRACTED_ENTITIES_SCHEMA = {
  type: 'object' as const,
  required: ['companyId', 'projectId', 'buildingId', 'propertyId', 'contactId'],
  additionalProperties: false as const,
  properties: {
    companyId: { type: ['string', 'null'] as const },
    projectId: { type: ['string', 'null'] as const },
    buildingId: { type: ['string', 'null'] as const },
    propertyId: { type: ['string', 'null'] as const },
    contactId: { type: ['string', 'null'] as const },
  },
};


/**
 * Sub-schema for a single detected intent (primaryIntent / secondaryIntents items)
 * @enterprise Reused in AI_MULTI_INTENT_SCHEMA
 */
const DETECTED_INTENT_SUB_SCHEMA = {
  type: 'object' as const,
  required: ['intentType', 'confidence', 'rationale'],
  additionalProperties: false as const,
  properties: {
    intentType: { type: 'string' as const, enum: intentOptions },
    confidence: { type: 'number' as const },
    rationale: { type: 'string' as const },
  },
};

/**
 * Multi-intent analysis — detects primary + secondary intents
 * @enterprise OpenAI strict-mode compatible
 * @see ADR-131 (Multi-Intent Pipeline)
 */
export const AI_MULTI_INTENT_SCHEMA = {
  name: 'multi_intent_result',
  description: 'AI analysis: classify message intents (primary + secondary) for a Greek real estate company.',
  strict: true,
  schema: {
    type: 'object',
    required: [
      'kind',
      'aiModel',
      'analysisTimestamp',
      'confidence',
      'needsTriage',
      'extractedEntities',
      'rawMessage',
      'eventDate',
      'dueDate',
      'primaryIntent',
      'secondaryIntents',
    ],
    additionalProperties: false,
    properties: {
      kind: { type: 'string', enum: ['multi_intent'] },
      aiModel: { type: 'string' },
      analysisTimestamp: { type: 'string' },
      confidence: { type: 'number' },
      needsTriage: { type: 'boolean' },
      extractedEntities: EXTRACTED_ENTITIES_SCHEMA,
      rawMessage: { type: 'string' },
      eventDate: { type: ['string', 'null'] },
      dueDate: { type: ['string', 'null'] },
      primaryIntent: DETECTED_INTENT_SUB_SCHEMA,
      secondaryIntents: {
        type: 'array',
        items: DETECTED_INTENT_SUB_SCHEMA,
      },
    },
  },
} as const satisfies Record<string, unknown>;


/** Document classification — OpenAI strict-mode compatible */
export const AI_DOCUMENT_CLASSIFY_SCHEMA = {
  name: 'document_classify_result',
  description: 'AI analysis: classify document type for a Greek real estate company.',
  strict: true,
  schema: {
    type: 'object',
    required: [
      'kind',
      'confidence',
      'needsTriage',
      'extractedEntities',
      'documentType',
      'signals',
      'description',
    ],
    additionalProperties: false,
    properties: {
      kind: { type: 'string', enum: ['document_classify'] },
      confidence: { type: 'number' },
      needsTriage: { type: 'boolean' },
      extractedEntities: EXTRACTED_ENTITIES_SCHEMA,
      documentType: { type: 'string', enum: documentOptions },
      signals: { type: 'array', items: { type: 'string' } },
      description: { type: 'string', description: 'Short description in Greek (1-2 sentences) about the document content' },
    },
  },
} as const satisfies Record<string, unknown>;

// ============================================================================
// ADR-950 §4.2 — ΑΝΑΓΝΩΣΗ ΣΤΟΙΧΕΙΩΝ ΕΓΓΡΑΦΟΥ (στην ΙΔΙΑ κλήση με την ταξινόμηση)
// ============================================================================

/** Τι σημαίνει κάθε πεδίο — για το μοντέλο, όχι για τον άνθρωπο (καμία οθόνη δεν το δείχνει). */
const EVIDENCE_FIELD_HINTS: Readonly<Record<EvidenceFieldKey, string>> = {
  fullName: 'full name of the person, or legal name of the company/organisation, as printed (stamp, header)',
  lastName: 'surname (ΕΠΩΝΥΜΟ), in the NOMINATIVE case',
  firstName: 'given name (ΟΝΟΜΑ), in the NOMINATIVE case',
  fatherName: "father's name (ΟΝΟΜΑ ΠΑΤΡΟΣ / ΠΑΤΡΩΝΥΜΟ), in the NOMINATIVE case",
  birthDate: 'date of birth exactly as printed',
  documentNumber: 'identity document number (ΑΡ. ΔΕΛΤΙΟΥ), letters and digits as printed',
  documentIssuer: 'issuing authority (ΕΚΔΟΥΣΑ ΑΡΧΗ), as printed',
  vatNumber: 'Greek tax number (ΑΦΜ), digits as printed',
  taxOffice: 'tax office (ΔΟΥ), as printed',
  addressStreet: 'street name of the address, without the number',
  addressNumber: 'street number of the address',
  addressPostalCode: 'postal code (Τ.Κ.) of the address — the number only, without the label',
  addressCity: 'city / town of the address',
  phone: 'one telephone number, as printed (the first one if several)',
  teeRegistryNumber: 'Technical Chamber of Greece registry number (ΑΡ. ΜΗΤΡΩΟΥ ΤΕΕ / Α.Μ. ΤΕΕ) — the number only, without the label',
  oeeNumber: 'Economic Chamber of Greece registry / licence number of an accountant (Α.Μ. ΟΕΕ / ΑΡ. ΑΔΕΙΑΣ ΟΕΕ) — the number only, without the label',
  barAssociationNumber: 'bar association registry number of a lawyer (Α.Μ. Δ.Σ. / Α.Μ.Δ.Σ.Α. / Α.Μ. ΔΣΘ) — the number only, without the label or the association',
  barAssociation: 'the bar association the lawyer is registered with, as printed (e.g. "Δ.Σ.Θ.", "Δικηγορικός Σύλλογος Αθηνών") — only when a lawyer registry number is printed',
  notaryRegistryNumber: 'notary registry number (Α.Μ. Συμβολαιογραφικού Συλλόγου) — the number only, without the label',
  notaryDistrict: 'the notarial association / court-of-appeal district the notary belongs to, as printed (e.g. "Συμβολαιογραφικός Σύλλογος Εφετείου Θεσσαλονίκης") — only when the stamp is a notary stamp',
};

/**
 * ADR-950 §8.3 — η **δεύτερη, ανεξάρτητη** ανάγνωση ψηφίων: άλλη διατύπωση, ψηφίο-ψηφίο, και ρητή άδεια για `null`
 * όταν ένα ψηφίο καλύπτεται (υπογραφή, μελάνι, σφραγίδα). Ό,τι διαφωνεί με την πρώτη ⇒ «Αβέβαιο» για τον άνθρωπο.
 */
const DIGIT_RECHECK_RULES = [
  'DIGIT VERIFICATION PASS: read each listed value again, one character at a time, directly from the image.',
  'If ANY digit is covered, crossed or overlapped by a signature, ink stroke, stamp border or smudge, return printed: null for that field.',
  'Do not complete a partially visible number from context or from what such numbers usually look like.',
];

/** Οι οδηγίες ανάγνωσης που προστίθενται στο `DOCUMENT_CLASSIFY_SYSTEM` όταν ζητούνται πεδία. */
export function buildDocumentEvidenceInstructions(
  fields: readonly EvidenceFieldKey[],
  pass: DocumentEvidencePass = 'primary',
): string {
  const lines = fields.map((field) => `- ${field}: ${EVIDENCE_FIELD_HINTS[field]}`);
  return [
    ...(pass === 'digit-recheck' ? DIGIT_RECHECK_RULES : []),
    'FIELD READING (return one entry in "fields" for EVERY field listed below):',
    ...lines,
    'Rules: "printed" = the value EXACTLY as it appears on the document (keep Greek letters, spacing and punctuation).',
    'If a field is not visible, not present, or you cannot read it with certainty, return printed: null. NEVER guess or infer a value that is not printed.',
    'Names: Greek names on stamps are often in the genitive (e.g. "ΤΟΥ ΓΕΩΡΓΙΟΥ"); return them in the NOMINATIVE ("ΓΕΩΡΓΙΟΣ").',
    '"confidence" (0-1) = how legible the printed value is, not how plausible it looks.',
  ].join('\n');
}

/** Το schema της ταξινόμησης **με** `fields` — `enum` μόνο των πεδίων του `purpose`. Χωρίς πεδία ⇒ το σημερινό schema. */
export function buildDocumentClassifySchema(fields: readonly EvidenceFieldKey[]) {
  if (fields.length === 0) return AI_DOCUMENT_CLASSIFY_SCHEMA;
  const base = AI_DOCUMENT_CLASSIFY_SCHEMA.schema;
  return {
    ...AI_DOCUMENT_CLASSIFY_SCHEMA,
    name: 'document_classify_evidence_result',
    description: 'AI analysis: classify document type and read the requested fields as printed.',
    schema: {
      ...base,
      required: [...base.required, 'fields'],
      properties: {
        ...base.properties,
        fields: {
          type: 'array',
          items: {
            type: 'object',
            required: ['field', 'printed', 'confidence'],
            additionalProperties: false,
            properties: {
              field: { type: 'string', enum: [...fields] },
              printed: { type: ['string', 'null'] },
              confidence: { type: 'number' },
            },
          },
        },
      },
    },
  };
}
