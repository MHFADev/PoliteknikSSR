-- =====================================================================
-- POLITEKNIK SSR PKL — Subset skema Neon KANONIS (satu database bersama)
-- =====================================================================
-- Jalankan SEKALI di Neon SQL Editor / psql "$DATABASE_URL" -f file ini.
-- Idempoten (if not exists / on conflict do nothing) untuk tabel & seed.
--
-- Nama/kolom auth persis neon-migration/schema-neon.sql (induk):
-- users, sessions, oauth_accounts, password_reset_tokens, login_attempts.
-- Rekonsiliasi: tiga codebase (induk, PKL, inventaris) memakai kontrak
-- yang sama persis untuk tabel-tabel itu + profiles + inv_profiles.
--
-- Pembagian tanggung jawab:
--   * users    : SATU identitas bersama antar-app (email unik lowercase,
--                password_hash bcrypt/argon2id, status login/lockout).
--   * profiles : profil PKL saja; profiles.id FK users(id). Role,
--                approved, metadata, profile_completed di sini.
--                TIDAK ada email/password_hash/subject OAuth di profiles.
--                metadata + profile_completed adalah ekstensi PKL di
--                atas kolom profiles kanonis (pengganti user_metadata
--                Supabase + gerbang complete-profile).
--   * sessions : sesi bersama antar-app; kolom app NOT NULL check
--                ('pkl'|'inventaris') TANPA default — insert sesi wajib
--                eksplisit app='pkl' di aplikasi ini. Logout/revoke =
--                update revoked_at, bukan delete. Cookie httpOnly, DB
--                hanya menyimpan SHA-256 hash token.
--   * oauth_accounts: tautan Google (provider_subject = sub), FK users.
--   * password_reset_tokens / login_attempts: FK users.
--   * Tabel domain PKL lain sama seperti sebelumnya; FK ke profiles
--     tetap (profiles.id = users.id, UUID lama dipertahankan).
--   * Tidak ada RLS/policy/storage Supabase: otorisasi di guard server,
--     database hanya diakses server lewat DATABASE_URL.
--   * profiles.avatar_file_id ada (persis induk) tapi FK ke
--     storage_files hanya dipasang skema induk; subset ini tidak
--     membuat storage_files. avatar_url (GitHub raw URL) tetap dipakai.
--   * inv_profiles (inventaris) tidak dibuat subset ini; kontraknya:
--     id FK users, full_name, role, is_active, timestamps — tanpa email.
-- =====================================================================

-- pgcrypto opsional: gen_random_uuid() sudah core sejak PG13.
do $$ begin
  create extension if not exists pgcrypto;
exception when others then
  raise notice 'pgcrypto tidak tersedia, dilewati (tidak dibutuhkan)';
end $$;

do $$ begin
  create type public.user_role as enum ('siswa', 'pembimbing', 'admin', 'owner', 'root');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.attendance_status as enum ('hadir', 'telat');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.leave_type as enum ('izin', 'sakit', 'cuti');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.leave_status as enum ('pending', 'disetujui', 'ditolak');
exception when duplicate_object then null; end $$;

-- Jurusan dulu (profiles.jurusan_id mengacu ke sini)
create table if not exists public.study_programs (
  id uuid primary key default gen_random_uuid(),
  nama text not null unique,
  kode text not null unique,
  created_at timestamptz not null default now()
);
insert into public.study_programs (nama, kode) values
  ('D4 Animation', 'D4-ANM'),
  ('D4 Tourism Destination', 'D4-TD'),
  ('D3 Visual Communication Design', 'D3-VCD'),
  ('D4 Film & Television', 'D4-FTV'),
  ('D4 Management Hotel', 'D4-MH'),
  ('D4 Robotic & AI', 'D4-RAI')
on conflict (kode) do nothing;

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  nama text not null unique,
  created_at timestamptz not null default now()
);
insert into public.classes (nama) values ('10'), ('11'), ('12')
on conflict (nama) do nothing;

-- ---------------------------------------------------------------------
-- AUTH KANONIS BERSAMA (users + oauth/sessions/reset/attempts)
-- ---------------------------------------------------------------------

