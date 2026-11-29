/**
 * =============================================================================
 * 🏢 COMPANY BRANDING RESOLVER — hierarchical SSoT (ADR-312 Phase 3.7 / 9)
 * =============================================================================
 *
 * Resolves the company branding block the public showcase surfaces display,
 * by walking the domain hierarchy:
 *
 *   Property  (projectId)
 *     └── Project  (linkedCompanyId)
 *           └── Contact  type=company  ← PRIMARY branding source
 *
 * Fallback — when the hierarchy is incomplete (no `projectId`, project missing,
 * or no `linkedCompanyId`) — the tenant document `companies/{companyId}` is
 * used. When even that is absent, the identifier-based `Company #<idPrefix>`
 * fallback from `company-name-resolver` kicks in.
 *
 * Phase 9 widens the block to expose every non-primary phone/email/website
 * plus the full `addresses[]` and `socialMedia[]` arrays, so the showcase top
 * container (web + PDF + HTML email) can render the complete company identity.
 *
 * @module services/company/company-branding-resolver
 */

import type { Firestore } from 'firebase-admin/firestore';
import { COLLECTIONS } from '@/config/firestore-collections';
import { brandLogoPublicPath } from '@/lib/company/brand-logo-public-url';
import { brandLogoOf } from '@/lib/company/brand-logo-ref';
import { isWorkspaceSelfContact, selfContactOf } from '@/lib/company/self-contact-ref';
import { resolveCompanyDisplayName } from './company-name-resolver';
import { isSocialPlatform, type SocialPlatform } from '@/lib/contact/social-media-type-vocabulary';
import { buildSocialProfileUrl, normaliseSocialHandle } from '@/lib/contact/social-platform-profiles';

export type BrandingSource = 'contact' | 'tenant' | 'fallback';

export interface ShowcaseContactPhone {
  value: string;
  label?: string;
}

export interface ShowcaseContactEmail {
  value: string;
  label?: string;
}

export interface ShowcaseContactWebsite {
  url: string;
  label?: string;
}

export interface ShowcaseContactSocial {
  /** Η πλατφόρμα της επαφής ΑΥΤΟΥΣΙΑ — ρίζα `SOCIAL_PLATFORMS` (ADR-327 §8.5.4), ποτέ υποσύνολο. */
  platform: SocialPlatform;
  url: string;
  username?: string;
  label?: string;
}

export interface ShowcaseCompanyBranding {
  name: string;
  /** Primary phone — preserved for the legacy footer contact line. */
  phone?: string;
  /** Primary email — preserved for the legacy footer contact line. */
  email?: string;
  /** Primary website — preserved for the legacy footer contact line. */
  website?: string;
  /**
   * The company logo URL (ADR-312 Phase 8). When undefined the showcase surfaces fall back to the bundled
   * `/images/pagonis-energo-logo.png` asset. Empty strings are normalised to undefined.
   * - a project contact that is **not** the workspace ⇒ its own `contacts.logoURL` (ADR-951 Β2β (β));
   * - the **workspace** (its self-contact, or the tenant fallback) ⇒ the same-origin **public, immutable** path of
   *   `companies/{id}.brandLogo` (`brandLogoPublicPath`, ADR-951 §4.11). The derived `companies.logoURL` is an
   *   auth-gated proxy path and is never read here.
   */
  logoUrl?: string;
  /**
   * The `fileId` of the workspace logo version behind `logoUrl` — set **only** when the brand is the workspace.
   * The PDF reads the bytes through it (generation + sha256), never by fetching a URL. Public by design: the same id
   * is already in `logoUrl`, and this object is sent whole to anonymous showcase viewers — so no storage path or
   * workspace id ever goes here.
   */
  logoFileId?: string;
  /** Every non-empty phone on the contact, primary first (ADR-312 Phase 9). */
  phones?: ShowcaseContactPhone[];
  /** Every non-empty email on the contact, primary first (ADR-312 Phase 9). */
  emails?: ShowcaseContactEmail[];
  /** Pre-formatted address lines, primary first (ADR-312 Phase 9). */
  addresses?: string[];
  /** Every non-empty website on the contact (ADR-312 Phase 9). */
  websites?: ShowcaseContactWebsite[];
  /** Social network handles normalised to absolute URLs (ADR-312 Phase 9). */
  socialMedia?: ShowcaseContactSocial[];
  /** Which layer of the hierarchy produced this branding (for observability). */
  source: BrandingSource;
}

