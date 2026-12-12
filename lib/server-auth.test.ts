import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import {
  createSignedOidcState,
  createSignedSessionToken,
  DEFAULT_WORKSPACE_USER,
  getSessionSigningSecret,
  isDemoWorkspaceAllowed,
  resolveCookieSecurityPolicy,
  resolvePublicOrigin,
  verifySignedOidcState,
  verifySignedSessionToken,
  type UserSession,
} from './server-auth';

function withEnv(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<void> | void
): Promise<void> {
  const previous: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(overrides)) {
    previous[k] = process.env[k];
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [k, v] of Object.entries(previous)) {
        if (v === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = v;
        }
      }
    });
}

test('production environment strictly disables demo workspace, fails closed without NURDB_SESSION_SECRET, and ignores spoofed X-Forwarded-Host', async () => {
  await withEnv(
    {
      NODE_ENV: 'production',
      APP_URL: 'https://nurdb.vz.gay',
      NURDB_SESSION_SECRET: undefined,
      SESSION_SECRET: undefined,
      INTERNAL_RPC_SECRET: undefined,
    },
    async () => {
      const req = new NextRequest('https://nurdb.vz.gay/api/auth/session', {
        headers: {
          host: 'nurdb.vz.gay',
          'x-forwarded-host': 'evil-attacker.example',
        },
      });
      assert.equal(isDemoWorkspaceAllowed(req), false);
      assert.equal(getSessionSigningSecret(req), null);
      assert.equal(resolvePublicOrigin(req), 'https://nurdb.vz.gay');

      const oidcState = await createSignedOidcState(
        {
          state: 'abc',
          verifier: 'ver123',
          nonce: 'nonce123',
          redirectUri: 'https://nurdb.vz.gay/api/auth/callback',
        },
        req
      );
      assert.equal(oidcState, null);
    }
  );
});

test('AES-256-GCM sealed session cookies protect embedded upstream access token and reject workspace replay in production', async () => {
  const realSecret = 'test-prod-session-signing-secret-32chars-min';
  const nowSec = Math.floor(Date.now() / 1000);

  let demoToken = '';
  await withEnv(
    {
      NODE_ENV: 'development',
      APP_URL: 'http://localhost:3000',
      NURDB_SESSION_SECRET: realSecret,
    },
    async () => {
      const devReq = new NextRequest('http://localhost:3000/api/auth/workspace', {
        headers: { host: 'localhost:3000' },
      });
      assert.equal(isDemoWorkspaceAllowed(devReq), true);
      demoToken = await createSignedSessionToken(
        {
          ...DEFAULT_WORKSPACE_USER,
          iat: nowSec,
          exp: nowSec + 3600,
        },
        devReq
      );
      assert.ok(demoToken.startsWith('v2.'));
      const devVerified = await verifySignedSessionToken(demoToken, devReq);
      assert.equal(devVerified?.authMode, 'workspace');
    }
  );

  await withEnv(
    {
      NODE_ENV: 'production',
      APP_URL: 'https://nurdb.vz.gay',
      NURDB_SESSION_SECRET: realSecret,
    },
    async () => {
      const prodReq = new NextRequest('https://nurdb.vz.gay/api/vaults', {
        headers: { host: 'nurdb.vz.gay' },
      });
      assert.equal(isDemoWorkspaceAllowed(prodReq), false);

      // Replaying a demo workspace token in production must fail
      const rejectedDemo = await verifySignedSessionToken(demoToken, prodReq);
      assert.equal(rejectedDemo, null);

      // Creating a workspace token in production must throw
      await assert.rejects(
        () =>
          createSignedSessionToken(
            {
              ...DEFAULT_WORKSPACE_USER,
              iat: nowSec,
              exp: nowSec + 3600,
            },
            prodReq
          ),
        /DEMO_WORKSPACE_FORBIDDEN/
      );

      // Verified accounts.vz.gay session seals confidentially (upstream token not plaintext in cookie)
      const secretAccessToken = 'eyJhbGciOiJFUzI1NiJ9.upstream_secret_token.sig';
      const verifiedUser: UserSession = {
        sub: 'vzu_verified_9981',
        username: 'nabhan',
        name: 'Nabhan',
        email: 'nabhan@vz.gay',
        vzMail: 'nabhan@imy.li',
        authMode: 'vzaccounts',
        vzAccessToken: secretAccessToken,
        iat: nowSec,
        exp: nowSec + 3600,
      };
      const prodToken = await createSignedSessionToken(verifiedUser, prodReq);
      assert.ok(prodToken.startsWith('v2.'));
      assert.equal(prodToken.includes('upstream_secret_token'), false);
      assert.equal(prodToken.includes('vzu_verified_9981'), false);

      const verified = await verifySignedSessionToken(prodToken, prodReq);
      assert.equal(verified?.sub, 'vzu_verified_9981');
      assert.equal(verified?.authMode, 'vzaccounts');
      assert.equal(verified?.vzAccessToken, secretAccessToken);

      // Tampering with ciphertext must fail AES-GCM authentication tag
      const tampered = prodToken.slice(0, -4) + 'AAAA';
      assert.equal(await verifySignedSessionToken(tampered, prodReq), null);
    }
  );
});

