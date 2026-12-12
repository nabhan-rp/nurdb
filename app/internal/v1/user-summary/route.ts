import { NextRequest, NextResponse } from 'next/server';
import { constantTimeEqual } from '@/shared/nurdb-core';
import { resolveCloudflareEnv } from '@/lib/vz-accounts';
import { getReadOnlyUserSummaryForDashboard } from '@/lib/nurdb-store';

/**
 * Standardized VZ Ecosystem Read-Only User Summary endpoint for `myaccount.vz.gay` (`vzdashboard`).
 * Authenticated via constant-time `X-VZ-Internal-Secret` against `INTERNAL_RPC_SECRET`.
 */
export async function GET(req: NextRequest) {
  const cfEnv = await resolveCloudflareEnv();
  const expectedSecret = (
    process.env.INTERNAL_RPC_SECRET ||
    (typeof cfEnv?.INTERNAL_RPC_SECRET === 'string' ? cfEnv.INTERNAL_RPC_SECRET : '')
  ).trim();

  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: 'INTERNAL_RPC_NOT_CONFIGURED' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const providedSecret = (req.headers.get('x-vz-internal-secret') || '').trim();
  const enc = new TextEncoder();
  if (
    !providedSecret ||
    !constantTimeEqual(enc.encode(expectedSecret), enc.encode(providedSecret))
  ) {
    return NextResponse.json(
      { ok: false, error: 'UNAUTHORIZED' },
      { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const sub = (
    req.headers.get('x-vz-user-sub') ||
    req.nextUrl.searchParams.get('sub') ||
    ''
  ).trim();
  if (!sub || sub.length < 3 || sub.length > 128) {
    return NextResponse.json(
      { ok: false, error: 'MISSING_USER_SUB' },
      { status: 400, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const summary = await getReadOnlyUserSummaryForDashboard(sub);
  return NextResponse.json(summary, {
    status: 200,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
