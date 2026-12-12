import { NextRequest, NextResponse } from 'next/server';
import { constantTimeEqual } from '@/shared/nurdb-core';
import {
  attachSessionCookie,
  clearOidcStateCookie,
  createSignedSessionToken,
  readOidcStateCookie,
  resolvePublicOrigin,
  verifySignedOidcState,
  type UserSession,
} from '@/lib/server-auth';
import {
  exchangeVzAuthorizationCode,
  fetchVzUserInfo,
  normalizeIssuer,
  resolveCloudflareEnv,
  verifyVzIdTokenEs256,
  type VerifiedVzIdTokenClaims,
  type VzUserInfoProfile,
} from '@/lib/vz-accounts';

function redirectWithClearedState(req: NextRequest, targetUrl: string): NextResponse {
  const res = NextResponse.redirect(targetUrl, 302);
  clearOidcStateCookie(res, req);
  return res;
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const oauthError = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const origin = resolvePublicOrigin(req);

  if (oauthError) {
    console.error(`[vznurdb-oidc] provider returned error=${oauthError}`);
    return redirectWithClearedState(req, `${origin}/console?auth_error=${encodeURIComponent(oauthError)}`);
  }

  const rawStateCookie = readOidcStateCookie(req);
  if (!code || !state || !rawStateCookie) {
    console.error('[vznurdb-oidc] callback missing code, state, or state cookie');
    return redirectWithClearedState(req, `${origin}/console?auth_error=invalid_callback`);
  }

  const stored = await verifySignedOidcState(rawStateCookie, req);
  if (!stored) {
    console.error('[vznurdb-oidc] state cookie signature verification or expiration failed');
    return redirectWithClearedState(req, `${origin}/console?auth_error=invalid_state`);
  }

  const encoder = new TextEncoder();
  if (!constantTimeEqual(encoder.encode(stored.state), encoder.encode(state))) {
    console.error('[vznurdb-oidc] state mismatch on callback');
    return redirectWithClearedState(req, `${origin}/console?auth_error=state_mismatch`);
  }

  const cfEnv = await resolveCloudflareEnv();
  const issuer = normalizeIssuer(
    process.env.VZACCOUNTS_ISSUER ||
      (typeof cfEnv?.VZACCOUNTS_ISSUER === 'string' ? cfEnv.VZACCOUNTS_ISSUER : undefined)
  );
  const clientId = (
    process.env.VZACCOUNTS_CLIENT_ID ||
    (typeof cfEnv?.VZACCOUNTS_CLIENT_ID === 'string' ? cfEnv.VZACCOUNTS_CLIENT_ID : '') ||
    'vznurdb'
  ).trim();
  const clientSecret = (
    process.env.VZACCOUNTS_CLIENT_SECRET ||
    (typeof cfEnv?.VZACCOUNTS_CLIENT_SECRET === 'string' ? cfEnv.VZACCOUNTS_CLIENT_SECRET : '')
  ).trim();

  try {
    // 1. Exchange authorization code via VZACCOUNTS Service Binding (eliminates CF Error 1042)
    const tokenResult = await exchangeVzAuthorizationCode(
      {
        code,
        redirectUri: stored.redirectUri,
        clientId,
        codeVerifier: stored.verifier,
        clientSecret: clientSecret || undefined,
      },
      { issuer }
    );

    if (!tokenResult.ok) {
      console.error(
        `[vznurdb-oidc] token exchange failed: status=${tokenResult.status} viaBinding=${tokenResult.viaBinding} body=${tokenResult.body}`
      );
      return redirectWithClearedState(req, `${origin}/console?auth_error=token_exchange_failed`);
    }

    // 2. Cryptographically verify ES256 ID Token against accounts.vz.gay JWKS + OIDC nonce
    let idClaims: VerifiedVzIdTokenClaims | null = null;
    if (tokenResult.idToken) {
      const idCheck = await verifyVzIdTokenEs256(tokenResult.idToken, {
        issuer,
        expectedAudience: clientId,
        expectedNonce: stored.nonce,
      });
      if (!idCheck.ok) {
        console.error(
          `[vznurdb-oidc] ID token ES256 verification failed: code=${idCheck.code} reason=${idCheck.reason}`
        );
        return redirectWithClearedState(req, `${origin}/console?auth_error=id_token_invalid`);
      }
      idClaims = idCheck.claims;
    }

    // 3. Fetch authoritative /oauth/userinfo via VZACCOUNTS Service Binding
    let profile: VzUserInfoProfile | null = null;
    if (tokenResult.accessToken) {
      const userInfoRes = await fetchVzUserInfo(tokenResult.accessToken, { issuer });
      if (userInfoRes.ok) {
        profile = userInfoRes.profile;
      } else if (!idClaims) {
        console.error(`[vznurdb-oidc] userinfo failed with status=${userInfoRes.status}`);
        return redirectWithClearedState(req, `${origin}/console?auth_error=userinfo_failed`);
      }
    }

    // 4. Cross-verify subject between ES256 ID Token and UserInfo when both are present
    const idSub = idClaims?.sub?.trim() || '';
    const profileSub = typeof profile?.sub === 'string' ? profile.sub.trim() : '';
    if (idSub && profileSub && idSub !== profileSub) {
      console.error('[vznurdb-oidc] subject mismatch between id_token and userinfo');
      return redirectWithClearedState(req, `${origin}/console?auth_error=subject_mismatch`);
    }

    const verifiedSub = idSub || profileSub;
    if (verifiedSub.length < 3) {
      return redirectWithClearedState(req, `${origin}/console?auth_error=unverified_account`);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const username =
      (typeof profile?.preferred_username === 'string' && profile.preferred_username.trim()) ||
      (typeof idClaims?.preferred_username === 'string' && idClaims.preferred_username.trim()) ||
      verifiedSub;
    const fullName =
      (typeof profile?.name === 'string' && profile.name.trim()) ||
      (typeof idClaims?.name === 'string' && idClaims.name.trim()) ||
      username;
    const email =
      (typeof profile?.email === 'string' && profile.email.trim()) ||
      (typeof idClaims?.email === 'string' && idClaims.email.trim()) ||
      `${username}@imy.li`;
    const vzMail =
      (typeof profile?.vz_mail === 'string' && profile.vz_mail.trim()) ||
      (typeof idClaims?.vz_mail === 'string' && idClaims.vz_mail.trim()) ||
      `${username}@imy.li`;

    const maxAgeSeconds = 60 * 60 * 24 * 7;
    const session: UserSession = {
      sub: verifiedSub,
      username,
      name: fullName,
      email,
      vzMail,
      authMode: 'vzaccounts',
      vzAccessToken: tokenResult.accessToken || undefined,
      iat: nowSec,
      exp: nowSec + maxAgeSeconds,
    };

    const sealed = await createSignedSessionToken(session, req);
    const res = NextResponse.redirect(`${origin}/console`, 302);
    clearOidcStateCookie(res, req);
    attachSessionCookie(res, req, sealed, maxAgeSeconds);
    return res;
  } catch (err) {
    console.error('[vznurdb-oidc] callback exception:', String(err));
    return redirectWithClearedState(req, `${origin}/console?auth_error=provider_unreachable`);
  }
}