export interface ResolveBrandingParams {
  adminDb: Firestore;
  /** The resolved property document data. Used to discover `projectId`. */
  propertyData: Record<string, unknown>;
  /** Tenant id (used as last-resort fallback). */
  companyId: string;
  /**
   * Which source to resolve branding from:
   * - `'auto'` (default): Property → Project → linked Contact, then tenant fallback.
   * - `'tenant'`: skip the contact chain and resolve directly from the tenant
   *   company. Used by project showcases where the brand must represent the
   *   developer/tenant, not the project's linked client contact.
   */
  brandingSource?: 'auto' | 'tenant';
}

interface PrimaryCarrier {
  isPrimary?: boolean;
}

function pickValue<T extends PrimaryCarrier & Record<string, unknown>>(
  arr: unknown,
  field: keyof T,
): string | undefined {
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const entries = arr as T[];
  const primary = entries.find((e) => e?.isPrimary === true);
  const pick = (primary ?? entries[0]) as T | undefined;
  const raw = pick?.[field];
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  return undefined;
}

function pickNonEmptyString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function sortPrimaryFirst<T extends PrimaryCarrier>(arr: T[]): T[] {
  return [...arr].sort((a, b) => {
    const ap = a?.isPrimary === true ? 0 : 1;
    const bp = b?.isPrimary === true ? 0 : 1;
    return ap - bp;
  });
}

function pickAllPhones(arr: unknown): ShowcaseContactPhone[] | undefined {
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const entries = arr as Array<PrimaryCarrier & { number?: string; label?: string; countryCode?: string }>;
  const mapped = sortPrimaryFirst(entries)
    .map<ShowcaseContactPhone | undefined>((e) => {
      const value = pickNonEmptyString(e.number);
      if (!value) return undefined;
      const cc = pickNonEmptyString(e.countryCode);
      const full = cc && !value.startsWith('+') ? `${cc} ${value}` : value;
      const label = pickNonEmptyString(e.label);
      return label ? { value: full, label } : { value: full };
    })
    .filter((v): v is ShowcaseContactPhone => v !== undefined);
  return mapped.length > 0 ? mapped : undefined;
}

function pickAllEmails(arr: unknown): ShowcaseContactEmail[] | undefined {
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const entries = arr as Array<PrimaryCarrier & { email?: string; label?: string }>;
  const mapped = sortPrimaryFirst(entries)
    .map<ShowcaseContactEmail | undefined>((e) => {
      const value = pickNonEmptyString(e.email);
      if (!value) return undefined;
      const label = pickNonEmptyString(e.label);
      return label ? { value, label } : { value };
    })
    .filter((v): v is ShowcaseContactEmail => v !== undefined);
  return mapped.length > 0 ? mapped : undefined;
}

function pickAllWebsites(arr: unknown): ShowcaseContactWebsite[] | undefined {
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const entries = arr as Array<PrimaryCarrier & { url?: string; label?: string }>;
  const mapped = sortPrimaryFirst(entries)
    .map<ShowcaseContactWebsite | undefined>((e) => {
      const url = pickNonEmptyString(e.url);
      if (!url) return undefined;
      const label = pickNonEmptyString(e.label);
      return label ? { url, label } : { url };
    })
    .filter((v): v is ShowcaseContactWebsite => v !== undefined);
  return mapped.length > 0 ? mapped : undefined;
}

interface RawAddress {
  street?: string;
  number?: string;
  city?: string;
  postalCode?: string;
  region?: string;
  country?: string;
  isPrimary?: boolean;
}

function formatContactAddressLine(addr: RawAddress): string | undefined {
  const parts: string[] = [];
  const streetParts = [addr.street, addr.number].map(pickNonEmptyString).filter(Boolean) as string[];
  if (streetParts.length > 0) parts.push(streetParts.join(' '));
  const locality = [addr.postalCode, addr.city].map(pickNonEmptyString).filter(Boolean) as string[];
  if (locality.length > 0) parts.push(locality.join(' '));
  const region = pickNonEmptyString(addr.region);
  if (region) parts.push(region);
  const country = pickNonEmptyString(addr.country);
  if (country && country.toUpperCase() !== 'GR' && country !== 'Ελλάδα' && country !== 'Greece') {
    parts.push(country);
  }
  return parts.length > 0 ? parts.join(', ') : undefined;
}

function pickAllAddresses(arr: unknown): string[] | undefined {
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const entries = arr as Array<RawAddress & PrimaryCarrier>;
  const mapped = sortPrimaryFirst(entries)
    .map((e) => formatContactAddressLine(e))
    .filter((v): v is string => typeof v === 'string' && v.length > 0);
  return mapped.length > 0 ? mapped : undefined;
}

