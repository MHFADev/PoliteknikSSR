"use server";

import { isUuid } from "@/lib/auth/admin-guard-rules";

import { Repositories } from "@/lib/repositories";
import { createDbClient } from "@/lib/db/table";
import { revalidatePath } from "next/cache";
import { createNotifications } from "./notifications";
import { requireCaller,
  requirePermission, ACCESS_DENIED, ADMIN_ROLES, STAFF_ROLES } from "@/lib/auth/guard";
import { fetchAllRows } from "@/lib/repositories/paginate";
import { uploadFile } from "@/lib/storage/upload-helper";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/lib/uploads";


export async function getStudyPrograms() {
  // Dipakai halaman admin broadcast + AddStudentModal (admin).
  // Daftar jurusan untuk register publik ada di register/actions.ts.
  const caller = await requireCaller();
  if (!caller) return [];
  return Repositories.studyProgram().getAll();
}

export async function getAnnouncements() {
  const caller = await requireCaller();
  if (!caller) return [];
  return Repositories.announcement().getAll();
}

export async function getAnnouncementsForStudent(studentId: string, jurusanId: string | null) {
  const caller = await requireCaller();
  if (!caller) return [];
  // Siswa hanya boleh membaca pengumuman untuk dirinya; staff boleh semua.
  const isStaff = STAFF_ROLES.includes(caller.role);
  if (!isStaff && studentId !== caller.id) return [];
  // Jurusan jangan dipercaya dari client untuk siswa: pakai profil caller.
  const effectiveJurusanId = isStaff ? jurusanId : caller.jurusanId;
  // Query repository sudah membatasi 2 hari terakhir di database
  // (sebelumnya semua pengumuman diambil lalu difilter di memori);
  // aturan tampilnya sama persis.
  return Repositories.announcement().getForStudent(
    studentId,
    effectiveJurusanId ?? ""
  );
}

const ATTACHMENT_KINDS: Record<string, { type: string; mimes: string[] }> = {
  ".pdf": { type: "PDF", mimes: ["application/pdf"] },
  ".jpg": { type: "Gambar", mimes: ["image/jpeg"] },
  ".jpeg": { type: "Gambar", mimes: ["image/jpeg"] },
  ".png": { type: "Gambar", mimes: ["image/png"] },
  ".webp": { type: "Gambar", mimes: ["image/webp"] },
  ".gif": { type: "Gambar", mimes: ["image/gif"] },
};

export async function sendAnnouncement(formData: FormData) {
  const caller = await requirePermission("announcements.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };

  const title = String(formData.get("title") || "");
  const content = String(formData.get("content") || "");
  const broadcastToAll = formData.get("broadcastToAll") === "true";
  let studyProgramIds: string[] = [];
  try { studyProgramIds = JSON.parse(String(formData.get("studyProgramIds") || "[]")); } catch { studyProgramIds = []; }

  const cleanTitle = title.trim();
  const cleanContent = content.trim();
  if (!cleanTitle || cleanTitle.length > 200) {
    return { success: false, message: "Judul pengumuman wajib diisi (maksimal 200 karakter)." };
  }
  if (!cleanContent || cleanContent.length > 500) {
    return { success: false, message: "Isi pengumuman wajib diisi (maksimal 500 karakter)." };
  }
  if (!Array.isArray(studyProgramIds) || studyProgramIds.length > 100 ||
      studyProgramIds.some((id) => typeof id !== "string" || !isUuid(id))) {
    return { success: false, message: "Daftar jurusan tujuan tidak valid." };
  }
  if (!broadcastToAll && studyProgramIds.length === 0) {
    return { success: false, message: "Pilih minimal satu jurusan atau gunakan 'Semua Jurusan'." };
  }

  // Lampiran opsional: gambar / PDF surat resmi, maks 4 MB.
  let attachment: { url: string; name: string; type: string; size: number } | null = null;
  const file = formData.get("attachment");
  if (file && typeof file === "object" && typeof (file as File).arrayBuffer === "function" && (file as File).size > 0) {
    const f = file as File;
    if (f.size > MAX_UPLOAD_BYTES) {
      return { success: false, message: `Lampiran maksimal ${MAX_UPLOAD_LABEL} per file. File ini ${(f.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB, kompres dulu ya.` };
    }
    const ext = "." + (f.name.split(".").pop()?.toLowerCase() || "");
    const kind = ATTACHMENT_KINDS[ext];
    if (!kind || (f.type && !kind.mimes.includes(f.type))) {
      return { success: false, message: "Lampiran hanya boleh gambar (JPG/PNG/WEBP/GIF) atau PDF." };
    }
    const buffer = Buffer.from(await f.arrayBuffer());
    const head = buffer.subarray(0, 12).toString("latin1");
    const magicOk =
      ext === ".pdf" ? head.startsWith("%PDF")
      : ext === ".png" ? buffer[0] === 0x89 && head.slice(1, 4) === "PNG"
      : ext === ".jpg" || ext === ".jpeg" ? buffer[0] === 0xff && buffer[1] === 0xd8
      : ext === ".gif" ? head.startsWith("GIF8")
      : head.startsWith("RIFF") && head.slice(8, 12) === "WEBP";
    if (!magicOk) return { success: false, message: "Isi lampiran tidak cocok dengan tipenya. Upload file aslinya ya." };
    const up = await uploadFile(buffer, f.name, "announcements", caller.id);
    if (up.error) return { success: false, message: up.error };
    attachment = { url: up.url, name: f.name.slice(0, 200), type: kind.type, size: f.size };
  }

  const result = await Repositories.announcement().create({
    title: cleanTitle,
    content: cleanContent,
    createdBy: caller.id,
    broadcastToAll,
    studyProgramIds: broadcastToAll ? [] : studyProgramIds,
    attachmentUrl: attachment?.url ?? null,
    attachmentName: attachment?.name ?? null,
    attachmentType: attachment?.type ?? null,
    attachmentSize: attachment?.size ?? null,
  });

  if (result.error) return { success: false, message: result.error };

  // Notifikasi semua siswa tentang pengumuman baru (berpaginasi:
  // siswa > 1000 sebelumnya tidak ikut ternotifikasi)
  const db = createDbClient();
  const students = await fetchAllRows<any>((from, to) =>
    db
      .from("profiles")
      .select("id")
      .eq("role", "siswa")
      .order("id", { ascending: true })
      .range(from, to)
  );
  if (students.length) {
    await createNotifications(
      students.map((s: any) => ({
        user_id: s.id,
        title: "Pengumuman baru",
        message: cleanTitle,
        link: "/dashboard/siswa/pengumuman",
      }))
    );
  }

  revalidatePath("/dashboard/admin/broadcast");
  revalidatePath("/dashboard/siswa/pengumuman");
  revalidatePath("/dashboard/pembimbing/pengumuman");
  return { success: true };
}

export async function deleteAnnouncement(id: string) {
  const caller = await requirePermission("announcements.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };
  if (!isUuid(id)) {
    return { success: false, message: "ID pengumuman tidak valid." };
  }

  const result = await Repositories.announcement().delete(id);

  if (result.error) return { success: false, message: result.error };

  revalidatePath("/dashboard/admin/broadcast");
  revalidatePath("/dashboard/siswa/pengumuman");
  revalidatePath("/dashboard/pembimbing/pengumuman");
  return { success: true };
}
