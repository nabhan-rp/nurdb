/**
 * NurVaultDO — Isolated Native SQLite Durable Object for NurDB Data Plane.
 * One Durable Object instance = One isolated tenant vault (`<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech`).
 *
 * Storage Architecture (Native DO SQLite — `ctx.storage.sql`, up to 10 GB per vault):
 * - `_nur_meta`: Vault configuration, branch metadata, metrics, tokens metadata, dialect rules
 * - `_nur_tables`: Table schemas, column definitions, and public access policies
 * - `_nur_rows`: Normalized 1-row-per-record SQLite storage indexed by `(table_name, row_seq)`
 * - `_nur_relations`: Synapse foreign-key & cardinality definitions
 * - `_nur_flows`: Event triggers (`ON_INSERT`, `ON_UPDATE`, `ON_DELETE`, `ON_TTL_EXPIRE`)
 *
 * Backward Compatibility:
 * - Automatically migrates legacy single-blob `vault_state` KV records into `_nur_*` SQLite tables
 *   inside an atomic transaction on first read, then deletes the legacy KV key.
 */

import {
  computeVaultStorageBytes,
  DEFAULT_DIALECT_RULES,
  executeNurQuery,
  packNurContainer,
  validateSqlIdentifier,
  verifyAndUnpackNurContainer,
  type FlowEvent,
  type TableColumn,
  type TablePolicy,
  type TokenRole,
  type VaultFlow,
  type VaultRecord,
  type VaultRelation,
  type VaultTable,
} from '../../shared/nurdb-core';

export interface EngineEnv {
  NUR_VAULT: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  };
  NURDB_TOKEN_KV?: {
    get(key: string): Promise<string | null>;
  };
  NURDB_SNAPSHOTS_R2?: {
    put(key: string, value: string, opts?: Record<string, unknown>): Promise<unknown>;
    delete(key: string): Promise<void>;
  };
  NURDB_TOKEN_SIGNING_SECRET?: string;
  INTERNAL_RPC_SECRET?: string;
  NURDB_INTERNAL_RPC_SECRET?: string;
  NURDB_MAX_WS_CONNECTIONS?: string;
}

const DEFAULT_MAX_WS_CONNECTIONS = 64;
const HARD_MAX_WS_CONNECTIONS = 500;
const MAX_WS_INCOMING_BYTES = 4096;

export interface SqlStorageCursorLike {
  toArray(): Record<string, unknown>[];
  one?(): Record<string, unknown>;
  readonly rowsRead?: number;
  readonly rowsWritten?: number;
}

export interface SqlStorageLike {
  exec(query: string, ...bindings: unknown[]): SqlStorageCursorLike;
  readonly databaseSize?: number;
}

