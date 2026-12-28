"use server";
import { createDbClient } from "@/lib/db/table";
import { requireCaller, ACCESS_DENIED, sanitizeCustomPermissions } from "@/lib/auth/guard";
import { isUuid } from "@/lib/auth/admin-guard";
import { revalidatePath } from "next/cache";

/** Hanya OWNER yang boleh memberi/mencabut hak akses custom. Admin tidak bisa. */
export async function setCustomPermissions(userId: string, custom: unknown) {
  const caller = await requireCaller(["owner"]);
  if (!caller) return { success: false, message: "Akses ditolak: hanya owner yang bisa mengatur hak akses." };
  if (!isUuid(userId)) return { success: false, message: "ID pengguna tidak valid." };
  if (userId === caller.id) return { success: false, message: "Hak akses owner sendiri tidak bisa diubah." };
  const db = createDbClient();
  const { data: target } = await db.from("profiles").select("role").eq("id", userId).single();
  if (!target) return { success: false, message: "Pengguna tidak ditemukan." };
  if (["owner", "root"].includes(target.role)) return { success: false, message: "Hak akses owner/root selalu penuh dan tidak bisa diubah." };
  const value = sanitizeCustomPermissions(custom);
  const { error } = await db.from("profiles").update({ custom_permissions: value }).eq("id", userId);
  if (error) return { success: false, message: "Gagal menyimpan. Pastikan migrasi db/custom-permissions.sql sudah dijalankan di Neon." };
  revalidatePath("/dashboard/admin/pengguna");
  return { success: true, message: value ? "Hak akses custom tersimpan." : "Hak akses kembali mengikuti role." };
}
export { ACCESS_DENIED };
