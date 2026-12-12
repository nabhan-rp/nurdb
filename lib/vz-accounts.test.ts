import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesToBase64Url, generatePkcePair } from '@/shared/nurdb-core';
import {
  clearJwksCacheForTests,
  exchangeVzAuthorizationCode,
  revokeVzAccessToken,
  verifyVzIdTokenEs256,
  type VzServiceBindingFetcher,
} from './vz-accounts';

async function generateTestEs256KeyPair() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const publicJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey & {
    kid?: string;
    use?: string;
    alg?: string;
  };
  publicJwk.kid = 'vzaccounts-es256-test';
  publicJwk.use = 'sig';
  publicJwk.alg = 'ES256';
  return { privateKey: pair.privateKey, publicJwk };
}

async function signTestEs256Jwt(
  privateKey: CryptoKey,
  payload: Record<string, unknown>,
  kid = 'vzaccounts-es256-test'
): Promise<string> {
  const enc = new TextEncoder();
  const h64 = bytesToBase64Url(enc.encode(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid })));
  const p64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    enc.encode(`${h64}.${p64}`)
  );
  return `${h64}.${p64}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

test('verifyVzIdTokenEs256 validates P-256 ES256 signature via VZACCOUNTS Service Binding and enforces iss, aud, exp, and nonce', async () => {
  clearJwksCacheForTests();
  const { privateKey, publicJwk } = await generateTestEs256KeyPair();
  const nowSec = Math.floor(Date.now() / 1000);

  let jwksBindingHits = 0;
  const mockBinding: VzServiceBindingFetcher = {
    async fetch(input) {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://vzaccounts.internal/.well-known/jwks.json') {
        jwksBindingHits += 1;
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    },
  };

  const validJwt = await signTestEs256Jwt(privateKey, {
    iss: 'https://accounts.vz.gay',
    sub: 'vzu_1029384756',
    aud: 'vznurdb',
    iat: nowSec,
    exp: nowSec + 3600,
    nonce: 'nonce_abc_789',
    preferred_username: 'nabhan',
    name: 'Nabhan RP',
    email: 'nabhan@vz.gay',
    vz_mail: 'nabhan@imy.li',
  });

  const ok = await verifyVzIdTokenEs256(validJwt, {
    issuer: 'https://accounts.vz.gay',
    expectedAudience: 'vznurdb',
    expectedNonce: 'nonce_abc_789',
    vzAccountsBinding: mockBinding,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.viaBinding, true);
    assert.equal(ok.claims.sub, 'vzu_1029384756');
    assert.equal(ok.claims.vz_mail, 'nabhan@imy.li');
  }
  assert.equal(jwksBindingHits, 1);

  // Wrong nonce must fail
  const badNonce = await verifyVzIdTokenEs256(validJwt, {
    issuer: 'https://accounts.vz.gay',
    expectedAudience: 'vznurdb',
    expectedNonce: 'wrong_nonce',
    vzAccountsBinding: mockBinding,
  });
  assert.equal(badNonce.ok, false);
  if (!badNonce.ok) assert.equal(badNonce.code, 'NONCE_MISMATCH');

  // Wrong audience must fail
  const badAud = await verifyVzIdTokenEs256(validJwt, {
    issuer: 'https://accounts.vz.gay',
    expectedAudience: 'vzdesk',
    expectedNonce: 'nonce_abc_789',
    vzAccountsBinding: mockBinding,
  });
  assert.equal(badAud.ok, false);
  if (!badAud.ok) assert.equal(badAud.code, 'AUD_MISMATCH');

  // Tampered signature must fail
  const tamperedJwt = validJwt.slice(0, -5) + 'AAAAA';
  const badSig = await verifyVzIdTokenEs256(tamperedJwt, {
    issuer: 'https://accounts.vz.gay',
    expectedAudience: 'vznurdb',
    expectedNonce: 'nonce_abc_789',
    vzAccountsBinding: mockBinding,
  });
  assert.equal(badSig.ok, false);
  if (!badSig.ok) assert.equal(badSig.code, 'INVALID_SIGNATURE');
});

test('exchangeVzAuthorizationCode & revokeVzAccessToken prefer VZACCOUNTS Service Binding (immune to Error 1042) and generate RFC 7636 compliant PKCE S256', async () => {
  const { verifier, challenge } = await generatePkcePair();
  assert.ok(verifier.length >= 43 && verifier.length <= 128);
  assert.ok(challenge.length === 43);

  const calls: string[] = [];
  const mockBinding: VzServiceBindingFetcher = {
    async fetch(input, init) {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(`${init?.method || 'GET'} ${url}`);
      if (url === 'https://vzaccounts.internal/oauth/token') {
        return new Response(
          JSON.stringify({
            token_type: 'Bearer',
            expires_in: 3600,
            access_token: 'at_live_123',
            id_token: 'id_live_456',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://vzaccounts.internal/oauth/revoke') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    },
  };

  const exchanged = await exchangeVzAuthorizationCode(
    {
      code: 'code_123',
      redirectUri: 'https://nurdb.vz.gay/api/auth/callback',
      clientId: 'vznurdb',
      codeVerifier: verifier,
    },
    { vzAccountsBinding: mockBinding }
  );
  assert.equal(exchanged.ok, true);
  if (exchanged.ok) {
    assert.equal(exchanged.viaBinding, true);
    assert.equal(exchanged.accessToken, 'at_live_123');
    assert.equal(exchanged.idToken, 'id_live_456');
  }

  const revoked = await revokeVzAccessToken('at_live_123', { vzAccountsBinding: mockBinding });
  assert.equal(revoked, true);
  assert.deepEqual(calls, [
    'POST https://vzaccounts.internal/oauth/token',
    'POST https://vzaccounts.internal/oauth/revoke',
  ]);
});
