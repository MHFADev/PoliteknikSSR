"use server";

import { Repositories } from "@/lib/repositories";
import { createDbClient } from "@/lib/db/table";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createNotifications } from "./notifications";
import { requireCaller,
  requirePermission, canReviewStudent, getMentorId, ACCESS_DENIED, STAFF_ROLES } from "@/lib/auth/guard";

const createSchema = z
  .object({
    type: z.enum(["izin", "sakit", "cuti"]),
    reason: z.string().min(50, "Alasan minimal 50 karakter."),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal mulai tidak valid."),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal selesai tidak valid."),
    proof_path: z.string().nullable(),
    proof_url: z.string().nullable(),
  })
  .refine((v) => v.end_date >= v.start_date, {
    message: "Tanggal selesai tidak boleh sebelum tanggal mulai.",
    path: ["end_date"],
  });

export async function createLeaveRequest(input: z.infer<typeof createSchema>) {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  // Siswa approved saja; student_id SELALU pemanggil, tidak dari input.
  const caller = await requireCaller(["siswa"]);
  if (!caller) return { error: ACCESS_DENIED };
  const user = caller;

  const result = await Repositories.leave().createLeave({
    studentId: caller.id,
    type: parsed.data.type,
    reason: parsed.data.reason,
    proofUrl: parsed.data.proof_url ?? undefined,
    startDate: parsed.data.start_date,
    endDate: parsed.data.end_date,
  });

  if (result.error) return { error: result.error };

  // Notifikasi ke pembimbing siswa bahwa ada pengajuan izin baru
  const mentorId = await getMentorId(user.id);
  if (mentorId) {
    await createNotifications([
      {
        user_id: mentorId,
        title: "Pengajuan izin baru",
        message: `Pengajuan ${parsed.data.type.toUpperCase()} menunggu persetujuan Anda.`,
        link: "/dashboard/pembimbing/izin",
      },
    ]);
  }

  revalidatePath("/dashboard/siswa/izin");
  return { success: true };
}

const reviewSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["disetujui", "ditolak"]),
  review_note: z.string().optional(),
});

export async function reviewLeaveRequest(input: z.infer<typeof reviewSchema>) {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { error: "Data tidak valid." };

  const caller = await requirePermission("review.leave");
  if (!caller) return { error: ACCESS_DENIED };
  const user = caller;

  // Scope: pembimbing hanya siswa bimbingannya; admin/owner/root semua.
  const { data: target } = await createDbClient()
    .from("leave_requests")
    .select("student_id")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!target) return { error: "Pengajuan izin tidak ditemukan." };
  if (!(await canReviewStudent(caller, target.student_id))) {
    return { error: "Kamu hanya dapat memproses pengajuan siswa bimbinganmu." };
  }

  const result = await Repositories.leave().reviewLeave(
    parsed.data.id,
    parsed.data.decision,
    caller.id,
    parsed.data.review_note
  );

  if (result.error) return { error: result.error };

  // Notifikasi hasil persetujuan ke siswa (student_id sudah dibaca
  // untuk cek scope di atas, tidak perlu query ulang)
  if (target.student_id) {
    await createNotifications([
      {
        user_id: target.student_id,
        title: `Pengajuan izin ${parsed.data.decision === "disetujui" ? "disetujui" : "ditolak"}`,
        message:
          parsed.data.decision === "disetujui"
            ? "Pengajuan izin Anda telah disetujui oleh pembimbing."
            : "Pengajuan izin Anda ditolak oleh pembimbing.",
        link: "/dashboard/siswa/izin",
      },
    ]);
  }

  revalidatePath("/dashboard/pembimbing/izin");
  revalidatePath("/dashboard/admin/izin");
  return { success: true };
}
