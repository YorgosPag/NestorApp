/**
 * 🛡️ DELETION REGISTRY — Declarative Dependency Configuration
 *
 * Single source of truth for entity deletion rules.
 * Defines which collections reference each entity type,
 * so the deletion guard can check for blocking dependencies.
 *
 * Strategy: BOTTOM-UP ONLY / BLOCK
 * - If dependencies exist → deletion is BLOCKED
 * - User must delete children manually first
 *
 * @module config/deletion-registry
 * @enterprise ADR-226 — Deletion Guard (Phase 1)
 * @enterprise ADR-709 — Immutable Storage Path (cleanup templates derived, not typed)
 */

import { COLLECTIONS } from '@/config/firestore-collections';
import { deriveDeletionDependencies } from '@/config/contact-dependency-registry';
import { normalizeProjectIdForQuery } from '@/utils/firestore-helpers';
import { buildEntityStoragePrefix } from '@/services/upload/utils/storage-path';
import type { EntityType as StorageEntityType } from '@/config/domain-constants';

/**
 * ADR-709: derive a cleanup template from the storage-path SSoT instead of
 * hand-writing `companies/{companyId}/entities/…`.
 *
 * The placeholders are fed through the real builder as ordinary segments, so a
 * future change to the path scheme rewrites these templates automatically. A
 * hand-written template is exactly how the sweepers drifted apart in the first
 * place; this makes drift unrepresentable.
 */
function entityCleanupTemplate(entityType: StorageEntityType): string {
  return buildEntityStoragePrefix({
    companyId: '{companyId}',
    entityType,
    entityId: '{entityId}',
  });
}

/**
 * Deletion rules shared by the sellable auxiliary spaces (parking, storage).
 *
 * They differ in exactly one thing — the Greek message shown when the space is
 * already sold — so they are one config with one parameter, not two configs
 * that happen to agree today. (N.0.2 / CHECK 3.28: these were literal twins.)
 *
 * TODO: ADR-AUDIT — add a check for `unit.linkedSpaces[]` referencing this
 * space. Firestore cannot query array-of-objects by nested field (`spaceId`).
 * Options: (1) denormalize `linkedUnitId` on the space doc, (2) Cloud Function
 * trigger. Current protection: `conditionalBlock` catches sold spaces (owners
 * set by appurtenance-sync).
 */
