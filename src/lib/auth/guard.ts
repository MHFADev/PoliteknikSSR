/*
 * guard.ts — Penjaga umum server action & API route.
 * ================================================
 * Server action adalah endpoint terbuka: siapa pun yang punya sesi
 * (bahkan belum approved) bisa memanggilnya langsung. SETIAP action
 * mutasi / data sensitif wajib memeriksa pemanggil di server:
 * sesi login + role & approved dari tabel profiles (query server langsung ke Neon),
 * TIDAK PERNAH dari user_metadata atau parameter client.
 */

import { cache } from "react";
import { createDbClient } from "@/lib/db/table";
import { getSessionUser as getSessionUserRaw } from "./session";
import {
  authorizeCaller,
  type Role,
} from "./guard-rules";
import { effectivePermissions, type PermissionKey } from "./permissions";
export { PERMISSIONS, PERMISSION_KEYS, effectivePermissions, hasPermission, sanitizeCustomPermissions, type PermissionKey, type CustomPermissions } from "./permissions";

export type { Role } from "./guard-rules";
export {
  ALL_ROLES,
  REGISTER_ROLES,
  ADMIN_ROLES,
  STAFF_ROLES,
  isRole,
  isRegisterRole,
  dashboardPathForRole,
  canOpenDashboard,
  haversineMeters,
  isValidCoordinates,
} from "./guard-rules";

export interface Caller {
  id: string;
  email: string | null;
  role: Role;
  approved: boolean;
  fullName: string | null;
  jurusanId: string | null;
  kelas: string | null;
  permissions: PermissionKey[];
}

export const ACCESS_DENIED =
  "Akses ditolak: akun kamu tidak berhak melakukan aksi ini.";

/**
 * Pemanggil sah untuk role yang diizinkan, atau null.
 * Default: wajib approved. allowUnapproved hanya untuk alur awal
 * (complete-profile, waiting-approval).
 */
/**
 * User sesi dari cookie, di-dedupe per request (React cache).
 * Satu render/action yang memanggil requireCaller berkali-kali
 * (mis. action utama + createNotifications bersarang) hanya membayar
 * satu query sesi+profiles. Cache ini
 * per-request saja — tidak pernah lintas user/request, dan keputusan
 * otorisasi tetap authorizeCaller() atas baris profiles yang sama.
 * Diekspor agar layout/page (di luar scope file ini) bisa berbagi
 * hasil yang sama alih-alih getUser()+profiles sendiri-sendiri.
 */
export const getSessionUser = cache(async () => getSessionUserRaw());

/** Baris profiles pemanggil (kolom guard), di-dedupe per request. */
export const getCallerProfile = cache(async (userId: string) => {
  const admin = createDbClient();
  const withPerms = await admin
    .from("profiles")
    .select("role, approved, full_name, jurusan_id, kelas, custom_permissions, avatar_url, created_at")
    .eq("id", userId)
    .single();
  if (withPerms.data) return withPerms.data;
  // Kolom belum dimigrasi: fallback tanpa custom_permissions (ikut role).
  const { data: profile } = await admin
    .from("profiles")
    .select("role, approved, full_name, jurusan_id, kelas, avatar_url, created_at")
    .eq("id", userId)
    .single();
  return profile;
});

export async function requireCaller(
  allowedRoles?: readonly Role[],
  opts?: { allowUnapproved?: boolean }
): Promise<Caller | null> {
  const user = await getSessionUser();
  if (!user) return null;

  const profile = await getCallerProfile(user.id);

  if (!authorizeCaller(profile, allowedRoles, opts)) return null;

  return {
    id: user.id,
    email: user.email ?? null,
    role: profile!.role as Role,
    approved: profile!.approved === true,
    fullName: profile!.full_name ?? null,
    jurusanId: profile!.jurusan_id ?? null,
    kelas: profile!.kelas ?? null,
    permissions: effectivePermissions(profile!.role as Role, (profile as any).custom_permissions ?? null),
  };
}

/** Apakah mentorId adalah pembimbing dari studentId (student_mentors)? */
export const isMentorOf = cache(
  async (mentorId: string, studentId: string): Promise<boolean> => {
    const admin = createDbClient();
    const { data } = await admin
      .from("student_mentors")
      .select("student_id")
      .eq("mentor_id", mentorId)
      .eq("student_id", studentId)
      .maybeSingle();
    return !!data;
  }
);

/**
 * mentor_id pembimbing seorang siswa (atau null), di-dedupe per
 * request. Jalur presensi/izin/logbook menanyakan ini berkali-kali
 * dalam satu request (cek GPS + settings + notifikasi).
 */
export const getMentorId = cache(
  async (studentId: string): Promise<string | null> => {
    const admin = createDbClient();
    const { data } = await admin
      .from("student_mentors")
      .select("mentor_id")
      .eq("student_id", studentId)
      .maybeSingle();
    return data?.mentor_id ?? null;
  }
);

/**
 * Scope review: admin/owner/root boleh semua; pembimbing hanya
 * siswa bimbingannya; role lain tidak boleh.
 */
export async function canReviewStudent(
  caller: Caller,
  studentId: string
): Promise<boolean> {
  if (["admin", "owner", "root"].includes(caller.role)) return true;
  if (caller.role === "pembimbing") return isMentorOf(caller.id, studentId);
  // User non-staff yang diberi hak review oleh owner: scope tetap dibatasi
  // pemanggil action (review.leave/logbook dicek di action).
  return false;
}

/**
 * Scope daftar review: null = semua siswa (admin/owner/root);
 * pembimbing = hanya id siswa bimbingannya (bisa kosong);
 * role lain = [] (tidak lihat apa pun). Neon tidak punya RLS,
 * jadi setiap query daftar wajib memakai scope ini.
 */
export async function getReviewScopeIds(caller: Caller): Promise<string[] | null> {
  if (["admin", "owner", "root"].includes(caller.role)) return null;
  if (caller.role !== "pembimbing") return [];
  const { data } = await createDbClient()
    .from("student_mentors")
    .select("student_id")
    .eq("mentor_id", caller.id)
    .limit(1000);
  return (data || []).map((r: any) => r.student_id);
}

/** Pemanggil approved yang punya hak akses tertentu (default role + override owner). */
export async function requirePermission(key: PermissionKey): Promise<Caller | null> {
  const caller = await requireCaller();
  if (!caller || !caller.permissions.includes(key)) return null;
  return caller;
}
