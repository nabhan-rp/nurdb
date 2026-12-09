import { NextRequest, NextResponse } from 'next/server';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  constantTimeEqual,
  randomTokenString,
} from '@/shared/nurdb-core';

export interface UserSession {
  sub: string;
  username: string;
  name: string;
  email: string;
  vzMail: string;
  authMode: 'vzaccounts' | 'workspace';
  iat: number;
  exp: number;
}

const SESSION_COOKIE_NAME = 'nurdb_session';
const OIDC_STATE_COOKIE_NAME = 'nurdb_oidc_state';

const globalKeys = globalThis as unknown as {
  __nurdbSessionSecret?: string;
  __nurdbTokenSecret?: string;
};

export function getSessionSigningSecret(): string {
  const envSecret = process.env.NURDB_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (!globalKeys.__nurdbSessionSecret) {
    globalKeys.__nurdbSessionSecret = randomTokenString(32);
  }
  return globalKeys.__nurdbSessionSecret;
}

export function getTokenSigningSecret(): string {
  const envSecret = process.env.NURDB_TOKEN_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (!globalKeys.__nurdbTokenSecret) {
    globalKeys.__nurdbTokenSecret = randomTokenString(32);
  }
  return globalKeys.__nurdbTokenSecret;
}

async function signString(input: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(input));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function createSignedSessionToken(session: UserSession): Promise<string> {
  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(session)));
  const sigB64 = await signString(payloadB64, getSessionSigningSecret());
  return `${payloadB64}.${sigB64}`;
}

export async function verifySignedSessionToken(token: string): Promise<UserSession | null> {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  try {
    const expectedSig = await signString(payloadB64, getSessionSigningSecret());
    if (!constantTimeEqual(base64UrlToBytes(expectedSig), base64UrlToBytes(sigB64))) {
      return null;
    }
    const decoded = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(payloadB64))
    ) as UserSession;
    if (!decoded || typeof decoded.sub !== 'string' || typeof decoded.exp !== 'number') {
      return null;
    }
    if (decoded.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get('x-forwarded-proto') || new URL(req.url).protocol;
  return proto.startsWith('https');
}

export function attachSessionCookie(
  res: NextResponse,
  req: NextRequest,
  signedValue: string,
  maxAgeSeconds = 60 * 60 * 24 * 7
): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${signedValue}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function attachOidcStateCookie(
  res: NextResponse,
  req: NextRequest,
  signedValue: string
): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${OIDC_STATE_COOKIE_NAME}=${signedValue}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=600',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.headers.append('Set-Cookie', parts.join('; '));
}

export function readOidcStateCookie(req: NextRequest): string | null {
  return req.cookies.get(OIDC_STATE_COOKIE_NAME)?.value ?? null;
}

export async function getSessionFromRequest(req: NextRequest): Promise<UserSession | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    const verified = await verifySignedSessionToken(bearer);
    if (verified) return verified;
  }
  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!cookieVal) return null;
  return verifySignedSessionToken(cookieVal);
}

export function verifySameOriginCsrf(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  // Custom header from SPA fetch is accepted on same-origin requests
  const requestedWith = req.headers.get('x-requested-with');
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');

  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host.toLowerCase()) return true;
    } catch {
      return false;
    }
    return false;
  }

  if (requestedWith === 'nurdb-console') return true;
  return !origin;
}

export function resolvePublicOrigin(req: NextRequest): string {
  const envUrl = process.env.APP_URL?.trim();
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || (isHttpsRequest(req) ? 'https' : 'http');
  if (host) return `${proto}://${host}`;
  if (envUrl && envUrl.startsWith('http')) return envUrl.replace(/\/+$/, '');
  return new URL(req.url).origin;
}

export const DEFAULT_WORKSPACE_USER: Omit<UserSession, 'iat' | 'exp'> = {
  sub: 'vzu_nurdb_default_owner',
  username: 'nadia.putri',
  name: 'Nadia Putri',
  email: 'nadia.putri@vz.gay',
  vzMail: 'nadia.putri@imy.li',
  authMode: 'workspace',
};
