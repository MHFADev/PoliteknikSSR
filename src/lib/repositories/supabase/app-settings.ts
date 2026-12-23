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
}

const fetchAppSettings = unstable_cache(
  async (): Promise<AppSettings | null> => {
    const { data, error } = await createAdminClient()
      .from("app_settings")
      .select("late_time, qr_expiry_hours, entry_time")
      .eq("id", 1)
      .maybeSingle();
    // Error dilempar agar hasil gagal tidak ikut ter-cache;
    // pemanggil menangkap dan memakai default seperti sebelumnya.
    if (error) throw new Error(error.message);
    return data;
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
