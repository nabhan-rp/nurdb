/**
 * VZ Accounts (`https://accounts.vz.gay`) OIDC Client & ES256 JWKS Verifier.
 *
 * Compatible with `nabhan-rp/vzaccounts`, `nabhan-rp/vzdesk`, and `nabhan-rp/vzconvert`:
 * - Uses Cloudflare Workers `VZACCOUNTS` Service Binding FIRST (`https://vzaccounts.internal/...`)
 *   to eliminate same-zone Error 1042 fetch blocks, falling back to public HTTPS automatically
 *   outside Cloudflare Workers.
 * - Cryptographically verifies ES256 (P-256 ECDSA) ID tokens against `/.well-known/jwks.json`
 *   using pure Web Crypto API, enforcing `iss`, `aud`, `exp`, `nbf`, `sub`, and `nonce`.
 * - Revokes upstream OAuth access tokens via `POST /oauth/revoke` on sign-out.
 */

import { base64UrlToBytes, constantTimeEqual } from '@/shared/nurdb-core';

export const DEFAULT_VZ_ACCOUNTS_ISSUER = 'https://accounts.vz.gay';

export interface VzServiceBindingFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface VzAccountsRequestOptions {
  issuer?: string;
  vzAccountsBinding?: VzServiceBindingFetcher;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface VerifiedVzIdTokenClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  iat?: number;
  exp: number;
  nbf?: number;
  nonce?: string;
  preferred_username?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  email?: string;
  email_verified?: boolean;
  vz_mail?: string;
  vz_mail_activated?: boolean;
}

export interface VzUserInfoProfile {
  sub?: string;
  preferred_username?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  email?: string;
  email_verified?: boolean;
  vz_mail?: string;
  vz_mail_activated?: boolean;
}

const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;
const jwksCache = new Map<string, { fetchedAt: number; keys: JsonWebKey[] }>();

export function normalizeIssuer(issuer?: string): string {
  return (issuer || process.env.VZACCOUNTS_ISSUER || DEFAULT_VZ_ACCOUNTS_ISSUER)
    .trim()
    .replace(/\/+$/, '');
}

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for('__cloudflare-context__');

/**
 * Resolves the Cloudflare Workers `env` object from OpenNext's AsyncLocalStorage
 * context (`Symbol.for('__cloudflare-context__')`) or `@opennextjs/cloudflare`
 * when running on Cloudflare Workers. Returns `undefined` safely in local Node.js/dev/test.
 */
