import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import {
  listProjectMembers,
  removeProjectMemberById,
  updateProjectMemberById,
  upsertProjectMember,
} from '@/lib/nurdb-store';
import { PROJECT_PERMISSION_CATALOG } from '@/shared/nurdb-core';

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { projectId } = await context.params;
  const projectOwnerSub = req.nextUrl.searchParams.get('ownerSub') || undefined;

  const res = await listProjectMembers(session, projectId, projectOwnerSub);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  return NextResponse.json(
    {
      project: res.project,
      myRole: res.myRole,
      myPermissions: res.myPermissions,
      ownerSub: res.ownerSub,
      members: res.members,
      permissionCatalog: PROJECT_PERMISSION_CATALOG,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest, context: RouteContext) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { projectId } = await context.params;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const res = await upsertProjectMember(session, projectId, {
    email: typeof body.email === 'string' ? body.email : '',
    displayName: typeof body.displayName === 'string' ? body.displayName : '',
    role: typeof body.role === 'string' ? body.role : 'users',
    permissions: Array.isArray(body.permissions)
      ? body.permissions.filter((p): p is string => typeof p === 'string')
      : undefined,
    projectOwnerSub: typeof body.projectOwnerSub === 'string' ? body.projectOwnerSub : undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ member: res.member }, { status: 201 });
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { projectId } = await context.params;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
  if (!memberId) {
    return NextResponse.json({ error: 'ID anggota wajib disertakan.' }, { status: 400 });
  }

  const res = await updateProjectMemberById(session, projectId, memberId, {
    role: typeof body.role === 'string' ? body.role : undefined,
    displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
    permissions: Array.isArray(body.permissions)
      ? body.permissions.filter((p): p is string => typeof p === 'string')
      : undefined,
    projectOwnerSub: typeof body.projectOwnerSub === 'string' ? body.projectOwnerSub : undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ member: res.member });
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const { projectId } = await context.params;

  let memberId = req.nextUrl.searchParams.get('memberId') || '';
  let projectOwnerSub = req.nextUrl.searchParams.get('ownerSub') || undefined;
  if (!memberId) {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      if (typeof body.memberId === 'string') memberId = body.memberId;
      if (typeof body.projectOwnerSub === 'string') projectOwnerSub = body.projectOwnerSub;
    } catch {
      // ignore
    }
  }
  if (!memberId) {
    return NextResponse.json({ error: 'ID anggota wajib disertakan.' }, { status: 400 });
  }

  const res = await removeProjectMemberById(session, projectId, memberId, projectOwnerSub);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ deleted: true, memberId });
}
