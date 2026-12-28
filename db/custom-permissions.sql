-- Hak akses custom per pengguna (owner-only di aplikasi).
-- Idempotent, aman dijalankan ulang. NULL = ikut default role.
alter table public.profiles
  add column if not exists custom_permissions jsonb;
comment on column public.profiles.custom_permissions is
  'Override hak akses per user {permission_key: boolean}; NULL = default role. Hanya owner yang boleh mengubah lewat aplikasi.';
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles' and column_name = 'custom_permissions';
