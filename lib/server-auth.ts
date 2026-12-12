import { NextRequest, NextResponse } from 'next/server';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  constantTimeEqual,
  randomTokenString,
} from '@/shared/nurdb-core';
import { resolveCloudflareEnv } from '@/lib/vz-accounts';

export interface UserSession {
  sub: string;
  username: string;
  name: string;
  email: string;
  vzMail: string;
  authMode: 'vzaccounts' | 'workspace';
  /** Sealed upstream VZ Accounts access token (used server-side for /oauth/revoke on sign-out, never sent to browser JS). */
  vzAccessToken?: string;
  iat: number;
  exp: number;
}

export interface SignedOidcStatePayload {
  state: string;
  verifier: string;
  nonce: string;
  redirectUri: string;
  exp: number;
}

const SESSION_COOKIE_NAME = 'nurdb_session';
const OIDC_STATE_COOKIE_NAME = 'nurdb_oidc_state';

const globalKeys = globalThis as unknown as {
  __nurdbSessionSecret?: string;
  __nurdbTokenSecret?: string;
};

export const DEFAULT_WORKSPACE_USER: Omit<UserSession, 'iat' | 'exp'> = {
  sub: 'vzu_nurdb_default_owner',
  username: 'nadia.putri',
  name: 'Nadia Putri',
  email: 'nadia.putri@vz.gay',
  vzMail: 'nadia.putri@imy.li',
  authMode: 'workspace',
};

function extractRequestHostname(req?: NextRequest): string {
  if (!req) return '';
  const rawHost = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (rawHost) return rawHost.split(':')[0];
  try {
    return new URL(req.url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isVzProductionHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  return clean === 'nurdb.vz.gay' || clean === 'vz.gay' || clean.endsWith('.vz.gay');
}

/**
 * Determines whether the current runtime/request is production.
 * Fails closed: any NODE_ENV=production or production vz.gay/workers.dev host is treated as production.
 */
export function isProductionEnvironment(req?: NextRequest): boolean {
  if (process.env.NODE_ENV === 'production') return true;

  const appUrl = (process.env.APP_URL || '').trim().toLowerCase();
  if (appUrl.includes('nurdb.vz.gay') || appUrl.includes('.vz.gay')) {
    return true;
  }

  const hostname = extractRequestHostname(req);
  if (hostname && (isVzProductionHost(hostname) || hostname.endsWith('.workers.dev'))) {
    return true;
  }

  return false;
}

/**
 * Quick Workspace / mock sign-in is STRICTLY disabled in production.
 * In production, only verified `accounts.vz.gay` OIDC sessions are permitted.
 */
export function isDemoWorkspaceAllowed(req?: NextRequest): boolean {
  if (isProductionEnvironment(req)) return false;
  return process.env.NURDB_DISABLE_DEMO_WORKSPACE !== 'true';
}

function pickSecretFromSource(
  source: Record<string, unknown> | undefined,
  keys: string[]
): string | null {
  if (!source) return null;
  for (const key of keys) {
    const raw = source[key];
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed.length >= 16) return trimmed;
    }
  }
  return null;
}

const SESSION_SECRET_ENV_KEYS = [
  'NURDB_SESSION_SECRET',
  'SESSION_SECRET',
  'INTERNAL_RPC_SECRET',
];

export function getSessionSigningSecret(
  req?: NextRequest,
  cfEnv?: Record<string, unknown>
): string | null {
  const envSecret =
    pickSecretFromSource(process.env as Record<string, unknown>, SESSION_SECRET_ENV_KEYS) ||
    pickSecretFromSource(cfEnv, SESSION_SECRET_ENV_KEYS);
  if (envSecret) return envSecret;

  // Fail closed in production so Workers isolates never generate mismatched ephemeral keys
  if (isProductionEnvironment(req)) {
    return null;
  }

  if (!globalKeys.__nurdbSessionSecret) {
    globalKeys.__nurdbSessionSecret = randomTokenString(32);
  }
  return globalKeys.__nurdbSessionSecret;
}

async function resolveSessionSigningSecret(req?: NextRequest): Promise<string | null> {
  const fromProcess = pickSecretFromSource(
    process.env as Record<string, unknown>,
    SESSION_SECRET_ENV_KEYS
  );
  if (fromProcess) return fromProcess;

  const cfEnv = await resolveCloudflareEnv();
  return getSessionSigningSecret(req, cfEnv);
}

