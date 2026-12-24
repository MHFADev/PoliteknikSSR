# Smoke Test Web PKL Neon (Preview branch neon-migrasi)

Jalankan di URL Preview Vercel branch `neon-migrasi`, BUKAN produksi.
Produksi Supabase tetap live sampai cutover disetujui Hilmi.

## 0. Migrasi data (sekali pakai, hapus sesudahnya)

- [ ] Env Preview: `DATABASE_URL` (Neon branch dry-run/main sesuai
      tahap), `MIGRATION_TOKEN` acak panjang, env lama
      `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` ada.
- [ ] `POST /api/migrate-neon` tanpa header token → 404.
- [ ] Header `x-migration-token` salah → 404 yang sama.
- [ ] Body `{ "dryRun": true }` + token benar → laporan hitung +
      checksum per tabel, Neon tidak berubah.
- [ ] Body `{ "dryRun": false }` → impor; semua tabel `match: true`,
      `drift_columns` kosong/dipahami, warnings dibaca satu-satu.
- [ ] Jalankan `{ "dryRun": false }` sekali lagi → hitungan sama,
      tidak dobel (idempotent).
- [ ] SEBELUM cutover produksi: hapus `src/app/api/migrate-neon/`,
      `src/lib/migration/`, env `MIGRATION_TOKEN`, dan
      `SUPABASE_SERVICE_ROLE_KEY` dari Vercel.

## 1. Auth

- [ ] Register siswa baru (gmail) → masuk waiting-approval.
- [ ] Login email user lama tanpa Google → diminta reset password,
      reset berhasil, login ulang bisa.
- [ ] Login Google user lama → langsung masuk, role/approved sama
      seperti di Supabase (relink oauth_accounts).
- [ ] Login Google akun baru → profil siswa belum approved.
- [ ] Password salah berulang → lockout; logout mencabut sesi PKL.
- [ ] Siswa membuka URL admin/pembimbing → ditolak/redirect.
- [ ] Owner/admin/root membuka dashboard masing-masing tanpa 404.

## 2. Dashboard per role

- [ ] Siswa: dashboard, kalender berwarna (Masuk teal, Terlambat abu,
      Izin amber, Sakit sky, Alfa merah, Libur ungu, Event indigo),
      statistik sama dengan data Supabase.
- [ ] Pembimbing: daftar bimbingan saja, review izin/logbook scope benar.
- [ ] Admin/owner: Daftar Pengguna, menu titik tiga, ubah role,
      reset password, blokir — semua berkonfirmasi + toast.
- [ ] Approve pendaftaran baru → siswa bisa masuk.

## 3. Presensi GPS + QR

- [ ] Admin: Lokasi GPS cari lokasi, geser pin, radius, simpan;
      jadwal masuk/pulang/hari aktif/akurasi tersimpan.
- [ ] Admin generate QR → siswa scan di dalam radius → Masuk/Terlambat
      sesuai jam WIB.
- [ ] Scan di luar radius → ditolak, jarak + radius ditampilkan,
      tidak terhitung.
- [ ] GPS mati/izin ditolak → pesan cara mengizinkan + Coba Lagi.
- [ ] Scan QR kamera HP (belum login) → login → kembali ke /absen →
      presensi tercatat.
- [ ] QR kadaluarsa / di luar jam / hari non-aktif → ditolak beralasan.

## 4. Upload GitHub (jalur existing, jangan hilang)

- [ ] Upload foto logbook → URL raw.githubusercontent.com kebuka,
      path `uploads/logbook_photos/<userId>/...`.
- [ ] Upload bukti izin + avatar + dokumen siswa → URL kebuka.
- [ ] File .exe / >20MB / bucket terlarang → ditolak berpesan.
- [ ] Foto lama dari Supabase/GitHub tetap tampil di halaman.

## 5. Kalender, Lapor, lain-lain

- [ ] Kalender admin: tambah/edit/hapus libur + event; siswa melihat
      perubahan (polling ±20 detik, refresh manual juga bisa).
- [ ] Kalender siswa: status presensi + agenda tanggal terpilih benar.
- [ ] Lapor: kirim bug + screenshot → masuk Discord, pesan menonjol
      satu kolom, kategori/role/pelapor terbaca di HP + desktop.
- [ ] Export Excel/PDF, sertifikat-rekap, broadcast pengumuman.
- [ ] Skeleton loading pindah halaman; 360/375/768/1280 tanpa
      scroll horizontal; bottom nav tidak terpotong.
- [ ] Tutorial quest: langkah aksi manual, klik luar terkunci.

## Syarat cutover

Semua di atas lolos di Preview + laporan migrasi `match: true` +
freeze tulis Supabase + impor final + endpoint migrasi dihapus +
persetujuan Hilmi. Rollback: env kembali ke Supabase lama.