-- Satu baris = satu akun login bersama. Email unik case-insensitive.
-- password_hash NULL = belum ada password lokal (Google-only / hasil
-- migrasi wajib reset); server tidak boleh menerima login password
-- bila password_hash IS NULL.
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null
    check (email = lower(btrim(email)) and position('@' in email) > 1),
  password_hash text,
  password_algo text
    check (password_algo is null or password_algo in ('argon2id', 'bcrypt')),
  must_reset_password boolean not null default true,
  email_verified_at timestamptz,
  is_active boolean not null default true,
  failed_login_count integer not null default 0 check (failed_login_count >= 0),
  locked_until timestamptz,
  last_login_at timestamptz,
  legacy_supabase_user_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((password_hash is null) = (password_algo is null)),
  check (password_hash is null or length(password_hash) >= 20)
);
create unique index if not exists users_email_lower_unique
  on public.users (lower(email));

-- Akun OAuth ter-link (Google). provider_subject = klaim sub Google,
-- unik per provider — kunci relink yang stabil, bukan email.
create table if not exists public.oauth_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  provider text not null default 'google' check (provider in ('google')),
  provider_subject text not null check (btrim(provider_subject) <> ''),
  email text,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  unique (provider, provider_subject),
  unique (user_id, provider)
);
create index if not exists idx_oauth_accounts_user
  on public.oauth_accounts (user_id);

