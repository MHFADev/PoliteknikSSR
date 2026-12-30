"use server";

import { isUuid } from "@/lib/auth/admin-guard-rules";

import { Repositories } from "@/lib/repositories";
import {
  requireCaller,
  requirePermission,
  ACCESS_DENIED,
  ADMIN_ROLES,
  isValidCoordinates,
} from "@/lib/auth/guard";


function validateLocation(
  nama: string,
  latitude: number,
  longitude: number,
  radius_meters: number
): { nama: string } | { error: string } {
  const cleanNama = typeof nama === "string" ? nama.trim() : "";
  if (!cleanNama || cleanNama.length > 100) {
    return { error: "Nama lokasi wajib diisi (maksimal 100 karakter)." };
  }
  if (!isValidCoordinates(latitude, longitude)) {
    return { error: "Koordinat lokasi tidak valid." };
  }
  if (
    typeof radius_meters !== "number" ||
    !Number.isFinite(radius_meters) ||
    radius_meters < 1 ||
    radius_meters > 10000
  ) {
    return { error: "Radius lokasi harus antara 1 dan 10000 meter." };
  }
  return { nama: cleanNama };
}

export async function checkLoginLocation(latitude: number, longitude: number) {
  const caller = await requireCaller();
  if (!caller) return { allowed: false, error: ACCESS_DENIED };
  if (!isValidCoordinates(latitude, longitude)) {
    return {
      allowed: false,
      error: "Koordinat GPS tidak valid. Pastikan GPS aktif dan coba lagi.",
    };
  }

  const result = await Repositories.location().verifyLocation(latitude, longitude);

  if (!result.allowed) {
    await Repositories.users().signOut();
    return {
      allowed: false,
      error: result.message,
    };
  }

  return { allowed: true };
}

export async function verifyAttendanceLocation(
  latitude: number,
  longitude: number,
  accuracy?: number,
  fixTimestamp?: number
) {
  const caller = await requireCaller();
  if (!caller)
    return { allowed: false, reason: "invalid-coords" as const, message: ACCESS_DENIED };
  if (!isValidCoordinates(latitude, longitude))
    return {
      allowed: false,
      reason: "invalid-coords" as const,
      message: "Koordinat GPS tidak valid. Aktifkan GPS lalu coba lagi.",
    };
  const { isFreshGpsFix } = await import("@/lib/attendance-rules");
  if (!isFreshGpsFix(fixTimestamp))
    return {
      allowed: false,
      reason: "stale" as const,
      message:
        "Posisi GPS sudah lama dan tidak dipakai. Sedang mengambil posisi terbaru, pastikan GPS aktif lalu ketuk Perbarui Lokasi.",
    };
  const { getResolvedAttendanceSettings } = await import(
    "@/lib/repositories/postgresql/PgAttendanceRepository"
  );
  const { maxGpsAccuracyM } = await getResolvedAttendanceSettings();
  return Repositories.location().verifyLocation(latitude, longitude, accuracy, maxGpsAccuracyM);
}

export async function hasLocationsConfigured() {
  const caller = await requireCaller();
  // Fail-closed: pemanggil tidak sah dianggap "ada lokasi" agar UI
  // tetap menjalankan cek GPS (yang akan menolak), bukan melewatinya.
  if (!caller) return true;
  return Repositories.location().hasLocations();
}

export async function getLocations() {
  // Geofence tidak terbuka publik: wajib login + approved.
  const caller = await requireCaller();
  if (!caller) return [];
  return Repositories.location().getAll();
}

export async function addLocation(nama: string, latitude: number, longitude: number, radius_meters: number) {
  const caller = await requirePermission("locations.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };

  const valid = validateLocation(nama, latitude, longitude, radius_meters);
  if ("error" in valid) return { success: false, message: valid.error };

  const result = await Repositories.location().create({
    nama: valid.nama,
    latitude,
    longitude,
    radiusMeters: radius_meters,
  });
  if (result.error) return { success: false, message: result.error };
  return { success: true };
}

export async function updateLocation(id: string, nama: string, latitude: number, longitude: number, radius_meters: number) {
  const caller = await requirePermission("locations.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };
  if (!isUuid(id)) {
    return { success: false, message: "ID lokasi tidak valid." };
  }

  const valid = validateLocation(nama, latitude, longitude, radius_meters);
  if ("error" in valid) return { success: false, message: valid.error };

  const result = await Repositories.location().update(id, {
    nama: valid.nama,
    latitude,
    longitude,
    radiusMeters: radius_meters,
  });
  if (result.error) return { success: false, message: result.error };
  return { success: true };
}

export async function deleteLocation(id: string) {
  const caller = await requirePermission("locations.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };
  if (!isUuid(id)) {
    return { success: false, message: "ID lokasi tidak valid." };
  }

  const result = await Repositories.location().delete(id);
  if (result.error) return { success: false, message: result.error };
  return { success: true };
}

export async function needsGpsCheck(): Promise<boolean> {
  // GPS presensi wajib untuk semua siswa, punya pembimbing atau tidak.
  try {
    const caller = await requireCaller(["siswa"]);
    return !!caller;
  } catch {
    return false;
  }
}
