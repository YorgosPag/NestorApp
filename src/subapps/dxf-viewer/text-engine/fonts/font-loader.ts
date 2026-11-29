/**
 * FontLoader — async font loading pipeline (ADR-344 Phase 2, Q18 + Q20).
 *
 * Handles TTF/OTF/WOFF/WOFF2 via opentype.js.
 * Company fonts are fetched from Firebase Storage signed URLs.
 * Missing SHX fonts are recorded in MissingFontReport for banner + highlight.
 *
 * @module text-engine/fonts/font-loader
 */

import type { Font } from 'opentype.js';
import { fontCache } from './font-cache';
// ADR-922 §5.1 — η ΜΙΑ διαδρομή bytes → Font → fontCache (κοινή με τον server).
import { parseFontBytes, registerFontBytes } from './font-bytes';
// 🔴 ADR-786 §4 — η ΙΔΙΑ γραμματοσειρά δηλώνεται ταυτόχρονα στο CSS σύστημα του εγγράφου, από
// τα ΙΔΙΑ bytes. Εδώ και όχι σε stylesheet: ένας κανόνας `@font-face` θα ήταν δεύτερος
// κατάλογος «όνομα → αρχείο» που κανείς δεν συγκρίνει με τον πρώτο (σχήμα CHECK 3.34).
import { registerCssFontFace } from './css-font-registry';
import { lookupSubstitute } from './font-substitution-table';
import { COLLECTIONS } from '@/config/firestore-collections';
import { db, storage } from '@/lib/firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface MissingFontReport {
  /** SHX/font names that were not found. */
  readonly missing: string[];
  /** missing name → substitute family name. */
  readonly substitutions: Record<string, string>;
  /** DXF entity IDs whose rendering used a substitute. */
  readonly affectedEntityIds: string[];
}

export interface CompanyFontMeta {
  id: string;
  companyId: string;
  name: string;
  fileName: string;
  format: 'ttf' | 'otf' | 'woff' | 'woff2' | 'shx';
}

// ─── URL → Font ───────────────────────────────────────────────────────────────

/** Fetch a font URL → parse with opentype.js → cache by name. */
export async function loadFont(url: string, cacheName?: string): Promise<Font> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`FontLoader: HTTP ${response.status} fetching ${url}`);
  }
  const buffer = await response.arrayBuffer();
  return loadFontFromBuffer(buffer, cacheName);
}

/** Parse an ArrayBuffer → opentype.Font → cache by name (if provided). */
export function loadFontFromBuffer(buffer: ArrayBuffer, cacheName?: string): Font {
  const cached = fontCache.getByBuffer(buffer);
  if (cached) return cached;

  if (!cacheName) return parseFontBytes(buffer);
  const font = registerFontBytes(cacheName, buffer);
  // ADR-786 §4 — μία γραμμή πιο κάτω από την εγγραφή στο `fontCache`, επίτηδες: η αναλλοίωτη
  // «ό,τι μπορεί να ζωγραφίσει ο καμβάς μπορεί να ζωγραφίσει και το DOM» δεν συντηρείται από
  // κανέναν — ισχύει επειδή τα δύο μητρώα γεμίζουν στο ίδιο σημείο, από το ίδιο buffer.
  registerCssFontFace(cacheName, buffer);
  return font;
}

// ─── Company font (Firebase Storage) ─────────────────────────────────────────

/**
 * Load a company-scoped font from Firebase Storage.
 * Uses fontCache to skip re-fetching on subsequent calls.
 */
export async function loadCompanyFont(
  companyId: string,
  fileName: string,
): Promise<Font> {
  const cacheKey = `company:${companyId}:${fileName}`;
  const cached = fontCache.get(cacheKey);
  if (cached) return cached;

  const storageRef = ref(storage, `fonts/${companyId}/${fileName}`);
  const url = await getDownloadURL(storageRef);
  return loadFont(url, cacheKey);
}

// ─── Missing font report ──────────────────────────────────────────────────────

/**
 * Build a MissingFontReport for a set of style names that could not be resolved.
 * sceneEntities is typed loosely — the caller provides what it has.
 */
export function buildMissingFontReport(
  missingStyleNames: string[],
  sceneEntities: Array<{ id: string; styleName?: string }>,
): MissingFontReport {
  if (missingStyleNames.length === 0) {
    return { missing: [], substitutions: {}, affectedEntityIds: [] };
  }

  const substitutions: Record<string, string> = {};
  for (const name of missingStyleNames) {
    const entry = lookupSubstitute(name);
    substitutions[name] = entry.substituteFamily;
  }

  const missingSet = new Set(missingStyleNames.map((n) => n.toLowerCase()));
  const affectedEntityIds = sceneEntities
    .filter((e) => e.styleName && missingSet.has(e.styleName.toLowerCase()))
    .map((e) => e.id);

  return { missing: missingStyleNames, substitutions, affectedEntityIds };
}

// ─── Company font list helper ─────────────────────────────────────────────────

/** Fetch all registered company fonts from Firestore (metadata only). */
export async function listCompanyFontsMeta(
  companyId: string,
): Promise<CompanyFontMeta[]> {
  const q = query(
    collection(db, COLLECTIONS.COMPANY_FONTS),
    where('companyId', '==', companyId),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as CompanyFontMeta);
}