// Η πλατφόρμα κρίνεται από τη ΡΙΖΑ: πριν (ADR-327 §8.5.4) ένα τοπικό υποσύνολο 7 τιμών έκανε
// tiktok/whatsapp/telegram ⇒ `other`, και λογαριασμός με μόνο όνομα χρήστη χανόταν από βιτρίνα και email.
function normaliseSocialPlatform(raw: unknown): SocialPlatform {
  const v = pickNonEmptyString(raw)?.toLowerCase();
  return isSocialPlatform(v) ? v : 'other';
}

function pickAllSocials(arr: unknown): ShowcaseContactSocial[] | undefined {
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const entries = arr as Array<{
    platform?: unknown;
    username?: unknown;
    url?: unknown;
    label?: unknown;
  }>;
  const mapped = entries
    .map<ShowcaseContactSocial | undefined>((e) => {
      const platform = normaliseSocialPlatform(e.platform);
      const rawUsername = pickNonEmptyString(e.username);
      const username = rawUsername ? normaliseSocialHandle(platform, rawUsername) : undefined;
      const finalUrl = pickNonEmptyString(e.url) ?? (username ? buildSocialProfileUrl(platform, username) : undefined);
      if (!finalUrl) return undefined;
      const label = pickNonEmptyString(e.label);
      const base: ShowcaseContactSocial = { platform, url: finalUrl };
      if (username) base.username = username;
      if (label) base.label = label;
      return base;
    })
    .filter((v): v is ShowcaseContactSocial => v !== undefined);
  return mapped.length > 0 ? mapped : undefined;
}

function extractContactBranding(
  contact: Record<string, unknown>,
  contactId: string,
): ShowcaseCompanyBranding {
  return {
    name: resolveCompanyDisplayName({
      id: contactId,
      companyName: contact.companyName as string | undefined,
      tradeName: contact.tradeName as string | undefined,
      legalName: contact.legalName as string | undefined,
      displayName: contact.displayName as string | undefined,
    }),
    email: pickValue<{ isPrimary?: boolean; email?: string } & Record<string, unknown>>(
      contact.emails,
      'email',
    ),
    phone: pickValue<{ isPrimary?: boolean; number?: string } & Record<string, unknown>>(
      contact.phones,
      'number',
    ),
    website: pickValue<{ url?: string } & Record<string, unknown>>(
      contact.websites,
      'url',
    ),
    logoUrl: pickNonEmptyString(contact.logoURL),
    phones: pickAllPhones(contact.phones),
    emails: pickAllEmails(contact.emails),
    addresses: pickAllAddresses(contact.addresses),
    websites: pickAllWebsites(contact.websites),
    socialMedia: pickAllSocials(contact.socialMedia),
    source: 'contact',
  };
}

/**
 * The workspace logo as the showcase shows it (ADR-951 §4.11): the public, immutable path of
 * `companies/{id}.brandLogo` + its `fileId`. No `brandLogo` ⇒ both undefined (the bundled default) — never the derived,
 * auth-gated `companies.logoURL`, never the self-contact's hidden `logoURL` (ADR-951 §4.8).
 */
function workspaceLogoOf(tenant: Record<string, unknown>): Pick<ShowcaseCompanyBranding, 'logoUrl' | 'logoFileId'> {
  const logo = brandLogoOf(tenant);
  return logo === null
    ? { logoUrl: undefined, logoFileId: undefined }
    : { logoUrl: brandLogoPublicPath(logo.fileId), logoFileId: logo.fileId };
}

function extractTenantBranding(
  tenant: Record<string, unknown>,
  tenantId: string,
): ShowcaseCompanyBranding {
  const legacyPhone = pickNonEmptyString(tenant.phone);
  const legacyEmail = pickNonEmptyString(tenant.email);
  const legacyWebsite = pickNonEmptyString(tenant.website);
  return {
    name: resolveCompanyDisplayName({
      id: tenantId,
      name: tenant.name as string | undefined,
      companyName: tenant.companyName as string | undefined,
      tradeName: tenant.tradeName as string | undefined,
      legalName: tenant.legalName as string | undefined,
      displayName: tenant.displayName as string | undefined,
    }),
    phone: legacyPhone,
    email: legacyEmail,
    website: legacyWebsite,
    ...workspaceLogoOf(tenant),
    phones:
      pickAllPhones(tenant.phones)
      ?? (legacyPhone ? [{ value: legacyPhone }] : undefined),
    emails:
      pickAllEmails(tenant.emails)
      ?? (legacyEmail ? [{ value: legacyEmail }] : undefined),
    addresses: pickAllAddresses(tenant.addresses),
    websites:
      pickAllWebsites(tenant.websites)
      ?? (legacyWebsite ? [{ url: legacyWebsite }] : undefined),
    socialMedia: pickAllSocials(tenant.socialMedia),
    source: 'tenant',
  };
}

