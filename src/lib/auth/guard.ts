/*
 * guard.ts — Penjaga umum server action & API route.
 * ================================================
 * Server action adalah endpoint terbuka: siapa pun yang punya sesi
 * (bahkan belum approved) bisa memanggilnya langsung. SETIAP action
 * mutasi / data sensitif wajib memeriksa pemanggil di server:
 * sesi login + role & approved dari tabel profiles (service-role read),
 * TIDAK PERNAH dari user_metadata atau parameter client.
 */

import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  authorizeCaller,
  type Role,
} from "./guard-rules";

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
}

export const ACCESS_DENIED =
  "Akses ditolak: akun kamu tidak berhak melakukan aksi ini.";

/**
 * Pemanggil sah untuk role yang diizinkan, atau null.
 * Default: wajib approved. allowUnapproved hanya untuk alur awal
 * (complete-profile, waiting-approval, cek tutorial).
 */
export async function requireCaller(
  allowedRoles?: readonly Role[],
  opts?: { allowUnapproved?: boolean }
): Promise<Caller | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("role, approved, full_name, jurusan_id, kelas")
    .eq("id", user.id)
    .single();

  if (!authorizeCaller(profile, allowedRoles, opts)) return null;

  return {
    id: user.id,
    email: user.email ?? null,
    role: profile!.role as Role,
    approved: profile!.approved === true,
    fullName: profile!.full_name ?? null,
    jurusanId: profile!.jurusan_id ?? null,
    kelas: profile!.kelas ?? null,
  };
}

/** Apakah mentorId adalah pembimbing dari studentId (student_mentors)? */
export async function isMentorOf(
  mentorId: string,
  studentId: string
): Promise<boolean> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("student_mentors")
    .select("student_id")
    .eq("mentor_id", mentorId)
    .eq("student_id", studentId)
    .maybeSingle();
  return !!data;
}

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
  return false;
}
