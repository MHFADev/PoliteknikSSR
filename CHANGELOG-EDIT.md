## 2027-01-01 — Manual siswa: pilih pembimbing sebelum absen
- QA sesi 16 membuktikan absensi hanya bisa sesudah siswa memilih
  pembimbing, tapi manual siswa tidak menyebut gerbang itu.
- Bab 1 jadi urutan hari pertama: daftar → disetujui admin → login →
  Profil Saya pilih Pembimbing PKL dulu → foto profil → absensi.
  Bab presensi + bab presensi gagal menegaskan syarat yang sama.
- PDF Manual Book Siswa diperbarui isi yang sama (edisi 1 Jan 2027).

## 2027-01-01 — Toggle pengaturan berfungsi per kunci (QA)
- Temuan QA sesi 17: semua toggle Pengaturan (Notifikasi, Mode
  Ringkas, Pengingat Harian, notifikasi pembimbing/admin) berbagi
  satu kunci kosong karena prop bernama `key` — prop cadangan React
  yang tidak diteruskan ke komponen. Klik satu toggle menyalakan
  semuanya, dan Simpan tidak menyimpan apa pun (reload balik mati).
- Prop diganti nama jadi `settingKey` di definisi dan semua pemakai;
  tiap toggle kini berdiri sendiri dan tersimpan per pengguna.

## 2026-12-31 — Pencarian + saringan Kelola Pengguna (QA)
- Temuan QA sesi 9: Kelola Pengguna tidak punya pencarian/filter,
  admin harus scroll manual — makin berat saat pengguna bertambah.
- Kini ada cari nama/NIS/NIP/kelas/jurusan/asal sekolah + saringan
  role (siswa/pembimbing/admin) dan status (aktif/menunggu/diblokir),
  dengan hitungan "Menampilkan X dari Y pengguna", tombol Reset, dan
  empty-state bila tidak ada yang cocok. Saringan lewat query string
  server-side: awet saat refresh/back, tanpa mengubah hak akses.

## 2026-12-31 — Modal konfirmasi teks tidak kepotong (QA)
- Temuan QA visual sesi 9: modal konfirmasi Kelola Pengguna (Blokir/
  Hapus/Paksa Logout/Ubah Role) mewarisi white-space:nowrap dan rata
  tengah dari sel tabel, pesan kepotong di tepi kanan modal — akar
  sama dengan modal hak akses. ConfirmDialog kini reset rata kiri +
  wrap normal untuk semua pemakai.

## 2026-12-31 — Paksa logout tidak blank, korban balik login cepat
- Akar: BlockedWatcher hanya ada di 3 layout dashboard dan hanya
  polling 15 detik. Korban di /absen, /complete-profile,
  /waiting-approval tidak pernah dicek; tab latar/PWA intervalnya
  dibekukan browser; klik menu menyajikan halaman cache router.
  Hasilnya korban diam di halaman terakhir/blank, tidak balik login.
- Watcher kini dipasang sekali di root layout untuk semua halaman
  terlindungi, polling 5 detik + cek segera saat pindah halaman,
  tab kembali aktif (visibility/focus/pageshow), dan online.
- staleTimes.dynamic=0: klik menu refetch ke server, bukan cache.
- error.tsx global: tidak ada lagi blank putih permanen; sesi
  berakhir langsung ke login, gangguan lain tampil pesan + tombol.

## 2026-12-31 — Batas upload gambar 4MB + tanggal WIB kalender/ekspor (QA)
- /api/upload (foto profil/bukti izin/foto logbook) batasnya 20MB
  padahal payload Vercel maks ~4,5MB: file 5-20MB gagal di platform
  tanpa pesan aplikasi. Kini 4MB dengan pesan jelas (gambar hasil
  kompresi client jauh di bawah itu).
- PgCalendarRepository getAdminStats/getUpcomingEvents dan default
  tanggal halaman Ekspor memakai tanggal UTC; jam 00.00-06.59 WIB
  event hari ini terhitung belum mendatang dan ekspor kurang sehari.
  Kini todayISODate (WIB).

## 2026-12-31 — Modal hak akses teks tidak kepotong (QA)
- Temuan QA visual: modal Hak Akses mewarisi white-space:nowrap dan
  rata tengah dari sel tabel, teks petunjuk/deskripsi kepotong di
  tepi kanan modal. Dialog kini rata kiri + wrap normal.

## 2026-12-31 — Tanggal beranda WIB + validasi dokumen sertifikat (QA)
- Temuan QA kode: beranda admin/pembimbing/siswa memakai tanggal UTC
  untuk statistik "hari ini", tren 7 hari, dan awal bulan; jam
  00.00-06.59 WIB yang tampil data kemarin. todayISODate kini WIB,
  batas query presensi eksplisit +07:00, bucket tren per tanggal WIB.
- Dokumen sertifikat/rekap: isi file kini dicek magic bytes sesuai
  ekstensi (PDF/JPG/PNG/GIF/WEBP), batas 20MB diturunkan ke 4MB
  karena payload server action Vercel maks ~4,5MB (file lebih besar
  sebelumnya gagal tanpa pesan jelas).

## 2026-12-31 — Tanggal sesi QR pakai WIB (QA)
- Temuan QA kode: generateTodaySession memakai tanggal UTC,
  sedangkan getTodaySession dan presensi GPS otomatis memakai
  tanggal WIB. Generate QR jam 00.00-06.59 WIB membuat sesi
  bertanggal kemarin (menimpa sesi kemarin) dan QR hilang
  saat halaman dimuat ulang.
- generateTodaySession kini memakai wibParts (Asia/Jakarta).
- Ekspor presensi/izin: batas rentang kini eksplisit +07:00
  (sebelumnya tanpa zona, bergeser mengikuti zona database).

## 2026-12-31 — Sinkron label tema pengaturan (QA)
- Temuan QA: toggle tema Gelap langsung gelap, tapi keluar tanpa
  Simpan lalu kembali label balik "Terang" padahal UI gelap;
  klik toggle malah mengunci Gelap lagi.
- SettingsForm kini mengambil tema terpasang di perangkat
  (localStorage) saat memuat, label selalu sama dengan tampilan.

## 2026-12-31 — Sidebar admin ringkas berkelompok
- Menu admin/owner dikelompokkan Pantau (Dashboard, Rekap Absensi,
  Kalender, Generate QR), Kelola (Pengguna, Izin, Kegiatan, Upload,
  Kelas, Program Studi), Laporan + Pengaturan dilipat jelas
  ("N menu", bisa dibuka, grup aktif otomatis terbuka).
- Footer sidebar satu baris: profil ringkas + ikon Tentang/Keluar,
  tidak lagi menutupi scroll menu. Indikator gradasi + chevron
  saat menu masih bisa di-scroll. Logo lebih kecil.