function sellableSpaceDeletionConfig(soldMessage: string): EntityDeletionConfig {
  return {
    strategy: 'BLOCK',
    conditionalBlock: {
      field: 'commercial.owners',
      condition: 'exists',
      message: soldMessage,
    },
    cascadeDependencies: [
      {
        collection: COLLECTIONS.SEARCH_DOCUMENTS,
        foreignKey: 'entityId',
        label: 'Search index',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
    ],
    dependencies: [
      {
        collection: COLLECTIONS.CONTACT_LINKS,
        foreignKey: 'targetEntityId',
        label: 'Συνδέσεις με επαφές',
        queryType: 'equals',
      },
    ],
  };
}

// ============================================================================
// TYPES
// ============================================================================

/** How to query for dependent documents */
type QueryType = 'equals' | 'array-contains';

/** A single dependency that blocks deletion */
export interface DependencyDef {
  /** Firestore collection to query */
  collection: string;
  /** Field in that collection referencing this entity */
  foreignKey: string;
  /** Human-readable label (Greek) for UI display */
  label: string;
  /** Recommended remediation shown to the user */
  remediation?: string;
  /** Query strategy */
  queryType: QueryType;
  /** Skip companyId filter — for collections without tenant isolation (e.g. accounting_invoices) */
  skipCompanyFilter?: boolean;
  /**
   * Optional normalizer for the entityId before querying.
   * Required when the foreign key may be stored as a different type in Firestore
   * (e.g., legacy numeric projectId stored as number, not string).
   * Firestore uses strict type matching — string '123' ≠ number 123.
   */
  valueNormalizer?: (value: string) => string | number;
}

/** A dependency that gets auto-deleted (cascade) before blocking check */
export interface CascadeDependencyDef extends DependencyDef {
  /**
   * Query a collectionGroup instead of a top-level collection.
   * Use when the target lives in a subcollection (e.g. `dxf_overlay_levels/{levelId}/items`).
   * `collection` then holds the subcollection ID (e.g. `'items'`).
   */
  useCollectionGroup?: boolean;
}

/**
 * Storage prefix cleanup applied after Firestore cascade.
 * Template placeholders: `{companyId}`, `{entityId}`.
 * Cleanup is best-effort (non-blocking): failures are logged but do not abort deletion.
 */
export interface StorageCleanupDef {
  pathTemplate: string;
  /** Human-readable label (Greek) for audit/log output */
  label: string;
}

/** Deletion strategy for an entity type */
type DeletionStrategy = 'BLOCK' | 'SOFT_DELETE';

/** Conditional pre-check before dependency scan */
interface ConditionalBlock {
  /** Field on the entity document to check */
  field: string;
  /** Condition to evaluate */
  condition: 'exists' | 'not-null';
  /** Greek message shown when condition is met */
  message: string;
}

/**
 * Ένα **άλλο** έγγραφο δηλώνει ότι η οντότητα είναι αναντικατάστατη (ADR-951 Β3).
 *
 * Διαφέρει από το {@link ConditionalBlock}: εκείνο κρίνει πεδίο του **ίδιου** εγγράφου, αυτό ρωτά τον
 * κάτοχο του δεσμού (π.χ. `companies/{id}` — «αυτή η επαφή ΕΙΝΑΙ ο χώρος»). Η κρίση ζει στον
 * αξιολογητή του είδους (`deletion-protections`), όχι εδώ: εδώ μόνο η δήλωση και το μήνυμα.
 *
 * Μπλοκάρει **κάθε** απόσυρση: κάδο, αρχειοθέτηση, οριστική διαγραφή. Δεν προσφέρει αρχειοθέτηση
 * ως έξοδο — η έξοδος είναι να λυθεί ο δεσμός.
 */
export type DeletionProtectionKind = 'workspace-self-contact';

interface DeletionProtection {
  readonly kind: DeletionProtectionKind;
  /** Greek message shown when the protection holds */
  readonly message: string;
}

/** Full deletion configuration for one entity type */
export interface EntityDeletionConfig {
  strategy: DeletionStrategy;
  dependencies: readonly DependencyDef[];
  /** Junction-record dependencies: auto-deleted BEFORE blocking check */
  cascadeDependencies?: readonly CascadeDependencyDef[];
  /** Storage prefix cleanup executed AFTER Firestore cascade (best-effort). */
  storageCleanup?: readonly StorageCleanupDef[];
  conditionalBlock?: ConditionalBlock;
  /** Δεσμοί άλλων εγγράφων που κάνουν την οντότητα αδιάγραπτη και μη αποσύρσιμη (ADR-951 Β3). */
  protections?: readonly DeletionProtection[];
}

/** All entity types managed by the deletion guard */
export type EntityType =
  | 'contact'
  | 'property'
  | 'floor'
  | 'project'
  | 'building'
  | 'company'
  | 'parking'
  | 'storage'
  /** ADR-963 §4.5 — μόνο προεπισκόπηση αναφορών· καμία οριστική διαγραφή. */
  | 'bank-account';

// ============================================================================
// LINK REMOVAL GUARD TYPES (ADR-226 Phase 2)
// ============================================================================

/** Compound dependency: checks contact + scope entity in the same query */
export interface CompoundDependencyDef {
  collection: string;
  contactField: string;
  contactQueryType: QueryType;
  scopeField: string;
  scopeQueryType: QueryType;
  label: string;
  remediation?: string;
  skipCompanyFilter?: boolean;
}

/** Result of a dependency check */
export interface DependencyCheckResult {
  /** Whether deletion is allowed */
  allowed: boolean;
  /** Per-collection dependency details */
  dependencies: Array<{
    label: string;
    collection: string;
    count: number;
    remediation?: string;
    /** Up to 10 document IDs for preview/linking */
    documentIds: string[];
  }>;
  /** Total number of blocking dependents */
  totalDependents: number;
  /** Human-readable Greek message */
  message: string;
  /**
   * Η διαγραφή μπλοκαρίστηκε από **αναφορές** και η οντότητα έχει αρχείο ⇒ η οθόνη προσφέρει
   * «Αρχειοθέτηση αντί για διαγραφή» (ADR-329 §3.9). Το αποφασίζει ο διακομιστής· απόν ⇒ όχι.
   */
  archivable?: boolean;
}

// ============================================================================
// REGISTRY
// ============================================================================

// ============================================================================
// REMEDIATION SSOT
// ============================================================================

export const DEPENDENCY_REMEDIATIONS = {
  attendanceEvents: 'Υπάρχουν καταγεγραμμένες παρουσίες. Πρέπει πρώτα να γίνει διοικητική διόρθωση ή αντιλογισμός παρουσιών και μετά επανέλεγχος.',
  employmentRecords: 'Υπάρχουν εγγραφές απασχόλησης, ένσημα ή εισφορές. Διορθώστε πρώτα τις σχετικές περιόδους ΑΠΔ/ΕΦΚΑ και μετά επιχειρήστε ξανά.',
  communications: 'Μεταφέρετε, αποσυνδέστε ή διαγράψτε πρώτα τις σχετικές επικοινωνίες.',
  opportunities: 'Κλείστε ή αποσυνδέστε πρώτα τις σχετικές ευκαιρίες πώλησης.',
  propertiesOwnership: 'Αφαιρέστε πρώτα την ιδιοκτησιακή σχέση από τα σχετικά ακίνητα ή μεταβιβάστε την σε άλλο πρόσωπο.',
  contactLinks: 'Αποσυνδέστε πρώτα τις σχετικές συνδέσεις με άλλα entities.',
  obligations: 'Κλείστε, μεταφέρετε ή διαγράψτε πρώτα τις σχετικές υποχρεώσεις.',
  constructionChildren: 'Διαγράψτε πρώτα τα εξαρτώμενα στοιχεία κατασκευής που ανήκουν σε αυτό το entity.',
  accountingDocs: 'Διαγράψτε ή επανασυνδέστε πρώτα τα σχετιζόμενα οικονομικά παραστατικά.',
  projectsAsCompany: 'Μεταφέρετε πρώτα τα έργα σε άλλη εταιρεία ή διαγράψτε τα έργα που εξαρτώνται από αυτήν.',
  landowners: 'Αφαιρέστε πρώτα τον οικοπεδούχο από τα έργα ή τις ιδιοκτησίες όπου χρησιμοποιείται.',
  generic: 'Αφαιρέστε ή επανασυνδέστε πρώτα τις εξαρτώμενες εγγραφές που εμφανίζονται παρακάτω.',
  guardUnavailable: 'Ο έλεγχος εξαρτήσεων δεν ολοκληρώθηκε αξιόπιστα. Δοκιμάστε ξανά και, αν επιμείνει, επικοινωνήστε με διαχειριστή.',
  buildings: 'Διαγράψτε πρώτα όλα τα κτίρια που ανήκουν σε αυτό το έργο. Πηγαίνετε στη σελίδα "Κτίρια", επιλέξτε κάθε κτίριο και διαγράψτε το.',
  floorProperties: 'Διαγράψτε ή μεταφέρετε πρώτα όλα τα ακίνητα (διαμερίσματα, studio, μεζονέτες) που ανήκουν σε αυτόν τον όροφο.',
  floorBoqItems: 'Διαγράψτε ή αλλάξτε το εύρος των επιμετρήσεων BOQ που αναφέρονται σε αυτόν τον όροφο (καρτέλα Επιμετρήσεις).',
  floorParkingSpaces: 'Αποσυνδέστε ή διαγράψτε πρώτα τις θέσεις στάθμευσης που βρίσκονται σε αυτόν τον όροφο.',
  floorStorage: 'Αποσυνδέστε ή διαγράψτε πρώτα τις αποθήκες που βρίσκονται σε αυτόν τον όροφο.',
  floorCommonSpaces: 'Αποσυνδέστε ή διαγράψτε πρώτα τους κοινόχρηστους χώρους που βρίσκονται σε αυτόν τον όροφο.',
} as const;

export const DELETION_REGISTRY: Record<EntityType, EntityDeletionConfig> = {
  // ─── CONTACT ────────────────────────────────────────────────────────
  contact: {
    strategy: 'BLOCK',
    // ADR-951 Β3 — η επαφή που ΕΙΝΑΙ ο χώρος δεν πάει σε κάδο, αρχείο ή οριστική διαγραφή (κενό του Odoo).
    protections: [
      {
        kind: 'workspace-self-contact',
        message: 'Η επαφή είναι ο ίδιος ο χώρος σας και δεν μπορεί να διαγραφεί ή να αρχειοθετηθεί. Αποσυνδέστε την πρώτα από τις Ρυθμίσεις → Εταιρεία.',
      },
    ],
    // Junction records — auto-deleted BEFORE blocking check
    cascadeDependencies: [
      {
        collection: COLLECTIONS.CONTACT_RELATIONSHIPS,
        foreignKey: 'sourceContactId',
        label: 'Σχέσεις (ως πηγή)',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.CONTACT_RELATIONSHIPS,
        foreignKey: 'targetContactId',
        label: 'Σχέσεις (ως στόχος)',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.CONTACT_LINKS,
        foreignKey: 'sourceContactId',
        label: 'Συνδέσεις επαφής',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.SEARCH_DOCUMENTS,
        foreignKey: 'entityId',
        label: 'Search index',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.FILES,
        foreignKey: 'entityId',
        label: 'Αρχεία επαφής',
        queryType: 'equals',
      },
      {
        // ADR-915 §40.7 Φ2 — η απάντηση του μητρώου για τις άδειες της επαφής δεν έχει λόγο ύπαρξης χωρίς την επαφή.
        collection: COLLECTIONS.PROFESSIONAL_REGISTRY_CHECKS,
        foreignKey: 'contactId',
        label: 'Έλεγχοι στο μητρώο αδειών',
        queryType: 'equals',
      },
      {
        // ADR-948 §8 — η απάντηση του ΓΕΜΗ για την επαφή-εταιρεία δεν έχει λόγο ύπαρξης χωρίς την επαφή.
        collection: COLLECTIONS.CONTACT_REGISTRY_CHECKS,
        foreignKey: 'contactId',
        label: 'Έλεγχος στο ΓΕΜΗ',
        queryType: 'equals',
      },
    ],
    // Blocking dependencies — DERIVED from unified ContactDependencyRegistry (ADR-145 SSoT)
    // Single source of truth: src/config/contact-dependency-registry.ts
    dependencies: deriveDeletionDependencies(),
    storageCleanup: [
      {
        pathTemplate: entityCleanupTemplate('contact'),
        label: 'Storage επαφής (φωτογραφίες)',
      },
    ],
  },

  // ─── PROPERTY ──────────────────────────────────────────────────────
  // Note: entity_audit_trail is intentionally NOT cascaded — preserved as a
  // permanent audit log (Google pattern). Orphan entries are expected & safe.
  property: {
    strategy: 'BLOCK',
    conditionalBlock: {
      field: 'commercial.owners',
      condition: 'exists',
      message: 'Το ακίνητο έχει αγοραστή (κράτηση ή πώληση) και δεν μπορεί να διαγραφεί. Ακυρώστε πρώτα την κράτηση/πώληση.',
    },
    cascadeDependencies: [
      {
        collection: COLLECTIONS.SEARCH_DOCUMENTS,
        foreignKey: 'entityId',
        label: 'Search index',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.FILES,
        foreignKey: 'entityId',
        label: 'Αρχεία ακινήτου',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.SHARES,
        foreignKey: 'entityId',
        label: 'Share tokens (showcase κ.λπ.)',
        queryType: 'equals',
      },
      {
        // Subcollection: dxf_overlay_levels/{levelId}/items/{overlayId}
        // No dedicated COLLECTIONS constant — `items` is the subcollection ID.
        collection: 'items',
        foreignKey: 'linked.propertyId',
        label: 'DXF overlay polygons',
        queryType: 'equals',
        useCollectionGroup: true,
        // Legacy overlays may have companyId: null; propertyId is globally
        // unique (UUID), so skipping tenant filter is safe here.
        skipCompanyFilter: true,
      },
    ],
    storageCleanup: [
      {
        pathTemplate: entityCleanupTemplate('property'),
        label: 'Storage ακινήτου (φωτογραφίες, κατόψεις, share PDFs)',
      },
    ],
    dependencies: [
      {
        collection: COLLECTIONS.ACCOUNTING_INVOICES,
        foreignKey: 'propertyId',
        label: 'Τιμολόγια',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.OPPORTUNITIES,
        foreignKey: 'propertyIds',
        label: 'Ευκαιρίες πώλησης',
        queryType: 'array-contains',
      },
      {
        collection: COLLECTIONS.COMMUNICATIONS,
        foreignKey: 'propertyId',
        label: 'Επικοινωνίες',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.CONTACT_LINKS,
        foreignKey: 'targetEntityId',
        label: 'Συνδέσεις με επαφές',
        queryType: 'equals',
      },
      // 🔴 ADR-329 §3.9 — η επιμέτρηση δείχνει σε ακίνητο με **δύο** πεδία: `linkedUnitId`
      //    (ένα) και `linkedUnitIds[]` (πολλά). Μέχρι τις 2026-10-06 εδώ έγραφε
      //    `linkedPropertyId`, πεδίο που **καμία** επιμέτρηση δεν έχει ⇒ ο έλεγχος δεν έπιανε
      //    ποτέ, και ακίνητο με επιμετρήσεις στον κάδο θα σβηνόταν οριστικά στην προθεσμία.
      //    Άγκυρα: `__tests__/deletion-registry-boq.test.ts` δένει τα ονόματα στον τύπο `BOQItem`.
      {
        collection: COLLECTIONS.BOQ_ITEMS,
        foreignKey: 'linkedUnitId',
        label: 'Επιμετρήσεις (BOQ)',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.BOQ_ITEMS,
        foreignKey: 'linkedUnitIds',
        label: 'Επιμετρήσεις (BOQ, πολλαπλά ακίνητα)',
        queryType: 'array-contains',
      },
      {
        collection: COLLECTIONS.OBLIGATIONS,
        foreignKey: 'propertyId',
        label: 'Υποχρεώσεις',
        queryType: 'equals',
      },
    ],
  },

  // ─── FLOOR ──────────────────────────────────────────────────────────
  floor: {
    strategy: 'BLOCK',
    dependencies: [
      {
        collection: COLLECTIONS.PROPERTIES,
        foreignKey: 'floorId',
        label: 'Ακίνητα ορόφου',
        queryType: 'equals',
        remediation: DEPENDENCY_REMEDIATIONS.floorProperties,
      },
      {
        collection: COLLECTIONS.BOQ_ITEMS,
        foreignKey: 'linkedFloorId',
        label: 'Επιμετρήσεις BOQ (ανά πάτωμα)',
        queryType: 'equals',
        remediation: DEPENDENCY_REMEDIATIONS.floorBoqItems,
      },
      {
        collection: COLLECTIONS.PARKING_SPACES,
        foreignKey: 'floorId',
        label: 'Θέσεις στάθμευσης ορόφου',
        queryType: 'equals',
        remediation: DEPENDENCY_REMEDIATIONS.floorParkingSpaces,
      },
      {
        collection: COLLECTIONS.STORAGE,
        foreignKey: 'floorId',
        label: 'Αποθήκες ορόφου',
        queryType: 'equals',
        remediation: DEPENDENCY_REMEDIATIONS.floorStorage,
      },
      {
        // ADR-931 — κοινόχρηστος που φιλοξενείται στον όροφο (ADR-903 §6)
        collection: COLLECTIONS.COMMON_SPACES,
        foreignKey: 'floorId',
        label: 'Κοινόχρηστοι χώροι ορόφου',
        queryType: 'equals',
        remediation: DEPENDENCY_REMEDIATIONS.floorCommonSpaces,
      },
    ],
  },

  // ─── PROJECT ────────────────────────────────────────────────────────
  project: {
    strategy: 'BLOCK',
    cascadeDependencies: [
      {
        collection: COLLECTIONS.SEARCH_DOCUMENTS,
        foreignKey: 'entityId',
        label: 'Search index',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        // ADR-709: projects own files exactly like contacts and properties do
        // (floorplans, parking plans, BIM renders, attendance photos). This
        // cascade was absent, so deleting a project orphaned every FileRecord.
        collection: COLLECTIONS.FILES,
        foreignKey: 'entityId',
        label: 'Αρχεία έργου',
        queryType: 'equals',
      },
      {
        // ADR-745 Φ3β: per-cell provenance of the surveyor's title block.
        //
        // 🔴 CASCADE, not a dependency. As a `dependencies` entry it would make
        // the project permanently UNDELETABLE after a single approval click:
        // `strategy: 'BLOCK'` above stops deletion and hands the user a
        // remediation message — and there is no screen anywhere that lists or
        // deletes bindings, so the message would lead nowhere.
        //
        // The FK is the denormalized top-level `projectId` (the `target` field is
        // a union, and Firestore cannot query inside one). **Every** target kind
        // carries it — `drawing-meta` gained one in Φ3 for exactly this reason,
        // and `survey-record` (Φ3γ) was born with one.
        collection: COLLECTIONS.TITLE_BLOCK_BINDINGS,
        foreignKey: 'projectId',
        label: 'Συνδέσεις πινακίδας τοπογραφικού',
        queryType: 'equals',
      },
      {
        // ADR-759: the surveyor's transcribed statements about **this** plot.
        //
        // 🔴 THIS WAS MISSING SINCE Φ2 — found 2026-08-06 while wiring Φ3γ.
        // Deleting a project left every `survey_records` document behind, with a
        // `projectId` pointing at nothing: unreachable from any screen (the card
        // is reached *through* the project) and invisible to every audit. It is
        // the same defect ADR-709 found for `FileRecord`, and the same one this
        // very registry argues for title-block bindings two entries up —
        // *orphaned evidence is worse than none*.
        //
        // CASCADE and not a dependency, for the identical reason: `strategy:
        // 'BLOCK'` would make a project permanently undeletable the moment a
        // survey card exists, and a transcription of a document *about this
        // project* has no meaning once the project is gone.
        collection: COLLECTIONS.SURVEY_RECORDS,
        foreignKey: 'projectId',
        label: 'Στοιχεία Τοπογραφικού',
        queryType: 'equals',
      },
    ],
    // ADR-709: was entirely missing — the binaries survived project deletion
    // with no Firestore record left to find them by.
    storageCleanup: [
      {
        pathTemplate: entityCleanupTemplate('project'),
        label: 'Storage έργου (κατόψεις, renders, φωτογραφίες παρουσίας)',
      },
    ],
    dependencies: [
      {
        collection: COLLECTIONS.BUILDINGS,
        foreignKey: 'projectId',
        label: 'Κτίρια',
        queryType: 'equals',
        remediation: DEPENDENCY_REMEDIATIONS.buildings,
        // Legacy projects may store projectId as a number in Firestore.
        // Firestore strict type matching: string '123' ≠ number 123.
        valueNormalizer: normalizeProjectIdForQuery,
      },
      {
        collection: COLLECTIONS.OPPORTUNITIES,
        foreignKey: 'projectIds',
        label: 'Ευκαιρίες πώλησης',
        queryType: 'array-contains',
      },
      {
        collection: COLLECTIONS.COMMUNICATIONS,
        foreignKey: 'projectId',
        label: 'Επικοινωνίες',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.CONTACT_LINKS,
        foreignKey: 'targetEntityId',
        label: 'Συνδέσεις με επαφές',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.CONSTRUCTION_PHASES,
        foreignKey: 'projectId',
        label: 'Φάσεις κατασκευής',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.OBLIGATIONS,
        foreignKey: 'projectId',
        label: 'Υποχρεώσεις',
        queryType: 'equals',
      },
    ],
  },

  // ─── BUILDING ───────────────────────────────────────────────────────
  building: {
    strategy: 'BLOCK',
    cascadeDependencies: [
      {
        collection: COLLECTIONS.SEARCH_DOCUMENTS,
        foreignKey: 'entityId',
        label: 'Search index',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      // Το κλειδί της στοίβας ορόφων (`floor_stack_locks/{buildingId}`) πεθαίνει με το κτίριό του. Δεν είναι
      // οντότητα και δεν μπλοκάρει τη διαγραφή· το `buildingId` είναι ήδη μοναδικό, άρα χωρίς φίλτρο εταιρείας
      // (ο υπερδιαχειριστής σβήνει κτίριο άλλου ενοικιαστή).
      {
        collection: COLLECTIONS.FLOOR_STACK_LOCKS,
        foreignKey: 'buildingId',
        label: 'Κλειδί στοίβας ορόφων',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
    ],
    dependencies: [
      {
        collection: COLLECTIONS.PROPERTIES,
        foreignKey: 'buildingId',
        label: 'Διαμερίσματα',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.FLOORS,
        foreignKey: 'buildingId',
        label: 'Όροφοι',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.PARKING_SPACES,
        foreignKey: 'buildingId',
        label: 'Θέσεις στάθμευσης',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.STORAGE,
        foreignKey: 'buildingId',
        label: 'Αποθήκες',
        queryType: 'equals',
      },
      {
        // ADR-931
        collection: COLLECTIONS.COMMON_SPACES,
        foreignKey: 'buildingId',
        label: 'Κοινόχρηστοι χώροι',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.BUILDING_MILESTONES,
        foreignKey: 'buildingId',
        label: 'Ορόσημα κτιρίου',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.FLOORPLANS,
        foreignKey: 'buildingId',
        label: 'Κατόψεις',
        queryType: 'equals',
      },
    ],
  },

  // ─── COMPANY ────────────────────────────────────────────────────────
  company: {
    strategy: 'BLOCK',
    dependencies: [
      {
        collection: COLLECTIONS.PROJECTS,
        foreignKey: 'companyId',
        label: 'Έργα',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.CONTACTS,
        foreignKey: 'companyId',
        label: 'Επαφές',
        queryType: 'equals',
      },
      {
        collection: COLLECTIONS.BUILDINGS,
        foreignKey: 'companyId',
        label: 'Κτίρια',
        queryType: 'equals',
      },
    ],
  },

  // ─── PARKING ────────────────────────────────────────────────────────
  parking: sellableSpaceDeletionConfig(
    'Η θέση στάθμευσης έχει πωληθεί και δεν μπορεί να διαγραφεί.'
  ),

  // ─── STORAGE ────────────────────────────────────────────────────────
  storage: sellableSpaceDeletionConfig(
    'Η αποθήκη έχει πωληθεί και δεν μπορεί να διαγραφεί.'
  ),

  // ─── BANK ACCOUNT (ADR-963 §4.5) ────────────────────────────────────
  // Η απάντηση στο «χρησιμοποιήθηκε;» — τη ρωτούν η προεπισκόπηση **και** ο ΕΝΑΣ γραφέας διαγραφής
  // (`server/banking/bank-account-removal.server.ts`, μέσα στη συναλλαγή του, ADR-963 §4.5.1): καμία αναφορά ⇒
  // οριστική διαγραφή· αναφορά ⇒ αρχειοθέτηση. Το `executeDeletion` αρνείται τον τύπο (η ταυτότητα ζει σε
  // υποσυλλογή επαφής — το `getEntityCollection` δίνει μόνο τον ρόλο). `skipCompanyFilter`: τα
  // `bacc_…` είναι enterprise IDs, μοναδικά σε όλη την πλατφόρμα — αναφορά υπάρχει μόνο στα έγγραφα του κατόχου,
  // και ο κάτοχος κρίνεται ΠΡΙΝ (`assertGuardTargetVisible`)· με φίλτρο, παλιές παρτίδες χωρίς `companyId` θα
  // μετρούσαν ψευδώς «καμία αναφορά».
  'bank-account': {
    strategy: 'BLOCK',
    dependencies: [
      {
        collection: COLLECTIONS.ACCOUNTING_INVOICES,
        foreignKey: 'paymentAccountIds',
        label: 'Εκδομένα παραστατικά',
        queryType: 'array-contains',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.ACCOUNTING_BANK_TRANSACTIONS,
        foreignKey: 'accountId',
        label: 'Τραπεζικές κινήσεις',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
      {
        collection: COLLECTIONS.ACCOUNTING_IMPORT_BATCHES,
        foreignKey: 'accountId',
        label: 'Εισαγωγές κινήσεων',
        queryType: 'equals',
        skipCompanyFilter: true,
      },
    ],
  },
} as const;

// ============================================================================
// LINK REMOVAL REGISTRY — Compound dependency checks (ADR-226 Phase 2)
// ============================================================================

/**
 * When removing a contact link from an entity (project/building),
 * check if the contact has active references within that entity's scope.
 */
export const LINK_REMOVAL_REGISTRY: Partial<Record<EntityType, readonly CompoundDependencyDef[]>> = {
  project: [
    { collection: COLLECTIONS.PROPERTIES, contactField: 'commercial.ownerContactIds', contactQueryType: 'array-contains', scopeField: 'projectId', scopeQueryType: 'equals', label: 'Ιδιοκτησία ακινήτου' },
    { collection: COLLECTIONS.OPPORTUNITIES, contactField: 'contactId', contactQueryType: 'equals', scopeField: 'projectIds', scopeQueryType: 'array-contains', label: 'Ευκαιρίες πώλησης' },
    { collection: COLLECTIONS.COMMUNICATIONS, contactField: 'contactId', contactQueryType: 'equals', scopeField: 'projectId', scopeQueryType: 'equals', label: 'Επικοινωνίες' },
    { collection: COLLECTIONS.ATTENDANCE_EVENTS, contactField: 'contactId', contactQueryType: 'equals', scopeField: 'projectId', scopeQueryType: 'equals', label: 'Συμβάντα παρουσίας εργατοτεχνίτη' },
    { collection: COLLECTIONS.EMPLOYMENT_RECORDS, contactField: 'contactId', contactQueryType: 'equals', scopeField: 'projectId', scopeQueryType: 'equals', label: 'Εγγραφές απασχόλησης / ένσημα / εισφορές' },
  ],
  building: [
    { collection: COLLECTIONS.PARKING_SPACES, contactField: 'commercial.ownerContactIds', contactQueryType: 'array-contains', scopeField: 'buildingId', scopeQueryType: 'equals', label: 'Θέσεις parking' },
    { collection: COLLECTIONS.STORAGE, contactField: 'commercial.ownerContactIds', contactQueryType: 'array-contains', scopeField: 'buildingId', scopeQueryType: 'equals', label: 'Αποθήκες' },
  ],
  // TODO Phase 2: property-scoped deps (legal_contracts.professionals[] — needs denormalization)
};

// ============================================================================
// HELPERS
// ============================================================================

/** Get the Firestore collection name for a given entity type */
export function getEntityCollection(entityType: EntityType): string {
  const map: Record<EntityType, string> = {
    contact: COLLECTIONS.CONTACTS,
    property: COLLECTIONS.PROPERTIES,
    floor: COLLECTIONS.FLOORS,
    project: COLLECTIONS.PROJECTS,
    building: COLLECTIONS.BUILDINGS,
    company: COLLECTIONS.COMPANIES,
    parking: COLLECTIONS.PARKING_SPACES,
    storage: COLLECTIONS.STORAGE,
    // ADR-963: ο ρόλος του λογαριασμού στο Λογιστικό (ίδιο id με την ταυτότητα της επαφής του χώρου).
    'bank-account': COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS,
  };
  return map[entityType];
}

/**
 * Validate that a string is an entity type the deletion guard governs.
 *
 * ⚠️ **Deliberately NOT named `isValidEntityType`, and deliberately not merged
 * with `isPlatformEntityType` in `config/domain-constants`.** The two answer different
 * questions over two genuinely different sets, and the difference is not
 * cosmetic:
 *
 * - here (8): contact, property, floor, project, building, company, **parking**, storage
 * - there (14): …, **parking_spot**, storage_unit, lead, conversation, quote, material, …
 *
 * The same physical thing is spelled `parking` in the deletion domain and
 * `parking_spot` in the storage/ID domain, and seven storage types have no
 * deletion rules at all. Merging them would silently widen a security gate:
 * whichever side inherited the other's list would start accepting entity types
 * it has no rules for — a deletion route that lets through a type with no
 * dependency checks, or a storage path built for a type that cannot be swept.
 *
 * The relationship is pinned by anchors in
 * `config/__tests__/deletion-registry-storage.test.ts`; change the sets there
 * first, on purpose, or not at all.
 */
export function isDeletableEntityType(value: string): value is EntityType {
  return value in DELETION_REGISTRY;
}
