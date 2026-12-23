/*
 * cache-tags.ts — Tag unstable_cache untuk data bersama non-sensitif.
 * ===================================================================
 * Hanya data statis bersama yang boleh di-cache lintas request:
 * daftar kelas, jurusan, lokasi geofence, dan app_settings (jam
 * batas). TIDAK PERNAH data per-user/sensitif (profil, presensi,
 * izin, logbook, token QR, dokumen).
 *
 * Setiap mutasi admin atas data tsb wajib revalidateTag(tag) supaya
 * cache tidak basi; revalidate berkala di pemakai adalah pengaman
 * bila data diubah langsung di dashboard Supabase.
 */

export const CLASSES_TAG = "classes";
export const STUDY_PROGRAMS_TAG = "study-programs";
export const LOCATIONS_TAG = "allowed-locations";
export const APP_SETTINGS_TAG = "app-settings";
