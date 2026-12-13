import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/server-auth';
import { exportNurVaultBundle, getOwnedVault } from '@/lib/nurdb-store';
import { exportTableToCsv, exportVaultToSql } from '@/shared/nurdb-core';

type RouteContext = { params: Promise<{ vaultId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { vaultId } = await context.params;
  const vault = await getOwnedVault(session, vaultId);
  if (!vault) {
    return NextResponse.json({ error: 'Vault tidak ditemukan.' }, { status: 404 });
  }

  const url = new URL(req.url);
  const format = (url.searchParams.get('format') || 'nur').toLowerCase();
  const tableParam = url.searchParams.get('table') || '';

  if (format === 'nur') {
    const bundle = await exportNurVaultBundle(session, vaultId);
    if (!bundle) {
      return NextResponse.json({ error: 'Izin ekspor .nur diperlukan atau gagal membuat kontainer.' }, { status: 403 });
    }
    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        'content-type': 'application/vnd.nurdb.container+json; charset=utf-8',
        'content-disposition': `attachment; filename="${vault.id}.nur"`,
      },
    });
  }

  if (format === 'csv') {
    const target =
      vault.tables.find((t) => t.name === tableParam) || vault.tables[0];
    if (!target) {
      return NextResponse.json({ error: 'Tidak ada tabel untuk diekspor.' }, { status: 400 });
    }
    const csv = exportTableToCsv(target);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${vault.id}-${target.name}.csv"`,
      },
    });
  }

  if (format === 'sql') {
    const sql = exportVaultToSql(vault);
    return new NextResponse(sql, {
      status: 200,
      headers: {
        'content-type': 'application/sql; charset=utf-8',
        'content-disposition': `attachment; filename="${vault.id}.sql"`,
      },
    });
  }

  if (format === 'json') {
    const data = Object.fromEntries(vault.tables.map((t) => [t.name, t.rows]));
    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="${vault.id}.json"`,
      },
    });
  }

  return NextResponse.json({ error: 'Format ekspor tidak didukung.' }, { status: 400 });
}
