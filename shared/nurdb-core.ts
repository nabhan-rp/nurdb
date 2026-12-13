/**
 * NurDB Core — Runtime-agnostic pure logic shared between Next.js Control Plane
 * (`nurdb.vz.gay`) and Cloudflare Workers Data Plane (`*.nurdb.tech`).
 * Uses exclusively Web Standard APIs (`crypto.subtle`, `TextEncoder`, `URL`).
 */

export type VaultMode = 'permanent' | 'ephemeral';
export type VaultStatus = 'active' | 'expired' | 'archived' | 'suspended';
export type NurAccountStatus = 'not_activated' | 'active' | 'suspended';
export type TokenRole = 'secret' | 'publishable';
export type ColumnType = 'TEXT' | 'INTEGER' | 'REAL' | 'BOOLEAN' | 'JSON' | 'TIMESTAMP';
export type FlowEvent = 'ON_INSERT' | 'ON_UPDATE' | 'ON_DELETE' | 'ON_TTL_EXPIRE';

export type ProjectRole = 'owner' | 'superadmin' | 'admin' | 'users';
export type AssignableProjectRole = 'superadmin' | 'admin' | 'users';

export type ProjectPermission =
  | 'project.read'
  | 'project.delete'
  | 'iam.read'
  | 'iam.manage'
  | 'vault.create'
  | 'vault.settings'
  | 'vault.delete'
  | 'data.read'
  | 'data.write'
  | 'schema.manage'
  | 'tokens.manage'
  | 'bundle.export'
  | 'bundle.import';

export interface PermissionDefinition {
  id: ProjectPermission;
  group: 'project' | 'vault' | 'data' | 'security';
  groupLabelId: string;
  groupLabelEn: string;
  labelId: string;
  labelEn: string;
  descriptionId: string;
  descriptionEn: string;
}

export interface ProjectMemberRecord {
  id: string;
  projectOwnerSub: string;
  projectId: string;
  memberEmail: string;
  memberSub: string | null;
  displayName: string;
  role: AssignableProjectRole;
  permissions: ProjectPermission[];
  invitedBySub: string;
  invitedByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface NurAccountProfile {
  ownerSub: string;
  status: NurAccountStatus;
  nurdbUuid: string | null;
  activatedAt: string | null;
  suspendedAt: string | null;
  deletedCount: number;
}

export interface NurProject {
  projectId: string;
  name: string;
  description: string;
  ownerSub: string;
  nurdbUuid: string;
  createdAt: string;
  updatedAt: string;
}

export interface NurProjectSummary extends NurProject {
  appCount: number;
  rowCount: number;
  storageBytes: number;
  accessRole?: ProjectRole;
  permissions?: ProjectPermission[];
  isShared?: boolean;
  memberCount?: number;
}

export interface TableColumn {
  name: string;
  type: ColumnType;
  primaryKey?: boolean;
  nullable?: boolean;
  unique?: boolean;
  defaultValue?: string;
}

export interface TablePolicy {
  publicRead: boolean;
  publicWrite: boolean;
  maxRowsPerQuery: number;
}

export interface VaultTable {
  name: string;
  description: string;
  columns: TableColumn[];
  rows: Record<string, unknown>[];
  policy: TablePolicy;
  createdAt: string;
  updatedAt: string;
}

export interface VaultRelation {
  id: string;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  cardinality: '1:N' | '1:1' | 'N:M';
  onDelete: 'CASCADE' | 'SET NULL' | 'RESTRICT';
}

export interface VaultFlow {
  id: string;
  name: string;
  tableName: string;
  event: FlowEvent;
  actionType: 'webhook' | 'audit_log';
  webhookUrl?: string;
  enabled: boolean;
  lastTriggeredAt: string | null;
  runCount: number;
}

export interface VaultTokenRecord {
  id: string;
  label: string;
  role: TokenRole;
  prefix: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
}

export interface VaultDialectRule {
  alias: string;
  standard: 'SELECT' | 'FROM' | 'WHERE' | 'INSERT INTO' | 'VALUES' | 'ORDER BY' | 'LIMIT';
}

export interface VaultRecord {
  id: string;
  appsId: string;
  projectId: string;
  nurdbUuid: string;
  name: string;
  description: string;
  ownerSub: string;
  mode: VaultMode;
  status: VaultStatus;
  regionLabel: string;
  parentVaultId: string | null;
  branchName: string;
  cowForkMs: number | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  metrics: {
    rowsRead: number;
    rowsWritten: number;
    queriesRun: number;
    storageBytes: number;
  };
  tables: VaultTable[];
  relations: VaultRelation[];
  flows: VaultFlow[];
  tokens: VaultTokenRecord[];
  dialectEnabled: boolean;
  dialectRules: VaultDialectRule[];
}

export interface VaultSummary {
  id: string;
  appsId: string;
  projectId: string;
  nurdbUuid: string;
  ownerSub?: string;
  name: string;
  description: string;
  mode: VaultMode;
  status: VaultStatus;
  regionLabel: string;
  parentVaultId: string | null;
  branchName: string;
  cowForkMs: number | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  tableCount: number;
  rowCount: number;
  branchCount: number;
  activeTokenCount: number;
  metrics: VaultRecord['metrics'];
  accessRole?: ProjectRole;
  permissions?: ProjectPermission[];
}

export interface NurContainerBundle {
  format: 'nurdb.vault/v1';
  exportedAt: string;
  checksum: string;
  payload: {
    id: string;
    name: string;
    description: string;
    mode: VaultMode;
    branchName: string;
    dialectEnabled: boolean;
    dialectRules: VaultDialectRule[];
    tables: VaultTable[];
    relations: VaultRelation[];
    flows: VaultFlow[];
  };
}

export interface QueryExecutionResult {
  ok: true;
  statementType: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'CREATE' | 'SHOW';
  translatedSql: string;
  columns: string[];
  rows: Record<string, unknown>[];
  affectedRows: number;
  durationMs: number;
  mutated: boolean;
}

export interface QueryExecutionError {
  ok: false;
  error: string;
  code: 'EMPTY_QUERY' | 'FORBIDDEN_SQL' | 'SYNTAX_ERROR' | 'TABLE_NOT_FOUND' | 'POLICY_DENIED';
}

export const RESERVED_VAULT_SLUGS = new Set([
  'www',
  'api',
  'v1',
  'v2',
  'docs',
  'console',
  'studio',
  'admin',
  'administrator',
  'auth',
  'accounts',
  'myaccount',
  'login',
  'logout',
  'oauth',
  'root',
  'system',
  'status',
  'uptime',
  'health',
  'nurdb',
  'cloud',
  'mail',
  'support',
  'billing',
  'pay',
  'static',
  'cdn',
  'assets',
  'preview',
  'internal',
  'vz',
  'vzgay',
  'galbay',
]);

export const DEFAULT_DIALECT_RULES: VaultDialectRule[] = [
  { alias: 'FETCH', standard: 'SELECT' },
  { alias: 'IN_VAULT', standard: 'FROM' },
  { alias: 'MATCHING', standard: 'WHERE' },
  { alias: 'SORT_BY', standard: 'ORDER BY' },
  { alias: 'CAP', standard: 'LIMIT' },
  { alias: 'AMBIL', standard: 'SELECT' },
  { alias: 'DARI', standard: 'FROM' },
  { alias: 'DIMANA', standard: 'WHERE' },
  { alias: 'URUTKAN', standard: 'ORDER BY' },
  { alias: 'BATAS', standard: 'LIMIT' },
];

export const MAX_COMPOSITE_VAULT_ID_LEN = 63; // Full RFC 1035 DNS label limit for <id>.nurdb.tech
const NURDB_UUID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function validateVaultId(raw: string): {
  valid: boolean;
  normalized: string;
  errorCode?: 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'INVALID_FORMAT' | 'RESERVED';
} {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized: '', errorCode: 'EMPTY' };
  }
  if (normalized.length < 3) {
    return { valid: false, normalized, errorCode: 'TOO_SHORT' };
  }
  if (normalized.length > MAX_COMPOSITE_VAULT_ID_LEN) {
    return { valid: false, normalized, errorCode: 'TOO_LONG' };
  }
  // 1st-level subdomain safe: lowercase alphanumeric and single hyphens only (no dots)
  if (!/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9]))*[a-z0-9]$/.test(normalized)) {
    return { valid: false, normalized, errorCode: 'INVALID_FORMAT' };
  }
  if (RESERVED_VAULT_SLUGS.has(normalized)) {
    return { valid: false, normalized, errorCode: 'RESERVED' };
  }
  return { valid: true, normalized };
}

