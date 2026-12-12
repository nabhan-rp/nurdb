import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import {
  activateNurAccount,
  deleteNurAccount,
  getNurAccountProfile,
  listProjectsForOwner,
  listVaultSummaries,
  suspendNurAccount,
} from '@/lib/nurdb-store';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const account = await getNurAccountProfile(session.sub);
  const projects = await listProjectsForOwner(session.sub);
  const vaults = await listVaultSummaries(session.sub);
  return NextResponse.json(
    {
      account,
      projectCount: projects.length,
      vaultCount: vaults.length,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const action = typeof body.action === 'string' ? body.action : 'activate';

  if (action === 'suspend' || action === 'hold') {
    const res = await suspendNurAccount(session.sub);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ account: res.account });
  }

  if (action === 'activate' || action === 'reactivate') {
    const res = await activateNurAccount(session.sub);
    return NextResponse.json(
      {
        account: res.account,
        wasReactivated: res.wasReactivated,
      },
      { status: res.wasReactivated ? 200 : 201 }
    );
  }

  return NextResponse.json({ error: 'Aksi layanan tidak dikenali.' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }

  const res = await deleteNurAccount(session.sub);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({
    deleted: true,
    account: res.account,
    tombstonedUuid: res.tombstonedUuid,
  });
}