export interface DurableObjectStorageLike {
  sql?: SqlStorageLike;
  transactionSync?<T>(closure: () => T): T;
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete?(key: string): Promise<boolean | void>;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface DurableObjectStateLike {
  storage: DurableObjectStorageLike;
  acceptWebSocket?(ws: WebSocket, tags?: string[]): void;
  getWebSockets?(tag?: string): WebSocket[];
  setWebSocketAutoResponse?(pair: unknown): void;
}

type VaultMetaEnvelope = Omit<VaultRecord, 'tables' | 'relations' | 'flows'>;

const DO_SQL_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS _nur_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS _nur_tables (
    name TEXT PRIMARY KEY,
    ordinal INTEGER NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    columns_json TEXT NOT NULL,
    policy_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS _nur_rows (
    table_name TEXT NOT NULL,
    row_seq INTEGER NOT NULL,
    row_id TEXT NOT NULL,
    row_json TEXT NOT NULL,
    PRIMARY KEY (table_name, row_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_nur_rows_table_seq ON _nur_rows(table_name, row_seq)`,
  `CREATE TABLE IF NOT EXISTS _nur_relations (
    id TEXT PRIMARY KEY,
    ordinal INTEGER NOT NULL,
    source_table TEXT NOT NULL,
    source_column TEXT NOT NULL,
    target_table TEXT NOT NULL,
    target_column TEXT NOT NULL,
    cardinality TEXT NOT NULL,
    on_delete TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS _nur_flows (
    id TEXT PRIMARY KEY,
    ordinal INTEGER NOT NULL,
    name TEXT NOT NULL,
    table_name TEXT NOT NULL,
    event TEXT NOT NULL,
    action_type TEXT NOT NULL,
    webhook_url TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_triggered_at TEXT,
    run_count INTEGER NOT NULL DEFAULT 0
  )`,
];

function buildVaultMetaEnvelope(vault: VaultRecord): VaultMetaEnvelope {
  return {
    id: vault.id,
    appsId: vault.appsId,
    projectId: vault.projectId,
    nurdbUuid: vault.nurdbUuid,
    name: vault.name,
    description: vault.description,
    ownerSub: vault.ownerSub,
    mode: vault.mode,
    status: vault.status,
    regionLabel: vault.regionLabel,
    parentVaultId: vault.parentVaultId,
    branchName: vault.branchName,
    cowForkMs: vault.cowForkMs,
    expiresAt: vault.expiresAt,
    createdAt: vault.createdAt,
    updatedAt: vault.updatedAt,
    metrics: vault.metrics,
    tokens: vault.tokens,
    dialectEnabled: vault.dialectEnabled,
    dialectRules: vault.dialectRules,
  };
}

function deriveRowStorageId(table: VaultTable, row: Record<string, unknown>, seq: number): string {
  const pkCol = table.columns.find((c) => c.primaryKey);
  if (pkCol) {
    const raw = row[pkCol.name];
    if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
      return `pk:${String(raw).slice(0, 120)}:${seq}`;
    }
  }
  return `seq:${seq}`;
}

export class NurVaultDO {
  private readonly ctx: DurableObjectStateLike;
  private readonly env: EngineEnv;
  private sqlReady = false;

  constructor(ctx: DurableObjectStateLike, env: EngineEnv) {
    this.ctx = ctx;
    this.env = env;

    // WebSocket Hibernation zero-billing keepalive: Cloudflare responds "ping" -> "pong"
    // at the edge WITHOUT waking the Durable Object (0ms compute duration billed).
    const PairCtor = (
      globalThis as unknown as {
        WebSocketRequestResponsePair?: new (request: string, response: string) => unknown;
      }
    ).WebSocketRequestResponsePair;
    if (typeof this.ctx.setWebSocketAutoResponse === 'function' && PairCtor) {
      try {
        this.ctx.setWebSocketAutoResponse(new PairCtor('ping', 'pong'));
      } catch {
        // Ignore if runtime does not support auto-response
      }
    }
  }

  private getMaxWebSocketConnections(): number {
    const raw = Number(this.env.NURDB_MAX_WS_CONNECTIONS);
    if (Number.isFinite(raw) && raw >= 1) {
      return Math.min(Math.floor(raw), HARD_MAX_WS_CONNECTIONS);
    }
    return DEFAULT_MAX_WS_CONNECTIONS;
  }

  private ensureSqlSchema(sql: SqlStorageLike): void {
    if (this.sqlReady) return;
    for (const stmt of DO_SQL_DDL) {
      sql.exec(stmt);
    }
    this.sqlReady = true;
  }

  private runInTx<T>(fn: () => T): T {
    if (typeof this.ctx.storage.transactionSync === 'function') {
      return this.ctx.storage.transactionSync(fn);
    }
    return fn();
  }

  private writeVaultToSql(sql: SqlStorageLike, vault: VaultRecord): void {
    this.ensureSqlSchema(sql);
    const meta = buildVaultMetaEnvelope(vault);

    this.runInTx(() => {
      sql.exec(
        `INSERT INTO _nur_meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        'vault_meta',
        JSON.stringify(meta)
      );
      sql.exec(
        `INSERT INTO _nur_meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        'schema_version',
        '2'
      );

      sql.exec(`DELETE FROM _nur_rows`);
      sql.exec(`DELETE FROM _nur_tables`);
      sql.exec(`DELETE FROM _nur_relations`);
      sql.exec(`DELETE FROM _nur_flows`);

      vault.tables.forEach((table, tIdx) => {
        sql.exec(
          `INSERT INTO _nur_tables (name, ordinal, description, columns_json, policy_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          table.name,
          tIdx,
          table.description || '',
          JSON.stringify(table.columns),
          JSON.stringify(table.policy),
          table.createdAt,
          table.updatedAt
        );
        table.rows.forEach((row, rIdx) => {
          const rowId = deriveRowStorageId(table, row, rIdx);
          sql.exec(
            `INSERT INTO _nur_rows (table_name, row_seq, row_id, row_json)
             VALUES (?, ?, ?, ?)`,
            table.name,
            rIdx,
            rowId,
            JSON.stringify(row)
          );
        });
      });

      vault.relations.forEach((rel, idx) => {
        sql.exec(
          `INSERT INTO _nur_relations (id, ordinal, source_table, source_column, target_table, target_column, cardinality, on_delete)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          rel.id,
          idx,
          rel.sourceTable,
          rel.sourceColumn,
          rel.targetTable,
          rel.targetColumn,
          rel.cardinality,
          rel.onDelete
        );
      });

      vault.flows.forEach((flw, idx) => {
        sql.exec(
          `INSERT INTO _nur_flows (id, ordinal, name, table_name, event, action_type, webhook_url, enabled, last_triggered_at, run_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          flw.id,
          idx,
          flw.name,
          flw.tableName,
          flw.event,
          flw.actionType,
          flw.webhookUrl ?? null,
          flw.enabled ? 1 : 0,
          flw.lastTriggeredAt ?? null,
          flw.runCount
        );
      });
    });
  }