export function validateNurdbUuid(raw: string): {
  valid: boolean;
  normalized: string;
  errorCode?: 'EMPTY' | 'INVALID_FORMAT';
} {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return { valid: false, normalized: '', errorCode: 'EMPTY' };
  // Compact public lowercase alphanumeric identifier (starts at 8 chars, auto-scales 9, 10... up to 16)
  if (!/^[a-z0-9]{8,16}$/.test(normalized)) {
    return { valid: false, normalized, errorCode: 'INVALID_FORMAT' };
  }
  return { valid: true, normalized };
}

export function validateProjectId(raw: string): {
  valid: boolean;
  normalized: string;
  errorCode?: 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'INVALID_FORMAT' | 'RESERVED';
} {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return { valid: false, normalized: '', errorCode: 'EMPTY' };
  if (normalized.length < 2) return { valid: false, normalized, errorCode: 'TOO_SHORT' };
  if (normalized.length > 20) return { valid: false, normalized, errorCode: 'TOO_LONG' };
  // Alphanumeric only (no hyphen) so <apps_id>-<project_id>-<nurdb_uuid> parses unambiguously from right
  if (!/^[a-z][a-z0-9]{1,19}$/.test(normalized)) {
    return { valid: false, normalized, errorCode: 'INVALID_FORMAT' };
  }
  if (RESERVED_VAULT_SLUGS.has(normalized)) {
    return { valid: false, normalized, errorCode: 'RESERVED' };
  }
  return { valid: true, normalized };
}

export function validateAppsId(raw: string): {
  valid: boolean;
  normalized: string;
  errorCode?: 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'INVALID_FORMAT' | 'RESERVED';
} {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return { valid: false, normalized: '', errorCode: 'EMPTY' };
  if (normalized.length < 2) return { valid: false, normalized, errorCode: 'TOO_SHORT' };
  if (normalized.length > 28) return { valid: false, normalized, errorCode: 'TOO_LONG' };
  if (!/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9]))*[a-z0-9]$/.test(normalized)) {
    return { valid: false, normalized, errorCode: 'INVALID_FORMAT' };
  }
  if (RESERVED_VAULT_SLUGS.has(normalized)) {
    return { valid: false, normalized, errorCode: 'RESERVED' };
  }
  return { valid: true, normalized };
}

export function validateBranchSuffix(raw: string): {
  valid: boolean;
  normalized: string;
  errorCode?: 'EMPTY' | 'INVALID_FORMAT' | 'TOO_LONG';
} {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!normalized) return { valid: false, normalized: '', errorCode: 'EMPTY' };
  if (normalized.length > 16) return { valid: false, normalized, errorCode: 'TOO_LONG' };
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(normalized)) {
    return { valid: false, normalized, errorCode: 'INVALID_FORMAT' };
  }
  return { valid: true, normalized };
}

export function composeVaultCompositeId(parts: {
  appsId: string;
  projectId: string;
  nurdbUuid: string;
}): {
  valid: boolean;
  id: string;
  appsId: string;
  projectId: string;
  nurdbUuid: string;
  remainingChars: number;
  errorCode?:
    | 'INVALID_APPS_ID'
    | 'INVALID_PROJECT_ID'
    | 'INVALID_UUID'
    | 'COMPOSITE_TOO_LONG'
    | 'INVALID_COMPOSITE';
} {
  const appCheck = validateAppsId(parts.appsId);
  const projCheck = validateProjectId(parts.projectId);
  const uuidCheck = validateNurdbUuid(parts.nurdbUuid);

  const rawId = `${appCheck.normalized}-${projCheck.normalized}-${uuidCheck.normalized}`;
  const remainingChars = MAX_COMPOSITE_VAULT_ID_LEN - rawId.length;

  if (!appCheck.valid) {
    return {
      valid: false,
      id: rawId,
      appsId: appCheck.normalized,
      projectId: projCheck.normalized,
      nurdbUuid: uuidCheck.normalized,
      remainingChars,
      errorCode: 'INVALID_APPS_ID',
    };
  }
  if (!projCheck.valid) {
    return {
      valid: false,
      id: rawId,
      appsId: appCheck.normalized,
      projectId: projCheck.normalized,
      nurdbUuid: uuidCheck.normalized,
      remainingChars,
      errorCode: 'INVALID_PROJECT_ID',
    };
  }
  if (!uuidCheck.valid) {
    return {
      valid: false,
      id: rawId,
      appsId: appCheck.normalized,
      projectId: projCheck.normalized,
      nurdbUuid: uuidCheck.normalized,
      remainingChars,
      errorCode: 'INVALID_UUID',
    };
  }
  if (rawId.length > MAX_COMPOSITE_VAULT_ID_LEN) {
    return {
      valid: false,
      id: rawId,
      appsId: appCheck.normalized,
      projectId: projCheck.normalized,
      nurdbUuid: uuidCheck.normalized,
      remainingChars,
      errorCode: 'COMPOSITE_TOO_LONG',
    };
  }
  const fullCheck = validateVaultId(rawId);
  if (!fullCheck.valid) {
    return {
      valid: false,
      id: rawId,
      appsId: appCheck.normalized,
      projectId: projCheck.normalized,
      nurdbUuid: uuidCheck.normalized,
      remainingChars,
      errorCode: 'INVALID_COMPOSITE',
    };
  }

  return {
    valid: true,
    id: fullCheck.normalized,
    appsId: appCheck.normalized,
    projectId: projCheck.normalized,
    nurdbUuid: uuidCheck.normalized,
    remainingChars,
  };
}