export function getTokenSigningSecret(cfEnv?: Record<string, unknown>): string {
  const envSecret =
    pickSecretFromSource(process.env as Record<string, unknown>, [
      'NURDB_TOKEN_SIGNING_SECRET',
      'INTERNAL_RPC_SECRET',
    ]) ||
    pickSecretFromSource(cfEnv, ['NURDB_TOKEN_SIGNING_SECRET', 'INTERNAL_RPC_SECRET']);
  if (envSecret) return envSecret;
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

async function deriveAesGcmKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`nurdb-session-aes-v2:${secret}`)
  );
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/**
 * Seals a UserSession using AES-256-GCM authenticated encryption (`v2.<iv>.<ciphertext>`).
 * Provides both confidentiality (protects embedded upstream access token) and tamper resistance
 * statelessly across Cloudflare Workers isolates and Node.js.
 */
export async function createSignedSessionToken(
  session: UserSession,
  req?: NextRequest
): Promise<string> {
  const secret = await resolveSessionSigningSecret(req);
  if (!secret) {
    throw new Error('SESSION_SECRET_UNCONFIGURED');
  }
  if (!isDemoWorkspaceAllowed(req) && session.authMode !== 'vzaccounts') {
    throw new Error('DEMO_WORKSPACE_FORBIDDEN');
  }
  const key = await deriveAesGcmKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(session));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return `v2.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`;
}

export async function verifySignedSessionToken(
  token: string,
  req?: NextRequest
): Promise<UserSession | null> {
  const secret = await resolveSessionSigningSecret(req);
  if (!secret) return null;

  let decoded: UserSession | null = null;

  // Format v2: AES-256-GCM sealed (`v2.<iv>.<ciphertext>`)
  if (token.startsWith('v2.')) {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const iv = base64UrlToBytes(parts[1]);
      const ciphertext = base64UrlToBytes(parts[2]);
      if (iv.byteLength !== 12 || ciphertext.byteLength < 17) return null;
      const key = await deriveAesGcmKey(secret);
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
      decoded = JSON.parse(new TextDecoder().decode(plainBuf)) as UserSession;
    } catch {
      return null;
    }
  } else {
    // Legacy v1 HMAC-signed session tokens are accepted only if valid & verified
    const dot = token.indexOf('.');
    if (dot <= 0 || dot === token.length - 1) return null;
    const payloadB64 = token.slice(0, dot);
    const sigB64 = token.slice(dot + 1);
    try {
      const expectedSig = await signString(payloadB64, secret);
      if (!constantTimeEqual(base64UrlToBytes(expectedSig), base64UrlToBytes(sigB64))) {
        return null;
      }
      decoded = JSON.parse(
        new TextDecoder().decode(base64UrlToBytes(payloadB64))
      ) as UserSession;
    } catch {
      return null;
    }
  }

  if (
    !decoded ||
    typeof decoded.sub !== 'string' ||
    decoded.sub.trim().length < 3 ||
    typeof decoded.exp !== 'number'
  ) {
    return null;
  }
  if (decoded.authMode !== 'vzaccounts' && decoded.authMode !== 'workspace') {
    return null;
  }
  if (decoded.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  // Production enforcement: reject any non-VZ-Accounts or default demo session
  if (!isDemoWorkspaceAllowed(req)) {
    if (decoded.authMode !== 'vzaccounts' || decoded.sub === DEFAULT_WORKSPACE_USER.sub) {
      return null;
    }
  }
  return decoded;
}

export async function createSignedOidcState(
  payload: Omit<SignedOidcStatePayload, 'exp'>,
  req?: NextRequest
): Promise<string | null> {
  const secret = await resolveSessionSigningSecret(req);
  if (!secret) return null;
  const fullPayload: SignedOidcStatePayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + 600,
  };
  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(fullPayload)));
  const sigB64 = await signString(`oidc:${payloadB64}`, secret);
  return `${payloadB64}.${sigB64}`;
}

