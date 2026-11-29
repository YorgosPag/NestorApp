/**
 * =============================================================================
 * 🏢 PROPERTY SHOWCASE — Brand logo assets loader (ADR-312 Phase 8)
 * =============================================================================
 *
 * Resolves the company + Nestor App logo bytes for PDF embedding. Shared by
 * every PDF entrypoint (generate, standalone pdf, regenerate) so the branding
 * shown in the header/footer is identical across surfaces.
 *
 * Sources, in order:
 *  - Company logo:
 *    1. the **workspace** logo (`branding.logoFileId`, ADR-951 §4.11) — bytes read through the ONE public-version
 *       reader (pinned GCS generation + sha256 + owner check), exactly what `/api/public/brand-logo/{fileId}`
 *       serves. Never a URL fetch: `logoUrl` is then a same-origin path the server cannot (and must not) fetch;
 *    2. an absolute http(s) URL from `branding.logoUrl` (a project contact that is not the workspace);
 *    3. the bundled `public/images/pagonis-energo-logo.png` fallback.
 *    ⚠️ (2) downloads a URL from a contact document server-side — pre-existing SSRF-shaped pattern, reported in
 *    ADR-951 §4.11, not changed here.
 *  - Nestor App logo: always the bundled `public/images/nestor-app-logo.png`.
 *
 * Never throws — a failure yields `undefined` and the renderer degrades to a
 * text-only header/footer.
 *
 * @module services/property-showcase/brand-logo-assets
 */

import 'server-only';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { ShowcasePhotoAsset } from '@/services/pdf/renderers/PropertyShowcaseRenderer';
import type { ShowcaseCompanyBranding } from '@/services/company/company-branding-resolver';
import { createModuleLogger } from '@/lib/telemetry/Logger';
import {
  findPublicBrandLogoVersion,
  readPublicBrandLogoImage,
} from '@/server/company/brand-logo-public-read.server';

const logger = createModuleLogger('BrandLogoAssets');

export interface BrandLogoAssets {
  companyLogo?: ShowcasePhotoAsset;
  nestorAppLogo?: ShowcasePhotoAsset;
}

export async function loadBrandLogoAssets(
  branding: ShowcaseCompanyBranding,
): Promise<BrandLogoAssets> {
  const [companyLogo, nestorAppLogo] = await Promise.all([
    loadCompanyLogo(branding),
    readLogoFromPublic('nestor-app-logo', 'nestor-app-logo.png'),
  ]);
  return { companyLogo, nestorAppLogo };
}

const COMPANY_LOGO_ID = 'company-logo';

async function loadCompanyLogo(branding: ShowcaseCompanyBranding): Promise<ShowcasePhotoAsset | undefined> {
  if (branding.logoFileId) {
    const workspaceLogo = await readWorkspaceLogo(branding.logoFileId);
    return workspaceLogo ?? readLogoFromPublic(COMPANY_LOGO_ID, 'pagonis-energo-logo.png');
  }
  const url = branding.logoUrl?.trim();
  return url && /^https?:\/\//i.test(url)
    ? fetchLogoFromUrl(COMPANY_LOGO_ID, url)
    : readLogoFromPublic(COMPANY_LOGO_ID, 'pagonis-energo-logo.png');
}

/** The workspace logo version's proven bytes — or `undefined` (logged by the reader). */
async function readWorkspaceLogo(fileId: string): Promise<ShowcasePhotoAsset | undefined> {
  const version = await findPublicBrandLogoVersion(fileId);
  const image = version === null ? null : await readPublicBrandLogoImage(version);
  if (image === null) return undefined;
  return { id: COMPANY_LOGO_ID, bytes: image.bytes, format: image.format, displayName: COMPANY_LOGO_ID };
}

async function readLogoFromPublic(
  id: string,
  filename: string,
): Promise<ShowcasePhotoAsset | undefined> {
  try {
    const fullPath = path.join(process.cwd(), 'public', 'images', filename);
    const buffer = await fs.readFile(fullPath);
    const lower = filename.toLowerCase();
    const format: 'JPEG' | 'PNG' = lower.endsWith('.jpg') || lower.endsWith('.jpeg') ? 'JPEG' : 'PNG';
    return { id, bytes: new Uint8Array(buffer), format, displayName: filename };
  } catch (err) {
    logger.warn('Brand logo bundled asset read failed', {
      filename, error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  }
}

async function fetchLogoFromUrl(
  id: string,
  url: string,
): Promise<ShowcasePhotoAsset | undefined> {
  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const buf = new Uint8Array(await res.arrayBuffer());
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    const format: 'JPEG' | 'PNG' = ct.includes('jpeg') || /\.jpe?g($|\?)/i.test(url)
      ? 'JPEG'
      : 'PNG';
    return { id, bytes: buf, format, displayName: id };
  } catch (err) {
    logger.warn('Brand logo URL fetch failed', {
      url, error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  }
}
