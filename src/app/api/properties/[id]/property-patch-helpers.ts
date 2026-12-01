/**
 * Pure helpers for the Property PATCH handler.
 *
 * Extracts multi-level validation/aggregation, update-data building,
 * and cancellation detection so that route.ts stays lean.
 *
 * @module api/properties/[id]/property-patch-helpers
 * @see ADR-236 (Multi-level floors)
 * @see ADR-249 (Field locking)
 */

import { z } from 'zod';
import { ApiError } from '@/lib/api/ApiErrorHandler';
import { deriveMultiLevelFields } from '@/services/multi-level.service';
import { PUBLISHED_MEDIA_LIMIT } from '@/services/upload/utils/storage-path-public-shelf';
import { MARKETING_AUDIENCES } from '@/constants/marketing-audiences';
import { photoFocalPointSchema, type PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { declaredCaptureSpotsSchema, type CaptureDeclaration } from '@/lib/listings/photo-capture-spot';
import { declaredFloorplanNorthSchema } from '@/lib/listings/floorplan-north';
import { declaredCaptionsSchema, type PhotoCaption } from '@/lib/listings/photo-caption';
import { orientationProposalSchema, type OrientationProposal } from '@/lib/property/orientation-proposal';
import { parseLegacyFloor } from '@/lib/floor/floor-ref';
import { RETIRED_STATUSES } from '@/lib/firestore/trashed-status';
import { storedCommonChargesSchema } from '@/lib/common-charges/common-charges';
import { storedEnergyCertificateSchema } from '@/lib/energy-certificate/energy-certificate';
import { documentAfterMergePatch, withMergePatchDeletes } from '@/lib/firestore/merge-patch-deletes';

// ============================================================================
// SCHEMA + TYPES (re-exported so route.ts can import from here)
// ============================================================================

/** Zod schema for the PATCH request body. */
export const PropertyPatchSchema = z.object({
  name: z.string().max(500).optional(),
  type: z.string().max(50).optional(),
  // 🛡️ ADR-281 · ADR-329 §3.9: κάδος και αρχείο ΔΕΝ γράφονται από εδώ. Οι μεταβάσεις κύκλου
  //    ζωής ζουν στη μηχανή (`soft-delete-engine`): εκεί γίνονται ο έλεγχος αναφορών, το
  //    `previousStatus` και η γραμμή ιστορικού. Ένα ωμό `status: 'deleted'` τα προσπερνούσε όλα.
  status: z
    .string()
    .max(50)
    .refine((value) => !RETIRED_STATUSES.includes(value), {
      message: 'Lifecycle status is managed by the trash/archive endpoints',
    })
    .optional(),
  // ADR-903 — `Property.floor` είναι ΑΚΕΡΑΙΟΣ. Κείμενο γίνεται δεκτό μόνο αν το λύνει ο ΕΝΑΣ parser
  // σε αριθμό («2», «Ισόγειο»)· «Πυλωτή χωρίς αριθμό» ή άγνωστο ⇒ 400, ποτέ σιωπηλό 0.
  floor: z.union([z.string().max(50), z.number().int()]).nullable().optional().superRefine((value, ctx) => {
    if (typeof value !== 'string' || value.trim() === '') return;
    if (typeof parseLegacyFloor(value)?.number !== 'number') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Unrecognised floor' });
    }
  }),
  floorId: z.string().max(128).nullable().optional(),
  // ADR-903 §6 — το είδος ορόφου είναι **παράγωγο** του `floorId` (το γράφει ο server)· με
  // `.passthrough()` θα περνούσε σιωπηλά ⇒ ρητό 400.
  floorKind: z.undefined(),
  area: z.number().min(0).max(999_999).nullable().optional(),
  price: z.number().min(0).max(999_999_999).nullable().optional(),
  // ADR-249 §7.8 — `null` = «σβήσε» (RFC 7396): η φόρμα στέλνει μόνο ό,τι άλλαξε, και ό,τι άδειασε φεύγει ως `null`.
  description: z.string().max(5000).nullable().optional(),
  buildingId: z.string().max(128).nullable().optional(),
  projectId: z.string().max(128).nullable().optional(),
  companyId: z.string().max(128).nullable().optional(),
  isMultiLevel: z.boolean().optional(),
  /**
   * **Η πράξη σειράς του γραφείου** — ταυτότητες `FileRecord.id` στη δηλωμένη σειρά
   * (ADR-841 §7 Α14.7).
   *
   * 🔴 **ΓΡΑΜΜΕΝΟ ΡΗΤΑ ΕΠΕΙΔΗ ΤΟ ΣΧΗΜΑ ΕΙΝΑΙ `.passthrough()`** *(Α14.7.5)*. Χωρίς αυτή
   * τη γραμμή το πεδίο θα περνούσε **χωρίς κανέναν έλεγχο** τύπου, μήκους ή
   * περιεχομένου — ο μόνος φρουρός από κάτω είναι η λίστα **άρνησης** πέντε ονομάτων
   * του `FORBIDDEN_FIELDS`, που δεν λέει τίποτα για σχήμα.
   *
   * ⚠️ **Το άνω όριο είναι το ΥΠΑΡΧΟΝ `PUBLISHED_MEDIA_LIMIT`, όχι νέος αριθμός**
   * *(Α14.4: το όριο είναι **ένα**)*: δήλωση μεγαλύτερη από όσα μπορούν να φύγουν δεν
   * έχει τι να τακτοποιήσει.
   */
  publishedMediaOrder: z
    .array(z.string().min(1).max(128))
    .max(PUBLISHED_MEDIA_LIMIT)
    .optional(),
  /**
   * **Οι δηλωμένες κατόψεις της αγγελίας** — ταυτότητες `FileRecord.id` (ADR-841 §7 Α17.7).
   *
   * 🔴 **ΙΔΙΟ ΣΧΗΜΑ, ΔΙΑΦΟΡΕΤΙΚΟ ΒΑΡΟΣ**: το `publishedMediaOrder` **δεν μπορεί να
   * δημοσιεύσει τίποτα**· αυτό **μπορεί**. Γι' αυτό η γραμμή είναι εξίσου ρητή — και ο
   * φρουρός `classification: 'public'` παραμένει **ανέγγιχτος** στον κανόνα *(Α17.7.4)*.
   *
   * ⚠️ **Ίδιο άνω όριο, το ΥΠΑΡΧΟΝ**: το ράφι είναι **ένα** και το όριό του **συνολικό**
   * *(Α17.7.5)* — δήλωση μεγαλύτερη από όσα χωρούν δεν έχει τι να δημοσιεύσει.
   */
  publishedFloorplans: z
    .array(z.string().min(1).max(128))
    .max(PUBLISHED_MEDIA_LIMIT)
    .optional(),
  /**
   * **Το κοινό της αγγελίας** (ADR-864 §5.1) — κλειστό λεξιλόγιο, δεμένο στη ρίζα (CHECK 3.73).
   *
   * 🔴 **Ρητό επειδή το σχήμα είναι `.passthrough()`** — ίδιο σκεπτικό με το
   * `publishedMediaOrder`: χωρίς τη γραμμή, μια άγνωστη λέξη θα γραφόταν και η πύλη θα την
   * ερμήνευε σιωπηλά ως `public`. Η ίχνωση (`PROPERTY_TRACKED_FIELDS`) και η επαναπροβολή
   * (`republishPublicProjection`) είναι **ήδη** στη διαδρομή — Α2 χωρίς νέο κώδικα.
   */
  marketingAudience: z.enum(MARKETING_AUDIENCES).optional(),
  /**
   * 🎯 **Τα σημεία εστίασης του γραφείου** — `FileRecord.id` → `{x,y}` ∈ [0,1] (ADR-880).
   *
   * 🔴 **Ρητό επειδή το σχήμα είναι `.passthrough()`** — ίδιο σκεπτικό με το `publishedMediaOrder`:
   * χωρίς τη γραμμή, ένα σημείο `{x: 7}` θα γραφόταν αυτούσιο. Όπως η σειρά, **δεν δημοσιεύει τίποτα**·
   * το όριο είναι το **υπάρχον** `PUBLISHED_MEDIA_LIMIT` (σημεία για περισσότερα αρχεία απ' όσα φεύγουν
   * δεν έχουν τι να κόψουν). Η επαναπροβολή είναι **ήδη** στη διαδρομή.
   */
  publishedMediaFocalPoints: z
    .record(z.string().min(1).max(128), photoFocalPointSchema)
    .refine((points) => Object.keys(points).length <= PUBLISHED_MEDIA_LIMIT)
    .optional(),
  /**
   * 📍 **Τα σημεία λήψης του γραφείου** — `FileRecord.id` φωτογραφίας → θέση/κατεύθυνση/πεδίο πάνω σε
   * δηλωμένη κάτοψη (ADR-897). Ρητό για τον ίδιο λόγο με το `publishedMediaFocalPoints`, με το **ίδιο**
   * όριο. Η διασταύρωση *«είναι η κάτοψη δηλωμένη;»* γίνεται στην **προβολή**, όχι εδώ: η δήλωση
   * κατόψεων αλλάζει ανεξάρτητα, και σημείο σε κάτοψη που αποσύρθηκε πρέπει να **επιβιώνει** ώστε να
   * ξαναφανεί αν η κάτοψη επιστρέψει.
   */
  publishedPhotoCaptureSpots: declaredCaptureSpotsSchema(PUBLISHED_MEDIA_LIMIT).optional(),
  /**
   * 🧭 **Ο βορράς ανά κάτοψη** — `FileRecord.id` κάτοψης → `[0, 2π)` (ADR-897 Φ5.2). Ίδιο όριο, ίδια λογική
   * επιβίωσης με τα σημεία λήψης· ο χώρος εργασίας το στέλνει **στο ίδιο PATCH** με εκείνα (ατομικά).
   */
  publishedFloorplanNorth: declaredFloorplanNorthSchema(PUBLISHED_MEDIA_LIMIT).optional(),
  /**
   * 🏷️ **Οι λεζάντες των φωτογραφιών του γραφείου** — `FileRecord.id` → είδος και/ή κείμενο (`lib/listings/photo-caption`).
   * Ρητό για τον ίδιο λόγο με το `publishedMediaFocalPoints` (το σχήμα είναι `.passthrough()`), με το **ίδιο** όριο.
   * Όπως εκείνο, **δεν δημοσιεύει τίποτα** — λέει μόνο τι γράφει κάτω από ό,τι ήδη φεύγει.
   */
  publishedPhotoCaptions: declaredCaptionsSchema(PUBLISHED_MEDIA_LIMIT).optional(),
  /**
   * 🧭 **Η πρόταση προσανατολισμού** (ADR-937) — από την κάτοψη ή τον χάρτη. Ρητό επειδή το σχήμα είναι
   * `.passthrough()`. **Δεν** αγγίζει το `orientations` (το δηλωμένο)· `null` = απόρριψη της πρότασης.
   */
  orientationProposal: orientationProposalSchema.nullable().optional(),
  /**
   * **Τα κοινόχρηστα** (ADR-777 §8.93) — ολόκληρο το μπλοκ, όπως το στέλνει η φόρμα.
   *
   * 🔴 **Ρητό επειδή το σχήμα είναι `.passthrough()`** — ίδιο σκεπτικό με το `publishedMediaOrder`: χωρίς αυτή τη
   * γραμμή ένα αρνητικό ποσό ή άγνωστη παροχή θα έφτανε αυτούσιο στο έγγραφο, και από εκεί στη δημόσια αγγελία.
   * Το `transform` το περνά από τον ΕΝΑΝ αναγνώστη ⇒ ό,τι γράφεται είναι ήδη κανονικοποιημένο. `null` = «σβήσε το
   * μπλοκ» (ADR-249 §7.8): το `transform` δεν τρέχει, τη διαγραφή την κάνει το {@link firestoreUpdateOf}.
   */
  commonCharges: storedCommonChargesSchema.nullable().optional(),
  /**
   * **Το ενεργειακό πιστοποιητικό** (ADR-777 §8.94) — ολόκληρο το μπλοκ, όπως το στέλνει η φόρμα.
   *
   * 🔴 **Ρητό επειδή το σχήμα είναι `.passthrough()`**: ως τώρα το `energy` περνούσε **χωρίς κανέναν έλεγχο** — μια
   * κλάση «Z» ή 40.000 kWh/m² θα έφτανε αυτούσια στο έγγραφο. Το `transform` το περνά από τον ΕΝΑΝ αναγνώστη· η
   * διαδρομή το γράφει μέσω του `energyDeclarationPatch`, μαζί με την αξίωσή του — και το `null` («σβήσε το ΠΕΑ»)
   * περνά από τον ΙΔΙΟ δρόμο: φεύγει η αξίωση, επιβιώνουν τα πεδία του παλιού σχήματος (ADR-249 §7.8).
   */
  energy: storedEnergyCertificateSchema.nullable().optional(),
  /**
   * **Το «διαθέσιμο από» της μονάδας** (ADR-919 §11) — ως **πρόθεση**, όχι ως γεγονός.
   *
   * 🔴 **Ρητό επειδή το σχήμα είναι `.passthrough()`**: χωρίς φρουρό, ένα `inferred` με πλαστό `confirmedAt` θα
   * γραφόταν αυτούσιο και θα δημοσιευόταν ως υπόσχεση (Α7). ⚠️ **Ο φρουρός ΔΕΝ είναι εδώ, επίτηδες**: η κρίση
   * χρειάζεται την **αποθηκευμένη** τιμή (αμετάβλητη επαναποστολή = τίποτα · αλλαγμένο γεγονός = πλαστογραφία), και το
   * σχήμα δεν τη βλέπει. Την κάνει η διαδρομή, μέσω του `availabilityDeclarationPatch` (ΕΝΑΣ φρουρός και για τους δύο
   * γραφείς)· άκυρο ⇒ 400.
   */
  availabilityDeclaration: z.unknown().optional(),
  /**
   * 🔒 **Οι αξιώσεις νομιμότητας ΔΕΝ γράφονται από τον πελάτη** (ADR-838 · ADR-777 §8.94). Με `.passthrough()` ένα
   * `legality: [{ tier: 'registry-verified', … }]` θα γραφόταν αυτούσιο και θα έβγαινε στη δημόσια αγγελία ως
   * επαληθευμένο ⇒ ρητό 400, όπως το `floorKind`. Τις γράφει **μόνο** ο server, από δήλωση με προέλευση.
   */
  legality: z.undefined(),
  _v: z.number().int().optional(),
}).passthrough();

