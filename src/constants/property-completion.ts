/**
 * =============================================================================
 * SSoT: Property Completion Assessment (Google Profile-Strength Pattern)
 * =============================================================================
 *
 * **Single Source of Truth** για το "how complete is this property?" score.
 * Pure function — σε κάθε call συνθέτει ένα deterministic assessment από
 * `formData` + `mediaCounts` + `levels`, σεβόμενο per-type weights, media
 * thresholds, και operationalStatus gating.
 *
 * **Google pattern references**:
 *   - Google My Business completion score: weighted fields + photo threshold +
 *     "claimed/verified" state gating.
 *   - LinkedIn All-Star profile: fixed per-field weights, missing surfaces as
 *     coaching suggestions.
 *   - Spitogatos/Idealista listing quality: media-heavy, floorplan
 *     differentiator, per-type expectations.
 *
 * **operationalStatus gating** (Batch 27 consistent):
 *   - `draft` → `shouldHide = true`. Denominator παρέχει pesa non sufficiente
 *     per un display meaningful; meter nascosto stile Material Design
 *     progressive-disclosure.
 *   - `under-construction` → finishes/systems/energy exempt from denominator
 *     (identical to Batch 27 suppression logic for missing warnings).
 *     Photos weight halved — shell photos valgono meno di finished photos.
 *     Floorplan peso pieno — κάτοψη exists da permesso οικοδομικής άδειας.
 *   - `inspection`/`maintenance`/`ready` → full scoring.
 *
 * **Bucket colors**:
 *   - `< 40%` → red (κρίσιμα data gaps).
 *   - `40% – 70%` → amber (σχεδόν πλήρες, λίγα ακόμα).
 *   - `> 70%` → green (market-ready).
 *
 * **Layering**: Leaf module — depends on `property-types`, `operational-
 * statuses`, `field-completion-weights`, `media-completion-thresholds`.
 * No component/hook/service imports.
 *
 * @module constants/property-completion
 * @enterprise ADR-287 — Completion Meter (Batch 28)
 */

import type { PropertyTypeCanonical } from '@/constants/property-types';
import { normalizePropertyType } from '@/constants/property-type-aliases';
import { isPreCompletionOperationalStatus } from '@/constants/operational-statuses';
import {
  COMPLETION_SUGGESTION_RANK,
  FIELD_KEYS,
  getFieldWeightsForType,
  type FieldKey,
  type FieldWeightEntry,
} from '@/constants/field-completion-weights';
import {
  computePhotoScore,
  computeFloorplanScore,
} from '@/constants/media-completion-thresholds';

// =============================================================================
// 1. PUBLIC TYPES
// =============================================================================

/** Minimal shape of the form-data slice the assessment needs. */
export interface CompletionFormSlice {
  readonly type: string;
  readonly operationalStatus?: string;
  readonly areaGross?: number;
  readonly areaNet?: number;
  readonly bedrooms?: number;
  readonly bathrooms?: number;
  readonly orientations?: readonly string[];
  readonly condition?: string;
  readonly energyClass?: string;
  readonly heatingType?: string;
  readonly coolingType?: string;
  readonly windowFrames?: string;
  readonly glazing?: string;
  readonly flooring?: readonly string[];
  readonly interiorFeatures?: readonly string[];
  readonly securityFeatures?: readonly string[];
}

export interface CompletionMediaCounts {
  readonly photos: number;
  readonly floorplan: number;
}

/**
 * **Γεγονότα της ΑΓΓΕΛΙΑΣ** που δεν είναι ούτε πεδίο φόρμας ούτε πλήθος αρχείων (ADR-842 §7.7.8).
 *
 * 🔑 **Δικό τους κουτί, όχι μέσα στο {@link CompletionFormSlice}**: η εταιρική φόρμα περνά το
 * `PropertyFieldsFormData` **δομικά** ως φέτα — ένα πεδίο εκεί θα έμοιαζε «συμπληρώσιμο από τη φόρμα», ενώ η
 * θέση και η περιήγηση τα ξέρει μόνο η προβολή της αγγελίας.
 */
