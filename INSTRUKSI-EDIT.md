# INSTRUKSI EDIT — Politeknik SSR Manajemen PKL

Untuk AI editor yang mengedit project ini. Baca file ini dulu sebelum mengubah apa pun.

## Stack tetap (jangan diganti tanpa persetujuan Hilmi)

- Next.js 14.2 (App Router), React 18, Tailwind CSS 3.4, CSS Modules.
- Neon Postgres via `pg` 8.22.0 (pin exact) + auth sendiri
  (bcryptjs 3.0.3, sesi cookie httpOnly). BUKAN Supabase lagi:
  jangan import `@supabase/*`, jangan query DB dari browser.
  Baca `docs/MIGRASI-NEON.md` sebelum menyentuh data/auth/storage.
- Storage foto/dokumen: jalur GitHub repo existing dipertahankan
  (env `GITHUB_OWNER/GITHUB_REPO/GITHUB_TOKEN`, path
  `uploads/<bucket>/<userId>/...`, URL raw.githubusercontent.com);
  adapter lokal/S3 di `src/lib/storage`. Jangan hilangkan jalur GitHub.
- date-fns v3. Jangan upgrade mayor membabi buta.
- Jangan install library UI besar baru dan jangan migrasi penuh ke shadcn/ui.
  Pola shadcn/Radix dipakai sebagai prinsip (token, focus ring, form), bukan dependency.
- Kalender: komponen custom date-only. Jangan install FullCalendar dan jangan
  membuat week/day time-grid atau drag jam — data event tidak punya jam.

## Aturan produk

- Pengguna utama: siswa PKL, pembimbing, admin. Banyak memakai HP Android kelas bawah.
- Bahasa UI: Indonesia. Pertahankan makna teks yang sudah ada.
- Identitas visual: logo SSR, navy `#1b3c53`, teal, biru, emas. Jangan ganti brand.
- Tugas UI/UX tidak boleh mengubah logika bisnis, auth, atau skema database.
  Bug logika yang ditemukan: catat, jangan diam-diam mengubah perilaku.
- Jangan menghapus fitur. Jangan mencatat/menyentuh password atau secret.
- File `.env*` berisi secret tidak boleh masuk zip/commit. `.env.example` hanya placeholder.

## Sumber kebenaran desain

- Token warna/spacing/radius/shadow/z-index ada di `src/app/globals.css`.
  CSS module halaman harus mengacu token itu, bukan hex baru.
- Warna status konsisten di semua kalender/halaman:
  libur = ungu/violet, event = indigo/biru tua, hadir/masuk = teal, izin = amber,
  sakit = biru langit/sky (event indigo/biru tua), alfa = merah. Status tidak boleh hanya dibedakan warna —
  selalu ada label teks/legend.
- Radius konsisten ±10px, border hairline, shadow hanya elemen melayang.
- Hindari: gradient biru-ungu generik, glass/blur di mana-mana, semua elemen pill,
  shadow lembut di semua kartu, emoji dekorasi, angka statistik karangan.

## Aturan responsive & aksesibilitas (WCAG 2.2 AA)

- Mobile-first. Breakpoint Tailwind: sm 640, md 768, lg 1024, xl 1280.
- Tidak ada scroll horizontal halaman di 360/375/768/1280px.
  Tabel lebar: bungkus `.table-scroll` (scroll-x terkontrol) atau jadi kartu.
- Target sentuh minimal 44×44px (tombol, ikon, sel kalender, item menu).
- Kontras teks minimal 4,5:1. Teks pudar lama `#94a3b8` sudah diganti `#64748b`.
- Font isi minimal 12px; label/helper 12–14px; input 16px di HP (anti zoom otomatis).
- Form: label terhubung `htmlFor`/`id`, helper, error `role="alert"`,
  `aria-invalid`/`aria-describedby`, `autoComplete`/`inputMode` yang benar.
- Modal: bisa scroll, `max-height: calc(100dvh - 32px)`, di HP jadi bottom sheet,
  tombol tutup ≥44px, Escape menutup, scroll body dikunci.
