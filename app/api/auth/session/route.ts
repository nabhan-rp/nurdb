import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/server-auth';

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null });
  }
  return NextResponse.json({
    authenticated: true,
    user: {
      sub: session.sub,
      username: session.username,
      name: session.name,
      email: session.email,
      vzMail: session.vzMail,
      authMode: session.authMode,
    },
  });
}
