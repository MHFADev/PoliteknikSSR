-- Hapus periode PKL dari database: bidang Tanggal Mulai/Selesai PKL
-- di formulir pendaftaran dihapus (data mati, tidak ditampilkan).
-- Idempotent, aman dijalankan ulang.
-- Jalankan SESUDAH kode tanpa referensi profiles.periode ter-deploy.
alter table public.profiles drop column if exists periode;
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('periode', 'school_name')
order by column_name;