- `focus-visible` harus terlihat. Hormati `prefers-reduced-motion`.
- Pakai `100dvh` dan safe-area inset (`env(safe-area-inset-*)`), bukan `100vh` mentah.
- Empty/loading/error state menjelaskan sebab + aksi berikutnya, bukan teks kosong.
- Override CSS baru untuk halaman lama ditambahkan di akhir file CSS module
  dengan penanda komentar `/* === UIUX rapih 2026-12-23 === */` atau penanda tanggal baru,
  supaya mudah ditelusuri. Jangan menulis ulang file CSS besar tanpa alasan.

## Checklist sebelum menyatakan selesai

1. `npx tsc --noEmit` bersih.
2. `npm run build` hijau (env dummy non-secret boleh untuk verifikasi lokal;
   catat warning apa adanya, jangan klaim beres kalau merah).
3. Screenshot halaman yang diubah di 360px dan 1280px (login/register/kalender
   bisa lokal; dashboard butuh login — nyatakan batasnya kalau tidak teruji).
4. Ukur `scrollWidth` vs `innerWidth` — harus sama (tidak ada overflow horizontal).
5. Cek target sentuh ≥44px dan kontras pasangan warna baru secara hitungan.
6. Pastikan tidak ada secret/password di diff, zip, atau laporan.

## CHANGELOG-EDIT wajib

Setiap edit berikutnya WAJIB menambah entri di `CHANGELOG-EDIT.md`:
tanggal, ringkasan perubahan, file yang diubah, hasil build, dan yang belum teruji.
Zip yang dikembalikan ke Hilmi harus berisi source terbaru + `INSTRUKSI-EDIT.md`
+ `CHANGELOG-EDIT.md`, tanpa `node_modules`, `.next`, dan `.env*` berisi secret.

## Aturan tutorial quest (ala game, jangan dikembalikan ke auto-navigasi)

- Tutorial adalah guided quest manual: langkah menu/tab adalah langkah
  AKSI (`kind: "action"` di `src/lib/tutorial/steps.ts`) — sistem menyuruh
  "Ketuk menu X", user yang mengetuk sendiri, sistem otomatis membaca
  klik target + perubahan pathname + target berikutnya muncul.
- DILARANG: `router.push` untuk memindahkan user, auto-click menu/
  Lainnya/Menu lainnya, tombol Lanjut untuk bypass langkah aksi,
  klik backdrop = skip. Enter/ArrowRight tidak boleh bypass langkah aksi.
- Selama tutorial semua di luar lubang spotlight + kartu terkunci
  (klik, scroll, Tab hanya berputar di target + tombol kartu).
  Escape membuka konfirmasi lewati, bukan skip diam-diam.
- Menu tersembunyi (Lainnya di HP, Menu lainnya di sidebar) adalah
  sub-langkah aksi sendiri. Kalau user sudah di halaman tujuan,
  langkah menu jadi info singkat, jangan paksa ketuk tab yang sama.
- Semua jeda ada di konstanta `TIMING` di `TutorialOverlay.tsx`
  (sukses ±550ms, timeout cari target 6 detik, dll). Ubah di situ,
  jangan sebar `setTimeout` acak.
- Target tidak ketemu setelah timeout wajib menampilkan fallback
  Coba lagi / Lewati langkah — tutorial tidak boleh menggantung.
- Setiap target `data-tour` di steps.ts wajib ada di halaman terkait.
  Owner/root memakai tutorial admin. Kontrak server action
  `checkTutorialNeeded`/`completeTutorial` jangan diubah.
- Bahasa petunjuk: "Ketuk", bukan "Klik".

## Aturan guard admin + menu pengguna (jangan dilepas)

- SEMUA server action di `src/actions/admin.ts` wajib ter-guard
  `requireAdmin()`/`guardTarget()` dari `src/lib/auth/admin-guard.ts`.
  Server action adalah endpoint terbuka: tanpa guard, siswa login
  bisa memanggilnya langsung dan menaikkan role sendiri/menghapus
  user. Role pemanggil dibaca dari sesi server + tabel `profiles`,
  TIDAK PERNAH dari parameter client.
