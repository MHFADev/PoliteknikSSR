# Migrasi PKL: Supabase → Neon Postgres

Salinan kerja `pkl-neon` (dari `pkl-fix`). Source live tidak diubah,
belum deploy/push. Neon hanya Postgres: auth, storage, realtime
diganti implementasi sendiri di aplikasi.

## Arsitektur

| Bagian | Lama (Supabase) | Baru |
|---|---|---|
| Database | Postgres + PostgREST + RLS | Neon Postgres via `pg` 8.22.0 (pin exact), pooled endpoint, pool max 5 |
| Query | `supabase.from(...)` dari server & browser | Repository `lib/repositories/postgresql/*` + query builder server-only `lib/db/table.ts` (whitelist tabel/kolom, nilai selalu parameter). Browser tidak pernah query DB |
| Auth | Supabase Auth (email/Google OAuth redirect) | Skema kanonis bersama: `users` (email+`password_hash` bcryptjs 3.0.3 cost 12) + `profiles` PKL (`profiles.id` FK `users(id)`), penulisan transaksional `lib/auth/accounts.ts`; sesi cookie httpOnly `pkl_session` di tabel `sessions` bersama bertanda `app='pkl'` (DB simpan SHA-256 token, 30 hari), claims HMAC `pkl_claims` untuk routing middleware edge |
| Google | GIS → `signInWithIdToken` Supabase | GIS → server action, verifikasi ID token RS256 JWKS + aud/iss/exp/nonce (`lib/auth/google.ts`), relink by `oauth_accounts.provider_subject` → email `users` → akun baru siswa belum approved + `profile_completed=false` (user bersama tanpa profil PKL: profil dibuat, identitas tidak digandakan) |
| Reset password | Supabase email | Token sekali pakai 1 jam (hash di DB), kirim via `MAIL_WEBHOOK_URL`; halaman `/reset-password` |
| Gerbang | approved + complete-profile + role guard | Sama: middleware (claims) + layout/guard server membaca `profiles` (siswa/pembimbing/admin/owner/root) |
| Storage foto | Supabase Storage + GitHub repo | Adapter `lib/storage`: **GitHub repo existing dipertahankan** (default bila `GITHUB_*` terisi), lokal signed URL, S3-compatible SigV4 |
| Realtime kalender/dokumen | postgres_changes | Polling 20 detik saat tab terlihat (`lib/use-polling.ts`) |
| Laporan | Discord webhook | Tetap (`DISCORD_REPORT_WEBHOOK`) |

### Storage GitHub (dipertahankan persis)

- Repo ditentukan env `GITHUB_OWNER`/`GITHUB_REPO` + `GITHUB_TOKEN`.
  Nilai persisnya **tidak ada di kode** (hanya env deployment lama);
  salin nilai yang sama dari env produksi lama. README repo hanya
  membuktikan aset logo di `MHFADev/asset`, bukan repo upload.
- Path: `uploads/<bucket>/<userId>/<timestamp>-<nama>.jpg`
  (bucket: `avatars`, `leave-proofs`, `logbook_photos`,
  `student-documents`), branch `main`.
- URL: `https://raw.githubusercontent.com/<owner>/<repo>/main/<path>`.
  Metadata lama (`avatar_url`, `proof_url`, `photo_url`, `file_url`)
  tetap menunjuk file yang sama; tidak perlu migrasi file.
- Upload tetap lewat `POST /api/upload` ter-guard sesi+role+bucket+
  tipe+ukuran, dan dokumen sertifikat lewat action admin.
- Alternatif: `STORAGE_PROVIDER=local` (signed URL `/api/files/...`)
  atau `s3` (`S3_ENDPOINT/S3_BUCKET/S3_ACCESS_KEY_ID/
  S3_SECRET_ACCESS_KEY/S3_REGION/S3_PUBLIC_BASE_URL`).

## Skema

`db/neon-schema.sql` — subset kanonis, jalankan sekali di Neon.
Nama/kolom auth cocok dengan `neon-migration/schema-neon.sql` dengan
persis induk: `users` (tanpa full_name/google_sub), `sessions`
(`app` NOT NULL check pkl/inventaris tanpa default; insert eksplisit
`app='pkl'`, logout/revoke = `revoked_at` bukan delete),
`oauth_accounts`, `password_reset_tokens`, `login_attempts`
(lockout `users.failed_login_count/locked_until`). `profiles`
hanya profil PKL (`id` FK `users(id)`, role/approved +
ekstensi PKL `metadata`/`profile_completed`) — tidak ada
email/password/subject OAuth di profiles. Semua tabel domain lama
+ kolom jadwal GPS (`checkout_time/work_days/max_gps_accuracy_m`),
`notifications`, `mentor_settings`. Tanpa RLS/storage schema:
otorisasi di guard server, DB hanya diakses server.
Hapus akun admin = hapus baris `users` (cascade profiles/sessions/
oauth/reset; `login_attempts.user_id` jadi NULL) — itu penghapusan
identitas bersama, bukan hanya profil PKL.

Migrasi data lama (belum dijalankan, butuh akses live):
1. Export tabel domain dari Supabase (profiles + relasi) ke CSV/SQL.
2. `users.email` dari `auth.users` lama (UUID dipertahankan, jadi
   `profiles.id` dan semua FK domain tidak berubah); password lama
   Supabase tidak dipindah (`password_hash` NULL +
   `must_reset_password=true`), user reset password / login Google
   relink by `oauth_accounts.provider_subject`/email.
3. `user_metadata.settings/blocked` → `profiles.metadata`;
   `profile_completed=true` untuk akun lama yang sudah lengkap.
4. URL file GitHub tidak berubah.

## Mode jalan

- **Neon**: isi `DATABASE_URL` (pooled, `sslmode=require`),
  `SESSION_SECRET`, `QR_SIGNING_SECRET`, env GitHub/Google/Discord.
- **Demo**: `PKL_DEMO_MODE=1` tanpa `DATABASE_URL` — data contoh
  in-memory, akun `siswa@demo.local`/`pembimbing@demo.local`/
  `admin@demo.local`/`owner@demo.local`/`root@demo.local`/
  `pending@demo.local`, password `demo1234`. Hilang saat restart.
- **Setup**: tanpa keduanya — halaman publik/login tampil pesan
  setup jelas, tidak crash, tidak ada data palsu.

Bootstrap owner pertama:
`node scripts/create-user.mjs "Nama" email@contoh.com password owner`
(dengan `DATABASE_URL` terisi).

## Verifikasi

- `npx tsc --noEmit`
- `npm test` (guard, attendance rules, layer Neon: builder demo,
  auth/reset, Google JWKS, storage lokal, GitHub mock upload)
- `PKL_DEMO_MODE=1 npx next build` + harness HTTP login/dashboard.

## Batas jujur

- Belum diuji ke Neon asli (connection URI tidak tersedia) dan belum
  migrasi data live.
- Email reset butuh `MAIL_WEBHOOK_URL`; tanpa itu admin reset manual.
- Storage lokal tidak persisten di serverless; pakai GitHub/S3.
- Realtime diganti polling 20 detik (bukan instan).
- Signed URL file lokal berumur maks 7 hari untuk URL tersimpan;
  GitHub/S3 publik tidak kedaluwarsa seperti sebelumnya.