export interface PropertyMutationResult {
  id: string;
  _v?: number;
}

export interface PropertyLevelPayload {
  floorId: string;
  floorNumber: number;
  name: string;
  isPrimary: boolean;
}

/** Property PATCH body — core fields explicitly typed, extended fields passed through */
export interface PropertyPatchPayload extends Record<string, unknown> {
  name?: string;
  type?: string;
  status?: string;
  floor?: string | number;
  area?: number;
  price?: number;
  description?: string | null;
  buildingId?: string | null;
  projectId?: string | null;
  companyId?: string | null;
  companyName?: string;
  projectName?: string;
  // ADR-236: Multi-level fields
  isMultiLevel?: boolean;
  levels?: PropertyLevelPayload[];
  // ADR-236 Phase 2: Per-level data
  levelData?: Record<string, unknown>;
  // Auto-aggregated fields (set by server from levelData)
  areas?: Record<string, number>;
  layout?: Record<string, number>;
  orientations?: string[];
  /** ADR-841 §7 Α14.7 — η δηλωμένη σειρά των δημόσιων φωτογραφιών της αγγελίας. */
  publishedMediaOrder?: string[];
  /** ADR-841 §7 Α17.7 — οι δηλωμένες κατόψεις της αγγελίας. */
  publishedFloorplans?: string[];
  /** ADR-880 — τα δηλωμένα σημεία εστίασης των φωτογραφιών της αγγελίας. */
  publishedMediaFocalPoints?: Record<string, PhotoFocalPoint>;
  /** ADR-897 — οι δηλώσεις λήψης ανά φωτογραφία (θέση · αποτύπωμα · «δεν έχει θέση», §3.14). */
  publishedPhotoCaptureSpots?: Record<string, CaptureDeclaration>;
  /** ADR-897 Φ5.2 — ο δηλωμένος βορράς ανά κάτοψη. */
  publishedFloorplanNorth?: Record<string, number>;
  /** Οι δηλωμένες λεζάντες των φωτογραφιών της αγγελίας (`lib/listings/photo-caption`). */
  publishedPhotoCaptions?: Record<string, PhotoCaption>;
  /** ADR-937 — η πρόταση προσανατολισμού (κάτοψη/χάρτης)· `null` = απόρριψη. */
  orientationProposal?: OrientationProposal | null;
}