export function parseVaultCompositeId(rawComposite: string): {
  valid: boolean;
  id: string;
  appsId: string;
  projectId: string;
  nurdbUuid: string;
} | null {
  const normalized = rawComposite.trim().toLowerCase();
  const lastDash = normalized.lastIndexOf('-');
  if (lastDash <= 0) return null;
  const nurdbUuid = normalized.slice(lastDash + 1);
  const beforeUuid = normalized.slice(0, lastDash);
  const secondLastDash = beforeUuid.lastIndexOf('-');
  if (secondLastDash <= 0) return null;
  const projectId = beforeUuid.slice(secondLastDash + 1);
  const appsId = beforeUuid.slice(0, secondLastDash);

  const check = composeVaultCompositeId({ appsId, projectId, nurdbUuid });
  if (!check.valid) return null;
  return {
    valid: true,
    id: check.id,
    appsId: check.appsId,
    projectId: check.projectId,
    nurdbUuid: check.nurdbUuid,
  };
}

export function generateCompactUuidCandidate(length = 8): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += NURDB_UUID_ALPHABET[bytes[i] % NURDB_UUID_ALPHABET.length];
  }
  return out;
}

export interface NurdbUuidAllocationOptions {
  activeUuids: ReadonlySet<string>;
  tombstonedUuids: ReadonlySet<string>;
  baseLength?: number;
  maxLength?: number;
  maxAttemptsPerLength?: number;
  generator?: (length: number) => string;
}

/**
 * Allocates a unique public `nurdb_uuid` starting at `baseLength` (default 8 chars).
 * - Never reclaims any UUID present in `activeUuids` or `tombstonedUuids`.
 * - Automatically expands length (8 -> 9 -> 10 ... up to `maxLength`) if collisions occur.
 */
export function allocateNurdbUuid(options: NurdbUuidAllocationOptions): {
  uuid: string;
  length: number;
} {
  const baseLength = Math.max(8, options.baseLength ?? 8);
  const maxLength = Math.max(baseLength, Math.min(16, options.maxLength ?? 16));
  const maxAttemptsPerLength = Math.max(1, options.maxAttemptsPerLength ?? 16);
  const generator = options.generator ?? generateCompactUuidCandidate;

  for (let len = baseLength; len <= maxLength; len += 1) {
    for (let attempt = 0; attempt < maxAttemptsPerLength; attempt += 1) {
      const candidate = generator(len).trim().toLowerCase();
      if (!/^[a-z0-9]{8,16}$/.test(candidate)) continue;
      if (candidate.length !== len) continue;
      if (options.activeUuids.has(candidate)) continue;
      if (options.tombstonedUuids.has(candidate)) continue;
      return { uuid: candidate, length: len };
    }
  }

  throw new Error('Gagal mengalokasikan nurdb_uuid unik.');
}

export function validateSqlIdentifier(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name.trim());
}

export function buildVaultEndpoints(
  vaultId: string,
  dataDomain = 'nurdb.tech',
  controlDomain = 'nurdb.vz.gay'
) {
  return {
    tenantHost: `https://${vaultId}.${dataDomain}`,
    restBase: `https://${controlDomain}/v1/${vaultId}`,
    queryEndpoint: `https://${vaultId}.${dataDomain}/v1/query`,
  };
}

// --- Base64URL & Web Crypto Helpers ---

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function randomTokenString(byteLength = 24): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToBase64Url(buf);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export interface SignedVaultTokenPayload {
  jti: string;
  vid: string;
  role: TokenRole;
  iat: number;
  exp: number | null;
}

export async function mintVaultToken(
  params: {
    tokenId: string;
    vaultId: string;
    role: TokenRole;
    expiresInSeconds?: number | null;
  },
  signingSecret: string
): Promise<{ rawToken: string; prefix: string; expiresAt: string | null }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const exp =
    params.expiresInSeconds && params.expiresInSeconds > 0
      ? nowSec + params.expiresInSeconds
      : null;

  const payload: SignedVaultTokenPayload = {
    jti: params.tokenId,
    vid: params.vaultId,
    role: params.role,
    iat: nowSec,
    exp,
  };

  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(signingSecret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));

  const kindPrefix = params.role === 'secret' ? 'nur_sec_' : 'nur_pub_';
  const rawToken = `${kindPrefix}${payloadB64}.${sigB64}`;
  const prefix = `${kindPrefix}${payloadB64.slice(0, 8)}...`;

  return {
    rawToken,
    prefix,
    expiresAt: exp ? new Date(exp * 1000).toISOString() : null,
  };
}

export async function verifyVaultToken(
  rawToken: string,
  signingSecret: string,
  expectedVaultId?: string
): Promise<
  | { valid: true; payload: SignedVaultTokenPayload }
  | { valid: false; reason: 'MALFORMED' | 'BAD_SIGNATURE' | 'EXPIRED' | 'VAULT_MISMATCH' }
> {
  const trimmed = rawToken.trim();
  const isSec = trimmed.startsWith('nur_sec_');
  const isPub = trimmed.startsWith('nur_pub_');
  if (!isSec && !isPub) {
    return { valid: false, reason: 'MALFORMED' };
  }

  const body = trimmed.slice(8);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0 || dotIdx === body.length - 1) {
    return { valid: false, reason: 'MALFORMED' };
  }

  const payloadB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);

  try {
    const key = await importHmacKey(signingSecret);
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64))
    );
    const providedSig = base64UrlToBytes(sigB64);
    if (!constantTimeEqual(expectedSig, providedSig)) {
      return { valid: false, reason: 'BAD_SIGNATURE' };
    }

    const decodedText = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const parsed = JSON.parse(decodedText) as SignedVaultTokenPayload;

    if (!parsed || typeof parsed.vid !== 'string' || typeof parsed.jti !== 'string') {
      return { valid: false, reason: 'MALFORMED' };
    }

    if ((isSec && parsed.role !== 'secret') || (isPub && parsed.role !== 'publishable')) {
      return { valid: false, reason: 'MALFORMED' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp !== null && parsed.exp <= nowSec) {
      return { valid: false, reason: 'EXPIRED' };
    }

    if (expectedVaultId && parsed.vid !== expectedVaultId) {
      return { valid: false, reason: 'VAULT_MISMATCH' };
    }

    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: 'MALFORMED' };
  }
}