test('cookie security policy uses SameSite=Lax on production nurdb.vz.gay and SameSite=None; Partitioned on HTTPS iframe previews', async () => {
  await withEnv({ NODE_ENV: 'production', APP_URL: 'https://nurdb.vz.gay' }, () => {
    const prodReq = new NextRequest('https://nurdb.vz.gay/api/auth/callback', {
      headers: { host: 'nurdb.vz.gay', 'x-forwarded-proto': 'https' },
    });
    const policy = resolveCookieSecurityPolicy(prodReq);
    assert.deepEqual(policy, { secure: true, sameSite: 'Lax', partitioned: false });
  });

  await withEnv({ NODE_ENV: 'development', APP_URL: 'https://preview.run.app' }, () => {
    const iframeReq = new NextRequest('https://preview.run.app/api/auth/session', {
      headers: { host: 'preview.run.app', 'x-forwarded-proto': 'https' },
    });
    const policy = resolveCookieSecurityPolicy(iframeReq);
    assert.deepEqual(policy, { secure: true, sameSite: 'None', partitioned: true });
  });

  await withEnv({ NODE_ENV: 'development', APP_URL: 'http://localhost:3000' }, () => {
    const localReq = new NextRequest('http://localhost:3000/api/auth/session', {
      headers: { host: 'localhost:3000' },
    });
    const policy = resolveCookieSecurityPolicy(localReq);
    assert.deepEqual(policy, { secure: false, sameSite: 'Lax', partitioned: false });
  });
});

test('HMAC-signed OIDC state cookie verifies valid state + nonce and rejects tampering', async () => {
  await withEnv(
    {
      NODE_ENV: 'production',
      APP_URL: 'https://nurdb.vz.gay',
      NURDB_SESSION_SECRET: 'oidc-state-signing-secret-at-least-32-chars',
    },
    async () => {
      const req = new NextRequest('https://nurdb.vz.gay/api/auth/login', {
        headers: { host: 'nurdb.vz.gay' },
      });
      const signed = await createSignedOidcState(
        {
          state: 'state_xyz_123',
          verifier: 'pkce_verifier_987',
          nonce: 'nonce_secure_456',
          redirectUri: 'https://nurdb.vz.gay/api/auth/callback',
        },
        req
      );
      assert.ok(signed);

      const ok = await verifySignedOidcState(signed, req);
      assert.equal(ok?.state, 'state_xyz_123');
      assert.equal(ok?.verifier, 'pkce_verifier_987');
      assert.equal(ok?.nonce, 'nonce_secure_456');

      const tampered = signed.slice(0, -4) + 'AAAA';
      assert.equal(await verifySignedOidcState(tampered, req), null);
    }
  );
});

test('ecosystem secret standardization supports SESSION_SECRET & INTERNAL_RPC_SECRET fallback and wires VZACCOUNTS Service Binding without VZ_ECOSYSTEM_SHARED_SECRET', async () => {
  await withEnv(
    {
      NODE_ENV: 'production',
      APP_URL: 'https://nurdb.vz.gay',
      NURDB_SESSION_SECRET: undefined,
      SESSION_SECRET: undefined,
      INTERNAL_RPC_SECRET: 'shared-internal-rpc-secret-32-chars-minimum',
    },
    () => {
      const prodReq = new NextRequest('https://nurdb.vz.gay/api/auth/login', {
        headers: { host: 'nurdb.vz.gay' },
      });
      assert.equal(
        getSessionSigningSecret(prodReq),
        'shared-internal-rpc-secret-32-chars-minimum'
      );
    }
  );

  await withEnv(
    {
      NODE_ENV: 'production',
      APP_URL: 'https://nurdb.vz.gay',
      NURDB_SESSION_SECRET: undefined,
      SESSION_SECRET: undefined,
      INTERNAL_RPC_SECRET: undefined,
    },
    () => {
      const prodReq = new NextRequest('https://nurdb.vz.gay/api/auth/login', {
        headers: { host: 'nurdb.vz.gay' },
      });
      // Worker runtime Cloudflare env secret resolution
      assert.equal(
        getSessionSigningSecret(prodReq, {
          SESSION_SECRET: 'cf-worker-binding-session-secret-32chars',
        }),
        'cf-worker-binding-session-secret-32chars'
      );
    }
  );

  const rootDir = process.cwd();
  const wranglerToml = fs.readFileSync(path.join(rootDir, 'wrangler.toml'), 'utf-8');
  const engineWranglerToml = fs.readFileSync(
    path.join(rootDir, 'engine', 'wrangler.toml'),
    'utf-8'
  );
  const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf-8');

  // Same-zone Cloudflare Error 1042 prevention + Service Binding standardization
  assert.match(wranglerToml, /global_fetch_strictly_public/);
  assert.match(engineWranglerToml, /global_fetch_strictly_public/);
  assert.match(wranglerToml, /binding\s*=\s*"VZACCOUNTS"/);
  assert.match(wranglerToml, /service\s*=\s*"vzaccounts"/);
  assert.match(wranglerToml, /VZACCOUNTS_CLIENT_ID\s*=\s*"vznurdb"/);

  // VZ_ECOSYSTEM_SHARED_SECRET is obsolete with Service Bindings and must not be required
  assert.doesNotMatch(wranglerToml, /VZ_ECOSYSTEM_SHARED_SECRET/);
  assert.doesNotMatch(engineWranglerToml, /VZ_ECOSYSTEM_SHARED_SECRET/);
  assert.doesNotMatch(envExample, /VZ_ECOSYSTEM_SHARED_SECRET/);
  assert.match(envExample, /INTERNAL_RPC_SECRET=/);
});

