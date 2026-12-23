// ============================================================
// SupabaseAttendanceRepository — Implementasi IAttendanceRepository
// ============================================================
// Menangani sesi QR presensi dan record hasil scan siswa.
//
// Alur presensi:
// 1. Admin membuat sesi QR (createSession)
// 2. Siswa scan QR → verifikasi token (verifyAndRecordAttendance)
// 3. Admin/Pembimbing lihat rekap (getRecordsBySession / getRecordsByStudent)
//
// Mapping Supabase (snake_case) → Domain (camelCase):
// - session_date → sessionDate
// - expires_at → expiresAt
// - created_by → createdBy
// - created_at → createdAt
// - session_id → sessionId
// - student_id → studentId
// - scanned_at → scannedAt
// ============================================================

import { cache } from "react";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getMentorId } from "@/lib/auth/guard";
import { getAppSettings } from "./app-settings";
import { verifyAnyToken, generateDailyToken } from "@/lib/qr-token";
import { randomUUID } from "crypto";
import type {
  AttendanceSession,
  AttendanceRecord,
  AttendanceStatus,
} from "../types";
import type { IAttendanceRepository } from "../interfaces/IAttendanceRepository";

// app_settings dari cache bersama; mentor_id dedupe per request
// (jalur presensi menanyakannya juga untuk cek GPS). getSettings
// sendiri di-dedupe: presensi QR permanen memanggilnya dua kali.
const getSettings = cache(
  async (
    studentId?: string
  ): Promise<{ lateTime: string; qrExpiryHours: number; workDays: number[] }> => {
    let lateTime = "08:10";
    let qrExpiryHours = 12;
    let workDays: number[] = [1, 2, 3, 4, 5];

    try {
      const [appCfg, mentorId] = await Promise.all([
        getAppSettings(),
        studentId ? getMentorId(studentId) : Promise.resolve(null),
      ]);

      let mentorLate: string | null = null;
      if (mentorId) {
        const { data: ms } = await createAdminClient().from("mentor_settings").select("late_time, work_days").eq("mentor_id", mentorId).maybeSingle();
        mentorLate = ms?.late_time || null;
        if (Array.isArray(ms?.work_days)) workDays = ms.work_days as number[];
      }

      if (mentorLate) lateTime = mentorLate;
      else if (appCfg?.late_time) lateTime = appCfg.late_time;
      if (appCfg?.qr_expiry_hours) qrExpiryHours = appCfg.qr_expiry_hours;
    } catch {}

    return { lateTime, qrExpiryHours, workDays };
  }
);

// Kolom sesi/record yang benar-benar dipetakan ke domain.
const SESSION_COLUMNS = "id, session_date, token, expires_at, created_by, created_at";
const RECORD_COLUMNS = "id, session_id, student_id, scanned_at, status";

/**
 * isOnTimeByScanTime — Tentukan apakah scan terjadi sebelum jam batas telat
 * @param lateTime — Format "HH:MM" dari settings admin
 * @returns true jika hadir tepat waktu, false jika telat
 */
function isOnTimeByScanTime(lateTime: string, checkTime?: Date): boolean {
  const now = checkTime || new Date();
  const [lateHour, lateMinute] = lateTime.split(":").map(Number);
  const wibMinutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 420) % 1440;
  const cutoffMinutes = lateHour * 60 + lateMinute;
  return wibMinutes < cutoffMinutes;
}

export class SupabaseAttendanceRepository implements IAttendanceRepository {
  /**
   * getTodaySession — Ambil sesi presensi untuk hari ini
   * @returns Sesi hari ini, atau null jika belum dibuat
   */
  async getTodaySession(): Promise<AttendanceSession | null> {
    const supabase = createClient();
    const today = new Date().toISOString().slice(0, 10);

    const { data } = await supabase
      .from("attendance_sessions")
      .select(SESSION_COLUMNS)
      .eq("session_date", today)
      .maybeSingle();

    if (!data) return null;

    // Mapping snake_case → camelCase
    return {
      id: data.id,
      sessionDate: data.session_date,
      token: data.token,
      expiresAt: data.expires_at,
      createdBy: data.created_by,
      createdAt: data.created_at,
    };
  }