export interface CompletionListingFacts {
  /** Η αγγελία έχει σημείο στον χάρτη (`ListingPosition.kind === 'known'`). */
  readonly hasMapPosition: boolean;
  /** Η αγγελία έχει περιήγηση 360° που **φαίνεται** στον κόσμο (`hasListedTour`). */
  readonly hasTour: boolean;
}

export interface CompletionBreakdownEntry {
  readonly fieldKey: FieldKey;
  readonly weight: number;
  readonly earned: number;
  readonly status: 'complete' | 'partial' | 'missing' | 'exempt';
  readonly critical: boolean;
}

export type CompletionBucket = 'red' | 'amber' | 'green';

export interface CompletionAssessment {
  /** `true` for `draft` — caller should not render meter. */
  readonly shouldHide: boolean;
  /** Score `0..1` (pre-rounding). */
  readonly score: number;
  /** Rounded percentage `0..100`. */
  readonly percentage: number;
  /** Sum of active (non-exempt) weights, adjusted for pre-completion. */
  readonly weightTotal: number;
  /** Sum of earned credit across active fields. */
  readonly weightEarned: number;
  /** Per-field breakdown, stable order matching FIELD_KEYS. */
  readonly breakdown: readonly CompletionBreakdownEntry[];
  /** Critical fields currently missing, sorted by weight desc, ties by suggestion rank. */
  readonly missingCritical: readonly FieldKey[];
  /** All missing fields (critical + non-critical), sorted by weight desc, ties by suggestion rank. */
  readonly missing: readonly FieldKey[];
  /** Fields exempt from denominator for this (type, status) combination. */
  readonly exemptFields: readonly FieldKey[];
  /** UX bucket for color coding. */
  readonly bucketColor: CompletionBucket;
  /**
   * **Το είδος με το οποίο ΒΑΘΜΟΛΟΓΗΘΗΚΕ** — κανονικοποιημένο, ή `null` αν δεν
   * αναγνωρίστηκε *(οπότε ίσχυσε ο συντηρητικός πίνακας του `apartment`)*.
   *
   * 🔑 **Ζει ΜΕΣΑ στο αποτέλεσμα, και όχι ως δεύτερο prop του καταναλωτή** (ADR-842
   * §7.6.8): οι οθόνες χρειάζονται το είδος για να **ονομάσουν** τα πεδία
   * *(«Τοπογραφικό» ⇄ «Κάτοψη»)*, και ένα ξεχωριστό prop θα επέτρεπε να ονομάζονται με
   * **άλλο** είδος από αυτό με το οποίο κρίθηκαν — δύο αλήθειες για το ίδιο ακίνητο.
   */
  readonly propertyType: PropertyTypeCanonical | null;
}

export interface AssessPropertyCompletionArgs {
  readonly formData: CompletionFormSlice;
  readonly mediaCounts: CompletionMediaCounts;
  /** Number of floor levels (ADR-236) — defaults to 1 if omitted. */
  readonly levelCount?: number;
  /**
   * Θέση στον χάρτη και περιήγηση 360° (ADR-842 §7.7.8). **Απόν ⇒ «όχι» και για τα δύο** — γι' αυτό ο καλών που
   * δεν έχει πηγή τους τα δηλώνει `unanswerableFields` αντί να τα αφήσει να χρεωθούν.
   */
  readonly listingFacts?: CompletionListingFacts;
  /**
   * **Πεδία που ο ΚΑΛΩΝ δεν μπορεί να απαντήσει** — βγαίνουν από τον παρονομαστή και από
   * τις προτάσεις (`status: 'exempt'`), όπως κάθε άλλη εξαίρεση (ADR-842 §7.7).
   *
   * 🔑 **Δεν είναι «λείπει»· είναι «δεν ρωτήθηκε, και δεν υπάρχει πού να απαντηθεί».**
   * Βάρος σε κλειδί που κανείς δεν μπορεί να συμπληρώσει είναι μετρητής που δεν φτάνει
   * ποτέ στο 100% και πρόταση που κανένα πάτημα δεν κλείνει. Ο καλών ξέρει ποια πεδία
   * έχουν είσοδο στη δική του επιφάνεια· η μηχανή **δεν** το μαντεύει.
   *
   * ⚠️ **Απόν = καμία εξαίρεση.** Η εταιρική καρτέλα (`usePropertyCompletion`) δηλώνει εδώ τη θέση και την
   * περιήγηση *(δεν έχει πηγή τους, §7.7.8)* — και βαθμολογείται ακριβώς όπως πριν από αυτές.
   */
  readonly unanswerableFields?: ReadonlySet<FieldKey>;
}

