# Panduan Arsitektur DO Otomatis & Migrasi v2.1.0 (Internal `/docs`)

> Dokumen ini adalah dokumentasi teknis internal repositori GitHub dan **tidak ditampilkan** di antarmuka publik `nurdb.vz.gay`.

---

## 1. Apakah Butuh Cloudflare API Token di Secrets untuk Membuat DO per App/Vault?

**TIDAK.** Anda **tidak perlu** (dan sebaiknya **tidak pernah**) memasukkan Cloudflare API Token ke dalam runtime secrets Worker (`vznurdb` maupun `vznurdb-engine`).

### Cara Kerja Provisioning Otomatis Durable Object di Cloudflare
1. **Deklarasi Class Cukup Sekali saat Deploy**:
   - Class `NurVaultDO` dideklarasikan satu kali di `engine/wrangler.toml` (`new_sqlite_classes = ["NurVaultDO"]`) dan diikat ke Worker Control Plane (`wrangler.toml`) melalui binding lintas-Worker:
     ```toml
     [[durable_objects.bindings]]
     name = "NUR_VAULT"
     class_name = "NurVaultDO"
     script_name = "vznurdb-engine"
     ```
2. **Pembuatan Instance Otomatis Secara Instan di Runtime (Tanpa API Eksternal)**:
   - Setiap kali pengguna membuat database/app baru (contoh: `garong-kucingmeong-zz8mh2m5`), kode cukup memanggil runtime binding native Cloudflare:
     ```ts
     const id = env.NUR_VAULT.idFromName(vaultId);
     const stub = env.NUR_VAULT.get(id);
     ```
   - Cloudflare otomatis membuatkan **1 instance Durable Object SQLite terisolasi** (kapasitas hingga **10 GB/vault**) untuk setiap `vaultId` unik secara instan, tanpa perlu memanggil Cloudflare REST API, tanpa Cloudflare API Token, tanpa batas jumlah total instance DO, dan tanpa perlu deploy ulang.
3. **Catatan Penting Mengenai Cloudflare API Token**:
   - Cloudflare API Token hanya digunakan oleh **Cloudflare Workers Builds / CI-CD / CLI `wrangler deploy`** di luar aplikasi untuk men-deploy kode Worker — **bukan** sebagai secret di dalam Worker runtime.

---

## 2. Daftar Lengkap Migrasi Setelah Perubahan v2.1.0

Pembaruan v2.1.0 mengubah arsitektur penyimpanan ke **Opsi A (1 Native SQLite DO per Vault + Katalog Tipis D1)**, menambahkan **Project IAM & RBAC**, serta menerapkan **Guard Biaya Compute Duration & WebSocket Hibernation**.

### A. Urutan Deploy Worker (Wajib)

> Jika Anda menggunakan **Cloudflare Workers Builds** otomatis dari GitHub untuk kedua Worker, cukup `git push` ke branch produksi dan pastikan kedua build berstatus **Success**. Jika deploy manual via CLI, ikuti urutan berikut:

1. **Deploy Worker Engine (`vznurdb-engine`) terlebih dahulu** agar class `NurVaultDO` dengan Native SQLite (`ctx.storage.sql`), WebSocket Hibernation API lengkap, dan `updateMetaOnly` aktif:
   ```bash
   npx wrangler deploy --config engine/wrangler.toml
   ```
2. **Deploy Worker Control Plane (`vznurdb`)** agar Katalog Tipis D1, Zero-CLI Auto-Migration, dan Project IAM/RBAC aktif:
   ```bash
   npx opennextjs-cloudflare build
   npx wrangler deploy
   ```

> **Catatan `new_sqlite_classes` di `engine/wrangler.toml`:**
> - `engine/wrangler.toml` sejak awal sudah memakai `[[migrations]] tag = "v1"` dengan `new_sqlite_classes = ["NurVaultDO"]`, sehingga **tidak perlu mengubah tag migrasi** saat deploy ulang.
> - *Pengecualian*: Hanya jika sebelumnya Anda pernah men-deploy `NurVaultDO` memakai `new_classes` (KV non-SQLite), Cloudflare mewajibkan tag migrasi baru atau class baru untuk SQLite. Periksa tab **Durable Objects** di dashboard Cloudflare Worker `vznurdb-engine` untuk memastikan backend storage-nya bertipe **SQLite**.

---

### B. Secrets & Environment Variables

**Tidak ada secret baru yang wajib ditambahkan.** Tetap gunakan standar secret ekosistem VZ yang sudah ada:

| Nama Secret / Var | Worker `vznurdb` | Worker `vznurdb-engine` | Keterangan |
| :--- | :---: | :---: | :--- |
| `INTERNAL_RPC_SECRET` | Wajib | Wajib (nilai identik) | Autentikasi RPC internal Control Plane -> Engine & `vzdashboard` |
| `NURDB_TOKEN_SIGNING_SECRET` | Wajib | Wajib (nilai identik) | Penandatangan & verifikasi token HMAC-SHA256 (`nur_sec_` / `nur_pub_`) |
| `SESSION_SECRET` | Wajib | Tidak perlu | Enkripsi cookie sesi AES-256-GCM (fallback ke `NURDB_SESSION_SECRET` / `INTERNAL_RPC_SECRET`) |
| `NURDB_MAX_WS_CONNECTIONS` *(var biasa, opsional)* | Tidak perlu | Opsional (default `64`) | Batas maksimum koneksi WebSocket realtime simultan per Vault DO (maks. `500`) |