- Sheet Lainnya mobile = semua menu di luar bottom nav.

## 2026-12-31 — Scope pembimbing: logbook + izin hanya bimbingan (QA)
- Temuan QA: halaman Penilaian Logbook pembimbing menampilkan
  logbook SEMUA siswa (query tanpa filter), halaman Persetujuan
  Izin mengandalkan komentar RLS lama padahal Neon tanpa RLS.
- Helper getReviewScopeIds di guard: admin/owner/root semua,
  pembimbing hanya student_mentors-nya, role lain kosong.
  Dipakai kedua halaman; aksi nilai/approve sudah ter-scope.

## 2026-12-30 — Kartu GPS ringkas + layout absensi satu kartu
- Saran Hilmi: jangan kebanyakan teks, layout numpuk.
- Kartu GPS: judul status besar, satu baris jarak+akurasi,
  satu baris kecil posisi diperbarui, tombol Perbarui Lokasi.
- Halaman absensi: satu kartu status gabungan (sudah absen +
  lokasi live), scan QR di bawah hanya bila belum absen,
  header dipendekkan jadi "Absensi".

## 2026-12-30 — GPS presensi realtime anti-basi + tile peta OSM
- Bug Hilmi: pulang ke rumah lokasi masih kebaca di SSR. Akar:
  sudah absen GPS tidak dicari lagi, status lama dipertahankan saat
  locating/error, throttle verifikasi membuang update, scan QR
  fallback koordinat lama.
- useGpsCheck: maximumAge 0, state lama dibersihkan tiap mulai,
  fix >30 detik ditolak client+server (timestamp divalidasi),
  inside kedaluwarsa sendiri, antre verifikasi posisi terbaru,
  refresh saat halaman kembali terlihat + fix berkala 15 detik,
  tombol Perbarui Lokasi selalu ada, umur posisi detik berjalan.
- Sudah absen: banner tetap + kartu lokasi live sekarang jujur
  (di rumah = di luar radius). Scan QR wajib fix segar saat scan,
  tanpa fallback lama. Satu watch bersama di halaman absensi.
- Tile peta pengaturan lokasi: CARTO minta API key, diganti
  OpenStreetMap standar tanpa key; satelit Esri tetap.

## 2026-12-30 — Pencarian lokasi GPS Politeknik SSR + peta satelit
- Pencarian "Politeknik SSR" sekarang ketemu: tempat dikenal
  kampus (Jl. Raya Ciangsana No. 1-2, Gunung Putri, Bogor,
  -6.348667, 106.960658) karena Nominatim/OSM kosong untuk nama itu.
- Pencarian umum: Photon + Nominatim paralel, bias Jabodetabek,
  countrycodes=id, dedupe hasil.
- Peta: tile CARTO Voyager lebih bersih, tombol Peta/Satelit
  (Esri World Imagery), zoom roda mouse aktif, pin SVG biru
  inline (ikon unpkg lama kena CSP, pin tidak tampil).
- Panel "Lihat di Google Maps (data terbaru)": embed Google Maps
  tanpa API key + tautan pencarian Google Maps.
- CSP: cartocdn, arcgisonline, photon, frame google.com.

## 2026-12-30 — Broadcast lampiran + PWA service worker
- Kirim Broadcast bisa lampiran gambar/PDF surat resmi maks 4 MB
  (validasi tipe+magic bytes server, jalur upload GitHub existing),
  tampil di Pengumuman siswa + menu Pengumuman pembimbing baru,
  bisa buka/unduh. Kolom attachment_* announcements idempotent.
- Service worker ringan /sw.js: cache aset statis saja, halaman/API
  selalu network. Manifest PWA tetap.
- Pesan GPS titik lokasi belum diatur diperjelas: scan QR dari
  admin/pembimbing pakai HP sendiri, admin atur menu Lokasi GPS.

## 2026-12-30 — Panel kiri login Sistem Informasi PKL
- Judul panel kiri login: "Sistem Informasi Absensi PKL" menjadi
  "Sistem Informasi PKL" (tulisan Absensi dihapus).
- Deskripsi mencakup upload tugas & jurnal; chip fitur: Presensi
  QR + GPS, Upload Tugas & Jurnal, Laporan Real-time.
- Logo kartu lebih ringkas, overlay bawah lebih gelap, teks kontras.

## 2026-12-30 — Sidebar fixed + avatar GitHub realtime
- Sidebar desktop sticky top-0 full height 100dvh: diam saat
  halaman di-scroll, menu tengah scroll sendiri, profil +
  Keluar + Tentang Aplikasi nempel bawah. Mobile tidak berubah.
- Tentang Aplikasi: foto developer realtime dari
  github.com/ZED-09.png + github.com/MHFADev.png (?size=104),
  fallback inisial bila gagal muat, CSP img-src + github.com.

## 2026-12-30 — Revisi Mas Ferdy: judul login + menu upload siswa
- Judul login: KEGIATAN PKL DI POLITEKNIK SSR DAN SSR BIZTECH.
- Menu siswa baru: Upload Tugas, Upload Kegiatan, Upload Jurnal
  Harian. PDF/foto/video maks 4 MB per file (batas payload Vercel
  4,5 MB), validasi tipe+ukuran+magic bytes server+client, foto
  dikompres jalur upload existing, siswa lihat+hapus upload sendiri.
- Pembimbing lihat upload bimbingannya, admin/owner/root semua
  (menu Upload Siswa). Tabel student_uploads dibuat idempotent
  otomatis; SQL di db/student-uploads.sql.

## 2026-12-30 — Absensi GPS otomatis tanpa scan QR
- Siswa buka dashboard/absensi di titik GPS: izin lokasi, di dalam
  radius + jam aktif = presensi tercatat otomatis (Masuk/Terlambat).
- Server validasi radius/akurasi/jadwal WIB, dedupe satu presensi
  per hari, tidak menimpa presensi existing, staff tidak terabsen.
- Kartu status GPS + Sudah absen jam sekian; scan QR tetap cadangan.
- Manual book siswa diperbarui.

## 2026-12-30 — Region fungsi sin1 (dekat Neon ap-southeast-1, sebelumnya cle1)
- vercel.json regions sin1; /api/me tidak query profiles dua kali untuk claims.

## 2026-12-30 — Modal Tentang Aplikasi diperbagus

- Header berikon + subjudul Politeknik SSR, tombol tutup X
  44px berbingkai, Escape menutup modal.
- Deskripsi rata kiri lebih enak dibaca, badge Web Absensi
  PKL bentuk pill, aksen atas biru brand #2563eb.
- Ringkasan fitur nyata: presensi QR + GPS, kalender foto
  hadir, logbook harian, izin & sakit, ekspor data, hak
  akses per peran.
- Kartu developer (ZED-09, MHFADev) jadi tautan GitHub utuh
  dengan avatar asli, panah keluar, target sentuh besar.
