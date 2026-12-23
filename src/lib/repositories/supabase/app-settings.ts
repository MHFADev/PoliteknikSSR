/*
 * app-settings.ts — app_settings (baris tunggal id=1) ter-cache.
 * ==============================================================
 * Isinya hanya jam masuk/batas telat + durasi QR: data bersama
 * non-sensitif yang dibaca di hampir setiap presensi, generate QR,
 * dan halaman settings. Di-cache lintas request (unstable_cache)
 * dan diinvalidasi revalidateTag(APP_SETTINGS_TAG) oleh penulisnya
 * (saveAttendanceSettings, updateSettings admin). Revalidate 60
 * detik adalah pengaman bila diubah langsung di dashboard Supabase.
 *
 * Memakai admin client karena unstable_cache tidak boleh membaca
 * cookies(); pemanggil tetap wajib guard requireCaller seperti
 * sebelumnya — cache ini tidak membuka data ke publik.
 */

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { APP_SETTINGS_TAG } from "../cache-tags";

export interface AppSettings {
  late_time: string | null;
  qr_expiry_hours: number | null;
  entry_time: string | null;
  // Kolom jadwal GPS (migrasi pkl-4). Null bila SQL belum dijalankan —
  // pemanggil memakai default attendance-rules, kode tetap jalan.
  checkout_time: string | null;
  work_days: number[] | null;
  max_gps_accuracy_m: number | null;
}

const fetchAppSettings = unstable_cache(
  async (): Promise<AppSettings | null> => {
    const admin = createAdminClient();
    const full = await admin
      .from("app_settings")
      .select(
        "late_time, qr_expiry_hours, entry_time, checkout_time, work_days, max_gps_accuracy_m"
      )
      .eq("id", 1)
      .maybeSingle();
    if (!full.error) return full.data as AppSettings | null;
    // Fallback sebelum migrasi pkl-4 dijalankan: kolom jadwal baru belum
    // ada, baca kolom lama saja dan jadwal memakai default.
    const legacy = await admin
      .from("app_settings")
      .select("late_time, qr_expiry_hours, entry_time")
      .eq("id", 1)
      .maybeSingle();
    if (legacy.error) throw new Error(legacy.error.message);
    return legacy.data
      ? { ...legacy.data, checkout_time: null, work_days: null, max_gps_accuracy_m: null }
      : null;
  },
  ["app-settings"],
  { tags: [APP_SETTINGS_TAG], revalidate: 60 }
);

export async function getAppSettings(): Promise<AppSettings | null> {
  try {
    return await fetchAppSettings();
  } catch {
    return null;
  }
}
