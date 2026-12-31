"use server";

import { isUuid } from "@/lib/auth/admin-guard-rules";

import { createDbClient } from "@/lib/db/table";
import { revalidatePath } from "next/cache";
import type { PrakerinRecapData } from "@/lib/types";
import { uploadFile } from "@/lib/storage/upload-helper";
import {
  requireCaller,
  requirePermission,
  canReviewStudent,
  ACCESS_DENIED,
  ADMIN_ROLES,
  STAFF_ROLES,
  type Caller,
} from "@/lib/auth/guard";
import { fetchAllRows } from "@/lib/repositories/paginate";

export type { PrakerinRecapData } from "@/lib/types";

const MAX_FILE_BYTES = 4 * 1024 * 1024; // payload server action Vercel maks ~4,5MB
const ALLOWED_FILE_EXTS = [".pdf", ".jpg", ".jpeg", ".png", ".gif", ".webp"];
const ALLOWED_FILE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
];

function validateDocumentFile(file: unknown): { file: File } | { error: string } {
  if (!file || typeof file !== "object" || typeof (file as File).arrayBuffer !== "function") {
    return { error: "File tidak ditemukan." };
  }
  const f = file as File;
  if (!f.name || f.name.length > 200 || f.size <= 0) {
    return { error: "File tidak valid." };
  }
  if (f.size > MAX_FILE_BYTES) {
    return { error: "Ukuran file maksimal 4MB." };
  }
  const ext = "." + f.name.split(".").pop()?.toLowerCase();
  if (!ALLOWED_FILE_EXTS.includes(ext)) {
    return { error: "Tipe file tidak diizinkan. Gunakan PDF atau gambar (JPG, PNG, GIF, WEBP)." };
  }
  // MIME dari client bisa kosong di sebagian browser; bila ada harus cocok.
  if (f.type && !ALLOWED_FILE_TYPES.includes(f.type)) {
    return { error: "Tipe file tidak diizinkan. Gunakan PDF atau gambar (JPG, PNG, GIF, WEBP)." };
  }
  return { file: f };
}

/** Isi file harus benar-benar PDF/gambar sesuai ekstensinya (magic bytes). */
async function hasValidMagicBytes(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...head.slice(from, to));
  const ext = "." + file.name.split(".").pop()?.toLowerCase();
  if (ext === ".pdf") return ascii(0, 5) === "%PDF-";
  if (ext === ".jpg" || ext === ".jpeg")
    return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (ext === ".png")
    return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (b, i) => head[i] === b
    );
  if (ext === ".gif") return ascii(0, 4) === "GIF8";
  if (ext === ".webp") return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return false;
}

/**
 * Penerima harus siswa yang benar-benar ada. Admin/owner/root boleh ke
 * semua siswa; pembimbing hanya ke siswa bimbingannya (halaman
 * pembimbing/sertifikat-rekap memang memakai aksi ini).
 */
async function validateRecipient(
  caller: Caller,
  studentId: string
): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(studentId)) {
    return { error: "ID siswa penerima tidak valid." };
  }
  const { data: student } = await createDbClient()
    .from("profiles")
    .select("id, role")
    .eq("id", studentId)
    .maybeSingle();
  if (!student || student.role !== "siswa") {
    return { error: "Siswa penerima tidak ditemukan." };
  }
  if (!(await canReviewStudent(caller, studentId))) {
    return { error: ACCESS_DENIED };
  }
  return { ok: true };
}