export async function verifySignedOidcState(
  token: string,
  req?: NextRequest
): Promise<SignedOidcStatePayload | null> {
  const secret = await resolveSessionSigningSecret(req);
  if (!secret) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  try {
    const expectedSig = await signString(`oidc:${payloadB64}`, secret);
    if (!constantTimeEqual(base64UrlToBytes(expectedSig), base64UrlToBytes(sigB64))) {
      return null;
    }
    const decoded = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(payloadB64))
    ) as SignedOidcStatePayload;
    if (
      !decoded ||
      typeof decoded.state !== 'string' ||
      typeof decoded.verifier !== 'string' ||
      typeof decoded.nonce !== 'string' ||
      typeof decoded.redirectUri !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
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

/**
 * Resolves browser-compatible cookie security attributes:
 * - Production top-level `*.vz.gay` (e.g. `nurdb.vz.gay`): `HttpOnly; Secure; SameSite=Lax`
 *   (ensures cookies persist reliably across OAuth redirects and page reloads in all browsers)
 * - Embedded HTTPS previews (e.g. AI Studio iframe `*.run.app`): `HttpOnly; Secure; SameSite=None; Partitioned`
 * - Local HTTP (`localhost`): `HttpOnly; SameSite=Lax`
 */
export function resolveCookieSecurityPolicy(req: NextRequest): {
  secure: boolean;
  sameSite: 'Lax' | 'None';
  partitioned: boolean;
} {
  const secure = isHttpsRequest(req);
  if (!secure) {
    return { secure: false, sameSite: 'Lax', partitioned: false };
  }
  const hostname = extractRequestHostname(req);
  if (isVzProductionHost(hostname) || isProductionEnvironment(req)) {
    return { secure: true, sameSite: 'Lax', partitioned: false };
  }
  return { secure: true, sameSite: 'None', partitioned: true };
}

function buildCookieHeader(
  name: string,
  value: string,
  maxAgeSeconds: number,
  policy: { secure: boolean; sameSite: 'Lax' | 'None'; partitioned: boolean }
): string {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', `Max-Age=${maxAgeSeconds}`];
  if (maxAgeSeconds === 0) {
    parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  parts.push(`SameSite=${policy.sameSite}`);
  if (policy.secure) {
    parts.push('Secure');
    if (policy.partitioned) {
      parts.push('Partitioned');
    }
  }
  return parts.join('; ');
}

export function attachSessionCookie(
  res: NextResponse,
  req: NextRequest,
  signedValue: string,
  maxAgeSeconds = 60 * 60 * 24 * 7
): void {
  const policy = resolveCookieSecurityPolicy(req);
  res.headers.append('Set-Cookie', buildCookieHeader(SESSION_COOKIE_NAME, signedValue, maxAgeSeconds, policy));
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  const policy = resolveCookieSecurityPolicy(req);
  res.headers.append('Set-Cookie', buildCookieHeader(SESSION_COOKIE_NAME, '', 0, policy));
  // Also clear legacy Partitioned cookie variant on HTTPS production hosts if previously issued
  if (policy.secure && !policy.partitioned) {
    res.headers.append(
      'Set-Cookie',
      buildCookieHeader(SESSION_COOKIE_NAME, '', 0, {
        secure: true,
        sameSite: 'None',
        partitioned: true,
      })
    );
  }
}

export function attachOidcStateCookie(
  res: NextResponse,
  req: NextRequest,
  signedValue: string
): void {
  const policy = resolveCookieSecurityPolicy(req);
  res.headers.append('Set-Cookie', buildCookieHeader(OIDC_STATE_COOKIE_NAME, signedValue, 600, policy));
}

export function clearOidcStateCookie(res: NextResponse, req: NextRequest): void {
  const policy = resolveCookieSecurityPolicy(req);
  res.headers.append('Set-Cookie', buildCookieHeader(OIDC_STATE_COOKIE_NAME, '', 0, policy));
  if (policy.secure && !policy.partitioned) {
    res.headers.append(
      'Set-Cookie',
      buildCookieHeader(OIDC_STATE_COOKIE_NAME, '', 0, {
        secure: true,
        sameSite: 'None',
        partitioned: true,
      })
    );
  }
}

export function readOidcStateCookie(req: NextRequest): string | null {
  return req.cookies.get(OIDC_STATE_COOKIE_NAME)?.value ?? null;
}

export function hasSessionCookie(req: NextRequest): boolean {
  return Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value);
}

export async function getSessionFromRequest(req: NextRequest): Promise<UserSession | null> {
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    const verified = await verifySignedSessionToken(bearer, req);
    if (verified) return verified;
  }
  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!cookieVal) return null;
  return verifySignedSessionToken(cookieVal, req);
}

export function verifySameOriginCsrf(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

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

/**
 * Resolves the canonical public origin for OAuth redirect_uri and redirects.
 * In production, strictly pins to `APP_URL` (`https://nurdb.vz.gay`) and ignores
 * untrusted `X-Forwarded-Host` / `Host` spoofing headers.
 */
export function resolvePublicOrigin(req: NextRequest): string {
  const envUrl = process.env.APP_URL?.trim();
  if (isProductionEnvironment(req)) {
    if (envUrl && envUrl.startsWith('https://')) {
      return envUrl.replace(/\/+$/, '');
    }
    return 'https://nurdb.vz.gay';
  }
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || (isHttpsRequest(req) ? 'https' : 'http');
  if (host) return `${proto}://${host}`;
  if (envUrl && envUrl.startsWith('http')) return envUrl.replace(/\/+$/, '');
  return new URL(req.url).origin;
}