  /**
   * createSession — Buat sesi presensi baru (QR token)
   * @param sessionDate — Tanggal sesi (YYYY-MM-DD)
   * @param token — Token QR terenkripsi
   * @param createdBy — UUID admin pembuat
   * @returns Sesi yang baru dibuat
   */
  async createSession(
    sessionDate: string,
    token: string,
    createdBy: string
  ): Promise<AttendanceSession> {
    const supabase = createAdminClient();
    const sessionId = randomUUID();

    // Ambil durasi QR expiry dari app_settings
    const { qrExpiryHours: sessionDurationHours } = await getSettings();
    const expiresAt = new Date(Date.now() + sessionDurationHours * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("attendance_sessions")
      .upsert(
        {
          id: sessionId,
          session_date: sessionDate,
          token,
          expires_at: expiresAt,
          created_by: createdBy,
        },
        { onConflict: "session_date" }
      )
      .select(SESSION_COLUMNS)
      .single();

    if (error) throw new Error("Gagal membuat sesi QR: " + error.message);

    return {
      id: data.id,
      sessionDate: data.session_date,
      token: data.token,
      expiresAt: data.expires_at,
      createdBy: data.created_by,
      createdAt: data.created_at,
    };
  }

  /**
   * verifyAndRecordAttendance — Verifikasi token QR & catat presensi
   *
   * Alur:
   * 1. Verifikasi token QR (daily/permanent) via HMAC
   * 2. Tentukan sessionId (daily dari token / permanent: buat otomatis)
   * 3. Cek apakah masih "hadir" (< jam cutoff) atau "telat"
   * 4. Insert ke attendance_records
   * 5. Tangani unique_violation (kode 23505) jika sudah presensi hari ini
   *
   * @param scannedToken — Token dari QR yang di-scan siswa
   * @param studentId — UUID siswa yang melakukan scan
   * @returns Status presensi (hadir / telat) atau error
   */
  async verifyAndRecordAttendance(
    scannedToken: string,
    studentId: string,
    clientTime?: Date
  ): Promise<{ status: AttendanceStatus; error?: string }> {
    const supabase = createClient();
    const adminSupabase = createAdminClient();

    // --- Verifikasi token QR ---
    const verification = await verifyAnyToken(scannedToken, process.env.QR_SIGNING_SECRET!);
    if (!verification.valid) {
      return { status: "hadir", error: verification.reason };
    }

    let sessionId: string;
    const todayDate = new Date().toISOString().slice(0, 10);

    if (verification.payload.type === "daily") {
      // --- QR Harian: cari sesi yang sesuai dari database ---
      const { sessionId: dailySessionId, date } = verification.payload;
      const { data: session } = await supabase
        .from("attendance_sessions")
        .select("id, session_date, expires_at")
        .eq("id", dailySessionId)
        .maybeSingle();

      if (!session || session.session_date !== date) {
        return { status: "hadir", error: "Sesi QR tidak ditemukan atau sudah tidak berlaku." };
      }
      // Kedaluwarsa dicek dari DB juga, bukan hanya klaim exp di token.
      if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) {
        return { status: "hadir", error: "QR harian sudah kedaluwarsa. Minta admin/pembimbing generate ulang." };
      }
      sessionId = dailySessionId;
    } else if (verification.payload.type === "permanent") {
      // --- QR Permanen: pastikan QR milik user yang login ---
      if (verification.payload.studentId !== studentId) {
        return { status: "hadir", error: "QR ini bukan milik kamu!" };
      }

      // --- Cari sesi hari ini; buat otomatis jika belum ada ---
      let { data: todaySession } = await supabase
        .from("attendance_sessions")
        .select("id")
        .eq("session_date", todayDate)
        .maybeSingle();

      if (!todaySession) {
        const newSessionId = randomUUID();
        const { qrExpiryHours: durationHours } = await getSettings(studentId);
        const expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000);
        const token = await generateDailyToken(
          {
            sessionId: newSessionId,
            date: todayDate,
            exp: expiresAt.getTime(),
          },
          process.env.QR_SIGNING_SECRET!
        );

        const { data: createdSession, error: createError } = await adminSupabase
          .from("attendance_sessions")
          .insert({
            id: newSessionId,
            session_date: todayDate,
            token,
            expires_at: expiresAt.toISOString(),
            created_by: studentId,
          })
          .select("id")
          .single();

        if (createError) {
          return { status: "hadir", error: "Gagal memproses presensi: " + createError.message };
        }
        todaySession = createdSession!;
      }

      sessionId = todaySession.id;
    } else {
      return { status: "hadir", error: "Jenis QR tidak dikenali." };
    }

