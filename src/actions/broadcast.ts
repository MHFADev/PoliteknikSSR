"use server";

import { Repositories } from "@/lib/repositories";
import { createDbClient } from "@/lib/db/table";
import { revalidatePath } from "next/cache";
import { createNotifications } from "./notifications";
import { requireCaller,
  requirePermission, ACCESS_DENIED, ADMIN_ROLES, STAFF_ROLES } from "@/lib/auth/guard";
import { fetchAllRows } from "@/lib/repositories/paginate";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export async function sendAnnouncement(
  title: string,
  content: string,
  broadcastToAll: boolean,
  studyProgramIds: string[]
) {
  const caller = await requirePermission("announcements.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };

  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const cleanContent = typeof content === "string" ? content.trim() : "";
  if (!cleanTitle || cleanTitle.length > 200) {
    return { success: false, message: "Judul pengumuman wajib diisi (maksimal 200 karakter)." };
  }
  // UI membatasi isi 100 karakter; server menegakkan batas yang sama.
  if (!cleanContent || cleanContent.length > 100) {
    return { success: false, message: "Isi pengumuman wajib diisi (maksimal 100 karakter)." };
  }
  if (typeof broadcastToAll !== "boolean" || !Array.isArray(studyProgramIds)) {
    return { success: false, message: "Data pengumuman tidak valid." };
  }
  if (
    studyProgramIds.length > 100 ||
    studyProgramIds.some((id) => typeof id !== "string" || !UUID_RE.test(id))
  ) {
    return { success: false, message: "Daftar jurusan tujuan tidak valid." };
  }
  if (!broadcastToAll && studyProgramIds.length === 0) {
    return { success: false, message: "Pilih minimal satu jurusan atau gunakan 'Semua Jurusan'." };
  }

  const result = await Repositories.announcement().create({
    title: cleanTitle,
    content: cleanContent,
    createdBy: caller.id,
    broadcastToAll,
    studyProgramIds: broadcastToAll ? [] : studyProgramIds,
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
  return { success: true };
}

export async function deleteAnnouncement(id: string) {
  const caller = await requirePermission("announcements.manage");
  if (!caller) return { success: false, message: ACCESS_DENIED };
  if (typeof id !== "string" || !UUID_RE.test(id)) {
    return { success: false, message: "ID pengumuman tidak valid." };
  }

  const result = await Repositories.announcement().delete(id);

  if (result.error) return { success: false, message: result.error };

  revalidatePath("/dashboard/admin/broadcast");
  revalidatePath("/dashboard/siswa/pengumuman");
  return { success: true };
}