// =============================================================================
// 2. PRE-COMPLETION EXEMPTIONS — fields deferred until post-completion state
// =============================================================================

/**
 * Fields that are exempt from the denominator when operational status is
 * pre-completion (`draft` / `under-construction`). Identical surface to
 * Batch 27 missing-warning suppression — finishes/systems/ΠΕΑ δεν έχουν
 * εγκατασταθεί ακόμα, δεν είναι legitimate data-quality gap.
 */
const PRE_COMPLETION_EXEMPT_FIELDS: ReadonlySet<FieldKey> = new Set<FieldKey>([
  'energyClass',
  'heatingType',
  'coolingType',
  'windowFrames',
  'glazing',
  'flooring',
  'interiorFeatures',
  // ADR-842 §7.7.8 — περιήγηση 360° σε ακίνητο υπό κατασκευή δεν γυρίζεται. Η **θέση** δεν εξαιρείται: υπάρχει
  // από την πρώτη μέρα.
  'tour',
]);

/** Photo weight reduction factor during under-construction phase. */
const PRE_COMPLETION_PHOTO_FACTOR = 0.5;

// =============================================================================
// 3. BUCKET THRESHOLDS
// =============================================================================

const BUCKET_AMBER_MIN = 40;
const BUCKET_GREEN_MIN = 71; // > 70% = green (≥ 71 rounded)

function resolveBucket(percentage: number): CompletionBucket {
  if (percentage < BUCKET_AMBER_MIN) return 'red';
  if (percentage < BUCKET_GREEN_MIN) return 'amber';
  return 'green';
}

// =============================================================================
// 4. FIELD STATUS RESOLVERS — per-field "how complete?" detection
// =============================================================================