- Aturan murni ada di `src/lib/auth/admin-guard-rules.ts`
  (target owner/root hanya owner/root; beri owner hanya owner/root,
  root hanya root; aksi destruktif ke diri sendiri dilarang).
  Ubah aturan = ubah di sana + uji unitnya.
- Menu aksi pengguna: semua aksi langsung terlihat (jangan
  kembalikan collapse Show more/less), konfirmasi wajib sebelum
  ubah role/blokir/paksa logout/hapus/tolak, feedback toast,
  refresh `router.refresh()` (jangan `window.location.reload`).
- Reset password lewat `auth.admin.updateUserById` service-role,
  password tidak pernah ditampilkan/dicatat di toast/log.

## Aturan icon (coolicons)
- Icon HANYA dari @coolicons/react 5.6.0 (MIT). Jangan tambah
  lucide-react atau set icon lain, jangan campur style acak.
- UI/aksi kecil (tombol, chevron, close, menu, form, status):
  Line Regular dari "@coolicons/react", stroke bawaan 2.
- Navigasi + stat/fitur: Duotone Round dari
  "@coolicons/react/duotone/round", alias lokal berakhiran Duo.
- Import per icon langsung dari paket (tree-shaking). Jangan buat
  barrel/adapter yang mengimpor semua icon (bundle membengkak
  ±10 kB per halaman, sudah terbukti).
- Ukuran token h-4 (16) / h-5 (20) / h-6 (24); jangan icon 12px.
  Dekoratif aria-hidden bawaan paket; tombol icon-only wajib
  aria-label; target sentuh >= 44px.
- Mapping nama lama -> coolicons ada di src/components/ui/Icon.tsx.
  Icon baru: cari nama semantik yang benar di katalog coolicons,
  tambah mapping di file itu bila namanya berbeda.

## Login Google (GIS, jangan dikembalikan)
- Jalur utama login Google = Google Identity Services di
  src/components/auth/GoogleSignInButton.tsx + signInWithIdToken,
  supaya layar Google tampil atas domain aplikasi, bukan
  <ref>.supabase.co. JANGAN jadikan signInWithOAuth jalur utama lagi;
  itu hanya fallback bila NEXT_PUBLIC_GOOGLE_CLIENT_ID kosong atau
  script GIS gagal dimuat.
- Nonce wajib pola Supabase: hash SHA-256 hex ke Google, raw ke
  signInWithIdToken, pasangan baru tiap percobaan.
- Client ID dari env NEXT_PUBLIC_GOOGLE_CLIENT_ID (publik, bukan
  secret). Client secret tidak pernah ke client/chat.
- Setelah sesi terbentuk, tujuan ditentukan root page +
  complete-profile + waiting-approval existing. Komponen login
  tidak boleh menyentuh role/approved.

## Aturan keamanan server action (jangan dilepas, 2026-12-23)

- Server action = endpoint terbuka. SETIAP action mutasi/data sensitif
  wajib `requireCaller(roles)` dari `src/lib/auth/guard.ts` (login +
  approved + role dari tabel `profiles`). Role/approved TIDAK PERNAH
  dari `user_metadata` atau parameter client.
- Registrasi publik hanya melahirkan siswa/pembimbing, approved=false.
  Trigger `handle_new_user` memaksa siswa/false; jalur resmi
  (register, admin tambah user, complete-profile sekali) meng-update
  `profiles` eksplisit sesudahnya. Jangan percaya metadata lagi.
- Middleware + layout dashboard membaca role/approved dari `profiles`.
  Belum approved = `/waiting-approval`, bukan dashboard.
- complete-profile sekali saja; sesudah approved/lengkap role terkunci.
- Review izin/nilai/sertifikat: pembimbing hanya siswa bimbingannya
  (`canReviewStudent`), admin/owner/root semua.
- Token QR tidak pernah dikirim ke siswa sebagai data. Presensi: jam
  server WIB, GPS WAJIB dalam radius untuk semua siswa (lihat aturan
  GPS + jadwal di bawah).
- API route wajib auth+role; download hanya dokumen terdaftar milik
  pemanggil/admin, bukan proxy URL bebas. Upload bucket+tipe allowlist.
