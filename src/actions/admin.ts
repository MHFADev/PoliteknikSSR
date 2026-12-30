/*
 * admin.ts — Fungsi Admin (Server Actions)
 * ==========================================
 * Berisi operasi CRUD yang hanya bisa dilakukan oleh role Admin:
 * - Statistik presensi 30 hari
 * - Manajemen akun siswa (tambah siswa baru)
 * - Manajemen program studi
 *
 * Alur:
 * - Seluruh fungsi menggunakan Repository Layer (bukan Supabase langsung)
 * - Repository akan memilih client yang sesuai (admin untuk operasi RLS bypass)
 * - `get30DayAttendanceStats` delegasi ke `Repositories.users().getAttendanceStats()`
 * - `addStudent` delegasi ke `Repositories.users().createUser()`
 * - `ensureStudyProgram` delegasi ke `Repositories.studyProgram().ensure()`
 */

"use server";

import { Repositories } from "@/lib/repositories";
import type { AttendanceStats } from "@/lib/repositories";
export type { AttendanceStats };
import { createDbClient } from "@/lib/db/table";
import { revalidatePath, revalidateTag } from "next/cache";
import { STUDY_PROGRAMS_TAG } from "@/lib/repositories/cache-tags";
import { generatePermanentStudentToken } from "@/lib/qr-token";
import {
  requireAdmin,
  getTargetRole,
  authorizeTargetAction,
  isUuid,
  ADMIN_DENIED,
  MIN_PASSWORD_LENGTH,
} from "@/lib/auth/admin-guard";
import { hashPassword, destroyAllSessions } from "@/lib/auth/session";
import { APP_ID, updateAccountPassword } from "@/lib/auth/accounts";

/*
 * GUARD: semua action di file ini memeriksa pemanggil di server
 * (sesi + role profiles). Server action adalah endpoint terbuka —
 * tanpa guard, siswa login bisa memanggilnya langsung.
 * Jangan lepas guard ini.
 */
type Fail = { success: false; message: string };
const fail = (message: string): Fail => ({ success: false, message });

async function guardTarget(
  userId: string,
  opts: { newRole?: string; selfForbidden?: boolean } = {},
): Promise<Fail | null> {
  const caller = await requireAdmin("users.manage");
  if (!caller) return fail(ADMIN_DENIED);
  if (!isUuid(userId)) return fail("ID pengguna tidak valid.");
  const targetRole = await getTargetRole(userId);
  if (targetRole === null) return fail("Pengguna tidak ditemukan.");
  const denied = authorizeTargetAction({
    callerId: caller.id,
    callerRole: caller.role,
    targetId: userId,
    targetRole,
    newRole: opts.newRole,
    selfForbidden: opts.selfForbidden,
  });
  return denied ? fail(denied) : null;
}

interface AddStudentArgs {
  fullName: string;
  email: string;
  password: string;
  identityNumber?: string;
  kelas?: string;
  jurusanId?: string;
}

/**
 * get30DayAttendanceStats — Ambil statistik presensi 30 hari terakhir
 * @param filters.studentId - Filter spesifik per ID siswa
 * @param filters.name - Filter berdasarkan nama (ilike)
 * @param filters.jurusan - Filter berdasarkan jurusan
 * @param filters.kelas - Filter berdasarkan kelas
 * @returns Array AttendanceStats[] berisi rekap per siswa
 */
export async function get30DayAttendanceStats(
  filters?: { studentId?: string; name?: string; jurusan?: string; kelas?: string }
): Promise<AttendanceStats[]> {
  if (!(await requireAdmin("attendance.view"))) return [];
  return Repositories.users().getAttendanceStats(filters ?? {});
}

/**
 * addStudent — Buat akun siswa baru (hanya Admin)
 * @param fullName - Nama lengkap siswa
 * @param email - Email untuk login
 * @param password - Password akun
 * @param identityNumber - NIS/NIM (opsional)
 * @param kelas - Kelas (opsional)
 * @param jurusanId - ID program studi (opsional)
 * @returns Object sukses dengan studentId + permanentToken, atau pesan error
 *
 * Alur:
 * 1. Buat user via repository (menggunakan Admin API internal)
 * 2. Generate QR token permanen untuk presensi QR
 * 3. Revalidate path pengguna admin
 */
