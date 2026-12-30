/*
 * attendance-rules.ts — Aturan murni presensi GPS + jadwal (tanpa I/O).
 * Dipakai server (penentu akhir) dan UI siswa (status hidup), diuji unit
 * di scripts/test-attendance-rules.mjs. Jam selalu WIB (UTC+7, tanpa DST).
 */
import { haversineMeters, isValidCoordinates } from "./auth/guard-rules";

export interface GeofencePoint {
  id?: string;
  nama: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

/** Fix GPS lebih tua dari ini tidak pernah diterima server. */
export const GPS_FIX_MAX_AGE_MS = 30_000;

export function isFreshGpsFix(fixTimestamp?: number, now = Date.now()): boolean {
  if (typeof fixTimestamp !== "number" || !Number.isFinite(fixTimestamp)) return false;
  const age = now - fixTimestamp;
  return age >= -10_000 && age <= GPS_FIX_MAX_AGE_MS;
}

export interface GeofenceResult {
  allowed: boolean;
  reason: "inside" | "outside" | "no-location" | "invalid-coords" | "accuracy" | "stale";
  locationName?: string;
  locationId?: string;
  /** Jarak ke titik terdekat (m), dibulatkan. */
  distanceMeters?: number;
  radiusMeters?: number;
  accuracyMeters?: number;
  message: string;
}

/** Akurasi GPS di atas ini dianggap belum pas untuk memutuskan radius. */
export const DEFAULT_MAX_GPS_ACCURACY_M = 100;

export function evaluateGeofence(
  locations: GeofencePoint[],
  latitude: unknown,
  longitude: unknown,
  accuracy?: unknown,
  maxAccuracyM: number = DEFAULT_MAX_GPS_ACCURACY_M
): GeofenceResult {
  if (!locations || locations.length === 0) {
    return {
      allowed: false,
      reason: "no-location",
      message:
        "Titik lokasi PKL belum diatur admin, jadi presensi belum bisa diverifikasi. Hubungi admin/owner untuk mengatur lokasi GPS.",
    };
  }
  if (!isValidCoordinates(latitude, longitude)) {
    return {
      allowed: false,
      reason: "invalid-coords",
      message:
        "Lokasi GPS wajib untuk presensi. Aktifkan GPS dan izinkan akses lokasi, lalu coba lagi.",
    };
  }
  const acc =
    typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0
      ? accuracy
      : undefined;
  let nearest: { loc: GeofencePoint; distance: number } | null = null;
  for (const loc of locations) {
    const distance = haversineMeters(
      latitude as number,
      longitude as number,
      loc.latitude,
      loc.longitude
    );
    if (Number.isNaN(distance)) continue;
    if (!nearest || distance < nearest.distance) nearest = { loc, distance };
  }
  if (!nearest) {
    return {
      allowed: false,
      reason: "invalid-coords",
      message: "Koordinat titik lokasi tidak valid. Hubungi admin.",
    };
  }
  const distanceMeters = Math.round(nearest.distance);
  const radiusMeters = Math.round(nearest.loc.radiusMeters);
  const base = {
    locationName: nearest.loc.nama,
    locationId: nearest.loc.id,
    distanceMeters,
    radiusMeters,
    accuracyMeters: acc !== undefined ? Math.round(acc) : undefined,
  };
  // Akurasi buruk: posisi bisa meleset lebih jauh dari radius itu sendiri,
  // jadi jangan putuskan hadir/ditolak dari data seburuk ini — minta ulang.
  const limit =
    Number.isFinite(maxAccuracyM) && maxAccuracyM > 0
      ? maxAccuracyM
      : DEFAULT_MAX_GPS_ACCURACY_M;
  if (acc !== undefined && acc > limit) {
    return {
      ...base,
      allowed: false,
      reason: "accuracy",
      message: `Akurasi GPS masih ±${Math.round(acc)} m (maksimal ±${Math.round(limit)} m). Pindah ke area terbuka, tunggu GPS stabil, lalu coba lagi. Jarak terdeteksi ${distanceMeters} m dari ${nearest.loc.nama}, radius diizinkan ${radiusMeters} m.`,
    };
  }
  if (nearest.distance <= nearest.loc.radiusMeters) {
    return {
      ...base,
      allowed: true,
      reason: "inside",
      message: `Di dalam area ${nearest.loc.nama}: jarak ${distanceMeters} m dari titik, radius ${radiusMeters} m.`,
    };
  }
  return {
    ...base,
    allowed: false,
    reason: "outside",
    message: `Kamu ${distanceMeters} m dari titik ${nearest.loc.nama}, radius diizinkan ${radiusMeters} m. Presensi tidak terhitung — mendekat ke titik lokasi PKL lalu scan lagi.`,
  };
}

export interface AttendanceSchedule {
  entryTime: string; // "HH:MM" jam masuk resmi
  lateTime: string; // batas terlambat: scan >= ini = telat
  checkoutTime: string; // batas akhir scan masuk
  workDays: number[]; // 0=Minggu .. 6=Sabtu (WIB)
}

export const DEFAULT_SCHEDULE: AttendanceSchedule = {
  entryTime: "07:00",
  lateTime: "08:10",
  checkoutTime: "17:00",
  workDays: [1, 2, 3, 4, 5],
};

/** Scan boleh mulai sekian menit sebelum jam masuk resmi. */
export const SCAN_EARLY_MINUTES = 120;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export function isValidTime(v: unknown): v is string {
  return typeof v === "string" && TIME_RE.test(v);
}
export function timeToMinutes(v: string): number {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
}

export function validateSchedule(s: AttendanceSchedule): string | null {
  if (!isValidTime(s.entryTime)) return "Format jam masuk tidak valid.";
  if (!isValidTime(s.lateTime)) return "Format batas terlambat tidak valid.";
  if (!isValidTime(s.checkoutTime)) return "Format jam pulang/batas scan tidak valid.";
  if (!(timeToMinutes(s.entryTime) < timeToMinutes(s.lateTime)))
    return "Batas terlambat harus setelah jam masuk.";
  if (!(timeToMinutes(s.lateTime) < timeToMinutes(s.checkoutTime)))
    return "Jam pulang/batas scan harus setelah batas terlambat.";
  if (
    !Array.isArray(s.workDays) ||
    s.workDays.length === 0 ||
    s.workDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  )
    return "Pilih minimal satu hari aktif PKL.";
  return null;
}

/** Bagian tanggal/jam WIB dari sebuah Date (server di zona apa pun). */
export function wibParts(now: Date): {
  date: string; // YYYY-MM-DD WIB
  weekday: number; // 0=Minggu
  minutes: number; // menit sejak tengah malam WIB
} {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const date = wib.toISOString().slice(0, 10);
  return {
    date,
    weekday: wib.getUTCDay(),
    minutes: wib.getUTCHours() * 60 + wib.getUTCMinutes(),
  };
}

const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export interface ScheduleResult {
  allowed: boolean;
  status: "hadir" | "telat";
  message: string;
}

export function evaluateSchedule(
  schedule: AttendanceSchedule,
  now: Date
): ScheduleResult {
  const { weekday, minutes } = wibParts(now);
  if (!schedule.workDays.includes(weekday)) {
    return {
      allowed: false,
      status: "hadir",
      message: `Hari ${DAY_NAMES[weekday]} bukan hari aktif PKL. Presensi tidak terhitung.`,
    };
  }
  const open = Math.max(0, timeToMinutes(schedule.entryTime) - SCAN_EARLY_MINUTES);
  if (minutes < open) {
    const hh = String(Math.floor(open / 60)).padStart(2, "0");
    const mm = String(open % 60).padStart(2, "0");
    return {
      allowed: false,
      status: "hadir",
      message: `Presensi belum dibuka. Scan dibuka pukul ${hh}:${mm} WIB (jam masuk ${schedule.entryTime}).`,
    };
  }
  if (minutes > timeToMinutes(schedule.checkoutTime)) {
    return {
      allowed: false,
      status: "telat",
      message: `Presensi sudah ditutup pukul ${schedule.checkoutTime} WIB. Hubungi pembimbing/admin bila ada kendala.`,
    };
  }
  const telat = minutes >= timeToMinutes(schedule.lateTime);
  return {
    allowed: true,
    status: telat ? "telat" : "hadir",
    message: telat
      ? `Melewati batas terlambat ${schedule.lateTime} WIB.`
      : `Sebelum batas terlambat ${schedule.lateTime} WIB.`,
  };
}

/**
 * Tujuan redirect sesudah login yang aman: hanya path internal.
 * Menolak URL absolut, protocol-relative (//evil), backslash, dan
 * skema javascript: — open-redirect tidak boleh lahir dari QR/login.
 */
export function safeInternalPath(
  value: unknown,
  fallback = "/dashboard/siswa/absensi"
): string {
  if (typeof value !== "string") return fallback;
  const v = value.trim();
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return fallback;
  if (/[\u0000-\u001f]/.test(v)) return fallback;
  try {
    const url = new URL(v, "https://internal.invalid");
    if (url.origin !== "https://internal.invalid") return fallback;
    return url.pathname + url.search;
  } catch {
    return fallback;
  }
}

/**
 * Ambil token presensi dari hasil scan: QR baru berisi URL
 * https://domain/absen?t=TOKEN, QR lama berisi token mentah.
 * Keduanya diterima; URL asing tanpa parameter t ditolak (null).
 */
export function extractQrToken(scanned: unknown): string | null {
  if (typeof scanned !== "string") return null;
  const v = scanned.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) {
    try {
      const url = new URL(v);
      const t = url.searchParams.get("t");
      return t && t.trim() ? t.trim() : null;
    } catch {
      return null;
    }
  }
  return v;
}
