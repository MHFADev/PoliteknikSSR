"use server";

import { Repositories } from "@/lib/repositories";
import { createAdminClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createNotifications } from "./notifications";
import { requireCaller, canReviewStudent, ACCESS_DENIED, STAFF_ROLES } from "@/lib/auth/guard";

const entrySchema = z.object({
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal entri tidak valid."),
  content: z.string().min(50, "Isi minimal 50 karakter agar bermakna."),
  photoUrl: z.string().optional().nullable(),
});

export async function saveLogbookEntry(input: z.infer<typeof entrySchema>) {
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };

  // Siswa approved, entri selalu milik pemanggil sendiri.
  const caller = await requireCaller(["siswa"]);
  if (!caller) return { error: ACCESS_DENIED };
  const user = caller;

  // photoUrl tidak boleh menunjuk folder upload siswa lain.
  const photoUrl = parsed.data.photoUrl ?? undefined;
  if (photoUrl && photoUrl.includes("logbook_photos/") &&
      !photoUrl.includes(`logbook_photos/${caller.id}/`)) {
    return { error: ACCESS_DENIED };
  }

  const result = await Repositories.logbook().upsertEntry(
    caller.id,
    parsed.data.entry_date,
    parsed.data.content,
    photoUrl
  );

  if (result.error) return { error: result.error };

  // Notifikasi pembimbing bahwa ada kegiatan baru untuk dinilai
  const adminSupabase = createAdminClient();
  const { data: sm } = await adminSupabase
    .from("student_mentors")
    .select("mentor_id")
    .eq("student_id", user.id)
    .maybeSingle();
  if (sm?.mentor_id) {
    await createNotifications([
      {
        user_id: sm.mentor_id,
        title: "Kegiatan baru untuk dinilai",
        message: "Ada kegiatan harian baru dari siswa yang menunggu penilaian.",
        link: "/dashboard/pembimbing/kegiatan-harian",
      },
    ]);
  }

  revalidatePath("/dashboard/siswa/kegiatan-harian");
  return { success: true };
}

export async function getUploadSignedUrl(userId: string, entryDate: string): Promise<{ signedUrl: string; path: string } | { error: string }> {
  // Signed URL upload hanya untuk folder pemanggil sendiri. userId dari
  // client tidak dipercaya: harus sama persis dengan caller, tanggal valid,
  // path selalu di bawah folder caller.
  const caller = await requireCaller(["siswa"]);
  if (!caller) return { error: ACCESS_DENIED };
  if (userId !== caller.id) return { error: ACCESS_DENIED };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate ?? "") || Number.isNaN(Date.parse(entryDate))) {
    return { error: "Tanggal entri tidak valid." };
  }
  const signedUrl = await Repositories.logbook().getUploadUrl(caller.id, entryDate);
  if (!signedUrl) {
    return { error: "Gagal membuat URL upload" };
  }
  const fileName = `${caller.id}/${entryDate}/proof.jpg`;
  return { signedUrl, path: fileName };
}

const gradeSchema = z.object({
  id: z.string().uuid(),
  grade: z.number().min(0).max(100),
  feedback: z.string().max(1000).optional(),
});

export async function gradeLogbookEntry(input: z.infer<typeof gradeSchema>) {
  const parsed = gradeSchema.safeParse(input);
  if (!parsed.success) return { error: "Data tidak valid." };

  const caller = await requireCaller(STAFF_ROLES);
  if (!caller) return { error: ACCESS_DENIED };
  const user = caller;

  // Scope: pembimbing hanya menilai siswa bimbingannya; admin/owner/root semua.
  const { data: target } = await createAdminClient()
    .from("logbook_entries")
    .select("student_id")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!target) return { error: "Entri kegiatan tidak ditemukan." };
  if (!(await canReviewStudent(caller, target.student_id))) {
    return { error: "Kamu hanya dapat menilai kegiatan siswa bimbinganmu." };
  }

  const result = await Repositories.logbook().gradeEntry(
    parsed.data.id,
    parsed.data.grade,
    parsed.data.feedback,
    caller.id
  );

  if (result.error) return { error: result.error };

  // Notifikasi siswa bahwa kegiatannya sudah dinilai
  const adminSupabase = createAdminClient();
  const { data: entry } = await adminSupabase
    .from("logbook_entries")
    .select("student_id")
    .eq("id", parsed.data.id)
    .single();
  if (entry?.student_id) {
    await createNotifications([
      {
        user_id: entry.student_id,
        title: "Kegiatan dinilai",
        message: `Kegiatan harian Anda telah dinilai: ${parsed.data.grade}.`,
        link: "/dashboard/siswa/kegiatan-harian",
      },
    ]);
  }

  revalidatePath("/dashboard/pembimbing/kegiatan-harian");
  return { success: true };
}