export async function addStudent({
  fullName,
  email,
  password,
  identityNumber,
  kelas,
  jurusanId,
}: AddStudentArgs): Promise<{ success: true; studentId: string; permanentToken: string } | { success: false; message: string }> {
  if (!(await requireAdmin("users.manage"))) return fail(ADMIN_DENIED);
  if (!fullName?.trim()) return fail("Nama lengkap wajib diisi.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email?.trim() ?? "")) return fail("Format email tidak valid.");
  if (!password || password.length < MIN_PASSWORD_LENGTH) return fail(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  const result = await Repositories.users().createUser({
    email,
    password,
    fullName,
    role: "siswa",
    identityNumber,
      kelas,
    jurusanId,
  });

  if (result.error) {
    return { success: false, message: result.error };
  }

  const permanentToken = await generatePermanentStudentToken(result.userId, process.env.QR_SIGNING_SECRET!);

  revalidatePath("/dashboard/admin/pengguna");

  return { success: true, studentId: result.userId, permanentToken };
}

/** Admin membuat akun pembimbing langsung (aktif, tanpa menunggu registrasi). */
export async function addMentor(args: {
  fullName: string; email: string; password: string;
  identityNumber?: string; jurusanId?: string; schoolName?: string;
}): Promise<{ success: true; mentorId: string } | { success: false; message: string }> {
  if (!(await requireAdmin("users.manage"))) return fail(ADMIN_DENIED);
  if (!args.fullName?.trim()) return fail("Nama lengkap wajib diisi.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email?.trim() ?? "")) return fail("Format email tidak valid.");
  if (!args.password || args.password.length < MIN_PASSWORD_LENGTH) return fail(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  const result = await Repositories.users().createUser({
    email: args.email.trim(),
    password: args.password,
    fullName: args.fullName.trim(),
    role: "pembimbing",
    identityNumber: args.identityNumber?.trim() || undefined,
    jurusanId: args.jurusanId || undefined,
    schoolName: args.schoolName?.trim() || undefined,
  });
  if (result.error) return { success: false, message: result.error };
  revalidatePath("/dashboard/admin/pengguna");
  return { success: true, mentorId: result.userId };
}

/**
 * ensureStudyProgram — Cari atau buat program studi baru
 * @param nama - Nama program studi
 * @returns ID program studi (baru atau existing), atau null + error message
 */
export async function ensureStudyProgram(
  nama: string
): Promise<{ id: string | null; error?: string }> {
  if (!(await requireAdmin("classes.manage"))) return { id: null, error: ADMIN_DENIED };
  if (!nama?.trim()) return { id: null, error: "Nama program studi tidak boleh kosong." };
  const result = await Repositories.studyProgram().ensure(nama);
  return { id: result.id ?? null, error: result.error };
}

/**
 * getStudyPrograms — Ambil semua program studi
 * @returns Array program studi
 */
export async function getStudyPrograms(): Promise<
  { id: string; nama: string; kode: string; schoolName: string | null }[]
> {
  if (!(await requireAdmin("classes.manage"))) return [];
  return Repositories.studyProgram().getAll();
}

/**
 * createStudyProgram — Buat program studi baru
 * @param nama — Nama program studi
 * @param kode — Kode program studi (opsional, auto jika kosong)
 * @returns ID program studi atau error
 */
export async function createStudyProgram(
  nama: string,
  kode?: string,
  schoolName?: string
): Promise<{ id: string | null; error?: string }> {
  if (!(await requireAdmin("classes.manage"))) return { id: null, error: ADMIN_DENIED };
  const trimmed = nama.trim();
  const school = schoolName?.trim() || null;
  if (!trimmed) return { id: null, error: "Nama program studi tidak boleh kosong." };
  const db = createDbClient();
  // Jurusan sama boleh ada di sekolah berbeda; duplikat hanya nama+sekolah sama.
  let existingRes = await db.from("study_programs").select("id, nama, school_name").ilike("nama", trimmed);
  if (existingRes.error) existingRes = await db.from("study_programs").select("id, nama").ilike("nama", trimmed);
  const dup = ((existingRes.data as any[]) ?? []).some((r) => (r.school_name ?? null)?.toLowerCase() === school?.toLowerCase() || (!r.school_name && !school));
  if (dup) return { id: null, error: "Jurusan itu sudah ada untuk sekolah tersebut." };
  let finalKode = kode ? kode.toUpperCase().trim() : trimmed.toUpperCase().replace(/[^A-Z0-9]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 10);
  const { data: kodeRows } = await db.from("study_programs").select("kode").ilike("kode", `${finalKode}%`);
  const used = new Set(((kodeRows as any[]) ?? []).map((r) => r.kode));
  if (used.has(finalKode)) { let i = 2; while (used.has(`${finalKode}-${i}`)) i++; finalKode = `${finalKode}-${i}`; }
  let res = await db.from("study_programs").insert({ nama: trimmed, kode: finalKode, school_name: school }).select("id").single();
  if (res.error && school) return { id: null, error: "Kolom nama sekolah belum ada di database. Jalankan SQL db/study-program-school.sql dulu." };
  if (res.error) res = await db.from("study_programs").insert({ nama: trimmed, kode: finalKode }).select("id").single();
  if (res.error) return { id: null, error: res.error.message };
  revalidateTag(STUDY_PROGRAMS_TAG);
  revalidatePath("/dashboard/admin/study-programs");
  return { id: res.data.id };
}

export async function updateStudyProgram(
  id: string, nama: string, kode: string, schoolName?: string
): Promise<{ success: boolean; error?: string }> {
  if (!(await requireAdmin("classes.manage"))) return { success: false, error: ADMIN_DENIED };
  if (!isUuid(id)) return { success: false, error: "ID program studi tidak valid." };
  const trimmed = nama.trim(); const finalKode = kode.toUpperCase().trim();
  if (!trimmed || !finalKode) return { success: false, error: "Nama dan kode wajib diisi." };
  const db = createDbClient();
  const { error } = await db.from("study_programs").update({ nama: trimmed, kode: finalKode, school_name: schoolName?.trim() || null }).eq("id", id);
  if (error) return { success: false, error: /school_name/.test(error.message) ? "Kolom nama sekolah belum ada di database. Jalankan SQL db/study-program-school.sql dulu." : error.message };
  revalidateTag(STUDY_PROGRAMS_TAG);
  revalidatePath("/dashboard/admin/study-programs");
  return { success: true };
}

/**
 * deleteStudyProgram — Hapus program studi
 * @param id — UUID program studi
 */
export async function deleteStudyProgram(
  id: string
): Promise<{ success: boolean; error?: string }> {
  if (!(await requireAdmin("classes.manage"))) return { success: false, error: ADMIN_DENIED };
  if (!isUuid(id)) return { success: false, error: "ID program studi tidak valid." };
  const db = createDbClient();

  const { error } = await db
    .from("study_programs")
    .delete()
    .eq("id", id);

  if (error) return { success: false, error: error.message };

  revalidateTag(STUDY_PROGRAMS_TAG);
  revalidatePath("/dashboard/admin/study-programs");
  return { success: true };
}

/**
 * getPendingUsers — Ambil daftar user yang belum disetujui (approved !== true)
 * @returns Array { id, email, fullName, role, createdAt }
 */
export async function getPendingUsers(): Promise<
  { id: string; email: string; fullName: string; role: string; createdAt: string }[]
> {
  if (!(await requireAdmin("users.manage"))) return [];
  return Repositories.users().getPendingUsers();
}

/**
 * approveUser — Setujui pendaftaran user
 * @param userId - ID user (UUID) yang akan disetujui
 * @returns { success: true } jika berhasil, atau { success: false; message } jika gagal
 */
export async function approveUser(
  userId: string
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId, {});
  if (denied) return denied;
  const result = await Repositories.users().approveUser(userId);
  if (result.error) {
    return { success: false, message: result.error };
  }

  revalidatePath("/dashboard/admin/pengguna");

  return { success: true };
}

/**
 * rejectUser — Tolak pendaftaran user (hapus akun)
 * @param userId - ID user (UUID) yang akan ditolak
 * @returns { success: true } jika berhasil, atau { success: false; message } jika gagal
 */
export async function rejectUser(
  userId: string
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId, { selfForbidden: true });
  if (denied) return denied;
  const result = await Repositories.users().rejectUser(userId);
  if (result.error) {
    return { success: false, message: result.error };
  }

  revalidatePath("/dashboard/admin/pengguna");

  return { success: true };
}

/**
 * deleteUser — Hapus akun user (admin)
 */
export async function deleteUser(
  userId: string
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId, { selfForbidden: true });
  if (denied) return denied;
  const result = await Repositories.users().deleteUser(userId);
  if (result.error) return { success: false, message: result.error };
  revalidatePath("/dashboard/admin/pengguna");
  return { success: true };
}

/**
 * blockUser — Blokir user (set approved = false)
 */
export async function blockUser(
  userId: string
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId, { selfForbidden: true });
  if (denied) return denied;
  const result = await Repositories.users().blockUser(userId);
  if (result.error) return { success: false, message: result.error };
  revalidatePath("/dashboard/admin/pengguna");
  return { success: true };
}