- Pengecualian publik yang disengaja: `getClasses` + `getStudyPrograms`
  register (hanya id/nama), `register`, `signInWithGoogle` (role
  di-whitelist). Selain itu tanpa guard = bug keamanan.
- Uji aturan: `node scripts/test-guard-rules.mjs` harus hijau.

## Skeleton + performa (2026-12-23, jangan dikembalikan)
- Loading halaman = skeleton meniru layout via loading.tsx per segmen
  (17 segmen) + komponen di src/components/ui/Skeleton.tsx
  (SkeletonPage aria-busy, shimmer mati di prefers-reduced-motion).
  Jangan ganti kembali ke spinner di tengah layar untuk tunggu data.
- Library berat WAJIB lazy: exceljs, pdf-lib, html5-qrcode, recharts,
  browser-image-compression, qrcode hanya di-import saat aksi dibuka.
  Jangan import statis di halaman (First Load meledak lagi).
- Query: kolom eksplisit, bukan select("*") di jalur panas. Data statis
  bersama (kelas/jurusan/lokasi/app_settings) via unstable_cache + tag
  di src/lib/repositories/cache-tags.ts; mutasi admin wajib
  revalidateTag. Data per-user/sensitif TIDAK boleh di-cache lintas
  request. Guard dedupe per-request di src/lib/auth/guard.ts jangan
  dilepas.

## Aturan fitur Lapor Discord (jangan dilepas)
- Embed Discord hanya boleh avatar URL http(s); data URI/relatif
  membuat Discord menolak 400. Pakai src/lib/report.ts, jangan
  bangun payload webhook ad-hoc di action.
- URL webhook = secret: hanya env DISCORD_REPORT_WEBHOOK server,
  tidak pernah dilog/ditampilkan/dikirim ke client. Error user harus
  spesifik tanpa membocorkan konfigurasi.
- Guard login+approved tetap; rate limit per user tetap.
- Format embed: judul+ikon+warna per kategori konsisten dialog
  (Bug 🐞 merah, Saran 💡 amber, Masalah Akun ⚠️ oranye, Lainnya
  💬 abu), isi laporan blockquote di description, field inline
  Kategori/Role/Pelapor, footer + timestamp ISO Discord, username
  webhook "Laporan PKL" + ikon situs. Batas Discord dipatuhi
  (judul 256, field 1024, total 6000), potong rapi berpenanda.

## Aturan fitur Lapor (2026-12-23)
- Embed Discord satu kolom, JANGAN field inline (bertumpuk jelek di HP sempit).
- Lampiran screenshot opsional maks 5MB PNG/JPG/WebP/GIF, validasi client+server, nama file buatan server, tidak disimpan, multipart ke webhook + attachment://. bodySizeLimit server action 6mb jangan diturunkan.

## Aturan GPS + jadwal presensi (2026-12-23, jangan dilonggarkan)
- Aturan murni di src/lib/attendance-rules.ts (evaluateGeofence,
  evaluateSchedule, safeInternalPath, extractQrToken), uji
  `node scripts/test-attendance-rules.mjs` harus hijau.
- GPS wajib semua siswa: tanpa titik lokasi terdaftar presensi
  DITOLAK (bukan izin bebas), di luar radius ditolak dengan pesan
  jarak vs radius, akurasi > ambang (default ±100 m, setting admin)
  diminta ulang. Server yang menghitung haversine; client hanya
  menampilkan status hidup (useGpsCheck + GpsStatusCard).
- QR presensi berisi URL <origin>/absen?t=TOKEN (scan kamera HP
  membuka browser), token HMAC umur sesi. /absen terproteksi
  middleware; belum login -> /login?redirectedFrom=/absen?t=... dan
  sesudah login email/Google kembali ke tujuan. Redirect hanya path
  internal via safeInternalPath (open-redirect dilarang).
- Jadwal global admin/owner/root di app_settings (entry_time,
  late_time, checkout_time, work_days, max_gps_accuracy_m) adalah
  otoritas; mentor settings tidak menimpa. Scan dibuka 2 jam sebelum
  jam masuk, >= batas terlambat = telat, > batas scan ditolak,
  hari non-aktif ditolak. Semua jam server WIB.