function isStringComplete(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveNumber(value: number | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isArrayComplete(value: readonly string[] | undefined): boolean {
  return Array.isArray(value) && value.length > 0;
}

/**
 * Resolve the earned credit `[0..weight]` and status for a single field.
 * Delegates media scoring to `computePhotoScore` / `computeFloorplanScore`.
 */
function resolveFieldCredit(
  fieldKey: FieldKey,
  weight: number,
  formData: CompletionFormSlice,
  mediaCounts: CompletionMediaCounts,
  levelCount: number,
  listingFacts: CompletionListingFacts | undefined,
): { earned: number; status: CompletionBreakdownEntry['status'] } {
  switch (fieldKey) {
    case 'type':
      return binary(isStringComplete(formData.type), weight);

    case 'areaGross':
      return binary(isPositiveNumber(formData.areaGross), weight);
    case 'areaNet':
      return binary(isPositiveNumber(formData.areaNet), weight);
    case 'bedrooms':
      return binary(isPositiveNumber(formData.bedrooms), weight);
    case 'bathrooms':
      return binary(isPositiveNumber(formData.bathrooms), weight);

    case 'orientations':
      return binary(isArrayComplete(formData.orientations), weight);

    case 'condition':
      return binary(isStringComplete(formData.condition), weight);
    case 'energyClass':
      return binary(isStringComplete(formData.energyClass), weight);
    case 'heatingType':
      return binary(isStringComplete(formData.heatingType), weight);
    case 'coolingType':
      return binary(isStringComplete(formData.coolingType), weight);
    case 'windowFrames':
      return binary(isStringComplete(formData.windowFrames), weight);
    case 'glazing':
      return binary(isStringComplete(formData.glazing), weight);
    case 'flooring':
      return binary(isArrayComplete(formData.flooring), weight);
    case 'interiorFeatures':
      return binary(isArrayComplete(formData.interiorFeatures), weight);
    case 'securityFeatures':
      return binary(isArrayComplete(formData.securityFeatures), weight);

    case 'floorplan': {
      const score = computeFloorplanScore(mediaCounts.floorplan, levelCount);
      return {
        earned: score * weight,
        status: score >= 1 ? 'complete' : score > 0 ? 'partial' : 'missing',
      };
    }

    case 'photos': {
      const score = computePhotoScore(mediaCounts.photos, formData.type);
      return {
        earned: score * weight,
        status: score >= 1 ? 'complete' : score > 0 ? 'partial' : 'missing',
      };
    }

    case 'location':
      return binary(listingFacts?.hasMapPosition === true, weight);
    case 'tour':
      return binary(listingFacts?.hasTour === true, weight);

    // Should be unreachable — exhaustive over FIELD_KEYS
    default: {
      const _exhaustive: never = fieldKey;
      void _exhaustive;
      return { earned: 0, status: 'missing' };
    }
  }
}

function binary(
  complete: boolean,
  weight: number,
): { earned: number; status: 'complete' | 'missing' } {
  return complete
    ? { earned: weight, status: 'complete' }
    : { earned: 0, status: 'missing' };
}

// =============================================================================
// 5. MAIN ASSESSMENT FUNCTION
// =============================================================================

/**
 * Assess property completion from a form-data slice + media counts.
 *
 * **Contract**:
 *   - Deterministic: identical inputs → identical output.
 *   - No side effects, no I/O, no React hooks.
 *   - Safe to call with partial/malformed input — invalid types fall back to
 *     `apartment` matrix (conservative default).
 *   - `draft` operational status → `shouldHide = true`, other fields
 *     populated but caller should not render.
 */
export function assessPropertyCompleteness(
  args: AssessPropertyCompletionArgs,
): CompletionAssessment {
  const { formData, mediaCounts, levelCount = 1, listingFacts, unanswerableFields } = args;
  const operationalStatus = formData.operationalStatus ?? null;
  const isPreCompletion = isPreCompletionOperationalStatus(operationalStatus);
  const isDraft = operationalStatus === 'draft';

  // 🔴 **ΚΑΝΟΝΙΚΟΠΟΙΗΣΗ, ΟΧΙ ΙΣΧΥΡΙΣΜΟΣ** (ADR-842 §7.6.12 / §8 #11). Ρωτούσε *«είναι
  //    μη κενή συμβολοσειρά;»* και μετά **δήλωνε** ότι είναι κανονικό είδος — δύο
  //    πράγματα που δεν συνδέονται. Πλέον ρωτά *«ποιο είδος είναι;»*, οπότε και μια
  //    παλαιά τιμή βρίσκει τα **σωστά** βάρη αντί να πέσει στην προεπιλογή.
  const typeForLookup = normalizePropertyType(formData.type) ?? undefined;
  const weightEntries = getFieldWeightsForType(typeForLookup);
  const entryByKey = new Map<FieldKey, FieldWeightEntry>(
    weightEntries.map((entry) => [entry.key, entry]),
  );

  const breakdown: CompletionBreakdownEntry[] = [];
  const exemptFields: FieldKey[] = [];
  let weightTotal = 0;
  let weightEarned = 0;

  for (const fieldKey of FIELD_KEYS) {
    const entry = entryByKey.get(fieldKey);

    // Not in per-type matrix, ή ο καλών δεν έχει πού να το απαντήσει (ADR-842 §7.7)
    // → exempt (not in denominator)
    if (!entry || unanswerableFields?.has(fieldKey) === true) {
      breakdown.push({
        fieldKey,
        weight: 0,
        earned: 0,
        status: 'exempt',
        critical: false,
      });
      exemptFields.push(fieldKey);
      continue;
    }

    // Pre-completion exemption — Batch 27 parity
    if (isPreCompletion && PRE_COMPLETION_EXEMPT_FIELDS.has(fieldKey)) {
      breakdown.push({
        fieldKey,
        weight: 0,
        earned: 0,
        status: 'exempt',
        critical: false,
      });
      exemptFields.push(fieldKey);
      continue;
    }

    // Pre-completion photo weight reduction — shell photos valgono meno
    const effectiveWeight =
      isPreCompletion && fieldKey === 'photos'
        ? entry.weight * PRE_COMPLETION_PHOTO_FACTOR
        : entry.weight;

    const { earned, status } = resolveFieldCredit(
      fieldKey,
      effectiveWeight,
      formData,
      mediaCounts,
      levelCount,
      listingFacts,
    );

    breakdown.push({
      fieldKey,
      weight: effectiveWeight,
      earned,
      status,
      critical: entry.critical,
    });

    weightTotal += effectiveWeight;
    weightEarned += earned;
  }

  const score = weightTotal > 0 ? weightEarned / weightTotal : 0;
  const percentage = Math.round(score * 100);

  // Missing lists — κατά βάρος φθίνον· η **ισοπαλία** λύνεται από τη σειρά πρότασης
  // (`COMPLETION_SUGGESTION_RANK`), ΟΧΙ από τη σειρά δήλωσης του `FIELD_KEYS`: εκείνη
  // είναι σειρά φόρμας, και έβαζε τις φωτογραφίες τελευταίες (ADR-842 §7.7).
  const missingEntries = breakdown.filter(
    (b) => b.status === 'missing' || b.status === 'partial',
  );
  const sortedMissing = [...missingEntries].sort(
    (a, b) =>
      b.weight - a.weight
      || COMPLETION_SUGGESTION_RANK[a.fieldKey] - COMPLETION_SUGGESTION_RANK[b.fieldKey],
  );
  const missing = sortedMissing.map((b) => b.fieldKey);
  const missingCritical = sortedMissing
    .filter((b) => b.critical)
    .map((b) => b.fieldKey);

  return {
    shouldHide: isDraft,
    score,
    percentage,
    weightTotal,
    weightEarned,
    breakdown,
    missing,
    missingCritical,
    exemptFields,
    bucketColor: resolveBucket(percentage),
    // 🔑 **Η ΙΔΙΑ κανονική τιμή με το `getFieldWeightsForType`, ΜΙΑ φορά λυμένη**: το
    // έγγραφο μπορεί να λέει `'Οικόπεδο'` ή `'Αποθήκη'` *(παλαιές ελληνικές τιμές)*,
    // και ο καταναλωτής που θα ρωτούσε «είναι γη;» με ωμή τιμή θα έπαιρνε **όχι**.
    //
    // ⚠️ **Ήταν δεύτερη κλήση `normalizePropertyType(typeForLookup)`** πάνω σε τιμή
    // **ήδη** κανονική — ιδιοδύναμη, άρα αβλαβής, αλλά έλεγε ότι η μία λύση δεν
    // εμπιστεύεται την άλλη. Πλέον η βαθμολογία και η **ετικέτα** διαβάζουν κυριολεκτικά
    // την ίδια μεταβλητή, οπότε το να αποκλίνουν είναι **αδύνατο**, όχι απλώς απίθανο.
    propertyType: typeForLookup ?? null,
  };
}

// =============================================================================
// 6. RE-EXPORTS — ergonomic barrel for consumers
// =============================================================================

export type { FieldKey } from '@/constants/field-completion-weights';
