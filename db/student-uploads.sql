-- Upload Tugas/Kegiatan/Jurnal Harian siswa (revisi Mas Ferdy 2026-12-30).
-- Idempotent; aplikasi juga membuat tabel ini otomatis saat pertama dipakai.
create table if not exists public.student_uploads (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('tugas','kegiatan','jurnal-harian')),
  title text not null,
  file_url text not null,
  file_name text not null,
  file_type text not null,
  file_size bigint not null default 0,
  status text not null default 'terkirim',
  created_at timestamptz not null default now()
);
create index if not exists idx_student_uploads_student
  on public.student_uploads(student_id, category, created_at desc);