/**
 * unblockUser — Buka blokir user (set approved = true)
 */
export async function unblockUser(
  userId: string
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId, {});
  if (denied) return denied;
  const result = await Repositories.users().unblockUser(userId);
  if (result.error) return { success: false, message: result.error };
  revalidatePath("/dashboard/admin/pengguna");
  return { success: true };
}

/**
 * updateUserRole — Ganti role user
 */
export async function updateUserRole(
  userId: string,
  role: "siswa" | "pembimbing" | "admin" | "owner" | "root"
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId, { newRole: role, selfForbidden: true });
  if (denied) return denied;
  const result = await Repositories.users().updateUserRole(userId, role);
  if (result.error) return { success: false, message: result.error };
  revalidatePath("/dashboard/admin/pengguna");
  return { success: true };
}

/**
 * resetUserPassword — Reset password user (admin/owner/root, ter-guard)
 */
export async function resetUserPassword(
  userId: string,
  newPassword: string
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId);
  if (denied) return denied;
  if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
    return fail(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  }
  try {
    // Password di users + cabut sesi pkl, satu transaksi.
    await updateAccountPassword(userId, await hashPassword(newPassword), {
      revokeAppSessions: true,
    });
  } catch (err: any) {
    return fail("Gagal reset password: " + err.message);
  }
  return { success: true };
}

