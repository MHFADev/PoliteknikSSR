"use server";

import { Repositories } from "@/lib/repositories";
import { createDbClient } from "@/lib/db/table";
import { revalidatePath } from "next/cache";
import { requireCaller, getSessionUser, ACCESS_DENIED } from "@/lib/auth/guard";
import { verifyCredentials, hashPassword, updateUserMetadata, destroyAllSessions, createSession } from "@/lib/auth/session";
import { updateAccountPassword } from "@/lib/auth/accounts";

/** Kunci settings yang boleh disimpan user untuk dirinya sendiri. */
const ALLOWED_SETTINGS_KEYS = new Set([
  "compactMode",
  "itemsPerPage",
  "notifications",
  "notifyNewLeaveRequest",
  "notifyNewLogbook",
  "dailyReminder",
  "theme",
  "defaultView",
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
  schoolName?: string;
  kelas?: string;
  avatarUrl?: string;
}) {
  const caller = await requireCaller(undefined, { allowUnapproved: true });
  if (!caller) return { error: ACCESS_DENIED };

  // Whitelist eksplisit: role/approved/jurusanId dari client DIBUANG,
  // tidak pernah diteruskan ke repository (yang bisa menulis role).
  const safe: typeof data = {};
  for (const key of ["fullName", "identityNumber", "instansi", "schoolName", "kelas", "avatarUrl"] as const) {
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
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    return { error: "Password baru minimal 8 karakter." };
  }
  const user = await getSessionUser();
  if (!user?.email || user.id !== caller.id) return { error: ACCESS_DENIED };

  const { profile, error: verifyError } = await verifyCredentials(user.email, currentPassword);
  if (verifyError || !profile || profile.id !== caller.id) {
    return { error: "Password saat ini salah." };
  }
  try {
    // Password di users (kanonis); sesi pkl dicabut di bawah lalu
    // dibuat ulang untuk perangkat ini.
    await updateAccountPassword(caller.id, await hashPassword(newPassword));
  } catch (err: any) {
    return { error: "Gagal mengubah password: " + err.message };
  }
  // Cabut sesi lain, buat sesi baru untuk perangkat ini.
  await destroyAllSessions(caller.id);
  await createSession(caller.id);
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

  // Setting presensi (jadwal/QR/radius) TIDAK di sini: satu rumah resmi
  // halaman Lokasi GPS -> app_settings. Kunci lama di metadata
  // (qrExpiryHours/defaultLocationRadius/pklStartDate/pklEndDate) tidak
  // lagi dibaca dan terbuang pada simpan berikutnya.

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
  const db = createDbClient();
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
  const currentMetadata = user.user_metadata || {};
  const currentSettings = Object.fromEntries(
    Object.entries(currentMetadata.settings || {}).filter(([k]) =>
      ALLOWED_SETTINGS_KEYS.has(k)
    )
  );

  // Simpan HANYA settings; role/approved di metadata tidak ditulis ulang
  // dari data client (otorisasi selalu membaca tabel profiles).
  const { error } = await updateUserMetadata(caller.id, {
    settings: { ...currentSettings, ...safeSettings },
  });

  if (error) return { error: "Gagal menyimpan pengaturan: " + error };

  revalidatePath("/dashboard/siswa/settings");
  revalidatePath("/dashboard/pembimbing/settings");
  revalidatePath("/dashboard/admin/settings");
  return { success: true };
}
