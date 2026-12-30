"use server";

import { revalidatePath } from "next/cache";
import { createDbClient } from "@/lib/db/table";
import { isDemoMode } from "@/lib/db/mode";
import { query } from "@/lib/db/pool";
import { uploadFile } from "@/lib/storage/upload-helper";
import { requireCaller, ACCESS_DENIED } from "@/lib/auth/guard";
import { isUuid } from "@/lib/auth/admin-guard-rules";
import {
  isUploadCategory,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  type UploadCategory,
} from "@/lib/uploads";

export type StudentUpload = {
  id: string;
  category: UploadCategory;
  title: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  status: string;
  createdAt: string;
  studentName?: string;
  studentClass?: string | null;
  schoolName?: string | null;
};

const FILE_KINDS: Record<string, { type: string; mimes: string[] }> = {
  ".pdf": { type: "PDF", mimes: ["application/pdf"] },
  ".jpg": { type: "Foto", mimes: ["image/jpeg"] },
  ".jpeg": { type: "Foto", mimes: ["image/jpeg"] },
  ".png": { type: "Foto", mimes: ["image/png"] },
  ".webp": { type: "Foto", mimes: ["image/webp"] },
  ".gif": { type: "Foto", mimes: ["image/gif"] },
  ".mp4": { type: "Video", mimes: ["video/mp4"] },
  ".webm": { type: "Video", mimes: ["video/webm"] },
  ".mov": { type: "Video", mimes: ["video/quicktime"] },
};

let tableReady: Promise<void> | null = null;
async function ensureTable(): Promise<void> {
  if (isDemoMode()) return;
  if (!tableReady) {
    tableReady = (async () => {
      await query(`create table if not exists public.student_uploads (
        id uuid primary key default gen_random_uuid(),
        student_id uuid not null references public.profiles(id) on delete cascade,
        category text not null check (category in ('tugas','kegiatan','jurnal-harian')),
        title text not null,
        file_url text not null,
        file_name text not null,
        file_type text not null,
        file_size bigint not null default 0,
        status text not null default 'terkirim',
        created_at timestamptz not null default now()
      )`);
      await query(
        `create index if not exists idx_student_uploads_student on public.student_uploads(student_id, category, created_at desc)`
      );
    })().catch((e) => {
      tableReady = null;
      throw e;
    });
  }
  return tableReady;
}

function mapRow(r: any): StudentUpload {
  return {
    id: r.id,
    category: r.category,
    title: r.title,
    fileName: r.file_name,
    fileUrl: r.file_url,
    fileType: r.file_type,
    fileSize: Number(r.file_size || 0),
    status: r.status || "terkirim",
    createdAt: r.created_at,
  };
}

export async function uploadStudentFile(
  category: string,
  formData: FormData
): Promise<{ success: true } | { success: false; message: string }> {
  try {
    const caller = await requireCaller();
    if (!caller || caller.role !== "siswa") return { success: false, message: ACCESS_DENIED };
    if (!isUploadCategory(category)) return { success: false, message: "Kategori upload tidak valid." };

    const title = String(formData.get("title") || "").trim().slice(0, 150);
    if (title.length < 3) return { success: false, message: "Judul wajib diisi, minimal 3 karakter." };

    const file = formData.get("file");
    if (!file || typeof file !== "object" || typeof (file as File).arrayBuffer !== "function") {
      return { success: false, message: "Pilih file dulu: PDF, foto, atau video." };
    }
    const f = file as File;
    if (!f.name || f.size <= 0) return { success: false, message: "File tidak valid." };
    if (f.size > MAX_UPLOAD_BYTES) {
      return {
        success: false,
        message: `Ukuran file maksimal ${MAX_UPLOAD_LABEL} per file. File ini ${(f.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB, kompres dulu ya.`,
      };
    }
    const ext = "." + (f.name.split(".").pop()?.toLowerCase() || "");
    const kind = FILE_KINDS[ext];
    if (!kind || (f.type && !kind.mimes.includes(f.type))) {
      return {
        success: false,
        message: "Tipe file tidak diizinkan. Gunakan PDF, foto (JPG/PNG/WEBP/GIF), atau video (MP4/WEBM/MOV).",
      };
    }

    const buffer = Buffer.from(await f.arrayBuffer());
    // Cek magic bytes dasar supaya ekstensi palsu ketahuan.
    const head = buffer.subarray(0, 12).toString("latin1");
    const magicOk =
      ext === ".pdf"
        ? head.startsWith("%PDF")
        : ext === ".png"
          ? buffer[0] === 0x89 && head.slice(1, 4) === "PNG"
          : ext === ".jpg" || ext === ".jpeg"
            ? buffer[0] === 0xff && buffer[1] === 0xd8
            : ext === ".gif"
              ? head.startsWith("GIF8")
              : ext === ".webp"
                ? head.startsWith("RIFF") && head.slice(8, 12) === "WEBP"
                : ext === ".webm"
                  ? buffer[0] === 0x1a && buffer[1] === 0x45
                  : head.slice(4, 8) === "ftyp"; // mp4/mov
    if (!magicOk) return { success: false, message: "Isi file tidak cocok dengan tipenya. Upload file aslinya ya." };

    await ensureTable();
    const result = await uploadFile(buffer, f.name, "student-uploads", caller.id);
    if (result.error) return { success: false, message: result.error };

    const { error } = await createDbClient().from("student_uploads").insert({
      student_id: caller.id,
      category,
      title,
      file_url: result.url,
      file_name: f.name.slice(0, 200),
      file_type: kind.type,
      file_size: f.size,
      status: "terkirim",
    });
    if (error) return { success: false, message: error.message };

    revalidatePath(`/dashboard/siswa/upload/${category}`);
    return { success: true };
  } catch (e: any) {
    return { success: false, message: e?.message || "Gagal mengupload file." };
  }
}