// ============================================================================
// applyMultiLevelDefaults
// ============================================================================

/**
 * ADR-236: Validate and mutate the body for multi-level floors.
 *
 * - Ensures exactly one primary floor when levels.length >= 2
 * - Auto-derives backward-compat fields (floor, floorId, isMultiLevel)
 * - Resets isMultiLevel to false when levels is cleared
 *
 * Mutates `body` in-place (same pattern as the original inline code).
 * @throws {ApiError} if primary-floor constraint is violated
 */
export function applyMultiLevelDefaults(body: PropertyPatchPayload): void {
  if (!Array.isArray(body.levels)) return;

  if (body.levels.length >= 2) {
    const primaryCount = body.levels.filter((l) => l.isPrimary).length;
    if (primaryCount !== 1) {
      throw new ApiError(400, 'Exactly one floor must be marked as primary');
    }
    // Derivation reuses the SSoT helper — no duplicated primary-resolution math.
    const derived = deriveMultiLevelFields(body.levels);
    body.floor = derived.floor;
    body.floorId = derived.floorId;
    body.isMultiLevel = derived.isMultiLevel;
  } else if (body.levels.length === 0) {
    body.isMultiLevel = false;
  }
}

// ============================================================================
// buildUpdateData
// ============================================================================

/** Fields that are NEVER writable via PATCH (security). */
const FORBIDDEN_FIELDS: ReadonlySet<string> = new Set([
  'id', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy',
]);

