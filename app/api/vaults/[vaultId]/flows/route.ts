import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest, verifySameOriginCsrf } from '@/lib/server-auth';
import { mutateVaultFlow } from '@/lib/nurdb-store';
import type { FlowEvent } from '@/shared/nurdb-core';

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

  const type = body.type;
  if (type === 'toggle' && typeof body.flowId === 'string') {
    const res = await mutateVaultFlow(session.sub, vaultId, { type: 'toggle', flowId: body.flowId });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ vault: res.vault });
  }
  if (type === 'test' && typeof body.flowId === 'string') {
    const res = await mutateVaultFlow(session.sub, vaultId, { type: 'test', flowId: body.flowId });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ vault: res.vault });
  }

  const allowedEvents: FlowEvent[] = ['ON_INSERT', 'ON_UPDATE', 'ON_DELETE', 'ON_TTL_EXPIRE'];
  const event: FlowEvent = allowedEvents.includes(body.event as FlowEvent)
    ? (body.event as FlowEvent)
    : 'ON_INSERT';

  const res = await mutateVaultFlow(session.sub, vaultId, {
    type: 'create',
    name: typeof body.name === 'string' ? body.name : '',
    tableName: typeof body.tableName === 'string' ? body.tableName : '',
    event,
    actionType: body.actionType === 'webhook' ? 'webhook' : 'audit_log',
    webhookUrl: typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined,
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
  const flowId = new URL(req.url).searchParams.get('flowId') || '';
  if (!flowId) {
    return NextResponse.json({ error: 'ID pemicu wajib disertakan.' }, { status: 400 });
  }
  const res = await mutateVaultFlow(session.sub, vaultId, { type: 'delete', flowId });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ vault: res.vault });
}
