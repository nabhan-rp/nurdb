export type Language = 'id' | 'en';
export type ThemePreference = 'system' | 'light' | 'dark';

export const COPY = {
  id: {
    brand: 'NurDB',
    nav: {
      features: 'Fitur',
      studio: 'Studio',
      docs: 'Dokumentasi API',
      console: 'Konsol',
      ecosystem: 'vz.gay',
      myAccount: 'MyAccount',
      openConsole: 'Buka Konsol',
      signIn: 'Masuk',
      signOut: 'Keluar',
    },
    theme: {
      system: 'Sistem',
      light: 'Terang',
      dark: 'Gelap',
    },
    hero: {
      eyebrow: 'Native Universal Rapid Databases · nurdb.vz.gay',
      title: 'Basis Data Multi-Model Secepat Cahaya',
      subtitle:
        'Gabungkan tabel relasional terstruktur dan dokumen JSON fleksibel dalam satu kontainer portabel (.nur). Terisolasi penuh per proyek dengan branching instan di bawah 50ms dan kedaluwarsa otomatis TTL.',
      primaryCta: 'Buka Konsol NurDB',
      secondaryCta: 'Dokumentasi REST API',
      stats: [
        { value: '<50ms', label: 'Instant CoW Branching' },
        { value: '10 GB', label: 'Isolasi per Vault .nur' },
        { value: '6 Modul', label: 'NURDB Studio Terpadu' },
        { value: '1 Berkas', label: 'Bundel Data + Skema + Alur' },
      ],
    },
    capabilities: {
      title: 'Dirancang untuk Kecepatan dan Portabilitas',
      subtitle:
        'Setiap proyek mendapatkan ruang penyimpanan terisolasi dengan endpoint HTTPS khusus, kebijakan baca/tulis per tabel, dan format bundel .nur yang siap dipindahkan kapan saja.',
      items: [
        {
          index: '01',
          title: 'Isolasi 3-Tingkat per Akun, Project & Apps',
          desc: 'Setiap aplikasi mendapatkan subdomain unik <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech dan jalur nurdb.vz.gay/v1/<id> yang terisolasi penuh setelah aktivasi layanan.',
          span: 'wide',
        },
        {
          index: '02',
          title: 'Instant Branching (<50ms)',
          desc: 'Gandakan seluruh skema dan data produksi menjadi cabang uji coba secara instan menggunakan Copy-on-Write delta tanpa menyalin ulang ukuran penuh basis data.',
          span: 'normal',
        },
        {
          index: '03',
          title: 'Multi-Model: JSON + Relasional',
          desc: 'Simpan data terstruktur dengan kunci asing sekaligus dokumen JSON bebas skema (Schema-on-Read) dan kueri keduanya secara bersamaan lewat SQL atau REST JSON.',
          span: 'normal',
        },
        {
          index: '04',
          title: 'Auto-Expire TTL Ephemeral Vaults',
          desc: 'Ciptakan micro-database sementara untuk pratinjau cabang, pengujian otomatis, atau sesi singkat yang bersih otomatis tepat saat masa aktif habis.',
          span: 'normal',
        },
        {
          index: '05',
          title: 'Kontainer Portabel (.nur) & Ekspor Terbuka',
          desc: 'Unduh seluruh data, skema relasi, formulir, dan aturan pemicu dalam satu berkas .nur terverifikasi SHA-256, atau ekspor langsung ke CSV, JSON, dan SQL.',
          span: 'wide',
        },
      ],
    },
    studioShowcase: {
      title: 'Enam Modul Terpadu NURDB Studio',
      subtitle:
        'Kelola tabel, hubungan relasi, kueri, formulir input, laporan ringkasan, dan pemicu otomatis langsung dari satu ruang kerja konsol.',
      modules: [
        {
          id: 'grids',
          name: 'Grids',
          role: 'Tabel & Dokumen',
          desc: 'Antarmuka spreadsheet berkerapatan tinggi untuk menyunting baris relasional dan isi dokumen JSON secara langsung dengan pencarian instan.',
        },
        {
          id: 'synapse',
          name: 'Synapse',
          role: 'Relasi Visual',
          desc: 'Peta skema visual interaktif yang menampilkan hubungan 1:N, 1:1, dan N:M antar tabel beserta aturan integritas referensi.',
        },
        {
          id: 'lenses',
          name: 'Lenses',
          role: 'Kueri & Dialek',
          desc: 'Konsol kueri SQL dan ekstraksi jalur JSON berkecepatan tinggi lengkap dengan dukungan kamus token kustom per vault.',
        },
        {
          id: 'portals',
          name: 'Portals',
          role: 'Formulir Data',
          desc: 'Formulir pengisian otomatis berdasarkan struktur kolom tabel untuk memasukkan data baru secara cepat dan tervalidasi.',
        },
        {
          id: 'canvas',
          name: 'Canvas',
          role: 'Laporan & Ringkasan',
          desc: 'Ringkasan agregasi otomatis, distribusi nilai kolom, dan pemantauan ukuran penyimpanan langsung dari data aktif vault.',
        },
        {
          id: 'flows',
          name: 'Flows',
          role: 'Pemicu & Webhook',
          desc: 'Otomasi berbasis peristiwa (ON INSERT, ON UPDATE, ON DELETE, ON TTL EXPIRE) untuk mengirim notifikasi webhook aman ke layanan Anda.',
        },
      ],
    },
    console: {
      title: 'Konsol Vault NurDB',
      subtitle: 'Buat, kelola, cabang, dan pantau seluruh basis data proyek Anda dari satu tempat.',
      createVault: 'Buat Vault Baru',
      searchPlaceholder: 'Cari ID vault, nama proyek, atau cabang...',
      filters: {
        all: 'Semua',
        permanent: 'Permanen',
        branch: 'Cabang',
        ephemeral: 'TTL Sementara',
      },
      emptyTitle: 'Belum ada vault pada filter ini',
      emptyDesc: 'Buat vault baru untuk mulai menyimpan data relasional dan dokumen JSON Anda.',
      signInTitle: 'Masuk ke Konsol NurDB',
      signInDesc:
        'Gunakan Akun VZ Anda untuk mengelola vault basis data, kunci API, cabang proyek, dan kontainer .nur.',
      signInVzBtn: 'Masuk dengan Akun VZ',
      quickWorkspaceBtn: 'Buka Ruang Kerja Cepat',
    },
    footer: {
      rights: 'vz.gay & jajanserver.com di bawah naungan PT Galeri Langkah Bahagia Yuwana (galbay).',
      umbrellaNote: 'NurDB · Layanan basis data multi-model ekosistem vz.gay · nurdb.vz.gay',
      termsLink: 'Syarat & Ketentuan',
      privacyLink: 'Kebijakan Privasi',
      abuseLink: 'Lapor Abuse / DMCA',
      dashboardLink: 'MyAccount',
      supportLink: 'Support',
      portalLink: 'vz.gay',
      sponsorLink: 'jajanserver.com (galbay)',
    },
  },
  en: {
    brand: 'NurDB',
    nav: {
      features: 'Features',
      studio: 'Studio',
      docs: 'API Docs',
      console: 'Console',
      ecosystem: 'vz.gay',
      myAccount: 'MyAccount',
      openConsole: 'Open Console',
      signIn: 'Sign In',
      signOut: 'Sign Out',
    },
    theme: {
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    hero: {
      eyebrow: 'Native Universal Rapid Databases · nurdb.vz.gay',
      title: 'Multi-Model Databases at the Speed of Light',
      subtitle:
        'Unite structured relational tables and flexible JSON documents inside a single portable container (.nur). Isolated per project with sub-50ms instant branching and automatic TTL expiration.',
      primaryCta: 'Open NurDB Console',
      secondaryCta: 'REST API Documentation',
      stats: [
        { value: '<50ms', label: 'Instant CoW Branching' },
        { value: '10 GB', label: 'Isolation per .nur Vault' },
        { value: '6 Modules', label: 'Unified NURDB Studio' },
        { value: '1 Bundle', label: 'Data + Schema + Flows' },
      ],
    },
    capabilities: {
      title: 'Built for Velocity and Portability',
      subtitle:
        'Every project receives an isolated vault with a dedicated HTTPS endpoint, per-table read/write policies, and an open .nur bundle format ready to move anywhere.',
      items: [
        {
          index: '01',
          title: '3-Tier Isolation per Account, Project & App',
          desc: 'Every database receives a dedicated <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech subdomain and nurdb.vz.gay/v1/<id> route with strict separation after service activation.',
          span: 'wide',
        },
        {
          index: '02',
          title: 'Instant Branching (<50ms)',
          desc: 'Fork production schema and rows into isolated staging or preview branches instantly using Copy-on-Write deltas without duplicating storage.',
          span: 'normal',
        },
        {
          index: '03',
          title: 'Multi-Model: JSON + Relational',
          desc: 'Store normalized tables with foreign keys alongside schema-on-read JSON documents and query both seamlessly via SQL or REST JSON.',
          span: 'normal',
        },
        {
          index: '04',
          title: 'Auto-Expire TTL Ephemeral Vaults',
          desc: 'Spin up temporary micro-databases for branch previews, automated tests, or short-lived sessions that purge cleanly on expiration.',
          span: 'normal',
        },
        {
          index: '05',
          title: 'Portable .nur Container & Open Export',
          desc: 'Package all data, relations, forms, and trigger rules into a SHA-256 verified .nur archive, or export tables directly to CSV, JSON, and SQL.',
          span: 'wide',
        },
      ],
    },
    studioShowcase: {
      title: 'Six Integrated NURDB Studio Modules',
      subtitle:
        'Manage tables, visual relations, queries, input forms, summary reports, and event triggers from one unified console workspace.',
      modules: [
        {
          id: 'grids',
          name: 'Grids',
          role: 'Tables & Documents',
          desc: 'High-density spreadsheet interface for inspecting and editing relational rows and JSON payloads with instant search.',
        },
        {
          id: 'synapse',
          name: 'Synapse',
          role: 'Visual Relations',
          desc: 'Interactive visual schema canvas mapping 1:N, 1:1, and N:M table links with referential integrity controls.',
        },
        {
          id: 'lenses',
          name: 'Lenses',
          role: 'Queries & Dialect',
          desc: 'Fast SQL and JSON path query runner featuring optional per-vault custom keyword tokenizer rules.',
        },
        {
          id: 'portals',
          name: 'Portals',
          role: 'Data Forms',
          desc: 'Schema-driven data entry forms generated automatically from table definitions for validated record submission.',
        },
        {
          id: 'canvas',
          name: 'Canvas',
          role: 'Reports & Metrics',
          desc: 'Live aggregate summaries, value distribution bars, and storage breakdowns computed directly from active vault tables.',
        },
        {
          id: 'flows',
          name: 'Flows',
          role: 'Triggers & Webhooks',
          desc: 'Event-driven automation (ON INSERT, ON UPDATE, ON DELETE, ON TTL EXPIRE) dispatching verified HTTPS webhooks.',
        },
      ],
    },
    console: {
      title: 'NurDB Vault Console',
      subtitle: 'Create, inspect, branch, and manage all your project databases in one place.',
      createVault: 'Create New Vault',
      searchPlaceholder: 'Search vault ID, project name, or branch...',
      filters: {
        all: 'All',
        permanent: 'Permanent',
        branch: 'Branches',
        ephemeral: 'Ephemeral TTL',
      },
      emptyTitle: 'No vaults match this filter',
      emptyDesc: 'Create a new vault to start storing relational tables and JSON documents.',
      signInTitle: 'Sign in to NurDB Console',
      signInDesc:
        'Use your VZ Account to manage database vaults, API keys, branches, and portable .nur containers.',
      signInVzBtn: 'Sign in with VZ Account',
      quickWorkspaceBtn: 'Open Quick Workspace',
    },
    footer: {
      rights: 'vz.gay & jajanserver.com operated by PT Galeri Langkah Bahagia Yuwana (galbay).',
      umbrellaNote: 'NurDB · Multi-model database service in the vz.gay ecosystem · nurdb.vz.gay',
      termsLink: 'Terms of Service',
      privacyLink: 'Privacy Policy',
      abuseLink: 'Report Abuse / DMCA',
      dashboardLink: 'MyAccount',
      supportLink: 'Support',
      portalLink: 'vz.gay',
      sponsorLink: 'jajanserver.com (galbay)',
    },
  },
} as const;