  private readVaultFromSql(sql: SqlStorageLike): VaultRecord | null {
    this.ensureSqlSchema(sql);
    const metaRows = sql
      .exec(`SELECT value FROM _nur_meta WHERE key = ? LIMIT 1`, 'vault_meta')
      .toArray();
    if (metaRows.length === 0 || typeof metaRows[0].value !== 'string') {
      return null;
    }

    const meta = JSON.parse(metaRows[0].value) as VaultMetaEnvelope;
    const tableRows = sql
      .exec(
        `SELECT name, description, columns_json, policy_json, created_at, updated_at
         FROM _nur_tables ORDER BY ordinal ASC`
      )
      .toArray();

    const allDataRows = sql
      .exec(
        `SELECT table_name, row_json
         FROM _nur_rows ORDER BY table_name ASC, row_seq ASC`
      )
      .toArray();

    const rowsByTable = new Map<string, Record<string, unknown>[]>();
    for (const dr of allDataRows) {
      const tName = String(dr.table_name);
      let list = rowsByTable.get(tName);
      if (!list) {
        list = [];
        rowsByTable.set(tName, list);
      }
      try {
        list.push(JSON.parse(String(dr.row_json)) as Record<string, unknown>);
      } catch {
        // Ignore malformed row entry
      }
    }

    const tables: VaultTable[] = tableRows.map((tr) => ({
      name: String(tr.name),
      description: String(tr.description || ''),
      columns: JSON.parse(String(tr.columns_json)) as TableColumn[],
      rows: rowsByTable.get(String(tr.name)) ?? [],
      policy: JSON.parse(String(tr.policy_json)) as TablePolicy,
      createdAt: String(tr.created_at),
      updatedAt: String(tr.updated_at),
    }));

    const relRows = sql
      .exec(
        `SELECT id, source_table, source_column, target_table, target_column, cardinality, on_delete
         FROM _nur_relations ORDER BY ordinal ASC`
      )
      .toArray();
    const relations: VaultRelation[] = relRows.map((rr) => ({
      id: String(rr.id),
      sourceTable: String(rr.source_table),
      sourceColumn: String(rr.source_column),
      targetTable: String(rr.target_table),
      targetColumn: String(rr.target_column),
      cardinality: String(rr.cardinality) as VaultRelation['cardinality'],
      onDelete: String(rr.on_delete) as VaultRelation['onDelete'],
    }));

    const flowRows = sql
      .exec(
        `SELECT id, name, table_name, event, action_type, webhook_url, enabled, last_triggered_at, run_count
         FROM _nur_flows ORDER BY ordinal ASC`
      )
      .toArray();
    const flows: VaultFlow[] = flowRows.map((fr) => ({
      id: String(fr.id),
      name: String(fr.name),
      tableName: String(fr.table_name),
      event: String(fr.event) as FlowEvent,
      actionType: String(fr.action_type) === 'webhook' ? 'webhook' : 'audit_log',
      webhookUrl: typeof fr.webhook_url === 'string' && fr.webhook_url ? fr.webhook_url : undefined,
      enabled: Number(fr.enabled) === 1,
      lastTriggeredAt: typeof fr.last_triggered_at === 'string' ? fr.last_triggered_at : null,
      runCount: Number(fr.run_count) || 0,
    }));

    return {
      ...meta,
      tables,
      relations,
      flows,
    };
  }