export async function getMyUploads(category: string): Promise<StudentUpload[]> {
  const caller = await requireCaller();
  if (!caller || caller.role !== "siswa" || !isUploadCategory(category)) return [];
  await ensureTable();
  const { data } = await createDbClient()
    .from("student_uploads")
    .select("id, category, title, file_name, file_url, file_type, file_size, status, created_at")
    .eq("student_id", caller.id)
    .eq("category", category)
    .order("created_at", { ascending: false })
    .limit(200);
  return (data || []).map(mapRow);
}

export async function deleteMyUpload(
  id: string
): Promise<{ success: true } | { success: false; message: string }> {
  const caller = await requireCaller();
  if (!caller || caller.role !== "siswa") return { success: false, message: ACCESS_DENIED };
  if (!isUuid(id)) return { success: false, message: "ID upload tidak valid." };
  await ensureTable();
  const { error } = await createDbClient()
    .from("student_uploads")
    .delete()
    .eq("id", id)
    .eq("student_id", caller.id);
  if (error) return { success: false, message: error.message };
  return { success: true };
}

/** Daftar upload siswa untuk pembimbing (bimbingannya) / admin / owner / root (semua). */
export async function getStudentUploadsForStaff(): Promise<StudentUpload[]> {
  const caller = await requireCaller();
  if (!caller || !["pembimbing", "admin", "owner", "root"].includes(caller.role)) return [];
  await ensureTable();
  const db = createDbClient();

  let scopeIds: string[] | null = null;
  if (caller.role === "pembimbing") {
    const { data: rel } = await db
      .from("student_mentors")
      .select("student_id")
      .eq("mentor_id", caller.id)
      .limit(1000);
    scopeIds = (rel || []).map((r: any) => r.student_id);
    if (!scopeIds.length) return [];
  }

  let q = db
    .from("student_uploads")
    .select("id, category, title, file_name, file_url, file_type, file_size, status, created_at, student_id")
    .order("created_at", { ascending: false })
    .limit(500);
  if (scopeIds) q = q.in("student_id", scopeIds);
  const { data } = await q;
  const rows = data || [];
  if (!rows.length) return [];

  const ids = [...new Set(rows.map((r: any) => r.student_id))];
  const { data: profiles } = await db
    .from("profiles")
    .select("id, full_name, kelas, school_name")
    .in("id", ids)
    .limit(1000);
  const byId = new Map((profiles || []).map((p: any) => [p.id, p]));

  return rows.map((r: any) => ({
    ...mapRow(r),
    studentName: byId.get(r.student_id)?.full_name || "Siswa",
    studentClass: byId.get(r.student_id)?.kelas || null,
    schoolName: byId.get(r.student_id)?.school_name || null,
  }));
}
