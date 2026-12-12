import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import {
  deleteVaultRecord,
  getNurAccountProfile,
  getOwnedVault,
  getVaultBranches,
  updateVaultSettings,
} from '@/lib/nurdb-store';
import type { VaultDialectRule } from '@/shared/nurdb-core';

type RouteContext = { params: Promise<{ vaultId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { vaultId } = await context.params;
  const vault = await getOwnedVault(session.sub, vaultId);
  if (!vault) {
    return NextResponse.json({ error: 'Database tidak ditemukan.' }, { status: 404 });
  }
  const branches = await getVaultBranches(session.sub, vault.id);
  const account = await getNurAccountProfile(session.sub);
  return NextResponse.json(
    { account, vault, branches },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(req: NextRequest, context: RouteContext) {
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

  const res = await updateVaultSettings(session.sub, vaultId, {
    name: typeof body.name === 'string' ? body.name : undefined,
    description: typeof body.description === 'string' ? body.description : undefined,
    dialectEnabled: typeof body.dialectEnabled === 'boolean' ? body.dialectEnabled : undefined,
    dialectRules: Array.isArray(body.dialectRules)
      ? (body.dialectRules as VaultDialectRule[])
      : undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ vault: res.vault });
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
  const res = await deleteVaultRecord(session.sub, vaultId);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ deleted: true, vaultId });
}
