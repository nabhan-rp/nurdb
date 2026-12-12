import { NextRequest, NextResponse } from 'next/server';
import {
  buildVzAccountsAuthorizeUrl,
  generatePkcePair,
  randomTokenString,
} from '@/shared/nurdb-core';
import {
  attachOidcStateCookie,
  createSignedOidcState,
  resolvePublicOrigin,
} from '@/lib/server-auth';

export async function GET(req: NextRequest) {
  const origin = resolvePublicOrigin(req);
  const redirectUri = `${origin}/api/auth/callback`;
  const state = randomTokenString(24);
  const nonce = randomTokenString(24);
  const { verifier, challenge } = await generatePkcePair();

  const signedState = await createSignedOidcState({ state, verifier, nonce, redirectUri }, req);
  if (!signedState) {
    console.error(
      '[vznurdb-oidc] Missing session signing secret (SESSION_SECRET / NURDB_SESSION_SECRET / INTERNAL_RPC_SECRET) in production; blocking login.'
    );
    return NextResponse.redirect(`${origin}/console?auth_error=auth_unavailable`, 302);
  }

  const authorizeUrl = buildVzAccountsAuthorizeUrl({
    issuer: process.env.VZACCOUNTS_ISSUER || 'https://accounts.vz.gay',
    clientId: process.env.VZACCOUNTS_CLIENT_ID || 'vznurdb',
    redirectUri,
    state,
    nonce,
    codeChallenge: challenge,
  });

  const res = NextResponse.redirect(authorizeUrl, 302);
  attachOidcStateCookie(res, req, signedState);
  return res;
}
