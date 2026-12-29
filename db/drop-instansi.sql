-- Hapus instansi dari database: yang ditampilkan hanya asal sekolah
-- (profiles.school_name). Idempotent, aman dijalankan ulang.
-- Jalankan SESUDAH kode tanpa referensi instansi ter-deploy.
alter table public.profiles drop column if exists instansi;
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('instansi', 'school_name')
order by column_name;
