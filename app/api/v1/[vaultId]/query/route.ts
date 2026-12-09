import { NextRequest, NextResponse } from 'next/server';
import { runPublicDataPlaneQuery } from '@/lib/nurdb-store';

type RouteContext = { params: Promise<{ vaultId: string }> };

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest, context: RouteContext) {
  const { vaultId } = await context.params;
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Header Authorization: Bearer <nur_sec_... atau nur_pub_...> wajib disertakan.' },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  let body: { sql?: string; useDialect?: boolean };
  try {
    body = (await req.json()) as { sql?: string; useDialect?: boolean };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const outcome = await runPublicDataPlaneQuery(
    vaultId,
    auth.slice(7).trim(),
    typeof body.sql === 'string' ? body.sql : '',
    body.useDialect
  );

  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error, code: outcome.code },
      { status: outcome.status, headers: CORS_HEADERS }
    );
  }

  return NextResponse.json(
    {
      vaultId,
      ok: true,
      columns: outcome.result.columns,
      rows: outcome.result.rows,
      affectedRows: outcome.result.affectedRows,
      durationMs: outcome.result.durationMs,
      translatedSql: outcome.result.translatedSql,
    },
    { status: 200, headers: CORS_HEADERS }
  );
}
