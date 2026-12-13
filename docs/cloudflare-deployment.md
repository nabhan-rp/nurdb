# Dokumentasi Internal Deployment NurDB (Cloudflare Workers Monorepo)

> Catatan: Berkas di folder `/docs` adalah dokumentasi internal repositori GitHub dan **tidak ditampilkan** di antarmuka web publik `nurdb.vz.gay`.

## Arsitektur 1 Repositori, 2 Cloudflare Workers

Repositori ini menggunakan pola monorepo Workers Builds agar UI Next.js tetap berada di root (`/`) dan engine Data Plane tetap ringan di `/engine`:

| Pengaturan Build | Worker 1: `vznurdb` (`nurdb.vz.gay`) | Worker 2: `vznurdb-engine` (`*.nurdb.tech`) |
| :--- | :--- | :--- |
| **Root Directory** | `/` | `/engine` |
| **Build Command** | `npx opennextjs-cloudflare build` | *(kosong / tidak perlu)* |
| **Deploy Command** | `npx wrangler deploy` | `npx wrangler deploy` |
| **Build Watch Paths (Include)** | `*` | `engine/**`, `shared/**` |
| **Build Watch Paths (Exclude)** | `engine/**` | *(kosong)* |
| **Konfigurasi Wrangler** | `wrangler.toml` | `engine/wrangler.toml` |

## 1. Membuat Resource Cloudflare (D1, KV, R2)

```bash
# 1. Buat D1 Control Plane
npx wrangler d1 create vznurdb-db
npx wrangler d1 execute vznurdb-db --remote --file=./cloudflare/schema.sql

# 2. Buat KV untuk daftar pencabutan token (revocation list) & cache sesi
npx wrangler kv namespace create NURDB_TOKEN_KV

# 3. Buat R2 Bucket untuk snapshot kontainer .nur
npx wrangler r2 bucket create vznurdb-vaults
```

Salin `database_id` D1 dan `id` KV ke `wrangler.toml` serta `engine/wrangler.toml`.

## 2. Konfigurasi Wildcard DNS (`*.nurdb.tech`)

Agar SSL gratis Universal SSL Cloudflare mencakup seluruh subdomain vault `<vault-id>.nurdb.tech`:
1. Pastikan seluruh ID vault menggunakan pemisah tanda hubung (`-`), bukan titik (`.`).
2. Pada zona DNS `nurdb.tech`, tambahkan record `AAAA` dengan nama `*` mengarah ke `100::` dengan status **Proxied**.
3. Gunakan `routes` di `engine/wrangler.toml` (`*.nurdb.tech/*` pada zona `nurdb.tech`) agar zona `vz.gay` tetap bersih hanya untuk dashboard `nurdb.vz.gay/*`.

## 3. Secrets Produksi (Standar Ekosistem VZ)

> **Penting:** Anda **tidak perlu** memasukkan Cloudflare API Token ke runtime secrets Worker. Provisioning Durable Object per database/app berjalan otomatis via native binding `NUR_VAULT` (`env.NUR_VAULT.idFromName(...)`). Lihat detail lengkapnya di [`/docs/migration-and-architecture.md`](./migration-and-architecture.md).

```bash
# Pada Worker vznurdb (root)
npx wrangler secret put SESSION_SECRET
npx wrangler secret put INTERNAL_RPC_SECRET
npx wrangler secret put NURDB_TOKEN_SIGNING_SECRET

# Pada Worker vznurdb-engine (/engine) — nilai INTERNAL_RPC_SECRET & NURDB_TOKEN_SIGNING_SECRET WAJIB sama
npx wrangler secret put INTERNAL_RPC_SECRET -c engine/wrangler.toml
npx wrangler secret put NURDB_TOKEN_SIGNING_SECRET -c engine/wrangler.toml
```

*(Opsional)* Untuk mengatur batas koneksi WebSocket realtime per Vault DO (default `64`, maks. `500`), tambahkan variabel biasa `NURDB_MAX_WS_CONNECTIONS` di Worker `vznurdb-engine`.

## 4. Integrasi OIDC `accounts.vz.gay` & Service Bindings

- Komunikasi `vznurdb` <-> `vzaccounts` menggunakan Cloudflare **Service Binding `VZACCOUNTS`** (bebas Cloudflare Error 1042 dan tidak memerlukan secret bersama tambahan).
- Daftarkan client `vznurdb` di `vzaccounts-db` dengan:
  - `client_id`: `vznurdb`
  - `redirect_uris`: `["https://nurdb.vz.gay/api/auth/callback"]`
  - `allowed_scopes`: `["openid", "profile", "email"]`
  - `client_type`: `public` (PKCE S256).

## 5. Panduan Migrasi & Arsitektur DO v2.1.0

Untuk urutan deploy kedua Worker, Zero-CLI Auto-Migration D1 & DO SQLite, serta checklist verifikasi pasca-deploy, lihat [`/docs/migration-and-architecture.md`](./migration-and-architecture.md).
