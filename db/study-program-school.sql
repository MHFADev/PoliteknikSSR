-- Nama sekolah per jurusan/program studi: peserta PKL dari banyak sekolah.
-- Idempotent, aman dijalankan ulang. Data lama tetap (school_name NULL).
alter table public.study_programs add column if not exists school_name text;
comment on column public.study_programs.school_name is 'Nama sekolah asal jurusan ini; NULL = belum diisi.';
-- Jurusan sama boleh ada di sekolah berbeda: lepas unique nama saja,
-- ganti unique gabungan nama+sekolah (case-insensitive).
alter table public.study_programs drop constraint if exists study_programs_nama_key;
create unique index if not exists study_programs_nama_school_uidx
  on public.study_programs (lower(nama), lower(coalesce(school_name, '')));
-- Nama sekolah asal per siswa (bidang di bawah instansi pada formulir).
alter table public.profiles add column if not exists school_name text;
comment on column public.profiles.school_name is 'Nama sekolah asal siswa; NULL = belum diisi.';
select id, nama, kode, school_name from public.study_programs order by nama, school_name;