/**
 * Build the sanitized Firestore update payload from the validated body.
 *
 * - Strips forbidden fields and undefined values
 * - Trims string fields (name, floor, description)
 */
export function buildUpdateData(
  body: PropertyPatchPayload,
  existing: Record<string, unknown>,
): Record<string, unknown> {
  const updateData: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(body)) {
    if (FORBIDDEN_FIELDS.has(key)) continue;
    if (value === undefined) continue;
    updateData[key] = value ?? null;
  }

  if (typeof updateData.name === 'string') {
    updateData.name = (updateData.name as string).trim() || existing.name;
  }
  if (typeof updateData.floor === 'string') {
    // ADR-903 — κανονικοποίηση σε ακέραιο από τον ΕΝΑ parser (το σχήμα έχει ήδη απορρίψει το άλυτο).
    updateData.floor = parseLegacyFloor(updateData.floor)?.number ?? null;
  }
  if (typeof updateData.description === 'string') {
    updateData.description = (updateData.description as string).trim() || null;
  }

  return updateData;
}

// ============================================================================
// CLEARING — RFC 7396 `null` ⇒ διαγραφή πεδίου (ADR-249 §7.8)
// ============================================================================

/**
 * **Τα πεδία-δηλώσεις που σβήνονται** όταν το σώμα τα φέρει ως `null` (RFC 7396 «remove» · Google AIP-134: πεδίο
 * στη μάσκα χωρίς τιμή = «καθάρισε»).
 *
 * 🔑 Για αυτά η **απουσία** είναι η κανονική μορφή του «δεν δηλώθηκε» — οι αναγνώστες τους (`readCommonCharges` ·
 * `readEnergyCertificate` · `sameAreas` · …) δίνουν για απουσία ό,τι και για `null`. Ένα αποθηκευμένο `null` δεν
 * προσθέτει τίποτα ⇒ `FieldValue.delete()`.
 *
 * ⚠️ **Κλειστό σύνολο, επίτηδες — ΟΧΙ «κάθε `null`»**: τα `floor` · `floorId` · `buildingId` · `projectId` · `area` ·
 * `price` αποθηκεύουν `null` ως τιμή *«αποσυνδέθηκε»*, και μια διαγραφή θα τα έβγαζε από ερωτήματα
 * `where(…, '==', null)` (το Firestore δεν ευρετηριάζει απόν πεδίο). Το `levelData` το κατέχει ο normalizer (ADR-236).
 * Είναι τα πεδία που η φόρμα ακινήτου μπορεί να αδειάσει (`property-fields-form-mapper`).
 */