// --- OIDC PKCE (S256) for accounts.vz.gay ---

export async function generatePkcePair(): Promise<{
  verifier: string;
  challenge: string;
}> {
  // 48 bytes -> 64 base64url chars (squarely inside RFC 7636 43-128 char requirement)
  const verifier = randomTokenString(48);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = bytesToBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

export function buildVzAccountsAuthorizeUrl(params: {
  issuer?: string;
  clientId?: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  nonce?: string;
  scope?: string;
}): string {
  const base = (params.issuer || 'https://accounts.vz.gay').replace(/\/+$/, '');
  const url = new URL(`${base}/oauth/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId || 'vznurdb');
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('scope', params.scope || 'openid profile email');
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (params.nonce) {
    url.searchParams.set('nonce', params.nonce);
  }
  return url.toString();
}

// --- SSRF-Safe Webhook URL Validator ---

export function validateSafeWebhookUrl(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  reason?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, reason: 'URL kosong' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Format URL tidak valid' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Webhook wajib menggunakan protokol HTTPS' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fc00:|^fe80:|^fd/i.test(host)
  ) {
    return { valid: false, reason: 'Alamat host internal atau privat tidak diizinkan' };
  }

  return { valid: true, normalized: parsed.toString() };
}

// --- Polymorphic Query Dialect Translator ---

export function translatePolymorphicDialect(
  rawQuery: string,
  rules: VaultDialectRule[],
  enabled: boolean
): string {
  if (!enabled || rules.length === 0) return rawQuery.trim();
  let translated = rawQuery.trim();
  // Replace whole-word custom tokens outside single-quoted string literals
  const segments = translated.split(/('(?:''|[^'])*')/g);
  const replaced = segments.map((seg, idx) => {
    if (idx % 2 === 1) return seg; // string literal, do not touch
    let out = seg;
    for (const rule of rules) {
      const cleanAlias = rule.alias.trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]{1,31}$/.test(cleanAlias)) continue;
      const re = new RegExp(`\\b${cleanAlias}\\b`, 'gi');
      out = out.replace(re, rule.standard);
    }
    return out;
  });
  translated = replaced.join('');
  return translated;
}

// --- Safe Multi-Model SQL / JSON Query Engine ---

const FORBIDDEN_SQL_PATTERNS = [
  /\bATTACH\s+DATABASE\b/i,
  /\bDETACH\s+DATABASE\b/i,
  /\bLOAD_EXTENSION\b/i,
  /\bPRAGMA\b/i,
  /\bVACUUM\b/i,
  /;\s*(DROP|DELETE|ALTER|INSERT|UPDATE|CREATE)\b/i,
];

function parseLiteralValue(raw: string): unknown {
  const s = raw.trim();
  if (/^NULL$/i.test(s)) return null;
  if (/^TRUE$/i.test(s)) return true;
  if (/^FALSE$/i.test(s)) return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    const inner = s.slice(1, -1).replace(/''/g, "'");
    if ((inner.startsWith('{') && inner.endsWith('}')) || (inner.startsWith('[') && inner.endsWith(']'))) {
      try {
        return JSON.parse(inner);
      } catch {
        return inner;
      }
    }
    return inner;
  }
  return s;
}

function splitTopLevelCsv(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let depth = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '(' || ch === '{' || ch === '[') depth += 1;
      if (ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
      if (ch === ',' && depth === 0) {
        parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function extractJsonPath(source: unknown, jsonPath: string): unknown {
  let obj = source;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch {
      return null;
    }
  }
  if (obj === null || typeof obj !== 'object') return null;
  const cleaned = jsonPath.replace(/^\$\.?/, '');
  if (!cleaned) return obj;
  const keys = cleaned.split('.');
  let cur: unknown = obj;
  for (const key of keys) {
    if (cur === null || typeof cur !== 'object') return null;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur ?? null;
}

function resolveRowExpr(row: Record<string, unknown>, expr: string): unknown {
  const trimmed = expr.trim();
  const jsonExtractMatch = trimmed.match(
    /^json_extract\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*,\s*'([^']+)'\s*\)$/i
  );
  if (jsonExtractMatch) {
    return extractJsonPath(row[jsonExtractMatch[1]], jsonExtractMatch[2]);
  }
  return row[trimmed];
}

function matchesWhereClause(row: Record<string, unknown>, whereClause?: string): boolean {
  if (!whereClause || !whereClause.trim()) return true;
  const conditions = whereClause.split(/\s+AND\s+/i);
  for (const cond of conditions) {
    const m = cond
      .trim()
      .match(
        /^(json_extract\([^)]+\)|[a-zA-Z_][a-zA-Z0-9_]*)\s*(=|!=|<>|>=|<=|>|<|LIKE)\s*(.+)$/i
      );
    if (!m) return false;
    const [, lhsExpr, rawOp, rhsRaw] = m;
    const lhs = resolveRowExpr(row, lhsExpr);
    const rhs = parseLiteralValue(rhsRaw);
    const op = rawOp.toUpperCase();

    if (op === '=') {
      if (String(lhs ?? '').toLowerCase() !== String(rhs ?? '').toLowerCase()) return false;
    } else if (op === '!=' || op === '<>') {
      if (String(lhs ?? '').toLowerCase() === String(rhs ?? '').toLowerCase()) return false;
    } else if (op === '>') {
      if (!(Number(lhs) > Number(rhs))) return false;
    } else if (op === '>=') {
      if (!(Number(lhs) >= Number(rhs))) return false;
    } else if (op === '<') {
      if (!(Number(lhs) < Number(rhs))) return false;
    } else if (op === '<=') {
      if (!(Number(lhs) <= Number(rhs))) return false;
    } else if (op === 'LIKE') {
      const pattern = String(rhs ?? '')
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/%/g, '.*')
        .replace(/_/g, '.');
      if (!new RegExp(`^${pattern}$`, 'i').test(String(lhs ?? ''))) return false;
    }
  }
  return true;
}

export function executeNurQuery(
  vault: VaultRecord,
  rawQuery: string,
  options: { role?: TokenRole; useDialect?: boolean } = {}
): QueryExecutionResult | QueryExecutionError {
  const started = performance.now();
  const trimmedRaw = rawQuery.trim();
  if (!trimmedRaw) {
    return { ok: false, code: 'EMPTY_QUERY', error: 'Kueri tidak boleh kosong.' };
  }

  const translated = translatePolymorphicDialect(
    trimmedRaw,
    vault.dialectRules,
    options.useDialect ?? vault.dialectEnabled
  ).replace(/;\s*$/, '');

  for (const forbidden of FORBIDDEN_SQL_PATTERNS) {
    if (forbidden.test(translated)) {
      return {
        ok: false,
        code: 'FORBIDDEN_SQL',
        error: 'Perintah sistem atau multi-statement berbahaya diblokir oleh mesin NurDB.',
      };
    }
  }

  const role = options.role ?? 'secret';

  // SHOW TABLES
  if (/^SHOW\s+TABLES$/i.test(translated)) {
    const rows = vault.tables.map((t) => ({
      table_name: t.name,
      columns: t.columns.length,
      rows: t.rows.length,
      public_read: t.policy.publicRead,
      public_write: t.policy.publicWrite,
    }));
    return {
      ok: true,
      statementType: 'SHOW',
      translatedSql: translated,
      columns: ['table_name', 'columns', 'rows', 'public_read', 'public_write'],
      rows,
      affectedRows: 0,
      durationMs: Math.max(0.2, Number((performance.now() - started).toFixed(2))),
      mutated: false,
    };
  }

  // SELECT
  const selectMatch = translated.match(
    /^SELECT\s+(.+?)\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i
  );
  if (selectMatch) {
    const [, projectionRaw, tableName, whereClause, orderCol, orderDir, limitRaw] = selectMatch;
    const table = vault.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase());
    if (!table) {
      return {
        ok: false,
        code: 'TABLE_NOT_FOUND',
        error: `Tabel "${tableName}" tidak ditemukan di vault "${vault.id}".`,
      };
    }
    if (role === 'publishable' && !table.policy.publicRead) {
      return {
        ok: false,
        code: 'POLICY_DENIED',
        error: `Akses baca publik ditolak oleh kebijakan tabel "${table.name}".`,
      };
    }

    let filtered = table.rows.filter((r) => matchesWhereClause(r, whereClause));
    if (orderCol) {
      const dir = (orderDir || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
      filtered = [...filtered].sort((a, b) => {
        const av = a[orderCol];
        const bv = b[orderCol];
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
        return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
      });
    }

    const maxCap = role === 'publishable' ? table.policy.maxRowsPerQuery : 500;
    const limit = limitRaw ? Math.min(Number(limitRaw), maxCap) : maxCap;

    // Handle COUNT(*)
    if (/^COUNT\(\s*\*\s*\)(?:\s+AS\s+([a-zA-Z_][a-zA-Z0-9_]*))?$/i.test(projectionRaw.trim())) {
      const aliasMatch = projectionRaw.trim().match(/AS\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i);
      const colName = aliasMatch ? aliasMatch[1] : 'count';
      return {
        ok: true,
        statementType: 'SELECT',
        translatedSql: translated,
        columns: [colName],
        rows: [{ [colName]: filtered.length }],
        affectedRows: 0,
        durationMs: Math.max(0.2, Number((performance.now() - started).toFixed(2))),
        mutated: false,
      };
    }

    const sliced = filtered.slice(0, limit);
    if (projectionRaw.trim() === '*') {
      const columns = table.columns.map((c) => c.name);
      return {
        ok: true,
        statementType: 'SELECT',
        translatedSql: translated,
        columns,
        rows: sliced.map((r) => ({ ...r })),
        affectedRows: 0,
        durationMs: Math.max(0.2, Number((performance.now() - started).toFixed(2))),
        mutated: false,
      };
    }

    const projExprs = splitTopLevelCsv(projectionRaw);
    const outCols: string[] = [];
    const outRows = sliced.map((row) => {
      const rec: Record<string, unknown> = {};
      projExprs.forEach((rawExpr) => {
        const aliasMatch = rawExpr.match(/^(.+?)\s+AS\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i);
        const expr = aliasMatch ? aliasMatch[1].trim() : rawExpr.trim();
        const label = aliasMatch ? aliasMatch[2] : expr;
        if (!outCols.includes(label)) outCols.push(label);
        rec[label] = resolveRowExpr(row, expr);
      });
      return rec;
    });

    if (outCols.length === 0) {
      projExprs.forEach((rawExpr) => {
        const aliasMatch = rawExpr.match(/^(.+?)\s+AS\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i);
        outCols.push(aliasMatch ? aliasMatch[2] : rawExpr.trim());
      });
    }

    return {
      ok: true,
      statementType: 'SELECT',
      translatedSql: translated,
      columns: outCols,
      rows: outRows,
      affectedRows: 0,
      durationMs: Math.max(0.2, Number((performance.now() - started).toFixed(2))),
      mutated: false,
    };
  }

  // INSERT INTO
  const insertMatch = translated.match(
    /^INSERT\s+INTO\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]+)\)\s*VALUES\s*\((.+)\)$/i
  );
  if (insertMatch) {
    const [, tableName, colsRaw, valsRaw] = insertMatch;
    const table = vault.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase());
    if (!table) {
      return {
        ok: false,
        code: 'TABLE_NOT_FOUND',
        error: `Tabel "${tableName}" tidak ditemukan.`,
      };
    }
    if (role === 'publishable' && !table.policy.publicWrite) {
      return {
        ok: false,
        code: 'POLICY_DENIED',
        error: `Akses tulis publik ditolak oleh kebijakan tabel "${table.name}".`,
      };
    }
    const cols = splitTopLevelCsv(colsRaw).map((c) => c.trim());
    const vals = splitTopLevelCsv(valsRaw).map(parseLiteralValue);
    if (cols.length !== vals.length) {
      return {
        ok: false,
        code: 'SYNTAX_ERROR',
        error: 'Jumlah kolom dan nilai pada INSERT tidak cocok.',
      };
    }
    const newRow: Record<string, unknown> = {};
    for (const colDef of table.columns) {
      if (colDef.primaryKey && colDef.type === 'TEXT') {
        newRow[colDef.name] = `rec_${randomTokenString(6)}`;
      } else if (colDef.type === 'TIMESTAMP') {
        newRow[colDef.name] = new Date().toISOString();
      } else {
        newRow[colDef.name] = null;
      }
    }
    cols.forEach((col, i) => {
      newRow[col] = vals[i];
    });
    table.rows.unshift(newRow);
    table.updatedAt = new Date().toISOString();

    return {
      ok: true,
      statementType: 'INSERT',
      translatedSql: translated,
      columns: Object.keys(newRow),
      rows: [newRow],
      affectedRows: 1,
      durationMs: Math.max(0.3, Number((performance.now() - started).toFixed(2))),
      mutated: true,
    };
  }

  // UPDATE
  const updateMatch = translated.match(
    /^UPDATE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+SET\s+(.+?)(?:\s+WHERE\s+(.+))?$/i
  );
  if (updateMatch) {
    const [, tableName, setRaw, whereClause] = updateMatch;
    const table = vault.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase());
    if (!table) {
      return {
        ok: false,
        code: 'TABLE_NOT_FOUND',
        error: `Tabel "${tableName}" tidak ditemukan.`,
      };
    }
    if (role === 'publishable' && !table.policy.publicWrite) {
      return {
        ok: false,
        code: 'POLICY_DENIED',
        error: `Akses ubah publik ditolak oleh kebijakan tabel "${table.name}".`,
      };
    }
    const assignments = splitTopLevelCsv(setRaw).map((pair) => {
      const eqIdx = pair.indexOf('=');
      return {
        col: pair.slice(0, eqIdx).trim(),
        val: parseLiteralValue(pair.slice(eqIdx + 1)),
      };
    });
    let affected = 0;
    for (const row of table.rows) {
      if (matchesWhereClause(row, whereClause)) {
        for (const a of assignments) {
          row[a.col] = a.val;
        }
        affected += 1;
      }
    }
    if (affected > 0) table.updatedAt = new Date().toISOString();
    return {
      ok: true,
      statementType: 'UPDATE',
      translatedSql: translated,
      columns: ['affected_rows'],
      rows: [{ affected_rows: affected }],
      affectedRows: affected,
      durationMs: Math.max(0.3, Number((performance.now() - started).toFixed(2))),
      mutated: affected > 0,
    };
  }

  // DELETE
  const deleteMatch = translated.match(
    /^DELETE\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+(.+))?$/i
  );
  if (deleteMatch) {
    const [, tableName, whereClause] = deleteMatch;
    const table = vault.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase());
    if (!table) {
      return {
        ok: false,
        code: 'TABLE_NOT_FOUND',
        error: `Tabel "${tableName}" tidak ditemukan.`,
      };
    }
    if (role === 'publishable' && !table.policy.publicWrite) {
      return {
        ok: false,
        code: 'POLICY_DENIED',
        error: `Akses hapus publik ditolak oleh kebijakan tabel "${table.name}".`,
      };
    }
    const before = table.rows.length;
    table.rows = table.rows.filter((r) => !matchesWhereClause(r, whereClause));
    const affected = before - table.rows.length;
    if (affected > 0) table.updatedAt = new Date().toISOString();
    return {
      ok: true,
      statementType: 'DELETE',
      translatedSql: translated,
      columns: ['deleted_rows'],
      rows: [{ deleted_rows: affected }],
      affectedRows: affected,
      durationMs: Math.max(0.3, Number((performance.now() - started).toFixed(2))),
      mutated: affected > 0,
    };
  }

  // CREATE TABLE
  const createMatch = translated.match(
    /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\((.+)\)$/i
  );
  if (createMatch) {
    if (role === 'publishable') {
      return {
        ok: false,
        code: 'POLICY_DENIED',
        error: 'Membuat tabel memerlukan kunci rahasia (nur_sec_).',
      };
    }
    const [, tableName, defsRaw] = createMatch;
    if (!validateSqlIdentifier(tableName)) {
      return { ok: false, code: 'SYNTAX_ERROR', error: 'Nama tabel tidak valid.' };
    }
    const existing = vault.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase());
    if (existing) {
      return {
        ok: true,
        statementType: 'CREATE',
        translatedSql: translated,
        columns: ['table_name', 'status'],
        rows: [{ table_name: existing.name, status: 'exists' }],
        affectedRows: 0,
        durationMs: Math.max(0.2, Number((performance.now() - started).toFixed(2))),
        mutated: false,
      };
    }
    const colDefs = splitTopLevelCsv(defsRaw).map((def): TableColumn => {
      const tokens = def.trim().split(/\s+/);
      const colName = tokens[0];
      const rawType = (tokens[1] || 'TEXT').toUpperCase();
      const validTypes: ColumnType[] = ['TEXT', 'INTEGER', 'REAL', 'BOOLEAN', 'JSON', 'TIMESTAMP'];
      const type: ColumnType = validTypes.includes(rawType as ColumnType)
        ? (rawType as ColumnType)
        : 'TEXT';
      return {
        name: colName,
        type,
        primaryKey: /PRIMARY\s+KEY/i.test(def),
        nullable: !/NOT\s+NULL/i.test(def),
      };
    });
    const nowIso = new Date().toISOString();
    vault.tables.push({
      name: tableName,
      description: 'Tabel baru dari Lenses',
      columns: colDefs,
      rows: [],
      policy: { publicRead: false, publicWrite: false, maxRowsPerQuery: 100 },
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    return {
      ok: true,
      statementType: 'CREATE',
      translatedSql: translated,
      columns: ['table_name', 'columns'],
      rows: [{ table_name: tableName, columns: colDefs.length }],
      affectedRows: 1,
      durationMs: Math.max(0.4, Number((performance.now() - started).toFixed(2))),
      mutated: true,
    };
  }

  return {
    ok: false,
    code: 'SYNTAX_ERROR',
    error:
      'Sintaks kueri tidak dikenali. Gunakan SELECT, INSERT INTO, UPDATE, DELETE, CREATE TABLE, atau SHOW TABLES.',
  };
}

// --- Portable .nur Container Packaging & Export Utilities ---

export async function packNurContainer(vault: VaultRecord): Promise<NurContainerBundle> {
  const payload: NurContainerBundle['payload'] = {
    id: vault.id,
    name: vault.name,
    description: vault.description,
    mode: vault.mode,
    branchName: vault.branchName,
    dialectEnabled: vault.dialectEnabled,
    dialectRules: vault.dialectRules,
    tables: vault.tables,
    relations: vault.relations,
    flows: vault.flows,
  };
  const canonical = JSON.stringify(payload);
  const checksum = await sha256Hex(canonical);
  return {
    format: 'nurdb.vault/v1',
    exportedAt: new Date().toISOString(),
    checksum,
    payload,
  };
}

export async function verifyAndUnpackNurContainer(rawText: string): Promise<
  | { ok: true; bundle: NurContainerBundle }
  | { ok: false; error: string }
> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Berkas .nur bukan format JSON kontainer yang valid.' };
  }
  const bundle = parsed as Partial<NurContainerBundle>;
  if (bundle.format !== 'nurdb.vault/v1' || !bundle.payload || typeof bundle.checksum !== 'string') {
    return { ok: false, error: 'Header format berkas .nur tidak sesuai standar nurdb.vault/v1.' };
  }
  const expectedChecksum = await sha256Hex(JSON.stringify(bundle.payload));
  if (expectedChecksum !== bundle.checksum) {
    return {
      ok: false,
      error: 'Integritas checksum SHA-256 berkas .nur tidak cocok (berkas rusak atau dimodifikasi).',
    };
  }
  if (!Array.isArray(bundle.payload.tables)) {
    return { ok: false, error: 'Struktur tabel di dalam berkas .nur tidak valid.' };
  }
  return { ok: true, bundle: bundle as NurContainerBundle };
}

function escapeCsvCell(val: unknown): string {
  const raw =
    val === null || val === undefined
      ? ''
      : typeof val === 'object'
        ? JSON.stringify(val)
        : String(val);
  // Neutralize spreadsheet formula injection (=, +, -, @) when opened in Excel/Sheets
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportTableToCsv(table: VaultTable): string {
  const headers = table.columns.map((c) => c.name);
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of table.rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
  }
  return lines.join('\n');
}

function escapeSqlValue(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  return `'${str.replace(/'/g, "''")}'`;
}