- Kredit anak magang SMK PERSADA HUSADA INDONESIA +
  pembimbing + Politeknik SSR tetap, berikon topi wisuda.

## 2026-12-30 — Performa dashboard (temuan QA dora)
- getSessionUser di-cache per request (layout+page+guard satu query sesi).
- Layout siswa/admin/pembimbing: satu query profil via getCallerProfile (avatar_url+created_at ditambah), query profiles terpisah dihapus.
- Dashboard siswa: profil dari getCallerProfile, settings presensi masuk Promise.all (tidak await di JSX).
- Pool pg max 5 -> 10 agar 9 query paralel dashboard tidak antre dua ronde.

# CHANGELOG-EDIT

## 2026-12-30 — Tombol mata lihat/sembunyikan password

- Semua field password kini punya tombol mata 44px
  (aria-label Indonesia, default tersembunyi): login dan
  register (sudah ada, register dinaikkan 40→44px), profil
  Informasi Akun/Ubah Password (password saat ini, baru,
  konfirmasi), Tambah Siswa, dan reset password.
  Komponen bersama PasswordVisibilityToggle di
  src/components/ui/PasswordEye.tsx.
- Reset password minLength diselaraskan 8 karakter.

## 2026-12-30 — Copy daftar konsisten + login/register tanpa JS

- Copy login/register tidak lagi kontradiktif: siswa dan
  pembimbing bisa mendaftar sendiri, akun aktif setelah
  disetujui admin; admin juga bisa membuatkan akun siswa
  (Tambah Siswa). Kalimat lama "akun dibuat oleh admin"
  dihapus.
- Kartu form login/register animasi masuknya pindah ke CSS
  (authCardIn, hormat prefers-reduced-motion), bukan
  framer-motion initial opacity 0 yang membuat halaman
  putih permanen tanpa JavaScript.
- Login tidak lagi useSearchParams+Suspense (yang membuat
  form hanya render di client / kosong tanpa JS); query
  redirectedFrom/reason/blocked dibaca di effect, form
  ter-render di server.

## 2026-12-30 — Fix catatan verifikasi QA dora ve

- Pemberitahuan register gagal memuat opsi kini menyebut
  "kelas/jurusan", bukan salah satu saja.
- Manifest ikon sizes "any" (tidak mengklaim 192x192 sebelum
  favicon baru tayang; jujur untuk file lama maupun baru).
- Gmail bertitik/plus kini benar-benar diterima register
  (blok penolakan titik/plus eksplisit di validator dihapus;
  fix regex sebelumnya belum cukup).
- Link "Syarat & Ketentuan" (register) dan "Kembali ke
  pendaftaran" (syarat) target sentuh min 44px. Link publik
  lain (login/register footer, lupa kata sandi, 404) sudah 44px.

## 2026-12-30 — QA senior: fix crash register + polish publik (belum deploy)

- Register tidak crash lagi bila Server Action kelas/jurusan gagal:
  guard Array + catch + pemberitahuan "gagal dimuat" di form.
- Root tamu bersih redirect /login polos; cookie basi tetap
  /api/auth/session-ended (anti-loop).
- Judul tab login "Masuk — PKL Politeknik SSR", register
  "Daftar Akun — PKL Politeknik SSR"; halaman 404 Bahasa Indonesia.
- robots.txt, sitemap.xml, manifest.webmanifest ditambahkan
  (dashboard/api di-disallow di robots).
- Lupa kata sandi jadi <button> (bukan <a href="#">); target sentuh
  link footer/syarat/lupa sandi min 44px; checkbox syarat + radio
  role required HTML.
- Logo login rasio diperbaiki 210x81 (sebelumnya gepeng 210x66);
  hero/1.jpg PNG 1,86 MB dikompres jadi JPEG asli 181 KB;
  favicon.png 56 KB -> 11,5 KB (192px). Tampilan tidak berubah,
  palet biru bawaan tidak diubah.

## 2026-12-29 — Instansi dihapus dari database juga

- Semua referensi kode ke `profiles.instansi` dibuang (register,
  profil, complete-profile, admin, sertifikat/rekap, export, demo,
  types, repository, migrasi); yang tampil hanya asal sekolah
  (`school_name`). Label mentor "Instansi" menjadi "Asal Sekolah".
- SQL `db/drop-instansi.sql` idempotent: drop column
  `profiles.instansi`, dijalankan parent via Neon console sesudah
  kode ini ter-deploy. Palet biru bawaan tidak diubah.

## 2026-12-29 — Bidang Instansi dihapus, diganti Nama Sekolah Asal

- Formulir pendaftaran siswa, complete-profile, dan profil: bidang
  Instansi/Tempat PKL dihapus (daftar PKL di tempat ini, tidak perlu
  isi nama instansi lagi); tinggal Nama Sekolah Asal di posisi itu,
  wajib untuk siswa (validasi client + server register).
- Kolom DB `profiles.instansi` TIDAK dihapus; data lama utuh,
  complete-profile tidak menimpa instansi lama bila tidak dikirim.
  Admin Kelola Pengguna tidak lagi menampilkan instansi sebagai
  jurusan; Tambah Siswa tidak lagi mengisi instansi dengan jurusan.
- Palet biru bawaan tidak diubah. tsc bersih, build hijau,
  screenshot register 375/1280 overflow 0, bidang instansi nol.

## 2026-12-24 — Fix impor migrasi: seed bentrok natural-key

- Impor gagal 500 duplicate key `classes_nama_key`: seed skema
  (classes/study_programs/inv_units/inv_locations/inv_categories) id
  acak, data Supabase nama/kode/code sama id beda, upsert per-PK
  meledak di unique non-PK. Endpoint migrasi kini dalam transaksi
  yang sama: rename seed bentrok ke nilai sementara, upsert baris
  sumber id asli, remap FK seed->sumber, hapus seed. Seed tak bentrok
  dibiarkan; idempotent. Sama persis di neon-migration/scripts.
- Verifikasi: unit matcher endpoint 9/9, tsc bersih; PGlite seed+impor
  5 master + FK remap + impor ulang di neon-migration 32/32.

## 2026-12-24 — Stub sisa Supabase branch neon-migrasi

- Build Preview gagal Module not found paket Supabase lama dari file
  yatim warisan main (push-files tidak bisa menghapus file repo):
  `src/app/api/auth/callback/route.ts` (kini stub redirect /login),
  `src/lib/supabase/*`, `src/lib/repositories/supabase/*`, dan
  `src/lib/repositories/github/GitHubStorageProvider.ts` dikosongkan
  jadi stub `export {}`. Grep import Supabase di src/scripts nol;
  endpoint migrasi tetap REST fetch langsung.