    // --- Tentukan status hadir/telat berdasarkan jam batas telat pembimbing/admin ---
    const { lateTime, workDays } = await getSettings(studentId);

    // Validasi: hari ini termasuk hari kerja pembimbing?
    // Jam SERVER saja — clientTime tidak dipercaya (bisa dipalsukan untuk
    // menghindari status telat / backdate scanned_at).
    void clientTime;
    const scanDate = new Date();
    const jakartaDate = new Date(scanDate.getTime() + 7 * 60 * 60 * 1000);
    const scanWeekday = jakartaDate.getUTCDay();
    if (workDays.length > 0 && !workDays.includes(scanWeekday)) {
      const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
      return {
        status: "hadir",
        error: `Hari ${dayNames[scanWeekday]} bukan hari masuk PKL pembimbingmu. Hubungi pembimbing jika ini keliru.`,
      };
    }

    const isOnTime = isOnTimeByScanTime(lateTime, scanDate);
    const status: AttendanceStatus = isOnTime ? "hadir" : "telat";

    // --- Simpan record presensi dengan timestamp SERVER ---
    const { error } = await adminSupabase.from("attendance_records").insert({
      session_id: sessionId,
      student_id: studentId,
      status,
      scanned_at: scanDate.toISOString(),
    });

    if (error) {
      // Kode 23505 = unique_violation → siswa sudah presensi hari ini
      if (error.code === "23505") {
        return { status, error: "Kamu sudah melakukan presensi hari ini." };
      }
      return { status, error: "Gagal menyimpan presensi: " + error.message };
    }

    return { status };
  }

  /**
   * getRecordsByStudent — Ambil riwayat presensi siswa dalam rentang tanggal
   * @param studentId — UUID siswa
   * @param start — Tanggal awal (YYYY-MM-DD)
   * @param end — Tanggal akhir (YYYY-MM-DD)
   * @returns Array record presensi { scannedAt, status }
   */
  async getRecordsByStudent(
    studentId: string,
    start: string,
    end: string
  ): Promise<{ scannedAt: string; status: string }[]> {
    const supabase = createClient();

    const { data } = await supabase
      .from("attendance_records")
      .select("scanned_at, status")
      .eq("student_id", studentId)
      .gte("scanned_at", `${start}T00:00:00`)
      .lte("scanned_at", `${end}T23:59:59`)
      .order("scanned_at", { ascending: false });

    if (!data) return [];

    // Mapping snake_case → camelCase
    return data.map((r) => ({
      scannedAt: r.scanned_at,
      status: r.status,
    }));
  }

  /**
   * getRecordsBySession — Ambil semua presensi dalam satu sesi
   * @param sessionId — UUID sesi
   * @returns Array record presensi untuk sesi tsb
   */
  async getRecordsBySession(sessionId: string): Promise<AttendanceRecord[]> {
    const supabase = createClient();

    const { data } = await supabase
      .from("attendance_records")
      .select(RECORD_COLUMNS)
      .eq("session_id", sessionId)
      .order("scanned_at", { ascending: true })
      .limit(1000);

    if (!data) return [];

    // Mapping snake_case → camelCase
    return data.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      studentId: r.student_id,
      scannedAt: r.scanned_at,
      status: r.status as AttendanceStatus,
    }));
  }
}
