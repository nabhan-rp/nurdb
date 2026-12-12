import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  getSessionFromRequest,
  hasSessionCookie,
  isDemoWorkspaceAllowed,
  verifySameOriginCsrf,
} from '@/lib/server-auth';
import { revokeVzAccessToken } from '@/lib/vz-accounts';

export async function GET(req: NextRequest) {
  const demoWorkspaceEnabled = isDemoWorkspaceAllowed(req);
  const session = await getSessionFromRequest(req);
  if (!session) {
    const res = NextResponse.json(
      {
        authenticated: false,
        user: null,
        demoWorkspaceEnabled,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    if (hasSessionCookie(req)) {
      clearSessionCookie(res, req);
    }
    return res;
  }
  return NextResponse.json(
    {
      authenticated: true,
      demoWorkspaceEnabled,
      user: {
        sub: session.sub,
        username: session.username,
        name: session.name,
        email: session.email,
        vzMail: session.vzMail,
        authMode: session.authMode,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ ok: false, error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const session = await getSessionFromRequest(req);
  if (session?.vzAccessToken) {
    await revokeVzAccessToken(session.vzAccessToken).catch(() => {});
  }
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  clearSessionCookie(res, req);
  return res;
}
