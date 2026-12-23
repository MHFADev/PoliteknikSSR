"use server";

import { Repositories } from "@/lib/repositories";
import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { randomUUID } from "crypto";
import { generateDailyToken } from "@/lib/qr-token";
import {
  requireCaller,
  ACCESS_DENIED,
  ADMIN_ROLES,
  isValidCoordinates,
} from "@/lib/auth/guard";

/**
 * Verifikasi GPS presensi di server.
 * Perilaku mengikuti needsGpsCheck + UI existing:
 * - Lokasi belum dikonfigurasi admin → GPS tidak diwajibkan (absensi sah
 *   tidak dikunci total hanya karena geofence belum diatur).
 * - Siswa belum punya pembimbing → needsGpsCheck=false, GPS tidak diwajibkan.
 * - Selain itu: koordinat wajib valid dan berada dalam radius lokasi.
 */
async function verifyAttendanceGps(
  studentId: string,
  latitude?: number,
  longitude?: number
): Promise<{ ok: true } | { ok: false; message: string }> {
  const [hasLocations, mentorRel] = await Promise.all([
    Repositories.location().hasLocations(),
    createAdminClient()
      .from("student_mentors")
      .select("mentor_id")
      .eq("student_id", studentId)
      .maybeSingle(),
  ]);
  if (!hasLocations || !mentorRel.data) return { ok: true };

  if (!isValidCoordinates(latitude, longitude)) {
    return {
      ok: false,
      message:
        "Lokasi GPS wajib untuk presensi. Aktifkan GPS dan izinkan akses lokasi, lalu coba lagi.",
    };
  }
  const loc = await Repositories.location().verifyLocation(latitude!, longitude!);
  if (!loc.allowed) {
    return {
      ok: false,
      message: "Kamu berada di luar area lokasi PKL yang diizinkan. Presensi ditolak.",
    };
  }
  return { ok: true };
}

/**
 * submitAttendance — Presensi scan QR.
 * Signature berubah: tambah latitude/longitude (GPS diverifikasi server).
 * clientTimestamp tetap diterima demi kompatibilitas pemanggil lama, tapi
 * TIDAK dipercaya: status hadir/telat dan scanned_at memakai jam server.
 */
export async function submitAttendance(
  scannedToken: string,
  clientTimestamp?: string,
  latitude?: number,
  longitude?: number
) {
  void clientTimestamp;
  const caller = await requireCaller(["siswa"]);
  if (!caller) {
    return { success: false, message: "Hanya akun siswa yang sudah disetujui yang dapat melakukan presensi." };
  }
  if (typeof scannedToken !== "string" || !scannedToken.trim()) {
    return { success: false, message: "QR tidak terbaca. Coba scan ulang." };
  }

  const gps = await verifyAttendanceGps(caller.id, latitude, longitude);
  if (!gps.ok) return { success: false, message: gps.message };

  const result = await Repositories.attendance().verifyAndRecordAttendance(scannedToken, caller.id);
  if (result.error) return { success: false, message: result.error };

  const displayTime = new Date();
  const timeStr = displayTime.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
  const name = caller.fullName || "Siswa";

  revalidatePath("/dashboard/siswa");
  return {
    success: true,
    status: result.status,
    name,
    time: timeStr,
    message: result.status === "hadir"
      ? `${name}, anda hadir tepat waktu pukul ${timeStr}.`
      : `${name}, anda telat masuk PKL. Absen pukul ${timeStr}.`,
  };
}

export async function saveAttendanceSettings(lateTime: string, qrDuration: number, entryTime?: string) {
  const caller = await requireCaller(ADMIN_ROLES);
  if (!caller) return { error: ACCESS_DENIED };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(lateTime ?? "")) return { error: "Format jam batas telat tidak valid." };
  if (entryTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(entryTime)) return { error: "Format jam masuk tidak valid." };
  if (!Number.isFinite(qrDuration) || qrDuration <= 0 || qrDuration > 72) return { error: "Durasi QR tidak valid." };
  const user = caller;

  const supabase = createAdminClient();
  const data: Record<string, any> = {
    id: 1,
    late_time: lateTime,
    qr_expiry_hours: qrDuration,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  };
  if (entryTime !== undefined) data.entry_time = entryTime;
  const { error } = await supabase
    .from("app_settings")
    .upsert(data);
  if (error) return { error: error.message };
  return { success: true };
}

