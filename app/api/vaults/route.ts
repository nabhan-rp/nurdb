import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import {
  createVaultRecord,
  getNurAccountProfile,
  listProjectsForOwner,
  listVaultSummaries,
  type VaultTemplateId,
} from '@/lib/nurdb-store';
import type { VaultMode } from '@/shared/nurdb-core';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
  }
  const projectId = req.nextUrl.searchParams.get('projectId') || undefined;
  const account = await getNurAccountProfile(session.sub);
  const projects = await listProjectsForOwner(session);
  const vaults = await listVaultSummaries(session, projectId);
  return NextResponse.json(
    { account, projects, vaults },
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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const allowedTemplates: VaultTemplateId[] = [
    'blank',
    'starter',
    'ecommerce',
    'game_leaderboard',
    'crm_forms',
  ];
  const template = allowedTemplates.includes(body.template as VaultTemplateId)
    ? (body.template as VaultTemplateId)
    : 'blank';
  const mode: VaultMode = body.mode === 'ephemeral' ? 'ephemeral' : 'permanent';

  const result = await createVaultRecord(session, {
    appsId: typeof body.appsId === 'string' ? body.appsId : '',
    projectId: typeof body.projectId === 'string' ? body.projectId : '',
    projectOwnerSub: typeof body.projectOwnerSub === 'string' ? body.projectOwnerSub : undefined,
    name: typeof body.name === 'string' ? body.name : '',
    description: typeof body.description === 'string' ? body.description : '',
    mode,
    ttlHours: typeof body.ttlHours === 'number' ? body.ttlHours : Number(body.ttlHours) || null,
    template,
    regionLabel: typeof body.regionLabel === 'string' ? body.regionLabel : undefined,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ vault: result.vault }, { status: 201 });
}