/**
 * Οι λογαριασμοί social του **μισθωτή** (`companies/{companyId}`), ίδιοι με αυτούς της βιτρίνας. Τους διαβάζει η
 * δημόσια σελίδα τιμολογίου για τα κανάλια συνομιλίας του εκδότη. Κενό όταν δεν υπάρχει έγγραφο ή λογαριασμός.
 */
export async function resolveTenantSocialAccounts(
  adminDb: Firestore,
  companyId: string,
): Promise<ShowcaseContactSocial[]> {
  const snap = await adminDb.collection(COLLECTIONS.COMPANIES).doc(companyId).get();
  return snap.exists ? pickAllSocials(snap.data()?.socialMedia) ?? [] : [];
}

interface LinkedContact {
  readonly id: string;
  readonly data: Record<string, unknown>;
}

/** Property → Project → `linkedCompanyId` → the contact document, or `null` when any link is missing. */
async function readLinkedContact(adminDb: Firestore, projectId: string): Promise<LinkedContact | null> {
  const projectSnap = await adminDb.collection(COLLECTIONS.PROJECTS).doc(projectId).get();
  if (!projectSnap.exists) return null;
  const linkedContactId = (projectSnap.data() as Record<string, unknown> | undefined)?.linkedCompanyId;
  if (typeof linkedContactId !== 'string' || linkedContactId === '') return null;
  const contactSnap = await adminDb.collection(COLLECTIONS.CONTACTS).doc(linkedContactId).get();
  return contactSnap.exists ? { id: linkedContactId, data: contactSnap.data() ?? {} } : null;
}

/** The tenant document `companies/{companyId}`, or `null` when absent. Read ONCE per resolution. */
async function readTenant(adminDb: Firestore, companyId: string): Promise<Record<string, unknown> | null> {
  const snap = await adminDb.collection(COLLECTIONS.COMPANIES).doc(companyId).get();
  return snap.exists ? snap.data() ?? {} : null;
}

/**
 * The linked contact's branding. When that contact **is** the workspace (ADR-951 self-contact) its details stay, but
 * the logo is the workspace logo — the contact's own `logoURL` is hidden history (§4.8). Any other contact keeps its
 * own logo unchanged (Β2β (β)).
 */
function linkedContactBranding(contact: LinkedContact, tenant: Record<string, unknown> | null): ShowcaseCompanyBranding {
  const branding = extractContactBranding(contact.data, contact.id);
  if (tenant === null || !isWorkspaceSelfContact(contact.id, selfContactOf(tenant))) return branding;
  return { ...branding, ...workspaceLogoOf(tenant) };
}

/**
 * Resolve showcase company branding via domain hierarchy with graceful
 * fallback. Never throws — worst case returns an identifier-based label.
 */
export async function resolveShowcaseCompanyBranding(
  params: ResolveBrandingParams,
): Promise<ShowcaseCompanyBranding> {
  const { adminDb, propertyData, companyId, brandingSource = 'auto' } = params;
  // The tenant answers BOTH "is the linked contact the workspace?" and the fallback — one read, in parallel.
  const tenantRead = readTenant(adminDb, companyId);

  // ── Primary path: Property → Project → Contact ───────────────────────────
  // Skipped when `brandingSource === 'tenant'` — project showcase must always
  // use the tenant/developer brand, not the linked client contact.
  const projectId = propertyData.projectId as string | undefined;
  if (brandingSource === 'auto' && projectId) {
    const [contact, tenant] = await Promise.all([readLinkedContact(adminDb, projectId), tenantRead]);
    if (contact !== null) return linkedContactBranding(contact, tenant);
  }

  // ── Fallback path: tenant companies/{companyId} ──────────────────────────
  const tenant = await tenantRead;
  if (tenant !== null) {
    return extractTenantBranding(tenant, companyId);
  }

  // ── Last-resort fallback ─────────────────────────────────────────────────
  return {
    name: resolveCompanyDisplayName({ id: companyId }),
    source: 'fallback',
  };
}
