import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import { getOwnedVault, runConsoleQuery } from '@/lib/nurdb-store';

type RouteContext = { params: Promise<{ vaultId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { vaultId } = await context.params;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const sql = typeof body.sql === 'string' ? body.sql : '';
  const useDialect = typeof body.useDialect === 'boolean' ? body.useDialect : undefined;

  const outcome = await runConsoleQuery(session, vaultId, sql, useDialect);
  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error, code: 'code' in outcome ? outcome.code : undefined },
      { status: outcome.status }
    );
  }

  const vault = await getOwnedVault(session, vaultId);
  return NextResponse.json({
    result: outcome.result,
    metrics: outcome.metrics,
    vault,
  });
}
