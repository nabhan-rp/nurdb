import { NextRequest, NextResponse } from 'next/server';
import {
  buildVzAccountsAuthorizeUrl,
  bytesToBase64Url,
  generatePkcePair,
  randomTokenString,
} from '@/shared/nurdb-core';
import { attachOidcStateCookie, resolvePublicOrigin } from '@/lib/server-auth';

export async function GET(req: NextRequest) {
  const origin = resolvePublicOrigin(req);
  const redirectUri = `${origin}/api/auth/callback`;
  const state = randomTokenString(16);
  const { verifier, challenge } = await generatePkcePair();

  const authorizeUrl = buildVzAccountsAuthorizeUrl({
    issuer: process.env.VZACCOUNTS_ISSUER || 'https://accounts.vz.gay',
    clientId: process.env.VZACCOUNTS_CLIENT_ID || 'vznurdb',
    redirectUri,
    state,
    codeChallenge: challenge,
  });

  const encodedState = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify({ state, verifier, redirectUri }))
  );

  const res = NextResponse.redirect(authorizeUrl, 302);
  attachOidcStateCookie(res, req, encodedState);
  return res;
}
