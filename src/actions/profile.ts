"use server";

import { Repositories } from "@/lib/repositories";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { requireCaller, getSessionUser, ACCESS_DENIED, ADMIN_ROLES } from "@/lib/auth/guard";
import { APP_SETTINGS_TAG } from "@/lib/repositories/cache-tags";
import { getAppSettings } from "@/lib/repositories/supabase/app-settings";

/** Kunci settings yang boleh disimpan user untuk dirinya sendiri. */
const ALLOWED_SETTINGS_KEYS = new Set([
  "compactMode",
  "itemsPerPage",
  "notifications",
  "pklStartDate",
  "pklEndDate",
  "defaultLocationRadius",
  "qrExpiryHours",
  "notifyNewLeaveRequest",
  "notifyNewLogbook",
  "dailyReminder",
  "theme",
  "defaultView",
  "tutorialCompleted",
]);

/**
 * getProfile — Ambil data profil user yang sedang login
 * Mengembalikan objek User dari repository, atau null jika belum login.
 */
export async function getProfile() {
  const caller = await requireCaller(undefined, { allowUnapproved: true });
  if (!caller) return null;

  const profile = await Repositories.users().getCurrentUser();
  // Repository membaca sesi yang sama; pastikan tidak pernah profil orang lain.
  if (!profile || profile.id !== caller.id) return null;
  return profile;
}

/**
 * updateProfile — Update data profil user (nama, NIS, instansi, kelas)
 * Menerima partial data profil dan menyimpannya ke database.
 *
 * @param data - Object berisi field yang akan diubah (fullName, identityNumber, instansi, kelas)
 * @returns { success: true } jika berhasil, atau { error: string } jika gagal
 */
export async function updateProfile(data: {
  fullName?: string;
  identityNumber?: string;
  instansi?: string;
  kelas?: string;
  avatarUrl?: string;
}) {
  const caller = await requireCaller(undefined, { allowUnapproved: true });
  if (!caller) return { error: ACCESS_DENIED };

  // Whitelist eksplisit: role/approved/jurusanId dari client DIBUANG,
  // tidak pernah diteruskan ke repository (yang bisa menulis role).
  const safe: typeof data = {};
  for (const key of ["fullName", "identityNumber", "instansi", "kelas", "avatarUrl"] as const) {
    const value = data?.[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > 500) {
      return { error: "Data profil tidak valid." };
    }
    safe[key] = value;
  }

  const result = await Repositories.users().updateProfile(caller.id, safe);
  if (result.error) return { error: result.error };

  revalidatePath("/dashboard/siswa/profile");
  revalidatePath("/dashboard/pembimbing/profile");
  revalidatePath("/dashboard/admin/profile");
  revalidatePath("/dashboard/siswa");
  revalidatePath("/dashboard/pembimbing");
  revalidatePath("/dashboard/admin");
  return { success: true };
}

/**
 * changePassword — Ganti password user
 * Memverifikasi password saat ini terlebih dahulu sebelum mengubah ke password baru.
 *
 * @param currentPassword - Password user saat ini (untuk verifikasi)
 * @param newPassword - Password baru yang akan disimpan
 * @returns { success: true } jika berhasil, atau { error: string } jika gagal
 */
export async function changePassword(currentPassword: string, newPassword: string) {
  const caller = await requireCaller(undefined, { allowUnapproved: true });
  if (!caller?.email) return { error: ACCESS_DENIED };
  if (typeof newPassword !== "string" || newPassword.length < 6) {
    return { error: "Password baru minimal 6 karakter." };
  }
  const supabase = createClient();
  const user = await getSessionUser();
  if (!user?.email || user.id !== caller.id) return { error: ACCESS_DENIED };

  // Verifikasi password saat ini dengan mencoba login ulang
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (signInError) return { error: "Password saat ini salah." };

  // Update ke password baru
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: "Gagal mengubah password: " + error.message };

  return { success: true };
}

/**
 * getSettings — Ambil preferensi user dari user_metadata
 * Mengembalikan object settings dengan default value jika belum pernah disimpan.
 * Default value berbeda-beda tergantung role user.
 */
