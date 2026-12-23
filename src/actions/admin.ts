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
import { createAdminClient } from "@/lib/supabase/server";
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
  const caller = await requireAdmin();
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
  instansi?: string;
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
  if (!(await requireAdmin())) return [];
  return Repositories.users().getAttendanceStats(filters ?? {});
}

/**
 * addStudent — Buat akun siswa baru (hanya Admin)
 * @param fullName - Nama lengkap siswa
 * @param email - Email untuk login
 * @param password - Password akun
 * @param identityNumber - NIS/NIM (opsional)
 * @param instansi - Instansi (opsional)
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
  instansi,
  kelas,
  jurusanId,
}: AddStudentArgs): Promise<{ success: true; studentId: string; permanentToken: string } | { success: false; message: string }> {
  if (!(await requireAdmin())) return fail(ADMIN_DENIED);
  if (!fullName?.trim()) return fail("Nama lengkap wajib diisi.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email?.trim() ?? "")) return fail("Format email tidak valid.");
  if (!password || password.length < MIN_PASSWORD_LENGTH) return fail(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  const result = await Repositories.users().createUser({
    email,
    password,
    fullName,
    role: "siswa",
    identityNumber,
    instansi,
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

/**
 * ensureStudyProgram — Cari atau buat program studi baru
 * @param nama - Nama program studi
 * @returns ID program studi (baru atau existing), atau null + error message
 */
export async function ensureStudyProgram(
  nama: string
): Promise<{ id: string | null; error?: string }> {
  if (!(await requireAdmin())) return { id: null, error: ADMIN_DENIED };
  if (!nama?.trim()) return { id: null, error: "Nama program studi tidak boleh kosong." };
  const result = await Repositories.studyProgram().ensure(nama);
  return { id: result.id ?? null, error: result.error };
}

/**
 * getStudyPrograms — Ambil semua program studi
 * @returns Array program studi
 */
export async function getStudyPrograms(): Promise<
  { id: string; nama: string; kode: string }[]
> {
  if (!(await requireAdmin())) return [];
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
  kode?: string
): Promise<{ id: string | null; error?: string }> {
  if (!(await requireAdmin())) return { id: null, error: ADMIN_DENIED };
  const trimmed = nama.trim();
  if (!trimmed) return { id: null, error: "Nama program studi tidak boleh kosong." };

  const supabase = createAdminClient();

  // Cek duplikat case-insensitive
  const { data: existing } = await supabase
    .from("study_programs")
    .select("id")
    .ilike("nama", trimmed)
    .maybeSingle();

  if (existing) return { id: null, error: "Program studi sudah ada." };

  // Generate kode otomatis jika tidak disediakan
  const finalKode = kode
    ? kode.toUpperCase().trim()
    : trimmed
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 10);

  const { data, error } = await supabase
    .from("study_programs")
    .insert({ nama: trimmed, kode: finalKode })
    .select("id")
    .single();

  if (error) return { id: null, error: error.message };

  revalidateTag(STUDY_PROGRAMS_TAG);
  revalidatePath("/dashboard/admin/study-programs");
  return { id: data.id };
}

/**
 * deleteStudyProgram — Hapus program studi
 * @param id — UUID program studi
 */
export async function deleteStudyProgram(
  id: string
): Promise<{ success: boolean; error?: string }> {
  if (!(await requireAdmin())) return { success: false, error: ADMIN_DENIED };
  if (!isUuid(id)) return { success: false, error: "ID program studi tidak valid." };
  const supabase = createAdminClient();

  const { error } = await supabase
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
  if (!(await requireAdmin())) return [];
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
  // Jalur yang sama dengan approve/block di repository (terbukti di codebase):
  // service-role admin client, bukan REST manual dengan apikey anon.
  const supabase = createAdminClient();
  const { error } = await supabase.auth.admin.updateUserById(userId, {
    password: newPassword,
  });
  if (error) return fail("Gagal reset password: " + error.message);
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
  const supabase = createAdminClient();

  // Role target yang sama dengan yang sudah dibaca guardTarget di
  // request ini (dedupe), pemeriksaannya tidak berubah.
  const targetRole = await getTargetRole(userId);
  if (targetRole === "root" || targetRole === "owner") {
    return { success: false, message: "Tidak dapat logout akun root/owner." };
  }

  try {
    // Hapus sessions via Postgres function (SECURITY DEFINER, bypass RLS)
    const { error } = await (supabase.rpc as any)("delete_user_sessions", { p_user_id: userId });

    if (error) {
      return { success: false, message: "Gagal logout: " + error.message };
    }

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
    const supabase = createAdminClient();
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error || !data?.user) return { success: false, message: "User tidak ditemukan" };

    const lastSignIn = data.user.last_sign_in_at;
    const createdAt = data.user.created_at;
    const isActive = lastSignIn && new Date(lastSignIn).getTime() > Date.now() - 7 * 24 * 60 * 60 * 1000;

    return { count: isActive ? 1 : 0 };
  } catch {
    return { success: false, message: "Gagal mendapatkan info sesi" };
  }
}