- Verifikasi: build produksi lokal env dummy DATABASE_URL +
  SESSION_SECRET (bukan mode demo) hijau, tsc bersih, npm test hijau.

## 2026-12-24 — Migrasi Neon (salinan pkl-neon, belum deploy)

- Data layer: Neon Postgres via pg 8.22.0 pin exact (pooled, pool
  max 5), repository postgresql + query builder server-only
  whitelist; skema `db/neon-schema.sql`. Supabase dihapus total.
- Auth sendiri: bcryptjs 3.0.3, sesi cookie httpOnly (hash token di
  DB), claims HMAC middleware, Google GIS verifikasi JWKS server +
  relink, reset password token + MAIL_WEBHOOK_URL, gerbang
  approved/complete-profile/role setara lama.
- Storage: adapter GitHub existing (dipertahankan, default bila
  GITHUB_* terisi) + lokal signed URL + S3 SigV4. Realtime kalender/
  dokumen diganti polling 20 detik. Discord report tetap.
- Mode demo PKL_DEMO_MODE=1 (data contoh) + mode setup tanpa
  DATABASE_URL (pesan jelas, tidak crash).
- Verifikasi: tsc bersih, build hijau, unit guard 9 + attendance 13
  + status 7 + layer Neon 11 (termasuk GitHub mock upload), harness
  demo login siswa/admin/pending + upload guard/tipe/bucket +
  anon 401/redirect, harness setup mode.
- Belum teruji: Neon asli (URI tidak tersedia), migrasi data live,
  email reset asli, Google login asli, HP fisik. Detail + batas:
  docs/MIGRASI-NEON.md.

## 2026-12-23 — Kalender presensi berwarna (lokal, belum deploy)

- Sumber kebenaran warna+aturan status baru src/lib/attendance-status.ts
  (masuk teal, terlambat abu, izin amber, sakit oranye, alfa merah,
  libur hijau, event biru) + unit test scripts/test-attendance-status.mjs 7/7.
- Kalender siswa: status record asli dibedakan (telat tidak lagi
  dianggap masuk), tanggal WIB bukan UTC, alfa hanya hari kerja aktif
  lewat sesudah gabung (weekend/libur bukan alfa palsu), legenda
  lengkap + Terlambat, agenda menyebut status presensi, statistik
  hari efektif saja. Hari aktif dari jadwal global workDays.
- Kalender bersama dashboard siswa: aturan sama, hanya leave
  disetujui, legenda status.
- Kalender admin: chip hitungan per status per tanggal + agenda
  ringkasan presensi + legenda. Action getCalendarAttendanceSummary
  ter-guard staff, pembimbing hanya bimbingannya, agregat saja.
- Repository kalender: batas query presensi bulanan WIB (record hari
  terakhir bulan tidak lagi terpotong).
- Verifikasi: tsc bersih, build hijau, guard 9/9, attendance 13/13,
  status 7/7, harness data contoh 20/20 PASS 375/1280 nol overflow,
  screenshot kalender-warna-375/1280, harness dihapus.
- Belum teruji: login asli, data asli DB live, HP fisik.

## 2026-12-23 — Dedupe setting + embed Lapor menonjol (lokal, belum deploy)

- Pengaturan admin: kartu Periode PKL/Presensi QR Expiry/Default
  Radius dihapus (duplikat/mati), diganti tautan satu baris ke
  Lokasi GPS. Panel setting QRGeneratorCard dihapus, diganti tautan.
- Jadwal per pembimbing dihapus total (kartu Jam Presensi,
  actions/mentor-settings.ts, tipe DB); siswa melihat jadwal global
  app_settings. saveAttendanceSettings legacy dihapus.
- profile.ts: kunci metadata duplikat tidak lagi dibaca/disimpan,
  sync QR ke app_settings dari Pengaturan dihapus (nilai existing
  di app_settings tetap sumber kebenaran).
- Tutorial quest disesuaikan (langkah jam pembimbing dihapus).
- Embed Lapor: heading Pesan Laporan + teks normal paling atas,
  ringkasan pesan di content webhook, meta/pelapor di bawah.
- SQL your_files/pkl-5-bersihkan-duplikat.sql: cek hitung, drop
  mentor_settings, bersihkan metadata duplikat, app_settings satu
  baris, drop device_info bila kosong. Deploy kode dulu, baru SQL.
- Verifikasi: tsc bersih, build hijau, guard 9/9, attendance 13/13,
  harness dedupe 8/8 PASS 375/1280 nol scroll horizontal, mock
  payload embed PASS, pratinjau embed 375/1280 overflow 0.
- Belum teruji: login asli, SQL pkl-5 di DB live, Discord asli.

## 2026-12-23 — GPS presensi wajib + QR kamera HP + jadwal admin (lokal, belum deploy)

- Diagnosis GPS "ga bisa": QR berisi token mentah (kamera HP tidak
  membuka web), GPS dilewati bila siswa tanpa pembimbing/lokasi
  kosong, UI bilang tetap bisa scan di luar radius, akurasi diabaikan
  + posisi basi 60 dtk, jadwal hanya batas telat, tanggal UTC.
- Aturan murni baru src/lib/attendance-rules.ts + 13 unit test:
  geofence jarak/radius/akurasai, jadwal WIB, redirect aman, token QR.
- Server: GPS wajib semua siswa, luar radius ditolak berpesan jarak
  vs radius, akurasi buruk diminta ulang, jadwal global admin
  (masuk/terlambat/pulang/hari aktif) jam server WIB, bukti GPS
  tersimpan bila kolom pkl-4 ada (fallback sebelum SQL).
- QR berisi URL /absen?t=TOKEN; /absen terproteksi, belum login
  diarahkan login lalu kembali (email + Google GIS + fallback OAuth).
- Siswa: status GPS hidup jarak/akurasi/dalam-luar, tombol scan/absen
  nonaktif beralasan jelas. Admin Lokasi: picker akurasi ±m + radius
  slider/angka + kartu Jadwal Masuk PKL, toast, copy presensi.
