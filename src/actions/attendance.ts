"use server";

import { Repositories } from "@/lib/repositories";
import { revalidatePath, revalidateTag } from "next/cache";
import { APP_SETTINGS_TAG } from "@/lib/repositories/cache-tags";
import { getAppSettings } from "@/lib/repositories/postgresql/app-settings";
import { getResolvedAttendanceSettings } from "@/lib/repositories/postgresql/PgAttendanceRepository";
import { createDbClient } from "@/lib/db/table";
import { randomUUID } from "crypto";
import { generateDailyToken } from "@/lib/qr-token";
import {
  DEFAULT_SCHEDULE,
  evaluateSchedule,
  extractQrToken,
  validateSchedule,
  wibParts,
  isFreshGpsFix,
  type AttendanceSchedule,
  type GeofenceResult,
} from "@/lib/attendance-rules";
import {
  requireCaller,
  requirePermission,
  ACCESS_DENIED,
  ADMIN_ROLES,
  isValidCoordinates,
} from "@/lib/auth/guard";

/**
 * Verifikasi GPS presensi di server — WAJIB untuk semua siswa.
 * Dulu GPS dilewati bila siswa belum punya pembimbing atau lokasi
 * belum diatur, dan pesan luar radius tidak menyebut jarak; itulah
 * sebab fitur terasa "tidak bisa". Sekarang: tanpa titik terdaftar
 * presensi ditolak dengan penjelasan, di luar radius ditolak dengan
 * jarak vs radius, akurasi buruk diminta ulang.
 */
async function verifyAttendanceGps(
  latitude?: number,
  longitude?: number,
  accuracy?: number,
  fixTimestamp?: number
): Promise<{ ok: true; geo: GeofenceResult } | { ok: false; message: string; geo?: GeofenceResult }> {
  if (!isValidCoordinates(latitude, longitude)) {
    return {
      ok: false,
      message:
        "Lokasi GPS wajib untuk presensi. Aktifkan GPS dan izinkan akses lokasi, lalu coba lagi.",
    };
  }
  if (!isFreshGpsFix(fixTimestamp)) {
    return {
      ok: false as const,
      message:
        "Posisi GPS sudah lama dan tidak dipakai untuk presensi. Ketuk Perbarui Lokasi, tunggu posisi terbaru terkunci, lalu coba lagi.",
    };
  }
  const { maxGpsAccuracyM } = await getResolvedAttendanceSettings();
  const geo = await Repositories.location().verifyLocation(
    latitude!,
    longitude!,
    accuracy,
    maxGpsAccuracyM
  );
  if (!geo.allowed) return { ok: false, message: geo.message, geo };
  return { ok: true, geo };
}

/**
 * submitAttendance — Presensi scan QR (dari web maupun kamera HP).
 * scannedToken boleh URL /absen?t=TOKEN atau token mentah QR lama.
 * GPS + jadwal diverifikasi server; jam client tidak dipercaya.
 */
export async function submitAttendance(
  scannedToken: string,
  clientTimestamp?: string,
  latitude?: number,
  longitude?: number,
  accuracy?: number,
  fixTimestamp?: number
) {
  void clientTimestamp;
  const caller = await requireCaller(["siswa"]);
  if (!caller) {
    return { success: false, message: "Hanya akun siswa yang sudah disetujui yang dapat melakukan presensi." };
  }
  const token = extractQrToken(scannedToken);
  if (!token) {
    return { success: false, message: "QR tidak dikenali. Scan QR presensi resmi dari admin." };
  }

  const gps = await verifyAttendanceGps(latitude, longitude, accuracy, fixTimestamp);
  if (!gps.ok) {
    return {
      success: false,
      message: gps.message,
      distanceMeters: gps.geo?.distanceMeters,
      radiusMeters: gps.geo?.radiusMeters,
      accuracyMeters: gps.geo?.accuracyMeters,
      locationName: gps.geo?.locationName,
    };
  }

  const result = await Repositories.attendance().verifyAndRecordAttendance(
    token,
    caller.id,
    undefined,
    {
      latitude: latitude!,
      longitude: longitude!,
      accuracyMeters: gps.geo.accuracyMeters,
      distanceMeters: gps.geo.distanceMeters,
      locationId: gps.geo.locationId,
      locationName: gps.geo.locationName,
    }
  );
  if (result.error) return { success: false, message: result.error };

  const timeStr = new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
  const name = caller.fullName || "Siswa";
  revalidatePath("/dashboard/siswa");
  return {
    success: true,
    status: result.status,
    name,
    time: timeStr,
    locationName: gps.geo.locationName,
    distanceMeters: gps.geo.distanceMeters,
    message:
      result.status === "hadir"
        ? `${name}, anda hadir tepat waktu pukul ${timeStr} di ${gps.geo.locationName} (${gps.geo.distanceMeters} m dari titik).`
        : `${name}, anda telat masuk PKL. Absen pukul ${timeStr} di ${gps.geo.locationName} (${gps.geo.distanceMeters} m dari titik).`,
  };
}

