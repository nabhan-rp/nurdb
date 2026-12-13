# Changelog — NurDB (`nurdb.vz.gay` / `*.nurdb.tech`)

Seluruh perubahan penting pada arsitektur, keamanan, isolasi data, kolaborasi tim, dan efisiensi biaya infrastruktur Cloudflare tercatat di sini.

---

## [2.1.0] — 2026-12-13

### Added — Opsi A: Isolated Native SQLite Durable Objects + Thin D1 Catalog
- **1 Vault = 1 Native SQLite Durable Object (`NurVaultDO`)**: Seluruh isi database pengguna kini disimpan secara terisolasi per vault menggunakan native DO SQLite (`ctx.storage.sql`, kapasitas hingga 10 GB/vault) dengan skema ternormalisasi (`_nur_meta`, `_nur_tables`, `_nur_rows`, `_nur_relations`, `_nur_flows`) dalam transaksi atomik (`transactionSync`).
- **Katalog Tipis D1 Master (`vznurdb-db`)**: D1 master kini hanya menyimpan identitas akun (`owner_sub`, `nurdb_uuid`, tombstone), daftar anggota IAM project, token yang dicabut, dan metadata katalog tipis (`table_count`, `row_count`, `storage_bytes`, `queries_run`, `rows_read`, `rows_written`, `tokens_json`) dengan `payload_json = ''`.
- **Migrasi Otomatis Tanpa Downtime (Zero-CLI Auto-Migration)**:
  - Skema kolom katalog tipis dan tabel IAM pada D1 master otomatis ditambahkan via `PRAGMA table_info` + `ALTER TABLE` pada request pertama.
  - Vault produksi lama (dari D1 `payload_json` maupun legacy KV `vault_state`) otomatis termigrasi ke native SQLite `NurVaultDO` saat pertama kali diakses tanpa kehilangan baris data, lalu membersihkan blob lama.

### Added — Project IAM & RBAC (Kolaborasi Tim Multi-User)
- **Peran & Permission Selector Granular**: Mendukung kolaborasi tim per Project dengan peran **Pemilik Project** (`owner`, permanen), **Superadmin**, **Admin**, dan **Users** serta **13 izin granular** yang dikelompokkan dalam 4 kategori (*Project & Tim*, *Database & Cabang*, *Data/Skema/Kueri*, *Keamanan & Portabilitas*).
- **Kontrol Akses di Sisi Server**: Seluruh endpoint Control Plane (`/api/projects`, `/api/projects/[projectId]/members`, `/api/vaults/*`) menegakkan verifikasi izin granular, pencegahan eskalasi peran (Admin tidak dapat mengubah Superadmin atau mempertahankan `project.delete`), non-enumerasi `404` setelah akses dicabut, serta aktivasi otomatis kolaborator melalui email Akun VZ tanpa mewajibkan pembuatan `nurdb_uuid` pribadi terlebih dahulu.
- **Antarmuka IAM & Akses Tim**: Tab `IAM & Akses Tim` pada setiap Project lengkap dengan pencarian principal, filter peran, tabel izin aktif, dan modal *Grant / Edit Access* dengan preset peran + checkbox izin granular.

### Security & Cost Guards — Durable Objects Compute Duration & WebSocket Hibernation
- **WebSocket Hibernation API Lengkap (`NurVaultDO`)**:
  - Mengaktifkan `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))` pada konstruktor sehingga keepalive heartbeat dibalas langsung di edge Cloudflare **tanpa membangunkan Durable Object (0 ms compute duration)**.
  - Menambahkan handler lifecycle hibernasi `webSocketMessage`, `webSocketClose`, dan `webSocketError` dengan batas ukuran frame masuk (`4 KB`, menutup socket pelanggar dengan kode `1009`) serta disiplin *server-push only* untuk mencegah wake-spam.
  - Memperbaiki router Data Plane (`engine/src/index.ts`) agar respons `101 Switching Protocols` diteruskan langsung (`return doRes`) tanpa dibungkus ulang oleh `new Response(...)`.
- **Batas Koneksi & Anti-Ghost-Socket**:
  - Upgrade WebSocket hanya diizinkan **setelah** vault terverifikasi eksis dan belum kedaluwarsa (`404` / `410` menolak sebelum upgrade).
  - Menerapkan batas maksimum koneksi WebSocket simultan per vault (`64` default, dapat dikonfigurasi via `NURDB_MAX_WS_CONNECTIONS`, maks. `500`), mengembalikan `429 WS_LIMIT_EXCEEDED` bila terlampaui.
  - Pembersihan vault (`DELETE /internal/purge` & TTL `alarm()`) otomatis menutup seluruh socket hibernasi aktif dengan kode `1001`.
- **Optimasi Compute & Row-Write pada Query `SELECT`**:
  - Query baca (`SELECT`) kini hanya memperbarui 1 baris `_nur_meta` (`updateMetaOnly`) dan **tidak lagi menulis ulang** `_nur_rows` / `_nur_tables`, memangkas drastis durasi compute DO dan tagihan SQLite row writes.

---

## [2.0.0] — 2026-12-12

### Added — Identitas 3-Tingkat & Siklus Hidup Layanan NurDB
- **Skema Endpoint 3-Tingkat**: `<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech` dengan aktivasi eksplisit 1-klik (`nurdb_uuid` publik 8+ karakter), pemisahan non-destruktif **Hold/Suspend (HTTP 423)**, dan penghapusan layanan NurDB terpisah dari akun utama VZ dengan **Tombstone permanen (HTTP 410)**.
- **Standarisasi Keamanan & Ekosistem Cloudflare (`vzaccounts` / `vzdashboard`)**:
  - Menonaktifkan total mode demo/mock di lingkungan produksi (`NODE_ENV=production` fail-closed).
  - Verifikasi OIDC PKCE S256 + tanda tangan ES256 JWKS melalui Cloudflare **Service Binding `VZACCOUNTS`** (bebas Error 1042) dengan sesi terenkripsi AES-256-GCM (`SameSite=Lax` di produksi).
  - Integrasi read-only `GET /internal/v1/user-summary` untuk `myaccount.vz.gay` serta dukungan `INTERNAL_RPC_SECRET` & `SESSION_SECRET`.
  - Penambahan alias path REST Data Plane `/v1/[vaultId]/query` dan `/query` di samping `/api/v1/[vaultId]/query`.

---

## [1.0.0] — 2026-12-11

### Added — Rilis Awal NurDB Studio & Data Plane
- Konsol web NurDB (`nurdb.vz.gay`) dengan 9 fitur Studio: **Ringkasan**, **Grids**, **Synapse** (peta relasi), **Lenses** (SQL + JSON extract + dialek kustom), **Portals**, **Canvas**, **Flows** (webhook HTTPS tervalidasi anti-SSRF), **Cabang CoW**, **Kunci API** (`nur_sec_` / `nur_pub_` HMAC-SHA256), dan kontainer portabel **`.nur`** terverifikasi SHA-256.
