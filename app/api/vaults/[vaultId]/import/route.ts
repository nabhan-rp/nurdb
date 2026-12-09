import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import { importNurVaultBundle } from '@/lib/nurdb-store';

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

  let rawText = '';
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const body = (await req.json()) as { content?: string; bundle?: unknown };
      if (typeof body.content === 'string') {
        rawText = body.content;
      } else if (body.bundle) {
        rawText = JSON.stringify(body.bundle);
      }
    } catch {
      return NextResponse.json({ error: 'Payload impor tidak valid.' }, { status: 400 });
    }
  } else {
    rawText = await req.text();
  }

  if (!rawText || rawText.length > 5 * 1024 * 1024) {
    return NextResponse.json(
      { error: 'Isi kontainer .nur kosong atau melebihi batas 5 MB.' },
      { status: 400 }
    );
  }

  const res = await importNurVaultBundle(session.sub, vaultId, rawText);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ vault: res.vault });
}
