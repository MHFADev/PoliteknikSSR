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
import { getAppSettings } from "./app-settings";
import { verifyAnyToken, generateDailyToken } from "@/lib/qr-token";
import {
  DEFAULT_SCHEDULE,
  evaluateSchedule,
  extractQrToken,
  wibParts,
  type AttendanceSchedule,
} from "@/lib/attendance-rules";
import { randomUUID } from "crypto";
import type {
  AttendanceSession,
  AttendanceRecord,
  AttendanceStatus,
} from "../types";
import type { IAttendanceRepository } from "../interfaces/IAttendanceRepository";

export interface AttendanceSettingsResolved {
  schedule: AttendanceSchedule;
  qrExpiryHours: number;
  maxGpsAccuracyM: number;
}

/**
 * Jadwal presensi global yang diatur admin/owner/root di app_settings
 * adalah otoritas (jam masuk, batas terlambat, batas scan, hari aktif).
 * Kolom checkout_time/work_days/max_gps_accuracy_m lahir dari migrasi
 * pkl-4; sebelum SQL dijalankan nilainya null dan default dipakai,
 * jadi kode tetap jalan. Mentor settings tidak lagi menimpa jadwal
 * global agar setting admin benar-benar berlaku untuk semua siswa.
 */
const getSettings = cache(
  async (): Promise<AttendanceSettingsResolved> => {
    const appCfg = await getAppSettings().catch(() => null);
    const workDays =
      Array.isArray(appCfg?.work_days) && appCfg.work_days.length > 0
        ? appCfg.work_days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        : DEFAULT_SCHEDULE.workDays;
    return {
      schedule: {
        entryTime: appCfg?.entry_time || DEFAULT_SCHEDULE.entryTime,
        lateTime: appCfg?.late_time || DEFAULT_SCHEDULE.lateTime,
        checkoutTime: appCfg?.checkout_time || DEFAULT_SCHEDULE.checkoutTime,
        workDays: workDays.length > 0 ? workDays : DEFAULT_SCHEDULE.workDays,
      },
      qrExpiryHours: appCfg?.qr_expiry_hours || 12,
      maxGpsAccuracyM:
        appCfg?.max_gps_accuracy_m && appCfg.max_gps_accuracy_m > 0
          ? appCfg.max_gps_accuracy_m
          : 100,
    };
  }
);

export { getSettings as getResolvedAttendanceSettings };

// Kolom sesi/record yang benar-benar dipetakan ke domain.
const SESSION_COLUMNS = "id, session_date, token, expires_at, created_by, created_at";
const RECORD_COLUMNS = "id, session_id, student_id, scanned_at, status";

export class SupabaseAttendanceRepository implements IAttendanceRepository {
  /**
   * getTodaySession — Ambil sesi presensi untuk hari ini
   * @returns Sesi hari ini, atau null jika belum dibuat
   */
  async getTodaySession(): Promise<AttendanceSession | null> {
    const supabase = createClient();
    const today = wibParts(new Date()).date;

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
    clientTime?: Date,
    gps?: {
      latitude: number;
      longitude: number;
      accuracyMeters?: number;
      distanceMeters?: number;
      locationId?: string;
      locationName?: string;
    }
  ): Promise<{ status: AttendanceStatus; error?: string }> {
    const supabase = createClient();
    const adminSupabase = createAdminClient();

    // --- Verifikasi token QR ---
    const token = extractQrToken(scannedToken);
    if (!token) {
      return { status: "hadir", error: "QR tidak dikenali. Scan QR presensi resmi dari admin." };
    }
    const verification = await verifyAnyToken(token, process.env.QR_SIGNING_SECRET!);
    if (!verification.valid) {
      return { status: "hadir", error: verification.reason };
    }

    let sessionId: string;
    const todayDate = wibParts(new Date()).date;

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
        const { qrExpiryHours: durationHours } = await getSettings();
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

    // --- Jadwal global admin + jam SERVER WIB ---
    // clientTime tidak dipercaya (bisa dipalsukan untuk menghindari
    // status telat / backdate scanned_at).
    void clientTime;
    const scanDate = new Date();
    const { schedule } = await getSettings();
    const verdict = evaluateSchedule(schedule, scanDate);
    if (!verdict.allowed) {
      return { status: verdict.status, error: verdict.message };
    }
    const status: AttendanceStatus = verdict.status;

    // --- Simpan record presensi dengan timestamp SERVER + bukti GPS ---
    const baseRecord = {
      session_id: sessionId,
      student_id: studentId,
      status,
      scanned_at: scanDate.toISOString(),
    };
    let { error } = gps
      ? await adminSupabase.from("attendance_records").insert({
          ...baseRecord,
          latitude: gps.latitude,
          longitude: gps.longitude,
          gps_accuracy_m: gps.accuracyMeters ?? null,
          distance_m: gps.distanceMeters ?? null,
          location_id: gps.locationId ?? null,
          location_name: gps.locationName ?? null,
        } as any) // kolom pkl-4
      : await adminSupabase.from("attendance_records").insert(baseRecord);
    if (error && gps && /latitude|longitude|gps_accuracy|distance_m|location_/i.test(error.message)) {
      // Migrasi pkl-4 belum dijalankan: kolom bukti GPS belum ada.
      // Presensi tetap tercatat; bukti GPS mulai tersimpan sesudah SQL.
      ({ error } = await adminSupabase.from("attendance_records").insert(baseRecord));
    }

    if (error) {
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
