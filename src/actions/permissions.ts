"use server";
import { createDbClient } from "@/lib/db/table";
import {
  requireCaller,
  ACCESS_DENIED,
  sanitizeCustomPermissions,
  effectivePermissions,
  PERMISSION_KEYS,
  type PermissionKey,
  type Role,
} from "@/lib/auth/guard";
import { isUuid } from "@/lib/auth/admin-guard";
import { revalidatePath } from "next/cache";

/*
 * Mengatur hak akses custom pengguna lain.
 *
 * - Owner/root: penuh, termasuk memberikan hak "access.manage"
 *   (Atur hak akses pengguna) ke akun admin lain.
 * - Akun yang diberi access.manage: bisa memberi/mencabut hak pengguna
 *   lain, tetapi hanya hak yang ia sendiri miliki. Ia tidak bisa
 *   memberikan access.manage ke orang lain, tidak bisa mengubah akun
 *   sendiri, dan tidak bisa mengubah owner/root. Ini mencegah eskalasi
 *   berantai: yang bisa mendelegasikan pengatur akses tetap owner.
 */
export async function setCustomPermissions(userId: string, custom: unknown) {
  const caller = await requireCaller();
  if (!caller) return { success: false, message: ACCESS_DENIED };

  const ownerTier = caller.role === "owner" || caller.role === "root";
  const delegated = caller.permissions.includes("access.manage");
  if (!ownerTier && !delegated) {
    return {
      success: false,
      message: "Akses ditolak: akun kamu belum diberi hak “Atur hak akses pengguna” oleh owner.",
    };
  }
  if (!isUuid(userId)) return { success: false, message: "ID pengguna tidak valid." };
  if (userId === caller.id) {
    return { success: false, message: "Hak akses akun sendiri tidak bisa diubah." };
  }

  const db = createDbClient();
  const { data: target } = await db
    .from("profiles")
    .select("role, custom_permissions")
    .eq("id", userId)
    .single();
  if (!target) return { success: false, message: "Pengguna tidak ditemukan." };
  if (["owner", "root"].includes(target.role)) {
    return { success: false, message: "Hak akses owner/root selalu penuh dan tidak bisa diubah." };
  }

  const value = sanitizeCustomPermissions(custom);

  if (!ownerTier) {
    if (value === null) {
      return {
        success: false,
        message: "Reset ke role hanya bisa dilakukan owner. Kamu bisa mencentang/mengosongkan hak satu per satu.",
      };
    }
    const before = new Set(
      effectivePermissions(target.role as Role, target.custom_permissions ?? null),
    );
    const after = new Set(effectivePermissions(target.role as Role, value));
    const changed = PERMISSION_KEYS.filter((key) => before.has(key) !== after.has(key));
    if (changed.includes("access.manage" as PermissionKey)) {
      return {
        success: false,
        message: "Hak “Atur hak akses pengguna” hanya bisa diberikan atau dicabut oleh owner.",
      };
    }
    const beyondCaller = changed.filter((key) => !caller.permissions.includes(key));
    if (beyondCaller.length > 0) {
      return {
        success: false,
        message: "Kamu hanya bisa memberi/mencabut hak yang kamu sendiri miliki.",
      };
    }
  }

  const { error } = await db
    .from("profiles")
    .update({ custom_permissions: value })
    .eq("id", userId);
  if (error) {
    return {
      success: false,
      message: "Gagal menyimpan. Pastikan migrasi db/custom-permissions.sql sudah dijalankan di Neon.",
    };
  }
  revalidatePath("/dashboard/admin/pengguna");
  return {
    success: true,
    message: value ? "Hak akses custom tersimpan." : "Hak akses kembali mengikuti role.",
  };
}
