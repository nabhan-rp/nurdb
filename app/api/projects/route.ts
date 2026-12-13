import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import {
  createProjectRecord,
  deleteProjectRecord,
  getNurAccountProfile,
  listProjectsForOwner,
} from '@/lib/nurdb-store';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const account = await getNurAccountProfile(session.sub);
  const projects = await listProjectsForOwner(session);
  return NextResponse.json({ account, projects }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const res = await createProjectRecord(session.sub, {
    projectId: typeof body.projectId === 'string' ? body.projectId : '',
    name: typeof body.name === 'string' ? body.name : '',
    description: typeof body.description === 'string' ? body.description : '',
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ project: res.project }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }

  const urlProjectId = req.nextUrl.searchParams.get('projectId') || '';
  let projectOwnerSub = req.nextUrl.searchParams.get('ownerSub') || undefined;
  let projectId = urlProjectId;
  if (!projectId) {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      if (typeof body.projectId === 'string') projectId = body.projectId;
      if (typeof body.projectOwnerSub === 'string') projectOwnerSub = body.projectOwnerSub;
    } catch {
      // ignore
    }
  }
  if (!projectId) {
    return NextResponse.json({ error: 'Parameter projectId wajib diisi.' }, { status: 400 });
  }

  const res = await deleteProjectRecord(session, projectId, projectOwnerSub);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ deleted: true, projectId });
}
