-- Sinkronisasi skema repo dengan database live (2026-12-04)
-- Objek berikut sebelumnya hanya ada di database live (dibuat manual),
-- sekarang didokumentasikan agar install baru bisa mereproduksi skema live.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.mentor_settings (
  mentor_id uuid primary key references public.profiles(id) on delete cascade,
  entry_time text not null default '07:00',
  late_time text not null default '08:00',
  work_days jsonb not null default '[1, 2, 3, 4, 5]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists jurusan_id uuid references public.study_programs(id);
alter table public.profiles add column if not exists periode text;
alter table public.logbook_entries add column if not exists photo_url text;