export async function resolveCloudflareEnv(): Promise<Record<string, unknown> | undefined> {
  const directCtx = (
    globalThis as unknown as Record<symbol, { env?: Record<string, unknown> } | undefined>
  )[CLOUDFLARE_CONTEXT_SYMBOL];
  if (directCtx?.env && typeof directCtx.env === 'object') {
    return directCtx.env;
  }

  // Avoid booting Wrangler getPlatformProxy() in local Node.js dev/test when no Worker context exists
  if (process.env.NODE_ENV !== 'production') {
    return undefined;
  }

  try {
    const mod = await import('@opennextjs/cloudflare');
    if (typeof mod.getCloudflareContext !== 'function') return undefined;
    const ctx = await mod.getCloudflareContext({ async: true });
    return ctx?.env as Record<string, unknown> | undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolves Cloudflare Workers `VZACCOUNTS` Service Binding from `@opennextjs/cloudflare`
 * when running on Cloudflare Workers. Returns `undefined` safely in local Node.js/dev/test.
 */
export async function resolveVzAccountsBinding(): Promise<VzServiceBindingFetcher | undefined> {
  const env = await resolveCloudflareEnv();
  const binding = env?.VZACCOUNTS as VzServiceBindingFetcher | undefined;
  if (binding && typeof binding.fetch === 'function') {
    return binding;
  }
  return undefined;
}

/**
 * Executes an HTTP request against `vzaccounts`, preferring the internal `VZACCOUNTS`
 * Service Binding (`https://vzaccounts.internal`) to avoid Cloudflare same-zone Error 1042,
 * and falling back to public HTTPS with timeout protection.
 */
export async function vzAccountsFetch(
  path: string,
  init: RequestInit = {},
  options: VzAccountsRequestOptions = {}
): Promise<{ response: Response; viaBinding: boolean }> {
  const issuer = normalizeIssuer(options.issuer);
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const binding = options.vzAccountsBinding ?? (await resolveVzAccountsBinding());

  if (binding) {
    try {
      const response = await binding.fetch(`https://vzaccounts.internal${cleanPath}`, init);
      return { response, viaBinding: true };
    } catch (err) {
      console.error(
        `[vznurdb-oidc] VZACCOUNTS binding fetch failed for ${cleanPath}, retrying HTTPS:`,
        String(err)
      );
    }
  }

  const impl = options.fetchFn || fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 8000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await impl(`${issuer}${cleanPath}`, {
      ...init,
      signal: controller.signal,
    });
    return { response, viaBinding: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchVzAccountsJwks(
  options: VzAccountsRequestOptions & { forceRefresh?: boolean } = {}
): Promise<{ keys: JsonWebKey[]; viaBinding: boolean }> {
  const issuer = normalizeIssuer(options.issuer);
  const cached = jwksCache.get(issuer);
  if (!options.forceRefresh && cached && Date.now() - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    return { keys: cached.keys, viaBinding: Boolean(options.vzAccountsBinding) };
  }

  const { response, viaBinding } = await vzAccountsFetch(
    '/.well-known/jwks.json',
    { method: 'GET', headers: { Accept: 'application/json' } },
    options
  );
  if (!response.ok) {
    throw new Error(`JWKS_FETCH_FAILED_${response.status}`);
  }
  const data = (await response.json()) as { keys?: JsonWebKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length === 0) {
    throw new Error('JWKS_EMPTY');
  }
  jwksCache.set(issuer, { fetchedAt: Date.now(), keys });
  return { keys, viaBinding };
}

export function clearJwksCacheForTests(): void {
  jwksCache.clear();
}

function decodeJwtPart<T>(part: string): T {
  const bytes = base64UrlToBytes(part);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

/**
 * Cryptographically verifies an ES256 (ECDSA P-256) JWT (`id_token`) issued by `accounts.vz.gay`.
 * Enforces `alg === 'ES256'`, JWKS signature, `iss`, `aud`, `exp`, `nbf`, `sub`, and optional `nonce`.
 */
export async function verifyVzIdTokenEs256(
  jwt: string,
  options: VzAccountsRequestOptions & {
    expectedAudience: string;
    expectedNonce?: string;
    clockSkewSeconds?: number;
  }
): Promise<
  | { ok: true; claims: VerifiedVzIdTokenClaims; viaBinding: boolean }
  | { ok: false; code: string; reason: string }
> {
  const issuer = normalizeIssuer(options.issuer);
  const parts = jwt.trim().split('.');
  if (parts.length !== 3) {
    return { ok: false, code: 'MALFORMED_JWT', reason: 'JWT must have 3 segments' };
  }
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string; typ?: string };
  let payload: Partial<VerifiedVzIdTokenClaims>;
  try {
    header = decodeJwtPart(headerB64);
    payload = decodeJwtPart(payloadB64);
  } catch {
    return { ok: false, code: 'INVALID_JSON', reason: 'Failed to decode JWT header/payload' };
  }

  if (header.alg !== 'ES256') {
    return { ok: false, code: 'UNSUPPORTED_ALG', reason: `Unsupported alg: ${String(header.alg)}` };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const skew = options.clockSkewSeconds ?? 60;

  const tokenIss = typeof payload.iss === 'string' ? payload.iss.trim().replace(/\/+$/, '') : '';
  if (!tokenIss || tokenIss !== issuer) {
    return { ok: false, code: 'ISS_MISMATCH', reason: `Unexpected issuer: ${tokenIss}` };
  }

  const audMatches = Array.isArray(payload.aud)
    ? payload.aud.includes(options.expectedAudience)
    : payload.aud === options.expectedAudience;
  if (!audMatches) {
    return { ok: false, code: 'AUD_MISMATCH', reason: 'Token audience mismatch' };
  }

  if (typeof payload.sub !== 'string' || payload.sub.trim().length < 3) {
    return { ok: false, code: 'MISSING_SUB', reason: 'Token subject missing' };
  }

  if (typeof payload.exp !== 'number' || payload.exp + skew <= nowSec) {
    return { ok: false, code: 'TOKEN_EXPIRED', reason: 'Token expired' };
  }

  if (typeof payload.nbf === 'number' && payload.nbf - skew > nowSec) {
    return { ok: false, code: 'TOKEN_NOT_YET_VALID', reason: 'Token not yet valid' };
  }

  if (options.expectedNonce) {
    const tokenNonce = typeof payload.nonce === 'string' ? payload.nonce : '';
    const enc = new TextEncoder();
    if (!tokenNonce || !constantTimeEqual(enc.encode(tokenNonce), enc.encode(options.expectedNonce))) {
      return { ok: false, code: 'NONCE_MISMATCH', reason: 'OIDC nonce mismatch' };
    }
  }

  const verifyWithKeys = async (keys: JsonWebKey[]): Promise<boolean> => {
    const candidates = header.kid
      ? keys.filter((k) => (k as { kid?: string }).kid === header.kid)
      : keys;
    const pool = candidates.length > 0 ? candidates : keys;

    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const sigBytes = base64UrlToBytes(sigB64);

    for (const jwk of pool) {
      if (jwk.kty !== 'EC' || jwk.crv !== 'P-256') continue;
      try {
        const publicKey = await crypto.subtle.importKey(
          'jwk',
          jwk,
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify']
        );
        const valid = await crypto.subtle.verify(
          { name: 'ECDSA', hash: 'SHA-256' },
          publicKey,
          sigBytes,
          signingInput
        );
        if (valid) return true;
      } catch {
        // Try next JWK candidate
      }
    }
    return false;
  };

  try {
    let jwks = await fetchVzAccountsJwks(options);
    let verified = await verifyWithKeys(jwks.keys);
    if (!verified) {
      // Force 1-time JWKS refresh in case signing key rotated
      jwks = await fetchVzAccountsJwks({ ...options, forceRefresh: true });
      verified = await verifyWithKeys(jwks.keys);
    }
    if (!verified) {
      return { ok: false, code: 'INVALID_SIGNATURE', reason: 'ES256 signature verification failed' };
    }
    return {
      ok: true,
      claims: payload as VerifiedVzIdTokenClaims,
      viaBinding: jwks.viaBinding,
    };
  } catch (err) {
    return { ok: false, code: 'JWKS_ERROR', reason: String(err) };
  }
}

export async function exchangeVzAuthorizationCode(
  params: {
    code: string;
    redirectUri: string;
    clientId: string;
    codeVerifier: string;
    clientSecret?: string;
  },
  options: VzAccountsRequestOptions = {}
): Promise<
  | {
      ok: true;
      accessToken: string;
      idToken?: string;
      expiresIn?: number;
      viaBinding: boolean;
    }
  | { ok: false; status: number; body: string; viaBinding: boolean }
> {
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: params.clientId,
    code_verifier: params.codeVerifier,
  });
  if (params.clientSecret) {
    form.set('client_secret', params.clientSecret);
  }

  const { response, viaBinding } = await vzAccountsFetch(
    '/oauth/token',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
    },
    options
  );

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    return { ok: false, status: response.status, body: body.slice(0, 300), viaBinding };
  }

  const json = (await response.json()) as {
    access_token?: string;
    id_token?: string;
    expires_in?: number;
  };
  if (!json.access_token && !json.id_token) {
    return { ok: false, status: 502, body: 'missing_tokens', viaBinding };
  }

  return {
    ok: true,
    accessToken: (json.access_token || '').trim(),
    idToken: json.id_token?.trim() || undefined,
    expiresIn: typeof json.expires_in === 'number' ? json.expires_in : undefined,
    viaBinding,
  };
}

export async function fetchVzUserInfo(
  accessToken: string,
  options: VzAccountsRequestOptions = {}
): Promise<{ ok: true; profile: VzUserInfoProfile; viaBinding: boolean } | { ok: false; status: number }> {
  const { response, viaBinding } = await vzAccountsFetch(
    '/oauth/userinfo',
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    },
    options
  );
  if (!response.ok) {
    return { ok: false, status: response.status };
  }
  const profile = (await response.json()) as VzUserInfoProfile;
  return { ok: true, profile, viaBinding };
}

/**
 * Revokes an Akun VZ OAuth access token upstream via `POST /oauth/revoke`
 * so `oauth_at:<sha256>` is evicted from `vzaccounts` KV immediately on sign-out.
 */
export async function revokeVzAccessToken(
  accessToken: string | null | undefined,
  options: VzAccountsRequestOptions = {}
): Promise<boolean> {
  const clean = (accessToken || '').trim();
  if (!clean) return false;
  try {
    const { response } = await vzAccountsFetch(
      '/oauth/revoke',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({ token: clean }).toString(),
      },
      { ...options, timeoutMs: options.timeoutMs ?? 3000 }
    );
    return response.ok;
  } catch {
    return false;
  }
}