---

### C. Apa yang Terjadi Secara Otomatis Saat Migrasi Runtime (Zero-CLI, Zero-Downtime)

Anda **tidak perlu** menjalankan perintah SQL manual di D1. Seluruh migrasi berjalan otomatis, idempoten, dan aman:

#### 1. Migrasi Skema D1 Master (`vznurdb-db`)
Pada request pertama setelah deploy, `lib/nurdb-d1.ts` (`ensureNurdbD1Schema`) otomatis menjalankan:
- **Penambahan Kolom Katalog Tipis pada `nurdb_vaults`** (memeriksa `PRAGMA table_info(nurdb_vaults)` lalu hanya mengeksekusi `ALTER TABLE ADD COLUMN` untuk kolom yang belum ada):
  - `name`, `description`, `mode`, `region_label`, `parent_vault_id`, `branch_name`, `cow_fork_ms`, `expires_at`, `created_at`, `table_count`, `row_count`, `storage_bytes`, `queries_run`, `rows_read`, `rows_written`, `tokens_json`, `dialect_enabled`.
- **Pembuatan Tabel Project IAM & RBAC**:
  - Tabel baru `nurdb_project_members` + 3 indeks (`idx_nurdb_members_project`, `idx_nurdb_members_email`, `idx_nurdb_members_sub`).
- Skema referensi terbaru juga tersimpan di `/cloudflare/schema.sql` jika suatu saat dibutuhkan untuk audit atau setup database baru dari nol.

#### 2. Migrasi Data Vault Produksi Lama (Lazy Per-Vault, Zero Data Loss)
- **Dari D1 `payload_json` lama -> Native DO SQLite**:
  - Ketika vault produksi yang dibuat sebelum v2.1.0 (misalnya `garong-kucingmeong-zz8mh2m5`) pertama kali dibuka di Konsol atau dipanggil API-nya:
    1. Control Plane membaca state dari `NurVaultDO` (`GET /internal/state`).
    2. Jika DO belum terinisialisasi (`404`) sementara baris di D1 masih memiliki `payload_json` lama, Control Plane langsung menyalin seluruh tabel, baris, relasi Synapse, Flows, dan token ke DO SQLite (`POST /internal/init`).
    3. Setelah DO SQLite sukses tersimpan, baris di D1 diperbarui menjadi katalog tipis (`payload_json = ''`) sambil mempertahankan `table_count`, `row_count`, dan metriknya.
- **Dari Legacy DO KV `vault_state` -> Native DO SQLite (`_nur_*`)**:
  - Jika sebuah instance `NurVaultDO` sebelumnya menyimpan blob tunggal `vault_state` di storage KV internal DO, saat `loadVault()` pertama kali dijalankan, `NurVaultDO` otomatis memecahnya ke 5 tabel SQLite ternormalisasi (`_nur_meta`, `_nur_tables`, `_nur_rows`, `_nur_relations`, `_nur_flows`) di dalam satu `transactionSync`, lalu menghapus key `vault_state` lama.

#### 3. Aktivasi Guard Biaya Compute Duration & WebSocket Hibernation
- **Auto-Response Edge (`ping` -> `pong`)**: Aktif otomatis pada konstruktor `NurVaultDO`; keepalive klien tidak membangunkan DO (0 ms compute).
- **Zero-Rewrite `SELECT`**: Query baca pada Data Plane tidak lagi melakukan `DELETE + INSERT` ulang ke `_nur_rows`, melainkan hanya memperbarui 1 baris `_nur_meta`.
- **Batas Koneksi & Payload WS**: Koneksi WebSocket baru hanya diterima setelah vault terverifikasi aktif, dibatasi maks. `64` koneksi/vault (`429`), frame masuk maks. `4 KB` (`1009`), dan seluruh socket ditutup (`1001`) saat vault dihapus atau kedaluwarsa.

---

## 3. Checklist Verifikasi Pasca-Deploy

1. **Cek Vault Produksi Lama**:
   - Masuk ke `https://nurdb.vz.gay/console` dan buka vault yang sudah ada (mis. `garong-kucingmeong-zz8mh2m5`).
   - Pastikan seluruh tabel, baris, relasi, dan kunci API tampil utuh.
2. **Konfirmasi D1 Sudah Tipis (Opsional via D1 Console di Cloudflare Dashboard)**:
   ```sql
   SELECT id, length(payload_json) AS payload_bytes, table_count, row_count, storage_bytes
   FROM nurdb_vaults
   ORDER BY updated_at DESC
   LIMIT 20;
   ```
   - Untuk vault baru maupun vault lama yang sudah dibuka sekali setelah deploy, `payload_bytes` harus bernilai `0` sementara `table_count` dan `row_count` tetap terisi akurat.
3. **Uji Project IAM & RBAC**:
   - Buka tab **IAM & Akses Tim** di salah satu Project.
   - Tambah anggota dengan peran **Users** atau **Admin**, kustomisasi izin di **Permission Selector**, lalu pastikan anggota tersebut melihat Project secara otomatis saat login dengan email Akun VZ yang sesuai.
4. **Cek Data Plane Endpoint**:
   - Uji `POST https://<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech/v1/query` dengan `SELECT` dan pastikan respons HTTP `200` cepat tanpa error di Workers Logs.