export function exportVaultToSql(vault: VaultRecord): string {
  const lines: string[] = [
    `-- NurDB Portable SQL Dump`,
    `-- Vault: ${vault.id} (${vault.branchName})`,
    `-- Generated: ${new Date().toISOString()}`,
    '',
  ];
  for (const table of vault.tables) {
    const colLines = table.columns.map((c) => {
      const pk = c.primaryKey ? ' PRIMARY KEY' : '';
      const nn = c.nullable === false ? ' NOT NULL' : '';
      return `  ${c.name} ${c.type}${pk}${nn}`;
    });
    lines.push(`CREATE TABLE IF NOT EXISTS ${table.name} (`);
    lines.push(colLines.join(',\n'));
    lines.push(`);`);
    for (const row of table.rows) {
      const cols = table.columns.map((c) => c.name);
      const vals = cols.map((c) => escapeSqlValue(row[c]));
      lines.push(`INSERT INTO ${table.name} (${cols.join(', ')}) VALUES (${vals.join(', ')});`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function computeVaultStorageBytes(vault: Pick<VaultRecord, 'tables' | 'relations' | 'flows'>): number {
  return new TextEncoder().encode(
    JSON.stringify({ tables: vault.tables, relations: vault.relations, flows: vault.flows })
  ).byteLength;
}

export function computeTtlStatus(
  expiresAt: string | null,
  nowMs = Date.now()
): {
  isEphemeral: boolean;
  isExpired: boolean;
  remainingMs: number;
  labelId: string;
  labelEn: string;
} {
  if (!expiresAt) {
    return {
      isEphemeral: false,
      isExpired: false,
      remainingMs: Infinity,
      labelId: 'Permanen',
      labelEn: 'Permanent',
    };
  }
  const targetMs = new Date(expiresAt).getTime();
  const remainingMs = Math.max(0, targetMs - nowMs);
  if (remainingMs <= 0) {
    return {
      isEphemeral: true,
      isExpired: true,
      remainingMs: 0,
      labelId: 'Kedaluwarsa',
      labelEn: 'Expired',
    };
  }
  const totalMinutes = Math.floor(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const days = Math.floor(hours / 24);
  if (days >= 1) {
    const remHours = hours % 24;
    return {
      isEphemeral: true,
      isExpired: false,
      remainingMs,
      labelId: `${days}h ${remHours}j tersisa`,
      labelEn: `${days}d ${remHours}h left`,
    };
  }
  if (hours >= 1) {
    const remMin = totalMinutes % 60;
    return {
      isEphemeral: true,
      isExpired: false,
      remainingMs,
      labelId: `${hours}j ${remMin}m tersisa`,
      labelEn: `${hours}h ${remMin}m left`,
    };
  }
  return {
    isEphemeral: true,
    isExpired: false,
    remainingMs,
    labelId: `${Math.max(1, totalMinutes)}m tersisa`,
    labelEn: `${Math.max(1, totalMinutes)}m left`,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ---------------------------------------------------------------------------
// Project IAM & RBAC Permission Matrix (Superadmin / Admin / Users)
// ---------------------------------------------------------------------------

export const PROJECT_PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  {
    id: 'project.read',
    group: 'project',
    groupLabelId: 'Project & Tim',
    groupLabelEn: 'Project & Team',
    labelId: 'Lihat Project',
    labelEn: 'View Project',
    descriptionId: 'Melihat ringkasan project, daftar database, dan alamat endpoint.',
    descriptionEn: 'View project overview, database list, and endpoint addresses.',
  },
  {
    id: 'project.delete',
    group: 'project',
    groupLabelId: 'Project & Tim',
    groupLabelEn: 'Project & Team',
    labelId: 'Hapus Project',
    labelEn: 'Delete Project',
    descriptionId: 'Menghapus project beserta seluruh database di dalamnya secara permanen.',
    descriptionEn: 'Permanently delete the project and all databases inside it.',
  },
  {
    id: 'iam.read',
    group: 'project',
    groupLabelId: 'Project & Tim',
    groupLabelEn: 'Project & Team',
    labelId: 'Lihat Anggota & IAM',
    labelEn: 'View IAM Members',
    descriptionId: 'Melihat daftar anggota tim, peran, dan izin aktif pada project.',
    descriptionEn: 'View project principals, assigned roles, and active permissions.',
  },
  {
    id: 'iam.manage',
    group: 'project',
    groupLabelId: 'Project & Tim',
    groupLabelEn: 'Project & Team',
    labelId: 'Kelola Anggota & IAM',
    labelEn: 'Manage IAM & Roles',
    descriptionId: 'Menambah anggota baru, mengubah peran/izin, dan mencabut akses tim.',
    descriptionEn: 'Grant access, edit role permissions, and revoke team membership.',
  },
  {
    id: 'vault.create',
    group: 'vault',
    groupLabelId: 'Database & Cabang',
    groupLabelEn: 'Databases & Branches',
    labelId: 'Buat Database & Cabang',
    labelEn: 'Create Databases & Branches',
    descriptionId: 'Membuat database (Apps) baru serta melakukan fork cabang instan.',
    descriptionEn: 'Provision new app databases and fork instant copy-on-write branches.',
  },
  {
    id: 'vault.settings',
    group: 'vault',
    groupLabelId: 'Database & Cabang',
    groupLabelEn: 'Databases & Branches',
    labelId: 'Ubah Pengaturan Database',
    labelEn: 'Edit Database Settings',
    descriptionId: 'Mengubah label, deskripsi, dan aturan dialek kustom database.',
    descriptionEn: 'Modify database labels, descriptions, and custom query dialect rules.',
  },
  {
    id: 'vault.delete',
    group: 'vault',
    groupLabelId: 'Database & Cabang',
    groupLabelEn: 'Databases & Branches',
    labelId: 'Hapus Database',
    labelEn: 'Delete Databases',
    descriptionId: 'Menghapus database atau cabang beserta seluruh datanya secara permanen.',
    descriptionEn: 'Permanently delete a database or branch and purge its data.',
  },
  {
    id: 'data.read',
    group: 'data',
    groupLabelId: 'Data, Skema & Kueri',
    groupLabelEn: 'Data, Schema & Queries',
    labelId: 'Baca Data & Kueri SELECT',
    labelEn: 'Read Data & SELECT Queries',
    descriptionId: 'Membaca isi tabel (Grids), Synapse, Canvas, dan menjalankan SELECT/SHOW.',
    descriptionEn: 'Browse tables (Grids), Synapse, Canvas, and execute SELECT/SHOW queries.',
  },
  {
    id: 'data.write',
    group: 'data',
    groupLabelId: 'Data, Skema & Kueri',
    groupLabelEn: 'Data, Schema & Queries',
    labelId: 'Tulis & Ubah Baris',
    labelEn: 'Write & Mutate Rows',
    descriptionId: 'Menambah, mengubah, atau menghapus baris via Grids, Portals, dan SQL DML.',
    descriptionEn: 'Insert, update, or delete records via Grids, Portals, and SQL DML.',
  },
  {
    id: 'schema.manage',
    group: 'data',
    groupLabelId: 'Data, Skema & Kueri',
    groupLabelEn: 'Data, Schema & Queries',
    labelId: 'Kelola Tabel, Relasi & Flows',
    labelEn: 'Manage Tables, Relations & Flows',
    descriptionId: 'Membuat tabel baru, mengatur relasi Synapse, dan mengelola pemicu Flows.',
    descriptionEn: 'Create tables, configure Synapse relations, and manage Flow triggers.',
  },
  {
    id: 'tokens.manage',
    group: 'security',
    groupLabelId: 'Keamanan & Portabilitas',
    groupLabelEn: 'Security & Portability',
    labelId: 'Kelola Kunci API & Kebijakan',
    labelEn: 'Manage API Keys & Policies',
    descriptionId: 'Menerbitkan/mencabut token API serta mengubah akses publicRead/publicWrite.',
    descriptionEn: 'Issue/revoke API keys and toggle table publicRead/publicWrite policies.',
  },
  {
    id: 'bundle.export',
    group: 'security',
    groupLabelId: 'Keamanan & Portabilitas',
    groupLabelEn: 'Security & Portability',
    labelId: 'Ekspor Kontainer (.nur / SQL / CSV)',
    labelEn: 'Export Bundles (.nur / SQL / CSV)',
    descriptionId: 'Mengunduh snapshot portabel .nur, dump SQL, JSON, maupun CSV.',
    descriptionEn: 'Download portable .nur containers, SQL dumps, JSON snapshots, and CSV.',
  },
  {
    id: 'bundle.import',
    group: 'security',
    groupLabelId: 'Keamanan & Portabilitas',
    groupLabelEn: 'Security & Portability',
    labelId: 'Impor Kontainer .nur',
    labelEn: 'Import .nur Containers',
    descriptionId: 'Memverifikasi dan menimpa isi database menggunakan berkas .nur.',
    descriptionEn: 'Verify and restore database contents from a .nur container file.',
  },
];

export const ALL_PROJECT_PERMISSIONS: readonly ProjectPermission[] = PROJECT_PERMISSION_CATALOG.map(
  (p) => p.id
);

const VALID_PERMISSION_SET = new Set<string>(ALL_PROJECT_PERMISSIONS);

export const ROLE_DEFAULT_PERMISSIONS: Record<ProjectRole, readonly ProjectPermission[]> = {
  owner: ALL_PROJECT_PERMISSIONS,
  superadmin: ALL_PROJECT_PERMISSIONS,
  admin: [
    'project.read',
    'iam.read',
    'iam.manage',
    'vault.create',
    'vault.settings',
    'vault.delete',
    'data.read',
    'data.write',
    'schema.manage',
    'tokens.manage',
    'bundle.export',
    'bundle.import',
  ],
  users: ['project.read', 'iam.read', 'data.read'],
};

export function getDefaultPermissionsForRole(role: ProjectRole): ProjectPermission[] {
  return [...(ROLE_DEFAULT_PERMISSIONS[role] || ROLE_DEFAULT_PERMISSIONS.users)];
}

export function isAssignableProjectRole(value: unknown): value is AssignableProjectRole {
  return value === 'superadmin' || value === 'admin' || value === 'users';
}

export function normalizeProjectPermissions(
  role: ProjectRole,
  requested?: readonly string[] | null
): ProjectPermission[] {
  if (role === 'owner') {
    return [...ALL_PROJECT_PERMISSIONS];
  }
  const source =
    Array.isArray(requested) && requested.length > 0
      ? requested
      : ROLE_DEFAULT_PERMISSIONS[role] || ROLE_DEFAULT_PERMISSIONS.users;
  const deduped = new Set<ProjectPermission>(['project.read']);
  for (const item of source) {
    if (typeof item === 'string' && VALID_PERMISSION_SET.has(item)) {
      deduped.add(item as ProjectPermission);
    }
  }
  // Never allow non-superadmin/owner to self-grant project.delete
  if (role !== 'superadmin') {
    deduped.delete('project.delete');
  }
  return ALL_PROJECT_PERMISSIONS.filter((p) => deduped.has(p));
}

/**
 * Enforces strict RBAC hierarchy to prevent privilege escalation:
 * - Nobody can modify or remove the immutable `owner`.
 * - `owner` and `superadmin` can manage `superadmin`, `admin`, and `users`.
 * - `admin` (when granted `iam.manage`) can manage `admin` and `users`, never `superadmin`.
 * - `users` (even if explicitly given `iam.manage`) can only manage `users`.
 */
export function canManageTargetRole(actorRole: ProjectRole, targetRole: ProjectRole): boolean {
  if (targetRole === 'owner') return false;
  if (actorRole === 'owner' || actorRole === 'superadmin') return true;
  if (actorRole === 'admin') return targetRole === 'admin' || targetRole === 'users';
  return targetRole === 'users';
}

export function validateMemberEmail(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Alamat email anggota wajib diisi.' };
  }
  if (normalized.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
    return { valid: false, normalized, error: 'Format alamat email tidak valid.' };
  }
  return { valid: true, normalized };
}