  private async loadVault(): Promise<VaultRecord | null> {
    const sql = this.ctx.storage.sql;
    if (sql) {
      const fromSql = this.readVaultFromSql(sql);
      if (fromSql) return fromSql;

      // Seamless legacy migration from single-blob KV `vault_state` -> Native DO SQLite
      const legacy = await this.ctx.storage.get<VaultRecord>('vault_state');
      if (legacy) {
        this.writeVaultToSql(sql, legacy);
        await this.ctx.storage.delete?.('vault_state').catch(() => {});
        return legacy;
      }
      return null;
    }

    const stored = await this.ctx.storage.get<VaultRecord>('vault_state');
    return stored ?? null;
  }

  private async saveVault(vault: VaultRecord, preserveUpdatedAt = false): Promise<void> {
    if (!preserveUpdatedAt || !vault.updatedAt) {
      vault.updatedAt = new Date().toISOString();
    }
    vault.metrics.storageBytes = computeVaultStorageBytes(vault);

    const sql = this.ctx.storage.sql;
    if (sql) {
      this.writeVaultToSql(sql, vault);
      return;
    }
    await this.ctx.storage.put('vault_state', vault);
  }

  /**
   * Lightweight metadata-only persistence for read-only (`SELECT`) queries.
   * Writes ONLY the single `_nur_meta` row (1 SQLite write, sub-millisecond compute)
   * instead of rewriting `_nur_rows` — preventing DO compute duration & row-write billing spikes.
   */
  private async updateMetaOnly(vault: VaultRecord): Promise<void> {
    const sql = this.ctx.storage.sql;
    if (sql) {
      this.ensureSqlSchema(sql);
      const meta = buildVaultMetaEnvelope(vault);
      sql.exec(
        `INSERT INTO _nur_meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        'vault_meta',
        JSON.stringify(meta)
      );
      return;
    }
    await this.ctx.storage.put('vault_state', vault);
  }

  private closeAllWebSockets(code: number, reason: string): void {
    const sockets = this.ctx.getWebSockets?.() ?? [];
    for (const ws of sockets) {
      try {
        ws.close(code, reason);
      } catch {
        // Ignore already-closed sockets
      }
    }
  }

  private async purgeAllStorage(vaultId?: string): Promise<void> {
    this.closeAllWebSockets(1001, 'Vault purged');
    await this.ctx.storage.deleteAlarm();
    const sql = this.ctx.storage.sql;
    if (sql) {
      this.ensureSqlSchema(sql);
      this.runInTx(() => {
        sql.exec(`DELETE FROM _nur_rows`);
        sql.exec(`DELETE FROM _nur_tables`);
        sql.exec(`DELETE FROM _nur_relations`);
        sql.exec(`DELETE FROM _nur_flows`);
        sql.exec(`DELETE FROM _nur_meta`);
      });
    }
    await this.ctx.storage.deleteAll();
    if (vaultId && this.env.NURDB_SNAPSHOTS_R2) {
      await this.env.NURDB_SNAPSHOTS_R2.delete(`ephemeral/${vaultId}.nur`).catch(() => {});
    }
  }

  private broadcastMutation(tableName: string, event: string): void {
    const sockets = this.ctx.getWebSockets?.() ?? [];
    if (sockets.length === 0) return;
    const msg = JSON.stringify({
      type: 'mutation',
      table: tableName,
      event,
      timestamp: new Date().toISOString(),
    });
    for (const ws of sockets) {
      try {
        ws.send(msg);
      } catch {
        try {
          ws.close(1011, 'Send failed');
        } catch {
          // Ignore already closed socket
        }
      }
    }
  }

  /**
   * WebSocket Hibernation API handler — invoked ONLY if a client sends a non-auto-responded message.
   * Enforces strict payload size guard and server-push-only discipline to prevent DO wake-spam.
   */
  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const byteLen =
      typeof message === 'string' ? new TextEncoder().encode(message).byteLength : message.byteLength;
    if (byteLen > MAX_WS_INCOMING_BYTES) {
      try {
        ws.close(1009, 'Message too large');
      } catch {
        // Ignore close error
      }
      return;
    }
    if (typeof message === 'string' && message.trim() === 'ping') {
      try {
        ws.send('pong');
      } catch {
        // Ignore closed socket
      }
    }
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code || 1000, reason || 'Closed');
    } catch {
      // Socket already closed
    }
  }

  webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, 'WebSocket error');
    } catch {
      // Socket already closed
    }
  }

  async alarm(): Promise<void> {
    const vault = await this.loadVault();
    if (!vault || !vault.expiresAt) return;
    if (new Date(vault.expiresAt).getTime() <= Date.now()) {
      await this.purgeAllStorage(vault.id);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const vaultId = request.headers.get('X-NurDB-Vault-Id') || 'unknown';
    const role = (request.headers.get('X-NurDB-Token-Role') as TokenRole | null) || 'publishable';
    const isInternal = request.headers.get('X-NurDB-Internal') === '1';

    // Internal initialization / state persistence / CoW branch hydration from Control Plane
    if (isInternal && url.pathname === '/internal/init' && request.method === 'POST') {
      const incoming = (await request.json()) as VaultRecord;
      await this.saveVault(incoming, true);
      if (incoming.expiresAt) {
        await this.ctx.storage.setAlarm(new Date(incoming.expiresAt));
      } else {
        await this.ctx.storage.deleteAlarm();
      }
      const rowCount = incoming.tables.reduce((acc, t) => acc + t.rows.length, 0);
      return Response.json({
        ok: true,
        vaultId: incoming.id,
        storageEngine: this.ctx.storage.sql ? 'do_sqlite' : 'do_kv',
        databaseSize: this.ctx.storage.sql?.databaseSize ?? incoming.metrics.storageBytes,
        tableCount: incoming.tables.length,
        rowCount,
        storageBytes: incoming.metrics.storageBytes,
        updatedAt: incoming.updatedAt,
      });
    }

    if (isInternal && url.pathname === '/internal/purge' && request.method === 'DELETE') {
      await this.purgeAllStorage(vaultId);
      return Response.json({ ok: true, purged: true });
    }

    if (isInternal && url.pathname === '/internal/state' && request.method === 'GET') {
      const current = await this.loadVault();
      if (!current) {
        return Response.json({ ok: false, error: 'NOT_INITIALIZED' }, { status: 404 });
      }
      return Response.json({
        ok: true,
        storageEngine: this.ctx.storage.sql ? 'do_sqlite' : 'do_kv',
        databaseSize: this.ctx.storage.sql?.databaseSize ?? current.metrics.storageBytes,
        vault: current,
      });
    }

    const vault = await this.loadVault();
    if (!vault) {
      return Response.json(
        { ok: false, error: `Vault "${vaultId}" tidak ditemukan atau telah kedaluwarsa.` },
        { status: 404 }
      );
    }

    if (vault.expiresAt && new Date(vault.expiresAt).getTime() <= Date.now()) {
      await this.alarm();
      return Response.json({ ok: false, error: 'Vault TTL telah kedaluwarsa.' }, { status: 410 });
    }

    // WebSocket Hibernation upgrade for realtime subscriptions — ONLY AFTER vault & TTL verified
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      if (!this.ctx.acceptWebSocket) {
        return Response.json(
          { ok: false, error: 'Realtime WebSocket tidak tersedia pada runtime ini.' },
          { status: 501 }
        );
      }
      const activeSockets = this.ctx.getWebSockets?.() ?? [];
      const maxConnections = this.getMaxWebSocketConnections();
      if (activeSockets.length >= maxConnections) {
        return Response.json(
          {
            ok: false,
            code: 'WS_LIMIT_EXCEEDED',
            error: `Batas maksimum koneksi realtime (${maxConnections}) untuk vault ini telah tercapai.`,
          },
          { status: 429 }
        );
      }
      const pair = new (
        globalThis as unknown as { WebSocketPair: new () => [WebSocket, WebSocket] }
      ).WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server, [isInternal ? 'internal' : role]);
      return new Response(null, {
        status: 101,
        webSocket: client,
      } as ResponseInit & { webSocket: WebSocket });
    }

    // Health / metadata
    if (url.pathname === '/v1/health' || url.pathname === '/health' || url.pathname === '/') {
      return Response.json({
        ok: true,
        vaultId: vault.id,
        branch: vault.branchName,
        mode: vault.mode,
        tables: vault.tables.map((t) => t.name),
        expiresAt: vault.expiresAt,
      });
    }

    // Execute SQL / JSON Query (supports both /v1/query and /query)
    if ((url.pathname === '/v1/query' || url.pathname === '/query') && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        sql?: string;
        useDialect?: boolean;
      };
      const result = executeNurQuery(vault, body.sql || '', {
        role: isInternal ? 'secret' : role,
        useDialect: body.useDialect,
      });
      if (!result.ok) {
        const status = result.code === 'POLICY_DENIED' ? 403 : result.code === 'TABLE_NOT_FOUND' ? 404 : 400;
        return Response.json(result, { status });
      }
      vault.metrics.queriesRun += 1;
      if (result.mutated) {
        vault.metrics.rowsWritten += Math.max(1, result.affectedRows);
        await this.saveVault(vault);
        this.broadcastMutation('vault', result.statementType);
      } else {
        vault.metrics.rowsRead += result.rows.length;
        await this.updateMetaOnly(vault);
      }
      return Response.json(result);
    }

    // REST collection access: GET / POST /v1/tables/:table or /tables/:table
    const tableMatch = url.pathname.match(/^\/(?:v1\/)?tables\/([a-zA-Z_][a-zA-Z0-9_]*)$/);
    if (tableMatch) {
      const tableName = tableMatch[1];
      if (!validateSqlIdentifier(tableName)) {
        return Response.json({ ok: false, error: 'Nama tabel tidak valid.' }, { status: 400 });
      }
      const table = vault.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase());
      if (!table) {
        return Response.json({ ok: false, error: `Tabel "${tableName}" tidak ditemukan.` }, { status: 404 });
      }

      if (request.method === 'GET') {
        if (!isInternal && role === 'publishable' && !table.policy.publicRead) {
          return Response.json({ ok: false, error: 'Akses baca publik ditolak.' }, { status: 403 });
        }
        const limit = Math.min(
          Number(url.searchParams.get('limit') || table.policy.maxRowsPerQuery),
          table.policy.maxRowsPerQuery
        );
        return Response.json({
          ok: true,
          table: table.name,
          columns: table.columns,
          rows: table.rows.slice(0, limit),
          total: table.rows.length,
        });
      }

      if (request.method === 'POST') {
        if (!isInternal && role === 'publishable' && !table.policy.publicWrite) {
          return Response.json({ ok: false, error: 'Akses tulis publik ditolak.' }, { status: 403 });
        }
        const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          return Response.json({ ok: false, error: 'Payload objek JSON diperlukan.' }, { status: 400 });
        }
        table.rows.unshift(payload);
        table.updatedAt = new Date().toISOString();
        vault.metrics.rowsWritten += 1;
        await this.saveVault(vault);
        this.broadcastMutation(table.name, 'INSERT');
        return Response.json({ ok: true, row: payload }, { status: 201 });
      }
    }

    // Export portable .nur bundle (secret / internal only)
    if ((url.pathname === '/v1/export.nur' || url.pathname === '/export.nur') && request.method === 'GET') {
      if (!isInternal && role !== 'secret') {
        return Response.json({ ok: false, error: 'Ekspor .nur memerlukan kunci rahasia.' }, { status: 403 });
      }
      const bundle = await packNurContainer(vault);
      return new Response(JSON.stringify(bundle, null, 2), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${vault.id}.nur"`,
        },
      });
    }

    // Import portable .nur bundle (secret / internal only)
    if ((url.pathname === '/v1/import.nur' || url.pathname === '/import.nur') && request.method === 'POST') {
      if (!isInternal && role !== 'secret') {
        return Response.json({ ok: false, error: 'Impor .nur memerlukan kunci rahasia.' }, { status: 403 });
      }
      const rawText = await request.text();
      const unpacked = await verifyAndUnpackNurContainer(rawText);
      if (!unpacked.ok) {
        return Response.json({ ok: false, error: unpacked.error }, { status: 400 });
      }
      vault.tables = unpacked.bundle.payload.tables;
      vault.relations = unpacked.bundle.payload.relations;
      vault.flows = unpacked.bundle.payload.flows;
      vault.dialectEnabled = unpacked.bundle.payload.dialectEnabled;
      vault.dialectRules = unpacked.bundle.payload.dialectRules || DEFAULT_DIALECT_RULES;
      await this.saveVault(vault);
      return Response.json({ ok: true, tablesImported: vault.tables.length });
    }

    return Response.json({ ok: false, error: 'Endpoint tidak ditemukan.' }, { status: 404 });
  }
}
