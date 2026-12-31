"use server";

import { createDbClient } from "@/lib/db/table";
import { Repositories } from "@/lib/repositories";
import { generateDailyToken } from "@/lib/qr-token";
import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { requireCaller,
  requirePermission, ACCESS_DENIED, STAFF_ROLES } from "@/lib/auth/guard";
import { getAppSettings } from "@/lib/repositories/postgresql/app-settings";
import { wibParts } from "@/lib/attendance-rules";

async function getQrExpiryHours(): Promise<number> {
  const data = await getAppSettings();
  return data?.qr_expiry_hours || 12;
}

/**
 * generateTodaySession — Buat sesi QR baru untuk hari ini (Admin only)
 * Alur:
 * 1. Ambil user login via repository
 * 2. Verifikasi role admin
 * 3. Generate sessionId, tanggal, expiry
 * 4. Buat signed token HMAC (sessionId tertanam di payload)
 * 5. Upsert ke attendance_sessions (sessionId HARUS cocok dengan yg di token)
 *
 * Catatan: Upsert dilakukan langsung via createAdminClient karena
 * AttendanceRepository.createSession() mengenerate sessionId sendiri,
 * sementara token membutuhkan sessionId yang SAMA di DB dan di payload.
 */
export async function generateTodaySession() {
  // Pembimbing + admin + owner + root (approved). Owner/root tidak lagi ditolak.
  const caller = await requirePermission("qr.generate");
  if (!caller) return { error: ACCESS_DENIED };
  const user = caller;

  const sessionId = randomUUID();
  // Tanggal sesi WIB, sama dengan getTodaySession/auto-checkin.
  // Tanggal UTC membuat sesi nyasar ke kemarin pada 00.00-06.59 WIB.
  const sessionDate = wibParts(new Date()).date;
  const durationHours = await getQrExpiryHours();
  const expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000);

  // --- Generate token QR yg ditandatangani (sessionId tertanam di payload) ---
  const token = await generateDailyToken(
    { sessionId, date: sessionDate, exp: expiresAt.getTime() },
    process.env.QR_SIGNING_SECRET!
  );

  // --- Upsert: 1 sesi per hari, sessionId harus cocok dengan yg di token ---
  const db = createDbClient();
  const { data, error } = await db
    .from("attendance_sessions")
    .upsert(
      {
        id: sessionId,
        session_date: sessionDate,
        token,
        expires_at: expiresAt.toISOString(),
        created_by: user.id,
      },
      { onConflict: "session_date" }
    )
    .select("id, session_date, token, expires_at, created_by, created_at")
    .single();

  if (error) return { error: "Gagal membuat sesi QR: " + error.message };

  revalidatePath("/dashboard/admin/qr");
  return {
    data: {
      id: data.id,
      sessionDate: data.session_date,
      token: data.token,
      expiresAt: data.expires_at,
      createdBy: data.created_by,
      createdAt: data.created_at,
    },
  };
}

/**
 * getTodaySession — Ambil sesi QR yg aktif hari ini via repository.
 * Token QR HANYA untuk staff/admin yang menampilkan QR. Siswa men-scan QR,
 * tidak pernah menerima token dari server (kalau tidak, presensi bisa
 * dipalsukan dari mana saja tanpa melihat QR fisik).
 */
export async function getTodaySession() {
  const caller = await requirePermission("qr.generate");
  if (!caller) return null;
  const session = await Repositories.attendance().getTodaySession();
  if (!session) return null;
  return {
    id: session.id,
    sessionDate: session.sessionDate,
    token: session.token,
    expiresAt: session.expiresAt,
    createdBy: session.createdBy,
    createdAt: session.createdAt,
  };
}
