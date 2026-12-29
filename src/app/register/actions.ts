"use server";

import { Repositories } from "@/lib/repositories";
import { validateEmail } from "@/lib/email-validation";
import { createDbClient } from "@/lib/db/table";
import { isRegisterRole } from "@/lib/auth/guard-rules";
import { revalidatePath } from "next/cache";

/**
 * Registrasi publik.
 *
 * Keamanan: role WAJIB siswa/pembimbing (whitelist runtime, bukan hanya
 * tipe TS — server action bisa dipanggil dengan nilai apa pun) dan akun
 * selalu lahir belum disetujui (approved=false). Persetujuan hanya lewat
 * jalur admin resmi di src/actions/admin.ts (ter-guard role admin).
 * approve/reject/getPendingUsers duplikat tanpa auth yang dulu ada di
 * file ini sudah dihapus.
 */

export async function register(
  fullName: string,
  email: string,
  password: string,
  role: "siswa" | "pembimbing",
  kelas?: string,
  identityNumber?: string,
  instansi?: string,
  jurusanId?: string,
  periode?: string,
  schoolName?: string,
) {
  try {
    if (!isRegisterRole(role)) {
      return { error: "Peran tidak valid. Pendaftaran hanya untuk siswa atau pembimbing." };
    }

    if (!fullName?.trim()) {
      return { error: "Nama lengkap wajib diisi." };
    }

    if (!password || password.length < 8) {
      return { error: "Kata sandi minimal 8 karakter." };
    }

    const emailValidation = validateEmail(email);
    if (!emailValidation.valid) {
      return { error: emailValidation.error || "Email tidak valid." };
    }

    if (!identityNumber?.trim()) {
      return { error: "Nomor Induk (NISN/NIP) wajib diisi." };
    }

    if (role === "siswa" && !kelas?.trim()) {
      return { error: "Pilih kelas terlebih dahulu." };
    }

    if (role === "siswa" && !jurusanId) {
      return { error: "Program studi wajib dipilih untuk siswa." };
    }

    if (role === "siswa" && !schoolName?.trim()) {
      return { error: "Nama sekolah asal wajib diisi untuk siswa." };
    }

    if (role === "pembimbing" && !jurusanId) {
      return { error: "Jurusan yang dibimbing wajib dipilih untuk pembimbing." };
    }

    const result = await Repositories.users().signUp({
      email: email.trim(),
      password,
      fullName: fullName.trim(),
      role,
      kelas: kelas || undefined,
      identityNumber: identityNumber || undefined,
      instansi: instansi || undefined,
      jurusanId: jurusanId || undefined,
      periode: periode || undefined,
      schoolName: schoolName || undefined,
    });

    if (result.error) {
      return { error: result.error };
    }

    revalidatePath("/dashboard/admin/pengguna");
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Terjadi kesalahan server." };
  }
}

/**
 * Daftar program studi untuk dropdown form register/complete-profile.
 * Publik dan hanya berisi data jurusan (id, nama, kode) — aman tanpa auth.
 */
export async function getStudyPrograms(): Promise<{ id: string; nama: string; kode: string; schoolName: string | null }[]> {
  try {
    const db = createDbClient();
    let res = await db.from("study_programs").select("id, nama, kode, school_name").order("nama", { ascending: true });
    if (res.error) res = await db.from("study_programs").select("id, nama, kode").order("nama", { ascending: true });
    return ((res.data as any[]) || []).map((r) => ({ id: r.id, nama: r.nama, kode: r.kode, schoolName: r.school_name ?? null }));
  } catch {
    return [];
  }
}