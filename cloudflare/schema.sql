-- NurDB Control Plane Schema for Cloudflare D1 (`NURDB_META_DB` / `vznurdb-db`)
-- Thin D1 Catalog + Project IAM/RBAC Architecture:
--   - D1 stores ONLY auth/account lookup (`owner_sub`, `nurdb_uuid`, tombstones),
--     Project IAM memberships (`nurdb_project_members`), revoked token IDs, and thin
--     metadata catalog rows (`nurdb_vaults` with `payload_json = ''`).
--   - All user tables, rows, Synapse relations, and Flows live 100% isolated inside
--     each vault's dedicated Native SQLite Durable Object (`NurVaultDO` via `ctx.storage.sql`).
--
-- Note: `lib/nurdb-d1.ts` applies these tables & column migrations automatically on first
-- request (Zero-CLI Auto-DDL). This file is kept in sync for reference & manual audits.
-- Apply manually if desired:
--   npx wrangler d1 execute vznurdb-db --remote --file=./cloudflare/schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS nurdb_accounts (
  owner_sub TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'not_activated',
  nurdb_uuid TEXT UNIQUE,
  activated_at TEXT,
  suspended_at TEXT,
  deleted_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nurdb_uuid_tombstones (
  nurdb_uuid TEXT PRIMARY KEY,
  former_owner_sub TEXT NOT NULL,
  deleted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nurdb_projects (
  owner_sub TEXT NOT NULL,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  nurdb_uuid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_sub, project_id)
);

CREATE TABLE IF NOT EXISTS nurdb_project_members (
  id TEXT PRIMARY KEY,
  project_owner_sub TEXT NOT NULL,
  project_id TEXT NOT NULL,
  member_email TEXT NOT NULL,
  member_sub TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'users',
  permissions_json TEXT NOT NULL DEFAULT '[]',
  invited_by_sub TEXT NOT NULL,
  invited_by_email TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_owner_sub, project_id, member_email)
);

CREATE TABLE IF NOT EXISTS nurdb_vaults (
  id TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  project_id TEXT NOT NULL,
  apps_id TEXT NOT NULL,
  nurdb_uuid TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'permanent',
  status TEXT NOT NULL DEFAULT 'active',
  region_label TEXT NOT NULL DEFAULT 'Asia Tenggara',
  parent_vault_id TEXT,
  branch_name TEXT NOT NULL DEFAULT 'main',
  cow_fork_ms REAL,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  table_count INTEGER NOT NULL DEFAULT 0,
  row_count INTEGER NOT NULL DEFAULT 0,
  storage_bytes INTEGER NOT NULL DEFAULT 0,
  queries_run INTEGER NOT NULL DEFAULT 0,
  rows_read INTEGER NOT NULL DEFAULT 0,
  rows_written INTEGER NOT NULL DEFAULT 0,
  tokens_json TEXT NOT NULL DEFAULT '[]',
  dialect_enabled INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS nurdb_revoked_tokens (
  token_id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  revoked_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nurdb_projects_owner
  ON nurdb_projects (owner_sub);

CREATE INDEX IF NOT EXISTS idx_nurdb_vaults_owner_proj
  ON nurdb_vaults (owner_sub, project_id);

CREATE INDEX IF NOT EXISTS idx_nurdb_members_project
  ON nurdb_project_members (project_owner_sub, project_id);

CREATE INDEX IF NOT EXISTS idx_nurdb_members_email
  ON nurdb_project_members (member_email);

CREATE INDEX IF NOT EXISTS idx_nurdb_members_sub
  ON nurdb_project_members (member_sub);