-- Sesi login server-side bersama antar-app. Cookie hanya memegang
-- token acak mentah; yang disimpan hash SHA-256 (hex 64). Kolom app
-- menandai app pemilik sesi ('pkl' di aplikasi ini) agar logout/
-- pencabutan satu app tidak membunuh sesi app lain.
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  app text not null check (app in ('pkl', 'inventaris')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
-- Rekonsiliasi sessions bentuk subset lama (app ber-default / check longgar
-- / kolom belum lengkap): lengkapi + kunci app tanpa default.
alter table public.sessions add column if not exists app text;
alter table public.sessions add column if not exists revoked_at timestamptz;
alter table public.sessions add column if not exists last_seen_at timestamptz;
alter table public.sessions add column if not exists ip_address inet;
alter table public.sessions add column if not exists user_agent text;
update public.sessions set app = 'pkl' where app is null;
alter table public.sessions alter column app drop default;
alter table public.sessions alter column app set not null;
do $$
declare v_def text;
begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.sessions'::regclass
     and conname = 'sessions_app_check';
  if v_def is not null and v_def not like '%inventaris%' then
    alter table public.sessions drop constraint sessions_app_check;
    v_def := null;
  end if;
  if v_def is null then
    alter table public.sessions
      add constraint sessions_app_check check (app in ('pkl', 'inventaris'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.sessions'::regclass
                    and conname = 'sessions_token_hash_check') then
    alter table public.sessions
      add constraint sessions_token_hash_check
      check (token_hash ~ '^[0-9a-f]{64}$');
  end if;
end $$;
drop index if exists public.idx_sessions_user;
drop index if exists public.idx_sessions_app_user;
create index if not exists idx_sessions_user_app
  on public.sessions (user_id, app) where revoked_at is null;
create index if not exists idx_sessions_expiry on public.sessions (expires_at);

-- Token reset password sekali pakai (hash saja yang disimpan).
create table if not exists public.password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);
drop index if exists public.idx_password_reset_user;
create index if not exists idx_password_reset_tokens_user
  on public.password_reset_tokens (user_id, created_at desc);

-- Jejak percobaan login untuk rate-limit/lockout di server.
create table if not exists public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  user_id uuid references public.users (id) on delete set null,
  success boolean not null,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists idx_login_attempts_email_time
  on public.login_attempts (lower(email), created_at desc);
create index if not exists idx_login_attempts_ip_time
  on public.login_attempts (ip_address, created_at desc);

-- Profil PKL (1:1 users; satu akun bisa punya profil app lain juga,
-- atau belum punya profil PKL sama sekali).
create table if not exists public.profiles (
  id uuid primary key references public.users (id) on delete cascade,
  full_name text not null default '',
  role public.user_role not null default 'siswa',
  identity_number text,
  school_name text,
  kelas text,
  periode text,
  jurusan_id uuid references public.study_programs (id) on delete set null,
  avatar_url text,
  -- FK ke storage_files dipasang skema induk (subset ini tanpa tabel itu).
  avatar_file_id uuid,
  approved boolean not null default false,
  profile_completed boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists avatar_file_id uuid;
alter table public.profiles
  add column if not exists profile_completed boolean not null default false;
alter table public.profiles
  add column if not exists metadata jsonb not null default '{}'::jsonb;
create index if not exists idx_profiles_role_approved on public.profiles(role, approved);
create index if not exists idx_profiles_jurusan on public.profiles(jurusan_id);
create index if not exists idx_profiles_identity on public.profiles(identity_number);

create table if not exists public.student_mentors (
  student_id uuid not null references public.profiles(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (student_id, mentor_id)
);

create table if not exists public.mentor_settings (
  mentor_id uuid primary key references public.profiles(id) on delete cascade,
  entry_time text not null default '07:00',
  late_time text not null default '08:00',
  work_days jsonb not null default '[1,2,3,4,5]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id integer primary key default 1 constraint single_row check (id = 1),
  entry_time text not null default '07:00',
  late_time text not null default '08:00',
  checkout_time text not null default '17:00',
  qr_expiry_hours integer not null default 12,
  work_days jsonb not null default '[1,2,3,4,5]'::jsonb,
  max_gps_accuracy_m double precision not null default 100,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.allowed_locations (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  latitude double precision not null,
  longitude double precision not null,
  radius_meters double precision not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  session_date date not null default current_date,
  token text not null unique,
  expires_at timestamptz not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (session_date)
);

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status public.attendance_status not null default 'hadir',
  scanned_at timestamptz not null default now(),
  latitude double precision,
  longitude double precision,
  gps_accuracy_m double precision,
  distance_m double precision,
  location_id uuid references public.allowed_locations(id) on delete set null,
  location_name text,
  unique (session_id, student_id)
);
create index if not exists idx_attendance_records_student on public.attendance_records(student_id);
create index if not exists idx_attendance_records_session on public.attendance_records(session_id);
create index if not exists idx_attendance_records_scanned on public.attendance_records(scanned_at);

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  type public.leave_type not null,
  reason text not null,
  start_date date not null,
  end_date date not null,
  proof_path text,
  proof_url text,
  status public.leave_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  constraint chk_leave_dates check (end_date >= start_date)
);
create index if not exists idx_leave_requests_student on public.leave_requests(student_id);
create index if not exists idx_leave_requests_status on public.leave_requests(status);

create table if not exists public.logbook_entries (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  entry_date date not null default current_date,
  content text not null,
  photo_url text,
  grade smallint check (grade between 0 and 100),
  feedback text,
  graded_by uuid references public.profiles(id),
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, entry_date)
);
create index if not exists idx_logbook_student on public.logbook_entries(student_id);
create index if not exists idx_logbook_date on public.logbook_entries(entry_date);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_date date not null,
  end_date date,
  tipe text not null default 'event' check (tipe in ('libur', 'event')),
  student_id uuid references public.profiles(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_calendar_events_date on public.calendar_events(event_date);
create index if not exists idx_calendar_events_student on public.calendar_events(student_id);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  broadcast_to_all boolean not null default false,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_announcements_created on public.announcements(created_at desc);

create table if not exists public.announcement_recipients (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  study_program_id uuid not null references public.study_programs(id) on delete cascade,
  unique (announcement_id, study_program_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications(user_id, is_read, created_at desc);

create table if not exists public.student_documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  admin_id uuid not null references public.profiles(id),
  type text not null check (type in ('certificate', 'grade_summary')),
  file_url text,
  file_name text,
  grade_data jsonb,
  is_kept boolean not null default false,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '3 days')
);
create index if not exists idx_student_documents_student on public.student_documents(student_id);
create index if not exists idx_student_documents_expires on public.student_documents(expires_at);

-- updated_at otomatis untuk tabel yang punya kolom itu
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['users','profiles','logbook_entries','allowed_locations','mentor_settings','app_settings']
  loop
    execute format('drop trigger if exists trg_touch_%I on public.%I', t, t);
    execute format(
      'create trigger trg_touch_%I before update on public.%I
       for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- Profil PKL default untuk user bersama yang baru dibuat server
-- (setara create_default_pkl_profile kanonis). Role/approved tidak
-- pernah dari input user: selalu siswa + belum disetujui.
create or replace function public.create_default_pkl_profile(
  p_user_id uuid,
  p_full_name text default ''
) returns public.profiles
language plpgsql as $$
declare v public.profiles;
begin
  insert into public.profiles (id, full_name, role, approved)
  values (p_user_id, coalesce(nullif(btrim(p_full_name), ''), 'Pengguna Baru'),
          'siswa', false)
  on conflict (id) do nothing
  returning * into v;
  if v.id is null then
    select * into v from public.profiles where id = p_user_id;
  end if;
  return v;
end;
$$;

-- Bootstrap owner pertama (transaksional users+profiles):
--   node scripts/create-user.mjs "Nama" owner@email.com password owner
-- Script itu menulis langsung ke Neon lewat DATABASE_URL.