export async function autoCheckinByGps(latitude: number, longitude: number, clientTimestamp?: string) {
  // clientTimestamp diterima demi kompatibilitas, tidak dipercaya (jam server).
  void clientTimestamp;
  const caller = await requireCaller(["siswa"]);
  if (!caller) return { success: false, message: "Hanya akun siswa yang sudah disetujui yang dapat melakukan presensi." };
  if (!isValidCoordinates(latitude, longitude)) {
    return { success: false, message: "Koordinat GPS tidak valid. Aktifkan GPS lalu coba lagi." };
  }
  const user = caller;

  const supabase = createClient();
  const adminSupabase = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);

  // Parallel: cek absen hari ini + verifikasi lokasi + ambil settings
  const [{ data: existing }, locResult, { data: mentorRel }] = await Promise.all([
    supabase
      .from("attendance_records")
      .select("id, status")
      .eq("student_id", user.id)
      .gte("scanned_at", `${today}T00:00:00`)
      .lte("scanned_at", `${today}T23:59:59`)
      .maybeSingle(),
    Repositories.location().verifyLocation(latitude, longitude),
    adminSupabase
      .from("student_mentors")
      .select("mentor_id")
      .eq("student_id", user.id)
      .maybeSingle(),
  ]);

  if (existing) return { success: false, message: `Kamu sudah absen hari ini (${existing.status === "hadir" ? "Hadir" : "Telat"}).` };

  if (!locResult.allowed) return { success: false, message: "Berada di luar area yang diizinkan." };

  // Cek mentor settings + global settings parallel
  let lateTime = "08:10";
  let workDays: number[] = [1, 2, 3, 4, 5];
  const [{ data: ms }, { data: appCfg }] = await Promise.all([
    mentorRel
      ? adminSupabase.from("mentor_settings").select("late_time, work_days").eq("mentor_id", mentorRel.mentor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("app_settings").select("late_time, qr_expiry_hours").eq("id", 1).maybeSingle(),
  ]);
  lateTime = ms?.late_time || appCfg?.late_time || "08:10";
  if (Array.isArray(ms?.work_days)) workDays = ms.work_days as number[];
  const qrExpiryHours = appCfg?.qr_expiry_hours || 12;

  // Validasi hari kerja pembimbing — jam SERVER
  const checkTime = new Date();
  const jakartaDate = new Date(checkTime.getTime() + 7 * 60 * 60 * 1000);
  const scanWeekday = jakartaDate.getUTCDay();
  if (workDays.length > 0 && !workDays.includes(scanWeekday)) {
    const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    return {
      success: false,
      message: `Hari ${dayNames[scanWeekday]} bukan hari masuk PKL pembimbingmu.`,
    };
  }

  // Cari sesi hari ini; buat otomatis jika belum ada
  let { data: session } = await supabase
    .from("attendance_sessions")
    .select("id")
    .eq("session_date", today)
    .maybeSingle();

  if (!session) {
    const sid = randomUUID();
    const exp = new Date(Date.now() + qrExpiryHours * 60 * 60 * 1000);
    const token = await generateDailyToken({ sessionId: sid, date: today, exp: exp.getTime() }, process.env.QR_SIGNING_SECRET!);
    const { data: cs } = await adminSupabase.from("attendance_sessions").insert({ id: sid, session_date: today, token, expires_at: exp.toISOString(), created_by: user.id }).select("id").single();
    if (!cs) return { success: false, message: "Gagal membuat sesi." };
    session = cs;
  }

  // Tentukan hadir/telat
  const [h, m] = lateTime.split(":").map(Number);
  const wibMinutes = (checkTime.getUTCHours() * 60 + checkTime.getUTCMinutes() + 420) % 1440;
  const isOnTime = wibMinutes < h * 60 + m;
  const status = isOnTime ? "hadir" : "telat";

  const { error } = await adminSupabase.from("attendance_records").insert({ session_id: session.id, student_id: user.id, status, scanned_at: checkTime.toISOString() });
  if (error) {
    return {
      success: false,
      message: error.code === "23505" ? "Kamu sudah melakukan presensi hari ini." : "Gagal menyimpan presensi.",
    };
  }

  const timeStr = checkTime.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
  const name = user.fullName || "Siswa";
  revalidatePath("/dashboard/siswa");
  return {
    success: true,
    status,
    name,
    time: timeStr,
    locationName: locResult.locationName || null,
    message: status === "hadir"
      ? `${name}, anda hadir tepat waktu pukul ${timeStr}.`
      : `${name}, anda telat. Absen pukul ${timeStr}.`,
  };
}

export async function getAttendanceSettings() {
  const caller = await requireCaller();
  if (!caller) return { lateTime: "08:10", qrDuration: 12, entryTime: "07:00" };
  const supabase = createClient();
  const { data } = await supabase
    .from("app_settings")
    .select("late_time, qr_expiry_hours, entry_time")
    .eq("id", 1)
    .maybeSingle();
  return {
    lateTime: data?.late_time || "08:10",
    qrDuration: data?.qr_expiry_hours || 12,
    entryTime: data?.entry_time || "07:00",
  };
}