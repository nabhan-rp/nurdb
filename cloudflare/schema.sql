-- NurDB Control Plane Schema for Cloudflare D1 (`NURDB_META_DB` / `vznurdb-db`)
-- Apply via: npx wrangler d1 execute vznurdb-db --remote --file=./cloudflare/schema.sql

PRAGMA foreign_keys = ON;

-- Explicit NurDB service activation per VZ Account (`accounts.vz.gay` sub)
CREATE TABLE IF NOT EXISTS nurdb_accounts (
  owner_sub TEXT PRIMARY KEY,
  nurdb_uuid TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  activated_at TEXT NOT NULL,
  suspended_at TEXT DEFAULT NULL,
  deleted_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- Permanent tombstone registry: deleted `nurdb_uuid` values are NEVER reclaimed or reissued
CREATE TABLE IF NOT EXISTS nurdb_uuid_tombstones (
  nurdb_uuid TEXT PRIMARY KEY,
  former_owner_sub TEXT NOT NULL,
  tombstoned_at TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'user_deleted_nurdb_account'
);

-- Projects owned by an activated NurDB account
CREATE TABLE IF NOT EXISTS nurdb_projects (
  owner_sub TEXT NOT NULL,
  project_id TEXT NOT NULL,
  nurdb_uuid TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_sub, project_id)
);

CREATE INDEX IF NOT EXISTS idx_projects_uuid
  ON nurdb_projects (nurdb_uuid, updated_at DESC);

-- Apps / Database Vaults (`id` = `<apps_id>-<project_id>-<nurdb_uuid>`)
CREATE TABLE IF NOT EXISTS vaults (
  id TEXT PRIMARY KEY,
  apps_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  nurdb_uuid TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner_sub TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'permanent' CHECK (mode IN ('permanent', 'ephemeral')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'archived', 'suspended')),
  region_label TEXT NOT NULL DEFAULT 'Asia Tenggara',
  parent_vault_id TEXT DEFAULT NULL,
  branch_name TEXT NOT NULL DEFAULT 'main',
  cow_fork_ms REAL DEFAULT NULL,
  expires_at TEXT DEFAULT NULL,
  rows_read INTEGER NOT NULL DEFAULT 0,
  rows_written INTEGER NOT NULL DEFAULT 0,
  queries_run INTEGER NOT NULL DEFAULT 0,
  storage_bytes INTEGER NOT NULL DEFAULT 0,
  dialect_enabled INTEGER NOT NULL DEFAULT 0,
  dialect_rules_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vaults_owner_project
  ON vaults (owner_sub, project_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_vaults_uuid
  ON vaults (nurdb_uuid);

CREATE INDEX IF NOT EXISTS idx_vaults_parent
  ON vaults (parent_vault_id);

CREATE INDEX IF NOT EXISTS idx_vaults_expires
  ON vaults (status, expires_at);

CREATE TABLE IF NOT EXISTS vault_tokens (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  owner_sub TEXT NOT NULL,
  label TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('secret', 'publishable')),
  prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT DEFAULT NULL,
  revoked_at TEXT DEFAULT NULL,
  last_used_at TEXT DEFAULT NULL,
  FOREIGN KEY (vault_id) REFERENCES vaults(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vault_tokens_vault
  ON vault_tokens (vault_id, revoked_at);

CREATE TABLE IF NOT EXISTS vault_snapshots (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  owner_sub TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (vault_id) REFERENCES vaults(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_vault_snapshots_vault
  ON vault_snapshots (vault_id, created_at DESC);
