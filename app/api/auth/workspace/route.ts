import { NextRequest, NextResponse } from 'next/server';
import {
  attachSessionCookie,
  clearSessionCookie,
  createSignedSessionToken,
  DEFAULT_WORKSPACE_USER,
  verifySameOriginCsrf,
  type UserSession,
} from '@/lib/server-auth';

export async function POST(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ ok: false, error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const session: UserSession = {
    ...DEFAULT_WORKSPACE_USER,
    iat: nowSec,
    exp: nowSec + 60 * 60 * 24 * 7,
  };

  const signed = await createSignedSessionToken(session);
  const res = NextResponse.json({
    ok: true,
    user: {
      sub: session.sub,
      username: session.username,
      name: session.name,
      email: session.email,
      vzMail: session.vzMail,
      authMode: session.authMode,
    },
  });
  attachSessionCookie(res, req, signed);
  return res;
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOriginCsrf(req)) {
    return NextResponse.json({ ok: false, error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  return res;
}
