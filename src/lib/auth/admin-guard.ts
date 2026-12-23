/*
 * admin-guard.ts — Penjaga server action admin
 * ==============================================
 * Server action bisa dipanggil siapa saja yang login (endpoint-nya
 * terbuka), jadi SETIAP action admin wajib memeriksa pemanggil di
 * server: sesi login + role di tabel profiles (bukan dari client).
 *
 * Aturan:
 * - Pemanggil wajib login, approved, role admin/owner/root.
 * - Aksi ke target owner/root hanya boleh owner/root (dan repository
 *   tetap menolak hapus/blokir/ubah role owner/root).
 * - Memberi role owner hanya owner/root; memberi role root hanya root.
 * - Tidak bisa menghapus/memblokir/menolak/mengubah role/paksa logout
 *   akun sendiri.
 */

import { createClient, createAdminClient } from "@/lib/supabase/server";

export type AdminRole = "admin" | "owner" | "root";

export interface AdminCaller {
  id: string;
  role: AdminRole;
}

export {
  isUuid,
  ASSIGNABLE_ROLES,
  MIN_PASSWORD_LENGTH,
  authorizeTargetAction,
} from "./admin-guard-rules";
export type { AssignableRole } from "./admin-guard-rules";

/** Pemanggil dari sesi server + profiles. Null = bukan admin sah. */
export async function requireAdmin(): Promise<AdminCaller | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("role, approved")
    .eq("id", user.id)
    .single();

  if (!profile || profile.approved !== true) return null;
  if (!["admin", "owner", "root"].includes(profile.role)) return null;
  return { id: user.id, role: profile.role as AdminRole };
}

export const ADMIN_DENIED = "Akses ditolak: hanya admin yang bisa melakukan aksi ini.";

/** Role target dari profiles (null = tidak ditemukan). */
export async function getTargetRole(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .single();
  return data?.role ?? null;
}