export interface AttendanceScheduleInput {
  entryTime: string;
  lateTime: string;
  checkoutTime: string;
  workDays: number[];
  qrDuration: number;
  maxGpsAccuracyM: number;
}

/**
 * Simpan jadwal presensi global. Hanya admin/owner/root.
 * Kolom checkout_time/work_days/max_gps_accuracy_m butuh migrasi
 * pkl-4; bila belum dijalankan, simpan kolom lama dan beri tahu
 * persis apa yang belum tersimpan (bukan sukses palsu).
 */
export async function saveAttendanceSchedule(input: AttendanceScheduleInput) {
  const caller = await requirePermission("attendance.view");
  if (!caller) return { error: ACCESS_DENIED };
  const schedule: AttendanceSchedule = {
    entryTime: input?.entryTime,
    lateTime: input?.lateTime,
    checkoutTime: input?.checkoutTime,
    workDays: Array.isArray(input?.workDays)
      ? [...new Set(input.workDays)].sort((a, b) => a - b)
      : [],
  };
  const invalid = validateSchedule(schedule);
  if (invalid) return { error: invalid };
  if (!Number.isFinite(input.qrDuration) || input.qrDuration <= 0 || input.qrDuration > 72)
    return { error: "Durasi QR harus 1-72 jam." };
  if (
    !Number.isFinite(input.maxGpsAccuracyM) ||
    input.maxGpsAccuracyM < 10 ||
    input.maxGpsAccuracyM > 1000
  )
    return { error: "Ambang akurasi GPS harus 10-1000 meter." };

  const db = createDbClient();
  const base = {
    id: 1,
    entry_time: schedule.entryTime,
    late_time: schedule.lateTime,
    qr_expiry_hours: Math.round(input.qrDuration),
    updated_by: caller.id,
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("app_settings").upsert({
    ...base,
    checkout_time: schedule.checkoutTime,
    work_days: schedule.workDays,
    max_gps_accuracy_m: Math.round(input.maxGpsAccuracyM),
  } as any); // kolom pkl-4, tipe DB generated belum memuatnya
  if (error) {
    if (/checkout_time|work_days|max_gps_accuracy/i.test(error.message)) {
      const legacy = await db.from("app_settings").upsert(base);
      if (legacy.error) return { error: legacy.error.message };
      revalidateTag(APP_SETTINGS_TAG);
      return {
        success: true,
        warning:
          "Jam masuk, batas terlambat, dan durasi QR tersimpan. Jam pulang, hari aktif, dan ambang akurasi GPS baru tersimpan sesudah SQL migrasi pkl-4 dijalankan di Supabase.",
      };
    }
    return { error: error.message };
  }
  revalidateTag(APP_SETTINGS_TAG);
  revalidatePath("/dashboard/admin/lokasi");
  return { success: true };
}

/** Presensi masuk siswa hari ini (WIB), null bila belum. Siswa saja. */
export async function getTodayAttendance() {
  const caller = await requireCaller(["siswa"]);
  if (!caller) return null;
  const db = createDbClient();
  const today = wibParts(new Date()).date;
  const { data } = await db
    .from("attendance_records")
    .select("status, scanned_at")
    .eq("student_id", caller.id)
    .gte("scanned_at", `${today}T00:00:00+07:00`)
    .lte("scanned_at", `${today}T23:59:59+07:00`)
    .maybeSingle();
  if (!data) return null;
  return {
    status: data.status as string,
    time: new Date(data.scanned_at).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }),
  };
}

/**
 * Presensi otomatis GPS tanpa scan QR: siswa buka web di titik GPS,
 * server validasi radius + akurasi + jadwal WIB, dedupe satu presensi
 * masuk per hari dan tidak menimpa presensi yang sudah ada.
 */