- Kolom checkout_time/work_days/max_gps_accuracy_m + bukti GPS
  attendance_records (latitude/longitude/gps_accuracy_m/distance_m/
  location_id/location_name) dari migrasi pkl-4. Kode wajib tetap
  jalan sebelum SQL: default jadwal + insert tanpa kolom bukti.

## Aturan peta setting lokasi (2026-12-23)
- Jalur utama admin: cari nama tempat (Nominatim OSM, debounce
  >=650ms, min 3 huruf, accept-language=id) -> klik hasil -> pin
  digeser cursor/sentuhan atau klik peta. Lat/lng hanya info kecil
  + mode manual terlipat, BUKAN jalur utama.
- Leaflet 1.9.4 pin exact + react-leaflet, dynamic import ssr:false
  (MapPickerInner), tile OpenStreetMap + atribusi wajib tampil,
  scrollWheelZoom mati (zoom pakai tombol/pinch), lingkaran radius
  ikut pin+slider, lingkaran akurasi putus-putus saat Pakai Lokasi Saya.
- Reverse geocode ringan debounce sesudah pin pindah hanya saran nama;
  hasil cari mengisi Nama Lokasi. Jangan spam Nominatim (rate limit).

## Aturan satu setting satu rumah (2026-12-23, anti-duplikat)
- Titik lokasi + radius per titik + jadwal masuk/terlambat/pulang +
  hari aktif + durasi QR + ambang akurasi GPS: HANYA di halaman
  Lokasi GPS (admin/owner/root), sumber kebenaran app_settings +
  allowed_locations. DILARANG form duplikat di Pengaturan, panel QR,
  atau halaman lain — cukup tautan satu baris ke Lokasi GPS.
- Jadwal per pembimbing (mentor_settings) DIHAPUS: jadwal global
  otoritas tunggal, pembimbing tidak punya jadwal sendiri.
- Kunci metadata qrExpiryHours/defaultLocationRadius/pklStartDate/
  pklEndDate mati, jangan hidupkan. Periode PKL per siswa di
  profiles.periode + form sertifikat, bukan setting global.
- Embed Lapor: pesan pelapor paling atas, heading "## 📝 Pesan
  Laporan" + teks normal kontras penuh (bukan blockquote), content
  webhook memuat ringkasan pesan, meta/pelapor di bawah pesan.

## Aturan kalender presensi berwarna (2026-12-23)
- Warna + aturan status HANYA dari src/lib/attendance-status.ts
  (masuk teal, terlambat abu, izin/cuti amber, sakit biru langit/sky, alfa
  merah, libur ungu/violet, event biru). Jangan karang palet status baru
  di halaman; status wajib berlabel teks (sel/legenda/agenda),
  tidak hanya warna.
- Tanggal presensi = WIB (wibDateString/todayWib), jangan potong
  timestamp UTC. Alfa hanya inferensi hari kerja aktif (workDays
  jadwal global) yang sudah lewat sesudah siswa bergabung dan
  bukan libur — weekend/hari non-aktif TIDAK alfa.
- Prioritas hari: record scan (hadir/telat) > leave disetujui
  (izin/sakit/cuti) > libur. Leave pending/ditolak tidak mewarnai.
- Ringkasan presensi staff lewat getCalendarAttendanceSummary:
  admin semua siswa approved, pembimbing hanya bimbingannya,
  keluaran agregat per tanggal saja (tanpa data per siswa).
- Uji: node scripts/test-attendance-status.mjs harus hijau.

## Migrasi Neon sekali pakai (hapus sebelum cutover)
- `POST /api/migrate-neon` + `src/lib/migration/` hanya untuk
  jendela migrasi di Preview branch `neon-migrasi`, terproteksi
  env `MIGRATION_TOKEN` (kosong = 404). Jangan merge ke main.
  Sesudah cutover terverifikasi wajib dihapus bersama env
  `MIGRATION_TOKEN` + `SUPABASE_SERVICE_ROLE_KEY`.
- Smoke test sebelum cutover: `docs/SMOKE-TEST-NEON.md`.
