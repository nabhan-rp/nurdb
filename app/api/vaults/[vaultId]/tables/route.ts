import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import { mutateVaultTable } from '@/lib/nurdb-store';
import type { TableColumn } from '@/shared/nurdb-core';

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

  const actionType = body.type;
  if (actionType === 'create_table') {
    const res = await mutateVaultTable(session.sub, vaultId, {
      type: 'create_table',
      name: typeof body.name === 'string' ? body.name : '',
      description: typeof body.description === 'string' ? body.description : '',
      columns: Array.isArray(body.columns) ? (body.columns as TableColumn[]) : [],
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ vault: res.vault }, { status: 201 });
  }

  if (actionType === 'insert_row') {
    const res = await mutateVaultTable(session.sub, vaultId, {
      type: 'insert_row',
      tableName: typeof body.tableName === 'string' ? body.tableName : '',
      row: (body.row && typeof body.row === 'object' ? body.row : {}) as Record<string, unknown>,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ vault: res.vault }, { status: 201 });
  }

  if (actionType === 'update_row') {
    const res = await mutateVaultTable(session.sub, vaultId, {
      type: 'update_row',
      tableName: typeof body.tableName === 'string' ? body.tableName : '',
      rowIndex: Number(body.rowIndex),
      row: (body.row && typeof body.row === 'object' ? body.row : {}) as Record<string, unknown>,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ vault: res.vault });
  }

  if (actionType === 'delete_row') {
    const res = await mutateVaultTable(session.sub, vaultId, {
      type: 'delete_row',
      tableName: typeof body.tableName === 'string' ? body.tableName : '',
      rowIndex: Number(body.rowIndex),
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ vault: res.vault });
  }

  if (actionType === 'update_policy') {
    const res = await mutateVaultTable(session.sub, vaultId, {
      type: 'update_policy',
      tableName: typeof body.tableName === 'string' ? body.tableName : '',
      publicRead: Boolean(body.publicRead),
      publicWrite: Boolean(body.publicWrite),
      maxRowsPerQuery: Number(body.maxRowsPerQuery) || 100,
    });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ vault: res.vault });
  }

  return NextResponse.json({ error: 'Jenis aksi tabel tidak dikenali.' }, { status: 400 });
}