export async function autoCheckinByGps(
  latitude: number,
  longitude: number,
  clientTimestamp?: string,
  accuracy?: number,
  fixTimestamp?: number
) {
  void clientTimestamp;
  const caller = await requireCaller(["siswa"]);
  if (!caller) return { success: false, message: "Hanya akun siswa yang sudah disetujui yang dapat melakukan presensi." };

  const existing = await getTodayAttendance();
  if (existing) {
    return {
      success: false,
      already: true,
      status: existing.status,
      time: existing.time,
      message: `Kamu sudah absen hari ini pukul ${existing.time} WIB.`,
    };
  }

  const gps = await verifyAttendanceGps(latitude, longitude, accuracy, fixTimestamp);
  if (!gps.ok) {
    return {
      success: false,
      message: gps.message,
      distanceMeters: gps.geo?.distanceMeters,
      radiusMeters: gps.geo?.radiusMeters,
      locationName: gps.geo?.locationName,
    };
  }

  const now = new Date();
  const { schedule, qrExpiryHours } = await getResolvedAttendanceSettings();
  const verdict = evaluateSchedule(schedule, now);
  if (!verdict.allowed) return { success: false, message: verdict.message };

  const db = createDbClient();
  const today = wibParts(now).date;

  let { data: session } = await db
    .from("attendance_sessions")
    .select("id")
    .eq("session_date", today)
    .maybeSingle();

  if (!session) {
    const sid = randomUUID();
    const exp = new Date(Date.now() + qrExpiryHours * 60 * 60 * 1000);
    const token = await generateDailyToken(
      { sessionId: sid, date: today, exp: exp.getTime() },
      process.env.QR_SIGNING_SECRET!
    );
    const { data: cs } = await db
      .from("attendance_sessions")
      .insert({ id: sid, session_date: today, token, expires_at: exp.toISOString(), created_by: caller.id })
      .select("id")
      .single();
    if (!cs) return { success: false, message: "Gagal membuat sesi." };
    session = cs;
  }

  const status = verdict.status;
  const baseRecord = {
    session_id: session.id,
    student_id: caller.id,
    status,
    scanned_at: now.toISOString(),
  };
  let { error } = await db.from("attendance_records").insert({
    ...baseRecord,
    latitude,
    longitude,
    gps_accuracy_m: gps.geo.accuracyMeters ?? null,
    distance_m: gps.geo.distanceMeters ?? null,
    location_id: gps.geo.locationId ?? null,
    location_name: gps.geo.locationName ?? null,
  } as any); // kolom pkl-4
  if (error && /latitude|longitude|gps_accuracy|distance_m|location_/i.test(error.message)) {
    ({ error } = await db.from("attendance_records").insert(baseRecord));
  }
  if (error) {
    return {
      success: false,
      message: error.code === "23505" ? "Kamu sudah melakukan presensi hari ini." : "Gagal menyimpan presensi.",
    };
  }

  const timeStr = now.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
  const name = caller.fullName || "Siswa";
  revalidatePath("/dashboard/siswa");
  return {
    success: true,
    status,
    name,
    time: timeStr,
    locationName: gps.geo.locationName || null,
    distanceMeters: gps.geo.distanceMeters,
    message:
      status === "hadir"
        ? `${name}, anda hadir tepat waktu pukul ${timeStr}.`
        : `${name}, anda telat. Absen pukul ${timeStr}.`,
  };
}

export async function getAttendanceSettings() {
  const caller = await requireCaller();
  if (!caller) {
    return {
      lateTime: DEFAULT_SCHEDULE.lateTime,
      qrDuration: 12,
      entryTime: DEFAULT_SCHEDULE.entryTime,
      checkoutTime: DEFAULT_SCHEDULE.checkoutTime,
      workDays: DEFAULT_SCHEDULE.workDays,
      maxGpsAccuracyM: 100,
    };
  }
  const [data, resolved] = await Promise.all([
    getAppSettings(),
    getResolvedAttendanceSettings(),
  ]);
  return {
    lateTime: resolved.schedule.lateTime,
    qrDuration: data?.qr_expiry_hours || 12,
    entryTime: resolved.schedule.entryTime,
    checkoutTime: resolved.schedule.checkoutTime,
    workDays: resolved.schedule.workDays,
    maxGpsAccuracyM: resolved.maxGpsAccuracyM,
  };
}
