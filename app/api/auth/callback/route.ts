import { NextRequest, NextResponse } from 'next/server';
import { base64UrlToBytes } from '@/shared/nurdb-core';
import {
  attachSessionCookie,
  createSignedSessionToken,
  readOidcStateCookie,
  resolvePublicOrigin,
  type UserSession,
} from '@/lib/server-auth';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const origin = resolvePublicOrigin(req);

  const rawStateCookie = readOidcStateCookie(req);
  if (!code || !state || !rawStateCookie) {
    return NextResponse.redirect(`${origin}/console?auth_error=invalid_callback`, 302);
  }

  let stored: { state: string; verifier: string; redirectUri: string };
  try {
    stored = JSON.parse(new TextDecoder().decode(base64UrlToBytes(rawStateCookie)));
  } catch {
    return NextResponse.redirect(`${origin}/console?auth_error=invalid_state`, 302);
  }

  if (stored.state !== state) {
    return NextResponse.redirect(`${origin}/console?auth_error=state_mismatch`, 302);
  }

  const issuer = (process.env.VZACCOUNTS_ISSUER || 'https://accounts.vz.gay').replace(/\/+$/, '');
  const clientId = process.env.VZACCOUNTS_CLIENT_ID || 'vznurdb';
  const clientSecret = process.env.VZACCOUNTS_CLIENT_SECRET || '';

  try {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: stored.redirectUri,
      client_id: clientId,
      code_verifier: stored.verifier,
    });
    if (clientSecret) {
      form.set('client_secret', clientSecret);
    }

    const tokenRes = await fetch(`${issuer}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!tokenRes.ok) {
      return NextResponse.redirect(`${origin}/console?auth_error=token_exchange_failed`, 302);
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return NextResponse.redirect(`${origin}/console?auth_error=missing_token`, 302);
    }

    const userRes = await fetch(`${issuer}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userRes.ok) {
      return NextResponse.redirect(`${origin}/console?auth_error=userinfo_failed`, 302);
    }
    const profile = (await userRes.json()) as {
      sub?: string;
      preferred_username?: string;
      name?: string;
      email?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const username = profile.preferred_username || 'vzuser';
    const session: UserSession = {
      sub: profile.sub || `vzu_${username}`,
      username,
      name: profile.name || username,
      email: profile.email || `${username}@imy.li`,
      vzMail: `${username}@imy.li`,
      authMode: 'vzaccounts',
      iat: nowSec,
      exp: nowSec + 60 * 60 * 24 * 7,
    };

    const signed = await createSignedSessionToken(session);
    const res = NextResponse.redirect(`${origin}/console`, 302);
    attachSessionCookie(res, req, signed);
    return res;
  } catch {
    return NextResponse.redirect(`${origin}/console?auth_error=provider_unreachable`, 302);
  }
}