- File: attendance-rules, actions/attendance+location+auth,
  AttendanceRepository, LocationRepository(+Pg), app-settings,
  middleware, login, GoogleSignInButton, callback, app/absen,
  siswa/absensi, QRScanner, QRGeneratorCard, LocationPicker,
  admin/lokasi, components/attendance/*, scripts test, schema.sql.
- SQL: your_files/pkl-4-gps-jadwal-presensi.sql (idempotent).
- Verifikasi: unit 13/13, guard 9/9, tsc bersih, build hijau,
  Playwright harness 12 PASS (inside/outside/denied, jadwal admin,
  redirect /absen->login bawa token, geolocation denied, nol scroll
  horizontal 375/1280), screenshot gps-jadwal-375/1280.
- Belum teruji: GPS + kamera HP fisik, login asli siswa, SQL pkl-4
  di DB live, titik lokasi asli admin.

## 2026-12-23 — Format embed Discord fitur Lapor dirapikan (lokal, belum deploy)

- Embed baru src/lib/report.ts: pengirim "Laporan PKL" + ikon situs,
  judul+ikon+warna per kategori (Bug 🐞 merah, Saran 💡 amber,
  Masalah Akun ⚠️ oranye — warna dialog disamakan, Lainnya 💬 abu),
  author nama pelapor (+avatar http(s) saja), isi laporan blockquote
  di description, field inline Kategori/Role/Pelapor (email code),
  footer Sistem Laporan PKL + timestamp ISO Discord.
- Batas Discord dipatuhi (judul 256, field 1024, description 4096,
  total 6000), pesan kepanjangan dipotong berpenanda, mention tetap
  dinetralkan + allowed_mentions eksplisit, @DEV dari env tetap.
- File: src/lib/report.ts, src/components/ReportDialog.tsx (warna
  Masalah Akun), INSTRUKSI-EDIT.md, CHANGELOG-EDIT.md.
- Verifikasi: assert payload mock 4 kategori + pesan panjang +
  avatar data URI dibuang lulus; pratinjau visual mirip Discord
  dark 375/1280 nol overflow (lapor-embed-preview*.png); tsc bersih,
  build hijau, guard 9/9.
- Belum teruji: tampilan embed asli di Discord sesudah deploy.

## 2026-12-23 — Perbaikan lubang keamanan audit (lokal, belum deploy)

- Approve/reject duplikat tanpa auth di register dihapus; register
  whitelist siswa/pembimbing + approved selalu false.
- Trigger handle_new_user (schema.sql) tidak lagi percaya
  role/approved metadata: selalu siswa + belum disetujui. DB live
  perlu SQL migrasi pkl-3-perbaiki-trigger-role.sql dijalankan Hilmi.
- Middleware + layout dashboard baca role/approved dari profiles;
  belum approved ke waiting-approval; owner/root tidak 404 mobile.
- complete-profile sekali saja, role terkunci sesudah approved/lengkap.
- Guard requireCaller (login+approved+role+scope) di semua server
  action mutasi/data sensitif + API upload/download/locations/cleanup.
- Presensi: token QR tidak ke siswa, jam server, GPS dalam radius.
- Review izin/nilai/sertifikat scope bimbingan; owner/root boleh.
- Verifikasi: tsc bersih, build hijau, 9 unit test guard lulus,
  uji negatif tanpa login (API 401, dashboard redirect, action
  register/pengguna/lokasi/absensi ditolak), login 375/1280 regresi.
- Belum teruji: login asli semua role, QR+GPS HP fisik, trigger DB
  live sebelum SQL migrasi dijalankan. Detail Laporan-Keamanan-PKL.md.

## 2026-12-23 — Rombak UI/UX rapih (Muse, lokal, belum deploy)

- Fondasi token `globals.css`: warna semantik AA, radius/spacing/shadow/z-index,
  safe-area, `100dvh`, focus ring, target sentuh 44px.
- Shell dashboard: konten tidak lagi ketutup header mobile, bottom nav aman safe-area.
- Komponen bersama: Button/Input/Select/Badge/Card/Modal/ConfirmDialog/ImageViewer
  dirapikan (44–56px, label terhubung, Escape, sheet di HP).
- Auth login/register/complete-profile: input 52px font 16px, autocomplete,
  tombol mata 44px berlabel, logo dobel di desktop dihilangkan.
- Kalender (admin, siswa, bersama): toolbar prev/Hari Ini/next, chip berwarna
  per tipe + legend, agenda tanggal terpilih di bawah grid, di HP sempit chip
  jadi titik warna dan detail tampil di agenda. Tanpa FullCalendar, tanpa
  time-grid/drag jam (data date-only).
- Sapuan halaman admin/pembimbing/siswa: tabel scroll-x terkontrol, target
  sentuh ikon 44px, font mikro dinaikkan, warna status digelapkan ke AA,
  empty state menjelaskan aksi berikutnya, label status izin berbahasa Indonesia.
- 76 file berubah. `npx tsc --noEmit` bersih, `npm run build` hijau
  (warning lama `<img>`/exhaustive-deps + Edge Runtime Supabase).
- Screenshot sebelum/sesudah login+register+kalender di 360/375/768/1280:
  tidak ada scroll horizontal (scrollWidth = innerWidth di semua lebar).
- Belum teruji: dashboard dengan login asli (admin/siswa/pembimbing),
  dark mode semua halaman, HP fisik. Detail: `Laporan-UIUX-PKL.md`.
- Tidak ada push/deploy/commit. Deploy manual lewat GitHub web editor.

## 2026-12-23 — Polish font/posisi kalender + tutorial quest ala game

- Kalender bersama/admin/siswa: judul bulan kiri + navigasi kanan
  (di HP navigasi sebaris penuh di bawah judul), angka tanggal tabular
  di tengah sel HP, header hari uppercase berjarak, legend dua kolom
  sejajar di HP, agenda lebih lega. Screenshot kalender 360/768 diperbarui.
- Tutorial dirombak jadi quest manual ala game
  (`TutorialOverlay.tsx` ditulis ulang, `steps.ts` dapat
  `kind`/`actionLabel`/`expectPath`):
  langkah menu = aksi "Ketuk menu X" tanpa router.push/auto-click,
  sistem mendeteksi klik target + pathname + target berikut;
  kunci total di luar spotlight (klik backdrop = petunjuk goyang,
  bukan skip; scroll dikunci; Tab terkurung; Enter tidak bypass aksi;
  Escape = konfirmasi lewati); menu di Lainnya/Menu lainnya jadi
  sub-langkah aksi; jeda konsisten via konstanta TIMING
  (sukses 550ms, expand 400ms, timeout target 6 detik);
  fallback target tidak ketemu (Coba lagi / Lewati langkah);
  kartu quest bottom-sheet di HP di atas bottom nav, di desktop
  di sisi target dengan panah; hormati prefers-reduced-motion.
- Owner/root sekarang jatuh ke tutorial admin (sebelumnya tidak dapat
  tutorial). `data-tour` yang hilang ditambah: `adash-stats`
  (dashboard admin), `admin-presensi-settings` (pengaturan admin).
  Label sidebar "Show all/less" jadi "Menu lainnya/Sembunyikan".
- Uji Playwright harness shell dashboard (sidebar + bottom nav +
  Lainnya, overlay asli, harness dihapus sebelum zip): 21/21 PASS —
  aksi tidak maju sebelum diklik, klik luar terblokir tidak skip,
  Enter tidak bypass, klik target -> Bagus! -> langkah berikut,
  sub-langkah Lainnya HP + Menu lainnya desktop, Escape konfirmasi,
  nol scroll horizontal 360/768/1280.
- Screenshot: `tutorial-aksi-360.png`, `tutorial-aksi-1280.png`,
  `tutorial-info-360.png` di folder screenshot laporan.
- `npx tsc --noEmit` bersih, `npm run build` hijau.
- Belum teruji: tutorial di dashboard login asli (siswa/pembimbing/
  admin/owner), HP fisik. Tidak ada push/deploy/commit.

## 2026-12-23 — Daftar Pengguna: menu aksi rapih + guard server admin

- Menu titik tiga ditulis ulang: SEMUA aksi langsung terlihat (tanpa
  Show more/less), popover kompak 240px clamp viewport + flip ke atas
  di baris bawah, HP jadi bottom-sheet berheader nama/role, role saat
  ini chip "Saat ini" jelas, teks netral (titik warna role kecil,
  merah hanya Hapus), Escape/panah/Home/End + aria menu, fokus kembali
  ke tombol titik tiga.
- Konfirmasi sebelum ubah role (nama + role lama -> baru), blokir/buka
  blokir, paksa logout, hapus, dan tolak pendaftaran. Reset password:
  dialog rapi, lihat/sembunyi password, validasi min 6 (aturan app),
  error di tempat, loading, toast sukses tanpa menampilkan password.
- Feedback semua aksi lewat toast (`src/components/ui/Toast.tsx`),
  loading per aksi anti dobel klik, tabel refresh `router.refresh()`
  saja (window.location.reload dihapus dari menu/pending; Tambah Siswa
  sekarang ikut refresh + toast).
- Tabel: header/kolom sejajar, hover halus, avatar+nama+tag "Kamu",
  badge role/status token konsisten, status dibedakan Aktif /
  Menunggu persetujuan / Diblokir dari data pending vs blokir,
  HP <=820px jadi kartu per pengguna (aksi selalu terlihat),
  tombol Tambah Siswa ukuran sm sebaris judul, empty state beraksi.
- KEAMANAN (temuan serius): semua server action di `src/actions/admin.ts`
  sebelumnya TANPA cek role pemanggil. Sekarang ter-guard
  (`src/lib/auth/admin-guard.ts` + aturan murni
  `admin-guard-rules.ts`): pemanggil wajib login+approved+role
  admin/owner/root dari sesi+profiles; target owner/root hanya
  owner/root; beri role owner hanya owner/root, root hanya root;
  tidak bisa hapus/blokir/tolak/ubah role/paksa logout diri sendiri;
  validasi UUID/role whitelist/email/password min 6.
  resetUserPassword pindah dari REST manual apikey anon ke
  `auth.admin.updateUserById` service-role (pola repository).
- Uji: aturan guard unit 14/14, Playwright harness menu 18/18
  (semua item, keyboard, konfirmasi+Batal, Escape+refokus, klik luar,
  validasi+lihat password, flip baris bawah, sheet+ kartu 360px,
  nol scroll horizontal), guard live tanpa login ditolak server.
  tsc bersih, build hijau. Harness dihapus sebelum zip.
- Belum teruji: aksi sukses end-to-end dengan login admin/owner asli
  (akun belum beres) + HP fisik.

## Icon coolicons (2026-12-23, belum deploy)
- Semua icon lucide-react (92 nama, 50 file) dimigrasi ke coolicons
  lewat paket resmi @coolicons/react 5.6.0 (pin exact, MIT).
  Referensi style Figma Community "coolicons | 2,000+ free icons";
  file Figma tidak bisa diakses MCP, set yang sama dari paket resmi.
- Style: Line Regular stroke 2 untuk UI/aksi kecil; Duotone Round
  untuk navigasi (src/lib/navigation.ts) + stat/fitur. Import per
  icon langsung dari paket (tree-shaking), alias lokal nama lama.
  Aturan + tabel mapping di src/components/ui/Icon.tsx.
- Icon 12/14px dinaikkan ke 16px. lucide-react dihapus dari
  package.json/lockfile (nol import tersisa).
- Bundle First Load sama seperti sebelum migrasi (shared 87,8 kB,
  login 144 kB, siswa 154 kB, admin 244 kB). tsc + build hijau.
  Screenshot harness icon-coolicons-360/1280, harness dihapus.
- Belum teruji: dashboard login asli + HP fisik.

## Login Google tanpa domain supabase.co (2026-12-23)
- Komponen baru src/components/auth/GoogleSignInButton.tsx: tombol
  resmi Google (GIS, locale id, outline, large) di domain sendiri +
  supabase.auth.signInWithIdToken dengan nonce SHA-256 pola Supabase.
- Env baru NEXT_PUBLIC_GOOGLE_CLIENT_ID (lihat .env.example). Kosong
  atau script GIS gagal -> fallback OAuth redirect lama, login email
  tetap jalan. Register tidak punya tombol Google, tidak diubah.
- Alur sesudah login tidak berubah: trigger profil approved=false,
  complete-profile untuk data belum lengkap, waiting-approval untuk
  belum disetujui. tsc + build hijau; screenshot fallback login
  375/1280. Login Google asli belum teruji (butuh Client ID +
  Authorized JavaScript origins di Google Cloud Console).

## Skeleton loading + optimasi frontend/backend (2026-12-23)
- 17 loading.tsx skeleton meniru layout (dashboard/siswa/pembimbing/
  admin + pengguna, kalender, absensi, broadcast, export, izin,
  sertifikat-rekap, logbook), shimmer reduced-motion-safe, aria-busy.
  Label bottom nav dipendekkan agar tidak terpotong di 360px.
- Lazy-load exceljs/pdf-lib/html5-qrcode/recharts/image-compression/
  qrcode + dynamic PDFEditor/chart; First Load: export 460->206 kB,
  sertifikat-rekap 396->214, settings 329->151, siswa/absensi
  249->142, admin 244->148, pembimbing 232->136. Shared 87,8->88,4.
- Backend: select("*") scope actions/repositories 24->0, guard dedupe
  per-request, cache kelas/jurusan/lokasi/app_settings + revalidateTag,
  paginasi daftar besar, filter pengumuman di DB, download streaming.
- tsc bersih, build hijau, guard test 9/9, skeleton screenshot
  360/375/1280 nol scroll horizontal. Belum teruji: HP fisik, login
  asli, data besar asli, klik pertama chunk lazy di koneksi lambat.
- Link Syarat register masih href="#" (tidak ada halaman tujuan/konten
  resmi; perlu keputusan pemilik).

## Perbaikan fitur Lapor Discord (2026-12-23)
- Sebab gagal di HP: error generik cabang Discord menolak; avatar
  fallback data URI di embed icon/thumbnail tidak diterima Discord,
  kategori laporan tidak ikut terkirim, tanpa timeout/log sebab.
- src/lib/report.ts baru: payload hanya avatar http(s), kategori +
  warna per tipe, mention dinetralkan + allowed_mentions, validasi
  host webhook discord.com, timeout 8 dtk, retry 1x 5xx/429,
  rate limit 3/menit per user, error Indonesia spesifik, log server
  status saja (URL webhook tidak pernah dilog/ditampilkan).
- Guard tetap login+approved semua role. Uji webhook mock lokal:
  sukses, 400, 500+retry, tanpa env, rate limit — semua sesuai.
  Pengiriman Discord asli menunggu env DISCORD_REPORT_WEBHOOK valid
  di Vercel + deploy batch optimasi.

## 2026-12-23 — Lapor screenshot + embed satu kolom
- Embed anti-tumpuk, lampiran screenshot dialog→Discord, kompres client, validasi server.

## 2026-12-23 — Peta interaktif setting lokasi GPS
- Cari lokasi Nominatim + hasil klik, pin draggable, klik peta, flyTo,
  lingkaran radius+akurasi, lat/lng manual terlipat, nama lokasi terisi
  dari hasil cari/saran reverse. Leaflet dipin 1.9.4.

## 2026-12-23 — Warna Libur + Sakit kalender
- Libur hijau -> ungu/violet #7C3AED (tidak mirip Masuk teal), Sakit oranye -> pink/rose #DB2777 (tidak mirip Izin amber, beda dari Alfa merah). Satu sumber attendance-status.ts + kalender admin/siswa + CSS chip + breakdown admin disamakan.

## 2026-12-24 — Warna Sakit kalender bukan pink
- Sakit pink/rose -> biru langit/sky #0284C7 (permintaan Hilmi jangan pink); Event biru -> indigo/biru tua #4338CA agar beda jelas dari Sakit sky. Satu sumber attendance-status.ts + breakdown admin + kalender admin/siswa disamakan.

## 2026-12-24 — Skema Neon kanonis bersama (users/profiles/sessions)
- Identitas dipisah: `users` (email+password_hash+lockout, bersama
  antar-app), `profiles.id` FK `users(id)` (role/approved/metadata/
  profile_completed saja), `oauth_accounts`, `sessions` bertanda
  `app='pkl'`, `password_reset_tokens`, `login_attempts`. Nama/kolom
  cocok neon-migration (auth_* -> tanpa prefix); `db/neon-schema.sql`
  jadi subset kanonisnya.
- Penulisan akun transaksional di `src/lib/auth/accounts.ts`
  (register/Google relink/reset/admin create-reset-delete; Neon
  BEGIN/COMMIT, demo snapshot-rollback). Login mencatat
  login_attempts + lockout 10x/15mnt; reset/ganti password mencabut
  sesi pkl saja. Baca email via embed `users(email)`.
- Upload aset GitHub existing tidak diubah (path/URL raw sama,
  dibuktikan test mock storage github).
- Verifikasi: npm test (9+13+17), attendance-status 7/7, tsc bersih,
  build demo, skema dijalankan 2x di PGlite + FK/cascade dicek.
  Belum deploy, belum diuji ke Neon asli.

## 2026-12-24 — Rekonsiliasi kontrak kanonis final (induk/PKL/inventaris)
- `db/neon-schema.sql`: `sessions.app` NOT NULL check
  ('pkl'|'inventaris') TANPA default (sebelumnya default 'pkl' + check
  longgar), index sessions/password_reset disamakan induk, `profiles`
  persis induk + `profile_completed`/`metadata` (full_name default '',
  ada `avatar_file_id`; FK storage_files dipasang induk). Blok
  rekonsiliasi mengunci bentuk subset lama di tempat.
- Logout/force-logout/reset/ganti password: revoke = update
  `revoked_at`, bukan delete baris sesi (sama inventaris), termasuk
  mode demo. Insert sesi tetap eksplisit `app='pkl'`.
- Verifikasi: npm test hijau (guard+attendance+neon-layer), build
  hijau, PGlite subset sendiri + campur induk/inventaris urutan apa
  pun kolom persis. Belum deploy, belum Neon asli.

## 2026-12-24 — Endpoint migrasi sekali pakai + smoke checklist
- `POST /api/migrate-neon` (Preview branch neon-migrasi saja):
  header `x-migration-token` timing-safe vs env `MIGRATION_TOKEN`,
  env kosong/token salah/metode lain = 404 sama; default dry-run,
  tulis hanya body eksplisit `{"dryRun":false}`; ekspor Supabase
  (env lama) -> impor Neon idempotent + verifikasi hitung/checksum
  target per tabel, laporan tanpa secret/PII. Port logika
  neon-migration/scripts. WAJIB DIHAPUS sebelum cutover produksi
  (endpoint + src/lib/migration + env MIGRATION_TOKEN +
  SUPABASE_SERVICE_ROLE_KEY).
- `docs/SMOKE-TEST-NEON.md`: checklist login/register/Google, role,
  presensi GPS/QR, upload GitHub, kalender, Lapor, syarat cutover.
- Verifikasi: test migrasi 7/7 masuk npm test, tsc bersih.

- Preview: Google Client ID env + origin preview (redeploy).

- Foto profil: modal crop lingkaran geser/zoom/pinch/keyboard, output 512px JPEG.

- Fitur tutorial quest dihapus total atas permintaan pemilik (2026-12-28).

- Keamanan login: password min 8, lockout 5x/15mnt, dummy bcrypt valid, rotasi+idle sesi 7 hari, reset 30mnt token lama mati, header keamanan+CSP, secret fail-closed produksi.

- SESSION_SECRET terpasang Vercel, redeploy.

- Manual book Panduan siswa+pembimbing (cetak/PDF), icon role coolicons di badge/menu/profil, icon status presensi satu mapping di kalender/legenda/agenda/badge.
- Hak akses custom per pengguna owner-only (db/custom-permissions.sql), ditegakkan server + menu sembunyi.

## 2026-12-28 UI/UX rapih + hak akses jelas
- Font <12px dinaikkan ke 12px, teks slate/gray-400 ke 600 (kontras AA), tombol Hak Akses 44px + jumlah hak, badge hak akses per pengguna (jumlah, custom/ikut role, daftar hak) di tabel+kartu Daftar Pengguna, halaman pengguna terlarang berpesan jelas, safeguard overflow global. Build hijau, login/register 360/375/768/1280 overflow 0. Belum teruji login asli per role/HP fisik.

- Rapikan modal Hak Akses + tabel pengguna palet teal.
- Sapu mobile-first halaman selain shell/nav/globals/pengguna: aksi/aksen aktif biru generik (#2563EB/bg-blue-600/sky/ocean) di dashboard siswa/pembimbing/admin (absensi, izin, kalender, logbook, QR, broadcast, export, kelas, lokasi, settings, profile, sertifikat) + komponen terkait diganti teal #177e78/hover #0f766e/teal-soft #e6f7f6; warna status resmi dipertahankan (sakit sky, libur ungu, event indigo, izin amber, alfa merah, skala grade B biru) dan badge libur/event diselaraskan ke ungu/indigo. Judul halaman 20px di HP (override @media max-640 di akhir CSS module terkait), padding ganda profile/settings dihapus, nilai StatCard 24px di HP, grid nilai sertifikat dirampingkan, tombol ikon/toolbar kecil (kalender admin, About, toast, panduan, anotasi/PDF, dokumen) target sentuh 44px. Tidak build (sesuai instruksi); parse TSX berubah + brace CSS dicek.

## 2026-12-28 — Mobile-first semua halaman + palet teal
- Header mobile sticky in-flow (tidak lagi fixed menutup judul), layout 3 role flex-col lg:flex-row, padding konten HP ringkas, bottom nav safe-area, label Dashboard jadi Beranda di bottom nav.
- Token primary/accent/ring jadi teal brand; tombol/nav aktif/badge/aksi utama teal di semua halaman role; warna status resmi tetap (sakit sky, libur ungu, event indigo, izin amber, alfa merah).
- Kartu pengguna HP kompak: badge role+status+hak sebaris wrap, daftar hak expand, aksi bawah 44px; pending approvals rapat.
- Sapu overflow/typography/target 44px halaman siswa/pembimbing/admin.
- Verifikasi: tsc bersih, build hijau, demo login owner/siswa/pembimbing screenshot 360/375 overflow 0. Belum: HP fisik Hilmi.

- Palet dikembalikan ke biru bawaan #2563eb/#1d4ed8/#dbeafe (teal dibatalkan), warna status presensi tetap.

- Jurusan per sekolah: kolom school_name study_programs (SQL db/study-program-school.sql), form admin tambah/edit nama sekolah, label jurusan — sekolah di pengguna/register/complete-profile/tambah siswa/export. Palet warna tidak diubah.
- Bidang Nama Sekolah Asal per siswa di bawah instansi (register/complete-profile/profil), kolom profiles.school_name, tampil di daftar pengguna admin.

- Hapus Tanggal Mulai/Selesai PKL dari form pendaftaran + semua referensi profiles.periode (register/accounts/types/demo/migrasi/repository/skema), SQL db/drop-periode.sql. Periode manual sertifikat tetap. Palet biru tidak diubah.

## 2026-12-30 — Asal sekolah dipisah dari jurusan
- Kelola Pengguna desktop: kolom Jurusan hanya nama jurusan, kolom baru Asal Sekolah terpisah.
- Kartu pengguna HP: baris identitas hanya NIS/kelas/jurusan, asal sekolah tampil di baris berlabel sendiri.
- Export presensi: Program Studi dan Asal Sekolah menjadi kolom terpisah; asal sekolah memakai profiles.school_name dengan fallback school_name jurusan.
- Palet biru bawaan tidak diubah.

## 2026-12-30 — Paksa logout tidak blank lagi
- Akar bug: sesi server dicabut, tetapi cookie claims lama masih valid untuk middleware; layout redirect ke /login, middleware redirect balik ke dashboard, loop halaman blank.
- Rute baru GET /api/auth/session-ended menghapus cookie sesi+claims lalu redirect ke /login?reason=session-ended.
- Root, waiting-approval, layout siswa/pembimbing/admin, dan complete-profile memakai rute itu saat sesi server tidak ada.
- /api/me membersihkan cookie basi; BlockedWatcher (siswa/pembimbing/admin) mendeteksi sesi hilang maksimal 15 detik dan mengantar ke login.
- Halaman login menampilkan pemberitahuan sesi berakhir/dikeluarkan admin.

## 2026-12-30 — Delegasi atur hak akses + Kelola Pengguna responsive
- Hak baru `access.manage` (Atur hak akses pengguna, total 12 hak). Admin tidak otomatis memilikinya; hanya owner/root yang bisa memberikan/mencabutnya.
- Akun admin yang diberi access.manage bisa memberi/mencabut hak pengguna lain, hanya hak yang ia sendiri miliki; tidak bisa mengubah diri sendiri, owner/root, atau meneruskan access.manage.
- Menu/halaman Kelola Pengguna terbuka untuk users.manage atau access.manage; aksi pengguna/pending/tambah siswa tetap khusus users.manage.
- Modal Hak Akses: deskripsi tiap hak, jumlah aktif, hak yang tidak bisa diubah ditandai alasannya, target sentuh besar, bottom-sheet HP.
- Kelola Pengguna: tabel hanya layar lebar (>1240px), tablet/HP kartu berlabel NIS/NIP, Kelas, Jurusan, Asal sekolah; teks dan jarak diperlega.
- QA 2026-12-30 fix: hapus ekspor string dari file use-server permissions (simpan hak akses 500), email Gmail bertitik valid, broadcast recipients query terpisah (nested reverse-FK membuat kosong), kalender staff hanya role staff, jurusan panel kalender kolom nama, halaman /syarat, test neon-layer seed TKJ.
- Fix kalender foto hadir: ambil record presensi dulu tanpa saring role siswa/approved, supaya presensi lama owner/admin/test tetap tampil; pembimbing tetap hanya bimbingannya.
- Icon Sakit diganti sesuai referensi Hilmi: lingkaran penuh warna status + salib putih + ring luar (SVG sendiri di StatusBadge).
- Kalender di dashboard admin/owner sekarang juga menampilkan foto siswa hadir per tanggal + panel Yang hadir, sama seperti halaman Kalender.

## 2026-12-30 — Audit profesional + hard test + clean code
- Hard test produksi: 47/47 route menu semua role 200, dashboard siswa 362-569 ms (dulu 38 detik, fix performa terverifikasi), guard antar-role rapat.
- Hard test UI demo: 84/95 mentah, 9 artefak tes lulus retest, 2 FAIL axe kontras diperbaiki (token teks #55677d, amber-700).
- Menu Lokasi GPS kini tampil juga untuk admin berhak locations.manage (sebelumnya hanya owner/root di nav padahal halaman+hak mengizinkan admin); nav admin/owner/root disatukan satu definisi.
- /api/me: Cache-Control private, no-store (data sesi personal).
- Validasi izin/logbook: minLength form disamakan 50 karakter + hint placeholder, sama dengan server.
- Clean code: 20 file mati/yatim (2.681 baris) dikosongkan jadi stub (komponen yatim, CSS yatim, neon-migrate, PgAuthProvider/IAuthProvider), atribut data-tour sisa tutorial dihapus 38x/17 file, UUID_RE duplikat 7x disatukan ke isUuid, dependency date-fns + ws dihapus.
- npm test hijau lagi: fallback react.cache di harness test-neon-layer, test migrasi usang dihapus dari rantai.
- Palet biru bawaan tidak diubah.