/**
 * forceLogoutUser — Paksa logout user dari semua sesi (root only)
 *
 * Hanya hapus session, TIDAK ubah password atau data apapun.
 */
export async function forceLogoutUser(
  userId: string
): Promise<{ success: true } | { success: false; message: string }> {
  const denied = await guardTarget(userId, { selfForbidden: true });
  if (denied) return denied;

  // Role target yang sama dengan yang sudah dibaca guardTarget di
  // request ini (dedupe), pemeriksaannya tidak berubah.
  const targetRole = await getTargetRole(userId);
  if (targetRole === "root" || targetRole === "owner") {
    return { success: false, message: "Tidak dapat logout akun root/owner." };
  }

  try {
    await destroyAllSessions(userId);
    return { success: true };
  } catch (err: any) {
    return { success: false, message: err.message || "Gagal logout user" };
  }
}

/**
 * getSessionCount — Ambil jumlah sesi aktif user (root only)
 */
export async function getSessionCount(
  userId: string
): Promise<{ count: number } | { success: false; message: string }> {
  const denied = await guardTarget(userId);
  if (denied) return denied;
  try {
    const db = createDbClient();
    const { data: sessions, error } = await db.from("sessions")
      .select("id, expires_at, revoked_at").eq("user_id", userId).eq("app", APP_ID);
    if (error) return { success: false, message: "Gagal mendapatkan info sesi" };
    const active = (sessions || []).filter(
      (s: any) => !s.revoked_at && new Date(s.expires_at).getTime() > Date.now()
    ).length;
    return { count: active };
  } catch {
    return { success: false, message: "Gagal mendapatkan info sesi" };
  }
}
