import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import { mutateVaultRelation } from '@/lib/nurdb-store';
import type { VaultRelation } from '@/shared/nurdb-core';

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

  const cardOptions: VaultRelation['cardinality'][] = ['1:1', '1:N', 'N:M'];
  const delOptions: VaultRelation['onDelete'][] = ['CASCADE', 'SET NULL', 'RESTRICT'];

  const res = await mutateVaultRelation(session.sub, vaultId, {
    type: 'add',
    sourceTable: typeof body.sourceTable === 'string' ? body.sourceTable : '',
    sourceColumn: typeof body.sourceColumn === 'string' ? body.sourceColumn : '',
    targetTable: typeof body.targetTable === 'string' ? body.targetTable : '',
    targetColumn: typeof body.targetColumn === 'string' ? body.targetColumn : '',
    cardinality: cardOptions.includes(body.cardinality as VaultRelation['cardinality'])
      ? (body.cardinality as VaultRelation['cardinality'])
      : '1:N',
    onDelete: delOptions.includes(body.onDelete as VaultRelation['onDelete'])
      ? (body.onDelete as VaultRelation['onDelete'])
      : 'RESTRICT',
  });

  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ vault: res.vault }, { status: 201 });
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

  const relationId = new URL(req.url).searchParams.get('relationId') || '';
  if (!relationId) {
    return NextResponse.json({ error: 'ID relasi wajib disertakan.' }, { status: 400 });
  }

  const res = await mutateVaultRelation(session.sub, vaultId, { type: 'delete', relationId });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ vault: res.vault });
}
