import 'server-only';

/**
 * @fileoverview Το σώμα αιτήματος των routes τραπεζικών λογαριασμών (POST · PATCH)
 * @description ΕΝΑ σημείο για το «διάβασε JSON αντικείμενο ή απάντησε 400» — πριν ζούσε αντιγραμμένο
 *   στα δύο routes (CHECK 3.28 · ADR-963).
 */

import { NextRequest, NextResponse } from 'next/server';

/** Το σώμα ως αντικείμενο πεδίων — ή η απάντηση 400 όταν λείπει ή δεν είναι αντικείμενο. */
export async function readObjectBody(req: NextRequest): Promise<Record<string, unknown> | NextResponse> {
  const body: unknown = await req.json();
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ success: false, error: 'Request body is required' }, { status: 400 });
  }
  return body as Record<string, unknown>;
}
