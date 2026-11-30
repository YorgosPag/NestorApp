/**
 * @file Versioning Configuration — Constants for Optimistic Concurrency Control
 * @module config/versioning-config
 *
 * 🏢 ENTERPRISE: SPEC-256A — Single source of truth for versioning constants.
 *
 * @see src/types/versioning.ts (types)
 * @see src/lib/firestore/version-check.ts (server logic)
 */

// ============================================
// CONSTANTS
// ============================================

/** Firestore field name for version counter */
export const VERSION_FIELD = '_v' as const;

/** Default version for documents that have never been versioned */
export const DEFAULT_VERSION = 0;

/** HTTP status code for version conflicts */
export const CONFLICT_STATUS = 409;

/** Error code sent in 409 response body */
export const CONFLICT_CODE = 'VERSION_CONFLICT' as const;

/** 409 code: the PO total the server computes differs from the one the form showed (ADR-923 §5.11 «3γ», Α9). */
export const PO_PRICING_CONFLICT_CODE = 'PO_PRICING_CHANGED' as const;

/** 409 code: η κλίμακα μέτρησης του ΑΡΧΕΙΟΥ άλλαξε στο μεταξύ — η βαθμονόμηση/αναίρεση δεν σβήνει ξένη δήλωση (ADR-340 §3.13 Β). */
export const FILE_SCALE_CONFLICT_CODE = 'FILE_SCALE_CONFLICT' as const;

/** 409 code: η κλίμακα του ΑΡΧΕΙΟΥ δεν μπορεί να ακολουθήσει αυτή τη βαθμονόμηση (ADR-340 §3.13 Β). */
export const FILE_SCALE_BLOCKED_CODE = 'FILE_SCALE_BLOCKED' as const;

/**
 * Collections excluded from versioning (append-only / immutable).
 * These collections never need conflict detection because documents
 * are created once and never updated, or are system-managed.
 */