export async function sendCertificate(
  studentId: string,
  formData: FormData
): Promise<{ success: true } | { success: false; message: string }> {
  try {
    const caller = await requirePermission("certificates.manage");
    if (!caller) return { success: false, message: ACCESS_DENIED };

    const recipient = await validateRecipient(caller, studentId);
    if ("error" in recipient) return { success: false, message: recipient.error };

    const validFile = validateDocumentFile(formData?.get?.("file"));
    if ("error" in validFile) return { success: false, message: validFile.error };
    const file = validFile.file;
    if (!(await hasValidMagicBytes(file))) {
      return { success: false, message: "Isi file tidak sesuai formatnya. Gunakan PDF atau gambar asli." };
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const result = await uploadFile(buffer, file.name, "student-documents", studentId);
    if (result.error) return { success: false, message: result.error };

    const db = createDbClient();
    const { error: dbError } = await db
      .from("student_documents")
      .insert({
        student_id: studentId,
        admin_id: caller.id,
        type: "certificate",
        file_url: result.url,
        file_name: file.name,
      });

    if (dbError) return { success: false, message: dbError.message };

    revalidatePath("/dashboard/admin/sertifikat-rekap");
    revalidatePath("/dashboard/pembimbing/sertifikat-rekap");
    return { success: true };
  } catch (e: any) {
    return { success: false, message: e.message || "Gagal mengirim sertifikat." };
  }
}

export async function sendPrakerinRecap(
  studentId: string,
  prakerinData: PrakerinRecapData,
  file: File | null
): Promise<{ success: true } | { success: false; message: string }> {
  try {
    const caller = await requirePermission("certificates.manage");
    if (!caller) return { success: false, message: ACCESS_DENIED };

    const recipient = await validateRecipient(caller, studentId);
    if ("error" in recipient) return { success: false, message: recipient.error };

    if (!prakerinData || typeof prakerinData !== "object" || Array.isArray(prakerinData)) {
      return { success: false, message: "Data rekap prakerin tidak valid." };
    }
    if (JSON.stringify(prakerinData).length > 200_000) {
      return { success: false, message: "Data rekap prakerin terlalu besar." };
    }

    const db = createDbClient();
    let fileUrl: string | null = null;
    let fileName: string | null = null;

    if (file && file.size > 0) {
      const validFile = validateDocumentFile(file);
      if ("error" in validFile) return { success: false, message: validFile.error };
      if (!(await hasValidMagicBytes(validFile.file))) {
        return { success: false, message: "Isi file tidak sesuai formatnya. Gunakan PDF atau gambar asli." };
      }
      const arrayBuffer = await validFile.file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const result = await uploadFile(buffer, validFile.file.name, "student-documents", studentId);
      if (result.error) return { success: false, message: result.error };
      fileUrl = result.url;
      fileName = validFile.file.name;
    }

    const { error: dbError } = await db
      .from("student_documents")
      .insert({
        student_id: studentId,
        admin_id: caller.id,
        type: "prakerin_recap",
        file_url: fileUrl,
        file_name: fileName,
        grade_data: prakerinData as any,
      });

    if (dbError) return { success: false, message: dbError.message };

    revalidatePath("/dashboard/admin/sertifikat-rekap");
    revalidatePath("/dashboard/pembimbing/sertifikat-rekap");
    return { success: true };
  } catch (e: any) {
    return { success: false, message: e.message || "Gagal mengirim rekap prakerin." };
  }
}

export async function getStudents(): Promise<
  { id: string; fullName: string; kelas: string | null; identityNumber: string | null; schoolName: string | null; jurusanId: string | null; studyProgramName: string | null }[]
> {
  // Daftar semua siswa + nomor identitas: hanya admin tier
  // (satu-satunya pemanggil halaman admin sertifikat-rekap;
  // pembimbing memakai getMyStudents untuk bimbingannya).
  const caller = await requirePermission("certificates.manage");
  if (!caller) return [];

  const db = createDbClient();
  const data = await fetchAllRows<any>((from, to) =>
    db
      .from("profiles")
      .select("id, full_name, kelas, identity_number, school_name, jurusan_id, study_programs!left(nama)")
      .eq("role", "siswa")
      .order("full_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  );

  return data.map((s: any) => ({
    id: s.id,
    fullName: s.full_name,
    kelas: s.kelas,
    identityNumber: s.identity_number,
    schoolName: s.school_name,
    jurusanId: s.jurusan_id,
    studyProgramName: s.study_programs?.nama || null,
  }));
}

export async function getSentDocuments(): Promise<
  {
    id: string;
    type: string;
    studentName: string;
    fileName: string | null;
    isRead: boolean;
    isKept: boolean;
    createdAt: string;
    expiresAt: string;
  }[]
> {
  // Dipakai halaman admin + pembimbing sertifikat-rekap; hanya dokumen
  // yang dikirim caller sendiri (admin_id = caller).
  const caller = await requirePermission("certificates.manage");
  if (!caller) return [];

  const db = createDbClient();
  const { data } = await db
    .from("student_documents")
    .select("id, type, file_name, is_read, is_kept, created_at, expires_at, profiles!student_documents_student_id_fkey!inner(full_name)")
    .eq("admin_id", caller.id)
    .order("created_at", { ascending: false })
    .limit(500);

  return (data || []).map((d: any) => ({
    id: d.id,
    type: d.type,
    studentName: d.profiles.full_name,
    fileName: d.file_name,
    isRead: d.is_read,
    isKept: d.is_kept,
    createdAt: d.created_at,
    expiresAt: d.expires_at,
  }));
}

export async function markAsRead(documentId: string): Promise<void> {
  const caller = await requireCaller();
  if (!caller) return;
  if (!isUuid(documentId)) return;

  const db = createDbClient();
  await db
    .from("student_documents")
    .update({ is_read: true })
    .eq("id", documentId)
    .eq("student_id", caller.id);
}

export async function toggleKeepDocument(
  documentId: string,
  keep: boolean
): Promise<{ success: boolean; message?: string }> {
  const caller = await requireCaller();
  if (!caller) return { success: false, message: ACCESS_DENIED };
  if (!isUuid(documentId)) {
    return { success: false, message: "ID dokumen tidak valid." };
  }
  if (typeof keep !== "boolean") {
    return { success: false, message: "Data tidak valid." };
  }

  const db = createDbClient();
  const { error } = await db
    .from("student_documents")
    .update({ is_kept: keep })
    .eq("id", documentId)
    .eq("student_id", caller.id);

  if (error) return { success: false, message: error.message };
  return { success: true };
}

export async function getStudentDocuments(): Promise<
  {
    id: string;
    type: "certificate" | "prakerin_recap";
    fileUrl: string | null;
    fileName: string | null;
    gradeData: PrakerinRecapData | null;
    isRead: boolean;
    isKept: boolean;
    createdAt: string;
    expiresAt: string;
  }[]
> {
  const caller = await requireCaller();
  if (!caller) return [];

  await cleanupExpired(caller.id);

  const db = createDbClient();
  const { data } = await db
    .from("student_documents")
    .select("id, type, file_url, file_name, grade_data, is_read, is_kept, created_at, expires_at")
    .eq("student_id", caller.id)
    .order("created_at", { ascending: false })
    .limit(200);

  return (data || []).map((d: any) => ({
    id: d.id,
    type: d.type,
    fileUrl: d.file_url,
    fileName: d.file_name,
    gradeData: d.grade_data as PrakerinRecapData | null,
    isRead: d.is_read,
    isKept: d.is_kept,
    createdAt: d.created_at,
    expiresAt: d.expires_at,
  }));
}

async function cleanupExpired(studentId: string): Promise<void> {
  try {
    const db = createDbClient();
    const now = new Date().toISOString();

    // Hanya dokumen caller sendiri; cleanup global lewat
    // /api/cleanup-documents (admin/cron).
    await db
      .from("student_documents")
      .delete()
      .eq("student_id", studentId)
      .eq("is_kept", false)
      .lt("expires_at", now);
  } catch {
    // silent cleanup
  }
}