export async function getSettings() {
  const caller = await requireCaller(undefined, { allowUnapproved: true });
  if (!caller) return null;
  const user = await getSessionUser();
  if (!user || user.id !== caller.id) return null;

  // Default global untuk semua role
  const defaults: Record<string, any> = {
    compactMode: false,
    itemsPerPage: 10,
    notifications: true,
  };

  // Default khusus admin — baca dari app_settings agar konsisten
  if (ADMIN_ROLES.includes(caller.role)) {
    defaults.pklStartDate = "";
    defaults.pklEndDate = "";
    defaults.defaultLocationRadius = 100;
    const appCfg = await getAppSettings();
    defaults.qrExpiryHours = appCfg?.qr_expiry_hours ?? 12;
  }

  // Default khusus pembimbing
  if (caller.role === "pembimbing") {
    defaults.notifyNewLeaveRequest = true;
    defaults.notifyNewLogbook = true;
  }

  // Default khusus siswa
  if (caller.role === "siswa") {
    defaults.dailyReminder = false;
  }

  // Gabungkan default dengan settings yang sudah tersimpan (jika ada)
  const rawSettings = user.user_metadata?.settings || {};
  const settings = Object.fromEntries(
    Object.entries(rawSettings).filter(([k]) => ALLOWED_SETTINGS_KEYS.has(k))
  );
  return { ...defaults, ...settings };
}

/**
 * updateSettings — Simpan preferensi user ke user_metadata
 * Menggabungkan settings baru ke dalam metadata user tanpa menimpa metadata lain.
 *
 * @param settings - Object berisi pasangan key-value yang akan disimpan
 * @returns { success: true } jika berhasil, atau { error: string } jika gagal
 */
export async function updateSettings(settings: Record<string, any>) {
  const caller = await requireCaller(undefined, { allowUnapproved: true });
  if (!caller) return { error: ACCESS_DENIED };
  const supabase = createClient();
  const user = await getSessionUser();
  if (!user || user.id !== caller.id) return { error: ACCESS_DENIED };

  // Whitelist: settings tidak boleh menyuntik role/approved/kunci lain,
  // dan nilainya hanya primitif sederhana.
  const safeSettings: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (!ALLOWED_SETTINGS_KEYS.has(key)) continue;
    if (!["string", "number", "boolean"].includes(typeof value)) continue;
    if (typeof value === "string" && value.length > 200) continue;
    safeSettings[key] = value;
  }
  if (
    safeSettings.qrExpiryHours !== undefined &&
    (typeof safeSettings.qrExpiryHours !== "number" ||
      safeSettings.qrExpiryHours <= 0 ||
      safeSettings.qrExpiryHours > 72)
  ) {
    return { error: "Durasi QR tidak valid." };
  }

  const currentMetadata = user.user_metadata || {};
  const currentSettings = Object.fromEntries(
    Object.entries(currentMetadata.settings || {}).filter(([k]) =>
      ALLOWED_SETTINGS_KEYS.has(k)
    )
  );

  // Simpan HANYA settings; role/approved di metadata tidak ditulis ulang
  // dari data client (otorisasi selalu membaca tabel profiles).
  const { error } = await supabase.auth.updateUser({
    data: {
      settings: { ...currentSettings, ...safeSettings },
    },
  });

  if (error) return { error: "Gagal menyimpan pengaturan: " + error.message };

  // Sync attendance settings ke app_settings hanya jika admin tier
  // menurut tabel profiles — bukan klaim role di user_metadata.
  if (caller.approved && ADMIN_ROLES.includes(caller.role)) {
    const adminSupabase = createAdminClient();
    const syncData: Record<string, any> = {};
    if (safeSettings.qrExpiryHours !== undefined) syncData.qr_expiry_hours = safeSettings.qrExpiryHours;
    if (Object.keys(syncData).length > 0) {
      syncData.updated_by = user.id;
      syncData.updated_at = new Date().toISOString();
      await adminSupabase.from("app_settings").upsert({ id: 1, ...syncData });
      revalidateTag(APP_SETTINGS_TAG);
    }
  }

  revalidatePath("/dashboard/siswa/settings");
  revalidatePath("/dashboard/pembimbing/settings");
  revalidatePath("/dashboard/admin/settings");
  return { success: true };
}
