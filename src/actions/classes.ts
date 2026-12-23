"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { requireCaller, ACCESS_DENIED, ADMIN_ROLES } from "@/lib/auth/guard";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateClassName(nama: unknown): { trimmed: string } | { error: string } {
  const trimmed = typeof nama === "string" ? nama.trim() : "";
  if (!trimmed) return { error: "Nama kelas tidak boleh kosong." };
  if (!/^\d+$/.test(trimmed) || trimmed.length > 4) {
    return { error: "Kelas hanya boleh berisi angka (maksimal 4 digit)." };
  }
  return { trimmed };
}

/**
 * Daftar kelas (hanya id + nama angka) sengaja tetap bisa dibaca tanpa
 * login: dipakai dropdown halaman register publik dan complete-profile
 * (user belum approved). Tidak ada data pribadi di sini.
 * Mutasi di bawah wajib admin/owner/root.
 */
export async function getClasses(): Promise<{ id: string; nama: string }[]> {
  const supabase = createAdminClient();
  const { data } = await supabase.from("classes").select("id, nama").order("nama", { ascending: true });
  return (data as any[]) || [];
}

export async function addClass(nama: string): Promise<{ id?: string; error?: string }> {
  const caller = await requireCaller(ADMIN_ROLES);
  if (!caller) return { error: ACCESS_DENIED };

  const valid = validateClassName(nama);
  if ("error" in valid) return { error: valid.error };

  const supabase = createAdminClient();
  const { data, error } = await supabase.from("classes").insert({ nama: valid.trimmed }).select("id").single();
  if (error) return { error: error.message };
  revalidatePath("/dashboard/admin/kelas");
  return { id: data.id };
}

export async function renameClass(id: string, nama: string): Promise<{ error?: string }> {
  const caller = await requireCaller(ADMIN_ROLES);
  if (!caller) return { error: ACCESS_DENIED };
  if (typeof id !== "string" || !UUID_RE.test(id)) return { error: "ID kelas tidak valid." };

  const valid = validateClassName(nama);
  if ("error" in valid) return { error: valid.error };

  const supabase = createAdminClient();
  const { error } = await supabase.from("classes").update({ nama: valid.trimmed }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/admin/kelas");
  return {};
}

export async function deleteClass(id: string): Promise<{ error?: string }> {
  const caller = await requireCaller(ADMIN_ROLES);
  if (!caller) return { error: ACCESS_DENIED };
  if (typeof id !== "string" || !UUID_RE.test(id)) return { error: "ID kelas tidak valid." };

  const supabase = createAdminClient();
  const { error } = await supabase.from("classes").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/admin/kelas");
  return {};
}
