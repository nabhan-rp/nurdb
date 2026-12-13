import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import { getOwnedVault, mintVaultApiToken, revokeVaultApiToken } from '@/lib/nurdb-store';
import type { TokenRole } from '@/shared/nurdb-core';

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

  const role: TokenRole = body.role === 'secret' ? 'secret' : 'publishable';
  const res = await mintVaultApiToken(session, vaultId, {
    label: typeof body.label === 'string' ? body.label : '',
    role,
    expiresInDays: body.expiresInDays ? Number(body.expiresInDays) : null,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  const vault = await getOwnedVault(session, vaultId);
  return NextResponse.json(
    {
      token: res.token,
      rawToken: res.rawToken,
      vault,
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { vaultId } = await context.params;

  let tokenId = new URL(req.url).searchParams.get('tokenId') || '';
  if (!tokenId) {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      if (typeof body.tokenId === 'string') tokenId = body.tokenId;
    } catch {
      // ignore empty body
    }
  }
  if (!tokenId) {
    return NextResponse.json({ error: 'ID token wajib disertakan.' }, { status: 400 });
  }

  const ok = await revokeVaultApiToken(session, vaultId, tokenId);
  if (!ok) {
    return NextResponse.json({ error: 'Token tidak ditemukan atau izin ditolak.' }, { status: 403 });
  }
  const vault = await getOwnedVault(session, vaultId);
  return NextResponse.json({ revoked: true, vault });
}