export const PROPERTY_CLEARABLE_FIELDS: ReadonlySet<string> = new Set([
  'description', 'condition', 'areas', 'energy', 'commonCharges',
  'systemsOverride', 'finishes', 'interiorFeatures', 'securityFeatures',
  // ADR-937 — η απόρριψη πρότασης προσανατολισμού: απουσία = «καμία πρόταση» (`readOrientationProposal`).
  'orientationProposal',
]);

const isPropertyClearable = (field: string): boolean => PROPERTY_CLEARABLE_FIELDS.has(field);

/**
 * **Το ΕΝΑ σημείο μετάφρασης** του `null` σε διαγραφή — καλείται **μόνο** στην εγγραφή (`withVersionCheck`).
 *
 * Ως εκείνη τη στιγμή όλη η διαδρομή (κλείδωμα · ιστορικό · προβολή) βλέπει καθαρό `null`, ποτέ το σύμβολο του SDK.
 * Η μετάφραση είναι η κοινή του `lib/firestore/merge-patch-deletes`· εδώ ζει μόνο το **ποια** πεδία.
 */
export function firestoreUpdateOf(updateData: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return withMergePatchDeletes(updateData, isPropertyClearable);
}

/** **Το έγγραφο όπως θα είναι μετά την εγγραφή** — τα σβησμένα πεδία λείπουν, όπως και στο Firestore. */
export function propertyAfterUpdate(
  existing: Readonly<Record<string, unknown>>,
  updateData: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return documentAfterMergePatch(existing, updateData, isPropertyClearable);
}

// ============================================================================
// detectCancellation
// ============================================================================

/**
 * Returns true when the PATCH transitions from sold/reserved to any other status.
 * Used to trigger contact-link deactivation (SPEC-257A).
 */
export function detectCancellation(
  existing: Record<string, unknown>,
  body: PropertyPatchPayload,
): boolean {
  const wasSoldOrReserved =
    existing.commercialStatus === 'reserved' || existing.commercialStatus === 'sold';
  const isNoLongerSoldOrReserved =
    !!body.commercialStatus
    && body.commercialStatus !== 'reserved'
    && body.commercialStatus !== 'sold';
  return wasSoldOrReserved && isNoLongerSoldOrReserved;
}
