/**
 * =============================================================================
 * GET /api/public/brand-logo/{fileId} — δημόσιο, αμετάβλητο λογότυπο χώρου (ADR-951 §4.11)
 * =============================================================================
 *
 * Η πόρτα από την οποία η **βιτρίνα web** και το **email** δείχνουν το λογότυπο του χώρου σε ανώνυμο αναγνώστη. Το
 * `/api/storage/file` θέλει σύνδεση (403 σε ανώνυμο), και ένα email δεν στέλνει cookie.
 *
 * 🔑 **Αδιαφανές, αμετάβλητο asset link** (πρότυπο Stripe file links): ένα `fileId` = μία έκδοση = ένα σύνολο bytes για
 *    πάντα ⇒ `public, max-age=31536000, immutable` και `ETag` = sha256. Το id του χώρου **δεν** φαίνεται.
 * 🔑 **Μόνο καταγεγραμμένες εκδόσεις λογοτύπου** — ποτέ διαδρομή Storage. Bytes καρφωμένα στη γενιά GCS και ελεγμένα
 *    με sha256 **πριν** σταλούν. Το `If-None-Match` απαντιέται από την εύρεση, χωρίς ανάγνωση Storage.
 * 🔑 **Κάθε άρνηση είναι το ΙΔΙΟ 404**, με `no-store`: άκυρο id, ανύπαρκτο, αμφίσημο, ξένος κάτοχος, χαλασμένα bytes.
 * 🔑 Αυθεντικοποίηση **καμία, ρητά**: το λογότυπο είναι δημόσια επωνυμία, όπως το `/web/image/res.company/{id}/logo`
 *    του Odoo. Το όριο ρυθμού είναι η βαθμίδα των αμετάβλητων εικόνων (`ASSET`, ADR-655).
 *
 * @module app/api/public/brand-logo/[fileId]/route
 */

import { NextRequest, NextResponse } from 'next/server';

import { withAssetRateLimit } from '@/lib/middleware/with-rate-limit';
import { ENTERPRISE_ID_PREFIXES } from '@/services/enterprise-id-prefixes';
import { isEnterpriseIdOfPrefix } from '@/services/enterprise-id-parse';
import {
  findPublicBrandLogoVersion,
  readPublicBrandLogoImage,
} from '@/server/company/brand-logo-public-read.server';

export const dynamic = 'force-dynamic';

/** Ένα URL = ένα σύνολο bytes για πάντα (η έκδοση είναι αμετάβλητη και δεν σβήνεται ποτέ). */
const IMMUTABLE_PUBLIC_CACHE = 'public, max-age=31536000, immutable';

function notFound(): NextResponse {
  return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
}

/** Ταιριάζει το `If-None-Match` με το ETag; (λίστα ή `*`, σύγκριση weak κατά RFC 9110 §13.1.2) */
function matchesEtag(header: string | null, etag: string): boolean {
  if (header === null) return false;
  return header.split(',').some((candidate) => {
    const value = candidate.trim().replace(/^W\//, '');
    return value === '*' || value === etag;
  });
}

async function serveBrandLogo(request: NextRequest, fileId: string): Promise<NextResponse> {
  if (!isEnterpriseIdOfPrefix(fileId, ENTERPRISE_ID_PREFIXES.FILE)) return notFound();
  const version = await findPublicBrandLogoVersion(fileId);
  if (version === null) return notFound();
  const etag = `"${version.brandLogo.sha256}"`;
  const headers = { 'Cache-Control': IMMUTABLE_PUBLIC_CACHE, ETag: etag, 'X-Content-Type-Options': 'nosniff' };
  if (matchesEtag(request.headers.get('if-none-match'), etag)) {
    return new NextResponse(null, { status: 304, headers });
  }
  const image = await readPublicBrandLogoImage(version);
  if (image === null) return notFound();
  return new NextResponse(Buffer.from(image.bytes), {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': version.brandLogo.contentType,
      'Content-Length': String(image.bytes.byteLength),
    },
  });
}

export async function GET(
  request: NextRequest,
  segmentData: { params: Promise<{ fileId: string }> },
) {
  const { fileId } = await segmentData.params;
  const handler = withAssetRateLimit(async (req: NextRequest) => serveBrandLogo(req, fileId));
  return handler(request);
}
