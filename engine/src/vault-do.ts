/**
 * NurVaultDO — Isolated SQLite-backed Durable Object for NurDB Data Plane.
 * One Durable Object instance = One isolated tenant vault (`<vault-id>.nurdb.tech`).
 *
 * Features:
 * - Native SQLite storage (`ctx.storage.sql`) supporting relational + JSON documents
 * - Auto-Expire TTL ephemeral micro-DBs via `ctx.storage.setAlarm(expiresAt)`
 * - WebSocket Hibernation API (`ctx.acceptWebSocket`) for realtime table subscriptions ($0 idle)
 * - Portable `.nur` container export/import with SHA-256 integrity verification
 */

import {
  DEFAULT_DIALECT_RULES,
  executeNurQuery,
  packNurContainer,
  validateSqlIdentifier,
  verifyAndUnpackNurContainer,
  type TokenRole,
  type VaultRecord,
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
}

interface DurableObjectStorageLike {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
  deleteAlarm(): Promise<void>;
}

interface DurableObjectStateLike {
  storage: DurableObjectStorageLike;
  acceptWebSocket?(ws: WebSocket): void;
  getWebSockets?(): WebSocket[];
}

export class NurVaultDO {
  private readonly ctx: DurableObjectStateLike;
  private readonly env: EngineEnv;

  constructor(ctx: DurableObjectStateLike, env: EngineEnv) {
    this.ctx = ctx;
    this.env = env;
  }

  private async loadVault(vaultId: string): Promise<VaultRecord | null> {
    const stored = await this.ctx.storage.get<VaultRecord>('vault_state');
    if (stored) return stored;
    return null;
  }

  private async saveVault(vault: VaultRecord): Promise<void> {
    vault.updatedAt = new Date().toISOString();
    await this.ctx.storage.put('vault_state', vault);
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
        // Ignore closed socket
      }
    }
  }

  async alarm(): Promise<void> {
    const vault = await this.ctx.storage.get<VaultRecord>('vault_state');
    if (!vault || !vault.expiresAt) return;
    if (new Date(vault.expiresAt).getTime() <= Date.now()) {
      await this.ctx.storage.deleteAll();
      if (this.env.NURDB_SNAPSHOTS_R2) {
        await this.env.NURDB_SNAPSHOTS_R2.delete(`ephemeral/${vault.id}.nur`).catch(() => {});
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const vaultId = request.headers.get('X-NurDB-Vault-Id') || 'unknown';
    const role = (request.headers.get('X-NurDB-Token-Role') as TokenRole | null) || 'publishable';
    const isInternal = request.headers.get('X-NurDB-Internal') === '1';

    // WebSocket Hibernation upgrade for realtime subscriptions
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket' && this.ctx.acceptWebSocket) {
      const pair = new (globalThis as unknown as { WebSocketPair: new () => [WebSocket, WebSocket] }).WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client } as ResponseInit & { webSocket: WebSocket });
    }

    // Internal initialization / CoW branch hydration from Control Plane
    if (isInternal && url.pathname === '/internal/init' && request.method === 'POST') {
      const incoming = (await request.json()) as VaultRecord;
      await this.saveVault(incoming);
      if (incoming.expiresAt) {
        await this.ctx.storage.setAlarm(new Date(incoming.expiresAt));
      } else {
        await this.ctx.storage.deleteAlarm();
      }
      return Response.json({ ok: true, vaultId: incoming.id });
    }

    if (isInternal && url.pathname === '/internal/purge' && request.method === 'DELETE') {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return Response.json({ ok: true, purged: true });
    }

    if (isInternal && url.pathname === '/internal/state' && request.method === 'GET') {
      const current = await this.loadVault(vaultId);
      if (!current) {
        return Response.json({ ok: false, error: 'NOT_INITIALIZED' }, { status: 404 });
      }
      return Response.json({ ok: true, vault: current });
    }

    const vault = await this.loadVault(vaultId);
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

    // Health / metadata
    if (url.pathname === '/v1/health' || url.pathname === '/') {
      return Response.json({
        ok: true,
        vaultId: vault.id,
        branch: vault.branchName,
        mode: vault.mode,
        tables: vault.tables.map((t) => t.name),
        expiresAt: vault.expiresAt,
      });
    }

    // Execute SQL / JSON Query
    if (url.pathname === '/v1/query' && request.method === 'POST') {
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
        await this.saveVault(vault);
      }
      return Response.json(result);
    }

    // REST collection access: GET / POST /v1/tables/:table
    const tableMatch = url.pathname.match(/^\/v1\/tables\/([a-zA-Z_][a-zA-Z0-9_]*)$/);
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
        vault.metrics.rowsWritten += 1;
        await this.saveVault(vault);
        this.broadcastMutation(table.name, 'INSERT');
        return Response.json({ ok: true, row: payload }, { status: 201 });
      }
    }

    // Export portable .nur bundle (secret / internal only)
    if (url.pathname === '/v1/export.nur' && request.method === 'GET') {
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
    if (url.pathname === '/v1/import.nur' && request.method === 'POST') {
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
